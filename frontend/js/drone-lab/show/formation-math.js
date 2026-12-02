export const MIN_DRONE_COUNT = 1;
export const MAX_DRONE_COUNT = 200;

export function clampDroneCount(count, fallback = 1) {
    const parsed = Number(count);
    if (!Number.isFinite(parsed)) return fallback;
    return Math.max(MIN_DRONE_COUNT, Math.min(MAX_DRONE_COUNT, Math.round(parsed)));
}

export function clampSelectedDroneIndex(index, count) {
    const total = Math.max(0, Math.round(Number(count) || 0));
    if (total === 0) return 0;
    const parsed = Math.round(Number(index) || 0);
    return Math.max(0, Math.min(total - 1, parsed));
}

export function pruneFormationOverrides(overrides, count) {
    if (!overrides || typeof overrides !== 'object') return {};
    const limit = clampDroneCount(count);
    const cleaned = {};
    for (const [key, value] of Object.entries(overrides)) {
        if (!/^\d+$/.test(key)) continue;
        const index = Number(key);
        if (index < 0 || index >= limit) continue;
        if (!Array.isArray(value) || value.length !== 3) continue;
        const coords = value.map(Number);
        if (coords.every(Number.isFinite)) cleaned[key] = coords;
    }
    return cleaned;
}

export function normalizeFormation(formation = {}) {
    const count = clampDroneCount(formation.count ?? formation.droneCount ?? 8, 8);
    const spacing = Math.max(0.2, Number.isFinite(Number(formation.spacing)) ? Number(formation.spacing) : 3);
    const altitude = Math.max(0, Number.isFinite(Number(formation.altitude)) ? Number(formation.altitude) : 12);
    const scale = Math.max(0.1, Number.isFinite(Number(formation.scale)) ? Number(formation.scale) : 1);
    const rotation = {
        x: Number.isFinite(Number(formation.rotation?.x)) ? Number(formation.rotation.x) : 0,
        y: Number.isFinite(Number(formation.rotation?.y)) ? Number(formation.rotation.y) : 0,
        z: Number.isFinite(Number(formation.rotation?.z)) ? Number(formation.rotation.z) : 0,
    };
    const position = {
        x: Number.isFinite(Number(formation.position?.x)) ? Number(formation.position.x) : 0,
        y: Number.isFinite(Number(formation.position?.y)) ? Number(formation.position.y) : 0,
        z: Number.isFinite(Number(formation.position?.z)) ? Number(formation.position.z) : 0,
    };
    return {
        ...formation,
        count,
        spacing,
        altitude,
        scale,
        rotation,
        position,
        overrides: pruneFormationOverrides(formation.overrides, count),
    };
}

function eulerXYZToQuaternion(rx, ry, rz) {
    const c1 = Math.cos(rx / 2);
    const c2 = Math.cos(ry / 2);
    const c3 = Math.cos(rz / 2);
    const s1 = Math.sin(rx / 2);
    const s2 = Math.sin(ry / 2);
    const s3 = Math.sin(rz / 2);
    return {
        x: s1 * c2 * c3 + c1 * s2 * s3,
        y: c1 * s2 * c3 - s1 * c2 * s3,
        z: c1 * c2 * s3 + s1 * s2 * c3,
        w: c1 * c2 * c3 - s1 * s2 * s3,
    };
}

function rotateByQuaternion(point, q) {
    const ix = q.w * point.x + q.y * point.z - q.z * point.y;
    const iy = q.w * point.y + q.z * point.x - q.x * point.z;
    const iz = q.w * point.z + q.x * point.y - q.y * point.x;
    const iw = -q.x * point.x - q.y * point.y - q.z * point.z;
    return {
        x: ix * q.w + iw * -q.x + iy * -q.z - iz * -q.y,
        y: iy * q.w + iw * -q.y + iz * -q.x - ix * -q.z,
        z: iz * q.w + iw * -q.z + ix * -q.y - iy * -q.x,
    };
}

function formationOrigin(formation) {
    const normalized = normalizeFormation(formation);
    return {
        x: normalized.position.x,
        y: normalized.altitude + normalized.position.y,
        z: normalized.position.z,
        scale: normalized.scale,
        rotation: normalized.rotation,
    };
}

export function localToWorldPoint(localPoint, formation) {
    const { x: ox, y: oy, z: oz, scale, rotation } = formationOrigin(formation);
    const scaled = {
        x: (Number(localPoint?.x) || 0) * scale,
        y: (Number(localPoint?.y) || 0) * scale,
        z: (Number(localPoint?.z) || 0) * scale,
    };
    const q = eulerXYZToQuaternion(rotation.x, rotation.y, rotation.z);
    const rotated = rotateByQuaternion(scaled, q);
    return {
        x: rotated.x + ox,
        y: rotated.y + oy,
        z: rotated.z + oz,
    };
}

export function worldToLocalPoint(worldPoint, formation) {
    const { x: ox, y: oy, z: oz, scale, rotation } = formationOrigin(formation);
    const translated = {
        x: (Number(worldPoint?.x) || 0) - ox,
        y: (Number(worldPoint?.y) || 0) - oy,
        z: (Number(worldPoint?.z) || 0) - oz,
    };
    const q = eulerXYZToQuaternion(rotation.x, rotation.y, rotation.z);
    const qInv = { x: -q.x, y: -q.y, z: -q.z, w: q.w };
    const unrotated = rotateByQuaternion(translated, qInv);
    return [unrotated.x / scale, unrotated.y / scale, unrotated.z / scale];
}
