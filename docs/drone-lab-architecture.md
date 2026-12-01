# Deadlock Lab — Drone Lab Architecture

## 1. Purpose

Drone Lab is an independent module for exploring coordinated autonomous drones. D1.3 establishes the five-capability landing page and a reusable Three.js preview foundation without implementing physics, flight algorithms, or authoritative simulation.

Drone Lab is intentionally separate from Warehouse Lab. It may later share platform conventions and infrastructure, but it does not modify Warehouse Lab internals or existing backend APIs.

## 2. Drone Show Mode

Drone Show Mode will present choreographed multi-drone demonstrations. A show definition will describe timing, formations, waypoints, and presentation metadata. The landing-page preview now renders a basic formation through the shared 3D engine; show editing and execution remain future work.

## 3. Autonomous Mission Mode

Autonomous Mission Mode will support missions in which drones receive objectives, perceive an environment, plan actions, and report progress. Future mission implementations may include mission definitions, agent state, constraints, telemetry, and results. No flight model, planning algorithm, or mission execution is implemented in D1.3.

## 4. Frontend architecture

The frontend remains vanilla JavaScript with ES modules and static HTML pages.

- `frontend/pages/drone-lab.html` is the standalone Drone Lab entry page.
- `frontend/css/drone-lab/` owns future Drone Lab styles.
- `frontend/js/drone-lab/core/` contains the renderer, scene, camera, and orbit-control managers.
- `frontend/js/drone-lab/drones/` contains the reusable preview drone model and fleet manager.
- `frontend/js/drone-lab/environment/` contains the reusable preview ground and environment manager.
- `frontend/js/drone-lab/show/` and `missions/` remain reserved for capability work.
- `frontend/js/drone-lab/simulation/` remains reserved for authoritative simulation integration.

The existing homepage navigation activates the Drone Lab card and routes to the dedicated entry page. Warehouse navigation remains unchanged.

## 5. Shared 3D engine

The landing page uses native ES modules with an import map pinned to Three.js `0.187.0` and its matching `OrbitControls` addon from jsDelivr. The engine is intentionally split into small managers:

- `renderer.js` owns the WebGL renderer, pixel ratio, resize observer, and renderer disposal.
- `scene-manager.js` owns scene composition, lighting, render-loop updates, feature transitions, and cleanup.
- `camera-manager.js` owns perspective-camera views and smooth feature transitions.
- `controls-manager.js` owns orbit interaction and camera limits.
- `drone-model.js` and `drone-manager.js` create and animate the reusable preview fleet.
- `environment-manager.js` creates the ground plane and technical grid.

The engine renders eight lightweight preview drones and a technical environment. It does not model flight dynamics, collisions, or simulation state. A CSS preview remains available if WebGL or the external module source cannot initialize.

## 6. Backend architecture

The future Drone Lab backend namespace is `backend/app/drone/`. It is kept separate from the existing `backend/app` modules.

- `api/` will expose Drone Lab-specific endpoints when needed.
- `models/` will define request, response, mission, show, and state models.
- `core/` will hold shared Drone Lab lifecycle and domain services.
- `simulation/` will coordinate future simulation runs.
- `algorithms/` will contain future planning and coordination algorithms.
- `environments/` will contain future environment and constraint models.
- `services/` will contain integrations and application services.

No Drone Lab backend API is introduced in this foundation phase, and the existing FastAPI routes remain unchanged.

## 7. Capability responsibilities

| Capability | Responsibility |
| --- | --- |
| Drone Show Designer | Formations, choreography, transitions, trajectories, and show validation |
| Environment Builder | Terrain, structures, obstacles, no-fly zones, and reusable environment state |
| Mission & Fleet Planner | Fleet configuration, mission objectives, roles, waypoints, and shared trajectory planning |
| Simulation & Testing | Simulation lifecycle, playback, monitoring, collision observation, and scenarios |
| Analytics & Evaluation | Simulation-backed metrics, comparisons, summaries, and reports |

## 8. Expected data flow

Future flows will follow these boundaries:

1. The frontend selects one of the five capabilities and prepares a validated definition.
2. The Drone Lab API translates the request into Drone Lab domain models.
3. Core services load the required environment and drone state.
4. Show, mission, and simulation services coordinate execution through algorithm and environment interfaces.
5. The backend returns snapshots, events, status, and results to the frontend.
6. The frontend presents the current state and keeps presentation concerns separate from domain execution.

In D1.3, the landing page uses the first step to drive preview camera, environment, and fleet presentation only. In D1.4, Environment Builder keeps a JSON-serializable environment model as its source of truth and projects that state into the shared Three.js renderer. It does not submit simulation requests.

## 8.1 Environment Builder (D1.4)

`environment-builder.html` is a dedicated editor workspace entered from the landing page's Environment Builder launch action. Its left library creates procedural structures, obstacles, restricted areas, and spawn/landing markers. The centre viewport reuses the shared renderer, camera, orbit controls, and environment manager, with Raycaster selection and TransformControls for move, rotate, and scale operations. The right inspector edits the selected record or environment settings.

Environment state lives in `environment-data.js`, not in Three.js meshes. Records contain stable IDs, type/category, transforms, dimensions, visibility, ground dimensions, altitude, and category indexes. `environment-serializer.js` validates JSON import and provides local JSON export. Persistence, collision logic, terrain generation, and backend APIs remain deferred.

## 9. Separation from Warehouse Lab

Warehouse Lab remains the existing grid-based multi-agent warehouse module, including its frontend workspace, backend models, algorithms, simulation session, and APIs. Drone Lab has its own page, frontend directories, backend namespace, and future configuration namespace. Neither module should import the other's internal implementation.

Shared platform concerns may be introduced later through explicit stable contracts, such as common health checks, telemetry formats, or navigation conventions. Such integration must not silently change Warehouse Lab behavior.

## 10. Future integration points

Potential future integration points include:

- shared frontend connection and error-status conventions;
- shared backend authentication, health, and observability infrastructure;
- reusable event and telemetry envelopes;
- scenario or mission configuration loading;
- shared scene and environment contracts that can support Environment Builder;
- experiment and replay export formats;
- cross-lab learning and comparison tools.

These are boundaries for future design. Drone physics, flight algorithms, backend simulation, and persistence remain explicitly deferred to later milestones.
