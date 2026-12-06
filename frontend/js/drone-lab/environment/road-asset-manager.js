import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { ROAD_ASSETS } from './road-asset-manifest.js';

const transparentMaterial = material => {
    const clone = material.clone();
    clone.transparent = true;
    clone.opacity = 0.35;
    clone.depthWrite = false;
    return clone;
};

export class RoadAssetManager {
    constructor() {
        this.loader = new GLTFLoader();
        this.cache = new Map();
        this.failed = new Set();
    }

    load(asset) {
        if (!asset) return Promise.reject(new Error('Unknown road asset.'));
        if (this.cache.has(asset.id)) return this.cache.get(asset.id);
        const promise = new Promise((resolve, reject) => this.loader.load(asset.path, gltf => resolve(gltf.scene), undefined, error => {
            this.failed.add(asset.id);
            this.cache.delete(asset.id);
            reject(error instanceof Error ? error : new Error(`Unable to load ${asset.name}.`));
        }));
        this.cache.set(asset.id, promise);
        return promise;
    }

    createPlaceholder(record) {
        const [width, height, depth] = [record.dimensions.width, Math.max(record.dimensions.height, 0.05), record.dimensions.depth];
        const geometry = new THREE.BoxGeometry(width, height, depth);
        geometry.translate(0, height / 2, 0);
        const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: 0x4bb8c8, wireframe: true, transparent: true, opacity: 0.45 }));
        mesh.userData.objectId = record.id;
        mesh.userData.assetId = record.assetId;
        mesh.userData.baseDimensions = { width, height, depth };
        mesh.userData.assetPlaceholder = true;
        return mesh;
    }

    async hydrate(record, placeholder) {
        const asset = ROAD_ASSETS.find(candidate => candidate.id === record.assetId);
        if (!asset) throw new Error(`Unknown road asset ${record.assetId || record.type}.`);
        const source = await this.load(asset);
        const model = new THREE.Group();
        const clone = source.clone(true);
        const normalization = asset.normalization || {};
        clone.scale.setScalar(normalization.scale || 1);
        clone.rotation.set(...(normalization.rotation || [0, 0, 0]));
        clone.position.y += normalization.groundOffset || 0;
        model.add(clone);
        model.userData.objectId = record.id;
        model.userData.assetId = asset.id;
        model.userData.baseDimensions = { width: asset.dimensions[0], height: asset.dimensions[1], depth: asset.dimensions[2] };
        model.traverse(child => {
            if (child.isMesh) {
                child.castShadow = true;
                child.receiveShadow = true;
                child.userData.objectId = record.id;
            }
        });
        if (placeholder?.parent) placeholder.parent.add(model);
        placeholder?.removeFromParent();
        return model;
    }

    makePreview(record) {
        const preview = this.createPlaceholder(record);
        preview.traverse(child => { if (child.material) child.material = transparentMaterial(child.material); });
        return preview;
    }
}
