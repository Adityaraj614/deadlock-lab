export function resolveTransitionTiming(fromStep, toStep, transitions = []) {
    const match = transitions?.find(item => item.fromId === fromStep?.id && item.toId === toStep?.id);
    if (match) {
        const rawDuration = Number(match.duration);
        const rawHold = Number(match.holdDuration);
        return {
            duration: Number.isFinite(rawDuration) ? Math.max(0, rawDuration) : 3,
            holdDuration: Number.isFinite(rawHold) ? Math.max(0, rawHold) : 5,
        };
    }
    const fallbackDuration = Number(fromStep?.transition);
    const fallbackHold = Number(toStep?.duration);
    return {
        duration: Number.isFinite(fallbackDuration) ? Math.max(0, fallbackDuration) : 3,
        holdDuration: Number.isFinite(fallbackHold) ? Math.max(0, fallbackHold) : 5,
    };
}

export function getSingleFormationDuration(step) {
    const raw = Number(step?.duration);
    return Number.isFinite(raw) ? Math.max(0, raw) : 5;
}

export function computeShowDuration(timeline = [], transitions = []) {
    if (!Array.isArray(timeline) || timeline.length === 0) return 0;
    if (timeline.length === 1) return getSingleFormationDuration(timeline[0]);
    let total = 0;
    for (let i = 0; i < timeline.length - 1; i += 1) {
        const timing = resolveTransitionTiming(timeline[i], timeline[i + 1], transitions);
        total += timing.duration + timing.holdDuration;
    }
    return total;
}

export function evaluateShowPlayback(timeline = [], transitions = [], elapsed = 0) {
    if (!Array.isArray(timeline) || timeline.length === 0) {
        return {
            elapsed: 0,
            totalDuration: 0,
            completed: false,
            stepIndex: -1,
            transitionIndex: -1,
            fromStep: null,
            toStep: null,
            blend: 0,
            inTransition: false,
        };
    }

    const totalDuration = computeShowDuration(timeline, transitions);
    const clampedElapsed = Math.max(0, Math.min(Number(elapsed) || 0, totalDuration));
    const completed = totalDuration > 0 ? clampedElapsed >= totalDuration : true;

    if (timeline.length === 1) {
        return {
            elapsed: clampedElapsed,
            totalDuration,
            completed,
            stepIndex: 0,
            transitionIndex: -1,
            fromStep: timeline[0],
            toStep: null,
            blend: 0,
            inTransition: false,
        };
    }

    let cursor = 0;
    for (let i = 0; i < timeline.length - 1; i += 1) {
        const step = timeline[i];
        const destination = timeline[i + 1];
        const { duration, holdDuration } = resolveTransitionTiming(step, destination, transitions);

        if (duration > 0 && clampedElapsed < cursor + duration) {
            return {
                elapsed: clampedElapsed,
                totalDuration,
                completed: false,
                stepIndex: i,
                transitionIndex: i,
                fromStep: step,
                toStep: destination,
                blend: Math.min(1, (clampedElapsed - cursor) / duration),
                inTransition: true,
            };
        }
        cursor += duration;

        const isLast = i === timeline.length - 2;
        if (holdDuration > 0 && (isLast ? clampedElapsed <= cursor + holdDuration : clampedElapsed < cursor + holdDuration)) {
            return {
                elapsed: clampedElapsed,
                totalDuration,
                completed: isLast && clampedElapsed >= totalDuration,
                stepIndex: i + 1,
                transitionIndex: -1,
                fromStep: destination,
                toStep: null,
                blend: 0,
                inTransition: false,
            };
        }
        cursor += holdDuration;
    }

    return {
        elapsed: clampedElapsed,
        totalDuration,
        completed: true,
        stepIndex: timeline.length - 1,
        transitionIndex: -1,
        fromStep: timeline[timeline.length - 1],
        toStep: null,
        blend: 0,
        inTransition: false,
    };
}
