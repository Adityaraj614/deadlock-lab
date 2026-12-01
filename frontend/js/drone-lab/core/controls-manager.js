import { MOUSE } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

export function createControls(camera, element, target) {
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
    controls.minDistance = 10;
    controls.maxDistance = 65;
    controls.maxPolarAngle = Math.PI * 0.49;
    controls.minPolarAngle = 0;
    controls.update();
    return controls;
}
