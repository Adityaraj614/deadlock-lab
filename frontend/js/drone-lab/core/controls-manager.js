import { MOUSE } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

export function createControls(camera, element, target, options = {}) {
    const controls = new OrbitControls(camera, element);
    if (target) controls.target.copy(target);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.enableRotate = true;
    controls.enablePan = true;
    controls.screenSpacePanning = true;
    controls.mouseButtons.LEFT = MOUSE.ROTATE;
    controls.mouseButtons.MIDDLE = MOUSE.DOLLY;
    controls.mouseButtons.RIGHT = MOUSE.PAN;
    controls.minDistance = options.minDistance ?? 10;
    controls.maxDistance = options.maxDistance ?? 65;
    controls.maxPolarAngle = options.maxPolarAngle ?? Math.PI * 0.49;
    controls.minPolarAngle = options.minPolarAngle ?? 0;
    controls.update();
    return controls;
}
