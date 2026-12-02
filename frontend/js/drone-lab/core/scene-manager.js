import * as THREE from 'three';
import { CameraManager } from './camera-manager.js';
import { createControls } from './controls-manager.js';
import { DroneManager } from '../drones/drone-manager.js';
import { EnvironmentManager } from '../environment/environment-manager.js';

export class SceneManager {
    constructor(container, renderer) {
        this.container = container;
        this.renderer = renderer;
        this.scene = new THREE.Scene();
        this.scene.background = new THREE.Color(0x0d1518);
        this.scene.fog = new THREE.Fog(0x0d1518, 32, 100);
        this.cameraManager = new CameraManager(container.clientWidth / Math.max(container.clientHeight, 1));
        this.controls = createControls(this.cameraManager.camera, renderer.domElement, this.cameraManager.currentTarget);
        this.cameraTransition = false;
        this.controls.addEventListener('start', () => {
            this.cameraTransition = false;
        });
        this.environment = new EnvironmentManager(this.scene);
        this.drones = new DroneManager(this.scene);
        this.startTime = performance.now();
        this.addLights();
    }

    addLights() {
        this.scene.add(new THREE.HemisphereLight(0x9ed9e0, 0x101417, 1.6));
        const keyLight = new THREE.DirectionalLight(0xffe7b0, 2.2);
        keyLight.position.set(8, 18, 10);
        this.scene.add(keyLight);
        const rimLight = new THREE.PointLight(0x3faebe, 18, 45);
        rimLight.position.set(-12, 8, -10);
        this.scene.add(rimLight);
    }

    setFeature(featureId) {
        this.cameraManager.currentTarget.copy(this.controls.target);
        this.cameraManager.setView(featureId);
        this.cameraTransition = true;
        this.drones.setFormation(featureId);
        this.environment.setFeature(featureId);
    }

    resize() {
        this.cameraManager.resize(this.container.clientWidth / Math.max(this.container.clientHeight, 1));
    }

    render() {
        const elapsed = (performance.now() - this.startTime) / 1000;
        if (this.cameraTransition) {
            this.cameraManager.update();
            this.controls.target.copy(this.cameraManager.currentTarget);
            if (
                this.cameraManager.camera.position.distanceToSquared(this.cameraManager.destination) < 0.04
                && this.cameraManager.currentTarget.distanceToSquared(this.cameraManager.targetDestination) < 0.04
            ) {
                this.cameraTransition = false;
            }
        }
        this.controls.update();
        this.drones.update(elapsed);
        this.renderer.render(this.scene, this.cameraManager.camera);
    }

    dispose() {
        this.controls.dispose();
        this.drones.dispose();
        this.environment.dispose();
        this.scene.traverse(child => {
            child.geometry?.dispose();
            if (Array.isArray(child.material)) child.material.forEach(material => material.dispose());
            else child.material?.dispose();
        });
    }
}
