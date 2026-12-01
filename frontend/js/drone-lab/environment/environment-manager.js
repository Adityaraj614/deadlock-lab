import * as THREE from 'three';

export class EnvironmentManager {
    constructor(scene, options = {}) {
        this.scene = scene;
        this.width = options.width ?? 46;
        this.depth = options.depth ?? 46;
        this.gridVisible = options.gridVisible ?? true;
        this.boundaryVisible = options.boundaryVisible ?? false;
        this.group = new THREE.Group();
        this.group.name = 'drone-environment-preview';
        scene.add(this.group);
        this.buildGround();
        this.buildReferenceMarkers();
    }

    buildGround() {
        const ground = new THREE.Mesh(
            new THREE.PlaneGeometry(this.width, this.depth),
            new THREE.MeshStandardMaterial({ color: 0x10191c, metalness: 0.2, roughness: 0.9 }),
        );
        ground.rotation.x = -Math.PI / 2;
        this.group.add(ground);
        const grid = new THREE.GridHelper(Math.max(this.width, this.depth), 20, 0x35616a, 0x1d3439);
        grid.position.y = 0.02;
        grid.visible = this.gridVisible;
        this.group.add(grid);
        this.ground = ground;
        this.grid = grid;
        const boundary = new THREE.LineSegments(
            new THREE.EdgesGeometry(new THREE.BoxGeometry(this.width, 0.12, this.depth)),
            new THREE.LineBasicMaterial({ color: 0xC6A15B, transparent: true, opacity: 0.75 }),
        );
        boundary.position.y = 0.08;
        boundary.visible = this.boundaryVisible;
        this.group.add(boundary);
        this.boundary = boundary;
    }

    buildReferenceMarkers() {
        const material = new THREE.MeshBasicMaterial({ color: 0xC6A15B, transparent: true, opacity: 0.65 });
        [-8, 8].forEach(x => {
            const marker = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 16), material);
            marker.position.set(x, 0.05, 0);
            this.group.add(marker);
        });
    }

    setFeature(featureId) {
        this.group.children.forEach((child, index) => {
            if (index === 0) return;
            child.visible = featureId !== 'missions' || index < 4;
        });
    }

    setDimensions(width, depth) {
        this.width = Math.max(10, Number(width) || 100);
        this.depth = Math.max(10, Number(depth) || 100);
        [this.ground, this.grid, this.boundary].forEach(object => {
            if (!object) return;
            object.traverse(child => {
                child.geometry?.dispose();
                if (Array.isArray(child.material)) child.material.forEach(material => material.dispose());
                else child.material?.dispose();
            });
            object.removeFromParent();
        });
        this.buildGround();
    }

    setGridVisible(visible) {
        this.gridVisible = Boolean(visible);
        if (this.grid) this.grid.visible = this.gridVisible;
    }

    setBoundaryVisible(visible) {
        this.boundaryVisible = Boolean(visible);
        if (this.boundary) this.boundary.visible = this.boundaryVisible;
    }

    dispose() {
        this.group.traverse(child => {
            child.geometry?.dispose();
            if (Array.isArray(child.material)) child.material.forEach(material => material.dispose());
            else child.material?.dispose();
        });
        this.group.removeFromParent();
    }
}
