import test from 'node:test';
import assert from 'node:assert/strict';
import {
    clampPointToGround,
    createDefaultMission,
    normalizeMissionDraft,
    validateMissionConfig,
} from '../js/drone-lab/missions/mission-state.js';

const sampleEnv = {
    id: 'env_1',
    name: 'Test Ground',
    ground: { width: 120, depth: 100, maxAltitude: 80, type: 'grid-only' },
    objects: [],
    restrictedZones: [],
};

test('createDefaultMission initializes 3-drone fleet with valid start positions', () => {
    const m = createDefaultMission(sampleEnv);
    assert.equal(m.drones.length, 3);
    assert.equal(m.environmentId, 'env_1');
    assert.equal(m.drones[0].role, 'Search Lead');
    assert.ok(Math.abs(m.drones[0].startPosition.x) <= 60);
    assert.ok(Math.abs(m.drones[0].startPosition.z) <= 50);
});

test('validateMissionConfig catches missing fields, duplicate drones, and bad assignments', () => {
    const m = createDefaultMission(sampleEnv);
    m.name = 'SAR Alpha';
    m.objective = 'Find hikers';
    m.zones = [{
        id: 'z1',
        name: 'Zone A',
        position: { x: 10, y: 0, z: 10 },
        width: 18,
        depth: 14,
        priority: 4,
        assignedDroneId: 'DR-01',
        enabled: true,
    }];
    assert.deepEqual(validateMissionConfig(m, sampleEnv), []);

    // Duplicate drone ID
    const dup = structuredClone(m);
    dup.drones[1].id = 'DR-01';
    assert.ok(validateMissionConfig(dup, sampleEnv).some(e => e.includes('Duplicate drone ID')));

    // Out-of-bounds zone
    const oob = structuredClone(m);
    oob.zones[0].position.x = 99;
    assert.ok(validateMissionConfig(oob, sampleEnv).some(e => e.includes('outside ground bounds')));

    // Unknown assigned drone
    const badAssign = structuredClone(m);
    badAssign.zones[0].assignedDroneId = 'DR-99';
    assert.ok(validateMissionConfig(badAssign, sampleEnv).some(e => e.includes('unknown drone')));

    // Disabled only zone
    const noEnabled = structuredClone(m);
    noEnabled.zones[0].enabled = false;
    assert.ok(validateMissionConfig(noEnabled, sampleEnv).some(e => e.includes('Enable at least one')));
});

test('normalizeMissionDraft migrates legacy roles and clampPointToGround respects bounds', () => {
    const draft = normalizeMissionDraft({
        name: 'Legacy',
        drones: [
            { id: 'D1', role: 'Search lead' },
            { id: 'D2', role: 'Medical payload' },
            { id: 'D3', role: 'Relay / mapping' },
        ],
        zones: [{ id: 'z1', name: 'Z1', owner: 'D1' }],
    }, sampleEnv);

    assert.equal(draft.drones[0].role, 'Search Lead');
    assert.equal(draft.drones[1].role, 'Backup');
    assert.equal(draft.drones[2].role, 'Relay / Mapping');
    assert.equal(draft.zones[0].assignedDroneId, 'D1');

    const clamped = clampPointToGround(200, -150, sampleEnv);
    assert.equal(clamped.x, 60);
    assert.equal(clamped.z, -50);
});
