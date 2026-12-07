import * as THREE from 'three';
import { createRenderer } from './core/renderer.js';
import { CameraManager } from './core/camera-manager.js';
import { createControls } from './core/controls-manager.js';
import { ShowSimulation } from './show/show-simulation.js';
import { MissionViewport } from './missions/mission-viewport.js';
import {
    checkConnection,
    getDroneEnvironment,
    getDroneMission,
    getDroneMissionExecutionResults,
    getDroneMissionExecutionState,
    getDroneShow,
    listDroneEnvironments,
    listDroneMissions,
    listDroneShows,
    pauseDroneMissionExecution,
    resetDroneMissionExecution,
    resumeDroneMissionExecution,
    startDroneMissionExecution,
} from '../api.js';

const $ = selector => document.querySelector(selector);
const escapeHtml = value => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
const state = { shows: [], missions: [], environments: [], latestResults: null, show: null, mission: null, missionEnvironment: null, missionExecution: null, missionPoll: null, showRenderer: null, showCamera: null, showControls: null, showSimulation: null, missionViewport: null, activeSection: 'overview' };

const sectionCopy = {
    overview: ['Overview', 'Technical overview of saved drone operations, simulation tracks and available evaluation data.'],
    show: ['Drone Show Simulation', 'Simulate and inspect a saved Drone Show Studio timeline without editing its formations.'],
    mission: ['Mission Simulation', 'Execute a saved autonomous mission against its saved environment and inspect live telemetry.'],
    analytics: ['Analytics & Evaluation', 'Review metrics returned by real playback and mission execution data.'],
};

function feedback(id, message, error = false) { const node = $(id); if (!node) return; node.textContent = message || ''; node.classList.toggle('error', error); }
function setConnection(connected, message = connected ? 'Backend connected' : 'Backend unavailable') { $('#api-label').textContent = message; $('#sidebar-status').textContent = `Backend status: ${connected ? 'connected' : 'unavailable'}`; $('#connection-chip').textContent = connected ? 'API CONNECTED' : 'API UNAVAILABLE'; ['#api-dot', '#sidebar-dot'].forEach(id => $(id)?.classList.toggle('connected', connected)); ['#api-dot', '#sidebar-dot'].forEach(id => $(id)?.classList.toggle('error', !connected)); }
function metric(label, value) { return `<div><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong></div>`; }

function switchSection(section) {
    state.activeSection = section;
    document.querySelectorAll('.evaluation-tab').forEach(tab => { const active = tab.dataset.section === section; tab.classList.toggle('is-active', active); tab.setAttribute('aria-selected', String(active)); });
    document.querySelectorAll('.evaluation-section').forEach(panel => { const active = panel.id === `evaluation-${section}`; panel.classList.toggle('is-active', active); panel.hidden = !active; });
    const [title, description] = sectionCopy[section] || sectionCopy.overview; $('#section-title').textContent = title; $('#section-description').textContent = description;
    if (section === 'show') ensureShowViewport();
    if (section === 'mission') ensureMissionViewport();
}

function setupShowViewport() {
    if (state.showRenderer || !$('#show-viewport')) return;
    const container = $('#show-viewport');
    const scene = new THREE.Scene(); scene.background = new THREE.Color(0x0d141a); scene.fog = new THREE.Fog(0x0d141a, 80, 180);
    scene.add(new THREE.AmbientLight(0xbfd5d9, 0.4)); const light = new THREE.DirectionalLight(0xffe7bd, 2); light.position.set(25, 45, 20); scene.add(light);
    state.showRenderer = createRenderer(container); state.showCamera = new CameraManager(container.clientWidth / Math.max(container.clientHeight, 1)); state.showCamera.reset('simulation'); state.showControls = createControls(state.showCamera.camera, state.showRenderer.renderer.domElement, state.showCamera.currentTarget); state.showSimulation = new ShowSimulation(scene);
    const clock = new THREE.Clock();
    const loop = () => { if (!state.showRenderer) return; const delta = Math.min(clock.getDelta(), .1); state.showSimulation.update(delta); state.showCamera.update(); state.showControls.update(); state.showRenderer.renderer.render(scene, state.showCamera.camera); renderShowPlayback(); requestAnimationFrame(loop); };
    loop();
}
function ensureShowViewport() { setupShowViewport(); if (state.show) loadShowIntoSimulation(state.show); }
function renderShowPlayback() {
    const simulation = state.showSimulation; if (!simulation) return;
    const total = simulation.totalDuration(); const progress = total ? Math.round((simulation.elapsed / total) * 100) : 0;
    $('#show-progress-bar').style.width = `${progress}%`; $('#show-progress').textContent = `${progress}%`; $('#show-progress-label').textContent = `${simulation.elapsed.toFixed(1)}s / ${total.toFixed(1)}s`;
    $('#show-formation').textContent = simulation.currentStep?.name || simulation.previewFormation?.name || 'Ready'; $('#show-fleet').textContent = `${simulation.currentStep?.count || simulation.previewFormation?.count || 0} DRONES`;
    const status = simulation.completed ? 'Completed' : simulation.playing ? (simulation.inTransition ? 'Transitioning' : 'Running') : simulation.paused ? 'Paused' : 'Ready'; $('#show-playback-state').textContent = status;
    $('#show-start').disabled = !simulation.timeline.length || simulation.playing || simulation.paused; $('#show-pause').disabled = !simulation.playing; $('#show-resume').disabled = !simulation.paused; $('#show-reset').disabled = !simulation.timeline.length;
    $('#show-metrics').innerHTML = [metric('Formation completion', simulation.completed ? '100%' : `${progress}%`), metric('Transition duration', simulation.inTransition ? `${simulation.transitionFor(simulation.timeline[simulation.currentStepIndex], simulation.timeline[simulation.currentStepIndex + 1]).duration}s` : '—'), metric('Conflict events', 'Unavailable'), metric('Minimum separation', 'Unavailable')].join('');
}
function renderShowDetails(show) {
    const timeline = show?.formations || show?.timeline || []; const total = state.showSimulation?.totalDuration?.() || 0;
    $('#show-viewport-title').textContent = show?.name || 'No show loaded'; $('#show-count').textContent = `${timeline.length} formations`; $('#show-meta').textContent = show ? `${timeline.reduce((sum, item) => sum + (Number(item.count) || 0), 0) / Math.max(timeline.length, 1) | 0} average drones · ${total.toFixed(1)}s playback` : 'Select a saved show to inspect its sequence.';
    $('#show-sequence').innerHTML = timeline.length ? timeline.map((item, index) => `<div><strong>${String(index + 1).padStart(2, '0')} · ${escapeHtml(item.name || item.type || 'Formation')}</strong><span>${escapeHtml(item.count || 0)} drones · hold ${escapeHtml(item.duration || 0)}s${index < timeline.length - 1 ? ` · transition ${escapeHtml(item.transition || 3)}s` : ''}</span></div>`).join('') : '<div class="empty-state">This saved show has no formations.</div>';
    $('#show-viewport-empty').hidden = Boolean(show);
}
function loadShowIntoSimulation(show) { if (!state.showSimulation || !show) return; const timeline = show.formations || show.timeline || []; state.showSimulation.setTimeline(timeline, show.transitions || []); renderShowDetails(show); if (timeline.length) { state.showCamera.fitBounds(70, 70, 1.15); state.showCamera.camera.position.copy(state.showCamera.destination); state.showCamera.currentTarget.copy(state.showCamera.targetDestination); state.showControls.target.copy(state.showCamera.currentTarget); state.showControls.update(); } }

async function selectShow(id) { if (!id) { state.show = null; $('#show-viewport-empty').hidden = false; renderShowDetails(null); return; } feedback('#show-feedback', 'Loading saved show…'); try { state.show = await getDroneShow(id); setupShowViewport(); loadShowIntoSimulation(state.show); feedback('#show-feedback', 'Saved show loaded.'); } catch (error) { state.show = null; feedback('#show-feedback', `Could not load show: ${error.message}`, true); } }

function setupMissionViewport() { if (state.missionViewport || !$('#mission-viewport')) return; state.missionViewport = new MissionViewport($('#mission-viewport'), { onAssetWarning: failed => feedback('#mission-feedback', `${failed.length} environment asset(s) could not be loaded.`, true) }); }
function ensureMissionViewport() { setupMissionViewport(); if (state.mission && state.missionEnvironment) state.missionViewport.loadEnvironment(state.missionEnvironment, { fitCamera: true }); }
function renderMissionState(execution = state.missionExecution) {
    const mission = state.mission; if (!mission) return;
    const metrics = execution?.metrics || {}; const status = execution?.status || 'ready'; $('#mission-execution-state').textContent = status; $('#mission-live-status').textContent = status.toUpperCase();
    $('#mission-start').disabled = status === 'running' || !mission.id; $('#mission-pause').disabled = status !== 'running'; $('#mission-resume').disabled = status !== 'paused'; $('#mission-reset').disabled = !mission.id;
    $('#mission-metrics').innerHTML = [metric('Mission completion', metrics.missionProgress == null ? 'Unavailable' : `${Math.round(metrics.missionProgress)}%`), metric('Search coverage', metrics.overallCoverage == null ? 'Unavailable' : `${Math.round(metrics.overallCoverage)}%`), metric('Targets detected', metrics.targetsDetected == null ? 'Unavailable' : `${metrics.targetsDetected} / ${metrics.totalTargets ?? '—'}`), metric('Execution time', metrics.executionTime == null ? 'Unavailable' : `${Number(metrics.executionTime).toFixed(1)}s`), metric('Active drones', execution?.drones ? `${execution.drones.length}` : 'Unavailable'), metric('Separation events', 'Unavailable')].join('');
    const zones = execution?.zones || mission.zones || []; $('#mission-zones').innerHTML = zones.length ? zones.map(zone => `<div><strong>${escapeHtml(zone.name || zone.id || 'Search zone')}</strong><span>${escapeHtml(zone.status || (zone.completed ? 'Completed' : 'Pending'))}${zone.progress == null ? '' : ` · ${Math.round(zone.progress)}%`}</span></div>`).join('') : '<div class="empty-state">No search zones are defined.</div>';
    if (state.missionViewport) { state.missionViewport.setZones(mission.zones || [], execution?.drones || mission.drones || [], execution?.zones || null); state.missionViewport.setTargets(execution?.targets || []); }
}
async function selectMission(id) { stopMissionPolling(); if (!id) { state.mission = null; state.missionEnvironment = null; $('#mission-viewport-empty').hidden = false; $('#mission-viewport-title').textContent = 'No mission loaded'; $('#mission-metrics').innerHTML = ''; return; } feedback('#mission-feedback', 'Loading saved mission and environment…'); try { state.mission = await getDroneMission(id); state.missionEnvironment = state.mission.environmentId ? await getDroneEnvironment(state.mission.environmentId) : null; $('#mission-viewport-title').textContent = state.mission.name || 'Saved mission'; $('#mission-environment').textContent = state.mission.environmentMeta?.name || state.missionEnvironment?.name || state.mission.environmentId || 'Unavailable'; $('#mission-viewport-empty').hidden = !state.missionEnvironment; setupMissionViewport(); if (state.missionEnvironment) await state.missionViewport.loadEnvironment(state.missionEnvironment, { fitCamera: true }); state.missionExecution = await getDroneMissionExecutionState().catch(() => null); renderMissionState(); feedback('#mission-feedback', state.missionEnvironment ? 'Mission loaded.' : 'Mission environment is unavailable.', !state.missionEnvironment); if (state.missionExecution?.status === 'running') startMissionPolling(); } catch (error) { state.mission = null; feedback('#mission-feedback', `Could not load mission: ${error.message}`, true); } }
function stopMissionPolling() { if (state.missionPoll) window.clearInterval(state.missionPoll); state.missionPoll = null; }
function startMissionPolling() { stopMissionPolling(); state.missionPoll = window.setInterval(async () => { try { state.missionExecution = await getDroneMissionExecutionState(); renderMissionState(); if (['completed', 'failed', 'idle'].includes(state.missionExecution?.status)) stopMissionPolling(); } catch (error) { feedback('#mission-feedback', `Execution polling failed: ${error.message}`, true); stopMissionPolling(); } }, 900); }
async function missionAction(action) { if (!state.mission?.id) return feedback('#mission-feedback', 'Select a saved mission first.', true); try { if (action === 'start') state.missionExecution = await startDroneMissionExecution(state.mission.id); if (action === 'pause') state.missionExecution = await pauseDroneMissionExecution(); if (action === 'resume') state.missionExecution = await resumeDroneMissionExecution(); if (action === 'reset') state.missionExecution = await resetDroneMissionExecution(state.mission.id); renderMissionState(); if (action === 'start' || action === 'resume') startMissionPolling(); else stopMissionPolling(); feedback('#mission-feedback', `Mission ${action} request completed.`); } catch (error) { feedback('#mission-feedback', `Mission ${action} failed: ${error.message}`, true); } }

function populateSelect(selector, records, placeholder, label = item => item.name || item.id) { const select = $(selector); select.innerHTML = `<option value="">${placeholder}</option>` + records.map(item => `<option value="${escapeHtml(item.id)}">${escapeHtml(label(item))}</option>`).join(''); }
function renderOverview() { $('#show-status').textContent = state.shows.length ? 'Available' : 'Empty'; $('#mission-status').textContent = state.missions.length ? 'Available' : 'Empty'; $('#overview-metrics').innerHTML = [metric('Saved Shows', state.shows.length), metric('Saved Missions', state.missions.length), metric('Environments', state.environments.length)].join(''); const activity = [...state.shows.slice(0, 3).map(item => `<div><strong>Show · ${escapeHtml(item.name)}</strong><span>${escapeHtml(item.description || 'Saved Drone Show Studio timeline')}</span></div>`), ...state.missions.slice(0, 3).map(item => `<div><strong>Mission · ${escapeHtml(item.name)}</strong><span>${escapeHtml(item.environmentId || 'Saved autonomous mission')}</span></div>`), ...(state.latestResults?.status ? [`<div><strong>Mission result · ${escapeHtml(state.latestResults.status)}</strong><span>Latest available execution result from the backend.</span></div>`] : [])]; $('#recent-activity-count').textContent = `${activity.length} item${activity.length === 1 ? '' : 's'}`; $('#overview-operations').innerHTML = activity.join('') || '<div class="empty-state">No recent activity or completed results are available.</div>'; }
function renderAnalytics() { const show = state.show; const timeline = show?.formations || show?.timeline || []; const duration = state.showSimulation?.totalDuration?.() || 0; $('#analytics-show-metrics').innerHTML = [metric('Formation completion', show ? 'Available during playback' : 'Unavailable'), metric('Transition duration', show && timeline.length > 1 ? `${duration.toFixed(1)}s total` : 'Unavailable'), metric('Conflict events', 'Unavailable'), metric('Minimum separation', 'Unavailable'), metric('Formation accuracy', 'Unavailable'), metric('Execution time', show ? `${duration.toFixed(1)}s planned` : 'Unavailable')].join(''); const metrics = state.missionExecution?.metrics || state.latestResults?.metrics || {}; $('#analytics-mission-metrics').innerHTML = [metric('Completion rate', metrics.status === 'completed' ? '100%' : metrics.missionProgress == null ? 'Unavailable' : `${Math.round(metrics.missionProgress)}%`), metric('Search coverage', metrics.overallCoverage == null ? 'Unavailable' : `${Math.round(metrics.overallCoverage)}%`), metric('Targets detected', metrics.targetsDetected == null ? 'Unavailable' : metrics.targetsDetected), metric('Execution time', metrics.executionTime == null ? 'Unavailable' : `${Number(metrics.executionTime).toFixed(1)}s`), metric('Drone utilization', 'Unavailable'), metric('Zone completion', metrics.completedZones == null ? 'Unavailable' : `${metrics.completedZones} / ${metrics.totalZones ?? '—'}`), metric('Collision events', 'Unavailable')].join(''); }

async function loadData() { setConnection(false, 'Backend checking'); try { const connected = await checkConnection(); setConnection(connected); if (!connected) throw new Error('Backend unavailable'); const [shows, missions, environments, latestResults] = await Promise.all([listDroneShows(), listDroneMissions(), listDroneEnvironments(), getDroneMissionExecutionResults().catch(() => null)]); state.shows = shows; state.missions = missions; state.environments = environments; state.latestResults = latestResults; populateSelect('#show-select', shows, 'Select a saved show'); populateSelect('#mission-select', missions, 'Select a saved mission'); renderOverview(); renderAnalytics(); } catch (error) { setConnection(false, 'Backend unavailable'); populateSelect('#show-select', [], 'Saved shows unavailable'); populateSelect('#mission-select', [], 'Saved missions unavailable'); $('#overview-operations').innerHTML = `<div class="empty-state">Could not load Drone Lab data: ${escapeHtml(error.message)}</div>`; $('#show-status').textContent = 'Unavailable'; $('#mission-status').textContent = 'Unavailable'; $('#show-status').classList.add('error'); $('#mission-status').classList.add('error'); renderOverview(); renderAnalytics(); } }

function bindEvents() { document.querySelectorAll('.evaluation-tab').forEach(tab => tab.addEventListener('click', () => switchSection(tab.dataset.section))); document.querySelectorAll('[data-go-section]').forEach(card => card.addEventListener('click', () => switchSection(card.dataset.goSection))); $('#show-select').addEventListener('change', event => selectShow(event.target.value)); $('#mission-select').addEventListener('change', event => selectMission(event.target.value)); [['#show-start', 'play'], ['#show-pause', 'pause'], ['#show-resume', 'resume'], ['#show-reset', 'reset']].forEach(([id, action]) => $(id).addEventListener('click', () => { if (!state.showSimulation) return; const ok = state.showSimulation[action](); feedback('#show-feedback', ok === false ? `Cannot ${action} without a loaded timeline.` : `Show ${action} request completed.`, ok === false); })); [['#mission-start', 'start'], ['#mission-pause', 'pause'], ['#mission-resume', 'resume'], ['#mission-reset', 'reset']].forEach(([id, action]) => $(id).addEventListener('click', () => missionAction(action))); }

bindEvents(); renderOverview(); renderAnalytics(); loadData();
