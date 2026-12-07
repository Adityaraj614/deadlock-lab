import * as THREE from 'three';
import { createDroneModel } from '../drones/drone-model.js';
import { formationWorldPositions } from './formation-generator.js';
import { computeShowDuration, evaluateShowPlayback, resolveTransitionTiming } from './show-playback.js';

export class ShowSimulation {
    constructor(scene) {
        this.scene = scene;
        this.reference = new THREE.Group();
        this.reference.name = 'choreography-reference';
        this.grid = new THREE.GridHelper(120, 60, 0x344056, 0x151b27);
        this.grid.name = 'ground-grid-xz';
        this.grid.position.y = 0;
        this.reference.add(this.grid);
        this.axes = new THREE.AxesHelper(30);
        this.axes.name = 'xyz-axes';
        this.axes.position.y = 0.02;
        this.reference.add(this.axes);
        this.fleet = new THREE.Group();
        this.fleet.name = 'show-drones';
        this.paths = new THREE.Group();
        this.paths.name = 'movement-paths';
        scene.add(this.reference, this.fleet, this.paths);
        this.timeline = [];
        this.transitions = [];
        this.previewFormation = null;
        this.pathKey = '';
        this.elapsed = 0;
        this.playing = false;
        this.paused = false;
        this.completed = false;
        this.currentStep = null;
        this.currentStepIndex = -1;
        this.currentTransitionIndex = -1;
        this.inTransition = false;
        this.backendMode = false;
        this.drones = [];
    }

    setBackendMode(enabled) {
        this.backendMode = Boolean(enabled);
        if (this.backendMode) {
            this.playing = false;
            this.paused = false;
            this.previewFormation = null;
        } else {
            this.setConflictDrones([]);
        }
    }

    applyBackendState(frame) {
        if (!frame || !Array.isArray(frame.drones)) return;
        this.backendMode = true;
        const drones = frame.drones;
        this.ensureDrones(drones.length);
        const fromPts = [];
        const toPts = [];
        const conflicts = [];
        drones.forEach((d, idx) => {
            const p = d.position || { x: 0, y: 1, z: 0 };
            const t = d.target || p;
            const droneObj = this.drones[idx];
            if (droneObj) {
                droneObj.position.set(Number(p.x) || 0, Number(p.y) || 0, Number(p.z) || 0);
            }
            fromPts.push(new THREE.Vector3(Number(p.x) || 0, Number(p.y) || 0, Number(p.z) || 0));
            toPts.push(new THREE.Vector3(Number(t.x) || 0, Number(t.y) || 0, Number(t.z) || 0));
        });
        for (let a = 0; a < fromPts.length; a += 1) {
            for (let b = a + 1; b < fromPts.length; b += 1) {
                if (fromPts[a].distanceTo(fromPts[b]) < 2.2) {
                    conflicts.push(a, b);
                }
            }
        }
        this.setConflictDrones(conflicts);
        this.rebuildPaths(fromPts, toPts);
        this.paths.visible = true;
    }

    setTimeline(timeline, transitions = []) {
        this.timeline = timeline;
        this.transitions = transitions;
        this.reset();
        this.hidePaths();
    }

    setPreview(formation) {
        this.previewFormation = formation;
        this.playing = false;
        this.paused = false;
        this.completed = false;
        this.elapsed = 0;
        this.currentStep = formation;
        this.currentStepIndex = -1;
        this.currentTransitionIndex = -1;
        this.inTransition = false;
        const positions = formationWorldPositions(formation);
        this.ensureDrones(positions.length);
        this.placeDrones(positions, positions);
        this.hidePaths();
    }
    setConflictDrones(indices) {
        const conflicts = new Set(indices);
        this.drones.forEach((drone, index) => {
            const active = conflicts.has(index);
            drone.userData.conflict = active;
            drone.traverse(child => {
                if (child.isMesh && child.material?.emissive) {
                    if (child.material.userData.baseEmissive === undefined) {
                        child.material.userData.baseEmissive = child.material.emissive.getHex();
                    }
                    child.material.emissive.setHex(active ? 0xff3f36 : child.material.userData.baseEmissive);
                }
            });
        });
    }
    allPositions() { return this.timeline.map(step => formationWorldPositions(step)); }
    transitionFor(from, to) { return resolveTransitionTiming(from, to, this.transitions); }
    totalDuration() { return computeShowDuration(this.timeline, this.transitions); }
    rebuildPaths(from, to) { const key = `${from.map(point => point.toArray().join(',')).join('|')}::${to.map(point => point.toArray().join(',')).join('|')}`; if (key === this.pathKey) { this.paths.visible = true; return; } this.clearPaths(); this.pathKey = key; const count = Math.min(from.length, to.length); for (let i = 0; i < count; i += 1) { const geometry = new THREE.BufferGeometry().setFromPoints([from[i], to[i]]); this.paths.add(new THREE.Line(geometry, new THREE.LineBasicMaterial({ color: 0xC6A15B, transparent: true, opacity: .45 }))); } this.paths.visible = true; }
    clearPaths() { this.paths.children.forEach(path => { path.geometry?.dispose(); path.material?.dispose(); }); this.paths.clear(); }
    hidePaths() { this.paths.visible = false; this.clearPaths(); this.pathKey = ''; }
    ensureDrones(requiredCount = Math.max(0, ...this.timeline.map(step => Number(step.count) || 0))) { while (this.drones.length < requiredCount) { const drone = createDroneModel({ color: this.drones.length % 3 ? 0x63c6d6 : 0xC6A15B, includeLight: false }); this.drones.push(drone); this.fleet.add(drone); } this.drones.forEach((drone, index) => { drone.visible = index < requiredCount; }); }
    placeDrones(from, to, blend = 0) { this.ensureDrones(Math.max(from.length, to.length)); this.drones.forEach((drone, index) => { const start = from[index] || from[from.length - 1] || new THREE.Vector3(); const end = to[index] || start; drone.position.lerpVectors(start, end, blend); }); }
    reset() {
        this.elapsed = 0;
        this.playing = false;
        this.paused = false;
        this.completed = false;
        this.currentStepIndex = this.timeline.length ? 0 : -1;
        this.currentTransitionIndex = -1;
        this.inTransition = false;
        this.setConflictDrones([]);
        this.drones.forEach(drone => { drone.rotation.y = 0; });
        if (!this.timeline.length && this.previewFormation) {
            const positions = formationWorldPositions(this.previewFormation);
            this.placeDrones(positions, positions);
            this.hidePaths();
            return;
        }
        this.previewFormation = null;
        this.ensureDrones();
        this.update(0);
    }
    play() {
        if (!this.timeline.length) return false;
        const total = this.totalDuration();
        if (this.completed || (total > 0 && this.elapsed >= total)) {
            this.elapsed = 0;
            this.drones.forEach(drone => { drone.rotation.y = 0; });
        }
        this.previewFormation = null;
        this.completed = false;
        this.paused = false;
        this.playing = true;
        this.update(0);
        return true;
    }
    pause() {
        if (!this.playing) return false;
        this.playing = false;
        this.paused = true;
        return true;
    }
    resume() {
        if (!this.timeline.length || this.playing || !this.paused) return false;
        this.previewFormation = null;
        this.paused = false;
        this.playing = true;
        this.update(0);
        return true;
    }
    replay() {
        this.reset();
        return this.play();
    }
    update(delta) {
        if (this.backendMode) return;
        if (!this.playing && this.previewFormation) {
            const positions = formationWorldPositions(this.previewFormation);
            this.placeDrones(positions, positions);
            return;
        }
        if (!this.timeline.length) {
            if (this.previewFormation) {
                const positions = formationWorldPositions(this.previewFormation);
                this.placeDrones(positions, positions);
            }
            return;
        }
        if (this.playing) this.elapsed += delta;
        const playback = evaluateShowPlayback(this.timeline, this.transitions, this.elapsed);
        this.elapsed = playback.elapsed;
        if (this.playing && playback.completed) {
            this.playing = false;
            this.paused = false;
            this.completed = true;
        }
        const from = playback.fromStep ? formationWorldPositions(playback.fromStep) : [];
        const to = playback.toStep ? formationWorldPositions(playback.toStep) : from;
        this.placeDrones(from, to, playback.inTransition ? playback.blend : 0);
        if ((this.playing || this.paused) && playback.toStep) {
            this.rebuildPaths(from, to);
            this.paths.visible = true;
        } else {
            this.hidePaths();
        }
        if (this.playing) {
            this.drones.forEach(drone => { drone.rotation.y += delta * 0.8; });
        }
        this.currentStep = playback.fromStep;
        this.currentStepIndex = playback.stepIndex;
        this.currentTransitionIndex = playback.transitionIndex;
        this.inTransition = playback.inTransition;
    }
    dispose() { this.drones.forEach(drone => drone.userData.disposable?.forEach(resource => resource.dispose())); this.scene.remove(this.fleet, this.paths); }
}
