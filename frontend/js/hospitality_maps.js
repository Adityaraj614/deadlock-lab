/**
 * Pre-made Hospitality Lab maps for Restaurant Operations (Priority 1)
 * and Hotel Operations (Priority 2).
 *
 * Pure ES module with zero DOM dependencies so it can be shared between
 * the browser UI and Node tests.
 */

export const HOSPITALITY_MAPS = {
    bistro_narrow_aisle: {
        id: 'bistro_narrow_aisle',
        name: 'Bistro Narrow Aisle',
        facilityType: 'restaurant',
        subtitle: 'Restaurant · Head-on aisle deadlock & passing alcove recovery',
        gridWidth: 9,
        gridHeight: 9,
        description:
            'Two servers share a single-lane dining corridor with one passing alcove while serving tables from the kitchen pass.',
        obstacles: [
            // Kitchen counter block (top)
            { id: 'obs_k_1', x: 1, y: 1, kind: 'counter', label: 'Kitchen' },
            { id: 'obs_k_2', x: 2, y: 1, kind: 'counter' },
            { id: 'obs_k_3', x: 6, y: 1, kind: 'counter', label: 'Bar' },
            { id: 'obs_k_4', x: 7, y: 1, kind: 'counter' },
            // Narrow central corridor walls with a passing bay at (5, 4)
            { id: 'obs_w_1', x: 3, y: 2, kind: 'wall' },
            { id: 'obs_w_2', x: 5, y: 2, kind: 'wall' },
            { id: 'obs_w_3', x: 3, y: 3, kind: 'wall' },
            { id: 'obs_w_4', x: 5, y: 3, kind: 'wall' },
            { id: 'obs_w_5', x: 3, y: 4, kind: 'wall' },
            { id: 'obs_w_6', x: 6, y: 4, kind: 'wall' }, // leaves (5,4) open as passing bay
            { id: 'obs_w_7', x: 3, y: 5, kind: 'wall' },
            { id: 'obs_w_8', x: 5, y: 5, kind: 'wall' },
            { id: 'obs_w_9', x: 3, y: 6, kind: 'wall' },
            { id: 'obs_w_10', x: 5, y: 6, kind: 'wall' },
            // Dining tables (physical blocks next to service points)
            { id: 'obs_t_1', x: 1, y: 4, kind: 'table', label: 'Table 1' },
            { id: 'obs_t_2', x: 1, y: 7, kind: 'table', label: 'Table 2' },
            { id: 'obs_t_3', x: 7, y: 7, kind: 'table', label: 'Table 3' },
        ],
        stations: [
            { id: 'kitchen', code: 'K', name: 'Kitchen Pass', kind: 'kitchen', x: 4, y: 1, capacity: 1, dwellSteps: 2 },
            { id: 'bar', code: 'B', name: 'Drink Bar', kind: 'bar', x: 6, y: 2, capacity: 1, dwellSteps: 1 },
        ],
        targets: [
            { id: 'T1', label: 'Table 1', kind: 'table', x: 2, y: 4 },
            { id: 'T2', label: 'Table 2', kind: 'table', x: 2, y: 7 },
            { id: 'T3', label: 'Table 3', kind: 'table', x: 6, y: 7 },
            { id: 'T4', label: 'Patio 4', kind: 'table', x: 4, y: 7 },
        ],
        agents: [
            { id: 'S1', name: 'Server 1', role: 'Server', x: 4, y: 2, homeX: 5, homeY: 1, priority: 2 },
            { id: 'S2', name: 'Server 2', role: 'Server', x: 4, y: 6, homeX: 4, homeY: 8, priority: 1 },
        ],
        initialRequests: [
            { id: 'REQ-101', label: 'Pasta Order', requestType: 'Food Delivery', targetId: 'T4', stationId: 'kitchen', priority: 2, createdStep: 0 },
            { id: 'REQ-102', label: 'Chef Special', requestType: 'Priority Food', targetId: 'T1', stationId: 'kitchen', priority: 1, createdStep: 0 },
            { id: 'REQ-103', label: 'Espresso', requestType: 'Drink Service', targetId: 'T3', stationId: 'bar', priority: 2, createdStep: 1 },
            { id: 'REQ-104', label: 'Dessert Plate', requestType: 'Food Delivery', targetId: 'T2', stationId: 'kitchen', priority: 2, createdStep: 2 },
        ],
    },

    busy_dining_hall: {
        id: 'busy_dining_hall',
        name: 'Busy Dining Hall',
        facilityType: 'restaurant',
        subtitle: 'Restaurant · Multi-agent allocation & shared resource queues',
        gridWidth: 12,
        gridHeight: 10,
        description:
            'Four service robots coordinate around dining tables while competing for slots at the Kitchen Pass, Drink Bar, and Dish Drop.',
        obstacles: [
            // Kitchen wall separator with central pass opening
            { id: 'obs_k1', x: 0, y: 2, kind: 'counter' },
            { id: 'obs_k2', x: 1, y: 2, kind: 'counter' },
            { id: 'obs_k3', x: 2, y: 2, kind: 'counter' },
            { id: 'obs_k4', x: 5, y: 2, kind: 'wall' },
            { id: 'obs_k5', x: 6, y: 2, kind: 'wall' },
            { id: 'obs_k6', x: 9, y: 2, kind: 'counter' },
            { id: 'obs_k7', x: 10, y: 2, kind: 'counter' },
            // Dining tables arranged in 2 rows
            { id: 'obs_t1', x: 2, y: 4, kind: 'table', label: 'T1' },
            { id: 'obs_t2', x: 5, y: 4, kind: 'table', label: 'T2' },
            { id: 'obs_t3', x: 9, y: 4, kind: 'table', label: 'T3' },
            { id: 'obs_t4', x: 2, y: 7, kind: 'table', label: 'T4' },
            { id: 'obs_t5', x: 5, y: 7, kind: 'table', label: 'T5' },
            { id: 'obs_t6', x: 9, y: 7, kind: 'table', label: 'T6' },
            // Decorative central divider creating choke points
            { id: 'obs_d1', x: 7, y: 5, kind: 'wall' },
            { id: 'obs_d2', x: 7, y: 6, kind: 'wall' },
        ],
        stations: [
            { id: 'kitchen', code: 'K', name: 'Kitchen Pass', kind: 'kitchen', x: 3, y: 1, capacity: 2, dwellSteps: 2 },
            { id: 'bar', code: 'B', name: 'Beverage Bar', kind: 'bar', x: 8, y: 1, capacity: 1, dwellSteps: 2 },
            { id: 'dish', code: 'D', name: 'Dish Drop', kind: 'dish', x: 1, y: 1, capacity: 1, dwellSteps: 1 },
        ],
        targets: [
            { id: 'T1', label: 'Table 1', kind: 'table', x: 3, y: 4 },
            { id: 'T2', label: 'Table 2', kind: 'table', x: 6, y: 4 },
            { id: 'T3', label: 'Table 3', kind: 'table', x: 8, y: 4 },
            { id: 'T4', label: 'Table 4', kind: 'table', x: 3, y: 7 },
            { id: 'T5', label: 'Table 5', kind: 'table', x: 6, y: 7 },
            { id: 'T6', label: 'Table 6', kind: 'table', x: 8, y: 7 },
        ],
        agents: [
            { id: 'S1', name: 'Server 1', role: 'Server', x: 4, y: 3, homeX: 4, homeY: 3, priority: 1 },
            { id: 'S2', name: 'Server 2', role: 'Server', x: 7, y: 3, homeX: 7, homeY: 3, priority: 2 },
            { id: 'S3', name: 'Runner 3', role: 'Runner', x: 4, y: 8, homeX: 4, homeY: 8, priority: 2 },
            { id: 'S4', name: 'Busser 4', role: 'Busser', x: 10, y: 6, homeX: 10, homeY: 6, priority: 3 },
        ],
        initialRequests: [
            { id: 'REQ-201', label: 'Dinner Entree', requestType: 'Food Delivery', targetId: 'T4', stationId: 'kitchen', priority: 1, createdStep: 0 },
            { id: 'REQ-202', label: 'Sparkling Water', requestType: 'Drink Service', targetId: 'T1', stationId: 'bar', priority: 2, createdStep: 0 },
            { id: 'REQ-203', label: 'Steak Platter', requestType: 'Food Delivery', targetId: 'T6', stationId: 'kitchen', priority: 1, createdStep: 0 },
            { id: 'REQ-204', label: 'Table Clear', requestType: 'Bussing', targetId: 'T2', stationId: 'dish', priority: 3, createdStep: 0 },
            { id: 'REQ-205', label: 'Mocktail Tray', requestType: 'Drink Service', targetId: 'T5', stationId: 'bar', priority: 2, createdStep: 2 },
            { id: 'REQ-206', label: 'Chef Tasting', requestType: 'Food Delivery', targetId: 'T3', stationId: 'kitchen', priority: 1, createdStep: 3 },
        ],
    },

    kitchen_rush_hour: {
        id: 'kitchen_rush_hour',
        name: 'Kitchen Rush Hour',
        facilityType: 'restaurant',
        subtitle: 'Restaurant · High congestion, bottlenecks & VIP priorities',
        gridWidth: 12,
        gridHeight: 12,
        description:
            'Peak dinner rush with central kitchen islands, narrow service lanes, and 8 overlapping guest requests.',
        obstacles: [
            // Kitchen island choke points
            { id: 'obs_r1', x: 3, y: 3, kind: 'wall' },
            { id: 'obs_r2', x: 4, y: 3, kind: 'wall' },
            { id: 'obs_r3', x: 7, y: 3, kind: 'wall' },
            { id: 'obs_r4', x: 8, y: 3, kind: 'wall' },
            { id: 'obs_r5', x: 5, y: 5, kind: 'counter', label: 'Island' },
            { id: 'obs_r6', x: 6, y: 5, kind: 'counter' },
            { id: 'obs_r7', x: 5, y: 6, kind: 'wall' },
            { id: 'obs_r8', x: 6, y: 6, kind: 'wall' },
            // Table blocks
            { id: 'obs_t1', x: 1, y: 5, kind: 'table', label: 'T1' },
            { id: 'obs_t2', x: 1, y: 9, kind: 'table', label: 'T2' },
            { id: 'obs_t3', x: 4, y: 9, kind: 'table', label: 'T3' },
            { id: 'obs_t4', x: 7, y: 9, kind: 'table', label: 'T4' },
            { id: 'obs_t5', x: 10, y: 5, kind: 'table', label: 'T5' },
            { id: 'obs_t6', x: 10, y: 9, kind: 'table', label: 'T6' },
        ],
        stations: [
            { id: 'kitchen', code: 'K', name: 'Hot Kitchen', kind: 'kitchen', x: 5, y: 1, capacity: 1, dwellSteps: 2 },
            { id: 'bar', code: 'B', name: 'Pastry & Bar', kind: 'bar', x: 2, y: 1, capacity: 1, dwellSteps: 1 },
            { id: 'dish', code: 'D', name: 'Prep & Wash', kind: 'dish', x: 9, y: 1, capacity: 1, dwellSteps: 1 },
        ],
        targets: [
            { id: 'T1', label: 'Booth 1', kind: 'table', x: 2, y: 5 },
            { id: 'T2', label: 'Booth 2', kind: 'table', x: 2, y: 9 },
            { id: 'T3', label: 'Table 3', kind: 'table', x: 4, y: 10 },
            { id: 'T4', label: 'Table 4', kind: 'table', x: 7, y: 10 },
            { id: 'T5', label: 'Booth 5', kind: 'table', x: 9, y: 5 },
            { id: 'T6', label: 'Booth 6', kind: 'table', x: 9, y: 9 },
        ],
        agents: [
            { id: 'S1', name: 'Server 1', role: 'Lead Server', x: 4, y: 4, homeX: 4, homeY: 4, priority: 1 },
            { id: 'S2', name: 'Server 2', role: 'Server', x: 7, y: 4, homeX: 7, homeY: 4, priority: 2 },
            { id: 'S3', name: 'Runner 3', role: 'Runner', x: 3, y: 7, homeX: 3, homeY: 7, priority: 2 },
            { id: 'S4', name: 'Runner 4', role: 'Runner', x: 8, y: 7, homeX: 8, homeY: 7, priority: 3 },
        ],
        initialRequests: [
            { id: 'REQ-301', label: 'VIP Tasting', requestType: 'VIP Order', targetId: 'T6', stationId: 'kitchen', priority: 1, createdStep: 0 },
            { id: 'REQ-302', label: 'Truffle Pasta', requestType: 'Food Delivery', targetId: 'T2', stationId: 'kitchen', priority: 1, createdStep: 0 },
            { id: 'REQ-303', label: 'Juice Flight', requestType: 'Drink Service', targetId: 'T5', stationId: 'bar', priority: 2, createdStep: 0 },
            { id: 'REQ-304', label: 'Clear Plates', requestType: 'Bussing', targetId: 'T1', stationId: 'dish', priority: 3, createdStep: 0 },
            { id: 'REQ-305', label: 'Grill Platter', requestType: 'Food Delivery', targetId: 'T4', stationId: 'kitchen', priority: 2, createdStep: 1 },
            { id: 'REQ-306', label: 'Artisan Tea', requestType: 'Drink Service', targetId: 'T3', stationId: 'bar', priority: 2, createdStep: 2 },
            { id: 'REQ-307', label: 'VIP Dessert', requestType: 'VIP Order', targetId: 'T1', stationId: 'kitchen', priority: 1, createdStep: 3 },
            { id: 'REQ-308', label: 'Sanitize Tray', requestType: 'Bussing', targetId: 'T6', stationId: 'dish', priority: 3, createdStep: 4 },
        ],
    },

    hotel_corridor_crossing: {
        id: 'hotel_corridor_crossing',
        name: 'Hotel Corridor Crossing',
        facilityType: 'hotel',
        subtitle: 'Hotel · Narrow guest hallway, elevator & passing alcove',
        gridWidth: 11,
        gridHeight: 7,
        description:
            'Room-service and housekeeping bots cross a single-lane hotel corridor between the Service Elevator and Guest Rooms.',
        obstacles: [
            // Upper corridor wall (leaving alcove at x=5, y=2)
            { id: 'obs_hc1', x: 2, y: 2, kind: 'wall' },
            { id: 'obs_hc2', x: 3, y: 2, kind: 'wall' },
            { id: 'obs_hc3', x: 4, y: 2, kind: 'wall' },
            { id: 'obs_hc4', x: 6, y: 2, kind: 'wall' },
            { id: 'obs_hc5', x: 7, y: 2, kind: 'wall' },
            { id: 'obs_hc6', x: 8, y: 2, kind: 'wall' },
            // Lower corridor wall (doorways at x=2 and x=8)
            { id: 'obs_hc7', x: 3, y: 4, kind: 'wall' },
            { id: 'obs_hc8', x: 4, y: 4, kind: 'wall' },
            { id: 'obs_hc9', x: 5, y: 4, kind: 'wall' },
            { id: 'obs_hc10', x: 6, y: 4, kind: 'wall' },
            { id: 'obs_hc11', x: 7, y: 4, kind: 'wall' },
            // Guest room partitions so agents travel through the corridor (y=3)
            { id: 'obs_r1', x: 1, y: 5, kind: 'room', label: '101' },
            { id: 'obs_rp1', x: 4, y: 5, kind: 'wall' },
            { id: 'obs_rp2', x: 6, y: 5, kind: 'wall' },
            { id: 'obs_r2', x: 9, y: 5, kind: 'room', label: '103' },
        ],
        stations: [
            { id: 'elevator', code: 'E', name: 'Service Elevator', kind: 'elevator', x: 1, y: 3, capacity: 1, dwellSteps: 2 },
            { id: 'linen', code: 'L', name: 'Linen Closet', kind: 'linen', x: 9, y: 3, capacity: 1, dwellSteps: 2 },
        ],
        targets: [
            { id: 'R101', label: 'Room 101', kind: 'room', x: 2, y: 5 },
            { id: 'R102', label: 'Room 102', kind: 'room', x: 5, y: 1 },
            { id: 'R103', label: 'Room 103', kind: 'room', x: 8, y: 5 },
            { id: 'R104', label: 'Suite 104', kind: 'room', x: 8, y: 1 },
        ],
        agents: [
            { id: 'H1', name: 'Room Service 1', role: 'Room Service', x: 2, y: 3, homeX: 1, homeY: 4, priority: 1 },
            { id: 'H2', name: 'Housekeeper 2', role: 'Housekeeping', x: 8, y: 3, homeX: 9, homeY: 4, priority: 2 },
        ],
        initialRequests: [
            { id: 'REQ-401', label: 'Breakfast Tray', requestType: 'Room Service', targetId: 'R103', stationId: 'elevator', priority: 1, createdStep: 0 },
            { id: 'REQ-402', label: 'Fresh Towels', requestType: 'Housekeeping', targetId: 'R101', stationId: 'linen', priority: 2, createdStep: 0 },
            { id: 'REQ-403', label: 'VIP Luggage', requestType: 'Concierge', targetId: 'R104', stationId: 'elevator', priority: 1, createdStep: 2 },
            { id: 'REQ-404', label: 'Turndown Kit', requestType: 'Housekeeping', targetId: 'R102', stationId: 'linen', priority: 2, createdStep: 3 },
        ],
    },

    grand_hotel_atrium: {
        id: 'grand_hotel_atrium',
        name: 'Grand Hotel Floor',
        facilityType: 'hotel',
        subtitle: 'Hotel · Front desk, elevators, linen pantry & 6 guest suites',
        gridWidth: 14,
        gridHeight: 11,
        description:
            'Multi-zone hotel operations floor with 4 autonomous bots managing guest check-ins, room service, and linen restocking.',
        obstacles: [
            // Lobby & Front Desk structure
            { id: 'obs_fd1', x: 2, y: 1, kind: 'counter', label: 'Front Desk' },
            { id: 'obs_fd2', x: 3, y: 1, kind: 'counter' },
            // Atrium divider walls with corridor openings
            { id: 'obs_aw1', x: 4, y: 4, kind: 'wall' },
            { id: 'obs_aw2', x: 5, y: 4, kind: 'wall' },
            { id: 'obs_aw3', x: 8, y: 4, kind: 'wall' },
            { id: 'obs_aw4', x: 9, y: 4, kind: 'wall' },
            { id: 'obs_aw5', x: 6, y: 6, kind: 'wall' },
            { id: 'obs_aw6', x: 7, y: 6, kind: 'wall' },
            // Guest suite blocks
            { id: 'obs_s1', x: 1, y: 6, kind: 'room', label: '201' },
            { id: 'obs_s2', x: 1, y: 9, kind: 'room', label: '202' },
            { id: 'obs_s3', x: 6, y: 9, kind: 'room', label: '203' },
            { id: 'obs_s4', x: 12, y: 6, kind: 'room', label: '204' },
            { id: 'obs_s5', x: 12, y: 9, kind: 'room', label: '205' },
        ],
        stations: [
            { id: 'front_desk', code: 'F', name: 'Front Desk', kind: 'desk', x: 2, y: 2, capacity: 1, dwellSteps: 1 },
            { id: 'elevator', code: 'E', name: 'Elevator Bank', kind: 'elevator', x: 7, y: 1, capacity: 2, dwellSteps: 2 },
            { id: 'linen', code: 'L', name: 'Linen Pantry', kind: 'linen', x: 11, y: 2, capacity: 1, dwellSteps: 2 },
        ],
        targets: [
            { id: 'R201', label: 'Suite 201', kind: 'room', x: 2, y: 6 },
            { id: 'R202', label: 'Suite 202', kind: 'room', x: 2, y: 9 },
            { id: 'R203', label: 'Suite 203', kind: 'room', x: 7, y: 9 },
            { id: 'R204', label: 'Suite 204', kind: 'room', x: 11, y: 6 },
            { id: 'R205', label: 'Suite 205', kind: 'room', x: 11, y: 9 },
            { id: 'R206', label: 'Penthouse 206', kind: 'room', x: 10, y: 8 },
        ],
        agents: [
            { id: 'H1', name: 'Concierge 1', role: 'Concierge', x: 3, y: 3, homeX: 3, homeY: 3, priority: 1 },
            { id: 'H2', name: 'Room Service 2', role: 'Room Service', x: 7, y: 3, homeX: 7, homeY: 3, priority: 1 },
            { id: 'H3', name: 'Housekeeper 3', role: 'Housekeeping', x: 10, y: 3, homeX: 10, homeY: 3, priority: 2 },
            { id: 'H4', name: 'Porter 4', role: 'Porter', x: 5, y: 7, homeX: 5, homeY: 7, priority: 3 },
        ],
        initialRequests: [
            { id: 'REQ-501', label: 'Keycard Express', requestType: 'Concierge', targetId: 'R204', stationId: 'front_desk', priority: 1, createdStep: 0 },
            { id: 'REQ-502', label: 'Dinner Service', requestType: 'Room Service', targetId: 'R202', stationId: 'elevator', priority: 1, createdStep: 0 },
            { id: 'REQ-503', label: 'Linen Refresh', requestType: 'Housekeeping', targetId: 'R201', stationId: 'linen', priority: 2, createdStep: 0 },
            { id: 'REQ-504', label: 'Luggage Cart', requestType: 'Porter', targetId: 'R205', stationId: 'elevator', priority: 2, createdStep: 1 },
            { id: 'REQ-505', label: 'VIP Amenities', requestType: 'Concierge', targetId: 'R206', stationId: 'front_desk', priority: 1, createdStep: 2 },
            { id: 'REQ-506', label: 'Pillow Menu', requestType: 'Housekeeping', targetId: 'R203', stationId: 'linen', priority: 3, createdStep: 3 },
        ],
    },
};

export const HOSPITALITY_MAP_LIST = Object.values(HOSPITALITY_MAPS);

export function getHospitalityMap(mapId) {
    return HOSPITALITY_MAPS[mapId] || null;
}

export function cloneHospitalityMap(mapId) {
    const map = getHospitalityMap(mapId);
    return map ? structuredClone(map) : null;
}
