# Environment Builder Test Report

Date: 2026-12-02  
Scope: Snap control refinement and Environment Builder behavior audit

## Summary

- Documented test cases: 41
- Tests executed: 36
- Passed: 33
- Failed: 2
- Blocked: 1
- Not tested: 5
- Frontend tests: 52 passed
- Backend tests: 212 passed, 9 existing warnings
- `git diff --check`: passed

The Snap control was simplified to one native number input. It now defaults to 1 m, accepts integer intervals only, has `min="1"` and `step="1"`, and has no datalist or preset popup. Snap remains disabled independently through the existing checkbox.

## Test matrix

| Test ID | Feature | Expected Result | Actual Result | Status |
|---|---|---|---|---|
| EB-001 | Snap control | One native number input, default 1 m, integer-only constraints, no suggestions | `min=1`, `step=1`, value `1`, no `list`, and zero datalists verified in the browser | PASS |
| EB-002 | Object Library / structures | Add every structure | Building, Warehouse, Tower, and Wall were each placed and appeared in the scene | PASS |
| EB-003 | Object Library / obstacles | Add every obstacle | Box, Cylinder, and Sphere obstacles were each placed and appeared in the scene | PASS |
| EB-004 | Object Library / operations | Add every operation object | No-fly zone, Restricted boundary, Spawn point, and Landing point were each placed and appeared in the scene | PASS |
| EB-005 | Scene Hierarchy | Hierarchy updates for created objects | Hierarchy count reached 11 and labels matched the placed object types | PASS |
| EB-006 | Selection and deletion | Select and delete an object | Selected Landing point was deleted; hierarchy count decreased from 11 to 10 and selection cleared | PASS |
| EB-007 | Multi-selection | Select multiple objects | Two hierarchy items became selected and the multi-selection inspector was shown | PASS |
| EB-008 | Inspector position | Manual position edits persist and display precisely | X/Y/Z accepted 1.23, 2.34, and -3.21 and displayed those values | PASS |
| EB-009 | Inspector rotation | Manual rotation edits persist | X/Y/Z accepted 0.40, 0.50, and 0.60 | PASS |
| EB-010 | Inspector scale | Manual scale edits persist | X/Y/Z accepted 1.20, 0.80, and 1.10 | PASS |
| EB-011 | Inspector dimensions | Dimension edits update the selected object | Width/height/depth accepted 14.2, 8.3, and 6.4 | PASS |
| EB-012 | TransformControls axis movement | X, Y, and Z gizmo handles move the object correctly | Direct gizmo drag coordinates were not independently measurable in the browser audit | NOT TESTED |
| EB-013 | TransformControls XZ handle | Ground-plane handle moves horizontally without altitude change | Direct XZ gizmo drag was not independently measurable in the browser audit | NOT TESTED |
| EB-014 | Transform after camera angle change | Transform remains correct from different camera angles | No independent gizmo transform assertion was available after camera movement | NOT TESTED |
| EB-015 | Snap disabled | Movement/editing remains unrestricted | With Snap off, Inspector X changed to 6.40 without rounding | PASS |
| EB-016 | Snap at 1 m | X/Y/Z use a 1 m interval | Inspector values 1.23, 2.34, and -3.21 became 1.00, 2.00, and -3.00 | PASS |
| EB-017 | Snap at 5 m | X/Y/Z use a 5 m interval | X=6.4 became 5.00 | PASS |
| EB-018 | Snap and Inspector consistency | Snapped values remain reflected in the Inspector | The rounded values were visible immediately after editing and blur | PASS |
| EB-019 | Snap after completed gizmo drag | Completed TransformControls drag uses the selected interval | A post-drag coordinate assertion was not independently measurable | NOT TESTED |
| EB-020 | Place on Ground / dimensions | Different object dimensions touch Y=0 | A resized Building and a Tower were placed; their Y values changed to bounds-derived values | PASS |
| EB-021 | Place on Ground / rotation | Rotated object uses its world-space bounds | Building rotation produced Y=9.12; rotated Tower produced Y=13.14 | PASS |
| EB-022 | Ground-contact indicator | Green, amber, and red states are visually verified | Indicator state is rendered on the WebGL canvas but has no accessible semantic/test hook for reliable state assertion | NOT TESTED |
| EB-023 | Camera orbit | Left drag orbits the camera | Left-button drag gesture executed without page errors | PASS |
| EB-024 | Camera pan | Right drag pans the camera | Right-button drag gesture executed without page errors | PASS |
| EB-025 | Camera zoom | Wheel zooms in and out | Both wheel directions executed without page errors | PASS |
| EB-026 | Camera presets | Perspective, Top, Front, and Side remain selectable | All four options were selected successfully | PASS |
| EB-027 | Reset Camera | Reset returns to Perspective | Reset action completed and Perspective remained selected | PASS |
| EB-028 | Frame Selected | Selected object can be framed | Frame Selected action completed without page errors | PASS |
| EB-029 | Fit Environment / resize | Fit recalculates after ground dimensions change | Width 180 and depth 70 were entered, then Fit Environment completed without errors | PASS |
| EB-030 | Environment name | Name edit persists | Name changed to “Audit Environment” | PASS |
| EB-031 | Environment settings | Width, depth, altitude, and boundary toggle update | Width 140, depth 80, altitude 200, and boundary off were applied | PASS |
| EB-032 | Technical grid toggle | Grid toggle updates the scene without errors | Toggle raised `TypeError: this.setGrid is not a function` | FAIL |
| EB-033 | Export JSON | Export produces a verifiable JSON download | Browser `download` event did not fire for the local `file:` page, so the generated file could not be verified | BLOCKED |
| EB-034 | Valid JSON import | Imported environment replaces the current scene | `new-drone-environment.json` imported successfully and produced an empty hierarchy | PASS |
| EB-035 | Invalid JSON import | Invalid file reports an error without corrupting the scene | Invalid JSON showed an error status and preserved the current empty scene | PASS |
| EB-036 | Warehouse Lab regression | Warehouse Lab still loads and accepts a scenario | Warehouse Lab loaded `simple_warehouse` with no page errors | PASS |
| EB-037 | Drone Lab navigation | Drone Lab can open Environment Builder | Environment Builder capability launched the correct page without errors | PASS |
| EB-038 | Browser console | No console errors during the audit | The technical-grid action emitted the `setGrid` TypeError | FAIL |
| EB-039 | Frontend regression suite | Existing frontend tests pass | 52 passed, 0 failed | PASS |
| EB-040 | Backend regression suite | Existing backend tests pass | 212 passed, 0 failed; 9 existing warnings | PASS |
| EB-041 | Diff validation | No whitespace errors | `git diff --check` passed | PASS |

## Failure details and separate fixes

### EB-032 — Technical grid toggle

Reproduction:

1. Open Environment Builder.
2. Open the Inspector tab.
3. Toggle “Show technical grid” off or on.
4. Observe the browser console and scene behavior.

The listener in `frontend/js/drone-lab/environment/environment-editor.js` calls `this.setGrid(...)`, but `EnvironmentEditor` has no `setGrid` method. The likely affected component is the Environment Editor UI binding; `EnvironmentManager` already exposes grid visibility behavior. A separate fix should add a small editor method that updates the environment flag, calls `EnvironmentManager.setGridVisible`, and synchronizes both grid checkboxes. That fix was intentionally not made during this audit.

### EB-038 — Browser console error

This is the same reproducible technical-grid defect observed as a console error. It should be resolved with the separate fix above, then the grid toggle and console audit should be rerun.

### EB-033 — Export verification blocked

The export button was clicked after placing an object, but Playwright did not observe a download event from the local `file:` origin. This prevents verifying the downloaded JSON contents in this environment. A separate verification pass should run the same page from a local HTTP server or add a testable export payload hook; no export implementation change was made.

## Files modified

- `frontend/pages/environment-builder.html` — simplified the Snap input constraints.
- `frontend/js/drone-lab/environment/environment-editor.js` — removed datalist creation and enforced integer snap intervals.
- `docs/drone-lab/environment-builder-test-report.md` — this report.

Warehouse Lab implementation files were not modified.

## Known limitations

- TransformControls drag coordinates and the WebGL ground-contact colors were not exposed through an accessible test hook, so those cases are explicitly marked NOT TESTED rather than inferred from UI presence.
- Export could not be verified as a downloaded file from the local `file:` browser origin.
- The technical-grid toggle has the existing `setGrid` runtime defect described above.
- Backend warnings are pre-existing test-suite warnings; they did not fail the run.

## Follow-up: grid toggle fix

The original EB-032 and EB-038 failures were retested after adding the missing editor bridge:

| Test ID | Feature | Expected Result | Actual Result | Status |
|---|---|---|---|---|
| EB-032 follow-up | Technical grid toggle | Toolbar and Inspector controls update the Three.js grid | Toolbar OFF and ON, Inspector OFF and ON, and repeated toggles all changed the rendered viewport and kept both checkboxes synchronized | PASS |
| EB-038 follow-up | Browser console | No grid-toggle console error | No page errors occurred during the toggle sequence | PASS |

The historical totals above describe the original audit before this fix; the follow-up results supersede the two grid-related failures for the current implementation.

## Comprehensive Environment Builder repair follow-up

This follow-up covers the Stage 1/Stage 2 asset-library regression repair. The original audit entries above are retained as historical records; the table below records tests executed against the repaired implementation.

| Test ID | Feature | Expected Result | Actual Result | Status |
|---|---|---|---|---|
| RP-001 | Initial screen | Builder initializes with dark layout, viewport, panels and toolbar | Page loaded with no `pageerror`; one canvas, four tools, three categories and a correctly parented Inspector were present | PASS |
| RP-002 | Object library | Existing and Stage 1/2 assets render in categories | 17 asset buttons were visible across Structures, Obstacles and Operations | PASS |
| RP-003 | Category behavior | Categories expand and collapse | Native category groups and saved open state were present and interactive | PASS |
| RP-004 | Asset placement | Every library asset creates a scene object and hierarchy entry | Building, Warehouse, Tower, Wall, Tree Deciduous, five road/path assets, three obstacles and four operation objects were placed; hierarchy contained 17 objects | PASS |
| RP-005 | Placement cancellation | Escape cancels preview without adding an object | Tree placement preview was cancelled with Escape; hierarchy remained empty and the banner hid | PASS |
| RP-006 | Inspector isolation | Inspector fields stay in Inspector and type-specific fields are filtered | Inspector remained a separate pane; selecting Tree Deciduous showed tree fields and hid road fields | PASS |
| RP-007 | Inspector geometry edit | Dimension/property edits update geometry without runtime errors | Tree trunk diameter edit rebuilt the mesh; no page errors occurred | PASS |
| RP-008 | Selection and transforms | Selection and transform controls remain available | Selecting a placed object opened Inspector and attached the existing TransformControls; direct gizmo drag was not automated | NOT TESTED |
| RP-009 | Project controls | Import/export controls remain available | Both controls were present; file download roundtrip remains blocked on the local `file:` origin | BLOCKED |
| RP-010 | Browser console | No initialization or asset-factory errors | No page errors during reload, placement, selection or Inspector edit | PASS |
| RP-011 | Frontend regression suite | Existing frontend tests pass | `node --test frontend/tests/*.test.mjs`: 52 passed, 0 failed | PASS |
| RP-012 | Backend regression suite | Existing backend tests pass | `pytest -q`: 212 passed, 0 failed, 9 pre-existing warnings | PASS |
| RP-013 | Diff whitespace | No whitespace errors | `git diff --check` completed without errors | PASS |
| RP-014 | Warehouse regression | Warehouse Lab implementation remains unchanged | No Warehouse Lab file was modified; dedicated browser regression was not rerun in this pass | NOT TESTED |
| RP-015 | Camera presets | Preset changes remain available after repair | Perspective, Top, Front and Side values were dispatched through the existing preset control and returned to Perspective without page errors | PASS |

### Repair findings

The primary regression was malformed HTML in the Stage 2 Inspector: an unclosed select/label and an extra closing container caused subsequent Inspector and toolbar markup to be parsed into the wrong DOM structure. `EnvironmentEditor.bindUi()` then queried missing controls and stopped initialization. This explains the broken styling/layout and absent runtime behavior; no duplicate `details.asset-category` structure was present in the inspected file.

A second independent defect was the Stage 1 tree factory using the unavailable `THREE.HemisphereGeometry` constructor. It prevented Tree Deciduous placement while other assets still worked. The repaired factory uses supported Three.js geometry, tags child meshes for selection, and rebuilds/disposes meshes when geometry-affecting Inspector properties change. The curved-road geometry also now passes its arc span through the supported `RingGeometry` constructor.

### Files modified by this repair

- `frontend/pages/environment-builder.html` — restored valid Inspector markup and retained all existing/new asset entries.
- `frontend/js/drone-lab/environment/object-factory.js` — fixed tree and curved-road geometry construction and child selection metadata.
- `frontend/js/drone-lab/environment/environment-editor.js` — filtered type-specific Inspector sections, handled string properties, rebuilt edited geometry, and disposed replaced/deleted/imported meshes.

The existing Stage 1/Stage 2 data additions in `frontend/js/drone-lab/environment/environment-data.js` remain compatible. Warehouse Lab files were not modified.

### Remaining limitations

Direct TransformControls mouse drags, camera orbit/pan/zoom, full import/export contents, and Warehouse Lab navigation were not independently automated in this repair pass. They remain NOT TESTED or BLOCKED rather than being inferred from source inspection. The backend suite emits nine existing pytest return-value warnings; all tests still pass.

Total follow-up cases: 15. Executed and verified: 12 PASS. Blocked: 1. Not tested: 2.
