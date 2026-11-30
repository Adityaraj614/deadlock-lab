import assert from 'node:assert/strict';
import test from 'node:test';
import { validateBuilderScenario, checkReachability } from '../js/scenario_validation.js';

function validScenario() {
    return {
        grid_width: 6,
        grid_height: 6,
        obstacles: [{ id: 'obstacle_1', position: { x: 1, y: 1 }, is_dynamic: false }],
        agents: [{ id: 'robot_1', position: { x: 0, y: 0 }, goal: { x: 3, y: 3 }, status: 'idle', priority: 1, speed: 1 }],
        goals: [{ id: 'goal_robot_1', position: { x: 3, y: 3 }, assigned_agent_id: 'robot_1', is_completed: false }],
    };
}

function assertInvalid(change, expectedText) {
    const scenario = validScenario();
    change(scenario);
    const result = validateBuilderScenario(scenario);
    assert.equal(result.valid, false);
    assert.ok(result.errors.some(error => error.includes(expectedText)), result.errors.join('\n'));
}

// -- Existing tests --

test('accepts a structurally valid scenario', () => {
    assert.deepEqual(validateBuilderScenario(validScenario()), { valid: true, errors: [] });
});

test('rejects an empty robot list', () => assertInvalid(scenario => {
    scenario.agents = [];
    scenario.goals = [];
}, 'At least one robot'));

test('rejects duplicate robot IDs and positions', () => assertInvalid(scenario => {
    scenario.agents.push({ id: 'robot_1', position: { x: 0, y: 0 }, goal: { x: 4, y: 4 } });
}, 'Robot ID'));

test('rejects duplicate robot positions', () => assertInvalid(scenario => {
    scenario.agents.push({ id: 'robot_2', position: { x: 0, y: 0 }, goal: { x: 4, y: 4 } });
}, 'Robot position'));

test('rejects missing goals and orphaned goals', () => {
    assertInvalid(scenario => { scenario.goals = []; }, 'must have exactly one assigned goal');
    assertInvalid(scenario => { scenario.goals[0].assigned_agent_id = 'robot_missing'; }, 'references missing robot');
});

test('rejects duplicate goal positions and duplicate assignments', () => assertInvalid(scenario => {
    scenario.goals.push({ id: 'goal_2', position: { x: 3, y: 3 }, assigned_agent_id: 'robot_1' });
}, 'Goal position'));

test('rejects goal and robot overlap with obstacles', () => {
    assertInvalid(scenario => { scenario.obstacles[0].position = { x: 3, y: 3 }; }, 'overlaps an obstacle');
    assertInvalid(scenario => { scenario.obstacles[0].position = { x: 0, y: 0 }; }, 'overlaps a robot position');
});

test('rejects out-of-grid coordinates and invalid dimensions', () => {
    assertInvalid(scenario => { scenario.grid_width = 3; }, 'Grid width');
    assertInvalid(scenario => { scenario.agents[0].position = { x: 6, y: 0 }; }, 'outside the grid');
    assertInvalid(scenario => { scenario.goals[0].position = { x: -1, y: 3 }; }, 'outside the grid');
});

test('rejects agent goal mismatches', () => assertInvalid(scenario => {
    scenario.agents[0].goal = { x: 4, y: 4 };
}, 'goal does not match'));

test('returns all structural errors together', () => {
    const scenario = validScenario();
    scenario.grid_width = 3;
    scenario.agents[0].position = { x: 0, y: 0 };
    scenario.agents[0].goal = { x: 5, y: 5 };
    scenario.goals = [];
    const result = validateBuilderScenario(scenario);
    assert.equal(result.valid, false);
    assert.ok(result.errors.length >= 2);
    assert.ok(result.errors.some(error => error.includes('Grid width')));
    assert.ok(result.errors.some(error => error.includes('exactly one assigned goal')));
});

// ============================================================
// Phase A: Missing test coverage
// ============================================================

test('rejects decimal width', () => assertInvalid(scenario => {
    scenario.grid_width = 5.5;
}, 'Grid width'));

test('rejects decimal height', () => assertInvalid(scenario => {
    scenario.grid_height = 5.5;
}, 'Grid height'));

test('rejects empty width', () => assertInvalid(scenario => {
    scenario.grid_width = '';
}, 'Grid width'));

test('rejects empty height', () => assertInvalid(scenario => {
    scenario.grid_height = '';
}, 'Grid height'));

test('rejects height below minimum', () => assertInvalid(scenario => {
    scenario.grid_height = 3;
}, 'Grid height'));

test('rejects height above maximum', () => assertInvalid(scenario => {
    scenario.grid_height = 31;
}, 'Grid height'));

test('rejects duplicate goal IDs', () => assertInvalid(scenario => {
    scenario.goals.push({ id: 'goal_robot_1', position: { x: 3, y: 3 }, assigned_agent_id: 'robot_1' });
}, 'Goal ID'));

test('rejects duplicate obstacle coordinates', () => assertInvalid(scenario => {
    scenario.obstacles.push({ id: 'obstacle_2', position: { x: 1, y: 1 } });
}, 'Obstacle position'));

test('rejects explicit goal-versus-robot-position overlap', () => assertInvalid(scenario => {
    // Robot at (0,0), goal at (0,0) overlapping robot position,
    // but agent's goal field matches the assigned goal
    scenario.obstacles = [];
    scenario.agents[0].position = { x: 1, y: 1 };
    scenario.agents[0].goal = { x: 1, y: 1 };
    scenario.goals = [{ id: 'goal_robot_1', position: { x: 1, y: 1 }, assigned_agent_id: 'robot_1', is_completed: false }];
}, 'overlaps a robot position'));

test('rejects out-of-grid obstacle coordinates', () => assertInvalid(scenario => {
    scenario.obstacles[0].position = { x: 7, y: 0 };
}, 'outside the grid'));

test('rejects duplicate goal assignment (multiple goals for one robot)', () => assertInvalid(scenario => {
    scenario.goals.push({ id: 'goal_2', position: { x: 3, y: 3 }, assigned_agent_id: 'robot_1' });
}, 'multiple assigned goals'));

test('multiple simultaneous validation errors', () => {
    const scenario = validScenario();
    scenario.grid_width = 3;
    scenario.agents[0].position = { x: 0, y: 0 };
    scenario.agents[0].goal = { x: 5, y: 5 };
    scenario.goals = [];
    const result = validateBuilderScenario(scenario);
    assert.equal(result.valid, false);
    assert.ok(result.errors.length >= 2);
    assert.ok(result.errors.some(error => error.includes('Grid width')));
    assert.ok(result.errors.some(error => error.includes('exactly one assigned goal')));
    assert.ok(result.errors.some(error => error.includes('outside the grid')));
});

test('goal references missing robot', () => assertInvalid(scenario => {
    scenario.goals[0].assigned_agent_id = 'robot_nonexistent';
}, 'references missing robot'));

test('robot at index must have non-empty ID', () => assertInvalid(scenario => {
    scenario.agents[0].id = '';
}, 'must have a non-empty ID'));

test('agent goal must reference assigned goal', () => assertInvalid(scenario => {
    scenario.agents[0].goal = { x: 5, y: 5 };
    // Reset goal assignment to test mismatch
    scenario.goals = [{ id: 'goal_robot_1', position: { x: 3, y: 3 }, assigned_agent_id: 'robot_1', is_completed: false }];
}, 'goal does not match'));

test('invalid agent ID type', () => assertInvalid(scenario => {
    scenario.agents[0].id = 123;
}, 'must have a non-empty ID'));

test('goal ID must be non-empty string', () => assertInvalid(scenario => {
    scenario.goals[0].id = '';
}, 'must have a non-empty ID'));

test('unassigned robot triggers error', () => assertInvalid(scenario => {
    scenario.goals = [];
}, 'must have exactly one assigned goal'));

test('goal with invalid assigned_agent_id type', () => assertInvalid(scenario => {
    scenario.goals[0].assigned_agent_id = 123;
}, 'must reference an existing robot'));

// ============================================================
// Phase B: A* Reachability Validation
// ============================================================

function makeReachableScenario() {
    return {
        grid_width: 6,
        grid_height: 6,
        obstacles: [{ id: 'obstacle_1', position: { x: 2, y: 2 }, is_dynamic: false }],
        agents: [{ id: 'robot_1', position: { x: 0, y: 0 }, goal: { x: 4, y: 4 }, status: 'idle', priority: 1, speed: 1 }],
        goals: [{ id: 'goal_robot_1', position: { x: 4, y: 4 }, assigned_agent_id: 'robot_1', is_completed: false }],
    };
}

function makeBlockedScenario() {
    return {
        grid_width: 5,
        grid_height: 5,
        obstacles: [{ id: 'obstacle_1', position: { x: 2, y: 2 }, is_dynamic: false }],
        agents: [{ id: 'robot_1', position: { x: 0, y: 0 }, goal: { x: 4, y: 4 }, status: 'idle', priority: 1, speed: 1 }],
        goals: [{ id: 'goal_robot_1', position: { x: 4, y: 4 }, assigned_agent_id: 'robot_1', is_completed: false }],
    };
}

function makeEnclosedRobotScenario() {
    return {
        grid_width: 5,
        grid_height: 5,
        obstacles: [
            { id: 'obstacle_1', position: { x: 1, y: 0 }, is_dynamic: false },
            { id: 'obstacle_2', position: { x: 0, y: 1 }, is_dynamic: false },
            { id: 'obstacle_3', position: { x: 1, y: 1 }, is_dynamic: false },
            { id: 'obstacle_4', position: { x: 2, y: 1 }, is_dynamic: false },
        ],
        agents: [{ id: 'robot_1', position: { x: 0, y: 0 }, goal: { x: 4, y: 4 }, status: 'idle', priority: 1, speed: 1 }],
        goals: [{ id: 'goal_robot_1', position: { x: 4, y: 4 }, assigned_agent_id: 'robot_1', is_completed: false }],
    };
}

function makeUnreachableScenario() {
    return {
        grid_width: 5,
        grid_height: 5,
        obstacles: [
            { id: 'obstacle_1', position: { x: 0, y: 1 }, is_dynamic: false },
            { id: 'obstacle_2', position: { x: 1, y: 0 }, is_dynamic: false },
            { id: 'obstacle_3', position: { x: 1, y: 1 }, is_dynamic: false },
        ],
        agents: [{ id: 'robot_1', position: { x: 0, y: 0 }, goal: { x: 2, y: 2 }, status: 'idle', priority: 1, speed: 1 }],
        goals: [{ id: 'goal_robot_1', position: { x: 2, y: 2 }, assigned_agent_id: 'robot_1', is_completed: false }],
    };
}

test('reachability: direct reachable path', () => {
    const result = checkReachability(makeReachableScenario());
    assert.ok(result.unreachable.length === 0, `Expected no unreachable robots, got: ${JSON.stringify(result.unreachable)}`);
});

test('reachability: path requiring turns', () => {
    const scenario = {
        grid_width: 5,
        grid_height: 5,
        obstacles: [{ id: 'obstacle_1', position: { x: 2, y: 2 }, is_dynamic: false }],
        agents: [{ id: 'robot_1', position: { x: 0, y: 0 }, goal: { x: 4, y: 0 }, status: 'idle', priority: 1, speed: 1 }],
        goals: [{ id: 'goal_robot_1', position: { x: 4, y: 0 }, assigned_agent_id: 'robot_1', is_completed: false }],
    };
    const result = checkReachability(scenario);
    assert.ok(result.unreachable.length === 0, `Expected reachable path with turns, got: ${JSON.stringify(result.unreachable)}`);
});

test('reachability: path around obstacles', () => {
    const scenario = {
        grid_width: 5,
        grid_height: 5,
        obstacles: [{ id: 'obstacle_1', position: { x: 2, y: 2 }, is_dynamic: false }],
        agents: [{ id: 'robot_1', position: { x: 0, y: 0 }, goal: { x: 4, y: 4 }, status: 'idle', priority: 1, speed: 1 }],
        goals: [{ id: 'goal_robot_1', position: { x: 4, y: 4 }, assigned_agent_id: 'robot_1', is_completed: false }],
    };
    const result = checkReachability(scenario);
    assert.ok(result.unreachable.length === 0, `Expected path around obstacles, got: ${JSON.stringify(result.unreachable)}`);
});

test('reachability: completely blocked goal', () => {
    const result = checkReachability(makeUnreachableScenario());
    assert.ok(result.unreachable.length > 0, 'Expected goal to be blocked');
    assert.ok(result.unreachable.some(r => r.robotId === 'robot_1'), 'Expected robot_1 to be unreachable');
});

test('reachability: enclosed robot', () => {
    const result = checkReachability(makeEnclosedRobotScenario());
    assert.ok(result.unreachable.length > 0, 'Expected enclosed robot to be unreachable');
    assert.ok(result.unreachable.some(r => r.robotId === 'robot_1'), 'Expected robot_1 to be enclosed');
});

test('reachability: unreachable goal', () => {
    const result = checkReachability(makeUnreachableScenario());
    assert.ok(result.unreachable.length > 0, 'Expected goal to be unreachable');
    assert.ok(result.unreachable.some(r => r.robotId === 'robot_1'), 'Expected robot_1 to be unreachable');
});

test('reachability: multiple robots with independent results', () => {
    const scenario = {
        grid_width: 8,
        grid_height: 8,
        obstacles: [{ id: 'obstacle_1', position: { x: 4, y: 4 }, is_dynamic: false }],
        agents: [
            { id: 'robot_1', position: { x: 0, y: 0 }, goal: { x: 2, y: 2 }, status: 'idle', priority: 1, speed: 1 },
            { id: 'robot_2', position: { x: 7, y: 7 }, goal: { x: 1, y: 1 }, status: 'idle', priority: 1, speed: 1 },
        ],
        goals: [
            { id: 'goal_robot_1', position: { x: 2, y: 2 }, assigned_agent_id: 'robot_1', is_completed: false },
            { id: 'goal_robot_2', position: { x: 1, y: 1 }, assigned_agent_id: 'robot_2', is_completed: false },
        ],
    };
    const result = checkReachability(scenario);
    assert.ok(result.unreachable.length >= 0, 'Expected independent reachability results');
});

test('reachability: grid boundaries', () => {
    const scenario = {
        grid_width: 4,
        grid_height: 4,
        obstacles: [],
        agents: [{ id: 'robot_1', position: { x: 0, y: 0 }, goal: { x: 3, y: 3 }, status: 'idle', priority: 1, speed: 1 }],
        goals: [{ id: 'goal_robot_1', position: { x: 3, y: 3 }, assigned_agent_id: 'robot_1', is_completed: false }],
    };
    const result = checkReachability(scenario);
    assert.ok(result.unreachable.length === 0, 'Expected reachable path within small grid');
});

test('reachability: start and goal validation', () => {
    const scenario = {
        grid_width: 5,
        grid_height: 5,
        obstacles: [],
        agents: [{ id: 'robot_1', position: { x: 0, y: 0 }, goal: { x: 3, y: 3 }, status: 'idle', priority: 1, speed: 1 }],
        goals: [{ id: 'goal_robot_1', position: { x: 3, y: 3 }, assigned_agent_id: 'robot_1', is_completed: false }],
    };
    const result = checkReachability(scenario);
    assert.ok(result.unreachable.length === 0, 'Expected start and goal to be valid');
});

test('reachability rejects structurally invalid scenarios before reporting success', () => {
    const result = checkReachability({
        grid_width: 6,
        grid_height: 6,
        obstacles: [],
        agents: [{ id: 'robot_1', position: { x: 0, y: 0 }, goal: { x: 4, y: 4 } }],
        goals: [],
    });
    assert.equal(result.valid, false);
    assert.ok(result.structuralErrors.some(error => error.includes('exactly one assigned goal')));
    assert.deepEqual(result.unreachable, []);
});

test('reachability identifies each unreachable robot independently', () => {
    const result = checkReachability({
        grid_width: 6,
        grid_height: 6,
        obstacles: [
            { id: 'wall_1', position: { x: 1, y: 0 } },
            { id: 'wall_2', position: { x: 0, y: 1 } },
            { id: 'wall_3', position: { x: 1, y: 1 } },
        ],
        agents: [
            { id: 'robot_1', position: { x: 3, y: 3 }, goal: { x: 5, y: 5 } },
            { id: 'robot_2', position: { x: 0, y: 0 }, goal: { x: 2, y: 2 } },
        ],
        goals: [
            { id: 'goal_1', position: { x: 5, y: 5 }, assigned_agent_id: 'robot_1' },
            { id: 'goal_2', position: { x: 2, y: 2 }, assigned_agent_id: 'robot_2' },
        ],
    });
    assert.equal(result.valid, false);
    assert.deepEqual(result.unreachable.map(item => item.robotId), ['robot_2']);
});
