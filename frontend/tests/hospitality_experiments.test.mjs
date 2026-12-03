import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const page = fs.readFileSync(path.join(root, 'pages', 'hospitality.html'), 'utf8');
const script = fs.readFileSync(path.join(root, 'js', 'hospitality.js'), 'utf8');
const api = fs.readFileSync(path.join(root, 'js', 'api.js'), 'utf8');

test('Hospitality Experiments exposes all five strategies and workload controls', () => {
    for (const strategy of ['full', 'priority', 'reservation', 'deadlock', 'rl']) {
        assert.match(page, new RegExp(`value="${strategy}"`));
    }
    assert.match(page, /id="experiment-workload"/);
    assert.match(page, /id="experiment-arrivals"/);
    assert.match(page, /id="experiment-history-list"/);
});

test('Hospitality Experiments uses backend execution and persistent history APIs', () => {
    assert.match(api, /startHospitalityExperiment/);
    assert.match(api, /getHospitalityExperimentStatus/);
    assert.match(api, /listHospitalityExperiments/);
    assert.match(script, /renderBackendExperiment/);
    assert.match(script, /loadBackendExperimentHistory/);
});

test('Hospitality Experiments exposes the analytics dashboard surfaces', () => {
    for (const id of ['experiment-config-summary', 'experiment-status-badge', 'experiment-progress-percent', 'experiment-monitor-successful', 'experiment-monitor-failed', 'experiment-result-context']) {
        assert.match(page, new RegExp(`id="${id}"`));
    }
    for (const marker of ['setExperimentMonitor', 'updateExperimentConfigurationSummary', 'mean \\u00b1 std', 'is-partial', 'history-main']) {
        assert.match(page + script, new RegExp(marker));
    }
    assert.match(script, /std_\$\{key\}/);
    assert.match(script, /getComputedStyle|experiment-rl-field/);
});
