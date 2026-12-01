import assert from 'node:assert/strict';
import test from 'node:test';
import { droneFeatures, getFeature } from '../js/drone-lab/drone-state.js';

test('Drone Lab exposes the five finalized capabilities', () => {
    assert.deepEqual(droneFeatures.map(feature => feature.name), [
        'Drone Show Designer',
        'Environment Builder',
        'Mission & Fleet Planner',
        'Simulation & Testing',
        'Analytics & Evaluation',
    ]);
});

test('Drone Lab feature lookup falls back to the primary capability', () => {
    assert.equal(getFeature('missing').id, 'show');
    assert.equal(getFeature('missions').name, 'Mission & Fleet Planner');
});
