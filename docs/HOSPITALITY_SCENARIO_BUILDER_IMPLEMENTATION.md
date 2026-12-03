# Hospitality Scenario Builder Implementation

## Classification

**PASS WITH LIMITATIONS**

The Hospitality Scenario Builder is implemented as an independent editor and persistence layer. It reuses the Warehouse builder’s interaction patterns and controlled persistence approach, while using Hospitality’s own models, loader, validation rules, simulation and experiment integration. Canonical Hospitality scenarios, Warehouse behavior, Drone behavior and Hospitality RL architecture/checkpoints were not changed by this stage.

## 1. Warehouse components reused

The implementation was based on the existing Warehouse builder in `frontend/pages/warehouse.html`, `frontend/js/warehouse.js`, `frontend/js/builder_state.js` and `frontend/js/scenario_validation.js`.

Reused patterns include:

- Compact dark/gold builder layout with a tool selector, grid editor, status feedback and scenario management controls.
- Cell-based placement and erasing interaction.
- Explicit custom-scenario CRUD controls instead of arbitrary filesystem access.
- Server-side validation before persistence.
- Atomic persistence of custom scenario data in the backend API.

Warehouse runtime state is not imported into the Hospitality editor. Hospitality has its own state model and validation module.

## 2. Hospitality-specific adaptations

The editor in `frontend/pages/hospitality.html` and `frontend/js/hospitality_builder.js` supports Hospitality objects:

- Obstacles and passing bays.
- Resource stations with supported kinds, capacity and dwell steps.
- Service targets.
- Service agents with supported roles and valid spawn cells.
- Initial customer requests referencing target and station IDs, with priority and creation step.

The object shapes are normalized to the Pydantic models in `backend/app/hospitality/models.py`: `ResourceStation`, `ServiceTarget`, `ServiceAgent`, `CustomerRequest`, `HospitalityObstacle` and `PassingBay`.

## 3. Backend implementation

### Scenario loading and persistence

`backend/app/hospitality/scenario_loader.py` now merges controlled custom scenarios with the canonical YAML scenarios when the default configuration is loaded. Custom scenarios are stored at:

`configs/hospitality_custom_scenarios.json`

The file is initialized as an empty object and is written atomically. Canonical scenarios remain in `configs/hospitality_scenarios.yaml` and are not overwritten.

### API

`backend/app/hospitality/custom_router.py` adds:

- `GET /api/hospitality/custom-scenarios`
- `GET /api/hospitality/custom-scenarios/{name}`
- `POST /api/hospitality/custom-scenarios`
- `PUT /api/hospitality/custom-scenarios/{name}`
- `POST /api/hospitality/custom-scenarios/{name}/duplicate`
- `DELETE /api/hospitality/custom-scenarios/{name}`

The router is registered by `backend/app/api/main.py`. Scenario names are restricted to safe identifiers; callers cannot provide arbitrary persistence paths.

### Validation

`backend/app/hospitality/scenario_validation.py` performs server-side validation and model normalization. It checks:

- Name format and canonical-name protection.
- Grid dimensions from 4 through 30.
- Facility type and required arrays.
- Bounds, duplicate coordinates and overlapping objects.
- Valid station kinds and agent roles derived from canonical Hospitality scenarios.
- Positive station capacity and dwell steps.
- Valid request station/target references.
- Reachability from an agent to stations and from stations to targets using grid BFS.
- RL-compatible limits: at most 6 agents, 12 requests and 4 stations.

The editor performs immediate local feedback for common structural errors, but the backend remains authoritative and applies the same model constraints before saving.

## 4. Frontend implementation

`frontend/js/hospitality_builder.js` owns editor state, grid rendering, placement, erasing, request creation, local validation and API calls. It is initialized from `frontend/js/hospitality.js`.

`frontend/js/api.js` contains dedicated Hospitality custom-scenario API helpers. The Hospitality navigation now exposes Scenario Builder, and `frontend/js/hospitality.js` populates Simulation and Experiments scenario selectors from the backend scenario list, including custom IDs.

The UI supports new, save, load, update, duplicate and delete operations. Delete uses an in-page confirmation dialog before the API request.

## 5. Persistence format and location

Custom scenarios use the same serialized Hospitality state fields consumed by `scenario_loader.py`, stored in:

`configs/hospitality_custom_scenarios.json`

Canonical scenarios remain separate in:

`configs/hospitality_scenarios.yaml`

No user-supplied path is accepted. The custom store is currently an object keyed by validated scenario name.

## 6. Validation rules

Validation is intentionally based on existing Hospitality model fields rather than introducing a parallel simulation schema. Invalid dimensions, out-of-bounds cells, duplicate/overlapping objects, blocked agent spawns, unsupported roles or station kinds, invalid properties, invalid request references and unreachable station/target paths are rejected.

The editor exposes supported station kinds and roles used by the current Hospitality implementation. It does not invent engine behavior for unsupported station types. Richer station metadata and request types can be added later if the engine models gain those fields.

## 7. Simulation and Experiments integration

Custom IDs are now returned by the Hospitality scenario loader and are accepted by the existing simulation path. The existing experiment API and runner use the complete available Hospitality scenario ID set, so custom scenarios can be selected without editing configuration files.

The integration preserves the five canonical scenarios and all five strategies: FULL, PRIORITY, RESERVATION, DEADLOCK and RL. RL compatibility is bounded by the existing observation/model limits enforced during validation; unsupported larger scenarios are rejected rather than silently passed to the model.

## 8. Tests executed and results

Added:

- `backend/tests/test_hospitality_scenario_builder.py`
- `frontend/tests/hospitality_builder.test.mjs`

Focused Hospitality builder/backend tests passed: **3 passed**.

Frontend suite passed: **78 passed, 0 failed**.

Complete backend suite passed: **252 passed, 10 warnings**.

The warnings are pre-existing deprecation/pytest-return warnings and a Gymnasium render-mode warning; they did not fail the suite.

The backend tests cover creation, serialization, invalid station rejection, CRUD, duplication, custom scenario loading through Simulation, custom scenario exposure through Experiments and preservation of the canonical five-scenario set when the custom store is empty.

## 9. Browser verification status

Browser verification was performed against the shared Hospitality page. Verified:

- Scenario Builder navigation opens the editor.
- Grid and Hospitality controls render.
- Station, target and agent placement works.
- Initial request creation works.
- Server-side save succeeds.
- Saved scenario appears in the saved-scenario control.
- Delete requires confirmation and succeeds.

The temporary browser-created scenario was deleted afterward and the custom store was confirmed empty. Direct browser verification of launching that custom scenario from both Simulation and Experiments was not completed; those paths are covered by backend tests.

## 10. Known limitations and remaining issues

- The editor exposes the currently supported common station and role fields, not arbitrary future Hospitality model extensions.
- Client-side validation is intentionally lightweight; server validation and model parsing are authoritative.
- Static BFS reachability does not model dynamic congestion, station queues or strategy behavior.
- RL scenario limits are enforced conservatively from the existing observation design; larger custom scenarios need an explicit model/observation design before they can be supported.
- Browser verification did not execute a full custom-scenario Simulation and Experiments run after saving; automated backend coverage verifies loader and selector availability.
- No PPO training, checkpoint modification or retraining was performed, as required by Stage 4 scope.

## 11. Files added or modified for Stage 4

Added:

- `backend/app/hospitality/custom_router.py`
- `backend/app/hospitality/scenario_validation.py`
- `backend/tests/test_hospitality_scenario_builder.py`
- `configs/hospitality_custom_scenarios.json`
- `frontend/js/hospitality_builder.js`
- `frontend/tests/hospitality_builder.test.mjs`
- `docs/HOSPITALITY_SCENARIO_BUILDER_IMPLEMENTATION.md`

Modified:

- `backend/app/api/main.py`
- `backend/app/hospitality/scenario_loader.py`
- `backend/app/hospitality/experiments/router.py`
- `backend/app/hospitality/experiments/runner.py`
- `backend/app/hospitality/experiments/service.py`
- `frontend/js/api.js`
- `frontend/js/hospitality.js`
- `frontend/pages/hospitality.html`

Existing Stage 2/3 changes in the worktree were preserved.
