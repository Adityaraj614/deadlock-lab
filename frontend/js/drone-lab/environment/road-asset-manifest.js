import { getNormalizationRule, normalizeDimensions } from './asset-normalization.js';

const ROAD_ASSET_ROOT = '../assets/drone-lab/environment/source-packs/kenney-roads/city-kit-roads-original/Models/GLB%20format/';
const ROAD_PREVIEW_ROOT = '../assets/drone-lab/environment/source-packs/kenney-roads/city-kit-roads-original/';

const ROAD_MODEL_SPECS = [
    {
        "stem": "bridge-pillar-wide",
        "rawDimensions": [
            0.14,
            0.5,
            0.14
        ],
        "rawMinY": 0
    },
    {
        "stem": "bridge-pillar",
        "rawDimensions": [
            0.1,
            0.5,
            0.1
        ],
        "rawMinY": 0
    },
    {
        "stem": "construction-barrier",
        "rawDimensions": [
            0.1355,
            0.13,
            0.225
        ],
        "rawMinY": 0
    },
    {
        "stem": "construction-cone",
        "rawDimensions": [
            0.075,
            0.0938,
            0.075
        ],
        "rawMinY": 0
    },
    {
        "stem": "construction-fence",
        "rawDimensions": [
            0.075,
            0.1787,
            0.375
        ],
        "rawMinY": 0
    },
    {
        "stem": "construction-light",
        "rawDimensions": [
            0.075,
            0.2337,
            0.075
        ],
        "rawMinY": 0
    },
    {
        "stem": "dumpster",
        "rawDimensions": [
            0.275,
            0.2094,
            0.37
        ],
        "rawMinY": 0
    },
    {
        "stem": "electricity-pole-single",
        "rawDimensions": [
            0.0791,
            0.525,
            0.2142
        ],
        "rawMinY": 0
    },
    {
        "stem": "electricity-pole-wide",
        "rawDimensions": [
            1.0791,
            0.525,
            0.2142
        ],
        "rawMinY": 0
    },
    {
        "stem": "electricity-pole",
        "rawDimensions": [
            0.5791,
            0.525,
            0.2142
        ],
        "rawMinY": 0
    },
    {
        "stem": "electricity-side-single",
        "rawDimensions": [
            0.0634,
            0.525,
            0.4306
        ],
        "rawMinY": 0
    },
    {
        "stem": "electricity-side-wide",
        "rawDimensions": [
            1.0634,
            0.525,
            0.4306
        ],
        "rawMinY": 0
    },
    {
        "stem": "electricity-side",
        "rawDimensions": [
            0.5634,
            0.525,
            0.4306
        ],
        "rawMinY": 0
    },
    {
        "stem": "electricity-wires-wide",
        "rawDimensions": [
            1.0072,
            0.1045,
            0.185
        ],
        "rawMinY": 0.398
    },
    {
        "stem": "electricity-wires",
        "rawDimensions": [
            0.5059,
            0.0647,
            0.185
        ],
        "rawMinY": 0.4379
    },
    {
        "stem": "light-curved-cross",
        "rawDimensions": [
            0.4,
            0.675,
            0.4
        ],
        "rawMinY": 0
    },
    {
        "stem": "light-curved-double",
        "rawDimensions": [
            0.05,
            0.675,
            0.4
        ],
        "rawMinY": 0
    },
    {
        "stem": "light-curved",
        "rawDimensions": [
            0.05,
            0.675,
            0.225
        ],
        "rawMinY": 0
    },
    {
        "stem": "light-square-cross",
        "rawDimensions": [
            0.425,
            0.6,
            0.425
        ],
        "rawMinY": 0
    },
    {
        "stem": "light-square-double",
        "rawDimensions": [
            0.05,
            0.6,
            0.425
        ],
        "rawMinY": 0
    },
    {
        "stem": "light-square",
        "rawDimensions": [
            0.05,
            0.6,
            0.2375
        ],
        "rawMinY": 0
    },
    {
        "stem": "road-bend-barrier",
        "rawDimensions": [
            1,
            0.08,
            1
        ],
        "rawMinY": 0
    },
    {
        "stem": "road-bend-sidewalk",
        "rawDimensions": [
            1,
            0.02,
            1
        ],
        "rawMinY": 0
    },
    {
        "stem": "road-bend-square-barrier",
        "rawDimensions": [
            1,
            0.08,
            1
        ],
        "rawMinY": 0
    },
    {
        "stem": "road-bend-square",
        "rawDimensions": [
            1,
            0.02,
            1
        ],
        "rawMinY": 0
    },
    {
        "stem": "road-bend",
        "rawDimensions": [
            1,
            0.02,
            1
        ],
        "rawMinY": 0
    },
    {
        "stem": "road-bridge",
        "rawDimensions": [
            1,
            0.52,
            1
        ],
        "rawMinY": 0
    },
    {
        "stem": "road-crossing",
        "rawDimensions": [
            1,
            0.02,
            1
        ],
        "rawMinY": 0
    },
    {
        "stem": "road-crossroad-barrier",
        "rawDimensions": [
            1,
            0.08,
            1
        ],
        "rawMinY": 0
    },
    {
        "stem": "road-crossroad-line",
        "rawDimensions": [
            1,
            0.02,
            1
        ],
        "rawMinY": 0
    },
    {
        "stem": "road-crossroad-path",
        "rawDimensions": [
            1,
            0.02,
            1
        ],
        "rawMinY": 0
    },
    {
        "stem": "road-crossroad",
        "rawDimensions": [
            1,
            0.02,
            1
        ],
        "rawMinY": 0
    },
    {
        "stem": "road-curve-barrier",
        "rawDimensions": [
            2,
            0.08,
            2
        ],
        "rawMinY": 0
    },
    {
        "stem": "road-curve-intersection-barrier",
        "rawDimensions": [
            2,
            0.08,
            2
        ],
        "rawMinY": 0
    },
    {
        "stem": "road-curve-intersection",
        "rawDimensions": [
            2,
            0.02,
            2
        ],
        "rawMinY": 0
    },
    {
        "stem": "road-curve-pavement",
        "rawDimensions": [
            2,
            0.02,
            2
        ],
        "rawMinY": 0
    },
    {
        "stem": "road-curve",
        "rawDimensions": [
            2,
            0.02,
            2
        ],
        "rawMinY": 0
    },
    {
        "stem": "road-driveway-double-barrier",
        "rawDimensions": [
            1,
            0.08,
            1
        ],
        "rawMinY": 0
    },
    {
        "stem": "road-driveway-double",
        "rawDimensions": [
            1,
            0.02,
            1
        ],
        "rawMinY": 0
    },
    {
        "stem": "road-driveway-single-barrier",
        "rawDimensions": [
            1,
            0.08,
            1
        ],
        "rawMinY": 0
    },
    {
        "stem": "road-driveway-single",
        "rawDimensions": [
            1,
            0.02,
            1
        ],
        "rawMinY": 0
    },
    {
        "stem": "road-end-barrier",
        "rawDimensions": [
            1,
            0.08,
            1
        ],
        "rawMinY": 0
    },
    {
        "stem": "road-end-round-barrier",
        "rawDimensions": [
            1,
            0.08,
            1
        ],
        "rawMinY": 0
    },
    {
        "stem": "road-end-round",
        "rawDimensions": [
            1,
            0.02,
            1
        ],
        "rawMinY": 0
    },
    {
        "stem": "road-end",
        "rawDimensions": [
            1,
            0.02,
            1
        ],
        "rawMinY": 0
    },
    {
        "stem": "road-intersection-barrier",
        "rawDimensions": [
            1,
            0.08,
            1
        ],
        "rawMinY": 0
    },
    {
        "stem": "road-intersection-line",
        "rawDimensions": [
            1,
            0.02,
            1
        ],
        "rawMinY": 0
    },
    {
        "stem": "road-intersection-path",
        "rawDimensions": [
            1,
            0.02,
            1
        ],
        "rawMinY": 0
    },
    {
        "stem": "road-intersection",
        "rawDimensions": [
            1,
            0.02,
            1
        ],
        "rawMinY": 0
    },
    {
        "stem": "road-roundabout-barrier",
        "rawDimensions": [
            3,
            0.08,
            3
        ],
        "rawMinY": 0
    },
    {
        "stem": "road-roundabout",
        "rawDimensions": [
            3,
            0.02,
            3
        ],
        "rawMinY": 0
    },
    {
        "stem": "road-side-barrier",
        "rawDimensions": [
            1.31,
            0.08,
            1
        ],
        "rawMinY": 0
    },
    {
        "stem": "road-side-entry-barrier",
        "rawDimensions": [
            1.31,
            0.08,
            1
        ],
        "rawMinY": 0
    },
    {
        "stem": "road-side-entry",
        "rawDimensions": [
            1,
            0.02,
            1.31
        ],
        "rawMinY": 0
    },
    {
        "stem": "road-side-exit-barrier",
        "rawDimensions": [
            1.31,
            0.08,
            1
        ],
        "rawMinY": 0
    },
    {
        "stem": "road-side-exit",
        "rawDimensions": [
            1,
            0.02,
            1.31
        ],
        "rawMinY": 0
    },
    {
        "stem": "road-side",
        "rawDimensions": [
            1,
            0.02,
            1.31
        ],
        "rawMinY": 0
    },
    {
        "stem": "road-sign-empty-hanging",
        "rawDimensions": [
            0.09,
            0.475,
            0.295
        ],
        "rawMinY": 0
    },
    {
        "stem": "road-sign-empty",
        "rawDimensions": [
            0.05,
            0.475,
            0.05
        ],
        "rawMinY": 0
    },
    {
        "stem": "road-sign-object-stop",
        "rawDimensions": [
            0.0775,
            0.1256,
            0.1256
        ],
        "rawMinY": -0.0628
    },
    {
        "stem": "road-sign-object-street",
        "rawDimensions": [
            0.0425,
            0.06,
            0.1925
        ],
        "rawMinY": -0.03
    },
    {
        "stem": "road-sign-object-warning",
        "rawDimensions": [
            0.0773,
            0.1338,
            0.1338
        ],
        "rawMinY": -0.0668
    },
    {
        "stem": "road-sign-stop",
        "rawDimensions": [
            0.0775,
            0.4941,
            0.1382
        ],
        "rawMinY": 0
    },
    {
        "stem": "road-sign-street",
        "rawDimensions": [
            0.1963,
            0.475,
            0.1962
        ],
        "rawMinY": 0
    },
    {
        "stem": "road-sign-warning",
        "rawDimensions": [
            0.0773,
            0.4986,
            0.1472
        ],
        "rawMinY": 0
    },
    {
        "stem": "road-slant-barrier",
        "rawDimensions": [
            1,
            0.33,
            1
        ],
        "rawMinY": 0
    },
    {
        "stem": "road-slant-curve-barrier",
        "rawDimensions": [
            2,
            0.58,
            1
        ],
        "rawMinY": 0
    },
    {
        "stem": "road-slant-curve",
        "rawDimensions": [
            2,
            0.52,
            1
        ],
        "rawMinY": 0
    },
    {
        "stem": "road-slant-flat-curve",
        "rawDimensions": [
            2,
            0.52,
            1
        ],
        "rawMinY": 0
    },
    {
        "stem": "road-slant-flat-high",
        "rawDimensions": [
            1,
            0.52,
            1
        ],
        "rawMinY": 0
    },
    {
        "stem": "road-slant-flat",
        "rawDimensions": [
            1,
            0.27,
            1
        ],
        "rawMinY": 0
    },
    {
        "stem": "road-slant-high-barrier",
        "rawDimensions": [
            1,
            0.58,
            1
        ],
        "rawMinY": 0
    },
    {
        "stem": "road-slant-high",
        "rawDimensions": [
            1,
            0.52,
            1
        ],
        "rawMinY": 0
    },
    {
        "stem": "road-slant",
        "rawDimensions": [
            1,
            0.27,
            1
        ],
        "rawMinY": 0
    },
    {
        "stem": "road-split-barrier",
        "rawDimensions": [
            1,
            0.08,
            2
        ],
        "rawMinY": 0
    },
    {
        "stem": "road-split",
        "rawDimensions": [
            1,
            0.02,
            2
        ],
        "rawMinY": 0
    },
    {
        "stem": "road-square-barrier",
        "rawDimensions": [
            1,
            0.08,
            1
        ],
        "rawMinY": 0
    },
    {
        "stem": "road-square",
        "rawDimensions": [
            1,
            0.02,
            1
        ],
        "rawMinY": 0
    },
    {
        "stem": "road-straight-barrier-end",
        "rawDimensions": [
            1,
            0.08,
            1
        ],
        "rawMinY": 0
    },
    {
        "stem": "road-straight-barrier-half",
        "rawDimensions": [
            1,
            0.08,
            0.5
        ],
        "rawMinY": 0
    },
    {
        "stem": "road-straight-barrier",
        "rawDimensions": [
            1,
            0.08,
            1
        ],
        "rawMinY": 0
    },
    {
        "stem": "road-straight-half",
        "rawDimensions": [
            0.5,
            0.02,
            1
        ],
        "rawMinY": 0
    },
    {
        "stem": "road-straight",
        "rawDimensions": [
            1,
            0.02,
            1
        ],
        "rawMinY": 0
    },
    {
        "stem": "sign-highway-detailed",
        "rawDimensions": [
            0.1324,
            0.8221,
            1
        ],
        "rawMinY": 0
    },
    {
        "stem": "sign-highway-wide",
        "rawDimensions": [
            0.1324,
            0.7074,
            1
        ],
        "rawMinY": 0
    },
    {
        "stem": "sign-highway",
        "rawDimensions": [
            0.1324,
            0.7074,
            1
        ],
        "rawMinY": 0
    },
    {
        "stem": "tile-high",
        "rawDimensions": [
            1,
            0.25,
            1
        ],
        "rawMinY": 0
    },
    {
        "stem": "tile-low",
        "rawDimensions": [
            1,
            0.02,
            1
        ],
        "rawMinY": 0
    },
    {
        "stem": "tile-slant",
        "rawDimensions": [
            1,
            0.27,
            1
        ],
        "rawMinY": 0
    },
    {
        "stem": "tile-slantHigh",
        "rawDimensions": [
            1,
            0.52,
            1
        ],
        "rawMinY": 0
    },
    {
        "stem": "traffic-light-hanging",
        "rawDimensions": [
            0.1176,
            0.5091,
            0.295
        ],
        "rawMinY": 0
    },
    {
        "stem": "traffic-light-object-hanging",
        "rawDimensions": [
            0.0976,
            0.1432,
            0.0611
        ],
        "rawMinY": -0.0716
    },
    {
        "stem": "traffic-light-object-horizontal",
        "rawDimensions": [
            0.0976,
            0.0611,
            0.1432
        ],
        "rawMinY": -0.0305
    },
    {
        "stem": "traffic-light-object-vertical",
        "rawDimensions": [
            0.0976,
            0.1432,
            0.0611
        ],
        "rawMinY": -0.0716
    },
    {
        "stem": "traffic-light",
        "rawDimensions": [
            0.1176,
            0.515,
            0.09
        ],
        "rawMinY": 0
    }
];

const title = name => name.split('-').map(word => word ? word[0].toUpperCase() + word.slice(1) : word).join(' ');
const categoryFor = name => {
    if (name.startsWith('road-straight') || name.startsWith('road-square')) return 'straight-roads';
    if (name.startsWith('road-curve') || name.startsWith('road-bend') || name.startsWith('road-slant')) return 'curved-roads';
    if (name.includes('crossroad') || name.includes('intersection') || name.startsWith('road-split') || name.startsWith('road-roundabout')) return 'intersections';
    if (name.includes('sidewalk') || name.includes('crossing')) return 'sidewalks-crossings';
    if (name.includes('sign') || name.startsWith('sign-highway') || name.includes('traffic-light')) return 'traffic-signals';
    if (name.startsWith('road-driveway') || name.startsWith('road-end') || name.startsWith('road-side') || name.startsWith('road-bridge')) return 'accessories';
    return 'other-components';
};

export const ROAD_ASSETS = ROAD_MODEL_SPECS.map(({ stem, rawDimensions, rawMinY }) => {
    const filename = `${stem}.glb`;
    const normalization = getNormalizationRule('City Kit Roads', filename, rawMinY);
    const dimensions = normalizeDimensions(rawDimensions, normalization.scale);
    const category = categoryFor(stem);
    return {
        id: `kenney-${stem}`,
        type: `kenney-${stem}`,
        name: title(stem),
        sourcePack: 'City Kit Roads',
        sourceFilename: filename,
        license: 'CC0',
        category,
        subcategory: category,
        path: `${ROAD_ASSET_ROOT}${encodeURIComponent(filename)}`,
        previewPath: `${ROAD_PREVIEW_ROOT}Previews/${encodeURIComponent(stem + '.png')}`,
        rawDimensions,
        rawMinY,
        dimensions,
        normalization,
    };
});

export const ROAD_ASSET_CATEGORIES = [
    { id: 'straight-roads', label: 'Straight Roads' },
    { id: 'curved-roads', label: 'Curved Roads and Bends' },
    { id: 'intersections', label: 'Intersections and Junctions' },
    { id: 'sidewalks-crossings', label: 'Sidewalks and Crossings' },
    { id: 'accessories', label: 'Road Accessories and Markings' },
    { id: 'traffic-signals', label: 'Traffic Signs and Signals' },
    { id: 'other-components', label: 'Other Road Components' },
];

export function getRoadAsset(id) {
    return ROAD_ASSETS.find(asset => asset.id === id || asset.type === id) || null;
}
