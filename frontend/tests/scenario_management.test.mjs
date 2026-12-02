import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const testDirectory = path.dirname(fileURLToPath(import.meta.url));
const warehouseSource = fs.readFileSync(path.join(testDirectory, '../js/warehouse.js'), 'utf8');
const warehouseHtml = fs.readFileSync(path.join(testDirectory, '../pages/warehouse.html'), 'utf8');

test('delete scenario uses an in-page confirmation modal', () => {
    assert.match(warehouseHtml, /id="delete-scenario-modal"/);
    assert.match(warehouseHtml, /id="confirm-delete-scenario"/);
    assert.match(warehouseHtml, /id="cancel-delete-scenario"/);
    assert.match(warehouseSource, /apiDeleteCustomScenario\(name\)/);
    assert.doesNotMatch(warehouseSource, /window\.confirm\(/);
});

test('successful deletion refreshes every scenario selector and clears the builder draft', () => {
    assert.match(warehouseSource, /await populateCustomScenarioDropdown\('', false\)/);
    assert.match(warehouseSource, /await populateScenarioSelectors\(\)/);
    assert.match(warehouseSource, /function resetBuilderAfterDeletion\(\)/);
    assert.match(warehouseSource, /builderScenarioName = null/);
});

test('launch navigates only after the custom scenario load succeeds', () => {
    const loadAndNavigate = /const state = await apiLoadCustomScenario\(name, selectedStrategy\(\), 100(?:, selectedRlModelId\(\))?\);[\s\S]*?showView\('simulation'\);/;
    assert.match(warehouseSource, loadAndNavigate);
    assert.match(warehouseSource, /Failed to launch scenario: \$\{error\.message\}/);
});
