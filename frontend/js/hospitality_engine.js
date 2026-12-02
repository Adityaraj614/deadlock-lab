import { cloneHospitalityMap, getHospitalityMap } from './hospitality_maps.js';

export const HOSPITALITY_STRATEGIES = ['full', 'priority', 'reservation', 'deadlock'];

const DIRECTIONS = [
    [0, -1],
    [1, 0],
    [0, 1],
    [-1, 0],
];

const keyOf = (x, y) => `${x},${y}`;
const manhattan = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

/**
 * Grid A* pathfinder with optional blocked-cell set and time-step reservation check.
 */
export function findPath(start, goal, gridWidth, gridHeight, obstacleSet, blockedSet = null, reservations = null, startStep = 0) {
    if (start.x === goal.x && start.y === goal.y) {
        return [{ x: start.x, y: start.y }];
    }

    const startKey = keyOf(start.x, start.y);
    const goalKey = keyOf(goal.x, goal.y);
    const open = [{ x: start.x, y: start.y, g: 0, f: manhattan(start, goal), t: 0 }];
    const cameFrom = new Map();
    const gScore = new Map([[startKey, 0]]);
    const closed = new Set();

    while (open.length > 0) {
        open.sort((a, b) => a.f - b.f || a.g - b.g);
        const current = open.shift();
        const currentKey = keyOf(current.x, current.y);

        if (currentKey === goalKey) {
            const path = [{ x: current.x, y: current.y }];
            let traceKey = currentKey;
            while (cameFrom.has(traceKey)) {
                const prev = cameFrom.get(traceKey);
                path.unshift({ x: prev.x, y: prev.y });
                traceKey = keyOf(prev.x, prev.y);
            }
            return path;
        }

        if (closed.has(currentKey)) continue;
        closed.add(currentKey);

        for (const [dx, dy] of DIRECTIONS) {
            const nx = current.x + dx;
            const ny = current.y + dy;
            if (nx < 0 || nx >= gridWidth || ny < 0 || ny >= gridHeight) continue;

            const nKey = keyOf(nx, ny);
            if (obstacleSet.has(nKey)) continue;
            if (blockedSet && blockedSet.has(nKey) && nKey !== goalKey) continue;

            const nextTime = startStep + current.g + 1;
            let penalty = 0;
            if (reservations) {
                const vKey = `${nKey}@${nextTime}`;
                const eKey = `${currentKey}->${nKey}@${startStep + current.g}`;
                const revKey = `${nKey}->${currentKey}@${startStep + current.g}`;
                if (reservations.vertices.has(vKey) || reservations.edges.has(eKey) || reservations.edges.has(revKey)) {
                    // Treat short-horizon conflicts as high cost so detours/passing bays are preferred
                    penalty = 6;
                }
            }

            const tentativeG = current.g + 1 + penalty;
            if (!gScore.has(nKey) || tentativeG < gScore.get(nKey)) {
                cameFrom.set(nKey, { x: current.x, y: current.y });
                gScore.set(nKey, tentativeG);
                open.push({
                    x: nx,
                    y: ny,
                    g: tentativeG,
                    f: tentativeG + manhattan({ x: nx, y: ny }, goal),
                    t: current.t + 1,
                });
            }
        }
    }

    return null;
}

/**
 * Wait-for graph cycle detector.
 * Edges: A -> B if A proposes moving into B's current position (for distinct agents).
 */
export function detectWaitForCycles(agents, proposals) {
    const posToAgent = new Map();
    agents.forEach(agent => {
        posToAgent.set(keyOf(agent.x, agent.y), agent.id);
    });

    const waitGraph = new Map();
    agents.forEach(agent => {
        const proposal = proposals.get(agent.id);
        if (!proposal) return;
        if (proposal.x === agent.x && proposal.y === agent.y) return;
        const occupantId = posToAgent.get(keyOf(proposal.x, proposal.y));
        if (occupantId && occupantId !== agent.id) {
            waitGraph.set(agent.id, occupantId);
        }
    });

    const deadlocked = new Set();
    const visited = new Set();

    for (const startId of waitGraph.keys()) {
        if (visited.has(startId)) continue;
        const path = [];
        const pathIndex = new Map();
        let curr = startId;

        while (curr && !visited.has(curr)) {
            if (pathIndex.has(curr)) {
                const cycleStart = pathIndex.get(curr);
                for (let i = cycleStart; i < path.length; i += 1) {
                    deadlocked.add(path[i]);
                }
                break;
            }
            pathIndex.set(curr, path.length);
            path.push(curr);
            curr = waitGraph.get(curr) || null;
        }
        path.forEach(id => visited.add(id));
    }

    return [...deadlocked];
}

export class HospitalitySimulation {
    constructor(mapId = 'bistro_narrow_aisle', strategy = 'full', maxSteps = 120) {
        this.load(mapId, strategy, maxSteps);
    }

    load(mapId, strategy = 'full', maxSteps = 120) {
        const map = cloneHospitalityMap(mapId);
        if (!map) {
            throw new Error(`Unknown hospitality map '${mapId}'`);
        }

        this.mapId = map.id;
        this.mapName = map.name;
        this.facilityType = map.facilityType;
        this.subtitle = map.subtitle;
        this.description = map.description;
        this.gridWidth = map.gridWidth;
        this.gridHeight = map.gridHeight;
        this.strategy = HOSPITALITY_STRATEGIES.includes(strategy) ? strategy : 'full';
        this.maxSteps = maxSteps;

        this.obstacles = map.obstacles.map(o => ({ ...o }));
        this.obstacleSet = new Set(this.obstacles.map(o => keyOf(o.x, o.y)));

        this.stations = map.stations.map(s => ({
            ...s,
            activeAgentIds: [],
            queueAgentIds: [],
            totalServed: 0,
        }));
        this.targets = map.targets.map(t => ({ ...t }));

        this.agents = map.agents.map(a => ({
            ...a,
            status: 'idle',
            phase: 'idle', // idle | to_station | at_station | to_target
            assignedRequestId: null,
            carryingLabel: null,
            dwellRemaining: 0,
            yieldCooldown: 0,
            plannedPath: [],
            stepsMoved: 0,
            stepsWaiting: 0,
        }));

        this.requests = map.initialRequests.map(r => ({
            ...r,
            status: 'pending', // pending | assigned | picking_up | delivering | completed
            assignedAgentId: null,
            startedStep: null,
            completedStep: null,
        }));

        this.currentStep = 0;
        this.status = 'ready'; // ready | running | paused | completed | max_steps_reached | deadlocked
        this.nextCustomRequestSeq = 900;
        this.deadlockCycleIds = [];
        this.recentDeadlockKey = null;
        this.congestionCounts = new Map();
        this.events = [];

        this.metrics = {
            total_steps: 0,
            requests_completed: 0,
            total_requests: this.requests.length,
            completion_rate: 0,
            avg_service_time: 0,
            waiting_agents: 0,
            blocked_agents: 0,
            blocked_events: 0,
            resource_waits: 0,
            deadlocks_detected: 0,
            recovery_attempts: 0,
            successful_recoveries: 0,
            collisions_prevented: 0,
            total_path_length: 0,
            agent_utilization: 0,
            active_agent_steps: 0,
        };

        this.logEvent(`Loaded ${this.mapName} (${this.facilityType}) · strategy: ${this.strategy.toUpperCase()}`);
        return this.getState();
    }

    setStrategy(strategy) {
        if (HOSPITALITY_STRATEGIES.includes(strategy)) {
            this.strategy = strategy;
        }
    }

    reset() {
        return this.load(this.mapId, this.strategy, this.maxSteps);
    }

    pause() {
        if (this.status === 'running' || this.status === 'ready') {
            this.status = 'paused';
            this.logEvent(`Simulation paused at step ${this.currentStep}`);
        }
        return this.getState();
    }

    resume() {
        if (this.status === 'paused') {
            this.status = 'running';
            this.logEvent(`Simulation resumed at step ${this.currentStep}`);
        }
        return this.getState();
    }

    injectRequest({ targetId = null, stationId = null, priority = 1, label = null } = {}) {
        const target = targetId
            ? this.targets.find(t => t.id === targetId)
            : this.targets[this.nextCustomRequestSeq % this.targets.length];
        const station = stationId
            ? this.stations.find(s => s.id === stationId)
            : this.stations[this.nextCustomRequestSeq % this.stations.length];

        if (!target || !station) return null;

        const seq = this.nextCustomRequestSeq++;
        const defaultLabel =
            this.facilityType === 'restaurant'
                ? priority === 1
                    ? 'Rush Table Order'
                    : 'Fresh Dish Order'
                : priority === 1
                    ? 'Express Guest Request'
                    : 'Room Supply Request';

        const req = {
            id: `REQ-${seq}`,
            label: label || defaultLabel,
            requestType: priority === 1 ? 'VIP Request' : 'Standard Service',
            targetId: target.id,
            stationId: station.id,
            priority,
            createdStep: this.currentStep,
            status: 'pending',
            assignedAgentId: null,
            startedStep: null,
            completedStep: null,
        };

        this.requests.push(req);
        this.metrics.total_requests = this.requests.length;
        if (this.status === 'completed') {
            this.status = 'ready';
        }
        this.updateEfficiencyMetrics();
        this.logEvent(`New request ${req.id}: ${req.label} → ${target.label} via ${station.name}`);
        return req;
    }

    logEvent(message, kind = 'info') {
        this.events.unshift({ step: this.currentStep, message, kind });
        if (this.events.length > 40) this.events.length = 40;
    }

    stationById(id) {
        return this.stations.find(s => s.id === id) || null;
    }

    targetById(id) {
        return this.targets.find(t => t.id === id) || null;
    }

    requestById(id) {
        return this.requests.find(r => r.id === id) || null;
    }

    allocateRequests() {
        const pending = this.requests
            .filter(r => r.status === 'pending' && r.createdStep <= this.currentStep)
            .sort((a, b) => a.priority - b.priority || a.createdStep - b.createdStep || a.id.localeCompare(b.id));

        for (const req of pending) {
            const idleAgents = this.agents.filter(a => a.phase === 'idle' && !a.assignedRequestId);
            if (!idleAgents.length) break;

            const station = this.stationById(req.stationId);
            const target = this.targetById(req.targetId);
            if (!station || !target) continue;

            idleAgents.sort((a, b) => {
                const distA = manhattan(a, station) + manhattan(station, target);
                const distB = manhattan(b, station) + manhattan(station, target);
                return distA - distB || a.priority - b.priority || a.id.localeCompare(b.id);
            });

            const chosen = idleAgents[0];
            chosen.assignedRequestId = req.id;
            chosen.phase = 'to_station';
            chosen.status = 'moving';
            req.status = 'assigned';
            req.assignedAgentId = chosen.id;
            req.startedStep = this.currentStep;
            this.logEvent(`${chosen.id} assigned ${req.id} (${req.label}) → ${station.code} → ${target.id}`);
        }
    }

    step() {
        if (this.status === 'completed' || this.status === 'max_steps_reached') {
            return this.getState();
        }

        this.status = 'running';
        this.currentStep += 1;
        this.deadlockCycleIds = [];

        // 1. Allocate pending customer requests to idle agents
        this.allocateRequests();

        // 2. Process station dwell timers & resource queues
        this.stations.forEach(station => {
            station.queueAgentIds = [];
        });

        for (const agent of this.agents) {
            if (agent.yieldCooldown > 0) {
                agent.yieldCooldown -= 1;
            }
            if (agent.phase === 'at_station') {
                const req = this.requestById(agent.assignedRequestId);
                const station = req ? this.stationById(req.stationId) : null;
                if (!req || !station) {
                    agent.phase = 'idle';
                    agent.status = 'idle';
                    continue;
                }
                agent.dwellRemaining -= 1;
                if (agent.dwellRemaining <= 0) {
                    station.activeAgentIds = station.activeAgentIds.filter(id => id !== agent.id);
                    station.totalServed += 1;
                    agent.phase = 'to_target';
                    agent.carryingLabel = req.label;
                    req.status = 'delivering';
                    const target = this.targetById(req.targetId);
                    this.logEvent(`${agent.id} picked up ${req.id} at ${station.name}, heading to ${target?.label || req.targetId}`);
                } else {
                    agent.status = 'serving';
                }
            }
        }

        // 3. Plan next move proposals for moving agents
        const useReservation = this.strategy === 'full' || this.strategy === 'reservation';
        const useDeadlockRecovery = this.strategy === 'full' || this.strategy === 'deadlock';
        const usePriority = this.strategy === 'full' || this.strategy === 'priority';

        const reservationTable = { vertices: new Set(), edges: new Set() };
        const proposals = new Map();
        const occupiedMap = new Map(this.agents.map(a => [keyOf(a.x, a.y), a]));

        const sortedAgents = [...this.agents].sort((a, b) => a.priority - b.priority || a.id.localeCompare(b.id));

        for (const agent of sortedAgents) {
            if (agent.phase === 'at_station') {
                proposals.set(agent.id, { x: agent.x, y: agent.y });
                agent.plannedPath = [];
                continue;
            }

            if (agent.yieldCooldown > 0) {
                proposals.set(agent.id, { x: agent.x, y: agent.y });
                agent.status = 'waiting';
                agent.plannedPath = [];
                continue;
            }

            let destination = null;
            if (agent.phase === 'to_station') {
                const req = this.requestById(agent.assignedRequestId);
                destination = req ? this.stationById(req.stationId) : null;
            } else if (agent.phase === 'to_target') {
                const req = this.requestById(agent.assignedRequestId);
                destination = req ? this.targetById(req.targetId) : null;
            } else if (agent.phase === 'idle' && (agent.x !== agent.homeX || agent.y !== agent.homeY)) {
                // Return idle service bot to its staging position so tables/aisles remain clear
                destination = { x: agent.homeX, y: agent.homeY };
            }

            if (!destination) {
                proposals.set(agent.id, { x: agent.x, y: agent.y });
                agent.status = 'idle';
                agent.plannedPath = [];
                continue;
            }

            // If already at station tile, try to acquire a slot
            if (agent.phase === 'to_station' && agent.x === destination.x && agent.y === destination.y) {
                const station = destination;
                if (station.activeAgentIds.length < station.capacity) {
                    station.activeAgentIds.push(agent.id);
                    agent.phase = 'at_station';
                    agent.status = 'serving';
                    agent.dwellRemaining = station.dwellSteps;
                    const req = this.requestById(agent.assignedRequestId);
                    if (req) req.status = 'picking_up';
                    proposals.set(agent.id, { x: agent.x, y: agent.y });
                    agent.plannedPath = [];
                    continue;
                } else {
                    station.queueAgentIds.push(agent.id);
                    this.metrics.resource_waits += 1;
                    agent.status = 'waiting';
                    proposals.set(agent.id, { x: agent.x, y: agent.y });
                    agent.plannedPath = [];
                    continue;
                }
            }

            // Check if destination is a station that is currently full and agent is adjacent
            if (agent.phase === 'to_station') {
                const station = destination;
                const dist = manhattan(agent, station);
                if (dist === 1 && station.activeAgentIds.length >= station.capacity && occupiedMap.has(keyOf(station.x, station.y))) {
                    station.queueAgentIds.push(agent.id);
                    this.metrics.resource_waits += 1;
                    agent.status = 'waiting';
                    proposals.set(agent.id, { x: agent.x, y: agent.y });
                    agent.plannedPath = [station];
                    continue;
                }
            }

            const path = findPath(
                { x: agent.x, y: agent.y },
                { x: destination.x, y: destination.y },
                this.gridWidth,
                this.gridHeight,
                this.obstacleSet,
                null,
                useReservation ? reservationTable : null,
                this.currentStep
            );

            if (path && path.length > 1) {
                const nextCell = path[1];
                proposals.set(agent.id, nextCell);
                agent.plannedPath = path.slice(1);
                if (useReservation) {
                    for (let i = 0; i < Math.min(path.length - 1, 4); i += 1) {
                        const fromKey = keyOf(path[i].x, path[i].y);
                        const toKey = keyOf(path[i + 1].x, path[i + 1].y);
                        const t = this.currentStep + i;
                        reservationTable.vertices.add(`${toKey}@${t + 1}`);
                        reservationTable.edges.add(`${fromKey}->${toKey}@${t}`);
                    }
                }
            } else {
                proposals.set(agent.id, { x: agent.x, y: agent.y });
                agent.plannedPath = [];
            }
        }

        // 4. Detect wait-for deadlock cycles BEFORE blocking/resolving
        const cycleIds = detectWaitForCycles(this.agents, proposals);
        const currentPosMap = new Map(this.agents.map(a => [keyOf(a.x, a.y), a.id]));
        const blockedAgents = new Set();

        // Check vertex conflicts & head-on swaps
        const targetCounts = new Map();
        for (const agent of this.agents) {
            const p = proposals.get(agent.id);
            const k = keyOf(p.x, p.y);
            if (!targetCounts.has(k)) targetCounts.set(k, []);
            targetCounts.get(k).push(agent);
        }

        for (const [, contenders] of targetCounts.entries()) {
            if (contenders.length > 1) {
                contenders.sort((a, b) => (usePriority ? a.priority - b.priority : 0) || a.id.localeCompare(b.id));
                for (let i = 1; i < contenders.length; i += 1) {
                    blockedAgents.add(contenders[i].id);
                    this.metrics.collisions_prevented += 1;
                }
            }
        }

        // Head-on swaps (A -> B and B -> A)
        for (let i = 0; i < this.agents.length; i += 1) {
            for (let j = i + 1; j < this.agents.length; j += 1) {
                const a = this.agents[i];
                const b = this.agents[j];
                const pa = proposals.get(a.id);
                const pb = proposals.get(b.id);
                if (pa.x === b.x && pa.y === b.y && pb.x === a.x && pb.y === a.y) {
                    this.metrics.collisions_prevented += 1;
                    blockedAgents.add(a.id);
                    blockedAgents.add(b.id);
                    if (!cycleIds.includes(a.id)) cycleIds.push(a.id);
                    if (!cycleIds.includes(b.id)) cycleIds.push(b.id);
                }
            }
        }

        // Moving into a cell occupied by an agent that isn't moving out
        let changed = true;
        while (changed) {
            changed = false;
            for (const agent of this.agents) {
                if (blockedAgents.has(agent.id)) continue;
                const p = proposals.get(agent.id);
                if (p.x === agent.x && p.y === agent.y) continue;
                const occupantId = currentPosMap.get(keyOf(p.x, p.y));
                if (occupantId && occupantId !== agent.id) {
                    const occProposal = proposals.get(occupantId);
                    const occStaying = blockedAgents.has(occupantId) || (occProposal.x === this.agents.find(x => x.id === occupantId).x && occProposal.y === this.agents.find(x => x.id === occupantId).y);
                    if (occStaying) {
                        blockedAgents.add(agent.id);
                        this.metrics.collisions_prevented += 1;
                        changed = true;
                    }
                }
            }
        }

        // 5. Handle deadlocks (detection + optional recovery) & polite idle-agent yielding
        let recoveredThisStep = false;
        if (useDeadlockRecovery) {
            for (const agent of this.agents) {
                if (agent.phase === 'idle' || !blockedAgents.has(agent.id)) continue;
                const prop = proposals.get(agent.id);
                if (!prop) continue;
                const blockerId = currentPosMap.get(keyOf(prop.x, prop.y));
                if (!blockerId || blockerId === agent.id) continue;
                const blocker = this.agents.find(a => a.id === blockerId);
                if (blocker && blocker.phase === 'idle') {
                    const freeSpot = DIRECTIONS
                        .map(([dx, dy]) => ({ x: blocker.x + dx, y: blocker.y + dy }))
                        .find(cell =>
                            cell.x >= 0 && cell.x < this.gridWidth &&
                            cell.y >= 0 && cell.y < this.gridHeight &&
                            !this.obstacleSet.has(keyOf(cell.x, cell.y)) &&
                            !currentPosMap.has(keyOf(cell.x, cell.y)) &&
                            !(cell.x === prop.x && cell.y === prop.y)
                        );
                    if (freeSpot) {
                        proposals.set(blocker.id, freeSpot);
                        blockedAgents.delete(blocker.id);
                        blockedAgents.delete(agent.id);
                        blocker.yieldCooldown = 2;
                    }
                }
            }
        }

        if (cycleIds.length >= 2) {
            const cycleKey = [...cycleIds].sort().join(',');
            this.deadlockCycleIds = [...cycleIds];
            if (this.recentDeadlockKey !== cycleKey || useDeadlockRecovery) {
                this.metrics.deadlocks_detected += 1;
                this.recentDeadlockKey = cycleKey;
                this.logEvent(`Deadlock detected among ${cycleIds.join(', ')}`, 'deadlock');
            }

            if (useDeadlockRecovery) {
                this.metrics.recovery_attempts += 1;
                const recovered = this.recoverFromDeadlock(cycleIds, proposals, blockedAgents);
                if (recovered) {
                    recoveredThisStep = true;
                    this.metrics.successful_recoveries += 1;
                    this.recentDeadlockKey = null;
                }
            } else {
                cycleIds.forEach(id => {
                    const ag = this.agents.find(a => a.id === id);
                    if (ag) ag.status = 'deadlocked';
                });
            }
        } else {
            this.recentDeadlockKey = null;
        }

        // 6. Apply conflict-free movements & complete deliveries
        for (const agent of this.agents) {
            const prop = proposals.get(agent.id);
            const moving = prop && (prop.x !== agent.x || prop.y !== agent.y);

            if (moving && !blockedAgents.has(agent.id)) {
                agent.x = prop.x;
                agent.y = prop.y;
                agent.stepsMoved += 1;
                this.metrics.total_path_length += 1;
                if (agent.phase !== 'at_station') {
                    agent.status = agent.phase === 'to_target' ? 'delivering' : 'moving';
                }
                const ck = keyOf(agent.x, agent.y);
                this.congestionCounts.set(ck, (this.congestionCounts.get(ck) || 0) + 1);
            } else if (agent.phase !== 'idle' && agent.phase !== 'at_station') {
                if (cycleIds.includes(agent.id) && !recoveredThisStep) {
                    agent.status = 'deadlocked';
                    agent.stepsWaiting += 1;
                    this.metrics.blocked_events += 1;
                } else {
                    agent.status = 'waiting';
                    agent.stepsWaiting += 1;
                    this.metrics.blocked_events += 1;
                }
            }

            if (agent.phase !== 'idle') {
                this.metrics.active_agent_steps += 1;
            }

            // Check target completion
            if (agent.phase === 'to_target') {
                const req = this.requestById(agent.assignedRequestId);
                const target = req ? this.targetById(req.targetId) : null;
                if (req && target && agent.x === target.x && agent.y === target.y) {
                    req.status = 'completed';
                    req.completedStep = this.currentStep;
                    agent.phase = 'idle';
                    agent.status = 'completed';
                    agent.assignedRequestId = null;
                    agent.carryingLabel = null;
                    agent.plannedPath = [];
                    this.logEvent(`${agent.id} completed ${req.id} at ${target.label} (step ${this.currentStep})`, 'success');
                }
            }
        }

        // 7. Update efficiency metrics & termination checks
        this.updateEfficiencyMetrics();

        const allRequestsDone = this.requests.every(r => r.status === 'completed');
        if (allRequestsDone) {
            this.status = 'completed';
            this.logEvent(`All ${this.requests.length} customer requests completed in ${this.currentStep} steps!`, 'success');
        } else if (this.currentStep >= this.maxSteps) {
            this.status = 'max_steps_reached';
            this.logEvent(`Reached max step limit (${this.maxSteps})`, 'warning');
        } else if (cycleIds.length >= 2 && !useDeadlockRecovery) {
            const allDeadlockedOrIdle = this.agents.every(a => a.phase === 'idle' || cycleIds.includes(a.id));
            if (allDeadlockedOrIdle) {
                this.status = 'deadlocked';
                this.logEvent(`Simulation stalled in unresolved deadlock (${this.strategy.toUpperCase()} lacks cycle recovery)`, 'deadlock');
            }
        }

        return this.getState();
    }

    recoverFromDeadlock(cycleIds, proposals, blockedAgents) {
        const cycleAgents = cycleIds
            .map(id => this.agents.find(a => a.id === id))
            .filter(Boolean)
            // Yield lowest priority (largest priority number), deterministic tie-break
            .sort((a, b) => b.priority - a.priority || b.id.localeCompare(a.id));

        const occupied = new Set(this.agents.map(a => keyOf(a.x, a.y)));

        for (const yielding of cycleAgents) {
            const candidates = [];
            for (const [dx, dy] of DIRECTIONS) {
                const nx = yielding.x + dx;
                const ny = yielding.y + dy;
                if (nx < 0 || nx >= this.gridWidth || ny < 0 || ny >= this.gridHeight) continue;
                const nk = keyOf(nx, ny);
                if (this.obstacleSet.has(nk) || occupied.has(nk)) continue;

                // Score candidates: prefer cells NOT in the other cycle agents' paths
                const otherCycleAgents = cycleAgents.filter(a => a.id !== yielding.id);
                const blocksOtherPath = otherCycleAgents.some(other =>
                    (other.plannedPath || []).some(p => p.x === nx && p.y === ny)
                );
                const freeNeighbors = DIRECTIONS.filter(([ox, oy]) => {
                    const fx = nx + ox;
                    const fy = ny + oy;
                    return fx >= 0 && fx < this.gridWidth && fy >= 0 && fy < this.gridHeight && !this.obstacleSet.has(keyOf(fx, fy));
                }).length;

                candidates.push({
                    x: nx,
                    y: ny,
                    score: (blocksOtherPath ? 10 : 0) - freeNeighbors * 0.1,
                });
            }

            if (candidates.length > 0) {
                candidates.sort((a, b) => a.score - b.score);
                const safe = candidates[0];
                proposals.set(yielding.id, { x: safe.x, y: safe.y });
                blockedAgents.delete(yielding.id);
                yielding.yieldCooldown = 3;

                // Allow highest-priority partner to step into yielding's vacated spot if it was blocked on yielding
                const partner = cycleAgents.find(a => a.id !== yielding.id);
                if (partner) {
                    const partnerProp = proposals.get(partner.id);
                    if (partnerProp && partnerProp.x === yielding.x && partnerProp.y === yielding.y) {
                        blockedAgents.delete(partner.id);
                    }
                }

                this.logEvent(`Deadlock resolved: ${yielding.id} yielded to (${safe.x}, ${safe.y})`, 'recovery');
                return true;
            }
        }

        // If no side cell is immediately free, look one step further by letting highest-priority agent step if yielding has a free exit next turn
        return false;
    }

    run(steps = null) {
        const limit = steps ? Math.min(this.maxSteps, this.currentStep + steps) : this.maxSteps;
        while (
            this.currentStep < limit &&
            this.status !== 'completed' &&
            this.status !== 'max_steps_reached' &&
            this.status !== 'deadlocked'
        ) {
            this.step();
        }
        return this.getState();
    }

    updateEfficiencyMetrics() {
        const completed = this.requests.filter(r => r.status === 'completed');
        const total = this.requests.length;
        const avgService = completed.length
            ? completed.reduce((sum, r) => sum + ((r.completedStep ?? 0) - r.createdStep), 0) / completed.length
            : 0;
        const maxPossibleAgentSteps = Math.max(1, this.currentStep * this.agents.length);

        this.metrics.total_steps = this.currentStep;
        this.metrics.requests_completed = completed.length;
        this.metrics.total_requests = total;
        this.metrics.completion_rate = total ? Math.round((completed.length / total) * 100) : 0;
        this.metrics.avg_service_time = Number(avgService.toFixed(1));
        this.metrics.waiting_agents = this.agents.filter(a => a.status === 'waiting').length;
        this.metrics.blocked_agents = this.agents.filter(a => a.status === 'deadlocked').length;
        this.metrics.agent_utilization = this.currentStep
            ? Math.round((this.metrics.active_agent_steps / maxPossibleAgentSteps) * 100)
            : 0;
    }

    getState() {
        const hotspots = [...this.congestionCounts.entries()]
            .filter(([, count]) => count >= 3)
            .map(([coord, count]) => {
                const [x, y] = coord.split(',').map(Number);
                return { x, y, count };
            });

        return {
            map_id: this.mapId,
            map_name: this.mapName,
            facility_type: this.facilityType,
            subtitle: this.subtitle,
            description: this.description,
            strategy: this.strategy,
            status: this.status,
            current_step: this.currentStep,
            max_steps: this.maxSteps,
            grid_width: this.gridWidth,
            grid_height: this.gridHeight,
            obstacles: this.obstacles.map(o => ({ ...o })),
            stations: this.stations.map(s => ({
                ...s,
                activeAgentIds: [...s.activeAgentIds],
                queueAgentIds: [...s.queueAgentIds],
            })),
            targets: this.targets.map(t => ({ ...t })),
            agents: this.agents.map(a => ({
                ...a,
                plannedPath: (a.plannedPath || []).map(p => ({ ...p })),
            })),
            requests: this.requests.map(r => ({ ...r })),
            deadlock_cycle_ids: [...this.deadlockCycleIds],
            hotspots,
            events: this.events.slice(0, 15),
            metrics: { ...this.metrics },
        };
    }
}

export function runStrategyComparison(mapId, maxSteps = 120) {
    if (!getHospitalityMap(mapId)) {
        throw new Error(`Unknown hospitality map '${mapId}'`);
    }
    const results = {};
    for (const strategy of HOSPITALITY_STRATEGIES) {
        const sim = new HospitalitySimulation(mapId, strategy, maxSteps);
        const state = sim.run();
        results[strategy] = {
            strategy,
            map_id: mapId,
            status: state.status,
            ...state.metrics,
        };
    }
    return results;
}
