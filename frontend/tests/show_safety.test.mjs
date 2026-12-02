import test from 'node:test';
import assert from 'node:assert/strict';
import { detectConflicts } from '../js/drone-lab/show/show-safety.js';

const point = (x, y, z) => ({ distanceTo(other) { return Math.hypot(x - other.x, y - other.y, z - other.z); }, x, y, z });

test('show safety detects close drone pairs', () => {
    const conflicts = detectConflicts([point(0, 0, 0), point(1, 0, 0), point(8, 0, 0)], 2);
    assert.deepEqual(conflicts.map(item => [item.a, item.b]), [[0, 1]]);
});

test('show safety reports no conflicts outside the threshold', () => {
    assert.equal(detectConflicts([point(0, 0, 0), point(3, 0, 0)], 2).length, 0);
});
