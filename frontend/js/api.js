/**
 * API Service for Deadlock Lab Frontend
 * 
 * Provides a reusable wrapper around the FastAPI backend endpoints.
 * Handles loading states, error handling, and connection status.
 */

const API_BASE = new URLSearchParams(window.location.search).get('api') || 'http://127.0.0.1:8000';
let connectionStatus = 'disconnected';
let lastError = null;

/**
 * Check if the backend is reachable.
 */
export async function checkConnection() {
    let errorMessage = 'Unknown error';
    try {
        const response = await fetch(`${API_BASE}/health`, {
            method: 'GET',
            headers: { 'Content-Type': 'application/json' },
            cache: 'no-cache',
        });
        
        if (response.ok) {
            connectionStatus = 'connected';
            lastError = null;
            return true;
        }
    } catch (error) {
        errorMessage = error instanceof Error ? error.message : errorMessage;
    }
    
    connectionStatus = 'disconnected';
    lastError = errorMessage;
    return false;
}

/**
 * Get the current connection status.
 */
export function getConnectionStatus() {
    return connectionStatus;
}

/**
 * Get the last error message.
 */
export function getLastError() {
    return lastError;
}

/**
 * Generic fetch handler with error handling.
 */
async function apiFetch(endpoint, options = {}) {
    const url = `${API_BASE}${endpoint}`;
    const headers = {
        'Content-Type': 'application/json',
        ...(options.headers || {}),
    };
    
    const response = await fetch(url, {
        ...options,
        headers,
        cache: 'no-cache',
    });
    
    if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        const detail = errorData.detail;
        lastError = typeof detail === 'string'
            ? detail
            : (detail && typeof detail.message === 'string' ? detail.message : `HTTP ${response.status}`);
        connectionStatus = 'error';
        const err = new Error(lastError);
        if (detail && Array.isArray(detail.errors)) err.errors = detail.errors;
        throw err;
    }
    
    connectionStatus = 'connected';
    lastError = null;
    return response.json();
}

/**
 * --- Health Endpoint ---
 */

/**
 * Check if the backend is healthy.
 */
export function healthCheck() {
    return apiFetch('/health');
}

/** --- Scenario Endpoints --- */

/**
 * List all available warehouse scenarios.
 */
export function listScenarios() {
    return apiFetch('/api/scenarios');
}

/**
 * Get a specific scenario by name.
 */
export function getScenario(name) {
    return apiFetch(`/api/scenarios/${name}`);
}

/** --- Simulation Lifecycle Endpoints --- */

/**
 * Load a warehouse scenario.
 * Returns a SimulationState with agents, obstacles, goals, and grid dimensions.
 */
export function loadScenario(name, strategy = 'full', maxSteps = 100, rlModelId = null) {
    const payload = { strategy, max_steps: maxSteps };
    if (rlModelId) payload.rl_model_id = rlModelId;
    return apiFetch(`/api/scenario/load/${name}`, {
        method: 'POST',
        body: JSON.stringify(payload),
    });
}

/**
 * Advance the simulation by one timestep.
 * actions should be a list of Action objects, one per agent.
 */
export function simulateStep(actions = [], strategy = 'full', rlModelId = null) {
    const payload = { actions, strategy };
    if (rlModelId) payload.rl_model_id = rlModelId;
    return apiFetch('/api/simulate/step', {
        method: 'POST',
        body: JSON.stringify(payload),
    });
}

/**
 * Run the simulation until the step limit is reached.
 */
export function simulateRun(maxSteps = 100, strategy = 'full', rlModelId = null) {
    const payload = { max_steps: maxSteps, strategy };
    if (rlModelId) payload.rl_model_id = rlModelId;
    return apiFetch('/api/simulate/run', {
        method: 'POST',
        body: JSON.stringify(payload),
    });
}

export function getSimulationReplay() {
    return apiFetch('/api/simulate/replay');
}

/**
 * Reset the simulation to its initial state.
 */
export function simulateReset() {
    return apiFetch('/api/simulate/reset', { method: 'POST' });
}

export function simulatePause() {
    return apiFetch('/api/simulate/pause', { method: 'POST' });
}

export function simulateResume() {
    return apiFetch('/api/simulate/resume', { method: 'POST' });
}

/** --- Custom Scenario Endpoints --- */

/**
 * List all saved custom scenarios.
 */
export function listCustomScenarios() {
    return apiFetch('/api/custom-scenarios').then(data => data.scenarios || []);
}

/**
 * Create a new custom scenario.
 * scenario should have: grid_width, grid_height, obstacles, agents, goals
 */
export function createCustomScenario(name, scenario) {
    return apiFetch('/api/custom-scenarios', {
        method: 'POST',
        body: JSON.stringify({ name, scenario }),
    });
}

/**
 * Load a saved custom scenario.
 */
export function getCustomScenario(name) {
    return apiFetch(`/api/custom-scenarios/${name}`);
}

/** Load a saved custom scenario into the live simulation session. */
export function loadCustomScenario(name, strategy = 'full', maxSteps = 100, rlModelId = null) {
    const payload = { name, strategy, max_steps: maxSteps };
    if (rlModelId) payload.rl_model_id = rlModelId;
    return apiFetch('/api/custom-scenario/load', {
        method: 'POST',
        body: JSON.stringify(payload),
    });
}

/**
 * Update an existing custom scenario.
 */
export function updateCustomScenario(name, scenario) {
    return apiFetch(`/api/custom-scenarios/${name}`, {
        method: 'PUT',
        body: JSON.stringify(scenario),
    });
}

/**
 * Delete a custom scenario.
 */
export function deleteCustomScenario(name) {
    return apiFetch(`/api/custom-scenarios/${name}`, { method: 'DELETE' });
}

/** --- Drone Show Endpoints --- */

export function listDroneShows() {
    return apiFetch('/api/drone-shows').then(data => data.shows || []);
}

export function getDroneShow(id) {
    return apiFetch(`/api/drone-shows/${encodeURIComponent(id)}`);
}

export function createDroneShow(show) {
    return apiFetch('/api/drone-shows', {
        method: 'POST',
        body: JSON.stringify(show),
    });
}

export function updateDroneShow(id, show) {
    return apiFetch(`/api/drone-shows/${encodeURIComponent(id)}`, {
        method: 'PUT',
        body: JSON.stringify(show),
    });
}

export function deleteDroneShow(id) {
    return apiFetch(`/api/drone-shows/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

/** --- Drone Lab Environment Endpoints --- */

export function listDroneEnvironments() {
    return apiFetch('/api/drone-environments').then(data => data.environments || []);
}

export function getDroneEnvironment(id) {
    return apiFetch(`/api/drone-environments/${encodeURIComponent(id)}`);
}

export function saveDroneEnvironment(environment) {
    return apiFetch('/api/drone-environments', {
        method: 'POST',
        body: JSON.stringify(environment),
    });
}

export function updateDroneEnvironment(id, environment) {
    return apiFetch(`/api/drone-environments/${encodeURIComponent(id)}`, {
        method: 'PUT',
        body: JSON.stringify(environment),
    });
}

export function deleteDroneEnvironment(id) {
    return apiFetch(`/api/drone-environments/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

/** --- Drone Lab Mission & Execution Endpoints --- */

export function listDroneMissions() {
    return apiFetch('/api/drone-missions').then(data => data.missions || []);
}

export function getDroneMission(id) {
    return apiFetch(`/api/drone-missions/${encodeURIComponent(id)}`);
}

export function createDroneMission(mission) {
    return apiFetch('/api/drone-missions', {
        method: 'POST',
        body: JSON.stringify(mission),
    });
}

export function updateDroneMission(id, mission) {
    return apiFetch(`/api/drone-missions/${encodeURIComponent(id)}`, {
        method: 'PUT',
        body: JSON.stringify(mission),
    });
}

export function deleteDroneMission(id) {
    return apiFetch(`/api/drone-missions/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export function validateDroneMission(mission) {
    return apiFetch('/api/drone-missions/validate', {
        method: 'POST',
        body: JSON.stringify(mission),
    });
}

export function startDroneMissionExecution(missionId) {
    return apiFetch(`/api/drone-missions/${encodeURIComponent(missionId)}/start`, { method: 'POST' });
}

export function pauseDroneMissionExecution() {
    return apiFetch('/api/drone-missions/execution/pause', { method: 'POST' });
}

export function resumeDroneMissionExecution() {
    return apiFetch('/api/drone-missions/execution/resume', { method: 'POST' });
}

export function resetDroneMissionExecution(missionId = null) {
    return apiFetch('/api/drone-missions/execution/reset', {
        method: 'POST',
        body: JSON.stringify(missionId ? { missionId } : {}),
    });
}

export function getDroneMissionExecutionState() {
    return apiFetch('/api/drone-missions/execution/state');
}

export function getDroneMissionExecutionResults() {
    return apiFetch('/api/drone-missions/execution/results');
}

/** --- Drone Lab Simulation, RL & Experiments Endpoints --- */

export function getDroneLabDefaults() {
    return apiFetch('/api/drone-lab/defaults');
}

export function listDroneLabExperiments(track = null, status = null) {
    const query = new URLSearchParams();
    if (track) query.set('track', track);
    if (status) query.set('status', status);
    const qs = query.toString();
    return apiFetch(`/api/drone-lab/experiments${qs ? `?${qs}` : ''}`).then(data => data.experiments || []);
}

export function createDroneLabExperiment(payload) {
    return apiFetch('/api/drone-lab/experiments', {
        method: 'POST',
        body: JSON.stringify(payload),
    });
}

export function getDroneLabExperiment(expId) {
    return apiFetch(`/api/drone-lab/experiments/${encodeURIComponent(expId)}`);
}

export function updateDroneLabExperiment(expId, payload) {
    return apiFetch(`/api/drone-lab/experiments/${encodeURIComponent(expId)}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
    });
}

export function deleteDroneLabExperiment(expId) {
    return apiFetch(`/api/drone-lab/experiments/${encodeURIComponent(expId)}`, {
        method: 'DELETE',
    });
}

export function startDroneLabExperiment(expId) {
    return apiFetch(`/api/drone-lab/experiments/${encodeURIComponent(expId)}/start`, { method: 'POST' });
}

export function pauseDroneLabExperiment(expId) {
    return apiFetch(`/api/drone-lab/experiments/${encodeURIComponent(expId)}/pause`, { method: 'POST' });
}

export function resumeDroneLabExperiment(expId) {
    return apiFetch(`/api/drone-lab/experiments/${encodeURIComponent(expId)}/resume`, { method: 'POST' });
}

export function stopDroneLabExperiment(expId) {
    return apiFetch(`/api/drone-lab/experiments/${encodeURIComponent(expId)}/stop`, { method: 'POST' });
}

export function resetDroneLabExperiment(expId) {
    return apiFetch(`/api/drone-lab/experiments/${encodeURIComponent(expId)}/reset`, { method: 'POST' });
}

export function evaluateDroneLabExperiment(expId, payload = {}) {
    return apiFetch(`/api/drone-lab/experiments/${encodeURIComponent(expId)}/evaluate`, {
        method: 'POST',
        body: JSON.stringify(payload),
    });
}

export function getDroneLabExperimentState(expId) {
    return apiFetch(`/api/drone-lab/experiments/${encodeURIComponent(expId)}/state`);
}

export function getDroneLabExperimentStreamUrl(expId) {
    return `${API_BASE}/api/drone-lab/experiments/${encodeURIComponent(expId)}/stream`;
}

export function listDroneLabModels(track = null) {
    const qs = track ? `?track=${encodeURIComponent(track)}` : '';
    return apiFetch(`/api/drone-lab/models${qs}`).then(data => data.models || []);
}

export function saveDroneLabModelAs(modelId, modelName) {
    return apiFetch(`/api/drone-lab/models/${encodeURIComponent(modelId)}/save-as`, {
        method: 'POST',
        body: JSON.stringify({ modelName }),
    });
}

export function deleteDroneLabModel(modelId) {
    return apiFetch(`/api/drone-lab/models/${encodeURIComponent(modelId)}`, { method: 'DELETE' });
}

export function getDroneLabAnalyticsOverview() {
    return apiFetch('/api/drone-lab/analytics/overview');
}

export function compareDroneLabExperiments(track, experimentIds) {
    return apiFetch('/api/drone-lab/analytics/compare', {
        method: 'POST',
        body: JSON.stringify({ track, experimentIds }),
    });
}

/** Run all coordination strategies against one scenario. */
export function runExperimentComparison(scenarioName, maxSteps = 100, includeRl = false, rlModelId = null, strategies = null) {
    const payload = { scenario_name: scenarioName, max_steps: maxSteps, include_rl: includeRl };
    if (rlModelId) payload.rl_model_id = rlModelId;
    if (Array.isArray(strategies)) payload.strategies = strategies;
    return apiFetch('/api/experiment/compare', {
        method: 'POST',
        body: JSON.stringify(payload),
    });
}

/** --- Reinforcement Learning Endpoints --- */

export function listRlModels() {
    return apiFetch('/api/rl/models');
}

export function loadRlModel(modelId) {
    return apiFetch('/api/rl/models/load', {
        method: 'POST',
        body: JSON.stringify({ model_id: modelId }),
    });
}

export function saveRlModel(modelName, sourceModelId = null) {
    const payload = { model_name: modelName };
    if (sourceModelId) payload.source_model_id = sourceModelId;
    return apiFetch('/api/rl/models/save', {
        method: 'POST',
        body: JSON.stringify(payload),
    });
}

export function deleteRlModel(modelId) {
    return apiFetch(`/api/rl/models/${encodeURIComponent(modelId)}`, {
        method: 'DELETE',
    });
}

export function startRlTraining(config) {
    return apiFetch('/api/rl/train', {
        method: 'POST',
        body: JSON.stringify(config),
    });
}

export function stopRlTraining() {
    return apiFetch('/api/rl/train/stop', { method: 'POST' });
}

export function getRlTrainingStatus() {
    return apiFetch('/api/rl/train/status');
}

export function evaluateRlPolicy(params) {
    return apiFetch('/api/rl/evaluate', {
        method: 'POST',
        body: JSON.stringify(params),
    });
}

export function runRlBenchmark(params) {
    return apiFetch('/api/rl/benchmark', {
        method: 'POST',
        body: JSON.stringify(params),
    });
}

export function listRlResults() {
    return apiFetch('/api/rl/results');
}

/** Load session-level experiment history. */
export function listExperimentResults() {
    return apiFetch('/api/experiment/results');
}

/** --- Metrics Endpoint --- */

/**
 * Get current simulation metrics.
 */
export function getMetrics() {
    return apiFetch('/api/metrics');
}

/** --- Hospitality Lab Endpoints --- */

export function listHospitalityScenarios() {
    return apiFetch('/api/hospitality/scenarios');
}

export function getHospitalityScenario(mapId) {
    return apiFetch(`/api/hospitality/scenarios/${encodeURIComponent(mapId)}`);
}

export function listHospitalityRLModels() {
    return apiFetch('/api/hospitality/rl/models');
}

export function loadHospitalityRlModel(modelId) {
    return apiFetch('/api/hospitality/rl/models/load', {
        method: 'POST',
        body: JSON.stringify({ model_id: modelId }),
    });
}

export function saveHospitalityRlModel(modelName, sourceModelId = null) {
    const payload = { model_name: modelName };
    if (sourceModelId) payload.source_model_id = sourceModelId;
    return apiFetch('/api/hospitality/rl/models/save', {
        method: 'POST',
        body: JSON.stringify(payload),
    });
}

export function deleteHospitalityRlModel(modelId) {
    return apiFetch(`/api/hospitality/rl/models/${encodeURIComponent(modelId)}`, { method: 'DELETE' });
}

export function startHospitalityRlTraining(config) {
    return apiFetch('/api/hospitality/rl/train', { method: 'POST', body: JSON.stringify(config) });
}

export function stopHospitalityRlTraining() {
    return apiFetch('/api/hospitality/rl/train/stop', { method: 'POST' });
}

export function getHospitalityRlTrainingStatus() {
    return apiFetch('/api/hospitality/rl/train/status');
}

export function evaluateHospitalityRlPolicy(params) {
    return apiFetch('/api/hospitality/rl/evaluate', { method: 'POST', body: JSON.stringify(params) });
}

export function runHospitalityRlBenchmark(params) {
    return apiFetch('/api/hospitality/rl/benchmark', { method: 'POST', body: JSON.stringify(params) });
}

export function getHospitalityRlOverview() {
    return apiFetch('/api/hospitality/rl/overview');
}

export function getHospitalityRlAnalytics(modelId = null, windowSize = 10) {
    const query = new URLSearchParams();
    if (modelId) query.set('model_id', modelId);
    if (windowSize) query.set('window', String(windowSize));
    const qs = query.toString();
    return apiFetch(`/api/hospitality/rl/analytics${qs ? `?${qs}` : ''}`);
}

export function listHospitalityRlResults() {
    return apiFetch('/api/hospitality/rl/results');
}

export function createHospitalityLiveSession(params = {}) {
    return apiFetch('/api/hospitality/rl/live/sessions', {
        method: 'POST',
        body: JSON.stringify(params),
    });
}

export function getHospitalityLiveSession(sessionId) {
    return apiFetch(`/api/hospitality/rl/live/sessions/${encodeURIComponent(sessionId)}`);
}

export function stepHospitalityLiveSession(sessionId, options = {}) {
    return apiFetch(`/api/hospitality/rl/live/sessions/${encodeURIComponent(sessionId)}/step`, {
        method: 'POST',
        body: JSON.stringify(options),
    });
}

export function pauseHospitalityLiveSession(sessionId) {
    return apiFetch(`/api/hospitality/rl/live/sessions/${encodeURIComponent(sessionId)}/pause`, {
        method: 'POST',
    });
}

export function resumeHospitalityLiveSession(sessionId) {
    return apiFetch(`/api/hospitality/rl/live/sessions/${encodeURIComponent(sessionId)}/resume`, {
        method: 'POST',
    });
}

export function resetHospitalityLiveSession(sessionId, options = {}) {
    return apiFetch(`/api/hospitality/rl/live/sessions/${encodeURIComponent(sessionId)}/reset`, {
        method: 'POST',
        body: JSON.stringify(options),
    });
}

export function deleteHospitalityLiveSession(sessionId) {
    return apiFetch(`/api/hospitality/rl/live/sessions/${encodeURIComponent(sessionId)}`, {
        method: 'DELETE',
    });
}

export function loadHospitalityScenario(mapId, strategy = 'full', maxSteps = 120, seed = 0, rlModelId = null) {
    const payload = { strategy, max_steps: maxSteps, seed };
    if (rlModelId) payload.rl_model_id = rlModelId;
    return apiFetch(`/api/hospitality/scenario/load/${encodeURIComponent(mapId)}`, {
        method: 'POST',
        body: JSON.stringify(payload),
    });
}

export function setHospitalityStrategy(strategy, rlModelId = null) {
    const payload = { strategy };
    if (rlModelId) payload.rl_model_id = rlModelId;
    return apiFetch('/api/hospitality/simulate/strategy', {
        method: 'POST',
        body: JSON.stringify(payload),
    });
}

export function stepHospitalitySimulation(strategy = null, rlModelId = null) {
    const payload = {};
    if (strategy) payload.strategy = strategy;
    if (rlModelId) payload.rl_model_id = rlModelId;
    return apiFetch('/api/hospitality/simulate/step', {
        method: 'POST',
        body: JSON.stringify(payload),
    });
}

export function runHospitalitySimulation(steps = null, strategy = null, rlModelId = null) {
    const payload = {};
    if (steps !== null) payload.steps = steps;
    if (strategy) payload.strategy = strategy;
    if (rlModelId) payload.rl_model_id = rlModelId;
    return apiFetch('/api/hospitality/simulate/run', {
        method: 'POST',
        body: JSON.stringify(payload),
    });
}

export function pauseHospitalitySimulation() {
    return apiFetch('/api/hospitality/simulate/pause', { method: 'POST' });
}

export function resumeHospitalitySimulation() {
    return apiFetch('/api/hospitality/simulate/resume', { method: 'POST' });
}

export function resetHospitalitySimulation() {
    return apiFetch('/api/hospitality/simulate/reset', { method: 'POST' });
}

export function getHospitalityReplay() {
    return apiFetch('/api/hospitality/simulate/replay');
}

export function injectHospitalityRequest({ targetId = null, stationId = null, priority = 2, label = null, requestType = null } = {}) {
    const payload = { priority };
    if (targetId) payload.target_id = targetId;
    if (stationId) payload.station_id = stationId;
    if (label) payload.label = label;
    if (requestType) payload.request_type = requestType;
    return apiFetch('/api/hospitality/requests', {
        method: 'POST',
        body: JSON.stringify(payload),
    });
}

export function getHospitalityMetrics() {
    return apiFetch('/api/hospitality/metrics');
}

export function getHospitalityExperimentOptions() {
    return apiFetch('/api/hospitality/experiments/options');
}

export function startHospitalityExperiment(config) {
    return apiFetch('/api/hospitality/experiments/start', { method: 'POST', body: JSON.stringify(config) });
}

export function getHospitalityExperimentStatus(experimentId) {
    return apiFetch(`/api/hospitality/experiments/status/${encodeURIComponent(experimentId)}`);
}

export function listHospitalityExperiments() {
    return apiFetch('/api/hospitality/experiments');
}

export function getHospitalityExperiment(experimentId) {
    return apiFetch(`/api/hospitality/experiments/${encodeURIComponent(experimentId)}`);
}

export function deleteHospitalityExperiment(experimentId) {
    return apiFetch(`/api/hospitality/experiments/${encodeURIComponent(experimentId)}`, { method: 'DELETE' });
}

export function listHospitalityCustomScenarios() {
    return apiFetch('/api/hospitality/custom-scenarios');
}

export function getHospitalityCustomScenario(name) {
    return apiFetch(`/api/hospitality/custom-scenarios/${encodeURIComponent(name)}`);
}

export function createHospitalityCustomScenario(name, scenario) {
    return apiFetch('/api/hospitality/custom-scenarios', { method: 'POST', body: JSON.stringify({ name, scenario }) });
}

export function updateHospitalityCustomScenario(name, scenario) {
    return apiFetch(`/api/hospitality/custom-scenarios/${encodeURIComponent(name)}`, { method: 'PUT', body: JSON.stringify(scenario) });
}

export function duplicateHospitalityCustomScenario(name, newName) {
    return apiFetch(`/api/hospitality/custom-scenarios/${encodeURIComponent(name)}/duplicate`, { method: 'POST', body: JSON.stringify({ name: newName }) });
}

export function deleteHospitalityCustomScenario(name) {
    return apiFetch(`/api/hospitality/custom-scenarios/${encodeURIComponent(name)}`, { method: 'DELETE' });
}

/** --- Utility --- */

/**
 * Format a number with commas if needed.
 */
export function formatNumber(num) {
    return num.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/**
 * Format a timestamp or step count.
 */
export function formatStep(step) {
    return `${formatNumber(step)} step${step !== 1 ? 's' : ''}`;
}

/**
 * Debounce a function - wait for it to be called n milliseconds 
 * without it being called again, then execute it.
 */
export function debounce(func, wait) {
    let timeout;
    return function(...args) {
        clearTimeout(timeout);
        timeout = setTimeout(() => func.apply(this, args), wait);
    };
}
