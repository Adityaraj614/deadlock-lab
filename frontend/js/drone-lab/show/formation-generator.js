import * as THREE from 'three';
import { localToWorldPoint, normalizeFormation } from './formation-math.js';

export const FORMATION_PRESETS = [
    { id: 'line', name: 'Line', dimension: '2D' }, { id: 'circle', name: 'Circle', dimension: '2D' },
    { id: 'grid', name: 'Grid', dimension: '2D' }, { id: 'v', name: 'V Formation', dimension: '2D' },
    { id: 'diamond', name: 'Diamond', dimension: '2D' },
    { id: 'sphere', name: 'Sphere', dimension: '3D' }, { id: 'cube', name: 'Cube', dimension: '3D' },
    { id: 'helix', name: 'Helix', dimension: '3D' }, { id: 'pyramid', name: 'Pyramid', dimension: '3D' },
    { id: 'layered-rings', name: 'Layered Rings', dimension: '3D' },
    { id: 'double-helix', name: 'Double Helix', dimension: 'Advanced 3D' }, { id: 'torus', name: 'Torus', dimension: 'Advanced 3D' },
    { id: 'starburst', name: 'Starburst', dimension: 'Advanced 3D' }, { id: 'galaxy-spiral', name: 'Galaxy Spiral', dimension: 'Advanced 3D' },
    { id: 'wave-ribbon', name: 'Wave Ribbon', dimension: 'Advanced 3D' },
];

function addSquareLayer(points, count, extent, y) {
    const side = Math.max(1, Math.ceil(Math.sqrt(count)));
    for (let i = 0; i < count; i += 1) {
        const column = i % side; const row = Math.floor(i / side); const denominator = Math.max(1, side - 1);
        points.push(new THREE.Vector3((column / denominator - .5) * extent, y, (row / denominator - .5) * extent));
    }
}

function addLayeredRings(points, count, gap) {
    const layers = Math.min(4, Math.max(2, Math.ceil(Math.cbrt(count))));
    for (let index = 0; index < count; index += 1) {
        const layer = index % layers;
        const ringCount = Math.ceil(count / layers);
        const ringIndex = Math.floor(index / layers);
        const radius = Math.max(gap * 1.5, gap * (1.4 + layer * .35));
        const angle = ringIndex / ringCount * Math.PI * 2 + layer * .4;
        points.push(new THREE.Vector3(Math.cos(angle) * radius, (layer - (layers - 1) / 2) * gap * 1.1, Math.sin(angle) * radius));
    }
}

function addDoubleHelix(points, count, gap) {
    const radius = Math.max(gap * 1.5, gap * 2.2);
    for (let index = 0; index < count; index += 1) {
        const strand = index % 2;
        const turn = Math.floor(index / 2);
        const strandCount = Math.ceil(count / 2);
        const angle = turn / Math.max(1, strandCount - 1) * Math.PI * 5 + strand * Math.PI;
        points.push(new THREE.Vector3(Math.cos(angle) * radius, (turn - (strandCount - 1) / 2) * gap * .45, Math.sin(angle) * radius));
    }
}

function addTorus(points, count, gap) {
    const major = Math.max(gap * 2.5, gap * Math.sqrt(count) * .8);
    const minor = Math.max(gap * .65, gap * .9);
    const tubeSegments = Math.max(4, Math.ceil(Math.sqrt(count)));
    for (let index = 0; index < count; index += 1) {
        const majorIndex = Math.floor(index / tubeSegments);
        const minorIndex = index % tubeSegments;
        const u = majorIndex / Math.max(1, Math.ceil(count / tubeSegments)) * Math.PI * 2;
        const v = minorIndex / tubeSegments * Math.PI * 2;
        const ring = major + Math.cos(v) * minor;
        points.push(new THREE.Vector3(Math.cos(u) * ring, Math.sin(v) * minor, Math.sin(u) * ring));
    }
}

function addStarburst(points, count, gap) {
    const rays = Math.min(12, Math.max(5, Math.ceil(Math.sqrt(count))));
    for (let index = 0; index < count; index += 1) {
        const ray = index % rays;
        const radius = gap * (1 + Math.floor(index / rays) * .9);
        const angle = ray / rays * Math.PI * 2;
        const y = Math.sin(angle * 2) * gap * .35 * (1 + Math.floor(index / rays) * .2);
        points.push(new THREE.Vector3(Math.cos(angle) * radius, y, Math.sin(angle) * radius));
    }
}

function addGalaxySpiral(points, count, gap) {
    const arms = 3;
    for (let index = 0; index < count; index += 1) {
        const arm = index % arms;
        const distance = gap * (1 + Math.floor(index / arms) * .55);
        const angle = arm / arms * Math.PI * 2 + Math.floor(index / arms) * .48;
        points.push(new THREE.Vector3(Math.cos(angle) * distance, Math.sin(angle * 1.7) * gap * .45, Math.sin(angle) * distance));
    }
}

function addWaveRibbon(points, count, gap) {
    const width = Math.max(2, Math.ceil(Math.sqrt(count)));
    for (let index = 0; index < count; index += 1) {
        const row = Math.floor(index / width);
        const column = index % width;
        const x = (row - (Math.ceil(count / width) - 1) / 2) * gap;
        const z = (column - (width - 1) / 2) * gap;
        points.push(new THREE.Vector3(x, Math.sin(row * .8) * gap * .8 + Math.cos(column * .7) * gap * .25, z));
    }
}

export function generateFormation(type, count, spacing = 3) {
    const total = Math.max(1, Math.round(Number(count) || 1)); const gap = Math.max(.2, Number(spacing) || 3); const points = [];
    if (type === 'circle') {
        const radius = Math.max(gap, gap * total / (Math.PI * 2));
        for (let i = 0; i < total; i += 1) { const angle = i / total * Math.PI * 2; points.push(new THREE.Vector3(Math.cos(angle) * radius, 0, Math.sin(angle) * radius)); }
    } else if (type === 'sphere') {
        const radius = Math.max(gap * 1.5, gap * Math.cbrt(total)); const goldenAngle = Math.PI * (3 - Math.sqrt(5));
        for (let i = 0; i < total; i += 1) { const y = 1 - 2 * ((i + .5) / total); const ring = Math.sqrt(Math.max(0, 1 - y * y)); const angle = goldenAngle * i; points.push(new THREE.Vector3(Math.cos(angle) * ring * radius, y * radius, Math.sin(angle) * ring * radius)); }
    } else if (type === 'line') {
        for (let i = 0; i < total; i += 1) points.push(new THREE.Vector3((i - (total - 1) / 2) * gap, 0, 0));
    } else if (type === 'grid') {
        const columns = Math.ceil(Math.sqrt(total)); const rows = Math.ceil(total / columns);
        for (let i = 0; i < total; i += 1) points.push(new THREE.Vector3((i % columns - (columns - 1) / 2) * gap, 0, (Math.floor(i / columns) - (rows - 1) / 2) * gap));
    } else if (type === 'v') {
        points.push(new THREE.Vector3(0, 0, 0));
        for (let i = 1; i < total; i += 1) { const arm = Math.ceil(i / 2); points.push(new THREE.Vector3((i % 2 ? 1 : -1) * arm * gap, 0, arm * gap)); }
    } else if (type === 'diamond') {
        const radius = Math.max(gap * 2, gap * total / 8); const vertices = [new THREE.Vector3(0, 0, radius), new THREE.Vector3(radius, 0, 0), new THREE.Vector3(0, 0, -radius), new THREE.Vector3(-radius, 0, 0)];
        for (let i = 0; i < total; i += 1) { const position = i / total * 4; const edge = Math.floor(position) % 4; points.push(vertices[edge].clone().lerp(vertices[(edge + 1) % 4], position - Math.floor(position))); }
    } else if (type === 'arrow') {
        const shaftCount = Math.max(2, Math.floor(total * .55)); const headCount = total - shaftCount; const shaftLength = Math.max(gap * 2, shaftCount * gap * .7);
        for (let i = 0; i < shaftCount; i += 1) points.push(new THREE.Vector3(0, 0, -shaftLength / 2 + (i / Math.max(1, shaftCount - 1)) * shaftLength * .72));
        if (headCount > 0) points.push(new THREE.Vector3(0, 0, shaftLength / 2));
        for (let i = 1; points.length < total; i += 1) { const step = Math.ceil(i / 2); points.push(new THREE.Vector3((i % 2 ? 1 : -1) * step * gap * .7, 0, shaftLength / 2 - step * gap * .5)); }
    } else if (type === 'cube') {
        const half = Math.max(gap, gap * Math.cbrt(total) * .7); const faceSide = Math.max(1, Math.ceil(Math.sqrt(Math.ceil(total / 6)))); const faces = [['x', half], ['x', -half], ['y', half], ['y', -half], ['z', half], ['z', -half]];
        for (let i = 0; i < total; i += 1) { const [normal, sign] = faces[i % 6]; const layer = Math.floor(i / 6); const u = (layer % faceSide) / Math.max(1, faceSide - 1) * 2 - 1; const v = (Math.floor(layer / faceSide) % faceSide) / Math.max(1, faceSide - 1) * 2 - 1; const point = new THREE.Vector3(); if (normal === 'x') point.set(sign, u * half, v * half); if (normal === 'y') point.set(u * half, sign, v * half); if (normal === 'z') point.set(u * half, v * half, sign); points.push(point); }
    } else if (type === 'helix') {
        const radius = Math.max(gap * 1.5, gap * 2);
        for (let i = 0; i < total; i += 1) { const angle = i / Math.max(1, total - 1) * Math.PI * 5; points.push(new THREE.Vector3(Math.cos(angle) * radius, (i - (total - 1) / 2) * gap * .45, Math.sin(angle) * radius)); }
    } else if (type === 'pyramid') {
        const baseCount = Math.max(1, Math.ceil(total * .55)); const middleCount = Math.max(1, Math.ceil(total * .3)); addSquareLayer(points, baseCount, Math.max(gap * 2, Math.sqrt(baseCount) * gap), 0); addSquareLayer(points, Math.min(middleCount, total - points.length), gap * 1.5, gap * 1.2); if (points.length < total) addSquareLayer(points, total - points.length, gap * .35, gap * 2.4);
    } else if (type === 'layered-rings') {
        addLayeredRings(points, total, gap);
    } else if (type === 'double-helix') {
        addDoubleHelix(points, total, gap);
    } else if (type === 'torus') {
        addTorus(points, total, gap);
    } else if (type === 'starburst') {
        addStarburst(points, total, gap);
    } else if (type === 'galaxy-spiral') {
        addGalaxySpiral(points, total, gap);
    } else if (type === 'wave-ribbon') {
        addWaveRibbon(points, total, gap);
    }
    const result = points.slice(0, total);
    if (result.length !== total || result.some(point => !point.isVector3 || !Number.isFinite(point.x) || !Number.isFinite(point.y) || !Number.isFinite(point.z))) {
        throw new Error(`Formation generator produced invalid coordinates for ${type}`);
    }
    return result;
}

export function formationWorldPositions(formation) {
    const normalized = normalizeFormation(formation);
    const base = generateFormation(normalized.type, normalized.count, normalized.spacing);
    return base.map((point, index) => {
        const override = normalized.overrides?.[index];
        const local = override ? { x: override[0], y: override[1], z: override[2] } : point;
        const world = localToWorldPoint(local, normalized);
        return new THREE.Vector3(world.x, world.y, world.z);
    });
}

export function createFormation(type = 'line', count = 8) { const name = FORMATION_PRESETS.find(item => item.id === type)?.name || (type === 'arrow' ? 'Arrow' : 'Formation'); return { id: `formation-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, name, type, count, spacing: 3, altitude: 12, scale: 1, rotation: { x: 0, y: 0, z: 0 }, position: { x: 0, y: 0, z: 0 }, duration: 5, transition: 3, overrides: {} }; }
