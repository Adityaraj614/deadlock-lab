import test from 'node:test';
import assert from 'node:assert/strict';

import { HOSPITALITY_MAP_LIST, getHospitalityMap } from '../js/hospitality_maps.js';
import {
    HOSPITALITY_STRATEGIES,
    HospitalitySimulation,
    findPath,
    runStrategyComparison,
} from '../js/hospitality_engine.js';

test('provides 5 pre-made restaurant and hotel maps with reachable stations and targets', () => {
    assert.equal(HOSPITALITY_MAP_LIST.length, 5);
    const restaurantMaps = HOSPITALITY_MAP_LIST.filter(m => m.facilityType === 'restaurant');
    const hotelMaps = HOSPITALITY_MAP_LIST.filter(m => m.facilityType === 'hotel');
    assert.equal(restaurantMaps.length, 3);
    assert.equal(hotelMaps.length, 2);

    for (const map of HOSPITALITY_MAP_LIST) {
        const obstacles = new Set(map.obstacles.map(o => `${o.x},${o.y}`));
        const anchor = map.agents[0];
        assert.ok(anchor, `${map.id} must have at least one agent`);
        assert.ok(!obstacles.has(`${anchor.x},${anchor.y}`), `${map.id} agent must not spawn in obstacle`);

        for (const station of map.stations) {
            assert.ok(!obstacles.has(`${station.x},${station.y}`), `${map.id} station ${station.id} overlaps obstacle`);
            const path = findPath(anchor, station, map.gridWidth, map.gridHeight, obstacles);
            assert.ok(path && path.length > 0, `${map.id} station ${station.id} must be reachable`);
        }

        for (const target of map.targets) {
            assert.ok(!obstacles.has(`${target.x},${target.y}`), `${map.id} target ${target.id} overlaps obstacle`);
            const path = findPath(anchor, target, map.gridWidth, map.gridHeight, obstacles);
            assert.ok(path && path.length > 0, `${map.id} target ${target.id} must be reachable`);
        }
    }
});

test('FULL strategy completes all customer requests across every restaurant and hotel map', () => {
    for (const map of HOSPITALITY_MAP_LIST) {
        const sim = new HospitalitySimulation(map.id, 'full', 120);
        const state = sim.run();
        assert.equal(state.status, 'completed', `${map.id} should complete under FULL strategy`);
        assert.equal(state.metrics.requests_completed, state.metrics.total_requests);
        assert.equal(state.metrics.completion_rate, 100);
    }
});

test('DEADLOCK strategy detects and resolves head-on corridor deadlocks where PRIORITY stalls', () => {
    for (const mapId of ['bistro_narrow_aisle', 'hotel_corridor_crossing']) {
        const priorityState = new HospitalitySimulation(mapId, 'priority', 60).run();
        assert.equal(priorityState.status, 'deadlocked', `${mapId} should deadlock under priority-only`);
        assert.ok(priorityState.metrics.deadlocks_detected >= 1);
        assert.equal(priorityState.metrics.successful_recoveries, 0);

        const deadlockState = new HospitalitySimulation(mapId, 'deadlock', 80).run();
        assert.equal(deadlockState.status, 'completed', `${mapId} should recover and finish under deadlock strategy`);
        assert.ok(deadlockState.metrics.deadlocks_detected >= 1);
        assert.ok(deadlockState.metrics.successful_recoveries >= 1);
    }
});

test('supports live customer request injection and completes the added request', () => {
    const sim = new HospitalitySimulation('bistro_narrow_aisle', 'full', 120);
    const firstRun = sim.run();
    assert.equal(firstRun.status, 'completed');
    const initialTotal = firstRun.metrics.total_requests;

    const added = sim.injectRequest({ targetId: 'T2', stationId: 'bar', priority: 1, label: 'Late Espresso' });
    assert.ok(added);
    const secondRun = sim.run();
    assert.equal(secondRun.status, 'completed');
    assert.equal(secondRun.metrics.total_requests, initialTotal + 1);
    assert.equal(secondRun.metrics.requests_completed, initialTotal + 1);
});

test('strategy comparison evaluates all 4 strategies on a map', () => {
    assert.ok(getHospitalityMap('busy_dining_hall'));
    const results = runStrategyComparison('busy_dining_hall', 120);
    for (const strategy of HOSPITALITY_STRATEGIES) {
        assert.ok(results[strategy], `Missing strategy result for ${strategy}`);
        assert.equal(results[strategy].map_id, 'busy_dining_hall');
    }
    assert.equal(results.full.status, 'completed');
});
