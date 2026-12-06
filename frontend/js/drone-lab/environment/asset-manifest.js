import { getNormalizationRule, normalizeDimensions } from './asset-normalization.js';

const LICENSE = 'CC0';
const PACK_ROOT = '../assets/drone-lab/environment/packs/';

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

export const SOURCE_PACKS = [
    'City Kit Commercial', 'City Kit Suburban', 'City Kit Industrial', 'Nature Kit',
    'Factory Kit', 'Modular Buildings', 'Car Kit', 'Watercraft Kit', 'City Kit Roads',
];

const PACK_DIR_BY_NAME = {
    'City Kit Commercial': '01_Kenney_City_Kit_Commercial',
    'City Kit Suburban': '02_Kenney_City_Kit_Suburban',
    'City Kit Industrial': '03_Kenney_City_Kit_Industrial',
    'Nature Kit': '04_Kenney_Nature_Kit',
    'Factory Kit': '05_Kenney_Factory_Kit',
    'Modular Buildings': '06_Kenney_Modular_Buildings',
    'Car Kit': '07_Kenney_Car_Kit',
    'Watercraft Kit': '09_Kenney_Watercraft_Kit',
};

const toEntry = spec => {
    const packDir = PACK_DIR_BY_NAME[spec.sourcePack];
    const stem = spec.sourceFilename.replace(/\.[^.]+$/, '');
    const previewFile = spec.sourcePack === 'Nature Kit' ? `${stem}_NE.png` : `${stem}.png`;
    const normalization = getNormalizationRule(spec.sourcePack, spec.sourceFilename, spec.rawMinY);
    const dimensions = normalizeDimensions(spec.rawDimensions, normalization.scale);
    return {
        id: spec.id,
        type: spec.id,
        name: spec.name,
        category: spec.category,
        subcategory: spec.subcategory,
        sourcePack: spec.sourcePack,
        sourceFilename: spec.sourceFilename,
        path: `${PACK_ROOT}${packDir}/Models/${encodeURIComponent(spec.sourceFilename)}`,
        previewPath: `${PACK_ROOT}${packDir}/Previews/${encodeURIComponent(previewFile)}`,
        rawDimensions: spec.rawDimensions,
        rawMinY: spec.rawMinY,
        dimensions,
        license: LICENSE,
        normalization,
    };
};

const LEGACY_SPECS = [
    {
        "id": "kenney-commercial-building-a",
        "name": "Commercial Building A",
        "category": "buildings",
        "subcategory": "buildings",
        "sourcePack": "City Kit Commercial",
        "sourceFilename": "building-a.glb",
        "rawDimensions": [
            0.8836,
            1.293,
            0.94
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-commercial-building-skyscraper-a",
        "name": "Commercial Skyscraper A",
        "category": "buildings",
        "subcategory": "buildings",
        "sourcePack": "City Kit Commercial",
        "sourceFilename": "building-skyscraper-a.glb",
        "rawDimensions": [
            1.36,
            2.88,
            1.36
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-commercial-detail-awning",
        "name": "Commercial Awning",
        "category": "street-furniture",
        "subcategory": "street-furniture",
        "sourcePack": "City Kit Commercial",
        "sourceFilename": "detail-awning.glb",
        "rawDimensions": [
            0.4,
            0.4,
            0.1479
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-commercial-low-detail-building-a",
        "name": "Commercial Low Detail Building A",
        "category": "buildings",
        "subcategory": "buildings",
        "sourcePack": "City Kit Commercial",
        "sourceFilename": "low-detail-building-a.glb",
        "rawDimensions": [
            0.5,
            2,
            0.5
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-suburban-building-type-a",
        "name": "Suburban Building Type A",
        "category": "buildings",
        "subcategory": "buildings",
        "sourcePack": "City Kit Suburban",
        "sourceFilename": "building-type-a.glb",
        "rawDimensions": [
            1.3,
            0.8335,
            1.0281
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-suburban-fence",
        "name": "Suburban Fence",
        "category": "street-furniture",
        "subcategory": "street-furniture",
        "sourcePack": "City Kit Suburban",
        "sourceFilename": "fence.glb",
        "rawDimensions": [
            0.475,
            0.27,
            0.075
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-suburban-path-long",
        "name": "Suburban Path Long",
        "category": "ground-roads",
        "subcategory": "ground-roads",
        "sourcePack": "City Kit Suburban",
        "sourceFilename": "path-long.glb",
        "rawDimensions": [
            0.2,
            0.01,
            0.4
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-suburban-tree-large",
        "name": "Suburban Tree Large",
        "category": "nature",
        "subcategory": "street-furniture",
        "sourcePack": "City Kit Suburban",
        "sourceFilename": "tree-large.glb",
        "rawDimensions": [
            0.2104,
            0.767,
            0.243
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-industrial-building-a",
        "name": "Industrial Building A",
        "category": "buildings",
        "subcategory": "buildings",
        "sourcePack": "City Kit Industrial",
        "sourceFilename": "building-a.glb",
        "rawDimensions": [
            2.0836,
            1.47,
            1.242
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-industrial-chimney-basic",
        "name": "Industrial Chimney Basic",
        "category": "industrial",
        "subcategory": "street-furniture",
        "sourcePack": "City Kit Industrial",
        "sourceFilename": "chimney-basic.glb",
        "rawDimensions": [
            0.2,
            1,
            0.2
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-industrial-shipping-container-a",
        "name": "Industrial Shipping Container A",
        "category": "industrial",
        "subcategory": "street-furniture",
        "sourcePack": "City Kit Industrial",
        "sourceFilename": "shipping-container-a.glb",
        "rawDimensions": [
            0.3726,
            0.3481,
            0.8226
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-industrial-solar-panel-landscape",
        "name": "Industrial Solar Panel Landscape",
        "category": "industrial",
        "subcategory": "street-furniture",
        "sourcePack": "City Kit Industrial",
        "sourceFilename": "solar-panel-landscape.glb",
        "rawDimensions": [
            0.7134,
            0.2624,
            0.3951
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-industrial-water-tower",
        "name": "Industrial Water Tower",
        "category": "industrial",
        "subcategory": "street-furniture",
        "sourcePack": "City Kit Industrial",
        "sourceFilename": "water-tower.glb",
        "rawDimensions": [
            0.8522,
            2.1417,
            0.8318
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-nature-ground-path-straight",
        "name": "Nature Ground Path Straight",
        "category": "ground-roads",
        "subcategory": "Ground and Paths",
        "sourcePack": "Nature Kit",
        "sourceFilename": "ground_pathStraight.glb",
        "rawDimensions": [
            1,
            0.05,
            1
        ],
        "rawMinY": -0.1
    },
    {
        "id": "kenney-nature-plant-bush",
        "name": "Nature Bush",
        "category": "nature",
        "subcategory": "Vegetation",
        "sourcePack": "Nature Kit",
        "sourceFilename": "plant_bush.glb",
        "rawDimensions": [
            0.396,
            0.2444,
            0.396
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-rock-large-a",
        "name": "Nature Rock Large A",
        "category": "obstacles",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "rock_largeA.glb",
        "rawDimensions": [
            0.7849,
            0.2598,
            1.0155
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-tree-default",
        "name": "Nature Tree Default",
        "category": "nature",
        "subcategory": "Trees",
        "sourcePack": "Nature Kit",
        "sourceFilename": "tree_default.glb",
        "rawDimensions": [
            0.755,
            1.7079,
            0.6538
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-tree-oak",
        "name": "Nature Tree Oak",
        "category": "nature",
        "subcategory": "Trees",
        "sourcePack": "Nature Kit",
        "sourceFilename": "tree_oak.glb",
        "rawDimensions": [
            0.6406,
            1.2262,
            0.7396
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-tree-pine-default-a",
        "name": "Nature Pine Tree A",
        "category": "nature",
        "subcategory": "Trees",
        "sourcePack": "Nature Kit",
        "sourceFilename": "tree_pineDefaultA.glb",
        "rawDimensions": [
            0.532,
            1.5458,
            0.532
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-factory-catwalk-straight",
        "name": "Factory Catwalk Straight",
        "category": "industrial",
        "subcategory": "Platforms and Structures",
        "sourcePack": "Factory Kit",
        "sourceFilename": "catwalk-straight.glb",
        "rawDimensions": [
            1,
            0.6014,
            1.2555
        ],
        "rawMinY": -0.1472
    },
    {
        "id": "kenney-factory-conveyor-long",
        "name": "Factory Conveyor Long",
        "category": "industrial",
        "subcategory": "Conveyors",
        "sourcePack": "Factory Kit",
        "sourceFilename": "conveyor-long.glb",
        "rawDimensions": [
            2,
            0.4,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-crane",
        "name": "Factory Crane",
        "category": "industrial",
        "subcategory": "Machines and Components",
        "sourcePack": "Factory Kit",
        "sourceFilename": "crane.glb",
        "rawDimensions": [
            1.926,
            3.5533,
            3.6803
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-machine",
        "name": "Factory Machine",
        "category": "industrial",
        "subcategory": "Machines and Components",
        "sourcePack": "Factory Kit",
        "sourceFilename": "machine.glb",
        "rawDimensions": [
            1.2,
            1.2998,
            1.5
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-robot-arm-a",
        "name": "Factory Robot Arm A",
        "category": "industrial",
        "subcategory": "Machines and Components",
        "sourcePack": "Factory Kit",
        "sourceFilename": "robot-arm-a.glb",
        "rawDimensions": [
            1,
            3.2,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-building-block",
        "name": "Modular Building Block",
        "category": "buildings",
        "subcategory": "Building Modules",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "building-block.glb",
        "rawDimensions": [
            1,
            0.625,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-building-sample-house-a",
        "name": "Modular Sample House A",
        "category": "buildings",
        "subcategory": "Building Modules",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "building-sample-house-a.glb",
        "rawDimensions": [
            1.0956,
            1.1437,
            2
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-building-sample-tower-a",
        "name": "Modular Sample Tower A",
        "category": "buildings",
        "subcategory": "Building Modules",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "building-sample-tower-a.glb",
        "rawDimensions": [
            1.1,
            2.5,
            1.25
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-car-delivery",
        "name": "Delivery Car",
        "category": "vehicles",
        "subcategory": "Vehicles",
        "sourcePack": "Car Kit",
        "sourceFilename": "delivery.glb",
        "rawDimensions": [
            1.5,
            1.65,
            3.25
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-car-sedan",
        "name": "Car Sedan",
        "category": "vehicles",
        "subcategory": "Vehicles",
        "sourcePack": "Car Kit",
        "sourceFilename": "sedan.glb",
        "rawDimensions": [
            1.5,
            1.3,
            2.55
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-car-truck",
        "name": "Truck",
        "category": "vehicles",
        "subcategory": "Vehicles",
        "sourcePack": "Car Kit",
        "sourceFilename": "truck.glb",
        "rawDimensions": [
            1.5,
            1.3,
            2.95
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-watercraft-boat-fishing-small",
        "name": "Small Fishing Boat",
        "category": "watercraft",
        "subcategory": "Boats and Ships",
        "sourcePack": "Watercraft Kit",
        "sourceFilename": "boat-fishing-small.glb",
        "rawDimensions": [
            1.785,
            2.6,
            3.87
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-watercraft-ship-small",
        "name": "Small Ship",
        "category": "watercraft",
        "subcategory": "Boats and Ships",
        "sourcePack": "Watercraft Kit",
        "sourceFilename": "ship-small.glb",
        "rawDimensions": [
            4.8,
            9.9635,
            10.6
        ],
        "rawMinY": 0
    }
];

const DISCOVERED_SPECS = [
    {
        "id": "kenney-city-kit-commercial-building-b",
        "name": "Building B",
        "category": "buildings",
        "subcategory": "buildings",
        "sourcePack": "City Kit Commercial",
        "sourceFilename": "building-b.glb",
        "rawDimensions": [
            0.97,
            1.293,
            0.94
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-commercial-building-c",
        "name": "Building C",
        "category": "buildings",
        "subcategory": "buildings",
        "sourcePack": "City Kit Commercial",
        "sourceFilename": "building-c.glb",
        "rawDimensions": [
            0.8836,
            0.893,
            1.09
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-commercial-building-d",
        "name": "Building D",
        "category": "buildings",
        "subcategory": "buildings",
        "sourcePack": "City Kit Commercial",
        "sourceFilename": "building-d.glb",
        "rawDimensions": [
            0.84,
            1.293,
            0.9
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-commercial-building-e",
        "name": "Building E",
        "category": "buildings",
        "subcategory": "buildings",
        "sourcePack": "City Kit Commercial",
        "sourceFilename": "building-e.glb",
        "rawDimensions": [
            1.64,
            0.893,
            1.0079
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-commercial-building-f",
        "name": "Building F",
        "category": "buildings",
        "subcategory": "buildings",
        "sourcePack": "City Kit Commercial",
        "sourceFilename": "building-f.glb",
        "rawDimensions": [
            0.84,
            1.693,
            1.03
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-commercial-building-g",
        "name": "Building G",
        "category": "buildings",
        "subcategory": "buildings",
        "sourcePack": "City Kit Commercial",
        "sourceFilename": "building-g.glb",
        "rawDimensions": [
            0.97,
            1.693,
            0.922
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-commercial-building-h",
        "name": "Building H",
        "category": "buildings",
        "subcategory": "buildings",
        "sourcePack": "City Kit Commercial",
        "sourceFilename": "building-h.glb",
        "rawDimensions": [
            0.8836,
            1.293,
            1.0079
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-commercial-building-i",
        "name": "Building I",
        "category": "buildings",
        "subcategory": "buildings",
        "sourcePack": "City Kit Commercial",
        "sourceFilename": "building-i.glb",
        "rawDimensions": [
            1.24,
            1.68,
            1.302
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-commercial-building-j",
        "name": "Building J",
        "category": "buildings",
        "subcategory": "buildings",
        "sourcePack": "City Kit Commercial",
        "sourceFilename": "building-j.glb",
        "rawDimensions": [
            2.0836,
            1.693,
            1.34
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-commercial-building-k",
        "name": "Building K",
        "category": "buildings",
        "subcategory": "buildings",
        "sourcePack": "City Kit Commercial",
        "sourceFilename": "building-k.glb",
        "rawDimensions": [
            2.0836,
            1.47,
            0.942
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-commercial-building-l",
        "name": "Building L",
        "category": "buildings",
        "subcategory": "buildings",
        "sourcePack": "City Kit Commercial",
        "sourceFilename": "building-l.glb",
        "rawDimensions": [
            1.37,
            2.27,
            1.402
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-commercial-building-m",
        "name": "Building M",
        "category": "buildings",
        "subcategory": "buildings",
        "sourcePack": "City Kit Commercial",
        "sourceFilename": "building-m.glb",
        "rawDimensions": [
            1.24,
            3.15,
            1.242
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-commercial-building-n",
        "name": "Building N",
        "category": "buildings",
        "subcategory": "buildings",
        "sourcePack": "City Kit Commercial",
        "sourceFilename": "building-n.glb",
        "rawDimensions": [
            2.32,
            2.48,
            1.82
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-commercial-building-skyscraper-b",
        "name": "Building Skyscraper B",
        "category": "buildings",
        "subcategory": "buildings",
        "sourcePack": "City Kit Commercial",
        "sourceFilename": "building-skyscraper-b.glb",
        "rawDimensions": [
            1.36,
            4.48,
            1.36
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-commercial-building-skyscraper-c",
        "name": "Building Skyscraper C",
        "category": "buildings",
        "subcategory": "buildings",
        "sourcePack": "City Kit Commercial",
        "sourceFilename": "building-skyscraper-c.glb",
        "rawDimensions": [
            1.28,
            4.08,
            1.3879
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-commercial-building-skyscraper-d",
        "name": "Building Skyscraper D",
        "category": "buildings",
        "subcategory": "buildings",
        "sourcePack": "City Kit Commercial",
        "sourceFilename": "building-skyscraper-d.glb",
        "rawDimensions": [
            1.28,
            5.47,
            1.3879
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-commercial-building-skyscraper-e",
        "name": "Building Skyscraper E",
        "category": "buildings",
        "subcategory": "buildings",
        "sourcePack": "City Kit Commercial",
        "sourceFilename": "building-skyscraper-e.glb",
        "rawDimensions": [
            1.295,
            4.08,
            1.242
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-commercial-detail-awning-wide",
        "name": "Detail Awning Wide",
        "category": "street-furniture",
        "subcategory": "street-furniture",
        "sourcePack": "City Kit Commercial",
        "sourceFilename": "detail-awning-wide.glb",
        "rawDimensions": [
            0.8,
            0.4,
            0.1479
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-commercial-detail-overhang-wide",
        "name": "Detail Overhang Wide",
        "category": "street-furniture",
        "subcategory": "street-furniture",
        "sourcePack": "City Kit Commercial",
        "sourceFilename": "detail-overhang-wide.glb",
        "rawDimensions": [
            1,
            0.4,
            0.2
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-commercial-detail-overhang",
        "name": "Detail Overhang",
        "category": "street-furniture",
        "subcategory": "street-furniture",
        "sourcePack": "City Kit Commercial",
        "sourceFilename": "detail-overhang.glb",
        "rawDimensions": [
            0.5,
            0.4,
            0.2
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-commercial-detail-parasol-a",
        "name": "Detail Parasol A",
        "category": "street-furniture",
        "subcategory": "street-furniture",
        "sourcePack": "City Kit Commercial",
        "sourceFilename": "detail-parasol-a.glb",
        "rawDimensions": [
            0.3464,
            0.45,
            0.4
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-commercial-detail-parasol-b",
        "name": "Detail Parasol B",
        "category": "street-furniture",
        "subcategory": "street-furniture",
        "sourcePack": "City Kit Commercial",
        "sourceFilename": "detail-parasol-b.glb",
        "rawDimensions": [
            0.3464,
            0.45,
            0.4
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-commercial-low-detail-building-b",
        "name": "Low Detail Building B",
        "category": "buildings",
        "subcategory": "buildings",
        "sourcePack": "City Kit Commercial",
        "sourceFilename": "low-detail-building-b.glb",
        "rawDimensions": [
            0.5,
            2.225,
            0.5
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-commercial-low-detail-building-c",
        "name": "Low Detail Building C",
        "category": "buildings",
        "subcategory": "buildings",
        "sourcePack": "City Kit Commercial",
        "sourceFilename": "low-detail-building-c.glb",
        "rawDimensions": [
            0.5,
            2.25,
            0.5
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-commercial-low-detail-building-d",
        "name": "Low Detail Building D",
        "category": "buildings",
        "subcategory": "buildings",
        "sourcePack": "City Kit Commercial",
        "sourceFilename": "low-detail-building-d.glb",
        "rawDimensions": [
            0.5,
            1.75,
            0.5
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-commercial-low-detail-building-e",
        "name": "Low Detail Building E",
        "category": "buildings",
        "subcategory": "buildings",
        "sourcePack": "City Kit Commercial",
        "sourceFilename": "low-detail-building-e.glb",
        "rawDimensions": [
            0.5,
            1.8,
            0.5
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-commercial-low-detail-building-f",
        "name": "Low Detail Building F",
        "category": "buildings",
        "subcategory": "buildings",
        "sourcePack": "City Kit Commercial",
        "sourceFilename": "low-detail-building-f.glb",
        "rawDimensions": [
            0.5,
            2,
            0.5
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-commercial-low-detail-building-g",
        "name": "Low Detail Building G",
        "category": "buildings",
        "subcategory": "buildings",
        "sourcePack": "City Kit Commercial",
        "sourceFilename": "low-detail-building-g.glb",
        "rawDimensions": [
            0.5,
            2,
            0.5
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-commercial-low-detail-building-h",
        "name": "Low Detail Building H",
        "category": "buildings",
        "subcategory": "buildings",
        "sourcePack": "City Kit Commercial",
        "sourceFilename": "low-detail-building-h.glb",
        "rawDimensions": [
            0.5,
            2.1,
            0.5
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-commercial-low-detail-building-i",
        "name": "Low Detail Building I",
        "category": "buildings",
        "subcategory": "buildings",
        "sourcePack": "City Kit Commercial",
        "sourceFilename": "low-detail-building-i.glb",
        "rawDimensions": [
            0.5,
            1.775,
            0.5
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-commercial-low-detail-building-j",
        "name": "Low Detail Building J",
        "category": "buildings",
        "subcategory": "buildings",
        "sourcePack": "City Kit Commercial",
        "sourceFilename": "low-detail-building-j.glb",
        "rawDimensions": [
            0.5,
            1.75,
            0.5
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-commercial-low-detail-building-k",
        "name": "Low Detail Building K",
        "category": "buildings",
        "subcategory": "buildings",
        "sourcePack": "City Kit Commercial",
        "sourceFilename": "low-detail-building-k.glb",
        "rawDimensions": [
            0.5,
            1.55,
            0.5
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-commercial-low-detail-building-l",
        "name": "Low Detail Building L",
        "category": "buildings",
        "subcategory": "buildings",
        "sourcePack": "City Kit Commercial",
        "sourceFilename": "low-detail-building-l.glb",
        "rawDimensions": [
            0.5,
            1.85,
            0.5
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-commercial-low-detail-building-m",
        "name": "Low Detail Building M",
        "category": "buildings",
        "subcategory": "buildings",
        "sourcePack": "City Kit Commercial",
        "sourceFilename": "low-detail-building-m.glb",
        "rawDimensions": [
            0.5,
            1.975,
            0.5
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-commercial-low-detail-building-n",
        "name": "Low Detail Building N",
        "category": "buildings",
        "subcategory": "buildings",
        "sourcePack": "City Kit Commercial",
        "sourceFilename": "low-detail-building-n.glb",
        "rawDimensions": [
            0.5,
            0.7,
            0.5
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-commercial-low-detail-building-wide-a",
        "name": "Low Detail Building Wide A",
        "category": "buildings",
        "subcategory": "buildings",
        "sourcePack": "City Kit Commercial",
        "sourceFilename": "low-detail-building-wide-a.glb",
        "rawDimensions": [
            1,
            1.1,
            0.5
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-commercial-low-detail-building-wide-b",
        "name": "Low Detail Building Wide B",
        "category": "buildings",
        "subcategory": "buildings",
        "sourcePack": "City Kit Commercial",
        "sourceFilename": "low-detail-building-wide-b.glb",
        "rawDimensions": [
            1,
            1.15,
            0.5
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-suburban-building-type-b",
        "name": "Building Type B",
        "category": "buildings",
        "subcategory": "buildings",
        "sourcePack": "City Kit Suburban",
        "sourceFilename": "building-type-b.glb",
        "rawDimensions": [
            1.828,
            1.1375,
            1.14
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-suburban-building-type-c",
        "name": "Building Type C",
        "category": "buildings",
        "subcategory": "buildings",
        "sourcePack": "City Kit Suburban",
        "sourceFilename": "building-type-c.glb",
        "rawDimensions": [
            1.2864,
            1.0335,
            1.0281
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-suburban-building-type-d",
        "name": "Building Type D",
        "category": "buildings",
        "subcategory": "buildings",
        "sourcePack": "City Kit Suburban",
        "sourceFilename": "building-type-d.glb",
        "rawDimensions": [
            1.7564,
            1.2375,
            1.028
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-suburban-building-type-e",
        "name": "Building Type E",
        "category": "buildings",
        "subcategory": "buildings",
        "sourcePack": "City Kit Suburban",
        "sourceFilename": "building-type-e.glb",
        "rawDimensions": [
            1.3,
            1.1375,
            1.028
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-suburban-building-type-f",
        "name": "Building Type F",
        "category": "buildings",
        "subcategory": "buildings",
        "sourcePack": "City Kit Suburban",
        "sourceFilename": "building-type-f.glb",
        "rawDimensions": [
            1.428,
            1.1375,
            1.4059
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-suburban-building-type-g",
        "name": "Building Type G",
        "category": "buildings",
        "subcategory": "buildings",
        "sourcePack": "City Kit Suburban",
        "sourceFilename": "building-type-g.glb",
        "rawDimensions": [
            1.45,
            0.7682,
            1.178
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-suburban-building-type-h",
        "name": "Building Type H",
        "category": "buildings",
        "subcategory": "buildings",
        "sourcePack": "City Kit Suburban",
        "sourceFilename": "building-type-h.glb",
        "rawDimensions": [
            1.3,
            0.7375,
            0.916
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-suburban-building-type-i",
        "name": "Building Type I",
        "category": "buildings",
        "subcategory": "buildings",
        "sourcePack": "City Kit Suburban",
        "sourceFilename": "building-type-i.glb",
        "rawDimensions": [
            1.2864,
            0.7375,
            1.028
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-suburban-building-type-j",
        "name": "Building Type J",
        "category": "buildings",
        "subcategory": "buildings",
        "sourcePack": "City Kit Suburban",
        "sourceFilename": "building-type-j.glb",
        "rawDimensions": [
            1.37,
            1.0375,
            0.916
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-suburban-building-type-k",
        "name": "Building Type K",
        "category": "buildings",
        "subcategory": "buildings",
        "sourcePack": "City Kit Suburban",
        "sourceFilename": "building-type-k.glb",
        "rawDimensions": [
            0.9209,
            1.1496,
            1.02
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-suburban-building-type-l",
        "name": "Building Type L",
        "category": "buildings",
        "subcategory": "buildings",
        "sourcePack": "City Kit Suburban",
        "sourceFilename": "building-type-l.glb",
        "rawDimensions": [
            1.0336,
            1.0492,
            1.02
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-suburban-building-type-m",
        "name": "Building Type M",
        "category": "buildings",
        "subcategory": "buildings",
        "sourcePack": "City Kit Suburban",
        "sourceFilename": "building-type-m.glb",
        "rawDimensions": [
            1.428,
            0.7375,
            1.428
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-suburban-building-type-n",
        "name": "Building Type N",
        "category": "buildings",
        "subcategory": "buildings",
        "sourcePack": "City Kit Suburban",
        "sourceFilename": "building-type-n.glb",
        "rawDimensions": [
            1.7843,
            1.1375,
            1.3779
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-suburban-building-type-o",
        "name": "Building Type O",
        "category": "buildings",
        "subcategory": "buildings",
        "sourcePack": "City Kit Suburban",
        "sourceFilename": "building-type-o.glb",
        "rawDimensions": [
            1.27,
            1.1375,
            1.028
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-suburban-building-type-p",
        "name": "Building Type P",
        "category": "buildings",
        "subcategory": "buildings",
        "sourcePack": "City Kit Suburban",
        "sourceFilename": "building-type-p.glb",
        "rawDimensions": [
            1.24,
            0.918,
            0.99
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-suburban-building-type-q",
        "name": "Building Type Q",
        "category": "buildings",
        "subcategory": "buildings",
        "sourcePack": "City Kit Suburban",
        "sourceFilename": "building-type-q.glb",
        "rawDimensions": [
            1.24,
            0.918,
            0.8856
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-suburban-building-type-r",
        "name": "Building Type R",
        "category": "buildings",
        "subcategory": "buildings",
        "sourcePack": "City Kit Suburban",
        "sourceFilename": "building-type-r.glb",
        "rawDimensions": [
            1.028,
            1.1411,
            1.02
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-suburban-building-type-s",
        "name": "Building Type S",
        "category": "buildings",
        "subcategory": "buildings",
        "sourcePack": "City Kit Suburban",
        "sourceFilename": "building-type-s.glb",
        "rawDimensions": [
            1.406,
            1.1375,
            1.0864
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-suburban-building-type-t",
        "name": "Building Type T",
        "category": "buildings",
        "subcategory": "buildings",
        "sourcePack": "City Kit Suburban",
        "sourceFilename": "building-type-t.glb",
        "rawDimensions": [
            1.3136,
            1.1563,
            1.4064
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-suburban-building-type-u",
        "name": "Building Type U",
        "category": "buildings",
        "subcategory": "buildings",
        "sourcePack": "City Kit Suburban",
        "sourceFilename": "building-type-u.glb",
        "rawDimensions": [
            1.428,
            1.1375,
            1.0869
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-suburban-driveway-long",
        "name": "Driveway Long",
        "category": "street-furniture",
        "subcategory": "street-furniture",
        "sourcePack": "City Kit Suburban",
        "sourceFilename": "driveway-long.glb",
        "rawDimensions": [
            0.36,
            0.01,
            0.4
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-suburban-driveway-short",
        "name": "Driveway Short",
        "category": "street-furniture",
        "subcategory": "street-furniture",
        "sourcePack": "City Kit Suburban",
        "sourceFilename": "driveway-short.glb",
        "rawDimensions": [
            0.36,
            0.01,
            0.2
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-suburban-fence-1x2",
        "name": "Fence 1x2",
        "category": "street-furniture",
        "subcategory": "street-furniture",
        "sourcePack": "City Kit Suburban",
        "sourceFilename": "fence-1x2.glb",
        "rawDimensions": [
            0.875,
            0.27,
            0.4375
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-suburban-fence-1x3",
        "name": "Fence 1x3",
        "category": "street-furniture",
        "subcategory": "street-furniture",
        "sourcePack": "City Kit Suburban",
        "sourceFilename": "fence-1x3.glb",
        "rawDimensions": [
            1.275,
            0.27,
            0.4375
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-suburban-fence-1x4",
        "name": "Fence 1x4",
        "category": "street-furniture",
        "subcategory": "street-furniture",
        "sourcePack": "City Kit Suburban",
        "sourceFilename": "fence-1x4.glb",
        "rawDimensions": [
            1.675,
            0.27,
            0.4375
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-suburban-fence-2x2",
        "name": "Fence 2x2",
        "category": "street-furniture",
        "subcategory": "street-furniture",
        "sourcePack": "City Kit Suburban",
        "sourceFilename": "fence-2x2.glb",
        "rawDimensions": [
            0.875,
            0.27,
            0.8375
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-suburban-fence-2x3",
        "name": "Fence 2x3",
        "category": "street-furniture",
        "subcategory": "street-furniture",
        "sourcePack": "City Kit Suburban",
        "sourceFilename": "fence-2x3.glb",
        "rawDimensions": [
            1.275,
            0.27,
            0.8375
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-suburban-fence-3x2",
        "name": "Fence 3x2",
        "category": "street-furniture",
        "subcategory": "street-furniture",
        "sourcePack": "City Kit Suburban",
        "sourceFilename": "fence-3x2.glb",
        "rawDimensions": [
            0.875,
            0.27,
            1.2375
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-suburban-fence-3x3",
        "name": "Fence 3x3",
        "category": "street-furniture",
        "subcategory": "street-furniture",
        "sourcePack": "City Kit Suburban",
        "sourceFilename": "fence-3x3.glb",
        "rawDimensions": [
            1.275,
            0.27,
            1.2375
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-suburban-fence-low",
        "name": "Fence Low",
        "category": "street-furniture",
        "subcategory": "street-furniture",
        "sourcePack": "City Kit Suburban",
        "sourceFilename": "fence-low.glb",
        "rawDimensions": [
            1.275,
            0.17,
            0.8375
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-suburban-path-short",
        "name": "Path Short",
        "category": "ground-roads",
        "subcategory": "ground-roads",
        "sourcePack": "City Kit Suburban",
        "sourceFilename": "path-short.glb",
        "rawDimensions": [
            0.2,
            0.01,
            0.2
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-suburban-path-stones-long",
        "name": "Path Stones Long",
        "category": "ground-roads",
        "subcategory": "ground-roads",
        "sourcePack": "City Kit Suburban",
        "sourceFilename": "path-stones-long.glb",
        "rawDimensions": [
            0.14,
            0.01,
            0.4
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-suburban-path-stones-messy",
        "name": "Path Stones Messy",
        "category": "ground-roads",
        "subcategory": "ground-roads",
        "sourcePack": "City Kit Suburban",
        "sourceFilename": "path-stones-messy.glb",
        "rawDimensions": [
            0.1556,
            0.01,
            0.3614
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-suburban-path-stones-short",
        "name": "Path Stones Short",
        "category": "ground-roads",
        "subcategory": "ground-roads",
        "sourcePack": "City Kit Suburban",
        "sourceFilename": "path-stones-short.glb",
        "rawDimensions": [
            0.14,
            0.01,
            0.2
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-suburban-planter",
        "name": "Planter",
        "category": "street-furniture",
        "subcategory": "street-furniture",
        "sourcePack": "City Kit Suburban",
        "sourceFilename": "planter.glb",
        "rawDimensions": [
            0.4,
            0.1771,
            0.3
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-suburban-tree-small",
        "name": "Tree Small",
        "category": "street-furniture",
        "subcategory": "street-furniture",
        "sourcePack": "City Kit Suburban",
        "sourceFilename": "tree-small.glb",
        "rawDimensions": [
            0.2104,
            0.567,
            0.243
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-industrial-building-b",
        "name": "Building B",
        "category": "buildings",
        "subcategory": "buildings",
        "sourcePack": "City Kit Industrial",
        "sourceFilename": "building-b.glb",
        "rawDimensions": [
            2.0836,
            1.47,
            1.262
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-industrial-building-c",
        "name": "Building C",
        "category": "buildings",
        "subcategory": "buildings",
        "sourcePack": "City Kit Industrial",
        "sourceFilename": "building-c.glb",
        "rawDimensions": [
            1.8759,
            1.25,
            2.108
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-industrial-building-d",
        "name": "Building D",
        "category": "buildings",
        "subcategory": "buildings",
        "sourcePack": "City Kit Industrial",
        "sourceFilename": "building-d.glb",
        "rawDimensions": [
            0.8836,
            1.4146,
            1.42
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-industrial-building-e",
        "name": "Building E",
        "category": "buildings",
        "subcategory": "buildings",
        "sourcePack": "City Kit Industrial",
        "sourceFilename": "building-e.glb",
        "rawDimensions": [
            1.6836,
            1.65,
            1.29
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-industrial-building-f",
        "name": "Building F",
        "category": "buildings",
        "subcategory": "buildings",
        "sourcePack": "City Kit Industrial",
        "sourceFilename": "building-f.glb",
        "rawDimensions": [
            1.79,
            1.925,
            1.28
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-industrial-building-g",
        "name": "Building G",
        "category": "buildings",
        "subcategory": "buildings",
        "sourcePack": "City Kit Industrial",
        "sourceFilename": "building-g.glb",
        "rawDimensions": [
            1.6781,
            1.28,
            1.2836
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-industrial-building-h",
        "name": "Building H",
        "category": "buildings",
        "subcategory": "buildings",
        "sourcePack": "City Kit Industrial",
        "sourceFilename": "building-h.glb",
        "rawDimensions": [
            1.3217,
            0.7335,
            1.31
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-industrial-building-i",
        "name": "Building I",
        "category": "buildings",
        "subcategory": "buildings",
        "sourcePack": "City Kit Industrial",
        "sourceFilename": "building-i.glb",
        "rawDimensions": [
            1.0281,
            0.7335,
            1.3
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-industrial-building-j",
        "name": "Building J",
        "category": "buildings",
        "subcategory": "buildings",
        "sourcePack": "City Kit Industrial",
        "sourceFilename": "building-j.glb",
        "rawDimensions": [
            1.0266,
            0.8611,
            1.3
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-industrial-building-k",
        "name": "Building K",
        "category": "buildings",
        "subcategory": "buildings",
        "sourcePack": "City Kit Industrial",
        "sourceFilename": "building-k.glb",
        "rawDimensions": [
            1.3029,
            0.7727,
            0.9136
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-industrial-building-l",
        "name": "Building L",
        "category": "buildings",
        "subcategory": "buildings",
        "sourcePack": "City Kit Industrial",
        "sourceFilename": "building-l.glb",
        "rawDimensions": [
            2.0836,
            1.925,
            1.87
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-industrial-building-m",
        "name": "Building M",
        "category": "buildings",
        "subcategory": "buildings",
        "sourcePack": "City Kit Industrial",
        "sourceFilename": "building-m.glb",
        "rawDimensions": [
            1.3163,
            1.519,
            1.7
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-industrial-building-n",
        "name": "Building N",
        "category": "buildings",
        "subcategory": "buildings",
        "sourcePack": "City Kit Industrial",
        "sourceFilename": "building-n.glb",
        "rawDimensions": [
            0.9766,
            1.9046,
            1.42
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-industrial-building-o",
        "name": "Building O",
        "category": "buildings",
        "subcategory": "buildings",
        "sourcePack": "City Kit Industrial",
        "sourceFilename": "building-o.glb",
        "rawDimensions": [
            0.8836,
            0.918,
            1.24
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-industrial-building-p",
        "name": "Building P",
        "category": "buildings",
        "subcategory": "buildings",
        "sourcePack": "City Kit Industrial",
        "sourceFilename": "building-p.glb",
        "rawDimensions": [
            1.6836,
            0.7146,
            0.992
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-industrial-building-q",
        "name": "Building Q",
        "category": "buildings",
        "subcategory": "buildings",
        "sourcePack": "City Kit Industrial",
        "sourceFilename": "building-q.glb",
        "rawDimensions": [
            2.14,
            0.88,
            1.7699
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-industrial-building-r",
        "name": "Building R",
        "category": "buildings",
        "subcategory": "buildings",
        "sourcePack": "City Kit Industrial",
        "sourceFilename": "building-r.glb",
        "rawDimensions": [
            2.4836,
            1.393,
            1.272
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-industrial-building-s",
        "name": "Building S",
        "category": "buildings",
        "subcategory": "buildings",
        "sourcePack": "City Kit Industrial",
        "sourceFilename": "building-s.glb",
        "rawDimensions": [
            2.12,
            0.8368,
            0.9163
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-industrial-building-t",
        "name": "Building T",
        "category": "buildings",
        "subcategory": "buildings",
        "sourcePack": "City Kit Industrial",
        "sourceFilename": "building-t.glb",
        "rawDimensions": [
            1.7217,
            1.0146,
            1.39
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-industrial-chimney-large",
        "name": "Chimney Large",
        "category": "street-furniture",
        "subcategory": "street-furniture",
        "sourcePack": "City Kit Industrial",
        "sourceFilename": "chimney-large.glb",
        "rawDimensions": [
            1.08,
            1.7,
            1.08
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-industrial-chimney-medium",
        "name": "Chimney Medium",
        "category": "street-furniture",
        "subcategory": "street-furniture",
        "sourcePack": "City Kit Industrial",
        "sourceFilename": "chimney-medium.glb",
        "rawDimensions": [
            0.45,
            1.925,
            0.45
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-industrial-chimney-small",
        "name": "Chimney Small",
        "category": "street-furniture",
        "subcategory": "street-furniture",
        "sourcePack": "City Kit Industrial",
        "sourceFilename": "chimney-small.glb",
        "rawDimensions": [
            0.3,
            0.75,
            0.3
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-industrial-detail-tank-large",
        "name": "Detail Tank Large",
        "category": "street-furniture",
        "subcategory": "street-furniture",
        "sourcePack": "City Kit Industrial",
        "sourceFilename": "detail-tank-large.glb",
        "rawDimensions": [
            1.5084,
            0.9616,
            1.6484
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-industrial-detail-tank",
        "name": "Detail Tank",
        "category": "street-furniture",
        "subcategory": "street-furniture",
        "sourcePack": "City Kit Industrial",
        "sourceFilename": "detail-tank.glb",
        "rawDimensions": [
            0.848,
            0.4153,
            0.5153
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-industrial-shipping-container-b",
        "name": "Shipping Container B",
        "category": "street-furniture",
        "subcategory": "street-furniture",
        "sourcePack": "City Kit Industrial",
        "sourceFilename": "shipping-container-b.glb",
        "rawDimensions": [
            0.3726,
            0.3481,
            0.8226
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-industrial-shipping-container-c",
        "name": "Shipping Container C",
        "category": "street-furniture",
        "subcategory": "street-furniture",
        "sourcePack": "City Kit Industrial",
        "sourceFilename": "shipping-container-c.glb",
        "rawDimensions": [
            0.3726,
            0.3481,
            0.8226
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-industrial-solar-panel-flat",
        "name": "Solar Panel Flat",
        "category": "street-furniture",
        "subcategory": "street-furniture",
        "sourcePack": "City Kit Industrial",
        "sourceFilename": "solar-panel-flat.glb",
        "rawDimensions": [
            0.4182,
            0.0615,
            0.7134
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-industrial-solar-panel-landscape-group",
        "name": "Solar Panel Landscape Group",
        "category": "street-furniture",
        "subcategory": "street-furniture",
        "sourcePack": "City Kit Industrial",
        "sourceFilename": "solar-panel-landscape-group.glb",
        "rawDimensions": [
            1.5134,
            0.2624,
            0.8951
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-industrial-solar-panel-portrait-group",
        "name": "Solar Panel Portrait Group",
        "category": "street-furniture",
        "subcategory": "street-furniture",
        "sourcePack": "City Kit Industrial",
        "sourceFilename": "solar-panel-portrait-group.glb",
        "rawDimensions": [
            0.9182,
            0.41,
            1.2486
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-industrial-solar-panel-portrait",
        "name": "Solar Panel Portrait",
        "category": "street-furniture",
        "subcategory": "street-furniture",
        "sourcePack": "City Kit Industrial",
        "sourceFilename": "solar-panel-portrait.glb",
        "rawDimensions": [
            0.4182,
            0.41,
            0.6486
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-industrial-windmill-low",
        "name": "Windmill Low",
        "category": "street-furniture",
        "subcategory": "street-furniture",
        "sourcePack": "City Kit Industrial",
        "sourceFilename": "windmill-low.glb",
        "rawDimensions": [
            0.6047,
            1.7939,
            1.1269
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-city-kit-industrial-windmill",
        "name": "Windmill",
        "category": "street-furniture",
        "subcategory": "street-furniture",
        "sourcePack": "City Kit Industrial",
        "sourceFilename": "windmill.glb",
        "rawDimensions": [
            0.6047,
            2.3139,
            1.1269
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-nature-kit-bed",
        "name": "Bed",
        "category": "obstacles",
        "subcategory": "Nature Objects",
        "sourcePack": "Nature Kit",
        "sourceFilename": "bed.glb",
        "rawDimensions": [
            0.3349,
            0.2737,
            0.7473
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-bed-floor",
        "name": "Bed Floor",
        "category": "obstacles",
        "subcategory": "Nature Objects",
        "sourcePack": "Nature Kit",
        "sourceFilename": "bed_floor.glb",
        "rawDimensions": [
            0.3203,
            0.0921,
            0.7473
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-bridge-center-stone",
        "name": "Bridge Center Stone",
        "category": "obstacles",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "bridge_center_stone.glb",
        "rawDimensions": [
            1,
            0.3,
            1
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-bridge-center-stoneround",
        "name": "Bridge Center Stone Round",
        "category": "obstacles",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "bridge_center_stoneRound.glb",
        "rawDimensions": [
            1,
            0.2,
            1
        ],
        "rawMinY": 0.1
    },
    {
        "id": "kenney-nature-kit-bridge-center-wood",
        "name": "Bridge Center Wood",
        "category": "obstacles",
        "subcategory": "Nature Objects",
        "sourcePack": "Nature Kit",
        "sourceFilename": "bridge_center_wood.glb",
        "rawDimensions": [
            1,
            0.3,
            1
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-bridge-center-woodround",
        "name": "Bridge Center Wood Round",
        "category": "obstacles",
        "subcategory": "Nature Objects",
        "sourcePack": "Nature Kit",
        "sourceFilename": "bridge_center_woodRound.glb",
        "rawDimensions": [
            1,
            0.2,
            1
        ],
        "rawMinY": 0.1
    },
    {
        "id": "kenney-nature-kit-bridge-side-stone",
        "name": "Bridge Side Stone",
        "category": "obstacles",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "bridge_side_stone.glb",
        "rawDimensions": [
            1.02,
            0.4,
            1.04
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-bridge-side-stoneround",
        "name": "Bridge Side Stone Round",
        "category": "obstacles",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "bridge_side_stoneRound.glb",
        "rawDimensions": [
            1.02,
            0.45,
            1.04
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-bridge-side-wood",
        "name": "Bridge Side Wood",
        "category": "obstacles",
        "subcategory": "Nature Objects",
        "sourcePack": "Nature Kit",
        "sourceFilename": "bridge_side_wood.glb",
        "rawDimensions": [
            1.02,
            0.4,
            1.04
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-bridge-side-woodround",
        "name": "Bridge Side Wood Round",
        "category": "obstacles",
        "subcategory": "Nature Objects",
        "sourcePack": "Nature Kit",
        "sourceFilename": "bridge_side_woodRound.glb",
        "rawDimensions": [
            1.02,
            0.45,
            1.04
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-bridge-stone",
        "name": "Bridge Stone",
        "category": "obstacles",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "bridge_stone.glb",
        "rawDimensions": [
            1.04,
            0.4,
            1.04
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-bridge-stonenarrow",
        "name": "Bridge Stone Narrow",
        "category": "obstacles",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "bridge_stoneNarrow.glb",
        "rawDimensions": [
            1.04,
            0.35,
            0.84
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-bridge-stoneround",
        "name": "Bridge Stone Round",
        "category": "obstacles",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "bridge_stoneRound.glb",
        "rawDimensions": [
            1.04,
            0.45,
            1.04
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-bridge-stoneroundnarrow",
        "name": "Bridge Stone Round Narrow",
        "category": "obstacles",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "bridge_stoneRoundNarrow.glb",
        "rawDimensions": [
            1.04,
            0.4,
            0.84
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-bridge-wood",
        "name": "Bridge Wood",
        "category": "obstacles",
        "subcategory": "Nature Objects",
        "sourcePack": "Nature Kit",
        "sourceFilename": "bridge_wood.glb",
        "rawDimensions": [
            1.04,
            0.4,
            1.04
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-bridge-woodnarrow",
        "name": "Bridge Wood Narrow",
        "category": "obstacles",
        "subcategory": "Nature Objects",
        "sourcePack": "Nature Kit",
        "sourceFilename": "bridge_woodNarrow.glb",
        "rawDimensions": [
            1.04,
            0.35,
            0.84
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-bridge-woodround",
        "name": "Bridge Wood Round",
        "category": "obstacles",
        "subcategory": "Nature Objects",
        "sourcePack": "Nature Kit",
        "sourceFilename": "bridge_woodRound.glb",
        "rawDimensions": [
            1.04,
            0.45,
            1.04
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-bridge-woodroundnarrow",
        "name": "Bridge Wood Round Narrow",
        "category": "obstacles",
        "subcategory": "Nature Objects",
        "sourcePack": "Nature Kit",
        "sourceFilename": "bridge_woodRoundNarrow.glb",
        "rawDimensions": [
            1.04,
            0.4,
            0.84
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-cactus-short",
        "name": "Cactus Short",
        "category": "nature",
        "subcategory": "Vegetation",
        "sourcePack": "Nature Kit",
        "sourceFilename": "cactus_short.glb",
        "rawDimensions": [
            0.3417,
            0.533,
            0.2972
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-cactus-tall",
        "name": "Cactus Tall",
        "category": "nature",
        "subcategory": "Vegetation",
        "sourcePack": "Nature Kit",
        "sourceFilename": "cactus_tall.glb",
        "rawDimensions": [
            0.3962,
            0.75,
            0.3391
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-campfire-bricks",
        "name": "Campfire Bricks",
        "category": "obstacles",
        "subcategory": "Nature Objects",
        "sourcePack": "Nature Kit",
        "sourceFilename": "campfire_bricks.glb",
        "rawDimensions": [
            0.4692,
            0.0676,
            0.4692
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-campfire-logs",
        "name": "Campfire Logs",
        "category": "obstacles",
        "subcategory": "Nature Objects",
        "sourcePack": "Nature Kit",
        "sourceFilename": "campfire_logs.glb",
        "rawDimensions": [
            0.2919,
            0.0626,
            0.2919
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-campfire-planks",
        "name": "Campfire Planks",
        "category": "obstacles",
        "subcategory": "Nature Objects",
        "sourcePack": "Nature Kit",
        "sourceFilename": "campfire_planks.glb",
        "rawDimensions": [
            0.35,
            0.04,
            0.35
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-campfire-stones",
        "name": "Campfire Stones",
        "category": "obstacles",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "campfire_stones.glb",
        "rawDimensions": [
            0.5408,
            0.0778,
            0.5155
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-canoe",
        "name": "Canoe",
        "category": "obstacles",
        "subcategory": "Nature Objects",
        "sourcePack": "Nature Kit",
        "sourceFilename": "canoe.glb",
        "rawDimensions": [
            0.3,
            0.1825,
            1.15
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-canoe-paddle",
        "name": "Canoe Paddle",
        "category": "obstacles",
        "subcategory": "Nature Objects",
        "sourcePack": "Nature Kit",
        "sourceFilename": "canoe_paddle.glb",
        "rawDimensions": [
            0.0767,
            0.0361,
            0.5902
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-cliff-blockcave-rock",
        "name": "Cliff Block Cave Rock",
        "category": "ground-roads",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "cliff_blockCave_rock.glb",
        "rawDimensions": [
            1,
            1,
            1
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-cliff-blockcave-stone",
        "name": "Cliff Block Cave Stone",
        "category": "ground-roads",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "cliff_blockCave_stone.glb",
        "rawDimensions": [
            1,
            1,
            1
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-cliff-blockdiagonal-rock",
        "name": "Cliff Block Diagonal Rock",
        "category": "ground-roads",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "cliff_blockDiagonal_rock.glb",
        "rawDimensions": [
            1,
            1,
            1
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-cliff-blockdiagonal-stone",
        "name": "Cliff Block Diagonal Stone",
        "category": "ground-roads",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "cliff_blockDiagonal_stone.glb",
        "rawDimensions": [
            1,
            1,
            1
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-cliff-blockhalf-rock",
        "name": "Cliff Block Half Rock",
        "category": "ground-roads",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "cliff_blockHalf_rock.glb",
        "rawDimensions": [
            1,
            0.5,
            1
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-cliff-blockhalf-stone",
        "name": "Cliff Block Half Stone",
        "category": "ground-roads",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "cliff_blockHalf_stone.glb",
        "rawDimensions": [
            1,
            0.5,
            1
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-cliff-blockquarter-rock",
        "name": "Cliff Block Quarter Rock",
        "category": "ground-roads",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "cliff_blockQuarter_rock.glb",
        "rawDimensions": [
            1,
            0.25,
            1
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-cliff-blockquarter-stone",
        "name": "Cliff Block Quarter Stone",
        "category": "ground-roads",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "cliff_blockQuarter_stone.glb",
        "rawDimensions": [
            1,
            0.25,
            1
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-cliff-blockslopehalfwalls-rock",
        "name": "Cliff Block Slope Half Walls Rock",
        "category": "ground-roads",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "cliff_blockSlopeHalfWalls_rock.glb",
        "rawDimensions": [
            1,
            0.5,
            1
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-cliff-blockslopehalfwalls-stone",
        "name": "Cliff Block Slope Half Walls Stone",
        "category": "ground-roads",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "cliff_blockSlopeHalfWalls_stone.glb",
        "rawDimensions": [
            1,
            0.5,
            1
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-cliff-blockslopewalls-rock",
        "name": "Cliff Block Slope Walls Rock",
        "category": "ground-roads",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "cliff_blockSlopeWalls_rock.glb",
        "rawDimensions": [
            1,
            1,
            1
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-cliff-blockslopewalls-stone",
        "name": "Cliff Block Slope Walls Stone",
        "category": "ground-roads",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "cliff_blockSlopeWalls_stone.glb",
        "rawDimensions": [
            1,
            1,
            1
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-cliff-blockslope-rock",
        "name": "Cliff Block Slope Rock",
        "category": "ground-roads",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "cliff_blockSlope_rock.glb",
        "rawDimensions": [
            1.2,
            1,
            1
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-cliff-blockslope-stone",
        "name": "Cliff Block Slope Stone",
        "category": "ground-roads",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "cliff_blockSlope_stone.glb",
        "rawDimensions": [
            1.2,
            1,
            1
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-cliff-block-rock",
        "name": "Cliff Block Rock",
        "category": "ground-roads",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "cliff_block_rock.glb",
        "rawDimensions": [
            1,
            1,
            1
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-cliff-block-stone",
        "name": "Cliff Block Stone",
        "category": "ground-roads",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "cliff_block_stone.glb",
        "rawDimensions": [
            1,
            1,
            1
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-cliff-cave-rock",
        "name": "Cliff Cave Rock",
        "category": "ground-roads",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "cliff_cave_rock.glb",
        "rawDimensions": [
            1,
            1,
            0.1685
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-cliff-cave-stone",
        "name": "Cliff Cave Stone",
        "category": "ground-roads",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "cliff_cave_stone.glb",
        "rawDimensions": [
            1,
            1,
            0.1685
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-cliff-cornerinnerlarge-rock",
        "name": "Cliff Corner Inner Large Rock",
        "category": "ground-roads",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "cliff_cornerInnerLarge_rock.glb",
        "rawDimensions": [
            1,
            1,
            1
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-cliff-cornerinnerlarge-stone",
        "name": "Cliff Corner Inner Large Stone",
        "category": "ground-roads",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "cliff_cornerInnerLarge_stone.glb",
        "rawDimensions": [
            1,
            1,
            1
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-cliff-cornerinnertop-rock",
        "name": "Cliff Corner Inner Top Rock",
        "category": "ground-roads",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "cliff_cornerInnerTop_rock.glb",
        "rawDimensions": [
            1,
            1,
            1
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-cliff-cornerinnertop-stone",
        "name": "Cliff Corner Inner Top Stone",
        "category": "ground-roads",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "cliff_cornerInnerTop_stone.glb",
        "rawDimensions": [
            1,
            1,
            1
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-cliff-cornerinner-rock",
        "name": "Cliff Corner Inner Rock",
        "category": "ground-roads",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "cliff_cornerInner_rock.glb",
        "rawDimensions": [
            1,
            1,
            1
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-cliff-cornerinner-stone",
        "name": "Cliff Corner Inner Stone",
        "category": "ground-roads",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "cliff_cornerInner_stone.glb",
        "rawDimensions": [
            1,
            1,
            1
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-cliff-cornerlarge-rock",
        "name": "Cliff Corner Large Rock",
        "category": "ground-roads",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "cliff_cornerLarge_rock.glb",
        "rawDimensions": [
            0.4185,
            1,
            0.4185
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-cliff-cornerlarge-stone",
        "name": "Cliff Corner Large Stone",
        "category": "ground-roads",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "cliff_cornerLarge_stone.glb",
        "rawDimensions": [
            0.4185,
            1,
            0.4185
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-cliff-cornertop-rock",
        "name": "Cliff Corner Top Rock",
        "category": "ground-roads",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "cliff_cornerTop_rock.glb",
        "rawDimensions": [
            0.2685,
            1,
            0.2685
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-cliff-cornertop-stone",
        "name": "Cliff Corner Top Stone",
        "category": "ground-roads",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "cliff_cornerTop_stone.glb",
        "rawDimensions": [
            0.2685,
            1,
            0.2685
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-cliff-corner-rock",
        "name": "Cliff Corner Rock",
        "category": "ground-roads",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "cliff_corner_rock.glb",
        "rawDimensions": [
            0.1685,
            1,
            0.1685
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-cliff-corner-stone",
        "name": "Cliff Corner Stone",
        "category": "ground-roads",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "cliff_corner_stone.glb",
        "rawDimensions": [
            0.1685,
            1,
            0.1685
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-cliff-diagonal-rock",
        "name": "Cliff Diagonal Rock",
        "category": "ground-roads",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "cliff_diagonal_rock.glb",
        "rawDimensions": [
            1.1685,
            1,
            1.1685
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-cliff-diagonal-stone",
        "name": "Cliff Diagonal Stone",
        "category": "ground-roads",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "cliff_diagonal_stone.glb",
        "rawDimensions": [
            1.1685,
            1,
            1.1685
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-cliff-halfcornerinner-rock",
        "name": "Cliff Half Corner Inner Rock",
        "category": "ground-roads",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "cliff_halfCornerInner_rock.glb",
        "rawDimensions": [
            1,
            0.5,
            1
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-cliff-halfcornerinner-stone",
        "name": "Cliff Half Corner Inner Stone",
        "category": "ground-roads",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "cliff_halfCornerInner_stone.glb",
        "rawDimensions": [
            1,
            0.5,
            1
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-cliff-halfcorner-rock",
        "name": "Cliff Half Corner Rock",
        "category": "ground-roads",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "cliff_halfCorner_rock.glb",
        "rawDimensions": [
            0.4185,
            0.5,
            0.4185
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-cliff-halfcorner-stone",
        "name": "Cliff Half Corner Stone",
        "category": "ground-roads",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "cliff_halfCorner_stone.glb",
        "rawDimensions": [
            0.4185,
            0.5,
            0.4185
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-cliff-half-rock",
        "name": "Cliff Half Rock",
        "category": "ground-roads",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "cliff_half_rock.glb",
        "rawDimensions": [
            1,
            0.5,
            0.4185
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-cliff-half-stone",
        "name": "Cliff Half Stone",
        "category": "ground-roads",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "cliff_half_stone.glb",
        "rawDimensions": [
            1,
            0.5,
            0.4185
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-cliff-large-rock",
        "name": "Cliff Large Rock",
        "category": "ground-roads",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "cliff_large_rock.glb",
        "rawDimensions": [
            1,
            1,
            0.4185
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-cliff-large-stone",
        "name": "Cliff Large Stone",
        "category": "ground-roads",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "cliff_large_stone.glb",
        "rawDimensions": [
            1,
            1,
            0.4185
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-cliff-rock",
        "name": "Cliff Rock",
        "category": "ground-roads",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "cliff_rock.glb",
        "rawDimensions": [
            1,
            1,
            0.1685
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-cliff-stepscornerinner-rock",
        "name": "Cliff Steps Corner Inner Rock",
        "category": "ground-roads",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "cliff_stepsCornerInner_rock.glb",
        "rawDimensions": [
            1,
            1,
            1
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-cliff-stepscornerinner-stone",
        "name": "Cliff Steps Corner Inner Stone",
        "category": "ground-roads",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "cliff_stepsCornerInner_stone.glb",
        "rawDimensions": [
            1,
            1,
            1
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-cliff-stepscorner-rock",
        "name": "Cliff Steps Corner Rock",
        "category": "ground-roads",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "cliff_stepsCorner_rock.glb",
        "rawDimensions": [
            1.05,
            1,
            1.05
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-cliff-stepscorner-stone",
        "name": "Cliff Steps Corner Stone",
        "category": "ground-roads",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "cliff_stepsCorner_stone.glb",
        "rawDimensions": [
            1.05,
            1,
            1.05
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-cliff-steps-rock",
        "name": "Cliff Steps Rock",
        "category": "ground-roads",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "cliff_steps_rock.glb",
        "rawDimensions": [
            1,
            1,
            1.05
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-cliff-steps-stone",
        "name": "Cliff Steps Stone",
        "category": "ground-roads",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "cliff_steps_stone.glb",
        "rawDimensions": [
            1,
            1,
            1.05
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-cliff-stone",
        "name": "Cliff Stone",
        "category": "ground-roads",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "cliff_stone.glb",
        "rawDimensions": [
            1,
            1,
            0.1685
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-cliff-topdiagonal-rock",
        "name": "Cliff Top Diagonal Rock",
        "category": "ground-roads",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "cliff_topDiagonal_rock.glb",
        "rawDimensions": [
            1.2685,
            1,
            1.2685
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-cliff-topdiagonal-stone",
        "name": "Cliff Top Diagonal Stone",
        "category": "ground-roads",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "cliff_topDiagonal_stone.glb",
        "rawDimensions": [
            1.2685,
            1,
            1.2685
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-cliff-top-rock",
        "name": "Cliff Top Rock",
        "category": "ground-roads",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "cliff_top_rock.glb",
        "rawDimensions": [
            1,
            1,
            0.2685
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-cliff-top-stone",
        "name": "Cliff Top Stone",
        "category": "ground-roads",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "cliff_top_stone.glb",
        "rawDimensions": [
            1,
            1,
            0.2685
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-cliff-waterfalltop-rock",
        "name": "Cliff Waterfall Top Rock",
        "category": "ground-roads",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "cliff_waterfallTop_rock.glb",
        "rawDimensions": [
            1,
            1,
            0.2685
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-cliff-waterfalltop-stone",
        "name": "Cliff Waterfall Top Stone",
        "category": "ground-roads",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "cliff_waterfallTop_stone.glb",
        "rawDimensions": [
            1,
            1,
            0.2685
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-cliff-waterfall-rock",
        "name": "Cliff Waterfall Rock",
        "category": "ground-roads",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "cliff_waterfall_rock.glb",
        "rawDimensions": [
            1,
            1,
            0.1685
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-cliff-waterfall-stone",
        "name": "Cliff Waterfall Stone",
        "category": "ground-roads",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "cliff_waterfall_stone.glb",
        "rawDimensions": [
            1,
            1,
            0.1685
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-crop-carrot",
        "name": "Crop Carrot",
        "category": "nature",
        "subcategory": "Vegetation",
        "sourcePack": "Nature Kit",
        "sourceFilename": "crop_carrot.glb",
        "rawDimensions": [
            0.3431,
            0.6194,
            0.3431
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-crop-melon",
        "name": "Crop Melon",
        "category": "nature",
        "subcategory": "Vegetation",
        "sourcePack": "Nature Kit",
        "sourceFilename": "crop_melon.glb",
        "rawDimensions": [
            0.4176,
            0.348,
            0.3617
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-crop-pumpkin",
        "name": "Crop Pumpkin",
        "category": "nature",
        "subcategory": "Vegetation",
        "sourcePack": "Nature Kit",
        "sourceFilename": "crop_pumpkin.glb",
        "rawDimensions": [
            0.4413,
            0.3338,
            0.4519
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-crop-turnip",
        "name": "Crop Turnip",
        "category": "nature",
        "subcategory": "Vegetation",
        "sourcePack": "Nature Kit",
        "sourceFilename": "crop_turnip.glb",
        "rawDimensions": [
            0.3431,
            0.6607,
            0.3431
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-crops-bamboostagea",
        "name": "Crops Bamboo Stage A",
        "category": "nature",
        "subcategory": "Vegetation",
        "sourcePack": "Nature Kit",
        "sourceFilename": "crops_bambooStageA.glb",
        "rawDimensions": [
            0.3401,
            0.549,
            0.308
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-crops-bamboostageb",
        "name": "Crops Bamboo Stage B",
        "category": "nature",
        "subcategory": "Vegetation",
        "sourcePack": "Nature Kit",
        "sourceFilename": "crops_bambooStageB.glb",
        "rawDimensions": [
            0.3401,
            0.89,
            0.308
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-crops-cornstagea",
        "name": "Crops Corn Stage A",
        "category": "nature",
        "subcategory": "Vegetation",
        "sourcePack": "Nature Kit",
        "sourceFilename": "crops_cornStageA.glb",
        "rawDimensions": [
            0.3042,
            0.5,
            0.3042
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-crops-cornstageb",
        "name": "Crops Corn Stage B",
        "category": "nature",
        "subcategory": "Vegetation",
        "sourcePack": "Nature Kit",
        "sourceFilename": "crops_cornStageB.glb",
        "rawDimensions": [
            0.3042,
            1,
            0.3042
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-crops-cornstagec",
        "name": "Crops Corn Stage C",
        "category": "nature",
        "subcategory": "Vegetation",
        "sourcePack": "Nature Kit",
        "sourceFilename": "crops_cornStageC.glb",
        "rawDimensions": [
            0.3042,
            1.25,
            0.3042
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-crops-cornstaged",
        "name": "Crops Corn Stage D",
        "category": "nature",
        "subcategory": "Vegetation",
        "sourcePack": "Nature Kit",
        "sourceFilename": "crops_cornStageD.glb",
        "rawDimensions": [
            0.4416,
            1.25,
            0.4416
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-crops-dirtdoublerow",
        "name": "Crops Dirt Double Row",
        "category": "nature",
        "subcategory": "Vegetation",
        "sourcePack": "Nature Kit",
        "sourceFilename": "crops_dirtDoubleRow.glb",
        "rawDimensions": [
            1,
            0.05,
            0.938
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-crops-dirtdoublerowcorner",
        "name": "Crops Dirt Double Row Corner",
        "category": "nature",
        "subcategory": "Vegetation",
        "sourcePack": "Nature Kit",
        "sourceFilename": "crops_dirtDoubleRowCorner.glb",
        "rawDimensions": [
            0.938,
            0.05,
            0.938
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-crops-dirtdoublerowend",
        "name": "Crops Dirt Double Row End",
        "category": "nature",
        "subcategory": "Vegetation",
        "sourcePack": "Nature Kit",
        "sourceFilename": "crops_dirtDoubleRowEnd.glb",
        "rawDimensions": [
            0.6,
            0.05,
            0.938
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-crops-dirtrow",
        "name": "Crops Dirt Row",
        "category": "nature",
        "subcategory": "Vegetation",
        "sourcePack": "Nature Kit",
        "sourceFilename": "crops_dirtRow.glb",
        "rawDimensions": [
            1,
            0.05,
            0.62
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-crops-dirtrowcorner",
        "name": "Crops Dirt Row Corner",
        "category": "nature",
        "subcategory": "Vegetation",
        "sourcePack": "Nature Kit",
        "sourceFilename": "crops_dirtRowCorner.glb",
        "rawDimensions": [
            0.779,
            0.05,
            0.779
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-crops-dirtrowend",
        "name": "Crops Dirt Row End",
        "category": "nature",
        "subcategory": "Vegetation",
        "sourcePack": "Nature Kit",
        "sourceFilename": "crops_dirtRowEnd.glb",
        "rawDimensions": [
            0.6,
            0.05,
            0.62
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-crops-dirtsingle",
        "name": "Crops Dirt Single",
        "category": "nature",
        "subcategory": "Vegetation",
        "sourcePack": "Nature Kit",
        "sourceFilename": "crops_dirtSingle.glb",
        "rawDimensions": [
            0.4,
            0.1,
            0.3464
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-crops-leafsstagea",
        "name": "Crops Leafs Stage A",
        "category": "nature",
        "subcategory": "Vegetation",
        "sourcePack": "Nature Kit",
        "sourceFilename": "crops_leafsStageA.glb",
        "rawDimensions": [
            0.3894,
            0.4271,
            0.3894
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-crops-leafsstageb",
        "name": "Crops Leafs Stage B",
        "category": "nature",
        "subcategory": "Vegetation",
        "sourcePack": "Nature Kit",
        "sourceFilename": "crops_leafsStageB.glb",
        "rawDimensions": [
            0.3894,
            0.6771,
            0.3894
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-crops-wheatstagea",
        "name": "Crops Wheat Stage A",
        "category": "nature",
        "subcategory": "Vegetation",
        "sourcePack": "Nature Kit",
        "sourceFilename": "crops_wheatStageA.glb",
        "rawDimensions": [
            0.5396,
            0.3349,
            0.4467
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-crops-wheatstageb",
        "name": "Crops Wheat Stage B",
        "category": "nature",
        "subcategory": "Vegetation",
        "sourcePack": "Nature Kit",
        "sourceFilename": "crops_wheatStageB.glb",
        "rawDimensions": [
            0.5396,
            0.5349,
            0.4467
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-fence-bend",
        "name": "Fence Bend",
        "category": "obstacles",
        "subcategory": "Nature Objects",
        "sourcePack": "Nature Kit",
        "sourceFilename": "fence_bend.glb",
        "rawDimensions": [
            1,
            0.345,
            1
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-fence-bendcenter",
        "name": "Fence Bend Center",
        "category": "obstacles",
        "subcategory": "Nature Objects",
        "sourcePack": "Nature Kit",
        "sourceFilename": "fence_bendCenter.glb",
        "rawDimensions": [
            1,
            0.345,
            1
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-fence-corner",
        "name": "Fence Corner",
        "category": "obstacles",
        "subcategory": "Nature Objects",
        "sourcePack": "Nature Kit",
        "sourceFilename": "fence_corner.glb",
        "rawDimensions": [
            1,
            0.345,
            1
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-fence-gate",
        "name": "Fence Gate",
        "category": "obstacles",
        "subcategory": "Nature Objects",
        "sourcePack": "Nature Kit",
        "sourceFilename": "fence_gate.glb",
        "rawDimensions": [
            1,
            0.345,
            0.07
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-fence-planks",
        "name": "Fence Planks",
        "category": "obstacles",
        "subcategory": "Nature Objects",
        "sourcePack": "Nature Kit",
        "sourceFilename": "fence_planks.glb",
        "rawDimensions": [
            1,
            0.345,
            0.0959
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-fence-planksdouble",
        "name": "Fence Planks Double",
        "category": "obstacles",
        "subcategory": "Nature Objects",
        "sourcePack": "Nature Kit",
        "sourceFilename": "fence_planksDouble.glb",
        "rawDimensions": [
            1,
            0.345,
            0.0599
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-fence-simple",
        "name": "Fence Simple",
        "category": "obstacles",
        "subcategory": "Nature Objects",
        "sourcePack": "Nature Kit",
        "sourceFilename": "fence_simple.glb",
        "rawDimensions": [
            1,
            0.345,
            0.07
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-fence-simplecenter",
        "name": "Fence Simple Center",
        "category": "obstacles",
        "subcategory": "Nature Objects",
        "sourcePack": "Nature Kit",
        "sourceFilename": "fence_simpleCenter.glb",
        "rawDimensions": [
            1,
            0.345,
            0.07
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-fence-simplediagonal",
        "name": "Fence Simple Diagonal",
        "category": "obstacles",
        "subcategory": "Nature Objects",
        "sourcePack": "Nature Kit",
        "sourceFilename": "fence_simpleDiagonal.glb",
        "rawDimensions": [
            1,
            0.345,
            1
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-fence-simplediagonalcenter",
        "name": "Fence Simple Diagonal Center",
        "category": "obstacles",
        "subcategory": "Nature Objects",
        "sourcePack": "Nature Kit",
        "sourceFilename": "fence_simpleDiagonalCenter.glb",
        "rawDimensions": [
            1,
            0.345,
            1
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-fence-simplehigh",
        "name": "Fence Simple High",
        "category": "obstacles",
        "subcategory": "Nature Objects",
        "sourcePack": "Nature Kit",
        "sourceFilename": "fence_simpleHigh.glb",
        "rawDimensions": [
            1.0412,
            0.345,
            0.1112
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-fence-simplelow",
        "name": "Fence Simple Low",
        "category": "obstacles",
        "subcategory": "Nature Objects",
        "sourcePack": "Nature Kit",
        "sourceFilename": "fence_simpleLow.glb",
        "rawDimensions": [
            1.0412,
            0.195,
            0.1112
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-flower-purplea",
        "name": "Flower Purple A",
        "category": "nature",
        "subcategory": "Vegetation",
        "sourcePack": "Nature Kit",
        "sourceFilename": "flower_purpleA.glb",
        "rawDimensions": [
            0.1591,
            0.2425,
            0.1811
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-flower-purpleb",
        "name": "Flower Purple B",
        "category": "nature",
        "subcategory": "Vegetation",
        "sourcePack": "Nature Kit",
        "sourceFilename": "flower_purpleB.glb",
        "rawDimensions": [
            0.2073,
            0.2085,
            0.2392
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-flower-purplec",
        "name": "Flower Purple C",
        "category": "nature",
        "subcategory": "Vegetation",
        "sourcePack": "Nature Kit",
        "sourceFilename": "flower_purpleC.glb",
        "rawDimensions": [
            0.1806,
            0.1825,
            0.1811
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-flower-reda",
        "name": "Flower Red A",
        "category": "nature",
        "subcategory": "Vegetation",
        "sourcePack": "Nature Kit",
        "sourceFilename": "flower_redA.glb",
        "rawDimensions": [
            0.1591,
            0.2925,
            0.1811
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-flower-redb",
        "name": "Flower Red B",
        "category": "nature",
        "subcategory": "Vegetation",
        "sourcePack": "Nature Kit",
        "sourceFilename": "flower_redB.glb",
        "rawDimensions": [
            0.2073,
            0.2585,
            0.2392
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-flower-redc",
        "name": "Flower Red C",
        "category": "nature",
        "subcategory": "Vegetation",
        "sourcePack": "Nature Kit",
        "sourceFilename": "flower_redC.glb",
        "rawDimensions": [
            0.1806,
            0.2325,
            0.1811
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-flower-yellowa",
        "name": "Flower Yellow A",
        "category": "nature",
        "subcategory": "Vegetation",
        "sourcePack": "Nature Kit",
        "sourceFilename": "flower_yellowA.glb",
        "rawDimensions": [
            0.1591,
            0.1925,
            0.1811
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-flower-yellowb",
        "name": "Flower Yellow B",
        "category": "nature",
        "subcategory": "Vegetation",
        "sourcePack": "Nature Kit",
        "sourceFilename": "flower_yellowB.glb",
        "rawDimensions": [
            0.2073,
            0.1585,
            0.2392
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-flower-yellowc",
        "name": "Flower Yellow C",
        "category": "nature",
        "subcategory": "Vegetation",
        "sourcePack": "Nature Kit",
        "sourceFilename": "flower_yellowC.glb",
        "rawDimensions": [
            0.1806,
            0.1325,
            0.1811
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-grass",
        "name": "Grass",
        "category": "nature",
        "subcategory": "Vegetation",
        "sourcePack": "Nature Kit",
        "sourceFilename": "grass.glb",
        "rawDimensions": [
            0.3811,
            0.254,
            0.3922
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-grass-large",
        "name": "Grass Large",
        "category": "nature",
        "subcategory": "Vegetation",
        "sourcePack": "Nature Kit",
        "sourceFilename": "grass_large.glb",
        "rawDimensions": [
            0.409,
            0.254,
            0.4079
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-grass-leafs",
        "name": "Grass Leafs",
        "category": "nature",
        "subcategory": "Vegetation",
        "sourcePack": "Nature Kit",
        "sourceFilename": "grass_leafs.glb",
        "rawDimensions": [
            0.2345,
            0.1425,
            0.2573
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-grass-leafslarge",
        "name": "Grass Leafs Large",
        "category": "nature",
        "subcategory": "Vegetation",
        "sourcePack": "Nature Kit",
        "sourceFilename": "grass_leafsLarge.glb",
        "rawDimensions": [
            0.4759,
            0.1425,
            0.4873
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-ground-grass",
        "name": "Ground Grass",
        "category": "nature",
        "subcategory": "Vegetation",
        "sourcePack": "Nature Kit",
        "sourceFilename": "ground_grass.glb",
        "rawDimensions": [
            1,
            0,
            1
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-ground-pathbend",
        "name": "Ground Path Bend",
        "category": "ground-roads",
        "subcategory": "Ground and Paths",
        "sourcePack": "Nature Kit",
        "sourceFilename": "ground_pathBend.glb",
        "rawDimensions": [
            1,
            0.05,
            1
        ],
        "rawMinY": -0.1
    },
    {
        "id": "kenney-nature-kit-ground-pathbendbank",
        "name": "Ground Path Bend Bank",
        "category": "ground-roads",
        "subcategory": "Ground and Paths",
        "sourcePack": "Nature Kit",
        "sourceFilename": "ground_pathBendBank.glb",
        "rawDimensions": [
            1,
            0.05,
            1
        ],
        "rawMinY": -0.1
    },
    {
        "id": "kenney-nature-kit-ground-pathcorner",
        "name": "Ground Path Corner",
        "category": "ground-roads",
        "subcategory": "Ground and Paths",
        "sourcePack": "Nature Kit",
        "sourceFilename": "ground_pathCorner.glb",
        "rawDimensions": [
            1,
            0.05,
            1
        ],
        "rawMinY": -0.1
    },
    {
        "id": "kenney-nature-kit-ground-pathcornersmall",
        "name": "Ground Path Corner Small",
        "category": "ground-roads",
        "subcategory": "Ground and Paths",
        "sourcePack": "Nature Kit",
        "sourceFilename": "ground_pathCornerSmall.glb",
        "rawDimensions": [
            1,
            0.05,
            1
        ],
        "rawMinY": -0.1
    },
    {
        "id": "kenney-nature-kit-ground-pathcross",
        "name": "Ground Path Cross",
        "category": "ground-roads",
        "subcategory": "Ground and Paths",
        "sourcePack": "Nature Kit",
        "sourceFilename": "ground_pathCross.glb",
        "rawDimensions": [
            1,
            0.05,
            1
        ],
        "rawMinY": -0.1
    },
    {
        "id": "kenney-nature-kit-ground-pathend",
        "name": "Ground Path End",
        "category": "ground-roads",
        "subcategory": "Ground and Paths",
        "sourcePack": "Nature Kit",
        "sourceFilename": "ground_pathEnd.glb",
        "rawDimensions": [
            1,
            0.05,
            1
        ],
        "rawMinY": -0.1
    },
    {
        "id": "kenney-nature-kit-ground-pathendclosed",
        "name": "Ground Path End Closed",
        "category": "ground-roads",
        "subcategory": "Ground and Paths",
        "sourcePack": "Nature Kit",
        "sourceFilename": "ground_pathEndClosed.glb",
        "rawDimensions": [
            1,
            0.05,
            1
        ],
        "rawMinY": -0.1
    },
    {
        "id": "kenney-nature-kit-ground-pathopen",
        "name": "Ground Path Open",
        "category": "ground-roads",
        "subcategory": "Ground and Paths",
        "sourcePack": "Nature Kit",
        "sourceFilename": "ground_pathOpen.glb",
        "rawDimensions": [
            1,
            0,
            1
        ],
        "rawMinY": -0.1
    },
    {
        "id": "kenney-nature-kit-ground-pathrocks",
        "name": "Ground Path Rocks",
        "category": "ground-roads",
        "subcategory": "Ground and Paths",
        "sourcePack": "Nature Kit",
        "sourceFilename": "ground_pathRocks.glb",
        "rawDimensions": [
            1,
            0.05,
            1
        ],
        "rawMinY": -0.1
    },
    {
        "id": "kenney-nature-kit-ground-pathside",
        "name": "Ground Path Side",
        "category": "ground-roads",
        "subcategory": "Ground and Paths",
        "sourcePack": "Nature Kit",
        "sourceFilename": "ground_pathSide.glb",
        "rawDimensions": [
            1,
            0.05,
            1
        ],
        "rawMinY": -0.1
    },
    {
        "id": "kenney-nature-kit-ground-pathsideopen",
        "name": "Ground Path Side Open",
        "category": "ground-roads",
        "subcategory": "Ground and Paths",
        "sourcePack": "Nature Kit",
        "sourceFilename": "ground_pathSideOpen.glb",
        "rawDimensions": [
            1,
            0.05,
            1
        ],
        "rawMinY": -0.1
    },
    {
        "id": "kenney-nature-kit-ground-pathsplit",
        "name": "Ground Path Split",
        "category": "ground-roads",
        "subcategory": "Ground and Paths",
        "sourcePack": "Nature Kit",
        "sourceFilename": "ground_pathSplit.glb",
        "rawDimensions": [
            1,
            0.05,
            1
        ],
        "rawMinY": -0.1
    },
    {
        "id": "kenney-nature-kit-ground-pathtile",
        "name": "Ground Path Tile",
        "category": "ground-roads",
        "subcategory": "Ground and Paths",
        "sourcePack": "Nature Kit",
        "sourceFilename": "ground_pathTile.glb",
        "rawDimensions": [
            1,
            0.05,
            1
        ],
        "rawMinY": -0.1
    },
    {
        "id": "kenney-nature-kit-ground-riverbend",
        "name": "Ground River Bend",
        "category": "ground-roads",
        "subcategory": "Ground and Paths",
        "sourcePack": "Nature Kit",
        "sourceFilename": "ground_riverBend.glb",
        "rawDimensions": [
            1,
            0.05,
            1
        ],
        "rawMinY": -0.1
    },
    {
        "id": "kenney-nature-kit-ground-riverbendbank",
        "name": "Ground River Bend Bank",
        "category": "ground-roads",
        "subcategory": "Ground and Paths",
        "sourcePack": "Nature Kit",
        "sourceFilename": "ground_riverBendBank.glb",
        "rawDimensions": [
            1,
            0.05,
            1
        ],
        "rawMinY": -0.1
    },
    {
        "id": "kenney-nature-kit-ground-rivercorner",
        "name": "Ground River Corner",
        "category": "ground-roads",
        "subcategory": "Ground and Paths",
        "sourcePack": "Nature Kit",
        "sourceFilename": "ground_riverCorner.glb",
        "rawDimensions": [
            1,
            0.05,
            1
        ],
        "rawMinY": -0.1
    },
    {
        "id": "kenney-nature-kit-ground-rivercornersmall",
        "name": "Ground River Corner Small",
        "category": "ground-roads",
        "subcategory": "Ground and Paths",
        "sourcePack": "Nature Kit",
        "sourceFilename": "ground_riverCornerSmall.glb",
        "rawDimensions": [
            1,
            0.05,
            1
        ],
        "rawMinY": -0.1
    },
    {
        "id": "kenney-nature-kit-ground-rivercross",
        "name": "Ground River Cross",
        "category": "ground-roads",
        "subcategory": "Ground and Paths",
        "sourcePack": "Nature Kit",
        "sourceFilename": "ground_riverCross.glb",
        "rawDimensions": [
            1,
            0.05,
            1
        ],
        "rawMinY": -0.1
    },
    {
        "id": "kenney-nature-kit-ground-riverend",
        "name": "Ground River End",
        "category": "ground-roads",
        "subcategory": "Ground and Paths",
        "sourcePack": "Nature Kit",
        "sourceFilename": "ground_riverEnd.glb",
        "rawDimensions": [
            1,
            0.05,
            1
        ],
        "rawMinY": -0.1
    },
    {
        "id": "kenney-nature-kit-ground-riverendclosed",
        "name": "Ground River End Closed",
        "category": "ground-roads",
        "subcategory": "Ground and Paths",
        "sourcePack": "Nature Kit",
        "sourceFilename": "ground_riverEndClosed.glb",
        "rawDimensions": [
            1,
            0.05,
            1
        ],
        "rawMinY": -0.1
    },
    {
        "id": "kenney-nature-kit-ground-riveropen",
        "name": "Ground River Open",
        "category": "ground-roads",
        "subcategory": "Ground and Paths",
        "sourcePack": "Nature Kit",
        "sourceFilename": "ground_riverOpen.glb",
        "rawDimensions": [
            1,
            0,
            1
        ],
        "rawMinY": -0.1
    },
    {
        "id": "kenney-nature-kit-ground-riverrocks",
        "name": "Ground River Rocks",
        "category": "ground-roads",
        "subcategory": "Ground and Paths",
        "sourcePack": "Nature Kit",
        "sourceFilename": "ground_riverRocks.glb",
        "rawDimensions": [
            1,
            0.05,
            1
        ],
        "rawMinY": -0.1
    },
    {
        "id": "kenney-nature-kit-ground-riverside",
        "name": "Ground River Side",
        "category": "ground-roads",
        "subcategory": "Ground and Paths",
        "sourcePack": "Nature Kit",
        "sourceFilename": "ground_riverSide.glb",
        "rawDimensions": [
            1,
            0.05,
            1
        ],
        "rawMinY": -0.1
    },
    {
        "id": "kenney-nature-kit-ground-riversideopen",
        "name": "Ground River Side Open",
        "category": "ground-roads",
        "subcategory": "Ground and Paths",
        "sourcePack": "Nature Kit",
        "sourceFilename": "ground_riverSideOpen.glb",
        "rawDimensions": [
            1,
            0.05,
            1
        ],
        "rawMinY": -0.1
    },
    {
        "id": "kenney-nature-kit-ground-riversplit",
        "name": "Ground River Split",
        "category": "ground-roads",
        "subcategory": "Ground and Paths",
        "sourcePack": "Nature Kit",
        "sourceFilename": "ground_riverSplit.glb",
        "rawDimensions": [
            1,
            0.05,
            1
        ],
        "rawMinY": -0.1
    },
    {
        "id": "kenney-nature-kit-ground-riverstraight",
        "name": "Ground River Straight",
        "category": "ground-roads",
        "subcategory": "Ground and Paths",
        "sourcePack": "Nature Kit",
        "sourceFilename": "ground_riverStraight.glb",
        "rawDimensions": [
            1,
            0.05,
            1
        ],
        "rawMinY": -0.1
    },
    {
        "id": "kenney-nature-kit-ground-rivertile",
        "name": "Ground River Tile",
        "category": "ground-roads",
        "subcategory": "Ground and Paths",
        "sourcePack": "Nature Kit",
        "sourceFilename": "ground_riverTile.glb",
        "rawDimensions": [
            1,
            0.05,
            1
        ],
        "rawMinY": -0.1
    },
    {
        "id": "kenney-nature-kit-hanging-moss",
        "name": "Hanging Moss",
        "category": "obstacles",
        "subcategory": "Nature Objects",
        "sourcePack": "Nature Kit",
        "sourceFilename": "hanging_moss.glb",
        "rawDimensions": [
            0.1598,
            0.4785,
            0.035
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-lily-large",
        "name": "Lily Large",
        "category": "obstacles",
        "subcategory": "Nature Objects",
        "sourcePack": "Nature Kit",
        "sourceFilename": "lily_large.glb",
        "rawDimensions": [
            0.2719,
            0.098,
            0.3139
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-lily-small",
        "name": "Lily Small",
        "category": "obstacles",
        "subcategory": "Nature Objects",
        "sourcePack": "Nature Kit",
        "sourceFilename": "lily_small.glb",
        "rawDimensions": [
            0.1888,
            0.04,
            0.218
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-log",
        "name": "Log",
        "category": "obstacles",
        "subcategory": "Nature Objects",
        "sourcePack": "Nature Kit",
        "sourceFilename": "log.glb",
        "rawDimensions": [
            0.234,
            0.1732,
            0.71
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-log-large",
        "name": "Log Large",
        "category": "obstacles",
        "subcategory": "Nature Objects",
        "sourcePack": "Nature Kit",
        "sourceFilename": "log_large.glb",
        "rawDimensions": [
            1,
            0.4167,
            0.5493
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-log-stack",
        "name": "Log Stack",
        "category": "obstacles",
        "subcategory": "Nature Objects",
        "sourcePack": "Nature Kit",
        "sourceFilename": "log_stack.glb",
        "rawDimensions": [
            0.4247,
            0.3464,
            0.71
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-log-stacklarge",
        "name": "Log Stack Large",
        "category": "obstacles",
        "subcategory": "Nature Objects",
        "sourcePack": "Nature Kit",
        "sourceFilename": "log_stackLarge.glb",
        "rawDimensions": [
            0.634,
            0.3464,
            0.71
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-mushroom-red",
        "name": "Mushroom Red",
        "category": "nature",
        "subcategory": "Vegetation",
        "sourcePack": "Nature Kit",
        "sourceFilename": "mushroom_red.glb",
        "rawDimensions": [
            0.174,
            0.2028,
            0.2009
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-mushroom-redgroup",
        "name": "Mushroom Red Group",
        "category": "nature",
        "subcategory": "Vegetation",
        "sourcePack": "Nature Kit",
        "sourceFilename": "mushroom_redGroup.glb",
        "rawDimensions": [
            0.2696,
            0.2505,
            0.2542
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-mushroom-redtall",
        "name": "Mushroom Red Tall",
        "category": "nature",
        "subcategory": "Vegetation",
        "sourcePack": "Nature Kit",
        "sourceFilename": "mushroom_redTall.glb",
        "rawDimensions": [
            0.1235,
            0.2505,
            0.1426
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-mushroom-tan",
        "name": "Mushroom Tan",
        "category": "nature",
        "subcategory": "Vegetation",
        "sourcePack": "Nature Kit",
        "sourceFilename": "mushroom_tan.glb",
        "rawDimensions": [
            0.1914,
            0.1539,
            0.221
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-mushroom-tangroup",
        "name": "Mushroom Tan Group",
        "category": "nature",
        "subcategory": "Vegetation",
        "sourcePack": "Nature Kit",
        "sourceFilename": "mushroom_tanGroup.glb",
        "rawDimensions": [
            0.2696,
            0.2505,
            0.2542
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-mushroom-tantall",
        "name": "Mushroom Tan Tall",
        "category": "nature",
        "subcategory": "Vegetation",
        "sourcePack": "Nature Kit",
        "sourceFilename": "mushroom_tanTall.glb",
        "rawDimensions": [
            0.1235,
            0.2505,
            0.1426
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-path-stone",
        "name": "Path Stone",
        "category": "ground-roads",
        "subcategory": "Ground and Paths",
        "sourcePack": "Nature Kit",
        "sourceFilename": "path_stone.glb",
        "rawDimensions": [
            1,
            0.05,
            0.5766
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-path-stonecircle",
        "name": "Path Stone Circle",
        "category": "ground-roads",
        "subcategory": "Ground and Paths",
        "sourcePack": "Nature Kit",
        "sourceFilename": "path_stoneCircle.glb",
        "rawDimensions": [
            0.9324,
            0.05,
            0.8766
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-path-stonecorner",
        "name": "Path Stone Corner",
        "category": "ground-roads",
        "subcategory": "Ground and Paths",
        "sourcePack": "Nature Kit",
        "sourceFilename": "path_stoneCorner.glb",
        "rawDimensions": [
            0.7383,
            0.05,
            0.7784
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-path-stoneend",
        "name": "Path Stone End",
        "category": "ground-roads",
        "subcategory": "Ground and Paths",
        "sourcePack": "Nature Kit",
        "sourceFilename": "path_stoneEnd.glb",
        "rawDimensions": [
            0.6182,
            0.05,
            0.571
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-path-wood",
        "name": "Path Wood",
        "category": "ground-roads",
        "subcategory": "Ground and Paths",
        "sourcePack": "Nature Kit",
        "sourceFilename": "path_wood.glb",
        "rawDimensions": [
            1,
            0.05,
            0.5144
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-path-woodcorner",
        "name": "Path Wood Corner",
        "category": "ground-roads",
        "subcategory": "Ground and Paths",
        "sourcePack": "Nature Kit",
        "sourceFilename": "path_woodCorner.glb",
        "rawDimensions": [
            0.75,
            0.05,
            0.75
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-path-woodend",
        "name": "Path Wood End",
        "category": "ground-roads",
        "subcategory": "Ground and Paths",
        "sourcePack": "Nature Kit",
        "sourceFilename": "path_woodEnd.glb",
        "rawDimensions": [
            0.6148,
            0.05,
            0.5144
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-plant-bushdetailed",
        "name": "Plant Bush Detailed",
        "category": "nature",
        "subcategory": "Vegetation",
        "sourcePack": "Nature Kit",
        "sourceFilename": "plant_bushDetailed.glb",
        "rawDimensions": [
            0.6025,
            0.3604,
            0.6025
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-plant-bushlarge",
        "name": "Plant Bush Large",
        "category": "nature",
        "subcategory": "Vegetation",
        "sourcePack": "Nature Kit",
        "sourceFilename": "plant_bushLarge.glb",
        "rawDimensions": [
            0.3743,
            0.2429,
            0.3357
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-plant-bushlargetriangle",
        "name": "Plant Bush Large Triangle",
        "category": "nature",
        "subcategory": "Vegetation",
        "sourcePack": "Nature Kit",
        "sourceFilename": "plant_bushLargeTriangle.glb",
        "rawDimensions": [
            0.4077,
            0.1693,
            0.4708
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-plant-bushsmall",
        "name": "Plant Bush Small",
        "category": "nature",
        "subcategory": "Vegetation",
        "sourcePack": "Nature Kit",
        "sourceFilename": "plant_bushSmall.glb",
        "rawDimensions": [
            0.383,
            0.2073,
            0.3363
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-plant-bushtriangle",
        "name": "Plant Bush Triangle",
        "category": "nature",
        "subcategory": "Vegetation",
        "sourcePack": "Nature Kit",
        "sourceFilename": "plant_bushTriangle.glb",
        "rawDimensions": [
            0.3644,
            0.2955,
            0.4136
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-plant-flatshort",
        "name": "Plant Flat Short",
        "category": "nature",
        "subcategory": "Vegetation",
        "sourcePack": "Nature Kit",
        "sourceFilename": "plant_flatShort.glb",
        "rawDimensions": [
            0.2776,
            0.2351,
            0.2776
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-plant-flattall",
        "name": "Plant Flat Tall",
        "category": "nature",
        "subcategory": "Vegetation",
        "sourcePack": "Nature Kit",
        "sourceFilename": "plant_flatTall.glb",
        "rawDimensions": [
            0.2717,
            0.2843,
            0.2717
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-platform-beach",
        "name": "Platform Beach",
        "category": "ground-roads",
        "subcategory": "Ground and Paths",
        "sourcePack": "Nature Kit",
        "sourceFilename": "platform_beach.glb",
        "rawDimensions": [
            0.8932,
            0.0825,
            0.7239
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-platform-grass",
        "name": "Platform Grass",
        "category": "nature",
        "subcategory": "Vegetation",
        "sourcePack": "Nature Kit",
        "sourceFilename": "platform_grass.glb",
        "rawDimensions": [
            0.8932,
            0.0825,
            0.7239
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-platform-stone",
        "name": "Platform Stone",
        "category": "ground-roads",
        "subcategory": "Ground and Paths",
        "sourcePack": "Nature Kit",
        "sourceFilename": "platform_stone.glb",
        "rawDimensions": [
            0.8932,
            0.0825,
            0.7239
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-pot-large",
        "name": "Pot Large",
        "category": "obstacles",
        "subcategory": "Nature Objects",
        "sourcePack": "Nature Kit",
        "sourceFilename": "pot_large.glb",
        "rawDimensions": [
            0.5636,
            0.2,
            0.4881
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-pot-small",
        "name": "Pot Small",
        "category": "obstacles",
        "subcategory": "Nature Objects",
        "sourcePack": "Nature Kit",
        "sourceFilename": "pot_small.glb",
        "rawDimensions": [
            0.3234,
            0.268,
            0.2801
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-rock-largeb",
        "name": "Rock Large B",
        "category": "obstacles",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "rock_largeB.glb",
        "rawDimensions": [
            0.7667,
            0.4303,
            1.0155
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-rock-largec",
        "name": "Rock Large C",
        "category": "obstacles",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "rock_largeC.glb",
        "rawDimensions": [
            1.0644,
            0.3211,
            1.0157
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-rock-larged",
        "name": "Rock Large D",
        "category": "obstacles",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "rock_largeD.glb",
        "rawDimensions": [
            1.0688,
            0.5683,
            1.0303
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-rock-largee",
        "name": "Rock Large E",
        "category": "obstacles",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "rock_largeE.glb",
        "rawDimensions": [
            1.0955,
            0.2922,
            0.9199
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-rock-largef",
        "name": "Rock Large F",
        "category": "obstacles",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "rock_largeF.glb",
        "rawDimensions": [
            1.0955,
            0.479,
            0.899
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-rock-smalla",
        "name": "Rock Small A",
        "category": "obstacles",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "rock_smallA.glb",
        "rawDimensions": [
            0.3608,
            0.1912,
            0.3608
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-rock-smallb",
        "name": "Rock Small B",
        "category": "obstacles",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "rock_smallB.glb",
        "rawDimensions": [
            0.3608,
            0.1768,
            0.3608
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-rock-smallc",
        "name": "Rock Small C",
        "category": "obstacles",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "rock_smallC.glb",
        "rawDimensions": [
            0.3608,
            0.1227,
            0.3608
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-rock-smalld",
        "name": "Rock Small D",
        "category": "obstacles",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "rock_smallD.glb",
        "rawDimensions": [
            0.4257,
            0.2309,
            0.3687
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-rock-smalle",
        "name": "Rock Small E",
        "category": "obstacles",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "rock_smallE.glb",
        "rawDimensions": [
            0.3608,
            0.2562,
            0.3125
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-rock-smallf",
        "name": "Rock Small F",
        "category": "obstacles",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "rock_smallF.glb",
        "rawDimensions": [
            0.3536,
            0.2453,
            0.3062
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-rock-smallflata",
        "name": "Rock Small Flat A",
        "category": "obstacles",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "rock_smallFlatA.glb",
        "rawDimensions": [
            0.4958,
            0.0649,
            0.4296
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-rock-smallflatb",
        "name": "Rock Small Flat B",
        "category": "obstacles",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "rock_smallFlatB.glb",
        "rawDimensions": [
            0.4295,
            0.0649,
            0.4024
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-rock-smallflatc",
        "name": "Rock Small Flat C",
        "category": "obstacles",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "rock_smallFlatC.glb",
        "rawDimensions": [
            0.4704,
            0.0649,
            0.3603
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-rock-smallg",
        "name": "Rock Small G",
        "category": "obstacles",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "rock_smallG.glb",
        "rawDimensions": [
            0.5937,
            0.2453,
            0.6855
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-rock-smallh",
        "name": "Rock Small H",
        "category": "obstacles",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "rock_smallH.glb",
        "rawDimensions": [
            0.4618,
            0.4074,
            0.4618
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-rock-smalli",
        "name": "Rock Small I",
        "category": "obstacles",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "rock_smallI.glb",
        "rawDimensions": [
            0.3583,
            0.2778,
            0.4138
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-rock-smalltopa",
        "name": "Rock Small Top A",
        "category": "obstacles",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "rock_smallTopA.glb",
        "rawDimensions": [
            0.4877,
            0.22,
            0.4891
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-rock-smalltopb",
        "name": "Rock Small Top B",
        "category": "obstacles",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "rock_smallTopB.glb",
        "rawDimensions": [
            0.6221,
            0.28,
            0.6463
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-rock-talla",
        "name": "Rock Tall A",
        "category": "obstacles",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "rock_tallA.glb",
        "rawDimensions": [
            0.9831,
            0.9959,
            0.6832
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-rock-tallb",
        "name": "Rock Tall B",
        "category": "obstacles",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "rock_tallB.glb",
        "rawDimensions": [
            0.7648,
            0.8838,
            0.77
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-rock-tallc",
        "name": "Rock Tall C",
        "category": "obstacles",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "rock_tallC.glb",
        "rawDimensions": [
            0.4562,
            0.7829,
            0.4365
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-rock-talld",
        "name": "Rock Tall D",
        "category": "obstacles",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "rock_tallD.glb",
        "rawDimensions": [
            0.4428,
            0.7721,
            0.4615
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-rock-talle",
        "name": "Rock Tall E",
        "category": "obstacles",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "rock_tallE.glb",
        "rawDimensions": [
            0.4562,
            0.4438,
            0.5268
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-rock-tallf",
        "name": "Rock Tall F",
        "category": "obstacles",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "rock_tallF.glb",
        "rawDimensions": [
            0.4437,
            0.5737,
            0.5123
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-rock-tallg",
        "name": "Rock Tall G",
        "category": "obstacles",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "rock_tallG.glb",
        "rawDimensions": [
            0.4249,
            0.7829,
            0.4907
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-rock-tallh",
        "name": "Rock Tall H",
        "category": "obstacles",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "rock_tallH.glb",
        "rawDimensions": [
            0.5749,
            0.7108,
            0.6639
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-rock-talli",
        "name": "Rock Tall I",
        "category": "obstacles",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "rock_tallI.glb",
        "rawDimensions": [
            0.4562,
            0.8118,
            0.4644
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-rock-tallj",
        "name": "Rock Tall J",
        "category": "obstacles",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "rock_tallJ.glb",
        "rawDimensions": [
            0.4879,
            0.62,
            0.5382
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-sign",
        "name": "Sign",
        "category": "obstacles",
        "subcategory": "Nature Objects",
        "sourcePack": "Nature Kit",
        "sourceFilename": "sign.glb",
        "rawDimensions": [
            0.3,
            0.4088,
            0.07
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-statue-block",
        "name": "Statue Block",
        "category": "obstacles",
        "subcategory": "Nature Objects",
        "sourcePack": "Nature Kit",
        "sourceFilename": "statue_block.glb",
        "rawDimensions": [
            0.4,
            0.4,
            0.4
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-statue-column",
        "name": "Statue Column",
        "category": "obstacles",
        "subcategory": "Nature Objects",
        "sourcePack": "Nature Kit",
        "sourceFilename": "statue_column.glb",
        "rawDimensions": [
            0.3,
            1,
            0.3
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-statue-columndamaged",
        "name": "Statue Column Damaged",
        "category": "obstacles",
        "subcategory": "Nature Objects",
        "sourcePack": "Nature Kit",
        "sourceFilename": "statue_columnDamaged.glb",
        "rawDimensions": [
            0.3,
            0.7,
            0.3
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-statue-head",
        "name": "Statue Head",
        "category": "obstacles",
        "subcategory": "Nature Objects",
        "sourcePack": "Nature Kit",
        "sourceFilename": "statue_head.glb",
        "rawDimensions": [
            0.726,
            1,
            0.5544
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-statue-obelisk",
        "name": "Statue Obelisk",
        "category": "obstacles",
        "subcategory": "Nature Objects",
        "sourcePack": "Nature Kit",
        "sourceFilename": "statue_obelisk.glb",
        "rawDimensions": [
            0.307,
            0.8754,
            0.307
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-statue-ring",
        "name": "Statue Ring",
        "category": "obstacles",
        "subcategory": "Nature Objects",
        "sourcePack": "Nature Kit",
        "sourceFilename": "statue_ring.glb",
        "rawDimensions": [
            0.6,
            0.7964,
            0.4
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-stone-largea",
        "name": "Stone Large A",
        "category": "obstacles",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "stone_largeA.glb",
        "rawDimensions": [
            0.7849,
            0.2598,
            1.0155
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-stone-largeb",
        "name": "Stone Large B",
        "category": "obstacles",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "stone_largeB.glb",
        "rawDimensions": [
            0.7667,
            0.4303,
            1.0155
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-stone-largec",
        "name": "Stone Large C",
        "category": "obstacles",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "stone_largeC.glb",
        "rawDimensions": [
            1.0644,
            0.3211,
            1.0157
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-stone-larged",
        "name": "Stone Large D",
        "category": "obstacles",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "stone_largeD.glb",
        "rawDimensions": [
            1.0688,
            0.5683,
            1.0303
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-stone-largee",
        "name": "Stone Large E",
        "category": "obstacles",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "stone_largeE.glb",
        "rawDimensions": [
            1.0955,
            0.2922,
            0.9199
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-stone-largef",
        "name": "Stone Large F",
        "category": "obstacles",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "stone_largeF.glb",
        "rawDimensions": [
            1.0955,
            0.479,
            0.899
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-stone-smalla",
        "name": "Stone Small A",
        "category": "obstacles",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "stone_smallA.glb",
        "rawDimensions": [
            0.3608,
            0.1912,
            0.3608
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-stone-smallb",
        "name": "Stone Small B",
        "category": "obstacles",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "stone_smallB.glb",
        "rawDimensions": [
            0.3608,
            0.1768,
            0.3608
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-stone-smallc",
        "name": "Stone Small C",
        "category": "obstacles",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "stone_smallC.glb",
        "rawDimensions": [
            0.3608,
            0.1227,
            0.3608
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-stone-smalld",
        "name": "Stone Small D",
        "category": "obstacles",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "stone_smallD.glb",
        "rawDimensions": [
            0.4257,
            0.2309,
            0.3687
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-stone-smalle",
        "name": "Stone Small E",
        "category": "obstacles",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "stone_smallE.glb",
        "rawDimensions": [
            0.3608,
            0.2562,
            0.3125
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-stone-smallf",
        "name": "Stone Small F",
        "category": "obstacles",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "stone_smallF.glb",
        "rawDimensions": [
            0.3536,
            0.2453,
            0.3062
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-stone-smallflata",
        "name": "Stone Small Flat A",
        "category": "obstacles",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "stone_smallFlatA.glb",
        "rawDimensions": [
            0.4958,
            0.0649,
            0.4296
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-stone-smallflatb",
        "name": "Stone Small Flat B",
        "category": "obstacles",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "stone_smallFlatB.glb",
        "rawDimensions": [
            0.4295,
            0.0649,
            0.4024
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-stone-smallflatc",
        "name": "Stone Small Flat C",
        "category": "obstacles",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "stone_smallFlatC.glb",
        "rawDimensions": [
            0.4704,
            0.0649,
            0.3603
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-stone-smallg",
        "name": "Stone Small G",
        "category": "obstacles",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "stone_smallG.glb",
        "rawDimensions": [
            0.5937,
            0.2453,
            0.6855
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-stone-smallh",
        "name": "Stone Small H",
        "category": "obstacles",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "stone_smallH.glb",
        "rawDimensions": [
            0.4618,
            0.4074,
            0.4618
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-stone-smalli",
        "name": "Stone Small I",
        "category": "obstacles",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "stone_smallI.glb",
        "rawDimensions": [
            0.3583,
            0.2778,
            0.4138
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-stone-smalltopa",
        "name": "Stone Small Top A",
        "category": "obstacles",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "stone_smallTopA.glb",
        "rawDimensions": [
            0.4877,
            0.22,
            0.4891
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-stone-smalltopb",
        "name": "Stone Small Top B",
        "category": "obstacles",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "stone_smallTopB.glb",
        "rawDimensions": [
            0.6221,
            0.28,
            0.6463
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-stone-talla",
        "name": "Stone Tall A",
        "category": "obstacles",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "stone_tallA.glb",
        "rawDimensions": [
            0.9831,
            0.9959,
            0.6832
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-stone-tallb",
        "name": "Stone Tall B",
        "category": "obstacles",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "stone_tallB.glb",
        "rawDimensions": [
            0.7648,
            0.8838,
            0.77
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-stone-tallc",
        "name": "Stone Tall C",
        "category": "obstacles",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "stone_tallC.glb",
        "rawDimensions": [
            0.4562,
            0.7829,
            0.4365
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-stone-talld",
        "name": "Stone Tall D",
        "category": "obstacles",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "stone_tallD.glb",
        "rawDimensions": [
            0.4428,
            0.7721,
            0.4615
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-stone-talle",
        "name": "Stone Tall E",
        "category": "obstacles",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "stone_tallE.glb",
        "rawDimensions": [
            0.4562,
            0.4438,
            0.5268
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-stone-tallf",
        "name": "Stone Tall F",
        "category": "obstacles",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "stone_tallF.glb",
        "rawDimensions": [
            0.4437,
            0.5737,
            0.5123
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-stone-tallg",
        "name": "Stone Tall G",
        "category": "obstacles",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "stone_tallG.glb",
        "rawDimensions": [
            0.4249,
            0.7829,
            0.4907
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-stone-tallh",
        "name": "Stone Tall H",
        "category": "obstacles",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "stone_tallH.glb",
        "rawDimensions": [
            0.5749,
            0.7108,
            0.6639
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-stone-talli",
        "name": "Stone Tall I",
        "category": "obstacles",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "stone_tallI.glb",
        "rawDimensions": [
            0.4562,
            0.8118,
            0.4644
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-stone-tallj",
        "name": "Stone Tall J",
        "category": "obstacles",
        "subcategory": "Rocks and Cliffs",
        "sourcePack": "Nature Kit",
        "sourceFilename": "stone_tallJ.glb",
        "rawDimensions": [
            0.4879,
            0.62,
            0.5382
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-stump-old",
        "name": "Stump Old",
        "category": "obstacles",
        "subcategory": "Nature Objects",
        "sourcePack": "Nature Kit",
        "sourceFilename": "stump_old.glb",
        "rawDimensions": [
            0.3565,
            0.2665,
            0.371
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-stump-oldtall",
        "name": "Stump Old Tall",
        "category": "obstacles",
        "subcategory": "Nature Objects",
        "sourcePack": "Nature Kit",
        "sourceFilename": "stump_oldTall.glb",
        "rawDimensions": [
            0.3565,
            0.6665,
            0.371
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-stump-round",
        "name": "Stump Round",
        "category": "obstacles",
        "subcategory": "Nature Objects",
        "sourcePack": "Nature Kit",
        "sourceFilename": "stump_round.glb",
        "rawDimensions": [
            0.3213,
            0.2065,
            0.371
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-stump-rounddetailed",
        "name": "Stump Round Detailed",
        "category": "obstacles",
        "subcategory": "Nature Objects",
        "sourcePack": "Nature Kit",
        "sourceFilename": "stump_roundDetailed.glb",
        "rawDimensions": [
            0.3565,
            0.2065,
            0.371
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-stump-square",
        "name": "Stump Square",
        "category": "obstacles",
        "subcategory": "Nature Objects",
        "sourcePack": "Nature Kit",
        "sourceFilename": "stump_square.glb",
        "rawDimensions": [
            0.3596,
            0.3,
            0.3
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-stump-squaredetailed",
        "name": "Stump Square Detailed",
        "category": "obstacles",
        "subcategory": "Nature Objects",
        "sourcePack": "Nature Kit",
        "sourceFilename": "stump_squareDetailed.glb",
        "rawDimensions": [
            0.44,
            0.2,
            0.44
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-stump-squaredetailedwide",
        "name": "Stump Square Detailed Wide",
        "category": "obstacles",
        "subcategory": "Nature Objects",
        "sourcePack": "Nature Kit",
        "sourceFilename": "stump_squareDetailedWide.glb",
        "rawDimensions": [
            0.64,
            0.2,
            0.64
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-tent-detailedclosed",
        "name": "Tent Detailed Closed",
        "category": "obstacles",
        "subcategory": "Nature Objects",
        "sourcePack": "Nature Kit",
        "sourceFilename": "tent_detailedClosed.glb",
        "rawDimensions": [
            0.8749,
            0.5611,
            0.6364
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-tent-detailedopen",
        "name": "Tent Detailed Open",
        "category": "obstacles",
        "subcategory": "Nature Objects",
        "sourcePack": "Nature Kit",
        "sourceFilename": "tent_detailedOpen.glb",
        "rawDimensions": [
            0.8749,
            0.5611,
            0.6664
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-tent-smallclosed",
        "name": "Tent Small Closed",
        "category": "obstacles",
        "subcategory": "Nature Objects",
        "sourcePack": "Nature Kit",
        "sourceFilename": "tent_smallClosed.glb",
        "rawDimensions": [
            0.5476,
            0.5611,
            0.6364
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-tent-smallopen",
        "name": "Tent Small Open",
        "category": "obstacles",
        "subcategory": "Nature Objects",
        "sourcePack": "Nature Kit",
        "sourceFilename": "tent_smallOpen.glb",
        "rawDimensions": [
            0.5476,
            0.5611,
            0.6664
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-tree-blocks",
        "name": "Tree Blocks",
        "category": "nature",
        "subcategory": "Trees",
        "sourcePack": "Nature Kit",
        "sourceFilename": "tree_blocks.glb",
        "rawDimensions": [
            0.6,
            1.185,
            0.6
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-tree-blocks-dark",
        "name": "Tree Blocks Dark",
        "category": "nature",
        "subcategory": "Trees",
        "sourcePack": "Nature Kit",
        "sourceFilename": "tree_blocks_dark.glb",
        "rawDimensions": [
            0.6,
            1.185,
            0.6
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-tree-blocks-fall",
        "name": "Tree Blocks Fall",
        "category": "nature",
        "subcategory": "Trees",
        "sourcePack": "Nature Kit",
        "sourceFilename": "tree_blocks_fall.glb",
        "rawDimensions": [
            0.6,
            1.185,
            0.6
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-tree-cone",
        "name": "Tree Cone",
        "category": "nature",
        "subcategory": "Trees",
        "sourcePack": "Nature Kit",
        "sourceFilename": "tree_cone.glb",
        "rawDimensions": [
            0.5297,
            1.4303,
            0.5297
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-tree-cone-dark",
        "name": "Tree Cone Dark",
        "category": "nature",
        "subcategory": "Trees",
        "sourcePack": "Nature Kit",
        "sourceFilename": "tree_cone_dark.glb",
        "rawDimensions": [
            0.5297,
            1.4303,
            0.5297
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-tree-cone-fall",
        "name": "Tree Cone Fall",
        "category": "nature",
        "subcategory": "Trees",
        "sourcePack": "Nature Kit",
        "sourceFilename": "tree_cone_fall.glb",
        "rawDimensions": [
            0.5297,
            1.4303,
            0.5297
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-tree-default-dark",
        "name": "Tree Default Dark",
        "category": "nature",
        "subcategory": "Trees",
        "sourcePack": "Nature Kit",
        "sourceFilename": "tree_default_dark.glb",
        "rawDimensions": [
            0.755,
            1.7079,
            0.6538
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-tree-default-fall",
        "name": "Tree Default Fall",
        "category": "nature",
        "subcategory": "Trees",
        "sourcePack": "Nature Kit",
        "sourceFilename": "tree_default_fall.glb",
        "rawDimensions": [
            0.755,
            1.7079,
            0.6538
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-tree-detailed",
        "name": "Tree Detailed",
        "category": "nature",
        "subcategory": "Trees",
        "sourcePack": "Nature Kit",
        "sourceFilename": "tree_detailed.glb",
        "rawDimensions": [
            0.8471,
            1.3324,
            0.7616
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-tree-detailed-dark",
        "name": "Tree Detailed Dark",
        "category": "nature",
        "subcategory": "Trees",
        "sourcePack": "Nature Kit",
        "sourceFilename": "tree_detailed_dark.glb",
        "rawDimensions": [
            0.8471,
            1.3324,
            0.7616
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-tree-detailed-fall",
        "name": "Tree Detailed Fall",
        "category": "nature",
        "subcategory": "Trees",
        "sourcePack": "Nature Kit",
        "sourceFilename": "tree_detailed_fall.glb",
        "rawDimensions": [
            0.8471,
            1.3324,
            0.7616
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-tree-fat",
        "name": "Tree Fat",
        "category": "nature",
        "subcategory": "Trees",
        "sourcePack": "Nature Kit",
        "sourceFilename": "tree_fat.glb",
        "rawDimensions": [
            0.755,
            1.1504,
            0.6538
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-tree-fat-darkh",
        "name": "Tree Fat Darkh",
        "category": "nature",
        "subcategory": "Trees",
        "sourcePack": "Nature Kit",
        "sourceFilename": "tree_fat_darkh.glb",
        "rawDimensions": [
            0.755,
            1.1504,
            0.6538
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-tree-fat-fall",
        "name": "Tree Fat Fall",
        "category": "nature",
        "subcategory": "Trees",
        "sourcePack": "Nature Kit",
        "sourceFilename": "tree_fat_fall.glb",
        "rawDimensions": [
            0.755,
            1.1504,
            0.6538
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-tree-oak-dark",
        "name": "Tree Oak Dark",
        "category": "nature",
        "subcategory": "Trees",
        "sourcePack": "Nature Kit",
        "sourceFilename": "tree_oak_dark.glb",
        "rawDimensions": [
            0.6406,
            1.2262,
            0.7396
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-tree-oak-fall",
        "name": "Tree Oak Fall",
        "category": "nature",
        "subcategory": "Trees",
        "sourcePack": "Nature Kit",
        "sourceFilename": "tree_oak_fall.glb",
        "rawDimensions": [
            0.6406,
            1.2262,
            0.7396
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-tree-palm",
        "name": "Tree Palm",
        "category": "nature",
        "subcategory": "Trees",
        "sourcePack": "Nature Kit",
        "sourceFilename": "tree_palm.glb",
        "rawDimensions": [
            0.9355,
            1.5146,
            1.0128
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-tree-palmbend",
        "name": "Tree Palm Bend",
        "category": "nature",
        "subcategory": "Trees",
        "sourcePack": "Nature Kit",
        "sourceFilename": "tree_palmBend.glb",
        "rawDimensions": [
            0.9355,
            1.3799,
            1.0128
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-tree-palmdetailedshort",
        "name": "Tree Palm Detailed Short",
        "category": "nature",
        "subcategory": "Trees",
        "sourcePack": "Nature Kit",
        "sourceFilename": "tree_palmDetailedShort.glb",
        "rawDimensions": [
            1.4628,
            1.124,
            1.4628
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-tree-palmdetailedtall",
        "name": "Tree Palm Detailed Tall",
        "category": "nature",
        "subcategory": "Trees",
        "sourcePack": "Nature Kit",
        "sourceFilename": "tree_palmDetailedTall.glb",
        "rawDimensions": [
            1.4628,
            1.4235,
            1.4628
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-tree-palmshort",
        "name": "Tree Palm Short",
        "category": "nature",
        "subcategory": "Trees",
        "sourcePack": "Nature Kit",
        "sourceFilename": "tree_palmShort.glb",
        "rawDimensions": [
            1.0343,
            1.0562,
            1.0343
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-tree-palmtall",
        "name": "Tree Palm Tall",
        "category": "nature",
        "subcategory": "Trees",
        "sourcePack": "Nature Kit",
        "sourceFilename": "tree_palmTall.glb",
        "rawDimensions": [
            1.0343,
            1.3557,
            1.0343
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-tree-pinedefaultb",
        "name": "Tree Pine Default B",
        "category": "nature",
        "subcategory": "Trees",
        "sourcePack": "Nature Kit",
        "sourceFilename": "tree_pineDefaultB.glb",
        "rawDimensions": [
            0.532,
            1.5457,
            0.532
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-tree-pinegrounda",
        "name": "Tree Pine Ground A",
        "category": "nature",
        "subcategory": "Trees",
        "sourcePack": "Nature Kit",
        "sourceFilename": "tree_pineGroundA.glb",
        "rawDimensions": [
            0.4804,
            0.9145,
            0.5547
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-tree-pinegroundb",
        "name": "Tree Pine Ground B",
        "category": "nature",
        "subcategory": "Trees",
        "sourcePack": "Nature Kit",
        "sourceFilename": "tree_pineGroundB.glb",
        "rawDimensions": [
            0.4804,
            1.042,
            0.5547
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-tree-pinerounda",
        "name": "Tree Pine Round A",
        "category": "nature",
        "subcategory": "Trees",
        "sourcePack": "Nature Kit",
        "sourceFilename": "tree_pineRoundA.glb",
        "rawDimensions": [
            0.617,
            1.3664,
            0.7125
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-tree-pineroundb",
        "name": "Tree Pine Round B",
        "category": "nature",
        "subcategory": "Trees",
        "sourcePack": "Nature Kit",
        "sourceFilename": "tree_pineRoundB.glb",
        "rawDimensions": [
            0.5322,
            1.1959,
            0.6132
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-tree-pineroundc",
        "name": "Tree Pine Round C",
        "category": "nature",
        "subcategory": "Trees",
        "sourcePack": "Nature Kit",
        "sourceFilename": "tree_pineRoundC.glb",
        "rawDimensions": [
            0.4804,
            1.2529,
            0.5547
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-tree-pineroundd",
        "name": "Tree Pine Round D",
        "category": "nature",
        "subcategory": "Trees",
        "sourcePack": "Nature Kit",
        "sourceFilename": "tree_pineRoundD.glb",
        "rawDimensions": [
            0.4804,
            1.0817,
            0.5547
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-tree-pinerounde",
        "name": "Tree Pine Round E",
        "category": "nature",
        "subcategory": "Trees",
        "sourcePack": "Nature Kit",
        "sourceFilename": "tree_pineRoundE.glb",
        "rawDimensions": [
            0.532,
            1.2546,
            0.532
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-tree-pineroundf",
        "name": "Tree Pine Round F",
        "category": "nature",
        "subcategory": "Trees",
        "sourcePack": "Nature Kit",
        "sourceFilename": "tree_pineRoundF.glb",
        "rawDimensions": [
            0.532,
            1.2545,
            0.532
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-tree-pinesmalla",
        "name": "Tree Pine Small A",
        "category": "nature",
        "subcategory": "Trees",
        "sourcePack": "Nature Kit",
        "sourceFilename": "tree_pineSmallA.glb",
        "rawDimensions": [
            0.5,
            0.9672,
            0.5
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-tree-pinesmallb",
        "name": "Tree Pine Small B",
        "category": "nature",
        "subcategory": "Trees",
        "sourcePack": "Nature Kit",
        "sourceFilename": "tree_pineSmallB.glb",
        "rawDimensions": [
            0.3863,
            1.0086,
            0.392
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-tree-pinesmallc",
        "name": "Tree Pine Small C",
        "category": "nature",
        "subcategory": "Trees",
        "sourcePack": "Nature Kit",
        "sourceFilename": "tree_pineSmallC.glb",
        "rawDimensions": [
            0.3863,
            1.1231,
            0.3919
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-tree-pinesmalld",
        "name": "Tree Pine Small D",
        "category": "nature",
        "subcategory": "Trees",
        "sourcePack": "Nature Kit",
        "sourceFilename": "tree_pineSmallD.glb",
        "rawDimensions": [
            0.357,
            0.9556,
            0.357
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-tree-pinetalla",
        "name": "Tree Pine Tall A",
        "category": "nature",
        "subcategory": "Trees",
        "sourcePack": "Nature Kit",
        "sourceFilename": "tree_pineTallA.glb",
        "rawDimensions": [
            0.3863,
            1.5296,
            0.392
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-tree-pinetalla-detailed",
        "name": "Tree Pine Tall A Detailed",
        "category": "nature",
        "subcategory": "Trees",
        "sourcePack": "Nature Kit",
        "sourceFilename": "tree_pineTallA_detailed.glb",
        "rawDimensions": [
            0.3863,
            1.5296,
            0.392
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-tree-pinetallb",
        "name": "Tree Pine Tall B",
        "category": "nature",
        "subcategory": "Trees",
        "sourcePack": "Nature Kit",
        "sourceFilename": "tree_pineTallB.glb",
        "rawDimensions": [
            0.3863,
            1.9346,
            0.392
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-tree-pinetallb-detailed",
        "name": "Tree Pine Tall B Detailed",
        "category": "nature",
        "subcategory": "Trees",
        "sourcePack": "Nature Kit",
        "sourceFilename": "tree_pineTallB_detailed.glb",
        "rawDimensions": [
            0.3863,
            1.9346,
            0.392
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-tree-pinetallc",
        "name": "Tree Pine Tall C",
        "category": "nature",
        "subcategory": "Trees",
        "sourcePack": "Nature Kit",
        "sourceFilename": "tree_pineTallC.glb",
        "rawDimensions": [
            0.4804,
            1.6705,
            0.5547
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-tree-pinetallc-detailed",
        "name": "Tree Pine Tall C Detailed",
        "category": "nature",
        "subcategory": "Trees",
        "sourcePack": "Nature Kit",
        "sourceFilename": "tree_pineTallC_detailed.glb",
        "rawDimensions": [
            0.4804,
            1.6705,
            0.5547
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-tree-pinetalld",
        "name": "Tree Pine Tall D",
        "category": "nature",
        "subcategory": "Trees",
        "sourcePack": "Nature Kit",
        "sourceFilename": "tree_pineTallD.glb",
        "rawDimensions": [
            0.4804,
            2.0755,
            0.5547
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-tree-pinetalld-detailed",
        "name": "Tree Pine Tall D Detailed",
        "category": "nature",
        "subcategory": "Trees",
        "sourcePack": "Nature Kit",
        "sourceFilename": "tree_pineTallD_detailed.glb",
        "rawDimensions": [
            0.4804,
            2.0755,
            0.5547
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-tree-plateau",
        "name": "Tree Plateau",
        "category": "nature",
        "subcategory": "Trees",
        "sourcePack": "Nature Kit",
        "sourceFilename": "tree_plateau.glb",
        "rawDimensions": [
            0.6117,
            1.2493,
            0.6549
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-tree-plateau-dark",
        "name": "Tree Plateau Dark",
        "category": "nature",
        "subcategory": "Trees",
        "sourcePack": "Nature Kit",
        "sourceFilename": "tree_plateau_dark.glb",
        "rawDimensions": [
            0.6117,
            1.2493,
            0.6549
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-tree-plateau-fall",
        "name": "Tree Plateau Fall",
        "category": "nature",
        "subcategory": "Trees",
        "sourcePack": "Nature Kit",
        "sourceFilename": "tree_plateau_fall.glb",
        "rawDimensions": [
            0.6117,
            1.2493,
            0.6549
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-tree-simple",
        "name": "Tree Simple",
        "category": "nature",
        "subcategory": "Trees",
        "sourcePack": "Nature Kit",
        "sourceFilename": "tree_simple.glb",
        "rawDimensions": [
            0.3546,
            1.5194,
            0.4095
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-tree-simple-dark",
        "name": "Tree Simple Dark",
        "category": "nature",
        "subcategory": "Trees",
        "sourcePack": "Nature Kit",
        "sourceFilename": "tree_simple_dark.glb",
        "rawDimensions": [
            0.3546,
            1.5194,
            0.4095
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-tree-simple-fall",
        "name": "Tree Simple Fall",
        "category": "nature",
        "subcategory": "Trees",
        "sourcePack": "Nature Kit",
        "sourceFilename": "tree_simple_fall.glb",
        "rawDimensions": [
            0.3546,
            1.5194,
            0.4095
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-tree-small",
        "name": "Tree Small",
        "category": "nature",
        "subcategory": "Trees",
        "sourcePack": "Nature Kit",
        "sourceFilename": "tree_small.glb",
        "rawDimensions": [
            0.3546,
            1.11,
            0.4095
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-tree-small-dark",
        "name": "Tree Small Dark",
        "category": "nature",
        "subcategory": "Trees",
        "sourcePack": "Nature Kit",
        "sourceFilename": "tree_small_dark.glb",
        "rawDimensions": [
            0.3546,
            1.11,
            0.4095
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-tree-small-fall",
        "name": "Tree Small Fall",
        "category": "nature",
        "subcategory": "Trees",
        "sourcePack": "Nature Kit",
        "sourceFilename": "tree_small_fall.glb",
        "rawDimensions": [
            0.3546,
            1.11,
            0.4095
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-tree-tall",
        "name": "Tree Tall",
        "category": "nature",
        "subcategory": "Trees",
        "sourcePack": "Nature Kit",
        "sourceFilename": "tree_tall.glb",
        "rawDimensions": [
            0.3996,
            1.6877,
            0.4614
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-tree-tall-dark",
        "name": "Tree Tall Dark",
        "category": "nature",
        "subcategory": "Trees",
        "sourcePack": "Nature Kit",
        "sourceFilename": "tree_tall_dark.glb",
        "rawDimensions": [
            0.3996,
            1.6877,
            0.4614
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-tree-tall-fall",
        "name": "Tree Tall Fall",
        "category": "nature",
        "subcategory": "Trees",
        "sourcePack": "Nature Kit",
        "sourceFilename": "tree_tall_fall.glb",
        "rawDimensions": [
            0.3996,
            1.6877,
            0.4614
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-tree-thin",
        "name": "Tree Thin",
        "category": "nature",
        "subcategory": "Trees",
        "sourcePack": "Nature Kit",
        "sourceFilename": "tree_thin.glb",
        "rawDimensions": [
            0.6804,
            1.4903,
            0.6165
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-tree-thin-dark",
        "name": "Tree Thin Dark",
        "category": "nature",
        "subcategory": "Trees",
        "sourcePack": "Nature Kit",
        "sourceFilename": "tree_thin_dark.glb",
        "rawDimensions": [
            0.6804,
            1.4903,
            0.6165
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-nature-kit-tree-thin-fall",
        "name": "Tree Thin Fall",
        "category": "nature",
        "subcategory": "Trees",
        "sourcePack": "Nature Kit",
        "sourceFilename": "tree_thin_fall.glb",
        "rawDimensions": [
            0.6804,
            1.4903,
            0.6165
        ],
        "rawMinY": -0.05
    },
    {
        "id": "kenney-factory-kit-arrow-basic-rounded",
        "name": "Arrow Basic Rounded",
        "category": "industrial",
        "subcategory": "Machines and Components",
        "sourcePack": "Factory Kit",
        "sourceFilename": "arrow-basic-rounded.glb",
        "rawDimensions": [
            0.495,
            0.2,
            0.7778
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-arrow-basic",
        "name": "Arrow Basic",
        "category": "industrial",
        "subcategory": "Machines and Components",
        "sourcePack": "Factory Kit",
        "sourceFilename": "arrow-basic.glb",
        "rawDimensions": [
            0.5657,
            0.2,
            0.8485
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-arrow-rounded",
        "name": "Arrow Rounded",
        "category": "industrial",
        "subcategory": "Machines and Components",
        "sourcePack": "Factory Kit",
        "sourceFilename": "arrow-rounded.glb",
        "rawDimensions": [
            0.7618,
            0.2,
            0.6055
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-arrow",
        "name": "Arrow",
        "category": "industrial",
        "subcategory": "Machines and Components",
        "sourcePack": "Factory Kit",
        "sourceFilename": "arrow.glb",
        "rawDimensions": [
            0.8,
            0.2,
            0.692
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-box-large",
        "name": "Box Large",
        "category": "industrial",
        "subcategory": "Machines and Components",
        "sourcePack": "Factory Kit",
        "sourceFilename": "box-large.glb",
        "rawDimensions": [
            1.1,
            0.55,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-box-long",
        "name": "Box Long",
        "category": "industrial",
        "subcategory": "Machines and Components",
        "sourcePack": "Factory Kit",
        "sourceFilename": "box-long.glb",
        "rawDimensions": [
            1.1,
            0.55,
            0.5
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-box-small",
        "name": "Box Small",
        "category": "industrial",
        "subcategory": "Machines and Components",
        "sourcePack": "Factory Kit",
        "sourceFilename": "box-small.glb",
        "rawDimensions": [
            0.595,
            0.55,
            0.5
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-box-wide",
        "name": "Box Wide",
        "category": "industrial",
        "subcategory": "Machines and Components",
        "sourcePack": "Factory Kit",
        "sourceFilename": "box-wide.glb",
        "rawDimensions": [
            0.595,
            0.55,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-button-floor-round-small",
        "name": "Button Floor Round Small",
        "category": "industrial",
        "subcategory": "Platforms and Structures",
        "sourcePack": "Factory Kit",
        "sourceFilename": "button-floor-round-small.glb",
        "rawDimensions": [
            0.3,
            0.1,
            0.3
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-button-floor-round",
        "name": "Button Floor Round",
        "category": "industrial",
        "subcategory": "Platforms and Structures",
        "sourcePack": "Factory Kit",
        "sourceFilename": "button-floor-round.glb",
        "rawDimensions": [
            0.5,
            0.15,
            0.5
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-button-floor-square-small",
        "name": "Button Floor Square Small",
        "category": "industrial",
        "subcategory": "Platforms and Structures",
        "sourcePack": "Factory Kit",
        "sourceFilename": "button-floor-square-small.glb",
        "rawDimensions": [
            0.5,
            0.175,
            0.5
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-button-floor-square",
        "name": "Button Floor Square",
        "category": "industrial",
        "subcategory": "Platforms and Structures",
        "sourcePack": "Factory Kit",
        "sourceFilename": "button-floor-square.glb",
        "rawDimensions": [
            1,
            0.175,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-catwalk-corner",
        "name": "Catwalk Corner",
        "category": "industrial",
        "subcategory": "Platforms and Structures",
        "sourcePack": "Factory Kit",
        "sourceFilename": "catwalk-corner.glb",
        "rawDimensions": [
            1.1541,
            0.6014,
            1.1541
        ],
        "rawMinY": -0.1472
    },
    {
        "id": "kenney-factory-kit-catwalk-cross",
        "name": "Catwalk Cross",
        "category": "industrial",
        "subcategory": "Platforms and Structures",
        "sourcePack": "Factory Kit",
        "sourceFilename": "catwalk-cross.glb",
        "rawDimensions": [
            1,
            0.4,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-catwalk-junction",
        "name": "Catwalk Junction",
        "category": "industrial",
        "subcategory": "Platforms and Structures",
        "sourcePack": "Factory Kit",
        "sourceFilename": "catwalk-junction.glb",
        "rawDimensions": [
            1,
            0.6014,
            1.1277
        ],
        "rawMinY": -0.1472
    },
    {
        "id": "kenney-factory-kit-catwalk-stairs-loop",
        "name": "Catwalk Stairs Loop",
        "category": "industrial",
        "subcategory": "Platforms and Structures",
        "sourcePack": "Factory Kit",
        "sourceFilename": "catwalk-stairs-loop.glb",
        "rawDimensions": [
            1,
            0.9,
            1.2555
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-catwalk-stairs",
        "name": "Catwalk Stairs",
        "category": "industrial",
        "subcategory": "Platforms and Structures",
        "sourcePack": "Factory Kit",
        "sourceFilename": "catwalk-stairs.glb",
        "rawDimensions": [
            2,
            1.4,
            1.2555
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-cog-a",
        "name": "Cog A",
        "category": "industrial",
        "subcategory": "Machines and Components",
        "sourcePack": "Factory Kit",
        "sourceFilename": "cog-a.glb",
        "rawDimensions": [
            1,
            0.225,
            1
        ],
        "rawMinY": -0.15
    },
    {
        "id": "kenney-factory-kit-cog-b",
        "name": "Cog B",
        "category": "industrial",
        "subcategory": "Machines and Components",
        "sourcePack": "Factory Kit",
        "sourceFilename": "cog-b.glb",
        "rawDimensions": [
            1,
            0.225,
            1
        ],
        "rawMinY": -0.15
    },
    {
        "id": "kenney-factory-kit-cog-c",
        "name": "Cog C",
        "category": "industrial",
        "subcategory": "Machines and Components",
        "sourcePack": "Factory Kit",
        "sourceFilename": "cog-c.glb",
        "rawDimensions": [
            1,
            0.225,
            1
        ],
        "rawMinY": -0.15
    },
    {
        "id": "kenney-factory-kit-cog-d",
        "name": "Cog D",
        "category": "industrial",
        "subcategory": "Machines and Components",
        "sourcePack": "Factory Kit",
        "sourceFilename": "cog-d.glb",
        "rawDimensions": [
            1,
            0.225,
            1
        ],
        "rawMinY": -0.15
    },
    {
        "id": "kenney-factory-kit-cog-e",
        "name": "Cog E",
        "category": "industrial",
        "subcategory": "Machines and Components",
        "sourcePack": "Factory Kit",
        "sourceFilename": "cog-e.glb",
        "rawDimensions": [
            1,
            0.225,
            1
        ],
        "rawMinY": -0.15
    },
    {
        "id": "kenney-factory-kit-cone",
        "name": "Cone",
        "category": "industrial",
        "subcategory": "Machines and Components",
        "sourcePack": "Factory Kit",
        "sourceFilename": "cone.glb",
        "rawDimensions": [
            0.3,
            0.3065,
            0.3
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-conveyor-bars-fence-slope",
        "name": "Conveyor Bars Fence Slope",
        "category": "industrial",
        "subcategory": "Conveyors",
        "sourcePack": "Factory Kit",
        "sourceFilename": "conveyor-bars-fence-slope.glb",
        "rawDimensions": [
            1.0056,
            1.15,
            1.2
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-conveyor-bars-fence",
        "name": "Conveyor Bars Fence",
        "category": "industrial",
        "subcategory": "Conveyors",
        "sourcePack": "Factory Kit",
        "sourceFilename": "conveyor-bars-fence.glb",
        "rawDimensions": [
            1.0056,
            0.8,
            1.2
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-conveyor-bars-high-slope",
        "name": "Conveyor Bars High Slope",
        "category": "industrial",
        "subcategory": "Conveyors",
        "sourcePack": "Factory Kit",
        "sourceFilename": "conveyor-bars-high-slope.glb",
        "rawDimensions": [
            1,
            0.8,
            1.0123
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-conveyor-bars-high",
        "name": "Conveyor Bars High",
        "category": "industrial",
        "subcategory": "Conveyors",
        "sourcePack": "Factory Kit",
        "sourceFilename": "conveyor-bars-high.glb",
        "rawDimensions": [
            1,
            0.42,
            1.0123
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-conveyor-bars-sides",
        "name": "Conveyor Bars Sides",
        "category": "industrial",
        "subcategory": "Conveyors",
        "sourcePack": "Factory Kit",
        "sourceFilename": "conveyor-bars-sides.glb",
        "rawDimensions": [
            1,
            0.3,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-conveyor-bars-stripe-fence-slope",
        "name": "Conveyor Bars Stripe Fence Slope",
        "category": "industrial",
        "subcategory": "Conveyors",
        "sourcePack": "Factory Kit",
        "sourceFilename": "conveyor-bars-stripe-fence-slope.glb",
        "rawDimensions": [
            1.0056,
            1.15,
            1.2
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-conveyor-bars-stripe-fence",
        "name": "Conveyor Bars Stripe Fence",
        "category": "industrial",
        "subcategory": "Conveyors",
        "sourcePack": "Factory Kit",
        "sourceFilename": "conveyor-bars-stripe-fence.glb",
        "rawDimensions": [
            1.0056,
            0.8,
            1.2
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-conveyor-bars-stripe-high-slope",
        "name": "Conveyor Bars Stripe High Slope",
        "category": "industrial",
        "subcategory": "Conveyors",
        "sourcePack": "Factory Kit",
        "sourceFilename": "conveyor-bars-stripe-high-slope.glb",
        "rawDimensions": [
            1,
            0.8,
            1.0123
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-conveyor-bars-stripe-high",
        "name": "Conveyor Bars Stripe High",
        "category": "industrial",
        "subcategory": "Conveyors",
        "sourcePack": "Factory Kit",
        "sourceFilename": "conveyor-bars-stripe-high.glb",
        "rawDimensions": [
            1,
            0.42,
            1.0123
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-conveyor-bars-stripe-side",
        "name": "Conveyor Bars Stripe Side",
        "category": "industrial",
        "subcategory": "Conveyors",
        "sourcePack": "Factory Kit",
        "sourceFilename": "conveyor-bars-stripe-side.glb",
        "rawDimensions": [
            1,
            0.3,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-conveyor-bars-stripe",
        "name": "Conveyor Bars Stripe",
        "category": "industrial",
        "subcategory": "Conveyors",
        "sourcePack": "Factory Kit",
        "sourceFilename": "conveyor-bars-stripe.glb",
        "rawDimensions": [
            1,
            0.25,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-conveyor-bars",
        "name": "Conveyor Bars",
        "category": "industrial",
        "subcategory": "Conveyors",
        "sourcePack": "Factory Kit",
        "sourceFilename": "conveyor-bars.glb",
        "rawDimensions": [
            1,
            0.25,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-conveyor-corner",
        "name": "Conveyor Corner",
        "category": "industrial",
        "subcategory": "Conveyors",
        "sourcePack": "Factory Kit",
        "sourceFilename": "conveyor-corner.glb",
        "rawDimensions": [
            1,
            0.45,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-conveyor-cross",
        "name": "Conveyor Cross",
        "category": "industrial",
        "subcategory": "Conveyors",
        "sourcePack": "Factory Kit",
        "sourceFilename": "conveyor-cross.glb",
        "rawDimensions": [
            1,
            0.4,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-conveyor-junction-t",
        "name": "Conveyor Junction T",
        "category": "industrial",
        "subcategory": "Conveyors",
        "sourcePack": "Factory Kit",
        "sourceFilename": "conveyor-junction-t.glb",
        "rawDimensions": [
            1,
            0.4,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-conveyor-long-part-end",
        "name": "Conveyor Long Part End",
        "category": "industrial",
        "subcategory": "Conveyors",
        "sourcePack": "Factory Kit",
        "sourceFilename": "conveyor-long-part-end.glb",
        "rawDimensions": [
            0.5,
            0.4,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-conveyor-long-part-middle",
        "name": "Conveyor Long Part Middle",
        "category": "industrial",
        "subcategory": "Conveyors",
        "sourcePack": "Factory Kit",
        "sourceFilename": "conveyor-long-part-middle.glb",
        "rawDimensions": [
            0.5,
            0.4,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-conveyor-long-sides-part-end",
        "name": "Conveyor Long Sides Part End",
        "category": "industrial",
        "subcategory": "Conveyors",
        "sourcePack": "Factory Kit",
        "sourceFilename": "conveyor-long-sides-part-end.glb",
        "rawDimensions": [
            0.5,
            0.4,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-conveyor-long-sides-part-middle",
        "name": "Conveyor Long Sides Part Middle",
        "category": "industrial",
        "subcategory": "Conveyors",
        "sourcePack": "Factory Kit",
        "sourceFilename": "conveyor-long-sides-part-middle.glb",
        "rawDimensions": [
            0.5,
            0.4,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-conveyor-long-sides",
        "name": "Conveyor Long Sides",
        "category": "industrial",
        "subcategory": "Conveyors",
        "sourcePack": "Factory Kit",
        "sourceFilename": "conveyor-long-sides.glb",
        "rawDimensions": [
            2,
            0.4,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-conveyor-long-stripe-sides-part-end",
        "name": "Conveyor Long Stripe Sides Part End",
        "category": "industrial",
        "subcategory": "Conveyors",
        "sourcePack": "Factory Kit",
        "sourceFilename": "conveyor-long-stripe-sides-part-end.glb",
        "rawDimensions": [
            0.5,
            0.4,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-conveyor-long-stripe-sides-part-middle",
        "name": "Conveyor Long Stripe Sides Part Middle",
        "category": "industrial",
        "subcategory": "Conveyors",
        "sourcePack": "Factory Kit",
        "sourceFilename": "conveyor-long-stripe-sides-part-middle.glb",
        "rawDimensions": [
            0.5,
            0.4,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-conveyor-long-stripe-sides",
        "name": "Conveyor Long Stripe Sides",
        "category": "industrial",
        "subcategory": "Conveyors",
        "sourcePack": "Factory Kit",
        "sourceFilename": "conveyor-long-stripe-sides.glb",
        "rawDimensions": [
            2,
            0.4,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-conveyor-long-stripe",
        "name": "Conveyor Long Stripe",
        "category": "industrial",
        "subcategory": "Conveyors",
        "sourcePack": "Factory Kit",
        "sourceFilename": "conveyor-long-stripe.glb",
        "rawDimensions": [
            2,
            0.4,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-conveyor-sides-cross",
        "name": "Conveyor Sides Cross",
        "category": "industrial",
        "subcategory": "Conveyors",
        "sourcePack": "Factory Kit",
        "sourceFilename": "conveyor-sides-cross.glb",
        "rawDimensions": [
            1,
            0.4,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-conveyor-sides-junction-t",
        "name": "Conveyor Sides Junction T",
        "category": "industrial",
        "subcategory": "Conveyors",
        "sourcePack": "Factory Kit",
        "sourceFilename": "conveyor-sides-junction-t.glb",
        "rawDimensions": [
            1,
            0.4,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-conveyor-sides",
        "name": "Conveyor Sides",
        "category": "industrial",
        "subcategory": "Conveyors",
        "sourcePack": "Factory Kit",
        "sourceFilename": "conveyor-sides.glb",
        "rawDimensions": [
            1,
            0.4,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-conveyor-stripe-corner",
        "name": "Conveyor Stripe Corner",
        "category": "industrial",
        "subcategory": "Conveyors",
        "sourcePack": "Factory Kit",
        "sourceFilename": "conveyor-stripe-corner.glb",
        "rawDimensions": [
            1,
            0.45,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-conveyor-stripe-cross",
        "name": "Conveyor Stripe Cross",
        "category": "industrial",
        "subcategory": "Conveyors",
        "sourcePack": "Factory Kit",
        "sourceFilename": "conveyor-stripe-cross.glb",
        "rawDimensions": [
            1,
            0.4,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-conveyor-stripe-junction-t",
        "name": "Conveyor Stripe Junction T",
        "category": "industrial",
        "subcategory": "Conveyors",
        "sourcePack": "Factory Kit",
        "sourceFilename": "conveyor-stripe-junction-t.glb",
        "rawDimensions": [
            1,
            0.4,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-conveyor-stripe-part-end",
        "name": "Conveyor Stripe Part End",
        "category": "industrial",
        "subcategory": "Conveyors",
        "sourcePack": "Factory Kit",
        "sourceFilename": "conveyor-stripe-part-end.glb",
        "rawDimensions": [
            0.5,
            0.4,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-conveyor-stripe-part-middle",
        "name": "Conveyor Stripe Part Middle",
        "category": "industrial",
        "subcategory": "Conveyors",
        "sourcePack": "Factory Kit",
        "sourceFilename": "conveyor-stripe-part-middle.glb",
        "rawDimensions": [
            0.5,
            0.4,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-conveyor-stripe-sides-cross",
        "name": "Conveyor Stripe Sides Cross",
        "category": "industrial",
        "subcategory": "Conveyors",
        "sourcePack": "Factory Kit",
        "sourceFilename": "conveyor-stripe-sides-cross.glb",
        "rawDimensions": [
            1,
            0.4,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-conveyor-stripe-sides-junction-t",
        "name": "Conveyor Stripe Sides Junction T",
        "category": "industrial",
        "subcategory": "Conveyors",
        "sourcePack": "Factory Kit",
        "sourceFilename": "conveyor-stripe-sides-junction-t.glb",
        "rawDimensions": [
            1,
            0.4,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-conveyor-stripe-sides",
        "name": "Conveyor Stripe Sides",
        "category": "industrial",
        "subcategory": "Conveyors",
        "sourcePack": "Factory Kit",
        "sourceFilename": "conveyor-stripe-sides.glb",
        "rawDimensions": [
            1,
            0.4,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-conveyor-stripe",
        "name": "Conveyor Stripe",
        "category": "industrial",
        "subcategory": "Conveyors",
        "sourcePack": "Factory Kit",
        "sourceFilename": "conveyor-stripe.glb",
        "rawDimensions": [
            1,
            0.4,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-conveyor",
        "name": "Conveyor",
        "category": "industrial",
        "subcategory": "Conveyors",
        "sourcePack": "Factory Kit",
        "sourceFilename": "conveyor.glb",
        "rawDimensions": [
            1,
            0.4,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-crane-lift",
        "name": "Crane Lift",
        "category": "industrial",
        "subcategory": "Machines and Components",
        "sourcePack": "Factory Kit",
        "sourceFilename": "crane-lift.glb",
        "rawDimensions": [
            0.7167,
            2.5,
            0.7167
        ],
        "rawMinY": -2.25
    },
    {
        "id": "kenney-factory-kit-crane-magnet",
        "name": "Crane Magnet",
        "category": "industrial",
        "subcategory": "Machines and Components",
        "sourcePack": "Factory Kit",
        "sourceFilename": "crane-magnet.glb",
        "rawDimensions": [
            0.7167,
            0.9,
            0.7167
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-door-wide-closed",
        "name": "Door Wide Closed",
        "category": "industrial",
        "subcategory": "Machines and Components",
        "sourcePack": "Factory Kit",
        "sourceFilename": "door-wide-closed.glb",
        "rawDimensions": [
            1.8,
            1.6,
            0
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-door-wide-half",
        "name": "Door Wide Half",
        "category": "industrial",
        "subcategory": "Machines and Components",
        "sourcePack": "Factory Kit",
        "sourceFilename": "door-wide-half.glb",
        "rawDimensions": [
            1.8,
            1.2438,
            0.3
        ],
        "rawMinY": 0.3562
    },
    {
        "id": "kenney-factory-kit-door-wide-open",
        "name": "Door Wide Open",
        "category": "industrial",
        "subcategory": "Machines and Components",
        "sourcePack": "Factory Kit",
        "sourceFilename": "door-wide-open.glb",
        "rawDimensions": [
            1.8,
            0.7802,
            0.3
        ],
        "rawMinY": 0.8198
    },
    {
        "id": "kenney-factory-kit-door",
        "name": "Door",
        "category": "industrial",
        "subcategory": "Machines and Components",
        "sourcePack": "Factory Kit",
        "sourceFilename": "door.glb",
        "rawDimensions": [
            0.8,
            1.6,
            0.3
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-floor-large",
        "name": "Floor Large",
        "category": "industrial",
        "subcategory": "Platforms and Structures",
        "sourcePack": "Factory Kit",
        "sourceFilename": "floor-large.glb",
        "rawDimensions": [
            2,
            0,
            2
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-floor",
        "name": "Floor",
        "category": "industrial",
        "subcategory": "Platforms and Structures",
        "sourcePack": "Factory Kit",
        "sourceFilename": "floor.glb",
        "rawDimensions": [
            1,
            0,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-hopper-high-round",
        "name": "Hopper High Round",
        "category": "industrial",
        "subcategory": "Machines and Components",
        "sourcePack": "Factory Kit",
        "sourceFilename": "hopper-high-round.glb",
        "rawDimensions": [
            1.1182,
            1.5,
            1.1182
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-hopper-high-square",
        "name": "Hopper High Square",
        "category": "industrial",
        "subcategory": "Machines and Components",
        "sourcePack": "Factory Kit",
        "sourceFilename": "hopper-high-square.glb",
        "rawDimensions": [
            1.1172,
            1.5,
            1.1172
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-hopper-round",
        "name": "Hopper Round",
        "category": "industrial",
        "subcategory": "Machines and Components",
        "sourcePack": "Factory Kit",
        "sourceFilename": "hopper-round.glb",
        "rawDimensions": [
            1.1182,
            1,
            1.1182
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-hopper-square",
        "name": "Hopper Square",
        "category": "industrial",
        "subcategory": "Machines and Components",
        "sourcePack": "Factory Kit",
        "sourceFilename": "hopper-square.glb",
        "rawDimensions": [
            1.1172,
            1,
            1.1172
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-indicator-special-area",
        "name": "Indicator Special Area",
        "category": "industrial",
        "subcategory": "Machines and Components",
        "sourcePack": "Factory Kit",
        "sourceFilename": "indicator-special-area.glb",
        "rawDimensions": [
            1,
            0,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-indicator-special-arrow",
        "name": "Indicator Special Arrow",
        "category": "industrial",
        "subcategory": "Machines and Components",
        "sourcePack": "Factory Kit",
        "sourceFilename": "indicator-special-arrow.glb",
        "rawDimensions": [
            1,
            0,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-indicator-special-cross",
        "name": "Indicator Special Cross",
        "category": "industrial",
        "subcategory": "Machines and Components",
        "sourcePack": "Factory Kit",
        "sourceFilename": "indicator-special-cross.glb",
        "rawDimensions": [
            1,
            0,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-indicator-special-lines",
        "name": "Indicator Special Lines",
        "category": "industrial",
        "subcategory": "Machines and Components",
        "sourcePack": "Factory Kit",
        "sourceFilename": "indicator-special-lines.glb",
        "rawDimensions": [
            1,
            0,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-lever-double",
        "name": "Lever Double",
        "category": "industrial",
        "subcategory": "Machines and Components",
        "sourcePack": "Factory Kit",
        "sourceFilename": "lever-double.glb",
        "rawDimensions": [
            0.54,
            0.375,
            0.54
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-lever-single",
        "name": "Lever Single",
        "category": "industrial",
        "subcategory": "Machines and Components",
        "sourcePack": "Factory Kit",
        "sourceFilename": "lever-single.glb",
        "rawDimensions": [
            0.5,
            0.475,
            0.34
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-machine-bed",
        "name": "Machine Bed",
        "category": "industrial",
        "subcategory": "Machines and Components",
        "sourcePack": "Factory Kit",
        "sourceFilename": "machine-bed.glb",
        "rawDimensions": [
            2.35,
            1.2985,
            2.35
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-machine-connection-hole",
        "name": "Machine Connection Hole",
        "category": "industrial",
        "subcategory": "Machines and Components",
        "sourcePack": "Factory Kit",
        "sourceFilename": "machine-connection-hole.glb",
        "rawDimensions": [
            1.2,
            1.293,
            1.5
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-machine-connection-pipe",
        "name": "Machine Connection Pipe",
        "category": "industrial",
        "subcategory": "Pipes",
        "sourcePack": "Factory Kit",
        "sourceFilename": "machine-connection-pipe.glb",
        "rawDimensions": [
            1.2,
            1.75,
            1.5
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-machine-fortified",
        "name": "Machine Fortified",
        "category": "industrial",
        "subcategory": "Machines and Components",
        "sourcePack": "Factory Kit",
        "sourceFilename": "machine-fortified.glb",
        "rawDimensions": [
            1.2,
            1.3505,
            1.6
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-machine-window-bar",
        "name": "Machine Window Bar",
        "category": "industrial",
        "subcategory": "Machines and Components",
        "sourcePack": "Factory Kit",
        "sourceFilename": "machine-window-bar.glb",
        "rawDimensions": [
            1.2,
            1.2897,
            1.5
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-machine-window",
        "name": "Machine Window",
        "category": "industrial",
        "subcategory": "Machines and Components",
        "sourcePack": "Factory Kit",
        "sourceFilename": "machine-window.glb",
        "rawDimensions": [
            1.2,
            1.2897,
            1.5
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-oopi",
        "name": "Oopi",
        "category": "industrial",
        "subcategory": "Machines and Components",
        "sourcePack": "Factory Kit",
        "sourceFilename": "oopi.glb",
        "rawDimensions": [
            0.4218,
            0.5618,
            0.5324
        ],
        "rawMinY": 0.0236
    },
    {
        "id": "kenney-factory-kit-pipe-glass-large-bend",
        "name": "Pipe Glass Large Bend",
        "category": "industrial",
        "subcategory": "Pipes",
        "sourcePack": "Factory Kit",
        "sourceFilename": "pipe-glass-large-bend.glb",
        "rawDimensions": [
            1.9,
            1.0002,
            1.9
        ],
        "rawMinY": -0.0002
    },
    {
        "id": "kenney-factory-kit-pipe-glass-large-bump",
        "name": "Pipe Glass Large Bump",
        "category": "industrial",
        "subcategory": "Pipes",
        "sourcePack": "Factory Kit",
        "sourceFilename": "pipe-glass-large-bump.glb",
        "rawDimensions": [
            1,
            1,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-pipe-glass-large-cross",
        "name": "Pipe Glass Large Cross",
        "category": "industrial",
        "subcategory": "Pipes",
        "sourcePack": "Factory Kit",
        "sourceFilename": "pipe-glass-large-cross.glb",
        "rawDimensions": [
            2,
            2,
            1
        ],
        "rawMinY": -0.5
    },
    {
        "id": "kenney-factory-kit-pipe-glass-large-curve",
        "name": "Pipe Glass Large Curve",
        "category": "industrial",
        "subcategory": "Pipes",
        "sourcePack": "Factory Kit",
        "sourceFilename": "pipe-glass-large-curve.glb",
        "rawDimensions": [
            1.5021,
            1.0002,
            1.2464
        ],
        "rawMinY": -0.0002
    },
    {
        "id": "kenney-factory-kit-pipe-glass-large-junction",
        "name": "Pipe Glass Large Junction",
        "category": "industrial",
        "subcategory": "Pipes",
        "sourcePack": "Factory Kit",
        "sourceFilename": "pipe-glass-large-junction.glb",
        "rawDimensions": [
            2.0556,
            2.0556,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-pipe-glass-large-long",
        "name": "Pipe Glass Large Long",
        "category": "industrial",
        "subcategory": "Pipes",
        "sourcePack": "Factory Kit",
        "sourceFilename": "pipe-glass-large-long.glb",
        "rawDimensions": [
            2,
            1,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-pipe-glass-large-side",
        "name": "Pipe Glass Large Side",
        "category": "industrial",
        "subcategory": "Pipes",
        "sourcePack": "Factory Kit",
        "sourceFilename": "pipe-glass-large-side.glb",
        "rawDimensions": [
            2,
            1.5,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-pipe-glass-large-valve",
        "name": "Pipe Glass Large Valve",
        "category": "industrial",
        "subcategory": "Pipes",
        "sourcePack": "Factory Kit",
        "sourceFilename": "pipe-glass-large-valve.glb",
        "rawDimensions": [
            1,
            1,
            1.0156
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-pipe-glass-large",
        "name": "Pipe Glass Large",
        "category": "industrial",
        "subcategory": "Pipes",
        "sourcePack": "Factory Kit",
        "sourceFilename": "pipe-glass-large.glb",
        "rawDimensions": [
            1,
            1,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-pipe-large-bend",
        "name": "Pipe Large Bend",
        "category": "industrial",
        "subcategory": "Pipes",
        "sourcePack": "Factory Kit",
        "sourceFilename": "pipe-large-bend.glb",
        "rawDimensions": [
            1.9,
            1.0002,
            1.9
        ],
        "rawMinY": -0.0002
    },
    {
        "id": "kenney-factory-kit-pipe-large-bump",
        "name": "Pipe Large Bump",
        "category": "industrial",
        "subcategory": "Pipes",
        "sourcePack": "Factory Kit",
        "sourceFilename": "pipe-large-bump.glb",
        "rawDimensions": [
            1,
            1,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-pipe-large-cross",
        "name": "Pipe Large Cross",
        "category": "industrial",
        "subcategory": "Pipes",
        "sourcePack": "Factory Kit",
        "sourceFilename": "pipe-large-cross.glb",
        "rawDimensions": [
            2,
            2,
            1
        ],
        "rawMinY": -0.5
    },
    {
        "id": "kenney-factory-kit-pipe-large-curve",
        "name": "Pipe Large Curve",
        "category": "industrial",
        "subcategory": "Pipes",
        "sourcePack": "Factory Kit",
        "sourceFilename": "pipe-large-curve.glb",
        "rawDimensions": [
            1.5021,
            1.0002,
            1.2464
        ],
        "rawMinY": -0.0002
    },
    {
        "id": "kenney-factory-kit-pipe-large-junction",
        "name": "Pipe Large Junction",
        "category": "industrial",
        "subcategory": "Pipes",
        "sourcePack": "Factory Kit",
        "sourceFilename": "pipe-large-junction.glb",
        "rawDimensions": [
            2.0556,
            2.0556,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-pipe-large-long",
        "name": "Pipe Large Long",
        "category": "industrial",
        "subcategory": "Pipes",
        "sourcePack": "Factory Kit",
        "sourceFilename": "pipe-large-long.glb",
        "rawDimensions": [
            2,
            1,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-pipe-large-side",
        "name": "Pipe Large Side",
        "category": "industrial",
        "subcategory": "Pipes",
        "sourcePack": "Factory Kit",
        "sourceFilename": "pipe-large-side.glb",
        "rawDimensions": [
            2,
            1.5,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-pipe-large-valve",
        "name": "Pipe Large Valve",
        "category": "industrial",
        "subcategory": "Pipes",
        "sourcePack": "Factory Kit",
        "sourceFilename": "pipe-large-valve.glb",
        "rawDimensions": [
            1,
            1,
            1.0156
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-pipe-large",
        "name": "Pipe Large",
        "category": "industrial",
        "subcategory": "Pipes",
        "sourcePack": "Factory Kit",
        "sourceFilename": "pipe-large.glb",
        "rawDimensions": [
            1,
            1,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-piston-round",
        "name": "Piston Round",
        "category": "industrial",
        "subcategory": "Machines and Components",
        "sourcePack": "Factory Kit",
        "sourceFilename": "piston-round.glb",
        "rawDimensions": [
            1,
            1,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-piston-square",
        "name": "Piston Square",
        "category": "industrial",
        "subcategory": "Machines and Components",
        "sourcePack": "Factory Kit",
        "sourceFilename": "piston-square.glb",
        "rawDimensions": [
            1,
            1,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-piston-thin-round",
        "name": "Piston Thin Round",
        "category": "industrial",
        "subcategory": "Machines and Components",
        "sourcePack": "Factory Kit",
        "sourceFilename": "piston-thin-round.glb",
        "rawDimensions": [
            0.5,
            1,
            0.5
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-piston-thin-square",
        "name": "Piston Thin Square",
        "category": "industrial",
        "subcategory": "Machines and Components",
        "sourcePack": "Factory Kit",
        "sourceFilename": "piston-thin-square.glb",
        "rawDimensions": [
            0.5,
            1,
            0.5
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-robot-arm-b",
        "name": "Robot Arm B",
        "category": "industrial",
        "subcategory": "Machines and Components",
        "sourcePack": "Factory Kit",
        "sourceFilename": "robot-arm-b.glb",
        "rawDimensions": [
            1,
            3,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-scanner-high",
        "name": "Scanner High",
        "category": "industrial",
        "subcategory": "Machines and Components",
        "sourcePack": "Factory Kit",
        "sourceFilename": "scanner-high.glb",
        "rawDimensions": [
            0.484,
            1.27,
            1.774
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-scanner-low",
        "name": "Scanner Low",
        "category": "industrial",
        "subcategory": "Machines and Components",
        "sourcePack": "Factory Kit",
        "sourceFilename": "scanner-low.glb",
        "rawDimensions": [
            0.7,
            1.07,
            1.6
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-screen-flat",
        "name": "Screen Flat",
        "category": "industrial",
        "subcategory": "Machines and Components",
        "sourcePack": "Factory Kit",
        "sourceFilename": "screen-flat.glb",
        "rawDimensions": [
            1.2,
            0.7453,
            0.6448
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-screen-hanging-small",
        "name": "Screen Hanging Small",
        "category": "industrial",
        "subcategory": "Machines and Components",
        "sourcePack": "Factory Kit",
        "sourceFilename": "screen-hanging-small.glb",
        "rawDimensions": [
            0.6,
            0.6913,
            0.5766
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-screen-hanging-wide",
        "name": "Screen Hanging Wide",
        "category": "industrial",
        "subcategory": "Machines and Components",
        "sourcePack": "Factory Kit",
        "sourceFilename": "screen-hanging-wide.glb",
        "rawDimensions": [
            0.9,
            0.6913,
            0.5766
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-screen-panel-flat",
        "name": "Screen Panel Flat",
        "category": "industrial",
        "subcategory": "Machines and Components",
        "sourcePack": "Factory Kit",
        "sourceFilename": "screen-panel-flat.glb",
        "rawDimensions": [
            1.2,
            0.7453,
            0.7998
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-screen-panel-small",
        "name": "Screen Panel Small",
        "category": "industrial",
        "subcategory": "Machines and Components",
        "sourcePack": "Factory Kit",
        "sourceFilename": "screen-panel-small.glb",
        "rawDimensions": [
            0.6,
            0.9913,
            0.6572
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-screen-panel-wide",
        "name": "Screen Panel Wide",
        "category": "industrial",
        "subcategory": "Machines and Components",
        "sourcePack": "Factory Kit",
        "sourceFilename": "screen-panel-wide.glb",
        "rawDimensions": [
            1.2,
            0.9913,
            0.6572
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-screen-small",
        "name": "Screen Small",
        "category": "industrial",
        "subcategory": "Machines and Components",
        "sourcePack": "Factory Kit",
        "sourceFilename": "screen-small.glb",
        "rawDimensions": [
            0.6,
            0.9913,
            0.4992
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-screen-wide",
        "name": "Screen Wide",
        "category": "industrial",
        "subcategory": "Machines and Components",
        "sourcePack": "Factory Kit",
        "sourceFilename": "screen-wide.glb",
        "rawDimensions": [
            1.2,
            0.9913,
            0.4875
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-structure-corner-inner",
        "name": "Structure Corner Inner",
        "category": "industrial",
        "subcategory": "Platforms and Structures",
        "sourcePack": "Factory Kit",
        "sourceFilename": "structure-corner-inner.glb",
        "rawDimensions": [
            2,
            3,
            2
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-structure-corner-outer",
        "name": "Structure Corner Outer",
        "category": "industrial",
        "subcategory": "Platforms and Structures",
        "sourcePack": "Factory Kit",
        "sourceFilename": "structure-corner-outer.glb",
        "rawDimensions": [
            2,
            3,
            2
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-structure-doorway-wide",
        "name": "Structure Doorway Wide",
        "category": "industrial",
        "subcategory": "Platforms and Structures",
        "sourcePack": "Factory Kit",
        "sourceFilename": "structure-doorway-wide.glb",
        "rawDimensions": [
            2,
            3,
            2
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-structure-doorway",
        "name": "Structure Doorway",
        "category": "industrial",
        "subcategory": "Platforms and Structures",
        "sourcePack": "Factory Kit",
        "sourceFilename": "structure-doorway.glb",
        "rawDimensions": [
            1,
            3,
            2
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-structure-high",
        "name": "Structure High",
        "category": "industrial",
        "subcategory": "Platforms and Structures",
        "sourcePack": "Factory Kit",
        "sourceFilename": "structure-high.glb",
        "rawDimensions": [
            0.3,
            1.5,
            1.1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-structure-medium",
        "name": "Structure Medium",
        "category": "industrial",
        "subcategory": "Platforms and Structures",
        "sourcePack": "Factory Kit",
        "sourceFilename": "structure-medium.glb",
        "rawDimensions": [
            0.3,
            1,
            1.1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-structure-short",
        "name": "Structure Short",
        "category": "industrial",
        "subcategory": "Platforms and Structures",
        "sourcePack": "Factory Kit",
        "sourceFilename": "structure-short.glb",
        "rawDimensions": [
            0.3,
            0.5,
            1.1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-structure-tall",
        "name": "Structure Tall",
        "category": "industrial",
        "subcategory": "Platforms and Structures",
        "sourcePack": "Factory Kit",
        "sourceFilename": "structure-tall.glb",
        "rawDimensions": [
            0.3,
            2,
            1.1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-structure-wall",
        "name": "Structure Wall",
        "category": "industrial",
        "subcategory": "Platforms and Structures",
        "sourcePack": "Factory Kit",
        "sourceFilename": "structure-wall.glb",
        "rawDimensions": [
            1,
            3,
            2
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-structure-window-wide",
        "name": "Structure Window Wide",
        "category": "industrial",
        "subcategory": "Platforms and Structures",
        "sourcePack": "Factory Kit",
        "sourceFilename": "structure-window-wide.glb",
        "rawDimensions": [
            2,
            3,
            2
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-structure-window",
        "name": "Structure Window",
        "category": "industrial",
        "subcategory": "Platforms and Structures",
        "sourcePack": "Factory Kit",
        "sourceFilename": "structure-window.glb",
        "rawDimensions": [
            1,
            3,
            2
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-structure-yellow-high",
        "name": "Structure Yellow High",
        "category": "industrial",
        "subcategory": "Platforms and Structures",
        "sourcePack": "Factory Kit",
        "sourceFilename": "structure-yellow-high.glb",
        "rawDimensions": [
            0.3,
            1.5,
            1.1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-structure-yellow-medium",
        "name": "Structure Yellow Medium",
        "category": "industrial",
        "subcategory": "Platforms and Structures",
        "sourcePack": "Factory Kit",
        "sourceFilename": "structure-yellow-medium.glb",
        "rawDimensions": [
            0.3,
            1,
            1.1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-structure-yellow-short",
        "name": "Structure Yellow Short",
        "category": "industrial",
        "subcategory": "Platforms and Structures",
        "sourcePack": "Factory Kit",
        "sourceFilename": "structure-yellow-short.glb",
        "rawDimensions": [
            0.3,
            0.5,
            1.1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-structure-yellow-tall",
        "name": "Structure Yellow Tall",
        "category": "industrial",
        "subcategory": "Platforms and Structures",
        "sourcePack": "Factory Kit",
        "sourceFilename": "structure-yellow-tall.glb",
        "rawDimensions": [
            0.3,
            2,
            1.1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-top-large-checkerboard",
        "name": "Top Large Checkerboard",
        "category": "industrial",
        "subcategory": "Platforms and Structures",
        "sourcePack": "Factory Kit",
        "sourceFilename": "top-large-checkerboard.glb",
        "rawDimensions": [
            2,
            0,
            2
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-top-large",
        "name": "Top Large",
        "category": "industrial",
        "subcategory": "Platforms and Structures",
        "sourcePack": "Factory Kit",
        "sourceFilename": "top-large.glb",
        "rawDimensions": [
            2,
            0,
            2
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-top",
        "name": "Top",
        "category": "industrial",
        "subcategory": "Platforms and Structures",
        "sourcePack": "Factory Kit",
        "sourceFilename": "top.glb",
        "rawDimensions": [
            1,
            0,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-warning-orange",
        "name": "Warning Orange",
        "category": "industrial",
        "subcategory": "Machines and Components",
        "sourcePack": "Factory Kit",
        "sourceFilename": "warning-orange.glb",
        "rawDimensions": [
            0.4,
            1.2904,
            0.4
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-factory-kit-warning-traffic",
        "name": "Warning Traffic",
        "category": "industrial",
        "subcategory": "Machines and Components",
        "sourcePack": "Factory Kit",
        "sourceFilename": "warning-traffic.glb",
        "rawDimensions": [
            0.4,
            1.5511,
            0.4
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-building-corner-bottom",
        "name": "Building Corner Bottom",
        "category": "buildings",
        "subcategory": "Building Modules",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "building-corner-bottom.glb",
        "rawDimensions": [
            1,
            0.625,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-building-corner-top",
        "name": "Building Corner Top",
        "category": "buildings",
        "subcategory": "Building Modules",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "building-corner-top.glb",
        "rawDimensions": [
            1,
            0.625,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-building-corner-window-middle",
        "name": "Building Corner Window Middle",
        "category": "street-furniture",
        "subcategory": "Windows and Doors",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "building-corner-window-middle.glb",
        "rawDimensions": [
            1,
            0.625,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-building-corner-window-narrow",
        "name": "Building Corner Window Narrow",
        "category": "street-furniture",
        "subcategory": "Windows and Doors",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "building-corner-window-narrow.glb",
        "rawDimensions": [
            1,
            0.625,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-building-corner-window-sill",
        "name": "Building Corner Window Sill",
        "category": "street-furniture",
        "subcategory": "Windows and Doors",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "building-corner-window-sill.glb",
        "rawDimensions": [
            1,
            0.625,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-building-corner-window-top-round",
        "name": "Building Corner Window Top Round",
        "category": "street-furniture",
        "subcategory": "Windows and Doors",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "building-corner-window-top-round.glb",
        "rawDimensions": [
            1,
            0.625,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-building-corner-window-top-square",
        "name": "Building Corner Window Top Square",
        "category": "street-furniture",
        "subcategory": "Windows and Doors",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "building-corner-window-top-square.glb",
        "rawDimensions": [
            1,
            0.625,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-building-corner-window",
        "name": "Building Corner Window",
        "category": "street-furniture",
        "subcategory": "Windows and Doors",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "building-corner-window.glb",
        "rawDimensions": [
            1,
            0.625,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-building-corner",
        "name": "Building Corner",
        "category": "buildings",
        "subcategory": "Building Modules",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "building-corner.glb",
        "rawDimensions": [
            1,
            0.625,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-building-door-window-narrow",
        "name": "Building Door Window Narrow",
        "category": "street-furniture",
        "subcategory": "Windows and Doors",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "building-door-window-narrow.glb",
        "rawDimensions": [
            1,
            0.625,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-building-door-window",
        "name": "Building Door Window",
        "category": "street-furniture",
        "subcategory": "Windows and Doors",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "building-door-window.glb",
        "rawDimensions": [
            1,
            0.625,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-building-door",
        "name": "Building Door",
        "category": "street-furniture",
        "subcategory": "Windows and Doors",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "building-door.glb",
        "rawDimensions": [
            1,
            0.625,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-building-edges-door",
        "name": "Building Edges Door",
        "category": "street-furniture",
        "subcategory": "Windows and Doors",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "building-edges-door.glb",
        "rawDimensions": [
            1,
            0.625,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-building-sample-house-b",
        "name": "Building Sample House B",
        "category": "buildings",
        "subcategory": "Building Modules",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "building-sample-house-b.glb",
        "rawDimensions": [
            1.0913,
            1.9813,
            2.2
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-building-sample-house-c",
        "name": "Building Sample House C",
        "category": "buildings",
        "subcategory": "Building Modules",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "building-sample-house-c.glb",
        "rawDimensions": [
            2,
            1.9813,
            2.2
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-building-sample-tower-b",
        "name": "Building Sample Tower B",
        "category": "buildings",
        "subcategory": "Building Modules",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "building-sample-tower-b.glb",
        "rawDimensions": [
            1.1,
            1.8875,
            1.25
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-building-sample-tower-c",
        "name": "Building Sample Tower C",
        "category": "buildings",
        "subcategory": "Building Modules",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "building-sample-tower-c.glb",
        "rawDimensions": [
            1.1,
            3.1375,
            1.275
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-building-sample-tower-d",
        "name": "Building Sample Tower D",
        "category": "buildings",
        "subcategory": "Building Modules",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "building-sample-tower-d.glb",
        "rawDimensions": [
            1.1,
            3.7625,
            1.1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-building-steps-narrow-windows-round",
        "name": "Building Steps Narrow Windows Round",
        "category": "street-furniture",
        "subcategory": "Windows and Doors",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "building-steps-narrow-windows-round.glb",
        "rawDimensions": [
            1,
            0.8375,
            1.2
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-building-steps-narrow-windows",
        "name": "Building Steps Narrow Windows",
        "category": "street-furniture",
        "subcategory": "Windows and Doors",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "building-steps-narrow-windows.glb",
        "rawDimensions": [
            1,
            0.8375,
            1.2
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-building-steps-narrow",
        "name": "Building Steps Narrow",
        "category": "buildings",
        "subcategory": "Building Modules",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "building-steps-narrow.glb",
        "rawDimensions": [
            1,
            0.8375,
            1.2
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-building-steps-wide",
        "name": "Building Steps Wide",
        "category": "buildings",
        "subcategory": "Building Modules",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "building-steps-wide.glb",
        "rawDimensions": [
            1,
            0.8375,
            1.2
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-building-window-awnings",
        "name": "Building Window Awnings",
        "category": "street-furniture",
        "subcategory": "Windows and Doors",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "building-window-awnings.glb",
        "rawDimensions": [
            1,
            0.625,
            1.1283
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-building-window-balcony",
        "name": "Building Window Balcony",
        "category": "street-furniture",
        "subcategory": "Windows and Doors",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "building-window-balcony.glb",
        "rawDimensions": [
            1,
            0.625,
            1.15
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-building-window-door-window-round",
        "name": "Building Window Door Window Round",
        "category": "street-furniture",
        "subcategory": "Windows and Doors",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "building-window-door-window-round.glb",
        "rawDimensions": [
            1,
            0.625,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-building-window-door-window",
        "name": "Building Window Door Window",
        "category": "street-furniture",
        "subcategory": "Windows and Doors",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "building-window-door-window.glb",
        "rawDimensions": [
            1,
            0.625,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-building-window-large-left",
        "name": "Building Window Large Left",
        "category": "street-furniture",
        "subcategory": "Windows and Doors",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "building-window-large-left.glb",
        "rawDimensions": [
            1,
            0.625,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-building-window-large-middle",
        "name": "Building Window Large Middle",
        "category": "street-furniture",
        "subcategory": "Windows and Doors",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "building-window-large-middle.glb",
        "rawDimensions": [
            1,
            0.625,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-building-window-large-right",
        "name": "Building Window Large Right",
        "category": "street-furniture",
        "subcategory": "Windows and Doors",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "building-window-large-right.glb",
        "rawDimensions": [
            1,
            0.625,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-building-window-large",
        "name": "Building Window Large",
        "category": "street-furniture",
        "subcategory": "Windows and Doors",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "building-window-large.glb",
        "rawDimensions": [
            1,
            0.625,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-building-window-left-sill",
        "name": "Building Window Left Sill",
        "category": "street-furniture",
        "subcategory": "Windows and Doors",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "building-window-left-sill.glb",
        "rawDimensions": [
            1,
            0.625,
            1.05
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-building-window-left",
        "name": "Building Window Left",
        "category": "street-furniture",
        "subcategory": "Windows and Doors",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "building-window-left.glb",
        "rawDimensions": [
            1,
            0.625,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-building-window-right-sill",
        "name": "Building Window Right Sill",
        "category": "street-furniture",
        "subcategory": "Windows and Doors",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "building-window-right-sill.glb",
        "rawDimensions": [
            1,
            0.625,
            1.05
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-building-window-right",
        "name": "Building Window Right",
        "category": "street-furniture",
        "subcategory": "Windows and Doors",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "building-window-right.glb",
        "rawDimensions": [
            1,
            0.625,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-building-window-sill",
        "name": "Building Window Sill",
        "category": "street-furniture",
        "subcategory": "Windows and Doors",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "building-window-sill.glb",
        "rawDimensions": [
            1,
            0.625,
            1.05
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-building-window-wide-sill",
        "name": "Building Window Wide Sill",
        "category": "street-furniture",
        "subcategory": "Windows and Doors",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "building-window-wide-sill.glb",
        "rawDimensions": [
            1,
            0.625,
            1.05
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-building-window-wide",
        "name": "Building Window Wide",
        "category": "street-furniture",
        "subcategory": "Windows and Doors",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "building-window-wide.glb",
        "rawDimensions": [
            1,
            0.625,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-building-window",
        "name": "Building Window",
        "category": "street-furniture",
        "subcategory": "Windows and Doors",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "building-window.glb",
        "rawDimensions": [
            1,
            0.625,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-building-windows-high-middle",
        "name": "Building Windows High Middle",
        "category": "street-furniture",
        "subcategory": "Windows and Doors",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "building-windows-high-middle.glb",
        "rawDimensions": [
            1,
            0.625,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-building-windows-high-top-round",
        "name": "Building Windows High Top Round",
        "category": "street-furniture",
        "subcategory": "Windows and Doors",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "building-windows-high-top-round.glb",
        "rawDimensions": [
            1,
            0.625,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-building-windows-high-top-square",
        "name": "Building Windows High Top Square",
        "category": "street-furniture",
        "subcategory": "Windows and Doors",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "building-windows-high-top-square.glb",
        "rawDimensions": [
            1,
            0.625,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-building-windows-round",
        "name": "Building Windows Round",
        "category": "street-furniture",
        "subcategory": "Windows and Doors",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "building-windows-round.glb",
        "rawDimensions": [
            1,
            0.625,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-building-windows-sills-round",
        "name": "Building Windows Sills Round",
        "category": "street-furniture",
        "subcategory": "Windows and Doors",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "building-windows-sills-round.glb",
        "rawDimensions": [
            1,
            0.625,
            1.05
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-building-windows-sills",
        "name": "Building Windows Sills",
        "category": "street-furniture",
        "subcategory": "Windows and Doors",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "building-windows-sills.glb",
        "rawDimensions": [
            1,
            0.625,
            1.05
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-building-windows",
        "name": "Building Windows",
        "category": "street-furniture",
        "subcategory": "Windows and Doors",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "building-windows.glb",
        "rawDimensions": [
            1,
            0.625,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-detail-ac-a",
        "name": "Detail Ac A",
        "category": "street-furniture",
        "subcategory": "Building Modules",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "detail-ac-a.glb",
        "rawDimensions": [
            0.24,
            0.1062,
            0.24
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-detail-ac-b",
        "name": "Detail Ac B",
        "category": "street-furniture",
        "subcategory": "Building Modules",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "detail-ac-b.glb",
        "rawDimensions": [
            0.31,
            0.225,
            0.125
        ],
        "rawMinY": -0.025
    },
    {
        "id": "kenney-modular-buildings-door-brown-glass",
        "name": "Door Brown Glass",
        "category": "street-furniture",
        "subcategory": "Windows and Doors",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "door-brown-glass.glb",
        "rawDimensions": [
            0.25,
            0.5,
            0.05
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-door-brown-window",
        "name": "Door Brown Window",
        "category": "street-furniture",
        "subcategory": "Windows and Doors",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "door-brown-window.glb",
        "rawDimensions": [
            0.25,
            0.5,
            0.05
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-door-brown",
        "name": "Door Brown",
        "category": "street-furniture",
        "subcategory": "Windows and Doors",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "door-brown.glb",
        "rawDimensions": [
            0.25,
            0.5,
            0.05
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-door-white-glass",
        "name": "Door White Glass",
        "category": "street-furniture",
        "subcategory": "Windows and Doors",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "door-white-glass.glb",
        "rawDimensions": [
            0.25,
            0.5,
            0.05
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-door-white-window",
        "name": "Door White Window",
        "category": "street-furniture",
        "subcategory": "Windows and Doors",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "door-white-window.glb",
        "rawDimensions": [
            0.25,
            0.5,
            0.05
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-door-white",
        "name": "Door White",
        "category": "street-furniture",
        "subcategory": "Windows and Doors",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "door-white.glb",
        "rawDimensions": [
            0.25,
            0.5,
            0.05
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-roof-flat-awning-a",
        "name": "Roof Flat Awning A",
        "category": "buildings",
        "subcategory": "Roofs",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "roof-flat-awning-a.glb",
        "rawDimensions": [
            1,
            0.2125,
            1.11
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-roof-flat-awning-b",
        "name": "Roof Flat Awning B",
        "category": "buildings",
        "subcategory": "Roofs",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "roof-flat-awning-b.glb",
        "rawDimensions": [
            1,
            0.2125,
            1.225
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-roof-flat-awning-c",
        "name": "Roof Flat Awning C",
        "category": "buildings",
        "subcategory": "Roofs",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "roof-flat-awning-c.glb",
        "rawDimensions": [
            1,
            0.2125,
            1.225
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-roof-flat-border-center-corner",
        "name": "Roof Flat Border Center Corner",
        "category": "buildings",
        "subcategory": "Roofs",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "roof-flat-border-center-corner.glb",
        "rawDimensions": [
            1,
            0.2125,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-roof-flat-border-center",
        "name": "Roof Flat Border Center",
        "category": "buildings",
        "subcategory": "Roofs",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "roof-flat-border-center.glb",
        "rawDimensions": [
            1,
            0.2125,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-roof-flat-border-corner-slanted-passage",
        "name": "Roof Flat Border Corner Slanted Passage",
        "category": "buildings",
        "subcategory": "Roofs",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "roof-flat-border-corner-slanted-passage.glb",
        "rawDimensions": [
            1,
            0.2125,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-roof-flat-border-corner-slanted",
        "name": "Roof Flat Border Corner Slanted",
        "category": "buildings",
        "subcategory": "Roofs",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "roof-flat-border-corner-slanted.glb",
        "rawDimensions": [
            1,
            0.2125,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-roof-flat-border-corner",
        "name": "Roof Flat Border Corner",
        "category": "buildings",
        "subcategory": "Roofs",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "roof-flat-border-corner.glb",
        "rawDimensions": [
            1,
            0.2125,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-roof-flat-border-end",
        "name": "Roof Flat Border End",
        "category": "buildings",
        "subcategory": "Roofs",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "roof-flat-border-end.glb",
        "rawDimensions": [
            1,
            0.2125,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-roof-flat-border-side",
        "name": "Roof Flat Border Side",
        "category": "buildings",
        "subcategory": "Roofs",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "roof-flat-border-side.glb",
        "rawDimensions": [
            1,
            0.2125,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-roof-flat-border-straight",
        "name": "Roof Flat Border Straight",
        "category": "buildings",
        "subcategory": "Roofs",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "roof-flat-border-straight.glb",
        "rawDimensions": [
            1,
            0.2125,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-roof-flat-center",
        "name": "Roof Flat Center",
        "category": "buildings",
        "subcategory": "Roofs",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "roof-flat-center.glb",
        "rawDimensions": [
            1,
            0.1062,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-roof-flat-corner-high",
        "name": "Roof Flat Corner High",
        "category": "buildings",
        "subcategory": "Roofs",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "roof-flat-corner-high.glb",
        "rawDimensions": [
            1,
            0.2125,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-roof-flat-corner",
        "name": "Roof Flat Corner",
        "category": "buildings",
        "subcategory": "Roofs",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "roof-flat-corner.glb",
        "rawDimensions": [
            1,
            0.1062,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-roof-flat-detail-a",
        "name": "Roof Flat Detail A",
        "category": "street-furniture",
        "subcategory": "Roofs",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "roof-flat-detail-a.glb",
        "rawDimensions": [
            1,
            0.2125,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-roof-flat-detail-b",
        "name": "Roof Flat Detail B",
        "category": "street-furniture",
        "subcategory": "Roofs",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "roof-flat-detail-b.glb",
        "rawDimensions": [
            1,
            0.2125,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-roof-flat-detail-c",
        "name": "Roof Flat Detail C",
        "category": "street-furniture",
        "subcategory": "Roofs",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "roof-flat-detail-c.glb",
        "rawDimensions": [
            1,
            0.2125,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-roof-flat-detail-d",
        "name": "Roof Flat Detail D",
        "category": "street-furniture",
        "subcategory": "Roofs",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "roof-flat-detail-d.glb",
        "rawDimensions": [
            1,
            0.2125,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-roof-flat-top",
        "name": "Roof Flat Top",
        "category": "buildings",
        "subcategory": "Roofs",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "roof-flat-top.glb",
        "rawDimensions": [
            1.1,
            0.2125,
            1.1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-roof-gable-corner",
        "name": "Roof Gable Corner",
        "category": "buildings",
        "subcategory": "Roofs",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "roof-gable-corner.glb",
        "rawDimensions": [
            1.0456,
            0.5188,
            1.0456
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-roof-gable-end",
        "name": "Roof Gable End",
        "category": "buildings",
        "subcategory": "Roofs",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "roof-gable-end.glb",
        "rawDimensions": [
            1.0913,
            0.5188,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-roof-gable",
        "name": "Roof Gable",
        "category": "buildings",
        "subcategory": "Roofs",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "roof-gable.glb",
        "rawDimensions": [
            1.0913,
            0.5188,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-roof-slanted-corner-a",
        "name": "Roof Slanted Corner A",
        "category": "buildings",
        "subcategory": "Roofs",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "roof-slanted-corner-a.glb",
        "rawDimensions": [
            1.1392,
            0.782,
            1.1392
        ],
        "rawMinY": -0.057
    },
    {
        "id": "kenney-modular-buildings-roof-slanted-corner-b",
        "name": "Roof Slanted Corner B",
        "category": "buildings",
        "subcategory": "Roofs",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "roof-slanted-corner-b.glb",
        "rawDimensions": [
            1.1392,
            0.782,
            1.1392
        ],
        "rawMinY": -0.057
    },
    {
        "id": "kenney-modular-buildings-roof-slanted-corner-c",
        "name": "Roof Slanted Corner C",
        "category": "buildings",
        "subcategory": "Roofs",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "roof-slanted-corner-c.glb",
        "rawDimensions": [
            1.1392,
            0.782,
            1.1392
        ],
        "rawMinY": -0.057
    },
    {
        "id": "kenney-modular-buildings-roof-slanted-corner-inner",
        "name": "Roof Slanted Corner Inner",
        "category": "buildings",
        "subcategory": "Roofs",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "roof-slanted-corner-inner.glb",
        "rawDimensions": [
            1,
            0.725,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-roof-slanted-detail",
        "name": "Roof Slanted Detail",
        "category": "street-furniture",
        "subcategory": "Roofs",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "roof-slanted-detail.glb",
        "rawDimensions": [
            1,
            0.782,
            1.1392
        ],
        "rawMinY": -0.057
    },
    {
        "id": "kenney-modular-buildings-roof-slanted-flat",
        "name": "Roof Slanted Flat",
        "category": "buildings",
        "subcategory": "Roofs",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "roof-slanted-flat.glb",
        "rawDimensions": [
            1,
            0.1062,
            1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-roof-slanted-window",
        "name": "Roof Slanted Window",
        "category": "street-furniture",
        "subcategory": "Windows and Doors",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "roof-slanted-window.glb",
        "rawDimensions": [
            1,
            0.782,
            1.1392
        ],
        "rawMinY": -0.057
    },
    {
        "id": "kenney-modular-buildings-roof-slanted",
        "name": "Roof Slanted",
        "category": "buildings",
        "subcategory": "Roofs",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "roof-slanted.glb",
        "rawDimensions": [
            1,
            0.782,
            1.1392
        ],
        "rawMinY": -0.057
    },
    {
        "id": "kenney-modular-buildings-window-brown-detailed",
        "name": "Window Brown Detailed",
        "category": "street-furniture",
        "subcategory": "Windows and Doors",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "window-brown-detailed.glb",
        "rawDimensions": [
            0.3125,
            0.38,
            0.05
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-window-brown-large",
        "name": "Window Brown Large",
        "category": "street-furniture",
        "subcategory": "Windows and Doors",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "window-brown-large.glb",
        "rawDimensions": [
            0.375,
            0.5,
            0.05
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-window-brown-narrow",
        "name": "Window Brown Narrow",
        "category": "street-furniture",
        "subcategory": "Windows and Doors",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "window-brown-narrow.glb",
        "rawDimensions": [
            0.1875,
            0.4219,
            0.05
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-window-brown-round-low",
        "name": "Window Brown Round Low",
        "category": "street-furniture",
        "subcategory": "Windows and Doors",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "window-brown-round-low.glb",
        "rawDimensions": [
            0.3125,
            0.3462,
            0.05
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-window-brown-round-middle",
        "name": "Window Brown Round Middle",
        "category": "street-furniture",
        "subcategory": "Windows and Doors",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "window-brown-round-middle.glb",
        "rawDimensions": [
            0.3125,
            0.625,
            0.05
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-window-brown-round-narrow",
        "name": "Window Brown Round Narrow",
        "category": "street-furniture",
        "subcategory": "Windows and Doors",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "window-brown-round-narrow.glb",
        "rawDimensions": [
            0.1875,
            0.4219,
            0.05
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-window-brown-round-top",
        "name": "Window Brown Round Top",
        "category": "street-furniture",
        "subcategory": "Windows and Doors",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "window-brown-round-top.glb",
        "rawDimensions": [
            0.3125,
            0.4662,
            0.05
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-window-brown-round-wide",
        "name": "Window Brown Round Wide",
        "category": "street-furniture",
        "subcategory": "Windows and Doors",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "window-brown-round-wide.glb",
        "rawDimensions": [
            0.3125,
            0.4662,
            0.05
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-window-brown-tall",
        "name": "Window Brown Tall",
        "category": "street-furniture",
        "subcategory": "Windows and Doors",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "window-brown-tall.glb",
        "rawDimensions": [
            0.3125,
            0.5,
            0.05
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-window-brown-wide",
        "name": "Window Brown Wide",
        "category": "street-furniture",
        "subcategory": "Windows and Doors",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "window-brown-wide.glb",
        "rawDimensions": [
            0.75,
            0.38,
            0.05
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-window-brown",
        "name": "Window Brown",
        "category": "street-furniture",
        "subcategory": "Windows and Doors",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "window-brown.glb",
        "rawDimensions": [
            0.3125,
            0.38,
            0.05
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-window-white-detailed",
        "name": "Window White Detailed",
        "category": "street-furniture",
        "subcategory": "Windows and Doors",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "window-white-detailed.glb",
        "rawDimensions": [
            0.3125,
            0.38,
            0.05
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-window-white-large",
        "name": "Window White Large",
        "category": "street-furniture",
        "subcategory": "Windows and Doors",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "window-white-large.glb",
        "rawDimensions": [
            0.375,
            0.5,
            0.05
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-window-white-narrow",
        "name": "Window White Narrow",
        "category": "street-furniture",
        "subcategory": "Windows and Doors",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "window-white-narrow.glb",
        "rawDimensions": [
            0.1875,
            0.4219,
            0.05
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-window-white-round-low",
        "name": "Window White Round Low",
        "category": "street-furniture",
        "subcategory": "Windows and Doors",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "window-white-round-low.glb",
        "rawDimensions": [
            0.3125,
            0.3462,
            0.05
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-window-white-round-middle",
        "name": "Window White Round Middle",
        "category": "street-furniture",
        "subcategory": "Windows and Doors",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "window-white-round-middle.glb",
        "rawDimensions": [
            0.3125,
            0.625,
            0.05
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-window-white-round-narrow",
        "name": "Window White Round Narrow",
        "category": "street-furniture",
        "subcategory": "Windows and Doors",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "window-white-round-narrow.glb",
        "rawDimensions": [
            0.1875,
            0.4219,
            0.05
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-window-white-round-top",
        "name": "Window White Round Top",
        "category": "street-furniture",
        "subcategory": "Windows and Doors",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "window-white-round-top.glb",
        "rawDimensions": [
            0.3125,
            0.4662,
            0.05
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-window-white-round-wide",
        "name": "Window White Round Wide",
        "category": "street-furniture",
        "subcategory": "Windows and Doors",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "window-white-round-wide.glb",
        "rawDimensions": [
            0.3125,
            0.4662,
            0.05
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-window-white-tall",
        "name": "Window White Tall",
        "category": "street-furniture",
        "subcategory": "Windows and Doors",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "window-white-tall.glb",
        "rawDimensions": [
            0.3125,
            0.5,
            0.05
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-window-white-wide",
        "name": "Window White Wide",
        "category": "street-furniture",
        "subcategory": "Windows and Doors",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "window-white-wide.glb",
        "rawDimensions": [
            0.75,
            0.38,
            0.05
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-modular-buildings-window-white",
        "name": "Window White",
        "category": "street-furniture",
        "subcategory": "Windows and Doors",
        "sourcePack": "Modular Buildings",
        "sourceFilename": "window-white.glb",
        "rawDimensions": [
            0.3125,
            0.38,
            0.05
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-car-kit-ambulance",
        "name": "Ambulance",
        "category": "vehicles",
        "subcategory": "Vehicles",
        "sourcePack": "Car Kit",
        "sourceFilename": "ambulance.glb",
        "rawDimensions": [
            1.5,
            1.8,
            3.25
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-car-kit-box",
        "name": "Box",
        "category": "street-furniture",
        "subcategory": "Vehicles",
        "sourcePack": "Car Kit",
        "sourceFilename": "box.glb",
        "rawDimensions": [
            0.715,
            0.715,
            0.715
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-car-kit-cone-flat",
        "name": "Cone Flat",
        "category": "street-furniture",
        "subcategory": "Vehicles",
        "sourcePack": "Car Kit",
        "sourceFilename": "cone-flat.glb",
        "rawDimensions": [
            0.4762,
            0.281,
            0.4762
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-car-kit-cone",
        "name": "Cone",
        "category": "street-furniture",
        "subcategory": "Vehicles",
        "sourcePack": "Car Kit",
        "sourceFilename": "cone.glb",
        "rawDimensions": [
            0.4762,
            0.5952,
            0.4762
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-car-kit-debris-bolt",
        "name": "Debris Bolt",
        "category": "street-furniture",
        "subcategory": "Debris",
        "sourcePack": "Car Kit",
        "sourceFilename": "debris-bolt.glb",
        "rawDimensions": [
            0.1732,
            0.26,
            0.2
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-car-kit-debris-bumper",
        "name": "Debris Bumper",
        "category": "street-furniture",
        "subcategory": "Debris",
        "sourcePack": "Car Kit",
        "sourceFilename": "debris-bumper.glb",
        "rawDimensions": [
            1.3,
            0.4,
            0.45
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-car-kit-debris-door-window",
        "name": "Debris Door Window",
        "category": "street-furniture",
        "subcategory": "Debris",
        "sourcePack": "Car Kit",
        "sourceFilename": "debris-door-window.glb",
        "rawDimensions": [
            0.188,
            0.9,
            0.8
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-car-kit-debris-door",
        "name": "Debris Door",
        "category": "street-furniture",
        "subcategory": "Debris",
        "sourcePack": "Car Kit",
        "sourceFilename": "debris-door.glb",
        "rawDimensions": [
            0.188,
            0.9,
            0.8
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-car-kit-debris-drivetrain-axle",
        "name": "Debris Drivetrain Axle",
        "category": "street-furniture",
        "subcategory": "Debris",
        "sourcePack": "Car Kit",
        "sourceFilename": "debris-drivetrain-axle.glb",
        "rawDimensions": [
            1.2041,
            0.296,
            0.348
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-car-kit-debris-drivetrain",
        "name": "Debris Drivetrain",
        "category": "street-furniture",
        "subcategory": "Debris",
        "sourcePack": "Car Kit",
        "sourceFilename": "debris-drivetrain.glb",
        "rawDimensions": [
            1.2041,
            0.296,
            1.92
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-car-kit-debris-nut",
        "name": "Debris Nut",
        "category": "street-furniture",
        "subcategory": "Debris",
        "sourcePack": "Car Kit",
        "sourceFilename": "debris-nut.glb",
        "rawDimensions": [
            0.1732,
            0.1,
            0.2
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-car-kit-debris-plate-a",
        "name": "Debris Plate A",
        "category": "street-furniture",
        "subcategory": "Debris",
        "sourcePack": "Car Kit",
        "sourceFilename": "debris-plate-a.glb",
        "rawDimensions": [
            0.9,
            0.1,
            0.9
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-car-kit-debris-plate-b",
        "name": "Debris Plate B",
        "category": "street-furniture",
        "subcategory": "Debris",
        "sourcePack": "Car Kit",
        "sourceFilename": "debris-plate-b.glb",
        "rawDimensions": [
            0.9,
            0.2,
            0.9
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-car-kit-debris-plate-small-a",
        "name": "Debris Plate Small A",
        "category": "street-furniture",
        "subcategory": "Debris",
        "sourcePack": "Car Kit",
        "sourceFilename": "debris-plate-small-a.glb",
        "rawDimensions": [
            0.45,
            0.1,
            0.45
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-car-kit-debris-plate-small-b",
        "name": "Debris Plate Small B",
        "category": "street-furniture",
        "subcategory": "Debris",
        "sourcePack": "Car Kit",
        "sourceFilename": "debris-plate-small-b.glb",
        "rawDimensions": [
            0.45,
            0.2,
            0.45
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-car-kit-debris-spoiler-a",
        "name": "Debris Spoiler A",
        "category": "street-furniture",
        "subcategory": "Debris",
        "sourcePack": "Car Kit",
        "sourceFilename": "debris-spoiler-a.glb",
        "rawDimensions": [
            1.1,
            0.3,
            0.2374
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-car-kit-debris-spoiler-b",
        "name": "Debris Spoiler B",
        "category": "street-furniture",
        "subcategory": "Debris",
        "sourcePack": "Car Kit",
        "sourceFilename": "debris-spoiler-b.glb",
        "rawDimensions": [
            1,
            0.35,
            0.3374
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-car-kit-debris-tire",
        "name": "Debris Tire",
        "category": "street-furniture",
        "subcategory": "Wheels and Parts",
        "sourcePack": "Car Kit",
        "sourceFilename": "debris-tire.glb",
        "rawDimensions": [
            0.35,
            0.6,
            0.6
        ],
        "rawMinY": -0.3
    },
    {
        "id": "kenney-car-kit-delivery-flat",
        "name": "Delivery Flat",
        "category": "vehicles",
        "subcategory": "Vehicles",
        "sourcePack": "Car Kit",
        "sourceFilename": "delivery-flat.glb",
        "rawDimensions": [
            1.5,
            1.35,
            3.25
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-car-kit-firetruck",
        "name": "Firetruck",
        "category": "vehicles",
        "subcategory": "Vehicles",
        "sourcePack": "Car Kit",
        "sourceFilename": "firetruck.glb",
        "rawDimensions": [
            1.5,
            1.7,
            3.4
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-car-kit-garbage-truck",
        "name": "Garbage Truck",
        "category": "vehicles",
        "subcategory": "Vehicles",
        "sourcePack": "Car Kit",
        "sourceFilename": "garbage-truck.glb",
        "rawDimensions": [
            1.6,
            1.6,
            3.45
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-car-kit-hatchback-sports",
        "name": "Hatchback Sports",
        "category": "vehicles",
        "subcategory": "Vehicles",
        "sourcePack": "Car Kit",
        "sourceFilename": "hatchback-sports.glb",
        "rawDimensions": [
            1.3,
            1.1,
            2.85
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-car-kit-kart-oobi",
        "name": "Kart Oobi",
        "category": "vehicles",
        "subcategory": "Vehicles",
        "sourcePack": "Car Kit",
        "sourceFilename": "kart-oobi.glb",
        "rawDimensions": [
            0.9743,
            1.3291,
            1.4278
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-car-kit-kart-oodi",
        "name": "Kart Oodi",
        "category": "vehicles",
        "subcategory": "Vehicles",
        "sourcePack": "Car Kit",
        "sourceFilename": "kart-oodi.glb",
        "rawDimensions": [
            0.9743,
            1.3291,
            1.4278
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-car-kit-kart-ooli",
        "name": "Kart Ooli",
        "category": "vehicles",
        "subcategory": "Vehicles",
        "sourcePack": "Car Kit",
        "sourceFilename": "kart-ooli.glb",
        "rawDimensions": [
            0.9743,
            1.3291,
            1.4278
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-car-kit-kart-oopi",
        "name": "Kart Oopi",
        "category": "vehicles",
        "subcategory": "Vehicles",
        "sourcePack": "Car Kit",
        "sourceFilename": "kart-oopi.glb",
        "rawDimensions": [
            0.9743,
            1.3291,
            1.4278
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-car-kit-kart-oozi",
        "name": "Kart Oozi",
        "category": "vehicles",
        "subcategory": "Vehicles",
        "sourcePack": "Car Kit",
        "sourceFilename": "kart-oozi.glb",
        "rawDimensions": [
            0.9743,
            1.3291,
            1.4278
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-car-kit-police",
        "name": "Police",
        "category": "vehicles",
        "subcategory": "Vehicles",
        "sourcePack": "Car Kit",
        "sourceFilename": "police.glb",
        "rawDimensions": [
            1.5,
            1.3,
            3.1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-car-kit-race-future",
        "name": "Race Future",
        "category": "vehicles",
        "subcategory": "Vehicles",
        "sourcePack": "Car Kit",
        "sourceFilename": "race-future.glb",
        "rawDimensions": [
            1.2,
            0.8325,
            2.6598
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-car-kit-race",
        "name": "Race",
        "category": "vehicles",
        "subcategory": "Vehicles",
        "sourcePack": "Car Kit",
        "sourceFilename": "race.glb",
        "rawDimensions": [
            1.3,
            0.7325,
            2.5598
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-car-kit-sedan-sports",
        "name": "Sedan Sports",
        "category": "vehicles",
        "subcategory": "Vehicles",
        "sourcePack": "Car Kit",
        "sourceFilename": "sedan-sports.glb",
        "rawDimensions": [
            1.3,
            1.1,
            2.55
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-car-kit-suv-luxury",
        "name": "Suv Luxury",
        "category": "vehicles",
        "subcategory": "Vehicles",
        "sourcePack": "Car Kit",
        "sourceFilename": "suv-luxury.glb",
        "rawDimensions": [
            1.5,
            1.3,
            2.85
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-car-kit-suv",
        "name": "Suv",
        "category": "vehicles",
        "subcategory": "Vehicles",
        "sourcePack": "Car Kit",
        "sourceFilename": "suv.glb",
        "rawDimensions": [
            1.5,
            1.3,
            2.7
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-car-kit-taxi",
        "name": "Taxi",
        "category": "vehicles",
        "subcategory": "Vehicles",
        "sourcePack": "Car Kit",
        "sourceFilename": "taxi.glb",
        "rawDimensions": [
            1.5,
            1.5,
            2.75
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-car-kit-tractor-police",
        "name": "Tractor Police",
        "category": "vehicles",
        "subcategory": "Vehicles",
        "sourcePack": "Car Kit",
        "sourceFilename": "tractor-police.glb",
        "rawDimensions": [
            1.3421,
            1.7021,
            2.3016
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-car-kit-tractor-shovel",
        "name": "Tractor Shovel",
        "category": "vehicles",
        "subcategory": "Vehicles",
        "sourcePack": "Car Kit",
        "sourceFilename": "tractor-shovel.glb",
        "rawDimensions": [
            1.6606,
            1.512,
            2.4701
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-car-kit-tractor",
        "name": "Tractor",
        "category": "vehicles",
        "subcategory": "Vehicles",
        "sourcePack": "Car Kit",
        "sourceFilename": "tractor.glb",
        "rawDimensions": [
            1.3421,
            1.6021,
            2.2016
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-car-kit-truck-flat",
        "name": "Truck Flat",
        "category": "vehicles",
        "subcategory": "Vehicles",
        "sourcePack": "Car Kit",
        "sourceFilename": "truck-flat.glb",
        "rawDimensions": [
            1.5,
            1.3,
            2.7451
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-car-kit-van",
        "name": "Van",
        "category": "vehicles",
        "subcategory": "Vehicles",
        "sourcePack": "Car Kit",
        "sourceFilename": "van.glb",
        "rawDimensions": [
            1.5,
            1.35,
            2.75
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-car-kit-wheel-dark",
        "name": "Wheel Dark",
        "category": "street-furniture",
        "subcategory": "Wheels and Parts",
        "sourcePack": "Car Kit",
        "sourceFilename": "wheel-dark.glb",
        "rawDimensions": [
            0.4,
            0.6,
            0.6
        ],
        "rawMinY": -0.3
    },
    {
        "id": "kenney-car-kit-wheel-default",
        "name": "Wheel Default",
        "category": "street-furniture",
        "subcategory": "Wheels and Parts",
        "sourcePack": "Car Kit",
        "sourceFilename": "wheel-default.glb",
        "rawDimensions": [
            0.4,
            0.6,
            0.6
        ],
        "rawMinY": -0.3
    },
    {
        "id": "kenney-car-kit-wheel-racing",
        "name": "Wheel Racing",
        "category": "street-furniture",
        "subcategory": "Wheels and Parts",
        "sourcePack": "Car Kit",
        "sourceFilename": "wheel-racing.glb",
        "rawDimensions": [
            0.4,
            0.6,
            0.6
        ],
        "rawMinY": -0.3
    },
    {
        "id": "kenney-car-kit-wheel-tractor-back",
        "name": "Wheel Tractor Back",
        "category": "street-furniture",
        "subcategory": "Wheels and Parts",
        "sourcePack": "Car Kit",
        "sourceFilename": "wheel-tractor-back.glb",
        "rawDimensions": [
            0.5376,
            0.8752,
            0.8752
        ],
        "rawMinY": -0.4376
    },
    {
        "id": "kenney-car-kit-wheel-tractor-dark-back",
        "name": "Wheel Tractor Dark Back",
        "category": "street-furniture",
        "subcategory": "Wheels and Parts",
        "sourcePack": "Car Kit",
        "sourceFilename": "wheel-tractor-dark-back.glb",
        "rawDimensions": [
            0.5376,
            0.8752,
            0.8752
        ],
        "rawMinY": -0.4376
    },
    {
        "id": "kenney-car-kit-wheel-tractor-dark-front",
        "name": "Wheel Tractor Dark Front",
        "category": "street-furniture",
        "subcategory": "Wheels and Parts",
        "sourcePack": "Car Kit",
        "sourceFilename": "wheel-tractor-dark-front.glb",
        "rawDimensions": [
            0.3693,
            0.5386,
            0.5386
        ],
        "rawMinY": -0.2693
    },
    {
        "id": "kenney-car-kit-wheel-tractor-front",
        "name": "Wheel Tractor Front",
        "category": "street-furniture",
        "subcategory": "Wheels and Parts",
        "sourcePack": "Car Kit",
        "sourceFilename": "wheel-tractor-front.glb",
        "rawDimensions": [
            0.3693,
            0.5386,
            0.5386
        ],
        "rawMinY": -0.2693
    },
    {
        "id": "kenney-car-kit-wheel-truck",
        "name": "Wheel Truck",
        "category": "street-furniture",
        "subcategory": "Wheels and Parts",
        "sourcePack": "Car Kit",
        "sourceFilename": "wheel-truck.glb",
        "rawDimensions": [
            0.35,
            0.6,
            0.6
        ],
        "rawMinY": -0.3
    },
    {
        "id": "kenney-watercraft-kit-arrow-standing",
        "name": "Arrow Standing",
        "category": "street-furniture",
        "subcategory": "Harbor Accessories",
        "sourcePack": "Watercraft Kit",
        "sourceFilename": "arrow-standing.glb",
        "rawDimensions": [
            0.6,
            2,
            3
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-watercraft-kit-arrow",
        "name": "Arrow",
        "category": "street-furniture",
        "subcategory": "Harbor Accessories",
        "sourcePack": "Watercraft Kit",
        "sourceFilename": "arrow.glb",
        "rawDimensions": [
            2,
            0.6,
            3
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-watercraft-kit-boat-fan",
        "name": "Boat Fan",
        "category": "watercraft",
        "subcategory": "Boats and Ships",
        "sourcePack": "Watercraft Kit",
        "sourceFilename": "boat-fan.glb",
        "rawDimensions": [
            1.785,
            2.185,
            2.87
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-watercraft-kit-boat-house-a",
        "name": "Boat House A",
        "category": "watercraft",
        "subcategory": "Boats and Ships",
        "sourcePack": "Watercraft Kit",
        "sourceFilename": "boat-house-a.glb",
        "rawDimensions": [
            2.6775,
            2.1725,
            4.644
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-watercraft-kit-boat-house-b",
        "name": "Boat House B",
        "category": "watercraft",
        "subcategory": "Boats and Ships",
        "sourcePack": "Watercraft Kit",
        "sourceFilename": "boat-house-b.glb",
        "rawDimensions": [
            2.6775,
            2.1979,
            5.5518
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-watercraft-kit-boat-house-c",
        "name": "Boat House C",
        "category": "watercraft",
        "subcategory": "Boats and Ships",
        "sourcePack": "Watercraft Kit",
        "sourceFilename": "boat-house-c.glb",
        "rawDimensions": [
            2.6775,
            3.0028,
            5.1518
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-watercraft-kit-boat-house-d",
        "name": "Boat House D",
        "category": "watercraft",
        "subcategory": "Boats and Ships",
        "sourcePack": "Watercraft Kit",
        "sourceFilename": "boat-house-d.glb",
        "rawDimensions": [
            2.6775,
            3.4404,
            4.644
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-watercraft-kit-boat-row-large",
        "name": "Boat Row Large",
        "category": "watercraft",
        "subcategory": "Boats and Ships",
        "sourcePack": "Watercraft Kit",
        "sourceFilename": "boat-row-large.glb",
        "rawDimensions": [
            2.7485,
            0.8477,
            2.8521
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-watercraft-kit-boat-row-small",
        "name": "Boat Row Small",
        "category": "watercraft",
        "subcategory": "Boats and Ships",
        "sourcePack": "Watercraft Kit",
        "sourceFilename": "boat-row-small.glb",
        "rawDimensions": [
            2.7485,
            0.8477,
            2.3721
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-watercraft-kit-boat-sail-a",
        "name": "Boat Sail A",
        "category": "watercraft",
        "subcategory": "Boats and Ships",
        "sourcePack": "Watercraft Kit",
        "sourceFilename": "boat-sail-a.glb",
        "rawDimensions": [
            1.785,
            4.7391,
            3.77
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-watercraft-kit-boat-sail-b",
        "name": "Boat Sail B",
        "category": "watercraft",
        "subcategory": "Boats and Ships",
        "sourcePack": "Watercraft Kit",
        "sourceFilename": "boat-sail-b.glb",
        "rawDimensions": [
            1.785,
            4.4809,
            4.07
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-watercraft-kit-boat-speed-a",
        "name": "Boat Speed A",
        "category": "watercraft",
        "subcategory": "Boats and Ships",
        "sourcePack": "Watercraft Kit",
        "sourceFilename": "boat-speed-a.glb",
        "rawDimensions": [
            1.785,
            1.5,
            3.37
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-watercraft-kit-boat-speed-b",
        "name": "Boat Speed B",
        "category": "watercraft",
        "subcategory": "Boats and Ships",
        "sourcePack": "Watercraft Kit",
        "sourceFilename": "boat-speed-b.glb",
        "rawDimensions": [
            1.785,
            1.5928,
            3.2912
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-watercraft-kit-boat-speed-c",
        "name": "Boat Speed C",
        "category": "watercraft",
        "subcategory": "Boats and Ships",
        "sourcePack": "Watercraft Kit",
        "sourceFilename": "boat-speed-c.glb",
        "rawDimensions": [
            1.785,
            1.2995,
            3.17
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-watercraft-kit-boat-speed-d",
        "name": "Boat Speed D",
        "category": "watercraft",
        "subcategory": "Boats and Ships",
        "sourcePack": "Watercraft Kit",
        "sourceFilename": "boat-speed-d.glb",
        "rawDimensions": [
            1.999,
            1.2,
            3.87
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-watercraft-kit-boat-speed-e",
        "name": "Boat Speed E",
        "category": "watercraft",
        "subcategory": "Boats and Ships",
        "sourcePack": "Watercraft Kit",
        "sourceFilename": "boat-speed-e.glb",
        "rawDimensions": [
            1.999,
            1.4589,
            2.87
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-watercraft-kit-boat-speed-f",
        "name": "Boat Speed F",
        "category": "watercraft",
        "subcategory": "Boats and Ships",
        "sourcePack": "Watercraft Kit",
        "sourceFilename": "boat-speed-f.glb",
        "rawDimensions": [
            2.199,
            1.2,
            2.87
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-watercraft-kit-boat-speed-g",
        "name": "Boat Speed G",
        "category": "watercraft",
        "subcategory": "Boats and Ships",
        "sourcePack": "Watercraft Kit",
        "sourceFilename": "boat-speed-g.glb",
        "rawDimensions": [
            1.785,
            1.3,
            3.8123
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-watercraft-kit-boat-speed-h",
        "name": "Boat Speed H",
        "category": "watercraft",
        "subcategory": "Boats and Ships",
        "sourcePack": "Watercraft Kit",
        "sourceFilename": "boat-speed-h.glb",
        "rawDimensions": [
            1.785,
            1.2464,
            3.67
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-watercraft-kit-boat-speed-i",
        "name": "Boat Speed I",
        "category": "watercraft",
        "subcategory": "Boats and Ships",
        "sourcePack": "Watercraft Kit",
        "sourceFilename": "boat-speed-i.glb",
        "rawDimensions": [
            1.785,
            1.7,
            3.87
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-watercraft-kit-boat-speed-j",
        "name": "Boat Speed J",
        "category": "watercraft",
        "subcategory": "Boats and Ships",
        "sourcePack": "Watercraft Kit",
        "sourceFilename": "boat-speed-j.glb",
        "rawDimensions": [
            1.785,
            1.2464,
            4.27
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-watercraft-kit-boat-tow-a",
        "name": "Boat Tow A",
        "category": "watercraft",
        "subcategory": "Boats and Ships",
        "sourcePack": "Watercraft Kit",
        "sourceFilename": "boat-tow-a.glb",
        "rawDimensions": [
            2.8804,
            3.3267,
            6.1224
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-watercraft-kit-boat-tow-b",
        "name": "Boat Tow B",
        "category": "watercraft",
        "subcategory": "Boats and Ships",
        "sourcePack": "Watercraft Kit",
        "sourceFilename": "boat-tow-b.glb",
        "rawDimensions": [
            2.8804,
            3.0546,
            6.1224
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-watercraft-kit-boat-tug-a",
        "name": "Boat Tug A",
        "category": "watercraft",
        "subcategory": "Boats and Ships",
        "sourcePack": "Watercraft Kit",
        "sourceFilename": "boat-tug-a.glb",
        "rawDimensions": [
            1.785,
            2.237,
            3.47
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-watercraft-kit-boat-tug-b",
        "name": "Boat Tug B",
        "category": "watercraft",
        "subcategory": "Boats and Ships",
        "sourcePack": "Watercraft Kit",
        "sourceFilename": "boat-tug-b.glb",
        "rawDimensions": [
            1.785,
            2.237,
            2.87
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-watercraft-kit-boat-tug-c",
        "name": "Boat Tug C",
        "category": "watercraft",
        "subcategory": "Boats and Ships",
        "sourcePack": "Watercraft Kit",
        "sourceFilename": "boat-tug-c.glb",
        "rawDimensions": [
            1.785,
            1.8,
            2.87
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-watercraft-kit-buoy-flag",
        "name": "Buoy Flag",
        "category": "street-furniture",
        "subcategory": "Harbor Accessories",
        "sourcePack": "Watercraft Kit",
        "sourceFilename": "buoy-flag.glb",
        "rawDimensions": [
            0.9282,
            2.7175,
            1.2893
        ],
        "rawMinY": -0.3
    },
    {
        "id": "kenney-watercraft-kit-buoy",
        "name": "Buoy",
        "category": "street-furniture",
        "subcategory": "Harbor Accessories",
        "sourcePack": "Watercraft Kit",
        "sourceFilename": "buoy.glb",
        "rawDimensions": [
            0.9282,
            1.8441,
            0.9282
        ],
        "rawMinY": -0.3
    },
    {
        "id": "kenney-watercraft-kit-cargo-container-a",
        "name": "Cargo Container A",
        "category": "street-furniture",
        "subcategory": "Harbor Accessories",
        "sourcePack": "Watercraft Kit",
        "sourceFilename": "cargo-container-a.glb",
        "rawDimensions": [
            1.38,
            1.104,
            2.76
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-watercraft-kit-cargo-container-b",
        "name": "Cargo Container B",
        "category": "street-furniture",
        "subcategory": "Harbor Accessories",
        "sourcePack": "Watercraft Kit",
        "sourceFilename": "cargo-container-b.glb",
        "rawDimensions": [
            1.38,
            1.104,
            2.76
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-watercraft-kit-cargo-container-c",
        "name": "Cargo Container C",
        "category": "street-furniture",
        "subcategory": "Harbor Accessories",
        "sourcePack": "Watercraft Kit",
        "sourceFilename": "cargo-container-c.glb",
        "rawDimensions": [
            1.38,
            1.104,
            2.76
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-watercraft-kit-cargo-pile-a",
        "name": "Cargo Pile A",
        "category": "street-furniture",
        "subcategory": "Harbor Accessories",
        "sourcePack": "Watercraft Kit",
        "sourceFilename": "cargo-pile-a.glb",
        "rawDimensions": [
            2.54,
            1.2,
            2.7524
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-watercraft-kit-cargo-pile-b",
        "name": "Cargo Pile B",
        "category": "street-furniture",
        "subcategory": "Harbor Accessories",
        "sourcePack": "Watercraft Kit",
        "sourceFilename": "cargo-pile-b.glb",
        "rawDimensions": [
            3.0466,
            1.2,
            2.9706
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-watercraft-kit-gate-finish",
        "name": "Gate Finish",
        "category": "street-furniture",
        "subcategory": "Harbor Accessories",
        "sourcePack": "Watercraft Kit",
        "sourceFilename": "gate-finish.glb",
        "rawDimensions": [
            6.2,
            4.65,
            1.2
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-watercraft-kit-gate",
        "name": "Gate",
        "category": "street-furniture",
        "subcategory": "Harbor Accessories",
        "sourcePack": "Watercraft Kit",
        "sourceFilename": "gate.glb",
        "rawDimensions": [
            6.2,
            4.65,
            1.2
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-watercraft-kit-ramp-wide",
        "name": "Ramp Wide",
        "category": "street-furniture",
        "subcategory": "Harbor Accessories",
        "sourcePack": "Watercraft Kit",
        "sourceFilename": "ramp-wide.glb",
        "rawDimensions": [
            5.1439,
            1.1369,
            2.8141
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-watercraft-kit-ramp",
        "name": "Ramp",
        "category": "street-furniture",
        "subcategory": "Harbor Accessories",
        "sourcePack": "Watercraft Kit",
        "sourceFilename": "ramp.glb",
        "rawDimensions": [
            2.7289,
            1.1369,
            2.8141
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-watercraft-kit-ship-cargo-a",
        "name": "Ship Cargo A",
        "category": "watercraft",
        "subcategory": "Boats and Ships",
        "sourcePack": "Watercraft Kit",
        "sourceFilename": "ship-cargo-a.glb",
        "rawDimensions": [
            3.9172,
            3.3803,
            10.5487
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-watercraft-kit-ship-cargo-b",
        "name": "Ship Cargo B",
        "category": "watercraft",
        "subcategory": "Boats and Ships",
        "sourcePack": "Watercraft Kit",
        "sourceFilename": "ship-cargo-b.glb",
        "rawDimensions": [
            3.9172,
            3.3006,
            10.5487
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-watercraft-kit-ship-cargo-c",
        "name": "Ship Cargo C",
        "category": "watercraft",
        "subcategory": "Boats and Ships",
        "sourcePack": "Watercraft Kit",
        "sourceFilename": "ship-cargo-c.glb",
        "rawDimensions": [
            3.9172,
            2.5868,
            10.5487
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-watercraft-kit-ship-large",
        "name": "Ship Large",
        "category": "watercraft",
        "subcategory": "Boats and Ships",
        "sourcePack": "Watercraft Kit",
        "sourceFilename": "ship-large.glb",
        "rawDimensions": [
            4.8,
            9.9635,
            13.1
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-watercraft-kit-ship-ocean-liner-small",
        "name": "Ship Ocean Liner Small",
        "category": "watercraft",
        "subcategory": "Boats and Ships",
        "sourcePack": "Watercraft Kit",
        "sourceFilename": "ship-ocean-liner-small.glb",
        "rawDimensions": [
            4.76,
            8.9338,
            15.2
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-watercraft-kit-ship-ocean-liner",
        "name": "Ship Ocean Liner",
        "category": "watercraft",
        "subcategory": "Boats and Ships",
        "sourcePack": "Watercraft Kit",
        "sourceFilename": "ship-ocean-liner.glb",
        "rawDimensions": [
            4.76,
            8.9338,
            21.28
        ],
        "rawMinY": 0
    },
    {
        "id": "kenney-watercraft-kit-ship-small-ghost",
        "name": "Ship Small Ghost",
        "category": "watercraft",
        "subcategory": "Boats and Ships",
        "sourcePack": "Watercraft Kit",
        "sourceFilename": "ship-small-ghost.glb",
        "rawDimensions": [
            4.8,
            9.9635,
            10.6
        ],
        "rawMinY": 0
    }
];

export const LIBRARY_ASSETS = [
    ...LEGACY_SPECS.map(toEntry),
    ...DISCOVERED_SPECS.map(toEntry),
];

export function getLibraryAsset(id) {
    return LIBRARY_ASSETS.find(asset => asset.id === id || asset.type === id) || null;
}

export function getAnyAsset(id, roadAssets = []) {
    return getLibraryAsset(id) || roadAssets.find(asset => asset.id === id || asset.type === id) || null;
}
