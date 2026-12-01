import * as THREE from 'three';

const colors = { structure: 0x6f7c83, obstacle: 0xc47a45, restricted: 0xd14e55, spawn: 0x4bb8c8 };
export function createObjectMesh(record) {
    const [width, height, depth] = [record.dimensions.width, record.dimensions.height, record.dimensions.depth];
    let geometry;
    if (record.type === 'cylinder-obstacle') geometry = new THREE.CylinderGeometry(width / 2, width / 2, height, 24);
    else if (record.type === 'sphere-obstacle') geometry = new THREE.SphereGeometry(width / 2, 24, 16);
    else geometry = new THREE.BoxGeometry(width, height, depth);
    const material = new THREE.MeshStandardMaterial({ color: colors[record.category] || 0x8d98a0, roughness: 0.75, metalness: 0.1, transparent: record.category === 'restricted', opacity: record.category === 'restricted' ? 0.42 : 1 });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = true; mesh.receiveShadow = true;
    if (record.type === 'no-fly-zone') mesh.position.y = 0.12;
    if (record.type === 'spawn-point' || record.type === 'landing-point') {
        mesh.geometry.dispose(); mesh.geometry = new THREE.ConeGeometry(0.8, 2.4, 4);
        mesh.material.color.set(record.type === 'landing-point' ? 0x65c18c : 0x4bb8c8);
    }
    mesh.userData.objectId = record.id; mesh.userData.baseDimensions = { ...record.dimensions };
    applyRecordToMesh(mesh, record);
    return mesh;
}
export function applyRecordToMesh(mesh, record) {
    mesh.position.set(record.position.x, record.position.y, record.position.z);
    mesh.rotation.set(record.rotation.x, record.rotation.y, record.rotation.z);
    const base = mesh.userData.baseDimensions || record.dimensions;
    mesh.scale.set(record.scale.x * record.dimensions.width / base.width, record.scale.y * record.dimensions.height / base.height, record.scale.z * record.dimensions.depth / base.depth);
    mesh.visible = record.visible;
}
export function updateRecordFromMesh(record, mesh) {
    record.position = { x: mesh.position.x, y: mesh.position.y, z: mesh.position.z };
    record.rotation = { x: mesh.rotation.x, y: mesh.rotation.y, z: mesh.rotation.z };
    record.scale = { x: mesh.scale.x, y: mesh.scale.y, z: mesh.scale.z };
}
