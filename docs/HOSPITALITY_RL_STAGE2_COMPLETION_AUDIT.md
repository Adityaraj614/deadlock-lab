# Hospitality RL Stage 2 Completion Audit

Date: 2026-12-03  
Scope: completion audit and continuation of the existing Hospitality RL implementation.

## 1. Executive Summary

**Overall status: PARTIAL-to-PASS.** The existing implementation contains a working Hospitality Gymnasium environment, centralized `Discrete(73)` dispatch policy, custom PyTorch PPO trainer, domain-isolated checkpointing, backend routes, and a real `hospitality_ppo` checkpoint. The original backend implementation was substantially complete before this audit.

The material gap was frontend integration: the Hospitality page exposed only the four traditional strategies and did not list or send an RL model ID. This audit added the RL strategy and model selector, propagated model IDs through the Hospitality API helpers, and added regression tests for the RL contract. A persisted benchmark was also generated from the existing checkpoint.

The results do **not** establish that RL is universally superior. On the recorded 75-run benchmark (five scenarios × three seeds × five strategies), RL completed all runs and had the best aggregate makespan, request wait, path length, resource waits, and throughput among the strategies that completed all requests. Priority was intentionally a failing baseline on these scenarios, so conclusions should remain limited to this benchmark configuration.

## 2. Audit Baseline and Existing Implementation

The initial repository audit found these pre-existing changes and artifacts:

- Modified tracked backend files: [main.py](../backend/app/api/main.py), [engine.py](../backend/app/hospitality/engine.py), [models.py](../backend/app/hospitality/models.py), [router.py](../backend/app/hospitality/router.py), [session.py](../backend/app/hospitality/session.py), and `experiments/rl_results.json`.
- New Hospitality RL package: [backend/app/hospitality/rl/](../backend/app/hospitality/rl/).
- Design document: [HOSPITALITY_RL_DESIGN_SPEC.md](./HOSPITALITY_RL_DESIGN_SPEC.md).
- Existing production checkpoint directory: [experiments/hospitality_rl_checkpoints/](../experiments/hospitality_rl_checkpoints/).

The Warehouse RL implementation remains separate under [backend/app/rl/](../backend/app/rl/). It uses the shared custom PyTorch `ActorCritic`, rollout buffer, device resolution, and PPO update utilities; it does not use Stable-Baselines3. Hospitality does not reuse Warehouse weights.

## 3. Completion Matrix

| Area | Status | Evidence |
|---|---|---|
| Environment | PASS | `HospitalityRLEnv.reset()`/`step()` in [env.py](../backend/app/hospitality/rl/env.py); Gymnasium check and runtime episodes passed. |
| Observation | PASS | Actor dimension 810 and critic dimension 822 in [observations.py](../backend/app/hospitality/rl/observations.py); normalized bounds and padding tests passed. |
| Actions | PASS | `Discrete(73)`, mask, `DEFER=72`, duplicate prevention in [actions.py](../backend/app/hospitality/rl/actions.py); regression tests passed. |
| Rewards | PASS with monitoring | One-time dispatch/completion guards in [rewards.py](../backend/app/hospitality/rl/rewards.py); no observed double-counting in focused tests, but reward calibration remains a training risk. |
| PPO | PASS | PPO loop and masked rollout in [trainer.py](../backend/app/hospitality/rl/trainer.py); production checkpoint metadata reports 400 episodes and 4,572 timesteps. Independent two-episode CPU smoke training passed using a temporary directory. |
| Checkpointing | PASS | Hospitality domain/schema/dimension validation in [policy.py](../backend/app/hospitality/rl/policy.py); production model is `hospitality_ppo`. |
| Evaluation | PASS | Persisted result in [hospitality_rl_results.json](../experiments/hospitality_rl_results.json), all five scenarios, five strategies, three seeds. |
| Backend | PASS | Hospitality session/API integration in [session.py](../backend/app/hospitality/session.py), [router.py](../backend/app/hospitality/router.py), and [main.py](../backend/app/api/main.py). |
| Frontend | PASS for exercised path | RL strategy/model selector added in [hospitality.html](../frontend/pages/hospitality.html), [hospitality.js](../frontend/js/hospitality.js), and [api.js](../frontend/js/api.js). Browser step verified. |
| Tests | PASS | 243 backend tests passed; 74 frontend Node tests passed; 4 new Hospitality RL tests passed. |

## 4. Existing Architecture Findings

### Warehouse RL

- Environment: [WarehouseEnv](../backend/app/rl/env.py) exposes a Gymnasium-compatible environment and Warehouse-specific state/action logic.
- Policy/training: [ActorCritic](../backend/app/rl/ppo.py), [RolloutBuffer](../backend/app/rl/ppo.py), and [PPOTrainer](../backend/app/rl/ppo.py) implement custom PyTorch PPO.
- Service/API: [RLService](../backend/app/rl/service.py), [router.py](../backend/app/rl/router.py), and [benchmark.py](../backend/app/rl/benchmark.py) manage model lifecycle, training, evaluation, and result persistence.
- Persistence: Warehouse checkpoints are under `experiments/rl_checkpoints/`; Hospitality checkpoints are under `experiments/hospitality_rl_checkpoints/` and are schema/domain checked.

### Hospitality

- State models and strategies: [HospitalityState](../backend/app/hospitality/models.py) and [HospitalityStrategy](../backend/app/hospitality/models.py) retain FULL, PRIORITY, RESERVATION, DEADLOCK and add RL.
- Simulation authority: [HospitalityEngine.step()](../backend/app/hospitality/engine.py) remains authoritative for movement, station occupancy, reservations, collisions, deadlock recovery and completion.
- Assignment extension: [HospitalityEngine.assign_request()](../backend/app/hospitality/engine.py) validates one agent/request pair; traditional strategies continue to use [allocate_requests()](../backend/app/hospitality/engine.py).
- Session integration: [HospitalitySession.step()](../backend/app/hospitality/session.py) invokes [HospitalityPolicyRunner.assign_step()](../backend/app/hospitality/rl/policy.py) before the authoritative engine step.
- API integration: [hospitality/router.py](../backend/app/hospitality/router.py) accepts `rl_model_id` on scenario load, strategy changes, stepping and runs.

The engine already reopens a completed state when [inject_request()](../backend/app/hospitality/engine.py) adds a new request, so the dynamic-request completion path did not require an additional fix.

## 5. Observation, Action and Reward Verification

- Actor observation: 810 normalized float values, padded for up to six agents, twelve requests and four stations.
- Critic observation: 822 normalized values with centralized state context.
- Action design: 72 agent/request pair slots plus one DEFER action. The mask permits only idle, unassigned agents and released, pending, valid requests; DEFER remains available.
- Sequential dispatch: the policy may make several micro-decisions before one engine simulation tick. This is consistent with the design specification, but PPO rollouts must continue to treat each policy decision as a transition and keep the engine state authoritative.
- Reward instrumentation: dispatch rewards and simulation-step rewards use one-time request/team/fairness guards in [rewards.py](../backend/app/hospitality/rl/rewards.py). Reward weights remain a recommendation-sensitive area and should be revalidated when demand distributions change.

## 6. Training and Checkpoint Evidence

Production checkpoint:

- Model ID: `hospitality_ppo`
- File: [hospitality_ppo.pt](../experiments/hospitality_rl_checkpoints/hospitality_ppo.pt)
- Metadata: [hospitality_ppo.json](../experiments/hospitality_rl_checkpoints/hospitality_ppo.json)
- Domain: `hospitality`; schema: `1.0`; actor: 810; critic: 822; action: 73; hidden size: 256.
- Reported training metadata: 400 episodes, 4,572 total timesteps, Protocol B training scenario, validation completion 100%, held-out grand-hotel completion 100%.

The metadata proves that a production training artifact exists, but it is not a fresh training run performed during this audit. A separate two-episode CPU smoke run completed successfully and wrote only to a temporary directory; no production checkpoint was overwritten.

## 7. Benchmark Verification

The original Warehouse [rl_results.json](../experiments/rl_results.json) is not a Hospitality benchmark; it contains Warehouse scenarios. The Hospitality benchmark now exists in [hospitality_rl_results.json](../experiments/hospitality_rl_results.json).

Conditions: all five canonical Hospitality scenarios, seeds 0/101/202, max 120 steps, dynamic requests disabled, deterministic inference, and all five strategies. Each strategy therefore has 15 runs.

| Strategy | Completion | Makespan | Request wait | Resource waits | Path length | Deadlocks | Throughput | Solved all |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| FULL | 100.0% | 39.0 | 6.96 | 0.8 | 105.4 | 0.0 | 0.1434 | 15/15 |
| PRIORITY | 16.8% | 14.2 | 3.85 | 0.4 | 32.4 | 1.6 | 0.0404 | 0/15 |
| RESERVATION | 100.0% | 39.2 | 7.21 | 0.8 | 106.0 | 0.0 | 0.1427 | 15/15 |
| DEADLOCK | 100.0% | 44.2 | 7.63 | 0.6 | 110.6 | 2.6 | 0.1276 | 15/15 |
| Hospitality RL | 100.0% | 36.4 | 6.06 | 0.2 | 100.4 | 0.0 | 0.1523 | 15/15 |

These are measured results, not claims of general superiority. They use static requests and one checkpoint; dynamic-demand and broader-seed generalization remain follow-up work.

## 8. Backend and Frontend Verification

Backend checks passed:

- `pytest -q`: **243 passed, 10 existing warnings**.
- New [test_hospitality_rl.py](../backend/tests/test_hospitality_rl.py): **4 passed**.
- Gymnasium environment check: passed; only the pre-existing render-spec warning was emitted.
- Direct session playback loaded `hospitality_ppo` and advanced RL state.

Browser check passed against [hospitality.html](../frontend/pages/hospitality.html):

1. Page loaded and connected to the backend.
2. `Hospitality RL` appeared in the strategy selector.
3. `hospitality_ppo` appeared in the model selector.
4. Selecting RL switched the backend session to RL.
5. One step assigned two requests and updated agent/status/metric rendering.

Frontend test check passed:

- `node --test frontend/tests/*.test.mjs`: **74 passed**.

Pause/resume/reset and all four traditional strategies remain covered by existing backend/frontend tests, but a full browser walk-through of every control was not performed in this audit.

## 9. Changes Made by Codex

Modified:

- [frontend/js/api.js](../frontend/js/api.js): Hospitality RL model listing and `rl_model_id` payload propagation.
- [frontend/js/hospitality.js](../frontend/js/hospitality.js): model dropdown population, RL strategy handling, and model-change handling.
- [frontend/pages/hospitality.html](../frontend/pages/hospitality.html): RL strategy option and model selector.

Added:

- [backend/tests/test_hospitality_rl.py](../backend/tests/test_hospitality_rl.py): environment/action/checkpoint regression tests.
- [hospitality_rl_results.json](../experiments/hospitality_rl_results.json): persisted 75-run benchmark record.
- This audit document.

No Warehouse, Drone, or production checkpoint files were overwritten. No commit or push was performed.

## 10. Risks and Remaining Limitations

1. The 73-action centralized sequential design grows with agent/request limits and is currently fixed by padding; larger facilities need a deliberate schema change.
2. Micro-decisions at one simulation time can bias rollout length and advantage estimates; this needs explicit ablation against one-dispatch-per-tick training.
3. Reward terms have competing objectives: completion and waiting penalties can conflict with movement efficiency, fairness and recovery incentives.
4. The recorded benchmark disables dynamic request injection; dynamic scenarios need a separate evaluation matrix.
5. Determinism depends on scenario seed, request ordering, engine path planning, and PyTorch inference settings.
6. The production checkpoint metadata is evidence of prior training, not independently reproducible provenance for its original run.
7. Browser verification exercised the RL load/select/step path, not every pause/resume/reset interaction.
8. Existing test warnings include legacy tests returning values and a Gymnasium render warning; these are not introduced by the Hospitality RL changes.

## 11. Recommended Follow-up Sequence

1. Add dynamic-request training/evaluation cases and compare against static demand.
2. Add explicit PPO rollout tests for multiple micro-decisions and terminal/truncation bootstrapping.
3. Run a fresh multi-seed training job under a new model ID, preserving `hospitality_ppo` as an immutable comparison artifact.
4. Evaluate the fresh model on train, hotel-corridor validation, grand-hotel held-out, and additional randomized seeds.
5. Add browser automation for pause, resume, reset, model switching and completion metrics.
6. Calibrate reward weights using task completion, waiting, recovery and fairness curves rather than aggregate reward alone.

## 12. Final Recommendation

The architecture is feasible and the existing Stage 2 implementation is usable for continued experimentation. Treat the current system as **integration-complete for the exercised path**, not as production-certified RL: preserve the domain-isolated checkpoint boundary, keep the four traditional strategies unchanged, and require dynamic-demand, reproducibility and broader-seed evaluation before making performance claims.
