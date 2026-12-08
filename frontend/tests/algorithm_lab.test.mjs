import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const page = fs.readFileSync(path.join(root, 'pages', 'algorithm-lab.html'), 'utf8');
const hospitalityPage = fs.readFileSync(path.join(root, 'pages', 'hospitality.html'), 'utf8');
const script = fs.readFileSync(path.join(root, 'js', 'algorithm-lab.js'), 'utf8');
const styles = fs.readFileSync(path.join(root, 'css', 'algorithm-lab.css'), 'utf8');
const api = fs.readFileSync(path.join(root, 'js', 'api.js'), 'utf8');
const home = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const navigation = fs.readFileSync(path.join(root, 'js', 'navigation.js'), 'utf8');

test('Algorithm & Learning is available inside Hospitality Lab', () => {
    assert.match(hospitalityPage, /data-view="algorithm-learning"/);
    assert.match(hospitalityPage, /Algorithm &amp; Learning/);
    assert.doesNotMatch(hospitalityPage, /id="algorithm-learning-view"/);
    assert.doesNotMatch(home, /id="algorithm-card"/);
    assert.doesNotMatch(navigation, /navigateToAlgorithmLab/);
});

test('Algorithm & Learning exposes five Hospitality-only PPO sections', () => {
    for (const section of ['overview', 'training', 'live', 'analytics', 'models']) {
        assert.match(page, new RegExp(`data-section="${section}"`));
        assert.match(page + script, new RegExp(`id="algorithm-${section}"`));
    }
    assert.match(page, /href="hospitality\.html"/);
    assert.match(page, /Algorithm &amp; Learning/);
    assert.doesNotMatch(script, /listRlModels|startRlTraining|evaluateRlPolicy/);
    assert.doesNotMatch(page + script, /Warehouse environment|warehouse_ppo|value="warehouse"/);
    assert.match(script, /Hospitality PPO/);
    assert.doesNotMatch(script, /FRONTEND DEMONSTRATION MODE/);
});

test('Algorithm Lab connects Overview, Training, Analytics, and Models to backend Hospitality RL APIs', () => {
    for (const marker of [
        'getHospitalityRlOverview',
        'getHospitalityRlAnalytics',
        'listHospitalityRLModels',
        'startHospitalityRlTraining',
        'stopHospitalityRlTraining',
        'getHospitalityRlTrainingStatus',
        'evaluateHospitalityRlPolicy',
        'runHospitalityRlBenchmark',
    ]) {
        assert.match(script, new RegExp(marker));
        assert.match(api, new RegExp(`export function ${marker}`));
    }
    for (const metric of [
        'Episode reward',
        'Moving average reward',
        'Policy loss',
        'Value loss',
        'Entropy',
        'Episode length',
        'Completion rate',
    ]) {
        assert.match(script, new RegExp(metric));
    }
    assert.match(script, /No recorded training data available/);
    assert.match(script, /history/);
});

test('Live Learning integrates real session controls and dynamic Hospitality grid rendering', () => {
    for (const fn of [
        'createHospitalityLiveSession',
        'stepHospitalityLiveSession',
        'pauseHospitalityLiveSession',
        'resumeHospitalityLiveSession',
        'resetHospitalityLiveSession',
        'deleteHospitalityLiveSession',
    ]) {
        assert.match(script, new RegExp(fn));
        assert.match(api, new RegExp(`export function ${fn}`));
    }
    for (const ctrlId of ['live-play', 'live-step', 'live-pause', 'live-resume', 'live-reset', 'live-scenario', 'live-model']) {
        assert.match(script, new RegExp(`id="${ctrlId}"`));
    }
    assert.match(script, /function renderLiveGridFromState\(/);
    assert.match(script, /classList\.add\('obstacle'\)/);
    assert.match(script, /classList\.add\('passing-bay'\)/);
    assert.match(script, /classList\.add\('station'\)/);
    assert.match(script, /classList\.add\('target'\)/);
    assert.match(script, /classList\.add\('agent'/);
    assert.match(script, /live-station-utilization/);
    assert.match(script, /live-deadlock-info/);
    assert.match(script, /live-observation-summary/);
    for (const objectClass of ['obstacle', 'passing-bay', 'station', 'target', 'agent']) {
        assert.match(styles, new RegExp(`\\.live-cell\\.${objectClass}`));
    }
});

test('Stop Safely does not claim a checkpoint was saved while the backend is still stopping', () => {
    assert.match(script, /if \(st\.status === 'running'\)/);
    assert.match(script, /Safe stop requested; the current episode is still finishing/);
    assert.match(script, /st\.status === 'failed'/);
});
