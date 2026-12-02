import assert from 'node:assert/strict';
import test from 'node:test';
import {
    clampDroneCount,
    clampSelectedDroneIndex,
    localToWorldPoint,
    normalizeFormation,
    pruneFormationOverrides,
    worldToLocalPoint,
} from '../js/drone-lab/show/formation-math.js';

function assertPointNear(actual, expected, eps = 1e-9) {
    assert.ok(Math.abs(actual.x - expected.x) < eps, `x: ${actual.x} vs ${expected.x}`);
    assert.ok(Math.abs(actual.y - expected.y) < eps, `y: ${actual.y} vs ${expected.y}`);
    assert.ok(Math.abs(actual.z - expected.z) < eps, `z: ${actual.z} vs ${expected.z}`);
}

test('worldToLocalPoint and localToWorldPoint round-trip without double transforms', () => {
    const formation = {
        count: 5,
        spacing: 3,
        altitude: 15,
        scale: 1.75,
        rotation: { x: 0.25, y: 1.1, z: -0.4 },
        position: { x: 6, y: -2, z: -8 },
        overrides: {},
    };
    const desiredWorld = { x: 11.25, y: 18.5, z: -3.75 };
    const local = worldToLocalPoint(desiredWorld, formation);
    const roundTripped = localToWorldPoint({ x: local[0], y: local[1], z: local[2] }, formation);
    assertPointNear(roundTripped, desiredWorld);
});

test('sequential single-axis world edits remain exact without altitude or rotation drift', () => {
    const formation = normalizeFormation({
        count: 3,
        altitude: 12,
        scale: 2,
        rotation: { x: 0, y: Math.PI / 3, z: 0 },
        position: { x: 4, y: 1, z: -5 },
        overrides: {},
    });

    // Simulate editing X, then Y, then Z as separate input events
    let world = localToWorldPoint({ x: 1, y: 0, z: -2 }, formation);
    world = { ...world, x: 9.5 };
    formation.overrides[1] = worldToLocalPoint(world, formation);

    let afterX = localToWorldPoint({ x: formation.overrides[1][0], y: formation.overrides[1][1], z: formation.overrides[1][2] }, formation);
    assertPointNear(afterX, world);

    world = { ...afterX, y: 20 };
    formation.overrides[1] = worldToLocalPoint(world, formation);
    let afterY = localToWorldPoint({ x: formation.overrides[1][0], y: formation.overrides[1][1], z: formation.overrides[1][2] }, formation);
    assertPointNear(afterY, world);

    world = { ...afterY, z: -1 };
    formation.overrides[1] = worldToLocalPoint(world, formation);
    let afterZ = localToWorldPoint({ x: formation.overrides[1][0], y: formation.overrides[1][1], z: formation.overrides[1][2] }, formation);
    assertPointNear(afterZ, { x: 9.5, y: 20, z: -1 });
});

test('local overrides transform rigidly when formation altitude, position, scale, or rotation change', () => {
    const formation = normalizeFormation({
        count: 4,
        altitude: 10,
        scale: 1,
        rotation: { x: 0, y: 0, z: 0 },
        position: { x: 0, y: 0, z: 0 },
        overrides: {},
    });
    // Place drone 0 at world (2, 10, 0) => local (2, 0, 0)
    formation.overrides[0] = worldToLocalPoint({ x: 2, y: 10, z: 0 }, formation);
    assert.deepEqual(formation.overrides[0], [2, 0, 0]);

    // Raise altitude by +5, scale by 2, rotate 90deg around Y, shift position (+3, 0, -1)
    formation.altitude = 15;
    formation.scale = 2;
    formation.rotation.y = Math.PI / 2;
    formation.position = { x: 3, y: 0, z: -1 };
    const updated = localToWorldPoint(
        { x: formation.overrides[0][0], y: formation.overrides[0][1], z: formation.overrides[0][2] },
        formation,
    );
    // local (2,0,0) * 2 = (4,0,0); rotated +90deg around Y = (0,0,-4); + (3,15,-1) = (3,15,-5)
    assertPointNear(updated, { x: 3, y: 15, z: -5 });
});

test('pruneFormationOverrides removes stale overrides when drone count decreases', () => {
    const pruned = pruneFormationOverrides(
        { '0': [1, 0, 0], '2': [0, 1, 0], '5': [0, 0, 1], '-1': [1, 1, 1], bad: [1, 2, 3], '1': [1, 'x', 0] },
        3,
    );
    assert.deepEqual(pruned, { '0': [1, 0, 0], '2': [0, 1, 0] });
});

test('normalizeFormation preserves legacy saved-show overrides and clamps bounds', () => {
    const legacy = normalizeFormation({
        id: 'f2',
        type: 'arrow',
        count: 3,
        spacing: 3,
        altitude: 10,
        scale: 1.2,
        rotation: { x: 0, y: 0.5, z: 0 },
        position: { x: 2, y: 0, z: 1 },
        overrides: { '1': [1, 2, 3], '9': [9, 9, 9] },
    });
    assert.deepEqual(legacy.overrides, { '1': [1, 2, 3] });
    assert.equal(clampDroneCount(500), 200);
    assert.equal(clampDroneCount(-3), 1);
    assert.equal(clampSelectedDroneIndex(15, 4), 3);
    assert.equal(clampSelectedDroneIndex(-2, 4), 0);
    assert.equal(clampSelectedDroneIndex(2, 0), 0);
});
