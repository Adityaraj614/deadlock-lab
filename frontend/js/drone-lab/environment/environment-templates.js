import { addObject, createEnvironment } from './environment-data.js';
import { getRoadAsset } from './road-asset-manifest.js';

const road = (assetName, position, scale = { x: 1, y: 1, z: 1 }, rotation = { x: 0, y: 0, z: 0 }) => {
    const asset = getRoadAsset(`kenney-${assetName.toLowerCase().replaceAll(' ', '-')}`);
    if (!asset) return null;
    return {
        type: asset.type,
        name: asset.name,
        position: { x: position.x, y: 0, z: position.z },
        rotation,
        scale,
        dimensions: { width: asset.dimensions[0], height: asset.dimensions[1], depth: asset.dimensions[2] },
        assetId: asset.id,
        assetPath: asset.path,
        assetCategory: asset.category,
    };
};

const object = (type, position, options = {}) => ({ type, position, ...options });

const TEMPLATE_SPECS = {
    suburban: {
        name: 'Suburban Road Network', width: 120, depth: 100,
        objects: [
            road('Road Straight', { x: -20, y: 0, z: 0 }, { x: 1, y: 1, z: 1 }, { x: 0, y: Math.PI / 2, z: 0 }),
            road('Road Straight', { x: -10, y: 0, z: 0 }, { x: 1, y: 1, z: 1 }, { x: 0, y: Math.PI / 2, z: 0 }),
            road('Road Crossroad', { x: 0, y: 0, z: 0 }),
            road('Road Straight', { x: 10, y: 0, z: 0 }, { x: 1, y: 1, z: 1 }, { x: 0, y: Math.PI / 2, z: 0 }),
            road('Road Straight', { x: 0, y: 0, z: -10 }),
            road('Road Straight', { x: 0, y: 0, z: 10 }),
            road('Road Curve', { x: 20, y: 0, z: 0 }, { x: 1, y: 1, z: 1 }, { x: 0, y: Math.PI / 2, z: 0 }),
            road('Road Crossing', { x: 0, y: 0, z: 20 }),
            object('building', { x: -32, y: 6, z: -22 }), object('building', { x: 32, y: 6, z: -22 }), object('tower', { x: 36, y: 13, z: 28 }),
            object('tree-deciduous', { x: -32, y: 10, z: 24 }), object('tree-deciduous', { x: 24, y: 10, z: 28 }), object('tree-deciduous', { x: -22, y: 10, z: 24 }),
            object('spawn-point', { x: -15, y: 1, z: 34 }), object('landing-point', { x: 15, y: 1, z: 34 }),
        ],
    },
    industrial: {
        name: 'Industrial Facility', width: 140, depth: 110,
        objects: [
            road('Road Straight', { x: -20, y: 0, z: 0 }, { x: 1, y: 1, z: 1 }, { x: 0, y: Math.PI / 2, z: 0 }),
            road('Road Straight', { x: -10, y: 0, z: 0 }, { x: 1, y: 1, z: 1 }, { x: 0, y: Math.PI / 2, z: 0 }),
            road('Road Crossroad', { x: 0, y: 0, z: 0 }),
            road('Road Straight', { x: 10, y: 0, z: 0 }, { x: 1, y: 1, z: 1 }, { x: 0, y: Math.PI / 2, z: 0 }),
            road('Road Straight', { x: 0, y: 0, z: 10 }),
            object('warehouse', { x: -34, y: 3.5, z: -26 }),
            object('warehouse', { x: 34, y: 3.5, z: -26 }), object('building', { x: 38, y: 6, z: 26 }), object('wall', { x: -34, y: 2.5, z: 26 }),
            object('box-obstacle', { x: -16, y: 2.5, z: 20 }), object('cylinder-obstacle', { x: 0, y: 3.5, z: 22 }), object('restricted-boundary', { x: 24, y: 0.1, z: 22 }),
            object('no-fly-zone', { x: 24, y: 0.12, z: 22 }), object('spawn-point', { x: -22, y: 1, z: 38 }), object('landing-point', { x: 22, y: 1, z: 38 }),
        ],
    },
    operations: {
        name: 'Drone Operations Test Ground', width: 160, depth: 140,
        objects: [
            road('Road Straight', { x: -20, y: 0, z: -30 }, { x: 1, y: 1, z: 1 }, { x: 0, y: Math.PI / 2, z: 0 }),
            road('Road Straight', { x: -10, y: 0, z: -30 }, { x: 1, y: 1, z: 1 }, { x: 0, y: Math.PI / 2, z: 0 }),
            road('Road Crossing', { x: 0, y: 0, z: -30 }, { x: 1, y: 1, z: 1 }, { x: 0, y: Math.PI / 2, z: 0 }),
            road('Road Straight', { x: 10, y: 0, z: -30 }, { x: 1, y: 1, z: 1 }, { x: 0, y: Math.PI / 2, z: 0 }),
            object('box-obstacle', { x: -28, y: 2.5, z: 6 }), object('box-obstacle', { x: 0, y: 2.5, z: 6 }), object('cylinder-obstacle', { x: 28, y: 3.5, z: 6 }),
            object('sphere-obstacle', { x: -28, y: 3, z: 30 }), object('wall', { x: 0, y: 2.5, z: 30 }), object('restricted-boundary', { x: 28, y: 0.1, z: 30 }),
            object('no-fly-zone', { x: 28, y: 0.12, z: 30 }), object('spawn-point', { x: -55, y: 1, z: 44 }), object('spawn-point', { x: -55, y: 1, z: 22 }),
            object('landing-point', { x: 55, y: 1, z: 44 }), object('landing-point', { x: 55, y: 1, z: 22 }),
        ],
    },
};

export const ENVIRONMENT_TEMPLATES = Object.entries(TEMPLATE_SPECS).map(([id, value]) => ({ id, name: value.name }));

export function createTemplateEnvironment(templateId) {
    const spec = TEMPLATE_SPECS[templateId] || TEMPLATE_SPECS.suburban;
    const environment = createEnvironment({ name: spec.name, ground: { width: spec.width, depth: spec.depth, maxAltitude: 80 } });
    spec.objects.forEach(entry => {
        if (!entry) return;
        const { type, ...overrides } = entry;
        addObject(environment, type, overrides);
    });
    return environment;
}
