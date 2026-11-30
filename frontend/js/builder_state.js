function samePosition(left, right) {
    return left?.x === right?.x && left?.y === right?.y;
}

function validPosition(scenario, position) {
    return Number.isInteger(position?.x)
        && Number.isInteger(position?.y)
        && position.x >= 0
        && position.x < scenario.grid_width
        && position.y >= 0
        && position.y < scenario.grid_height;
}

export function selectRobot(scenario, robotId) {
    return scenario?.agents?.some(agent => agent.id === robotId) ? robotId : null;
}

export function cancelRobotSelection() {
    return null;
}

export function moveRobot(scenario, robotId, position) {
    const robot = scenario?.agents?.find(agent => agent.id === robotId);
    if (!robot) return { moved: false, error: 'Select a robot before moving it.' };
    if (!validPosition(scenario, position)) {
        return { moved: false, error: 'Robot movement must stay inside the grid.' };
    }
    if (scenario.obstacles.some(obstacle => samePosition(obstacle.position, position))) {
        return { moved: false, error: 'A robot cannot move onto an obstacle.' };
    }
    if (scenario.goals.some(goal => samePosition(goal.position, position))) {
        return { moved: false, error: 'A robot cannot move onto a goal.' };
    }
    if (scenario.agents.some(agent => agent.id !== robotId && samePosition(agent.position, position))) {
        return { moved: false, error: 'A robot cannot move onto another robot.' };
    }
    robot.position = { x: position.x, y: position.y };
    return { moved: true, robot };
}

export function addRobot(scenario, position, id) {
    if (!validPosition(scenario, position)) {
        return { added: false, error: 'A robot must be placed inside the grid.' };
    }
    if (scenario.obstacles.some(obstacle => samePosition(obstacle.position, position))) {
        return { added: false, error: 'A robot cannot be placed on an obstacle.' };
    }
    if (scenario.goals.some(goal => samePosition(goal.position, position))) {
        return { added: false, error: 'A robot cannot be placed on a goal.' };
    }
    if (scenario.agents.some(agent => samePosition(agent.position, position))) {
        return { added: false, error: 'A robot cannot be placed on another robot.' };
    }
    const robot = {
        id,
        position: { x: position.x, y: position.y },
        goal: { x: position.x, y: position.y },
        status: 'idle',
        priority: 1,
        speed: 1,
    };
    scenario.agents.push(robot);
    return { added: true, robot };
}
