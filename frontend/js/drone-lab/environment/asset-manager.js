import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js';
import { ROAD_ASSETS } from './road-asset-manifest.js';
import { LIBRARY_ASSETS, getAnyAsset } from './asset-manifest.js';

const transparentMaterial = material => {
    const clone = material.clone();
    clone.transparent = true;
    clone.opacity = 0.35;
    clone.depthWrite = false;
    return clone;
};

export class AssetManager {
    constructor() {
        this.loader = new GLTFLoader();
        this.cache = new Map();
        this.failed = new Set();
        this.statusMap = new Map();
        this.errors = new Map();
        this.assets = [...ROAD_ASSETS, ...LIBRARY_ASSETS];
    }

    getAsset(id) {
        return getAnyAsset(id, this.assets);
    }

    getLoadStatus(id) {
        return this.statusMap.get(id) || 'idle';
    }

    getError(id) {
        return this.errors.get(id) || null;
    }

    load(asset) {
        if (!asset) return Promise.reject(new Error('Unknown environment asset.'));
        if (this.cache.has(asset.id)) return this.cache.get(asset.id);
        this.statusMap.set(asset.id, 'loading');
        this.errors.delete(asset.id);
        const promise = new Promise((resolve, reject) => {
            this.loader.load(
                asset.path,
                gltf => {
                    this.failed.delete(asset.id);
                    this.statusMap.set(asset.id, 'loaded');
                    resolve(gltf.scene);
                },
                undefined,
                error => {
                    const reason = error instanceof Error ? error : new Error(`Unable to load ${asset.name} (${asset.path}).`);
                    this.failed.add(asset.id);
                    this.statusMap.set(asset.id, 'error');
                    this.errors.set(asset.id, reason.message);
                    this.cache.delete(asset.id);
                    reject(reason);
                },
            );
        });
        this.cache.set(asset.id, promise);
        return promise;
    }

    createPlaceholder(record) {
        const dimensions = record.dimensions || { width: 1, height: 1, depth: 1 };
        const height = Math.max(dimensions.height, 0.05);
        const geometry = new THREE.BoxGeometry(Math.max(dimensions.width, 0.05), height, Math.max(dimensions.depth, 0.05));
        geometry.translate(0, height / 2, 0);
        const mesh = new THREE.Mesh(
            geometry,
            new THREE.MeshStandardMaterial({ color: 0x4bb8c8, wireframe: true, transparent: true, opacity: 0.45 }),
        );
        mesh.userData.objectId = record.id;
        mesh.userData.assetId = record.assetId;
        mesh.userData.baseDimensions = { width: Math.max(dimensions.width, 0.05), height, depth: Math.max(dimensions.depth, 0.05) };
        mesh.userData.assetPlaceholder = true;
        mesh.userData.assetLoading = true;
        return mesh;
    }

    createErrorPlaceholder(record, message = 'Asset failed to load') {
        const dimensions = record.dimensions || { width: 1, height: 1, depth: 1 };
        const height = Math.max(dimensions.height, 0.2);
        const geometry = new THREE.BoxGeometry(Math.max(dimensions.width, 0.2), height, Math.max(dimensions.depth, 0.2));
        geometry.translate(0, height / 2, 0);
        const mesh = new THREE.Mesh(
            geometry,
            new THREE.MeshStandardMaterial({ color: 0xff625d, emissive: 0x661a18, wireframe: true, transparent: true, opacity: 0.85 }),
        );
        mesh.userData.objectId = record.id;
        mesh.userData.assetId = record.assetId;
        mesh.userData.baseDimensions = { width: Math.max(dimensions.width, 0.2), height, depth: Math.max(dimensions.depth, 0.2) };
        mesh.userData.assetFailed = true;
        mesh.userData.assetError = message;
        return mesh;
    }

    async hydrate(record, placeholder) {
        const asset = this.getAsset(record.assetId);
        if (!asset) throw new Error(`Unknown asset ${record.assetId || record.type}.`);
        const source = await this.load(asset);
        const model = new THREE.Group();
        const clone = cloneSkeleton(source);
        const normalization = asset.normalization || {};
        clone.scale.setScalar(normalization.scale || 1);
        clone.rotation.set(...(normalization.rotation || [0, 0, 0]));
        clone.position.y += normalization.groundOffset || 0;
        model.add(clone);
        model.userData.objectId = record.id;
        model.userData.assetId = asset.id;
        model.traverse(child => {
            if (child.isMesh) {
                child.castShadow = true;
                child.receiveShadow = true;
                child.userData.objectId = record.id;
            }
        });
        model.updateMatrixWorld(true);
        const bounds = new THREE.Box3().setFromObject(model);
        const size = bounds.getSize(new THREE.Vector3());
        model.userData.baseDimensions = {
            width: Math.max(asset.dimensions[0], 0.01),
            height: Math.max(asset.dimensions[1], 0.01),
            depth: Math.max(asset.dimensions[2], 0.01),
        };
        model.userData.actualBounds = { width: size.x, height: size.y, depth: size.z };
        if (placeholder?.parent) placeholder.parent.add(model);
        placeholder?.removeFromParent();
        return model;
    }

    makePreview(record) {
        const preview = this.createPlaceholder(record);
        preview.traverse(child => {
            if (child.material) child.material = transparentMaterial(child.material);
        });
        return preview;
    }
}
