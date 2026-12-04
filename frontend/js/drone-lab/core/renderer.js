import * as THREE from 'three';

export function createRenderer(container) {
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0x0d1518, 1);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.domElement.className = 'drone-canvas';
    renderer.domElement.setAttribute('aria-hidden', 'true');
    // Keep viewport overlays (HUD, legend, fallback messaging) in place.
    container.prepend(renderer.domElement);

    const resize = () => {
        const { width, height } = container.getBoundingClientRect();
        renderer.setSize(Math.max(width, 1), Math.max(height, 1), false);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(container);
    resize();

    return {
        renderer,
        resize,
        dispose() {
            observer.disconnect();
            renderer.dispose();
            renderer.domElement.remove();
        },
    };
}
