import * as THREE from 'three';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { createRenderer } from '../core/renderer.js';
import { CameraManager } from '../core/camera-manager.js';
import { createControls } from '../core/controls-manager.js';
import { EnvironmentManager } from './environment-manager.js';
import { createEnvironment, addObject, addGroup, getObject, getGroup, removeGroup, removeObject } from './environment-data.js';
import { createObjectMesh, applyRecordToMesh, updateRecordFromMesh } from './object-factory.js';
import { ObjectSelection } from './object-selection.js';
import { downloadEnvironment, readEnvironmentFile } from './environment-serializer.js';
import { serializeEnvironment, validateEnvironment } from './environment-data.js';
import { AssetManager } from './asset-manager.js';
import { ROAD_ASSETS } from './road-asset-manifest.js';
import { LIBRARY_ASSETS, SOURCE_PACKS, getAnyAsset } from './asset-manifest.js';
import { ENVIRONMENT_TEMPLATES, createTemplateEnvironment } from './environment-templates.js';
import { checkConnection, listDroneEnvironments, saveDroneEnvironment, updateDroneEnvironment, deleteDroneEnvironment } from '../../api.js';

const ICONS = { structure: '▦', obstacle: '□', restricted: '!', spawn: '◆', object: '◇' };
const clone = value => structuredClone(value);
const SAVED_ENVIRONMENTS_KEY = 'drone-lab-saved-environments';

function readSavedEnvironments() {
    try {
        const saved = JSON.parse(localStorage.getItem(SAVED_ENVIRONMENTS_KEY) || '[]');
        return Array.isArray(saved) ? saved.filter(validateEnvironment) : [];
    } catch {
        return [];
    }
}

function persistSavedEnvironments(environments) {
    localStorage.setItem(SAVED_ENVIRONMENTS_KEY, JSON.stringify(environments.map(environment => JSON.parse(serializeEnvironment(environment)))));
}

export class EnvironmentEditor {
    constructor() {
        this.viewport = document.querySelector('#environment-viewport'); this.environment = createEnvironment();
        this.selected = null; this.selectionIds = []; this.selectedGroupId = null; this.clipboard = [];
        this.cameraTransition = false; this.pointerDown = null;
        this.placement = null; this.placementPoint = new THREE.Vector3(); this.mode = 'translate'; this.meshes = new Map(); this.activePivot = null;
        this.snapEnabled = false; this.snapInterval = 1; this.groupExpanded = new Set();
        this.scene = new THREE.Scene(); this.scene.background = new THREE.Color(0x111820); this.scene.fog = new THREE.Fog(0x111820, 90, 240);
        this.scene.add(new THREE.AmbientLight(0xc1d2d8, 0.22));
        this.scene.add(new THREE.HemisphereLight(0xd8edf0, 0x293640, 1.65)); const key = new THREE.DirectionalLight(0xffe7bd, 2.1); key.position.set(30, 55, 20); key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.camera.near = 1; key.shadow.camera.far = 180; key.shadow.camera.left = -80; key.shadow.camera.right = 80; key.shadow.camera.top = 80; key.shadow.camera.bottom = -80; key.shadow.bias = -0.0002; key.shadow.radius = 3; this.scene.add(key);
        this.assetManager = new AssetManager(); this.rendererHandle = createRenderer(this.viewport); this.cameraManager = new CameraManager(this.viewport.clientWidth / Math.max(this.viewport.clientHeight, 1)); this.cameraManager.reset('environment-editor'); this.controls = createControls(this.cameraManager.camera, this.rendererHandle.renderer.domElement);
        this.viewportResizeObserver = new ResizeObserver(() => { this.cameraManager.resize(this.viewport.clientWidth / Math.max(this.viewport.clientHeight, 1)); this.updateCameraBounds(); }); this.viewportResizeObserver.observe(this.viewport);
        this.environmentVisuals = new EnvironmentManager(this.scene, { width: 100, depth: 100, groundType: this.environment.ground.type, gridVisible: this.environment.gridVisible, boundaryVisible: this.environment.boundaryVisible }); this.objectsGroup = new THREE.Group(); this.scene.add(this.objectsGroup); this.createGroundContactIndicator(); this.updateCameraBounds(); this.fitEnvironment(true);
        this.groundRaycaster = new THREE.Raycaster(); this.pointer = new THREE.Vector2(); this.groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
        this.transform = new TransformControls(this.cameraManager.camera, this.rendererHandle.renderer.domElement); this.transform.setSpace('world'); this.transform.showXZ = true; this.scene.add(this.transform.getHelper()); this.transform.addEventListener('dragging-changed', event => { this.controls.enabled = !event.value && !this.cameraTransition; }); this.transform.addEventListener('objectChange', () => this.syncFromMesh());
        this.selection = new ObjectSelection(this.cameraManager.camera, this.rendererHandle.renderer.domElement, id => getObject(this.environment, id), (object, event) => this.select(object, event));
        this.renderAssetLibrary(); this.bindUi(); this.createManagementUi(); this.createFitEnvironmentControl(); this.renderEnvironment(); this.renderHierarchy(); this.updateActions(); this.syncSavedEnvironmentsFromBackend(); this.animationFrame = requestAnimationFrame(() => this.loop());
    }

    bindUi() {
        document.querySelector('#place-selected-on-ground').addEventListener('click', () => { this.placeOnGround(); this.closeDropdown('object-dropdown'); });
        document.querySelector('#place-all-on-ground').addEventListener('click', () => { this.placeOnGround({ all: true }); this.closeDropdown('object-dropdown'); });
        document.querySelectorAll('[data-tab]').forEach(tab => tab.addEventListener('click', () => this.setTab(tab.dataset.tab)));
        document.querySelectorAll('[data-object-type]:not(.imported-library-item)').forEach(button => button.addEventListener('click', () => this.beginPlacement(button.dataset.objectType)));
        document.querySelectorAll('[data-tool]').forEach(button => button.addEventListener('click', () => this.setTool(button.dataset.tool)));
        document.querySelectorAll('[data-category]').forEach(category => category.addEventListener('toggle', () => sessionStorage.setItem(`drone-category-${category.dataset.category}`, String(category.open))));
        document.querySelectorAll('[data-category]').forEach(category => { const saved = sessionStorage.getItem(`drone-category-${category.dataset.category}`); if (saved !== null) category.open = saved === 'true'; });
        document.querySelector('#hierarchy-toggle').addEventListener('click', event => { const expanded = event.currentTarget.getAttribute('aria-expanded') !== 'true'; event.currentTarget.setAttribute('aria-expanded', String(expanded)); document.querySelector('#scene-hierarchy').hidden = !expanded; });
        document.querySelector('#reset-camera').addEventListener('click', () => this.setCamera('perspective', true)); document.querySelector('#camera-preset').addEventListener('change', event => this.setCamera(event.target.value)); document.querySelector('#frame-selected').addEventListener('click', () => this.frameSelected());
        document.querySelector('#snap-toggle').addEventListener('change', event => { this.snapEnabled = event.target.checked; }); document.querySelector('#snap-size').addEventListener('input', event => { this.snapInterval = Math.max(1, Math.round(Number(event.target.value) || 1)); event.target.value = this.snapInterval; }); document.querySelector('#grid-toggle').addEventListener('change', event => this.setGrid(event.target.checked)); document.querySelector('#ground-type').addEventListener('change', event => this.updateSettings(event));
        document.querySelector('#boundary-toggle').addEventListener('change', event => { this.environment.boundaryVisible = event.target.checked; this.environmentVisuals.setBoundaryVisible(event.target.checked); }); document.querySelector('#environment-settings').addEventListener('input', event => this.updateSettings(event)); document.querySelector('#object-inspector').addEventListener('input', event => this.updateInspector(event)); document.querySelector('#object-inspector').addEventListener('change', event => { this.updateInspector(event); this.renderInspector(); this.formatInspectorValues(); }); document.querySelector('#object-inspector').addEventListener('focusout', event => { if (event.target.matches('input[data-inspector-value]')) { this.renderInspector(); this.formatInspectorValues(); } });
        document.querySelector('#remove-object').addEventListener('click', () => this.deleteSelected()); const canvas = this.rendererHandle.renderer.domElement; canvas.addEventListener('pointermove', event => { if (this.pointerDown && Math.hypot(event.clientX - this.pointerDown.x, event.clientY - this.pointerDown.y) > 4) this.pointerDown.moved = true; this.updatePlacement(event); }); canvas.addEventListener('pointerdown', event => { if (this.placement) { this.confirmPlacement(); return; } if (!this.transform.dragging) this.pointerDown = { x: event.clientX, y: event.clientY, button: event.button, moved: false }; }); canvas.addEventListener('pointerup', event => { const pointer = this.pointerDown; this.pointerDown = null; if (!pointer || pointer.moved || pointer.button !== 0 || this.transform.dragging || this.cameraTransition) return; this.selection.pick(event, [...this.meshes.values()]); }); canvas.addEventListener('pointercancel', () => { this.pointerDown = null; });
        this.renderProjectTemplates(); this.renderSavedEnvironments();
        document.querySelector('#export-environment')?.addEventListener('click', () => downloadEnvironment(this.environment)); document.querySelector('#import-environment')?.addEventListener('click', () => document.querySelector('#import-file')?.click()); document.querySelector('#import-file')?.addEventListener('change', async event => { const file = event.target.files?.[0]; if (!file) return; try { this.loadEnvironment(await readEnvironmentFile(file)); this.status('Environment imported.'); } catch (error) { this.status(error.message, true); } event.target.value = ''; });
        document.querySelector('#load-template')?.addEventListener('click', () => { const id = document.querySelector('#environment-template').value; const template = ENVIRONMENT_TEMPLATES.find(item => item.id === id); this.loadEnvironment(createTemplateEnvironment(id)); this.fitEnvironment(true); this.status(`${template?.name || 'Template'} loaded. Save it from the Project tab when ready.`); });
        document.querySelector('#save-environment')?.addEventListener('click', () => this.saveEnvironment()); document.querySelector('#create-environment')?.addEventListener('click', () => this.createNewEnvironment());
        document.addEventListener('keydown', event => this.handleShortcut(event));
    }

    renderProjectTemplates() {
        const select = document.querySelector('#environment-template'); if (!select) return;
        select.replaceChildren(...ENVIRONMENT_TEMPLATES.map(template => new Option(template.name, template.id)));
    }

    renderSavedEnvironments() {
        const list = document.querySelector('#saved-environment-list'); const empty = document.querySelector('#saved-environment-empty'); if (!list || !empty) return;
        const saved = readSavedEnvironments(); list.replaceChildren(); empty.hidden = saved.length > 0;
        saved.forEach((environment, index) => {
            const row = document.createElement('div'); row.className = 'saved-environment-row';
            const name = document.createElement('strong'); name.textContent = environment.name;
            const actions = document.createElement('div'); actions.className = 'saved-environment-actions';
            [['Load', () => this.loadSavedEnvironment(index), 'button-primary'], ['Rename', () => this.renameSavedEnvironment(index), ''], ['Delete', () => this.deleteSavedEnvironment(index), 'button-danger']].forEach(([label, action, modifier]) => { const button = document.createElement('button'); button.type = 'button'; button.className = `button saved-environment-action ${modifier}`.trim(); button.textContent = label; button.addEventListener('click', action); actions.append(button); });
            row.append(name, actions); list.append(row);
        });
    }

    async syncSavedEnvironmentsFromBackend() {
        const dot = document.querySelector('.api-status-indicator .status-dot');
        const text = document.querySelector('.api-status-indicator .status-text');
        const online = await checkConnection();
        if (dot) dot.classList.toggle('connected', online);
        if (text) text.textContent = online ? 'Connected' : 'Local Mode';
        if (!online) return;
        try {
            const remote = (await listDroneEnvironments()).filter(validateEnvironment);
            const local = readSavedEnvironments();
            const byId = new Map(remote.map(item => [item.id, item]));
            for (const item of local) {
                if (!byId.has(item.id)) {
                    byId.set(item.id, item);
                    saveDroneEnvironment(item).catch(() => {});
                }
            }
            persistSavedEnvironments([...byId.values()]);
            this.renderSavedEnvironments();
        } catch {
            // Keep localStorage environments when backend list fails
        }
    }

    loadSavedEnvironment(index) {
        const environment = readSavedEnvironments()[index]; if (!environment) return;
        this.loadEnvironment(clone(environment)); this.fitEnvironment(true); this.status(`${environment.name} loaded from saved environments.`); this.setTab('project');
    }

    async saveEnvironment() {
        if (!validateEnvironment(this.environment)) { this.status('The current environment cannot be saved.', true); return; }
        const saved = readSavedEnvironments(); const snapshot = clone(this.environment);
        const index = saved.findIndex(environment => environment.id === snapshot.id);
        if (index >= 0) saved[index] = snapshot; else saved.push(snapshot);
        persistSavedEnvironments(saved); this.renderSavedEnvironments();
        try {
            const persisted = await saveDroneEnvironment(snapshot);
            const updated = readSavedEnvironments();
            const pos = updated.findIndex(item => item.id === persisted.id);
            if (pos >= 0) updated[pos] = persisted; else updated.push(persisted);
            persistSavedEnvironments(updated);
            this.environment.createdAt = persisted.createdAt;
            this.environment.updatedAt = persisted.updatedAt;
            this.renderSavedEnvironments();
            this.status(`${snapshot.name} saved to Project & backend.`);
        } catch {
            this.status(`${snapshot.name} saved locally.`);
        }
    }

    async renameSavedEnvironment(index) {
        const saved = readSavedEnvironments(); const environment = saved[index]; if (!environment) return;
        const name = window.prompt('Environment name', environment.name); if (!name?.trim()) return;
        environment.name = name.trim(); persistSavedEnvironments(saved);
        if (this.environment.id === environment.id) { this.environment.name = environment.name; this.renderEnvironment(); }
        this.renderSavedEnvironments();
        try {
            await updateDroneEnvironment(environment.id, environment);
            this.status(`${environment.name} renamed.`);
        } catch {
            this.status(`${environment.name} renamed locally.`);
        }
    }

    async deleteSavedEnvironment(index) {
        const saved = readSavedEnvironments(); const environment = saved[index]; if (!environment || !window.confirm(`Delete ${environment.name}?`)) return;
        saved.splice(index, 1); persistSavedEnvironments(saved); this.renderSavedEnvironments();
        try {
            await deleteDroneEnvironment(environment.id);
            this.status(`${environment.name} deleted.`);
        } catch {
            this.status(`${environment.name} deleted locally.`);
        }
    }

    createNewEnvironment() {
        const name = document.querySelector('#new-environment-name')?.value.trim() || 'New Drone Environment'; const width = Math.max(10, Number(document.querySelector('#new-environment-width')?.value) || 100); const depth = Math.max(10, Number(document.querySelector('#new-environment-depth')?.value) || 100); const maxAltitude = Math.max(1, Number(document.querySelector('#new-environment-altitude')?.value) || 120);
        this.loadEnvironment(createEnvironment({ name, ground: { width, depth, maxAltitude } })); this.fitEnvironment(true); this.renderEnvironment(); this.status(`${name} created. Save it from the Project tab when ready.`);
    }

    renderAssetLibrary() {
        const root = document.querySelector('#asset-library-categories'); const search = document.querySelector('#asset-search'); const status = document.querySelector('#asset-library-status'); if (!root) return;
        root.addEventListener('click', event => { const button = event.target.closest('[data-object-type]'); if (button && root.contains(button)) { root.querySelectorAll('.library-item.is-selected').forEach(item => item.classList.remove('is-selected')); button.classList.add('is-selected'); this.beginPlacement(button.dataset.objectType); } });
        const render = () => {
            const query = (search?.value || '').trim().toLowerCase(); root.replaceChildren();
            const proceduralSection = document.querySelector('[data-category="procedural-assets"]'); if (proceduralSection) proceduralSection.hidden = Boolean(query);
            const imported = [...LIBRARY_ASSETS, ...ROAD_ASSETS];
            const procedural = [...document.querySelectorAll('#assets-pane [data-object-type]:not(.imported-library-item)')].map(button => ({ type: button.dataset.objectType, name: button.querySelector('b')?.textContent || button.dataset.objectType, sourcePack: 'Procedural Assets', category: button.querySelector('small')?.textContent || '' }));
            const matches = asset => !query || JSON.stringify(asset).toLowerCase().includes(query);
            const renderAsset = asset => {
                const button = document.createElement('button'); button.type = 'button'; button.className = 'library-item imported-library-item'; button.dataset.objectType = asset.type; button.title = `Place ${asset.name}`;
                const fallback = () => { const placeholder = document.createElement('span'); placeholder.className = 'asset-thumbnail asset-thumbnail-empty'; placeholder.setAttribute('aria-label', 'Preview unavailable'); placeholder.textContent = '—'; return placeholder; };
                const thumb = asset.previewPath ? document.createElement('img') : fallback();
                if (asset.previewPath) { thumb.className = 'asset-thumbnail'; thumb.alt = ''; thumb.loading = 'lazy'; thumb.src = asset.previewPath; thumb.addEventListener('error', () => thumb.replaceWith(fallback()), { once: true }); }
                const details = document.createElement('span'); const name = document.createElement('b'); name.textContent = asset.name; const pack = document.createElement('small'); pack.textContent = asset.sourcePack; details.append(name, pack);
                const add = document.createElement('i'); add.textContent = '+'; button.append(thumb, details, add); return button;
            };
            const appendAssetGroups = (container, assets, forceOpen = false) => {
                const groups = new Map(); assets.forEach(asset => { const label = asset.subcategory || asset.category || 'Other'; if (!groups.has(label)) groups.set(label, []); groups.get(label).push(asset); });
                if (groups.size === 1) { assets.forEach(asset => container.append(renderAsset(asset))); return; }
                groups.forEach((groupAssets, label) => { const subcategory = document.createElement('details'); subcategory.className = 'asset-subcategory'; subcategory.open = forceOpen; const summary = document.createElement('summary'); summary.textContent = `${label} (${groupAssets.length})`; const items = document.createElement('div'); items.className = 'category-items'; groupAssets.forEach(asset => items.append(renderAsset(asset))); subcategory.append(summary, items); container.append(subcategory); });
            };
            let visible = 0;
            if (query) {
                SOURCE_PACKS.forEach(pack => { const assets = imported.filter(asset => asset.sourcePack === pack && matches(asset)); if (!assets.length) return; const details = document.createElement('details'); details.className = 'asset-category'; details.open = true; const summary = document.createElement('summary'); summary.innerHTML = `<span>${pack} (${imported.filter(asset => asset.sourcePack === pack).length})</span><b>⌄</b>`; const items = document.createElement('div'); items.className = 'category-items'; assets.forEach(() => { visible += 1; }); appendAssetGroups(items, assets, true); details.append(summary, items); root.append(details); });
                const proceduralMatches = procedural.filter(matches); if (proceduralMatches.length) { const details = document.createElement('details'); details.className = 'asset-category'; details.open = true; const summary = document.createElement('summary'); summary.innerHTML = `<span>Procedural Assets (${procedural.length})</span><b>⌄</b>`; const items = document.createElement('div'); items.className = 'category-items'; proceduralMatches.forEach(asset => { const source = document.querySelector(`[data-object-type="${asset.type}"]`); if (source) { visible += 1; const button = source.cloneNode(true); button.classList.add('search-result'); items.append(button); } }); details.append(summary, items); root.append(details); }
            } else SOURCE_PACKS.forEach(pack => { const assets = imported.filter(asset => asset.sourcePack === pack); const details = document.createElement('details'); details.className = 'asset-category'; details.dataset.sourcePack = pack; const summary = document.createElement('summary'); summary.innerHTML = `<span>${pack} (${assets.length})</span><b>⌄</b>`; const items = document.createElement('div'); items.className = 'category-items'; appendAssetGroups(items, assets); details.append(summary, items); root.append(details); });
            if (status) status.textContent = query ? `${visible} matching assets` : `${imported.length} imported GLB assets available`;
        };
        search?.addEventListener('input', render); render();
    }

    resolveAssetMesh(record, placeholder) {
        if (!record.assetId) return Promise.resolve(null);
        return this.assetManager.hydrate(record, placeholder).then(mesh => {
            applyRecordToMesh(mesh, record);
            if (this.placement?.mesh === placeholder) {
                this.placement.mesh = mesh;
                this.placement.loading = false;
                this.status(`${record.name} ready. Click the ground to place or press Escape to cancel.`);
            }
            if (this.meshes.get(record.id) === placeholder) this.meshes.set(record.id, mesh);
            if (this.selected?.id === record.id) this.activateTransform();
            return mesh;
        }).catch(error => {
            const message = `Could not load ${record.name}: ${error.message}`;
            const isPlacement = this.placement?.mesh === placeholder;
            placeholder.removeFromParent();
            if (isPlacement) {
                this.placement = null;
                this.viewport.classList.remove('is-placement');
                document.querySelector('#placement-banner').hidden = true;
                this.controls.enabled = true;
            } else if (this.meshes.get(record.id) === placeholder) {
                const errMesh = this.assetManager.createErrorPlaceholder(record, error.message);
                applyRecordToMesh(errMesh, record);
                this.objectsGroup.add(errMesh);
                this.meshes.set(record.id, errMesh);
                if (this.selected?.id === record.id) this.activateTransform();
            }
            this.status(message, true);
            return null;
        });
    }

    createManagementUi() {
        document.querySelector('#object-menu').addEventListener('click', () => this.closeDropdown('object-dropdown'));
        document.querySelector('#delete-object').addEventListener('click', () => this.deleteSelected());
        document.querySelector('#view-dropdown').addEventListener('click', event => { if (event.target.closest('button')) this.closeDropdown('view-dropdown'); });
        document.querySelector('#camera-preset').addEventListener('change', () => this.closeDropdown('view-dropdown'));
        const toolbar = document.querySelector('#object-menu');
        [['duplicate-object', 'Duplicate', 'Ctrl+D'], ['copy-object', 'Copy', 'Ctrl+C'], ['paste-object', 'Paste', 'Ctrl+V'], ['group-objects', 'Group', 'Ctrl+G'], ['ungroup-objects', 'Ungroup', '']].forEach(([id, label, shortcut]) => { const button = document.createElement('button'); button.id = id; button.className = 'tool-button management-tool'; button.title = shortcut ? `${label} (${shortcut})` : label; button.textContent = label; toolbar.append(button); button.addEventListener('click', () => ({ 'duplicate-object': () => this.duplicateSelection(), 'copy-object': () => this.copySelection(), 'paste-object': () => this.pasteSelection(), 'group-objects': () => this.groupSelection(), 'ungroup-objects': () => this.ungroupSelection() }[id])()); });
        const pane = document.querySelector('#inspector-pane'); const multi = document.createElement('section'); multi.id = 'multi-inspector'; multi.className = 'inspector-form'; multi.hidden = true; multi.innerHTML = '<div class="panel-heading"><div><p class="eyebrow">MULTI-SELECTION</p><h2>Selection</h2></div></div><p class="selection-summary">Multiple objects selected. Transform tools apply to the complete selection.</p>'; pane.append(multi);
        const group = document.createElement('section'); group.id = 'group-inspector'; group.className = 'inspector-form'; group.hidden = true; group.innerHTML = '<div class="panel-heading"><div><p class="eyebrow">GROUP</p><h2>Group Properties</h2></div></div><label>Group name<input id="group-name" type="text"></label><p class="selection-summary">Group transforms preserve each object\'s identity and relative position.</p><button type="button" id="delete-group" class="button button-danger full-width">Delete group and objects</button>'; pane.append(group); group.querySelector('#group-name').addEventListener('input', event => { const record = getGroup(this.environment, this.selectedGroupId); if (record) { record.name = event.target.value; this.renderHierarchy(); } }); group.querySelector('#delete-group').addEventListener('click', () => this.deleteSelected());
    }

    createGroundContactIndicator() { const geometry = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-.5, 0, -.5), new THREE.Vector3(.5, 0, -.5), new THREE.Vector3(.5, 0, .5), new THREE.Vector3(-.5, 0, .5)]); this.groundContact = new THREE.LineLoop(geometry, new THREE.LineBasicMaterial({ color: 0x65c18c, transparent: true, opacity: .72 })); this.groundContact.position.y = .04; this.groundContact.visible = false; this.scene.add(this.groundContact); }
    createFitEnvironmentControl() { const menu = document.querySelector('#view-dropdown .toolbar-menu'); const button = document.createElement('button'); button.id = 'fit-environment'; button.className = 'tool-button'; button.type = 'button'; button.textContent = 'Fit Environment'; menu.append(button); button.addEventListener('click', () => { this.fitEnvironment(); this.closeDropdown('view-dropdown'); }); const groundButton = document.createElement('button'); groundButton.id = 'place-on-ground'; groundButton.className = 'button full-width'; groundButton.type = 'button'; groundButton.textContent = 'Place on Ground'; document.querySelector('#object-inspector').append(groundButton); groundButton.addEventListener('click', () => this.placeOnGround()); }
    setTab(tab) { document.querySelectorAll('[data-tab]').forEach(button => { const active = button.dataset.tab === tab; button.classList.toggle('is-active', active); button.setAttribute('aria-selected', String(active)); }); document.querySelector('#assets-pane').hidden = tab !== 'assets'; document.querySelector('#inspector-pane').hidden = tab !== 'inspector'; document.querySelector('#project-pane').hidden = tab !== 'project'; this.rendererHandle.resize(); this.updateCameraBounds(); }
    setGrid(visible) { this.environment.gridVisible = Boolean(visible); this.environmentVisuals.setGridVisible(this.environment.gridVisible); document.querySelector('#grid-toggle').checked = this.environment.gridVisible; }
    beginPlacement(type) { this.cancelPlacement(); const previewRecord = { id: 'placement-preview', ...this.makePreviewRecord(type) }; const asset = getAnyAsset(type, ROAD_ASSETS); const mesh = asset ? this.assetManager.makePreview(previewRecord) : createObjectMesh(previewRecord, this.assetManager); this.placement = { type, record: previewRecord, mesh, loading: Boolean(asset) }; this.scene.add(mesh); if (asset) this.resolveAssetMesh(previewRecord, mesh).catch(() => {}); else mesh.traverse(child => { if (child.material) { child.material = child.material.clone(); child.material.transparent = true; child.material.opacity = 0.35; child.material.depthWrite = false; } }); this.viewport.classList.add('is-placement'); document.querySelector('#placement-banner').hidden = false; this.controls.enabled = false; this.status(`Placing ${previewRecord.name}. Click the ground to confirm or press Escape to cancel.`); }
    makePreviewRecord(type) { const asset = getAnyAsset(type, ROAD_ASSETS); if (asset) return { name: asset.name, type: asset.type, category: asset.category === 'obstacles' ? 'obstacle' : 'structure', assetId: asset.id, assetPath: asset.path, assetCategory: asset.category, position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, scale: { x: 1, y: 1, z: 1 }, dimensions: { width: asset.dimensions[0], height: Math.max(asset.dimensions[1], 0.05), depth: asset.dimensions[2] }, visible: true, properties: {} }; const dimensions = { building: [12, 12, 12], warehouse: [18, 7, 12], tower: [6, 26, 6], wall: [20, 5, 2], 'box-obstacle': [5, 5, 5], 'cylinder-obstacle': [5, 7, 5], 'sphere-obstacle': [6, 6, 6], 'no-fly-zone': [18, .25, 12], 'restricted-boundary': [22, .2, 16], 'spawn-point': [2, 2, 2], 'landing-point': [2, 2, 2], 'tree-deciduous': [8, 20, 8], 'road-straight': [20, 0.5, 5], 'road-curve': [15, 0.5, 5], 't-junction': [10, 0.5, 5], 'crossroad': [12, 0.5, 5], 'path-pedestrian': [10, 0.3, 3] }[type] || [4, 4, 4]; const category = type.includes('obstacle') ? 'obstacle' : type.includes('zone') || type.includes('boundary') ? 'restricted' : type.includes('point') ? 'spawn' : 'structure'; let properties = {}; if (type === 'tree-deciduous') properties = { trunkDiameter: 2, canopyWidth: 6 }; else if (type === 'road-straight') properties = { surfaceType: 'asphalt' }; else if (type === 'road-curve') properties = { radius: 10, width: 5, span: Math.PI / 2, direction: 'right', surfaceType: 'asphalt' }; else if (type === 't-junction') properties = { armLength: 10, armWidth: 5, surfaceType: 'asphalt' }; else if (type === 'crossroad') properties = { armLength: 12, armWidth: 5, intersectionSize: 5, surfaceType: 'asphalt' }; else if (type === 'path-pedestrian') properties = { surfaceType: 'concrete' }; return { name: type.replaceAll('-', ' ').replace(/\b\w/g, letter => letter.toUpperCase()), type, category, position: { x: 0, y: dimensions[1] / 2, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, scale: { x: 1, y: 1, z: 1 }, dimensions: { width: dimensions[0], height: dimensions[1], depth: dimensions[2] }, visible: true, properties }; }
    updatePlacement(event) { if (!this.placement) return; const rect = this.viewport.getBoundingClientRect(); this.pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1); this.groundRaycaster.setFromCamera(this.pointer, this.cameraManager.camera); const hit = this.groundRaycaster.ray.intersectPlane(this.groundPlane, this.placementPoint); if (!hit) return; const record = this.placement.record; const xLimit = Math.max(0, this.environment.ground.width / 2 - record.dimensions.width / 2); const zLimit = Math.max(0, this.environment.ground.depth / 2 - record.dimensions.depth / 2); record.position.x = THREE.MathUtils.clamp(this.snap(this.placementPoint.x), -xLimit, xLimit); record.position.z = THREE.MathUtils.clamp(this.snap(this.placementPoint.z), -zLimit, zLimit); record.position.y = record.assetId ? 0 : record.type.includes('zone') || record.type.includes('boundary') ? .12 : record.dimensions.height / 2; applyRecordToMesh(this.placement.mesh, record); }
    confirmPlacement() { if (!this.placement) return; if (this.placement.loading) { this.status(`Loading ${this.placement.record.name}; wait for the model before placing it.`); return; } const { type, record, mesh } = this.placement; const object = addObject(this.environment, type, { name: record.name, position: { ...record.position }, dimensions: { ...record.dimensions }, assetId: record.assetId, assetPath: record.assetPath, assetCategory: record.assetCategory, properties: { ...record.properties } }); mesh.removeFromParent(); const actual = createObjectMesh(object, this.assetManager); this.meshes.set(object.id, actual); this.objectsGroup.add(actual); if (object.assetId) this.resolveAssetMesh(object, actual).catch(() => {}); this.placement = null; this.viewport.classList.remove('is-placement'); document.querySelector('#placement-banner').hidden = true; this.controls.enabled = true; this.select(object); this.status(`${object.name} placed in the environment.`); }
    cancelPlacement() { if (!this.placement) return; this.placement.mesh.removeFromParent(); this.placement = null; this.viewport.classList.remove('is-placement'); document.querySelector('#placement-banner').hidden = true; this.controls.enabled = true; this.status('Placement cancelled.'); }

    clearPivot() { if (!this.activePivot) return; [...this.activePivot.children].forEach(mesh => this.objectsGroup.attach(mesh)); this.activePivot.removeFromParent(); this.activePivot = null; }
    activateTransform() { this.clearPivot(); if (!this.selectionIds.length) { this.transform.detach(); return; } if (this.selectionIds.length === 1 && !this.selectedGroupId) { this.transform.attach(this.meshes.get(this.selectionIds[0])); this.transform.setMode(this.mode); return; } const pivot = new THREE.Group(); pivot.name = this.selectedGroupId ? 'group-transform-pivot' : 'multi-selection-pivot'; const points = this.selectionIds.map(id => this.meshes.get(id).getWorldPosition(new THREE.Vector3())); const center = points.reduce((sum, point) => sum.add(point), new THREE.Vector3()).multiplyScalar(1 / points.length); pivot.position.copy(center); this.scene.add(pivot); this.selectionIds.forEach(id => pivot.attach(this.meshes.get(id))); this.activePivot = pivot; this.transform.attach(pivot); this.transform.setMode(this.mode); }
    select(record, event = {}) { const id = record?.id; if (!id) { if (!event.ctrlKey) this.clearSelection(); return; } this.selectedGroupId = null; if (event.ctrlKey) { this.selectionIds = this.selectionIds.includes(id) ? this.selectionIds.filter(selectedId => selectedId !== id) : [...this.selectionIds, id]; } else this.selectionIds = [id]; this.selected = getObject(this.environment, this.selectionIds[0]) || null; this.activateTransform(); if (!event.hierarchy) this.setTab(this.selectionIds.length ? 'inspector' : 'assets'); this.renderInspector(); this.renderHierarchy(); this.updateActions(); this.boundaryState(); }
    selectGroup(group) { this.clearPivot(); this.selectedGroupId = group.id; this.selectionIds = [...group.objectIds]; this.selected = getObject(this.environment, this.selectionIds[0]); this.activateTransform(); this.setTab('inspector'); this.renderInspector(); this.renderHierarchy(); this.updateActions(); }
    clearSelection() { this.clearPivot(); this.transform.detach(); this.selected = null; this.selectionIds = []; this.selectedGroupId = null; this.setTab('assets'); this.renderInspector(); this.renderHierarchy(); this.updateActions(); this.updateGroundContact(); }
    setTool(tool) { this.mode = tool === 'select' ? 'translate' : tool; this.transform.setMode(this.mode); document.querySelectorAll('[data-tool]').forEach(button => button.classList.toggle('is-active', button.dataset.tool === tool)); }
    snap(value) { return this.snapEnabled ? Math.round(value / this.snapInterval) * this.snapInterval : value; }
    snapPosition(position) { return { x: this.snap(position.x), y: this.snap(position.y), z: this.snap(position.z) }; }
    syncFromMesh() { if (!this.selectionIds.length) return; if (this.activePivot) this.selectionIds.forEach(id => { const mesh = this.meshes.get(id); const position = mesh.getWorldPosition(new THREE.Vector3()); const snapped = this.snapPosition(position); const quaternion = mesh.getWorldQuaternion(new THREE.Quaternion()); const rotation = new THREE.Euler().setFromQuaternion(quaternion); const scale = mesh.getWorldScale(new THREE.Vector3()); const object = getObject(this.environment, id); object.position = { ...snapped }; object.rotation = { x: rotation.x, y: rotation.y, z: rotation.z }; object.scale = { x: scale.x, y: scale.y, z: scale.z }; }); else { const mesh = this.meshes.get(this.selectionIds[0]); const position = this.snapPosition(mesh.position); mesh.position.set(position.x, position.y, position.z); updateRecordFromMesh(this.selected, mesh); this.selected.position = { ...position }; } if (this.selectedGroupId) { const group = getGroup(this.environment, this.selectedGroupId); group.position = { x: this.activePivot.position.x, y: this.activePivot.position.y, z: this.activePivot.position.z }; group.rotation = { x: this.activePivot.rotation.x, y: this.activePivot.rotation.y, z: this.activePivot.rotation.z }; } this.renderInspector(); this.renderHierarchy(); this.boundaryState(); }
    placeOnGround({ all = false } = {}) { this.clearPivot(); const ids = all ? this.environment.objects.map(object => object.id) : this.selectedGroupId ? getGroup(this.environment, this.selectedGroupId)?.objectIds || [] : this.selectionIds; if (!ids.length) { this.status(all ? 'No objects are available to place on the ground.' : 'Select one or more objects first.'); return; } let moved = 0; ids.forEach(id => { const record = getObject(this.environment, id); const mesh = this.meshes.get(id); if (!record || !mesh) return; mesh.updateMatrixWorld(true); const bounds = new THREE.Box3().setFromObject(mesh); mesh.position.y -= bounds.min.y; mesh.updateMatrixWorld(true); updateRecordFromMesh(record, mesh); moved += 1; }); this.activateTransform(); this.renderInspector(); this.renderHierarchy(); this.boundaryState(); this.status(`${moved} object${moved === 1 ? '' : 's'} placed on the ground.`); }
    updateGroundContact() { if (!this.selected || this.selectionIds.length !== 1 || this.selectedGroupId) { this.groundContact.visible = false; return; } const mesh = this.meshes.get(this.selected.id); mesh.updateMatrixWorld(true); const bounds = new THREE.Box3().setFromObject(mesh); const epsilon = .02; const color = bounds.min.y < -epsilon ? 0xff625d : Math.abs(bounds.min.y) <= epsilon ? 0x65c18c : 0xf0b45c; this.groundContact.material.color.setHex(color); this.groundContact.position.set((bounds.min.x + bounds.max.x) / 2, .04, (bounds.min.z + bounds.max.z) / 2); this.groundContact.scale.set(Math.max(bounds.max.x - bounds.min.x, .25), 1, Math.max(bounds.max.z - bounds.min.z, .25)); this.groundContact.visible = true; }
    applyRecordAndRefresh() { applyRecordToMesh(this.meshes.get(this.selected.id), this.selected); this.renderInspector(); this.renderHierarchy(); this.boundaryState(); }
    disposeMesh(mesh) { mesh?.traverse(child => { child.geometry?.dispose(); if (Array.isArray(child.material)) child.material.forEach(material => material.dispose()); else child.material?.dispose(); }); }
    replaceSelectedMesh() { const oldMesh = this.meshes.get(this.selected.id); const replacement = createObjectMesh(this.selected, this.assetManager); this.disposeMesh(oldMesh); oldMesh?.removeFromParent(); this.meshes.set(this.selected.id, replacement); this.objectsGroup.add(replacement); if (this.selected.assetId) this.resolveAssetMesh(this.selected, replacement); this.activateTransform(); }
    updateInspector(event) { if (!this.selected || !event.target.dataset.field || this.selectionIds.length !== 1 || this.selectedGroupId) return; const [group, key] = event.target.dataset.field.split('.'); if (group === 'name') this.selected.name = event.target.value; else if (group === 'visible') this.selected.visible = event.target.checked; else if (group === 'properties' && typeof this.selected.properties?.[key] === 'string') this.selected.properties[key] = event.target.value; else { const value = Number(event.target.value); if (!Number.isFinite(value)) return; this.selected[group][key] = group === 'position' && this.snapEnabled ? this.snap(value) : value; } if (group === 'dimensions' || group === 'properties') this.replaceSelectedMesh(); else applyRecordToMesh(this.meshes.get(this.selected.id), this.selected); this.renderHierarchy(); this.boundaryState(); }

    copySelection() { if (!this.selectionIds.length) return; this.clipboard = this.selectionIds.map(id => clone(getObject(this.environment, id))); this.updateActions(); this.status(`${this.clipboard.length} object${this.clipboard.length === 1 ? '' : 's'} copied.`); }
    pasteSelection() { if (!this.clipboard.length) return; const pasted = this.clipboard.map(record => addObject(this.environment, record.type, { name: `${record.name} copy`, position: { x: record.position.x + 2, y: record.position.y, z: record.position.z + 2 }, rotation: clone(record.rotation), scale: clone(record.scale), dimensions: clone(record.dimensions), visible: record.visible, properties: clone(record.properties), assetId: record.assetId, assetPath: record.assetPath, assetCategory: record.assetCategory })); pasted.forEach(record => { const mesh = createObjectMesh(record, this.assetManager); this.meshes.set(record.id, mesh); this.objectsGroup.add(mesh); if (record.assetId) this.resolveAssetMesh(record, mesh); }); this.selectionIds = pasted.map(record => record.id); this.selected = pasted[0]; this.selectedGroupId = null; this.activateTransform(); this.setTab('inspector'); this.renderInspector(); this.renderHierarchy(); this.updateActions(); this.status(`${pasted.length} object${pasted.length === 1 ? '' : 's'} pasted.`); }
    duplicateSelection() { if (!this.selectionIds.length) return; this.copySelection(); this.pasteSelection(); }
    groupSelection() { if (this.selectionIds.length < 2 || this.selectedGroupId) return; const worldPositions = this.selectionIds.map(id => this.meshes.get(id).getWorldPosition(new THREE.Vector3())); const group = addGroup(this.environment, this.selectionIds, { name: `Group ${this.environment.groups.length + 1}` }); if (!group) return; group.position = worldPositions.reduce((sum, point) => sum.add(point), new THREE.Vector3()).multiplyScalar(1 / worldPositions.length); this.selectGroup(group); this.status(`${group.name} created.`); }
    ungroupSelection() { if (!this.selectedGroupId) return; const groupId = this.selectedGroupId; removeGroup(this.environment, groupId); this.selectedGroupId = null; this.activateTransform(); this.renderInspector(); this.renderHierarchy(); this.updateActions(); this.status('Group removed; objects retained.'); }
    deleteSelected() { if (!this.selectionIds.length) return; const ids = [...this.selectionIds]; ids.forEach(id => { removeObject(this.environment, id); const mesh = this.meshes.get(id); this.disposeMesh(mesh); mesh?.removeFromParent(); this.meshes.delete(id); }); if (this.selectedGroupId) removeGroup(this.environment, this.selectedGroupId); this.clearSelection(); this.status('Selection removed.'); }
    updateActions() { const hasSelection = this.selectionIds.length > 0; const multi = this.selectionIds.length > 1 && !this.selectedGroupId; const group = Boolean(this.selectedGroupId); const states = { 'duplicate-object': !hasSelection, 'copy-object': !hasSelection, 'paste-object': !this.clipboard.length, 'group-objects': !multi, 'ungroup-objects': !group, 'delete-object': !hasSelection, 'remove-object': !hasSelection, 'place-on-ground': !hasSelection, 'place-selected-on-ground': !hasSelection, 'place-all-on-ground': !this.environment.objects.length }; Object.entries(states).forEach(([id, disabled]) => { const button = document.querySelector(`#${id}`); if (button) button.disabled = disabled; }); this.formatInspectorValues(); }
    formatInspectorValues() { document.querySelectorAll('#object-inspector input[data-inspector-value]').forEach(input => { if (document.activeElement === input || !/^(position|rotation|scale)\./.test(input.dataset.inspectorValue)) return; const value = Number(input.value); if (Number.isFinite(value)) input.value = value.toFixed(2); }); }
    renderInspector() { const record = this.selected; const env = document.querySelector('#environment-settings'); const object = document.querySelector('#object-inspector'); const multi = document.querySelector('#multi-inspector'); const group = document.querySelector('#group-inspector'); env.hidden = Boolean(record); object.hidden = !record || this.selectionIds.length !== 1 || Boolean(this.selectedGroupId); multi.hidden = !(this.selectionIds.length > 1 && !this.selectedGroupId); group.hidden = !this.selectedGroupId; document.querySelectorAll('.asset-properties').forEach(section => { section.hidden = !record || !section.dataset.propertyTypes.split(/\s+/).includes(record.type); }); if (!record) { this.renderEnvironment(); return; } if (this.selectedGroupId) { document.querySelector('#group-name').value = getGroup(this.environment, this.selectedGroupId).name; return; } if (this.selectionIds.length !== 1) return; document.querySelectorAll('[data-inspector-value]').forEach(input => { const [field, key] = input.dataset.inspectorValue.split('.'); if (field === 'name') input.value = record.name; else if (field === 'visible') input.checked = record.visible; else if (field === 'properties' && record.properties) input.value = record.properties[key] ?? ''; else if (document.activeElement !== input) input.value = record[field] ? record[field][key] !== undefined ? record[field][key] : '' : ''; }); document.querySelector('#selected-name-heading').textContent = record.name; document.querySelector('#selected-type').textContent = record.type; this.formatInspectorValues(); }
    renderEnvironment() { document.querySelector('#environment-name').value = this.environment.name; document.querySelector('#ground-width').value = this.environment.ground.width; document.querySelector('#ground-depth').value = this.environment.ground.depth; document.querySelector('#ground-type').value = this.environment.ground.type || 'grid-only'; document.querySelector('#max-altitude').value = this.environment.ground.maxAltitude; document.querySelector('#grid-toggle').checked = this.environment.gridVisible; document.querySelector('#boundary-toggle').checked = this.environment.boundaryVisible; }
    renderHierarchy() { const container = document.querySelector('#scene-hierarchy'); if (!this.environment.objects.length) { container.innerHTML = '<p class="empty-hierarchy">No objects placed yet.</p>'; return; } const grouped = new Set(this.environment.groups.flatMap(group => group.objectIds)); const nodes = []; this.environment.groups.forEach(group => { const wrapper = document.createElement('div'); wrapper.className = 'hierarchy-group'; const button = document.createElement('button'); const expanded = this.groupExpanded.has(group.id); button.className = `hierarchy-item hierarchy-group-item${group.id === this.selectedGroupId ? ' is-selected' : ''}`; button.innerHTML = `<span class="hierarchy-icon">▰</span><span class="hierarchy-label">${group.name}<small class="hierarchy-type">${group.objectIds.length} objects</small></span><span class="hierarchy-caret dropdown-indicator" aria-expanded="${expanded}" aria-hidden="true"></span>`; button.addEventListener('click', () => this.selectGroup(group)); button.querySelector('.hierarchy-caret').addEventListener('click', event => { event.stopPropagation(); this.groupExpanded.has(group.id) ? this.groupExpanded.delete(group.id) : this.groupExpanded.add(group.id); this.renderHierarchy(); }); wrapper.append(button); if (expanded) group.objectIds.forEach(id => wrapper.append(this.hierarchyObject(getObject(this.environment, id), true))); nodes.push(wrapper); }); this.environment.objects.filter(object => !grouped.has(object.id)).forEach(object => nodes.push(this.hierarchyObject(object, false))); container.replaceChildren(...nodes); }
    hierarchyObject(object, nested) { const button = document.createElement('button'); button.className = `hierarchy-item${this.selectionIds.includes(object.id) ? ' is-selected' : ''}${nested ? ' is-nested' : ''}`; button.innerHTML = `<span class="hierarchy-icon">${ICONS[object.category] || ICONS.object}</span><span class="hierarchy-label">${object.name}<small class="hierarchy-type">${object.type}</small></span>`; button.addEventListener('click', event => this.select(object, { ctrlKey: event.ctrlKey, hierarchy: true })); return button; }
    boundaryState() { if (!this.selected) { this.updateGroundContact(); return; } const outside = Math.abs(this.selected.position.x) > this.environment.ground.width / 2 || Math.abs(this.selected.position.z) > this.environment.ground.depth / 2; document.querySelector('#object-inspector').classList.toggle('is-outside', outside); document.querySelector('#boundary-warning').hidden = !outside; this.updateGroundContact(); }
    updateSettings(event) { const field = event.target.dataset.field; if (!field) return; if (field === 'name') this.environment.name = event.target.value; else if (field === 'type') { this.environment.ground.type = event.target.value; this.environmentVisuals.setGroundType(this.environment.ground.type); } else if (['width', 'depth', 'maxAltitude'].includes(field)) { const minimum = field === 'maxAltitude' ? 1 : 10; this.environment.ground[field] = Math.max(minimum, Number(event.target.value) || minimum); if (field === 'width' || field === 'depth') { this.environmentVisuals.setDimensions(this.environment.ground.width, this.environment.ground.depth); this.updateCameraBounds(); } } }
    updateCameraBounds() {
        const width = Math.max(10, Number(this.environment.ground.width) || 10);
        const depth = Math.max(10, Number(this.environment.ground.depth) || 10);
        const groundRadius = Math.hypot(width, depth) / 2;
        const fitDistance = this.cameraManager.boundsDistance(width, depth);
        const maxDistance = THREE.MathUtils.clamp(fitDistance * 1.35, 65, 1200);
        const maxAltitude = Math.max(1, Number(this.environment.ground.maxAltitude) || 1);
        const sceneRadius = groundRadius + maxAltitude;
        this.controls.minDistance = 2;
        this.controls.maxDistance = maxDistance;
        this.cameraManager.camera.near = 0.1;
        this.cameraManager.camera.far = Math.max(250, maxDistance + sceneRadius + 40);
        this.cameraManager.camera.updateProjectionMatrix();
        this.scene.fog.near = Math.max(30, maxDistance * 0.45, groundRadius * 0.8);
        this.scene.fog.far = Math.max(this.scene.fog.near + 140, maxDistance + sceneRadius + 60);
    }
    fitEnvironment(instant = false) { this.updateCameraBounds(); this.cameraManager.fitBounds(this.environment.ground.width, this.environment.ground.depth); this.cameraTransition = !instant; this.controls.enabled = instant; if (instant) { this.cameraManager.camera.position.copy(this.cameraManager.destination); this.cameraManager.currentTarget.copy(this.cameraManager.targetDestination); this.cameraManager.camera.lookAt(this.cameraManager.currentTarget); this.controls.target.copy(this.cameraManager.currentTarget); this.controls.update(); } else this.controls.enabled = false; }
    closeDropdown(id) { document.querySelector(`#${id}`)?.removeAttribute('open'); }
    updateViewLabel(value) { const label = document.querySelector('#view-label'); if (label) label.textContent = ({ perspective: 'Perspective', top: 'Top', front: 'Front', side: 'Side' }[value] || 'Perspective'); }
    setCamera(preset, reset = false) { const active = reset ? 'perspective' : preset; if (reset) { this.fitEnvironment(true); document.querySelector('#camera-preset').value = active; this.updateViewLabel(active); return; } const view = active === 'perspective' ? 'environment-editor' : active; document.querySelector('#camera-preset').value = active; this.updateViewLabel(active); this.cameraTransition = false; this.cameraManager.reset(view); this.controls.target.copy(this.cameraManager.currentTarget); this.controls.update(); }
    frameSelected() { if (!this.selected) { this.status('Select an object before framing the camera.'); return; } const mesh = this.meshes.get(this.selected.id); mesh.updateMatrixWorld(true); const bounds = new THREE.Box3().setFromObject(mesh); const position = bounds.getCenter(new THREE.Vector3()); const distance = Math.min(this.controls.maxDistance, this.cameraManager.focusDistance(bounds.getSize(new THREE.Vector3()).length() / 2)); this.cameraManager.focus(position, distance); this.cameraTransition = true; this.controls.enabled = false; }
    loadEnvironment(value) { this.clearPivot(); this.meshes.forEach(mesh => { this.disposeMesh(mesh); mesh.removeFromParent(); }); this.meshes.clear(); this.environment = value; this.environment.ground.type ||= 'grid-only'; this.environment.groups ||= []; this.environment.objects.forEach(record => { const mesh = createObjectMesh(record, this.assetManager); this.meshes.set(record.id, mesh); this.objectsGroup.add(mesh); if (record.assetId) this.resolveAssetMesh(record, mesh); }); this.environmentVisuals.setDimensions(value.ground.width, value.ground.depth); this.environmentVisuals.setGroundType(value.ground.type); this.environmentVisuals.setGridVisible(value.gridVisible); this.environmentVisuals.setBoundaryVisible(value.boundaryVisible); this.updateCameraBounds(); this.clearSelection(); this.renderEnvironment(); }
    handleShortcut(event) { if (event.target.matches('input, textarea, select, [contenteditable="true"]')) return; if (event.key === 'Escape') { this.cancelPlacement(); return; } if (event.ctrlKey && event.key.toLowerCase() === 'c') { event.preventDefault(); this.copySelection(); return; } if (event.ctrlKey && event.key.toLowerCase() === 'v') { event.preventDefault(); this.pasteSelection(); return; } if (event.ctrlKey && event.key.toLowerCase() === 'd') { event.preventDefault(); this.duplicateSelection(); return; } if (event.ctrlKey && event.key.toLowerCase() === 'g') { event.preventDefault(); this.groupSelection(); return; } if (event.key.toLowerCase() === 'w') this.setTool('translate'); if (event.key.toLowerCase() === 'e') this.setTool('rotate'); if (event.key.toLowerCase() === 'r') this.setTool('scale'); if (event.key.toLowerCase() === 'f') this.frameSelected(); if (event.key === 'Delete') this.deleteSelected(); }
    status(message, error = false) { const node = document.querySelector('#environment-status'); node.textContent = message; node.classList.toggle('is-error', error); }
    loop() { if (this.cameraTransition) { this.cameraManager.update(); this.controls.target.copy(this.cameraManager.currentTarget); if (this.cameraManager.camera.position.distanceToSquared(this.cameraManager.destination) < .04 && this.cameraManager.currentTarget.distanceToSquared(this.cameraManager.targetDestination) < .04) { this.cameraTransition = false; this.controls.enabled = !this.transform.dragging; } } this.controls.update(); this.rendererHandle.renderer.render(this.scene, this.cameraManager.camera); this.animationFrame = requestAnimationFrame(() => this.loop()); }
}

new EnvironmentEditor();
