import * as THREE from 'three';

const GROUND_COLORS = {
    grass: 0x2e452b,
    concrete: 0x6b7478,
    asphalt: 0x2d353b,
    dirt: 0x63503b,
};
const GRID_ONLY_COLOR = 0x161f25;

export class EnvironmentManager {
    constructor(scene, options = {}) {
        this.scene = scene;
        this.width = options.width ?? 46;
        this.depth = options.depth ?? 46;
        this.groundType = options.groundType ?? 'grid-only';
        this.gridVisible = options.gridVisible ?? true;
        this.boundaryVisible = options.boundaryVisible ?? false;
        this.group = new THREE.Group();
        this.group.name = 'drone-environment-preview';
        scene.add(this.group);
        this.buildGround();
        this.buildReferenceMarkers();
        this.setGroundType(this.groundType);
    }

    buildGround() {
        const ground = new THREE.Mesh(
            new THREE.PlaneGeometry(this.width, this.depth),
            new THREE.MeshStandardMaterial({
                color: GROUND_COLORS[this.groundType] ?? GRID_ONLY_COLOR,
                metalness: 0.06,
                roughness: 0.94,
                polygonOffset: true,
                polygonOffsetFactor: 2,
                polygonOffsetUnits: 2,
            }),
        );
        ground.rotation.x = -Math.PI / 2;
        ground.receiveShadow = true;
        ground.renderOrder = -2;
        this.group.add(ground);

        const maxDim = Math.max(this.width, this.depth);
        const divisions = Math.max(10, Math.round(maxDim / 10) * 2);
        const grid = new THREE.GridHelper(maxDim, divisions, 0xd6a84b, 0x3b4d56);
        grid.scale.set(this.width / maxDim, 1, this.depth / maxDim);
        grid.position.y = 0.015;
        grid.visible = this.gridVisible;
        grid.material.transparent = true;
        grid.material.opacity = 0.55;
        grid.material.depthWrite = false;
        grid.renderOrder = -1;
        this.group.add(grid);

        this.ground = ground;
        this.grid = grid;
        const boundary = new THREE.LineSegments(
            new THREE.EdgesGeometry(new THREE.BoxGeometry(this.width, 0.12, this.depth)),
            new THREE.LineBasicMaterial({ color: 0xD6A84B, transparent: true, opacity: 0.86 }),
        );
        boundary.position.y = 0.08;
        boundary.visible = this.boundaryVisible;
        this.group.add(boundary);
        this.boundary = boundary;
    }

    buildReferenceMarkers() {
        const material = new THREE.MeshBasicMaterial({ color: 0x79B9C5, transparent: true, opacity: 0.52, depthWrite: false });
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
        this.setGroundType(this.groundType);
    }

    setGroundType(type) {
        this.groundType = type === 'grid-only' || GROUND_COLORS[type] ? type : 'grid-only';
        const gridOnly = this.groundType === 'grid-only';
        if (this.ground) {
            this.ground.visible = !gridOnly;
            if (!gridOnly && this.ground.material?.color) this.ground.material.color.setHex(GROUND_COLORS[this.groundType]);
        }
        this.scene.background?.setHex(gridOnly ? GRID_ONLY_COLOR : 0x111820);
        if (this.scene.fog) this.scene.fog.color.setHex(gridOnly ? GRID_ONLY_COLOR : 0x111820);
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
