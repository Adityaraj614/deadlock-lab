import * as THREE from 'three';
export class ObjectSelection {
    constructor(camera, domElement, resolve, select) { this.camera = camera; this.domElement = domElement; this.resolve = resolve; this.select = select; this.raycaster = new THREE.Raycaster(); this.pointer = new THREE.Vector2(); }
    pick(event, meshes) { const rect = this.domElement.getBoundingClientRect(); this.pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1); this.raycaster.setFromCamera(this.pointer, this.camera); const hit = this.raycaster.intersectObjects(meshes, true)[0]; this.select(hit ? this.resolve(hit.object.userData.objectId) : null, event); }
}
