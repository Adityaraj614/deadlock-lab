import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(root, 'pages', 'simulation-evaluation.html'), 'utf8');
const script = fs.readFileSync(path.join(root, 'js', 'drone-lab', 'simulation-evaluation.js'), 'utf8');
const showSim = fs.readFileSync(path.join(root, 'js', 'drone-lab', 'show', 'show-simulation.js'), 'utf8');
const api = fs.readFileSync(path.join(root, 'js', 'api.js'), 'utf8');

test('Simulation & Evaluation exposes all four sections and experiment controls', () => {
    for (const sec of ['overview', 'show', 'mission', 'analytics']) {
        assert.match(html, new RegExp(`data-section="${sec}"`));
        assert.match(html, new RegExp(`id="evaluation-${sec}"`));
    }
    for (const id of [
        'show-start', 'show-pause', 'show-resume', 'show-stop', 'show-reset',
        'show-save-exp', 'show-eval-exp', 'show-view-details', 'show-send-analytics',
        'mission-start', 'mission-pause', 'mission-resume', 'mission-stop', 'mission-reset',
        'mission-save-exp', 'mission-eval-exp', 'mission-view-details', 'mission-send-analytics',
        'analytics-compare-btn', 'analytics-run-list', 'analytics-charts-grid',
        'experiment-details-modal',
    ]) {
        assert.match(html, new RegExp(`id="${id}"`));
    }
});

test('Simulation & Evaluation connects UI controls to real Drone Lab backend APIs', () => {
    for (const fn of [
        'getDroneLabDefaults',
        'listDroneLabExperiments',
        'createDroneLabExperiment',
        'getDroneLabExperiment',
        'updateDroneLabExperiment',
        'deleteDroneLabExperiment',
        'startDroneLabExperiment',
        'pauseDroneLabExperiment',
        'resumeDroneLabExperiment',
        'stopDroneLabExperiment',
        'resetDroneLabExperiment',
        'evaluateDroneLabExperiment',
        'getDroneLabExperimentState',
        'getDroneLabExperimentStreamUrl',
        'listDroneLabModels',
        'compareDroneLabExperiments',
    ]) {
        assert.match(api, new RegExp(`export function ${fn}`));
        assert.match(script, new RegExp(fn));
    }
    assert.match(showSim, /applyBackendState\s*\(/);
    assert.doesNotMatch(script, /markUnavailableInputs|markMissionUnavailableInputs/);
    assert.doesNotMatch(html, /backend training and simulation are unavailable/i);
});
