import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js';
import { ROAD_ASSETS } from './road-asset-manifest.js';
import { LIBRARY_ASSETS, getAnyAsset } from './asset-manifest.js';

const transparentMaterial = material => {
    const clone = material.clone(); clone.transparent = true; clone.opacity = 0.35; clone.depthWrite = false; return clone;
};

export class AssetManager {
    constructor() {
        this.loader = new GLTFLoader();
        this.cache = new Map();
        this.failed = new Set();
        this.assets = [...ROAD_ASSETS, ...LIBRARY_ASSETS];
    }

    getAsset(id) { return getAnyAsset(id, this.assets); }

    load(asset) {
        if (!asset) return Promise.reject(new Error('Unknown environment asset.'));
        if (this.cache.has(asset.id)) return this.cache.get(asset.id);
        const promise = new Promise((resolve, reject) => this.loader.load(asset.path, gltf => resolve(gltf.scene), undefined, error => {
            this.failed.add(asset.id); this.cache.delete(asset.id); reject(error instanceof Error ? error : new Error(`Unable to load ${asset.name}.`));
        }));
        this.cache.set(asset.id, promise); return promise;
    }

    createPlaceholder(record) {
        const dimensions = record.dimensions || { width: 1, height: 1, depth: 1 };
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(dimensions.width, Math.max(dimensions.height, 0.05), dimensions.depth), new THREE.MeshStandardMaterial({ color: 0x4bb8c8, wireframe: true, transparent: true, opacity: 0.45 }));
        mesh.userData.objectId = record.id; mesh.userData.assetId = record.assetId; mesh.userData.baseDimensions = { ...dimensions }; mesh.userData.assetPlaceholder = true; return mesh;
    }

    async hydrate(record, placeholder) {
        const asset = this.getAsset(record.assetId); if (!asset) throw new Error(`Unknown asset ${record.assetId || record.type}.`);
        const source = await this.load(asset); const model = new THREE.Group(); const clone = cloneSkeleton(source);
        const normalization = asset.normalization || {}; clone.scale.setScalar(normalization.scale || 1); clone.rotation.set(...(normalization.rotation || [0, 0, 0])); clone.position.y += normalization.groundOffset || 0; model.add(clone);
        model.userData.objectId = record.id; model.userData.assetId = asset.id; model.userData.baseDimensions = { width: asset.dimensions[0], height: asset.dimensions[1], depth: asset.dimensions[2] };
        model.traverse(child => { if (child.isMesh) { child.castShadow = true; child.receiveShadow = true; child.userData.objectId = record.id; } });
        model.updateMatrixWorld(true); const bounds = new THREE.Box3().setFromObject(model); const size = bounds.getSize(new THREE.Vector3()); model.userData.actualBounds = { width: size.x, height: size.y, depth: size.z };
        if (placeholder.parent) placeholder.parent.add(model); placeholder.removeFromParent(); return model;
    }

    makePreview(record) {
        const preview = this.createPlaceholder(record); preview.traverse(child => { if (child.material) child.material = transparentMaterial(child.material); }); return preview;
    }
}
