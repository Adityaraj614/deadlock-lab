import { droneFeatures, getFeature } from './drone-state.js';
import { createRenderer } from './core/renderer.js';
import { SceneManager } from './core/scene-manager.js';

const featureList = document.querySelector('#feature-list');
const preview = {
    kicker: document.querySelector('#preview-kicker'),
    title: document.querySelector('#preview-title'),
    description: document.querySelector('#preview-description'),
};
const viewport = document.querySelector('#simulation-viewport');
const threeViewport = document.querySelector('#three-viewport');
const toast = document.querySelector('#drone-toast');
let activeFeatureId = droneFeatures[0].id;
let toastTimer;
let sceneManager;
let rendererHandle;
let animationFrame;
let viewportObserver;

function renderFeatures() {
    featureList.innerHTML = droneFeatures.map((feature, index) => `
        <button class="feature-item${index === 0 ? ' is-active' : ''}" type="button" data-feature-id="${feature.id}" aria-pressed="${index === 0}">
            <span class="feature-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${feature.icon}</svg></span>
            <span><span class="feature-name">${feature.name}</span><span class="feature-description">${feature.description}</span></span>
        </button>
    `).join('');
}

function updatePreview(feature) {
    preview.kicker.textContent = `${feature.name} / preview`;
    preview.title.textContent = feature.name;
    preview.description.textContent = feature.description;
    sceneManager?.setFeature(feature.id);
}

function setActiveFeature(id) {
    const feature = getFeature(id);
    activeFeatureId = feature.id;
    document.querySelectorAll('.feature-item').forEach(item => {
        const isActive = item.dataset.featureId === feature.id;
        item.classList.toggle('is-active', isActive);
        item.setAttribute('aria-pressed', String(isActive));
    });
    updatePreview(feature);
}

function previewFeature(id) {
    updatePreview(getFeature(id));
}

function showToast(message) {
    toast.textContent = message;
    toast.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('is-visible'), 2800);
}

function bindInteractions() {
    document.querySelectorAll('.feature-item').forEach(item => {
        item.addEventListener('mouseenter', () => previewFeature(item.dataset.featureId));
        item.addEventListener('focus', () => previewFeature(item.dataset.featureId));
        item.addEventListener('mouseleave', () => updatePreview(getFeature(activeFeatureId)));
        item.addEventListener('blur', () => updatePreview(getFeature(activeFeatureId)));
        item.addEventListener('click', () => setActiveFeature(item.dataset.featureId));
    });

    document.querySelector('#launch-button').addEventListener('click', () => {
        if (activeFeatureId === 'environment') {
            window.location.href = 'environment-builder.html';
            return;
        }
        if (activeFeatureId === 'show') {
            window.location.href = 'drone-show-designer.html';
            return;
        }
        if (activeFeatureId === 'missions') {
            window.location.href = 'mission-fleet-planner.html';
            return;
        }
        showToast(`${getFeature(activeFeatureId).name} workspace is ready for the next milestone.`);
    });
    document.querySelector('#create-project-button').addEventListener('click', () => {
        showToast('Project creation will be added with persistence in a future milestone.');
    });
    document.querySelector('#settings-button').addEventListener('click', () => {
        showToast('Drone Lab settings are reserved for a future milestone.');
    });
}

function renderLoop() {
    sceneManager.render();
    animationFrame = requestAnimationFrame(renderLoop);
}

function startThreeScene() {
    try {
        rendererHandle = createRenderer(threeViewport);
        sceneManager = new SceneManager(threeViewport, rendererHandle.renderer);
        viewportObserver = new ResizeObserver(() => sceneManager?.resize());
        viewportObserver.observe(threeViewport);
        sceneManager.setFeature(activeFeatureId);
        viewport.classList.add('is-three-ready');
        renderLoop();
    } catch (error) {
        console.warn('Drone Lab 3D preview unavailable; using visual fallback.', error);
        threeViewport.setAttribute('aria-hidden', 'true');
        showToast('3D preview unavailable. The visual scene remains available.');
    }
}

function disposeThreeScene() {
    cancelAnimationFrame(animationFrame);
    viewportObserver?.disconnect();
    sceneManager?.dispose();
    rendererHandle?.dispose();
    sceneManager = null;
    rendererHandle = null;
}

renderFeatures();
bindInteractions();
startThreeScene();
window.addEventListener('pagehide', disposeThreeScene, { once: true });
