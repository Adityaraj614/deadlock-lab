# Hospitality Experiments Implementation

## Architecture

Hospitality experiments are isolated from the live session. The API starts a background job in [service.py](../backend/app/hospitality/experiments/service.py); [runner.py](../backend/app/hospitality/experiments/runner.py) creates fresh scenario state and executes every selected strategy independently. RL loads the existing Hospitality checkpoint through [HospitalityRLService](../backend/app/hospitality/rl/service.py). Warehouse experiment routes and state models are not used.

## Configuration

`POST /api/hospitality/experiments/start` accepts:

```json
{
  "scenarios": ["all"],
  "strategies": ["full", "priority", "reservation", "deadlock", "rl"],
  "workload": "dynamic",
  "seed": 0,
  "runs": 3,
  "max_steps": 120,
  "dynamic_arrivals": 3,
  "dynamic_start": 4,
  "dynamic_interval": 5,
  "priority_min": 1,
  "priority_max": 3,
  "rl_model_id": "hospitality_ppo"
}
```

Static workloads set `dynamic_arrivals` to zero and preserve the scenario's original requests. Dynamic workloads use a deterministic per-seed schedule, shared by every selected strategy. Each run receives a fresh engine/state instance.

## APIs

- `GET /api/hospitality/experiments/options`
- `POST /api/hospitality/experiments/start`
- `GET /api/hospitality/experiments/status/{experiment_id}`
- `GET /api/hospitality/experiments`
- `GET /api/hospitality/experiments/{experiment_id}`
- `DELETE /api/hospitality/experiments/{experiment_id}`

Failed or deadlocked runs remain in the result list and are counted in `failed_runs`; they are not silently discarded. A missing/incompatible RL checkpoint fails the experiment rather than substituting another model.

## Metrics and ranking

The runner reports completion, makespan, request waiting, service time, path distance, distance per completed request, throughput, resource waits, agent utilization, deadlocks, recovery, congestion exposure and fairness. Station utilization is explicitly `null` because the current Hospitality metrics model does not instrument station occupancy over time.

Aggregates include mean, standard deviation, minimum, maximum, successful-run count and failed-run count. Ranking directions are declared in [runner.py](../backend/app/hospitality/experiments/runner.py): completion/throughput/fairness favor higher values; time, distance, waits, deadlocks and congestion favor lower values. Ties are returned as joint winners.

## Persistence

Completed experiments are atomically stored in [hospitality_experiment_results.json](../experiments/hospitality_experiment_results.json). Malformed or missing files are treated as empty history. Existing records are retained and capped at the most recent 100 records.

## Frontend

The Hospitality Experiments workspace in [hospitality.html](../frontend/pages/hospitality.html) now supports scenario selection, all five strategies, static/dynamic workload controls, seeds, run count, maximum steps, dynamic arrival settings and RL model selection. [hospitality.js](../frontend/js/hospitality.js) polls job status, renders actual aggregate results/charts, shows failed runs, and opens persisted history records.

## Verification

- Static five-strategy smoke: five independent runs completed, RL used `hospitality_ppo`, rankings and temporary persistence passed.
- Dynamic five-strategy smoke: five independent runs executed with five requests each; one baseline failed/deadlocked and remained recorded, while the experiment itself completed with a failure count.
- Backend suite: 249 passed, 10 pre-existing warnings.
- Frontend suite: 74 passed.

## Known limitations

- The current engine does not expose station occupancy/utilization time series, so that metric is unavailable rather than represented as zero.
- The frontend charts are intentionally compact and use aggregate values; detailed per-run rows are available from the persisted experiment record/API.
- Browser verification of the new workspace requires the FastAPI server to be running with the updated backend; static source and Node tests pass.
