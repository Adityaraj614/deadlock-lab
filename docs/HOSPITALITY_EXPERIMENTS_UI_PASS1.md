# Hospitality Experiments UI — Pass 1

## Result: PASS WITH LIMITATIONS

The Hospitality Experiments workspace now presents the existing backend experiment runner as a dark, gold-accented simulation analytics dashboard. Experiment algorithms, schemas, persistence, API contracts, and simulation behavior were not changed.

## UI changes implemented

- Reorganized the workspace into configuration, execution monitor, results, and history sections.
- Enlarged and clarified scenario selection while retaining the existing `All available scenarios` option and selector refresh path for canonical/custom scenarios.
- Replaced compact strategy chips with selectable strategy cards for FULL, PRIORITY, RESERVATION, DEADLOCK, and RL. Existing checkbox values and validation behavior are preserved.
- Grouped workload, runs/seed, maximum steps, base seed, dynamic-arrival fields, and RL model controls. The RL model field is visible only when RL is selected.
- Added a monitor panel using actual status API fields: status, progress percentage, completed/total runs, failed runs, selected scenario, and selected strategies.
- Added distinct READY, RUNNING, COMPLETED, PARTIAL, and FAILED visual states.
- Reworked result presentation using supported aggregate fields only: completion rate, makespan, average request wait, throughput, deadlocks, and fairness. Tables show mean ± standard deviation and per-strategy complete/partial status.
- Added KPI cards derived from actual rankings/aggregates and charts that display missing aggregate data as `—` rather than fabricating zeroes.
- Reworked persistent history into dark selectable cards with date/time, scenario, workload, run configuration, strategy markers, and completion/partial status.
- Historical selection loads the existing result payload into the same KPI/table/chart surfaces.
- Added responsive rules for smaller viewports, including stacked results/history and horizontally scrollable metric tables.

## Files modified

- `frontend/pages/hospitality.html`
- `frontend/js/hospitality.js`
- `frontend/css/hospitality.css`
- `frontend/tests/hospitality_experiments.test.mjs`
- `docs/HOSPITALITY_EXPERIMENTS_UI_PASS1.md`

Existing Pass 2 Scenario Builder changes were preserved. Warehouse, Drone Lab, backend APIs, experiment schemas, algorithms, RL architecture, reward weights, and checkpoints were not modified.

## Components and functionality preserved

- Existing API wrappers and polling loop remain in use.
- Existing scenario selector population continues to consume the Hospitality scenario list, including custom scenarios when returned by the backend.
- Existing five strategy values, static/dynamic workload fields, runs, max steps, seed, dynamic arrival configuration, and RL model value remain unchanged.
- Existing result aggregation, ranking, chart data source, persistent history, and historical result endpoint remain unchanged.

## Tests executed

- `node --check frontend/js/hospitality.js`
- `node --test frontend/tests/*.test.mjs` — **81 passing**
- Focused Hospitality backend regression suite — **26 passing**, 1 existing deprecation warning from Starlette/AnyIO.
- `git diff --check` — clean.

## Browser verification

Using the shared Hospitality Lab page:

1. Opened Experiments and verified all five strategy cards, scenario selection, workload controls, and initial empty states.
2. Switched to Dynamic arrivals and verified dynamic controls appeared.
3. Deselected RL and verified the RL model field became hidden; the configuration summary updated from five to four strategies.
4. Started a real backend experiment using Bistro Narrow Aisle, dynamic workload, one run per seed, 20 maximum steps, and four strategies. The monitor reached 100% and displayed a real **PARTIAL** result with 4 failed runs; the table showed partial rows and charts rendered supported data without inventing aggregate values.
5. Selected an existing persisted completed experiment. The dashboard loaded its scenario context, five strategy rows, KPI cards, charts, and active history-row state.
6. Tested a 600px viewport: body width matched the viewport, result columns stacked, and history remained readable.

## Limitations

- The current browser data set did not contain a saved custom scenario, so custom-scenario selection was verified through the existing selector-refresh code/tests rather than by selecting a custom option in the browser.
- The existing in-memory recent-comparison list is populated by a separate legacy comparison flow and was not automatically changed to mirror backend experiment runs; it remains visually distinct as requested.
- Elapsed time is not displayed because the current status response does not provide an elapsed-time field.
