# Hospitality PRIORITY Strategy Failure Investigation

## Result: PASS WITH LIMITATIONS

The reported failure is reproducible and is caused by the intentional semantics of the Hospitality `PRIORITY` strategy interacting with cyclic traffic in the scenarios. No result records, backend APIs, PPO files, reward weights, Warehouse Lab, or Drone Lab were modified.

## Persisted experiment record

Record: `a4045c01eac04aa5a87ab3f8cde39bdd` (`2026-12-03T19:15:16.293871+00:00`)

Configuration:

- Scenario: `busy_dining_hall`
- Strategies: `full`, `priority`
- Workload: static
- Runs per seed: 3
- Maximum steps: 120
- Base seed: 0
- Total attempts: 6
- Runner completion: 6/6 attempts executed
- Persisted failed runs: 3

Exact PRIORITY results:

| Seed | Status | Error | Requests | Deadlocks | Collisions prevented | Makespan |
|---:|---|---|---:|---:|---:|---:|
| 0 | `deadlocked` / `failed` | `null` | 1/6 | 2 incidents | 5 | 11 |
| 1 | `deadlocked` / `failed` | `null` | 1/6 | 2 incidents | 5 | 11 |
| 2 | `deadlocked` / `failed` | `null` | 1/6 | 2 incidents | 5 | 11 |

All three failures are simulation outcomes, not runner exceptions. The persisted record contains no exception text because `run_single()` only populates `error` when an exception is raised.

FULL in the same persisted record completes all three seeds: 6/6 requests, 0 deadlocks, 40-step makespan, and `error: null`.

## Reproduction trace

Direct deterministic runs of `run_hospitality_episode()` reproduced the persisted values for seed 0. The relevant Busy Dining Hall state is:

- S1/S2 are Servers, S3 is a Runner, and S4 is a Busser.
- Initial assignments are REQ-201→S1, REQ-203→S2, REQ-202→S3, and REQ-204→S4.
- At step 10, PRIORITY detects a cycle between S3 and S4.
- At step 11, the wait-for graph includes S2/S3/S4; S1 completes REQ-201, but the remaining fleet is stalled.
- The engine terminates with `deadlocked`, 1 completed request, 5 unresolved requests, 2 deadlock incidents, 0 recovery attempts, and 0 successful recoveries.

The engine event messages are:

- `Deadlock detected among S3, S4`
- `Deadlock detected among S2, S3, S4`
- `Simulation stalled in unresolved deadlock (PRIORITY lacks cycle recovery)`

The cycle is scenario-specific traffic interacting with the narrow central routes, table obstacles, station locations, and only one passing bay at `(8, 5)`. The deterministic result is identical for seeds 0–2 because the static workload and initial state are deterministic for this configuration.

## Execution path and divergence

1. **Selection and initialization** — `run_experiment()` validates the strategy and calls `run_single()`, which calls `run_hospitality_episode()`. The episode builds the state with `HospitalityStrategy.PRIORITY`; there is no runner-level strategy substitution.
2. **Request prioritization and assignment** — `HospitalityEngine.step()` calls `allocate_requests()` for non-RL strategies. Requests receive effective priorities, are sorted, and are assigned to idle agents with role affinity and distance tie-breakers.
3. **Path planning** — `PRIORITY` sets `use_reservation = False`, `use_deadlock_recovery = False`, and `use_priority = True`. Agents are ordered by agent priority, and `find_space_time_path()` runs without a reservation table and without wait moves.
4. **Collision arbitration** — Vertex, edge-swap, occupied-destination, and blocked-agent propagation still prevent unsafe moves. In the reproduced run these protections account for five prevented collisions.
5. **Deadlock detection** — The engine still builds wait-for cycles for all strategies. PRIORITY therefore detects the S3/S4 and S2/S3/S4 cycles.
6. **Recovery and termination** — Recovery is only enabled for `FULL`, `DEADLOCK`, and `RL`. PRIORITY marks cycle agents deadlocked and terminates once the remaining work is stalled. This is the direct source of the failed run status.
7. **Completion** — FULL uses reservation planning and deadlock recovery, avoids the persistent cycle, and reaches all six request completions. The experiment runner then correctly records each engine status as `completed` or `failed`.

## Scope across scenarios

With the same static seed 0 and 120-step limit, direct comparison produced:

| Scenario | FULL | PRIORITY |
|---|---|---|
| Bistro Narrow Aisle | completed, 4/4 | deadlocked, 0/4 |
| Busy Dining Hall | completed, 6/6 | deadlocked, 1/6 |
| Kitchen Rush Hour | completed, 8/8 | deadlocked, 0/8 |
| Hotel Corridor Crossing | completed, 4/4 | deadlocked, 0/4 |
| Grand Hotel Atrium | completed, 6/6 | deadlocked, 4/6 |

The persisted all-scenario record also shows PRIORITY failed 15/15 runs across all five canonical scenarios for seeds 0–2. Therefore the issue is not unique to Busy Dining Hall, although Busy Dining Hall is the reported case and its failure is caused by a clear three-agent cycle after one request completes.

## Backend logs and exceptions

No run-specific exception or traceback was found. The persisted per-run `error` fields are `null`, and the engine’s diagnostic information is held in in-memory `StepEvent` entries rather than written to a dedicated backend log. Existing `backend.log` entries only contain an unrelated port-bind error from server startup.

## Root cause and recommendation

**Root cause:** `PRIORITY` is implemented as priority-ordered collision prevention without reservation-table waiting or deadlock recovery. The Hospitality scenarios contain cyclic traffic patterns that this deliberately limited strategy cannot resolve. The experiment runner is faithfully recording the engine’s `deadlocked` status; it is not creating or misclassifying the failure.

**Recommended fix:** Decide the intended contract for PRIORITY before changing code:

1. If PRIORITY is meant to remain a baseline without recovery, keep the current behavior and expose/document that deadlocks are expected outcomes.
2. If every built-in strategy must complete valid Hospitality workloads, add an explicitly approved fallback/recovery policy to PRIORITY and add scenario-level regression tests. That would change the strategy’s semantics and should not be made silently.

No fix was implemented because the current source comments and behavior explicitly define PRIORITY as lacking cycle recovery, and changing that contract requires product direction.

## Tests and verification

- Deterministic direct reproduction completed for FULL and PRIORITY on Busy Dining Hall.
- Cross-scenario direct comparison completed for all five canonical scenarios.
- Existing full frontend suite: 85 passing.
- Focused backend suite (`test_coordination_strategies.py`, Hospitality experiment/scenario/API tests): **23 passed**, with one existing Starlette/AnyIO deprecation warning. The broader Hospitality regression suite had previously passed 26 tests.
- No browser experiment was started because no fix was implemented and starting one would append another persistent experiment record. The persisted record plus direct backend reproduction provide the exact failure evidence without mutating stored results.
