const PACK_DEFAULT_SCALE = {
    'City Kit Commercial': 10,
    'City Kit Suburban': 8.5,
    'City Kit Industrial': 10,
    'Nature Kit': 4,
    'Factory Kit': 2,
    'Modular Buildings': 7,
    'Car Kit': 1.5,
    'Watercraft Kit': 1,
    'City Kit Roads': 10,
};

const CAR_VEHICLE_STEMS = new Set([
    'ambulance', 'delivery', 'delivery-flat', 'firetruck', 'garbage-truck',
    'hatchback-sports', 'police', 'race', 'race-future', 'sedan', 'sedan-sports',
    'suv', 'suv-luxury', 'taxi', 'tractor', 'tractor-police', 'tractor-shovel',
    'truck', 'truck-flat', 'van',
]);

const ROUND = value => Math.round(value * 10000) / 10000;

export function getNormalizationScale(sourcePack, sourceFilename = '') {
    const stem = String(sourceFilename).replace(/\.[^.]+$/, '');
    const lower = stem.toLowerCase();

    if (sourcePack === 'City Kit Suburban') {
        if (lower === 'tree-large') return 10;
        if (lower === 'tree-small') return 8;
        if (lower.startsWith('path-') || lower.startsWith('driveway-')) return 10;
        return 8.5;
    }

    if (sourcePack === 'City Kit Industrial') {
        if (lower.startsWith('shipping-container-')) return 7.5;
        if (lower.startsWith('solar-panel-')) return 5;
        return 10;
    }

    if (sourcePack === 'Nature Kit') {
        if (lower.startsWith('tree_small') || lower.startsWith('tree_pinesmall') || lower.startsWith('tree_pineground')) {
            return 4;
        }
        if (lower.startsWith('tree_')) return 5;
        if (
            lower.startsWith('ground_') || lower.startsWith('cliff') ||
            lower.startsWith('bridge') || lower.startsWith('river') ||
            lower.startsWith('platform') || lower.startsWith('path')
        ) {
            return 5;
        }
        return 4;
    }

    if (sourcePack === 'Factory Kit') {
        if (lower.startsWith('robot-arm-')) return 1.5;
        return 2;
    }

    if (sourcePack === 'Car Kit') {
        if (CAR_VEHICLE_STEMS.has(lower)) return 1.65;
        if (lower.startsWith('kart-')) return 1.4;
        return 1.5;
    }

    if (sourcePack === 'Watercraft Kit') {
        if (lower.startsWith('cargo-container-')) return 2.2;
        return 1;
    }

    return PACK_DEFAULT_SCALE[sourcePack] ?? 1;
}

export function getNormalizationRule(sourcePack, sourceFilename = '', rawMinY = 0) {
    const scale = getNormalizationScale(sourcePack, sourceFilename);
    const lower = String(sourceFilename).replace(/\.[^.]+$/, '').toLowerCase();
    const keepElevated = sourcePack === 'City Kit Roads' && lower.startsWith('electricity-wires');
    const groundOffset = keepElevated ? 0 : ROUND(-Number(rawMinY || 0) * scale);
    return {
        scale,
        rotation: [0, 0, 0],
        groundOffset,
    };
}

export function normalizeDimensions(rawSize, scale) {
    return rawSize.map(value => ROUND(Math.max(Number(value) || 0, 0.001) * scale));
}
