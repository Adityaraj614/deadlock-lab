import { addObject, createEnvironment } from './environment-data.js';
import { getRoadAsset } from './road-asset-manifest.js';

const road = (assetName, position, scale = { x: 1, y: 1, z: 1 }, rotation = { x: 0, y: 0, z: 0 }) => {
    const asset = getRoadAsset(`kenney-${assetName.toLowerCase().replaceAll(' ', '-')}`);
    if (!asset) return null;
    return { type: asset.type, name: asset.name, position, rotation, scale, dimensions: { width: asset.dimensions[0], height: asset.dimensions[1], depth: asset.dimensions[2] }, assetId: asset.id, assetPath: asset.path, assetCategory: asset.category };
};

const object = (type, position, options = {}) => ({ type, position, ...options });

const TEMPLATE_SPECS = {
    suburban: {
        name: 'Suburban Road Network', width: 180, depth: 140,
        objects: [
            road('Road Straight', { x: 0, y: 0.02, z: -42 }, { x: 14, y: 1, z: 8 }), road('Road Straight', { x: 0, y: 0.02, z: -28 }, { x: 14, y: 1, z: 8 }),
            road('Road Crossroad', { x: 0, y: 0.02, z: -14 }, { x: 1.5, y: 1, z: 1.5 }), road('Road Straight', { x: 0, y: 0.02, z: 2 }, { x: 14, y: 1, z: 8 }),
            road('Road Straight', { x: 0, y: 0.02, z: 18 }, { x: 14, y: 1, z: 8 }), road('Road Curve', { x: 18, y: 0.02, z: -14 }, { x: 1.4, y: 1, z: 1.4 }, { x: 0, y: Math.PI / 2, z: 0 }),
            road('Road Sidewalk', { x: -13, y: 0.02, z: -28 }, { x: 14, y: 1, z: 2 }), road('Road Crossing', { x: 13, y: 0.02, z: 2 }, { x: 2, y: 1, z: 1 }),
            object('building', { x: -55, y: 6, z: -42 }), object('building', { x: 52, y: 6, z: -42 }), object('tower', { x: 55, y: 13, z: 42 }),
            object('tree-deciduous', { x: -55, y: 10, z: 38 }), object('tree-deciduous', { x: 42, y: 10, z: 42 }), object('tree-deciduous', { x: -42, y: 10, z: 38 }),
            object('spawn-point', { x: -22, y: 1, z: 48 }), object('landing-point', { x: 22, y: 1, z: 48 })
        ]
    },
    industrial: {
        name: 'Industrial Facility', width: 180, depth: 140,
        objects: [
            road('Road Straight', { x: 0, y: 0.02, z: -38 }, { x: 16, y: 1, z: 8 }), road('Road Straight', { x: 0, y: 0.02, z: -22 }, { x: 16, y: 1, z: 8 }),
            road('Road Crossroad', { x: 0, y: 0.02, z: -6 }, { x: 1.6, y: 1, z: 1.6 }), road('Road Straight', { x: 0, y: 0.02, z: 12 }, { x: 16, y: 1, z: 8 }),
            road('Road Sidewalk', { x: -15, y: 0.02, z: -22 }, { x: 16, y: 1, z: 2 }), object('warehouse', { x: -46, y: 3.5, z: -38 }),
            object('warehouse', { x: 46, y: 3.5, z: -38 }), object('building', { x: 52, y: 6, z: 38 }), object('wall', { x: -48, y: 2.5, z: 35 }),
            object('box-obstacle', { x: -20, y: 2.5, z: 28 }), object('cylinder-obstacle', { x: 0, y: 3.5, z: 28 }), object('restricted-boundary', { x: 28, y: 0.1, z: 28 }),
            object('no-fly-zone', { x: 28, y: 0.12, z: 28 }), object('spawn-point', { x: -28, y: 1, z: 52 }), object('landing-point', { x: 28, y: 1, z: 52 })
        ]
    },
    operations: {
        name: 'Drone Operations Test Ground', width: 220, depth: 180,
        objects: [
            road('Road Straight', { x: 0, y: 0.02, z: -62 }, { x: 18, y: 1, z: 8 }), road('Road Straight', { x: 0, y: 0.02, z: -46 }, { x: 18, y: 1, z: 8 }),
            road('Road Crossing', { x: 0, y: 0.02, z: -30 }, { x: 2, y: 1, z: 1 }), road('Road Straight', { x: 0, y: 0.02, z: -14 }, { x: 18, y: 1, z: 8 }),
            object('box-obstacle', { x: -38, y: 2.5, z: 12 }), object('box-obstacle', { x: 0, y: 2.5, z: 12 }), object('cylinder-obstacle', { x: 38, y: 3.5, z: 12 }),
            object('sphere-obstacle', { x: -38, y: 3, z: 42 }), object('wall', { x: 0, y: 2.5, z: 42 }), object('restricted-boundary', { x: 38, y: 0.1, z: 42 }),
            object('no-fly-zone', { x: 38, y: 0.12, z: 42 }), object('spawn-point', { x: -80, y: 1, z: 62 }), object('spawn-point', { x: -80, y: 1, z: 34 }),
            object('landing-point', { x: 80, y: 1, z: 62 }), object('landing-point', { x: 80, y: 1, z: 34 })
        ]
    }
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
