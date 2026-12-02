const ROAD_ASSET_ROOT = '../assets/drone-lab/environment/source-packs/kenney-roads/city-kit-roads-original/Models/GLB%20format/';

const MODEL_NAMES = [
    'bridge-pillar-wide', 'bridge-pillar', 'construction-barrier', 'construction-cone', 'construction-fence', 'construction-light',
    'dumpster', 'electricity-pole-single', 'electricity-pole-wide', 'electricity-pole', 'electricity-side-single', 'electricity-side-wide',
    'electricity-side', 'electricity-wires-wide', 'electricity-wires', 'light-curved-cross', 'light-curved-double', 'light-curved',
    'light-square-cross', 'light-square-double', 'light-square', 'road-bend-barrier', 'road-bend-sidewalk', 'road-bend-square-barrier',
    'road-bend-square', 'road-bend', 'road-bridge', 'road-crossing', 'road-crossroad-barrier', 'road-crossroad-line', 'road-crossroad-path',
    'road-crossroad', 'road-curve-barrier', 'road-curve-intersection-barrier', 'road-curve-intersection', 'road-curve-pavement', 'road-curve',
    'road-driveway-double-barrier', 'road-driveway-double', 'road-driveway-single-barrier', 'road-driveway-single', 'road-end-barrier',
    'road-end-round-barrier', 'road-end-round', 'road-end', 'road-intersection-barrier', 'road-intersection-line', 'road-intersection-path',
    'road-intersection', 'road-roundabout-barrier', 'road-roundabout', 'road-side-barrier', 'road-side-entry-barrier', 'road-side-entry',
    'road-side-exit-barrier', 'road-side-exit', 'road-side', 'road-sign-empty-hanging', 'road-sign-empty', 'road-sign-object-stop',
    'road-sign-object-street', 'road-sign-object-warning', 'road-sign-stop', 'road-sign-street', 'road-sign-warning', 'road-slant-barrier',
    'road-slant-curve-barrier', 'road-slant-curve', 'road-slant-flat-curve', 'road-slant-flat-high', 'road-slant-flat', 'road-slant-high-barrier',
    'road-slant-high', 'road-slant', 'road-split-barrier', 'road-split', 'road-square-barrier', 'road-square', 'road-straight-barrier-end',
    'road-straight-barrier-half', 'road-straight-barrier', 'road-straight-half', 'road-straight', 'sign-highway-detailed', 'sign-highway-wide',
    'sign-highway', 'tile-high', 'tile-low', 'tile-slant', 'tile-slantHigh', 'traffic-light-hanging', 'traffic-light-object-hanging',
    'traffic-light-object-horizontal', 'traffic-light-object-vertical', 'traffic-light',
];

const title = name => name.split('-').map(word => word ? word[0].toUpperCase() + word.slice(1) : word).join(' ');
const categoryFor = name => {
    if (name.startsWith('road-straight') || name.startsWith('road-square')) return 'straight-roads';
    if (name.startsWith('road-curve') || name.startsWith('road-bend') || name.startsWith('road-slant')) return 'curved-roads';
    if (name.includes('crossroad') || name.includes('intersection') || name.startsWith('road-split') || name.startsWith('road-roundabout')) return 'intersections';
    if (name.includes('sidewalk') || name.includes('crossing')) return 'sidewalks-crossings';
    if (name.includes('sign') || name.startsWith('sign-highway') || name.includes('traffic-light')) return 'accessories';
    if (name.startsWith('road-driveway') || name.startsWith('road-end') || name.startsWith('road-side') || name.startsWith('road-bridge')) return 'accessories';
    return 'other-components';
};

const dimensionsFor = name => name === 'road-roundabout' || name === 'road-roundabout-barrier' ? [3, 0.02, 3] : name === 'road-curve' ? [2, 0.02, 2] : [1, 0.02, 1];

export const ROAD_ASSETS = MODEL_NAMES.map(name => ({
    id: `kenney-${name}`,
    type: `kenney-${name}`,
    name: title(name),
    category: categoryFor(name),
    path: `${ROAD_ASSET_ROOT}${name}.glb`,
    dimensions: dimensionsFor(name),
}));

export const ROAD_ASSET_CATEGORIES = [
    { id: 'straight-roads', label: 'Straight Roads' },
    { id: 'curved-roads', label: 'Curved Roads and Bends' },
    { id: 'intersections', label: 'Intersections and Junctions' },
    { id: 'sidewalks-crossings', label: 'Sidewalks and Crossings' },
    { id: 'accessories', label: 'Road Accessories and Markings' },
    { id: 'traffic-signals', label: 'Traffic Signs and Signals' },
    { id: 'other-components', label: 'Other Road Components' },
];

// Traffic signs and signals have their own visible category, while the broader
// accessory category remains available for barriers, driveways, ends and signs.
ROAD_ASSETS.filter(asset => asset.name.includes('Sign') || asset.name.includes('Traffic Light')).forEach(asset => { asset.category = 'traffic-signals'; });

export function getRoadAsset(id) { return ROAD_ASSETS.find(asset => asset.id === id || asset.type === id) || null; }
