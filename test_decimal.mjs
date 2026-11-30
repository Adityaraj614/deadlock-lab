import { validateBuilderScenario } from './frontend/js/scenario_validation.js';

// Test decimal width
const r1 = validateBuilderScenario({ grid_width: 5.5, grid_height: 6, agents: [{ id: 'r1', position: { x: 0, y: 0 }, goal: { x: 1, y: 1 } }], goals: [{ id: 'g1', position: { x: 1, y: 1 }, assigned_agent_id: 'r1' }] });
console.log('Decimal width:', r1.valid, r1.errors);

// Test empty width
const r2 = validateBuilderScenario({ grid_width: '', grid_height: 6, agents: [{ id: 'r1', position: { x: 0, y: 0 }, goal: { x: 1, y: 1 } }], goals: [{ id: 'g1', position: { x: 1, y: 1 }, assigned_agent_id: 'r1' }] });
console.log('Empty width:', r2.valid, r2.errors);

// Test invalid height
const r3 = validateBuilderScenario({ grid_width: 6, grid_height: 3, agents: [{ id: 'r1', position: { x: 0, y: 0 }, goal: { x: 1, y: 1 } }], goals: [{ id: 'g1', position: { x: 1, y: 1 }, assigned_agent_id: 'r1' }] });
console.log('Invalid height:', r3.valid, r3.errors);

// Test duplicate goal IDs
const r4 = validateBuilderScenario({ grid_width: 6, grid_height: 6, agents: [{ id: 'r1', position: { x: 0, y: 0 }, goal: { x: 1, y: 1 } }], goals: [{ id: 'g1', position: { x: 1, y: 1 }, assigned_agent_id: 'r1' }, { id: 'g1', position: { x: 2, y: 2 }, assigned_agent_id: 'r1' }] });
console.log('Duplicate goal IDs:', r4.valid, r4.errors);

// Test out-of-grid obstacle coordinates
const r5 = validateBuilderScenario({ grid_width: 6, grid_height: 6, obstacles: [{ id: 'o1', position: { x: 7, y: 0 } }], agents: [{ id: 'r1', position: { x: 0, y: 0 }, goal: { x: 1, y: 1 } }], goals: [{ id: 'g1', position: { x: 1, y: 1 }, assigned_agent_id: 'r1' }] });
console.log('Out-of-grid obstacle:', r5.valid, r5.errors);

// Test explicit goal-versus-robot-position overlap
const r6 = validateBuilderScenario({ grid_width: 6, grid_height: 6, obstacles: [{ id: 'o1', position: { x: 1, y: 1 } }], agents: [{ id: 'r1', position: { x: 0, y: 0 }, goal: { x: 1, y: 1 } }], goals: [{ id: 'g1', position: { x: 1, y: 1 }, assigned_agent_id: 'r1' }] });
console.log('Goal-Robot overlap:', r6.valid, r6.errors);

// Test duplicate goal assignment (robot has multiple goals)
const r7 = validateBuilderScenario({ grid_width: 6, grid_height: 6, agents: [{ id: 'r1', position: { x: 0, y: 0 }, goal: { x: 1, y: 1 } }], goals: [{ id: 'g1', position: { x: 1, y: 1 }, assigned_agent_id: 'r1' }, { id: 'g2', position: { x: 2, y: 2 }, assigned_agent_id: 'r1' }] });
console.log('Duplicate goal assignment:', r7.valid, r7.errors);

// Test multiple simultaneous errors
const r8 = validateBuilderScenario({ grid_width: 3, grid_height: 6, agents: [{ id: 'r1', position: { x: 0, y: 0 }, goal: { x: 5, y: 5 } }], goals: [] });
console.log('Multiple errors:', r8.valid, r8.errors);
