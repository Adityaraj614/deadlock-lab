const ROOT = '../assets/drone-lab/environment/curated/';
const PREVIEWS = '../assets/drone-lab/environment/previews/';
const LICENSE = 'CC0';
const packFolder = pack => pack.toLowerCase().replaceAll(' ', '-');

const entry = (id, name, category, pack, sourceFilename, file, dimensions, previewFilename, groundOffset = 0) => ({
    id: `kenney-${id}`, type: `kenney-${id}`, name, category, sourcePack: pack, sourceFilename,
    path: `${ROOT}${category}/${packFolder(pack)}/${file}.glb`, previewPath: previewFilename ? `${PREVIEWS}${previewFilename}` : null,
    dimensions, license: LICENSE, normalization: { scale: 1, rotation: [0, 0, 0], groundOffset },
});

export const LIBRARY_ASSETS = [
    entry('commercial-building-a', 'Commercial Building A', 'buildings', 'City Kit Commercial', 'building-a.glb', 'commercial-building-a', [0.8836, 1.293, 0.94], '01_Kenney_City_Kit_Commercial--building-a.png'),
    entry('commercial-building-skyscraper-a', 'Commercial Skyscraper A', 'buildings', 'City Kit Commercial', 'building-skyscraper-a.glb', 'commercial-building-skyscraper-a', [1.36, 2.88, 1.36], '01_Kenney_City_Kit_Commercial--building-skyscraper-a.png'),
    entry('commercial-low-detail-building-a', 'Commercial Low Detail Building A', 'buildings', 'City Kit Commercial', 'low-detail-building-a.glb', 'commercial-low-detail-building-a', [0.5, 2, 0.5], '01_Kenney_City_Kit_Commercial--low-detail-building-a.png'),
    entry('commercial-detail-awning', 'Commercial Awning', 'street-furniture', 'City Kit Commercial', 'detail-awning.glb', 'commercial-detail-awning', [0.4, 0.4, 0.1479], '01_Kenney_City_Kit_Commercial--detail-awning.png'),
    entry('suburban-building-type-a', 'Suburban Building Type A', 'buildings', 'City Kit Suburban', 'building-type-a.glb', 'suburban-building-type-a', [1.3, 0.8335, 1.0281], '02_Kenney_City_Kit_Suburban--building-type-a.png'),
    entry('suburban-tree-large', 'Suburban Tree Large', 'nature', 'City Kit Suburban', 'tree-large.glb', 'suburban-tree-large', [0.2104, 0.767, 0.243], '02_Kenney_City_Kit_Suburban--tree-large.png'),
    entry('suburban-path-long', 'Suburban Path Long', 'ground-roads', 'City Kit Suburban', 'path-long.glb', 'suburban-path-long', [0.2, 0.01, 0.4], '02_Kenney_City_Kit_Suburban--path-long.png'),
    entry('suburban-fence', 'Suburban Fence', 'street-furniture', 'City Kit Suburban', 'fence.glb', 'suburban-fence', [0.475, 0.27, 0.075], '02_Kenney_City_Kit_Suburban--fence.png'),
    entry('industrial-building-a', 'Industrial Building A', 'buildings', 'City Kit Industrial', 'building-a.glb', 'industrial-building-a', [2.0836, 1.47, 1.242], '03_Kenney_City_Kit_Industrial--building-a.png'),
    entry('industrial-shipping-container-a', 'Industrial Shipping Container A', 'industrial', 'City Kit Industrial', 'shipping-container-a.glb', 'industrial-shipping-container-a', [1.38, 1.2892, 3.0467], '03_Kenney_City_Kit_Industrial--shipping-container-a.png'),
    entry('industrial-water-tower', 'Industrial Water Tower', 'industrial', 'City Kit Industrial', 'water-tower.glb', 'industrial-water-tower', [0.9066, 2.2784, 0.8849], '03_Kenney_City_Kit_Industrial--water-tower.png'),
    entry('industrial-solar-panel-landscape', 'Industrial Solar Panel Landscape', 'industrial', 'City Kit Industrial', 'solar-panel-landscape.glb', 'industrial-solar-panel-landscape', [0.7134, 0.2624, 0.3951], '03_Kenney_City_Kit_Industrial--solar-panel-landscape.png'),
    entry('industrial-chimney-basic', 'Industrial Chimney Basic', 'industrial', 'City Kit Industrial', 'chimney-basic.glb', 'industrial-chimney-basic', [0.2, 1, 0.2], '03_Kenney_City_Kit_Industrial--chimney-basic.png'),
    entry('nature-tree-default', 'Nature Tree Default', 'nature', 'Nature Kit', 'tree_default.glb', 'nature-tree-default', [0.755, 1.7079, 0.6538], '04_Kenney_Nature_Kit--tree_default.png'),
    entry('nature-tree-oak', 'Nature Tree Oak', 'nature', 'Nature Kit', 'tree_oak.glb', 'nature-tree-oak', [0.6406, 1.2262, 0.7396], '04_Kenney_Nature_Kit--tree_oak.png'),
    entry('nature-tree-pine-default-a', 'Nature Pine Tree A', 'nature', 'Nature Kit', 'tree_pineDefaultA.glb', 'nature-tree-pine-default-a', [0.532, 1.5458, 0.532], '04_Kenney_Nature_Kit--tree_pineDefaultA.png'),
    entry('nature-plant-bush', 'Nature Bush', 'nature', 'Nature Kit', 'plant_bush.glb', 'nature-plant-bush', [0.396, 0.2444, 0.396], '04_Kenney_Nature_Kit--plant_bush.png'),
    entry('nature-rock-large-a', 'Nature Rock Large A', 'obstacles', 'Nature Kit', 'rock_largeA.glb', 'nature-rock-large-a', [0.7849, 0.2598, 1.0155], '04_Kenney_Nature_Kit--rock_largeA.png'),
    entry('nature-ground-path-straight', 'Nature Ground Path Straight', 'ground-roads', 'Nature Kit', 'ground_pathStraight.glb', 'nature-ground-path-straight', [1, 0.05, 1], '04_Kenney_Nature_Kit--ground_pathStraight.png'),
    entry('factory-conveyor-long', 'Factory Conveyor Long', 'industrial', 'Factory Kit', 'conveyor-long.glb', 'factory-conveyor-long', [2, 0.4, 1], '05_Kenney_Factory_Kit--conveyor-long.png'),
    entry('factory-crane', 'Factory Crane', 'industrial', 'Factory Kit', 'crane.glb', 'factory-crane', [1.926, 3.0033, 3.6803], '05_Kenney_Factory_Kit--crane.png'),
    entry('factory-machine', 'Factory Machine', 'industrial', 'Factory Kit', 'machine.glb', 'factory-machine', [1.2, 1.2998, 1.5], '05_Kenney_Factory_Kit--machine.png'),
    entry('factory-robot-arm-a', 'Factory Robot Arm A', 'industrial', 'Factory Kit', 'robot-arm-a.glb', 'factory-robot-arm-a', [1, 0.8, 1], '05_Kenney_Factory_Kit--robot-arm-a.png', 0.2),
    entry('factory-catwalk-straight', 'Factory Catwalk Straight', 'industrial', 'Factory Kit', 'catwalk-straight.glb', 'factory-catwalk-straight', [1, 0.6014, 1.2555], '05_Kenney_Factory_Kit--catwalk-straight.png', 0.1472),
    entry('modular-building-sample-house-a', 'Modular Sample House A', 'buildings', 'Modular Buildings', 'building-sample-house-a.glb', 'modular-building-sample-house-a', [1.0956, 1.1437, 2], '06_Kenney_Modular_Buildings--building-sample-house-a.png'),
    entry('modular-building-sample-tower-a', 'Modular Sample Tower A', 'buildings', 'Modular Buildings', 'building-sample-tower-a.glb', 'modular-building-sample-tower-a', [1.1, 2.5, 1.25], '06_Kenney_Modular_Buildings--building-sample-tower-a.png'),
    entry('modular-building-block', 'Modular Building Block', 'buildings', 'Modular Buildings', 'building-block.glb', 'modular-building-block', [1, 0.625, 1], '06_Kenney_Modular_Buildings--building-block.png'),
    entry('car-sedan', 'Car Sedan', 'vehicles', 'Car Kit', 'sedan.glb', 'car-sedan', [1.5, 1.45, 2.55], '07_Kenney_Car_Kit--sedan.png', 0.3),
    entry('car-delivery', 'Delivery Car', 'vehicles', 'Car Kit', 'delivery.glb', 'car-delivery', [1.5, 2.5, 3.25], '07_Kenney_Car_Kit--delivery.png', 1),
    entry('car-truck', 'Truck', 'vehicles', 'Car Kit', 'truck.glb', 'car-truck', [1.5, 1.45, 2.95], '07_Kenney_Car_Kit--truck.png', 0.3),
    entry('watercraft-boat-fishing-small', 'Small Fishing Boat', 'watercraft', 'Watercraft Kit', 'boat-fishing-small.glb', 'watercraft-boat-fishing-small', [1.785, 2.6, 3.87], '09_Kenney_Watercraft_Kit--boat-fishing-small.png'),
    entry('watercraft-ship-small', 'Small Ship', 'watercraft', 'Watercraft Kit', 'ship-small.glb', 'watercraft-ship-small', [4.8, 9.9635, 10.6], '09_Kenney_Watercraft_Kit--ship-small.png'),
];

export const LIBRARY_CATEGORIES = [
    { id: 'ground-roads', label: 'Ground & Roads' },
    { id: 'buildings', label: 'Buildings' },
    { id: 'nature', label: 'Nature & Vegetation' },
    { id: 'street-furniture', label: 'Street Furniture' },
    { id: 'vehicles', label: 'Vehicles' },
    { id: 'industrial', label: 'Industrial Equipment' },
    { id: 'watercraft', label: 'Watercraft' },
    { id: 'obstacles', label: 'Obstacles' },
];

export function getLibraryAsset(id) { return LIBRARY_ASSETS.find(asset => asset.id === id || asset.type === id) || null; }
export function getAnyAsset(id, roadAssets = []) { return getLibraryAsset(id) || roadAssets.find(asset => asset.id === id || asset.type === id) || null; }
