# Hospitality Scenario Builder UI — Pass 1

## Classification

**PASS WITH LIMITATIONS**

Pass 1 redesigns the existing Hospitality Scenario Builder into a compact three-panel editor while preserving the current scenario data model, API calls, validation behavior and placement workflow. Pass 2 interaction features were intentionally not implemented.

## Layout changes

The builder in `frontend/pages/hospitality.html` now contains:

- A compact top toolbar with scenario name, facility, saved-scenario selector and New/Save/Duplicate/Delete actions.
- A left vertical tool palette with Wall/Obstacle, Passing Bay, Station, Target, Agent, Request and Eraser tools.
- A larger center map editor with grid header metadata, object grid, map legend and existing cell visualization.
- A right Properties panel containing grid dimensions, station settings, agent role settings, initial request settings and validation feedback.
- A compact Scenario Overview area with dimensions, wall, passing bay, station, agent and request counts.
- A visible Valid/Invalid validation indicator using the existing local validation output.

The new layout is responsive:

- Desktop uses three columns with the center map receiving the most space.
- Medium widths keep the map prominent and place tools/properties beneath it in two columns.
- Small widths stack panels and maintain a 500px viewport without horizontal overflow in browser verification.

## Components reused

The redesign reuses the existing shared builder conventions from `frontend/css/workspace.css`:

- Existing builder grid and cell classes.
- Existing dark charcoal, gold-accent variables and panel borders.
- Existing button, input, select, legend and validation styling conventions.
- Existing Hospitality grid renderer and object symbols from `frontend/js/hospitality_builder.js`.

No Warehouse markup, JavaScript or CSS was modified.

## Files modified

- `frontend/pages/hospitality.html` — Pass 1 builder markup and three-panel structure.
- `frontend/css/hospitality.css` — Hospitality-specific toolbar, palette, properties, overview and responsive styles.
- `frontend/js/hospitality_builder.js` — Tool palette synchronization and overview counters; existing placement/API behavior retained.
- `frontend/tests/hospitality_builder.test.mjs` — Existing builder source checks remain passing.
- `docs/HOSPITALITY_SCENARIO_BUILDER_UI_PASS1.md` — This report.

## Functionality preserved

The existing DOM IDs were retained for all behavior-critical controls. Verified functionality includes:

- New scenario.
- Scenario name and facility configuration.
- Grid resizing.
- Tool selection through the new palette and the retained source selector.
- Wall, station, target and agent placement.
- Request creation.
- Local validation and server validation on save.
- Save and saved-scenario loading.
- Duplicate scenario.
- Confirmed delete.
- Custom scenario selector refresh in Simulation and Experiments.

No backend APIs, persistence format, scenario schema, canonical scenario or validation rule was changed.

The Request palette item is presentation-only in Pass 1; request details remain configured in the Properties panel. No new request placement interaction was introduced.

## Tests executed

### PASS

- Frontend suite: **79 passed, 0 failed**.
- Relevant Hospitality backend tests: **23 passed, 1 warning**.
- `git diff --check`: **passed**.

The backend warning is the existing Starlette/AnyIO deprecation warning.

## Browser verification

Using the shared Hospitality page, verified:

1. Builder navigation opens the redesigned editor.
2. Desktop-style three-panel structure renders with visible toolbar, palette, map, properties and overview.
3. 700px viewport has no horizontal overflow and uses a two-column responsive arrangement.
4. 500px viewport has no horizontal overflow and stacks the editor panels.
5. Scenario resize to 6×6 works.
6. Palette-based station, target and agent placement works.
7. Request creation updates the overview count.
8. Save updates the toolbar status and refreshes scenario selectors.
9. Saved scenario loading works.
10. Duplicate prompt and duplicate persistence work.
11. Delete confirmation and cleanup work.

Temporary browser scenarios were deleted afterward. `configs/hospitality_custom_scenarios.json` is empty again.

## Known visual or functional limitations

- The supplied conceptual reference was treated as a layout target; no new icon dependency was introduced, so the palette uses compact text glyphs consistent with the existing symbol-based map legend.
- Pass 1 does not add undo/redo, keyboard shortcuts, drag-and-drop, selection-based dynamic properties or zoom behavior.
- The Request tool does not place requests on cells; request configuration remains in the right Properties panel by design.
- The right panel can scroll on very short desktop viewports to preserve all existing configuration fields.
- Existing browser/backend startup still requires the FastAPI server to be available for persistence and server validation.

Pass 1 is complete. Pass 2 interaction improvements should wait for approval.
