import { validateEnvironment, serializeEnvironment } from './environment-data.js';
export function downloadEnvironment(environment) {
    const link = document.createElement('a'); link.href = URL.createObjectURL(new Blob([serializeEnvironment(environment)], { type: 'application/json' }));
    link.download = `${environment.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'environment'}.json`; link.click(); URL.revokeObjectURL(link.href);
}
export async function readEnvironmentFile(file) {
    const value = JSON.parse(await file.text());
    if (!validateEnvironment(value)) throw new Error('The selected file is not a valid Drone Lab environment.');
    return value;
}
