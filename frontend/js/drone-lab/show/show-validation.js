import { MAX_DRONE_COUNT, MIN_DRONE_COUNT } from './formation-math.js';

export const ALLOWED_FORMATION_TYPES = new Set([
    'line',
    'circle',
    'grid',
    'v',
    'diamond',
    'arrow',
    'sphere',
    'cube',
    'helix',
    'pyramid',
]);

const HTML_ESCAPE_MAP = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
};

export function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, ch => HTML_ESCAPE_MAP[ch]);
}

function isFiniteNumber(value) {
    return typeof value === 'number' && Number.isFinite(value);
}

function validateVector3Object(value, label) {
    if (value === undefined) return;
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
        throw new Error(`Invalid show JSON: ${label} must be an object.`);
    }
    for (const axis of ['x', 'y', 'z']) {
        if (value[axis] !== undefined && !isFiniteNumber(Number(value[axis]))) {
            throw new Error(`Invalid show JSON: ${label}.${axis} must be a finite number.`);
        }
    }
}

export function validateShowDocument(document) {
    if (!document || typeof document !== 'object' || Array.isArray(document)) {
        throw new Error('Invalid show JSON: expected a show object.');
    }
    if (!Array.isArray(document.formations) || document.formations.length > 5 || !Array.isArray(document.transitions)) {
        throw new Error('Invalid show JSON: formations (max 5) and transitions arrays are required.');
    }

    const ids = new Set();
    for (let index = 0; index < document.formations.length; index += 1) {
        const item = document.formations[index];
        if (!item || typeof item !== 'object' || Array.isArray(item)) {
            throw new Error(`Invalid show JSON: formation ${index + 1} must be an object.`);
        }
        if (typeof item.id !== 'string' || !item.id.trim() || ids.has(item.id)) {
            throw new Error(`Invalid show JSON: formation ${index + 1} has an invalid or duplicate id.`);
        }
        ids.add(item.id);

        if (item.type !== undefined && !ALLOWED_FORMATION_TYPES.has(item.type)) {
            throw new Error(`Invalid show JSON: formation ${item.id} has unknown type "${item.type}".`);
        }
        if (!Number.isInteger(item.count) || item.count < MIN_DRONE_COUNT || item.count > MAX_DRONE_COUNT) {
            throw new Error(`Invalid show JSON: formation ${item.id} count must be an integer between ${MIN_DRONE_COUNT} and ${MAX_DRONE_COUNT}.`);
        }
        if (item.spacing !== undefined && (!isFiniteNumber(Number(item.spacing)) || Number(item.spacing) < 0.2)) {
            throw new Error(`Invalid show JSON: formation ${item.id} spacing must be at least 0.2.`);
        }
        if (item.altitude !== undefined && (!isFiniteNumber(Number(item.altitude)) || Number(item.altitude) < 0)) {
            throw new Error(`Invalid show JSON: formation ${item.id} altitude must be non-negative.`);
        }
        if (item.scale !== undefined && (!isFiniteNumber(Number(item.scale)) || Number(item.scale) < 0.1)) {
            throw new Error(`Invalid show JSON: formation ${item.id} scale must be at least 0.1.`);
        }
        validateVector3Object(item.rotation, `formation ${item.id} rotation`);
        validateVector3Object(item.position, `formation ${item.id} position`);

        if (item.overrides !== undefined) {
            if (!item.overrides || typeof item.overrides !== 'object' || Array.isArray(item.overrides)) {
                throw new Error(`Invalid show JSON: formation ${item.id} overrides must be an object.`);
            }
            for (const [key, coords] of Object.entries(item.overrides)) {
                if (!/^\d+$/.test(key) || Number(key) < 0 || Number(key) >= item.count) {
                    throw new Error(`Invalid show JSON: formation ${item.id} has out-of-range override "${key}".`);
                }
                if (!Array.isArray(coords) || coords.length !== 3 || !coords.every(v => isFiniteNumber(Number(v)))) {
                    throw new Error(`Invalid show JSON: formation ${item.id} override "${key}" must be 3 finite numbers.`);
                }
            }
        }
    }

    if (document.transitions.length !== Math.max(0, document.formations.length - 1)) {
        throw new Error('Invalid show JSON: transitions do not match the sequence.');
    }
    for (let index = 0; index < document.transitions.length; index += 1) {
        const transition = document.transitions[index];
        if (
            !transition
            || typeof transition !== 'object'
            || transition.fromId !== document.formations[index].id
            || transition.toId !== document.formations[index + 1].id
        ) {
            throw new Error(`Invalid show JSON: transition ${index + 1} does not match adjacent formations.`);
        }
        const duration = Number(transition.duration);
        const holdDuration = Number(transition.holdDuration);
        if (!Number.isFinite(duration) || duration < 0 || !Number.isFinite(holdDuration) || holdDuration < 0) {
            throw new Error(`Invalid show JSON: transition ${index + 1} durations must be non-negative numbers.`);
        }
    }
}

export function formatBackendError(error) {
    const message = error instanceof Error ? error.message : String(error || 'Unknown error');
    if (error instanceof TypeError || /failed to fetch|networkerror|load failed/i.test(message)) {
        return 'Backend server unreachable. Start the API server or use Export/Import JSON.';
    }
    return message;
}
