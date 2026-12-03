import {
    createHospitalityCustomScenario,
    deleteHospitalityCustomScenario,
    duplicateHospitalityCustomScenario,
    getHospitalityCustomScenario,
    listHospitalityCustomScenarios,
    updateHospitalityCustomScenario,
} from './api.js';

const MIN_GRID = 4;
const MAX_GRID = 30;
const TOOL_LABELS = { select: 'Select', obstacle: 'Wall / obstacle', passing_bay: 'Passing bay', station: 'Service station', target: 'Dining table / room', agent: 'Service agent', request: 'Request', eraser: 'Eraser' };

let scenario = null;
let persistedName = null;
let initialized = false;

function emptyScenario(width = 12, height = 12) {
    return { id: '', name: '', facility_type: 'restaurant', subtitle: 'Custom Hospitality scenario', description: 'User-created Hospitality scenario.', grid_width: width, grid_height: height, passing_bays: [], obstacles: [], stations: [], targets: [], agents: [], initial_requests: [] };
}

function key(point) { return `${point.x},${point.y}`; }
function inside(point) { return Number.isInteger(point?.x) && Number.isInteger(point?.y) && point.x >= 0 && point.x < scenario.grid_width && point.y >= 0 && point.y < scenario.grid_height; }
function allObjects() { return [...scenario.obstacles, ...scenario.passing_bays, ...scenario.stations, ...scenario.targets, ...scenario.agents]; }
function occupied(point) { return allObjects().some(item => key(item) === key(point)); }
function setFeedback(message, error = false) { const element = document.getElementById('hospitality-builder-feedback'); if (element) { element.textContent = message; element.classList.toggle('is-error', error); } }
function notifyScenarioCatalogChanged(scenarioId = null) { window.dispatchEvent(new CustomEvent('hospitality-scenarios-updated', { detail: { scenarioId } })); }
function markDirty() { document.getElementById('builder-scenario-status').textContent = 'Unsaved changes'; document.getElementById('builder-scenario-status').classList.add('is-unsaved'); }
function nextId(prefix, items) { const used = new Set(items.map(item => item.id)); let index = 1; while (used.has(`${prefix}${index}`)) index += 1; return `${prefix}${index}`; }

function renderSelectors() {
    const target = document.getElementById('hospitality-builder-request-target');
    const station = document.getElementById('hospitality-builder-request-station');
    if (target) target.replaceChildren(...scenario.targets.map(item => new Option(`${item.id} · ${item.label}`, item.id)));
    if (station) station.replaceChildren(...scenario.stations.map(item => new Option(`${item.code} · ${item.name}`, item.id)));
}

function renderStats() {
    const values = { 'hospitality-builder-dimensions': `${scenario.grid_width} × ${scenario.grid_height}`, 'hospitality-builder-map-size': `${scenario.grid_width} × ${scenario.grid_height}`, 'hospitality-builder-obstacle-count': scenario.obstacles.length, 'hospitality-builder-passing-bay-count': scenario.passing_bays.length, 'hospitality-builder-station-count': scenario.stations.length, 'hospitality-builder-agent-count': scenario.agents.length, 'hospitality-builder-request-count': scenario.initial_requests.length };
    Object.entries(values).forEach(([id, value]) => { const element = document.getElementById(id); if (element) element.textContent = value; });
}

function renderGrid() {
    const grid = document.getElementById('hospitality-builder-grid');
    if (!grid) return;
    grid.replaceChildren();
    grid.style.gridTemplateColumns = `repeat(${scenario.grid_width}, minmax(24px, 1fr))`;
    grid.style.gridTemplateRows = `repeat(${scenario.grid_height}, minmax(24px, 1fr))`;
    grid.style.aspectRatio = `${scenario.grid_width} / ${scenario.grid_height}`;
    for (let y = 0; y < scenario.grid_height; y += 1) for (let x = 0; x < scenario.grid_width; x += 1) {
        const point = { x, y };
        const cell = document.createElement('button');
        cell.type = 'button'; cell.className = 'builder-cell'; cell.setAttribute('role', 'gridcell'); cell.setAttribute('aria-label', `Cell ${x}, ${y}`);
        const obstacle = scenario.obstacles.find(item => key(item) === key(point));
        const bay = scenario.passing_bays.find(item => key(item) === key(point));
        const station = scenario.stations.find(item => key(item) === key(point));
        const target = scenario.targets.find(item => key(item) === key(point));
        const agent = scenario.agents.find(item => key(item) === key(point));
        if (obstacle) { cell.classList.add('obstacle'); cell.textContent = '▦'; cell.title = obstacle.label || obstacle.kind; }
        if (bay) { cell.classList.add('goal'); cell.textContent = '◇'; cell.title = bay.label || 'Passing bay'; }
        if (station) { cell.classList.add('goal'); cell.textContent = station.code; cell.title = `${station.name} · capacity ${station.capacity}`; }
        if (target) { cell.classList.add('goal'); cell.textContent = '◎'; cell.title = target.label; }
        if (agent) { cell.classList.add('robot', 'robot-color-1'); cell.textContent = '●'; cell.title = `${agent.id} · ${agent.role}`; }
        cell.addEventListener('click', () => editCell(point));
        grid.appendChild(cell);
    }
    renderSelectors(); renderStats();
}

function editCell(point) {
    const tool = document.getElementById('hospitality-builder-tool')?.value || 'obstacle';
    if (!inside(point)) return;
    if (tool === 'eraser') {
        for (const collection of ['obstacles', 'passing_bays', 'stations', 'targets', 'agents']) {
            const index = scenario[collection].findIndex(item => key(item) === key(point));
            if (index >= 0) { const removed = scenario[collection][index]; scenario[collection].splice(index, 1); scenario.initial_requests = scenario.initial_requests.filter(request => request.station_id !== removed.id && request.target_id !== removed.id); markDirty(); renderGrid(); return; }
        }
        return;
    }
    if (occupied(point)) { setFeedback('That cell is already occupied. Use Eraser first.', true); return; }
    if (tool === 'obstacle') scenario.obstacles.push({ id: nextId('wall_', scenario.obstacles), x: point.x, y: point.y, kind: 'wall', label: 'Custom wall' });
    if (tool === 'passing_bay') scenario.passing_bays.push({ x: point.x, y: point.y, label: 'BAY' });
    if (tool === 'station') { const kind = document.getElementById('hospitality-builder-station-kind').value; scenario.stations.push({ id: nextId('station_', scenario.stations), code: kind.slice(0, 1).toUpperCase(), name: `${kind[0].toUpperCase()}${kind.slice(1)} station`, kind, x: point.x, y: point.y, capacity: Number(document.getElementById('hospitality-builder-capacity').value || 1), dwell_steps: Number(document.getElementById('hospitality-builder-dwell').value || 1), active_agent_ids: [], queue_agent_ids: [], total_served: 0 }); }
    if (tool === 'target') scenario.targets.push({ id: nextId('target_', scenario.targets), label: scenario.facility_type === 'hotel' ? 'Room' : 'Table', kind: scenario.facility_type === 'hotel' ? 'room' : 'table', x: point.x, y: point.y });
    if (tool === 'agent') { const role = document.getElementById('hospitality-builder-role').value; scenario.agents.push({ id: nextId('agent_', scenario.agents), name: `${role} ${scenario.agents.length + 1}`, role, x: point.x, y: point.y, home_x: point.x, home_y: point.y, priority: 1, status: 'idle', phase: 'idle', assigned_request_id: null, carrying_label: null, dwell_remaining: 0, yield_cooldown: 0, planned_path: [], steps_moved: 0, steps_waiting: 0 }); }
    markDirty(); renderGrid();
}

function localValidate() {
    const errors = [];
    if (!Number.isInteger(scenario.grid_width) || scenario.grid_width < MIN_GRID || scenario.grid_width > MAX_GRID) errors.push(`Width must be an integer from ${MIN_GRID} to ${MAX_GRID}.`);
    if (!Number.isInteger(scenario.grid_height) || scenario.grid_height < MIN_GRID || scenario.grid_height > MAX_GRID) errors.push(`Height must be an integer from ${MIN_GRID} to ${MAX_GRID}.`);
    const seen = new Set();
    for (const item of allObjects()) { if (!inside(item)) errors.push('An object is outside the grid.'); if (seen.has(key(item))) errors.push(`Objects overlap at ${key(item)}.`); seen.add(key(item)); }
    for (const request of scenario.initial_requests) { if (!scenario.targets.some(item => item.id === request.target_id)) errors.push(`Request ${request.id} references an unknown target.`); if (!scenario.stations.some(item => item.id === request.station_id)) errors.push(`Request ${request.id} references an unknown station.`); }
    const element = document.getElementById('hospitality-builder-validation');
    if (element) { element.textContent = errors.length ? errors.join(' ') : 'Local validation passed; server reachability validation runs on save.'; element.classList.toggle('is-error', Boolean(errors.length)); element.classList.toggle('is-valid', !errors.length); }
    return !errors.length;
}

async function refreshSavedScenarios() {
    const data = await listHospitalityCustomScenarios();
    const select = document.getElementById('hospitality-builder-saved');
    if (select) { select.replaceChildren(new Option('Select saved scenario', '')); (data.scenarios || []).forEach(item => select.append(new Option(item.name || item.id, item.id))); }
}

function readScenarioForm() { scenario.name = document.getElementById('hospitality-builder-name').value.trim(); scenario.facility_type = document.getElementById('hospitality-builder-facility').value; }
function loadDraft(value) { scenario = structuredClone(value); persistedName = scenario.id || scenario.name; document.getElementById('hospitality-builder-name').value = scenario.name || scenario.id || ''; document.getElementById('hospitality-builder-facility').value = scenario.facility_type || 'restaurant'; document.getElementById('hospitality-builder-width').value = scenario.grid_width; document.getElementById('hospitality-builder-height').value = scenario.grid_height; document.getElementById('builder-scenario-name').textContent = scenario.name || 'New scenario'; document.getElementById('builder-scenario-status').textContent = persistedName ? 'Saved' : 'Unsaved draft'; renderGrid(); }

async function saveDraft() { readScenarioForm(); if (!localValidate()) return; if (!scenario.name) { setFeedback('Enter a scenario name before saving.', true); return; } try { const saved = persistedName ? await updateHospitalityCustomScenario(persistedName, scenario) : await createHospitalityCustomScenario(scenario.name, scenario); persistedName = saved.id || scenario.name; loadDraft(saved); await refreshSavedScenarios(); notifyScenarioCatalogChanged(persistedName); setFeedback('Scenario saved. It is now available in Simulation and Experiments.'); } catch (error) { setFeedback(error.message, true); } }

async function loadSaved(event) { if (!event.target.value) return; try { loadDraft(await getHospitalityCustomScenario(event.target.value)); setFeedback('Scenario loaded for editing.'); } catch (error) { setFeedback(error.message, true); } }
async function duplicateDraft() { readScenarioForm(); const name = window.prompt('Name for the duplicate scenario:', `${scenario.name || 'hospitality_map'}_copy`); if (!name) return; try { const saved = persistedName ? await duplicateHospitalityCustomScenario(persistedName, name) : await createHospitalityCustomScenario(name, scenario); loadDraft(saved); await refreshSavedScenarios(); notifyScenarioCatalogChanged(saved.id || name); } catch (error) { setFeedback(error.message, true); } }
async function deleteDraft() { if (!persistedName || !window.confirm(`Delete custom scenario '${persistedName}'?`)) return; const deletedId = persistedName; try { await deleteHospitalityCustomScenario(deletedId); loadDraft(emptyScenario()); persistedName = null; await refreshSavedScenarios(); notifyScenarioCatalogChanged(); setFeedback('Scenario deleted.'); } catch (error) { setFeedback(error.message, true); } }
function addRequest() { const target = document.getElementById('hospitality-builder-request-target').value; const station = document.getElementById('hospitality-builder-request-station').value; if (!target || !station) { setFeedback('Add at least one target and station first.', true); return; } scenario.initial_requests.push({ id: nextId('REQ-', scenario.initial_requests), label: 'Custom service request', request_type: 'Standard Service', target_id: target, station_id: station, priority: Number(document.getElementById('hospitality-builder-request-priority').value), created_step: Number(document.getElementById('hospitality-builder-request-created').value || 0) }); markDirty(); renderGrid(); }
function applyGrid() { const width = Number(document.getElementById('hospitality-builder-width').value); const height = Number(document.getElementById('hospitality-builder-height').value); scenario.grid_width = width; scenario.grid_height = height; for (const collection of ['obstacles', 'passing_bays', 'stations', 'targets', 'agents']) scenario[collection] = scenario[collection].filter(item => inside(item)); markDirty(); renderGrid(); localValidate(); }

function syncToolPalette(value) { document.querySelectorAll('[data-hospitality-tool]').forEach(button => button.classList.toggle('is-active', button.dataset.hospitalityTool === value)); }

export function initHospitalityBuilder() {
    if (initialized || !document.getElementById('hospitality-builder-grid')) return;
    initialized = true; scenario = emptyScenario(); renderGrid(); localValidate();
    document.getElementById('hospitality-builder-tool').addEventListener('change', event => { document.getElementById('hospitality-builder-tool-readout').textContent = TOOL_LABELS[event.target.value]; syncToolPalette(event.target.value); });
    document.querySelectorAll('[data-hospitality-tool]').forEach(button => button.addEventListener('click', () => { const select = document.getElementById('hospitality-builder-tool'); select.value = button.dataset.hospitalityTool; select.dispatchEvent(new Event('change', { bubbles: true })); }));
    document.getElementById('hospitality-builder-apply-grid').addEventListener('click', applyGrid);
    document.getElementById('hospitality-builder-add-request').addEventListener('click', addRequest);
    document.getElementById('hospitality-builder-save').addEventListener('click', saveDraft);
    document.getElementById('hospitality-builder-saved').addEventListener('change', loadSaved);
    document.getElementById('hospitality-builder-new').addEventListener('click', () => { persistedName = null; loadDraft(emptyScenario()); });
    document.getElementById('hospitality-builder-duplicate').addEventListener('click', duplicateDraft);
    document.getElementById('hospitality-builder-delete').addEventListener('click', deleteDraft);
    refreshSavedScenarios().catch(error => setFeedback(error.message, true));
}
