import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { LIBRARY_ASSETS, SOURCE_PACKS, getAnyAsset, getLibraryAsset } from '../js/drone-lab/environment/asset-manifest.js';
import { ROAD_ASSETS, getRoadAsset } from '../js/drone-lab/environment/road-asset-manifest.js';
import { getNormalizationRule } from '../js/drone-lab/environment/asset-normalization.js';

const FRONTEND_DIR = path.resolve(import.meta.dirname, '..');
const PAGES_DIR = path.join(FRONTEND_DIR, 'pages');

function resolveFrontendAsset(urlPath) {
    const decoded = decodeURIComponent(urlPath);
    const resolved = path.resolve(PAGES_DIR, decoded);
    const rel = path.relative(FRONTEND_DIR, resolved);
    assert.equal(rel.startsWith('..') || path.isAbsolute(rel), false, `Asset escapes frontend root: ${urlPath}`);
    return resolved;
}

test('all 9 source packs are represented and all 889 manifest entries resolve inside frontend', () => {
    const allAssets = [...LIBRARY_ASSETS, ...ROAD_ASSETS];
    assert.equal(LIBRARY_ASSETS.length, 794);
    assert.equal(ROAD_ASSETS.length, 95);
    assert.equal(allAssets.length, 889);

    const packsSeen = new Set(allAssets.map(asset => asset.sourcePack));
    for (const pack of SOURCE_PACKS) {
        assert.equal(packsSeen.has(pack), true, `Missing pack ${pack}`);
    }

    const ids = new Set();
    for (const asset of allAssets) {
        assert.equal(ids.has(asset.id), false, `Duplicate asset id: ${asset.id}`);
        ids.add(asset.id);

        const modelPath = resolveFrontendAsset(asset.path);
        assert.equal(fs.existsSync(modelPath), true, `Missing GLB for ${asset.id}: ${modelPath}`);
        const header = fs.readFileSync(modelPath).subarray(0, 4).toString('ascii');
        assert.equal(header, 'glTF', `Invalid GLB magic for ${asset.id}`);

        assert.ok(asset.previewPath, `Missing previewPath for ${asset.id}`);
        const previewPath = resolveFrontendAsset(asset.previewPath);
        assert.equal(fs.existsSync(previewPath), true, `Missing preview PNG for ${asset.id}: ${previewPath}`);
        const pngMagic = fs.readFileSync(previewPath).subarray(1, 4).toString('ascii');
        assert.equal(pngMagic, 'PNG', `Invalid PNG preview for ${asset.id}`);
    }
});

test('asset lookups find legacy, discovered, and road assets consistently', () => {
    assert.ok(getLibraryAsset('kenney-commercial-building-a'));
    assert.ok(getLibraryAsset('kenney-suburban-building-type-a'));
    assert.ok(getLibraryAsset('kenney-car-sedan'));
    assert.ok(getRoadAsset('kenney-road-straight'));
    assert.ok(getAnyAsset('kenney-road-roundabout', ROAD_ASSETS));
    assert.equal(getAnyAsset('nonexistent-asset-id', ROAD_ASSETS), null);
});

test('normalized dimensions reflect realistic real-world metres and ground alignment', () => {
    const sedan = getLibraryAsset('kenney-car-sedan');
    assert.ok(sedan.dimensions[2] >= 4 && sedan.dimensions[2] <= 5, `Sedan length ${sedan.dimensions[2]}m outside 4-5m`);

    const delivery = getLibraryAsset('kenney-car-delivery');
    assert.ok(delivery.dimensions[2] >= 4 && delivery.dimensions[2] <= 6, `Delivery van length ${delivery.dimensions[2]}m outside 4-6m`);

    const house = getLibraryAsset('kenney-suburban-building-type-a');
    assert.ok(house.dimensions[0] >= 8 && house.dimensions[0] <= 15, `House width ${house.dimensions[0]}m outside 8-15m`);

    const smallTree = getLibraryAsset('kenney-city-kit-suburban-tree-small');
    assert.ok(smallTree.dimensions[1] >= 3 && smallTree.dimensions[1] <= 5, `Small tree height ${smallTree.dimensions[1]}m outside 3-5m`);

    const largeTree = getLibraryAsset('kenney-nature-tree-default');
    assert.ok(largeTree.dimensions[1] >= 6 && largeTree.dimensions[1] <= 12, `Large tree height ${largeTree.dimensions[1]}m outside 6-12m`);
    assert.ok(largeTree.normalization.groundOffset > 0, 'Nature tree with negative rawMinY must have positive groundOffset');

    const streetlight = getRoadAsset('kenney-light-curved');
    assert.ok(streetlight.dimensions[1] >= 5 && streetlight.dimensions[1] <= 10, `Streetlight height ${streetlight.dimensions[1]}m outside 5-10m`);

    const industrial = getLibraryAsset('kenney-industrial-building-a');
    assert.ok(industrial.dimensions[0] > delivery.dimensions[2] * 2, 'Industrial building should be larger than vehicles');

    const road = getRoadAsset('kenney-road-straight');
    assert.equal(road.dimensions[0], 10);
    assert.equal(road.dimensions[2], 10);

    const wires = getRoadAsset('kenney-electricity-wires');
    assert.equal(wires.normalization.groundOffset, 0);

    const rule = getNormalizationRule('Nature Kit', 'tree_default.glb', -0.05);
    assert.equal(rule.scale, 5);
    assert.equal(rule.groundOffset, 0.25);
});
