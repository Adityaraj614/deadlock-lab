import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const testDirectory = path.dirname(fileURLToPath(import.meta.url));
const warehouseHtml = fs.readFileSync(path.join(testDirectory, '../pages/warehouse.html'), 'utf8');
const warehouseJs = fs.readFileSync(path.join(testDirectory, '../js/warehouse.js'), 'utf8');
const workspaceCss = fs.readFileSync(path.join(testDirectory, '../css/workspace.css'), 'utf8');

test('navigation consolidates Algorithms & Learning with no duplicate data-view targets', () => {
    const navMatch = warehouseHtml.match(/<div class="nav-sections">[\s\S]*?<\/aside>/);
    assert.ok(navMatch, 'Sidebar navigation section must exist');
    const navMarkup = navMatch[0];

    const navViews = [...navMarkup.matchAll(/class="nav-item[^"]*"\s+data-view="([^"]+)"[^>]*>([^<]+)</g)]
        .map(([, view, label]) => ({ view, label: label.trim() }));

    assert.deepEqual(navViews, [
        { view: 'simulation', label: 'Simulation' },
        { view: 'experiments', label: 'Experiments' },
        { view: 'scenario-builder', label: 'Scenario Builder' },
        { view: 'algorithms', label: 'Algorithms &amp; Learning' },
    ]);

    const uniqueViews = new Set(navViews.map(item => item.view));
    assert.equal(uniqueViews.size, navViews.length, 'No two nav entries may open the same view');
    assert.doesNotMatch(navMarkup, /data-view="learning"/);
});

test('Experiments workspace remains intact and separate from Algorithms & Learning', () => {
    assert.match(warehouseHtml, /<section id="experiments-view" class="experiments-view hidden"/);
    assert.match(warehouseHtml, /id="experiment-scenario"/);
    assert.match(warehouseHtml, /id="experiment-include-rl"/);
    assert.match(warehouseHtml, /id="run-comparison"/);
    assert.match(warehouseHtml, /id="experiment-table"/);
    assert.match(warehouseHtml, /id="experiment-charts"/);
    assert.match(warehouseHtml, /id="experiment-history-list"/);
});

test('Algorithms & Learning view includes overview, RL config, progress, analytics, model management, and evaluation', () => {
    assert.match(warehouseHtml, /<section id="algorithms-view" class="algorithms-view hidden"/);
    assert.doesNotMatch(warehouseHtml, /id="learning-view"/);

    // Algorithm overview strategies
    for (const strat of ['FULL', 'PRIORITY', 'RESERVATION', 'DEADLOCK', 'RL (PPO)']) {
        assert.ok(warehouseHtml.includes(`<h3>${strat}</h3>`), `Missing overview card for ${strat}`);
    }

    // RL training config fields
    for (const id of [
        'rl-model-name',
        'rl-train-scenario',
        'rl-episodes',
        'rl-max-steps',
        'rl-lr',
        'rl-batch-size',
        'rl-rollout-steps',
        'rl-ppo-epochs',
        'rl-entropy-coef',
        'rl-device',
        'rl-seed',
        'rl-train-btn',
        'rl-stop-btn',
    ]) {
        assert.ok(warehouseHtml.includes(`id="${id}"`), `Missing RL config/control #${id}`);
    }

    // Training progress metrics
    for (const id of [
        'rl-stat-episode',
        'rl-stat-completion',
        'rl-stat-reward',
        'rl-stat-steps',
        'rl-stat-collisions',
        'rl-stat-deadlocks',
        'rl-stat-ploss',
        'rl-stat-vloss',
        'rl-stat-entropy',
        'rl-stat-elapsed',
    ]) {
        assert.ok(warehouseHtml.includes(`id="${id}"`), `Missing training progress metric #${id}`);
    }

    // Learning analytics charts
    for (const id of [
        'rl-chart-reward',
        'rl-chart-completion',
        'rl-chart-ploss',
        'rl-chart-vloss',
        'rl-chart-length',
        'rl-chart-progress',
    ]) {
        assert.ok(warehouseHtml.includes(`id="${id}"`), `Missing learning analytics card #${id}`);
    }

    // Saved model management & policy evaluation
    for (const id of [
        'rl-save-name',
        'rl-save-btn',
        'rl-models-list',
        'delete-rl-model-modal',
        'rl-eval-btn',
        'rl-eval-table',
        'rl-eval-charts',
        'rl-eval-summary-cards',
    ]) {
        assert.ok(warehouseHtml.includes(`id="${id}"`), `Missing model/eval element #${id}`);
    }
});

test('warehouse.js renders real analytics and evaluation charts and routes algorithms view', () => {
    assert.match(warehouseJs, /const algorithms = view === 'algorithms' \|\| view === 'learning';/);
    assert.match(warehouseJs, /function renderRlAnalytics\(status\)/);
    assert.match(warehouseJs, /renderMetricSvgChart\('rl-chart-ploss'/);
    assert.match(warehouseJs, /renderMetricSvgChart\('rl-chart-vloss'/);
    assert.match(warehouseJs, /renderMetricSvgChart\('rl-chart-length'/);
    assert.match(warehouseJs, /data-rl-eval="/);
    assert.match(warehouseJs, /Completion Rate by Layout/);
    assert.match(workspaceCss, /\.algo-data-table\s*\{[\s\S]*?table-layout:\s*auto;/);
});
