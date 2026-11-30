import assert from 'node:assert/strict';
import test from 'node:test';
import {
    addRobot,
    cancelRobotSelection,
    moveRobot,
    selectRobot,
} from '../js/builder_state.js';

function scenario() {
    return {
        grid_width: 6,
        grid_height: 6,
        obstacles: [{ id: 'wall', position: { x: 2, y: 2 } }],
        agents: [
            { id: 'robot_1', position: { x: 0, y: 0 }, goal: { x: 5, y: 0 }, priority: 4, speed: 1.5, status: 'idle' },
            { id: 'robot_2', position: { x: 1, y: 0 }, goal: { x: 5, y: 1 }, priority: 2, speed: 1, status: 'idle' },
        ],
        goals: [{ id: 'goal_1', position: { x: 5, y: 0 }, assigned_agent_id: 'robot_1', is_completed: false }],
    };
}

test('selecting and moving a robot preserves identity, properties, and goal', () => {
    const state = scenario();
    const selected = selectRobot(state, 'robot_1');
    const result = moveRobot(state, selected, { x: 1, y: 1 });

    assert.equal(result.moved, true);
    assert.deepEqual(state.agents[0], {
        id: 'robot_1', position: { x: 1, y: 1 }, goal: { x: 5, y: 0 }, priority: 4, speed: 1.5, status: 'idle',
    });
    assert.equal(state.agents.length, 2);
});

test('movement rejects obstacle, occupied, and out-of-grid cells without changing the robot', () => {
    for (const position of [{ x: 2, y: 2 }, { x: 1, y: 0 }, { x: 6, y: 0 }, { x: -1, y: 0 }]) {
        const state = scenario();
        const before = structuredClone(state.agents[0]);
        const result = moveRobot(state, 'robot_1', position);
        assert.equal(result.moved, false);
        assert.deepEqual(state.agents[0], before);
    }
});

test('cancelling selection prevents movement while placement still adds a new robot', () => {
    const state = scenario();
    assert.equal(cancelRobotSelection(), null);
    assert.equal(moveRobot(state, null, { x: 3, y: 3 }).moved, false);

    const result = addRobot(state, { x: 3, y: 3 }, 'robot_3');
    assert.equal(result.added, true);
    assert.equal(state.agents.length, 3);
    assert.deepEqual(result.robot.goal, { x: 3, y: 3 });
});
