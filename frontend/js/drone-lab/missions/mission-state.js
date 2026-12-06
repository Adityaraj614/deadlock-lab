export const MISSION_ROLES = ['Search Lead', 'Search Support', 'Relay / Mapping', 'Backup'];
export const MISSION_TYPES = ['Search & Rescue'];

const ROLE_NORMALIZATION = {
    'search lead': 'Search Lead',
    'search support': 'Search Support',
    'relay / mapping': 'Relay / Mapping',
    'relay/mapping': 'Relay / Mapping',
    'backup': 'Backup',
    'medical payload': 'Backup',
};

export function normalizeRole(role) {
    if (typeof role !== 'string') return 'Search Support';
    const trimmed = role.trim();
    if (MISSION_ROLES.includes(trimmed)) return trimmed;
    return ROLE_NORMALIZATION[trimmed.toLowerCase()] || 'Search Support';
}

export function defaultSettings() {
    return {
        flightAltitude: 10,
        cruiseSpeed: 6,
        searchSpeed: 3.5,
        minSeparation: 3,
        seed: 42,
        targetCount: 2,
        returnHomeOnComplete: true,
    };
}

export function defaultDroneStartPosition(index, count = 3, environment = null, altitude = 10) {
    const spawns = (environment?.objects || []).filter(obj => obj.category === 'spawn' || obj.type === 'spawn-point');
    if (spawns[index]?.position) {
        return {
            x: Number(spawns[index].position.x) || 0,
            y: Math.max(2, Number(altitude) || 10),
            z: Number(spawns[index].position.z) || 0,
        };
    }
    const groundW = Number(environment?.ground?.width) || 100;
    const groundD = Number(environment?.ground?.depth) || 100;
    const spread = Math.min(groundW * 0.55, Math.max(12, (count - 1) * 8));
    const offsetX = count <= 1 ? 0 : ((index / (count - 1)) - 0.5) * spread;
    const offsetZ = Math.min(groundD * 0.36, Math.max(10, groundD * 0.32));
    return {
        x: Math.round(offsetX * 10) / 10,
        y: Math.max(2, Number(altitude) || 10),
        z: Math.round(offsetZ * 10) / 10,
    };
}

export function createDefaultMission(environment = null) {
    const settings = defaultSettings();
    const drones = [
        { id: 'DR-01', role: 'Search Lead', startPosition: defaultDroneStartPosition(0, 3, environment, settings.flightAltitude), status: 'idle' },
        { id: 'DR-02', role: 'Search Support', startPosition: defaultDroneStartPosition(1, 3, environment, settings.flightAltitude), status: 'idle' },
        { id: 'DR-03', role: 'Relay / Mapping', startPosition: defaultDroneStartPosition(2, 3, environment, settings.flightAltitude), status: 'idle' },
    ];
    return {
        id: '',
        name: '',
        type: 'Search & Rescue',
        description: '',
        objective: '',
        environmentId: environment?.id || '',
        environmentMeta: environment
            ? {
                id: environment.id,
                name: environment.name,
                ground: { ...environment.ground },
                objectCount: (environment.objects || []).length,
                updatedAt: environment.updatedAt || null,
            }
            : null,
        drones,
        zones: [],
        settings,
    };
}

export function normalizeMissionDraft(raw, environment = null) {
    const base = createDefaultMission(environment);
    if (!raw || typeof raw !== 'object') return base;
    const settings = { ...base.settings, ...(raw.settings || {}) };
    const drones = Array.isArray(raw.drones) && raw.drones.length
        ? raw.drones.map((drone, index, arr) => ({
            id: String(drone.id || `DR-${String(index + 1).padStart(2, '0')}`),
            role: normalizeRole(drone.role),
            startPosition: drone.startPosition && typeof drone.startPosition === 'object'
                ? {
                    x: Number(drone.startPosition.x) || 0,
                    y: Number.isFinite(Number(drone.startPosition.y)) ? Number(drone.startPosition.y) : settings.flightAltitude,
                    z: Number(drone.startPosition.z) || 0,
                }
                : defaultDroneStartPosition(index, arr.length, environment, settings.flightAltitude),
            status: drone.status || 'idle',
        }))
        : base.drones;

    const zones = Array.isArray(raw.zones)
        ? raw.zones.map((zone, index) => ({
            id: String(zone.id || `zone-${index + 1}`),
            name: String(zone.name || `Search Zone ${index + 1}`),
            position: zone.position && typeof zone.position === 'object'
                ? {
                    x: Number(zone.position.x) || 0,
                    y: Number(zone.position.y) || 0,
                    z: Number(zone.position.z) || 0,
                }
                : { x: ((index % 3) - 1) * 22, y: 0, z: Math.floor(index / 3) * 18 - 10 },
            width: Number(zone.width) > 0 ? Number(zone.width) : 18,
            depth: Number(zone.depth) > 0 ? Number(zone.depth) : 14,
            priority: Math.min(5, Math.max(1, Math.round(Number(zone.priority) || 3))),
            assignedDroneId: String(zone.assignedDroneId || zone.owner || drones[index % drones.length]?.id || ''),
            enabled: zone.enabled !== false,
        }))
        : [];

    return {
        id: String(raw.id || ''),
        name: String(raw.name || ''),
        type: MISSION_TYPES.includes(raw.type) ? raw.type : 'Search & Rescue',
        description: String(raw.description || ''),
        objective: String(raw.objective || ''),
        environmentId: String(raw.environmentId || environment?.id || ''),
        environmentMeta: raw.environmentMeta || (environment
            ? {
                id: environment.id,
                name: environment.name,
                ground: { ...environment.ground },
                objectCount: (environment.objects || []).length,
                updatedAt: environment.updatedAt || null,
            }
            : null),
        drones,
        zones,
        settings,
        createdAt: raw.createdAt || null,
        updatedAt: raw.updatedAt || null,
        lastResult: raw.lastResult || null,
        environmentMissing: Boolean(raw.environmentMissing),
    };
}

export function validateMissionConfig(mission, environment = null) {
    const errors = [];
    if (!mission || typeof mission !== 'object') {
        return ['Mission configuration is missing.'];
    }
    if (!mission.environmentId) {
        errors.push('Select a saved environment before saving.');
    } else if (!environment) {
        errors.push(`Selected environment (${mission.environmentId}) could not be loaded.`);
    }

    if (!String(mission.name || '').trim()) {
        errors.push('Mission name is required.');
    }
    if (!String(mission.objective || '').trim()) {
        errors.push('Search objective is required.');
    }

    const ground = environment?.ground || mission.environmentMeta?.ground || { width: 100, depth: 100, maxAltitude: 120 };
    const halfW = (Number(ground.width) || 100) / 2;
    const halfD = (Number(ground.depth) || 100) / 2;
    const maxAlt = Number(ground.maxAltitude) || 120;

    const drones = Array.isArray(mission.drones) ? mission.drones : [];
    if (drones.length < 3 || drones.length > 5) {
        errors.push(`Fleet must contain 3 to 5 drones (currently ${drones.length}).`);
    }

    const droneIds = new Set();
    drones.forEach((drone, index) => {
        const id = String(drone.id || '').trim();
        if (!id) {
            errors.push(`Drone #${index + 1} needs a non-empty ID.`);
        } else if (droneIds.has(id)) {
            errors.push(`Duplicate drone ID '${id}'. Each drone ID must be unique.`);
        } else {
            droneIds.add(id);
        }

        const pos = drone.startPosition;
        if (!pos || !Number.isFinite(pos.x) || !Number.isFinite(pos.y) || !Number.isFinite(pos.z)) {
            errors.push(`Drone '${id || index + 1}' has an invalid starting position.`);
        } else {
            if (Math.abs(pos.x) > halfW || Math.abs(pos.z) > halfD) {
                errors.push(`Drone '${id || index + 1}' start position (${pos.x}, ${pos.z}) is outside environment ground (±${halfW}, ±${halfD}).`);
            }
            if (pos.y < 0 || pos.y > maxAlt) {
                errors.push(`Drone '${id || index + 1}' start altitude (${pos.y} m) must be between 0 and ${maxAlt} m.`);
            }
        }
    });

    const zones = Array.isArray(mission.zones) ? mission.zones : [];
    if (zones.length === 0) {
        errors.push('Add at least one search zone.');
    } else {
        const zoneIds = new Set();
        let enabledCount = 0;
        zones.forEach((zone, index) => {
            const zid = String(zone.id || '').trim();
            const label = String(zone.name || '').trim() || `Zone #${index + 1}`;
            if (!zid) {
                errors.push(`Zone '${label}' is missing an ID.`);
            } else if (zoneIds.has(zid)) {
                errors.push(`Duplicate zone ID '${zid}'.`);
            } else {
                zoneIds.add(zid);
            }

            if (!String(zone.name || '').trim()) {
                errors.push(`Search zone #${index + 1} needs a name.`);
            }
            if (!Number.isFinite(zone.width) || zone.width < 2 || zone.width > ground.width) {
                errors.push(`Zone '${label}' width must be between 2 m and ${ground.width} m.`);
            }
            if (!Number.isFinite(zone.depth) || zone.depth < 2 || zone.depth > ground.depth) {
                errors.push(`Zone '${label}' depth must be between 2 m and ${ground.depth} m.`);
            }
            const pos = zone.position;
            if (!pos || !Number.isFinite(pos.x) || !Number.isFinite(pos.z)) {
                errors.push(`Zone '${label}' has an invalid position.`);
            } else if (Math.abs(pos.x) > halfW || Math.abs(pos.z) > halfD) {
                errors.push(`Zone '${label}' center (${pos.x}, ${pos.z}) is outside ground bounds (±${halfW}, ±${halfD}).`);
            }
            if (zone.enabled !== false) {
                enabledCount += 1;
                if (!zone.assignedDroneId) {
                    errors.push(`Enabled zone '${label}' must be assigned to a drone.`);
                } else if (!droneIds.has(zone.assignedDroneId)) {
                    errors.push(`Zone '${label}' references unknown drone '${zone.assignedDroneId}'.`);
                }
            } else if (zone.assignedDroneId && !droneIds.has(zone.assignedDroneId)) {
                errors.push(`Zone '${label}' references unknown drone '${zone.assignedDroneId}'.`);
            }
        });
        if (enabledCount === 0) {
            errors.push('Enable at least one search zone.');
        }
    }

    const settings = mission.settings || {};
    if (!Number.isFinite(settings.flightAltitude) || settings.flightAltitude < 2 || settings.flightAltitude > maxAlt) {
        errors.push(`Flight altitude must be between 2 m and ${maxAlt} m.`);
    }
    if (!Number.isFinite(settings.cruiseSpeed) || settings.cruiseSpeed <= 0 || settings.cruiseSpeed > 40) {
        errors.push('Cruise speed must be between 0.1 and 40 m/s.');
    }
    if (!Number.isFinite(settings.searchSpeed) || settings.searchSpeed <= 0 || settings.searchSpeed > 25) {
        errors.push('Search speed must be between 0.1 and 25 m/s.');
    }

    return errors;
}

export function clampPointToGround(x, z, environment) {
    const halfW = (Number(environment?.ground?.width) || 100) / 2;
    const halfD = (Number(environment?.ground?.depth) || 100) / 2;
    return {
        x: Math.round(Math.max(-halfW, Math.min(halfW, x)) * 10) / 10,
        z: Math.round(Math.max(-halfD, Math.min(halfD, z)) * 10) / 10,
    };
}
