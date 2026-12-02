import * as THREE from 'three';
import { createDroneModel } from '../drones/drone-model.js';
import { formationWorldPositions } from './formation-generator.js';

export class ShowSimulation {
    constructor(scene) {
        this.scene = scene; this.reference = new THREE.Group(); this.reference.name = 'choreography-reference'; this.grid = new THREE.GridHelper(120, 60, 0x36515a, 0x1b2c32); this.grid.name = 'ground-grid-xz'; this.grid.position.y = 0; this.reference.add(this.grid); this.axes = new THREE.AxesHelper(30); this.axes.name = 'xyz-axes'; this.axes.position.y = .02; this.reference.add(this.axes); this.fleet = new THREE.Group(); this.fleet.name = 'show-drones'; this.paths = new THREE.Group(); this.paths.name = 'movement-paths'; scene.add(this.reference, this.fleet, this.paths); this.timeline = []; this.transitions = []; this.previewFormation = null; this.pathKey = ''; this.elapsed = 0; this.playing = false; this.drones = [];
    }

    setTimeline(timeline, transitions = []) { this.timeline = timeline; this.transitions = transitions; this.reset(); this.hidePaths(); }
    setPreview(formation) { this.previewFormation = formation; this.playing = false; const positions = formationWorldPositions(formation); this.ensureDrones(positions.length); this.placeDrones(positions, positions); this.hidePaths(); }
    setConflictDrones(indices) { const conflicts = new Set(indices); this.drones.forEach((drone, index) => { const active = conflicts.has(index); drone.userData.conflict = active; drone.traverse(child => { if (child.isMesh && child.material?.emissive) child.material.emissive.setHex(active ? 0xff3f36 : 0x000000); }); }); }
    allPositions() { return this.timeline.map(step => formationWorldPositions(step)); }
    transitionFor(from, to) { return this.transitions?.find(item => item.fromId === from.id && item.toId === to.id) || { duration: Number(from.transition || 3), holdDuration: Number(to.duration || 5) }; }
    rebuildPaths(from, to) { const key = `${from.map(point => point.toArray().join(',')).join('|')}::${to.map(point => point.toArray().join(',')).join('|')}`; if (key === this.pathKey) { this.paths.visible = true; return; } this.clearPaths(); this.pathKey = key; const count = Math.min(from.length, to.length); for (let i = 0; i < count; i += 1) { const geometry = new THREE.BufferGeometry().setFromPoints([from[i], to[i]]); this.paths.add(new THREE.Line(geometry, new THREE.LineBasicMaterial({ color: 0xC6A15B, transparent: true, opacity: .45 }))); } this.paths.visible = true; }
    clearPaths() { this.paths.children.forEach(path => { path.geometry?.dispose(); path.material?.dispose(); }); this.paths.clear(); }
    hidePaths() { this.paths.visible = false; this.clearPaths(); this.pathKey = ''; }
    ensureDrones(requiredCount = Math.max(0, ...this.timeline.map(step => Number(step.count) || 0))) { while (this.drones.length < requiredCount) { const drone = createDroneModel({ color: this.drones.length % 3 ? 0x63c6d6 : 0xC6A15B }); this.drones.push(drone); this.fleet.add(drone); } this.drones.forEach((drone, index) => { drone.visible = index < requiredCount; }); }
    placeDrones(from, to, blend = 0) { this.ensureDrones(Math.max(from.length, to.length)); this.drones.forEach((drone, index) => { const start = from[index] || from[from.length - 1] || new THREE.Vector3(); const end = to[index] || start; drone.position.lerpVectors(start, end, blend); }); }
    reset() { this.elapsed = 0; this.playing = false; if (!this.timeline.length && this.previewFormation) { const positions = formationWorldPositions(this.previewFormation); this.placeDrones(positions, positions); this.hidePaths(); return; } this.previewFormation = null; this.ensureDrones(); this.update(0); }
    play() { if (this.timeline.length) { this.previewFormation = null; this.playing = true; } }
    pause() { this.playing = false; }
    resume() { this.play(); }
    update(delta) {
        if (!this.playing && this.previewFormation) { const positions = formationWorldPositions(this.previewFormation); this.placeDrones(positions, positions); return; }
        if (!this.timeline.length) { if (this.previewFormation) this.placeDrones(formationWorldPositions(this.previewFormation), formationWorldPositions(this.previewFormation)); return; }
        if (this.playing) this.elapsed += delta;
        const total = this.timeline.slice(0, -1).reduce((sum, step, index) => { const transition = this.transitionFor(step, this.timeline[index + 1]); return sum + Math.max(0, Number(transition.duration) || 0) + Math.max(0, Number(transition.holdDuration) || 0); }, 0);
        if (this.elapsed >= total) { this.elapsed = total; this.playing = false; }
        let cursor = 0; let current = this.timeline[0]; let next = null; let blend = 0; let inTransition = false;
        for (let i = 0; i < this.timeline.length - 1; i += 1) { const step = this.timeline[i]; const destination = this.timeline[i + 1]; const transition = this.transitionFor(step, destination); const duration = Math.max(0, Number(transition.duration) || 0); const hold = Math.max(0, Number(transition.holdDuration) || 0); if (this.elapsed < cursor + duration) { current = step; next = destination; blend = duration ? Math.min(1, (this.elapsed - cursor) / duration) : 1; inTransition = true; break; } cursor += duration; if (this.elapsed <= cursor + hold) { current = destination; next = null; break; } cursor += hold; current = destination; }
        if (this.elapsed >= total && this.timeline.length > 1) current = this.timeline[this.timeline.length - 1];
        const from = formationWorldPositions(current); const to = next ? formationWorldPositions(next) : from; this.placeDrones(from, to, inTransition ? blend : 0); if (this.playing && next) { this.rebuildPaths(from, to); this.paths.visible = true; } else this.hidePaths(); this.drones.forEach(drone => { drone.rotation.y += delta * .8; });
        this.currentStep = current; this.inTransition = inTransition;
    }
    dispose() { this.drones.forEach(drone => drone.userData.disposable?.forEach(resource => resource.dispose())); this.scene.remove(this.fleet, this.paths); }
}
