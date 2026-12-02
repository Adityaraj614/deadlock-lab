import * as THREE from 'three';

export const FORMATION_PRESETS = [
    { id: 'line', name: 'Line', dimension: '2D' }, { id: 'circle', name: 'Circle', dimension: '2D' },
    { id: 'grid', name: 'Grid', dimension: '2D' }, { id: 'v', name: 'V Formation', dimension: '2D' },
    { id: 'diamond', name: 'Diamond', dimension: '2D' }, { id: 'arrow', name: 'Arrow', dimension: '2D' },
    { id: 'sphere', name: 'Sphere', dimension: '3D' }, { id: 'cube', name: 'Cube', dimension: '3D' },
    { id: 'helix', name: 'Helix', dimension: '3D' }, { id: 'pyramid', name: 'Pyramid', dimension: '3D' },
];

function addSquareLayer(points, count, extent, y) {
    const side = Math.max(1, Math.ceil(Math.sqrt(count)));
    for (let i = 0; i < count; i += 1) {
        const column = i % side; const row = Math.floor(i / side); const denominator = Math.max(1, side - 1);
        points.push(new THREE.Vector3((column / denominator - .5) * extent, y, (row / denominator - .5) * extent));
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
    }
    return points.slice(0, total);
}

export function formationWorldPositions(formation) {
    const base = generateFormation(formation.type, formation.count, formation.spacing); const euler = new THREE.Euler(formation.rotation.x, formation.rotation.y, formation.rotation.z); const scale = Number(formation.scale) || 1;
    return base.map((point, index) => { const local = formation.overrides?.[index] ? new THREE.Vector3(...formation.overrides[index]) : point; local.multiplyScalar(scale).applyEuler(euler); return local.add(new THREE.Vector3(formation.position.x, formation.altitude + formation.position.y, formation.position.z)); });
}

export function createFormation(type = 'line', count = 8) { return { id: `formation-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, name: FORMATION_PRESETS.find(item => item.id === type)?.name || 'Formation', type, count, spacing: 3, altitude: 12, scale: 1, rotation: { x: 0, y: 0, z: 0 }, position: { x: 0, y: 0, z: 0 }, duration: 5, transition: 3, overrides: {} }; }
