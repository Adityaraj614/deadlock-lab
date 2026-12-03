# Hospitality Stage 5 Final Validation

## Classification

**PASS WITH LIMITATIONS**

Stage 5 established a reproducible baseline, reproduced the known traditional-strategy deadlock, verified the existing PPO model, corrected an experiment aggregation defect, and completed the previously incomplete custom-scenario browser workflow. The PPO checkpoint and reward configuration were not changed because baseline evidence did not justify unvalidated retraining or reward-weight changes.

## 1. Initial audit findings

The existing Hospitality implementation already contains:

- Engine-authoritative movement, station dwell, capacity, queue snapshots, conflict prevention and deadlock recovery in `backend/app/hospitality/engine.py`.
- Role-aware assignment and aging in `HospitalityEngine.allocate_requests()` and `HospitalityEngine.assign_request()`.
- Space-time planning and wait-for-cycle detection in `backend/app/hospitality/planner.py`.
- A centralized `Discrete(73)` coordinated-dispatch RL environment in `backend/app/hospitality/rl/env.py` and `backend/app/hospitality/rl/actions.py`.
- Separate Hospitality checkpoint loading through `backend/app/hospitality/rl/service.py`.
- Independent experiment state, deterministic schedules and persisted history in `backend/app/hospitality/experiments/runner.py` and `backend/app/hospitality/experiments/storage.py`.
- Custom scenario CRUD and loader integration from Stage 4.

The worktree contained pre-existing Stage 2–4 uncommitted changes. They were preserved. Warehouse and Drone files were not modified by Stage 5.

## 2. Coordination improvements and audit result

### Verified existing coordination

The engine prevents duplicate RL assignments through `HospitalityEngine.assign_request()` and `build_action_mask()`. Traditional allocation uses role-specialist preference, nearest feasible assignment by grid distance and priority aging. Reservation-based strategies use `ReservationTable`; DEADLOCK and FULL use `_recover_from_deadlock()` with passing-bay and lateral-yield recovery.

Existing tests cover station capacity, role-aware allocation, priority aging, dynamic injection, duplicate prevention, passing-bay recovery and deterministic execution.

### Stage 5 changes

No engine algorithm was replaced. The reproduced PRIORITY deadlock is a consequence of the intentionally limited PRIORITY strategy: it uses priority ordering without reservation planning or deadlock recovery. Existing tests explicitly assert that this strategy terminates cleanly as deadlocked. Enabling recovery implicitly would collapse the distinction between PRIORITY and DEADLOCK and would be an unvalidated semantic change.

The justified coordination-adjacent improvements were:

1. Experiment aggregates now exclude failed/deadlocked run metrics while retaining raw failed rows and failure counts.
2. Hospitality Simulation and Experiments selectors refresh immediately after Scenario Builder save, duplicate and delete events.

Both changes have regression tests.

## 3. Deadlock investigation and results

The stored `bistro_narrow_aisle` PRIORITY deadlock was reproduced. A controlled benchmark used all five canonical scenarios, seeds `0, 1, 2`, and the same maximum step limit of 120 for FULL, PRIORITY, RESERVATION, DEADLOCK and RL.

Across 15 episodes per strategy:

| Strategy | Static completion | Static deadlocks/run | Dynamic completion | Dynamic deadlocks/run |
|---|---:|---:|---:|---:|
| FULL | 100.00% | 0.00 | 100.00% | 0.00 |
| PRIORITY | 16.80% | 1.60 | 11.13% | 1.80 |
| RESERVATION | 100.00% | 0.00 | 100.00% | 0.00 |
| DEADLOCK | 100.00% | 2.60 | 100.00% | 4.20 |
| RL | 100.00% | 0.00 | 100.00% | 0.00 |

DEADLOCK records incidents and successfully recovers them. PRIORITY has no recovery by design and terminates early when its cycle remains unresolved. This is a documented strategy limitation, not an unobserved failure.

## 4. PPO baseline evaluation

The production Hospitality model is:

- Model ID: `hospitality_ppo`
- Checkpoint: `experiments/hospitality_rl_checkpoints/hospitality_ppo.pt`
- Metadata: `experiments/hospitality_rl_checkpoints/hospitality_ppo.json`
- Training seed: 42
- Training episodes: 400
- Total timesteps: 4,572
- Device: CPU
- Hidden dimension: 256
- Observation dimensions: actor 810, critic 822
- Action dimension: 73
- Training scenarios: the three Protocol B training scenarios
- Validation scenario: `hotel_corridor_crossing`
- Held-out scenario: `grand_hotel_atrium`
- PPO learning rate: 0.0003
- Gamma / GAE lambda: 0.99 / 0.95
- Clip epsilon: 0.2
- PPO epochs / minibatch: 4 / 64
- Entropy coefficient / value coefficient: 0.02 / 0.5

The stored held-out static evaluation reports 100% completion, zero deadlocks, 39-step average makespan and 0.667 fairness on `grand_hotel_atrium`. The independent Stage 5 five-scenario benchmark also produced 100% RL completion and zero deadlocks in both static and dynamic runs.

## 5. Reward analysis and changes

The reward calculator in `backend/app/hospitality/rl/rewards.py` has separate dispatch and simulation-step components. It guards one-time pickup, completion, team-completion and fairness bonuses using request/episode sets, avoiding double-counting. It also penalizes waiting, queueing, congestion, deadlock incidents, persistent deadlock steps, starvation and unnecessary idle movement.

The current weights were inspected and compared with the baseline metrics. Completion, waiting, congestion and deadlock behavior were acceptable for the RL policy in the controlled benchmark. No reproducible reward-hacking pattern or repeated deferral pattern was found. Reward weights were therefore **not changed**.

The metadata shows the latest training episode reward of 109.607 and a validation reward of 54.665; these are recorded facts, not new training results. No reward configuration was overwritten.

## 6. Retraining result

No retraining was performed. The baseline model met the measured completion and deadlock criteria, and the user restriction required preserving the existing checkpoint unless a validated replacement existed. The production checkpoint remains unchanged and no replacement checkpoint was created.

## 7. Static and dynamic multi-seed comparison

The benchmark used 15 runs per strategy in each workload mode. Mean values are shown below; failed PRIORITY runs remain represented by their completion/deadlock outcomes but are not silently removed.

### Static workload

| Strategy | Completion | Makespan | Request wait | Path length | Throughput | Fairness |
|---|---:|---:|---:|---:|---:|---:|
| FULL | 100.00% | 39.00 | 6.96 | 105.40 | 0.1434 | 0.867 |
| PRIORITY | 16.80% | 14.20 | 3.85 | 32.40 | 0.0404 | 0.172 |
| RESERVATION | 100.00% | 39.20 | 7.21 | 106.00 | 0.1427 | 0.867 |
| DEADLOCK | 100.00% | 44.20 | 7.63 | 110.60 | 0.1276 | 0.867 |
| RL | 100.00% | 36.40 | 6.06 | 100.40 | 0.1523 | 0.867 |

### Dynamic workload

| Strategy | Completion | Makespan | Request wait | Path length | Throughput | Fairness |
|---|---:|---:|---:|---:|---:|---:|
| FULL | 100.00% | 65.40 | 10.86 | 172.87 | 0.1446 | 0.827 |
| PRIORITY | 11.13% | 14.80 | 4.51 | 33.60 | 0.0387 | 0.172 |
| RESERVATION | 100.00% | 65.53 | 11.38 | 173.07 | 0.1445 | 0.843 |
| DEADLOCK | 100.00% | 68.87 | 13.18 | 175.00 | 0.1379 | 0.815 |
| RL | 100.00% | 62.00 | 9.46 | 169.27 | 0.1527 | 0.892 |

RL was best on average makespan, request wait, throughput and dynamic fairness in this benchmark. This does not establish universal superiority; it establishes the measured result under the stated scenarios, seeds and workload schedule.

## 8. Experiment improvements

`backend/app/hospitality/experiments/runner.py` previously used all raw rows when computing averages and extrema, even when a run was marked failed. Rankings separately excluded incomplete strategies, producing inconsistent reports. Aggregation now computes metric statistics only from successful rows while preserving:

- Total run count.
- Successful and failed counts.
- Full raw rows and failure details.
- Null aggregate metrics when every run fails.
- Existing ranking direction and tie behavior.

Added regression tests cover mixed success/failure and all-failed aggregation.

## 9. End-to-end browser verification

Browser verification completed using the shared Hospitality page:

1. Opened Hospitality Lab with backend connected.
2. Created and saved a custom 6×6 scenario with one station, one target, one agent and one request.
3. Confirmed the scenario appeared in the Simulation and Experiments selectors.
4. Loaded it in Simulation and ran FULL to completion: 1/1 request completed in 7 steps.
5. Selected it in Experiments and ran all five strategies: 5/5 runs completed, 0 failed.
6. Confirmed charts, metric table and persistent history updated.
7. Deleted the temporary scenario with confirmation. The custom store is empty; experiment history remains preserved.

This resolves the Stage 4 browser limitation.

## 10. Backend and frontend test results

### PASS

- Full backend suite: **254 passed, 10 warnings**.
- Full frontend suite: **79 passed, 0 failed**.
- Python/editor diagnostics on modified Stage 5 files: **no errors**.
- `git diff --check`: **passed**.
- Focused experiment regression tests: **8 passed**.

Warnings are existing deprecation, pytest-return and Gymnasium render-mode warnings; none failed the suite.

Warehouse and Drone regression coverage remained passing within the full backend/frontend suites. Canonical Hospitality scenario tests continued to pass with exactly five canonical scenarios when the custom store was empty.

## 11. Known limitations

- PRIORITY remains intentionally vulnerable to corridor deadlocks because it does not use reservation planning or recovery. FULL, RESERVATION, DEADLOCK and RL remain operational.
- Station utilization over time is still unavailable because the engine metrics model does not instrument occupancy time series.
- The benchmark covers the five canonical maps and selected seeds, not arbitrary future maps or adversarial schedules.
- Dynamic arrival schedules are deterministic for a given configuration and seed, but broader workload distributions should be evaluated in a future phase.
- Browser verification used one small custom scenario for end-to-end practicality; larger custom RL compatibility remains bounded by the existing observation dimensions and limits.
- The existing checkpoint was validated but not retrained or replaced.

## 12. Recommended future improvements

1. Add explicit station occupancy-time instrumentation before reporting station utilization.
2. If PRIORITY should become recovery-capable, define that as a deliberate strategy contract and add a new benchmark/test specification rather than silently changing its semantics.
3. Expand dynamic workload evaluation with documented schedules, more seeds and held-out custom scenarios.
4. Add per-run experiment drill-down charts for deadlock cycles, queue duration and recovery events.
5. Revisit PPO reward weights only after collecting larger workload evidence, with checkpoint A/B evaluation and backup preservation.
