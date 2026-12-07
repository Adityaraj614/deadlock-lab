import * as THREE from 'three';

const CAMERA_VIEWS = {
    show: { position: [18, 15, 22], target: [0, 2, 0] },
    environment: { position: [24, 20, 26], target: [0, 0, 0] },
    'environment-editor': { position: [70, 55, 72], target: [0, 0, 0] },
    top: { position: [0, 72, 0.01], target: [0, 0, 0] },
    front: { position: [0, 30, 78], target: [0, 8, 0] },
    side: { position: [78, 30, 0], target: [0, 8, 0] },
    missions: { position: [14, 11, 24], target: [0, 3, 0] },
    simulation: { position: [20, 10, 18], target: [0, 2, 0] },
    analytics: { position: [12, 18, 20], target: [0, 1, 0] },
};

export class CameraManager {
    constructor(aspect) {
        this.camera = new THREE.PerspectiveCamera(42, aspect, 0.1, 250);
        this.camera.position.set(18, 15, 22);
        this.currentTarget = new THREE.Vector3(0, 2, 0);
        this.destination = this.camera.position.clone();
        this.targetDestination = this.currentTarget.clone();
        this.camera.lookAt(this.currentTarget);
    }

    setView(featureId) {
        const view = CAMERA_VIEWS[featureId] || CAMERA_VIEWS.show;
        this.destination.set(...view.position);
        this.targetDestination.set(...view.target);
    }

    reset(featureId = 'show') {
        const view = CAMERA_VIEWS[featureId] || CAMERA_VIEWS.show;
        this.camera.position.set(...view.position);
        this.currentTarget.set(...view.target);
        this.destination.set(...view.position);
        this.targetDestination.set(...view.target);
        this.camera.lookAt(this.currentTarget);
    }

    focus(position, distance = 28) {
        this.targetDestination.copy(position);
        this.destination.set(position.x + distance * 0.75, position.y + distance * 0.6, position.z + distance * 0.75);
    }

    fitBounds(width, depth, padding = 1.15) {
        const distance = this.boundsDistance(width, depth, padding);
        const direction = new THREE.Vector3(0.68, 0.58, 0.68).normalize();
        this.targetDestination.set(0, 0, 0);
        this.destination.copy(direction).multiplyScalar(distance);
    }

    fitBox(bounds, padding = 1.05) {
        if (!bounds?.isBox3 || bounds.isEmpty()) return;
        const center = bounds.getCenter(new THREE.Vector3());
        const radius = bounds.getSize(new THREE.Vector3()).length() / 2;
        const verticalFov = THREE.MathUtils.degToRad(this.camera.fov);
        const horizontalFov = 2 * Math.atan(Math.tan(verticalFov / 2) * this.camera.aspect);
        const distance = Math.max(12, radius / Math.sin(Math.min(verticalFov, horizontalFov) / 2) * padding);
        const direction = new THREE.Vector3(0.68, 0.58, 0.68).normalize();
        this.targetDestination.copy(center);
        this.destination.copy(center).addScaledVector(direction, distance);
    }

    boundsDistance(width, depth, padding = 1.15) {
        const radius = Math.hypot(Number(width) || 10, Number(depth) || 10) / 2;
        const verticalFov = THREE.MathUtils.degToRad(this.camera.fov);
        const horizontalFov = 2 * Math.atan(Math.tan(verticalFov / 2) * this.camera.aspect);
        return radius / Math.sin(Math.min(verticalFov, horizontalFov) / 2) * padding;
    }

    focusDistance(radius) {
        const verticalFov = THREE.MathUtils.degToRad(this.camera.fov);
        const horizontalFov = 2 * Math.atan(Math.tan(verticalFov / 2) * this.camera.aspect);
        return Math.max(24, Number(radius) || 0) / Math.sin(Math.min(verticalFov, horizontalFov) / 2) * 1.15;
    }

    resize(aspect) {
        this.camera.aspect = aspect;
        this.camera.updateProjectionMatrix();
    }

    update() {
        this.camera.position.lerp(this.destination, 0.055);
        this.currentTarget.lerp(this.targetDestination, 0.055);
        this.camera.lookAt(this.currentTarget);
    }
}
