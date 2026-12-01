export const droneFeatures = [
    { id: 'show', name: 'Drone Show Designer', description: 'Design coordinated formations, transitions and synchronized aerial performances.', icon: '<path d="M12 3 3 7.5l9 4.5 9-4.5L12 3Zm-6.5 8.8L12 15l6.5-3.2M5.5 15 12 18.2l6.5-3.2M12 12v9"/>' },
    { id: 'environment', name: 'Environment Builder', description: 'Compose terrain, structures, obstacles and conditions for a controlled airspace.', icon: '<path d="m4 15 8 4 8-4M4 9l8 4 8-4-8-4-8 4Zm0 0v6m16-6v6M12 13v6"/>' },
    { id: 'missions', name: 'Mission & Fleet Planner', description: 'Configure fleets, assign roles and plan safe trajectories for autonomous missions.', icon: '<path d="M5 20V7m0 0 7-4 7 4-7 4-7-4Zm7 4V11m0 0 4-2m-4 2-4-2"/><circle cx="18" cy="17" r="3"/>' },
    { id: 'simulation', name: 'Simulation & Testing', description: 'Run and inspect coordinated flights with playback, monitoring and scenario controls.', icon: '<path d="m8 5 10 7-10 7V5Z"/><path d="M4 5v14"/>' },
    { id: 'analytics', name: 'Analytics & Evaluation', description: 'Evaluate formations, completion, conflicts, coordination and performance.', icon: '<path d="M5 19V9m7 10V5m7 14v-7M3 21h18"/>' },
];

export function getFeature(id) {
    return droneFeatures.find(feature => feature.id === id) || droneFeatures[0];
}
