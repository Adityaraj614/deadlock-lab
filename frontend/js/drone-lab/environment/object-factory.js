import * as THREE from 'three';

const colors = { structure: 0x6f7c83, obstacle: 0xc47a45, restricted: 0xd14e55, spawn: 0x4bb8c8 };
export function createObjectMesh(record, assetManager = null) {
    if (record.assetId && assetManager) {
        const mesh = assetManager.createPlaceholder(record);
        applyRecordToMesh(mesh, record);
        return mesh;
    }
    if (record.type === 'tree-deciduous') return createTreeMesh(record);
    if (record.type === 'road-straight') return createRoadStraightMesh(record);
    if (record.type === 'road-curve') return createRoadCurveMesh(record);
    if (record.type === 't-junction') return createTJunctionMesh(record);
    if (record.type === 'crossroad') return createCrossroadMesh(record);
    if (record.type === 'path-pedestrian') return createPedestrianPathwayMesh(record);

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
export function createRoadStraightMesh(record) {
    const [length, width, thickness] = [record.dimensions.width, record.dimensions.height, record.dimensions.depth];
    const surfaceType = record.properties && record.properties.surfaceType ? record.properties.surfaceType : 'asphalt';
    const color = surfaceType === 'concrete' ? 0xf0f0f0 : 0x2d3142;
    const geometry = new THREE.BoxGeometry(length, thickness, width);
    const material = new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0.3 });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = true; mesh.receiveShadow = true;
    mesh.position.y = thickness / 2;
    mesh.userData.objectId = record.id;
    mesh.userData.baseDimensions = { ...record.dimensions };
    applyRecordToMesh(mesh, record);
    return mesh;
}
export function createRoadCurveMesh(record) {
    const radius = (record.properties && record.properties.radius) !== undefined ? record.properties.radius : 10;
    const width = (record.properties && record.properties.width) !== undefined ? record.properties.width : 5;
    const span = (record.properties && record.properties.span) !== undefined ? record.properties.span : Math.PI / 2;
    const direction = (record.properties && record.properties.direction) !== undefined ? record.properties.direction : 'right';
    const surfaceType = record.properties && record.properties.surfaceType ? record.properties.surfaceType : 'asphalt';
    const isConcrete = surfaceType === 'concrete';
    const roadColor = isConcrete ? 0xf0f0f0 : 0x2d3142;
    const geometry = new THREE.RingGeometry(radius - width / 2, radius + width / 2, 32, 1, 0, span);
    geometry.rotateX(-Math.PI / 2);
    const material = new THREE.MeshStandardMaterial({ color: roadColor, roughness: 0.9, metalness: 0.1 });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = true; mesh.receiveShadow = true;
    mesh.position.y = 0.02;
    const centerX = radius * Math.sin(span / 2) * (direction === 'right' ? 1 : -1);
    const centerZ = radius * Math.cos(span / 2);
    mesh.position.x = centerX;
    mesh.position.z = centerZ;
    mesh.rotation.z = span / 2 * (direction === 'right' ? 1 : -1);
    mesh.userData.objectId = record.id;
    mesh.userData.baseDimensions = { ...record.dimensions };
    mesh.userData.roadProps = { radius, width, span, direction, surfaceType };
    applyRecordToMesh(mesh, record);
    return mesh;
}
export function createTJunctionMesh(record) {
    const armLength = (record.properties && record.properties.armLength) !== undefined ? record.properties.armLength : 10;
    const armWidth = (record.properties && record.properties.armWidth) !== undefined ? record.properties.armWidth : 5;
    const surfaceType = record.properties && record.properties.surfaceType ? record.properties.surfaceType : 'asphalt';
    const isConcrete = surfaceType === 'concrete';
    const roadColor = isConcrete ? 0xf0f0f0 : 0x2d3142;
    const geometry = new THREE.BoxGeometry(armLength, armWidth, armWidth);
    const material = new THREE.MeshStandardMaterial({ color: roadColor, roughness: 0.85, metalness: 0.3 });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = true; mesh.receiveShadow = true;
    mesh.position.y = armWidth / 2;
    mesh.position.x = -armLength / 2;
    mesh.userData.objectId = record.id;
    mesh.userData.baseDimensions = { ...record.dimensions };
    mesh.userData.roadProps = { armLength, armWidth, surfaceType };
    applyRecordToMesh(mesh, record);
    return mesh;
}
export function createCrossroadMesh(record) {
    const armLength = (record.properties && record.properties.armLength) !== undefined ? record.properties.armLength : 12;
    const armWidth = (record.properties && record.properties.armWidth) !== undefined ? record.properties.armWidth : 5;
    const intersectionSize = (record.properties && record.properties.intersectionSize) !== undefined ? record.properties.intersectionSize : 5;
    const surfaceType = record.properties && record.properties.surfaceType ? record.properties.surfaceType : 'asphalt';
    const isConcrete = surfaceType === 'concrete';
    const roadColor = isConcrete ? 0xf0f0f0 : 0x2d3142;
    const geometry = new THREE.BoxGeometry(armLength, armWidth, armWidth);
    const material = new THREE.MeshStandardMaterial({ color: roadColor, roughness: 0.85, metalness: 0.3 });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = true; mesh.receiveShadow = true;
    mesh.position.y = armWidth / 2;
    mesh.position.x = -armLength / 2 + intersectionSize / 2;
    mesh.userData.objectId = record.id;
    mesh.userData.baseDimensions = { ...record.dimensions };
    mesh.userData.roadProps = { armLength, armWidth, intersectionSize, surfaceType };
    applyRecordToMesh(mesh, record);
    return mesh;
}
export function createPedestrianPathwayMesh(record) {
    const [length, width, thickness] = [record.dimensions.width, record.dimensions.height, record.dimensions.depth];
    const surfaceType = record.properties && record.properties.surfaceType ? record.properties.surfaceType : 'concrete';
    const color = surfaceType === 'asphalt' ? 0x2d3142 : 0xf0f0f0;
    const geometry = new THREE.BoxGeometry(length, thickness, width);
    const material = new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0.3 });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = true; mesh.receiveShadow = true;
    mesh.position.y = thickness / 2;
    mesh.userData.objectId = record.id;
    mesh.userData.baseDimensions = { ...record.dimensions };
    applyRecordToMesh(mesh, record);
    return mesh;
}
export function createTreeMesh(record) {
    const group = new THREE.Group();
    group.userData.objectId = record.id;
    group.userData.baseDimensions = { ...record.dimensions };
    group.userData.trunkMesh = null;
    group.userData.canopyMesh = null;

    // Trunk: cylinder
    const trunkHeight = record.dimensions.height * 0.6;
    const trunkRadius = ('trunkDiameter' in (record.properties || {}) ? record.properties.trunkDiameter : 2) / 2;
    const trunkGeom = new THREE.CylinderGeometry(trunkRadius, trunkRadius, trunkHeight, 12, 1);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x8b5a2b, roughness: 0.8, metalness: 0.1 });
    const trunk = new THREE.Mesh(trunkGeom, trunkMat);
    trunk.userData.objectId = record.id;
    trunk.position.y = trunkHeight / 2;
    group.add(trunk);
    group.userData.trunkMesh = trunk;

    // Canopy: simple low-poly hemisphere sitting on trunk
    const canopyHeight = record.dimensions.height - trunkHeight;
    const canopyRadius = ('canopyWidth' in (record.properties || {}) ? record.properties.canopyWidth : 6) / 2;
    const canopyGeom = new THREE.SphereGeometry(canopyRadius, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2);
    const canopyMat = new THREE.MeshStandardMaterial({ color: 0x2c7a7b, roughness: 0.9, metalness: 0 });
    const canopy = new THREE.Mesh(canopyGeom, canopyMat);
    canopy.userData.objectId = record.id;
    canopy.position.y = trunkHeight + canopyHeight / 2;
    canopy.rotation.x = -Math.PI / 2;
    group.add(canopy);
    group.userData.canopyMesh = canopy;

    // Apply initial record transforms
    applyRecordToMesh(group, record);
    return group;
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
    const base = mesh.userData.baseDimensions || record.dimensions || { width: 1, height: 1, depth: 1 };
    const dims = record.dimensions || base;
    const rx = (dims.width || base.width) / (base.width || 1);
    const ry = (dims.height || base.height) / (base.height || 1);
    const rz = (dims.depth || base.depth) / (base.depth || 1);
    record.scale = {
        x: rx ? mesh.scale.x / rx : mesh.scale.x,
        y: ry ? mesh.scale.y / ry : mesh.scale.y,
        z: rz ? mesh.scale.z / rz : mesh.scale.z,
    };
}
