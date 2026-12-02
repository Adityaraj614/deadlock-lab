import assert from 'node:assert/strict';
import test from 'node:test';
import {
    computeShowDuration,
    evaluateShowPlayback,
    getSingleFormationDuration,
    resolveTransitionTiming,
} from '../js/drone-lab/show/show-playback.js';

const f1 = { id: 'f1', name: 'Circle', duration: 6, transition: 3 };
const f2 = { id: 'f2', name: 'Line', duration: 4, transition: 2 };
const f3 = { id: 'f3', name: 'Grid', duration: 5, transition: 3 };

test('single-formation shows use formation hold duration instead of finishing at 0s', () => {
    assert.equal(getSingleFormationDuration(f1), 6);
    assert.equal(getSingleFormationDuration({ id: 'x' }), 5);
    assert.equal(computeShowDuration([f1], []), 6);

    const start = evaluateShowPlayback([f1], [], 0);
    assert.equal(start.completed, false);
    assert.equal(start.totalDuration, 6);
    assert.equal(start.stepIndex, 0);
    assert.equal(start.fromStep.id, 'f1');

    const mid = evaluateShowPlayback([f1], [], 3);
    assert.equal(mid.completed, false);
    assert.equal(mid.inTransition, false);

    const end = evaluateShowPlayback([f1], [], 6);
    assert.equal(end.completed, true);
    assert.equal(end.elapsed, 6);
});

test('multi-formation playback respects transition duration, hold duration, and completion', () => {
    const timeline = [f1, f2, f3];
    const transitions = [
        { fromId: 'f1', toId: 'f2', duration: 3, holdDuration: 5 },
        { fromId: 'f2', toId: 'f3', duration: 4, holdDuration: 2 },
    ];
    assert.equal(computeShowDuration(timeline, transitions), 14);

    const t0 = evaluateShowPlayback(timeline, transitions, 0);
    assert.equal(t0.inTransition, true);
    assert.equal(t0.transitionIndex, 0);
    assert.equal(t0.fromStep.id, 'f1');
    assert.equal(t0.toStep.id, 'f2');
    assert.equal(t0.blend, 0);

    const tMid1 = evaluateShowPlayback(timeline, transitions, 1.5);
    assert.equal(tMid1.inTransition, true);
    assert.equal(tMid1.blend, 0.5);

    const tHold1 = evaluateShowPlayback(timeline, transitions, 5);
    assert.equal(tHold1.inTransition, false);
    assert.equal(tHold1.stepIndex, 1);
    assert.equal(tHold1.fromStep.id, 'f2');
    assert.equal(tHold1.toStep, null);

    const tTrans2 = evaluateShowPlayback(timeline, transitions, 10);
    assert.equal(tTrans2.inTransition, true);
    assert.equal(tTrans2.transitionIndex, 1);
    assert.equal(tTrans2.fromStep.id, 'f2');
    assert.equal(tTrans2.toStep.id, 'f3');
    assert.equal(tTrans2.blend, 0.5);

    const tHold2 = evaluateShowPlayback(timeline, transitions, 13);
    assert.equal(tHold2.inTransition, false);
    assert.equal(tHold2.stepIndex, 2);
    assert.equal(tHold2.fromStep.id, 'f3');
    assert.equal(tHold2.completed, false);

    const tEnd = evaluateShowPlayback(timeline, transitions, 20);
    assert.equal(tEnd.completed, true);
    assert.equal(tEnd.elapsed, 14);
    assert.equal(tEnd.stepIndex, 2);
    assert.equal(tEnd.fromStep.id, 'f3');
});

test('zero transition duration or zero hold duration are preserved without falling back to defaults', () => {
    const transitions = [{ fromId: 'f1', toId: 'f2', duration: 0, holdDuration: 4 }];
    assert.deepEqual(resolveTransitionTiming(f1, f2, transitions), { duration: 0, holdDuration: 4 });
    assert.equal(computeShowDuration([f1, f2], transitions), 4);

    const atZero = evaluateShowPlayback([f1, f2], transitions, 0);
    assert.equal(atZero.inTransition, false);
    assert.equal(atZero.fromStep.id, 'f2');
    assert.equal(atZero.completed, false);
});
