import * as THREE from 'three';
import { createRenderer } from '../core/renderer.js';
import { CameraManager } from '../core/camera-manager.js';
import { createControls } from '../core/controls-manager.js';
import { FORMATION_PRESETS, createFormation, formationWorldPositions } from './formation-generator.js';
import { clampDroneCount, clampSelectedDroneIndex, normalizeFormation, pruneFormationOverrides, worldToLocalPoint } from './formation-math.js';
import { detectConflicts } from './show-safety.js';
import { ShowSimulation } from './show-simulation.js';
import { escapeHtml, formatBackendError, validateShowDocument } from './show-validation.js';
import { checkConnection, listDroneShows, getDroneShow, createDroneShow, updateDroneShow, deleteDroneShow } from '../../api.js';

const $ = selector => document.querySelector(selector);
const defaultFormation = createFormation('circle', 20);
const state = {
    selectedType: 'circle',
    editor: structuredClone(defaultFormation),
    timeline: [],
    transitions: [],
    selectedStep: -1,
    selectedTransition: -1,
    selectedDrone: 0,
    transitionEditor: null,
    minimumSeparation: 2,
    savedShows: [],
    customFormations: [],
    expandedCategories: { '2D': true, '3D': false, 'Advanced 3D': false },
    activeShowId: null,
    activeShowName: '',
    activeShowDescription: '',
    isDirty: false,
    backendConnected: null,
};
let rendererHandle; let camera; let controls; let scene; let simulation; let cameraTransition = false; let lastTime = performance.now(); let lastPlayingState; let activeWorkspace = 'library';

function newFormationId() { return `formation-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`; }
function transitionKey(fromId, toId) { return `${fromId}::${toId}`; }
function normalizeTransitions() {
    const old = new Map(state.transitions.map(item => [transitionKey(item.fromId, item.toId), item]));
    state.transitions = state.timeline.slice(0, -1).map((from, index) => { const to = state.timeline[index + 1]; const preserved = old.get(transitionKey(from.id, to.id)); return preserved ? { ...preserved, fromId: from.id, toId: to.id } : { fromId: from.id, toId: to.id, duration: 3, holdDuration: 5 }; });
}
function syncSimulation() { normalizeTransitions(); simulation?.setTimeline(state.timeline, state.transitions); }
function refreshSimulationReferences() {
    normalizeTransitions();
    if (!simulation) return;
    if (simulation.playing || simulation.paused) {
        simulation.setTimeline(state.timeline, state.transitions);
    } else {
        simulation.timeline = state.timeline;
        simulation.transitions = state.transitions;
    }
}
function renderActiveShowBanner() {
    const banner = $('#active-show-banner');
    if (!banner) return;
    const title = state.activeShowName || (state.activeShowId ? 'Saved Show' : 'Untitled Show');
    banner.classList.toggle('is-dirty', state.isDirty);
    banner.innerHTML = `<span>${escapeHtml(title)}</span>${state.isDirty ? '<span class="dirty-pill">Unsaved</span>' : ''}`;
}
function setDirty(dirty) {
    state.isDirty = Boolean(dirty);
    renderActiveShowBanner();
}
function commitSelectedFormationEdit({ markChanged = true } = {}) {
    if (state.selectedStep < 0 || !state.timeline[state.selectedStep]) return false;
    const saved = normalizeFormation(structuredClone(state.editor));
    saved.id = state.timeline[state.selectedStep].id;
    state.timeline[state.selectedStep] = saved;
    state.selectedType = saved.type;
    refreshSimulationReferences();
    if (markChanged) state.isDirty = true;
    return true;
}
function commitSelectedTransitionEdit({ markChanged = true } = {}) {
    if (state.selectedTransition < 0 || !state.transitionEditor) return false;
    const from = state.timeline[state.selectedTransition];
    const to = state.timeline[state.selectedTransition + 1];
    if (!from || !to) return false;
    state.transitions[state.selectedTransition] = {
        ...state.transitionEditor,
        duration: Math.max(0, Number(state.transitionEditor.duration) || 0),
        holdDuration: Math.max(0, Number(state.transitionEditor.holdDuration) || 0),
        fromId: from.id,
        toId: to.id,
    };
    refreshSimulationReferences();
    if (markChanged) state.isDirty = true;
    return true;
}
function commitActiveEdits() {
    commitSelectedFormationEdit({ markChanged: true });
    commitSelectedTransitionEdit({ markChanged: true });
}
function confirmDiscardUnsaved(actionLabel) {
    if (!state.isDirty) return true;
    const name = state.activeShowName || 'Untitled Show';
    return window.confirm(`You have unsaved changes to “${name}”. Discard them and ${actionLabel}?`);
}
function activateSidebar(tabName) { document.querySelectorAll('[data-sidebar-tab]').forEach(tab => { const active = tab.dataset.sidebarTab === tabName; tab.classList.toggle('is-active', active); tab.setAttribute('aria-selected', String(active)); }); document.querySelectorAll('[data-sidebar-panel]').forEach(panel => { panel.hidden = activeWorkspace === 'library' ? false : panel.dataset.sidebarPanel !== tabName; panel.classList.toggle('is-active', panel.dataset.sidebarPanel === tabName); }); }

function setWorkspace(workspace) {
    if (!['library', 'builder'].includes(workspace) || workspace === activeWorkspace) return;
    commitActiveEdits();
    activeWorkspace = workspace;
    const root = $('.show-workspace');
    document.body.classList.toggle('stage-library-clean', workspace === 'library');
    document.body.classList.toggle('builder-workspace-active', workspace === 'builder');
    root.dataset.workspaceRoot = workspace;
    root.classList.toggle('is-library-workspace', workspace === 'library');
    root.classList.toggle('is-builder-workspace', workspace === 'builder');
    $('#stage-kicker').textContent = workspace === 'builder' ? 'SHOW PREVIEW' : '02 / STAGE';
    document.querySelectorAll('[data-workspace]').forEach(button => {
        const active = button.dataset.workspace === workspace;
        button.classList.toggle('is-active', active);
        button.setAttribute('aria-selected', String(active));
    });
    activateSidebar(workspace === 'library' ? 'assets' : 'inspector');
    renderAll();
    requestAnimationFrame(() => {
        rendererHandle?.resize();
        camera?.resize($('#show-viewport').clientWidth / Math.max($('#show-viewport').clientHeight, 1));
        fitScene(true);
    });
}

function renderFormationLibrary() {
    const groups = [['2D FORMATIONS', '2D'], ['3D FORMATIONS', '3D'], ['SPECIAL FORMATIONS', 'Advanced 3D']];
    $('#formation-library').innerHTML = groups.map(([label, dimension]) => `<details class="formation-category" data-formation-category="${dimension}" ${state.expandedCategories[dimension] ? 'open' : ''}><summary class="formation-category-title"><span>${label}</span><span class="category-chevron" aria-hidden="true"></span></summary><div class="formation-grid">${FORMATION_PRESETS.filter(item => item.dimension === dimension).map(item => `<button class="formation-card${item.id === state.selectedType ? ' is-selected' : ''}" data-formation-type="${escapeHtml(item.id)}" type="button"><strong>${escapeHtml(item.name)}</strong></button>`).join('')}</div></details>`).join('');
    document.querySelectorAll('[data-formation-category]').forEach(category => category.addEventListener('toggle', () => { state.expandedCategories[category.dataset.formationCategory] = category.open; }));
    const selectFormation = type => { commitActiveEdits(); const preservePreview = state.selectedStep < 0 && state.editor.type === type; state.selectedType = type; if (!preservePreview) state.editor = createFormation(type, state.editor.count); state.selectedStep = -1; state.selectedTransition = -1; state.transitionEditor = null; state.selectedDrone = 0; activateSidebar('assets'); renderAll(); fitScene(); };
    document.querySelectorAll('[data-formation-type]').forEach(button => button.addEventListener('click', () => selectFormation(button.dataset.formationType)));
    renderCustomFormations();
}

function loadCustomFormations() {
    try { state.customFormations = JSON.parse(localStorage.getItem('deadlock-drone-formations') || '[]'); }
    catch { state.customFormations = []; }
}
function persistCustomFormations() { localStorage.setItem('deadlock-drone-formations', JSON.stringify(state.customFormations)); }
function renderCustomFormations() {
    const list = $('#custom-formations-list'); if (!list) return;
    const summary = $('#current-show-summary');
    if (summary) summary.innerHTML = state.activeShowName
        ? `<div class="show-name-row"><span>Show: <strong>${escapeHtml(state.activeShowName)}</strong></span><button type="button" data-show-local-action="rename">Rename</button><button type="button" data-show-local-action="save">Save</button><button type="button" data-show-local-action="delete">Delete</button></div>${state.timeline.length >= 5 ? '<p class="sequence-limit">Show is full (5 formations maximum).</p>' : ''}`
        : '<p class="empty-state">Create a show before adding formations.</p>';
    list.innerHTML = state.timeline.length ? state.timeline.map((item, index) => `<article class="custom-formation-item sequence-library-item${index === state.selectedStep ? ' is-selected' : ''}" data-sequence-index="${index}"><button class="sequence-library-select" type="button"><span>${String(index + 1).padStart(2, '0')}</span><strong>${escapeHtml(item.name)}</strong></button><div class="sequence-library-actions"><button type="button" data-left-sequence-action="up" title="Move up" ${index === 0 ? 'disabled' : ''}>↑</button><button type="button" data-left-sequence-action="down" title="Move down" ${index === state.timeline.length - 1 ? 'disabled' : ''}>↓</button><button type="button" data-left-sequence-action="delete" title="Remove">×</button></div></article>`).join('') : '<p class="empty-state">No formations in this show yet.</p>';
    list.querySelectorAll('.sequence-library-select').forEach(button => button.addEventListener('click', () => selectSequence(Number(button.closest('[data-sequence-index]').dataset.sequenceIndex))));
    list.querySelectorAll('[data-left-sequence-action]').forEach(button => button.addEventListener('click', event => { event.stopPropagation(); const index = Number(button.closest('[data-sequence-index]').dataset.sequenceIndex); const action = button.dataset.leftSequenceAction; if (action === 'delete') deleteSequence(index); else reorderSequence(index, index + (action === 'up' ? -1 : 1)); }));
    summary?.querySelectorAll('[data-show-local-action]').forEach(button => button.addEventListener('click', () => { if (button.dataset.showLocalAction === 'rename') openShowDialog('rename-local', { name: state.activeShowName }); else if (button.dataset.showLocalAction === 'delete') deleteCurrentShow(); else saveCurrentShow(); }));
}
function saveCustomFormation() {
    commitActiveEdits();
    openShowDialog('custom', { name: state.editor.name });
}
function persistCustomFormationSnapshot(name) {
    if (!name?.trim()) return;
    const snapshot = structuredClone(normalizeFormation(state.editor));
    snapshot.id = `custom-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    snapshot.name = name.trim();
    state.customFormations.push(snapshot);
    persistCustomFormations(); renderCustomFormations(); setSavedStatus(`Saved formation “${snapshot.name}”.`);
}
function handleCustomFormationAction(action, id) {
    const index = state.customFormations.findIndex(item => item.id === id); if (index < 0) return;
    const item = state.customFormations[index];
    if (action === 'load') { commitActiveEdits(); state.editor = structuredClone(item); state.selectedType = item.type; state.selectedStep = -1; state.selectedTransition = -1; state.transitionEditor = null; state.selectedDrone = 0; renderAll(); fitScene(); }
    else if (action === 'add') { state.editor = structuredClone(item); state.selectedType = item.type; addSequence(); }
    else if (action === 'rename') { const name = window.prompt('Rename formation:', item.name); if (name?.trim()) { item.name = name.trim(); persistCustomFormations(); renderCustomFormations(); } }
    else if (action === 'delete' && window.confirm(`Delete “${item.name}”?`)) { state.customFormations.splice(index, 1); persistCustomFormations(); renderCustomFormations(); }
}

function ensureEditorForm() {
    if ($('#formation-editor')) return;
    $('#inspector-editor-slot').innerHTML = `<section id="formation-editor" class="show-section formation-editor"><div class="show-section-heading"><div><p class="eyebrow">Formation settings</p><h2 id="editor-name">Circle</h2></div></div><div class="field-grid"><label class="formation-name-field">Formation name<input id="formation-name" type="text" maxlength="60"></label><label>Type<select id="formation-type"></select></label><label>Drone count<input id="drone-count" type="number" min="1" max="200"></label><label>Spacing<input id="formation-spacing" type="number" min=".2" step=".5"></label><label>Scale<input id="formation-scale" type="number" min=".1" step=".1"></label><label>Altitude<input id="formation-altitude" type="number" min="0" step=".5"></label></div><details><summary>Advanced settings</summary><div class="field-grid"><label>Rotation Y<input id="formation-rotation" type="number"></label><label>Position X<input id="formation-position-x" type="number" step=".5"></label><label>Position Y<input id="formation-position-y" type="number" step=".5"></label><label>Position Z<input id="formation-position-z" type="number" step=".5"></label></div><div class="drone-edit"><h3>Individual drone coordinates</h3><label>Drone<select id="drone-selector"></select></label><div class="field-grid"><label>X<input id="drone-x" type="number" step=".1"></label><label>Y<input id="drone-y" type="number" step=".1"></label><label>Z<input id="drone-z" type="number" step=".1"></label></div></div></details><button id="add-formation" class="gold-button settings-add-button" type="button">＋ Add to show</button><p id="sequence-limit" class="sequence-limit" hidden>Maximum of five formations reached.</p></section>`;
}

function setInputValue(selector, value) {
    const input = $(selector);
    if (input && document.activeElement !== input) input.value = value;
}

function renderEditor() {
    ensureEditorForm();
    const form = $('#formation-editor'); const slot = $('#inspector-editor-slot'); if (form.parentElement !== slot) slot.appendChild(form);
    state.editor = normalizeFormation(state.editor);
    $('#editor-name').textContent = state.editor.name; setInputValue('#formation-name', state.editor.name); $('#formation-type').innerHTML = FORMATION_PRESETS.map(item => `<option value="${item.id}">${item.name}</option>`).join(''); $('#formation-type').value = state.editor.type;
    setInputValue('#drone-count', state.editor.count); setInputValue('#formation-spacing', state.editor.spacing); setInputValue('#formation-altitude', state.editor.altitude); setInputValue('#formation-scale', state.editor.scale); setInputValue('#formation-rotation', Math.round(THREE.MathUtils.radToDeg(state.editor.rotation.y))); setInputValue('#formation-position-x', state.editor.position.x); setInputValue('#formation-position-y', state.editor.position.y); setInputValue('#formation-position-z', state.editor.position.z);
    const positions = formationWorldPositions(state.editor);
    state.selectedDrone = clampSelectedDroneIndex(state.selectedDrone, positions.length);
    const selected = positions[state.selectedDrone] || positions[0];
    $('#drone-selector').innerHTML = positions.map((_, index) => `<option value="${index}">Drone ${String(index + 1).padStart(2, '0')}</option>`).join(''); $('#drone-selector').value = String(state.selectedDrone);
    setInputValue('#drone-x', selected ? selected.x.toFixed(2) : '0.00'); setInputValue('#drone-y', selected ? selected.y.toFixed(2) : '0.00'); setInputValue('#drone-z', selected ? selected.z.toFixed(2) : '0.00');
    $('#sequence-limit').hidden = state.timeline.length < 5; $('#add-formation').disabled = state.timeline.length >= 5;
}

function renderTransitionEditor() {
    const editor = $('#transition-editor'); editor.hidden = state.selectedTransition < 0; if (state.selectedTransition < 0) return;
    const from = state.timeline[state.selectedTransition]; const to = state.timeline[state.selectedTransition + 1]; const transition = state.transitionEditor || state.transitions[state.selectedTransition]; $('#transition-title').textContent = `${from.name} → ${to.name}`; $('#transition-duration').value = transition.duration; $('#transition-hold').value = transition.holdDuration;
}

function renderSequence() {
    const container = $('#timeline-list'); let html = '';
    if (!container) return;
    state.timeline.forEach((step, index) => {
        html += `<article class="sequence-item${index === state.selectedStep ? ' is-selected' : ''}" draggable="true" data-sequence-index="${index}"><button class="sequence-select" type="button"><span>${String(index + 1).padStart(2, '0')}</span><strong>${escapeHtml(step.name)}</strong></button><div class="sequence-actions"><button type="button" data-sequence-action="duplicate" title="Duplicate">＋</button><button type="button" data-sequence-action="delete" title="Delete">×</button></div></article>`;
        if (index < state.timeline.length - 1) { const transition = state.transitions[index]; html += `<button class="sequence-connector${index === state.selectedTransition ? ' is-selected' : ''}" type="button" data-transition-index="${index}" title="Edit transition"><span>→</span><small>${transition.duration}s · hold ${transition.holdDuration}s</small></button>`; }
    });
    if (!state.timeline.length) html = '<p class="empty-state">Select a formation from the Library, then add it to begin.</p>';
    if (state.timeline.length < 5) html += '<button class="sequence-add-slot" type="button" data-add-slot="next">＋ Add Formation</button>';
    container.innerHTML = html || '<p class="empty-state">Select a formation from the Library, then add it to begin.</p>';
    const sequenceLabel = document.querySelector('.timeline-panel .muted-label');
    if (sequenceLabel) sequenceLabel.textContent = `${state.timeline.length} / 5 formations`;
    container.querySelectorAll('.sequence-select').forEach(button => button.addEventListener('click', () => selectSequence(Number(button.closest('[data-sequence-index]').dataset.sequenceIndex))));
    container.querySelectorAll('[data-transition-index]').forEach(button => button.addEventListener('click', () => selectTransition(Number(button.dataset.transitionIndex))));
    container.querySelectorAll('[data-add-slot]').forEach(button => button.addEventListener('click', () => { setWorkspace('library'); requestAnimationFrame(() => $('#formation-library').scrollIntoView({ block: 'nearest' })); }));
    container.querySelectorAll('[data-sequence-action]').forEach(button => button.addEventListener('click', event => { event.stopPropagation(); const index = Number(button.closest('[data-sequence-index]').dataset.sequenceIndex); if (button.dataset.sequenceAction === 'delete') deleteSequence(index); else duplicateSequence(index); }));
    container.querySelectorAll('.sequence-item').forEach(item => { item.addEventListener('dragstart', event => { event.dataTransfer.setData('text/plain', item.dataset.sequenceIndex); item.classList.add('is-dragging'); }); item.addEventListener('dragend', () => item.classList.remove('is-dragging')); item.addEventListener('dragover', event => event.preventDefault()); item.addEventListener('drop', event => { event.preventDefault(); reorderSequence(Number(event.dataTransfer.getData('text/plain')), Number(item.dataset.sequenceIndex)); }); });
}

function selectSequence(index) { commitActiveEdits(); state.selectedStep = index; state.selectedTransition = -1; state.transitionEditor = null; state.editor = normalizeFormation(structuredClone(state.timeline[index])); state.selectedType = state.editor.type; state.selectedDrone = 0; activateSidebar('inspector'); renderAll(); fitScene(); }
function selectTransition(index) { commitActiveEdits(); state.selectedStep = -1; state.selectedTransition = index; state.transitionEditor = structuredClone(state.transitions[index]); activateSidebar('inspector'); renderAll(); }
function addSequence() { if (!state.activeShowName) { setSavedStatus('Create or select a show before adding a formation.', true); openShowDialog('create-show', { name: '' }); return; } if (state.timeline.length >= 5) { setSavedStatus('Show sequence is full. Remove a formation before adding another.', true); return; } commitActiveEdits(); const added = normalizeFormation(structuredClone(state.editor)); added.id = newFormationId(); state.timeline.push(added); if (activeWorkspace === 'builder') { state.selectedStep = state.timeline.length - 1; state.editor = structuredClone(added); } else { state.selectedStep = -1; } state.selectedTransition = -1; state.transitionEditor = null; state.isDirty = true; normalizeTransitions(); syncSimulation(); activateSidebar(activeWorkspace === 'library' ? 'assets' : 'inspector'); renderAll(); fitScene(); setSavedStatus(`${added.name} added to the show sequence.`); }
function deleteSequence(index) { commitActiveEdits(); state.timeline.splice(index, 1); state.selectedStep = -1; state.selectedTransition = -1; state.transitionEditor = null; state.editor = createFormation(state.selectedType, state.editor.count); state.selectedDrone = 0; state.isDirty = true; normalizeTransitions(); syncSimulation(); activateSidebar('assets'); renderAll(); fitScene(); }
function duplicateSequence(index) { if (state.timeline.length >= 5) return; commitActiveEdits(); const copy = normalizeFormation(structuredClone(state.timeline[index])); copy.id = newFormationId(); state.timeline.splice(index + 1, 0, copy); state.selectedStep = index + 1; state.selectedTransition = -1; state.transitionEditor = null; state.editor = structuredClone(copy); state.selectedDrone = 0; state.isDirty = true; normalizeTransitions(); syncSimulation(); activateSidebar('inspector'); renderAll(); fitScene(); }
function reorderSequence(from, to) { if (from === to || from < 0 || to < 0 || from >= state.timeline.length || to >= state.timeline.length) return; commitActiveEdits(); const [item] = state.timeline.splice(from, 1); state.timeline.splice(to, 0, item); state.selectedStep = to; state.selectedTransition = -1; state.transitionEditor = null; state.editor = normalizeFormation(structuredClone(item)); state.selectedDrone = 0; state.isDirty = true; normalizeTransitions(); syncSimulation(); renderAll(); fitScene(); }

function showDocument(name = state.activeShowName || 'Untitled Show', description = state.activeShowDescription) {
    commitActiveEdits();
    return { version: 1, name, description, formations: structuredClone(state.timeline), transitions: structuredClone(state.transitions) };
}
function applyShowDocument(saved, { preserveSelection = false, dirty = false } = {}) {
    validateShowDocument(saved);
    const prevStep = state.selectedStep;
    const prevTransition = state.selectedTransition;
    const prevDrone = state.selectedDrone;
    state.timeline = structuredClone(saved.formations).map(step => normalizeFormation(step));
    state.transitions = structuredClone(saved.transitions);
    state.activeShowId = saved.id || null;
    state.activeShowName = saved.name || '';
    state.activeShowDescription = saved.description || '';
    state.isDirty = Boolean(dirty);
    if (preserveSelection && prevStep >= 0 && prevStep < state.timeline.length) {
        state.selectedStep = prevStep;
        state.selectedTransition = -1;
        state.transitionEditor = null;
        state.editor = structuredClone(state.timeline[prevStep]);
        state.selectedDrone = clampSelectedDroneIndex(prevDrone, state.editor.count);
    } else if (preserveSelection && prevTransition >= 0 && prevTransition < state.transitions.length) {
        state.selectedStep = -1;
        state.selectedTransition = prevTransition;
        state.transitionEditor = structuredClone(state.transitions[prevTransition]);
    } else {
        state.selectedStep = state.timeline.length ? 0 : -1;
        state.selectedTransition = -1;
        state.transitionEditor = null;
        state.editor = state.timeline[0] ? structuredClone(state.timeline[0]) : createFormation('circle', 20);
        state.selectedDrone = 0;
    }
    state.selectedType = state.editor.type;
    normalizeTransitions();
    syncSimulation();
    if (!preserveSelection) activateSidebar(state.timeline.length ? 'inspector' : 'assets');
    renderAll();
    if (!preserveSelection) fitScene();
}
function renderSavedShows() {
    const list = $('#saved-shows-list'); if (!list) return;
    list.innerHTML = state.savedShows.length ? state.savedShows.map(show => `<article class="saved-show-item"><div><strong>${escapeHtml(show.name)}</strong><small>${escapeHtml(show.description || 'No description')}</small></div><div class="saved-show-actions"><button type="button" data-show-action="load" data-show-id="${escapeHtml(show.id)}">Load</button><button type="button" data-show-action="update" data-show-id="${escapeHtml(show.id)}">Update</button><button type="button" data-show-action="rename" data-show-id="${escapeHtml(show.id)}">Rename</button><button type="button" data-show-action="duplicate" data-show-id="${escapeHtml(show.id)}">Duplicate</button><button type="button" data-show-action="delete" data-show-id="${escapeHtml(show.id)}">Delete</button></div></article>`).join('') : '<p class="empty-state">No saved shows yet.</p>';
    list.querySelectorAll('[data-show-action]').forEach(button => button.addEventListener('click', () => handleSavedShowAction(button.dataset.showAction, button.dataset.showId)));
}
function setSavedStatus(message, isError = false) { const status = $('#saved-shows-status'); if (status) { status.textContent = message; status.classList.toggle('is-error', isError); } }
function updateBackendBadge(connected) {
    state.backendConnected = connected;
    const badge = $('#backend-status');
    if (!badge) return;
    badge.classList.toggle('is-offline', connected === false);
    badge.innerHTML = connected === null
        ? '<span class="status-dot"></span> Checking backend…'
        : connected
            ? '<span class="status-dot"></span> Backend online'
            : '<span class="status-dot"></span> Backend offline';
}
async function refreshSavedShows() {
    try {
        state.savedShows = await listDroneShows();
        updateBackendBadge(true);
        renderSavedShows();
    } catch (error) {
        updateBackendBadge(false);
        setSavedStatus(formatBackendError(error), true);
    }
}
async function checkBackendHealth() {
    const ok = await checkConnection();
    updateBackendBadge(ok);
}
function setDialogError(message = '') {
    const err = $('#show-details-error');
    if (!err) return;
    err.textContent = message;
    err.hidden = !message;
}
function openShowDialog(mode, show = {}) {
    const dialog = $('#show-details-dialog');
    const isLocalShow = mode === 'create-show' || mode === 'rename-local';
    dialog.classList.toggle('is-custom-save', mode === 'custom' || isLocalShow);
    $('#show-details-title').textContent = mode === 'custom' ? 'Save Formation' : mode === 'rename-local' ? 'Rename Show' : mode === 'create-show' ? 'Create Show' : mode === 'rename' ? 'Rename Show' : mode === 'save-as' ? 'Save Show As' : 'Save Show';
    const defaultName = mode === 'save-as' && (show.name || state.activeShowName)
        ? `${show.name || state.activeShowName} Copy`
        : (show.name ?? state.activeShowName ?? '');
    $('#show-details-name').value = defaultName;
    $('#show-details-description').value = show.description ?? state.activeShowDescription ?? '';
    $('#show-details-description').closest('label').hidden = mode === 'custom' || isLocalShow;
    $('#show-details-name').closest('label').firstChild.textContent = mode === 'custom' ? 'Formation name' : 'Show name';
    setDialogError('');
    dialog.dataset.mode = mode;
    dialog.dataset.showId = show.id || '';
    dialog.showModal();
    $('#show-details-name').focus();
}
async function saveCurrentShow() {
    commitActiveEdits();
    if (!state.activeShowId || !state.activeShowName.trim()) {
        openShowDialog('save', { name: state.activeShowName, description: state.activeShowDescription });
        return;
    }
    try {
        const saved = await updateDroneShow(state.activeShowId, {
            name: state.activeShowName,
            description: state.activeShowDescription,
            show: showDocument(),
        });
        updateBackendBadge(true);
        applyShowDocument(saved, { preserveSelection: true, dirty: false });
        await refreshSavedShows();
        setSavedStatus(`Saved “${saved.name}”.`);
    } catch (error) {
        setSavedStatus(`Save failed: ${formatBackendError(error)}`, true);
    }
}
function newShow() {
    if (!confirmDiscardUnsaved('start a new show')) return;
    state.timeline = [];
    state.transitions = [];
    state.activeShowId = null;
    state.activeShowName = '';
    state.activeShowDescription = '';
    state.selectedStep = -1;
    state.selectedTransition = -1;
    state.transitionEditor = null;
    state.selectedType = 'circle';
    state.editor = createFormation('circle', 20);
    state.selectedDrone = 0;
    state.isDirty = false;
    normalizeTransitions();
    syncSimulation();
    activateSidebar('assets');
    renderAll();
    fitScene(true);
    setSavedStatus('Started a new show.');
}
async function deleteCurrentShow() {
    if (!state.activeShowName) return;
    if (!window.confirm(`Delete show “${state.activeShowName}”? This will remove its saved sequence.`)) return;
    const deletedName = state.activeShowName;
    try {
        if (state.activeShowId) {
            await deleteDroneShow(state.activeShowId);
            await refreshSavedShows();
        }
        state.timeline = [];
        state.transitions = [];
        state.activeShowId = null;
        state.activeShowName = '';
        state.activeShowDescription = '';
        state.selectedStep = -1;
        state.selectedTransition = -1;
        state.transitionEditor = null;
        state.selectedDrone = 0;
        state.editor = createFormation(state.selectedType, state.editor.count);
        state.isDirty = false;
        normalizeTransitions();
        syncSimulation();
        renderAll();
        fitScene(true);
        setSavedStatus(`Deleted show “${deletedName}”.`);
    } catch (error) {
        setSavedStatus(`Delete failed: ${formatBackendError(error)}`, true);
    }
}
async function saveFromDialog(event) {
    event.preventDefault();
    const dialog = $('#show-details-dialog');
    const mode = dialog.dataset.mode;
    const name = $('#show-details-name').value.trim();
    const description = $('#show-details-description').value.trim();
    if (!name) {
        setDialogError('Enter a show name.');
        $('#show-details-name').focus();
        return;
    }
    if (mode === 'custom') {
        persistCustomFormationSnapshot(name);
        $('#show-details-description').closest('label').hidden = false;
        dialog.classList.remove('is-custom-save');
        $('#show-details-name').closest('label').firstChild.textContent = 'Show name';
        dialog.close();
        return;
    }
    if (mode === 'create-show' || mode === 'rename-local') {
        if (mode === 'create-show') {
            if (!confirmDiscardUnsaved('create a new show')) return;
            state.timeline = [];
            state.transitions = [];
            state.activeShowId = null;
            state.activeShowDescription = '';
            state.selectedStep = -1;
            state.selectedTransition = -1;
            state.transitionEditor = null;
            state.selectedDrone = 0;
            state.editor = createFormation(state.selectedType, state.editor.count);
        }
        state.activeShowName = name;
        state.isDirty = false;
        normalizeTransitions();
        syncSimulation();
        dialog.close();
        $('#show-details-description').closest('label').hidden = false;
        dialog.classList.remove('is-custom-save');
        renderAll();
        fitScene(true);
        return;
    }
    try {
        let saved;
        if (mode === 'rename' && dialog.dataset.showId) {
            const target = await getDroneShow(dialog.dataset.showId);
            saved = await updateDroneShow(dialog.dataset.showId, {
                name,
                description,
                show: { version: 1, name, description, formations: target.formations, transitions: target.transitions },
            });
            dialog.close();
            if (state.activeShowId === saved.id) {
                state.activeShowName = saved.name;
                state.activeShowDescription = saved.description || '';
                renderActiveShowBanner();
            }
            await refreshSavedShows();
            setSavedStatus(`Renamed to “${saved.name}”.`);
            return;
        }
        const payload = { name, description, show: showDocument(name, description) };
        if (mode === 'update' && dialog.dataset.showId) {
            saved = await updateDroneShow(dialog.dataset.showId, payload);
        } else {
            saved = await createDroneShow(payload);
        }
        dialog.close();
        updateBackendBadge(true);
        applyShowDocument(saved, { preserveSelection: true, dirty: false });
        await refreshSavedShows();
        setSavedStatus(`Saved “${saved.name}”.`);
    } catch (error) {
        const message = formatBackendError(error);
        setDialogError(message);
        setSavedStatus(`Save failed: ${message}`, true);
    }
}
async function handleSavedShowAction(action, id) {
    const summary = state.savedShows.find(show => show.id === id);
    if (!summary) return;
    try {
        if (action === 'load') {
            if (!confirmDiscardUnsaved(`load “${summary.name}”`)) return;
            const loaded = await getDroneShow(id);
            applyShowDocument(loaded, { dirty: false });
            if (activeWorkspace === 'builder') {
                const dialog = $('#saved-shows-dialog');
                dialog?.classList.remove('builder-load-mode');
                dialog?.close();
            }
            setSavedStatus(`Loaded “${loaded.name}”.`);
        } else if (action === 'update') {
            commitActiveEdits();
            if (state.activeShowId !== id && !window.confirm(`Overwrite saved show “${summary.name}” with the current sequence?`)) return;
            const saved = await updateDroneShow(id, {
                name: summary.name,
                description: summary.description || '',
                show: showDocument(summary.name, summary.description || ''),
            });
            applyShowDocument(saved, { preserveSelection: true, dirty: false });
            await refreshSavedShows();
            setSavedStatus(`Updated “${saved.name}”.`);
        } else if (action === 'rename') {
            openShowDialog('rename', summary);
        } else if (action === 'duplicate') {
            const source = await getDroneShow(id);
            const saved = await createDroneShow({
                name: `${source.name} Copy`,
                description: source.description || '',
                show: { version: 1, name: `${source.name} Copy`, description: source.description || '', formations: source.formations, transitions: source.transitions },
            });
            await refreshSavedShows();
            setSavedStatus(`Duplicated “${saved.name}”.`);
        } else if (action === 'delete' && window.confirm(`Delete “${summary.name}”?`)) {
            await deleteDroneShow(id);
            if (state.activeShowId === id) {
                state.activeShowId = null;
                state.activeShowName = '';
                state.activeShowDescription = '';
                if (state.timeline.length) state.isDirty = true;
                renderActiveShowBanner();
            }
            await refreshSavedShows();
            setSavedStatus(`Deleted “${summary.name}”.`);
        }
    } catch (error) {
        setSavedStatus(`Saved show action failed: ${formatBackendError(error)}`, true);
    }
}
async function importShowFile(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
        if (!confirmDiscardUnsaved('import a show file')) {
            event.target.value = '';
            return;
        }
        const imported = JSON.parse(await file.text());
        applyShowDocument(imported, { dirty: imported.formations?.length > 0 });
        setSavedStatus('Imported show loaded locally. Click Save or Save As to persist it.');
    } catch (error) {
        setSavedStatus(`Import failed: ${error.message}`, true);
    }
    event.target.value = '';
}
function exportShow() {
    const doc = showDocument();
    const blob = new Blob([JSON.stringify(doc, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${(state.activeShowName || 'drone-show').replace(/[^a-z0-9_-]+/gi, '-').toLowerCase()}.json`;
    link.hidden = true;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function activeSafetyFormation() {
    if (simulation?.timeline?.length && !simulation.previewFormation) {
        return simulation.timeline[simulation.currentStepIndex] || null;
    }
    return simulation?.previewFormation || (state.selectedStep >= 0 ? state.timeline[state.selectedStep] : state.editor);
}
function applyActiveSafetyHighlight() {
    const formation = activeSafetyFormation();
    const conflicts = formation ? detectConflicts(formationWorldPositions(formation), state.minimumSeparation) : [];
    simulation?.setConflictDrones(conflicts.flatMap(conflict => [conflict.a, conflict.b]));
}
function renderSafety() { const conflicts = state.timeline.flatMap(step => detectConflicts(formationWorldPositions(step), state.minimumSeparation)); $('#safety-count').textContent = String(conflicts.length); $('#safety-panel').classList.toggle('has-warning', conflicts.length > 0); $('#safety-state').textContent = conflicts.length ? 'WARNING' : 'SAFE'; $('#safety-distance').textContent = `${Number(state.minimumSeparation).toFixed(1)} m`; $('#safety-detail').textContent = conflicts.length ? `${conflicts.length} potential close-approach pair${conflicts.length === 1 ? '' : 's'} detected across the sequence.` : 'No formation positions are inside the minimum separation threshold.'; applyActiveSafetyHighlight(); }
function renderBuilderShowInfo() {
    const name = $('#builder-loaded-show-name');
    const count = $('#builder-loaded-show-count');
    if (!name || !count) return;
    name.textContent = state.activeShowName || 'No show loaded';
    count.textContent = String(state.timeline.length);
}
function openBuilderLoadShow() {
    const dialog = $('#saved-shows-dialog');
    if (!dialog) return;
    dialog.classList.add('builder-load-mode');
    if (!state.savedShows.length) setSavedStatus('No saved shows yet. Create and save a show in Formation Library first.', true);
    dialog.showModal();
}
function renderAll() { renderFormationLibrary(); renderEditor(); renderTransitionEditor(); renderSequence(); renderSavedShows(); renderActiveShowBanner(); renderBuilderShowInfo(); $('#show-viewport').dataset.previewFormation = state.editor.type; $('#show-viewport').dataset.previewCount = String(state.editor.count); simulation?.setPreview(state.editor); renderSafety(); updateSimulationActions(); }
function updateEditor(field, value) {
    if (value === '' || value === '-' || value === '.' || value === '-.') return;
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) return;
    if (field === 'count') {
        const nextCount = clampDroneCount(numeric, state.editor.count);
        state.editor.count = nextCount;
        state.editor.overrides = pruneFormationOverrides(state.editor.overrides, nextCount);
        state.selectedDrone = clampSelectedDroneIndex(state.selectedDrone, nextCount);
    }
    else if (field === 'spacing') state.editor.spacing = Math.max(.2, numeric);
    else if (field === 'altitude') state.editor.altitude = Math.max(0, numeric);
    else if (field === 'scale') state.editor.scale = Math.max(.1, numeric);
    else if (field === 'rotation') state.editor.rotation.y = THREE.MathUtils.degToRad(numeric);
    else if (field.startsWith('position.')) state.editor.position[field.split('.')[1]] = numeric;
    commitSelectedFormationEdit({ markChanged: true });
    renderAll();
}
function updateFormationName(value) {
    const name = String(value || '').trim();
    if (!name) return;
    state.editor.name = name;
    commitSelectedFormationEdit({ markChanged: true });
    $('#editor-name').textContent = name;
    renderSequence();
    renderActiveShowBanner();
}
function updateDroneCoordinate(axis, rawValue) {
    if (rawValue === '' || rawValue === '-' || rawValue === '.' || rawValue === '-.') return;
    const numeric = Number(rawValue);
    if (!Number.isFinite(numeric)) return;
    const index = clampSelectedDroneIndex(state.selectedDrone, state.editor.count);
    state.selectedDrone = index;
    const positions = formationWorldPositions(state.editor);
    const current = positions[index];
    if (!current) return;
    const targetWorld = { x: current.x, y: current.y, z: current.z, [axis]: numeric };
    state.editor.overrides[index] = worldToLocalPoint(targetWorld, state.editor);
    commitSelectedFormationEdit({ markChanged: true });
    renderAll();
}
function updateTransition(field, rawValue) {
    if (rawValue === '' || rawValue === '-' || rawValue === '.' || rawValue === '-.') return;
    const numeric = Number(rawValue);
    if (!Number.isFinite(numeric) || !state.transitionEditor) return;
    state.transitionEditor[field] = Math.max(0, numeric);
    commitSelectedTransitionEdit({ markChanged: true });
    renderSequence();
    renderActiveShowBanner();
    updateSimulationActions();
}

function bindSidebarTabs() { document.querySelectorAll('[data-sidebar-tab]').forEach(tab => tab.addEventListener('click', () => activateSidebar(tab.dataset.sidebarTab))); }
function bindUi() {
    document.querySelectorAll('[data-workspace]').forEach(button => button.addEventListener('click', () => setWorkspace(button.dataset.workspace)));
    $('#create-show').addEventListener('click', () => openShowDialog('create-show', { name: '' }));
    $('#builder-load-show')?.addEventListener('click', openBuilderLoadShow);
    document.querySelectorAll('[data-studio-action]').forEach(button => button.addEventListener('click', () => {
        const action = button.dataset.studioAction;
        if (action === 'shows') {
            $('#saved-shows-dialog')?.showModal();
        } else if (action === 'save') {
            saveCurrentShow();
        } else if (action === 'save-as') {
            commitActiveEdits();
            openShowDialog('save-as', { name: state.activeShowName, description: state.activeShowDescription });
        }
    }));
    $('#add-formation').addEventListener('click', addSequence);
    $('#save-transition').addEventListener('click', () => {
        if (commitSelectedTransitionEdit({ markChanged: true })) {
            renderAll();
            setSavedStatus('Transition timing updated.');
        }
    });
    $('#minimum-separation').addEventListener('input', event => {
        const numeric = Number(event.target.value);
        if (!Number.isFinite(numeric) || numeric < 0.1) return;
        state.minimumSeparation = numeric;
        renderSafety();
    });
    $('#minimum-separation').addEventListener('change', event => {
        event.target.value = String(state.minimumSeparation);
    });
    bindSidebarTabs();
    $('#formation-type').addEventListener('change', event => {
        const preset = FORMATION_PRESETS.find(item => item.id === event.target.value);
        state.editor.type = event.target.value;
        state.editor.name = preset?.name || state.editor.name;
        state.selectedType = state.editor.type;
        state.editor.overrides = {};
        state.selectedDrone = 0;
        commitSelectedFormationEdit({ markChanged: true });
        renderAll();
        fitScene();
    });
    $('#formation-name').addEventListener('input', event => updateFormationName(event.target.value));
    [['drone-count', 'count'], ['formation-spacing', 'spacing'], ['formation-altitude', 'altitude'], ['formation-scale', 'scale'], ['formation-rotation', 'rotation'], ['formation-position-x', 'position.x'], ['formation-position-y', 'position.y'], ['formation-position-z', 'position.z']].forEach(([id, field]) => { const el = $(`#${id}`); el.addEventListener('input', event => updateEditor(field, event.target.value)); el.addEventListener('change', () => renderEditor()); });
    $('#drone-selector').addEventListener('change', event => { state.selectedDrone = clampSelectedDroneIndex(event.target.value, state.editor.count); renderEditor(); }); [['drone-x', 'x'], ['drone-y', 'y'], ['drone-z', 'z']].forEach(([id, axis]) => { const el = $(`#${id}`); el.addEventListener('input', event => updateDroneCoordinate(axis, event.target.value)); el.addEventListener('change', () => renderEditor()); });
    $('#transition-duration').addEventListener('input', event => updateTransition('duration', event.target.value));
    $('#transition-duration').addEventListener('change', () => renderTransitionEditor());
    $('#transition-hold').addEventListener('input', event => updateTransition('holdDuration', event.target.value));
    $('#transition-hold').addEventListener('change', () => renderTransitionEditor());
    document.querySelectorAll('[data-sim-action]').forEach(button => {
        button.addEventListener('click', () => {
            const action = button.dataset.simAction;
            if (action !== 'pause' && action !== 'resume') commitActiveEdits();
            if (action === 'play') simulation.play();
            else if (action === 'pause') simulation.pause();
            else if (action === 'resume') simulation.resume();
            else if (action === 'reset') simulation.reset();
            else if (action === 'replay') simulation.replay();
            updateSimulationActions();
        });
    });
    $('#new-show')?.addEventListener('click', newShow);
    $('#save-show')?.addEventListener('click', saveCurrentShow);
    $('#save-as-show')?.addEventListener('click', () => {
        commitActiveEdits();
        openShowDialog('save-as', { name: state.activeShowName, description: state.activeShowDescription });
    });
    $('#show-details-form').addEventListener('submit', saveFromDialog);
    $('#show-details-cancel').addEventListener('click', () => { $('#show-details-description').closest('label').hidden = false; $('#show-details-dialog').classList.remove('is-custom-save'); $('#show-details-name').closest('label').firstChild.textContent = 'Show name'; $('#show-details-dialog').close(); });
    $('#saved-shows-dialog')?.addEventListener('close', event => event.currentTarget.classList.remove('builder-load-mode'));
    $('#saved-shows-close')?.addEventListener('click', () => { const dialog = $('#saved-shows-dialog'); dialog.classList.remove('builder-load-mode'); dialog.close(); });
    $('#export-show')?.addEventListener('click', exportShow);
    $('#import-show')?.addEventListener('click', () => $('#import-show-file')?.click());
    $('#import-show-file')?.addEventListener('change', importShowFile);
    window.addEventListener('beforeunload', event => {
        if (state.isDirty) {
            event.preventDefault();
            event.returnValue = '';
        }
    });
}
function fitScene(instant = false) {
    const positions = formationWorldPositions(state.editor);
    if (!positions.length || !camera || !controls) return;
    const bounds = new THREE.Box3().setFromPoints(positions);
    const center = bounds.getCenter(new THREE.Vector3());
    const radius = Math.max(bounds.getSize(new THREE.Vector3()).length() / 2, 8);
    camera.currentTarget.copy(controls.target);
    camera.focus(center, Math.max(20, radius * 2.6));
    if (instant) {
        camera.camera.position.copy(camera.destination);
        camera.currentTarget.copy(camera.targetDestination);
        camera.camera.lookAt(camera.currentTarget);
        controls.target.copy(camera.currentTarget);
        controls.update();
        cameraTransition = false;
    } else {
        cameraTransition = true;
    }
}
let lastPlaybackSummary = '';
function updatePlaybackTimelineHighlight() {
    const active = Boolean(simulation && !simulation.previewFormation && (simulation.playing || simulation.paused || simulation.completed));
    const activeStep = active ? simulation.currentStepIndex : -1;
    const activeTransition = active ? simulation.currentTransitionIndex : -1;
    document.querySelectorAll('#timeline-list [data-sequence-index]').forEach(el => {
        el.classList.toggle('is-playback-active', Number(el.dataset.sequenceIndex) === activeStep);
    });
    document.querySelectorAll('#timeline-list [data-transition-index]').forEach(el => {
        el.classList.toggle('is-playback-active', Number(el.dataset.transitionIndex) === activeTransition);
    });
}
function updateSimulationActions() {
    if (!simulation) return;
    const hasTimeline = simulation.timeline.length > 0;
    const total = simulation.totalDuration();
    const available = {
        play: hasTimeline && !simulation.playing && !simulation.paused,
        pause: hasTimeline && simulation.playing,
        resume: hasTimeline && simulation.paused && !simulation.playing,
        reset: hasTimeline && (simulation.elapsed > 0 || simulation.playing || simulation.paused || simulation.completed || !simulation.previewFormation),
        replay: hasTimeline,
    };
    Object.entries(available).forEach(([action, enabled]) => {
        const button = $(`[data-sim-action="${action}"]`);
        if (button) button.disabled = !enabled;
    });
    const status = !hasTimeline
        ? 'Empty'
        : simulation.playing
            ? 'Playing'
            : simulation.paused
                ? 'Paused'
                : simulation.completed
                    ? 'Done'
                    : simulation.previewFormation
                        ? 'Preview'
                        : 'Ready';
    const readout = $('#sim-time-readout');
    if (readout) {
        readout.textContent = `${simulation.elapsed.toFixed(1)}s / ${total.toFixed(1)}s · ${status}`;
    }
    const builderStatus = $('#builder-playback-status');
    if (builderStatus) builderStatus.textContent = state.activeShowName ? status : 'No show loaded';
    const playbackLabel = simulation.inTransition ? `Transitioning to ${simulation.currentStep?.name || 'next formation'}` : simulation.currentStep?.name || (simulation.previewFormation?.name || 'Ready to preview');
    const progress = total > 0 ? Math.round((simulation.elapsed / total) * 100) : 0;
    const current = $('#playback-current'); if (current) current.textContent = playbackLabel;
    const percentage = $('#playback-progress'); if (percentage) percentage.textContent = `${progress}%`;
    const time = $('#playback-time'); if (time) time.textContent = `${simulation.elapsed.toFixed(1)}s / ${total.toFixed(1)}s`;
    const progressBar = $('#playback-progress-bar'); if (progressBar) progressBar.style.width = `${progress}%`;
    const viewportFormation = $('#viewport-formation'); if (viewportFormation) viewportFormation.textContent = simulation.currentStep?.name || simulation.previewFormation?.name || state.editor.name;
    const viewportCount = $('#viewport-count'); if (viewportCount) viewportCount.textContent = `${simulation.currentStep?.count || simulation.previewFormation?.count || state.editor.count} DRONES`;
    const viewportPlayback = $('#viewport-playback'); if (viewportPlayback) viewportPlayback.textContent = simulation.inTransition ? 'IN TRANSITION' : status.toUpperCase();
    applyActiveSafetyHighlight();
    updatePlaybackTimelineHighlight();
}
function setFocusMode(enabled) {
    const workspace = $('.show-workspace');
    workspace.classList.toggle('is-focus-mode', enabled);
    const button = $('#focus-toggle');
    button.textContent = enabled ? 'Exit Focus' : 'Focus View';
    button.setAttribute('aria-pressed', String(enabled));
    requestAnimationFrame(() => {
        if (!rendererHandle || !camera || !controls) return;
        rendererHandle.resize();
        camera.resize($('#show-viewport').clientWidth / Math.max($('#show-viewport').clientHeight, 1));
        controls.update();
    });
}
function showViewportFallback(reason) {
    const viewport = $('#show-viewport');
    if (!viewport) return;
    viewport.innerHTML = `<div class="viewport-fallback" role="alert"><div><strong>3D Preview Unavailable</strong><p>${escapeHtml(reason || 'WebGL could not be initialized in this browser.')}</p><p>You can still author formations, edit sequence timing, run safety checks, and save/export shows.</p></div></div>`;
}
function createCameraToolbar() {
    $('.simulation-actions').innerHTML = '<div class="transport-controls" role="group" aria-label="Playback controls"><button id="sim-play" class="gold-button" type="button" data-sim-action="play">Play</button><button id="sim-pause" type="button" data-sim-action="pause">Pause</button><button id="sim-resume" type="button" data-sim-action="resume">Resume</button><button id="sim-reset" type="button" data-sim-action="reset">Reset</button><button id="sim-replay" type="button" data-sim-action="replay">Replay</button><span id="sim-time-readout" class="sim-time-readout">0.0s / 0.0s · Empty</span></div>';
}
function start() {
    document.body.classList.add('stage-library-clean');
    document.body.classList.remove('builder-workspace-active');
    loadCustomFormations();
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x080a0f);
    scene.fog = new THREE.Fog(0x080a0f, 70, 180);
    scene.add(new THREE.HemisphereLight(0xbde4e8, 0x101417, 1.8));
    const light = new THREE.DirectionalLight(0xffe7b0, 2.3);
    light.position.set(25, 40, 20);
    scene.add(light);
    try {
        rendererHandle = createRenderer($('#show-viewport'));
        camera = new CameraManager($('#show-viewport').clientWidth / Math.max($('#show-viewport').clientHeight, 1));
        camera.reset('simulation');
        controls = createControls(camera.camera, rendererHandle.renderer.domElement, camera.currentTarget);
        controls.maxDistance = 180;
        controls.addEventListener('start', () => { cameraTransition = false; });
        rendererHandle.renderer.domElement.addEventListener('webglcontextlost', event => {
            event.preventDefault();
            rendererHandle = null;
            showViewportFallback('WebGL rendering context was lost.');
        });
    } catch (error) {
        rendererHandle = null;
        camera = null;
        controls = null;
        showViewportFallback(error instanceof Error ? error.message : 'WebGL initialization failed.');
    }
    simulation = new ShowSimulation(scene);
    createCameraToolbar();
    renderAll();
    bindUi();
    fitScene(true);
    checkBackendHealth();
    refreshSavedShows();
    if (rendererHandle && camera) {
        new ResizeObserver(() => {
            rendererHandle?.resize();
            camera?.resize($('#show-viewport').clientWidth / Math.max($('#show-viewport').clientHeight, 1));
        }).observe($('#show-viewport'));
        requestAnimationFrame(loop);
    }
}
function loop(now) {
    if (!rendererHandle || !camera || !controls) return;
    const delta = Math.min((now - lastTime) / 1000, .05);
    lastTime = now;
    if (cameraTransition) {
        camera.update();
        controls.target.copy(camera.currentTarget);
        if (
            camera.camera.position.distanceToSquared(camera.destination) < 0.04
            && camera.currentTarget.distanceToSquared(camera.targetDestination) < 0.04
        ) {
            cameraTransition = false;
        }
    }
    controls.update();
    simulation.update(delta);
    const playbackSummary = `${simulation.playing}:${simulation.paused}:${simulation.completed}:${simulation.elapsed.toFixed(1)}:${simulation.currentStepIndex}:${simulation.currentTransitionIndex}:${Boolean(simulation.previewFormation)}`;
    if (lastPlayingState !== simulation.playing || lastPlaybackSummary !== playbackSummary) {
        lastPlayingState = simulation.playing;
        lastPlaybackSummary = playbackSummary;
        updateSimulationActions();
    }
    rendererHandle.renderer.render(scene, camera.camera);
    requestAnimationFrame(loop);
}
start();
