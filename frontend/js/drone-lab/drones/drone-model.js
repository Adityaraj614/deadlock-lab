import * as THREE from 'three';

export function createDroneModel({ color = 0x63c6d6 } = {}) {
    const drone = new THREE.Group();
    const bodyMaterial = new THREE.MeshStandardMaterial({ color: 0x242b2e, metalness: 0.75, roughness: 0.28 });
    const accentMaterial = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.75, metalness: 0.3, roughness: 0.3 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.25, 0.7), bodyMaterial);
    drone.add(body);

    const armGeometry = new THREE.CylinderGeometry(0.045, 0.045, 1.25, 8);
    const rotorGeometry = new THREE.CylinderGeometry(0.18, 0.18, 0.035, 16);
    [[-0.55, 0.12, -0.38], [0.55, 0.12, -0.38], [-0.55, 0.12, 0.38], [0.55, 0.12, 0.38]].forEach(([x, y, z]) => {
        const arm = new THREE.Mesh(armGeometry, bodyMaterial);
        arm.rotation.z = Math.PI / 2;
        arm.position.set(x / 2, y, z / 2);
        drone.add(arm);
        const rotor = new THREE.Mesh(rotorGeometry, accentMaterial);
        rotor.position.set(x, y + 0.1, z);
        drone.add(rotor);
    });

    const beacon = new THREE.PointLight(color, 0.7, 3);
    beacon.position.y = 0.28;
    drone.add(beacon);
    drone.userData.disposable = [bodyGeometry(body), armGeometry, rotorGeometry, bodyMaterial, accentMaterial];
    return drone;
}

function bodyGeometry(body) {
    return body.geometry;
}
