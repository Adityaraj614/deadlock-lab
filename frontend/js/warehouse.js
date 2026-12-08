import {
    checkConnection,
    listScenarios,
    loadScenario,
    simulateStep,
    simulateRun,
    simulateReset,
    simulatePause,
    simulateResume,
    getSimulationReplay,
    runExperimentComparison,
    listExperimentResults,
    listRlModels,
    loadRlModel,
    saveRlModel,
    deleteRlModel,
    startRlTraining,
    stopRlTraining,
    getRlTrainingStatus,
    evaluateRlPolicy,
    runRlBenchmark,
    listCustomScenarios as apiListCustomScenarios,
    createCustomScenario as apiCreateCustomScenario,
    getCustomScenario as apiGetCustomScenario,
    updateCustomScenario as apiUpdateCustomScenario,
    deleteCustomScenario as apiDeleteCustomScenario,
    loadCustomScenario as apiLoadCustomScenario,
    formatStep,
} from './api.js?v=6';
import { navigateBackHome } from './navigation.js';
import { validateBuilderScenario, checkReachability } from './scenario_validation.js';
import { addRobot, cancelRobotSelection, moveRobot, selectRobot } from './builder_state.js';

let currentState = null;
let recentEvents = [];
let experimentRunning = false;
let rlTrainingPollTimer = null;
let replayPlaybackTimer = null;
let builderScenario = createBuilderScenario(12, 12);
let builderTool = 'obstacle';
let selectedRobotId = null;
let builderScenarioName = null;
let builderScenarioSaved = false;
let builderScenarioPersisted = false;
const baseExperimentStrategies = ['full', 'priority', 'reservation', 'deadlock'];
let experimentStrategies = [...baseExperimentStrategies, 'rl'];
const experimentMetricDefinitions = [
    { key: 'completed_agents', label: 'Robots completed', direction: 'max', format: value => value },
    { key: 'current_step', label: 'Simulation steps', direction: 'min', format: value => value },
    { key: 'total_path_length', label: 'Path length', direction: 'min', format: value => value },
    { key: 'waiting_steps', label: 'Waiting time', direction: 'min', format: value => value },
    { key: 'blocked_events', label: 'Blocked events', direction: 'min', format: value => value },
    { key: 'deadlocks_detected', label: 'Deadlocks detected', direction: 'min', format: value => value },
    { key: 'deadlock_events', label: 'Deadlock events', direction: 'min', format: value => value },
    { key: 'successful_recoveries', label: 'Successful recoveries', direction: null, format: value => value },
    { key: 'recovery_attempts', label: 'Recovery attempts', direction: 'min', format: value => value },
    { key: 'collisions_prevented', label: 'Collisions prevented', direction: null, format: value => value },
];

function createBuilderScenario(width, height) {
    return { grid_width: width, grid_height: height, obstacles: [], agents: [], goals: [] };
}

function positionKey(position) { return `${position.x},${position.y}`; }

function builderPosition(x, y) { return { x: Number(x), y: Number(y) }; }

function robotAt(position) {
    return builderScenario.agents.find(agent => positionKey(agent.position) === positionKey(position));
}

function obstacleAt(position) {
    return builderScenario.obstacles.find(obstacle => positionKey(obstacle.position) === positionKey(position));
}

function goalForRobot(robotId) {
    return builderScenario.goals.find(goal => goal.assigned_agent_id === robotId);
}

function goalAt(position) {
    return builderScenario.goals.find(goal => positionKey(goal.position) === positionKey(position));
}

function withinBuilderGrid(position) {
    return Number.isInteger(position.x) && Number.isInteger(position.y)
        && position.x >= 0 && position.x < builderScenario.grid_width
        && position.y >= 0 && position.y < builderScenario.grid_height;
}

function selectedRobot() { return builderScenario.agents.find(agent => agent.id === selectedRobotId); }

function setBuilderMessage(message, isError = false) {
    const element = document.getElementById('builder-feedback');
    if (!element) return;
    element.textContent = message;
    element.classList.toggle('is-error', isError);
}

function setBuilderStatus(status, isSaved = builderScenarioSaved) {
    const name = document.getElementById('builder-scenario-name');
    const state = document.getElementById('builder-scenario-status');
    if (name) name.textContent = builderScenarioName || 'New scenario';
    if (state) {
        state.textContent = status || (isSaved ? 'Saved' : 'Unsaved changes');
        state.classList.toggle('is-unsaved', !isSaved);
    }
}

function markBuilderDirty(message = 'Unsaved changes.') {
    builderScenarioSaved = false;
    setBuilderStatus(message, false);
}

function setBuilderTool(tool) {
    builderTool = tool;
    document.querySelectorAll('[data-tool]').forEach(button => {
        const active = button.dataset.tool === tool;
        button.classList.toggle('active', active);
        button.setAttribute('aria-pressed', String(active));
    });
    const labels = { obstacle: 'Obstacle tool', eraser: 'Eraser tool', robot: 'Robot tool', goal: 'Goal tool' };
    const current = document.getElementById('builder-tool-readout');
    const stat = document.getElementById('builder-current-tool');
    if (current) current.textContent = labels[tool] || tool;
    if (stat) stat.textContent = labels[tool]?.replace(' tool', '') || tool;
}

function updateBuilderValidation() {
    const result = validateBuilderScenario({
        ...builderScenario,
        grid_width: Number.parseInt(document.getElementById('builder-width')?.value, 10),
        grid_height: Number.parseInt(document.getElementById('builder-height')?.value, 10),
    });
    const element = document.getElementById('builder-validation');
    if (!element) return result;
    element.classList.toggle('is-error', !result.valid);
    element.classList.toggle('is-valid', result.valid);
    element.textContent = result.valid ? 'Structural validation passed.' : result.errors.join(' ');
    return result;
}

function updateBuilderStats() {
    const assigned = builderScenario.goals.length;
    const total = builderScenario.grid_width * builderScenario.grid_height;
    const occupied = new Set([
        ...builderScenario.obstacles.map(item => positionKey(item.position)),
        ...builderScenario.agents.map(item => positionKey(item.position)),
    ]);
    const selected = selectedRobot();
    const values = {
        'builder-dimensions': `${builderScenario.grid_width} × ${builderScenario.grid_height}`,
        'builder-total-cells': total,
        'builder-obstacle-count': builderScenario.obstacles.length,
        'builder-robot-count': builderScenario.agents.length,
        'builder-goal-count': assigned,
        'builder-unassigned-robots': builderScenario.agents.filter(agent => !goalForRobot(agent.id)).length,
        'builder-free-cells': Math.max(0, total - occupied.size),
        'builder-selected-robot': selected?.id || 'None',
    };
    Object.entries(values).forEach(([id, value]) => { const element = document.getElementById(id); if (element) element.textContent = value; });
    const info = document.getElementById('builder-selected-robot-info');
    const goal = selected && goalForRobot(selected.id);
    if (info) info.textContent = selected ? `${selected.id} at (${selected.position.x}, ${selected.position.y}) · goal: ${goal ? `(${goal.position.x}, ${goal.position.y})` : 'unassigned'}` : 'No robot selected';
    document.getElementById('remove-selected-robot')?.toggleAttribute('disabled', !selected);
    document.getElementById('remove-selected-goal')?.toggleAttribute('disabled', !goal);
    document.getElementById('cancel-robot-selection')?.toggleAttribute('disabled', !selected);
}

function renderBuilderGrid() {
    const grid = document.getElementById('builder-grid');
    if (!grid) return;
    grid.replaceChildren();
    grid.style.gridTemplateColumns = `repeat(${builderScenario.grid_width}, minmax(24px, 1fr))`;
    grid.style.gridTemplateRows = `repeat(${builderScenario.grid_height}, minmax(24px, 1fr))`;
    grid.style.aspectRatio = `${builderScenario.grid_width} / ${builderScenario.grid_height}`;
    for (let y = 0; y < builderScenario.grid_height; y += 1) {
        for (let x = 0; x < builderScenario.grid_width; x += 1) {
            const position = builderPosition(x, y);
            const cell = document.createElement('button');
            cell.type = 'button';
            cell.className = 'builder-cell';
            cell.setAttribute('role', 'gridcell');
            cell.setAttribute('aria-label', `Cell ${x}, ${y}`);
            const obstacle = obstacleAt(position);
            const robot = robotAt(position);
            const goal = goalAt(position);
            if (obstacle) { cell.classList.add('obstacle'); cell.textContent = '▦'; }
            if (goal) { cell.classList.add('goal'); cell.textContent = '◎'; cell.title = `Goal for ${goal.assigned_agent_id}`; }
            if (robot) {
                cell.classList.add('robot', `robot-color-${(builderScenario.agents.indexOf(robot) % 3) + 1}`);
                if (robot.id === selectedRobotId) cell.classList.add('selected-robot');
                cell.textContent = robot.id.slice(-3);
                cell.title = `${robot.id}${goal ? ` · goal (${goal.position.x}, ${goal.position.y})` : ''}`;
            }
            cell.addEventListener('click', () => toggleBuilderCell(x, y));
            grid.append(cell);
        }
    }
    updateBuilderStats();
    updateBuilderValidation();
}

function nextRobotId() {
    let index = builderScenario.agents.length + 1;
    while (builderScenario.agents.some(agent => agent.id === `robot_${index}`)) index += 1;
    return `robot_${index}`;
}

function selectBuilderRobot(robot) { selectedRobotId = selectRobot(builderScenario, robot?.id); renderBuilderGrid(); }

function cancelBuilderSelection() { selectedRobotId = cancelRobotSelection(); renderBuilderGrid(); }

function assignSelectedGoal(position) {
    const robot = selectedRobot();
    if (!robot) { setBuilderMessage('Select a robot before assigning a goal.', true); return; }
    if (!withinBuilderGrid(position) || obstacleAt(position)) { setBuilderMessage('A goal must be inside the grid and cannot overlap an obstacle.', true); return; }
    const occupant = robotAt(position);
    if (occupant && occupant.id !== robot.id) { setBuilderMessage('A goal cannot overlap another robot.', true); return; }
    const existing = goalAt(position);
    if (existing && existing.assigned_agent_id !== robot.id) { setBuilderMessage('Each goal cell can belong to only one robot.', true); return; }
    builderScenario.goals = builderScenario.goals.filter(goal => goal.assigned_agent_id !== robot.id);
    const goal = existing || { id: `goal_${robot.id}`, position: { ...position }, assigned_agent_id: robot.id, is_completed: false };
    goal.position = { ...position };
    goal.assigned_agent_id = robot.id;
    builderScenario.goals.push(goal);
    robot.goal = { ...position };
    markBuilderDirty();
    setBuilderMessage(`Goal assigned to ${robot.id}.`);
    renderBuilderGrid();
}

function removeSelectedGoal() {
    const robot = selectedRobot();
    if (!robot) return;
    builderScenario.goals = builderScenario.goals.filter(goal => goal.assigned_agent_id !== robot.id);
    robot.goal = { ...robot.position };
    markBuilderDirty();
    setBuilderMessage(`Goal removed from ${robot.id}.`);
    renderBuilderGrid();
}

function clearBuilderGoals() {
    builderScenario.goals = [];
    builderScenario.agents.forEach(agent => { agent.goal = { ...agent.position }; });
    markBuilderDirty();
    setBuilderMessage('All goals cleared.');
    renderBuilderGrid();
}

function removeSelectedRobot() {
    if (!selectedRobotId) return;
    builderScenario.agents = builderScenario.agents.filter(agent => agent.id !== selectedRobotId);
    builderScenario.goals = builderScenario.goals.filter(goal => goal.assigned_agent_id !== selectedRobotId);
    markBuilderDirty();
    setBuilderMessage(`Robot ${selectedRobotId} removed.`);
    selectedRobotId = null;
    renderBuilderGrid();
}

function clearBuilderRobots() {
    builderScenario.agents = [];
    builderScenario.goals = [];
    selectedRobotId = null;
    markBuilderDirty();
    setBuilderMessage('All robots and their goals cleared.');
    renderBuilderGrid();
}

function moveSelectedRobot(position) {
    const result = moveRobot(builderScenario, selectedRobotId, position);
    if (!result.moved) {
        setBuilderMessage(result.error, true);
        return;
    }
    markBuilderDirty();
    setBuilderMessage(`${result.robot.id} moved.`);
}

function toggleBuilderCell(x, y) {
    const position = builderPosition(x, y);
    const robot = robotAt(position);
    if (builderTool === 'obstacle') {
        if (robot || goalAt(position)) { setBuilderMessage('Cannot place an obstacle on a robot or goal.', true); return; }
        if (!obstacleAt(position)) {
            builderScenario.obstacles.push({ id: `obstacle_${x}_${y}`, position: { ...position }, is_dynamic: false });
            markBuilderDirty();
        }
    } else if (builderTool === 'eraser') {
        const hadObstacle = Boolean(obstacleAt(position));
        builderScenario.obstacles = builderScenario.obstacles.filter(item => positionKey(item.position) !== positionKey(position));
        if (hadObstacle) markBuilderDirty();
        if (robot) selectBuilderRobot(robot);
    } else if (builderTool === 'robot') {
        if (robot && selectedRobotId && robot.id !== selectedRobotId) moveSelectedRobot(position);
        else if (robot) selectBuilderRobot(robot);
        else if (selectedRobotId) moveSelectedRobot(position);
        else {
            const result = addRobot(builderScenario, position, nextRobotId());
            if (!result.added) setBuilderMessage(result.error, true);
            else {
                selectedRobotId = result.robot.id;
                markBuilderDirty(`${result.robot.id} added. Unsaved changes.`);
            }
        }
    } else if (builderTool === 'goal') {
        if (robot) selectBuilderRobot(robot);
        else assignSelectedGoal(position);
    }
    renderBuilderGrid();
}

function applyBuilderGrid() {
    const width = Number.parseInt(document.getElementById('builder-width')?.value, 10);
    const height = Number.parseInt(document.getElementById('builder-height')?.value, 10);
    if (!Number.isInteger(width) || !Number.isInteger(height) || width < 4 || width > 30 || height < 4 || height > 30) {
        setBuilderMessage('Grid width and height must be whole numbers from 4 to 30.', true); return;
    }
    builderScenario = createBuilderScenario(width, height);
    selectedRobotId = null;
    markBuilderDirty(`Grid resized to ${width} × ${height}.`);
    setBuilderMessage(`Grid resized to ${width} × ${height}; existing layout cleared.`);
    renderBuilderGrid();
}

function clearBuilderGrid() {
    builderScenario = createBuilderScenario(builderScenario.grid_width, builderScenario.grid_height);
    selectedRobotId = null;
    markBuilderDirty('Grid cleared.');
    setBuilderMessage('Grid cleared.');
    renderBuilderGrid();
}

function initializeScenarioBuilder() {
    document.getElementById('apply-builder-grid')?.addEventListener('click', applyBuilderGrid);
    document.getElementById('clear-builder-grid')?.addEventListener('click', clearBuilderGrid);
    document.querySelectorAll('[data-tool]').forEach(button => button.addEventListener('click', () => setBuilderTool(button.dataset.tool)));
    document.querySelector('.builder-tool-dropdown')?.addEventListener('change', event => setBuilderTool(event.target.value));
    document.getElementById('remove-selected-robot')?.addEventListener('click', removeSelectedRobot);
    document.getElementById('remove-selected-goal')?.addEventListener('click', removeSelectedGoal);
    document.getElementById('cancel-robot-selection')?.addEventListener('click', cancelBuilderSelection);
    document.getElementById('clear-builder-robots')?.addEventListener('click', clearBuilderRobots);
    document.getElementById('clear-builder-goals')?.addEventListener('click', clearBuilderGoals);
    document.getElementById('builder-width')?.addEventListener('input', updateBuilderValidation);
    document.getElementById('create-new-scenario')?.addEventListener('click', handleCreateNewScenario);
    document.getElementById('save-custom-scenario')?.addEventListener('click', saveBuilderScenario);
    document.getElementById('delete-custom-scenario')?.addEventListener('click', requestDeleteCustomScenario);
    document.getElementById('confirm-create-scenario')?.addEventListener('click', confirmCreateNewScenario);
    document.getElementById('cancel-create-scenario')?.addEventListener('click', closeScenarioNameModal);
    document.getElementById('confirm-delete-scenario')?.addEventListener('click', confirmDeleteCustomScenario);
    document.getElementById('cancel-delete-scenario')?.addEventListener('click', closeDeleteScenarioModal);
    document.getElementById('confirm-delete-rl-model')?.addEventListener('click', confirmDeleteRlModel);
    document.getElementById('cancel-delete-rl-model')?.addEventListener('click', closeDeleteRlModelModal);
    document.getElementById('builder-height')?.addEventListener('input', updateBuilderValidation);
    document.getElementById('custom-scenario-select')?.addEventListener('change', event => loadCustomScenario(event.target.value));
    renderBuilderGrid();
}

async function populateScenarioSelectors() {
    const [data, customNames] = await Promise.all([listScenarios(), apiListCustomScenarios()]);
    const names = [...(data.scenarios || []), ...(customNames || [])]
        .filter((name, index, all) => all.indexOf(name) === index);
    ['scenario-select', 'experiment-scenario'].forEach(id => {
        const select = document.getElementById(id);
        if (!select) return;
        const previous = select.value;
        select.replaceChildren();
        if (id === 'scenario-select') {
            const placeholder = document.createElement('option');
            placeholder.value = '';
            placeholder.disabled = true;
            placeholder.textContent = 'Select scenario';
            select.append(placeholder);
        }
        names.forEach(name => {
            const option = document.createElement('option');
            option.value = name;
            option.textContent = name;
            select.append(option);
        });
        if (names.includes(previous)) select.value = previous;
        else if (id === 'scenario-select' && names.length) select.value = names[0];
    });
    const rlTrainSelect = document.getElementById('rl-train-scenario');
    if (rlTrainSelect) {
        const previous = rlTrainSelect.value || 'mixed';
        const fixed = [
            ['mixed', 'Mixed (All Layouts + Procedural)'],
            ['all_maps', 'All Predefined Maps'],
            ['procedural', 'Procedural Random Layouts'],
        ];
        rlTrainSelect.replaceChildren();
        fixed.forEach(([val, label]) => {
            const opt = document.createElement('option');
            opt.value = val;
            opt.textContent = label;
            rlTrainSelect.append(opt);
        });
        names.forEach(name => {
            const opt = document.createElement('option');
            opt.value = name;
            opt.textContent = name;
            rlTrainSelect.append(opt);
        });
        rlTrainSelect.value = [...rlTrainSelect.options].some(o => o.value === previous) ? previous : 'mixed';
    }
}

async function saveCustomScenario(name) {
    const scenario = exportBuilderScenario();
    const validation = validateBuilderScenario(scenario);
    const reachability = checkReachability(scenario);
    if (!validation.valid || !reachability.valid) {
        setBuilderMessage(`Cannot save invalid scenario: ${[...validation.errors, ...(reachability.unreachable || []).map(item => item.message)].join(' ')}`, true);
        return;
    }
    try {
        await apiCreateCustomScenario(name, scenario);
        setBuilderMessage(`Scenario '${name}' saved successfully.`, false);
        await populateCustomScenarioDropdown(name);
    } catch (error) {
        setBuilderMessage(`Failed to save scenario: ${error.message}`, true);
    }
}

async function saveBuilderScenario() {
    if (!builderScenarioName) {
        openScenarioNameModal();
        return;
    }
    if (builderScenarioSaved) {
        setBuilderMessage(`Scenario '${builderScenarioName}' is already saved.`);
        return;
    }
    const scenario = exportBuilderScenario();
    const validation = validateBuilderScenario(scenario);
    const reachability = checkReachability(scenario);
    if (!validation.valid || !reachability.valid) {
        setBuilderMessage(`Cannot save invalid scenario: ${[...validation.errors, ...(reachability.unreachable || []).map(item => item.message)].join(' ')}`, true);
        return;
    }
    try {
        if (builderScenarioPersisted) {
            await apiUpdateCustomScenario(builderScenarioName, scenario);
        } else {
            await apiCreateCustomScenario(builderScenarioName, scenario);
            builderScenarioPersisted = true;
        }
        builderScenarioSaved = true;
        setBuilderStatus('Saved', true);
        setBuilderMessage(`Scenario '${builderScenarioName}' saved successfully.`);
        await populateCustomScenarioDropdown(builderScenarioName);
        await populateScenarioSelectors();
    } catch (error) {
        setBuilderMessage(`Failed to save scenario: ${error.message}`, true);
    }
}

async function updateCustomScenario(name) {
    const scenario = exportBuilderScenario();
    const validation = validateBuilderScenario(scenario);
    const reachability = checkReachability(scenario);
    if (!validation.valid || !reachability.valid) {
        setBuilderMessage(`Cannot update invalid scenario: ${[...validation.errors, ...(reachability.unreachable || []).map(item => item.message)].join(' ')}`, true);
        return;
    }
    try {
        await apiUpdateCustomScenario(name, scenario);
        setBuilderMessage(`Scenario '${name}' updated successfully.`, false);
        await populateCustomScenarioDropdown(name);
    } catch (error) {
        setBuilderMessage(`Failed to update scenario: ${error.message}`, true);
    }
}

/**
 * Load a saved custom scenario into the builder.
 */
async function loadCustomScenario(name) {
    if (!name) return;
    try {
        const scenario = await apiGetCustomScenario(name);
        importBuilderScenario(scenario);
        builderScenarioName = name;
        builderScenarioSaved = true;
        builderScenarioPersisted = true;
        setBuilderStatus('Saved', true);
        renderBuilderGrid();
        setBuilderMessage(`Scenario '${name}' loaded successfully.`, false);
    } catch (error) {
        setBuilderMessage(`Failed to load scenario: ${error.message}`, true);
    }
}

/**
 * Launch a custom scenario into the simulation.
 */
async function handleLaunchCustomScenario() {
    const name = document.getElementById('custom-scenario-select')?.value;
    if (!builderScenarioSaved) {
        const draftValidation = validateBuilderScenario(exportBuilderScenario());
        if (!draftValidation.valid) {
            setBuilderMessage(`Cannot launch invalid scenario: ${draftValidation.errors.join(' ')}`, true);
        } else {
            setBuilderMessage('Save the scenario before launching it.', true);
        }
        return;
    }
    if (!name) {
        setBuilderMessage('Please select a custom scenario first.', true);
        return;
    }

    if (name !== builderScenarioName || !builderScenarioSaved) {
        setBuilderMessage('Save or load the selected scenario before launching it.', true);
        return;
    }

    let scenario;
    try {
        scenario = await apiGetCustomScenario(name);
    } catch (error) {
        setBuilderMessage(`Failed to load scenario: ${error.message}`, true);
        return;
    }

    const validation = validateBuilderScenario(scenario);
    if (!validation.valid) {
        setBuilderMessage(`Cannot launch invalid scenario: ${validation.errors.join(', ')}`, true);
        return;
    }

    const reachability = checkReachability(scenario);
    if (!reachability.valid || reachability.unreachable.length > 0) {
        setBuilderMessage(`Reachability issues: ${reachability.unreachable.map(item => item.message).join(', ')}`, true);
        return;
    }

    try {
        if (selectedStrategy() === 'rl' && selectedRlModelId()) {
            await loadRlModel(selectedRlModelId());
        }
        const state = await apiLoadCustomScenario(name, selectedStrategy(), 100, selectedRlModelId());
        currentState = state;
        renderState(state);
        setBusy(false);
        updateBuilderStats();
        setBuilderMessage(`Scenario '${name}' is ready in Simulation.`, false);
        showView('simulation');
        checkBackendStatus();
    } catch (error) {
        setBuilderMessage(`Failed to launch scenario: ${error.message}`, true);
    }
}


function handleCreateNewScenario() {
    openScenarioNameModal();
}

function openScenarioNameModal() {
    const modal = document.getElementById('scenario-name-modal');
    const input = document.getElementById('new-scenario-name');
    const error = document.getElementById('new-scenario-error');
    if (!modal || !input) return;
    input.value = '';
    if (error) error.textContent = '';
    modal.classList.remove('hidden');
    input.focus();
}

function closeScenarioNameModal() {
    document.getElementById('scenario-name-modal')?.classList.add('hidden');
}

async function confirmCreateNewScenario() {
    const input = document.getElementById('new-scenario-name');
    const error = document.getElementById('new-scenario-error');
    const name = input?.value.trim() || '';
    if (!name) {
        if (error) error.textContent = 'Scenario name cannot be empty.';
        return;
    }
    try {
        const existing = await apiListCustomScenarios();
        if (existing.includes(name)) {
            if (error) error.textContent = `Scenario '${name}' already exists.`;
            return;
        }
        builderScenarioName = name;
        builderScenarioSaved = false;
        builderScenarioPersisted = false;
        builderScenario = createBuilderScenario(12, 12);
        selectedRobotId = null;
        document.getElementById('builder-width').value = '12';
        document.getElementById('builder-height').value = '12';
        document.getElementById('custom-scenario-select').value = '';
        closeScenarioNameModal();
        setBuilderStatus('New scenario — Unsaved changes', false);
        setBuilderMessage(`New scenario '${name}' created. Build it, then save it.`);
        renderBuilderGrid();
    } catch (apiError) {
        if (error) error.textContent = `Unable to check saved scenarios: ${apiError.message}`;
    }
}

function requestDeleteCustomScenario() {
    const name = document.getElementById('custom-scenario-select')?.value;
    const modal = document.getElementById('delete-scenario-modal');
    const message = document.getElementById('delete-scenario-message');
    const error = document.getElementById('delete-scenario-error');
    if (!name) {
        setBuilderMessage('Select a saved custom scenario before deleting it.', true);
        return;
    }
    if (!modal || !message) return;
    modal.dataset.scenarioName = name;
    message.textContent = `Delete '${name}' permanently? This action cannot be undone.`;
    if (error) error.textContent = '';
    modal.classList.remove('hidden');
    document.getElementById('cancel-delete-scenario')?.focus();
}

function closeDeleteScenarioModal() {
    document.getElementById('delete-scenario-modal')?.classList.add('hidden');
}

function resetBuilderAfterDeletion() {
    builderScenario = createBuilderScenario(12, 12);
    builderScenarioName = null;
    builderScenarioSaved = false;
    builderScenarioPersisted = false;
    selectedRobotId = null;
    const select = document.getElementById('custom-scenario-select');
    if (select) select.value = '';
    const width = document.getElementById('builder-width');
    const height = document.getElementById('builder-height');
    if (width) width.value = '12';
    if (height) height.value = '12';
    setBuilderStatus('New scenario — Unsaved changes', false);
    renderBuilderGrid();
}

async function confirmDeleteCustomScenario() {
    const modal = document.getElementById('delete-scenario-modal');
    const errorElement = document.getElementById('delete-scenario-error');
    const name = modal?.dataset.scenarioName || '';
    if (!name) {
        closeDeleteScenarioModal();
        return;
    }
    try {
        await apiDeleteCustomScenario(name);
        closeDeleteScenarioModal();
        const deletedBuilderScenario = builderScenarioName === name;
        if (deletedBuilderScenario) resetBuilderAfterDeletion();
        if (currentState?.scenario === name) {
            currentState = null;
            clearSimulationDisplay();
            setBusy(false);
        }
        await populateCustomScenarioDropdown('', false);
        await populateScenarioSelectors();
        setBuilderMessage(`Scenario '${name}' deleted.`, false);
    } catch (error) {
        if (errorElement) errorElement.textContent = `Unable to delete '${name}': ${error.message}`;
        setBuilderMessage(`Failed to delete scenario: ${error.message}`, true);
    }
}

/**
 * Export the current builder scenario as a plain object suitable for saving.
 */
function exportBuilderScenario() {
    return {
        grid_width: builderScenario.grid_width,
        grid_height: builderScenario.grid_height,
        obstacles: builderScenario.obstacles.map(obstacle => ({
            id: obstacle.id || `builder_obstacle_${obstacle.position.x}_${obstacle.position.y}`,
            position: { x: obstacle.position.x, y: obstacle.position.y },
            is_dynamic: false,
        })),
        agents: builderScenario.agents.map(agent => ({
            id: agent.id,
            position: { x: agent.position.x, y: agent.position.y },
            goal: { x: agent.goal.x, y: agent.goal.y },
        })),
        goals: builderScenario.goals.map(goal => ({
            id: goal.id || `goal_${goal.assigned_agent_id}`,
            position: { x: goal.position.x, y: goal.position.y },
            assigned_agent_id: goal.assigned_agent_id,
            is_completed: goal.is_completed || false,
        })),
    };
}

/**
 * Import a saved scenario into the builder.
 */
function importBuilderScenario(scenario) {
    builderScenario = {
        grid_width: scenario.grid_width,
        grid_height: scenario.grid_height,
        obstacles: (scenario.obstacles || []).map(item => ({ ...item, position: { ...item.position } })),
        agents: (scenario.agents || []).map(item => ({ ...item, position: { ...item.position }, goal: { ...item.goal } })),
        goals: (scenario.goals || []).map(item => ({ ...item, position: { ...item.position } })),
    };
    selectedRobotId = null;
    setBuilderMessage('Custom scenario loaded successfully.');
    renderBuilderGrid();
}

/**
 * Populate the custom scenario dropdown from the backend.
 */
async function populateCustomScenarioDropdown(selectedName = '', autoLoad = true) {
    const select = document.getElementById('custom-scenario-select');
    if (!select) return;
    try {
        const scenarios = await apiListCustomScenarios();
        if (scenarios.length > 0) {
            select.replaceChildren(...scenarios.map(name => {
                const option = document.createElement('option');
                option.value = typeof name === 'string' ? name : name.id;
                option.textContent = typeof name === 'string' ? name : (name.name || name.id);
                return option;
            }));
            select.value = selectedName && scenarios.includes(selectedName) ? selectedName : (autoLoad ? scenarios[0] : '');
            if (select.value && autoLoad && !selectedName && !builderScenarioName) loadCustomScenario(select.value);
        } else {
            const option = document.createElement('option');
            option.value = '';
            option.disabled = true;
            option.textContent = 'No saved scenarios';
            select.replaceChildren(option);
        }
    } catch (error) {
        select.innerHTML = '<option value="" disabled>Error loading scenarios</option>';
    }
}

document.addEventListener('DOMContentLoaded', () => {
    window.navigateBackHome = navigateBackHome;
    document.getElementById('scenario-select')?.addEventListener('change', handleLoadScenario);
    document.getElementById('strategy-select')?.addEventListener('change', handleStrategyChange);
    document.getElementById('rl-model-select')?.addEventListener('change', handleSidebarRlModelChange);
    document.getElementById('load-scenario')?.addEventListener('click', handleLoadScenario);
    document.getElementById('run-simulation')?.addEventListener('click', handleRunSimulation);
    document.getElementById('step-simulation')?.addEventListener('click', handleStepSimulation);
    document.getElementById('pause-simulation')?.addEventListener('click', handlePauseSimulation);
    document.getElementById('resume-simulation')?.addEventListener('click', handleResumeSimulation);
    document.getElementById('replay-simulation')?.addEventListener('click', handleReplaySimulation);
    document.getElementById('reset-simulation')?.addEventListener('click', handleResetSimulation);
    document.querySelectorAll('.nav-item[data-view]').forEach(item => {
        item.addEventListener('click', () => showView(item.dataset.view));
    });
    document.getElementById('run-comparison')?.addEventListener('click', handleRunComparison);
    document.querySelectorAll('.strategy-chip[data-strategy]').forEach(card => {
        card.addEventListener('click', () => {
            const cards = [...document.querySelectorAll('.strategy-chip[data-strategy]')];
            const selected = card.getAttribute('aria-pressed') === 'true';
            if (selected && cards.filter(item => item.getAttribute('aria-pressed') === 'true').length === 1) return;
            card.setAttribute('aria-pressed', String(!selected));
            card.classList.toggle('is-selected', !selected);
        });
    });
    document.getElementById('rl-train-btn')?.addEventListener('click', handleStartRlTraining);
    document.getElementById('rl-stop-btn')?.addEventListener('click', handleStopRlTraining);
    document.getElementById('rl-eval-btn')?.addEventListener('click', handleEvaluateRl);
    document.getElementById('rl-benchmark-btn')?.addEventListener('click', handleRunRlBenchmark);
    document.getElementById('rl-save-btn')?.addEventListener('click', handleSaveRlModel);
    loadExperimentHistory();
    populateScenarioSelectors().catch(error => addEvent(`Error loading scenarios: ${error.message}`));
    refreshRlModels().catch(() => {});
    pollRlTrainingStatus().catch(() => {});
    checkBackendStatus();
    window.setInterval(checkBackendStatus, 5000);

    document.getElementById('launch-custom-scenario')?.addEventListener('click', () => {
        handleLaunchCustomScenario();
    });
    initializeScenarioBuilder();
    populateCustomScenarioDropdown();
    clearSimulationDisplay();
});

function showView(view) {
    const experiments = view === 'experiments';
    const scenarioBuilder = view === 'scenario-builder';
    const algorithms = view === 'algorithms' || view === 'learning';
    const workspaceView = experiments || scenarioBuilder || algorithms;
    document.getElementById('simulation-view')?.classList.toggle('hidden', workspaceView);
    document.getElementById('experiments-view')?.classList.toggle('hidden', !experiments);
    document.getElementById('algorithms-view')?.classList.toggle('hidden', !algorithms);
    document.getElementById('scenario-builder-view')?.classList.toggle('hidden', !scenarioBuilder);
    document.querySelector('.side-panel')?.classList.toggle('hidden', workspaceView);
    document.querySelectorAll('.nav-item[data-view]').forEach(item => {
        item.classList.toggle('active', item.dataset.view === (algorithms ? 'algorithms' : view));
    });
    const status = document.getElementById('info-status-text');
    if (!workspaceView && status) status.innerHTML = '<p>Simulation stopped</p>';
    if (algorithms) {
        refreshRlModels().catch(() => {});
        pollRlTrainingStatus().catch(() => {});
    }
}

function selectedStrategy() {
    return document.getElementById('strategy-select')?.value || 'full';
}

function selectedRlModelId() {
    const val = document.getElementById('rl-model-select')?.value;
    return val || null;
}

function selectedScenario() {
    return document.getElementById('scenario-select')?.value || '';
}

function syncSidebarRlModelVisibility() {
    const group = document.getElementById('rl-sidebar-model-group');
    if (group) group.classList.toggle('hidden', selectedStrategy() !== 'rl');
}

async function handleStrategyChange() {
    syncSidebarRlModelVisibility();
    if (selectedStrategy() === 'rl') {
        await refreshRlModels().catch(() => {});
    }
}

async function handleSidebarRlModelChange() {
    const modelId = selectedRlModelId();
    if (!modelId) return;
    try {
        await loadRlModel(modelId);
        await refreshRlModels();
        addEvent(`Loaded RL model '${modelId}'`);
    } catch (error) {
        addEvent(`Error loading RL model: ${error.message}`);
    }
}

async function checkBackendStatus() {
    const connected = await checkConnection();
    const dot = document.getElementById('api-status');
    const text = document.querySelector('.status-text');
    if (dot) dot.className = `status-dot ${connected ? 'connected' : 'disconnected'}`;
    if (text) text.textContent = connected ? 'Connected' : 'Disconnected';
}

function stopReplayPlayback() {
    if (replayPlaybackTimer !== null) {
        window.clearInterval(replayPlaybackTimer);
        replayPlaybackTimer = null;
    }
}

async function handleLoadScenario() {
    stopReplayPlayback();
    const name = selectedScenario();
    if (!name) return;
    if (selectedStrategy() === 'rl' && !selectedRlModelId()) {
        addEvent('Error: No RL model available. Train or select a model in Algorithms & Learning first.');
        return;
    }
    await request(async () => loadScenario(name, selectedStrategy(), 100, selectedRlModelId()), 'Scenario loaded');
}

async function handleRunSimulation() {
    stopReplayPlayback();
    if (selectedStrategy() === 'rl' && !selectedRlModelId()) {
        addEvent('Error: No RL model selected. Train or select a model in Algorithms & Learning first.');
        return;
    }
    await request(async () => simulateRun(100, selectedStrategy(), selectedRlModelId()), 'Simulation run completed');
}

async function handleStepSimulation() {
    stopReplayPlayback();
    if (selectedStrategy() === 'rl' && !selectedRlModelId()) {
        addEvent('Error: No RL model selected. Train or select a model in Algorithms & Learning first.');
        return;
    }
    await request(async () => simulateStep([], selectedStrategy(), selectedRlModelId()), 'Simulation stepped');
}

async function handlePauseSimulation() {
    stopReplayPlayback();
    await request(simulatePause, 'Simulation paused');
}

async function handleResumeSimulation() {
    await request(simulateResume, 'Simulation resumed');
}

async function handleResetSimulation() {
    stopReplayPlayback();
    await request(simulateReset, 'Simulation reset');
}

async function handleReplaySimulation() {
    stopReplayPlayback();
    try {
        const data = await getSimulationReplay();
        const snapshots = data.snapshots || [];
        if (!snapshots.length) return;
        const speed = Number.parseInt(document.getElementById('speed-select')?.value || '1', 10) || 1;
        const intervalMs = Math.max(40, Math.round(320 / speed));
        let index = 0;
        renderState(snapshots[0]);
        replayPlaybackTimer = window.setInterval(() => {
            index += 1;
            if (index >= snapshots.length) {
                stopReplayPlayback();
                addEvent(`Playback finished (${snapshots.length - 1} steps)`);
                return;
            }
            currentState = snapshots[index];
            renderState(currentState);
        }, intervalMs);
    } catch (error) {
        addEvent(`Replay error: ${error.message}`);
    }
}

async function handleRunComparison() {
    if (experimentRunning) return;
    const scenario = document.getElementById('experiment-scenario')?.value;
    if (!scenario) return;
    experimentStrategies = [...document.querySelectorAll('.strategy-chip[data-strategy]')]
        .filter(card => card.getAttribute('aria-pressed') === 'true')
        .map(card => card.dataset.strategy);
    if (!experimentStrategies.length) return;
    const includeRl = experimentStrategies.includes('rl');

    experimentRunning = true;
    setExperimentBusy(true);
    setExperimentProgress(`Running ${experimentStrategies.map(s => s.toUpperCase()).join(', ')} independently…`, true);
    try {
        const results = await runExperimentComparison(scenario, 100, includeRl, selectedRlModelId(), experimentStrategies);
        renderExperimentResults(results, scenario);
        setExperimentProgress('Comparison complete. Results loaded from the backend.', false);
        await loadExperimentHistory();
    } catch (error) {
        setExperimentProgress(`Comparison failed: ${error.message}`, false, true);
    } finally {
        experimentRunning = false;
        setExperimentBusy(false);
    }
}

function setExperimentBusy(busy) {
    const button = document.getElementById('run-comparison');
    if (button) {
        button.disabled = busy;
        button.textContent = busy ? 'Running…' : 'Run Comparison';
    }
    const selector = document.getElementById('experiment-scenario');
    if (selector) selector.disabled = busy;
}

function setExperimentProgress(message, running, error = false) {
    const copy = document.getElementById('experiment-progress-copy');
    const bar = document.getElementById('experiment-progress-bar');
    if (copy) copy.textContent = message;
    if (copy) copy.classList.toggle('progress-error', error);
    if (bar) bar.classList.toggle('is-running', running);
}

function orderedExperimentResults(results) {
    return experimentStrategies
        .filter(strategy => results?.[strategy])
        .map(strategy => ({ strategy, ...results[strategy] }));
}

function bestValue(results, definition) {
    if (!definition.direction || !results.length) return null;
    const values = results.map(result => Number(result[definition.key] ?? 0));
    return definition.direction === 'min' ? Math.min(...values) : Math.max(...values);
}

function comparisonDefinition(definition, results) {
    if (definition.key === 'successful_recoveries' && !results.some(result => Number(result.deadlocks_detected ?? 0) > 0)) {
        return { ...definition, direction: null };
    }
    return definition;
}

function comparisonStatus(results, definition) {
    const comparable = comparisonDefinition(definition, results);
    if (!comparable.direction || !results.length) return 'N/A';
    const values = results.map(result => Number(result[definition.key] ?? 0));
    const best = bestValue(results, comparable);
    if (values.every(value => value === values[0])) return 'SAME';
    return values.filter(value => value === best).length > 1 ? 'JOINT BEST' : 'BEST';
}

function formatMetricValue(result, definition) {
    const value = Number(result[definition.key] ?? 0);
    if (definition.key === 'completed_agents') {
        return `${value}/${result.total_agents ?? 0}`;
    }
    return definition.format(value);
}

function renderExperimentResults(results, scenario) {
    const ordered = orderedExperimentResults(results);
    const summary = document.getElementById('experiment-summary');
    if (summary) {
        summary.innerHTML = experimentMetricDefinitions.map(definition => {
            const comparable = comparisonDefinition(definition, ordered);
            const status = comparisonStatus(ordered, definition);
            const best = bestValue(ordered, comparable);
            const values = ordered.map(result => Number(result[definition.key] ?? 0));
            const representative = comparable.direction === 'max' ? Math.max(...values) : Math.min(...values);
            const winner = ordered.find(result => Number(result[definition.key] ?? 0) === representative);
            return `<div class="metric-card experiment-metric-card">
                <div class="metric-value">${definition.format(representative)}</div>
                <div class="metric-label">${definition.label}</div>
                <div class="metric-caption">${status}${best === null || status === 'SAME' || status === 'N/A' ? '' : ` · ${winner ? winner.strategy.toUpperCase() : '—'}`}</div>
            </div>`;
        }).join('');
    }

    const thead = document.querySelector('#experiment-table thead');
    if (thead) {
        thead.innerHTML = `<tr><th>Metric</th>${experimentStrategies.map(s => `<th>${s.toUpperCase()}</th>`).join('')}</tr>`;
    }
    const table = document.querySelector('#experiment-table tbody');
    if (table) {
        table.innerHTML = experimentMetricDefinitions.map(definition => {
            const comparable = comparisonDefinition(definition, ordered);
            const status = comparisonStatus(ordered, definition);
            const best = bestValue(ordered, comparable);
            const cells = experimentStrategies.map(strategy => {
                const result = results?.[strategy];
                if (!result) return '<td>—</td>';
                const value = Number(result[definition.key] ?? 0);
                const isBest = (status === 'BEST' || status === 'JOINT BEST') && best !== null && value === best;
                return `<td class="${isBest ? 'best-value' : ''}">${formatMetricValue(result, definition)}</td>`;
            }).join('');
            return `<tr><th scope="row"><span>${definition.label}</span><small class="metric-status">${status}</small></th>${cells}</tr>`;
        }).join('');
    }

    const charts = document.getElementById('experiment-charts');
    if (charts) {
        const chartDefinitions = [
            { key: 'current_step', label: 'Simulation steps', direction: 'min' },
            { key: 'total_path_length', label: 'Total path length', direction: 'min' },
            { key: 'deadlocks_detected', label: 'Deadlocks detected', direction: 'min' },
            { key: 'successful_recoveries', label: 'Successful recoveries', direction: null },
        ];
        charts.innerHTML = chartDefinitions.map(definition => {
            const max = Math.max(...ordered.map(result => Number(result[definition.key] ?? 0)), 1);
            const comparable = comparisonDefinition(definition, ordered);
            const status = comparisonStatus(ordered, definition);
            const best = bestValue(ordered, comparable);
            const bars = ordered.map(result => {
                const value = Number(result[definition.key] ?? 0);
                const width = Math.max(2, (value / max) * 100);
                const isBest = (status === 'BEST' || status === 'JOINT BEST') && best !== null && value === best;
                return `<div class="chart-row"><span class="strategy-label">${result.strategy.toUpperCase()}</span><div class="chart-track"><div class="chart-bar strategy-${result.strategy} ${isBest ? 'best-bar' : ''}" style="width:${width}%"></div></div><strong>${value}</strong></div>`;
            }).join('');
            return `<div class="mini-chart"><div class="mini-chart-title"><span>${definition.label}</span><small>${status}</small></div>${bars}</div>`;
        }).join('');
    }
}

async function loadExperimentHistory() {
    try {
        const data = await listExperimentResults();
        const history = document.getElementById('experiment-history-list');
        if (!history) return;
        const results = (data.results || []).slice(-8).reverse();
        history.innerHTML = results.length ? results.map(result => `<div class="history-row"><span>${result.scenario.replaceAll('_', ' ')}</span><span>${result.strategy.toUpperCase()}</span><span>${result.completed_agents}/${result.total_agents} complete</span><span>${result.current_step} steps</span></div>`).join('') : '<span class="table-empty">No experiment runs yet.</span>';
    } catch (error) {
        const history = document.getElementById('experiment-history-list');
        if (history) history.innerHTML = `<span class="table-empty">History unavailable: ${error.message}</span>`;
    }
}

async function request(operation, message) {
    setBusy(true);
    try {
        const state = await operation();
        if (message === 'Scenario loaded' || message === 'Simulation reset') clearEvents();
        currentState = state;
        renderState(state);
        addEvent(`${message} at step ${state.current_step}`);
    } catch (error) {
        addEvent(`Error: ${error.message}`);
    } finally {
        setBusy(false);
    }
}

function setBusy(busy) {
    const status = currentState?.status;
    const terminal = status === 'completed' || status === 'max_steps_reached' || status === 'failed';
    document.querySelectorAll('#simulation-view .btn-action').forEach(button => {
        if (button.id === 'pause-simulation') {
            button.disabled = busy || !currentState || status !== 'running';
        } else if (button.id === 'resume-simulation') {
            button.disabled = busy || !currentState || status !== 'paused';
        } else if (button.id === 'run-simulation' || button.id === 'step-simulation') {
            button.disabled = busy || !currentState || terminal || status === 'paused';
        } else if (button.id === 'replay-simulation') {
            button.disabled = busy || !currentState || (currentState.current_step ?? 0) < 1;
        } else {
            button.disabled = busy || (!currentState && button.id !== 'reset-simulation');
        }
    });
}

function renderState(state) {
    const width = state.grid_width || 10;
    const height = state.grid_height || 10;
    const canvas = document.getElementById('warehouseCanvas');
    const context = canvas?.getContext('2d');
    if (!canvas || !context) return;

    const cell = getGridCellSize(canvas, width, height);
    canvas.width = width * cell;
    canvas.height = height * cell;
    context.fillStyle = '#090909';
    context.fillRect(0, 0, canvas.width, canvas.height);

    drawCells(context, state.obstacles || [], cell, '#6b5260', '');
    (state.goals || []).forEach(goal => {
        drawCells(context, [goal], cell, goal.is_completed ? '#10b981' : '#2f7d5a', 'G');
    });
    (state.agents || []).forEach(agent => {
        const centerX = agent.position.x * cell + cell / 2;
        const centerY = agent.position.y * cell + cell / 2;
        context.beginPath();
        context.fillStyle = agent.status === 'completed' ? '#10b981' : '#c6a15b';
        context.arc(centerX, centerY, cell * 0.3, 0, Math.PI * 2);
        context.fill();
        context.fillStyle = '#090909';
        context.font = `bold ${Math.max(11, cell * 0.28)}px sans-serif`;
        context.textAlign = 'center';
        context.textBaseline = 'middle';
        context.fillText(agent.id.slice(-1), centerX, centerY);
    });

    drawGrid(context, width, height, cell);

    document.getElementById('empty-state').style.display = 'none';
    document.getElementById('scenario-name').textContent = state.scenario || 'Warehouse';
    document.getElementById('grid-dimensions').textContent = `${width}x${height} Grid`;
    document.getElementById('simulation-state').textContent = state.status || 'ready';
    setInfoSectionVisible('info-agents', state.agents.length > 0);
    setInfoSectionVisible('info-selected', false);
    document.getElementById('info-scenario-details')?.replaceChildren();
    const scenarioDetails = document.getElementById('info-scenario-details');
    if (scenarioDetails) {
        scenarioDetails.innerHTML = `<p>${width}x${height} grid<br>${state.agents.length} robots<br>${state.obstacles.length} obstacles<br>${state.goals.length} goals</p>`;
    }
    const agentsContent = document.getElementById('info-agents-content');
    if (agentsContent) {
        agentsContent.innerHTML = state.agents.map(agent => `<p>${agent.id}: (${agent.position.x}, ${agent.position.y}) → (${agent.goal.x}, ${agent.goal.y})<br><small>${agent.status}</small></p>`).join('');
    }
    const statusText = document.getElementById('info-status-text');
    if (statusText) {
        statusText.innerHTML = `<p>${state.status || 'ready'} · step ${state.current_step ?? 0}</p>`;
    }
    updateMetrics(state.metrics || {});
}

function getGridCellSize(canvas, width, height) {
    const wrapper = canvas.closest('.canvas-wrapper');
    const availableWidth = (wrapper?.clientWidth || 760) * 0.86;
    const availableHeight = (wrapper?.clientHeight || 500) * 0.86;
    const footprint = Math.min(availableWidth, availableHeight);
    return Math.max(32, Math.min(64, Math.floor(footprint / Math.max(width, height))));
}

function drawGrid(context, width, height, cell) {
    context.strokeStyle = '#303030';
    context.lineWidth = 1;
    for (let x = 0; x <= width; x += 1) {
        context.beginPath(); context.moveTo(x * cell, 0); context.lineTo(x * cell, height * cell); context.stroke();
    }
    for (let y = 0; y <= height; y += 1) {
        context.beginPath(); context.moveTo(0, y * cell); context.lineTo(width * cell, y * cell); context.stroke();
    }
}

function renderEmptyGrid() {
    const canvas = document.getElementById('warehouseCanvas');
    const context = canvas?.getContext('2d');
    if (!canvas || !context) return;
    const width = 10;
    const height = 10;
    const cell = getGridCellSize(canvas, width, height);
    canvas.width = width * cell;
    canvas.height = height * cell;
    context.fillStyle = '#090909';
    context.fillRect(0, 0, canvas.width, canvas.height);
    drawGrid(context, width, height, cell);
}

function clearSimulationDisplay() {
    renderEmptyGrid();
    const emptyState = document.getElementById('empty-state');
    if (emptyState) emptyState.style.display = '';
    const scenarioName = document.getElementById('scenario-name');
    if (scenarioName) scenarioName.textContent = 'No scenario loaded';
    const dimensions = document.getElementById('grid-dimensions');
    if (dimensions) dimensions.textContent = '10x10 Grid';
    const simulationState = document.getElementById('simulation-state');
    if (simulationState) simulationState.textContent = 'Stopped';
    setInfoSectionVisible('info-agents', false);
    setInfoSectionVisible('info-selected', false);
    document.getElementById('info-scenario-details')?.replaceChildren();
    document.getElementById('info-agents-content')?.replaceChildren();
    const statusText = document.getElementById('info-status-text');
    if (statusText) statusText.innerHTML = '<p>Simulation stopped</p>';
    updateMetrics({});
}

function setInfoSectionVisible(id, visible) {
    document.getElementById(id)?.classList.toggle('hidden', !visible);
}

function drawCells(context, items, cell, color, label) {
    items.forEach(item => {
        const x = item.position.x * cell + cell * 0.12;
        const y = item.position.y * cell + cell * 0.12;
        context.fillStyle = color;
        context.fillRect(x, y, cell * 0.76, cell * 0.76);
        if (label) {
            context.fillStyle = '#ffffff';
            context.font = `bold ${Math.max(11, cell * 0.3)}px sans-serif`;
            context.textAlign = 'center';
            context.textBaseline = 'middle';
            context.fillText(label, x + cell * 0.38, y + cell * 0.38);
        }
    });
}

function updateMetrics(metrics) {
    const values = {
        'total-steps': formatStep(metrics.total_steps || 0),
        'completed-agents': metrics.completed_agents || 0,
        'completion-rate': `${metrics.completion_rate || 0}%`,
        'waiting-agents': metrics.waiting_agents || 0,
        'blocked-agents': metrics.blocked_agents || 0,
        'blocked-events': metrics.blocked_events || 0,
        deadlocks: metrics.deadlocks_detected || 0,
        collisions: metrics.collisions_prevented || 0,
        'path-length': metrics.total_path_length || 0,
        recoveries: `${metrics.successful_recoveries || 0}/${metrics.recovery_attempts ?? metrics.deadlock_recovery_attempts ?? 0}`,
        'execution-time': `${Number(metrics.execution_time || 0).toFixed(3)}s`,
    };
    Object.entries(values).forEach(([id, value]) => {
        const element = document.getElementById(id);
        if (element) element.textContent = value;
    });
}

function addEvent(message) {
    const log = document.getElementById('event-log-body');
    if (!log) return;
    recentEvents.unshift(message);
    recentEvents = recentEvents.slice(0, 5);
    const entry = document.createElement('div');
    entry.textContent = message;
    log.prepend(entry);
    const recent = document.getElementById('info-events-content');
    if (recent) {
        recent.innerHTML = recentEvents.map(event => `<p>${event}</p>`).join('');
        setInfoSectionVisible('info-events', true);
    }
}

function clearEvents() {
    recentEvents = [];
    const log = document.getElementById('event-log-body');
    if (log) log.innerHTML = '<span>Select a scenario to begin simulation</span>';
    const recent = document.getElementById('info-events-content');
    if (recent) recent.innerHTML = '<p>No events</p>';
    setInfoSectionVisible('info-events', false);
}

/* ==========================================================================
   Reinforcement Learning (PPO) Controls, Training, Evaluation & Benchmarks
   ========================================================================== */

function setRlModelFeedback(message, isError = false) {
    const el = document.getElementById('rl-model-feedback');
    if (!el) return;
    el.textContent = message;
    el.classList.toggle('is-error', isError);
}

function requestDeleteRlModel(modelId) {
    const modal = document.getElementById('delete-rl-model-modal');
    const message = document.getElementById('delete-rl-model-message');
    const error = document.getElementById('delete-rl-model-error');
    if (!modal || !message) return;
    modal.dataset.modelId = modelId;
    message.textContent = `Delete '${modelId}' permanently? This action cannot be undone.`;
    if (error) error.textContent = '';
    modal.classList.remove('hidden');
    document.getElementById('cancel-delete-rl-model')?.focus();
}

function closeDeleteRlModelModal() {
    document.getElementById('delete-rl-model-modal')?.classList.add('hidden');
}

async function confirmDeleteRlModel() {
    const modal = document.getElementById('delete-rl-model-modal');
    const error = document.getElementById('delete-rl-model-error');
    const modelId = modal?.dataset.modelId || '';
    if (!modelId) return closeDeleteRlModelModal();
    try {
        await deleteRlModel(modelId);
        closeDeleteRlModelModal();
        await refreshRlModels();
        setRlModelFeedback(`Deleted checkpoint '${modelId}'.`, false);
    } catch (errorValue) {
        if (error) error.textContent = `Unable to delete '${modelId}': ${errorValue.message}`;
        setRlModelFeedback(`Failed to delete '${modelId}': ${errorValue.message}`, true);
    }
}

function updateDeviceBadge(data) {
    const badge = document.getElementById('rl-device-badge');
    if (!badge || !data) return;
    if (data.cuda_available) {
        const gpuName = data.cuda_device_name || 'CUDA GPU';
        badge.textContent = data.device === 'cpu' ? `CPU (${gpuName} available)` : `GPU: ${gpuName}`;
    } else {
        badge.textContent = `Device: ${String(data.device || 'cpu').toUpperCase()}`;
    }
}

function escapeHtml(value) {
    return String(value ?? '')
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#39;');
}

let lastEvalData = null;

async function refreshRlModels() {
    const data = await listRlModels();
    const models = data.models || [];
    const loadedId = data.loaded_model_id || (models[0]?.model_id ?? '');
    updateDeviceBadge(data);

    const sidebarSelect = document.getElementById('rl-model-select');
    if (sidebarSelect) {
        const previous = sidebarSelect.value;
        sidebarSelect.replaceChildren();
        if (!models.length) {
            const opt = document.createElement('option');
            opt.value = '';
            opt.textContent = 'No trained models';
            sidebarSelect.append(opt);
        } else {
            models.forEach(model => {
                const opt = document.createElement('option');
                opt.value = model.model_id;
                opt.textContent = `${model.model_name || model.model_id} (${model.scenario_name || 'mixed'}, ep ${model.episode ?? 0})`;
                sidebarSelect.append(opt);
            });
            sidebarSelect.value = models.some(m => m.model_id === previous) ? previous : loadedId;
        }
    }

    const badge = document.getElementById('rl-active-model-badge');
    if (badge) {
        badge.textContent = loadedId ? `Loaded: ${loadedId}` : 'No model loaded';
    }

    const loadedModel = models.find(m => m.model_id === loadedId);
    if (!lastEvalData && loadedModel?.eval_summary && Object.keys(loadedModel.eval_summary?.scenarios || {}).length) {
        renderRlEvalTable(loadedModel.eval_summary);
    }

    const listEl = document.getElementById('rl-models-list');
    if (listEl) {
        if (!models.length) {
            listEl.innerHTML = '<span class="table-empty">No saved checkpoints yet. Train a PPO policy to create one.</span>';
        } else {
            listEl.innerHTML = models.map(model => {
                const isLoaded = model.model_id === loadedId;
                const evalComp = model.eval_summary?.overall?.avg_completion_rate;
                const evalText = evalComp !== undefined ? ` · Eval ${evalComp}%` : '';
                const devText = model.device ? ` · ${String(model.device).toUpperCase()}` : '';
                const stepsText = model.total_timesteps ? ` · ${Number(model.total_timesteps).toLocaleString()} steps` : '';
                const safeId = escapeHtml(model.model_id);
                const safeName = escapeHtml(model.model_name || model.model_id);
                const safeScenario = escapeHtml(model.scenario_name || 'mixed');
                return `<div class="rl-model-item ${isLoaded ? 'is-loaded' : ''}">
                    <div class="rl-model-meta">
                        <div class="rl-model-title-row">
                            <strong>${safeName}</strong>
                            ${isLoaded ? '<span class="rl-active-pill">Active</span>' : ''}
                        </div>
                        <small>${safeScenario} · ep ${model.episode ?? 0}${stepsText}${devText}${evalText}</small>
                    </div>
                    <div class="rl-model-actions">
                        <button class="btn-action" type="button" data-rl-load="${safeId}">Load</button>
                        <button class="btn-action" type="button" data-rl-use="${safeId}">Simulate</button>
                        <button class="btn-action" type="button" data-rl-eval="${safeId}">Eval</button>
                        <button class="btn-action" type="button" data-rl-delete="${safeId}">Del</button>
                    </div>
                </div>`;
            }).join('');

            listEl.querySelectorAll('[data-rl-load]').forEach(btn => {
                btn.addEventListener('click', async () => {
                    const modelId = btn.dataset.rlLoad;
                    btn.disabled = true;
                    try {
                        const res = await loadRlModel(modelId);
                        await refreshRlModels();
                        setRlModelFeedback(`Loaded checkpoint '${modelId}'.`, false);
                        if (res.model?.eval_summary && Object.keys(res.model.eval_summary?.scenarios || {}).length) {
                            renderRlEvalTable(res.model.eval_summary);
                        }
                    } catch (error) {
                        setRlModelFeedback(`Failed to load '${modelId}': ${error.message}`, true);
                    } finally {
                        btn.disabled = false;
                    }
                });
            });
            listEl.querySelectorAll('[data-rl-use]').forEach(btn => {
                btn.addEventListener('click', async () => {
                    const modelId = btn.dataset.rlUse;
                    btn.disabled = true;
                    try {
                        await loadRlModel(modelId);
                        await refreshRlModels();
                        const stratSel = document.getElementById('strategy-select');
                        if (stratSel) stratSel.value = 'rl';
                        const modelSel = document.getElementById('rl-model-select');
                        if (modelSel) modelSel.value = modelId;
                        syncSidebarRlModelVisibility();
                        showView('simulation');
                        await handleLoadScenario();
                    } catch (error) {
                        setRlModelFeedback(`Failed to load '${modelId}' into simulation: ${error.message}`, true);
                    } finally {
                        btn.disabled = false;
                    }
                });
            });
            listEl.querySelectorAll('[data-rl-eval]').forEach(btn => {
                btn.addEventListener('click', async () => {
                    const modelId = btn.dataset.rlEval;
                    btn.disabled = true;
                    try {
                        await loadRlModel(modelId);
                        await refreshRlModels();
                        await evaluateSelectedRlModel(modelId);
                    } catch (error) {
                        setRlModelFeedback(`Failed to evaluate '${modelId}': ${error.message}`, true);
                    } finally {
                        btn.disabled = false;
                    }
                });
            });
            listEl.querySelectorAll('[data-rl-delete]').forEach(btn => {
                btn.addEventListener('click', async () => {
                    const modelId = btn.dataset.rlDelete;
                    requestDeleteRlModel(modelId);
                });
            });
        }
    }
}

async function handleSaveRlModel() {
    const input = document.getElementById('rl-save-name');
    const targetName = input?.value?.trim() || '';
    if (!targetName) {
        setRlModelFeedback('Enter a model name before saving.', true);
        input?.focus();
        return;
    }
    const sourceId = selectedRlModelId();
    const saveBtn = document.getElementById('rl-save-btn');
    if (saveBtn) saveBtn.disabled = true;
    try {
        const res = await saveRlModel(targetName, sourceId);
        await refreshRlModels();
        const savedId = res.model?.model_id || targetName;
        const modelSel = document.getElementById('rl-model-select');
        if (modelSel) modelSel.value = savedId;
        if (input) input.value = '';
        setRlModelFeedback(`Saved checkpoint as '${savedId}'.`, false);
    } catch (error) {
        setRlModelFeedback(`Save failed: ${error.message}`, true);
    } finally {
        if (saveBtn) saveBtn.disabled = false;
    }
}

async function handleStartRlTraining() {
    const episodes = Number.parseInt(document.getElementById('rl-episodes')?.value || '160', 10);
    const maxSteps = Number.parseInt(document.getElementById('rl-max-steps')?.value || '80', 10);
    const lr = Number.parseFloat(document.getElementById('rl-lr')?.value || '0.0005');
    const batchSize = Number.parseInt(document.getElementById('rl-batch-size')?.value || '128', 10);
    const rolloutSteps = Number.parseInt(document.getElementById('rl-rollout-steps')?.value || '512', 10);
    const ppoEpochs = Number.parseInt(document.getElementById('rl-ppo-epochs')?.value || '4', 10);
    const entropyCoef = Number.parseFloat(document.getElementById('rl-entropy-coef')?.value || '0.025');
    const seed = Number.parseInt(document.getElementById('rl-seed')?.value || '42', 10);

    if (!Number.isFinite(episodes) || episodes < 5 || episodes > 5000) {
        setRlProgress('Episodes must be between 5 and 5000.', false, true);
        return;
    }
    if (!Number.isFinite(lr) || lr <= 0 || lr > 0.1) {
        setRlProgress('Learning rate must be between 0 and 0.1.', false, true);
        return;
    }

    const payload = {
        model_name: document.getElementById('rl-model-name')?.value?.trim() || 'warehouse_ppo',
        scenario_name: document.getElementById('rl-train-scenario')?.value || 'mixed',
        total_episodes: episodes,
        max_steps_per_episode: maxSteps,
        learning_rate: lr,
        minibatch_size: batchSize,
        rollout_min_transitions: rolloutSteps,
        ppo_epochs: ppoEpochs,
        entropy_coef: entropyCoef,
        device: document.getElementById('rl-device')?.value || 'auto',
        seed,
    };
    setRlProgress(`Starting PPO training for '${payload.model_name}'...`, true);
    try {
        const status = await startRlTraining(payload);
        renderRlTrainingStatus(status);
        startRlPolling();
    } catch (error) {
        setRlProgress(`Training failed to start: ${error.message}`, false, true);
    }
}

async function handleStopRlTraining() {
    const stopBtn = document.getElementById('rl-stop-btn');
    if (stopBtn) stopBtn.disabled = true;
    setRlProgress('Stopping training safely and saving checkpoint...', true);
    try {
        const status = await stopRlTraining();
        renderRlTrainingStatus(status);
        await refreshRlModels();
    } catch (error) {
        setRlProgress(`Unable to stop training: ${error.message}`, false, true);
    }
}

function startRlPolling() {
    if (rlTrainingPollTimer !== null) return;
    rlTrainingPollTimer = window.setInterval(async () => {
        try {
            const status = await pollRlTrainingStatus();
            if (status.status !== 'running') {
                stopRlPolling();
                await refreshRlModels();
                if (status.eval_summary) {
                    renderRlEvalTable(status.eval_summary);
                }
            }
        } catch (_err) {
            stopRlPolling();
        }
    }, 800);
}

function stopRlPolling() {
    if (rlTrainingPollTimer !== null) {
        window.clearInterval(rlTrainingPollTimer);
        rlTrainingPollTimer = null;
    }
}

async function pollRlTrainingStatus() {
    const status = await getRlTrainingStatus();
    renderRlTrainingStatus(status);
    if (status.status === 'running') {
        startRlPolling();
    }
    return status;
}

function setRlProgress(message, running, error = false) {
    const copy = document.getElementById('rl-progress-copy');
    const bar = document.getElementById('rl-progress-bar');
    if (copy) {
        copy.textContent = message;
        copy.classList.toggle('progress-error', error);
    }
    if (bar) {
        bar.classList.toggle('is-running', running);
    }
}

function renderRlTrainingStatus(status) {
    const isRunning = status.status === 'running';
    const badge = document.getElementById('rl-training-badge');
    if (badge) badge.textContent = status.status ? status.status.toUpperCase() : 'IDLE';
    updateDeviceBadge(status);

    const trainBtn = document.getElementById('rl-train-btn');
    const stopBtn = document.getElementById('rl-stop-btn');
    if (trainBtn) trainBtn.disabled = isRunning;
    if (stopBtn) stopBtn.disabled = !isRunning;

    const pct = Number(status.progress_pct || 0);
    const bar = document.getElementById('rl-progress-bar');
    if (bar && !isRunning) {
        bar.classList.remove('is-running');
        bar.style.width = `${pct}%`;
    } else if (bar && isRunning) {
        bar.style.width = `${Math.max(4, pct)}%`;
    }

    const pctPill = document.getElementById('rl-progress-pct');
    if (pctPill) pctPill.textContent = `${Math.round(pct)}% Complete`;
    const tsPill = document.getElementById('rl-stat-timesteps');
    if (tsPill) tsPill.textContent = `${Number(status.total_timesteps || 0).toLocaleString()} timesteps`;

    const devLabel = String(status.device || 'cpu').toUpperCase();
    if (status.status === 'running') {
        setRlProgress(`Training '${status.model_name}' on ${status.scenario_name} [${devLabel}]: episode ${status.current_episode}/${status.total_episodes} (${pct}%)`, true);
    } else if (status.status === 'completed') {
        const bestNote = status.best_episode ? ` · best ep ${status.best_episode}` : '';
        setRlProgress(`Training complete for '${status.model_name}' on ${devLabel} (${status.total_timesteps} timesteps, ${Number(status.elapsed_sec || 0).toFixed(1)}s${bestNote}).`, false);
    } else if (status.status === 'stopped') {
        setRlProgress(`Training stopped safely at episode ${status.current_episode}/${status.total_episodes}. Checkpoint saved.`, false);
    } else if (status.status === 'failed') {
        setRlProgress(`Training failed: ${status.error || 'Unknown error'}`, false, true);
    }

    const latest = status.latest_episode;
    const statsMap = latest
        ? {
            'rl-stat-episode': `${status.current_episode}/${status.total_episodes}`,
            'rl-stat-completion': `${latest.completion_rate ?? 0}%`,
            'rl-stat-reward': `${Number(latest.episode_reward ?? 0).toFixed(2)}`,
            'rl-stat-steps': `${latest.episode_length ?? latest.steps ?? 0}`,
            'rl-stat-collisions': `${latest.collisions ?? 0}`,
            'rl-stat-deadlocks': `${latest.deadlocks ?? 0}`,
            'rl-stat-ploss': `${Number(latest.policy_loss ?? 0).toFixed(3)}`,
            'rl-stat-vloss': `${Number(latest.value_loss ?? 0).toFixed(3)}`,
            'rl-stat-entropy': `${Number(latest.entropy ?? 0).toFixed(3)}`,
            'rl-stat-elapsed': `${Number(status.elapsed_sec ?? latest.elapsed_sec ?? 0).toFixed(1)}s`,
        }
        : {
            'rl-stat-episode': `${status.current_episode ?? 0}/${status.total_episodes ?? 0}`,
            'rl-stat-completion': '0%',
            'rl-stat-reward': '0.0',
            'rl-stat-steps': '0',
            'rl-stat-collisions': '0',
            'rl-stat-deadlocks': '0',
            'rl-stat-ploss': '0.000',
            'rl-stat-vloss': '0.000',
            'rl-stat-entropy': '0.000',
            'rl-stat-elapsed': `${Number(status.elapsed_sec ?? 0).toFixed(1)}s`,
        };
    Object.entries(statsMap).forEach(([id, val]) => {
        const el = document.getElementById(id);
        if (el) el.textContent = val;
    });

    renderRlAnalytics(status);
    if (status.eval_summary && Object.keys(status.eval_summary?.scenarios || {}).length) {
        renderRlEvalTable(status.eval_summary);
    }
}

function buildChartPolyline(vals, minVal, maxVal, padLeft, plotW, padTop, plotH) {
    const span = Math.max(maxVal - minVal, 1e-6);
    return vals.map((v, i) => {
        const x = padLeft + (vals.length === 1 ? plotW / 2 : (i / (vals.length - 1)) * plotW);
        const y = padTop + plotH - ((v - minVal) / span) * plotH;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
    }).join(' ');
}

function computeMovingAverage(vals, windowSize) {
    return vals.map((_, idx) => {
        const start = Math.max(0, idx - windowSize + 1);
        const slice = vals.slice(start, idx + 1);
        return slice.reduce((acc, v) => acc + v, 0) / slice.length;
    });
}

function renderMetricSvgChart(containerId, metaId, history, options) {
    const container = document.getElementById(containerId);
    const metaEl = document.getElementById(metaId);
    if (!container) return;

    const vals = history.map(h => Number(options.accessor(h) ?? 0));
    if (!vals.length) {
        container.innerHTML = '';
        if (metaEl) metaEl.textContent = '—';
        return;
    }

    const decimals = options.decimals ?? 2;
    const unit = options.unit ?? '';
    const latest = vals[vals.length - 1];
    const minObserved = Math.min(...vals);
    const maxObserved = Math.max(...vals);

    let minVal = options.fixedMin !== undefined ? options.fixedMin : minObserved;
    let maxVal = options.fixedMax !== undefined ? options.fixedMax : maxObserved;
    if (Math.abs(maxVal - minVal) < 1e-6) {
        minVal = options.fixedMin !== undefined ? options.fixedMin : minVal - 1;
        maxVal = options.fixedMax !== undefined ? options.fixedMax : maxVal + 1;
    }

    const width = 460;
    const height = 176;
    const padLeft = 50;
    const padRight = 14;
    const padTop = 14;
    const padBottom = 24;
    const plotW = width - padLeft - padRight;
    const plotH = height - padTop - padBottom;

    const midVal = (minVal + maxVal) / 2;
    const yTop = padTop;
    const yMid = padTop + plotH / 2;
    const yBot = padTop + plotH;

    const rawPts = buildChartPolyline(vals, minVal, maxVal, padLeft, plotW, padTop, plotH);
    const showMa = Boolean(options.showMovingAvg && vals.length >= 4);
    const maWindow = Math.min(10, Math.max(3, Math.floor(vals.length / 4)));
    const maVals = showMa ? computeMovingAverage(vals, maWindow) : [];
    const maPts = showMa ? buildChartPolyline(maVals, minVal, maxVal, padLeft, plotW, padTop, plotH) : '';

    const lastX = padLeft + (vals.length === 1 ? plotW / 2 : plotW);
    const lastVal = showMa ? maVals[maVals.length - 1] : latest;
    const span = Math.max(maxVal - minVal, 1e-6);
    const lastY = padTop + plotH - ((lastVal - minVal) / span) * plotH;

    let zeroLine = '';
    if (options.showZeroLine && minVal < 0 && maxVal > 0) {
        const yZero = padTop + plotH - ((0 - minVal) / span) * plotH;
        zeroLine = `<line x1="${padLeft}" y1="${yZero.toFixed(1)}" x2="${width - padRight}" y2="${yZero.toFixed(1)}" stroke="#454545" stroke-dasharray="3,3" stroke-width="1"/>`;
    }

    const epStart = history[0]?.episode ?? 1;
    const epEnd = history[history.length - 1]?.episode ?? history.length;
    const epMid = history[Math.floor((history.length - 1) / 2)]?.episode ?? Math.ceil(history.length / 2);

    if (metaEl) {
        if (options.metaFormatter) {
            metaEl.textContent = options.metaFormatter(vals, latest, minObserved, maxObserved);
        } else {
            metaEl.textContent = `Latest: ${latest.toFixed(decimals)}${unit} · Range: ${minObserved.toFixed(decimals)} to ${maxObserved.toFixed(decimals)}${unit}`;
        }
    }

    container.innerHTML = `
        <svg viewBox="0 0 ${width} ${height}" aria-label="${escapeHtml(options.label)}">
            <line x1="${padLeft}" y1="${yTop}" x2="${width - padRight}" y2="${yTop}" stroke="#242424" stroke-width="1"/>
            <line x1="${padLeft}" y1="${yMid.toFixed(1)}" x2="${width - padRight}" y2="${yMid.toFixed(1)}" stroke="#242424" stroke-dasharray="2,3" stroke-width="1"/>
            <line x1="${padLeft}" y1="${yBot}" x2="${width - padRight}" y2="${yBot}" stroke="#353535" stroke-width="1"/>
            <line x1="${padLeft}" y1="${yTop}" x2="${padLeft}" y2="${yBot}" stroke="#353535" stroke-width="1"/>
            ${zeroLine}
            <text x="${padLeft - 6}" y="${yTop + 4}" text-anchor="end" fill="#8e8e8e" font-size="10">${maxVal.toFixed(decimals)}${unit}</text>
            <text x="${padLeft - 6}" y="${(yMid + 3).toFixed(1)}" text-anchor="end" fill="#777777" font-size="10">${midVal.toFixed(decimals)}${unit}</text>
            <text x="${padLeft - 6}" y="${yBot}" text-anchor="end" fill="#8e8e8e" font-size="10">${minVal.toFixed(decimals)}${unit}</text>
            <text x="${padLeft}" y="${height - 6}" text-anchor="start" fill="#8e8e8e" font-size="10">Ep ${epStart}</text>
            ${history.length >= 4 ? `<text x="${(padLeft + plotW / 2).toFixed(1)}" y="${height - 6}" text-anchor="middle" fill="#777777" font-size="10">Ep ${epMid}</text>` : ''}
            <text x="${width - padRight}" y="${height - 6}" text-anchor="end" fill="#8e8e8e" font-size="10">Ep ${epEnd}</text>
            <polyline fill="none" stroke="${options.color}" stroke-opacity="${showMa ? '0.38' : '1'}" stroke-width="${showMa ? '1.5' : '2.1'}" points="${rawPts}" />
            ${showMa ? `<polyline fill="none" stroke="${options.color}" stroke-width="2.3" points="${maPts}" />` : ''}
            <circle cx="${lastX.toFixed(1)}" cy="${lastY.toFixed(1)}" r="3.2" fill="${options.color}" />
        </svg>
        ${showMa ? `<div class="rl-chart-legend"><span style="color:${options.color};">— Episode value</span><span>— ${maWindow}-ep moving avg</span></div>` : ''}
    `;
}

function renderRlProgressSummaryCard(status, history) {
    const container = document.getElementById('rl-chart-progress');
    const metaEl = document.getElementById('rl-chart-progress-meta');
    if (!container) return;

    const currentEp = Number(status.current_episode ?? history.length ?? 0);
    const totalEp = Number(status.total_episodes ?? history.length ?? 0);
    const pct = Math.min(100, Math.max(0, Number(status.progress_pct ?? (totalEp ? (currentEp / totalEp) * 100 : 0))));
    const latest = history[history.length - 1] || status.latest_episode || {};

    if (metaEl) {
        metaEl.textContent = `${currentEp}/${totalEp} ep (${Math.round(pct)}%)`;
    }

    let trendMarkup = '<div class="rl-trend-note">Complete at least 2 episodes to compare early vs. recent training improvement.</div>';
    if (history.length >= 2) {
        const win = Math.max(1, Math.min(10, Math.floor(history.length / 2)));
        const early = history.slice(0, win);
        const recent = history.slice(-win);
        const avg = (arr, fn) => arr.reduce((sum, item) => sum + Number(fn(item) ?? 0), 0) / arr.length;
        const earlyRew = avg(early, h => h.episode_reward);
        const recentRew = avg(recent, h => h.episode_reward);
        const rewDelta = recentRew - earlyRew;
        const earlyComp = avg(early, h => h.completion_rate);
        const recentComp = avg(recent, h => h.completion_rate);
        const compDelta = recentComp - earlyComp;
        const rewSign = rewDelta >= 0 ? '+' : '';
        const compSign = compDelta >= 0 ? '+' : '';
        trendMarkup = `
            <div class="rl-trend-grid">
                <div class="rl-trend-item">
                    <small>Reward Trend (First ${win} vs Last ${win} ep)</small>
                    <strong class="${rewDelta >= 0 ? 'trend-pos' : 'trend-neg'}">${earlyRew.toFixed(1)} → ${recentRew.toFixed(1)} (${rewSign}${rewDelta.toFixed(1)})</strong>
                </div>
                <div class="rl-trend-item">
                    <small>Completion Trend (First ${win} vs Last ${win} ep)</small>
                    <strong class="${compDelta >= 0 ? 'trend-pos' : 'trend-neg'}">${earlyComp.toFixed(1)}% → ${recentComp.toFixed(1)}% (${compSign}${compDelta.toFixed(1)}%)</strong>
                </div>
            </div>
        `;
    }

    container.innerHTML = `
        <div class="rl-progress-card-body">
            <div class="rl-progress-mini-track">
                <div class="rl-progress-mini-fill" style="width:${pct.toFixed(1)}%"></div>
            </div>
            <dl class="rl-progress-kv">
                <div><dt>Episodes</dt><dd>${currentEp} / ${totalEp}</dd></div>
                <div><dt>Timesteps</dt><dd>${Number(status.total_timesteps || latest.total_timesteps || 0).toLocaleString()}</dd></div>
                <div><dt>Best Episode</dt><dd>${status.best_episode ? `Ep ${status.best_episode}` : '—'}</dd></div>
                <div><dt>Latest Entropy</dt><dd>${Number(latest.entropy ?? 0).toFixed(3)}</dd></div>
                <div><dt>Latest Collisions</dt><dd>${latest.collisions ?? 0}</dd></div>
                <div><dt>Latest Deadlocks</dt><dd>${latest.deadlocks ?? 0}</dd></div>
            </dl>
            ${trendMarkup}
        </div>
    `;
}

function renderRlAnalytics(status) {
    const history = status?.history || [];
    const emptyEl = document.getElementById('rl-analytics-empty');
    const gridEl = document.getElementById('rl-analytics-grid');
    if (!emptyEl || !gridEl) return;

    if (!history.length) {
        emptyEl.classList.remove('hidden');
        gridEl.classList.add('hidden');
        return;
    }

    emptyEl.classList.add('hidden');
    gridEl.classList.remove('hidden');

    renderMetricSvgChart('rl-chart-reward', 'rl-chart-reward-meta', history, {
        label: 'Episode Reward Curve',
        accessor: h => h.episode_reward,
        color: '#d4ad62',
        decimals: 1,
        showMovingAvg: true,
        showZeroLine: true,
        metaFormatter: (vals, latest, _min, max) => `Latest: ${latest.toFixed(1)} · Best: ${max.toFixed(1)}`,
    });

    renderMetricSvgChart('rl-chart-completion', 'rl-chart-completion-meta', history, {
        label: 'Task Completion Rate Over Time',
        accessor: h => h.completion_rate,
        color: '#10b981',
        fixedMin: 0,
        fixedMax: 100,
        unit: '%',
        decimals: 0,
        showMovingAvg: true,
        metaFormatter: (vals, latest) => {
            const tail = vals.slice(-Math.min(5, vals.length));
            const tailAvg = tail.reduce((a, b) => a + b, 0) / tail.length;
            return `Latest: ${latest.toFixed(0)}% · Last ${tail.length} Avg: ${tailAvg.toFixed(1)}%`;
        },
    });

    renderMetricSvgChart('rl-chart-ploss', 'rl-chart-ploss-meta', history, {
        label: 'Policy Loss',
        accessor: h => h.policy_loss,
        color: '#60a5fa',
        decimals: 4,
        showMovingAvg: false,
        showZeroLine: true,
    });

    renderMetricSvgChart('rl-chart-vloss', 'rl-chart-vloss-meta', history, {
        label: 'Value Loss',
        accessor: h => h.value_loss,
        color: '#f59e0b',
        fixedMin: 0,
        decimals: 2,
        showMovingAvg: true,
    });

    renderMetricSvgChart('rl-chart-length', 'rl-chart-length-meta', history, {
        label: 'Episode Length',
        accessor: h => h.episode_length ?? h.steps,
        color: '#a78bfa',
        fixedMin: 0,
        decimals: 0,
        showMovingAvg: true,
        metaFormatter: (vals, latest) => {
            const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
            return `Latest: ${Math.round(latest)} steps · Avg: ${avg.toFixed(1)} steps`;
        },
    });

    renderRlProgressSummaryCard(status, history);
}

async function evaluateSelectedRlModel(modelId = selectedRlModelId()) {
    const evalBtn = document.getElementById('rl-eval-btn');
    if (evalBtn) evalBtn.disabled = true;
    setRlProgress('Evaluating RL policy across warehouse scenarios...', true);
    try {
        const res = await evaluateRlPolicy({ model_id: modelId, episodes_per_scenario: 1, max_steps: 100 });
        renderRlEvalTable(res);
        setRlProgress(`Evaluation complete for '${res.model_id}': avg completion ${res.overall?.avg_completion_rate ?? 0}%.`, false);
        setRlModelFeedback(`Evaluated '${res.model_id}' (${res.overall?.avg_completion_rate ?? 0}% avg completion).`, false);
    } catch (error) {
        setRlProgress(`Evaluation failed: ${error.message}`, false, true);
        setRlModelFeedback(`Evaluation failed: ${error.message}`, true);
    } finally {
        if (evalBtn) evalBtn.disabled = false;
    }
}

async function handleEvaluateRl() {
    await evaluateSelectedRlModel(selectedRlModelId());
}

function renderRlEvalTable(evalData) {
    lastEvalData = evalData;
    const tbody = document.querySelector('#rl-eval-table tbody');
    const overallBadge = document.getElementById('rl-eval-overall-badge');
    const summaryContainer = document.getElementById('rl-eval-summary-cards');
    const chartsContainer = document.getElementById('rl-eval-charts');

    const overall = evalData?.overall;
    if (overallBadge) {
        overallBadge.textContent = overall
            ? `Overall: ${overall.avg_completion_rate ?? 0}% · ${overall.avg_steps ?? 0} steps`
            : '';
    }

    if (summaryContainer) {
        if (overall) {
            summaryContainer.classList.remove('hidden');
            summaryContainer.innerHTML = `
                <div class="metric-card"><div class="metric-value">${overall.avg_completion_rate ?? 0}%</div><div class="metric-label">Avg Completion</div></div>
                <div class="metric-card"><div class="metric-value">${overall.avg_steps ?? 0}</div><div class="metric-label">Avg Steps</div></div>
                <div class="metric-card"><div class="metric-value">${Number(overall.avg_reward ?? 0).toFixed(2)}</div><div class="metric-label">Avg Reward</div></div>
                <div class="metric-card"><div class="metric-value">${overall.avg_collisions ?? 0}</div><div class="metric-label">Avg Collisions</div></div>
                <div class="metric-card"><div class="metric-value">${overall.avg_deadlocks ?? 0}</div><div class="metric-label">Avg Deadlocks</div></div>
                <div class="metric-card"><div class="metric-value">${overall.avg_recoveries ?? 0}</div><div class="metric-label">Avg Recoveries</div></div>
            `;
        } else {
            summaryContainer.classList.add('hidden');
            summaryContainer.innerHTML = '';
        }
    }

    const scenarios = evalData?.scenarios || {};
    const entries = Object.entries(scenarios);
    if (tbody) {
        if (!entries.length) {
            tbody.innerHTML = '<tr><td colspan="7" class="table-empty">No evaluation data available.</td></tr>';
        } else {
            tbody.innerHTML = entries.map(([name, stats]) => `
                <tr>
                    <th scope="row">${escapeHtml(name)}</th>
                    <td class="${Number(stats.avg_completion_rate) >= 100 ? 'best-value' : ''}">${stats.avg_completion_rate}%</td>
                    <td>${stats.avg_steps}</td>
                    <td>${Number(stats.avg_reward ?? 0).toFixed(2)}</td>
                    <td>${stats.avg_collisions}</td>
                    <td>${stats.avg_deadlocks}</td>
                    <td>${stats.avg_recoveries ?? 0}</td>
                </tr>
            `).join('');
        }
    }

    if (chartsContainer) {
        if (!entries.length) {
            chartsContainer.innerHTML = '<div class="chart-empty">Evaluation charts appear after running Evaluate Policy.</div>';
            return;
        }
        const maxSteps = Math.max(...entries.map(([, s]) => Number(s.avg_steps ?? 0)), 1);
        const rewardVals = entries.map(([, s]) => Number(s.avg_reward ?? 0));
        const minReward = Math.min(...rewardVals, 0);
        const maxReward = Math.max(...rewardVals, 1);
        const rewardSpan = Math.max(maxReward - minReward, 1e-6);

        const compRows = entries.map(([name, s]) => {
            const val = Number(s.avg_completion_rate ?? 0);
            const width = Math.max(2, Math.min(100, val));
            return `<div class="rl-eval-chart-row"><span class="strategy-label" title="${escapeHtml(name)}">${escapeHtml(name)}</span><div class="chart-track"><div class="chart-bar" style="width:${width}%;background:#10b981;"></div></div><strong>${val}%</strong></div>`;
        }).join('');

        const stepRows = entries.map(([name, s]) => {
            const val = Number(s.avg_steps ?? 0);
            const width = Math.max(2, (val / maxSteps) * 100);
            return `<div class="rl-eval-chart-row"><span class="strategy-label" title="${escapeHtml(name)}">${escapeHtml(name)}</span><div class="chart-track"><div class="chart-bar" style="width:${width}%;background:#60a5fa;"></div></div><strong>${val}</strong></div>`;
        }).join('');

        const rewardRows = entries.map(([name, s]) => {
            const val = Number(s.avg_reward ?? 0);
            const width = Math.max(4, ((val - minReward) / rewardSpan) * 100);
            return `<div class="rl-eval-chart-row"><span class="strategy-label" title="${escapeHtml(name)}">${escapeHtml(name)}</span><div class="chart-track"><div class="chart-bar" style="width:${width}%;background:#d4ad62;"></div></div><strong>${val.toFixed(1)}</strong></div>`;
        }).join('');

        chartsContainer.innerHTML = `
            <div class="mini-chart">
                <div class="mini-chart-title"><span>Completion Rate by Layout</span><small>MAX 100%</small></div>
                ${compRows}
            </div>
            <div class="mini-chart">
                <div class="mini-chart-title"><span>Simulation Steps by Layout</span><small>STEPS</small></div>
                ${stepRows}
            </div>
            <div class="mini-chart">
                <div class="mini-chart-title"><span>Episode Reward by Layout</span><small>REWARD</small></div>
                ${rewardRows}
            </div>
        `;
    }
}

function parseBenchmarkSeeds() {
    const raw = document.getElementById('rl-bench-seeds')?.value || '101, 202, 303';
    const parsed = raw.split(',').map(s => Number.parseInt(s.trim(), 10)).filter(n => Number.isInteger(n) && n >= 0);
    return parsed.length ? parsed : [101, 202, 303];
}

async function handleRunRlBenchmark() {
    const modelId = selectedRlModelId();
    const benchBtn = document.getElementById('rl-benchmark-btn');
    const seeds = parseBenchmarkSeeds();
    const maxSteps = Number.parseInt(document.getElementById('rl-bench-max-steps')?.value || '100', 10) || 100;
    if (benchBtn) benchBtn.disabled = true;
    setRlProgress(`Running standardized benchmark across all layouts and seeds [${seeds.join(', ')}]...`, true);
    try {
        const data = await runRlBenchmark({
            unseen_seeds: seeds,
            max_steps: Math.max(10, Math.min(500, maxSteps)),
            rl_model_id: modelId,
        });
        renderRlBenchmarkResults(data);
        setRlProgress(`Benchmark complete across ${data.layouts?.length ?? 0} layouts & unseen seeds.`, false);
    } catch (error) {
        setRlProgress(`Benchmark failed: ${error.message}`, false, true);
    } finally {
        if (benchBtn) benchBtn.disabled = false;
    }
}

function renderRlBenchmarkResults(data) {
    const summaryContainer = document.getElementById('rl-benchmark-summary');
    const summaryMap = data?.summary_by_strategy || {};
    const strategies = data?.strategies || Object.keys(summaryMap);
    const rlStats = summaryMap.rl;

    if (summaryContainer && rlStats) {
        summaryContainer.innerHTML = `
            <div class="metric-card"><div class="metric-value">${rlStats.avg_task_completion_rate}% ± ${rlStats.std_task_completion_rate ?? 0}</div><div class="metric-label">RL Completion</div></div>
            <div class="metric-card"><div class="metric-value">${rlStats.avg_makespan} ± ${rlStats.std_makespan ?? 0}</div><div class="metric-label">RL Makespan</div></div>
            <div class="metric-card"><div class="metric-value">${rlStats.avg_deadlocks_detected ?? 0} / ${rlStats.avg_deadlock_events ?? 0}</div><div class="metric-label">RL Deadlocks / Events</div></div>
            <div class="metric-card"><div class="metric-value">${rlStats.avg_throughput}</div><div class="metric-label">RL Throughput</div></div>
        `;
    }

    const tbody = document.querySelector('#rl-benchmark-table tbody');
    if (!tbody) return;
    if (!strategies.length) {
        tbody.innerHTML = '<tr><td colspan="9" class="table-empty">No benchmark rows returned.</td></tr>';
        return;
    }

    const bestComp = Math.max(...strategies.map(s => Number(summaryMap[s]?.avg_task_completion_rate ?? 0)));
    tbody.innerHTML = strategies.map(strat => {
        const s = summaryMap[strat];
        if (!s) return '';
        const isBest = Number(s.avg_task_completion_rate) === bestComp;
        const pathLen = s.avg_total_path_length ?? s.avg_total_path_cost ?? 0;
        const pathStd = s.std_total_path_length ?? s.std_total_path_cost ?? 0;
        return `<tr>
            <th scope="row">${strat.toUpperCase()}</th>
            <td class="${isBest ? 'best-value' : ''}">${s.avg_task_completion_rate}% ± ${s.std_task_completion_rate ?? 0} (${s.solved_all_count}/${s.num_runs})</td>
            <td>${s.avg_makespan} ± ${s.std_makespan ?? 0}</td>
            <td>${pathLen} ± ${pathStd}</td>
            <td>${s.avg_collision_count} ± ${s.std_collision_count ?? 0}</td>
            <td>${s.avg_deadlocks_detected ?? 0} / ${s.avg_deadlock_events ?? 0}</td>
            <td>${s.avg_successful_recoveries ?? 0} / ${s.avg_recovery_attempts ?? 0}</td>
            <td>${s.avg_waiting_time} ± ${s.std_waiting_time ?? 0}</td>
            <td>${s.avg_throughput}</td>
        </tr>`;
    }).join('');

    const chartBox = document.getElementById('rl-benchmark-charts');
    if (chartBox) {
        const defs = [
            { key: 'avg_task_completion_rate', label: 'Completion Rate (%)', direction: 'max' },
            { key: 'avg_makespan', label: 'Avg Makespan (steps)', direction: 'min' },
            { key: 'avg_waiting_time', label: 'Avg Waiting Time (steps/robot)', direction: 'min' },
            { key: 'avg_throughput', label: 'Throughput (completed/step)', direction: 'max' },
        ];
        chartBox.innerHTML = defs.map(def => {
            const vals = strategies.map(s => Number(summaryMap[s]?.[def.key] ?? 0));
            const max = Math.max(...vals, 0.0001);
            const bestVal = def.direction === 'max' ? Math.max(...vals) : Math.min(...vals);
            const bars = strategies.map(strat => {
                const s = summaryMap[strat];
                if (!s) return '';
                const val = Number(s[def.key] ?? 0);
                const width = Math.max(2, (val / max) * 100);
                const isBest = val === bestVal;
                return `<div class="chart-row"><span class="strategy-label">${strat.toUpperCase()}</span><div class="chart-track"><div class="chart-bar strategy-${strat} ${isBest ? 'best-bar' : ''}" style="width:${width}%"></div></div><strong>${val}</strong></div>`;
            }).join('');
            return `<div class="mini-chart"><div class="mini-chart-title"><span>${def.label}</span><small>${def.direction.toUpperCase()}</small></div>${bars}</div>`;
        }).join('');
    }
}
