import * as THREE from 'three';
import { createDroneModel } from './drone-model.js';

export class DroneManager {
    constructor(scene) {
        this.group = new THREE.Group();
        this.group.name = 'drone-fleet-preview';
        this.drones = [];
        this.scene = scene;
        scene.add(this.group);
        this.createFleet(8);
    }

    createFleet(count) {
        for (let index = 0; index < count; index += 1) {
            const drone = createDroneModel({ color: index % 3 === 0 ? 0xC6A15B : 0x63c6d6 });
            drone.userData.baseY = 3.6 + (index % 2) * 0.35;
            drone.userData.phase = index * 0.7;
            this.drones.push(drone);
            this.group.add(drone);
        }
        this.setFormation('show');
    }

    setFormation(featureId) {
        const radius = featureId === 'environment' ? 6.5 : featureId === 'analytics' ? 4.4 : 5.5;
        this.drones.forEach((drone, index) => {
            const angle = (index / this.drones.length) * Math.PI * 2;
            drone.userData.destination = new THREE.Vector3(Math.cos(angle) * radius, drone.userData.baseY, Math.sin(angle) * radius);
        });
    }

    update(elapsed) {
        this.drones.forEach(drone => {
            const destination = drone.userData.destination;
            drone.position.lerp(destination, 0.045);
            drone.position.y += Math.sin(elapsed * 1.4 + drone.userData.phase) * 0.0018;
            drone.rotation.y += 0.002;
        });
    }

    dispose() {
        this.drones.forEach(drone => {
            drone.userData.disposable?.forEach(resource => resource.dispose());
            drone.traverse(child => {
                if (child.isPointLight) child.dispose?.();
            });
        });
        this.scene.remove(this.group);
        this.drones = [];
    }
}
