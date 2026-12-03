import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const page = fs.readFileSync(path.join(root, 'pages', 'hospitality.html'), 'utf8');
const builder = fs.readFileSync(path.join(root, 'js', 'hospitality_builder.js'), 'utf8');
const script = fs.readFileSync(path.join(root, 'js', 'hospitality.js'), 'utf8');
const api = fs.readFileSync(path.join(root, 'js', 'api.js'), 'utf8');

test('Hospitality builder exposes grid, object tools, requests and CRUD controls', () => {
    for (const id of ['hospitality-builder-grid', 'hospitality-builder-apply-grid', 'hospitality-builder-tool', 'hospitality-builder-add-request', 'hospitality-builder-save', 'hospitality-builder-new', 'hospitality-builder-saved', 'hospitality-builder-delete']) {
        assert.match(page, new RegExp(`id="${id}"`));
    }
    for (const tool of ['obstacle', 'passing_bay', 'station', 'target', 'agent', 'eraser']) {
        assert.match(page, new RegExp(`value="${tool}"`));
    }
});

test('Hospitality builder uses controlled custom-scenario APIs and server validation', () => {
    assert.match(builder, /localValidate/);
    assert.match(builder, /createHospitalityCustomScenario/);
    assert.match(builder, /updateHospitalityCustomScenario/);
    assert.match(builder, /duplicateHospitalityCustomScenario/);
    assert.match(builder, /deleteHospitalityCustomScenario/);
    assert.match(api, /\/api\/hospitality\/custom-scenarios/);
});

test('Hospitality selectors refresh after builder persistence changes', () => {
    assert.match(builder, /hospitality-scenarios-updated/);
    assert.match(script, /refreshHospitalityScenarioSelectors/);
    assert.match(script, /event\.detail\?\.scenarioId/);
});

test('Hospitality builder supports interactive editing safeguards', () => {
    for (const id of ['hospitality-builder-selection', 'hospitality-builder-tools-tab', 'hospitality-builder-properties-tab']) {
        assert.match(page, new RegExp(`id="${id}"`));
    }
    for (const marker of ['selectedObject', 'deleteSelected', 'validDestination', 'beginDrag', 'is-drop-invalid']) {
        assert.match(builder, new RegExp(marker.replace(/[+]/g, '\\+')));
    }
    assert.match(builder, /HISTORY_LIMIT/);
    assert.match(builder, /hospitality-builder-selection/);
    assert.doesNotMatch(page, /hospitality-builder-undo|hospitality-builder-redo|hospitality-builder-zoom-in|hospitality-builder-zoom-out|hospitality-builder-zoom-reset/);
    assert.doesNotMatch(page, /class="builder-legend"/);
    assert.doesNotMatch(page, /id="hospitality-builder-duplicate"/);
});

test('Hospitality builder uses a two-column contextual workspace', () => {
    assert.match(page, /class="hospitality-builder-context-panel"/);
    assert.match(page, /role="tablist"/);
    assert.match(builder, /setBuilderContextTab/);
    assert.match(page, /builder-scenario-access/);
});
