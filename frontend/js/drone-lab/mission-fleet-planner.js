import {
    checkConnection,
    createDroneMission,
    deleteDroneMission,
    getDroneEnvironment,
    getDroneMission,
    getDroneMissionExecutionResults,
    getDroneMissionExecutionState,
    listDroneEnvironments,
    listDroneMissions,
    pauseDroneMissionExecution,
    resetDroneMissionExecution,
    resumeDroneMissionExecution,
    saveDroneEnvironment,
    startDroneMissionExecution,
    updateDroneMission,
    validateDroneMission,
} from '../api.js';
import { validateEnvironment } from './environment/environment-data.js';
import {
    MISSION_ROLES,
    clampPointToGround,
    createDefaultMission,
    defaultDroneStartPosition,
    normalizeMissionDraft,
    validateMissionConfig,
} from './missions/mission-state.js';
import { MissionViewport, droneColorCss, zoneColorCss } from './missions/mission-viewport.js';

const DRAFT_KEY = 'drone-lab-mission-draft';
const ACTIVE_MISSION_KEY = 'drone-lab-active-mission-id';
const ACTIVE_PAGE_KEY = 'drone-lab-mission-active-page';
const SAVED_ENVS_KEY = 'drone-lab-saved-environments';

const clone = value => structuredClone(value);

function escapeHtml(text) {
    return String(text ?? '')
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#39;');
}

function readJsonStorage(key) {
    try {
        return JSON.parse(localStorage.getItem(key) || 'null');
    } catch {
        return null;
    }
}

function readLocalSavedEnvironments() {
    const raw = readJsonStorage(SAVED_ENVS_KEY);
    return Array.isArray(raw) ? raw.filter(validateEnvironment) : [];
}

function makeId(prefix) {
    return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

let availableEnvironments = [];
let savedMissions = [];
let plannerEnvironment = null;
let loadedMission = null;
let loadedEnvironment = null;
let executionState = null;
let pollTimer = null;
let activePage = 'planner';
let pickTarget = null; // { kind: 'drone'|'zone', index: number }

let mission = normalizeMissionDraft(readJsonStorage(DRAFT_KEY) || createDefaultMission());
let plannerViewport = null;
let missionViewport = null;

function setDraftStatus(text, tone = '') {
    const el = document.querySelector('#draft-status');
    el.textContent = text;
    el.className = `draft-status${tone ? ` is-${tone}` : ''}`;
}

function setEnvironmentStatus(text, tone = '') {
    const el = document.querySelector('#environment-status');
    el.textContent = text;
    el.className = `inline-status${tone ? ` is-${tone}` : ''}`;
}

function saveDraftLocally() {
    localStorage.setItem(DRAFT_KEY, JSON.stringify(mission));
    if (mission.id) localStorage.setItem(ACTIVE_MISSION_KEY, mission.id);
    else localStorage.removeItem(ACTIVE_MISSION_KEY);
    renderSummary();
}

function showValidationErrors(errors = []) {
    const box = document.querySelector('#planner-validation');
    if (!errors.length) {
        box.hidden = true;
        box.replaceChildren();
        return;
    }
    box.hidden = false;
    box.innerHTML = `<strong>Resolve before saving:</strong><ul>${errors.map(err => `<li>${escapeHtml(err)}</li>`).join('')}</ul>`;
}

function setPage(page) {
    activePage = page === 'mission' ? 'mission' : 'planner';
    localStorage.setItem(ACTIVE_PAGE_KEY, activePage);
    document.querySelector('#mission-workspace').dataset.page = activePage;
    document.querySelectorAll('[data-page-panel]').forEach(panel => {
        panel.hidden = panel.dataset.pagePanel !== activePage;
    });
    document.querySelectorAll('.mission-nav button').forEach(button => {
        const isCurrent = button.dataset.page === activePage;
        button.classList.toggle('is-active', isCurrent);
        button.setAttribute('aria-selected', String(isCurrent));
    });
    if (activePage === 'planner') {
        plannerViewport?.resize();
    } else {
        missionViewport?.resize();
        renderMissionPage();
    }
}

async function discoverEnvironments({ preserveSelection = true } = {}) {
    setEnvironmentStatus('Discovering saved environments…');
    const online = await checkConnection();
    let backendEnvs = [];
    const localEnvs = readLocalSavedEnvironments();

    if (online) {
        try {
            backendEnvs = (await listDroneEnvironments()).filter(validateEnvironment);
            const byId = new Map(backendEnvs.map(env => [env.id, env]));
            for (const localEnv of localEnvs) {
                if (!byId.has(localEnv.id)) {
                    try {
                        const saved = await saveDroneEnvironment(localEnv);
                        byId.set(saved.id, saved);
                    } catch {
                        byId.set(localEnv.id, localEnv);
                    }
                }
            }
            availableEnvironments = [...byId.values()].sort((a, b) => a.name.localeCompare(b.name));
        } catch (err) {
            availableEnvironments = localEnvs;
            setEnvironmentStatus(`Backend error loading environments (${err.message}); showing local cache.`, 'error');
        }
    } else {
        availableEnvironments = localEnvs;
        if (localEnvs.length > 0) {
            setEnvironmentStatus('Backend offline — showing locally cached environments. Start backend to save/execute missions.', 'error');
        }
    }

    renderEnvironmentSelector();

    if (availableEnvironments.length === 0) {
        document.querySelector('#environment-empty-cta').hidden = false;
        document.querySelector('#environment-meta').hidden = true;
        setViewportState('#planner-viewport-empty', 'empty', 'Select a saved environment to preview it here.');
        setEnvironmentStatus('No saved environments found in Environment Builder.');
        plannerEnvironment = null;
        await plannerViewport?.loadEnvironment(null);
        return;
    }

    document.querySelector('#environment-empty-cta').hidden = true;
    const targetEnvId = preserveSelection && mission.environmentId && availableEnvironments.some(e => e.id === mission.environmentId)
        ? mission.environmentId
        : availableEnvironments[0].id;

    if (targetEnvId && (!plannerEnvironment || plannerEnvironment.id !== targetEnvId)) {
        await selectPlannerEnvironment(targetEnvId, { keepCoordinates: true });
    } else if (plannerEnvironment) {
        renderEnvironmentMeta(plannerEnvironment);
    }
}

function renderEnvironmentSelector() {
    const select = document.querySelector('#environment-select');
    if (availableEnvironments.length === 0) {
        select.replaceChildren(new Option('No saved environments available', ''));
        select.value = '';
        return;
    }
    select.replaceChildren(new Option('Select a saved environment', ''));
    availableEnvironments.forEach(env => {
        const w = env.ground?.width ?? 100;
        const d = env.ground?.depth ?? 100;
        const count = (env.objects || []).length;
        select.append(new Option(`${env.name} (${w}×${d}m · ${count} objects)`, env.id));
    });
    select.value = mission.environmentId && availableEnvironments.some(e => e.id === mission.environmentId)
        ? mission.environmentId
        : '';
}

function renderEnvironmentMeta(env) {
    const meta = document.querySelector('#environment-meta');
    if (!env) {
        meta.hidden = true;
        meta.replaceChildren();
        return;
    }
    const ground = env.ground || {};
    const pills = [
        ['Dimensions', `${ground.width || 100}m × ${ground.depth || 100}m`],
        ['Max Alt', `${ground.maxAltitude || 120}m`],
        ['Ground', ground.type || 'grid-only'],
        ['Objects', String((env.objects || []).length)],
        ['Restricted', String((env.restrictedZones || []).length)],
    ];
    meta.hidden = false;
    meta.innerHTML = pills.map(([k, v]) => `<span class="meta-pill">${escapeHtml(k)}: <strong>${escapeHtml(v)}</strong></span>`).join('');
}

async function selectPlannerEnvironment(envId, { keepCoordinates = false } = {}) {
    if (!envId) {
        mission.environmentId = '';
        mission.environmentMeta = null;
        plannerEnvironment = null;
        setViewportState('#planner-viewport-empty', 'empty', 'Select a saved environment to preview it here.');
        renderEnvironmentMeta(null);
        await plannerViewport?.loadEnvironment(null);
        refreshPlannerViewportOverlays();
        saveDraftLocally();
        return;
    }

    setEnvironmentStatus('Loading environment scene…');
    setViewportState('#planner-viewport-empty', 'loading', 'Loading environment…');
    let env = availableEnvironments.find(item => item.id === envId) || null;
    try {
        env = await getDroneEnvironment(envId);
    } catch {
        // Fallback to discovered cached object if backend unavailable
    }

    if (!env) {
        setEnvironmentStatus(`Failed to load environment '${envId}'.`, 'error');
        setViewportState('#planner-viewport-empty', 'error', 'Unable to load this environment.');
        return;
    }

    plannerEnvironment = clone(env);
    mission.environmentId = env.id;
    mission.environmentMeta = {
        id: env.id,
        name: env.name,
        ground: { ...env.ground },
        objectCount: (env.objects || []).length,
        updatedAt: env.updatedAt || null,
    };

    if (!keepCoordinates) {
        const alt = Math.min(mission.settings.flightAltitude, Number(env.ground?.maxAltitude) || 120);
        mission.settings.flightAltitude = alt;
        document.querySelector('#setting-altitude').value = alt;
        mission.drones.forEach((drone, index) => {
            const clamped = clampPointToGround(drone.startPosition.x, drone.startPosition.z, env);
            drone.startPosition = {
                x: clamped.x || defaultDroneStartPosition(index, mission.drones.length, env, alt).x,
                y: Math.min(Math.max(2, drone.startPosition.y || alt), Number(env.ground?.maxAltitude) || 120),
                z: clamped.z || defaultDroneStartPosition(index, mission.drones.length, env, alt).z,
            };
        });
        mission.zones.forEach(zone => {
            const clamped = clampPointToGround(zone.position.x, zone.position.z, env);
            zone.position.x = clamped.x;
            zone.position.z = clamped.z;
        });
        renderFleet();
        renderZones();
    }

    document.querySelector('#environment-select').value = env.id;
    renderEnvironmentMeta(env);
    let loadResult;
    try {
        loadResult = await plannerViewport.loadEnvironment(env, { fitCamera: true });
    } catch (error) {
        setViewportState('#planner-viewport-empty', 'error', 'Unable to render this environment.');
        setEnvironmentStatus(`Failed to render '${env.name}': ${error.message}`, 'error');
        return;
    }
    setViewportState('#planner-viewport-empty', 'ready');
    const { failedAssets } = loadResult;
    refreshPlannerViewportOverlays();

    if (failedAssets.length > 0) {
        setEnvironmentStatus(`${env.name} loaded (${failedAssets.length} asset(s) failed to load; showing placeholders).`, 'error');
    } else {
        setEnvironmentStatus(`${env.name} loaded (${(env.objects || []).length} scene objects).`, 'success');
    }
    showValidationErrors([]);
    saveDraftLocally();
}

function setViewportState(selector, state, message = '') {
    const element = document.querySelector(selector);
    if (!element) return;
    if (message) element.textContent = message;
    element.dataset.state = state;
    element.hidden = state === 'ready';
}

function refreshPlannerViewportOverlays() {
    if (!plannerViewport) return;
    if (!plannerEnvironment) {
        plannerViewport.setZones([], []);
        plannerViewport.syncDrones([]);
        return;
    }
    plannerViewport.setZones(mission.zones, mission.drones);
    plannerViewport.syncDrones(mission.drones, { live: false });
}

function startPickMode(kind, index, label) {
    pickTarget = { kind, index };
    plannerViewport?.setPickMode(kind);
    document.querySelector('#planner-pick-label').textContent = label;
    document.querySelector('#planner-pick-banner').hidden = false;
    renderFleet();
    renderZones();
}

function stopPickMode() {
    pickTarget = null;
    plannerViewport?.setPickMode(null);
    document.querySelector('#planner-pick-banner').hidden = true;
    renderFleet();
    renderZones();
}

function handlePlannerGroundPick({ x, z }) {
    if (!pickTarget) return;
    const clamped = clampPointToGround(x, z, plannerEnvironment);
    if (pickTarget.kind === 'drone') {
        const drone = mission.drones[pickTarget.index];
        if (drone) {
            drone.startPosition.x = clamped.x;
            drone.startPosition.z = clamped.z;
        }
    } else if (pickTarget.kind === 'zone') {
        const zone = mission.zones[pickTarget.index];
        if (zone) {
            zone.position.x = clamped.x;
            zone.position.z = clamped.z;
        }
    }
    stopPickMode();
    refreshPlannerViewportOverlays();
    saveDraftLocally();
}

function renderFleet() {
    const list = document.querySelector('#fleet-list');
    list.replaceChildren();
    mission.drones.forEach((drone, index) => {
        const card = document.createElement('div');
        card.className = 'fleet-card';
        const color = droneColorCss(index);
        const isPickingThis = pickTarget?.kind === 'drone' && pickTarget.index === index;

        card.innerHTML = `
            <div class="card-top-row">
                <span class="color-swatch" style="background:${color}" title="Drone color"></span>
                <input class="drone-id-input" aria-label="Drone ${index + 1} ID" value="${escapeHtml(drone.id)}" maxlength="24">
                <select class="drone-role-select" aria-label="Drone ${index + 1} role">
                    ${MISSION_ROLES.map(role => `<option value="${escapeHtml(role)}">${escapeHtml(role)}</option>`).join('')}
                </select>
                <button type="button" class="icon-remove-btn" aria-label="Remove drone" ${mission.drones.length <= 3 ? 'disabled' : ''}>×</button>
            </div>
            <div class="coord-row">
                <label>Start X (m)<input type="number" step="0.5" class="drone-pos-x" value="${drone.startPosition.x}"></label>
                <label>Alt Y (m)<input type="number" step="0.5" min="0" class="drone-pos-y" value="${drone.startPosition.y}"></label>
                <label>Start Z (m)<input type="number" step="0.5" class="drone-pos-z" value="${drone.startPosition.z}"></label>
                <button type="button" class="small-action pick-btn${isPickingThis ? ' is-picking' : ''}">${isPickingThis ? 'Picking…' : 'Pick on map'}</button>
            </div>
        `;

        const idInput = card.querySelector('.drone-id-input');
        const roleSelect = card.querySelector('.drone-role-select');
        roleSelect.value = drone.role;

        idInput.addEventListener('change', event => {
            const oldId = drone.id;
            const nextId = event.target.value.trim();
            if (!nextId) {
                event.target.value = oldId;
                return;
            }
            if (mission.drones.some((other, idx) => idx !== index && other.id === nextId)) {
                showValidationErrors([`Duplicate drone ID '${nextId}'. Choose a unique ID.`]);
                event.target.value = oldId;
                return;
            }
            showValidationErrors([]);
            drone.id = nextId;
            mission.zones.forEach(zone => {
                if (zone.assignedDroneId === oldId) zone.assignedDroneId = nextId;
            });
            saveDraftLocally();
            renderZones();
            refreshPlannerViewportOverlays();
        });

        roleSelect.addEventListener('change', event => {
            drone.role = event.target.value;
            saveDraftLocally();
            refreshPlannerViewportOverlays();
        });

        ['x', 'y', 'z'].forEach(axis => {
            card.querySelector(`.drone-pos-${axis}`).addEventListener('change', event => {
                const val = Number(event.target.value);
                if (!Number.isFinite(val)) return;
                drone.startPosition[axis] = Math.round(val * 10) / 10;
                saveDraftLocally();
                refreshPlannerViewportOverlays();
            });
        });

        card.querySelector('.pick-btn').addEventListener('click', () => {
            if (isPickingThis) {
                stopPickMode();
            } else {
                startPickMode('drone', index, `Click ground in viewport to place ${drone.id} start position`);
            }
        });

        card.querySelector('.icon-remove-btn').addEventListener('click', () => {
            if (mission.drones.length <= 3) return;
            const removedId = drone.id;
            mission.drones.splice(index, 1);
            mission.zones.forEach((zone, zIdx) => {
                if (zone.assignedDroneId === removedId) {
                    zone.assignedDroneId = mission.drones[zIdx % mission.drones.length]?.id || '';
                }
            });
            if (pickTarget?.kind === 'drone') stopPickMode();
            renderFleet();
            renderZones();
            refreshPlannerViewportOverlays();
            saveDraftLocally();
        });

        list.append(card);
    });

    document.querySelector('#fleet-count').textContent = String(mission.drones.length);
    document.querySelector('#add-drone').disabled = mission.drones.length >= 5;
    refreshPlannerViewportOverlays();
}

function renderZones() {
    const list = document.querySelector('#zone-list');
    list.replaceChildren();
    document.querySelector('#zone-count').textContent = String(mission.zones.length);
    document.querySelector('#zone-empty-note').hidden = mission.zones.length > 0;

    mission.zones.forEach((zone, index) => {
        const card = document.createElement('div');
        card.className = 'zone-card';
        const droneIdx = Math.max(0, mission.drones.findIndex(d => d.id === zone.assignedDroneId));
        const color = zoneColorCss(droneIdx);
        const isPickingThis = pickTarget?.kind === 'zone' && pickTarget.index === index;

        card.innerHTML = `
            <div class="zone-top-row">
                <span class="color-swatch" style="background:${color}" title="Assigned drone color"></span>
                <input type="checkbox" class="zone-enabled-input" aria-label="Zone enabled" ${zone.enabled !== false ? 'checked' : ''} title="Enable/disable zone">
                <input class="zone-name-input" aria-label="Zone name" value="${escapeHtml(zone.name)}" maxlength="60">
                <select class="zone-drone-select" aria-label="Assigned drone">
                    <option value="">Unassigned</option>
                    ${mission.drones.map(d => `<option value="${escapeHtml(d.id)}">${escapeHtml(d.id)}</option>`).join('')}
                </select>
                <button type="button" class="icon-remove-btn" aria-label="Delete zone">×</button>
            </div>
            <div class="zone-fields-row">
                <label>Center X<input type="number" step="0.5" class="zone-pos-x" value="${zone.position.x}"></label>
                <label>Center Z<input type="number" step="0.5" class="zone-pos-z" value="${zone.position.z}"></label>
                <label>Width (m)<input type="number" min="2" step="1" class="zone-width" value="${zone.width}"></label>
                <label>Depth (m)<input type="number" min="2" step="1" class="zone-depth" value="${zone.depth}"></label>
                <button type="button" class="small-action pick-btn${isPickingThis ? ' is-picking' : ''}">${isPickingThis ? 'Picking…' : 'Pick'}</button>
            </div>
            <div class="coord-row">
                <label>Priority
                    <select class="zone-priority">
                        <option value="5">5 - Critical</option>
                        <option value="4">4 - High</option>
                        <option value="3">3 - Medium</option>
                        <option value="2">2 - Normal</option>
                        <option value="1">1 - Low</option>
                    </select>
                </label>
                <label>Zone ID<input value="${escapeHtml(zone.id)}" disabled></label>
                <span></span>
                <span></span>
            </div>
        `;

        const droneSelect = card.querySelector('.zone-drone-select');
        droneSelect.value = mission.drones.some(d => d.id === zone.assignedDroneId) ? zone.assignedDroneId : '';
        card.querySelector('.zone-priority').value = String(zone.priority || 3);

        card.querySelector('.zone-enabled-input').addEventListener('change', event => {
            zone.enabled = event.target.checked;
            saveDraftLocally();
            refreshPlannerViewportOverlays();
        });
        card.querySelector('.zone-name-input').addEventListener('input', event => {
            zone.name = event.target.value;
            saveDraftLocally();
            refreshPlannerViewportOverlays();
        });
        droneSelect.addEventListener('change', event => {
            zone.assignedDroneId = event.target.value;
            saveDraftLocally();
            renderZones();
            refreshPlannerViewportOverlays();
        });
        card.querySelector('.zone-priority').addEventListener('change', event => {
            zone.priority = Number(event.target.value) || 3;
            saveDraftLocally();
            refreshPlannerViewportOverlays();
        });
        card.querySelector('.zone-pos-x').addEventListener('change', event => {
            const val = Number(event.target.value);
            if (!Number.isFinite(val)) return;
            zone.position.x = Math.round(val * 10) / 10;
            saveDraftLocally();
            refreshPlannerViewportOverlays();
        });
        card.querySelector('.zone-pos-z').addEventListener('change', event => {
            const val = Number(event.target.value);
            if (!Number.isFinite(val)) return;
            zone.position.z = Math.round(val * 10) / 10;
            saveDraftLocally();
            refreshPlannerViewportOverlays();
        });
        card.querySelector('.zone-width').addEventListener('change', event => {
            const val = Number(event.target.value);
            if (!Number.isFinite(val) || val < 2) return;
            zone.width = Math.round(val * 10) / 10;
            saveDraftLocally();
            refreshPlannerViewportOverlays();
        });
        card.querySelector('.zone-depth').addEventListener('change', event => {
            const val = Number(event.target.value);
            if (!Number.isFinite(val) || val < 2) return;
            zone.depth = Math.round(val * 10) / 10;
            saveDraftLocally();
            refreshPlannerViewportOverlays();
        });
        card.querySelector('.pick-btn').addEventListener('click', () => {
            if (isPickingThis) {
                stopPickMode();
            } else {
                startPickMode('zone', index, `Click ground in viewport to position ${zone.name || zone.id}`);
            }
        });
        card.querySelector('.icon-remove-btn').addEventListener('click', () => {
            mission.zones.splice(index, 1);
            if (pickTarget?.kind === 'zone') stopPickMode();
            renderZones();
            refreshPlannerViewportOverlays();
            saveDraftLocally();
        });

        list.append(card);
    });

    refreshPlannerViewportOverlays();
}

function addZone() {
    const idx = mission.zones.length;
    const owner = mission.drones[idx % mission.drones.length]?.id || '';
    const groundW = Number(plannerEnvironment?.ground?.width) || 100;
    const groundD = Number(plannerEnvironment?.ground?.depth) || 100;
    const spreadX = Math.min(groundW * 0.3, 24);
    const spreadZ = Math.min(groundD * 0.25, 20);
    const pos = clampPointToGround(
        ((idx % 3) - 1) * spreadX,
        (Math.floor(idx / 3) % 2 === 0 ? -1 : 1) * (spreadZ * 0.5),
        plannerEnvironment,
    );
    mission.zones.push({
        id: makeId('zone'),
        name: `Search Zone ${idx + 1}`,
        position: { x: pos.x, y: 0, z: pos.z },
        width: Math.min(18, Math.max(8, Math.round(groundW * 0.18))),
        depth: Math.min(14, Math.max(8, Math.round(groundD * 0.16))),
        priority: Math.max(1, 5 - (idx % 4)),
        assignedDroneId: owner,
        enabled: true,
    });
    renderZones();
    saveDraftLocally();
}

function addDrone() {
    if (mission.drones.length >= 5) return;
    const nextIndex = mission.drones.length;
    let num = nextIndex + 1;
    let id = `DR-${String(num).padStart(2, '0')}`;
    while (mission.drones.some(d => d.id === id)) {
        num += 1;
        id = `DR-${String(num).padStart(2, '0')}`;
    }
    const role = MISSION_ROLES[nextIndex % MISSION_ROLES.length];
    mission.drones.push({
        id,
        role,
        startPosition: defaultDroneStartPosition(nextIndex, nextIndex + 1, plannerEnvironment, mission.settings.flightAltitude),
        status: 'idle',
    });
    renderFleet();
    renderZones();
    saveDraftLocally();
}

function populatePlannerFields() {
    document.querySelector('#mission-name').value = mission.name;
    document.querySelector('#mission-type').value = mission.type;
    document.querySelector('#mission-description').value = mission.description;
    document.querySelector('#mission-objective').value = mission.objective;
    document.querySelector('#setting-altitude').value = mission.settings.flightAltitude;
    document.querySelector('#setting-cruise-speed').value = mission.settings.cruiseSpeed;
    document.querySelector('#setting-search-speed').value = mission.settings.searchSpeed;
    document.querySelector('#setting-separation').value = mission.settings.minSeparation;
    document.querySelector('#setting-targets').value = mission.settings.targetCount;
    document.querySelector('#setting-seed').value = mission.settings.seed;
    document.querySelector('#setting-return-home').checked = mission.settings.returnHomeOnComplete !== false;

    const saveBtn = document.querySelector('#save-mission');
    const copyBtn = document.querySelector('#save-mission-copy');
    if (mission.id) {
        saveBtn.textContent = 'Update Mission';
        copyBtn.hidden = false;
    } else {
        saveBtn.textContent = 'Save Mission';
        copyBtn.hidden = true;
    }

    renderFleet();
    renderZones();
    renderSummary();
}

function renderSummary() {
    const title = document.querySelector('#summary-title');
    title.textContent = mission.name || 'No mission configured';
    const envName = plannerEnvironment?.name || mission.environmentMeta?.name || 'No environment';
    const enabledZones = mission.zones.filter(z => z.enabled !== false).length;
    document.querySelector('#summary-copy').textContent = `${envName} · ${mission.drones.length} drones · ${enabledZones}/${mission.zones.length} active search zones`;
}

async function saveMissionToBackend({ asNew = false } = {}) {
    showValidationErrors([]);
    const clientErrors = validateMissionConfig(mission, plannerEnvironment);
    if (clientErrors.length > 0) {
        showValidationErrors(clientErrors);
        setDraftStatus('Validation failed — fix highlighted issues', 'error');
        return null;
    }

    const payload = clone(mission);
    if (asNew) delete payload.id;

    setDraftStatus('Validating & saving mission…');
    try {
        await validateDroneMission(payload);
        const saved = (!asNew && mission.id)
            ? await updateDroneMission(mission.id, payload)
            : await createDroneMission(payload);
        mission = normalizeMissionDraft(saved, plannerEnvironment);
        saveDraftLocally();
        populatePlannerFields();
        setDraftStatus(`Mission '${mission.name}' saved`, 'success');
        return mission;
    } catch (error) {
        const list = Array.isArray(error.errors) && error.errors.length ? error.errors : [error.message];
        showValidationErrors(list);
        setDraftStatus(`Save failed: ${error.message}`, 'error');
        return null;
    }
}

async function openMissionDialog() {
    const dialog = document.querySelector('#mission-dialog');
    const select = document.querySelector('#saved-mission-select');
    const empty = document.querySelector('#saved-mission-empty');
    const preview = document.querySelector('#saved-mission-preview');
    preview.hidden = true;
    select.replaceChildren(new Option('Loading saved missions…', ''));
    updateDialogButtons('');
    dialog.showModal();

    try {
        savedMissions = await listDroneMissions();
        select.replaceChildren(new Option('Select a saved mission', ''));
        savedMissions.forEach(item => {
            const envLabel = item.environmentMeta?.name || item.environmentId || 'Unknown env';
            const missingTag = item.environmentMissing ? ' [ENV MISSING]' : '';
            select.append(new Option(`${item.name} · ${envLabel} (${item.drones.length} drones)${missingTag}`, item.id));
        });
        if (loadedMission && savedMissions.some(m => m.id === loadedMission.id)) {
            select.value = loadedMission.id;
            renderDialogPreview(loadedMission.id);
        }
        empty.textContent = savedMissions.length ? '' : 'No saved missions found. Configure and save a mission in Planner first.';
    } catch (error) {
        select.replaceChildren(new Option('Unavailable', ''));
        empty.textContent = `Could not reach backend: ${error.message}`;
    }
}

function updateDialogButtons(missionId) {
    const has = Boolean(missionId);
    document.querySelector('#confirm-delete-mission').disabled = !has;
    document.querySelector('#confirm-edit-mission').disabled = !has;
    document.querySelector('#confirm-load-mission').disabled = !has;
}

function renderDialogPreview(missionId) {
    updateDialogButtons(missionId);
    const preview = document.querySelector('#saved-mission-preview');
    const item = savedMissions.find(m => m.id === missionId);
    if (!item) {
        preview.hidden = true;
        return;
    }
    const envName = item.environmentMeta?.name || item.environmentId;
    const updated = item.updatedAt ? new Date(item.updatedAt).toLocaleString() : '—';
    preview.hidden = false;
    preview.innerHTML = `
        <div><strong>${escapeHtml(item.name)}</strong> (${escapeHtml(item.type)})</div>
        <div>Environment: <strong>${escapeHtml(envName)}</strong>${item.environmentMissing ? ' <span style="color:#e06c65">(Missing/Deleted)</span>' : ''}</div>
        <div>Fleet: <strong>${item.drones.length} drones</strong> · Zones: <strong>${item.zones.length}</strong></div>
        <div>Objective: ${escapeHtml(item.objective || '—')}</div>
        <div>Updated: ${escapeHtml(updated)}</div>
    `;
}

async function loadMissionById(missionId, targetPage = 'mission') {
    if (!missionId) return;
    try {
        const fetched = await getDroneMission(missionId);
        let env = null;
        if (fetched.environmentId && !fetched.environmentMissing) {
            try {
                env = await getDroneEnvironment(fetched.environmentId);
            } catch {
                env = null;
            }
        }
        const normalized = normalizeMissionDraft(fetched, env);

        if (targetPage === 'planner') {
            mission = normalized;
            if (env) {
                plannerEnvironment = env;
                await discoverEnvironments({ preserveSelection: true });
                await selectPlannerEnvironment(env.id, { keepCoordinates: true });
            } else {
                plannerEnvironment = null;
                await plannerViewport?.loadEnvironment(null);
                setEnvironmentStatus(`Environment '${fetched.environmentId}' is missing or deleted. Select another saved environment.`, 'error');
            }
            populatePlannerFields();
            saveDraftLocally();
            setDraftStatus(`Loaded '${mission.name}' into Planner`);
            setPage('planner');
            return;
        }

        // Load into Mission execution page
        loadedMission = normalized;
        loadedEnvironment = env;
        localStorage.setItem(ACTIVE_MISSION_KEY, loadedMission.id);
        executionState = null;

        // Check if backend already has an active/paused/completed execution for this mission
        try {
            const serverState = await getDroneMissionExecutionState();
            if (serverState && serverState.missionId === loadedMission.id && serverState.status !== 'idle') {
                executionState = serverState;
            }
        } catch {
            // Ignore state check errors
        }

        setPage('mission');
        await renderMissionPage();
    } catch (error) {
        setDraftStatus(`Failed to load mission: ${error.message}`, 'error');
    }
}

function stopPolling() {
    if (pollTimer) {
        clearInterval(pollTimer);
        pollTimer = null;
    }
}

function startPolling() {
    stopPolling();
    pollTimer = setInterval(async () => {
        if (!loadedMission) {
            stopPolling();
            return;
        }
        try {
            const state = await getDroneMissionExecutionState();
            if (state.missionId !== loadedMission.id) return;
            executionState = state;
            updateMissionTelemetryUI();
            if (state.status !== 'running') {
                stopPolling();
                if (state.status === 'completed' || state.status === 'failed') {
                    await fetchAndRenderResults();
                }
            }
        } catch {
            // Keep trying on transient poll hiccup
        }
    }, 180);
}

async function renderMissionPage() {
    const emptyEl = document.querySelector('#mission-empty');
    const contentEl = document.querySelector('#mission-content');
    const hasMission = Boolean(loadedMission);
    emptyEl.hidden = hasMission;
    contentEl.hidden = !hasMission;
    if (!hasMission) return;

    document.querySelector('#loaded-name').textContent = loadedMission.name;
    document.querySelector('#loaded-environment').textContent = loadedEnvironment?.name
        || `${loadedMission.environmentMeta?.name || loadedMission.environmentId} (Missing)`;
    document.querySelector('#loaded-fleet').textContent = `${loadedMission.drones.length} drones · ${loadedMission.zones.filter(z => z.enabled !== false).length} active zones`;

    const warnBanner = document.querySelector('#mission-warning-banner');
    if (!loadedEnvironment) {
        warnBanner.hidden = false;
        warnBanner.textContent = `Warning: Environment '${loadedMission.environmentId}' is missing or deleted in Environment Builder. Mission execution requires a valid saved environment.`;
        setViewportState('#mission-viewport-empty', 'error', 'Associated environment is missing.');
        await missionViewport?.loadEnvironment(null);
    } else {
        warnBanner.hidden = true;
        setViewportState('#mission-viewport-empty', 'loading', 'Loading mission environment…');
        missionViewport?.resize();
        try {
            await missionViewport?.loadEnvironment(loadedEnvironment, { fitCamera: true });
            setViewportState('#mission-viewport-empty', 'ready');
        } catch (error) {
            setViewportState('#mission-viewport-empty', 'error', 'Unable to render mission environment.');
            document.querySelector('#mission-warning-banner').hidden = false;
            document.querySelector('#mission-warning-banner').textContent = error.message;
        }
    }

    updateMissionTelemetryUI();

    if (executionState?.status === 'running') {
        startPolling();
    } else if (executionState?.status === 'completed' || executionState?.status === 'failed') {
        await fetchAndRenderResults();
    } else {
        document.querySelector('#mission-results-panel').hidden = true;
    }
}

function updateMissionTelemetryUI() {
    if (!loadedMission) return;
    const status = executionState?.status || 'ready';
    const metrics = executionState?.metrics || {
        elapsedTime: 0,
        totalDrones: loadedMission.drones.length,
        activeDrones: 0,
        completedDrones: 0,
        totalZones: loadedMission.zones.filter(z => z.enabled !== false).length,
        completedZones: 0,
        targetsDetected: 0,
        totalTargets: loadedMission.settings?.targetCount || 2,
        overallCoverage: 0,
        missionProgress: 0,
    };

    const statusLabel = status.toUpperCase();
    const badge = document.querySelector('#execution-badge');
    badge.textContent = statusLabel;
    badge.className = `status-badge status-${status}`;
    document.querySelector('#loaded-status').textContent = statusLabel;

    // Control buttons state machine
    const envOk = Boolean(loadedEnvironment);
    document.querySelector('#btn-start').disabled = !envOk || !['ready', 'idle', 'completed', 'failed'].includes(status);
    document.querySelector('#btn-pause').disabled = status !== 'running';
    document.querySelector('#btn-resume').disabled = status !== 'paused';
    document.querySelector('#btn-reset').disabled = !envOk || !['running', 'paused', 'completed', 'failed'].includes(status);

    document.querySelector('#metric-elapsed').textContent = `${Number(metrics.elapsedTime || 0).toFixed(1)}s`;
    document.querySelector('#metric-drones').textContent = `${metrics.activeDrones} active · ${metrics.completedDrones}/${metrics.totalDrones} done`;
    document.querySelector('#metric-zones').textContent = `${metrics.completedZones} / ${metrics.totalZones}`;
    document.querySelector('#metric-targets').textContent = `${metrics.targetsDetected} / ${metrics.totalTargets}`;
    document.querySelector('#metric-coverage').textContent = `${Math.round(metrics.overallCoverage || 0)}%`;
    document.querySelector('#metric-progress').textContent = `${Math.round(metrics.missionProgress || 0)}%`;
    document.querySelector('#metric-progress-label').textContent = `${Math.round(metrics.missionProgress || 0)}%`;
    document.querySelector('#mission-progress-bar').style.width = `${Math.min(100, Math.max(0, metrics.missionProgress || 0))}%`;

    document.querySelector('#mission-nav-note').textContent = executionState?.navigationNote
        || 'Click Start to initialize backend Search & Rescue execution.';

    // Render drone status cards
    const liveDrones = executionState?.drones || loadedMission.drones.map(d => ({
        ...d,
        position: d.startPosition,
        state: 'idle',
        assignedZoneName: loadedMission.zones.find(z => z.assignedDroneId === d.id && z.enabled !== false)?.name || 'Standby',
        progress: 0,
    }));

    const droneContainer = document.querySelector('#mission-drone-status');
    droneContainer.innerHTML = liveDrones.map((drone, index) => {
        const pos = drone.position || drone.startPosition || { x: 0, y: 0, z: 0 };
        const stateStr = (drone.state || 'idle').toLowerCase();
        const zoneLabel = drone.assignedZoneName || (stateStr === 'completed' ? 'All tasks complete' : 'Standby');
        return `
            <div class="drone-telemetry-card">
                <div class="telemetry-header">
                    <span class="telemetry-title"><span class="color-swatch" style="background:${droneColorCss(index)}"></span>${escapeHtml(drone.id)}</span>
                    <span class="status-badge status-${escapeHtml(stateStr === 'searching' || stateStr === 'moving' || stateStr === 'returning' ? 'running' : stateStr)}">${escapeHtml(stateStr.toUpperCase())}</span>
                </div>
                <div class="telemetry-meta">
                    <span>Role: <strong>${escapeHtml(drone.role)}</strong></span>
                    <span>Zone: <strong>${escapeHtml(zoneLabel)}</strong></span>
                    <span>Pos: <strong>(${Number(pos.x).toFixed(1)}, ${Number(pos.y).toFixed(1)}, ${Number(pos.z).toFixed(1)})</strong></span>
                    <span>Progress: <strong>${Math.round(drone.progress || 0)}%</strong></span>
                </div>
            </div>
        `;
    }).join('');

    // Render zone status cards
    const liveZones = executionState?.zones || loadedMission.zones.map(z => ({
        id: z.id,
        name: z.name,
        status: z.enabled === false ? 'disabled' : 'pending',
        progress: 0,
        priority: z.priority,
        assignedDroneId: z.assignedDroneId,
        enabled: z.enabled !== false,
    }));

    const zoneContainer = document.querySelector('#mission-zone-status');
    zoneContainer.innerHTML = liveZones.map(zone => `
        <div class="zone-telemetry-card">
            <div class="telemetry-header">
                <span class="telemetry-title">${escapeHtml(zone.name)}</span>
                <span class="status-badge status-${zone.status === 'completed' ? 'completed' : zone.status === 'active' ? 'running' : 'ready'}">${escapeHtml((zone.status || 'pending').toUpperCase())}</span>
            </div>
            <div class="telemetry-meta">
                <span>Drone: <strong>${escapeHtml(zone.assignedDroneId || 'None')}</strong></span>
                <span>Priority: <strong>P${zone.priority}</strong></span>
                <span>Coverage: <strong>${Math.round(zone.progress || 0)}%</strong></span>
            </div>
        </div>
    `).join('');

    // Events log
    const eventsEl = document.querySelector('#mission-events');
    const events = executionState?.events || [];
    eventsEl.innerHTML = events.slice().reverse().map(ev => `
        <div class="event-item"><strong>[${Number(ev.t || 0).toFixed(1)}s]</strong>${escapeHtml(ev.message)}</div>
    `).join('');

    // Sync 3D viewport
    if (missionViewport && loadedEnvironment) {
        const isLive = Boolean(executionState && executionState.status !== 'idle');
        missionViewport.setZones(loadedMission.zones, liveDrones, executionState?.zones || null);
        missionViewport.syncDrones(liveDrones, { live: isLive });
        missionViewport.setPaths(liveDrones);
        missionViewport.setTargets(executionState?.targets || []);
    }
}

async function fetchAndRenderResults() {
    const panel = document.querySelector('#mission-results-panel');
    try {
        const res = await getDroneMissionExecutionResults();
        panel.hidden = false;
        const heading = document.querySelector('#results-heading');
        heading.textContent = res.status === 'completed'
            ? `Mission Completed — ${res.missionName}`
            : `Mission Failed — ${res.error || 'Execution error'}`;

        const cards = [
            ['Completion Status', res.status.toUpperCase()],
            ['Total Execution Time', `${Number(res.executionTime || 0).toFixed(1)}s`],
            ['Completed Drones', `${res.completedDrones} / ${res.totalDrones}`],
            ['Completed Zones', `${res.completedZones} / ${res.totalZones}`],
            ['Targets Detected', `${res.targetsDetected} / ${res.totalTargets}`],
            ['Overall Search Coverage', `${Math.round(res.overallCoverage || 0)}%`],
        ];
        document.querySelector('#results-metrics-grid').innerHTML = cards.map(([k, v]) => `
            <div><span>${escapeHtml(k)}</span><strong>${escapeHtml(v)}</strong></div>
        `).join('');

        document.querySelector('#results-drone-table').innerHTML = (res.dronePerformance || []).map((d, idx) => `
            <div class="drone-telemetry-card">
                <div class="telemetry-header">
                    <span class="telemetry-title"><span class="color-swatch" style="background:${droneColorCss(idx)}"></span>${escapeHtml(d.id)}</span>
                    <span class="status-badge status-${escapeHtml(d.state === 'completed' ? 'completed' : 'failed')}">${escapeHtml(d.state.toUpperCase())}</span>
                </div>
                <div class="telemetry-meta">
                    <span>Role: <strong>${escapeHtml(d.role)}</strong></span>
                    <span>Zones: <strong>${d.zonesCompleted}</strong></span>
                    <span>Targets: <strong>${d.targetsFound}</strong></span>
                    <span>Distance: <strong>${Number(d.distanceTravelled || 0).toFixed(1)} m</strong></span>
                </div>
            </div>
        `).join('');
    } catch {
        panel.hidden = true;
    }
}

async function handleStart() {
    if (!loadedMission) return;
    try {
        document.querySelector('#mission-results-panel').hidden = true;
        executionState = await startDroneMissionExecution(loadedMission.id);
        updateMissionTelemetryUI();
        startPolling();
    } catch (error) {
        const warn = document.querySelector('#mission-warning-banner');
        warn.hidden = false;
        warn.textContent = `Could not start mission: ${error.message}`;
    }
}

async function handlePause() {
    try {
        stopPolling();
        executionState = await pauseDroneMissionExecution();
        updateMissionTelemetryUI();
    } catch (error) {
        const warn = document.querySelector('#mission-warning-banner');
        warn.hidden = false;
        warn.textContent = error.message;
    }
}

async function handleResume() {
    try {
        executionState = await resumeDroneMissionExecution();
        updateMissionTelemetryUI();
        startPolling();
    } catch (error) {
        const warn = document.querySelector('#mission-warning-banner');
        warn.hidden = false;
        warn.textContent = error.message;
    }
}

async function handleReset() {
    if (!loadedMission) return;
    try {
        stopPolling();
        executionState = await resetDroneMissionExecution(loadedMission.id);
        document.querySelector('#mission-results-panel').hidden = true;
        document.querySelector('#mission-warning-banner').hidden = true;
        updateMissionTelemetryUI();
    } catch (error) {
        const warn = document.querySelector('#mission-warning-banner');
        warn.hidden = false;
        warn.textContent = error.message;
    }
}

function bindEvents() {
    document.querySelectorAll('.mission-nav button').forEach(btn => {
        btn.addEventListener('click', () => setPage(btn.dataset.page));
    });

    document.querySelector('#environment-select').addEventListener('change', event => {
        selectPlannerEnvironment(event.target.value, { keepCoordinates: false });
    });
    document.querySelector('#refresh-environments').addEventListener('click', () => discoverEnvironments({ preserveSelection: true }));
    document.querySelector('#fit-planner-camera').addEventListener('click', () => plannerViewport?.fitEnvironment(plannerEnvironment, true));
    document.querySelector('#fit-mission-camera').addEventListener('click', () => missionViewport?.fitEnvironment(loadedEnvironment, true));
    document.querySelector('#cancel-pick-mode').addEventListener('click', stopPickMode);

    document.querySelector('#mission-name').addEventListener('input', e => { mission.name = e.target.value; saveDraftLocally(); });
    document.querySelector('#mission-type').addEventListener('change', e => { mission.type = e.target.value; saveDraftLocally(); });
    document.querySelector('#mission-description').addEventListener('input', e => { mission.description = e.target.value; saveDraftLocally(); });
    document.querySelector('#mission-objective').addEventListener('input', e => { mission.objective = e.target.value; saveDraftLocally(); });

    const settingBindings = [
        ['#setting-altitude', 'flightAltitude'],
        ['#setting-cruise-speed', 'cruiseSpeed'],
        ['#setting-search-speed', 'searchSpeed'],
        ['#setting-separation', 'minSeparation'],
        ['#setting-targets', 'targetCount'],
        ['#setting-seed', 'seed'],
    ];
    settingBindings.forEach(([selector, key]) => {
        document.querySelector(selector).addEventListener('change', event => {
            const val = Number(event.target.value);
            if (!Number.isFinite(val)) return;
            mission.settings[key] = key === 'targetCount' || key === 'seed' ? Math.round(val) : val;
            saveDraftLocally();
        });
    });
    document.querySelector('#setting-return-home').addEventListener('change', event => {
        mission.settings.returnHomeOnComplete = event.target.checked;
        saveDraftLocally();
    });

    document.querySelector('#add-drone').addEventListener('click', addDrone);
    document.querySelector('#add-zone').addEventListener('click', addZone);

    document.querySelector('#new-mission').addEventListener('click', () => {
        stopPickMode();
        mission = createDefaultMission(plannerEnvironment);
        showValidationErrors([]);
        saveDraftLocally();
        populatePlannerFields();
        setDraftStatus('New mission draft created');
    });

    document.querySelector('#save-mission').addEventListener('click', () => saveMissionToBackend({ asNew: false }));
    document.querySelector('#save-mission-copy').addEventListener('click', () => saveMissionToBackend({ asNew: true }));
    document.querySelector('#browse-missions-planner').addEventListener('click', openMissionDialog);
    document.querySelector('#open-mission').addEventListener('click', async () => {
        const saved = await saveMissionToBackend({ asNew: false });
        if (saved?.id) {
            await loadMissionById(saved.id, 'mission');
        }
    });
    document.querySelector('#load-mission').addEventListener('click', openMissionDialog);

    document.querySelector('#saved-mission-select').addEventListener('change', event => {
        renderDialogPreview(event.target.value);
    });
    document.querySelector('#confirm-load-mission').addEventListener('click', async event => {
        event.preventDefault();
        const id = document.querySelector('#saved-mission-select').value;
        if (!id) return;
        document.querySelector('#mission-dialog').close();
        await loadMissionById(id, 'mission');
    });
    document.querySelector('#confirm-edit-mission').addEventListener('click', async () => {
        const id = document.querySelector('#saved-mission-select').value;
        if (!id) return;
        document.querySelector('#mission-dialog').close();
        await loadMissionById(id, 'planner');
    });
    document.querySelector('#confirm-delete-mission').addEventListener('click', async () => {
        const id = document.querySelector('#saved-mission-select').value;
        if (!id) return;
        const target = savedMissions.find(m => m.id === id);
        if (!window.confirm(`Delete saved mission '${target?.name || id}'?`)) return;
        try {
            await deleteDroneMission(id);
            if (mission.id === id) {
                mission.id = '';
                populatePlannerFields();
                saveDraftLocally();
            }
            if (loadedMission?.id === id) {
                stopPolling();
                loadedMission = null;
                loadedEnvironment = null;
                executionState = null;
                localStorage.removeItem(ACTIVE_MISSION_KEY);
                await renderMissionPage();
            }
            document.querySelector('#mission-dialog').close();
            await openMissionDialog();
        } catch (error) {
            document.querySelector('#saved-mission-empty').textContent = `Delete failed: ${error.message}`;
        }
    });

    document.querySelector('#btn-start').addEventListener('click', handleStart);
    document.querySelector('#btn-pause').addEventListener('click', handlePause);
    document.querySelector('#btn-resume').addEventListener('click', handleResume);
    document.querySelector('#btn-reset').addEventListener('click', handleReset);
    document.querySelector('#results-reset-btn').addEventListener('click', handleReset);
}

async function init() {
    plannerViewport = new MissionViewport(document.querySelector('#planner-viewport'), {
        onGroundPick: handlePlannerGroundPick,
        onAssetWarning: failed => setEnvironmentStatus(`Loaded with ${failed.length} missing asset placeholder(s).`, 'error'),
    });
    missionViewport = new MissionViewport(document.querySelector('#mission-viewport'));

    bindEvents();
    populatePlannerFields();
    await discoverEnvironments({ preserveSelection: true });

    const savedId = localStorage.getItem(ACTIVE_MISSION_KEY);
    const savedPage = localStorage.getItem(ACTIVE_PAGE_KEY);
    if (savedId && savedPage === 'mission') {
        await loadMissionById(savedId, 'mission');
    } else if (savedPage === 'mission') {
        setPage('mission');
    }

    window.addEventListener('beforeunload', () => {
        stopPolling();
        plannerViewport?.dispose();
        missionViewport?.dispose();
    }, { once: true });
}

init();
