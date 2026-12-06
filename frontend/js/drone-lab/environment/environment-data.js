const DEFAULTS = {
    width: 100, depth: 100, maxAltitude: 120, type: 'grid-only',
};

export const GROUND_TYPES = ['grid-only', 'grass', 'concrete', 'asphalt', 'dirt'];

const DEFAULT_OBJECTS = {
    building: ['Building', 'structure', [12, 12, 12]], warehouse: ['Warehouse', 'structure', [18, 7, 12]],
    tower: ['Tower', 'structure', [6, 26, 6]], wall: ['Wall', 'structure', [20, 5, 2]],
    'box-obstacle': ['Box obstacle', 'obstacle', [5, 5, 5]], 'cylinder-obstacle': ['Cylinder obstacle', 'obstacle', [5, 7, 5]],
    'sphere-obstacle': ['Sphere obstacle', 'obstacle', [6, 6, 6]], 'no-fly-zone': ['No-fly zone', 'restricted', [18, 0.25, 12]],
    'restricted-boundary': ['Restricted boundary', 'restricted', [22, 0.2, 16]],
    'spawn-point': ['Drone spawn point', 'spawn', [2, 2, 2]], 'landing-point': ['Landing / return point', 'spawn', [2, 2, 2]],
    'tree-deciduous': ['Tree Deciduous', 'structure', [8, 20, 8]],
    'road-straight': ['Straight Road', 'structure', [20, 0.5, 5]],
    'road-curve': ['Curved Road', 'structure', [15, 0.5, 5]],
    't-junction': ['T-Junction', 'structure', [10, 0.5, 5]],
    'crossroad': ['Crossroad', 'structure', [12, 0.5, 5]],
    'path-pedestrian': ['Pedestrian Pathway', 'structure', [10, 0.3, 3]],
};

let nextId = 1;
const id = prefix => `${prefix}_${nextId++}`;
const vector = (x = 0, y = 0, z = 0) => ({ x: Number(x), y: Number(y), z: Number(z) });

export function createEnvironment(overrides = {}) {
    const ground = { ...DEFAULTS, ...(overrides.ground || {}) };
    if (!GROUND_TYPES.includes(ground.type)) ground.type = DEFAULTS.type;
    return {
        id: overrides.id || id('environment'), name: overrides.name || 'New Drone Environment', ground,
        boundaryVisible: overrides.boundaryVisible ?? true, gridVisible: overrides.gridVisible ?? true,
        groups: Array.isArray(overrides.groups) ? structuredClone(overrides.groups) : [],
        objects: Array.isArray(overrides.objects) ? structuredClone(overrides.objects) : [],
        obstacles: Array.isArray(overrides.obstacles) ? structuredClone(overrides.obstacles) : [],
        restrictedZones: Array.isArray(overrides.restrictedZones) ? structuredClone(overrides.restrictedZones) : [],
        spawnPoints: Array.isArray(overrides.spawnPoints) ? structuredClone(overrides.spawnPoints) : [],
    };
}

export function createObjectRecord(type, overrides = {}) {
    const definition = DEFAULT_OBJECTS[type] || ['Object', 'object', [4, 4, 4]];
    const dimensions = overrides.dimensions || { width: definition[2][0], height: definition[2][1], depth: definition[2][2] };
    return {
        id: overrides.id || id('object'), name: overrides.name || definition[0], type,
        category: overrides.category || definition[1], position: { ...vector(0, dimensions.height / 2, 0), ...(overrides.position || {}) },
        rotation: { ...vector(), ...(overrides.rotation || {}) }, scale: { x: 1, y: 1, z: 1, ...(overrides.scale || {}) },
        dimensions: { ...dimensions }, visible: overrides.visible ?? true, properties: { ...(overrides.properties || {}) },
        ...(overrides.assetId ? { assetId: overrides.assetId, assetPath: overrides.assetPath, assetCategory: overrides.assetCategory || 'road' } : {}),
    };
}

export function addObject(environment, type, overrides = {}) {
    const record = createObjectRecord(type, overrides);
    if (environment.objects.some(object => object.id === record.id)) record.id = id('object');
    environment.objects.push(record);
    if (record.category === 'obstacle') environment.obstacles.push(record.id);
    if (record.category === 'restricted') environment.restrictedZones.push(record.id);
    if (record.category === 'spawn') environment.spawnPoints.push(record.id);
    return record;
}

export function createGroupRecord(overrides = {}) {
    return {
        id: overrides.id || id('group'), name: overrides.name || 'New Group',
        objectIds: [...(overrides.objectIds || [])],
        position: { x: 0, y: 0, z: 0, ...(overrides.position || {}) },
        rotation: { x: 0, y: 0, z: 0, ...(overrides.rotation || {}) },
        scale: { x: 1, y: 1, z: 1, ...(overrides.scale || {}) },
    };
}

export function addGroup(environment, objectIds, overrides = {}) {
    const validIds = [...new Set(objectIds)].filter(objectId => getObject(environment, objectId));
    if (validIds.length < 2) return null;
    const group = createGroupRecord({ ...overrides, objectIds: validIds });
    if (environment.groups.some(existing => existing.id === group.id)) group.id = id('group');
    environment.groups.push(group);
    return group;
}

export function getGroup(environment, groupId) { return environment.groups.find(group => group.id === groupId) || null; }
export function removeGroup(environment, groupId) {
    const index = environment.groups.findIndex(group => group.id === groupId);
    if (index < 0) return false;
    environment.groups.splice(index, 1);
    return true;
}

export function getObject(environment, objectId) { return environment.objects.find(object => object.id === objectId) || null; }
export function updateObject(environment, objectId, patch) {
    const object = getObject(environment, objectId);
    if (!object) return null;
    Object.assign(object, patch);
    return object;
}
export function removeObject(environment, objectId) {
    const index = environment.objects.findIndex(object => object.id === objectId);
    if (index < 0) return false;
    environment.objects.splice(index, 1);
    [environment.obstacles, environment.restrictedZones, environment.spawnPoints].forEach(list => {
        const item = list.indexOf(objectId); if (item >= 0) list.splice(item, 1);
    });
    environment.groups.forEach(group => { group.objectIds = group.objectIds.filter(id => id !== objectId); });
    environment.groups = environment.groups.filter(group => group.objectIds.length > 1);
    return true;
}
export function validateEnvironment(value) {
    if (!value || typeof value !== 'object' || !value.id || !value.ground || !Array.isArray(value.objects)) return false;
    const ids = value.objects.map(object => object.id);
    if (new Set(ids).size !== ids.length || ids.some(objectId => !objectId)) return false;
    if (value.groups !== undefined && (!Array.isArray(value.groups) || value.groups.some(group => !group.id || !group.name || !Array.isArray(group.objectIds) || group.objectIds.some(objectId => !ids.includes(objectId))))) return false;
    const groupIds = (value.groups || []).map(group => group.id);
    const allIds = [...ids, ...groupIds];
    return Number(value.ground.width) > 0 && Number(value.ground.depth) > 0 && new Set(groupIds).size === groupIds.length && new Set(allIds).size === allIds.length && value.objects.every(object => object.id && object.type);
}
export function serializeEnvironment(environment) { return JSON.stringify(environment, null, 2); }
export { DEFAULT_OBJECTS };
