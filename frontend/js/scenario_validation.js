export const MIN_GRID_SIZE = 4;
export const MAX_GRID_SIZE = 30;

function isInteger(value) {
    return Number.isInteger(value);
}

function positionKey(position) {
    return `${position.x},${position.y}`;
}

function isWithinGrid(position, width, height) {
    return position
        && isInteger(position.x)
        && isInteger(position.y)
        && position.x >= 0
        && position.y >= 0
        && position.x < width
        && position.y < height;
}

function isValidCell(position, gridWidth, gridHeight, obstacles) {
    if (!position || !isInteger(position.x) || !isInteger(position.y)) {
        return false;
    }
    if (position.x < 0 || position.x >= gridWidth || position.y < 0 || position.y >= gridHeight) {
        return false;
    }
    if (obstacles.some(obs => obs.position.x === position.x && obs.position.y === position.y)) {
        return false;
    }
    return true;
}

function aStarPathfind(start, goal, gridWidth, gridHeight, obstacles) {
    if (!isValidCell(start, gridWidth, gridHeight, obstacles) || !isValidCell(goal, gridWidth, gridHeight, obstacles)) {
        return { success: false };
    }
    if (start.x === goal.x && start.y === goal.y) {
        return { success: true };
    }

    const directions = [
        { dx: 0, dy: -1 },
        { dx: 0, dy: 1 },
        { dx: -1, dy: 0 },
        { dx: 1, dy: 0 },
    ];

    const openSet = [start];
    const openSetKeys = new Set();
    openSetKeys.add(`${start.x},${start.y}`);
    const cameFrom = new Map();
    cameFrom.set(`${start.x},${start.y}`, null);
    const gScore = new Map();
    gScore.set(`${start.x},${start.y}`, 0);

    const manhattan = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

    let current;  // declared here, assigned in while loop

    while (openSet.length > 0) {
        current = openSet.reduce((a, b) => {
            const aScore = (gScore.get(`${a.x},${a.y}`) || 999999) + manhattan(a, goal);
            const bScore = (gScore.get(`${b.x},${b.y}`) || 999999) + manhattan(b, goal);
            return aScore < bScore ? a : b;
        });

        const currentKey = `${current.x},${current.y}`;
        openSetKeys.delete(currentKey);
        const currentIndex = openSet.indexOf(current);
        if (currentIndex !== -1) openSet.splice(currentIndex, 1);

        if (current.x === goal.x && current.y === goal.y) {
            return { success: true };
        }

        for (const dir of directions) {
            const nx = current.x + dir.dx;
            const ny = current.y + dir.dy;
            if (nx < 0 || nx >= gridWidth || ny < 0 || ny >= gridHeight) continue;
            const neighbor = { x: nx, y: ny };
            if (!isValidCell(neighbor, gridWidth, gridHeight, obstacles)) continue;

            const neighborKey = `${nx},${ny}`;
            const tentativeG = (gScore.get(currentKey) || 0) + 1;

            if (openSetKeys.has(neighborKey)) {
                if (tentativeG < (gScore.get(neighborKey) || 999999)) {
                    cameFrom.set(neighborKey, currentKey);
                    gScore.set(neighborKey, tentativeG);
                }
            } else {
                openSet.push(neighbor);
                openSetKeys.add(neighborKey);
                cameFrom.set(neighborKey, currentKey);
                gScore.set(neighborKey, tentativeG);
            }
        }
    }

    return { success: false };
}

function addCoordinateError(errors, label, position, width, height) {
    if (!position || !isInteger(position.x) || !isInteger(position.y)) {
        errors.push(`${label} must contain integer x and y coordinates.`);
        return false;
    }
    if (!isWithinGrid(position, width, height)) {
        errors.push(`${label} (${position.x}, ${position.y}) is outside the grid.`);
        return false;
    }
    return true;
}

function addUniquePositionError(errors, positions, position, label) {
    if (!position) return;
    const key = positionKey(position);
    if (positions.has(key)) {
        errors.push(`${label} (${position.x}, ${position.y}) is duplicated.`);
    } else {
        positions.add(key);
    }
}

/**
 * Validate the builder's existing scenario representation without performing
 * reachability checks or changing the scenario.
 */
export function validateBuilderScenario(scenario) {
    const errors = [];
    const width = scenario?.grid_width;
    const height = scenario?.grid_height;
    const validWidth = isInteger(width) && width >= MIN_GRID_SIZE && width <= MAX_GRID_SIZE;
    const validHeight = isInteger(height) && height >= MIN_GRID_SIZE && height <= MAX_GRID_SIZE;

    if (!validWidth) {
        errors.push(`Grid width must be an integer between ${MIN_GRID_SIZE} and ${MAX_GRID_SIZE}.`);
    }
    if (!validHeight) {
        errors.push(`Grid height must be an integer between ${MIN_GRID_SIZE} and ${MAX_GRID_SIZE}.`);
    }

    const agents = Array.isArray(scenario?.agents) ? scenario.agents : [];
    const goals = Array.isArray(scenario?.goals) ? scenario.goals : [];
    const obstacles = Array.isArray(scenario?.obstacles) ? scenario.obstacles : [];
    if (!Array.isArray(scenario?.agents)) errors.push('Agents must be a list.');
    if (!Array.isArray(scenario?.goals)) errors.push('Goals must be a list.');
    if (!Array.isArray(scenario?.obstacles)) errors.push('Obstacles must be a list.');

    if (agents.length === 0) errors.push('At least one robot must exist.');

    const agentIds = new Set();
    const agentPositions = new Set();
    const agentById = new Map();
    agents.forEach((agent, index) => {
        const label = `Robot ${agent?.id || `at index ${index}`}`;
        if (typeof agent?.id !== 'string' || !agent.id.trim()) {
            errors.push(`Robot at index ${index} must have a non-empty ID.`);
        } else if (agentIds.has(agent.id)) {
            errors.push(`Robot ID '${agent.id}' is duplicated.`);
        } else {
            agentIds.add(agent.id);
            agentById.set(agent.id, agent);
        }

        if (addCoordinateError(errors, `${label} position`, agent?.position, width, height)) {
            addUniquePositionError(errors, agentPositions, agent.position, 'Robot position');
        }
        addCoordinateError(errors, `${label} goal`, agent?.goal, width, height);
    });

    const obstaclePositions = new Set();
    obstacles.forEach((obstacle, index) => {
        const label = `Obstacle ${obstacle?.id || `at index ${index}`}`;
        if (addCoordinateError(errors, `${label} position`, obstacle?.position, width, height)) {
            addUniquePositionError(errors, obstaclePositions, obstacle.position, 'Obstacle position');
            if (agentPositions.has(positionKey(obstacle.position))) {
                errors.push(`${label} overlaps a robot position.`);
            }
        }
    });

    const goalIds = new Set();
    const goalPositions = new Set();
    const goalsByAgent = new Map();
    goals.forEach((goal, index) => {
        const label = `Goal ${goal?.id || `at index ${index}`}`;
        if (typeof goal?.id !== 'string' || !goal.id.trim()) {
            errors.push(`Goal at index ${index} must have a non-empty ID.`);
        } else if (goalIds.has(goal.id)) {
            errors.push(`Goal ID '${goal.id}' is duplicated.`);
        } else {
            goalIds.add(goal.id);
        }

        if (typeof goal?.assigned_agent_id !== 'string' || !goal.assigned_agent_id.trim()) {
            errors.push(`${label} must reference an existing robot.`);
        } else if (!agentById.has(goal.assigned_agent_id)) {
            errors.push(`${label} references missing robot '${goal.assigned_agent_id}'.`);
        } else {
            const assigned = goalsByAgent.get(goal.assigned_agent_id) || [];
            assigned.push(goal);
            goalsByAgent.set(goal.assigned_agent_id, assigned);
        }

        if (addCoordinateError(errors, `${label} position`, goal?.position, width, height)) {
            addUniquePositionError(errors, goalPositions, goal.position, 'Goal position');
            if (obstaclePositions.has(positionKey(goal.position))) {
                errors.push(`${label} overlaps an obstacle.`);
            }
            if (agentPositions.has(positionKey(goal.position))) {
                errors.push(`${label} overlaps a robot position.`);
            }
        }
    });

    agents.forEach(agent => {
        const assignedGoals = goalsByAgent.get(agent?.id) || [];
        if (assignedGoals.length === 0) {
            errors.push(`Robot '${agent?.id || 'unknown'}' must have exactly one assigned goal.`);
        } else if (assignedGoals.length > 1) {
            errors.push(`Robot '${agent.id}' has multiple assigned goals.`);
        } else if (agent?.goal && assignedGoals[0]?.position
            && (agent.goal.x !== assignedGoals[0].position.x || agent.goal.y !== assignedGoals[0].position.y)) {
            errors.push(`Robot '${agent.id}' goal does not match its assigned goal.`);
        }
    });

    return { valid: errors.length === 0, errors };
}

/**
 * Check reachability: for each robot, determine whether it can reach its
 * assigned goal using A* pathfinding, considering only static obstacles
 * and grid boundaries (not other robots — multi-agent conflicts are
 * handled by the simulation engine).
 */
export function checkReachability(scenario) {
    const structural = validateBuilderScenario(scenario);
    if (!structural.valid) {
        return {
            valid: false,
            structuralErrors: structural.errors,
            unreachable: [],
        };
    }

    const width = scenario?.grid_width;
    const height = scenario?.grid_height;
    const obstacles = Array.isArray(scenario?.obstacles) ? scenario.obstacles : [];
    const agents = Array.isArray(scenario?.agents) ? scenario.agents : [];
    const goals = Array.isArray(scenario?.goals) ? scenario.goals : [];

    const unreachable = [];

    agents.forEach(agent => {
        const assignedGoal = goals.find(g => g.assigned_agent_id === agent.id);
        if (!assignedGoal) {
            unreachable.push({
                robotId: agent.id,
                message: `Robot '${agent.id}' has no assigned goal.`,
            });
            return;
        }

        const result = aStarPathfind(
            agent.position,
            assignedGoal.position,
            width,
            height,
            obstacles,
        );

        if (!result.success) {
            unreachable.push({
                robotId: agent.id,
                message: result.message || `Goal '${assignedGoal.id}' is unreachable from robot '${agent.id}'.`,
            });
        }
    });

    return {
        valid: unreachable.length === 0,
        structuralErrors: [],
        unreachable,
    };
}
