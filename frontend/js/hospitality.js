import {
    checkConnection,
    getHospitalityReplay,
    getHospitalityExperiment,
    getHospitalityExperimentStatus,
    listHospitalityExperiments,
    getHospitalityExperimentOptions,
    injectHospitalityRequest,
    listHospitalityRLModels,
    listHospitalityScenarios,
    loadHospitalityScenario,
    pauseHospitalitySimulation,
    resetHospitalitySimulation,
    resumeHospitalitySimulation,
    setHospitalityStrategy,
    startHospitalityExperiment,
    stepHospitalitySimulation,
} from './api.js';
import {
    HOSPITALITY_STRATEGIES,
    runStrategyComparison,
} from './hospitality_engine.js';
import { getHospitalityMap } from './hospitality_maps.js';
import { initHospitalityBuilder } from './hospitality_builder.js';

const SPEED_DELAY_MS = {
    1: 550,
    2: 300,
    5: 140,
    10: 70,
};

const AGENT_COLORS = {
    idle: '#64748b',
    moving: '#38bdf8',
    serving: '#c084fc',
    delivering: '#d4ad62',
    waiting: '#f59e0b',
    deadlocked: '#f87171',
    completed: '#10b981',
};

const EXPERIMENT_METRICS = [
    { key: 'requests_completed', label: 'Requests completed', direction: 'max', format: (v, r) => `${v}/${r.total_requests ?? 0}` },
    { key: 'total_steps', label: 'Simulation steps', direction: 'min', format: v => v },
    { key: 'avg_service_time', label: 'Avg service time', direction: 'min', format: v => `${Number(v).toFixed(1)}` },
    { key: 'resource_waits', label: 'Resource waits', direction: 'min', format: v => v },
    { key: 'deadlocks_detected', label: 'Deadlocks detected', direction: 'min', format: v => v },
    { key: 'successful_recoveries', label: 'Successful recoveries', direction: null, format: v => v },
    { key: 'collisions_prevented', label: 'Collisions prevented', direction: null, format: v => v },
    { key: 'total_path_length', label: 'Total path length', direction: 'min', format: v => v },
    { key: 'agent_utilization', label: 'Fleet utilization', direction: 'max', format: v => `${v}%` },
];

let currentState = null;
let backendConnected = false;
let isPlaying = false;
let playbackTimeout = null;
let replayTimer = null;
let requestInFlight = false;
let clearedEventWatermark = -1;
let experimentHistory = [];
let hospitalityRlModels = [];
let activeHospitalityExperimentId = null;

function selectedMapId() {
    return document.getElementById('map-select')?.value || 'bistro_narrow_aisle';
}

function selectedStrategy() {
    return document.getElementById('strategy-select')?.value || 'full';
}

function selectedRlModelId() {
    return document.getElementById('hospitality-rl-model-select')?.value || null;
}

function updateRlModelControl() {
    const control = document.getElementById('hospitality-rl-model-control');
    if (!control) return;
    const isRl = selectedStrategy() === 'rl';
    control.classList.toggle('hidden', !isRl);
    const select = document.getElementById('hospitality-rl-model-select');
    if (select) select.disabled = isRl && hospitalityRlModels.length === 0;
}

function populateRlModelDropdown(models) {
    hospitalityRlModels = (models || []).filter(model => model.compatible !== false);
    const select = document.getElementById('hospitality-rl-model-select');
    if (!select) return;
    select.replaceChildren();
    if (hospitalityRlModels.length === 0) {
        select.append(new Option('No compatible model available', ''));
    } else {
        hospitalityRlModels.forEach(model => {
            const label = `${model.model_name || model.model_id} · ${model.model_id}`;
            select.append(new Option(label, model.model_id));
        });
    }
    updateRlModelControl();
}

function selectedSpeedMs() {
    const speed = Number(document.getElementById('speed-select')?.value || 2);
    return SPEED_DELAY_MS[speed] || 300;
}

function stopPlayback() {
    isPlaying = false;
    if (playbackTimeout !== null) {
        window.clearTimeout(playbackTimeout);
        playbackTimeout = null;
    }
    if (replayTimer !== null) {
        window.clearInterval(replayTimer);
        replayTimer = null;
    }
}

async function scheduleNextPlaybackStep() {
    if (!isPlaying) return;
    if (requestInFlight) {
        playbackTimeout = window.setTimeout(scheduleNextPlaybackStep, 40);
        return;
    }
    try {
        requestInFlight = true;
        const state = await stepHospitalitySimulation(selectedStrategy(), selectedRlModelId());
        currentState = state;
        renderState(state);
        if (['completed', 'max_steps_reached', 'deadlocked', 'paused'].includes(state.status)) {
            stopPlayback();
            updateControlButtons(state);
            return;
        }
    } catch (error) {
        stopPlayback();
        appendLocalEvent(`Simulation error: ${error.message}`, 'deadlock');
        updateControlButtons(currentState);
        return;
    } finally {
        requestInFlight = false;
    }
    if (isPlaying) {
        playbackTimeout = window.setTimeout(scheduleNextPlaybackStep, selectedSpeedMs());
    }
}

function startPlayback() {
    stopPlayback();
    isPlaying = true;
    updateControlButtons(currentState);
    playbackTimeout = window.setTimeout(scheduleNextPlaybackStep, 20);
}

function showView(view) {
    const isExperiments = view === 'experiments';
    const isBuilder = view === 'scenario-builder';
    const isAlgorithm = view === 'algorithm-learning';
    if (isAlgorithm) {
        window.location.href = 'algorithm-lab.html';
        return;
    }
    const hideSimulation = isExperiments || isBuilder;

    document.getElementById('simulation-view')?.classList.toggle('hidden', hideSimulation);
    document.getElementById('experiments-view')?.classList.toggle('hidden', !isExperiments);
    document.getElementById('scenario-builder-view')?.classList.toggle('hidden', !isBuilder);

    document.querySelectorAll('.nav-item[data-view]').forEach(item => {
        item.classList.toggle('active', item.dataset.view === view);
    });
}

function populateRequestFormOptions(state) {
    const targetSelect = document.getElementById('new-request-target');
    if (targetSelect) {
        const prevTarget = targetSelect.value;
        targetSelect.replaceChildren(
            ...(state.targets || []).map(target => {
                const option = document.createElement('option');
                option.value = target.id;
                option.textContent = target.label;
                return option;
            })
        );
        if (state.targets?.some(t => t.id === prevTarget)) {
            targetSelect.value = prevTarget;
        }
    }

    const stationSelect = document.getElementById('new-request-station');
    if (stationSelect) {
        const prevStation = stationSelect.value;
        stationSelect.replaceChildren(
            ...(state.stations || []).map(station => {
                const option = document.createElement('option');
                option.value = station.id;
                option.textContent = `[${station.code}] ${station.name}`;
                return option;
            })
        );
        if (state.stations?.some(s => s.id === prevStation)) {
            stationSelect.value = prevStation;
        }
    }
}

function populateMapDropdowns(scenarios) {
    if (!Array.isArray(scenarios) || !scenarios.length) return;
    const restaurant = scenarios.filter(s => s.facility_type === 'restaurant');
    const hotel = scenarios.filter(s => s.facility_type === 'hotel');

    const mapSelect = document.getElementById('map-select');
    if (mapSelect) {
        const prev = mapSelect.value;
        const groups = [];
        if (restaurant.length) {
            const grp = document.createElement('optgroup');
            grp.label = 'Restaurant Operations (Priority 1)';
            restaurant.forEach(s => {
                const opt = document.createElement('option');
                opt.value = s.id;
                opt.textContent = `${s.name} (${s.grid_width}×${s.grid_height})`;
                grp.appendChild(opt);
            });
            groups.push(grp);
        }
        if (hotel.length) {
            const grp = document.createElement('optgroup');
            grp.label = 'Hotel Operations (Priority 2)';
            hotel.forEach(s => {
                const opt = document.createElement('option');
                opt.value = s.id;
                opt.textContent = `${s.name} (${s.grid_width}×${s.grid_height})`;
                grp.appendChild(opt);
            });
            groups.push(grp);
        }
        if (groups.length) {
            mapSelect.replaceChildren(...groups);
            if (scenarios.some(s => s.id === prev)) mapSelect.value = prev;
        }
    }
    const experimentSelect = document.getElementById('experiment-scenario');
    if (experimentSelect) {
        const previous = experimentSelect.value;
        const allOption = new Option('All available scenarios', 'all');
        const groups = [allOption];
        for (const [label, items] of [['Restaurant Operations', restaurant], ['Hotel Operations', hotel]]) {
            if (!items.length) continue;
            const group = document.createElement('optgroup');
            group.label = label;
            items.forEach(item => group.appendChild(new Option(item.name, item.id)));
            groups.push(group);
        }
        experimentSelect.replaceChildren(...groups);
        experimentSelect.value = scenarios.some(item => item.id === previous) ? previous : 'all';
    }
}

async function refreshHospitalityScenarioSelectors(selectedId = null) {
    const listData = await listHospitalityScenarios();
    const scenarios = listData.scenarios || [];
    populateMapDropdowns(scenarios);
    if (selectedId && scenarios.some(item => item.id === selectedId)) {
        const mapSelect = document.getElementById('map-select');
        const experimentSelect = document.getElementById('experiment-scenario');
        if (mapSelect) mapSelect.value = selectedId;
        if (experimentSelect) experimentSelect.value = selectedId;
    }
}

function appendLocalEvent(message, kind = 'info') {
    const body = document.getElementById('event-log-body');
    if (!body) return;
    const step = currentState?.current_step ?? 0;
    const item = document.createElement('div');
    item.className = `event-item event-${kind}`;
    item.textContent = `[Step ${step}] ${message}`;
    body.prepend(item);
}

function renderState(state) {
    if (!state) return;
    renderCanvas(state);
    renderHeaderMeta(state);
    renderOperationsPanels(state);
    renderMetrics(state.metrics || {});
    renderEvents(state.events || []);
    updateControlButtons(state);
}

function renderHeaderMeta(state) {
    const badge = document.getElementById('facility-badge');
    if (badge) {
        const isHotel = state.facility_type === 'hotel';
        badge.textContent = isHotel ? 'Hotel' : 'Restaurant';
        badge.classList.toggle('hotel', isHotel);
    }

    const name = document.getElementById('scenario-name');
    if (name) name.textContent = state.map_name;

    const dims = document.getElementById('grid-dimensions');
    if (dims) dims.textContent = `${state.grid_width}×${state.grid_height} Grid`;

    const simState = document.getElementById('simulation-state');
    if (simState) {
        simState.textContent = `${String(state.status || 'ready').replaceAll('_', ' ')} · Step ${state.current_step}`;
    }

    const summary = document.getElementById('map-summary');
    if (summary) {
        summary.textContent = state.description || '';
    }

    const narration = document.getElementById('simulation-narration');
    if (narration) {
        if (state.narration) {
            narration.textContent = state.narration;
        } else if (state.yield_action?.reason) {
            narration.textContent = `${state.yield_action.agent_id}: ${state.yield_action.reason}`;
        } else {
            narration.textContent = `${state.map_name} · ${state.strategy.toUpperCase()} coordination · Step ${state.current_step}/${state.max_steps}`;
        }
    }
}

function drawArrow(ctx, fromX, fromY, toX, toY, color, dashed = false) {
    const headLen = 7;
    const angle = Math.atan2(toY - fromY, toX - fromX);
    ctx.save();
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 2.2;
    if (dashed) ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(fromX, fromY);
    ctx.lineTo(toX, toY);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(toX, toY);
    ctx.lineTo(toX - headLen * Math.cos(angle - Math.PI / 6), toY - headLen * Math.sin(angle - Math.PI / 6));
    ctx.lineTo(toX - headLen * Math.cos(angle + Math.PI / 6), toY - headLen * Math.sin(angle + Math.PI / 6));
    ctx.closePath();
    ctx.fill();
    ctx.restore();
}

function renderCanvas(state) {
    const canvas = document.getElementById('hospitalityCanvas');
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    const width = state.grid_width;
    const height = state.grid_height;
    const cell = Math.max(30, Math.min(50, Math.floor(620 / Math.max(width, height))));
    canvas.width = width * cell;
    canvas.height = height * cell;

    // Background
    ctx.fillStyle = '#0a0a0b';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Subtle congestion heat tint
    (state.hotspots || []).forEach(spot => {
        const alpha = Math.min(0.24, 0.05 + spot.count * 0.025);
        ctx.fillStyle = `rgba(212, 173, 98, ${alpha})`;
        ctx.fillRect(spot.x * cell, spot.y * cell, cell, cell);
    });

    // Grid lines
    ctx.strokeStyle = '#242428';
    ctx.lineWidth = 1;
    for (let x = 0; x <= width; x += 1) {
        ctx.beginPath();
        ctx.moveTo(x * cell, 0);
        ctx.lineTo(x * cell, canvas.height);
        ctx.stroke();
    }
    for (let y = 0; y <= height; y += 1) {
        ctx.beginPath();
        ctx.moveTo(0, y * cell);
        ctx.lineTo(canvas.width, y * cell);
        ctx.stroke();
    }

    // Passing Bays (alcoves for corridor yielding)
    (state.passing_bays || []).forEach(bay => {
        const pad = cell * 0.12;
        const size = cell - pad * 2;
        ctx.save();
        ctx.fillStyle = '#122923';
        ctx.fillRect(bay.x * cell + pad, bay.y * cell + pad, size, size);
        ctx.strokeStyle = '#34d399';
        ctx.lineWidth = 1.2;
        ctx.setLineDash([3, 2]);
        ctx.strokeRect(bay.x * cell + pad, bay.y * cell + pad, size, size);
        ctx.fillStyle = '#6ee7b7';
        ctx.font = `600 ${Math.max(8, Math.floor(cell * 0.2))}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText((bay.label || 'BAY').slice(0, 4), bay.x * cell + cell / 2, bay.y * cell + cell / 2);
        ctx.restore();
    });

    // Service Targets (Table / Room access pads)
    (state.targets || []).forEach(target => {
        const pad = cell * 0.12;
        ctx.fillStyle = '#142a38';
        ctx.fillRect(target.x * cell + pad, target.y * cell + pad, cell - pad * 2, cell - pad * 2);
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 1;
        ctx.strokeRect(target.x * cell + pad, target.y * cell + pad, cell - pad * 2, cell - pad * 2);

        ctx.fillStyle = '#7dd3fc';
        ctx.font = `600 ${Math.max(9, Math.floor(cell * 0.24))}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(target.id, target.x * cell + cell / 2, target.y * cell + cell / 2);
    });

    // Obstacles (Walls, Counters, Tables, Rooms)
    (state.obstacles || []).forEach(obs => {
        const pad = cell * 0.08;
        const size = cell - pad * 2;
        const x = obs.x * cell + pad;
        const y = obs.y * cell + pad;
        if (obs.kind === 'table' || obs.kind === 'room') {
            ctx.fillStyle = '#5a4634';
            ctx.fillRect(x, y, size, size);
            ctx.strokeStyle = '#a47e53';
            ctx.lineWidth = 1.2;
            ctx.strokeRect(x, y, size, size);
        } else if (obs.kind === 'counter') {
            ctx.fillStyle = '#3d3744';
            ctx.fillRect(x, y, size, size);
            ctx.strokeStyle = '#716582';
            ctx.lineWidth = 1;
            ctx.strokeRect(x, y, size, size);
        } else {
            ctx.fillStyle = '#2d2a2e';
            ctx.fillRect(x, y, size, size);
            ctx.strokeStyle = '#4a454d';
            ctx.lineWidth = 1;
            ctx.strokeRect(x, y, size, size);
        }

        if (obs.label) {
            ctx.fillStyle = '#f5e7ce';
            ctx.font = `600 ${Math.max(8, Math.floor(cell * 0.21))}px sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(obs.label.slice(0, 6), obs.x * cell + cell / 2, obs.y * cell + cell / 2);
        }
    });

    // Shared Resource Stations
    (state.stations || []).forEach(station => {
        const activeIds = station.active_agent_ids || [];
        const pad = cell * 0.1;
        const size = cell - pad * 2;
        const x = station.x * cell + pad;
        const y = station.y * cell + pad;
        const busy = activeIds.length >= station.capacity;

        ctx.fillStyle = busy ? '#581c87' : '#3b1c5a';
        ctx.fillRect(x, y, size, size);
        ctx.strokeStyle = busy ? '#e879f9' : '#a855f7';
        ctx.lineWidth = 1.6;
        ctx.strokeRect(x, y, size, size);

        ctx.fillStyle = '#f5d0fe';
        ctx.font = `bold ${Math.max(11, Math.floor(cell * 0.32))}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(station.code, station.x * cell + cell / 2, station.y * cell + cell * 0.44);

        ctx.fillStyle = '#e9d5ff';
        ctx.font = `600 ${Math.max(8, Math.floor(cell * 0.2))}px sans-serif`;
        ctx.fillText(`${activeIds.length}/${station.capacity}`, station.x * cell + cell / 2, station.y * cell + cell * 0.78);
    });

    // Planned paths (subtle dashed lines)
    (state.agents || []).forEach(agent => {
        const planned = agent.planned_path || [];
        if (!planned.length) return;
        ctx.save();
        ctx.strokeStyle = agent.phase === 'to_target' ? 'rgba(212, 173, 98, 0.42)' : 'rgba(56, 189, 248, 0.38)';
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(agent.x * cell + cell / 2, agent.y * cell + cell / 2);
        planned.forEach(pt => {
            ctx.lineTo(pt.x * cell + cell / 2, pt.y * cell + cell / 2);
        });
        ctx.stroke();
        ctx.restore();
    });

    // Wait-for edges (deadlock / blocking dependency visualization)
    (state.wait_for_edges || []).forEach(edge => {
        if (!edge.from_pos || !edge.to_pos) return;
        drawArrow(
            ctx,
            edge.from_pos.x * cell + cell / 2,
            edge.from_pos.y * cell + cell / 2,
            edge.to_pos.x * cell + cell / 2,
            edge.to_pos.y * cell + cell / 2,
            'rgba(248, 113, 113, 0.85)',
            false
        );
    });

    // Yield action vector (recovery / polite yield)
    if (state.yield_action?.from_pos && state.yield_action?.to_pos) {
        const yAct = state.yield_action;
        drawArrow(
            ctx,
            yAct.from_pos.x * cell + cell / 2,
            yAct.from_pos.y * cell + cell / 2,
            yAct.to_pos.x * cell + cell / 2,
            yAct.to_pos.y * cell + cell / 2,
            '#fbbf24',
            true
        );
    }

    // Service Agents
    (state.agents || []).forEach(agent => {
        const cx = agent.x * cell + cell / 2;
        const cy = agent.y * cell + cell / 2;
        const radius = cell * 0.31;
        const color = AGENT_COLORS[agent.status] || AGENT_COLORS.idle;

        if (agent.status === 'deadlocked') {
            ctx.beginPath();
            ctx.strokeStyle = 'rgba(248, 113, 113, 0.85)';
            ctx.lineWidth = 3;
            ctx.arc(cx, cy, radius + 4, 0, Math.PI * 2);
            ctx.stroke();
        }

        ctx.beginPath();
        ctx.fillStyle = color;
        ctx.arc(cx, cy, radius, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = '#0a0a0b';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        ctx.fillStyle = '#0a0a0b';
        ctx.font = `bold ${Math.max(10, Math.floor(cell * 0.28))}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(agent.id, cx, cy);

        // Carrying badge
        if (agent.carrying_label) {
            ctx.beginPath();
            ctx.fillStyle = '#fef08a';
            ctx.arc(cx + radius * 0.72, cy - radius * 0.72, Math.max(3.5, cell * 0.1), 0, Math.PI * 2);
            ctx.fill();
        }
    });
}

function infoTipMarkup(label, text, className = '') {
    return `<button type="button" class="info-tip ${className}" aria-label="${label} information" aria-expanded="false"><span class="info-tip-mark" aria-hidden="true">i</span><span class="info-tip-content" role="tooltip">${text}</span></button>`;
}

function closeHospitalityTooltips(except = null) {
    document.querySelectorAll('.info-tip.is-open').forEach(button => {
        if (button !== except) {
            button.classList.remove('is-open');
            button.setAttribute('aria-expanded', 'false');
        }
    });
}

function positionHospitalityTooltip(button) {
    const content = button?.querySelector('.info-tip-content');
    if (!content) return;
    const rect = button.getBoundingClientRect();
    const margin = 8;
    const width = content.offsetWidth || 260;
    const left = Math.max(margin, Math.min(window.innerWidth - width - margin, rect.left + (rect.width - width) / 2));
    const above = rect.top - content.offsetHeight - margin >= margin;
    content.style.left = `${left}px`;
    content.style.top = `${above ? rect.top - content.offsetHeight - margin : rect.bottom + margin}px`;
}

function setHospitalityTooltip(button, open) {
    if (!button) return;
    if (!open) {
        button.classList.remove('is-open');
        button.setAttribute('aria-expanded', 'false');
        return;
    }
    closeHospitalityTooltips(button);
    button.classList.add('is-open');
    button.setAttribute('aria-expanded', 'true');
    requestAnimationFrame(() => positionHospitalityTooltip(button));
}

function initializeHospitalityTooltips() {
    if (window.__hospitalityTooltipsInitialized) return;
    window.__hospitalityTooltipsInitialized = true;

    document.addEventListener('click', event => {
        const button = event.target.closest?.('.info-tip');
        if (button) {
            event.preventDefault();
            event.stopPropagation();
            setHospitalityTooltip(button, true);
        } else {
            closeHospitalityTooltips();
        }
    });
    document.addEventListener('pointerover', event => {
        const button = event.target.closest?.('.info-tip');
        if (button) setHospitalityTooltip(button, true);
    });
    document.addEventListener('pointerout', event => {
        const button = event.target.closest?.('.info-tip');
        if (button && !button.contains(event.relatedTarget)) setHospitalityTooltip(button, false);
    });
    document.addEventListener('focusin', event => {
        const button = event.target.closest?.('.info-tip');
        if (button) setHospitalityTooltip(button, true);
    });
    document.addEventListener('focusout', event => {
        const button = event.target.closest?.('.info-tip');
        if (button && !button.contains(event.relatedTarget)) setHospitalityTooltip(button, false);
    });
    document.addEventListener('keydown', event => {
        if (event.key === 'Escape') closeHospitalityTooltips();
    });
    window.addEventListener('resize', () => document.querySelectorAll('.info-tip.is-open').forEach(positionHospitalityTooltip));
    window.addEventListener('scroll', () => document.querySelectorAll('.info-tip.is-open').forEach(positionHospitalityTooltip), true);
}

function renderOperationsPanels(state) {
    const requests = state.requests || [];
    const stations = state.stations || [];
    const agents = state.agents || [];

    const reqSummary = document.getElementById('requests-summary');
    const completedCount = requests.filter(r => r.status === 'completed').length;
    if (reqSummary) reqSummary.textContent = `${completedCount} / ${requests.length} done`;

    const reqList = document.getElementById('requests-list');
    if (reqList) {
        reqList.innerHTML = requests
            .slice()
            .sort((a, b) => (a.status === 'completed') - (b.status === 'completed') || (a.effective_priority ?? a.priority) - (b.effective_priority ?? b.priority))
            .map(req => {
                const station = stations.find(s => s.id === req.station_id);
                const statusHelp = req.status === 'pending' ? infoTipMarkup('Pending', 'Request has not yet been completed.', 'info-tip-inline') : '';
                const assignment = req.assigned_agent_id || `Unassigned ${infoTipMarkup('Unassigned', 'No agent has been assigned to this request.', 'info-tip-inline')}`;
                return `<div class="ops-item">
                    <div class="ops-item-top">
                        <span class="ops-item-title">${req.id} · ${req.label}</span>
                        <span><span class="ops-pill ${req.status}">${req.status.replace('_', ' ')}</span>${statusHelp}</span>
                    </div>
                    <div class="ops-item-meta">
                        <span>${station ? station.code : req.station_id} → ${req.target_id} · ${assignment}</span>
                        <span class="ops-pill ${req.priority === 1 ? 'vip' : ''}">P${req.priority}</span>
                    </div>
                </div>`;
            })
            .join('');
    }

    const stationsSummary = document.getElementById('stations-summary');
    if (stationsSummary) stationsSummary.textContent = `${stations.length} stations`;

    const stationsList = document.getElementById('stations-list');
    if (stationsList) {
        stationsList.innerHTML = stations
            .map(station => {
                const activeIds = station.active_agent_ids || [];
                const queueIds = station.queue_agent_ids || [];
                const activeText = activeIds.length ? activeIds.join(', ') : `Available ${infoTipMarkup('Available', 'The station is currently available for use.', 'info-tip-inline')}`;
                const queueText = queueIds.length ? ` · Queue: ${queueIds.join(', ')}` : '';
                return `<div class="ops-item">
                    <div class="ops-item-top">
                        <span class="ops-item-title">[${station.code}] ${station.name}</span>
                        <span><span class="ops-pill ${activeIds.length >= station.capacity ? 'waiting' : 'completed'}">${activeIds.length}/${station.capacity}</span>${infoTipMarkup('Capacity', 'Current number of agents occupying the station / maximum allowed occupancy.', 'info-tip-inline')}</span>
                    </div>
                    <div class="ops-item-meta">
                        <span>Active: ${activeText}${queueText}</span>
                        <span>Served: ${station.total_served ?? 0} ${infoTipMarkup('Served', 'Number of service operations completed at this station.', 'info-tip-inline')}</span>
                    </div>
                </div>`;
            })
            .join('');
    }

    const agentsSummary = document.getElementById('agents-summary');
    const activeAgents = agents.filter(a => a.phase !== 'idle').length;
    if (agentsSummary) agentsSummary.textContent = `${activeAgents}/${agents.length} busy`;

    const agentsList = document.getElementById('agents-list');
    if (agentsList) {
        agentsList.innerHTML = agents
            .map(agent => {
                const taskCopy = agent.assigned_request_id
                    ? `${agent.assigned_request_id} (${agent.phase.replace('_', ' ')})`
                    : 'Idle / Staging';
                const stateLabel = agent.assigned_request_id ? 'Busy' : agent.phase === 'idle' ? 'Idle' : 'Staging';
                const stateHelp = stateLabel === 'Busy'
                    ? 'Agent is currently performing an assigned task.'
                    : stateLabel === 'Staging'
                        ? 'Agent is waiting or positioned before starting its next action.'
                        : 'Agent is not currently executing a task.';
                return `<div class="ops-item ${agent.status === 'deadlocked' ? 'is-deadlocked' : ''}">
                    <div class="ops-item-top">
                        <span class="ops-item-title">${agent.id} · ${agent.role}</span>
                        <span><span class="ops-pill ${agent.status}">${agent.status}</span>${infoTipMarkup(stateLabel, stateHelp, 'info-tip-inline')}</span>
                    </div>
                    <div class="ops-item-meta">
                        <span>${taskCopy}</span>
                        <span>(${agent.x}, ${agent.y}) · P${agent.priority}</span>
                    </div>
                </div>`;
            })
            .join('');
    }
}

function renderMetrics(metrics) {
    const map = {
        'total-steps': metrics.total_steps ?? 0,
        'requests-completed': `${metrics.requests_completed ?? 0}/${metrics.total_requests ?? 0}`,
        'completion-rate': `${metrics.completion_rate ?? 0}%`,
        'avg-service-time': Number(metrics.avg_service_time ?? 0).toFixed(1),
        'resource-waits': metrics.resource_waits ?? 0,
        'waiting-agents': metrics.waiting_agents ?? 0,
        deadlocks: metrics.deadlocks_detected ?? 0,
        recoveries: `${metrics.successful_recoveries ?? 0}/${metrics.recovery_attempts ?? 0}`,
        collisions: metrics.collisions_prevented ?? 0,
        'path-length': metrics.total_path_length ?? 0,
        'agent-utilization': `${metrics.agent_utilization ?? 0}%`,
    };
    Object.entries(map).forEach(([id, value]) => {
        const el = document.getElementById(id);
        if (el) el.textContent = value;
    });
}

function renderEvents(events) {
    const body = document.getElementById('event-log-body');
    if (!body) return;
    const visible = (events || []).filter(ev => ev.step > clearedEventWatermark);
    if (!visible.length) {
        body.innerHTML = '<span>No events yet.</span>';
        return;
    }
    body.innerHTML = visible
        .slice(0, 18)
        .map(event => `<div class="event-item event-${event.kind}">[Step ${event.step}] ${event.message}</div>`)
        .join('');
}

function updateControlButtons(state) {
    const loaded = Boolean(state) && backendConnected;
    const terminal = state ? ['completed', 'max_steps_reached', 'deadlocked'].includes(state.status) : false;
    const isPaused = state?.status === 'paused';
    const isReplaying = replayTimer !== null;

    const loadBtn = document.getElementById('load-map');
    const runBtn = document.getElementById('run-simulation');
    const stepBtn = document.getElementById('step-simulation');
    const pauseBtn = document.getElementById('pause-simulation');
    const resumeBtn = document.getElementById('resume-simulation');
    const replayBtn = document.getElementById('replay-simulation');
    const resetBtn = document.getElementById('reset-simulation');
    const addBtn = document.getElementById('add-request-btn');

    if (loadBtn) loadBtn.disabled = !backendConnected;
    if (runBtn) runBtn.disabled = !loaded || isPlaying || isReplaying || terminal || isPaused;
    if (stepBtn) stepBtn.disabled = !loaded || isPlaying || isReplaying || terminal || isPaused;
    if (pauseBtn) pauseBtn.disabled = !loaded || !isPlaying;
    if (resumeBtn) resumeBtn.disabled = !loaded || isPlaying || isReplaying || !isPaused || terminal;
    if (replayBtn) replayBtn.disabled = !loaded || isPlaying || isReplaying || (state?.current_step ?? 0) < 1;
    if (resetBtn) resetBtn.disabled = !loaded || isReplaying;
    if (addBtn) addBtn.disabled = !loaded;
}

async function checkBackendStatus() {
    const wasConnected = backendConnected;
    backendConnected = await checkConnection();
    const dot = document.getElementById('engine-status-dot');
    const text = document.getElementById('engine-status-text');
    if (dot) dot.className = `status-dot ${backendConnected ? 'connected' : 'disconnected'}`;
    if (text) text.textContent = backendConnected ? 'Connected' : 'Disconnected';

    if (backendConnected && (!wasConnected || !currentState)) {
        await initializeFromBackend();
    } else if (!backendConnected) {
        updateControlButtons(currentState);
        if (!currentState) {
            const narration = document.getElementById('simulation-narration');
            if (narration) {
                narration.textContent = 'Backend disconnected — start the FastAPI server to run Hospitality Lab.';
            }
        }
    }
}

async function initializeFromBackend() {
    try {
        const listData = await listHospitalityScenarios();
        populateMapDropdowns(listData.scenarios || []);
        const modelData = await listHospitalityRLModels();
        populateRlModelDropdown(modelData.models || []);
        await loadBackendExperimentHistory();
        if (!currentState) {
            await handleLoadMap();
        }
    } catch (error) {
        appendLocalEvent(`Backend initialization failed: ${error.message}`, 'deadlock');
    }
}

function selectedExperimentStrategies() {
    return [...document.querySelectorAll('#experiment-strategy-controls input:checked')].map(input => input.value);
}

function updateDynamicExperimentControls() {
    const dynamic = document.getElementById('experiment-workload')?.value === 'dynamic';
    document.querySelectorAll('.dynamic-experiment-field').forEach(field => field.classList.toggle('hidden', !dynamic));
    updateExperimentConfigurationSummary();
}

function updateExperimentConfigurationSummary() {
    const strategies = selectedExperimentStrategies();
    const workload = document.getElementById('experiment-workload')?.value || 'static';
    const runs = Number(document.getElementById('experiment-runs')?.value || 3);
    const scenario = document.getElementById('experiment-scenario')?.selectedOptions?.[0]?.textContent || 'All available scenarios';
    const summary = document.getElementById('experiment-config-summary');
    const help = document.getElementById('experiment-config-help');
    if (summary) summary.textContent = `${strategies.length} strateg${strategies.length === 1 ? 'y' : 'ies'} · ${runs} runs/seed`;
    if (help) help.textContent = `${scenario} · ${workload === 'dynamic' ? 'Dynamic arrivals' : 'Static workload'} · ${strategies.length} selected strateg${strategies.length === 1 ? 'y' : 'ies'}.`;
    document.querySelectorAll('#experiment-strategy-controls .strategy-chip').forEach(chip => chip.classList.toggle('is-selected', chip.querySelector('input')?.checked));
    document.querySelector('.experiment-rl-field')?.classList.toggle('hidden', !strategies.includes('rl'));
}

function setExperimentMonitor(status, details = {}) {
    const badge = document.getElementById('experiment-status-badge');
    const copy = document.getElementById('experiment-progress-copy');
    const bar = document.getElementById('experiment-progress-bar');
    const percent = Number(details.progress_pct ?? 0);
    const state = String(status || 'ready').toLowerCase();
    const monitor = document.getElementById('experiment-progress');
    if (monitor) monitor.classList.toggle('hidden', state === 'ready');
    if (badge) { badge.textContent = state.replaceAll('_', ' ').toUpperCase(); badge.className = `experiment-status-badge is-${state}`; }
    if (copy && details.message) copy.textContent = details.message;
    if (bar) { bar.style.width = `${Math.max(0, Math.min(100, percent))}%`; bar.classList.toggle('is-running', state === 'running'); }
    const percentEl = document.getElementById('experiment-progress-percent'); if (percentEl) percentEl.textContent = `${Math.round(percent)}%`;
    const runsEl = document.getElementById('experiment-progress-runs'); if (runsEl) runsEl.textContent = `${details.completed_runs ?? 0} / ${details.total_runs ?? 0} runs`;
    const scenarioEl = document.getElementById('experiment-monitor-scenario'); if (scenarioEl) scenarioEl.textContent = document.getElementById('experiment-scenario')?.selectedOptions?.[0]?.textContent || '—';
    const strategyEl = document.getElementById('experiment-monitor-strategy'); if (strategyEl) strategyEl.textContent = selectedExperimentStrategies().map(item => item.toUpperCase()).join(' · ') || '—';
    const successfulEl = document.getElementById('experiment-monitor-successful'); if (successfulEl) successfulEl.textContent = details.successful_runs ?? (details.completed_runs != null && details.failed_runs != null ? Math.max(0, details.completed_runs - details.failed_runs) : '—');
    const failedEl = document.getElementById('experiment-monitor-failed'); if (failedEl) failedEl.textContent = details.failed_runs ?? '—';
    const successfulRuns = details.successful_runs ?? (details.completed_runs != null && details.failed_runs != null ? Math.max(0, details.completed_runs - details.failed_runs) : '—');
    const detail = document.getElementById('experiment-inline-detail'); if (detail) detail.textContent = `${successfulRuns} successful · ${details.failed_runs ?? 0} failed`;
}

function formatExperimentValue(value, digits = 2) { return value === null || value === undefined || Number.isNaN(Number(value)) ? '—' : Number(value).toLocaleString(undefined, { maximumFractionDigits: digits }); }
function resultMetricDefinitions() { return [['completion_rate', 'Completion rate', 'max', '%'], ['makespan', 'Makespan', 'min', ''], ['avg_request_wait', 'Avg request wait', 'min', ''], ['throughput', 'Throughput', 'max', ''], ['deadlocks_detected', 'Deadlocks', 'min', ''], ['fairness', 'Fairness', 'max', ''], ['total_path_length', 'Avg path length', 'min', ''], ['total_steps', 'Avg steps', 'min', '']]; }
function bestStrategiesForMetric(aggregates, strategies, key, direction) {
    const valid = strategies.filter(strategy => aggregates[strategy]?.failed_runs === 0 && aggregates[strategy]?.[`avg_${key}`] != null && Number.isFinite(Number(aggregates[strategy][`avg_${key}`])));
    if (!valid.length) return [];
    const values = valid.map(strategy => Number(aggregates[strategy][`avg_${key}`]));
    const best = (direction === 'max' ? Math.max : Math.min)(...values);
    return valid.filter(strategy => Math.abs(Number(aggregates[strategy][`avg_${key}`]) - best) < 1e-6);
}

function strategyHeader(strategy, aggregate = {}) {
    const partial = (aggregate.failed_runs ?? 0) > 0;
    return `<span class="strategy-table-name strategy-${strategy}">${strategy.toUpperCase()}</span><small class="result-status ${partial ? 'is-partial' : 'is-complete'}">${partial ? 'PARTIAL' : 'COMPLETE'} · ${aggregate.successful_runs ?? 0}/${aggregate.runs ?? 0}</small>`;
}

function aggregateScenarioResults(result) {
    const rows = result.runs || [], scenarioNames = [...new Set(rows.map(row => row.scenario).filter(Boolean))];
    return scenarioNames.map(scenario => ({ scenario, strategies: [...new Set(rows.filter(row => row.scenario === scenario).map(row => row.strategy))], rows: rows.filter(row => row.scenario === scenario) }));
}

function renderScenarioResults(result) {
    const container = document.getElementById('experiment-scenario-results'); if (!container) return;
    const groups = aggregateScenarioResults(result); if (!groups.length) { container.innerHTML = '<div class="analytics-empty"><strong>No scenario results returned</strong><span>The backend did not return scenario-level run data.</span></div>'; return; }
    const metricDefs = resultMetricDefinitions();
    container.innerHTML = groups.map(group => {
        const aggregates = Object.fromEntries(group.strategies.map(strategy => { const scenarioRows = group.rows.filter(row => row.strategy === strategy), successful = scenarioRows.filter(row => row.run_status === 'completed'), aggregate = { runs: scenarioRows.length, successful_runs: successful.length, failed_runs: scenarioRows.length - successful.length }; metricDefs.forEach(([key]) => { const values = successful.map(row => row[key]).filter(value => value != null && Number.isFinite(Number(value))); aggregate[`avg_${key}`] = values.length ? values.reduce((sum, value) => sum + Number(value), 0) / values.length : null; aggregate[`std_${key}`] = values.length ? Math.sqrt(values.reduce((sum, value) => sum + (Number(value) - aggregate[`avg_${key}`]) ** 2, 0) / values.length) : null; }); return [strategy, aggregate]; }));
        const bestNames = bestStrategiesForMetric(aggregates, group.strategies, 'completion_rate', 'max');
        return `<article class="scenario-result-card"><header class="scenario-result-header"><div><span class="experiments-eyebrow">SCENARIO</span><h4>${group.scenario}</h4><p>${result.configuration?.workload || 'static'} workload · ${group.rows.length} runs</p></div><div class="scenario-result-summary"><strong>${bestNames.length ? `Best completion: ${bestNames.map(name => name.toUpperCase()).join(' / ')}` : 'No valid winner'}</strong><span>${group.rows.filter(row => row.run_status === 'completed').length} successful · ${group.rows.filter(row => row.run_status !== 'completed').length} failed</span></div></header><div class="table-scroll"><table class="experiment-table scenario-result-table"><thead><tr><th>Metric</th>${group.strategies.map(strategy => `<th>${strategyHeader(strategy, aggregates[strategy])}</th>`).join('')}</tr></thead><tbody>${metricDefs.map(([key, label, direction, suffix]) => { const winners = bestStrategiesForMetric(aggregates, group.strategies, key, direction); return `<tr><th>${label}<small>mean ± std</small></th>${group.strategies.map(strategy => { const aggregate = aggregates[strategy], average = aggregate[`avg_${key}`], standardDeviation = aggregate[`std_${key}`], best = winners.includes(strategy); return `<td class="${best ? 'best-value' : ''}">${average == null ? '—' : `${formatExperimentValue(average)}${suffix}`}<small>${average == null ? '' : ` ± ${formatExperimentValue(standardDeviation)}`}</small></td>`; }).join('')}</tr>`; }).join('')}</tbody></table></div></article>`;
    }).join('');
}

function clearExperimentResults() {
    const summary = document.getElementById('experiment-summary'); if (summary) summary.innerHTML = '<div class="analytics-empty"><strong>Experiment running</strong><span>Comparison results will appear when execution finishes.</span></div>';
    const context = document.getElementById('experiment-result-context'); if (context) context.textContent = 'Waiting for the latest experiment';
    const table = document.querySelector('#experiment-table tbody'); if (table) table.innerHTML = '<tr><td colspan="10" class="table-empty">Waiting for experiment results.</td></tr>';
    const charts = document.getElementById('experiment-charts'); if (charts) charts.innerHTML = '<div class="analytics-empty"><span>Charts appear after execution.</span></div>';
    const scenarios = document.getElementById('experiment-scenario-results'); if (scenarios) scenarios.innerHTML = '<div class="analytics-empty"><strong>Experiment running</strong><span>Scenario results will appear when execution finishes.</span></div>';
}

function renderBackendExperiment(result) {
    if (!result) return;
    const total = result.total_runs ?? 0;
    const failedRuns = result.failed_runs ?? 0;
    setExperimentMonitor(failedRuns ? 'partial' : 'completed', { progress_pct: 100, completed_runs: result.completed_runs ?? total, total_runs: total, failed_runs: failedRuns, successful_runs: Math.max(0, (result.completed_runs ?? total) - failedRuns), message: `Experiment ${result.experiment_id} completed: ${result.completed_runs ?? total}/${total} runs (${failedRuns} failed).` });
    const context = document.getElementById('experiment-result-context'); if (context) context.textContent = `${result.configuration?.scenarios?.join(', ') || 'Hospitality scenarios'} · ${result.configuration?.workload || 'static'} workload`;
    const table = document.querySelector('#experiment-table');
    const aggregates = result.aggregates || {};
    const strategies = Object.keys(aggregates);
    if (table) {
        table.querySelector('thead').innerHTML = `<tr><th>Metric</th>${strategies.map(strategy => `<th>${strategyHeader(strategy, aggregates[strategy])}</th>`).join('')}</tr>`;
        table.querySelector('tbody').innerHTML = resultMetricDefinitions().map(([key, label, direction, suffix]) => { const winners = bestStrategiesForMetric(aggregates, strategies, key, direction); return `<tr><th>${label}<small>mean ± std</small></th>${strategies.map(strategy => { const aggregate = aggregates[strategy] || {}, avg = aggregate[`avg_${key}`], std = aggregate[`std_${key}`], winner = winners.includes(strategy); return `<td class="${winner ? 'best-value' : ''}">${avg == null ? '—' : `${formatExperimentValue(avg)}${suffix}`}<small>${avg == null ? '' : ` ± ${formatExperimentValue(std)}`}</small></td>`; }).join('')}</tr>`; }).join('');
    }
    const summary = document.getElementById('experiment-summary');
    if (summary) {
        const supported = resultMetricDefinitions().slice(0, 4); const cards = supported.map(([key, label, direction, suffix]) => { const winners = bestStrategiesForMetric(aggregates, strategies, key, direction); if (!winners.length) return ''; const best = aggregates[winners[0]][`avg_${key}`]; return `<div class="experiment-kpi-card"><span>${label}</span><strong>${formatExperimentValue(best)}${suffix}</strong><small>BEST · ${winners.map(winner => winner.toUpperCase()).join(' / ')}</small></div>`; }).filter(Boolean); cards.push(`<div class="experiment-kpi-card"><span>Successful runs</span><strong>${Math.max(0, (result.completed_runs ?? total) - failedRuns)}/${total}</strong><small>${failedRuns ? `${failedRuns} failed` : 'All runs successful'}</small></div>`); summary.innerHTML = cards.join('');
    }
    const charts = document.getElementById('experiment-charts');
    if (charts) {
        const chartDefs = resultMetricDefinitions(); charts.innerHTML = chartDefs.map(([key, label, direction, suffix]) => { const values = strategies.map(strategy => aggregates[strategy][`avg_${key}`] == null ? NaN : Number(aggregates[strategy][`avg_${key}`])).filter(Number.isFinite); if (!values.length) return ''; const max = Math.max(...values, 1); return `<div class="mini-chart"><div class="mini-chart-title"><span>${label}</span><small>${direction === 'max' ? 'HIGHER IS BETTER' : 'LOWER IS BETTER'}</small></div>${strategies.map(strategy => { const raw = aggregates[strategy][`avg_${key}`], value = raw == null ? NaN : Number(raw), width = Number.isFinite(value) ? Math.max(4, value / max * 100) : 0; return `<div class="chart-row"><span class="strategy-label">${strategy.toUpperCase()}</span><div class="chart-track"><div class="chart-bar strategy-${strategy}" style="width:${width}%"></div></div><strong>${Number.isFinite(value) ? `${formatExperimentValue(value)}${suffix}` : '—'}</strong></div>`; }).join('')}</div>`; }).filter(Boolean).join('') || '<div class="analytics-empty"><span>No supported chart data was returned.</span></div>';
    }
    renderScenarioResults(result);
}

async function loadBackendExperimentHistory() {
    try {
        const data = await listHospitalityExperiments();
        const container = document.getElementById('backend-experiment-history');
        if (!container) return;
        const records = (data.experiments || []).filter(item => item.aggregates);
        container.innerHTML = records.length ? records.slice(0, 10).map(item => { const configuration = item.configuration || {}; const failed = item.failed_runs > 0; const scenario = configuration.scenarios?.join(', ') || 'All scenarios'; return `<button class="history-row" data-experiment-id="${item.experiment_id}" title="Inspect ${item.experiment_id}"><span class="history-date">${new Date(item.created_at).toLocaleString()}</span><span class="history-main"><strong>${scenario}</strong><small>${configuration.workload || 'static'} · ${configuration.runs || '—'} runs/seed</small></span><span class="history-strategies">${(configuration.strategies || []).map(strategy => `<b class="strategy-dot strategy-${strategy}">${strategy.slice(0, 1).toUpperCase()}</b>`).join('')}</span><span class="history-status ${failed ? 'is-partial' : 'is-complete'}">${failed ? 'PARTIAL' : 'COMPLETED'}</span></button>`; }).join('') : '<span class="table-empty">No saved backend experiments.</span>';
        container.querySelectorAll('[data-experiment-id]').forEach(button => button.addEventListener('click', async () => { container.querySelectorAll('.history-row').forEach(row => row.classList.remove('is-active')); button.classList.add('is-active'); setExperimentMonitor('completed', { progress_pct: 100, completed_runs: 0, total_runs: 0, message: 'Loading historical experiment…' }); try { renderBackendExperiment(await getHospitalityExperiment(button.dataset.experimentId)); } catch (error) { setExperimentMonitor('failed', { message: `Unable to load historical experiment: ${error.message}` }); } }));
    } catch (error) {
        appendLocalEvent(`Experiment history unavailable: ${error.message}`, 'deadlock');
    }
}

async function handleLoadMap() {
    stopPlayback();
    clearedEventWatermark = -1;
    try {
        const state = await loadHospitalityScenario(selectedMapId(), selectedStrategy(), 120, 0, selectedRlModelId());
        currentState = state;
        populateRequestFormOptions(state);
        renderState(state);
    } catch (error) {
        appendLocalEvent(`Failed to load map: ${error.message}`, 'deadlock');
        updateControlButtons(currentState);
    }
}

async function handleStrategyChange(event) {
    const strategy = event.target.value;
    if (!currentState) return;
    updateRlModelControl();
    if (strategy === 'rl' && !selectedRlModelId()) {
        appendLocalEvent('No compatible Hospitality RL model is available.', 'deadlock');
        event.target.value = currentState.strategy || 'full';
        updateRlModelControl();
        return;
    }
    try {
        const state = await setHospitalityStrategy(strategy, selectedRlModelId());
        currentState = state;
        renderState(state);
    } catch (error) {
        appendLocalEvent(`Failed to change strategy: ${error.message}`, 'deadlock');
    }
}

async function handleRlModelChange() {
    updateRlModelControl();
    if (!currentState || selectedStrategy() !== 'rl' || !selectedRlModelId()) return;
    try {
        const state = await setHospitalityStrategy('rl', selectedRlModelId());
        currentState = state;
        renderState(state);
    } catch (error) {
        appendLocalEvent(`Failed to load RL model: ${error.message}`, 'deadlock');
    }
}

async function handleStepSimulation() {
    stopPlayback();
    if (!currentState) return;
    try {
        const state = await stepHospitalitySimulation(selectedStrategy(), selectedRlModelId());
        currentState = state;
        renderState(state);
    } catch (error) {
        appendLocalEvent(`Step failed: ${error.message}`, 'deadlock');
    }
}

async function handlePauseSimulation() {
    stopPlayback();
    if (!currentState) return;
    try {
        const state = await pauseHospitalitySimulation();
        currentState = state;
        renderState(state);
    } catch (error) {
        appendLocalEvent(`Pause failed: ${error.message}`, 'deadlock');
    }
}

async function handleResumeSimulation() {
    if (!currentState) return;
    try {
        const state = await resumeHospitalitySimulation();
        currentState = state;
        renderState(state);
        startPlayback();
    } catch (error) {
        appendLocalEvent(`Resume failed: ${error.message}`, 'deadlock');
    }
}

async function handleResetSimulation() {
    stopPlayback();
    clearedEventWatermark = -1;
    if (!currentState) {
        await handleLoadMap();
        return;
    }
    try {
        const state = await resetHospitalitySimulation();
        currentState = state;
        populateRequestFormOptions(state);
        renderState(state);
    } catch (error) {
        appendLocalEvent(`Reset failed: ${error.message}`, 'deadlock');
    }
}

async function handleReplaySimulation() {
    stopPlayback();
    try {
        const data = await getHospitalityReplay();
        const snapshots = data.snapshots || [];
        if (!snapshots.length) return;
        let idx = 0;
        renderState(snapshots[0]);
        replayTimer = window.setInterval(() => {
            idx += 1;
            if (idx >= snapshots.length) {
                window.clearInterval(replayTimer);
                replayTimer = null;
                updateControlButtons(currentState);
                appendLocalEvent(`Playback finished (${snapshots.length - 1} steps)`, 'success');
                return;
            }
            renderState(snapshots[idx]);
        }, selectedSpeedMs());
        updateControlButtons(currentState);
    } catch (error) {
        appendLocalEvent(`Replay failed: ${error.message}`, 'deadlock');
    }
}

async function handleAddRequest() {
    if (!currentState) return;
    const targetId = document.getElementById('new-request-target')?.value || null;
    const stationId = document.getElementById('new-request-station')?.value || null;
    const priority = Number(document.getElementById('new-request-priority')?.value || 2);
    try {
        const state = await injectHospitalityRequest({ targetId, stationId, priority });
        currentState = state;
        renderState(state);
    } catch (error) {
        appendLocalEvent(`Unable to inject request: ${error.message}`, 'deadlock');
    }
}

// --- Experiments View (retained intact for Stage 2) ---

async function handleRunComparison() {
    const scenario = document.getElementById('experiment-scenario')?.value || 'all';
    const workload = document.getElementById('experiment-workload')?.value || 'static';
    const strategies = selectedExperimentStrategies();
    const copy = document.getElementById('experiment-progress-copy');
    const bar = document.getElementById('experiment-progress-bar');
    updateExperimentConfigurationSummary();
    if (!strategies.length) { setExperimentMonitor('failed', { message: 'Select at least one strategy before running an experiment.' }); return; }
    clearExperimentResults();
    const config = {
        scenarios: [scenario], strategies, workload,
        seed: Number(document.getElementById('experiment-seed')?.value || 0),
        runs: Number(document.getElementById('experiment-runs')?.value || 3),
        max_steps: Number(document.getElementById('experiment-max-steps')?.value || 120),
        dynamic_arrivals: workload === 'dynamic' ? Number(document.getElementById('experiment-arrivals')?.value || 3) : 0,
        dynamic_interval: Number(document.getElementById('experiment-interval')?.value || 5),
        rl_model_id: document.getElementById('experiment-rl-model')?.value || 'hospitality_ppo',
    };
    const runButton = document.getElementById('run-comparison');
    if (runButton) runButton.disabled = true;
    setExperimentMonitor('running', { progress_pct: 0, completed_runs: 0, total_runs: 0, failed_runs: 0, message: 'Starting experiment runner…' });
    try {
        const started = await startHospitalityExperiment(config);
        activeHospitalityExperimentId = started.experiment_id;
        let status = await getHospitalityExperimentStatus(activeHospitalityExperimentId);
        while (status.status === 'running') {
            setExperimentMonitor('running', { ...status, message: `Running ${status.completed_runs}/${status.total_runs} experiment runs…` });
            await new Promise(resolve => window.setTimeout(resolve, 250));
            status = await getHospitalityExperimentStatus(activeHospitalityExperimentId);
        }
        if (status.status === 'failed') { setExperimentMonitor('failed', { ...status, message: status.error || 'Experiment runner failed.' }); return; }
        renderBackendExperiment(await getHospitalityExperiment(activeHospitalityExperimentId));
        await loadBackendExperimentHistory();
    } catch (error) {
        setExperimentMonitor('failed', { message: `Experiment failed: ${error.message}` });
    } finally {
        if (runButton) runButton.disabled = false;
    }
}

function orderedResults(results) {
    return HOSPITALITY_STRATEGIES.filter(s => results[s]).map(s => results[s]);
}

function bestValueFor(ordered, def) {
    if (!def.direction || !ordered.length) return null;
    if (def.key === 'successful_recoveries' && !ordered.some(r => r.deadlocks_detected > 0)) return null;
    const values = ordered.map(r => Number(r[def.key] ?? 0));
    return def.direction === 'min' ? Math.min(...values) : Math.max(...values);
}

function renderExperimentResults(results) {
    const ordered = orderedResults(results);

    const summary = document.getElementById('experiment-summary');
    if (summary) {
        summary.innerHTML = EXPERIMENT_METRICS.slice(0, 6)
            .map(def => {
                const best = bestValueFor(ordered, def);
                const vals = ordered.map(r => Number(r[def.key] ?? 0));
                const rep = def.direction === 'max' ? Math.max(...vals) : Math.min(...vals);
                const winner = ordered.find(r => Number(r[def.key] ?? 0) === rep);
                const formatted = def.format(rep, winner || ordered[0]);
                return `<div class="metric-card experiment-metric-card">
                    <div class="metric-value">${formatted}</div>
                    <div class="metric-label">${def.label}</div>
                    <div class="metric-caption">${best === null ? 'INFO' : `BEST · ${(winner?.strategy || 'full').toUpperCase()}`}</div>
                </div>`;
            })
            .join('');
    }

    const tbody = document.querySelector('#experiment-table tbody');
    if (tbody) {
        tbody.innerHTML = EXPERIMENT_METRICS.map(def => {
            const best = bestValueFor(ordered, def);
            const cells = HOSPITALITY_STRATEGIES.map(strategy => {
                const res = results[strategy];
                if (!res) return '<td>—</td>';
                const val = Number(res[def.key] ?? 0);
                const isBest = best !== null && val === best;
                return `<td class="${isBest ? 'best-value' : ''}">${def.format(val, res)}</td>`;
            }).join('');
            return `<tr><th scope="row"><span>${def.label}</span><small class="metric-status">${def.direction ? def.direction.toUpperCase() : 'INFO'}</small></th>${cells}</tr>`;
        }).join('');
    }

    const charts = document.getElementById('experiment-charts');
    if (charts) {
        const chartDefs = [
            { key: 'requests_completed', label: 'Requests completed', direction: 'max' },
            { key: 'total_steps', label: 'Simulation steps', direction: 'min' },
            { key: 'deadlocks_detected', label: 'Deadlocks detected', direction: 'min' },
            { key: 'successful_recoveries', label: 'Successful recoveries', direction: null },
        ];
        charts.innerHTML = chartDefs
            .map(def => {
                const max = Math.max(...ordered.map(r => Number(r[def.key] ?? 0)), 1);
                const best = bestValueFor(ordered, def);
                const rows = ordered
                    .map(res => {
                        const val = Number(res[def.key] ?? 0);
                        const width = Math.max(4, (val / max) * 100);
                        const isBest = best !== null && val === best;
                        return `<div class="chart-row">
                            <span class="strategy-label">${res.strategy.toUpperCase()}</span>
                            <div class="chart-track"><div class="chart-bar strategy-${res.strategy} ${isBest ? 'best-bar' : ''}" style="width:${width}%"></div></div>
                            <strong>${val}</strong>
                        </div>`;
                    })
                    .join('');
                return `<div class="mini-chart"><div class="mini-chart-title"><span>${def.label}</span><small>${def.direction ? def.direction.toUpperCase() : 'COUNT'}</small></div>${rows}</div>`;
            })
            .join('');
    }
}

function renderExperimentHistory() {
    const container = document.getElementById('experiment-history-list');
    if (!container) return;
    if (!experimentHistory.length) {
        container.innerHTML = '<span class="table-empty">No experiment runs yet.</span>';
        return;
    }
    container.innerHTML = experimentHistory
        .map(entry => {
            const full = entry.results.full;
            return `<div class="history-row">
                <span>${entry.mapName}</span>
                <span>Best: ${entry.bestStrategy.toUpperCase()}</span>
                <span>${full.requests_completed}/${full.total_requests} served</span>
                <span>${full.total_steps} steps (FULL)</span>
            </div>`;
        })
        .join('');
}

document.addEventListener('DOMContentLoaded', () => {
    initializeHospitalityTooltips();
    initHospitalityBuilder();
    window.addEventListener('hospitality-scenarios-updated', event => {
        refreshHospitalityScenarioSelectors(event.detail?.scenarioId || null).catch(error => {
            appendLocalEvent(`Scenario selector refresh failed: ${error.message}`, 'deadlock');
        });
    });
    document.querySelectorAll('.nav-item[data-view]').forEach(button => {
        button.addEventListener('click', () => showView(button.dataset.view));
    });

    document.getElementById('map-select')?.addEventListener('change', handleLoadMap);
    document.getElementById('load-map')?.addEventListener('click', handleLoadMap);
    document.getElementById('strategy-select')?.addEventListener('change', handleStrategyChange);
    document.getElementById('hospitality-rl-model-select')?.addEventListener('change', handleRlModelChange);
    updateRlModelControl();

    document.getElementById('run-simulation')?.addEventListener('click', () => {
        if (!currentState) return;
        startPlayback();
    });
    document.getElementById('step-simulation')?.addEventListener('click', handleStepSimulation);
    document.getElementById('pause-simulation')?.addEventListener('click', handlePauseSimulation);
    document.getElementById('resume-simulation')?.addEventListener('click', handleResumeSimulation);
    document.getElementById('replay-simulation')?.addEventListener('click', handleReplaySimulation);
    document.getElementById('reset-simulation')?.addEventListener('click', handleResetSimulation);

    document.getElementById('speed-select')?.addEventListener('change', () => {
        if (isPlaying) {
            startPlayback();
        }
    });
    document.getElementById('experiment-workload')?.addEventListener('change', updateDynamicExperimentControls);
    document.getElementById('experiment-scenario')?.addEventListener('change', updateExperimentConfigurationSummary);
    document.querySelectorAll('#experiment-strategy-controls input').forEach(input => input.addEventListener('change', updateExperimentConfigurationSummary));
    ['experiment-runs', 'experiment-max-steps', 'experiment-seed'].forEach(id => document.getElementById(id)?.addEventListener('input', updateExperimentConfigurationSummary));
    updateDynamicExperimentControls();
    document.getElementById('run-comparison')?.addEventListener('click', handleRunComparison);

    document.getElementById('add-request-btn')?.addEventListener('click', handleAddRequest);
    document.getElementById('clear-events')?.addEventListener('click', () => {
        clearedEventWatermark = currentState?.current_step ?? 0;
        renderEvents([]);
    });

    updateControlButtons(null);
    checkBackendStatus();
    window.setInterval(checkBackendStatus, 5000);
});
