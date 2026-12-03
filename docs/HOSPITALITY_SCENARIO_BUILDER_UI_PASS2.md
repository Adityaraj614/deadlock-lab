# Hospitality Scenario Builder UI — Pass 2

## Result: PASS WITH LIMITATIONS

Pass 2 adds interactive editing to the approved Pass 1 three-panel Hospitality Scenario Builder without changing the overall layout or backend API contract.

## Implementation

- Existing walls, passing bays, stations, targets, and agents are selectable from the grid. Selected cells receive a gold focus ring; the Properties panel shows object type and coordinates.
- Properties are rendered from the actual Hospitality model fields. Station capacity and dwell steps, agent role/name/priority, target fields, wall fields, and passing-bay label can be edited. Unsupported backend properties were not added.
- Object deletion is available from the context panel and Delete/Backspace. Requests referencing a deleted station or target are removed to keep the draft valid.
- Pointer dragging previews a destination, marks occupied/out-of-grid destinations invalid, and commits only valid moves. Agent spawn coordinates follow an agent move.
- Placement, deletion, movement, property changes, request changes, and grid changes use a draft-only bounded history (80 entries). Undo/redo never calls the server; Save remains the persistence boundary.
- Zoom controls are bounded and use a centered CSS transform. Hovered cells, selected cells, coordinates, validation, and success/error feedback are visible in the dark/gold UI.
- Keyboard shortcuts: Ctrl+Z, Ctrl+Y, Ctrl+S, Delete/Backspace, and Escape. Shortcuts are ignored while editing form controls except Ctrl+S.

## Tests

- `node --check frontend/js/hospitality_builder.js`
- `node --test frontend/tests/*.test.mjs` — 80 passing tests, including the Hospitality builder regression tests.
- Added static coverage for selection, contextual properties, deletion, movement safeguards, drag feedback, history, zoom controls, and shortcut markers in `frontend/tests/hospitality_builder.test.mjs`.
- Backend Hospitality regression tests were run for the scenario builder, custom scenarios, API, validation, engine, simulation, strategies, and experiments.

## Browser verification

Verified in the shared Hospitality Lab page:

- Scenario Builder opens with the existing three-panel layout.
- Grid cells expose coordinate labels and the selection/property surface is present.
- Zoom, undo, redo, and save controls are available with shortcut tooltips.
- Placement and object selection use separate Select/placement behavior, with occupied-cell protection; a browser click created a wall, then Select showed `Wall · wall_1` at `(1, 1)` with editable properties.

## Known limitations

- Browser automation against the shared `file:` page is limited when the backend is unavailable; server-backed Save/Load requires the normal FastAPI service to be running.
- The editor keeps the existing request configuration UI and does not add request-object selection, because requests are not placed on grid cells and are not map objects in the Hospitality models.
- Drag previews are cell-level pointer previews; touch-specific gesture affordances are not separately styled.
