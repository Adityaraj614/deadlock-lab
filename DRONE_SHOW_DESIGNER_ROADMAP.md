# Deadlock Lab — Drone Show Designer: Product Vision, Capability Assessment & Development Roadmap

> **Document Scope:** Analysis and planning document only. Reflects the verified state of the repository at the time of inspection (`frontend/tests/*.test.mjs`: 54/54 passing live; backend `pytest` suite of 23 test files in `backend/tests/` unexecuted in this sandboxed shell, with prior documented runs in `pytest_results.txt` and `docs/drone-lab/environment-builder-test-report.md`). No application source code was modified.

---

## 1. Product Vision

The **Drone Show Designer** is a visual authoring and validation workspace within **Deadlock Lab** for designing, arranging, sequencing, previewing, and evaluating coordinated multi-drone aerial shows—without requiring users to hand-code per-drone trajectories.

### Intended End-to-End User Workflow
1. Select a geometric formation preset from a 2D/3D library (or customize individual drone offsets).
2. Configure fleet size, spacing, altitude, scale, rotation, and world position.
3. Inspect and orbit the formation in a 3D Three.js viewport.
4. Assemble a multi-formation show sequence on a visual timeline.
5. Configure transition durations and formation hold durations between steps.
6. Preview the complete animated show with timeline playback and camera controls.
7. Validate static and transition-time minimum separation, ground/altitude limits, and environment clearances.
8. Save, reopen, duplicate, rename, delete, export, and import shows reliably.
9. Hand off a validated show to a dedicated **Simulation & Testing** workspace (and optionally pair it with an **Environment Builder** scene).
10. Evaluate safety, trajectory quality, and coordination metrics across show configurations.

Long-term, the platform is intended to bridge visual choreography with genuine multi-agent coordination research (optimal drone-to-position assignment, 3D conflict-free path planning, environment constraints, and Reinforcement Learning)—while clearly separating visual proximity aids from real-world flight-safety certification.

---

## 2. Intended Capabilities

| Group | Scope Summary |
|---|---|
| **A. Formation Designer** | 2D/3D library (`line`, `circle`, `grid`, `v`, `diamond`, `arrow`, `sphere`, `cube`, `helix`, `pyramid`, extensible custom), count/spacing/altitude/scale/rotation/position controls, per-drone position overrides, live preview, validation. |
| **B. Show Sequence Builder** | Add up to 5 formations (MVP cap), remove/duplicate/reorder, transition & hold duration per pair, timeline visualization, select & edit formations while preserving unsaved edits across switches/saves. |
| **C. Drone Assignment & Coordination** | Drone-to-target mapping across formations, persistent drone identity, crossing-path minimization, heterogeneous formation drone counts, pluggable assignment/coordination algorithms. |
| **D. Transition Planning** | Smooth controllable trajectories, speed/acceleration constraints (in simulation), trajectory intersection & min-separation violation detection, conflict attribution (which drones & which transition), conflict-resolving replanning. |
| **E. Live Preview & Playback** | Consistent 3D drone models/materials, orbit/zoom/pan/focus camera controls, play/pause/resume/reset/replay, timeline scrubbing, single-formation vs. full-show preview, clear conflict highlighting. |
| **F. Safety & Validation** | Min drone separation, static formation checks, transition-time checks, ground (`y ≥ 0`) & max-altitude bounds, Environment Builder obstacle & no-fly-zone checks, show-wide safety summary with per-step/per-transition attribution. *(Visual proximity aids only—not certified flight safety.)* |
| **G. Show Management & Persistence** | Save with name/description, load, update, Save As/duplicate, rename, delete, JSON export/import, full preservation of formations/assignments/transitions, unsaved-edit protection. |
| **H. Simulation & Testing Workspace** | Separate evaluation workspace receiving a show (+ optional environment): 3D playback, timeline controls, trajectory inspection, collision/separation analytics, validation reports, and cross-configuration comparison. |
| **I. Future Advanced Capabilities** | 3D multi-agent path planning, RL-based movement coordination, conflict resolution, Hungarian assignment, wind/battery/kinematic constraints, large-fleet rendering/simulation scaling. |

---

## 3. Existing Implementation Assessment

### Inspected Files
- **Show Designer UI & Styles:**
  - `frontend/pages/drone-show-designer.html`
  - `frontend/css/drone-lab/show-designer.css`, `frontend/css/drone-lab/layout.css`
- **Show Designer Logic:**
  - `frontend/js/drone-lab/show/show-designer.js`
  - `frontend/js/drone-lab/show/formation-generator.js`
  - `frontend/js/drone-lab/show/show-simulation.js`
  - `frontend/js/drone-lab/show/show-safety.js`
- **Shared Drone Lab Core & Fleet:**
  - `frontend/js/drone-lab/core/renderer.js`, `camera-manager.js`, `controls-manager.js`, `scene-manager.js`
  - `frontend/js/drone-lab/drones/drone-model.js`, `drone-manager.js`
  - `frontend/pages/drone-lab.html`, `frontend/js/drone-lab/drone-app.js`, `drone-state.js`
- **Environment Builder (for future integration):**
  - `frontend/pages/environment-builder.html`, `frontend/js/drone-lab/environment/environment-editor.js`, `environment-data.js`, `environment-manager.js`, `environment-serializer.js`, `environment-templates.js`, `object-factory.js`, `object-selection.js`, `road-asset-manager.js`, `road-asset-manifest.js`
- **Backend & Persistence:**
  - `backend/app/api/main.py` (`/api/drone-shows*` routes, `_load_drone_shows`, `_save_drone_shows`, `_validate_drone_show`)
  - `backend/app/drone/` (empty `.gitkeep` folders: `algorithms`, `api`, `core`, `environments`, `models`, `services`, `simulation`)
  - `configs/drone_shows.json` (contains 1 saved 5-formation show `"001"`)
  - `frontend/js/api.js` (`listDroneShows`, `getDroneShow`, `createDroneShow`, `updateDroneShow`, `deleteDroneShow`)
- **Tests:**
  - `backend/tests/test_drone_shows.py`
  - `frontend/tests/show_safety.test.mjs`, `frontend/tests/drone_state.test.mjs`, `frontend/tests/environment_data.test.mjs`

### Architectural Summary of Current State
- **Drone Show Designer** is a client-side Three.js MVP backed by a simple JSON-file CRUD API (`configs/drone_shows.json`).
- **Environment Builder** is a mature standalone 3D editor with a clean JSON-first data model (`environment-data.js`), 17 procedural/operation object types (including `no-fly-zone`, `restricted-boundary`, obstacles, `spawn-point`, `landing-point`), and 95 Kenney GLB road assets, but it has **no backend persistence** and **no connection** to Show Designer.
- **Drone Missions, Simulation & Testing, Analytics, and `backend/app/drone/`** are currently **empty placeholders** (`.gitkeep` directories and toast messages in `drone-app.js`).
- **Warehouse Lab** (`warehouse.html`, `warehouse.js`, `backend/app/simulation/*`, `backend/app/algorithms/*`) is a separate 2D grid robotics platform with its own APIs and no shared runtime coupling to Drone Lab beyond `api.js` and `global.css`.

---

## 4. Capability Matrix

Classification Legend: **COMPLETE** | **PARTIAL** | **BROKEN** | **MISSING** | **FUTURE**

### A. Formation Designer

| Capability | Status | What Exists & Files | Missing / Bugs / Limitations | Required to Complete |
|---|---|---|---|---|
| 2D & 3D preset library | **COMPLETE** | 10 presets (`line`, `circle`, `grid`, `v`, `diamond`, `arrow`, `sphere`, `cube`, `helix`, `pyramid`) in `formation-generator.js` (`FORMATION_PRESETS`, `generateFormation`). | Custom arbitrary/imported formations are not supported yet. | Keep presets; optionally add custom/SVG/CSV point import later. |
| Formation parameter controls | **COMPLETE** | Count (1–200), spacing, altitude, scale, rotation Y, position X/Y/Z in `show-designer.js` (`renderEditor`, `updateEditor`). | Only Y-axis rotation is exposed in UI (`formation-rotation`); X/Z rotation remain at `0` unless imported via JSON. | Expose X/Z rotation if needed or document Y-only rotation for MVP. |
| Individual drone position adjustment | **BROKEN** | `#drone-selector`, `#drone-x/y/z` inputs in `show-designer.js` (`#L109`) writing to `state.editor.overrides[index]`. | **Bug:** Initializes `overrides[index]` from *world* coordinates (`formationWorldPositions`), then `formationWorldPositions()` transforms `overrides[index]` as *local* coordinates (`scale`, `rotation`, `+position`, `+altitude`), double-applying transforms on every edit. Also stale `overrides` indices `>= count` are retained if `count` shrinks then grows, and `state.selectedDrone` is not reset/clamped on formation change. | Convert edited world input back to local space (inverse-translate, inverse-rotate, inverse-scale) or store/edit explicit local offsets; prune overrides `>= count`. |
| Formation preview & validation | **PARTIAL** | `ShowSimulation.setPreview()` previews `state.editor`; `show-designer.js` clamps UI inputs; `_validate_drone_show` validates `id`, `count` (1–200). | No validation of `type`, `spacing`, `altitude`, `scale`, `position`, `rotation`, or `overrides` in `validateShowDocument` or `_validate_drone_show`. No visual indicator when previewing a draft vs. committed sequence step. | Add schema validation for all formation fields in both frontend (`validateShowDocument`) and backend (`_validate_drone_show`). |

### B. Show Sequence Builder

| Capability | Status | What Exists & Files | Missing / Bugs / Limitations | Required to Complete |
|---|---|---|---|---|
| Add / remove / duplicate / reorder (max 5) | **COMPLETE** | `addSequence`, `deleteSequence`, `duplicateSequence`, drag-and-drop `reorderSequence` in `show-designer.js` (`#L48-L69`) with 5-formation cap enforced in UI and backend. | No up/down keyboard/button reorder fallback for accessibility; no `Clear` / `New Show` action. | Add accessible move-left/right buttons (optional) and `New Show` action. |
| Transition & hold duration config | **PARTIAL** | `state.transitions` stores `{ fromId, toId, duration, holdDuration }`; `#transition-editor` edits adjacent pairs (`show-designer.js`). | **Gaps:** `createFormation()` stores unused `duration: 5, transition: 3`; `normalizeTransitions()` hardcodes `3s / 5s`; a 1-formation show has `transitions = []` and `total = 0s` so `Play` stops immediately; transition edits require clicking `Update Transition` or are lost silently. | Honor single-formation hold duration (or require ≥2 formations for transition), remove/unify redundant fields, and auto-commit or clearly flag dirty transition edits. |
| Select & edit sequence formation preserving edits | **BROKEN** | Clicking a timeline step clones it into `state.editor` (`selectSequence`). | **Bug / UX Risk:** Input changes mutate `state.editor` and live 3D preview, **not** `state.timeline[state.selectedStep]`. Switching steps, clicking `Save Show`, or clicking `Play` without first clicking `Update Formation` **silently discards edits**. `renderAll()` also resets `simulation` to preview mode (`playing = false`). | Either auto-sync `state.editor` changes into `state.timeline[selectedStep]` (keeping explicit Undo/Reset if desired) or mark dirty state + prompt/auto-commit before step switch/save/play. |
| Clear timeline visualization | **PARTIAL** | Horizontal `.formation-sequence` cards + connectors showing index, name, drone count, and `Xs · hold Ys`. | No total show duration readout, no active-step highlight during playback, no timeline playhead/scrubber, and `step.name` is unescaped in `innerHTML` (XSS risk). | Escape HTML, display total duration, highlight active step/transition during playback, add scrubber. |

### C. Drone Assignment and Coordination

| Capability | Status | What Exists & Files | Missing / Bugs / Limitations | Required to Complete |
|---|---|---|---|---|
| Drone-to-target assignment | **PARTIAL** | Implicit array-index pairing `from[i] → to[i]` in `ShowSimulation.placeDrones()` (`show-simulation.js` `#L19`). | No explicit `assignments` data structure, no crossing minimization, no drone IDs persisted in show schema. | Introduce explicit assignment mapping per transition (`assignments[i]` or Hungarian solver). |
| Different drone counts across formations | **BROKEN** | `ensureDrones(Math.max(from.length, to.length))` in `show-simulation.js` (`#L18-L19`). | Missing indices fall back to `from[from.length - 1]` (or `to[index] || start`), causing all surplus drones to stack on a single point (creating artificial collisions) with no spawn/land/standby behavior. | Define clear policy (fleet size = max count across show, or spawn/return-to-home/hover staging for inactive drones). |
| Efficient multi-agent coordination & algorithm pluggability | **MISSING** | None in `show/` or `backend/app/drone/`. | No Hungarian/min-cost assignment, no decentralized/centralized trajectory planner, no `backend/app/drone/` services. | Build assignment & trajectory planning abstractions in `show/` (client preview) and `backend/app/drone/` (authoritative). |

### D. Transition Planning

| Capability | Status | What Exists & Files | Missing / Bugs / Limitations | Required to Complete |
|---|---|---|---|---|
| Trajectory generation & smooth transitions | **PARTIAL** | Linear `lerpVectors(start, end, blend)` with straight `THREE.Line` previews during playback (`show-simulation.js` `#L19`, `#L33`). | Linear interpolation only (instantaneous velocity jumps at transition start/end); paths disappear when paused/stopped. | Add eased/trapezoidal velocity profiles for preview; persistent path toggle; spline/waypoint trajectories in simulation stage. |
| Speed/acceleration constraints | **MISSING** | Not modeled anywhere (`drone-lab.html` explicitly notes `NO PHYSICS`). | No max speed, max ascent/descent rate, or acceleration checks (`duration` can be `0` or `0.5s` across 100m). | Add kinematic feasibility estimator (required speed vs. max speed warning) in Show Designer and full physics/kinematics in Simulation & Testing. |
| Trajectory intersection & conflict resolution | **MISSING** | `show-safety.js` checks static keyframes only; `show-simulation.js` does not evaluate transitions. | Cannot detect two drones crossing paths mid-transition or resolve conflicts via altitude staggering / detours. | Implement continuous/sampled segment-distance checks for transitions (Stage 2) and conflict-aware planning/staggering (Stage 5). |

### E. Live Preview and Playback

| Capability | Status | What Exists & Files | Missing / Bugs / Limitations | Required to Complete |
|---|---|---|---|---|
| 3D drone visualization & materials | **PARTIAL** | `createDroneModel()` (`drone-model.js`) builds a metallic quadcopter with emissive rotors + a `THREE.PointLight`. | **Bug:** `ShowSimulation.setConflictDrones()` (`show-simulation.js` `#L12`) overwrites `emissive` to `0x000000` on all meshes when clearing conflicts, permanently destroying rotor accent glow. **Perf Risk:** 200 drones spawn 200 `PointLight`s. | Store/restore per-mesh base emissive color; make `PointLight` opt-in or disabled above small preview counts (use emissive materials instead). |
| Camera orbit, zoom, pan, focus | **BROKEN** | `CameraManager` (`camera-manager.js`) + `createControls` (`controls-manager.js`) + `view-select` (`perspective`, `top`, `front`, `side`, `fit`) + Focus Mode in `show-designer.js`. | **Bug:** `loop()` (`show-designer.js` `#L120`) calls `camera.update()` every frame unconditionally, fighting `OrbitControls` and snapping the camera back when the user tries to orbit/pan/zoom. Also `top` view in `camera-manager.js` uses fixed `[0, 72, 0.01]` regardless of formation altitude/size. | Gate `camera.update()` behind a `cameraTransition` flag (matching `environment-editor.js` `#L144`) and stop transition on `controls` `'start'` event. |
| Play, pause, resume, reset, replay & timeline | **BROKEN** | `#simulation-action-select` dropdown (`show-designer.js` `#L111`, `#L116`) + `ShowSimulation.play/pause/resume/reset/update`. | **Bugs:** (1) After a show finishes (`elapsed >= total`), `Play` is re-enabled but immediately stops again on the next frame (`elapsed >= total` check without resetting `elapsed = 0`); (2) `Resume` is enabled before play/after reset and is identical to `Play`; (3) No timeline scrubber, playback speed, or time indicator; (4) `setPreview` vs `play` mode switching is opaque. | Reset `elapsed = 0` when `play()` is called at end-of-show; replace dropdown with dedicated transport buttons + time scrubber + speed control. |

### F. Safety and Validation

| Capability | Status | What Exists & Files | Missing / Bugs / Limitations | Required to Complete |
|---|---|---|---|---|
| Minimum separation (static formations) | **PARTIAL** | `detectConflicts()` and `safetySummary()` in `show-safety.js`, tested in `frontend/tests/show_safety.test.mjs`. | **Bugs/Gaps:** (1) `show-designer.js` ignores `safetySummary()` and flattens conflicts across all timeline steps without showing *which* formation has conflicts; (2) `setConflictDrones()` highlights those indices globally regardless of active formation; (3) If timeline is empty, `state.editor` preview is not checked (always shows `0 conflicts`). | Use `safetySummary()`, display per-formation/per-transition conflict breakdown, highlight conflicts for the *currently displayed* formation/transition, and check `state.editor` when timeline is empty or editing. |
| Transition-time collision checks | **MISSING** | None. | No temporal/swept-segment minimum separation check during transitions. | Sample or analytically compute minimum distance between linear segments `P_i(t)` and `P_j(t)` over `t ∈ [0, 1]` for every transition. |
| Ground & altitude boundary checks | **MISSING** | `#formation-altitude` has `min="0"`, while `#formation-position-y` and `#drone-y` allow negative values, and 3D formations (`sphere`, `cube`, `helix`) extend below `altitude` (`y = altitude - radius`). | Drones can be placed underground (`y < 0`) or above airspace ceiling (`maxAltitude`) with zero warning. | Validate all world `y` positions against `[minAltitude, maxAltitude]` (default `[0.5, 120]` or linked environment `ground.maxAltitude`). |
| Environment obstacles & no-fly zones | **MISSING** | Obstacles, `no-fly-zone`, `restricted-boundary` exist in `environment-data.js` only. | Show Designer has no knowledge of Environment Builder scenes. | Allow linking/importing an Environment JSON and checking drone positions/trajectories against obstacle bounding boxes/cylinders/spheres and restricted polygons. |
| Show-wide safety summary & disclaimer | **PARTIAL** | `#safety-panel` shows total count + prototype disclaimer (`drone-show-designer.html` `#L22-L23`). | No pass/fail checklist per formation/transition, no minimum observed separation distance metric. | Upgrade `#safety-panel` to structured per-step + per-transition report (retaining clear prototype disclaimer). |

### G. Show Management and Persistence

| Capability | Status | What Exists & Files | Missing / Bugs / Limitations | Required to Complete |
|---|---|---|---|---|
| Save, Load, Update, Rename, Duplicate, Delete | **PARTIAL** | Backend `/api/drone-shows*` (`api/main.py` `#L173-L223`), `api.js`, `show-designer.js` (`#L85-L96`), tested in `test_drone_shows.py`. | **Bugs/Gaps:** (1) Clicking `Save Show` when `activeShowId` is set forces `update` mode (no `Save As New`); (2) Clicking `Update` on a saved show row when `state.activeShowId !== id` loads and overwrites the current editor state before updating—risking data loss; (3) No unsaved-changes dirty indicator or confirmation before discarding edits on `Load`/`Import`; (4) No HTML escaping of show names/descriptions; (5) `_validate_drone_show` does not validate formation internals or coerce `description: null` safely; (6) No file locking on concurrent writes. | Add dirty tracking + unsaved warning, separate `Save` vs `Save As`, fix row `Update` semantics, escape HTML, harden backend Pydantic models for drone shows. |
| Export & Import JSON | **PARTIAL** | `exportShow()`, `importShowFile()`, `validateShowDocument()` in `show-designer.js` (`#L71-L96`). | `validateShowDocument()` omits preset `type`, `spacing`, `altitude`, `scale`, `rotation`, `position`, `overrides` checks; importing does not warn if current show has unsaved changes. | Strengthen `validateShowDocument()` (shared schema) and add unsaved-changes guard. |

### H. Simulation & Testing Workspace

| Capability | Status | What Exists & Files | Missing / Bugs / Limitations | Required to Complete |
|---|---|---|---|---|
| Dedicated Simulation & Testing workspace | **MISSING** | Only a capability entry in `drone-state.js` (`id: 'simulation'`), empty `frontend/js/drone-lab/simulation/.gitkeep`, and empty `backend/app/drone/simulation/.gitkeep`. | No page (`drone-simulation.html`), no handoff mechanism from Show Designer, no backend simulation runner, no metrics/reports/comparison UI. | Build `backend/app/drone/` simulation & evaluation services + dedicated Simulation & Testing frontend page accepting a show ID / JSON (+ optional environment). |

### I. Future Advanced Capabilities

| Capability | Status | Notes |
|---|---|---|
| Hungarian / optimal drone assignment | **FUTURE** | Drop-in replacement for index-based pairing once explicit `assignments` contract exists. |
| 3D multi-agent path planning & conflict resolution | **FUTURE** | Can reuse concepts from Warehouse Lab (`ReservationTable`, `DeadlockDetector`) adapted to 3D continuous/voxel space in `backend/app/drone/algorithms/`. |
| Reinforcement Learning for drone movement | **FUTURE** | Requires a proper 3D `backend/app/drone/` simulation step/observation/reward loop first; zero ML/RL exists today. |
| Wind, battery & flight dynamics; large fleets | **FUTURE** | Requires kinematic/physics model in `backend/app/drone/` and `THREE.InstancedMesh` + removal of per-drone `PointLight`s on frontend. |

---

## 5. Dependencies and Risks

### Feature Dependency Chain
1. **Core Reliability (Overrides, Camera, Playback, Edit Preservation, Validation)** → prerequisite for everything else; users cannot author reliable shows without these fixes.
2. **Explicit Drone Identity & Transition Trajectory Representation** → prerequisite for transition-time safety checks, assignment algorithms (Hungarian), and Simulation & Testing handoff.
3. **Backend Drone Domain Models (`backend/app/drone/models/`)** → prerequisite for authoritative backend validation, environment-aware testing, and Simulation & Testing APIs.
4. **Environment Builder Backend Persistence** → prerequisite for loading Environment Builder scenes into Show Designer and Simulation & Testing.
5. **Simulation & Testing Workspace + Metrics** → prerequisite for configuration comparison and future RL evaluation.

### Reusable Components vs. Tightly Coupled Modules
- **Directly Reusable:**
  - `core/renderer.js`, `core/controls-manager.js`, `core/camera-manager.js` (after adding `cameraTransition` control).
  - `show/formation-generator.js` (pure vector math—easy to unit-test with Node once decoupled from Three.js `Vector3` or imported via Three).
  - `show/show-safety.js` (pure distance checks; needs transition & bounds extensions).
  - `environment/environment-data.js` & `environment-serializer.js` (mesh-independent JSON schema, ready for backend persistence).
  - `backend/app/api/main.py` atomic JSON persistence helpers (should be extracted into a shared utility rather than duplicated between custom warehouse scenarios and drone shows).
- **Tightly Coupled / Risky Areas:**
  - `show-designer.js` mixes state management, DOM template rendering (`innerHTML`), Three.js loop orchestration, and API persistence in 121 dense single-line-style functions. Refactoring must be incremental and tested carefully.
  - `drone-model.js` is shared between the Drone Lab landing preview (8 drones) and Show Designer (up to 200 drones); changing it for Show Designer performance must not break `drone-manager.js` on `drone-lab.html`.
  - `camera-manager.js` is shared across `scene-manager.js`, `environment-editor.js`, and `show-designer.js`; changes to `CameraManager.update()` must preserve `EnvironmentEditor`'s `cameraTransition` behavior.

### Suitability of Current Architecture
- **Frontend:** Vanilla ES modules + Three.js importmap works well for fast iteration and keeps zero build overhead, though `show-designer.js` should be split cleanly into state/UI/persistence helpers as features grow.
- **Backend:** FastAPI is well-suited, **but** putting all drone show endpoints and JSON file helpers directly into `backend/app/api/main.py` alongside Warehouse Lab will not scale. New drone capabilities belong in `backend/app/drone/` (routers mounted onto `app`) per `docs/drone-lab-architecture.md`.

### What Must Be Fixed Before Adding Advanced Simulation
1. Individual drone override world/local coordinate corruption.
2. `CameraManager` vs. `OrbitControls` frame-by-frame conflict.
3. Silent edit loss between `state.editor` and `state.timeline` / `state.transitionEditor`.
4. Playback end-of-show stuck state, `setConflictDrones` material clobbering, and per-drone `PointLight` scaling.
5. Backend & frontend schema validation for complete formation and transition payloads.

---

## 6. Prioritized Development Stages

Each stage below is designed to be implemented and verified independently without modifying Warehouse Lab or introducing speculative ML/RL features.

### Stage 1 — Stabilize Core Drone Show Designer MVP (Bug Fixes & UX Reliability)
- **Objective:** Eliminate all functional, camera, material, and edit-loss bugs in the existing 5-formation MVP.
- **Features Included:**
  - Fix individual drone override local/world coordinate conversion (`overrides` stored as local offsets or cleanly inverse-transformed) and prune stale overrides when `count` shrinks.
  - Gate `CameraManager.update()` with `cameraTransition` in `show-designer.js` (and `scene-manager.js`) and cancel auto-lerp when user starts dragging `OrbitControls`.
  - Fix `ShowSimulation.setConflictDrones()` so rotor `accentMaterial` emissive colors are preserved; make `PointLight` optional (`includeLight` flag) so large formations don't spawn 200 point lights.
  - Fix `ShowSimulation.play()` at end-of-show (auto-rewind `elapsed = 0` when at `total`), handle 1-formation shows cleanly (hold duration instead of `0s` instant finish), and replace/clarify `Play`/`Pause`/`Resume`/`Reset`/`Replay` controls.
  - Eliminate silent edit loss: auto-commit edits to the selected timeline step / transition (or show clear dirty indicator + confirm/commit before switching/saving) and add `New Show` / `Save As` + unsaved-changes guard + HTML escaping.
  - Add WebGL fallback error handling and backend `/health` status indicator on `drone-show-designer.html`.
- **Files Likely Affected:** `frontend/pages/drone-show-designer.html`, `frontend/css/drone-lab/show-designer.css`, `frontend/js/drone-lab/show/show-designer.js`, `frontend/js/drone-lab/show/show-simulation.js`, `frontend/js/drone-lab/show/formation-generator.js`, `frontend/js/drone-lab/drones/drone-model.js`, `frontend/js/drone-lab/core/scene-manager.js`.
- **Dependencies:** None (first stage).
- **Expected Result:** Users can reliably design, tweak individual drones, orbit freely, play/replay shows, and save/load without corrupted coordinates or lost edits.
- **How to Test:** Unit tests (`node --test`) for formation override round-trips and playback state transitions; manual browser verification of all 5 sequence slots, camera orbit during preview/playback, save/load/duplicate/import/export.
- **Completion Criteria:** Zero console errors; drone edits match input coordinates; OrbitControls never snaps back; conflict highlight toggles cleanly without altering resting rotor color; 200-drone preview renders smoothly.

### Stage 2 — Safety, Timeline Playback & Schema Hardening
- **Objective:** Make safety checks genuinely useful for multi-formation choreography and harden show persistence.
- **Features Included:**
  - Upgrade `show-safety.js` to detect: (a) per-formation static separation violations (including active `state.editor` preview), (b) transition-time minimum separation violations via sampled/analytical segment distance checks, and (c) ground (`y < 0`) and ceiling (`y > maxAltitude`) boundary violations.
  - Upgrade `#safety-panel` to list affected formations and transitions explicitly, and highlight only the drones involved in the *currently viewed* formation or transition.
  - Add timeline playhead scrubber, elapsed/total time display, playback speed (`0.5x`, `1x`, `2x`), and active-step/transition indicator.
  - Harden validation in `validateShowDocument()` and `backend/app/api/main.py` (or `backend/app/drone/models/show.py` Pydantic schemas) for all formation fields, transitions, and null descriptions; extract shared atomic JSON helper.
  - Handle unequal drone counts cleanly across formations (explicit fleet size or staging/hover policy instead of piling onto `from[last]`).
- **Files Likely Affected:** `frontend/js/drone-lab/show/show-safety.js`, `show-simulation.js`, `show-designer.js`, `drone-show-designer.html`, `show-designer.css`, `backend/app/api/main.py` (or new `backend/app/drone/models/`), `frontend/tests/show_safety.test.mjs`, `backend/tests/test_drone_shows.py`.
- **Dependencies:** Stage 1 complete.
- **Expected Result:** Safety layer identifies *where* and *between which drones* static, transition, and altitude conflicts occur; backend rejects malformed show payloads.
- **How to Test:** Expanded `node --test` cases for transition segment intersections, bounds violations, and heterogeneous counts; `pytest` validation tests for malformed/edge-case show JSON.
- **Completion Criteria:** Transition crossings are flagged accurately in unit tests and highlighted in 3D; timeline scrubbing updates drone positions deterministically at any timestamp `t`.

### Stage 3 — Drone Assignment & Kinematic Transition Profiles
- **Objective:** Replace naive index-order pairing with crossing-minimizing drone assignment and smooth kinematic transitions.
- **Features Included:**
  - Introduce explicit per-transition drone assignment mapping in the show document (backward-compatible default to index order if omitted).
  - Implement a client/backend minimum-cost assignment solver (Hungarian / Jonker-Volgenant or greedy baseline + optimal Hungarian) to minimize path lengths and crossings between formations.
  - Add smooth easing / trapezoidal velocity profiles and estimated max speed/acceleration telemetry per transition (flagging physically unrealistic transition durations).
  - Persistent trajectory preview toggle (view transition paths even when paused/scrubbing).
- **Files Likely Affected:** `frontend/js/drone-lab/show/formation-generator.js`, `show-simulation.js`, `show-designer.js`, new `frontend/js/drone-lab/show/assignment.js` (or backend `backend/app/drone/algorithms/assignment.py`), `backend/tests/`, `frontend/tests/`.
- **Dependencies:** Stage 2 complete.
- **Expected Result:** Crossing paths between dissimilar formations (e.g., Circle → Arrow → Helix) drop dramatically, reducing transition conflicts before any trajectory detour is needed.
- **How to Test:** Unit tests verifying assignment optimality / permutation validity and total distance reduction; visual inspection of path lines before/after optimization.
- **Completion Criteria:** All drones have 1-to-1 assignments preserved across save/load; transition conflicts measurably decrease on multi-formation test shows.

### Stage 4 — Backend Drone Namespace & Environment Builder Integration
- **Objective:** Populate `backend/app/drone/` with clean domain models/APIs and connect Environment Builder scenes as test airspaces.
- **Features Included:**
  - Move/mount Drone Show & new Environment persistence routes under `backend/app/drone/api/` and `backend/app/drone/models/` (preserving `/api/drone-shows` compatibility).
  - Add backend CRUD for Drone Environments (`/api/drone/environments`) so Environment Builder can Save/Load to backend in addition to JSON import/export.
  - Allow selecting a saved Environment inside Drone Show Designer (read-only background rendering) and checking drone formations/transitions against Environment Builder obstacles, `no-fly-zone`s, `restricted-boundary`, and `maxAltitude`.
- **Files Likely Affected:** `backend/app/drone/{api,models,environments,services}/`, `backend/app/api/main.py`, `frontend/js/api.js`, `frontend/js/drone-lab/environment/environment-editor.js`, `frontend/js/drone-lab/show/show-designer.js`, `show-safety.js`.
- **Dependencies:** Stage 2 (Stage 3 recommended).
- **Expected Result:** Environments built in Environment Builder become live 3D constraints for Drone Show Designer.
- **How to Test:** API round-trip tests for environment persistence; safety tests verifying obstacle and no-fly-zone intrusion detection.
- **Completion Criteria:** A show placed near a building or inside a no-fly zone from an Environment Builder scene flags explicit obstacle/zone conflicts.

### Stage 5 — Dedicated Simulation & Testing Workspace (and Analytics Foundation)
- **Objective:** Fulfill Product Vision items 9–10 by launching the separate Simulation & Testing workflow.
- **Features Included:**
  - New `frontend/pages/drone-simulation.html` + `frontend/js/drone-lab/simulation/` modules, launched both from `drone-lab.html` (`Simulation & Testing` card) and via a `"Send to Simulation & Testing"` button in Drone Show Designer.
  - Authoritative backend simulation runner in `backend/app/drone/simulation/` and `algorithms/` (discrete-time kinematic stepper, minimum-separation time series, obstacle/zone violation log, path length, max speed/accel, completion metrics).
  - Playback of simulation output/replay with timeline scrubber, trajectory traces, conflict timeline markers, structured test report export, and side-by-side comparison of two show runs/configurations.
- **Files Likely Affected:** `frontend/pages/drone-simulation.html`, `frontend/js/drone-lab/simulation/*`, `frontend/js/drone-lab/drone-app.js`, `frontend/js/drone-lab/show/show-designer.js`, `backend/app/drone/{simulation,algorithms,api,models}/`.
- **Dependencies:** Stages 1–4.
- **Expected Result:** Complete separation between *authoring* (Drone Show Designer) and *evaluation/verification* (Simulation & Testing), mirroring Warehouse Lab's Simulation vs. Experiments separation.
- **How to Test:** Backend simulation determinism and safety regression tests; end-to-end handoff test from Show Designer → Simulation & Testing.
- **Completion Criteria:** Saved show + environment runs through backend drone simulation, produces deterministic metrics and replay frames, and renders pass/fail test report in the Simulation & Testing UI.

### Stage 6 — Future Advanced Capabilities (Deferred / Research Phase)
- **Scope (Not for immediate implementation):**
  - 3D conflict-resolution path planning (altitude staggering, velocity tuning, space-time A\* / CBS / ORCA in `backend/app/drone/algorithms/`).
  - Autonomous Mission & Fleet Planner (`frontend/js/drone-lab/missions/`).
  - Multi-agent Reinforcement Learning environment wrapping `backend/app/drone/simulation/` (observations, actions, rewards, training/evaluation harness).
  - Wind/battery flight dynamics and `THREE.InstancedMesh` rendering for >200–1000+ drone fleets.

---

## 7. Testing and Acceptance Criteria

| Layer | Current Coverage | Target Coverage Across Stages 1–5 |
|---|---|---|
| **Frontend Pure Logic (`node --test`)** | `show_safety.test.mjs` (2 tests), `drone_state.test.mjs` (2), `environment_data.test.mjs` (4) | Add tests for `formation-generator.js` (presets + override round-trip), transition segment safety, boundary/obstacle safety, assignment solver, and show document validation. |
| **Backend API & Domain (`pytest`)** | `test_drone_shows.py` (2 tests) | Expand to invalid formation/transition payloads, atomic storage edge cases, environment CRUD, and `backend/app/drone/simulation/` determinism & conflict detection tests. |
| **Browser / Visual Verification** | Manual/Playwright only (done previously for Environment Builder, not Show Designer) | Verify WebGL rendering, OrbitControls responsiveness during playback, timeline scrubbing, Show Designer → Simulation & Testing handoff, and dark/gold UI consistency. |

---

## 8. MVP vs. Advanced vs. Future Boundaries

| Tier | Capabilities |
|---|---|
| **MVP (Stages 1–2)** | 10 preset formations, working per-drone local overrides, 5-formation sequence builder, reliable edit preservation, free OrbitControls + preset cameras, working play/pause/reset/replay + timeline scrubber, static + transition + altitude separation checks, hardened JSON/backend show CRUD + export/import. |
| **Advanced (Stages 3–5)** | Optimal drone-to-position assignment (crossing minimization), smooth kinematic velocity profiles, Environment Builder obstacle/no-fly-zone integration, `backend/app/drone/` domain & simulation engine, dedicated Simulation & Testing workspace with metrics & comparison reports. |
| **Future (Stage 6)** | 3D collision-resolving path planners, Autonomous Mission & Fleet Planner, Reinforcement Learning environments/training/policies, wind/battery/hardware-like physics, `InstancedMesh` large-fleet scaling. |
