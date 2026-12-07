/**
 * Deadlock Lab Homepage JavaScript
 * Handles module card interactions and backend connection.
 */
document.addEventListener('DOMContentLoaded', () => {
    const labDetails = {
        warehouse: {
            name: 'Warehouse Lab',
            image: 'assets/landing/lab-warehouse.png',
            description: 'Multi-agent warehouse robotics simulation, pathfinding, collision avoidance and deadlock resolution.',
            purpose: 'Coordinate autonomous warehouse fleets through shared layouts and constrained routes.',
            capabilityTagline: 'Simulation, planning, recovery and policy learning in one robotics workspace.',
            capabilities: ['Warehouse Simulation', 'Scenario Builder', 'Multi-Agent Coordination', 'Pathfinding and Collision Avoidance', 'Deadlock Detection and Resolution', 'Experiments', 'Algorithms & Learning'],
            status: 'READY',
        },
        hospitality: {
            name: 'Hospitality Lab',
            image: 'assets/landing/lab-hospitality.png',
            description: 'Multi-agent coordination for autonomous service robots in restaurant and hospitality environments.',
            purpose: 'Coordinate service robots across restaurant and hotel environments with shared resources.',
            capabilityTagline: 'Service workflows, demand management and resource-aware coordination.',
            capabilities: ['Service Coordination Simulation', 'Restaurant Environment Configuration', 'Customer Request Management', 'Shared Resource Coordination', 'Multi-Agent Coordination', 'Experiments', 'Algorithms & Learning'],
            status: 'READY',
        },
        drone: {
            name: 'Drone Lab',
            image: 'assets/landing/lab-drone.png',
            description: 'Multi-drone coordination, autonomous navigation, obstacle avoidance and intelligent fleet control.',
            purpose: 'Design, plan and evaluate coordinated autonomous drone missions and shows.',
            capabilityTagline: 'Fleet planning, environment authoring, simulation and learning analysis.',
            capabilities: ['Drone Show Designer', 'Environment Builder', 'Mission & Fleet Planner', 'Simulation & Evaluation', 'Multi-Drone Coordination', 'Collision Avoidance and Deadlock Recovery', 'Reinforcement Learning and Performance Analysis'],
            status: 'READY',
        },
        deployment: {
            name: 'Deployment Lab',
            image: 'assets/landing/lab-deployment.png',
            description: 'Evaluate, validate and prepare trained multi-agent policies for deployment.',
            purpose: 'Prepare trained multi-agent policies for future deployment workflows.',
            capabilityTagline: 'Deployment workspace under development.',
            capabilities: [],
            status: 'PENDING',
        },
    };

    let selectedModule = '';
    let navigation;
    let displayUpdateTimer;
    const deck = document.querySelector('.labs-command-deck');
    const frame = document.querySelector('.labs-display-frame');
    const image = document.querySelector('.labs-display-image');
    const displayTitle = document.querySelector('.labs-display-title');
    const displayDescription = document.querySelector('.labs-display-description');
    const displayCapabilityTagline = document.querySelector('.labs-display-capability-tagline');
    const displayKicker = document.querySelector('.labs-display-kicker');
    const displayState = document.querySelector('.labs-display-state');
    const detailPanel = document.querySelector('.lab-detail-panel');
    const detailTitle = document.querySelector('.lab-detail-title');
    const detailAvailability = document.querySelector('.lab-detail-availability');
    const detailAvailabilityLabel = document.querySelector('.lab-detail-availability-label');
    const detailDescription = document.querySelector('.lab-detail-description');
    const capabilityList = document.querySelector('.lab-capability-list');
    const capabilityEmpty = document.querySelector('.lab-capability-empty');
    const detailStatus = document.querySelector('.lab-detail-status');
    const launchButton = document.querySelector('.lab-launch');

    function updateDisplay(moduleId = '') {
        const detail = labDetails[moduleId];
        const isDefault = !detail;
        if (!image || !displayTitle || !displayDescription) return;
        frame?.classList.add('is-transitioning');
        displayTitle.textContent = detail?.name || 'Multi-Agent Intelligence Platform';
        displayDescription.textContent = detail?.purpose || 'Select a lab to preview its operational domain, coordination model and simulation workspace.';
        if (displayCapabilityTagline) {
            displayCapabilityTagline.textContent = detail?.capabilityTagline || '';
            displayCapabilityTagline.hidden = !detail;
        }
        if (displayKicker) displayKicker.textContent = detail ? 'MODULE OVERVIEW' : 'SELECT A MODULE';
        if (displayState) displayState.textContent = detail ? detail.status : 'STANDBY';
        window.clearTimeout(displayUpdateTimer);
        displayUpdateTimer = window.setTimeout(() => {
            image.src = detail?.image || 'assets/landing/labs-default.png';
            image.alt = detail ? `${detail.name} preview` : 'Deadlock Lab command deck overview';
            frame?.classList.remove('is-transitioning');
        }, 120);
        deck?.setAttribute('data-selected-module', isDefault ? '' : moduleId);
    }

    function updateCardStates() {
        document.querySelectorAll('.lab-card').forEach(card => {
            const moduleId = card.dataset.module;
            card.classList.toggle('is-selected', moduleId === selectedModule);
            card.setAttribute('aria-pressed', moduleId === selectedModule ? 'true' : 'false');
        });
    }

    function updateDetail() {
        const detail = labDetails[selectedModule];
        if (!detailPanel || !detail) {
            if (detailPanel) detailPanel.hidden = true;
            deck?.classList.remove('is-selected');
            return;
        }
        detailTitle.textContent = detail.name;
        detailAvailabilityLabel.textContent = detail.status === 'PENDING' ? 'PENDING' : 'AVAILABLE';
        detailAvailability.classList.toggle('is-pending', detail.status === 'PENDING');
        detailDescription.textContent = detail.description;
        capabilityList.replaceChildren(...detail.capabilities.map(capability => {
            const item = document.createElement('li');
            item.textContent = capability;
            return item;
        }));
        capabilityList.hidden = detail.capabilities.length === 0;
        capabilityEmpty.textContent = detail.capabilities.length ? '' : 'Confirmed deployment capabilities are not available yet. The deployment workspace is under development.';
        capabilityEmpty.hidden = detail.capabilities.length !== 0;
        detailStatus.textContent = detail.status === 'PENDING' ? 'WORKSPACE PENDING' : 'WORKSPACE READY';
        detailStatus.classList.toggle('is-pending', detail.status === 'PENDING');
        launchButton.textContent = detail.status === 'PENDING' ? 'LAUNCH LAB' : 'LAUNCH LAB';
        detailPanel.hidden = false;
        deck?.classList.add('is-selected');
    }

    function select(moduleId) {
        selectedModule = selectedModule === moduleId ? '' : moduleId;
        updateCardStates();
        updateDetail();
        updateDisplay(selectedModule);
    }

    document.querySelectorAll('.lab-card').forEach(card => {
        card.addEventListener('click', () => select(card.dataset.module));
        card.addEventListener('keydown', event => {
            if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                select(card.dataset.module);
            }
        });
    });

    document.querySelector('.lab-reset')?.addEventListener('click', () => select(''));
    launchButton?.addEventListener('click', () => {
        if (!selectedModule || !navigation) return;
        if (selectedModule === 'warehouse') navigation.navigateToWarehouse();
        else if (selectedModule === 'hospitality') navigation.navigateToHospitalityLab();
        else if (selectedModule === 'drone') navigation.navigateToDroneLab();
        else navigation.showComingSoon(selectedModule);
    });

    // Initialize navigation (connection status and existing workspace routes).
    import('./navigation.js').then(navModule => {
        navigation = navModule;
        navModule.init();
    }).catch(err => {
        console.error('Failed to initialize navigation:', err);
    });
});
