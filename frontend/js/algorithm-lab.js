import {
    checkConnection,
    createHospitalityLiveSession,
    deleteHospitalityLiveSession,
    deleteHospitalityRlModel,
    evaluateHospitalityRlPolicy,
    getHospitalityRlAnalytics,
    getHospitalityRlOverview,
    getHospitalityRlTrainingStatus,
    listHospitalityRLModels,
    listHospitalityScenarios,
    loadHospitalityRlModel,
    pauseHospitalityLiveSession,
    resetHospitalityLiveSession,
    resumeHospitalityLiveSession,
    runHospitalityRlBenchmark,
    saveHospitalityRlModel,
    startHospitalityRlTraining,
    stepHospitalityLiveSession,
    stopHospitalityRlTraining,
} from './api.js?v=9';

const state = {
    environment: 'hospitality',
    section: 'overview',
    overview: null,
    scenarios: [],
    models: [],
    training: null,
    analytics: null,
    pollTimer: null,
    live: {
        sessionId: null,
        snapshot: null,
        playing: false,
        timer: null,
        inFlight: false,
    },
};

const sectionCopy = {
    overview: ['Algorithm & Learning', 'Inspect Hospitality PPO architecture, spaces, rewards, scenarios, and checkpoints.'],
    training: ['Training Workspace', 'Configure and run real Hospitality PPO training with safe stop and checkpoint saving.'],
    live: ['Live Learning', 'Run an isolated interactive Hospitality RL environment with live PPO policy transitions.'],
    analytics: ['Learning Analytics', 'Inspect persisted Hospitality PPO episode metrics and loss curves.'],
    models: ['Models & Evaluation', 'Manage Hospitality checkpoints, run multi-scenario evaluations, and compare strategies.'],
};

const SPEED_DELAY_MS = { 1: 600, 2: 300, 5: 120 };

const HOSPITALITY_WORKSPACE_MARKUP = `
<nav class="algorithm-tabs algorithm-inline-tabs" role="tablist" aria-label="Hospitality Algorithm &amp; Learning sections">
    <button class="algorithm-tab is-active" role="tab" aria-selected="true" aria-controls="algorithm-overview" data-section="overview"><span>01</span>Overview</button>
    <button class="algorithm-tab" role="tab" aria-selected="false" aria-controls="algorithm-training" data-section="training"><span>02</span>Training</button>
    <button class="algorithm-tab" role="tab" aria-selected="false" aria-controls="algorithm-live" data-section="live"><span>03</span>Live Learning</button>
    <button class="algorithm-tab" role="tab" aria-selected="false" aria-controls="algorithm-analytics" data-section="analytics"><span>04</span>Analytics</button>
    <button class="algorithm-tab" role="tab" aria-selected="false" aria-controls="algorithm-models" data-section="models"><span>05</span>Models &amp; Evaluation</button>
</nav>
<div class="algorithm-page-heading">
    <div>
        <span class="eyebrow">HOSPITALITY LAB / ALGORITHMS</span>
        <h2 id="algorithm-section-title">Algorithm &amp; Learning</h2>
        <p id="algorithm-section-description">Inspect Hospitality PPO architecture, spaces, rewards, scenarios, and checkpoints.</p>
    </div>
    <div class="algorithm-header-meta">
        <span class="algo-chip" id="algorithm-algo-chip">PPO (CTDE)</span>
        <span class="algo-chip" id="algorithm-training-chip">Training: Idle</span>
        <span class="algo-chip" id="algorithm-device-chip">Device unavailable</span>
    </div>
</div>

<section id="algorithm-overview" class="algorithm-section is-active" role="tabpanel" aria-labelledby="algorithm-section-title">
    <div class="overview-hero">
        <div>
            <span class="eyebrow">HOSPITALITY PPO (CTDE)</span>
            <h3 id="overview-algo-name">Loading Hospitality PPO architecture…</h3>
            <p id="overview-algo-summary">Connecting to backend metadata for observation, action, reward, and scenario definitions.</p>
        </div>
        <div class="rl-loop" aria-label="Reinforcement learning loop">
            <span>OBS (810)</span><b>→</b><span>MASKED PPO</span><b>→</b><span>ACTION (73)</span><b>→</b><span>ENGINE</span><b>→</b><span>REWARD</span>
        </div>
    </div>
    <div class="algorithm-section-grid two-col">
        <section class="algo-panel">
            <div class="panel-heading"><div><span class="eyebrow">OBSERVATION SPACE</span><h3>State &amp; CTDE encoding</h3></div><span class="algo-chip" id="overview-obs-chip">—</span></div>
            <p class="panel-copy" id="overview-obs-note">Loading observation structure…</p>
            <div class="spec-list" id="overview-obs-blocks"><div class="empty-state-card">Loading observation blocks…</div></div>
        </section>
        <section class="algo-panel">
            <div class="panel-heading"><div><span class="eyebrow">ACTION &amp; COORDINATION</span><h3>Dispatch &amp; engine control</h3></div><span class="algo-chip" id="overview-action-chip">—</span></div>
            <p class="panel-copy" id="overview-action-note">Loading action space…</p>
            <div class="spec-list" id="overview-coordination-details"><div class="empty-state-card">Loading coordination details…</div></div>
        </section>
    </div>
    <div class="algorithm-section-grid two-col overview-spaced">
        <section class="algo-panel">
            <div class="panel-heading"><div><span class="eyebrow">REWARD DESIGN</span><h3>Dispatch &amp; simulation step weights</h3></div><span class="algo-chip" id="overview-reward-count">0 terms</span></div>
            <div class="spec-scroll" id="overview-rewards"><div class="empty-state-card">Loading reward weights…</div></div>
        </section>
        <section class="algo-panel">
            <div class="panel-heading"><div><span class="eyebrow">SCENARIOS &amp; CURRICULUM</span><h3>Available Hospitality scenarios</h3></div><span class="algo-chip" id="overview-scenario-count">0 maps</span></div>
            <div class="spec-scroll" id="overview-scenarios"><div class="empty-state-card">Loading Hospitality scenarios…</div></div>
        </section>
    </div>
    <div class="panel-heading section-heading">
        <div><span class="eyebrow">MODEL &amp; TRAINER STATUS</span><h3>Hospitality checkpoints</h3></div>
        <button class="btn-action" data-go-section="models">Manage models →</button>
    </div>
    <div class="model-status-grid" id="overview-models"><div class="empty-state-card">Loading available model metadata…</div></div>
    <div class="shortcut-grid">
        <button class="shortcut-card" data-go-section="training"><span>TRAINING</span><strong>Configure a PPO run</strong><small>Launch validated Hospitality PPO training.</small></button>
        <button class="shortcut-card" data-go-section="live"><span>LIVE LEARNING</span><strong>Step live PPO policy</strong><small>Watch actual HospitalityRLEnv transitions.</small></button>
        <button class="shortcut-card" data-go-section="analytics"><span>ANALYTICS</span><strong>Inspect training history</strong><small>Plot persisted rewards, losses, and completion.</small></button>
    </div>
</section>

<section id="algorithm-training" class="algorithm-section" role="tabpanel" hidden>
    <div class="section-intro">
        <span class="eyebrow">TRAINING WORKSPACE</span>
        <h3>Configure a Hospitality PPO run</h3>
        <p>Trains using the custom PyTorch CTDE ActorCritic and HospitalityRLEnv Gymnasium environment. The baseline <code>hospitality_ppo</code> checkpoint is protected from accidental overwrite.</p>
    </div>
    <div class="algorithm-section-grid training-layout">
        <section class="algo-panel">
            <div class="panel-heading"><div><span class="eyebrow">CONFIGURATION</span><h3>Run parameters</h3></div><span class="algo-chip">Hospitality PPO</span></div>
            <form id="algorithm-training-form" class="algorithm-form" novalidate>
                <div class="form-field span-2"><label for="algorithm-model-name">Training run / checkpoint name</label><input id="algorithm-model-name" value="hospitality_ppo_custom" maxlength="64" required></div>
                <div class="form-field"><label for="algorithm-scenario">Training scenario / curriculum</label><select id="algorithm-scenario"><option value="protocol_b_train">Protocol B training</option></select></div>
                <div class="form-field"><label for="algorithm-episodes">Episodes (5–5000)</label><input id="algorithm-episodes" type="number" min="5" max="5000" value="300"></div>
                <div class="form-field"><label for="algorithm-max-steps">Max steps / episode (10–500)</label><input id="algorithm-max-steps" type="number" min="10" max="500" value="120"></div>
                <div class="form-field"><label for="algorithm-learning-rate">Learning rate</label><input id="algorithm-learning-rate" type="number" min="0.00001" max="0.1" step="0.00005" value="0.0003"></div>
                <div class="form-field"><label for="algorithm-gamma">Discount factor (γ)</label><input id="algorithm-gamma" type="number" min="0.01" max="1" step="0.01" value="0.99"></div>
                <div class="form-field"><label for="algorithm-gae-lambda">GAE λ</label><input id="algorithm-gae-lambda" type="number" min="0" max="1" step="0.01" value="0.95"></div>
                <div class="form-field"><label for="algorithm-clip-eps">PPO clip ε</label><input id="algorithm-clip-eps" type="number" min="0.01" max="0.99" step="0.05" value="0.2"></div>
                <div class="form-field"><label for="algorithm-ppo-epochs">PPO epochs</label><input id="algorithm-ppo-epochs" type="number" min="1" max="20" value="4"></div>
                <div class="form-field"><label for="algorithm-batch-size">Minibatch size</label><input id="algorithm-batch-size" type="number" min="16" max="2048" step="16" value="64"></div>
                <div class="form-field"><label for="algorithm-rollout-min">Rollout min transitions</label><input id="algorithm-rollout-min" type="number" min="32" max="16384" step="32" value="256"></div>
                <div class="form-field"><label for="algorithm-entropy-coef">Entropy coef</label><input id="algorithm-entropy-coef" type="number" min="0" max="1" step="0.005" value="0.02"></div>
                <div class="form-field"><label for="algorithm-hidden-size">Hidden layer size</label><input id="algorithm-hidden-size" type="number" min="32" max="512" step="32" value="256"></div>
                <div class="form-field"><label for="algorithm-lr-schedule">LR schedule</label><select id="algorithm-lr-schedule"><option value="linear">Linear decay</option><option value="constant">Constant</option></select></div>
                <div class="form-field"><label for="algorithm-device">Compute device</label><select id="algorithm-device"><option value="auto">Auto</option><option value="cpu">CPU</option><option value="cuda">GPU / CUDA</option></select></div>
                <div class="form-field"><label for="algorithm-seed">Random seed</label><input id="algorithm-seed" type="number" min="0" value="42"></div>
                <div class="form-field checkbox-field"><label><input id="algorithm-dynamic-requests" type="checkbox" checked> Dynamic hospitality requests</label></div>
                <div class="form-field checkbox-field"><label><input id="algorithm-randomize-demand" type="checkbox" checked> Randomize request demand</label></div>
                <div class="training-actions span-2">
                    <button class="btn btn-primary" id="algorithm-start-training" type="submit">Start Training</button>
                    <button class="btn-action" id="algorithm-stop-training" type="button" disabled>Stop Safely</button>
                    <button class="btn-action" type="button" disabled title="Pause is not exposed by the Hospitality trainer">Pause unavailable</button>
                    <button class="btn-action" type="button" disabled title="Resume is not exposed by the Hospitality trainer">Resume unavailable</button>
                </div>
            </form>
            <p class="inline-feedback" id="algorithm-training-feedback" role="status"></p>
        </section>
        <section class="algo-panel training-monitor">
            <div class="panel-heading"><div><span class="eyebrow">EXECUTION MONITOR</span><h3 id="algorithm-training-status">Idle</h3></div><span class="algo-chip" id="algorithm-training-percent">0%</span></div>
            <div class="progress-track"><div class="progress-bar" id="algorithm-training-progress"></div></div>
            <div class="monitor-grid">
                <div><span>Episode</span><strong id="algorithm-current-episode">0 / 0</strong></div>
                <div><span>Timesteps</span><strong id="algorithm-total-timesteps">0</strong></div>
                <div><span>Elapsed</span><strong id="algorithm-elapsed">—</strong></div>
                <div><span>Best episode</span><strong id="algorithm-best-episode">—</strong></div>
                <div><span>Latest reward</span><strong id="algorithm-latest-reward">—</strong></div>
                <div><span>Latest completion</span><strong id="algorithm-latest-completion">—</strong></div>
                <div><span>Policy / Value loss</span><strong id="algorithm-latest-losses">—</strong></div>
                <div><span>Entropy</span><strong id="algorithm-latest-entropy">—</strong></div>
            </div>
            <p class="panel-copy" id="algorithm-training-note">No training job is running. Start a run to stream real backend status.</p>
            <div class="save-model-row">
                <input id="training-save-name" placeholder="Save resulting checkpoint as…" maxlength="64">
                <button class="btn-action" id="training-save-checkpoint" type="button">Save Checkpoint</button>
            </div>
            <div class="training-recent-log" id="training-recent-episodes"></div>
        </section>
    </div>
</section>

<section id="algorithm-live" class="algorithm-section" role="tabpanel" hidden>
    <div class="section-intro">
        <span class="eyebrow">LIVE LEARNING</span>
        <h3>Interactive Hospitality PPO episode</h3>
        <p>Initializes an isolated <code>HospitalityRLEnv</code> session and executes real <code>obs → ActorCritic → action → env.step()</code> transitions with zero synthetic telemetry.</p>
    </div>
    <div class="demo-banner is-live" id="live-session-banner">
        <span class="demo-dot is-live"></span>
        <strong id="live-banner-badge">LIVE PPO SESSION</strong>
        <span id="live-banner-text">Select a Hospitality scenario and checkpoint, then press Play or Step to start real transitions.</span>
    </div>
    <div class="live-toolbar algo-panel">
        <div class="live-toolbar-fields">
            <div class="form-field"><label for="live-scenario">Hospitality scenario</label><select id="live-scenario"><option value="bistro_narrow_aisle">Bistro Narrow Aisle</option></select></div>
            <div class="form-field"><label for="live-model">PPO checkpoint</label><select id="live-model"><option value="">Loading checkpoints…</option></select></div>
            <div class="form-field"><label for="live-max-steps">Max steps</label><input id="live-max-steps" type="number" min="10" max="500" value="120"></div>
            <div class="form-field"><label for="live-seed">Seed</label><input id="live-seed" type="number" min="0" value="0"></div>
            <div class="form-field"><label for="live-speed">Playback speed</label><select id="live-speed"><option value="1">1× (600ms)</option><option value="2" selected>2× (300ms)</option><option value="5">5× (120ms)</option></select></div>
            <div class="form-field checkbox-field"><label><input id="live-deterministic" type="checkbox" checked> Deterministic policy</label></div>
        </div>
        <div class="live-controls">
            <button class="btn btn-primary" id="live-play" type="button">Play</button>
            <button class="btn-action" id="live-step" type="button">Step</button>
            <button class="btn-action" id="live-pause" type="button" disabled>Pause</button>
            <button class="btn-action" id="live-resume" type="button" disabled>Resume</button>
            <button class="btn-action" id="live-reset" type="button">Reset</button>
            <button class="btn-action" id="live-init" type="button">New Session</button>
        </div>
        <p class="inline-feedback" id="live-feedback" role="status"></p>
    </div>
    <div class="live-layout">
        <section class="algo-panel live-visual-panel">
            <div class="panel-heading">
                <div><span class="eyebrow">ENVIRONMENT GRID</span><h3 id="live-grid-title">Hospitality environment</h3></div>
                <span class="algo-chip" id="live-grid-dims">—</span>
            </div>
            <div id="live-grid" class="live-grid" role="img" aria-label="Hospitality live environment grid"></div>
            <div class="live-legend">
                <span><i class="legend-swatch agent"></i>Agent</span>
                <span><i class="legend-swatch station"></i>Station</span>
                <span><i class="legend-swatch target"></i>Target</span>
                <span><i class="legend-swatch bay"></i>Passing Bay</span>
                <span><i class="legend-swatch obstacle"></i>Obstacle</span>
                <span><i class="legend-swatch deadlocked"></i>Deadlocked</span>
            </div>
            <div class="live-subpanels">
                <div>
                    <span class="eyebrow">AGENTS</span>
                    <div id="live-agents-list" class="live-detail-list"><div class="empty-state-card">No active session yet.</div></div>
                </div>
                <div>
                    <span class="eyebrow">STATION UTILIZATION</span>
                    <div id="live-station-utilization" class="live-detail-list"><div class="empty-state-card">No active session yet.</div></div>
                </div>
            </div>
        </section>
        <section class="algo-panel live-info-panel">
            <div class="panel-heading">
                <div><span class="eyebrow">PPO TELEMETRY</span><h3>Observation &amp; transition</h3></div>
                <span class="algo-chip" id="live-session-chip">No session</span>
            </div>
            <div class="live-metrics">
                <div><span>Episode</span><strong id="live-episode">—</strong></div>
                <div><span>Simulation step</span><strong id="live-step-count">0</strong></div>
                <div><span>Current state</span><strong id="live-state">Ready</strong></div>
                <div><span>Completed requests</span><strong id="live-requests-completed">—</strong></div>
                <div class="span-2"><span>Selected PPO action</span><strong id="live-action">—</strong></div>
                <div><span>Step reward</span><strong id="live-reward">—</strong></div>
                <div><span>Episode reward</span><strong id="live-episode-reward">—</strong></div>
                <div class="span-2"><span>Episode completion</span><strong id="live-completion">Not started</strong></div>
            </div>
            <div class="live-extra-box">
                <span class="eyebrow">REWARD COMPONENTS</span>
                <div id="live-reward-components" class="chip-wrap"><span class="muted-note">No transition executed yet.</span></div>
            </div>
            <div class="live-extra-box">
                <span class="eyebrow">DEADLOCK &amp; RECOVERY</span>
                <div id="live-deadlock-info" class="live-detail-list"><span class="muted-note">No deadlock/recovery telemetry yet.</span></div>
            </div>
            <div class="live-extra-box">
                <span class="eyebrow">OBSERVATION VECTOR (810-DIM ACTOR / 822-DIM CRITIC)</span>
                <div id="live-observation-summary" class="live-detail-list"><span class="muted-note">Initialize a session to inspect actual observation tensors.</span></div>
            </div>
        </section>
    </div>
</section>

<section id="algorithm-analytics" class="algorithm-section" role="tabpanel" hidden>
    <div class="section-intro">
        <span class="eyebrow">LEARNING ANALYTICS</span>
        <h3>Hospitality training telemetry</h3>
        <p>Charts render directly from persisted backend training history (active training run or saved checkpoint). No synthetic curves are ever generated.</p>
    </div>
    <div class="analytics-controls algo-panel">
        <div class="form-field"><label for="analytics-source">History source</label><select id="analytics-source"><option value="">Auto (Active run or latest checkpoint)</option></select></div>
        <div class="form-field"><label for="analytics-window">Moving average window</label><select id="analytics-window"><option value="5">5 episodes</option><option value="10" selected>10 episodes</option><option value="20">20 episodes</option></select></div>
        <button class="btn-action" id="analytics-refresh" type="button">Refresh Analytics</button>
    </div>
    <div class="analytics-summary" id="analytics-summary">
        <div><span>Recorded episodes</span><strong>—</strong></div>
        <div><span>Current episode</span><strong>—</strong></div>
        <div><span>Best reward</span><strong>—</strong></div>
        <div><span>Average reward</span><strong>—</strong></div>
        <div><span>Completion / 100% rate</span><strong>—</strong></div>
        <div><span>Training duration</span><strong>—</strong></div>
    </div>
    <div class="chart-grid" id="algorithm-charts"></div>
    <div class="algo-panel analytics-notes-panel" id="analytics-notes"></div>
</section>

<section id="algorithm-models" class="algorithm-section" role="tabpanel" hidden>
    <div class="section-intro">
        <span class="eyebrow">MODELS &amp; EVALUATION</span>
        <h3>Manage Hospitality checkpoints</h3>
        <p>Load, save, delete, and evaluate Hospitality PPO checkpoints (strictly domain-isolated from Warehouse PPO). The baseline <code>hospitality_ppo</code> checkpoint is protected.</p>
    </div>
    <div class="algorithm-section-grid two-col">
        <section class="algo-panel">
            <div class="panel-heading"><div><span class="eyebrow">CHECKPOINTS</span><h3>Available Hospitality models</h3></div><button class="btn-action" id="refresh-models" type="button">Refresh</button></div>
            <div id="algorithm-model-list" class="model-list"><div class="empty-state-card">Loading model metadata…</div></div>
            <div class="save-model-row"><input id="algorithm-save-name" placeholder="New checkpoint name" maxlength="64"><button class="btn-action" id="algorithm-save-model" type="button">Save loaded model as…</button></div>
            <p class="inline-feedback" id="algorithm-model-feedback" role="status"></p>
        </section>
        <section class="algo-panel">
            <div class="panel-heading"><div><span class="eyebrow">EVALUATION</span><h3>Run Hospitality policy evaluation</h3></div><span class="algo-chip">Hospitality PPO</span></div>
            <form id="algorithm-evaluation-form" class="algorithm-form">
                <div class="form-field span-2"><label for="evaluation-model">Checkpoint</label><select id="evaluation-model"><option value="">No model selected</option></select></div>
                <div class="form-field"><label for="evaluation-scenario">Scenario / split</label><select id="evaluation-scenario"><option value="">All predefined scenarios</option></select></div>
                <div class="form-field"><label for="evaluation-episodes">Episodes / scenario</label><input id="evaluation-episodes" type="number" min="1" max="20" value="1"></div>
                <div class="form-field"><label for="evaluation-seed">Random seed</label><input id="evaluation-seed" type="number" min="0" value="1000"></div>
                <div class="form-field"><label for="evaluation-steps">Max steps</label><input id="evaluation-steps" type="number" min="10" max="500" value="120"></div>
                <div class="form-field span-2 checkbox-field"><label><input id="evaluation-dynamic" type="checkbox"> Enable dynamic requests during evaluation</label></div>
                <button class="btn btn-primary span-2" id="evaluation-submit" type="submit">Evaluate selected model</button>
            </form>
            <div id="evaluation-results" class="evaluation-results"><div class="empty-state-card">No evaluation result loaded.</div></div>
            <div id="evaluation-scenarios-breakdown" class="spec-scroll"></div>
        </section>
    </div>
    <section class="algo-panel overview-spaced">
        <div class="panel-heading"><div><span class="eyebrow">COMPARISON</span><h3>Hospitality PPO vs Heuristic Strategies</h3></div><button class="btn-action" id="run-benchmark" type="button">Run benchmark</button></div>
        <p class="panel-copy">Compares the selected Hospitality PPO checkpoint against FULL, PRIORITY, RESERVATION, and DEADLOCK strategies.</p>
        <div id="benchmark-results" class="comparison-empty">No comparison data available.</div>
    </section>
</section>`;

const $ = id => document.getElementById(id);

function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>'"]/g, char => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        "'": '&#39;',
        '"': '&quot;',
    })[char]);
}

function setFeedback(id, message, error = false) {
    const el = $(id);
    if (!el) return;
    el.textContent = message;
    el.classList.toggle('is-error', error);
}

function showSection(section) {
    state.section = section;
    document.querySelectorAll('.algorithm-tab').forEach(tab => {
        const active = tab.dataset.section === section;
        tab.classList.toggle('is-active', active);
        tab.setAttribute('aria-selected', String(active));
    });
    document.querySelectorAll('.algorithm-section').forEach(panel => {
        const active = panel.id === `algorithm-${section}`;
        panel.classList.toggle('is-active', active);
        panel.hidden = !active;
    });
    const [title, description] = sectionCopy[section] || sectionCopy.overview;
    if ($('algorithm-section-title')) $('algorithm-section-title').textContent = title;
    if ($('algorithm-section-description')) $('algorithm-section-description').textContent = description;
    if (section === 'analytics') loadAnalytics();
    if (section === 'overview') loadOverview();
}

function normalizeModels(response) {
    return (response?.models || []).map(model => ({
        ...model,
        environment: 'hospitality',
        loaded: Boolean(model.loaded || model.model_id === response.loaded_model_id),
    }));
}

async function loadOverview() {
    try {
        const overview = await getHospitalityRlOverview();
        state.overview = overview;
        renderOverview(overview);
    } catch (error) {
        if ($('overview-algo-name')) {
            $('overview-algo-name').textContent = 'Backend metadata unavailable';
            $('overview-algo-summary').textContent = error.message;
        }
    }
}

function renderOverview(overview) {
    if (!overview) return;
    const algo = overview.algorithm || {};
    const obs = overview.observation_space || {};
    const act = overview.action_space || {};
    const coord = overview.coordination || {};
    const rewards = overview.reward_components || [];
    const scenarios = overview.scenarios || [];
    const splits = overview.curriculum_splits || {};
    const trainStatus = overview.training_status || {};

    if ($('algorithm-algo-chip')) $('algorithm-algo-chip').textContent = 'PPO · CTDE';
    if ($('algorithm-training-chip')) {
        const stLabel = trainStatus.status ? String(trainStatus.status).toUpperCase() : 'IDLE';
        $('algorithm-training-chip').textContent = `Training: ${stLabel}`;
    }
    if ($('overview-algo-name')) $('overview-algo-name').textContent = algo.name || 'Hospitality PPO';
    if ($('overview-algo-summary')) {
        $('overview-algo-summary').textContent = `${algo.implementation || ''} — ${algo.ctde_note || ''}`;
    }

    if ($('overview-obs-chip')) {
        $('overview-obs-chip').textContent = `Actor ${obs.actor_dim ?? '—'} · Critic ${obs.critic_dim ?? '—'}`;
    }
    if ($('overview-obs-note')) {
        const lim = obs.limits || {};
        $('overview-obs-note').textContent = `dtype=${obs.dtype || 'float32'}, range=[${(obs.range || [0, 1]).join(', ')}], max_agents=${lim.max_agents ?? '—'}, max_requests=${lim.max_requests ?? '—'}, max_stations=${lim.max_stations ?? '—'}`;
    }
    if ($('overview-obs-blocks')) {
        $('overview-obs-blocks').innerHTML = (obs.blocks || []).map(b => `
            <div class="spec-row">
                <div><strong>${escapeHtml(b.name)}</strong><small>${escapeHtml(b.description)}</small></div>
                <span class="algo-chip">${escapeHtml(b.shape)} (${b.dim})</span>
            </div>`).join('');
    }

    if ($('overview-action-chip')) $('overview-action-chip').textContent = act.type || 'Discrete(73)';
    if ($('overview-action-note')) $('overview-action-note').textContent = `${act.encoding || ''} ${act.masking || ''}`;
    if ($('overview-coordination-details')) {
        const hp = algo.default_hyperparameters || {};
        $('overview-coordination-details').innerHTML = `
            <div class="spec-row"><div><strong>Policy role</strong><small>${escapeHtml(coord.policy_responsibility || '')}</small></div><span class="algo-chip">Dispatch</span></div>
            <div class="spec-row"><div><strong>Engine role</strong><small>${escapeHtml(coord.engine_responsibility || '')}</small></div><span class="algo-chip">Execution</span></div>
            <div class="spec-row"><div><strong>Default PPO hyperparameters</strong><small>lr=${hp.learning_rate}, γ=${hp.gamma}, λ=${hp.gae_lambda}, clip=${hp.clip_eps}, epochs=${hp.ppo_epochs}, hidden=${hp.hidden_dim}</small></div><span class="algo-chip">Defaults</span></div>
        `;
    }

    if ($('overview-reward-count')) $('overview-reward-count').textContent = `${rewards.length} weights`;
    if ($('overview-rewards')) {
        $('overview-rewards').innerHTML = rewards.map(r => `
            <div class="spec-row compact">
                <div><strong><code>${escapeHtml(r.key)}</code> (${escapeHtml(r.phase)})</strong><small>${escapeHtml(r.meaning)}</small></div>
                <span class="spec-val">${escapeHtml(r.weight)}</span>
            </div>`).join('');
    }

    if ($('overview-scenario-count')) $('overview-scenario-count').textContent = `${scenarios.length} scenarios`;
    if ($('overview-scenarios')) {
        const splitSummary = `<div class="spec-row compact"><div><strong>Curriculum splits</strong><small>Train: ${(splits.protocol_b_train || []).join(', ')} · Val: ${(splits.protocol_b_val || []).join(', ')} · Test: ${(splits.protocol_b_test || []).join(', ')}</small></div><span class="algo-chip">Protocol B</span></div>`;
        $('overview-scenarios').innerHTML = splitSummary + scenarios.map(s => `
            <div class="spec-row compact">
                <div><strong>${escapeHtml(s.name)}</strong><small>${escapeHtml(s.facility_type)} · ${s.grid_width}×${s.grid_height} · ${s.agent_count} agents, ${s.station_count} stations, ${s.request_count} initial requests</small></div>
                <span class="spec-val"><code>${escapeHtml(s.id)}</code></span>
            </div>`).join('');
    }
}

async function loadScenariosAndModels() {
    try {
        const [scenRes, modelRes] = await Promise.all([
            listHospitalityScenarios().catch(() => ({ scenarios: [] })),
            listHospitalityRLModels(),
        ]);
        state.scenarios = scenRes?.scenarios || [];
        state.models = normalizeModels(modelRes);
        const device = modelRes.device;
        if ($('algorithm-device-chip')) {
            $('algorithm-device-chip').textContent = device ? `Device: ${device}` : 'Device unavailable';
        }
        populateScenarioDropdowns();
        populateModelDropdowns();
        renderOverviewModels();
        renderModelList();
    } catch (error) {
        state.models = [];
        renderOverviewModels(error.message);
        renderModelList(error.message);
    }
}

function populateScenarioDropdowns() {
    const scenarioOptions = state.scenarios || [];

    const trainSelect = $('algorithm-scenario');
    if (trainSelect) {
        const prev = trainSelect.value || 'protocol_b_train';
        const curriculumOpts = [
            ['protocol_b_train', 'Protocol B training (3 restaurant maps)'],
            ['protocol_b_val', 'Protocol B validation (hotel corridor)'],
            ['protocol_b_test', 'Protocol B held-out test (grand hotel)'],
            ['all_maps', 'All 5 predefined scenarios'],
        ];
        trainSelect.innerHTML = [
            ...curriculumOpts.map(([v, l]) => `<option value="${escapeHtml(v)}">${escapeHtml(l)}</option>`),
            ...scenarioOptions.map(s => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.name)} (${escapeHtml(s.id)})</option>`),
        ].join('');
        if ([...trainSelect.options].some(o => o.value === prev)) trainSelect.value = prev;
    }

    const evalSelect = $('evaluation-scenario');
    if (evalSelect) {
        const prev = evalSelect.value;
        evalSelect.innerHTML = [
            '<option value="">All 5 predefined scenarios</option>',
            '<option value="protocol_b_train">Protocol B training split</option>',
            '<option value="protocol_b_val">Protocol B validation split</option>',
            '<option value="protocol_b_test">Protocol B held-out test split</option>',
            ...scenarioOptions.map(s => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.name)} (${escapeHtml(s.id)})</option>`),
        ].join('');
        if ([...evalSelect.options].some(o => o.value === prev)) evalSelect.value = prev;
    }

    const liveSelect = $('live-scenario');
    if (liveSelect) {
        const prev = liveSelect.value || 'bistro_narrow_aisle';
        const fallback = [
            { id: 'bistro_narrow_aisle', name: 'Bistro Narrow Aisle' },
            { id: 'busy_dining_hall', name: 'Busy Dining Hall' },
            { id: 'kitchen_rush_hour', name: 'Kitchen Rush Hour' },
            { id: 'hotel_corridor_crossing', name: 'Hotel Corridor Crossing' },
            { id: 'grand_hotel_atrium', name: 'Grand Hotel Floor' },
        ];
        const items = scenarioOptions.length ? scenarioOptions : fallback;
        liveSelect.innerHTML = items.map(s => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.name)} (${escapeHtml(s.id)})</option>`).join('');
        if ([...liveSelect.options].some(o => o.value === prev)) liveSelect.value = prev;
    }
}

function populateModelDropdowns() {
    const compatible = state.models.filter(m => m.compatible !== false);

    const evalSelect = $('evaluation-model');
    if (evalSelect) {
        const prev = evalSelect.value;
        evalSelect.innerHTML = compatible.length
            ? compatible.map(m => `<option value="${escapeHtml(m.model_id)}">${escapeHtml(m.model_name || m.model_id)} (${escapeHtml(m.model_id)})</option>`).join('')
            : '<option value="">No compatible Hospitality checkpoints</option>';
        if (prev && compatible.some(m => m.model_id === prev)) evalSelect.value = prev;
    }

    const liveSelect = $('live-model');
    if (liveSelect) {
        const prev = liveSelect.value;
        const loaded = compatible.find(m => m.loaded) || compatible[0];
        liveSelect.innerHTML = compatible.length
            ? compatible.map(m => `<option value="${escapeHtml(m.model_id)}">${escapeHtml(m.model_name || m.model_id)} (${escapeHtml(m.model_id)} · ep ${m.episode ?? 0})</option>`).join('')
            : '<option value="">No compatible Hospitality checkpoints</option>';
        if (prev && compatible.some(m => m.model_id === prev)) liveSelect.value = prev;
        else if (loaded) liveSelect.value = loaded.model_id;
    }

    const analyticsSelect = $('analytics-source');
    if (analyticsSelect) {
        const prev = analyticsSelect.value;
        analyticsSelect.innerHTML = [
            '<option value="">Auto (Active run or loaded/latest checkpoint)</option>',
            '<option value="__active__">Active / Latest Training Run</option>',
            ...compatible.map(m => `<option value="${escapeHtml(m.model_id)}">Checkpoint: ${escapeHtml(m.model_id)} (ep ${m.episode ?? 0})</option>`),
        ].join('');
        if ([...analyticsSelect.options].some(o => o.value === prev)) analyticsSelect.value = prev;
    }
}

function modelCard(model) {
    const status = model.loaded ? 'Loaded' : (model.compatible === false ? 'Incompatible' : 'Available');
    const episode = model.episode ?? model.total_episodes ?? 0;
    const isProtected = model.model_id === 'hospitality_ppo';
    return `
    <article class="model-card">
        <span class="eyebrow">Hospitality${isProtected ? ' · Baseline' : ''}</span>
        <h4>${escapeHtml(model.model_name || model.model_id)}</h4>
        <p>${escapeHtml(model.scenario_name || 'Scenario metadata unavailable')} · episode ${episode}</p>
        <strong>${status} · ${model.total_timesteps ? `${Number(model.total_timesteps).toLocaleString()} timesteps` : 'checkpoint metadata available'}</strong>
    </article>`;
}

function renderOverviewModels(error = '') {
    const target = $('overview-models');
    if (!target) return;
    if (error) {
        target.innerHTML = `<div class="empty-state-card">Model metadata unavailable: ${escapeHtml(error)}</div>`;
        return;
    }
    target.innerHTML = state.models.length
        ? state.models.map(modelCard).join('')
        : '<div class="empty-state-card">No trained checkpoints available yet. Start a supported PPO run to create one.</div>';
}

function renderModelList(error = '') {
    const target = $('algorithm-model-list');
    if (!target) return;
    if (error) {
        target.innerHTML = `<div class="empty-state-card">Unable to load models: ${escapeHtml(error)}</div>`;
        return;
    }
    if (!state.models.length) {
        target.innerHTML = '<div class="empty-state-card">No saved Hospitality checkpoints found.</div>';
        return;
    }
    target.innerHTML = state.models.map(model => {
        const isBaseline = model.model_id === 'hospitality_ppo';
        const compatTag = model.compatible === false ? 'incompatible' : (model.loaded ? 'loaded' : 'compatible');
        return `
        <div class="model-list-item">
            <div>
                <h4>${escapeHtml(model.model_name || model.model_id)} ${isBaseline ? '<span class="algo-chip">Baseline</span>' : ''}</h4>
                <p>ID: <code>${escapeHtml(model.model_id)}</code> · ${escapeHtml(model.scenario_name || '—')} · ep ${model.episode ?? 0} · ${compatTag}</p>
            </div>
            <div class="model-list-actions">
                <button class="btn-action" data-model-load="${escapeHtml(model.model_id)}" ${model.compatible === false ? 'disabled' : ''}>${model.loaded ? 'Reload' : 'Load'}</button>
                <button class="btn-action" data-model-delete="${escapeHtml(model.model_id)}" ${isBaseline ? 'disabled title="Baseline hospitality_ppo checkpoint is protected"' : ''}>Delete</button>
            </div>
        </div>`;
    }).join('');
}

function validateAndBuildTrainingPayload() {
    const modelName = ($('algorithm-model-name')?.value || '').trim();
    if (!modelName || !/[a-zA-Z0-9]/.test(modelName)) {
        throw new Error('Checkpoint name must contain at least one letter or digit.');
    }
    if (modelName === 'hospitality_ppo') {
        throw new Error("Name 'hospitality_ppo' is protected to preserve the baseline checkpoint. Choose a new checkpoint name.");
    }
    const scenarioName = $('algorithm-scenario')?.value;
    if (!scenarioName) throw new Error('Select a Hospitality training scenario.');

    const totalEpisodes = Number($('algorithm-episodes')?.value);
    const maxSteps = Number($('algorithm-max-steps')?.value);
    const lr = Number($('algorithm-learning-rate')?.value);
    const gamma = Number($('algorithm-gamma')?.value);
    const gaeLambda = Number($('algorithm-gae-lambda')?.value);
    const clipEps = Number($('algorithm-clip-eps')?.value);
    const ppoEpochs = Number($('algorithm-ppo-epochs')?.value);
    const minibatchSize = Number($('algorithm-batch-size')?.value);
    const rolloutMin = Number($('algorithm-rollout-min')?.value);
    const entropyCoef = Number($('algorithm-entropy-coef')?.value);
    const hiddenDim = Number($('algorithm-hidden-size')?.value);
    const seed = Number($('algorithm-seed')?.value);

    if (!Number.isInteger(totalEpisodes) || totalEpisodes < 5 || totalEpisodes > 5000) {
        throw new Error('Episodes must be an integer between 5 and 5000.');
    }
    if (!Number.isInteger(maxSteps) || maxSteps < 10 || maxSteps > 500) {
        throw new Error('Max steps / episode must be an integer between 10 and 500.');
    }
    if (!Number.isFinite(lr) || lr <= 0 || lr > 0.1) {
        throw new Error('Learning rate must be in (0, 0.1].');
    }
    if (!Number.isFinite(gamma) || gamma <= 0 || gamma > 1) {
        throw new Error('Discount factor γ must be in (0, 1].');
    }
    if (!Number.isFinite(gaeLambda) || gaeLambda < 0 || gaeLambda > 1) {
        throw new Error('GAE λ must be in [0, 1].');
    }
    if (!Number.isFinite(clipEps) || clipEps <= 0 || clipEps >= 1) {
        throw new Error('PPO clip ε must be in (0, 1).');
    }
    if (!Number.isInteger(ppoEpochs) || ppoEpochs < 1 || ppoEpochs > 20) {
        throw new Error('PPO epochs must be between 1 and 20.');
    }
    if (!Number.isInteger(minibatchSize) || minibatchSize < 16 || minibatchSize > 2048) {
        throw new Error('Minibatch size must be between 16 and 2048.');
    }
    if (!Number.isInteger(rolloutMin) || rolloutMin < 32 || rolloutMin > 16384) {
        throw new Error('Rollout min transitions must be between 32 and 16384.');
    }
    if (!Number.isFinite(entropyCoef) || entropyCoef < 0 || entropyCoef > 1) {
        throw new Error('Entropy coef must be in [0, 1].');
    }
    if (!Number.isInteger(hiddenDim) || hiddenDim < 32 || hiddenDim > 512) {
        throw new Error('Hidden layer size must be between 32 and 512.');
    }
    if (!Number.isInteger(seed) || seed < 0) {
        throw new Error('Seed must be a non-negative integer.');
    }

    return {
        model_name: modelName,
        scenario_name: scenarioName,
        total_episodes: totalEpisodes,
        max_steps_per_episode: maxSteps,
        rollout_min_transitions: rolloutMin,
        learning_rate: lr,
        gamma,
        gae_lambda: gaeLambda,
        clip_eps: clipEps,
        ppo_epochs: ppoEpochs,
        minibatch_size: minibatchSize,
        entropy_coef: entropyCoef,
        hidden_dim: hiddenDim,
        lr_schedule: $('algorithm-lr-schedule')?.value || 'linear',
        device: $('algorithm-device')?.value || 'auto',
        seed,
        dynamic_requests: Boolean($('algorithm-dynamic-requests')?.checked),
        randomize_demand: Boolean($('algorithm-randomize-demand')?.checked),
        allow_overwrite: false,
    };
}

function renderTrainingStatus(status = {}) {
    const prevStatus = state.training?.status;
    state.training = status;
    const total = Number(status.total_episodes || 0);
    const current = Number(status.current_episode || 0);
    const pct = Number(status.progress_pct || 0);
    const latest = status.latest_episode || {};
    const statusText = status.status ? String(status.status).toUpperCase() : 'IDLE';

    if ($('algorithm-training-chip')) $('algorithm-training-chip').textContent = `Training: ${statusText}`;
    if ($('algorithm-training-status')) $('algorithm-training-status').textContent = statusText;
    if ($('algorithm-training-percent')) $('algorithm-training-percent').textContent = `${pct.toFixed(1)}%`;
    if ($('algorithm-training-progress')) $('algorithm-training-progress').style.width = `${Math.max(0, Math.min(100, pct))}%`;
    if ($('algorithm-current-episode')) $('algorithm-current-episode').textContent = `${current} / ${total}`;
    if ($('algorithm-total-timesteps')) $('algorithm-total-timesteps').textContent = Number(status.total_timesteps || 0).toLocaleString();
    if ($('algorithm-elapsed')) $('algorithm-elapsed').textContent = status.elapsed_sec ? `${Number(status.elapsed_sec).toFixed(1)}s` : '—';
    if ($('algorithm-best-episode')) $('algorithm-best-episode').textContent = status.best_episode || '—';
    if ($('algorithm-latest-reward')) {
        $('algorithm-latest-reward').textContent = latest.episode_reward != null ? Number(latest.episode_reward).toFixed(3) : '—';
    }
    if ($('algorithm-latest-completion')) {
        $('algorithm-latest-completion').textContent = latest.completion_rate != null ? `${latest.completion_rate}%` : '—';
    }
    if ($('algorithm-latest-losses')) {
        $('algorithm-latest-losses').textContent = (latest.policy_loss != null && latest.value_loss != null)
            ? `${Number(latest.policy_loss).toFixed(4)} / ${Number(latest.value_loss).toFixed(2)}`
            : '—';
    }
    if ($('algorithm-latest-entropy')) {
        $('algorithm-latest-entropy').textContent = latest.entropy != null ? Number(latest.entropy).toFixed(4) : '—';
    }
    if ($('algorithm-training-note')) {
        $('algorithm-training-note').textContent = status.error
            || (status.status === 'idle'
                ? 'No training job is running. Start a run to stream real backend status.'
                : `Model '${status.model_id || '—'}' · Scenario '${status.scenario_name || '—'}' · Device ${status.device || '—'}.`);
    }

    const recentEl = $('training-recent-episodes');
    if (recentEl) {
        const hist = (status.history || []).slice(-6).reverse();
        recentEl.innerHTML = hist.length
            ? `<div class="spec-list">${hist.map(ep => `
                <div class="spec-row compact">
                    <div><strong>Ep ${ep.episode} · ${escapeHtml(ep.scenario)}</strong><small>len=${ep.episode_length} · comp=${ep.completion_rate}% · dl=${ep.deadlocks}</small></div>
                    <span class="spec-val">${Number(ep.episode_reward).toFixed(2)}</span>
                </div>`).join('')}</div>`
            : '';
    }

    const isRunning = status.status === 'running';
    $('algorithm-start-training')?.toggleAttribute('disabled', isRunning);
    $('algorithm-stop-training')?.toggleAttribute('disabled', !isRunning);

    if (isRunning) {
        startStatusPolling();
    } else {
        if (state.pollTimer) {
            clearTimeout(state.pollTimer);
            state.pollTimer = null;
        }
        if (prevStatus === 'running' && ['completed', 'stopped'].includes(status.status)) {
            loadScenariosAndModels();
            if (state.section === 'analytics') loadAnalytics();
        }
    }
}

function startStatusPolling() {
    if (state.pollTimer) return;
    const poll = async () => {
        state.pollTimer = null;
        try {
            const st = await getHospitalityRlTrainingStatus();
            renderTrainingStatus(st);
        } catch (error) {
            setFeedback('algorithm-training-feedback', error.message, true);
        }
        if (state.training?.status === 'running') {
            state.pollTimer = setTimeout(poll, 800);
        }
    };
    state.pollTimer = setTimeout(poll, 250);
}

async function handleTraining(event) {
    event.preventDefault();
    try {
        const payload = validateAndBuildTrainingPayload();
        setFeedback('algorithm-training-feedback', 'Starting Hospitality PPO training on backend…');
        const response = await startHospitalityRlTraining(payload);
        renderTrainingStatus(response);
        setFeedback('algorithm-training-feedback', `Training started for '${payload.model_name}'. Streaming live progress…`);
        startStatusPolling();
    } catch (error) {
        setFeedback('algorithm-training-feedback', `Training unavailable: ${error.message}`, true);
    }
}

async function handleStopTraining() {
    try {
        setFeedback('algorithm-training-feedback', 'Requesting safe training stop…');
        const st = await stopHospitalityRlTraining();
        renderTrainingStatus(st);
        await loadScenariosAndModels();
        if (st.status === 'running') {
            setFeedback('algorithm-training-feedback', 'Safe stop requested; the current episode is still finishing. Progress will continue polling until the checkpoint is saved.');
        } else if (st.status === 'failed') {
            setFeedback('algorithm-training-feedback', `Training failed while stopping: ${st.error || 'unknown backend error'}.`, true);
        } else {
            setFeedback('algorithm-training-feedback', `Training ${st.status}. Checkpoint saved safely as '${st.model_id || '—'}'.`);
        }
    } catch (error) {
        setFeedback('algorithm-training-feedback', error.message, true);
    }
}

async function handleSaveTrainingCheckpoint() {
    const targetName = ($('training-save-name')?.value || '').trim();
    const sourceId = state.training?.model_id || state.models.find(m => m.loaded)?.model_id;
    if (!targetName || !sourceId) {
        setFeedback('algorithm-training-feedback', 'Enter a checkpoint name and run or load a trained model first.', true);
        return;
    }
    try {
        const res = await saveHospitalityRlModel(targetName, sourceId);
        $('training-save-name').value = '';
        setFeedback('algorithm-training-feedback', `Saved resulting checkpoint as '${res.model?.model_id || targetName}'.`);
        await loadScenariosAndModels();
    } catch (error) {
        setFeedback('algorithm-training-feedback', `Save failed: ${error.message}`, true);
    }
}

// --- Live Learning (real backend PPO transitions) ---

function stopLivePlaybackTimer() {
    state.live.playing = false;
    if (state.live.timer) {
        clearTimeout(state.live.timer);
        state.live.timer = null;
    }
}

function selectedLiveConfig() {
    return {
        scenario_name: $('live-scenario')?.value || 'bistro_narrow_aisle',
        model_id: $('live-model')?.value || null,
        max_steps: Number($('live-max-steps')?.value || 120),
        seed: Number($('live-seed')?.value || 0),
        deterministic: Boolean($('live-deterministic')?.checked),
    };
}

function liveSpeedMs() {
    const spd = Number($('live-speed')?.value || 2);
    return SPEED_DELAY_MS[spd] || 300;
}

async function ensureLiveSession({ forceNew = false } = {}) {
    const cfg = selectedLiveConfig();
    if (!cfg.model_id) {
        throw new Error('Select a compatible Hospitality PPO checkpoint first.');
    }
    const cur = state.live.snapshot;
    const configChanged = cur && (
        cur.scenario_name !== cfg.scenario_name
        || cur.model_id !== cfg.model_id
        || Number(cur.max_steps) !== cfg.max_steps
        || Boolean(cur.deterministic) !== cfg.deterministic
    );
    if (state.live.sessionId && (forceNew || configChanged)) {
        const oldId = state.live.sessionId;
        state.live.sessionId = null;
        await deleteHospitalityLiveSession(oldId).catch(() => {});
    }
    if (!state.live.sessionId) {
        const snapshot = await createHospitalityLiveSession(cfg);
        state.live.sessionId = snapshot.session_id;
        state.live.snapshot = snapshot;
        renderLiveSnapshot(snapshot);
    }
    return state.live.sessionId;
}

async function liveStepLoop() {
    if (!state.live.playing || !state.live.sessionId) return;
    if (state.live.inFlight) {
        state.live.timer = setTimeout(liveStepLoop, 50);
        return;
    }
    try {
        state.live.inFlight = true;
        const snapshot = await stepHospitalityLiveSession(state.live.sessionId, { allow_when_paused: false });
        state.live.snapshot = snapshot;
        renderLiveSnapshot(snapshot);
        if (['completed', 'max_steps_reached', 'deadlocked', 'paused'].includes(snapshot.status)) {
            stopLivePlaybackTimer();
            updateLiveButtons(snapshot);
            return;
        }
    } catch (error) {
        stopLivePlaybackTimer();
        setFeedback('live-feedback', `Live step error: ${error.message}`, true);
        updateLiveButtons(state.live.snapshot);
        return;
    } finally {
        state.live.inFlight = false;
    }
    if (state.live.playing) {
        state.live.timer = setTimeout(liveStepLoop, liveSpeedMs());
    }
}

async function handleLivePlay() {
    try {
        stopLivePlaybackTimer();
        setFeedback('live-feedback', 'Initializing live Hospitality PPO session…');
        const sid = await ensureLiveSession();
        if (state.live.snapshot?.status === 'paused') {
            state.live.snapshot = await resumeHospitalityLiveSession(sid);
        } else if (['completed', 'max_steps_reached', 'deadlocked'].includes(state.live.snapshot?.status)) {
            state.live.snapshot = await resetHospitalityLiveSession(sid, { seed: Number($('live-seed')?.value || 0) });
        }
        state.live.playing = true;
        renderLiveSnapshot(state.live.snapshot);
        setFeedback('live-feedback', `Playing real PPO transitions on '${state.live.snapshot.active_scenario}' using '${state.live.snapshot.model_id}'.`);
        state.live.timer = setTimeout(liveStepLoop, 30);
    } catch (error) {
        stopLivePlaybackTimer();
        setFeedback('live-feedback', `Unable to start live session: ${error.message}`, true);
    }
}

async function handleLiveStep() {
    try {
        stopLivePlaybackTimer();
        const sid = await ensureLiveSession();
        const wasPaused = state.live.snapshot?.status === 'paused';
        const snapshot = await stepHospitalityLiveSession(sid, {
            allow_when_paused: wasPaused,
            keep_paused: wasPaused,
        });
        state.live.snapshot = snapshot;
        renderLiveSnapshot(snapshot);
        setFeedback('live-feedback', `Executed real PPO step #${snapshot.decision_step} (sim step ${snapshot.current_step}).`);
    } catch (error) {
        setFeedback('live-feedback', `Step failed: ${error.message}`, true);
    }
}

async function handleLivePause() {
    stopLivePlaybackTimer();
    if (!state.live.sessionId) return;
    try {
        const snapshot = await pauseHospitalityLiveSession(state.live.sessionId);
        state.live.snapshot = snapshot;
        renderLiveSnapshot(snapshot);
        setFeedback('live-feedback', `Session paused at simulation step ${snapshot.current_step}.`);
    } catch (error) {
        setFeedback('live-feedback', `Pause failed: ${error.message}`, true);
    }
}

async function handleLiveResume() {
    if (!state.live.sessionId) return;
    try {
        const snapshot = await resumeHospitalityLiveSession(state.live.sessionId);
        state.live.snapshot = snapshot;
        state.live.playing = true;
        renderLiveSnapshot(snapshot);
        setFeedback('live-feedback', 'Session resumed.');
        state.live.timer = setTimeout(liveStepLoop, 30);
    } catch (error) {
        setFeedback('live-feedback', `Resume failed: ${error.message}`, true);
    }
}

async function handleLiveReset() {
    stopLivePlaybackTimer();
    try {
        const cfg = selectedLiveConfig();
        if (!state.live.sessionId) {
            await ensureLiveSession();
            return;
        }
        const snapshot = await resetHospitalityLiveSession(state.live.sessionId, cfg);
        state.live.snapshot = snapshot;
        renderLiveSnapshot(snapshot);
        setFeedback('live-feedback', `Episode ${snapshot.episode_number} reset on '${snapshot.active_scenario}'.`);
    } catch (error) {
        setFeedback('live-feedback', `Reset failed: ${error.message}`, true);
    }
}

async function handleLiveInit() {
    stopLivePlaybackTimer();
    try {
        await ensureLiveSession({ forceNew: true });
        setFeedback('live-feedback', `Initialized isolated live session '${state.live.sessionId.slice(0, 8)}'.`);
    } catch (error) {
        setFeedback('live-feedback', `Session init failed: ${error.message}`, true);
    }
}

function updateLiveButtons(snapshot) {
    const st = snapshot?.status || 'none';
    const hasSession = Boolean(state.live.sessionId);
    const isTerminal = ['completed', 'max_steps_reached', 'deadlocked'].includes(st);
    const isPaused = st === 'paused';
    const isPlaying = state.live.playing;

    if ($('live-play')) $('live-play').disabled = isPlaying;
    if ($('live-step')) $('live-step').disabled = isTerminal;
    if ($('live-pause')) $('live-pause').disabled = !hasSession || (!isPlaying && st !== 'running');
    if ($('live-resume')) $('live-resume').disabled = !hasSession || !isPaused;
    if ($('live-reset')) $('live-reset').disabled = !hasSession;
}

function renderLiveGridFromState(simState) {
    const grid = $('live-grid');
    if (!grid) return;

    const cols = Number(simState?.grid_width || 9);
    const rows = Number(simState?.grid_height || 9);
    grid.style.gridTemplateColumns = `repeat(${cols}, minmax(18px, 1fr))`;
    grid.style.gridTemplateRows = `repeat(${rows}, minmax(0, 1fr))`;
    grid.style.aspectRatio = `${cols} / ${rows}`;

    const obstacleMap = new Map((simState?.obstacles || []).map(o => [`${o.x},${o.y}`, o]));
    const bayMap = new Map((simState?.passing_bays || []).map(b => [`${b.x},${b.y}`, b]));
    const stationMap = new Map((simState?.stations || []).map(s => [`${s.x},${s.y}`, s]));
    const targetMap = new Map((simState?.targets || []).map(t => [`${t.x},${t.y}`, t]));
    const agentMap = new Map((simState?.agents || []).map(a => [`${a.x},${a.y}`, a]));

    const cells = [];
    for (let y = 0; y < rows; y += 1) {
        for (let x = 0; x < cols; x += 1) {
            const key = `${x},${y}`;
            const cell = document.createElement('span');
            cell.className = 'live-cell';
            cell.dataset.coord = key;

            const obs = obstacleMap.get(key);
            const bay = bayMap.get(key);
            const station = stationMap.get(key);
            const target = targetMap.get(key);
            const agent = agentMap.get(key);

            const tooltipParts = [`(${x}, ${y})`];
            if (obs) {
                cell.classList.add('obstacle');
                tooltipParts.push(obs.label || obs.kind || 'obstacle');
            }
            if (bay) {
                cell.classList.add('passing-bay');
                tooltipParts.push(`Passing bay ${bay.label || ''}`.trim());
                if (!agent && !station && !target) cell.textContent = 'B';
            }
            if (target) {
                cell.classList.add('target');
                tooltipParts.push(`${target.id} (${target.label})`);
                if (!agent) cell.textContent = target.id;
            }
            if (station) {
                cell.classList.add('station');
                const activeCount = (station.active_agent_ids || []).length;
                if (activeCount >= station.capacity) cell.classList.add('station-busy');
                tooltipParts.push(`${station.name} [${activeCount}/${station.capacity}]`);
                if (!agent) cell.textContent = station.code;
            }
            if (agent) {
                cell.classList.add('agent', `agent-${agent.status || 'idle'}`);
                cell.textContent = agent.id;
                tooltipParts.push(`${agent.id} (${agent.role}) · ${agent.phase}/${agent.status}`);
            }
            cell.title = tooltipParts.join(' · ');
            cells.push(cell);
        }
    }
    grid.replaceChildren(...cells);
}

function renderLiveSnapshot(snapshot) {
    if (!snapshot) {
        renderLiveGridFromState(null);
        updateLiveButtons(null);
        return;
    }

    const simState = snapshot.state || {};
    const metrics = simState.metrics || {};
    const act = snapshot.selected_action;
    const dl = snapshot.deadlock_info || {};
    const stUtil = snapshot.station_utilization || {};
    const obsSum = snapshot.observation_summary || {};

    if ($('live-session-chip')) $('live-session-chip').textContent = `Session ${snapshot.session_id.slice(0, 8)}`;
    if ($('live-banner-text')) {
        $('live-banner-text').textContent = `Model '${snapshot.model_id}' · Scenario '${snapshot.active_scenario}' · Status: ${String(snapshot.status).toUpperCase()}`;
    }
    if ($('live-grid-title')) $('live-grid-title').textContent = simState.map_name || snapshot.active_scenario;
    if ($('live-grid-dims')) $('live-grid-dims').textContent = `${simState.grid_width || 0}×${simState.grid_height || 0} · ${snapshot.feasible_pairs ?? 0} feasible`;

    renderLiveGridFromState(simState);

    if ($('live-episode')) $('live-episode').textContent = `Ep ${snapshot.episode_number}`;
    if ($('live-step-count')) $('live-step-count').textContent = `${snapshot.current_step} / ${snapshot.max_steps} (dec ${snapshot.decision_step})`;
    if ($('live-state')) $('live-state').textContent = simState.narration || String(snapshot.status || 'ready').toUpperCase();
    if ($('live-requests-completed')) {
        $('live-requests-completed').textContent = `${metrics.requests_completed ?? 0} / ${metrics.total_requests ?? 0} (${metrics.completion_rate ?? 0}%)`;
    }
    if ($('live-action')) {
        if (act) {
            const probPct = act.probability != null ? ` · p=${(act.probability * 100).toFixed(1)}%` : '';
            const valStr = act.value_estimate != null ? ` · V=${Number(act.value_estimate).toFixed(2)}` : '';
            $('live-action').textContent = `${act.label}${probPct}${valStr}`;
        } else {
            $('live-action').textContent = 'Awaiting first PPO step';
        }
    }
    if ($('live-reward')) {
        $('live-reward').textContent = snapshot.reward != null ? Number(snapshot.reward).toFixed(4) : '—';
    }
    if ($('live-episode-reward')) {
        $('live-episode-reward').textContent = snapshot.cumulative_reward != null ? Number(snapshot.cumulative_reward).toFixed(4) : '0.0000';
    }
    if ($('live-completion')) {
        const compLabel = snapshot.terminated
            ? (snapshot.status === 'completed' ? 'Completed (100%)' : `Terminated (${snapshot.status})`)
            : snapshot.truncated
                ? 'Truncated (max steps)'
                : `Running (${metrics.completion_rate ?? 0}%)`;
        $('live-completion').textContent = compLabel;
    }

    const agentsEl = $('live-agents-list');
    if (agentsEl) {
        agentsEl.innerHTML = (simState.agents || []).map(a => `
            <div class="spec-row compact">
                <div><strong>${escapeHtml(a.id)} (${escapeHtml(a.role)})</strong><small>pos=(${a.x}, ${a.y}) · phase=${escapeHtml(a.phase)} · req=${escapeHtml(a.assigned_request_id || 'none')}</small></div>
                <span class="algo-chip">${escapeHtml(a.status)}</span>
            </div>`).join('');
    }

    const stEl = $('live-station-utilization');
    if (stEl) {
        const stations = stUtil.stations || [];
        stEl.innerHTML = stations.length
            ? stations.map(s => `
                <div class="spec-row compact">
                    <div><strong>[${escapeHtml(s.code)}] ${escapeHtml(s.name)}</strong><small>active ${s.active_count}/${s.capacity} · queued ${s.queued_count} · served ${s.total_served}</small></div>
                    <span class="spec-val">${s.cumulative_utilization_pct}% avg</span>
                </div>`).join('')
            : '<div class="empty-state-card">No stations in scenario.</div>';
    }

    const rewCompEl = $('live-reward-components');
    if (rewCompEl) {
        const entries = Object.entries(snapshot.reward_components || {});
        rewCompEl.innerHTML = entries.length
            ? entries.map(([k, v]) => `<span class="algo-chip">${escapeHtml(k)}: ${Number(v).toFixed(3)}</span>`).join('')
            : '<span class="muted-note">No reward components recorded yet.</span>';
    }

    const dlEl = $('live-deadlock-info');
    if (dlEl) {
        const cycleStr = (dl.deadlock_cycle_ids || []).length ? dl.deadlock_cycle_ids.join(', ') : 'None';
        const yieldStr = dl.yield_action ? `${dl.yield_action.agent_id} (${dl.yield_action.from_pos.x},${dl.yield_action.from_pos.y})→(${dl.yield_action.to_pos.x},${dl.yield_action.to_pos.y})` : 'None';
        dlEl.innerHTML = `
            <div class="spec-row compact"><div><strong>Incidents / Recoveries</strong><small>Active cycle: ${escapeHtml(cycleStr)} · Last yield: ${escapeHtml(yieldStr)}</small></div><span class="spec-val">${dl.deadlock_incidents ?? 0} / ${dl.successful_recoveries ?? 0}</span></div>
        `;
    }

    const obsEl = $('live-observation-summary');
    if (obsEl) {
        const gf = obsSum.global_features || {};
        obsEl.innerHTML = `
            <div class="spec-row compact"><div><strong>Actor tensor (${obsSum.actor_dim ?? 810}-dim)</strong><small>min=${obsSum.min ?? 0} · max=${obsSum.max ?? 0} · mean=${obsSum.mean ?? 0} · nonzero=${obsSum.nonzero_count ?? 0}</small></div><span class="algo-chip">float32</span></div>
            <div class="spec-row compact"><div><strong>Global state features</strong><small>idle=${gf.idle_agent_ratio ?? 0} · wait=${gf.waiting_agent_ratio ?? 0} · cong=${gf.proximity_congestion ?? 0} · pending=${gf.released_pending_norm ?? 0}</small></div></div>
        `;
    }

    updateLiveButtons(snapshot);
}

// --- Learning Analytics ---

function chartSeries(history, key) {
    return history
        .map(record => (record[key] === null || record[key] === undefined ? NaN : Number(record[key])))
        .filter(value => Number.isFinite(value));
}

function renderChart(title, key, history, emptyReason = 'No training data available') {
    const values = chartSeries(history, key);
    if (!values.length) {
        return `<article class="chart-card"><h4>${escapeHtml(title)}</h4><p>Metric: <code>${escapeHtml(key)}</code></p><div class="chart-empty">${escapeHtml(emptyReason)}</div></article>`;
    }
    const min = Math.min(...values);
    const max = Math.max(...values);
    const span = max - min || 1;
    const points = values.map((value, index) => `${(index / Math.max(values.length - 1, 1)) * 100},${98 - ((value - min) / span) * 90}`).join(' ');
    return `
    <article class="chart-card">
        <h4>${escapeHtml(title)}</h4>
        <p>${values.length} real episode records · min ${min.toFixed(3)} · max ${max.toFixed(3)}</p>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label="${escapeHtml(title)} chart">
            <line class="chart-grid-line" x1="0" y1="10" x2="100" y2="10"/>
            <line class="chart-grid-line" x1="0" y1="54" x2="100" y2="54"/>
            <line class="chart-grid-line" x1="0" y1="98" x2="100" y2="98"/>
            <polyline class="chart-line" points="${points}" vector-effect="non-scaling-stroke"/>
        </svg>
    </article>`;
}

async function loadAnalytics() {
    try {
        const modelId = $('analytics-source')?.value || null;
        const windowSize = Number($('analytics-window')?.value || 10);
        const analytics = await getHospitalityRlAnalytics(modelId, windowSize);
        state.analytics = analytics;
        renderAnalytics(analytics);
    } catch (error) {
        renderAnalytics({ history: [], summary: null, unavailable_metrics: [{ metric: 'analytics', reason: error.message }] });
    }
}

function renderAnalytics(analytics = state.analytics) {
    const data = analytics || { history: [], summary: null, unavailable_metrics: [], metric_notes: {} };
    const history = data.history || [];
    const sum = data.summary;

    const summaryValues = sum
        ? [
            `${sum.recorded_episodes} / ${sum.total_episodes}`,
            sum.current_episode ?? '—',
            sum.best_reward != null ? Number(sum.best_reward).toFixed(2) : '—',
            sum.average_reward != null ? Number(sum.average_reward).toFixed(2) : '—',
            sum.avg_completion_rate != null ? `${sum.avg_completion_rate}% (${sum.full_completion_rate ?? 0}% full)` : '—',
            sum.training_duration_sec != null ? `${Number(sum.training_duration_sec).toFixed(1)}s` : '—',
        ]
        : ['—', '—', '—', '—', '—', '—'];

    $('analytics-summary')?.querySelectorAll('strong').forEach((el, index) => {
        el.textContent = summaryValues[index];
    });

    const chartDefinitions = [
        ['Episode reward', 'episode_reward'],
        [`Moving average reward (${data.moving_average_window || 10}-ep)`, 'moving_average_reward'],
        ['Policy loss', 'policy_loss'],
        ['Value loss', 'value_loss'],
        ['Entropy', 'entropy'],
        ['Episode length (sim steps)', 'episode_length'],
        ['Completion rate (%)', 'completion_rate'],
    ];

    if ($('algorithm-charts')) {
        $('algorithm-charts').innerHTML = chartDefinitions
            .map(([title, key]) => renderChart(title, key, history, 'No recorded training data available for this selection.'))
            .join('');
    }

    const notesEl = $('analytics-notes');
    if (notesEl) {
        const sourceLine = data.source && data.source !== 'none'
            ? `Source: <strong>${escapeHtml(data.source)}</strong> (${escapeHtml(data.model_id || '—')}, scenario <code>${escapeHtml(data.scenario_name || '—')}</code>).`
            : 'No persisted training history found for the selected source.';
        const unavailable = (data.unavailable_metrics || [])
            .map(u => `<li><code>${escapeHtml(u.metric)}</code>: ${escapeHtml(u.reason)}</li>`)
            .join('');
        const notes = Object.entries(data.metric_notes || {})
            .map(([k, v]) => `<li><code>${escapeHtml(k)}</code>: ${escapeHtml(v)}</li>`)
            .join('');
        notesEl.innerHTML = `
            <p class="panel-copy">${sourceLine}</p>
            <ul class="analytics-note-list">${notes}${unavailable}</ul>
        `;
    }
}

// --- Models, Evaluation & Benchmark ---

async function handleModelAction(event) {
    const button = event.target.closest('button[data-model-load], button[data-model-delete]');
    if (!button) return;
    const modelId = button.dataset.modelLoad || button.dataset.modelDelete;
    try {
        if (button.dataset.modelLoad) {
            await loadHospitalityRlModel(modelId);
            setFeedback('algorithm-model-feedback', `Loaded Hospitality checkpoint '${modelId}'.`);
        } else if (window.confirm(`Delete Hospitality checkpoint '${modelId}'? This cannot be undone.`)) {
            await deleteHospitalityRlModel(modelId);
            setFeedback('algorithm-model-feedback', `Deleted Hospitality checkpoint '${modelId}'.`);
        }
        await loadScenariosAndModels();
    } catch (error) {
        setFeedback('algorithm-model-feedback', error.message, true);
    }
}

async function handleSaveModel() {
    const name = ($('algorithm-save-name')?.value || '').trim();
    const model = state.models.find(item => item.loaded) || state.models[0];
    if (!name || !model) {
        setFeedback('algorithm-model-feedback', 'Enter a new checkpoint name and ensure a Hospitality model exists.', true);
        return;
    }
    try {
        await saveHospitalityRlModel(name, model.model_id);
        setFeedback('algorithm-model-feedback', `Saved checkpoint '${name}' from '${model.model_id}'.`);
        $('algorithm-save-name').value = '';
        await loadScenariosAndModels();
    } catch (error) {
        setFeedback('algorithm-model-feedback', `Save unavailable: ${error.message}`, true);
    }
}

async function handleEvaluation(event) {
    event.preventDefault();
    const modelId = $('evaluation-model')?.value || null;
    if (!modelId) {
        setFeedback('algorithm-model-feedback', 'Select a compatible Hospitality checkpoint before evaluating.', true);
        return;
    }
    const scenario = $('evaluation-scenario')?.value;
    try {
        setFeedback('algorithm-model-feedback', `Evaluating '${modelId}'…`);
        const params = {
            model_id: modelId,
            episodes_per_scenario: Number($('evaluation-episodes')?.value || 1),
            max_steps: Number($('evaluation-steps')?.value || 120),
            seed: Number($('evaluation-seed')?.value || 1000),
            dynamic_requests: Boolean($('evaluation-dynamic')?.checked),
        };
        if (scenario) params.scenarios = [scenario];
        const result = await evaluateHospitalityRlPolicy(params);
        renderEvaluation(result);
        setFeedback('algorithm-model-feedback', `Evaluation completed for '${result.model_id}'.`);
    } catch (error) {
        setFeedback('algorithm-model-feedback', `Evaluation unavailable: ${error.message}`, true);
    }
}

function renderEvaluation(result) {
    const overall = result?.overall || {};
    const entries = [
        ['Completion rate', overall.avg_completion_rate != null ? `${overall.avg_completion_rate}%` : '—'],
        ['Average reward', overall.avg_reward],
        ['Average makespan', overall.avg_makespan],
        ['Average service time', overall.avg_service_time],
        ['Deadlocks detected', overall.avg_deadlocks],
        ['Resource waits', overall.avg_resource_waits],
        ['Agent utilization', overall.avg_utilization != null ? `${overall.avg_utilization}%` : '—'],
        ['Fairness score', overall.avg_fairness],
    ];
    if ($('evaluation-results')) {
        $('evaluation-results').innerHTML = entries
            .map(([label, value]) => `<div><span>${escapeHtml(label)}</span><strong>${value == null ? '—' : escapeHtml(value)}</strong></div>`)
            .join('');
    }
    const breakdownEl = $('evaluation-scenarios-breakdown');
    if (breakdownEl) {
        const scenarios = Object.entries(result?.scenarios || {});
        breakdownEl.innerHTML = scenarios.length
            ? `<div class="spec-list">${scenarios.map(([name, s]) => `
                <div class="spec-row compact">
                    <div><strong>${escapeHtml(name)}</strong><small>comp=${s.avg_completion_rate}% · makespan=${s.avg_makespan} · deadlocks=${s.avg_deadlocks}</small></div>
                    <span class="spec-val">reward ${Number(s.avg_reward).toFixed(2)}</span>
                </div>`).join('')}</div>`
            : '';
    }
}

async function handleBenchmark() {
    const modelId = $('evaluation-model')?.value || null;
    const benchEl = $('benchmark-results');
    if (!benchEl) return;
    if (!modelId) {
        benchEl.textContent = 'Select a compatible Hospitality checkpoint first.';
        return;
    }
    benchEl.textContent = `Running 5-strategy Hospitality benchmark with '${modelId}'…`;
    try {
        const result = await runHospitalityRlBenchmark({
            rl_model_id: modelId,
            max_steps: Number($('evaluation-steps')?.value || 120),
            dynamic_requests: Boolean($('evaluation-dynamic')?.checked),
        });
        const summary = result?.summary_by_strategy || {};
        const rows = Object.values(summary);
        if (!rows.length) {
            benchEl.textContent = 'Benchmark completed with empty strategy summary.';
            return;
        }
        benchEl.className = 'benchmark-table-wrap';
        benchEl.innerHTML = `
            <table class="benchmark-table">
                <thead><tr><th>Strategy</th><th>Completion %</th><th>Avg Makespan</th><th>Deadlocks</th><th>Throughput</th><th>Fairness</th></tr></thead>
                <tbody>${rows.map(r => `
                    <tr>
                        <td><strong>${escapeHtml(String(r.strategy).toUpperCase())}</strong></td>
                        <td>${r.avg_completion_rate}%</td>
                        <td>${r.avg_makespan}</td>
                        <td>${r.avg_deadlocks_detected}</td>
                        <td>${r.avg_throughput}</td>
                        <td>${r.avg_fairness}</td>
                    </tr>`).join('')}</tbody>
            </table>`;
    } catch (error) {
        benchEl.className = 'comparison-empty';
        benchEl.textContent = `Benchmark unavailable: ${error.message}`;
    }
}

function mountHospitalityWorkspace() {
    const mount = $('algorithm-content-mount');
    if (!mount) return;
    mount.innerHTML = HOSPITALITY_WORKSPACE_MARKUP;
    if (document.querySelector('.algorithm-sidebar')) {
        mount.querySelector('.algorithm-inline-tabs')?.remove();
    }
}

async function initialize() {
    mountHospitalityWorkspace();

    document.querySelectorAll('.algorithm-tab').forEach(tab => tab.addEventListener('click', () => showSection(tab.dataset.section)));
    document.querySelectorAll('[data-go-section]').forEach(button => button.addEventListener('click', () => showSection(button.dataset.goSection)));

    $('algorithm-training-form')?.addEventListener('submit', handleTraining);
    $('algorithm-stop-training')?.addEventListener('click', handleStopTraining);
    $('training-save-checkpoint')?.addEventListener('click', handleSaveTrainingCheckpoint);

    $('live-play')?.addEventListener('click', handleLivePlay);
    $('live-step')?.addEventListener('click', handleLiveStep);
    $('live-pause')?.addEventListener('click', handleLivePause);
    $('live-resume')?.addEventListener('click', handleLiveResume);
    $('live-reset')?.addEventListener('click', handleLiveReset);
    $('live-init')?.addEventListener('click', handleLiveInit);

    $('analytics-source')?.addEventListener('change', loadAnalytics);
    $('analytics-window')?.addEventListener('change', loadAnalytics);
    $('analytics-refresh')?.addEventListener('click', loadAnalytics);

    $('algorithm-model-list')?.addEventListener('click', handleModelAction);
    $('refresh-models')?.addEventListener('click', loadScenariosAndModels);
    $('algorithm-save-model')?.addEventListener('click', handleSaveModel);
    $('algorithm-evaluation-form')?.addEventListener('submit', handleEvaluation);
    $('run-benchmark')?.addEventListener('click', handleBenchmark);

    window.addEventListener('beforeunload', () => {
        stopLivePlaybackTimer();
        if (state.live.sessionId) {
            fetch(`${new URLSearchParams(window.location.search).get('api') || 'http://127.0.0.1:8000'}/api/hospitality/rl/live/sessions/${encodeURIComponent(state.live.sessionId)}`, {
                method: 'DELETE',
                keepalive: true,
            }).catch(() => {});
        }
    });

    renderLiveGridFromState(null);
    updateLiveButtons(null);
    showSection('overview');

    const connected = await checkConnection();
    const statusText = connected ? 'Connected' : 'Offline';
    ['algorithm-api-label', 'algorithm-sidebar-status'].forEach(id => {
        if ($(id)) $(id).textContent = id.includes('sidebar') ? `Backend status: ${statusText.toLowerCase()}` : statusText;
    });
    ['algorithm-api-status', 'algorithm-sidebar-dot'].forEach(id => $(id)?.classList.toggle('connected', connected));
    ['algorithm-api-status', 'algorithm-sidebar-dot'].forEach(id => $(id)?.classList.toggle('disconnected', !connected));

    await Promise.all([loadScenariosAndModels(), loadOverview()]);
    try {
        renderTrainingStatus(await getHospitalityRlTrainingStatus());
    } catch (error) {
        setFeedback('algorithm-training-feedback', `Training status unavailable: ${error.message}`, true);
    }
    await loadAnalytics();
}

document.addEventListener('DOMContentLoaded', initialize);
