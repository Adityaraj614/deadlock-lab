import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const sourcePath = new URL('../js/drone-lab/show/formation-generator.js', import.meta.url);
const source = fs.readFileSync(sourcePath, 'utf8')
    .replace("import * as THREE from 'three';", '')
    .replace("import { localToWorldPoint, normalizeFormation } from './formation-math.js';", '')
    .replaceAll('export ', '') + '\nthis.api = { FORMATION_PRESETS, generateFormation };';

class Vector3 {
    constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; this.isVector3 = true; }
    set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
    clone() { return new Vector3(this.x, this.y, this.z); }
    lerp(target, amount) { this.x += (target.x - this.x) * amount; this.y += (target.y - this.y) * amount; this.z += (target.z - this.z) * amount; return this; }
}

const context = { THREE: { Vector3 }, Math, Number, Error };
vm.createContext(context);
vm.runInContext(source, context);
const { FORMATION_PRESETS, generateFormation } = context.api;

test('formation library exposes the requested fifteen working presets', () => {
    assert.equal(JSON.stringify(FORMATION_PRESETS.map(item => item.id)), JSON.stringify([
        'line', 'circle', 'grid', 'v', 'diamond', 'sphere', 'cube', 'helix', 'pyramid', 'layered-rings',
        'double-helix', 'torus', 'starburst', 'galaxy-spiral', 'wave-ribbon',
    ]));
});

test('all formation generators are deterministic and return finite Vector3 coordinates', () => {
    for (const preset of FORMATION_PRESETS) {
        const first = generateFormation(preset.id, 32, 3.5);
        const second = generateFormation(preset.id, 32, 3.5);
        assert.equal(first.length, 32, preset.id);
        assert.deepEqual(first.map(point => [point.x, point.y, point.z]), second.map(point => [point.x, point.y, point.z]), preset.id);
        assert.ok(first.every(point => point.isVector3 && [point.x, point.y, point.z].every(Number.isFinite)), preset.id);
    }
});

test('legacy arrow formations remain generatable for existing saved shows', () => {
    const points = generateFormation('arrow', 12, 3);
    assert.equal(points.length, 12);
    assert.ok(points.every(point => [point.x, point.y, point.z].every(Number.isFinite)));
});
