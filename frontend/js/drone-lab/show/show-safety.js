export function detectConflicts(positions, minimumSeparation) {
    const threshold = Math.max(.1, Number(minimumSeparation) || 2);
    const conflicts = [];
    for (let a = 0; a < positions.length; a += 1) for (let b = a + 1; b < positions.length; b += 1) if (positions[a].distanceTo(positions[b]) < threshold) conflicts.push({ a, b, distance: positions[a].distanceTo(positions[b]) });
    return conflicts;
}

export function safetySummary(timeline, minimumSeparation, worldPositions) {
    const conflicts = timeline.flatMap(step => detectConflicts(worldPositions(step), minimumSeparation).map(conflict => ({ ...conflict, formation: step.name })));
    return { conflicts, count: conflicts.length };
}
