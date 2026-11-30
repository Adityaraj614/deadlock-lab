import { checkReachability } from './frontend/js/scenario_validation.js';

const scenario = {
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

const result = checkReachability(scenario);
console.log('Reachability result:', JSON.stringify(result));
