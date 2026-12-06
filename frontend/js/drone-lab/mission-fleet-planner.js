import * as THREE from 'three';
import { createRenderer } from './core/renderer.js';
import { CameraManager } from './core/camera-manager.js';
import { createControls } from './core/controls-manager.js';
import { EnvironmentManager } from './environment/environment-manager.js';
import { createObjectMesh } from './environment/object-factory.js';
import { ENVIRONMENT_TEMPLATES, createTemplateEnvironment } from './environment/environment-templates.js';
import { readEnvironmentFile } from './environment/environment-serializer.js';

const MISSION_KEY = 'drone-lab-mission-draft';
const SAVED_KEY = 'drone-lab-saved-missions';
const clone = value => structuredClone(value);
const defaultMission = () => ({ name: '', type: 'Search & Rescue', description: '', objective: '', environment: null, environmentSource: '', drones: [
    { id: 'DR-01', role: 'Search lead' }, { id: 'DR-02', role: 'Search support' }, { id: 'DR-03', role: 'Relay / mapping' },
], zones: [] });
let mission = readJson(MISSION_KEY) || defaultMission();
let savedMissions = readJson(SAVED_KEY) || [];
let currentPage = 'planner';
let plannerScene;
let missionScene;

function readJson(key) { try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; } }
function saveDraft() { localStorage.setItem(MISSION_KEY, JSON.stringify(mission)); document.querySelector('#draft-status').textContent = 'Draft saved locally'; renderSummary(); }
function makeId(prefix) { return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`; }

class EnvironmentPreview {
    constructor(element) {
        this.element = element; this.scene = new THREE.Scene(); this.scene.background = new THREE.Color(0x0d1518);
        this.scene.add(new THREE.HemisphereLight(0xdceff4, 0x18252c, 1.8)); const key = new THREE.DirectionalLight(0xffffff, 2.2); key.position.set(30, 55, 20); this.scene.add(key);
        this.rendererHandle = createRenderer(element); this.camera = new CameraManager(element.clientWidth / Math.max(element.clientHeight, 1)); this.camera.reset('missions');
        this.controls = createControls(this.camera.camera, this.rendererHandle.renderer.domElement); this.environmentVisuals = new EnvironmentManager(this.scene, { width: 100, depth: 100, boundaryVisible: true }); this.content = new THREE.Group(); this.scene.add(this.content); this.animation = requestAnimationFrame(() => this.loop());
    }
    loop() { this.camera.update(); this.rendererHandle.renderer.render(this.scene, this.camera.camera); this.animation = requestAnimationFrame(() => this.loop()); }
    load(value, drones = [], zones = []) {
        this.content.clear(); if (!value) return;
        this.environmentVisuals.setDimensions(value.ground.width, value.ground.depth); this.environmentVisuals.setGridVisible(value.gridVisible !== false); this.environmentVisuals.setBoundaryVisible(value.boundaryVisible !== false);
        value.objects.forEach(record => this.content.add(createObjectMesh(record)));
        const colors = [0x4bb8c8, 0xc6a15b, 0x83d9df, 0xf0d28a, 0x74a9d8];
        const droneGroup = new THREE.Group(); droneGroup.name = 'configured-fleet';
        drones.forEach((drone, index) => { const mesh = new THREE.Mesh(new THREE.SphereGeometry(1.15, 16, 10), new THREE.MeshStandardMaterial({ color: colors[index % colors.length], emissive: colors[index % colors.length], emissiveIntensity: .35 })); mesh.position.set((index - (drones.length - 1) / 2) * 4, 5, 0); droneGroup.add(mesh); });
        this.content.add(droneGroup);
        zones.forEach((zone, index) => { const material = new THREE.MeshBasicMaterial({ color: [0x4bb8c8, 0xc6a15b, 0x8e7ad8, 0x65c18c][index % 4], transparent: true, opacity: .2, wireframe: true }); const mesh = new THREE.Mesh(new THREE.BoxGeometry(18, .15, 14), material); mesh.position.set(((index % 3) - 1) * 24, .12, Math.floor(index / 3) * 20); this.content.add(mesh); });
        this.camera.fitBounds(value.ground.width, value.ground.depth, 1.1); this.controls.target?.set(0, 0, 0);
    }
    dispose() { cancelAnimationFrame(this.animation); this.controls.dispose?.(); this.rendererHandle.dispose(); this.environmentVisuals.dispose(); }
}

function setPage(page) { currentPage = page; document.querySelector('#mission-workspace').dataset.page = page; document.querySelectorAll('[data-page-panel]').forEach(panel => { panel.hidden = panel.dataset.pagePanel !== page; }); document.querySelectorAll('.mission-nav button').forEach(button => { const active = button.dataset.page === page; button.classList.toggle('is-active', active); button.setAttribute('aria-selected', String(active)); }); if (page === 'mission') renderMission(); }
function bindPageNav() { document.querySelectorAll('.mission-nav button').forEach(button => button.addEventListener('click', () => setPage(button.dataset.page))); }

function renderEnvironmentOptions() {
    const select = document.querySelector('#environment-select'); select.replaceChildren(new Option('Select an environment', ''));
    ENVIRONMENT_TEMPLATES.forEach(template => select.append(new Option(`${template.name} (template)`, `template:${template.id}`)));
    if (mission.environment && mission.environmentSource.startsWith('import:')) select.append(new Option(`${mission.environment.name} (imported)`, mission.environmentSource));
    select.value = mission.environmentSource.startsWith('template:') || mission.environmentSource.startsWith('import:') ? mission.environmentSource : '';
}
function selectEnvironment(source, value) { mission.environment = clone(value); mission.environmentSource = source; document.querySelector('#environment-status').textContent = `${value.name} loaded for planning.`; plannerScene?.load(mission.environment, mission.drones, mission.zones); saveDraft(); renderEnvironmentOptions(); }
function bindEnvironment() {
    document.querySelector('#environment-select').addEventListener('change', event => { if (!event.target.value) return; const [kind, id] = event.target.value.split(':'); if (kind === 'template') selectEnvironment(event.target.value, createTemplateEnvironment(id)); });
    document.querySelector('#environment-file')?.addEventListener('change', async event => { const file = event.target.files?.[0]; if (!file) return; try { selectEnvironment(`import:${file.name}`, await readEnvironmentFile(file)); } catch (error) { document.querySelector('#environment-status').textContent = error.message; } event.target.value = ''; });
}
function uniqueDroneId(value, index) { const base = value.trim() || `DR-${String(index + 1).padStart(2, '0')}`; let candidate = base; let suffix = 2; while (mission.drones.some((drone, droneIndex) => droneIndex !== index && drone.id === candidate)) candidate = `${base}-${suffix++}`; return candidate; }
function renderFleet() { const list = document.querySelector('#fleet-list'); list.replaceChildren(); mission.drones.forEach((drone, index) => { const row = document.createElement('div'); row.className = 'fleet-row'; row.innerHTML = `<input aria-label="Drone ${index + 1} ID" value="${drone.id}"><select aria-label="Drone ${index + 1} role"><option>Search lead</option><option>Search support</option><option>Relay / mapping</option><option>Medical payload</option></select><button type="button" aria-label="Remove drone">×</button>`; row.querySelector('select').value = drone.role; row.querySelector('input').addEventListener('input', event => { drone.id = uniqueDroneId(event.target.value, index); event.target.value = drone.id; saveDraft(); renderZones(); }); row.querySelector('select').addEventListener('change', event => { drone.role = event.target.value; saveDraft(); }); row.querySelector('button').addEventListener('click', () => { if (mission.drones.length > 3) { mission.drones.splice(index, 1); renderFleet(); renderZones(); saveDraft(); } }); list.append(row); }); document.querySelector('#fleet-count').textContent = mission.drones.length; document.querySelector('#add-drone').disabled = mission.drones.length >= 5; plannerScene?.load(mission.environment, mission.drones, mission.zones); }
function renderZones() { const list = document.querySelector('#zone-list'); list.replaceChildren(); mission.zones.forEach((zone, index) => { const row = document.createElement('div'); row.className = 'zone-row'; row.innerHTML = `<input aria-label="Zone name" value="${zone.name}"><select aria-label="Zone owner"></select><button type="button" aria-label="Remove zone">×</button>`; const select = row.querySelector('select'); mission.drones.forEach(drone => select.append(new Option(drone.id, drone.id))); select.value = zone.owner; row.querySelector('input').addEventListener('input', event => { zone.name = event.target.value; saveDraft(); }); select.addEventListener('change', event => { zone.owner = event.target.value; saveDraft(); renderSummary(); }); row.querySelector('button').addEventListener('click', () => { mission.zones.splice(index, 1); renderZones(); saveDraft(); }); list.append(row); }); plannerScene?.load(mission.environment, mission.drones, mission.zones); }
function addZone() { const owner = mission.drones[mission.zones.length % mission.drones.length]?.id || ''; mission.zones.push({ id: makeId('zone'), name: `Search zone ${mission.zones.length + 1}`, owner }); renderZones(); saveDraft(); }
function bindPlannerForms() { ['mission-name', 'mission-type', 'mission-description', 'mission-objective'].forEach(id => document.querySelector(`#${id}`).addEventListener('input', event => { const key = id.replace('mission-', ''); mission[key] = event.target.value; saveDraft(); })); document.querySelector('#add-drone').addEventListener('click', () => { if (mission.drones.length < 5) { mission.drones.push({ id: `DR-${String(mission.drones.length + 1).padStart(2, '0')}`, role: 'Search support' }); renderFleet(); renderZones(); saveDraft(); } }); document.querySelector('#add-zone').addEventListener('click', addZone); }
function populatePlanner() { document.querySelector('#mission-name').value = mission.name; document.querySelector('#mission-type').value = mission.type; document.querySelector('#mission-description').value = mission.description; document.querySelector('#mission-objective').value = mission.objective; renderEnvironmentOptions(); renderFleet(); renderZones(); if (mission.environment) { document.querySelector('#environment-status').textContent = `${mission.environment.name} loaded for planning.`; plannerScene?.load(mission.environment, mission.drones, mission.zones); } renderSummary(); }
function renderSummary() { const title = document.querySelector('#summary-title'); title.textContent = mission.name || 'No mission configured'; document.querySelector('#summary-copy').textContent = `${mission.environment?.name || 'No environment'} · ${mission.drones.length} drones · ${mission.zones.length} search zones`; }
function saveMission() { if (!mission.name.trim()) { mission.name = 'Untitled mission'; document.querySelector('#mission-name').value = mission.name; } const existing = savedMissions.findIndex(item => item.name === mission.name); const snapshot = clone({ ...mission, savedAt: new Date().toISOString() }); if (existing >= 0) savedMissions[existing] = snapshot; else savedMissions.push(snapshot); localStorage.setItem(SAVED_KEY, JSON.stringify(savedMissions)); saveDraft(); document.querySelector('#draft-status').textContent = 'Mission saved locally'; }
function openMissionDialog() { const select = document.querySelector('#saved-mission-select'); select.replaceChildren(new Option('Select a saved mission', '')); savedMissions.forEach((item, index) => select.append(new Option(`${item.name} · ${item.drones.length} drones`, String(index)))); document.querySelector('#saved-mission-empty').textContent = savedMissions.length ? '' : 'No saved missions. Save one in Planner first.'; document.querySelector('#mission-dialog').showModal(); }
function loadMission(index) { if (index === '') return; mission = clone(savedMissions[Number(index)]); localStorage.setItem(MISSION_KEY, JSON.stringify(mission)); populatePlanner(); setPage('mission'); }
function renderMission() { const hasMission = Boolean(mission.name && mission.environment); document.querySelector('#mission-empty').hidden = hasMission; document.querySelector('#mission-content').hidden = !hasMission; if (!hasMission) return; document.querySelector('#loaded-name').textContent = mission.name; document.querySelector('#loaded-environment').textContent = mission.environment.name; document.querySelector('#loaded-fleet').textContent = `${mission.drones.length} drones`; document.querySelector('#loaded-status').textContent = 'Configuration loaded'; missionScene?.load(mission.environment, mission.drones, mission.zones); const list = document.querySelector('#mission-drone-status'); list.replaceChildren(...mission.drones.map(drone => { const item = document.createElement('div'); item.innerHTML = `<span>${drone.id}</span><strong>Configured · ${drone.role}</strong>`; return item; })); }
function init() { bindPageNav(); bindEnvironment(); bindPlannerForms(); document.querySelector('#save-mission').addEventListener('click', saveMission); document.querySelector('#open-mission').addEventListener('click', openMissionDialog); document.querySelector('#load-mission').addEventListener('click', openMissionDialog); document.querySelector('#confirm-load-mission').addEventListener('click', event => { event.preventDefault(); const value = document.querySelector('#saved-mission-select').value; if (value !== '') { document.querySelector('#mission-dialog').close(); loadMission(value); } }); plannerScene = new EnvironmentPreview(document.querySelector('#planner-viewport')); missionScene = new EnvironmentPreview(document.querySelector('#mission-viewport')); populatePlanner(); }
init();
