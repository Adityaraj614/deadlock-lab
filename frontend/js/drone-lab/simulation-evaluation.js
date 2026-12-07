import * as THREE from 'three';
import { createRenderer } from './core/renderer.js';
import { CameraManager } from './core/camera-manager.js';
import { createControls } from './core/controls-manager.js';
import { ShowSimulation } from './show/show-simulation.js';
import { EnvironmentManager } from './environment/environment-manager.js';
import { AssetManager } from './environment/asset-manager.js';
import { applyRecordToMesh, createObjectMesh } from './environment/object-factory.js';
import { MissionViewport } from './missions/mission-viewport.js';
import {
    checkConnection,
    compareDroneLabExperiments,
    createDroneLabExperiment,
    deleteDroneLabExperiment,
    evaluateDroneLabExperiment,
    getDroneEnvironment,
    getDroneLabAnalyticsOverview,
    getDroneLabDefaults,
    getDroneLabExperiment,
    getDroneLabExperimentState,
    getDroneLabExperimentStreamUrl,
    getDroneMission,
    getDroneShow,
    listDroneEnvironments,
    listDroneLabExperiments,
    listDroneLabModels,
    listDroneMissions,
    listDroneShows,
    pauseDroneLabExperiment,
    resetDroneLabExperiment,
    resumeDroneLabExperiment,
    startDroneLabExperiment,
    stopDroneLabExperiment,
    updateDroneLabExperiment,
} from '../api.js';
import { validateMissionConfig } from './missions/mission-state.js';

const $ = selector => document.querySelector(selector);
const escapeHtml = value => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
const fmtNum = (val, decimals = 2, suffix = '') => (val === null || val === undefined || !Number.isFinite(Number(val))) ? 'Unavailable' : `${Number(val).toFixed(decimals)}${suffix}`;

const CHART_COLORS = ['#d4ad62', '#63c6d6', '#78c69b', '#e07a5f', '#8e7ad8'];

const state = {
    connected: false,
    defaults: null,
    shows: [],
    missions: [],
    environments: [],
    experiments: [],
    showModels: [],
    missionModels: [],
    analyticsOverview: null,

    // Show track state
    show: null,
    showEnvironment: null,
    showRenderer: null,
    showCamera: null,
    showControls: null,
    showSimulation: null,
    showEnvironmentManager: null,
    showAssetManager: null,
    showEnvironmentObjects: null,
    showSpeed: 1,
    showExperiment: null,
    showLiveState: null,
    showStream: null,
    showPoll: null,

    // Mission track state
    mission: null,
    missionEnvironment: null,
    missionViewport: null,
    missionSpeed: 1,
    missionExperiment: null,
    missionLiveState: null,
    missionStream: null,
    missionPoll: null,

    // Analytics state
    analyticsTrack: 'show',
    analyticsSelectedIds: new Set(),
    analyticsComparison: null,
    activeSection: 'overview',
};

const sectionCopy = {
    overview: ['Overview', 'Technical overview of saved drone operations, simulation tracks, experiments, and trained models.'],
    show: ['Drone Show Simulation', 'Run Baseline and PPO Drone Show experiments, monitor live coordination, and persist results.'],
    mission: ['Mission Simulation', 'Execute Baseline and PPO autonomous SAR missions, enforce safety constraints, and measure fleet performance.'],
    analytics: ['Analytics & Evaluation', 'Compare persisted Baseline vs PPO runs, hyperparameters, reward weights, and training convergence.'],
};

function feedback(id, message, error = false) {
    const node = $(id);
    if (!node) return;
    node.textContent = message || '';
    node.classList.toggle('error', Boolean(error));
}

function setConnection(connected, message = connected ? 'Backend connected' : 'Backend unavailable') {
    state.connected = connected;
    $('#api-label').textContent = message;
    $('#sidebar-status').textContent = `Backend status: ${connected ? 'connected' : 'unavailable'}`;
    $('#connection-chip').textContent = connected ? 'API CONNECTED' : 'API UNAVAILABLE';
    ['#api-dot', '#sidebar-dot'].forEach(id => {
        $(id)?.classList.toggle('connected', connected);
        $(id)?.classList.toggle('error', !connected);
    });
}

function metric(label, value) {
    return `<div><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong></div>`;
}

function populateSelect(selector, records, placeholder, label = item => item.name || item.id) {
    const select = $(selector);
    if (!select) return;
    const prev = select.value;
    select.innerHTML = `<option value="">${escapeHtml(placeholder)}</option>` +
        records.map(item => `<option value="${escapeHtml(item.id)}">${escapeHtml(label(item))}</option>`).join('');
    if (prev && records.some(r => r.id === prev)) select.value = prev;
}

function switchSection(section) {
    state.activeSection = section;
    document.querySelectorAll('.evaluation-tab').forEach(tab => {
        const active = tab.dataset.section === section;
        tab.classList.toggle('is-active', active);
        tab.setAttribute('aria-selected', String(active));
    });
    document.querySelectorAll('.evaluation-section').forEach(panel => {
        const active = panel.id === `evaluation-${section}`;
        panel.classList.toggle('is-active', active);
        panel.hidden = !active;
    });
    const [title, description] = sectionCopy[section] || sectionCopy.overview;
    $('#section-title').textContent = title;
    $('#section-description').textContent = description;
    if (section === 'show') ensureShowViewport();
    if (section === 'mission') ensureMissionViewport();
    if (section === 'analytics') renderAnalyticsSection();
}

// --- Defaults & Form Helpers ---

function populateDefaultsIntoForms() {
    const defs = state.defaults;
    if (!defs) return;
    const deviceLabel = defs.cudaAvailable ? `CUDA · ${defs.cudaDeviceName || 'GPU'}` : `CPU`;
    if ($('#show-device-chip')) $('#show-device-chip').textContent = deviceLabel;
    if ($('#mission-device-chip')) $('#mission-device-chip').textContent = deviceLabel;

    ['show', 'mission'].forEach(prefix => {
        const ppo = defs.ppo || {};
        const ev = defs.evaluation || {};
        const map = {
            [`#${prefix}-episodes`]: ppo.episodes ?? 30,
            [`#${prefix}-max-steps`]: ppo.maxSteps ?? 180,
            [`#${prefix}-learning-rate`]: ppo.learningRate ?? 0.0003,
            [`#${prefix}-gamma`]: ppo.gamma ?? 0.99,
            [`#${prefix}-gae-lambda`]: ppo.gaeLambda ?? 0.95,
            [`#${prefix}-ppo-epochs`]: ppo.ppoEpochs ?? 4,
            [`#${prefix}-minibatch`]: ppo.minibatchSize ?? 64,
            [`#${prefix}-checkpoint-interval`]: ppo.checkpointInterval ?? 10,
            [`#${prefix}-evaluation-runs`]: ev.runs ?? 3,
            [`#${prefix}-evaluation-seed`]: ev.seed ?? 1000,
            [`#${prefix}-evaluation-steps`]: ev.maxSteps ?? 240,
        };
        Object.entries(map).forEach(([sel, val]) => {
            const el = $(sel);
            if (el) {
                el.disabled = false;
                el.type = 'number';
                if (!el.value || el.value === 'Unavailable') el.value = String(val);
            }
        });
        const cmp = $(`#${prefix}-baseline-comparison`);
        if (cmp) cmp.disabled = false;

        const labels = prefix === 'show' ? (defs.showRewardLabels || []) : (defs.missionRewardLabels || []);
        const weights = prefix === 'show' ? (defs.showRewards || {}) : (defs.missionRewards || {});
        const grid = $(`#${prefix}-reward-grid`);
        if (grid) {
            const currentValues = {};
            grid.querySelectorAll('input[data-reward-key]').forEach(inp => {
                if (inp.value !== '') currentValues[inp.dataset.rewardKey] = inp.value;
            });
            if (!grid.dataset.initialized || !Object.keys(currentValues).length) {
                grid.innerHTML = labels.map(item =>
                    `<label>${escapeHtml(item.label)}<input type="number" step="any" value="${escapeHtml(currentValues[item.key] ?? weights[item.key] ?? 1)}" data-reward-key="${escapeHtml(item.key)}" aria-label="${escapeHtml(item.label)} reward weight"></label>`
                ).join('');
                grid.dataset.initialized = 'true';
            }
        }
    });
}

function populateModelSelects() {
    const fill = (sel, models) => {
        const el = $(sel);
        if (!el) return;
        const prev = el.value;
        if (!models.length) {
            el.innerHTML = '<option value="">No trained checkpoints yet</option>';
            return;
        }
        el.innerHTML = '<option value="">Select trained checkpoint…</option>' +
            models.map(m => {
                const label = `${m.model_name || m.model_id} (ep ${m.episode ?? 0})`;
                return `<option value="${escapeHtml(m.model_id)}">${escapeHtml(label)}</option>`;
            }).join('');
        if (prev && models.some(m => m.model_id === prev)) el.value = prev;
        else el.value = models[0].model_id;
    };
    fill('#show-model-select', state.showModels);
    fill('#mission-model-select', state.missionModels);
}

function readTrackConfig(track) {
    const prefix = track === 'show' ? 'show' : 'mission';
    const alg = document.querySelector(`input[name="${prefix}-algorithm"]:checked`)?.value || 'baseline';
    const mode = $(`#${prefix}-experiment-mode`)?.value || 'evaluation';
    const ppoMode = $(`#${prefix}-ppo-mode`)?.value || 'train';
    const seed = Math.max(0, Number($(`#${prefix}-random-seed`)?.value || 42));
    const name = $(`#${prefix}-experiment-name`)?.value?.trim() || '';
    const placementMode = $(`#${prefix}-placement-select`)?.value || 'auto';
    const envId = $(`#${prefix}-environment-select`)?.value || '';
    const targetId = track === 'show' ? ($('#show-select')?.value || '') : ($('#mission-select')?.value || '');
    const modelId = $(`#${prefix}-model-select`)?.value || '';
    const modelName = $(`#${prefix}-model-name`)?.value?.trim() || '';

    const rewardObj = {};
    document.querySelectorAll(`#${prefix}-reward-grid input[data-reward-key]`).forEach(inp => {
        const val = Number(inp.value);
        if (Number.isFinite(val)) rewardObj[inp.dataset.rewardKey] = val;
    });

    return {
        name,
        track,
        environmentId: envId,
        targetId,
        placementMode,
        mode,
        algorithm: alg,
        ppoMode,
        seed,
        conditions: $(`#${prefix}-conditions`)?.value || 'default',
        modelName: modelName || null,
        sourceModelId: alg === 'ppo' && (ppoMode === 'continue' || ppoMode === 'evaluate') ? (modelId || null) : null,
        ppo: {
            episodes: Math.max(1, Number($(`#${prefix}-episodes`)?.value || 30)),
            maxSteps: Math.max(10, Number($(`#${prefix}-max-steps`)?.value || 180)),
            learningRate: Number($(`#${prefix}-learning-rate`)?.value || 3e-4),
            gamma: Number($(`#${prefix}-gamma`)?.value || 0.99),
            gaeLambda: Number($(`#${prefix}-gae-lambda`)?.value || 0.95),
            ppoEpochs: Math.max(1, Number($(`#${prefix}-ppo-epochs`)?.value || 4)),
            minibatchSize: Math.max(4, Number($(`#${prefix}-minibatch`)?.value || 64)),
            checkpointInterval: Math.max(1, Number($(`#${prefix}-checkpoint-interval`)?.value || 10)),
        },
        showRewards: track === 'show' ? rewardObj : undefined,
        missionRewards: track === 'mission' ? rewardObj : undefined,
        evaluation: {
            runs: Math.max(1, Number($(`#${prefix}-evaluation-runs`)?.value || 3)),
            seed: Math.max(0, Number($(`#${prefix}-evaluation-seed`)?.value || 1000)),
            maxSteps: Math.max(10, Number($(`#${prefix}-evaluation-steps`)?.value || 240)),
            modelId: alg === 'ppo' && ppoMode === 'evaluate' ? (modelId || null) : null,
            compareBaseline: Boolean($(`#${prefix}-baseline-comparison`)?.checked),
        },
    };
}

function renderMiniChart(containerSelector, history, metricKey = 'episode_reward', label = 'Episode Reward') {
    const el = $(containerSelector);
    if (!el) return;
    if (!Array.isArray(history) || !history.length) {
        el.innerHTML = `<span class="eyebrow">REWARD / PROGRESS</span><div class="chart-empty">Run a training or simulation experiment to stream metrics.</div>`;
        return;
    }
    const vals = history.map(h => Number(h[metricKey])).filter(Number.isFinite);
    if (!vals.length) {
        el.innerHTML = `<span class="eyebrow">REWARD / PROGRESS</span><div class="chart-empty">Waiting for episode metrics…</div>`;
        return;
    }
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    const span = max - min || 1;
    const pts = vals.map((v, i) => `${(i / Math.max(vals.length - 1, 1)) * 100},${94 - ((v - min) / span) * 84}`).join(' ');
    el.innerHTML = `
        <span class="eyebrow">${escapeHtml(label)} · ${vals.length} ep · latest ${vals[vals.length - 1].toFixed(2)}</span>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label="${escapeHtml(label)}">
            <line class="chart-grid-line" x1="0" y1="12" x2="100" y2="12"/>
            <line class="chart-grid-line" x1="0" y1="52" x2="100" y2="52"/>
            <line class="chart-grid-line" x1="0" y1="92" x2="100" y2="92"/>
            <polyline class="chart-line" points="${pts}" vector-effect="non-scaling-stroke"/>
        </svg>
    `;
}

// --- Show Viewport & Simulation ---

function setupShowViewport() {
    if (state.showRenderer || !$('#show-viewport')) return;
    const container = $('#show-viewport');
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0d141a);
    scene.fog = new THREE.Fog(0x0d141a, 80, 220);
    scene.add(new THREE.AmbientLight(0xbfd5d9, 0.45));
    const light = new THREE.DirectionalLight(0xffe7bd, 2);
    light.position.set(25, 45, 20);
    scene.add(light);

    state.showRenderer = createRenderer(container);
    state.showCamera = new CameraManager(container.clientWidth / Math.max(container.clientHeight, 1));
    state.showCamera.reset('simulation');
    state.showControls = createControls(
        state.showCamera.camera,
        state.showRenderer.renderer.domElement,
        state.showCamera.currentTarget,
        { minDistance: 3, maxDistance: 240, minPolarAngle: 0.05, maxPolarAngle: Math.PI * 0.9 }
    );
    state.showEnvironmentManager = new EnvironmentManager(scene);
    state.showAssetManager = new AssetManager();
    state.showSimulation = new ShowSimulation(scene);

    if (typeof ResizeObserver === 'function') {
        const ro = new ResizeObserver(() => {
            if (!state.showCamera || !container.clientWidth || !container.clientHeight) return;
            state.showCamera.resize(container.clientWidth / Math.max(container.clientHeight, 1));
        });
        ro.observe(container);
    }

    const clock = new THREE.Clock();
    const loop = () => {
        if (!state.showRenderer) return;
        const delta = Math.min(clock.getDelta(), 0.1) * state.showSpeed;
        state.showSimulation.update(delta);
        state.showControls.update();
        state.showRenderer.renderer.render(scene, state.showCamera.camera);
        if (!state.showSimulation.backendMode) renderShowPreviewPlayback();
        requestAnimationFrame(loop);
    };
    loop();
}

function removeViewportOverlays() {
    $('#show-viewport-empty')?.remove();
    $('#mission-viewport-empty')?.remove();
}

function ensureShowViewport() {
    setupShowViewport();
    const container = $('#show-viewport');
    if (state.showCamera && container?.clientWidth && container?.clientHeight) {
        state.showCamera.resize(container.clientWidth / Math.max(container.clientHeight, 1));
    }
    if (state.showEnvironment) renderShowEnvironment(state.showEnvironment);
    if (state.show && !state.showSimulation?.backendMode) loadShowIntoPreview(state.show);
}

function clearShowEnvironmentObjects() {
    state.showEnvironmentObjects?.traverse(child => {
        child.geometry?.dispose();
        if (Array.isArray(child.material)) child.material.forEach(m => m.dispose());
        else child.material?.dispose();
    });
    state.showEnvironmentObjects?.removeFromParent();
    state.showEnvironmentObjects = null;
}

function renderShowEnvironment(environment) {
    if (!state.showEnvironmentManager || !environment) return;
    state.showEnvironmentManager.setDimensions(environment.ground?.width, environment.ground?.depth);
    state.showEnvironmentManager.setGroundType(environment.ground?.type);
    state.showEnvironmentManager.setGridVisible(environment.gridVisible !== false);
    state.showEnvironmentManager.setBoundaryVisible(environment.boundaryVisible !== false);
    clearShowEnvironmentObjects();
    const group = new THREE.Group();
    group.name = 'show-environment-objects';
    const records = (environment.objects || []).filter(item => item.visible !== false && item.position && item.dimensions);
    records.forEach(record => group.add(createObjectMesh(record, state.showAssetManager)));
    state.showEnvironmentObjects = group;
    state.showEnvironmentManager.group.parent?.add(group);
    records.filter(record => record.assetId).forEach(async record => {
        const placeholder = group.children.find(child => child.userData.objectId === record.id);
        try {
            const model = await state.showAssetManager.hydrate(record, placeholder);
            applyRecordToMesh(model, record);
        } catch (error) {
            if (placeholder?.parent) {
                const failed = state.showAssetManager.createErrorPlaceholder(record, error.message);
                failed.position.copy(placeholder.position);
                failed.rotation.copy(placeholder.rotation);
                failed.scale.copy(placeholder.scale);
                placeholder.removeFromParent();
                group.add(failed);
            }
            feedback('#show-feedback', `Asset warning: ${record.name || record.assetId} could not be loaded (${error.message}).`, true);
        }
    });
}

function loadShowIntoPreview(show) {
    if (!state.showSimulation || !show) return;
    state.showSimulation.setBackendMode(false);
    const timeline = show.formations || show.timeline || [];
    state.showSimulation.setTimeline(timeline, show.transitions || []);
    renderShowDetails(show);
    if (timeline.length) {
        state.showCamera.fitBounds(75, 75, 1.15);
        state.showCamera.camera.position.copy(state.showCamera.destination);
        state.showCamera.currentTarget.copy(state.showCamera.targetDestination);
        state.showControls.target.copy(state.showCamera.currentTarget);
        state.showControls.update();
    }
}

function renderShowDetails(show) {
    const timeline = show?.formations || show?.timeline || [];
    $('#show-viewport-title').textContent = show?.name || 'No show loaded';
    const firstFormation = timeline[0];
    $('#show-formation').textContent = firstFormation?.name || firstFormation?.type || (show ? 'Ready' : '—');
    $('#show-fleet').textContent = firstFormation?.count ? `${firstFormation.count} DRONES` : (show ? 'Unavailable' : '—');
    $('#show-playback-state').textContent = show ? 'Ready' : 'Preview only';
    if ($('#show-sequence')) {
        $('#show-sequence').innerHTML = timeline.length
            ? timeline.map((item, idx) => `<div><strong>${String(idx + 1).padStart(2, '0')} · ${escapeHtml(item.name || item.type || 'Formation')}</strong><span>${escapeHtml(item.count || 0)} drones · hold ${escapeHtml(item.duration || 0)}s${idx < timeline.length - 1 ? ` · transition ${escapeHtml(item.transition || 3)}s` : ''}</span></div>`).join('')
            : '<div class="empty-state">This saved show has no formations.</div>';
    }
    $('#show-viewport-empty')?.remove();
}

function renderShowPreviewPlayback() {
    const sim = state.showSimulation;
    if (!sim || state.showExperiment?.status && ['queued', 'initializing', 'running', 'paused'].includes(state.showExperiment.status)) return;
    if (!sim.playing && !sim.paused && !sim.completed) return;
    const total = sim.totalDuration();
    const progress = total ? Math.round((sim.elapsed / total) * 100) : 0;
    $('#show-progress-bar').style.width = `${progress}%`;
    $('#show-progress').textContent = `${progress}%`;
    $('#show-progress-label').textContent = `Preview ${sim.elapsed.toFixed(1)}s / ${total.toFixed(1)}s`;
    $('#show-formation').textContent = sim.currentStep?.name || sim.previewFormation?.name || 'Preview';
    $('#show-fleet').textContent = `${sim.currentStep?.count || sim.previewFormation?.count || 0} DRONES`;
    $('#show-playback-state').textContent = sim.completed ? 'Preview complete' : sim.playing ? 'Preview only' : 'Preview paused';
}

function getShowFormations(show = state.show) {
    return show?.formations || show?.timeline || [];
}
function getShowFleetSize(show = state.show) {
    const formations = getShowFormations(show);
    return formations.length ? Math.max(...formations.map(item => Number(item.count) || 0)) : 0;
}
function getSpawnPoints(environment = state.showEnvironment) {
    if (!environment) return [];
    const ids = new Set(environment.spawnPoints || []);
    return (environment.objects || []).filter(item => ids.has(item.id) || item.category === 'spawn');
}

function updateExperimentName() {
    const input = $('#show-experiment-name');
    if (!input || input.dataset.edited === 'true') return;
    const alg = document.querySelector('input[name="show-algorithm"]:checked')?.value || 'baseline';
    input.value = `${state.showEnvironment?.name || 'env'} · ${state.show?.name || 'show'} · ${alg.toUpperCase()} · seed ${$('#show-random-seed')?.value || '42'}`;
}

function renderShowSetup() {
    const fleet = getShowFleetSize();
    $('#show-fleet-size').value = fleet ? `${fleet} drones` : 'Unavailable';
    $('#show-environment-label').textContent = state.showEnvironment?.name || '—';

    const points = getSpawnPoints();
    const placementSel = $('#show-placement-select');
    const prevPlacement = placementSel.value;
    placementSel.innerHTML =
        `<option value="auto">${points.length ? `Auto staging near spawn (${points.length} pad${points.length === 1 ? '' : 's'})` : 'Auto staging grid'}</option>` +
        `<option value="formation_start">Start at Formation 1 positions</option>` +
        points.map(item => `<option value="${escapeHtml(item.id)}">Stage at ${escapeHtml(item.name || item.id)}</option>`).join('');
    if (prevPlacement) placementSel.value = prevPlacement;

    const alg = document.querySelector('input[name="show-algorithm"]:checked')?.value || 'baseline';
    const mode = $('#show-experiment-mode')?.value || 'evaluation';
    const ppoMode = $('#show-ppo-mode')?.value || 'train';
    const errors = [];
    if (!state.showEnvironment) errors.push('Select a saved environment.');
    if (!state.show) errors.push('Select a saved drone show.');
    if (alg === 'baseline' && mode === 'training') errors.push('Traditional baseline runs in Evaluation mode only.');
    if (alg === 'ppo' && (ppoMode === 'continue' || ppoMode === 'evaluate') && !$('#show-model-select')?.value) {
        errors.push(`PPO mode '${ppoMode}' requires a trained show checkpoint.`);
    }

    const warning = $('#show-setup-warning');
    warning.textContent = errors.length ? errors.join(' ') : `Ready to run ${alg === 'ppo' ? `PPO (${ppoMode})` : 'Traditional Baseline'} on ${fleet} drones.`;
    warning.classList.toggle('is-error', errors.length > 0);
    updateExperimentName();
    renderShowControlsState();
    renderShowResults();
}

function renderShowControlsState() {
    const exp = state.showExperiment;
    const status = exp?.status || 'ready';
    const isActive = ['queued', 'initializing', 'running'].includes(status);
    const isPaused = status === 'paused';
    const hasSelection = Boolean(state.show && state.showEnvironment);

    if ($('#show-start')) $('#show-start').disabled = !hasSelection || isActive || isPaused;
    if ($('#show-preview')) $('#show-preview').disabled = !hasSelection || isActive || isPaused;
    if ($('#show-pause')) $('#show-pause').disabled = !isActive;
    if ($('#show-resume')) $('#show-resume').disabled = !isPaused;
    if ($('#show-stop')) $('#show-stop').disabled = !(isActive || isPaused);
    if ($('#show-reset')) $('#show-reset').disabled = !hasSelection;

    const hasExp = Boolean(exp);
    if ($('#show-save-exp')) $('#show-save-exp').disabled = !hasSelection || isActive || isPaused;
    if ($('#show-eval-exp')) $('#show-eval-exp').disabled = !exp || isActive || isPaused;
    if ($('#show-view-details')) $('#show-view-details').disabled = !hasExp;
    if ($('#show-send-analytics')) $('#show-send-analytics').disabled = !hasExp || exp.status !== 'completed';
}

function renderShowMonitor(live = state.showLiveState, exp = state.showExperiment) {
    const status = live?.status || exp?.status || 'ready';
    const phaseLabel = live?.phaseLabel || status;
    const modeLabel = exp ? `${exp.algorithm.toUpperCase()} · ${exp.mode}` : ($('#show-experiment-mode')?.value || 'evaluation');
    $('#show-monitor-mode').textContent = modeLabel;

    const badge = $('#show-playback-state');
    if (badge) {
        badge.textContent = status === 'ready' ? 'Ready' : `${status} (${phaseLabel})`;
        badge.classList.toggle('error', status === 'failed');
    }

    if (!exp && !live) {
        $('#show-monitor-title').textContent = 'Waiting for experiment';
        $('#show-monitor-status').textContent = 'Configure an experiment above and click Run Experiment.';
        $('#show-monitor-metrics').innerHTML = [
            metric('Episode / Run', '—'),
            metric('Current reward', '—'),
            metric('Best reward', '—'),
            metric('Formation accuracy', '—'),
            metric('Collision events', '—'),
            metric('Min separation', '—'),
        ].join('');
        renderMiniChart('#show-mini-chart', []);
        return;
    }

    const frame = live?.liveFrame;
    const m = frame?.metrics || exp?.metrics || {};
    const curEp = live?.currentEpisode ?? (exp?.trainingHistory?.length || 0);
    const totEp = live?.totalEpisodes || exp?.configuration?.ppo?.episodes || 1;
    const prog = live?.progressPct ?? (status === 'completed' ? 100 : 0);

    $('#show-monitor-title').textContent = exp?.name || 'Show Experiment';
    $('#show-monitor-status').textContent = status === 'failed'
        ? `Failed: ${exp?.error || live?.error || 'Execution error'}`
        : `Status: ${status} (${phaseLabel}) · Progress ${prog}%`;

    $('#show-progress-bar').style.width = `${prog}%`;
    $('#show-progress').textContent = `${Math.round(prog)}%`;
    $('#show-progress-label').textContent = frame
        ? `${fmtNum(m.elapsedTime, 1, 's')} / ${fmtNum(m.plannedDuration, 1, 's')} · ${frame.currentFormation || ''}`
        : `Episode ${curEp} / ${totEp}`;
    if (frame) {
        $('#show-formation').textContent = frame.currentFormation || '—';
        $('#show-fleet').textContent = `${m.fleetSize || getShowFleetSize()} DRONES`;
    }

    $('#show-monitor-metrics').innerHTML = [
        metric('Episode / Run', `${curEp} / ${totEp}`),
        metric('Current reward', fmtNum(live?.currentReward ?? m.episodeReward, 2)),
        metric('Best reward', fmtNum(live?.bestReward ?? exp?.checkpointRef?.bestReward, 2)),
        metric('Formation accuracy', fmtNum(m.formationAccuracy, 1, '%')),
        metric('Collision events', m.collisionEvents ?? '—'),
        metric('Min separation', fmtNum(m.minSeparation, 2, 'm')),
    ].join('');

    const hist = live?.trainingHistory?.length ? live.trainingHistory : (exp?.trainingHistory || []);
    renderMiniChart('#show-mini-chart', hist, 'episode_reward', 'Show PPO Episode Reward');
}

function renderShowResults(exp = state.showExperiment) {
    const m = exp?.metrics || {};
    const chip = $('#show-result-chip');
    if (chip) chip.textContent = exp ? `${exp.status.toUpperCase()}${exp.checkpointRef?.modelId ? ` · ${exp.checkpointRef.modelId}` : ''}` : 'Ready';

    const algLabel = exp
        ? (exp.algorithm === 'ppo' ? `PPO (${exp.ppoMode || 'train'})` : 'Traditional Baseline')
        : (document.querySelector('input[name="show-algorithm"]:checked')?.value === 'ppo' ? 'Reinforcement Learning (PPO)' : 'Traditional Coordination (Baseline)');

    const bm = exp?.baselineComparison?.metrics || null;
    $('#show-result-summary').innerHTML = [
        metric('Experiment name', exp?.name || $('#show-experiment-name')?.value || '—'),
        metric('Environment', exp?.environmentName || state.showEnvironment?.name || '—'),
        metric('Drone show', exp?.targetName || state.show?.name || '—'),
        metric('Algorithm', algLabel),
        metric('Mode', exp?.mode || $('#show-experiment-mode')?.value || 'evaluation'),
        metric('Fleet size', (exp?.fleetSize || getShowFleetSize()) ? `${exp?.fleetSize || getShowFleetSize()} drones` : '—'),
        metric('Status', exp?.status || 'Not run'),
        metric('Formation accuracy', fmtNum(m.formationAccuracy, 1, '%')),
        metric('Formation completion', fmtNum(m.formationCompletion, 1, '%')),
        metric('Transition completion', fmtNum(m.transitionCompletion, 1, '%')),
        metric('Avg transition time', fmtNum(m.averageTransitionTime, 2, 's')),
        metric('Collision events', m.collisionEvents ?? 'Unavailable'),
        metric('Unsafe separations', m.unsafeSeparationEvents ?? 'Unavailable'),
        metric('Minimum separation', fmtNum(m.minSeparation, 2, 'm')),
        metric('Trajectory smoothness', fmtNum(m.trajectorySmoothness, 1, '%')),
        metric('Episode reward', fmtNum(m.episodeReward, 2)),
        ...(bm ? [
            metric('Baseline accuracy', fmtNum(bm.formationAccuracy, 1, '%')),
            metric('Baseline collisions', bm.collisionEvents ?? 0),
        ] : []),
    ].join('');
}

function renderShowHistoryList() {
    const listEl = $('#show-history-list');
    if (!listEl) return;
    const items = state.experiments.filter(e => e.track === 'show');
    if (!items.length) {
        listEl.innerHTML = '<div class="history-empty">No saved Drone Show experiments yet.</div>';
        return;
    }
    listEl.innerHTML = items.slice(0, 20).map(exp => {
        const m = exp.metrics || {};
        const summary = exp.status === 'completed'
            ? `Acc ${fmtNum(m.formationAccuracy, 1, '%')} · Trans ${fmtNum(m.transitionCompletion, 1, '%')} · Collisions ${m.collisionEvents ?? 0} · MinSep ${fmtNum(m.minSeparation, 2, 'm')}`
            : exp.error ? `Error: ${exp.error}` : `Status: ${exp.status}`;
        return `
            <div class="exp-history-row">
                <div class="exp-history-meta">
                    <strong>${escapeHtml(exp.name)} · <span class="eyebrow">${escapeHtml(exp.algorithm)} / ${escapeHtml(exp.status)}</span></strong>
                    <span>${escapeHtml(exp.environmentName || exp.environmentId)} → ${escapeHtml(exp.targetName || exp.targetId)} · ${escapeHtml(summary)}</span>
                </div>
                <div class="exp-history-actions">
                    <button class="secondary-action" type="button" data-exp-load="${escapeHtml(exp.experimentId)}">Load</button>
                    <button class="secondary-action" type="button" data-exp-details="${escapeHtml(exp.experimentId)}">Details</button>
                    <button class="secondary-action" type="button" data-exp-analytics="${escapeHtml(exp.experimentId)}">Analytics</button>
                    <button class="secondary-action" type="button" data-exp-delete="${escapeHtml(exp.experimentId)}">Delete</button>
                </div>
            </div>
        `;
    }).join('');
}

// --- Mission Viewport & Simulation ---

function setupMissionViewport() {
    if (state.missionViewport || !$('#mission-viewport')) return;
    state.missionViewport = new MissionViewport($('#mission-viewport'), {
        onAssetWarning: failed => feedback('#mission-feedback', `${failed.length} environment asset(s) could not be loaded.`, true),
    });
    state.missionViewport.setPlaybackSpeed(state.missionSpeed);
}

function ensureMissionViewport() {
    setupMissionViewport();
    if (state.mission && state.missionEnvironment) {
        state.missionViewport.loadEnvironment(state.missionEnvironment, { fitCamera: true });
    }
}

function getMissionFleetSize(mission = state.mission) {
    return Array.isArray(mission?.drones) ? mission.drones.length : 0;
}

function getMissionPlannedDrones(mission = state.mission) {
    const zones = Array.isArray(mission?.zones) ? mission.zones : [];
    return (mission?.drones || []).map(drone => {
        const zone = zones.find(item => item.assignedDroneId === drone.id && item.enabled !== false);
        const end = zone?.position ? { x: Number(zone.position.x) || 0, y: Number(drone.startPosition?.y) || Number(mission.settings?.flightAltitude) || 10, z: Number(zone.position.z) || 0 } : null;
        return { ...drone, plannedPath: end && drone.startPosition ? [drone.startPosition, end] : undefined };
    });
}

function updateMissionExperimentName() {
    const input = $('#mission-experiment-name');
    if (!input || input.dataset.edited === 'true') return;
    const alg = document.querySelector('input[name="mission-algorithm"]:checked')?.value || 'baseline';
    input.value = `${state.missionEnvironment?.name || 'env'} · ${state.mission?.name || 'mission'} · ${alg.toUpperCase()} · seed ${$('#mission-random-seed')?.value || '42'}`;
}

function renderMissionSetup() {
    const mission = state.mission;
    const fleet = getMissionFleetSize();
    const env = state.missionEnvironment;
    $('#mission-fleet-size').value = fleet ? `${fleet} drones` : 'Unavailable';
    $('#mission-type-display').value = mission?.type || 'Unavailable';
    $('#mission-type-label').textContent = mission?.type || '—';
    $('#mission-environment').textContent = env?.name || mission?.environmentMeta?.name || mission?.environmentId || '—';
    const starts = mission?.drones?.filter(drone => drone.startPosition) || [];
    $('#mission-placement-select').innerHTML = starts.length
        ? `<option value="saved">Use saved mission starting positions (${starts.length})</option>`
        : '<option value="">No valid starting positions available</option>';

    const alg = document.querySelector('input[name="mission-algorithm"]:checked')?.value || 'baseline';
    const mode = $('#mission-experiment-mode')?.value || 'evaluation';
    const ppoMode = $('#mission-ppo-mode')?.value || 'train';
    const errors = !mission ? ['Select a saved mission.'] : !env ? ['Select the mission’s saved environment.'] : validateMissionConfig(mission, env);
    if (mission && env && mission.environmentId && mission.environmentId !== env.id) {
        errors.unshift(`Mission references environment '${mission.environmentId}', but '${env.name || env.id}' is selected.`);
    }
    if (alg === 'baseline' && mode === 'training') errors.push('Traditional baseline runs in Evaluation mode only.');
    if (alg === 'ppo' && (ppoMode === 'continue' || ppoMode === 'evaluate') && !$('#mission-model-select')?.value) {
        errors.push(`PPO mode '${ppoMode}' requires a trained mission checkpoint.`);
    }

    const warning = $('#mission-setup-warning');
    warning.textContent = errors.length ? errors.slice(0, 4).join(' ') : `Ready to run ${alg === 'ppo' ? `PPO (${ppoMode})` : 'Traditional SAR Baseline'} on ${fleet} drones.`;
    warning.classList.toggle('is-error', errors.length > 0);
    updateMissionExperimentName();
    renderMissionState();
}

function renderMissionState(live = state.missionLiveState, exp = state.missionExperiment) {
    const mission = state.mission;
    if (!mission) {
        $('#mission-playback-state').textContent = 'Ready';
        $('#mission-live-status').textContent = 'READY';
        ['#mission-start', '#mission-pause', '#mission-resume', '#mission-stop', '#mission-reset', '#mission-save-exp', '#mission-eval-exp', '#mission-view-details', '#mission-send-analytics'].forEach(s => {
            if ($(s)) $(s).disabled = true;
        });
        $('#mission-progress-bar').style.width = '0%';
        $('#mission-progress').textContent = '0%';
        $('#mission-progress-label').textContent = '0% complete';
        $('#mission-zones').innerHTML = '<div class="empty-state">No saved mission selected.</div>';
        state.missionViewport?.setZones([], [], null);
        state.missionViewport?.syncDrones([]);
        state.missionViewport?.setPaths([]);
        state.missionViewport?.setTargets([]);
        renderMissionMonitor(null, null);
        renderMissionResults(null);
        return;
    }

    const frame = live?.liveFrame;
    const status = live?.status || exp?.status || 'ready';
    const isActive = ['queued', 'initializing', 'running'].includes(status);
    const isPaused = status === 'paused';
    const hasValid = Boolean(mission.id && state.missionEnvironment);

    $('#mission-playback-state').textContent = status === 'ready' ? 'Preview ready' : status;
    $('#mission-playback-state').classList.toggle('error', status === 'failed');
    $('#mission-live-status').textContent = status.toUpperCase();
    $('#mission-start').disabled = !hasValid || isActive || isPaused;
    $('#mission-pause').disabled = !isActive;
    $('#mission-resume').disabled = !isPaused;
    if ($('#mission-stop')) $('#mission-stop').disabled = !(isActive || isPaused);
    $('#mission-reset').disabled = !hasValid;

    if ($('#mission-save-exp')) $('#mission-save-exp').disabled = !hasValid || isActive || isPaused;
    if ($('#mission-eval-exp')) $('#mission-eval-exp').disabled = !exp || isActive || isPaused;
    if ($('#mission-view-details')) $('#mission-view-details').disabled = !exp;
    if ($('#mission-send-analytics')) $('#mission-send-analytics').disabled = !exp || exp.status !== 'completed';

    const fm = frame?.metrics || exp?.metrics || {};
    const prog = live?.progressPct != null && isActive
        ? Number(live.progressPct)
        : (fm.missionProgress != null ? Number(fm.missionProgress) : (status === 'completed' ? 100 : 0));
    const clampedProg = Math.min(100, Math.max(0, prog));
    $('#mission-progress-bar').style.width = `${clampedProg}%`;
    $('#mission-progress').textContent = `${Math.round(clampedProg)}%`;
    $('#mission-progress-label').textContent = `${Math.round(clampedProg)}% complete`;

    const drones = frame?.drones || getMissionPlannedDrones(mission);
    const zones = frame?.zones || mission.zones || [];
    $('#mission-zones').innerHTML = zones.length
        ? zones.map(z => `<div><strong>${escapeHtml(z.name || z.id || 'Mission zone')}</strong><span>${escapeHtml(z.status || 'Pending')}${z.progress == null ? '' : ` · ${Math.round(z.progress)}%`}</span></div>`).join('')
        : '<div class="empty-state">No mission zones are defined.</div>';

    if (state.missionViewport) {
        state.missionViewport.setZones(mission.zones || [], drones, frame?.zones || null);
        state.missionViewport.syncDrones(drones, { live: Boolean(frame) });
        state.missionViewport.setPaths(drones);
        state.missionViewport.setTargets(frame?.targets || []);
    }

    renderMissionMonitor(live, exp);
    renderMissionResults(exp);
}

function renderMissionMonitor(live = state.missionLiveState, exp = state.missionExperiment) {
    const status = live?.status || exp?.status || 'ready';
    const frame = live?.liveFrame;
    const m = frame?.metrics || exp?.metrics || {};
    $('#mission-monitor-mode').textContent = exp ? `${exp.algorithm.toUpperCase()} · ${exp.mode}` : ($('#mission-experiment-mode')?.value || 'evaluation');

    if (!exp && !live) {
        $('#mission-monitor-title').textContent = 'Waiting for experiment';
        $('#mission-monitor-status').textContent = 'Configure a mission experiment and click Run Experiment.';
        $('#mission-monitor-metrics').innerHTML = [
            metric('Episode / Run', '—'),
            metric('Current reward', '—'),
            metric('Task completion', '—'),
            metric('Waypoint completion', '—'),
            metric('Total distance', '—'),
            metric('Min separation', '—'),
        ].join('');
        renderMiniChart('#mission-mini-chart', []);
        return;
    }

    const curEp = live?.currentEpisode ?? (exp?.trainingHistory?.length || 0);
    const totEp = live?.totalEpisodes || exp?.configuration?.ppo?.episodes || 1;
    $('#mission-monitor-title').textContent = exp?.name || 'Mission Experiment';
    $('#mission-monitor-status').textContent = status === 'failed'
        ? `Failed: ${exp?.error || live?.error || 'Execution error'}`
        : `Status: ${status} (${live?.phaseLabel || status}) · Targets ${m.targetsDetected ?? 0}/${m.totalTargets ?? '—'}`;

    $('#mission-monitor-metrics').innerHTML = [
        metric('Episode / Run', `${curEp} / ${totEp}`),
        metric('Current reward', fmtNum(live?.currentReward ?? m.episodeReward, 2)),
        metric('Task completion', fmtNum(m.taskCompletion ?? m.missionProgress, 1, '%')),
        metric('Waypoint completion', m.completedWaypoints != null ? `${m.completedWaypoints}/${m.totalWaypoints}` : fmtNum(m.waypointCompletion, 1, '%')),
        metric('Total distance', fmtNum(m.totalDistance, 1, 'm')),
        metric('Min separation', fmtNum(m.minSeparation, 2, 'm')),
    ].join('');

    const hist = live?.trainingHistory?.length ? live.trainingHistory : (exp?.trainingHistory || []);
    renderMiniChart('#mission-mini-chart', hist, 'episode_reward', 'Mission PPO Episode Reward');
}

function renderMissionResults(exp = state.missionExperiment) {
    const m = exp?.metrics || {};
    const chip = $('#mission-result-chip');
    if (chip) chip.textContent = exp ? `${exp.status.toUpperCase()}${exp.checkpointRef?.modelId ? ` · ${exp.checkpointRef.modelId}` : ''}` : 'Ready';

    const algLabel = exp
        ? (exp.algorithm === 'ppo' ? `PPO (${exp.ppoMode || 'train'})` : 'Traditional Baseline')
        : (document.querySelector('input[name="mission-algorithm"]:checked')?.value === 'ppo' ? 'Reinforcement Learning (PPO)' : 'Traditional Coordination (Baseline)');

    const bm = exp?.baselineComparison?.metrics || null;
    $('#mission-result-summary').innerHTML = [
        metric('Experiment name', exp?.name || $('#mission-experiment-name')?.value || '—'),
        metric('Environment', exp?.environmentName || state.missionEnvironment?.name || '—'),
        metric('Mission', exp?.targetName || state.mission?.name || '—'),
        metric('Mission type', state.mission?.type || 'Search & Rescue'),
        metric('Algorithm', algLabel),
        metric('Mode', exp?.mode || $('#mission-experiment-mode')?.value || 'evaluation'),
        metric('Fleet size', (exp?.fleetSize || getMissionFleetSize()) ? `${exp?.fleetSize || getMissionFleetSize()} drones` : '—'),
        metric('Status', exp?.status || 'Not run'),
        metric('Mission success rate', fmtNum(m.missionSuccessRate, 1, '%')),
        metric('Task completion', fmtNum(m.taskCompletion, 1, '%')),
        metric('Waypoint completion', fmtNum(m.waypointCompletion, 1, '%')),
        metric('Execution time', fmtNum(m.executionTime, 2, 's')),
        metric('Total distance', fmtNum(m.totalDistance, 1, 'm')),
        metric('Path efficiency', fmtNum(m.pathEfficiency, 1, '%')),
        metric('Collision count', m.collisionCount ?? 'Unavailable'),
        metric('Minimum separation', fmtNum(m.minSeparation, 2, 'm')),
        metric('Energy consumption', m.energyConsumption == null ? 'Unavailable (no power model)' : fmtNum(m.energyConsumption, 2)),
        metric('Episode reward', fmtNum(m.episodeReward, 2)),
        ...(bm ? [
            metric('Baseline success rate', fmtNum(bm.missionSuccessRate, 1, '%')),
            metric('Baseline path efficiency', fmtNum(bm.pathEfficiency, 1, '%')),
        ] : []),
    ].join('');
}

function renderMissionHistoryList() {
    const listEl = $('#mission-history-list');
    if (!listEl) return;
    const items = state.experiments.filter(e => e.track === 'mission');
    if (!items.length) {
        listEl.innerHTML = '<div class="history-empty">No saved Mission experiments yet.</div>';
        return;
    }
    listEl.innerHTML = items.slice(0, 20).map(exp => {
        const m = exp.metrics || {};
        const summary = exp.status === 'completed'
            ? `Success ${fmtNum(m.missionSuccessRate, 0, '%')} · PathEff ${fmtNum(m.pathEfficiency, 1, '%')} · Time ${fmtNum(m.executionTime, 1, 's')} · Collisions ${m.collisionCount ?? 0}`
            : exp.error ? `Error: ${exp.error}` : `Status: ${exp.status}`;
        return `
            <div class="exp-history-row">
                <div class="exp-history-meta">
                    <strong>${escapeHtml(exp.name)} · <span class="eyebrow">${escapeHtml(exp.algorithm)} / ${escapeHtml(exp.status)}</span></strong>
                    <span>${escapeHtml(exp.environmentName || exp.environmentId)} → ${escapeHtml(exp.targetName || exp.targetId)} · ${escapeHtml(summary)}</span>
                </div>
                <div class="exp-history-actions">
                    <button class="secondary-action" type="button" data-exp-load="${escapeHtml(exp.experimentId)}">Load</button>
                    <button class="secondary-action" type="button" data-exp-details="${escapeHtml(exp.experimentId)}">Details</button>
                    <button class="secondary-action" type="button" data-exp-analytics="${escapeHtml(exp.experimentId)}">Analytics</button>
                    <button class="secondary-action" type="button" data-exp-delete="${escapeHtml(exp.experimentId)}">Delete</button>
                </div>
            </div>
        `;
    }).join('');
}

// --- Live Telemetry Streaming (SSE + Polling Fallback) ---

function stopLiveUpdates(track) {
    const streamKey = `${track}Stream`;
    const pollKey = `${track}Poll`;
    if (state[streamKey]) {
        try { state[streamKey].close(); } catch {}
        state[streamKey] = null;
    }
    if (state[pollKey]) {
        window.clearInterval(state[pollKey]);
        state[pollKey] = null;
    }
}

function handleLiveSnapshot(track, snapshot) {
    if (!snapshot) return;
    const currentExp = track === 'show' ? state.showExperiment : state.missionExperiment;
    if (currentExp && currentExp.experimentId !== snapshot.experimentId) return;

    if (track === 'show') {
        state.showLiveState = snapshot;
        if (snapshot.liveFrame && state.showSimulation) {
            state.showSimulation.applyBackendState(snapshot.liveFrame);
        }
        if (state.showExperiment) state.showExperiment.status = snapshot.status;
        renderShowMonitor(snapshot, state.showExperiment);
        renderShowControlsState();
    } else {
        state.missionLiveState = snapshot;
        if (state.missionExperiment) state.missionExperiment.status = snapshot.status;
        renderMissionState(snapshot, state.missionExperiment);
    }

    if (['completed', 'failed', 'cancelled'].includes(snapshot.status)) {
        stopLiveUpdates(track);
        refreshExperimentAfterFinish(track, snapshot.experimentId);
    }
}

async function refreshExperimentAfterFinish(track, expId) {
    try {
        const full = await getDroneLabExperiment(expId);
        const currentExp = track === 'show' ? state.showExperiment : state.missionExperiment;
        if (currentExp && currentExp.experimentId !== expId) return;
        if (track === 'show') {
            state.showExperiment = full;
            renderShowMonitor(state.showLiveState, full);
            renderShowResults(full);
            renderShowControlsState();
            feedback('#show-feedback', full.status === 'completed' ? `Experiment '${full.name}' completed.` : `Experiment ${full.status}: ${full.error || ''}`, full.status === 'failed');
        } else {
            state.missionExperiment = full;
            renderMissionState(state.missionLiveState, full);
            feedback('#mission-feedback', full.status === 'completed' ? `Experiment '${full.name}' completed.` : `Experiment ${full.status}: ${full.error || ''}`, full.status === 'failed');
        }
        await reloadExperimentsAndModels();
    } catch (err) {
        feedback(track === 'show' ? '#show-feedback' : '#mission-feedback', `Could not refresh experiment results: ${err.message}`, true);
    }
}

function startLiveUpdates(track, expId) {
    stopLiveUpdates(track);
    const fbSel = track === 'show' ? '#show-feedback' : '#mission-feedback';

    const startPolling = () => {
        if (state[`${track}Poll`]) return;
        state[`${track}Poll`] = window.setInterval(async () => {
            try {
                const snap = await getDroneLabExperimentState(expId);
                handleLiveSnapshot(track, snap);
            } catch (err) {
                stopLiveUpdates(track);
                feedback(fbSel, `Telemetry polling stopped: ${err.message}`, true);
            }
        }, 350);
    };

    if (typeof window.EventSource === 'function') {
        try {
            const es = new EventSource(getDroneLabExperimentStreamUrl(expId));
            state[`${track}Stream`] = es;
            es.onmessage = event => {
                try {
                    handleLiveSnapshot(track, JSON.parse(event.data));
                } catch {}
            };
            es.onerror = () => {
                try { es.close(); } catch {}
                state[`${track}Stream`] = null;
                startPolling();
            };
            return;
        } catch {
            // Fall through to polling
        }
    }
    startPolling();
}

// --- Experiment Actions ---

function canReuseCreatedExperiment(existing, cfg) {
    if (!existing || existing.status !== 'created') return false;
    return (
        existing.track === cfg.track &&
        existing.environmentId === cfg.environmentId &&
        existing.targetId === cfg.targetId &&
        existing.algorithm === cfg.algorithm &&
        existing.mode === cfg.mode &&
        (existing.ppoMode || 'train') === (cfg.algorithm === 'ppo' ? cfg.ppoMode : 'train') &&
        (existing.sourceModelId || null) === (cfg.sourceModelId || null) &&
        (existing.modelName || null) === (cfg.modelName || null)
    );
}

function applyExperimentConfigToForm(exp) {
    if (!exp) return;
    const prefix = exp.track === 'show' ? 'show' : 'mission';
    const nameInput = $(`#${prefix}-experiment-name`);
    if (nameInput && exp.name) {
        nameInput.value = exp.name;
        nameInput.dataset.edited = 'true';
    }
    const algRadio = document.querySelector(`input[name="${prefix}-algorithm"][value="${exp.algorithm || 'baseline'}"]`);
    if (algRadio) algRadio.checked = true;
    const ppoBox = $(`#${prefix}-ppo-config`);
    if (ppoBox) ppoBox.hidden = exp.algorithm !== 'ppo';

    if ($(`#${prefix}-experiment-mode`)) $(`#${prefix}-experiment-mode`).value = exp.mode || 'evaluation';
    if ($(`#${prefix}-ppo-mode`)) $(`#${prefix}-ppo-mode`).value = exp.ppoMode || 'train';
    if ($(`#${prefix}-random-seed`)) $(`#${prefix}-random-seed`).value = String(exp.seed ?? 42);
    if ($(`#${prefix}-conditions`)) $(`#${prefix}-conditions`).value = exp.conditions || 'default';
    if ($(`#${prefix}-placement-select`) && exp.placementMode) {
        const placementSel = $(`#${prefix}-placement-select`);
        if ([...placementSel.options].some(o => o.value === exp.placementMode)) {
            placementSel.value = exp.placementMode;
        }
    }
    if ($(`#${prefix}-model-name`)) $(`#${prefix}-model-name`).value = exp.modelName || '';
    const modelRef = exp.sourceModelId || exp.configuration?.evaluation?.modelId || exp.checkpointRef?.modelId || '';
    if ($(`#${prefix}-model-select`) && modelRef) {
        const modelSel = $(`#${prefix}-model-select`);
        if ([...modelSel.options].some(o => o.value === modelRef)) {
            modelSel.value = modelRef;
        }
    }

    const ppo = exp.configuration?.ppo || {};
    const ev = exp.configuration?.evaluation || {};
    const fieldMap = {
        [`#${prefix}-episodes`]: ppo.episodes,
        [`#${prefix}-max-steps`]: ppo.maxSteps,
        [`#${prefix}-learning-rate`]: ppo.learningRate,
        [`#${prefix}-gamma`]: ppo.gamma,
        [`#${prefix}-gae-lambda`]: ppo.gaeLambda,
        [`#${prefix}-ppo-epochs`]: ppo.ppoEpochs,
        [`#${prefix}-minibatch`]: ppo.minibatchSize,
        [`#${prefix}-checkpoint-interval`]: ppo.checkpointInterval,
        [`#${prefix}-evaluation-runs`]: ev.runs,
        [`#${prefix}-evaluation-seed`]: ev.seed,
        [`#${prefix}-evaluation-steps`]: ev.maxSteps,
    };
    Object.entries(fieldMap).forEach(([sel, val]) => {
        const el = $(sel);
        if (el && val !== undefined && val !== null) el.value = String(val);
    });
    if ($(`#${prefix}-baseline-comparison`)) {
        $(`#${prefix}-baseline-comparison`).checked = Boolean(ev.compareBaseline);
    }
    const rewards = exp.rewardConfiguration || {};
    document.querySelectorAll(`#${prefix}-reward-grid input[data-reward-key]`).forEach(inp => {
        if (rewards[inp.dataset.rewardKey] !== undefined) {
            inp.value = String(rewards[inp.dataset.rewardKey]);
        }
    });
}

async function runTrackExperiment(track) {
    const fbSel = track === 'show' ? '#show-feedback' : '#mission-feedback';
    const existing = track === 'show' ? state.showExperiment : state.missionExperiment;
    try {
        const cfg = readTrackConfig(track);
        if (!cfg.environmentId || !cfg.targetId) {
            throw new Error(`Select both an environment and a ${track === 'show' ? 'drone show' : 'mission'} first.`);
        }
        if (track === 'show' && state.showSimulation) {
            state.showSimulation.setBackendMode(true);
        }
        feedback(fbSel, 'Creating and starting experiment on backend…');
        let created;
        if (canReuseCreatedExperiment(existing, cfg)) {
            await updateDroneLabExperiment(existing.experimentId, {
                name: cfg.name,
                placementMode: cfg.placementMode,
                seed: cfg.seed,
                ppo: cfg.ppo,
                showRewards: cfg.showRewards,
                missionRewards: cfg.missionRewards,
                evaluation: cfg.evaluation,
            });
            created = await startDroneLabExperiment(existing.experimentId);
        } else {
            created = await createDroneLabExperiment({ ...cfg, autoStart: true });
        }
        if (track === 'show') {
            state.showExperiment = created;
            state.showLiveState = null;
            renderShowMonitor(null, created);
            renderShowResults(created);
            renderShowControlsState();
        } else {
            state.missionExperiment = created;
            state.missionLiveState = null;
            renderMissionState(null, created);
        }
        startLiveUpdates(track, created.experimentId);
        await reloadExperimentsAndModels();
    } catch (err) {
        feedback(fbSel, `Failed to start experiment: ${err.message}`, true);
    }
}

async function controlTrackExperiment(track, action) {
    const exp = track === 'show' ? state.showExperiment : state.missionExperiment;
    const fbSel = track === 'show' ? '#show-feedback' : '#mission-feedback';
    if (!exp) return feedback(fbSel, 'No active experiment selected.', true);
    try {
        let updated;
        if (action === 'pause') updated = await pauseDroneLabExperiment(exp.experimentId);
        if (action === 'resume') {
            updated = await resumeDroneLabExperiment(exp.experimentId);
            startLiveUpdates(track, updated.experimentId);
        }
        if (action === 'stop') {
            stopLiveUpdates(track);
            updated = await stopDroneLabExperiment(exp.experimentId);
        }
        if (action === 'reset') {
            stopLiveUpdates(track);
            updated = await resetDroneLabExperiment(exp.experimentId);
            if (track === 'show') {
                state.showLiveState = null;
                if (state.showSimulation && state.show) loadShowIntoPreview(state.show);
            } else {
                state.missionLiveState = null;
            }
        }
        if (track === 'show') {
            state.showExperiment = updated;
            renderShowMonitor(state.showLiveState, updated);
            renderShowResults(updated);
            renderShowControlsState();
        } else {
            state.missionExperiment = updated;
            renderMissionState(state.missionLiveState, updated);
        }
        await reloadExperimentsAndModels();
        feedback(fbSel, `Experiment ${action} completed.`);
    } catch (err) {
        feedback(fbSel, `Experiment ${action} failed: ${err.message}`, true);
    }
}

async function saveTrackExperiment(track) {
    const fbSel = track === 'show' ? '#show-feedback' : '#mission-feedback';
    const existing = track === 'show' ? state.showExperiment : state.missionExperiment;
    try {
        const cfg = readTrackConfig(track);
        let saved;
        if (canReuseCreatedExperiment(existing, cfg)) {
            saved = await updateDroneLabExperiment(existing.experimentId, {
                name: cfg.name,
                placementMode: cfg.placementMode,
                seed: cfg.seed,
                ppo: cfg.ppo,
                showRewards: cfg.showRewards,
                missionRewards: cfg.missionRewards,
                evaluation: cfg.evaluation,
            });
        } else {
            saved = await createDroneLabExperiment({ ...cfg, autoStart: false });
        }
        if (track === 'show') {
            state.showExperiment = saved;
            state.showLiveState = null;
            renderShowResults(saved);
            renderShowControlsState();
        } else {
            state.missionExperiment = saved;
            state.missionLiveState = null;
            renderMissionState(null, saved);
        }
        await reloadExperimentsAndModels();
        feedback(fbSel, `Saved experiment '${saved.name}'.`);
    } catch (err) {
        feedback(fbSel, `Could not save experiment: ${err.message}`, true);
    }
}

async function evaluateTrackExperiment(track) {
    const exp = track === 'show' ? state.showExperiment : state.missionExperiment;
    const fbSel = track === 'show' ? '#show-feedback' : '#mission-feedback';
    if (!exp) return feedback(fbSel, 'Create or select an experiment first.', true);
    try {
        feedback(fbSel, 'Running evaluation episodes…');
        const cfg = readTrackConfig(track);
        const updated = await evaluateDroneLabExperiment(exp.experimentId, cfg.evaluation);
        if (track === 'show') {
            state.showExperiment = updated;
            renderShowMonitor(state.showLiveState, updated);
            renderShowResults(updated);
            renderShowControlsState();
        } else {
            state.missionExperiment = updated;
            renderMissionState(state.missionLiveState, updated);
        }
        await reloadExperimentsAndModels();
        feedback(fbSel, `Evaluation completed (${updated.evaluationRuns?.length || 0} runs).`);
    } catch (err) {
        feedback(fbSel, `Evaluation failed: ${err.message}`, true);
    }
}

async function loadExperimentIntoWorkspace(expId) {
    try {
        const exp = await getDroneLabExperiment(expId);
        if (exp.track === 'show') {
            state.showExperiment = exp;
            if ($('#show-environment-select')) $('#show-environment-select').value = exp.environmentId;
            if ($('#show-select')) $('#show-select').value = exp.targetId;
            await selectShowEnvironment(exp.environmentId);
            await selectShow(exp.targetId);
            state.showExperiment = exp;
            applyExperimentConfigToForm(exp);
            renderShowSetup();
            const live = await getDroneLabExperimentState(expId).catch(() => null);
            state.showLiveState = live;
            switchSection('show');
            if (live?.liveFrame && state.showSimulation) {
                state.showSimulation.applyBackendState(live.liveFrame);
            }
            renderShowMonitor(live, exp);
            renderShowResults(exp);
            renderShowControlsState();
            if (['running', 'queued', 'initializing', 'paused'].includes(exp.status)) startLiveUpdates('show', expId);
        } else {
            state.missionExperiment = exp;
            if ($('#mission-environment-select')) $('#mission-environment-select').value = exp.environmentId;
            if ($('#mission-select')) $('#mission-select').value = exp.targetId;
            await selectMission(exp.targetId);
            state.missionExperiment = exp;
            applyExperimentConfigToForm(exp);
            renderMissionSetup();
            const live = await getDroneLabExperimentState(expId).catch(() => null);
            state.missionLiveState = live;
            switchSection('mission');
            renderMissionState(live, exp);
            if (['running', 'queued', 'initializing', 'paused'].includes(exp.status)) startLiveUpdates('mission', expId);
        }
    } catch (err) {
        feedback(state.activeSection === 'mission' ? '#mission-feedback' : '#show-feedback', `Could not load experiment: ${err.message}`, true);
    }
}

async function showExperimentDetailsModal(expId) {
    try {
        const exp = await getDroneLabExperiment(expId);
        $('#exp-modal-eyebrow').textContent = `${exp.track.toUpperCase()} EXPERIMENT · ${exp.status.toUpperCase()}`;
        $('#exp-modal-title').textContent = exp.name;
        const evalRows = (exp.evaluationRuns || []).map((r, i) =>
            `<tr><td>Run ${i + 1}</td><td>${r.seed}</td><td>${r.algorithm}</td><td>${r.status}</td><td>${escapeHtml(JSON.stringify(r.metrics))}</td></tr>`
        ).join('');
        $('#exp-modal-body').innerHTML = `
            <div class="metric-grid">
                ${metric('Experiment ID', exp.experimentId)}
                ${metric('Environment', exp.environmentName || exp.environmentId)}
                ${metric('Target', exp.targetName || exp.targetId)}
                ${metric('Fleet Size', exp.fleetSize)}
                ${metric('Algorithm', `${exp.algorithm} (${exp.ppoMode || 'baseline'})`)}
                ${metric('Seed', exp.seed)}
                ${metric('Checkpoint', exp.checkpointRef?.modelId || 'None')}
                ${metric('Completed At', exp.completedAt || '—')}
            </div>
            ${exp.error ? `<p class="form-warning is-error">${escapeHtml(exp.error)}</p>` : ''}
            <div>
                <span class="eyebrow">AGGREGATED METRICS</span>
                <pre>${escapeHtml(JSON.stringify(exp.metrics || {}, null, 2))}</pre>
            </div>
            <div>
                <span class="eyebrow">CONFIGURATION &amp; REWARD WEIGHTS</span>
                <pre>${escapeHtml(JSON.stringify({ configuration: exp.configuration, rewardConfiguration: exp.rewardConfiguration, baselineComparison: exp.baselineComparison?.metrics || null }, null, 2))}</pre>
            </div>
            ${evalRows ? `<div class="analytics-table-wrap"><span class="eyebrow">EVALUATION RUNS (${exp.evaluationRuns.length})</span><table class="analytics-table"><thead><tr><th>Run</th><th>Seed</th><th>Alg</th><th>Status</th><th>Metrics</th></tr></thead><tbody>${evalRows}</tbody></table></div>` : ''}
        `;
        $('#experiment-details-modal')?.showModal();
    } catch (err) {
        feedback('#show-feedback', `Could not open details: ${err.message}`, true);
    }
}

// --- Overview & Analytics ---

function renderOverview() {
    const showExps = state.experiments.filter(e => e.track === 'show');
    const missionExps = state.experiments.filter(e => e.track === 'mission');
    const completedCount = state.experiments.filter(e => e.status === 'completed').length;
    const modelCount = state.showModels.length + state.missionModels.length;

    $('#show-status').textContent = state.shows.length ? `${state.shows.length} Shows · ${showExps.length} Exps` : 'Empty';
    $('#mission-status').textContent = state.missions.length ? `${state.missions.length} Missions · ${missionExps.length} Exps` : 'Empty';
    $('#overview-metrics').innerHTML = [
        metric('Saved Shows', state.shows.length),
        metric('Saved Missions', state.missions.length),
        metric('Environments', state.environments.length),
        metric('Completed Experiments', `${completedCount} / ${state.experiments.length}`),
        metric('Saved PPO Models', modelCount),
    ].join('');

    const activity = [
        ...state.experiments.slice(0, 6).map(e => `<div><strong>${escapeHtml(e.track.toUpperCase())} Exp · ${escapeHtml(e.name)}</strong><span>${escapeHtml(e.algorithm.toUpperCase())} · ${escapeHtml(e.status)}${e.metrics ? ` · reward ${fmtNum(e.metrics.episodeReward, 2)}` : ''}</span></div>`),
        ...state.shows.slice(0, 2).map(s => `<div><strong>Show · ${escapeHtml(s.name)}</strong><span>${escapeHtml((s.formations || []).length)} formations</span></div>`),
        ...state.missions.slice(0, 2).map(m => `<div><strong>Mission · ${escapeHtml(m.name)}</strong><span>${escapeHtml(m.type || 'Search & Rescue')} · ${(m.drones || []).length} drones</span></div>`),
    ];
    if ($('#recent-activity-count')) $('#recent-activity-count').textContent = `${activity.length} item${activity.length === 1 ? '' : 's'}`;
    if ($('#overview-operations')) $('#overview-operations').innerHTML = activity.join('') || '<div class="empty-state">No saved operations or experiments yet.</div>';
}

function renderLatestTrackAnalyticsCards() {
    const track = state.analyticsTrack;
    const latest = state.experiments.find(e => e.track === track && e.status === 'completed' && e.metrics);
    const metrics = latest?.metrics || {};
    const values = track === 'show'
        ? [metric('Latest run', latest?.name || 'No completed Show experiment yet'), metric('Formation accuracy', fmtNum(metrics.formationAccuracy, 1, '%')), metric('Formation completion', fmtNum(metrics.formationCompletion, 1, '%')), metric('Transition completion', fmtNum(metrics.transitionCompletion, 1, '%')), metric('Transition duration', fmtNum(metrics.transitionDuration, 1, 's')), metric('Collision events', metrics.collisionEvents ?? 'Unavailable'), metric('Minimum separation', fmtNum(metrics.minSeparation, 2, 'm')), metric('Trajectory smoothness', fmtNum(metrics.trajectorySmoothness, 1, '%')), metric('Episode reward', fmtNum(metrics.episodeReward, 2))]
        : [metric('Latest run', latest?.name || 'No completed Mission experiment yet'), metric('Mission success', fmtNum(metrics.missionSuccessRate, 1, '%')), metric('Task completion', fmtNum(metrics.taskCompletion, 1, '%')), metric('Waypoint completion', fmtNum(metrics.waypointCompletion, 1, '%')), metric('Execution time', fmtNum(metrics.executionTime, 1, 's')), metric('Distance travelled', fmtNum(metrics.distanceTravelled, 1, 'm')), metric('Path efficiency', fmtNum(metrics.pathEfficiency, 1, '%')), metric('Collision events', metrics.collisionCount ?? 'Unavailable'), metric('Minimum separation', fmtNum(metrics.minSeparation, 2, 'm')), metric('Episode reward', fmtNum(metrics.episodeReward, 2))];
    $('#analytics-track-summary-heading').textContent = track === 'show' ? 'Drone Show performance' : 'Mission performance';
    $('#analytics-track-summary').innerHTML = values.join('');
}

function renderMultiSeriesSvg(title, subtitle, seriesList) {
    const valid = seriesList.filter(s => s.values.length > 0);
    if (!valid.length) {
        return `<article class="chart-card"><h4>${escapeHtml(title)}</h4><p>${escapeHtml(subtitle)}</p><div class="chart-empty">No training episode curves in selected runs.</div></article>`;
    }
    const allVals = valid.flatMap(s => s.values);
    const min = Math.min(...allVals);
    const max = Math.max(...allVals);
    const span = max - min || 1;
    const polylines = valid.map((s, idx) => {
        const pts = s.values.map((v, i) => `${(i / Math.max(s.values.length - 1, 1)) * 100},${92 - ((v - min) / span) * 80}`).join(' ');
        const color = CHART_COLORS[idx % CHART_COLORS.length];
        return `<polyline fill="none" stroke="${color}" stroke-width="2" points="${pts}" vector-effect="non-scaling-stroke"/>`;
    }).join('');
    const legend = valid.map((s, idx) =>
        `<span><i style="background:${CHART_COLORS[idx % CHART_COLORS.length]}"></i>${escapeHtml(s.name)}</span>`
    ).join('');
    return `
        <article class="chart-card">
            <h4>${escapeHtml(title)}</h4>
            <p>${escapeHtml(subtitle)} · range ${min.toFixed(2)} to ${max.toFixed(2)}</p>
            <svg viewBox="0 0 100 100" preserveAspectRatio="none">
                <line class="chart-grid-line" x1="0" y1="12" x2="100" y2="12"/>
                <line class="chart-grid-line" x1="0" y1="52" x2="100" y2="52"/>
                <line class="chart-grid-line" x1="0" y1="92" x2="100" y2="92"/>
                ${polylines}
            </svg>
            <div class="chart-legend">${legend}</div>
        </article>
    `;
}

function renderComparisonResult(comp) {
    if (!comp) {
        $('#analytics-compat-badge').textContent = 'Select 2+ runs';
        $('#analytics-compatibility-box').textContent = 'Select two or more saved experiments above and click Compare Selected Runs.';
        $('#analytics-summary-box').innerHTML = '';
        $('#analytics-charts-grid').innerHTML = '';
        $('#analytics-comparison-table').innerHTML = '';
        $('#analytics-config-diff').innerHTML = '';
        return;
    }

    const compat = comp.compatibility || {};
    $('#analytics-compat-badge').textContent = (compat.level || 'unknown').toUpperCase();
    $('#analytics-compatibility-box').innerHTML = compat.warnings?.length
        ? `<strong>Compatibility (${escapeHtml(compat.level)}):</strong> ${escapeHtml(compat.warnings.join(' · '))}`
        : 'All selected experiments share compatible environment, target, and fleet configuration.';

    const sum = comp.summary || {};
    const listBlock = (title, items) => items?.length
        ? `<div><span class="eyebrow">${escapeHtml(title)}</span><ul>${items.map(i => `<li>${escapeHtml(i)}</li>`).join('')}</ul></div>`
        : '';
    $('#analytics-summary-box').innerHTML = `
        ${listBlock('Analysis Summary', sum.statements || [])}
        ${sum.rewardVsPerformanceNote ? `<p class="form-warning">${escapeHtml(sum.rewardVsPerformanceNote)}</p>` : ''}
        ${listBlock('Improvements', sum.improvements || [])}
        ${listBlock('Declines', sum.regressions || [])}
        ${listBlock('Safety Notes', sum.safetyNotes || [])}
    `;

    // Charts
    const curves = comp.trainingCurves || [];
    const rewardSeries = curves.map(c => ({ name: c.name, values: (c.history || []).map(h => Number(h.episode_reward)).filter(Number.isFinite) }));
    const lossSeries = curves.map(c => ({ name: c.name, values: (c.history || []).map(h => Number(h.policy_loss)).filter(Number.isFinite) }));
    const primarySeries = curves.map(c => ({ name: c.name, values: (c.history || []).map(h => Number(h.primaryMetric)).filter(Number.isFinite) }));
    const valueLossSeries = curves.map(c => ({ name: c.name, values: (c.history || []).map(h => Number(h.value_loss)).filter(Number.isFinite) }));

    $('#analytics-charts-grid').innerHTML = [
        renderMultiSeriesSvg('Episode Reward Curves', 'PPO training reward over episodes', rewardSeries),
        renderMultiSeriesSvg(comp.track === 'show' ? 'Training Formation Accuracy (%)' : 'Training Mission Success (%)', 'Domain performance during PPO training', primarySeries),
        renderMultiSeriesSvg('Policy Loss Convergence', 'PPO clipped surrogate loss', lossSeries),
        renderMultiSeriesSvg('Value Loss Convergence', 'Centralized critic value loss', valueLossSeries),
    ].join('');

    // Metric Comparison Table
    const exps = comp.experiments || [];
    const rows = (comp.metricComparison || []).map(row => {
        const cells = (row.values || []).map((v, idx) => {
            if (v.value === null || v.value === undefined) return '<td>Unavailable</td>';
            let deltaHtml = '';
            if (idx > 0 && v.deltaFromRef !== null && v.deltaFromRef !== undefined) {
                const improved = row.direction === 'max' ? v.deltaFromRef > 0 : v.deltaFromRef < 0;
                const cls = v.deltaFromRef === 0 ? '' : (improved ? 'delta-pos' : 'delta-neg');
                deltaHtml = ` <small class="${cls}">(${v.deltaFromRef > 0 ? '+' : ''}${v.deltaFromRef})</small>`;
            }
            return `<td>${escapeHtml(v.value)}${deltaHtml}</td>`;
        }).join('');
        return `<tr><td><strong>${escapeHtml(row.label)}</strong></td>${cells}</tr>`;
    }).join('');

    $('#analytics-comparison-table').innerHTML = `
        <span class="eyebrow">METRIC COMPARISON</span>
        <table class="analytics-table">
            <thead><tr><th>Metric</th>${exps.map(e => `<th>${escapeHtml(e.name)} (${escapeHtml(e.algorithm)})</th>`).join('')}</tr></thead>
            <tbody>${rows}</tbody>
        </table>
    `;

    // Configuration Differences Table
    const diffs = compat.differences || [];
    $('#analytics-config-diff').innerHTML = diffs.length
        ? `<span class="eyebrow">CONFIGURATION &amp; HYPERPARAMETER DIFFERENCES</span>
           <table class="analytics-table">
               <thead><tr><th>Parameter</th>${exps.map(e => `<th>${escapeHtml(e.name)}</th>`).join('')}</tr></thead>
               <tbody>${diffs.map(d => `<tr><td><strong>${escapeHtml(d.label)}</strong></td>${(d.values || []).map(v => `<td>${escapeHtml(v.value ?? '—')}</td>`).join('')}</tr>`).join('')}</tbody>
           </table>`
        : '<p class="empty-state">No configuration differences detected across selected runs.</p>';
}

function renderAnalyticsSection() {
    renderLatestTrackAnalyticsCards();
    const track = state.analyticsTrack;
    document.querySelectorAll('.analytics-track-btn').forEach(btn => {
        const active = btn.dataset.analyticsTrack === track;
        btn.classList.toggle('is-active', active);
        btn.classList.toggle('gold-action', active);
        btn.classList.toggle('secondary-action', !active);
    });
    $('#analytics-track-heading').textContent = track === 'show' ? 'Drone Show saved experiments' : 'Autonomous Mission saved experiments';

    const trackExps = state.experiments.filter(e => e.track === track && e.status === 'completed');
    // Auto-select up to 2 completed runs if current selection has none in this track
    const validSelected = [...state.analyticsSelectedIds].filter(id => trackExps.some(e => e.experimentId === id));
    if (validSelected.length === 0) {
        trackExps.filter(e => e.status === 'completed').slice(0, 2).forEach(e => state.analyticsSelectedIds.add(e.experimentId));
    }

    const listEl = $('#analytics-run-list');
    if (!trackExps.length) {
        listEl.innerHTML = `<div class="empty-state">No saved ${track === 'show' ? 'Drone Show' : 'Mission'} experiments yet. Run an experiment first.</div>`;
        $('#analytics-selected-count').textContent = '0 selected';
        renderComparisonResult(null);
        return;
    }

    listEl.innerHTML = trackExps.map(exp => {
        const checked = state.analyticsSelectedIds.has(exp.experimentId) ? 'checked' : '';
        const m = exp.metrics || {};
        const configTxt = exp.configuration ? ` · lr ${fmtNum(exp.configuration.learningRate, 4)} · γ ${fmtNum(exp.configuration.gamma, 2)}` : '';
        const metricTxt = track === 'show'
            ? `Acc ${fmtNum(m.formationAccuracy, 1, '%')} · Coll ${m.collisionEvents ?? '—'} · Rew ${fmtNum(m.episodeReward, 1)}`
            : `Succ ${fmtNum(m.missionSuccessRate, 0, '%')} · Eff ${fmtNum(m.pathEfficiency, 1, '%')} · Rew ${fmtNum(m.episodeReward, 1)}`;
        return `
            <div class="analytics-run-item">
                <label>
                    <input type="checkbox" data-analytics-check="${escapeHtml(exp.experimentId)}" ${checked}>
                    <div>
                        <strong>${escapeHtml(exp.name)}</strong>
                        <span>${escapeHtml(exp.algorithm.toUpperCase())} · ${escapeHtml(exp.environmentName || exp.environmentId)} · ${escapeHtml(exp.targetName || exp.targetId)} · ${escapeHtml(`${exp.fleetSize ?? 'Unavailable'} drones`)} · ${escapeHtml(metricTxt)}${escapeHtml(configTxt)}</span>
                    </div>
                </label>
                <button class="secondary-action" type="button" data-exp-details="${escapeHtml(exp.experimentId)}">Details</button>
            </div>
        `;
    }).join('');
    const count = trackExps.filter(e => state.analyticsSelectedIds.has(e.experimentId)).length;
    $('#analytics-selected-count').textContent = `${count} selected`;
}

async function runAnalyticsComparison() {
    const track = state.analyticsTrack;
    const ids = state.experiments
        .filter(e => e.track === track && state.analyticsSelectedIds.has(e.experimentId))
        .map(e => e.experimentId);
    if (ids.length < 2) {
        $('#analytics-compatibility-box').textContent = 'Select at least two completed experiments from the same analysis mode to compare them.';
        renderComparisonResult(null);
        return;
    }
    try {
        const comp = await compareDroneLabExperiments(track, ids);
        state.analyticsComparison = comp;
        renderComparisonResult(comp);
    } catch (err) {
        $('#analytics-compatibility-box').textContent = `Comparison error: ${err.message}`;
    }
}

// --- Data Loading & Selection ---

async function reloadExperimentsAndModels() {
    const [experiments, showModels, missionModels, overview] = await Promise.all([
        listDroneLabExperiments().catch(() => []),
        listDroneLabModels('show').catch(() => []),
        listDroneLabModels('mission').catch(() => []),
        getDroneLabAnalyticsOverview().catch(() => null),
    ]);
    state.experiments = experiments;
    const validIds = new Set(experiments.map(e => e.experimentId));
    [...state.analyticsSelectedIds].forEach(id => {
        if (!validIds.has(id)) state.analyticsSelectedIds.delete(id);
    });
    state.showModels = showModels;
    state.missionModels = missionModels;
    state.analyticsOverview = overview;
    populateModelSelects();
    renderOverview();
    renderShowHistoryList();
    renderMissionHistoryList();
    if (state.activeSection === 'analytics') renderAnalyticsSection();
}

async function selectShowEnvironment(id) {
    if (!id) {
        state.showEnvironment = null;
        renderShowSetup();
        return;
    }
    try {
        state.showEnvironment = await getDroneEnvironment(id);
        renderShowEnvironment(state.showEnvironment);
        renderShowSetup();
    } catch (err) {
        state.showEnvironment = null;
        feedback('#show-feedback', `Could not load environment: ${err.message}`, true);
        renderShowSetup();
    }
}

async function selectShow(id) {
    if (state.showExperiment && state.showExperiment.targetId !== id) {
        stopLiveUpdates('show');
        state.showExperiment = null;
        state.showLiveState = null;
        renderShowMonitor(null, null);
    }
    if (!id) {
        state.show = null;
        $('#show-viewport-empty')?.remove();
        renderShowDetails(null);
        renderShowSetup();
        return;
    }
    feedback('#show-feedback', 'Loading saved show…');
    try {
        state.show = await getDroneShow(id);
        setupShowViewport();
        loadShowIntoPreview(state.show);
        renderShowSetup();
        feedback('#show-feedback', 'Saved show loaded. Click Run Experiment to execute on backend.');
    } catch (err) {
        state.show = null;
        renderShowSetup();
        feedback('#show-feedback', `Could not load show: ${err.message}`, true);
    }
}

async function selectMissionEnvironment(id) {
    if (!id) {
        state.missionEnvironment = null;
        renderMissionSetup();
        return;
    }
    try {
        state.missionEnvironment = await getDroneEnvironment(id);
        setupMissionViewport();
        await state.missionViewport.loadEnvironment(state.missionEnvironment, { fitCamera: true });
        renderMissionSetup();
    } catch (err) {
        state.missionEnvironment = null;
        feedback('#mission-feedback', `Could not load environment: ${err.message}`, true);
        renderMissionSetup();
    }
}

async function selectMission(id) {
    stopLiveUpdates('mission');
    if (state.missionExperiment && state.missionExperiment.targetId !== id) {
        state.missionExperiment = null;
        state.missionLiveState = null;
    }
    if (!id) {
        state.mission = null;
        state.missionEnvironment = null;
        state.missionViewport?.loadEnvironment(null, { fitCamera: false });
    $('#mission-viewport-empty')?.remove();
        $('#mission-viewport-title').textContent = 'No mission loaded';
        renderMissionSetup();
        return;
    }
    feedback('#mission-feedback', 'Loading saved mission and environment…');
    try {
        state.mission = await getDroneMission(id);
        $('#mission-environment-select').value = state.mission.environmentId || '';
        state.missionEnvironment = state.mission.environmentId ? await getDroneEnvironment(state.mission.environmentId) : null;
        $('#mission-viewport-title').textContent = state.mission.name || 'Saved mission';
    $('#mission-viewport-empty')?.remove();
        setupMissionViewport();
        if (state.missionEnvironment) await state.missionViewport.loadEnvironment(state.missionEnvironment, { fitCamera: true });
        renderMissionSetup();
        feedback('#mission-feedback', state.missionEnvironment ? 'Mission loaded. Click Run Experiment to execute.' : 'Mission environment is unavailable.', !state.missionEnvironment);
    } catch (err) {
        state.mission = null;
        renderMissionSetup();
        feedback('#mission-feedback', `Could not load mission: ${err.message}`, true);
    }
}

async function loadData() {
    setConnection(false, 'Backend checking');
    try {
        const connected = await checkConnection();
        setConnection(connected);
        if (!connected) throw new Error('Backend unavailable');
        const [defaults, shows, missions, environments] = await Promise.all([
            getDroneLabDefaults(),
            listDroneShows(),
            listDroneMissions(),
            listDroneEnvironments(),
        ]);
        state.defaults = defaults;
        state.shows = shows;
        state.missions = missions;
        state.environments = environments;
        populateDefaultsIntoForms();
        populateSelect('#show-environment-select', environments, 'Select a saved environment');
        populateSelect('#show-select', shows, 'Select a saved show');
        populateSelect('#mission-environment-select', environments, 'Select a saved environment');
        populateSelect('#mission-select', missions, 'Select a saved mission');
        await reloadExperimentsAndModels();
        renderShowSetup();
        renderMissionSetup();
    } catch (err) {
        setConnection(false, 'Backend unavailable');
        if ($('#overview-operations')) $('#overview-operations').innerHTML = `<div class="empty-state">Could not load Drone Lab data: ${escapeHtml(err.message)}</div>`;
        $('#show-status').textContent = 'Unavailable';
        $('#mission-status').textContent = 'Unavailable';
        $('#show-status').classList.add('error');
        $('#mission-status').classList.add('error');
    }
}

function bindEvents() {
    document.querySelectorAll('.evaluation-tab').forEach(tab => tab.addEventListener('click', () => switchSection(tab.dataset.section)));
    document.querySelectorAll('[data-go-section]').forEach(card => card.addEventListener('click', () => switchSection(card.dataset.goSection)));
    $('#exp-modal-close')?.addEventListener('click', () => $('#experiment-details-modal')?.close());

    // Show bindings
    const showSeed = $('#show-random-seed');
    if (showSeed) {
        showSeed.value = String(Math.floor(Date.now() / 1000) % 100000);
        showSeed.addEventListener('input', updateExperimentName);
    }
    $('#show-experiment-name')?.addEventListener('input', event => { event.target.dataset.edited = 'true'; renderShowResults(); });
    $('#show-environment-select')?.addEventListener('change', event => selectShowEnvironment(event.target.value));
    $('#show-select')?.addEventListener('change', event => selectShow(event.target.value));
    $('#show-refresh-data')?.addEventListener('click', () => loadData());
    $('#show-experiment-mode')?.addEventListener('change', event => {
        if (event.target.value === 'training') {
            const ppoRadio = document.querySelector('input[name="show-algorithm"][value="ppo"]');
            if (ppoRadio) ppoRadio.checked = true;
            $('#show-ppo-config').hidden = false;
            if ($('#show-ppo-mode').value === 'evaluate') $('#show-ppo-mode').value = 'train';
        } else if (document.querySelector('input[name="show-algorithm"]:checked')?.value === 'ppo') {
            $('#show-ppo-mode').value = 'evaluate';
        }
        renderShowSetup();
    });
    $('#show-ppo-mode')?.addEventListener('change', event => {
        if ($('#show-experiment-mode')) {
            $('#show-experiment-mode').value = event.target.value === 'evaluate' ? 'evaluation' : 'training';
        }
        renderShowSetup();
    });
    $('#show-model-select')?.addEventListener('change', renderShowSetup);
    $('#show-speed')?.addEventListener('change', event => { state.showSpeed = Number(event.target.value) || 1; });
    document.querySelectorAll('input[name="show-algorithm"]').forEach(inp => inp.addEventListener('change', event => {
        const isPpo = event.target.value === 'ppo';
        $('#show-ppo-config').hidden = !isPpo;
        if (!isPpo) {
            $('#show-experiment-mode').value = 'evaluation';
        } else {
            $('#show-experiment-mode').value = $('#show-ppo-mode')?.value === 'evaluate' ? 'evaluation' : 'training';
        }
        renderShowSetup();
    }));

    $('#show-start')?.addEventListener('click', () => runTrackExperiment('show'));
    $('#show-preview')?.addEventListener('click', () => {
        if (!state.showSimulation || !state.show) return;
        loadShowIntoPreview(state.show);
        state.showSimulation.play();
        feedback('#show-feedback', 'Local timeline preview playing (not a backend experiment).');
    });
    $('#show-pause')?.addEventListener('click', () => controlTrackExperiment('show', 'pause'));
    $('#show-resume')?.addEventListener('click', () => controlTrackExperiment('show', 'resume'));
    $('#show-stop')?.addEventListener('click', () => controlTrackExperiment('show', 'stop'));
    $('#show-reset')?.addEventListener('click', () => controlTrackExperiment('show', 'reset'));
    $('#show-save-exp')?.addEventListener('click', () => saveTrackExperiment('show'));
    $('#show-eval-exp')?.addEventListener('click', () => evaluateTrackExperiment('show'));
    $('#show-view-details')?.addEventListener('click', () => state.showExperiment && showExperimentDetailsModal(state.showExperiment.experimentId));
    $('#show-send-analytics')?.addEventListener('click', () => {
        if (!state.showExperiment) return;
        state.analyticsTrack = 'show';
        state.analyticsSelectedIds.add(state.showExperiment.experimentId);
        switchSection('analytics');
        runAnalyticsComparison();
    });

    // Mission bindings
    const missionSeed = $('#mission-random-seed');
    if (missionSeed) {
        missionSeed.value = String(Math.floor(Date.now() / 1000) % 100000);
        missionSeed.addEventListener('input', updateMissionExperimentName);
    }
    $('#mission-experiment-name')?.addEventListener('input', event => { event.target.dataset.edited = 'true'; renderMissionResults(); });
    $('#mission-environment-select')?.addEventListener('change', event => selectMissionEnvironment(event.target.value));
    $('#mission-select')?.addEventListener('change', event => selectMission(event.target.value));
    $('#mission-refresh-data')?.addEventListener('click', () => loadData());
    $('#mission-experiment-mode')?.addEventListener('change', event => {
        if (event.target.value === 'training') {
            const ppoRadio = document.querySelector('input[name="mission-algorithm"][value="ppo"]');
            if (ppoRadio) ppoRadio.checked = true;
            $('#mission-ppo-config').hidden = false;
            if ($('#mission-ppo-mode').value === 'evaluate') $('#mission-ppo-mode').value = 'train';
        } else if (document.querySelector('input[name="mission-algorithm"]:checked')?.value === 'ppo') {
            $('#mission-ppo-mode').value = 'evaluate';
        }
        renderMissionSetup();
    });
    $('#mission-ppo-mode')?.addEventListener('change', event => {
        if ($('#mission-experiment-mode')) {
            $('#mission-experiment-mode').value = event.target.value === 'evaluate' ? 'evaluation' : 'training';
        }
        renderMissionSetup();
    });
    $('#mission-model-select')?.addEventListener('change', renderMissionSetup);
    $('#mission-speed')?.addEventListener('change', event => {
        state.missionSpeed = Number(event.target.value) || 1;
        state.missionViewport?.setPlaybackSpeed(state.missionSpeed);
    });
    document.querySelectorAll('input[name="mission-algorithm"]').forEach(inp => inp.addEventListener('change', event => {
        const isPpo = event.target.value === 'ppo';
        $('#mission-ppo-config').hidden = !isPpo;
        if (!isPpo) {
            $('#mission-experiment-mode').value = 'evaluation';
        } else {
            $('#mission-experiment-mode').value = $('#mission-ppo-mode')?.value === 'evaluate' ? 'evaluation' : 'training';
        }
        renderMissionSetup();
    }));

    $('#mission-start')?.addEventListener('click', () => runTrackExperiment('mission'));
    $('#mission-pause')?.addEventListener('click', () => controlTrackExperiment('mission', 'pause'));
    $('#mission-resume')?.addEventListener('click', () => controlTrackExperiment('mission', 'resume'));
    $('#mission-stop')?.addEventListener('click', () => controlTrackExperiment('mission', 'stop'));
    $('#mission-reset')?.addEventListener('click', () => controlTrackExperiment('mission', 'reset'));
    $('#mission-save-exp')?.addEventListener('click', () => saveTrackExperiment('mission'));
    $('#mission-eval-exp')?.addEventListener('click', () => evaluateTrackExperiment('mission'));
    $('#mission-view-details')?.addEventListener('click', () => state.missionExperiment && showExperimentDetailsModal(state.missionExperiment.experimentId));
    $('#mission-send-analytics')?.addEventListener('click', () => {
        if (!state.missionExperiment) return;
        state.analyticsTrack = 'mission';
        state.analyticsSelectedIds.add(state.missionExperiment.experimentId);
        switchSection('analytics');
        runAnalyticsComparison();
    });

    // Analytics bindings
    document.querySelectorAll('.analytics-track-btn').forEach(btn => btn.addEventListener('click', () => {
        state.analyticsTrack = btn.dataset.analyticsTrack;
        renderAnalyticsSection();
        runAnalyticsComparison();
    }));
    $('#analytics-refresh')?.addEventListener('click', () => reloadExperimentsAndModels().then(() => renderAnalyticsSection()));
    $('#analytics-compare-btn')?.addEventListener('click', runAnalyticsComparison);

    // Delegated clicks for history & analytics checklists
    document.addEventListener('click', async event => {
        const loadBtn = event.target.closest('[data-exp-load]');
        if (loadBtn) return loadExperimentIntoWorkspace(loadBtn.dataset.expLoad);

        const detailsBtn = event.target.closest('[data-exp-details]');
        if (detailsBtn) return showExperimentDetailsModal(detailsBtn.dataset.expDetails);

        const analyticsBtn = event.target.closest('[data-exp-analytics]');
        if (analyticsBtn) {
            const exp = state.experiments.find(e => e.experimentId === analyticsBtn.dataset.expAnalytics);
            if (exp) {
                state.analyticsTrack = exp.track;
                state.analyticsSelectedIds.add(exp.experimentId);
                switchSection('analytics');
                runAnalyticsComparison();
            }
            return;
        }

        const delBtn = event.target.closest('[data-exp-delete]');
        if (delBtn) {
            try {
                const delId = delBtn.dataset.expDelete;
                await deleteDroneLabExperiment(delId);
                state.analyticsSelectedIds.delete(delId);
                if (state.showExperiment?.experimentId === delId) {
                    stopLiveUpdates('show');
                    state.showExperiment = null;
                    state.showLiveState = null;
                    renderShowMonitor(null, null);
                    renderShowResults(null);
                    renderShowControlsState();
                }
                if (state.missionExperiment?.experimentId === delId) {
                    stopLiveUpdates('mission');
                    state.missionExperiment = null;
                    state.missionLiveState = null;
                    renderMissionState(null, null);
                }
                await reloadExperimentsAndModels();
            } catch (err) {
                feedback(state.activeSection === 'mission' ? '#mission-feedback' : '#show-feedback', err.message, true);
            }
        }
    });

    document.addEventListener('change', event => {
        const chk = event.target.closest('[data-analytics-check]');
        if (!chk) return;
        if (chk.checked) state.analyticsSelectedIds.add(chk.dataset.analyticsCheck);
        else state.analyticsSelectedIds.delete(chk.dataset.analyticsCheck);
        const trackExps = state.experiments.filter(e => e.track === state.analyticsTrack);
        const count = trackExps.filter(e => state.analyticsSelectedIds.has(e.experimentId)).length;
        $('#analytics-selected-count').textContent = `${count} selected`;
    });
}

removeViewportOverlays();
bindEvents();
renderOverview();
renderShowSetup();
renderMissionSetup();
loadData();
