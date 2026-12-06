# Environment Builder Asset Library Audit

**Audit date:** 2026-12-06  
**Scope:** the nine downloaded folders under `DroneLab environment assets/` and the existing Environment Builder pipeline.  
**Change scope:** audit documentation only. Runtime code, UI, and downloaded source folders were not modified.

## 1. Verified inventory

The folders contain **889 distinct model entries in GLB format**. The same model entries are also supplied in other formats, so format counts must not be added together as unique assets.

| Format | Count | Notes |
|---|---:|---|
| GLB | 889 | Preferred runtime format; includes the Nature Kit GLB files despite that folder being named `GLTF format` |
| FBX | 889 | Source/interchange alternative |
| OBJ | 889 | Source/interchange alternative, paired with MTL files |
| MTL | 889 | OBJ material sidecars |
| DAE | 329 | Nature Kit additional format |
| STL | 329 | Nature Kit additional format |
| PNG | 2,262 | Textures and preview/overview images; exact role requires filename-level selection |
| HTML | 8 | Pack overview files |
| TXT | 9 | One licence file per pack |
| URL | 27 | Kenney documentation/site shortcuts |

The inventory contains **873 distinct filename stems**. Repeated stems were verified across packs for:

- `building-a` through `building-o`: City Kit Commercial and City Kit Industrial;
- `arrow`: Factory Kit and Watercraft Kit;
- `cone`: Factory Kit and Car Kit.

These are filename collisions, not proof that the meshes are identical. They must be compared by bounds, geometry, materials, and previews before either is excluded.

### Pack counts

| Pack folder | GLB models | FBX | OBJ | PNG | Other verified files |
|---|---:|---:|---:|---:|---|
| `01_Kenney_City_Kit_Commercial` | 41 | 41 | 41 | 50 | `License.txt`, overview HTML, URL shortcuts |
| `02_Kenney_City_Kit_Suburban` | 40 | 40 | 40 | 51 | `License.txt`, overview HTML, URL shortcuts |
| `03_Kenney_City_Kit_Industrial` | 37 | 37 | 37 | 48 | `License.txt`, overview HTML, URL shortcuts |
| `04_Kenney_Nature_Kit` | 329 | 329 | 329 | 1,640 | `License.txt`, DAE 329, STL 329, URL shortcuts |
| `05_Kenney_Factory_Kit` | 143 | 143 | 143 | 150 | `License.txt`, overview HTML, URL shortcuts |
| `06_Kenney_Modular_Buildings` | 108 | 108 | 108 | 117 | `License.txt`, overview HTML, URL shortcuts |
| `07_Kenney_Car_Kit` | 50 | 50 | 50 | 54 | `License.txt`, overview HTML, URL shortcuts |
| `08_Kenney_City_Kit_Roads` | 95 | 95 | 95 | 102 | `License.txt`, overview HTML, URL shortcuts |
| `09_Kenney_Watercraft_Kit` | 46 | 46 | 46 | 50 | `License.txt`, overview HTML, URL shortcuts |

The downloaded licence files identify all nine packs as **Creative Commons Zero (CC0)**. The original licence files must remain with the source folders and be copied into the runtime asset documentation area when selected assets are integrated.

## 2. Pack contents by likely Environment Builder category

These are category observations from the verified filenames and pack structure; no models are marked as selected until geometry, scale, and previews are reviewed.

| Target category | Relevant downloaded sources | Audit observation |
|---|---|---|
| Ground and Roads | City Kit Roads | 95 models; already integrated through the current road manifest. Includes roads, curves, intersections, barriers, signs, lights, poles, wires, bridges, tiles, and roadside components. |
| Buildings | Commercial, Suburban, Industrial, Modular Buildings | Strongest source for building variety. Commercial and Industrial share `building-a`–`building-o` stems, so source-pack identity must be retained in asset IDs. |
| Nature and Vegetation | Nature Kit | 329 models and 1,640 PNGs. This is the largest potential source of trees, plants, rocks, terrain details, and nature props. |
| Street Furniture | Commercial, Suburban, City Kit Roads | Candidate source for signs, lamps, barriers, bins, utility components, and roadside details. |
| Vehicles | Car Kit | 50 models. Suitable for static parked vehicles and scene context; should not be treated as drone simulation entities without a separate vehicle model. |
| Industrial Equipment | Factory Kit, Industrial, City Kit Roads | Factory Kit has 143 models and should be filtered aggressively to avoid importing internal mechanical details that do not improve environment readability. |
| Watercraft | Watercraft Kit | 46 models. Relevant only to environments with water; do not load into every scene category. |
| Obstacles and Restrictions | Factory Kit, Car Kit, Roads, procedural objects | External props can enrich scenes, while no-fly zones, boundaries, and basic geometric obstacles should remain procedural. |
| Drone Operations | Existing procedural pipeline | No downloaded pack should replace spawn points, landing points, mission markers, or restriction volumes. External props can represent pads, service equipment, or operational context only. |

## 3. Existing architecture

### Asset catalogue and loading

The current asset catalogue is defined in [`road-asset-manifest.js`](../../frontend/js/drone-lab/environment/road-asset-manifest.js). It currently contains 95 City Kit Roads entries with:

- stable asset IDs such as `kenney-road-straight`;
- category assignment;
- relative GLB paths;
- nominal dimensions;
- road-specific object types.

[`road-asset-manager.js`](../../frontend/js/drone-lab/environment/road-asset-manager.js) uses `GLTFLoader`, caches the source scene by asset ID, clones the cached scene for each placed instance, and hydrates a placeholder after asynchronous loading. It already provides the basic reusable pattern required for non-road GLB assets.

Current limitations for a general library:

1. It resolves assets only from `ROAD_ASSETS`.
2. It uses a road-specific manager and naming convention.
3. It stores nominal manifest dimensions rather than calculating dimensions from loaded geometry.
4. It has no general preview thumbnail pipeline.
5. It does not yet separate render geometry from collision geometry.
6. A failed load is reported through editor status, but the asset catalogue has no per-card loading/error state.

### Object placement and transforms

[`environment-editor.js`](../../frontend/js/drone-lab/environment/environment-editor.js) handles:

- click-to-select and raycasting through [`object-selection.js`](../../frontend/js/drone-lab/environment/object-selection.js);
- placement mode and ground raycasting;
- translate, rotate, and scale through Three.js `TransformControls`;
- multi-selection and group transforms;
- duplicate, copy, paste, and delete;
- hierarchy rendering;
- asynchronous asset hydration;
- save/load of environment snapshots.

[`object-factory.js`](../../frontend/js/drone-lab/environment/object-factory.js) already branches between asset-backed records and procedural meshes. Existing procedural objects include roads, a deciduous tree, primitive obstacles, spawn points, landing points, walls, buildings, and restriction volumes.

### Data and serialization

[`environment-data.js`](../../frontend/js/drone-lab/environment/environment-data.js) preserves, per object:

- `id`, `name`, and `type`;
- `assetId`, `assetPath`, and `assetCategory` when present;
- position, rotation, scale, and dimensions;
- visibility and custom properties.

Groups preserve object membership and group transforms. [`environment-serializer.js`](../../frontend/js/drone-lab/environment/environment-serializer.js) serializes the environment as JSON. The current format is sufficient for selected external assets if their manifest IDs and paths remain stable.

## 4. Existing procedural objects that must remain

The following should remain procedural and should not be replaced by downloaded models:

- spawn points;
- landing/return points;
- no-fly zones;
- restricted boundaries;
- box, cylinder, and sphere obstacles;
- mission markers and other simulation-only markers;
- existing road and path generators where a procedural fallback is useful.

Downloaded props should supplement these objects, not replace their data or interaction semantics.

## 5. Selection audit status

The audit phase selected 32 GLB assets for the first runtime integration pass. The selected files are source-qualified in the central manifest and are copied under the curated runtime folders. The following selection gates remain applicable to future additions:

1. Prefer one representative per visual role, not every colour or facade variant.
2. Exclude duplicate filename/mesh roles across Commercial, Industrial, Factory, and Modular Buildings unless the silhouette or use is materially different.
3. Prefer GLB files and retain the original source folders.
4. Use the matching PNG only when it is a true preview or required texture; do not copy all pack textures.
5. Measure actual bounds and orientation from each selected GLB.
6. Record triangle count, file size, material count, dimensions, and normalization transforms in the central manifest.
7. Keep asset IDs source-qualified, for example `kenney-city-commercial-building-a` and `kenney-city-industrial-building-a`.

## 6. Required implementation sequence

1. Finish the model-level selection audit and preview comparison.
2. Create a source-qualified central manifest for selected assets.
3. Copy only selected GLB files, required texture dependencies, previews, and licence documentation into a curated runtime folder. Leave all original folders untouched.
4. Generalize the current road manager into a reusable GLB asset manager while preserving the existing environment record fields and road behaviour.
5. Add measured bounds and normalization metadata to manifest entries.
6. Rebuild only the Assets panel to render manifest-backed categories, previews, search, loading, and error states.
7. Validate placement, transforms, hierarchy, deletion, serialization, refresh reload, and existing procedural objects.

## 7. Audit conclusion

The downloaded collection is sufficient for a curated low-poly library. The first pass integrates 32 source-qualified GLB assets with retained previews and licence files. The project does **not** need a new environment format or a second object pipeline. The smallest safe implementation is to generalize the existing GLTFLoader/cache/clone path, introduce a source-qualified manifest, and make the Assets panel consume that manifest while leaving the editor, serializer, procedural objects, and original source packs intact.

