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

test('Hospitality Experiments uses the final three-section structure', () => {
    assert.match(page, /id="experiment-config-title"/);
    assert.match(page, /id="experiment-results-title"/);
    assert.match(page, /id="scenario-results-title"/);
    assert.match(page, /id="experiment-scenario-results"/);
    assert.match(page, /class="experiment-inline-status hidden"/);
    assert.doesNotMatch(page, /class="experiment-history-layout"/);
});

test('Hospitality Experiments uses metric rows and tie-aware winners', () => {
    assert.match(script, /bestStrategiesForMetric/);
    assert.match(script, /<th>Metric<\/th>/);
    assert.match(script, /winners\.map\(winner => winner\.toUpperCase\(\)\)/);
    assert.match(script, /scenario-result-table/);
});

test('Hospitality Experiments aligns execution context details inline', () => {
    assert.match(page, /class="experiment-inline-context"/);
    assert.match(page, /id="experiment-monitor-scenario"/);
    assert.match(page, /id="experiment-monitor-strategy"/);
    assert.match(page, /id="experiment-monitor-successful"/);
    assert.match(page, /id="experiment-monitor-failed"/);
});

test('Hospitality Simulation exposes accessible explanatory tooltips', () => {
    for (const label of ['Customer Requests', 'Shared Resources', 'Service Agents', 'Steps', 'Requests Completed', 'Completion Rate', 'Average Service Time', 'Resource Waits', 'Waiting', 'Deadlocks', 'Recoveries', 'Collisions Prevented', 'Path Length', 'Fleet Utilization']) {
        assert.match(page, new RegExp(`aria-label="${label} information"`));
    }
    for (const text of [
        'Create and manage service tasks for hospitality agents.',
        'Shared resources are service stations that multiple agents may need to access.',
        'Service agents are autonomous workers that execute customer requests',
        'Number of detected deadlock events.',
        'Percentage of available agent capacity actively being used.',
    ]) {
        assert.match(page, new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
    }
    assert.match(script, /initializeHospitalityTooltips/);
    assert.match(script, /positionHospitalityTooltip/);
    assert.match(script, /pointerover/);
    assert.match(script, /aria-expanded/);
});
