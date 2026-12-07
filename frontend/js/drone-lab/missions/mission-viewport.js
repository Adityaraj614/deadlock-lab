import * as THREE from 'three';
import { createRenderer } from '../core/renderer.js';
import { CameraManager } from '../core/camera-manager.js';
import { createControls } from '../core/controls-manager.js';
import { EnvironmentManager } from '../environment/environment-manager.js';
import { AssetManager } from '../environment/asset-manager.js';
import { applyRecordToMesh, createObjectMesh } from '../environment/object-factory.js';
import { createDroneModel } from '../drones/drone-model.js';

export const DRONE_COLORS = [
    0x4bb8c8, // cyan
    0xc6a15b, // gold
    0x65c18c, // emerald
    0x8e7ad8, // violet
    0xe07a5f, // coral
];

export const ZONE_COLORS = [
    0x4bb8c8,
    0xc6a15b,
    0x8e7ad8,
    0x65c18c,
    0xe07a5f,
    0x74a9d8,
];

export function droneColorHex(index) {
    return DRONE_COLORS[index % DRONE_COLORS.length];
}

export function droneColorCss(index) {
    return `#${droneColorHex(index).toString(16).padStart(6, '0')}`;
}

export function zoneColorHex(index) {
    return ZONE_COLORS[index % ZONE_COLORS.length];
}

export function zoneColorCss(index) {
    return `#${zoneColorHex(index).toString(16).padStart(6, '0')}`;
}

function disposeObject3D(root) {
    if (!root) return;
    root.traverse(child => {
        if (child.geometry) child.geometry.dispose();
        if (Array.isArray(child.material)) {
            child.material.forEach(mat => {
                mat.map?.dispose?.();
                mat.dispose?.();
            });
        } else if (child.material) {
            child.material.map?.dispose?.();
            child.material.dispose?.();
        }
        if (child.isPointLight) child.dispose?.();
    });
}

function createTextSprite(lines, { accent = '#c6a15b', bg = 'rgba(7, 16, 20, 0.88)', scale = 0.032 } = {}) {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    const fontPrimary = '700 24px Inter, system-ui, sans-serif';
    const fontSecondary = '600 18px Inter, system-ui, sans-serif';

    ctx.font = fontPrimary;
    const lineWidths = lines.map((line, i) => {
        ctx.font = i === 0 ? fontPrimary : fontSecondary;
        return ctx.measureText(String(line)).width;
    });
    const width = Math.max(120, Math.ceil(Math.max(...lineWidths, 40) + 36));
    const lineHeight = 28;
    const height = Math.max(48, 22 + lines.length * lineHeight);
    canvas.width = width;
    canvas.height = height;

    ctx.fillStyle = bg;
    ctx.strokeStyle = accent;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(2, 2, width - 4, height - 4, 10);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    lines.forEach((line, i) => {
        ctx.font = i === 0 ? fontPrimary : fontSecondary;
        ctx.fillStyle = i === 0 ? '#edf3f0' : accent;
        const y = 20 + i * lineHeight + (lines.length === 1 ? 4 : 0);
        ctx.fillText(String(line), width / 2, y);
    });

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false });
    const sprite = new THREE.Sprite(material);
    sprite.scale.set(width * scale, height * scale, 1);
    sprite.renderOrder = 20;
    return sprite;
}

export class MissionViewport {
    constructor(container, { onAssetWarning = null, onGroundPick = null } = {}) {
        this.container = container;
        this.onAssetWarning = onAssetWarning;
        this.onGroundPick = onGroundPick;
        this.disposed = false;
        this.loadToken = 0;
        this.pickMode = null;
        this.currentEnvironmentId = null;
        this.currentEnvironment = null;

        this.scene = new THREE.Scene();
        this.scene.background = new THREE.Color(0x111820);
        this.scene.fog = new THREE.Fog(0x111820, 90, 240);

        this.scene.add(new THREE.AmbientLight(0xc1d2d8, 0.28));
        this.scene.add(new THREE.HemisphereLight(0xd8edf0, 0x293640, 1.65));
        this.keyLight = new THREE.DirectionalLight(0xffe7bd, 2.1);
        this.keyLight.position.set(30, 55, 20);
        this.keyLight.castShadow = true;
        this.keyLight.shadow.mapSize.set(1024, 1024);
        this.keyLight.shadow.camera.near = 1;
        this.keyLight.shadow.camera.far = 220;
        this.keyLight.shadow.camera.left = -90;
        this.keyLight.shadow.camera.right = 90;
        this.keyLight.shadow.camera.top = 90;
        this.keyLight.shadow.camera.bottom = -90;
        this.keyLight.shadow.bias = -0.0002;
        this.scene.add(this.keyLight);

        this.assetManager = new AssetManager();
        this.rendererHandle = createRenderer(container);
        const aspect = container.clientWidth / Math.max(container.clientHeight, 1);
        this.cameraManager = new CameraManager(aspect);
        this.cameraManager.reset('environment-editor');
        this.controls = createControls(this.cameraManager.camera, this.rendererHandle.renderer.domElement);

        this.environmentVisuals = new EnvironmentManager(this.scene, {
            width: 100,
            depth: 100,
            groundType: 'grid-only',
            gridVisible: true,
            boundaryVisible: true,
        });

        this.objectsGroup = new THREE.Group();
        this.objectsGroup.name = 'environment-objects';
        this.zonesGroup = new THREE.Group();
        this.zonesGroup.name = 'search-zones';
        this.dronesGroup = new THREE.Group();
        this.dronesGroup.name = 'mission-drones';
        this.pathsGroup = new THREE.Group();
        this.pathsGroup.name = 'mission-paths';
        this.targetsGroup = new THREE.Group();
        this.targetsGroup.name = 'mission-targets';
        this.scene.add(this.objectsGroup, this.zonesGroup, this.pathsGroup, this.dronesGroup, this.targetsGroup);

        this.droneVisuals = new Map();
        this.droneTargets = new Map();
        this.targetPulseMeshes = [];
        this.raycaster = new THREE.Raycaster();
        this.pointer = new THREE.Vector2();
        this.groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
        this.pointerDownPos = null;
        this.clock = new THREE.Clock();
        this.playbackSpeed = 1;

        this.resizeObserver = new ResizeObserver(() => this.resize());
        this.resizeObserver.observe(container);
        this.bindPointerPick();
        this.animationFrame = requestAnimationFrame(() => this.loop());
    }

    bindPointerPick() {
        const dom = this.rendererHandle.renderer.domElement;
        this.onPointerDown = event => {
            this.pointerDownPos = { x: event.clientX, y: event.clientY, button: event.button };
        };
        this.onPointerUp = event => {
            if (!this.pickMode || !this.pointerDownPos) return;
            const moved = Math.hypot(event.clientX - this.pointerDownPos.x, event.clientY - this.pointerDownPos.y);
            const btn = this.pointerDownPos.button;
            this.pointerDownPos = null;
            if (btn !== 0 || moved > 5) return;
            const rect = dom.getBoundingClientRect();
            this.pointer.set(
                ((event.clientX - rect.left) / rect.width) * 2 - 1,
                -((event.clientY - rect.top) / rect.height) * 2 + 1,
            );
            this.raycaster.setFromCamera(this.pointer, this.cameraManager.camera);
            const hit = new THREE.Vector3();
            if (this.raycaster.ray.intersectPlane(this.groundPlane, hit)) {
                this.onGroundPick?.({
                    x: Math.round(hit.x * 10) / 10,
                    z: Math.round(hit.z * 10) / 10,
                    mode: this.pickMode,
                });
            }
        };
        dom.addEventListener('pointerdown', this.onPointerDown);
        dom.addEventListener('pointerup', this.onPointerUp);
    }

    setPickMode(mode) {
        this.pickMode = mode || null;
        this.rendererHandle.renderer.domElement.style.cursor = mode ? 'crosshair' : '';
    }

    setPlaybackSpeed(speed) {
        this.playbackSpeed = Math.max(0.25, Math.min(4, Number(speed) || 1));
    }

    resize() {
        if (this.disposed) return;
        const width = this.container.clientWidth;
        const height = this.container.clientHeight;
        if (width <= 0 || height <= 0) return;
        this.rendererHandle.resize();
        this.cameraManager.resize(width / height);
        if (this.currentEnvironment) this.fitEnvironment(this.currentEnvironment, true);
    }

    updateCameraBounds(environment) {
        const width = Math.max(10, Number(environment?.ground?.width) || 100);
        const depth = Math.max(10, Number(environment?.ground?.depth) || 100);
        const maxAltitude = Math.max(1, Number(environment?.ground?.maxAltitude) || 120);
        const groundRadius = Math.hypot(width, depth) / 2;
        const fitDistance = this.cameraManager.boundsDistance(width, depth, 1.15);
        const maxDistance = THREE.MathUtils.clamp(fitDistance * 1.45, 65, 1400);
        const sceneRadius = groundRadius + maxAltitude;
        this.controls.minDistance = 4;
        this.controls.maxDistance = maxDistance;
        this.cameraManager.camera.near = 0.2;
        this.cameraManager.camera.far = Math.max(300, maxDistance + sceneRadius + 80);
        this.cameraManager.camera.updateProjectionMatrix();
        this.scene.fog.near = Math.max(40, maxDistance * 0.5, groundRadius * 0.9);
        this.scene.fog.far = Math.max(this.scene.fog.near + 160, maxDistance + sceneRadius + 100);

        const halfExtent = Math.max(width, depth) * 0.65;
        this.keyLight.shadow.camera.left = -halfExtent;
        this.keyLight.shadow.camera.right = halfExtent;
        this.keyLight.shadow.camera.top = halfExtent;
        this.keyLight.shadow.camera.bottom = -halfExtent;
        this.keyLight.shadow.camera.far = Math.max(220, halfExtent * 3);
        this.keyLight.shadow.camera.updateProjectionMatrix();
    }

    fitEnvironment(environment, instant = true) {
        if (!environment?.ground) return;
        this.updateCameraBounds(environment);
        const bounds = this.getEnvironmentBounds(environment);
        this.cameraManager.fitBox(bounds, 1.05);
        const radius = bounds.getSize(new THREE.Vector3()).length() / 2;
        const fitDistance = Math.max(12, this.cameraManager.focusDistance(radius) * 0.92);
        this.controls.maxDistance = THREE.MathUtils.clamp(fitDistance * 1.65, 65, 1400);
        if (instant) {
            this.cameraManager.camera.position.copy(this.cameraManager.destination);
            this.cameraManager.currentTarget.copy(this.cameraManager.targetDestination);
            this.cameraManager.camera.lookAt(this.cameraManager.currentTarget);
            this.controls.target.copy(this.cameraManager.currentTarget);
            this.controls.update();
        }
    }

    getEnvironmentBounds(environment) {
        const width = Math.max(10, Number(environment?.ground?.width) || 100);
        const depth = Math.max(10, Number(environment?.ground?.depth) || 100);
        const bounds = new THREE.Box3(
            new THREE.Vector3(-width / 2, 0, -depth / 2),
            new THREE.Vector3(width / 2, 0, depth / 2),
        );
        this.objectsGroup.updateMatrixWorld(true);
        this.objectsGroup.children.forEach(object => {
            if (!object.visible) return;
            const objectBounds = new THREE.Box3().setFromObject(object);
            if (!objectBounds.isEmpty()) bounds.union(objectBounds);
        });
        return bounds;
    }

    clearGroup(group) {
        while (group.children.length > 0) {
            const child = group.children[0];
            group.remove(child);
            disposeObject3D(child);
        }
    }

    async loadEnvironment(environment, { fitCamera = true } = {}) {
        const token = ++this.loadToken;
        this.clearGroup(this.objectsGroup);
        if (!environment) {
            this.currentEnvironmentId = null;
            this.currentEnvironment = null;
            this.environmentVisuals.setDimensions(100, 100);
            this.environmentVisuals.setGroundType('grid-only');
            this.environmentVisuals.setGridVisible(true);
            this.environmentVisuals.setBoundaryVisible(true);
            return { failedAssets: [] };
        }

        const ground = environment.ground || { width: 100, depth: 100, maxAltitude: 120, type: 'grid-only' };
        this.currentEnvironment = environment;
        this.environmentVisuals.setDimensions(ground.width, ground.depth);
        this.environmentVisuals.setGroundType(ground.type || 'grid-only');
        this.environmentVisuals.setGridVisible(environment.gridVisible !== false);
        this.environmentVisuals.setBoundaryVisible(environment.boundaryVisible !== false);

        const shouldFit = fitCamera && this.currentEnvironmentId !== environment.id;
        this.currentEnvironmentId = environment.id;
        this.updateCameraBounds(environment);
        if (shouldFit) this.fitEnvironment(environment, true);

        const failedAssets = [];
        const hydrationPromises = [];

        for (const record of environment.objects || []) {
            const mesh = createObjectMesh(record, this.assetManager);
            this.objectsGroup.add(mesh);
            if (record.assetId) {
                const promise = this.assetManager
                    .hydrate(record, mesh)
                    .then(hydrated => {
                        if (this.disposed || token !== this.loadToken) {
                            hydrated.removeFromParent();
                            disposeObject3D(hydrated);
                            return;
                        }
                        applyRecordToMesh(hydrated, record);
                    })
                    .catch(error => {
                        if (this.disposed || token !== this.loadToken) return;
                        mesh.removeFromParent();
                        disposeObject3D(mesh);
                        const errMesh = this.assetManager.createErrorPlaceholder(record, error.message);
                        applyRecordToMesh(errMesh, record);
                        this.objectsGroup.add(errMesh);
                        failedAssets.push({ id: record.id, name: record.name, error: error.message });
                    });
                hydrationPromises.push(promise);
            }
        }

        if (hydrationPromises.length > 0) {
            await Promise.allSettled(hydrationPromises);
        }

        if (!this.disposed && token === this.loadToken && fitCamera) this.fitEnvironment(environment, true);

        if (!this.disposed && token === this.loadToken && failedAssets.length > 0) {
            this.onAssetWarning?.(failedAssets);
        }
        return { failedAssets };
    }

    setZones(zones = [], drones = [], zoneStates = null) {
        this.clearGroup(this.zonesGroup);
        const droneIndexById = new Map(drones.map((d, i) => [d.id, i]));
        const stateById = new Map((zoneStates || []).map(z => [z.id, z]));

        zones.forEach((zone, index) => {
            const enabled = zone.enabled !== false;
            const live = stateById.get(zone.id);
            const assignedIndex = droneIndexById.has(zone.assignedDroneId) ? droneIndexById.get(zone.assignedDroneId) : index;
            const color = zoneColorHex(assignedIndex);
            const width = Math.max(2, Number(zone.width) || 18);
            const depth = Math.max(2, Number(zone.depth) || 14);
            const pos = zone.position || { x: 0, y: 0, z: 0 };
            const progress = live ? Number(live.progress || 0) : 0;
            const isCompleted = live?.status === 'completed';

            const group = new THREE.Group();
            group.position.set(Number(pos.x) || 0, 0, Number(pos.z) || 0);

            const baseColor = isCompleted ? 0x65c18c : color;
            const fillMat = new THREE.MeshBasicMaterial({
                color: baseColor,
                transparent: true,
                opacity: enabled ? (isCompleted ? 0.24 : 0.16) : 0.05,
                depthWrite: false,
                side: THREE.DoubleSide,
            });
            const slab = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), fillMat);
            slab.rotation.x = -Math.PI / 2;
            slab.position.y = 0.06;
            group.add(slab);

            const boxGeo = new THREE.BoxGeometry(width, 1.4, depth);
            const edges = new THREE.EdgesGeometry(boxGeo);
            boxGeo.dispose();
            const outline = new THREE.LineSegments(
                edges,
                new THREE.LineBasicMaterial({
                    color: baseColor,
                    transparent: true,
                    opacity: enabled ? 0.9 : 0.35,
                }),
            );
            outline.position.y = 0.72;
            group.add(outline);

            if (progress > 0 && progress < 100) {
                const barWidth = Math.max(0.2, width * (progress / 100));
                const progMat = new THREE.MeshBasicMaterial({
                    color: 0x65c18c,
                    transparent: true,
                    opacity: 0.3,
                    depthWrite: false,
                });
                const progMesh = new THREE.Mesh(new THREE.PlaneGeometry(barWidth, depth), progMat);
                progMesh.rotation.x = -Math.PI / 2;
                progMesh.position.set(-(width - barWidth) / 2, 0.08, 0);
                group.add(progMesh);
            }

            const labelLines = [
                zone.name || zone.id,
                `P${zone.priority ?? 1} · ${zone.assignedDroneId || 'Unassigned'}${live ? ` · ${Math.round(progress)}%` : ''}`,
            ];
            if (!enabled) labelLines[1] += ' (Disabled)';
            const sprite = createTextSprite(labelLines, {
                accent: `#${baseColor.toString(16).padStart(6, '0')}`,
                scale: 0.03,
            });
            sprite.position.set(0, 3.2, 0);
            group.add(sprite);

            this.zonesGroup.add(group);
        });
    }

    syncDrones(drones = [], { live = false } = {}) {
        const keepIds = new Set(drones.map(d => d.id));
        for (const [id, entry] of this.droneVisuals.entries()) {
            if (!keepIds.has(id)) {
                entry.group.removeFromParent();
                disposeObject3D(entry.group);
                this.droneVisuals.delete(id);
                this.droneTargets.delete(id);
            }
        }

        drones.forEach((drone, index) => {
            const color = droneColorHex(index);
            const cssColor = droneColorCss(index);
            const pos = drone.position || drone.startPosition || { x: 0, y: 6, z: 0 };
            const targetVec = new THREE.Vector3(Number(pos.x) || 0, Math.max(0.6, Number(pos.y) || 6), Number(pos.z) || 0);
            const statusText = live ? (drone.state || 'idle').toUpperCase() : (drone.role || 'Drone');
            const labelKey = `${drone.id}|${statusText}`;

            let entry = this.droneVisuals.get(drone.id);
            if (!entry || entry.color !== color) {
                if (entry) {
                    entry.group.removeFromParent();
                    disposeObject3D(entry.group);
                }
                const group = new THREE.Group();
                const model = createDroneModel({ color, includeLight: true });
                model.scale.setScalar(1.35);
                group.add(model);
                const sprite = createTextSprite([drone.id, statusText], { accent: cssColor, scale: 0.028 });
                sprite.position.set(0, 1.85, 0);
                group.add(sprite);
                group.position.copy(targetVec);
                this.dronesGroup.add(group);
                entry = { group, model, sprite, color, labelKey };
                this.droneVisuals.set(drone.id, entry);
            } else if (entry.labelKey !== labelKey) {
                entry.sprite.removeFromParent();
                disposeObject3D(entry.sprite);
                const sprite = createTextSprite([drone.id, statusText], { accent: cssColor, scale: 0.028 });
                sprite.position.set(0, 1.85, 0);
                entry.group.add(sprite);
                entry.sprite = sprite;
                entry.labelKey = labelKey;
            }

            if (live) {
                this.droneTargets.set(drone.id, {
                    position: targetVec,
                    heading: Number(drone.heading) || 0,
                    active: drone.state === 'moving' || drone.state === 'searching' || drone.state === 'returning',
                });
            } else {
                this.droneTargets.delete(drone.id);
                entry.group.position.copy(targetVec);
                entry.model.rotation.y = 0;
            }
        });
    }

    setPaths(drones = []) {
        this.clearGroup(this.pathsGroup);
        drones.forEach((drone, index) => {
            const color = droneColorHex(index);
            if (Array.isArray(drone.plannedPath) && drone.plannedPath.length >= 2) {
                const points = drone.plannedPath.map(p => new THREE.Vector3(p.x, p.y, p.z));
                const geo = new THREE.BufferGeometry().setFromPoints(points);
                const mat = new THREE.LineDashedMaterial({
                    color,
                    transparent: true,
                    opacity: 0.45,
                    dashSize: 1.5,
                    gapSize: 1.0,
                });
                const line = new THREE.Line(geo, mat);
                line.computeLineDistances();
                this.pathsGroup.add(line);
            }
            if (Array.isArray(drone.trail) && drone.trail.length >= 2) {
                const points = drone.trail.map(p => new THREE.Vector3(p.x, p.y, p.z));
                const geo = new THREE.BufferGeometry().setFromPoints(points);
                const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.92 });
                this.pathsGroup.add(new THREE.Line(geo, mat));
            }
        });
    }

    setTargets(targets = []) {
        this.clearGroup(this.targetsGroup);
        this.targetPulseMeshes = [];
        targets.forEach(target => {
            if (!target.detected) return;
            const pos = target.position || { x: 0, y: 0, z: 0 };
            const group = new THREE.Group();
            group.position.set(Number(pos.x) || 0, 0, Number(pos.z) || 0);

            const beacon = new THREE.Mesh(
                new THREE.OctahedronGeometry(0.95, 0),
                new THREE.MeshStandardMaterial({
                    color: 0xff625d,
                    emissive: 0xff625d,
                    emissiveIntensity: 0.85,
                    roughness: 0.25,
                }),
            );
            beacon.position.y = 1.4;
            group.add(beacon);

            const ring = new THREE.Mesh(
                new THREE.RingGeometry(1.4, 2.0, 28),
                new THREE.MeshBasicMaterial({
                    color: 0xff625d,
                    transparent: true,
                    opacity: 0.78,
                    side: THREE.DoubleSide,
                }),
            );
            ring.rotation.x = -Math.PI / 2;
            ring.position.y = 0.12;
            group.add(ring);
            this.targetPulseMeshes.push(ring);

            const sprite = createTextSprite([target.label || target.id, `Detected by ${target.detectedBy || 'fleet'}`], {
                accent: '#ff625d',
                scale: 0.026,
            });
            sprite.position.set(0, 3.6, 0);
            group.add(sprite);
            this.targetsGroup.add(group);
        });
    }

    loop() {
        if (this.disposed) return;
        const delta = Math.min(this.clock.getDelta(), 0.1) * this.playbackSpeed;
        const elapsed = this.clock.elapsedTime;
        const lerpAlpha = 1 - Math.exp(-10 * delta);

        for (const [id, target] of this.droneTargets.entries()) {
            const entry = this.droneVisuals.get(id);
            if (!entry) continue;
            entry.group.position.lerp(target.position, lerpAlpha);
            if (target.active) {
                entry.model.position.y = Math.sin(elapsed * 4.5 + entry.color) * 0.08;
                entry.model.rotation.y = target.heading;
            } else {
                entry.model.position.y = 0;
            }
        }

        for (const ring of this.targetPulseMeshes) {
            const pulse = 1 + 0.22 * Math.sin(elapsed * 4.2);
            ring.scale.set(pulse, pulse, 1);
        }

        this.controls.update();
        this.rendererHandle.renderer.render(this.scene, this.cameraManager.camera);
        this.animationFrame = requestAnimationFrame(() => this.loop());
    }

    dispose() {
        this.disposed = true;
        cancelAnimationFrame(this.animationFrame);
        this.resizeObserver.disconnect();
        const dom = this.rendererHandle.renderer.domElement;
        dom.removeEventListener('pointerdown', this.onPointerDown);
        dom.removeEventListener('pointerup', this.onPointerUp);
        this.clearGroup(this.objectsGroup);
        this.clearGroup(this.zonesGroup);
        this.clearGroup(this.dronesGroup);
        this.clearGroup(this.pathsGroup);
        this.clearGroup(this.targetsGroup);
        this.controls.dispose?.();
        this.environmentVisuals.dispose();
        this.rendererHandle.dispose();
    }
}
