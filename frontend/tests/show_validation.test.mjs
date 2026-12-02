import assert from 'node:assert/strict';
import test from 'node:test';
import { escapeHtml, formatBackendError, validateShowDocument } from '../js/drone-lab/show/show-validation.js';

function validShow() {
    return {
        version: 1,
        name: 'Test Show',
        description: '',
        formations: [
            {
                id: 'f1',
                name: 'Circle',
                type: 'circle',
                count: 5,
                spacing: 3,
                altitude: 12,
                scale: 1,
                rotation: { x: 0, y: 0, z: 0 },
                position: { x: 0, y: 0, z: 0 },
                overrides: { '2': [1, 0, -1] },
            },
            {
                id: 'f2',
                name: 'Arrow',
                type: 'arrow',
                count: 5,
                spacing: 3,
                altitude: 15,
                scale: 1.5,
                rotation: { x: 0, y: 0.5, z: 0 },
                position: { x: 2, y: 0, z: 1 },
                overrides: {},
            },
        ],
        transitions: [{ fromId: 'f1', toId: 'f2', duration: 3, holdDuration: 5 }],
    };
}

test('escapeHtml escapes angle brackets, quotes, and ampersands', () => {
    assert.equal(
        escapeHtml(`<img src=x onerror="alert('xss')">&`),
        '&lt;img src=x onerror=&quot;alert(&#39;xss&#39;)&quot;&gt;&amp;',
    );
});

test('validateShowDocument accepts valid show and rejects malformed formation/transition fields', () => {
    assert.doesNotThrow(() => validateShowDocument(validShow()));

    const badType = validShow();
    badType.formations[0].type = 'unknown-shape';
    assert.throws(() => validateShowDocument(badType), /unknown type/i);

    const badSpacing = validShow();
    badSpacing.formations[0].spacing = 0.05;
    assert.throws(() => validateShowDocument(badSpacing), /spacing/i);

    const badOverride = validShow();
    badOverride.formations[0].overrides['9'] = [0, 0, 0];
    assert.throws(() => validateShowDocument(badOverride), /out-of-range override/i);

    const badTransition = validShow();
    badTransition.transitions[0].duration = -1;
    assert.throws(() => validateShowDocument(badTransition), /non-negative/i);
});

test('formatBackendError gives actionable guidance for network failures', () => {
    assert.match(formatBackendError(new TypeError('Failed to fetch')), /Backend server unreachable/i);
    assert.equal(formatBackendError(new Error('HTTP 404')), 'HTTP 404');
});
