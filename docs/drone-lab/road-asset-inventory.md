# Kenney City Kit (Roads) asset inventory

## Verification status

The official archive was downloaded and extracted without modifying its contents. The archive remains intact at the path below. Counts and filenames in this document were inspected from the extracted files.

## Official source and licence

- Source page: [Kenney City Kit (Roads)](https://kenney.nl/assets/city-kit-roads)
- Licence shown on the official page and in `License.txt`: [Creative Commons CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).
- Official page facts verified: 90 assets; 3D City pack; latest listed update 2.2; tags road, city, town.
- Included licence text: personal, educational, and commercial use is allowed. Attribution is not required, but crediting Kenney or `www.kenney.nl` is requested as support/appreciation.

## Archive and extraction

| Item | Expected location | Status |
| --- | --- | --- |
| Original archive | `frontend/assets/drone-lab/environment/source-packs/kenney-roads/kenney-city-kit-roads.zip` | 2,852,289 bytes; SHA-256 `374A4552115CBD11B4EC5C930EE31A533562DC78A09AF249A655D03F7EA3B959` |
| Extracted source folder | `frontend/assets/drone-lab/environment/source-packs/kenney-roads/city-kit-roads-original/` | 487 files |

## File-format inventory

| Format/file type | Count | Verified location or notes |
| --- | ---: | --- |
| GLB | 95 | `Models/GLB format/`; models contain embedded image/material references |
| FBX | 95 | `Models/FBX format/`; matching basenames to the GLB set |
| OBJ | 95 | `Models/OBJ format/`; matching `.mtl` files and texture folder |
| MTL | 95 | `Models/OBJ format/`; matching OBJ material files |
| PNG | 102 | Three format-specific `Textures/colormap.png` files, `Models/Textures/variation-a.png`, previews, and pack previews |
| HTML/TXT/URL | 5 | `Overview.html`, `License.txt`, and three documentation/website shortcut files |

The model set therefore provides GLB, FBX, and OBJ representations. No additional runtime dependency was found in the archive. GLB is the most direct future Three.js integration candidate because it avoids separate OBJ/MTL/texture path resolution.

### Complete model basename list

The following are the 95 verified model basenames. For each basename `<name>`, the exact original files are `Models/GLB format/<name>.glb`, `Models/FBX format/<name>.fbx`, and `Models/OBJ format/<name>.obj`.

```text
bridge-pillar-wide
bridge-pillar
construction-barrier
construction-cone
construction-fence
construction-light
dumpster
electricity-pole-single
electricity-pole-wide
electricity-pole
electricity-side-single
electricity-side-wide
electricity-side
electricity-wires-wide
electricity-wires
light-curved-cross
light-curved-double
light-curved
light-square-cross
light-square-double
light-square
road-bend-barrier
road-bend-sidewalk
road-bend-square-barrier
road-bend-square
road-bend
road-bridge
road-crossing
road-crossroad-barrier
road-crossroad-line
road-crossroad-path
road-crossroad
road-curve-barrier
road-curve-intersection-barrier
road-curve-intersection
road-curve-pavement
road-curve
road-driveway-double-barrier
road-driveway-double
road-driveway-single-barrier
road-driveway-single
road-end-barrier
road-end-round-barrier
road-end-round
road-end
road-intersection-barrier
road-intersection-line
road-intersection-path
road-intersection
road-roundabout-barrier
road-roundabout
road-side-barrier
road-side-entry-barrier
road-side-entry
road-side-exit-barrier
road-side-exit
road-side
road-sign-empty-hanging
road-sign-empty
road-sign-object-stop
road-sign-object-street
road-sign-object-warning
road-sign-stop
road-sign-street
road-sign-warning
road-slant-barrier
road-slant-curve-barrier
road-slant-curve
road-slant-flat-curve
road-slant-flat-high
road-slant-flat
road-slant-high-barrier
road-slant-high
road-slant
road-split-barrier
road-split
road-square-barrier
road-square
road-straight-barrier-end
road-straight-barrier-half
road-straight-barrier
road-straight-half
road-straight
sign-highway-detailed
sign-highway-wide
sign-highway
tile-high
tile-low
tile-slant
tile-slantHigh
traffic-light-hanging
traffic-light-object-hanging
traffic-light-object-horizontal
traffic-light-object-vertical
traffic-light
```

## Asset inventory

Every model basename below has three original files with the same basename: `Models/GLB format/<name>.glb`, `Models/FBX format/<name>.fbx`, and `Models/OBJ format/<name>.obj`. The OBJ variant has a matching `Models/OBJ format/<name>.mtl`; the GLB and FBX variants use their format-specific `Textures/colormap.png`.

| Asset name | Original filename and relative path | Format | Category | Texture/material information | Observations or limitations |
| --- | --- | --- | --- | --- | --- |
| `road-straight`, `road-straight-half`, `road-straight-barrier`, `road-straight-barrier-half`, `road-straight-barrier-end` | `Models/{GLB,FBX,OBJ} format/road-*.{glb,fbx,obj}` | GLB/FBX/OBJ | Straight roads and barriers | GLB material `colormap`; OBJ uses `colormap.png` through MTL | Reusable straight segments and barrier variants |
| `road-curve`, `road-curve-pavement`, `road-curve-intersection`, `road-curve-intersection-barrier` | `Models/{GLB,FBX,OBJ} format/road-*.{glb,fbx,obj}` | GLB/FBX/OBJ | Curves and curved intersections | Same verified colormap setup | Useful for turning layouts; exact left/right semantic is not encoded in the filename |
| `road-bend`, `road-bend-square`, `road-bend-barrier`, `road-bend-square-barrier`, `road-bend-sidewalk` | `Models/{GLB,FBX,OBJ} format/road-bend*.{glb,fbx,obj}` | GLB/FBX/OBJ | Bends and sidewalks | Same verified colormap setup | Includes a specifically named sidewalk variant |
| `road-crossroad`, `road-crossroad-line`, `road-crossroad-path`, `road-crossroad-barrier` | `Models/{GLB,FBX,OBJ} format/road-crossroad*.{glb,fbx,obj}` | GLB/FBX/OBJ | Crossroads and markings/path/barrier variants | Same verified colormap setup | Direct candidate for four-way junction layouts |
| `road-intersection`, `road-intersection-line`, `road-intersection-path`, `road-intersection-barrier` | `Models/{GLB,FBX,OBJ} format/road-intersection*.{glb,fbx,obj}` | GLB/FBX/OBJ | Intersections and markings/path/barrier variants | Same verified colormap setup | Direct candidate for connecting road branches |
| `road-roundabout`, `road-roundabout-barrier` | `Models/{GLB,FBX,OBJ} format/road-roundabout*.{glb,fbx,obj}` | GLB/FBX/OBJ | Roundabout | Same verified colormap setup | Useful reusable navigation landmark |
| `road-split`, `road-split-barrier` | `Models/{GLB,FBX,OBJ} format/road-split*.{glb,fbx,obj}` | GLB/FBX/OBJ | Split/junction | Same verified colormap setup | Branching layout candidate |
| `road-side`, `road-side-entry`, `road-side-exit`, and barrier variants | `Models/{GLB,FBX,OBJ} format/road-side*.{glb,fbx,obj}` | GLB/FBX/OBJ | Side entries/exits | Same verified colormap setup | Useful for driveways and side connections |
| `road-driveway-single`, `road-driveway-single-barrier`, `road-driveway-double`, `road-driveway-double-barrier` | `Models/{GLB,FBX,OBJ} format/road-driveway*.{glb,fbx,obj}` | GLB/FBX/OBJ | Driveways/building connections | Same verified colormap setup | Relevant to connecting roads to buildings |
| `road-end`, `road-end-round`, and barrier variants | `Models/{GLB,FBX,OBJ} format/road-end*.{glb,fbx,obj}` | GLB/FBX/OBJ | End caps | Same verified colormap setup | Useful for bounded layouts |
| `road-crossing` | `Models/{GLB,FBX,OBJ} format/road-crossing.{glb,fbx,obj}` | GLB/FBX/OBJ | Crossing/marking | Same verified colormap setup | Candidate for pedestrian/drone crossing visual cues |
| `road-bridge` | `Models/{GLB,FBX,OBJ} format/road-bridge.{glb,fbx,obj}` | GLB/FBX/OBJ | Bridge road | Same verified colormap setup | Height/clearance should be validated before navigation use |
| `road-slant*` family | `Models/{GLB,FBX,OBJ} format/road-slant*.{glb,fbx,obj}` | GLB/FBX/OBJ | Sloped/slanted pieces | Same verified colormap setup | Includes curve, flat, high, and barrier variants; exact grades require further measurement |
| `road-sign-*`, `sign-highway*` | `Models/{GLB,FBX,OBJ} format/road-sign-*.{glb,fbx,obj}` and `sign-highway*.{glb,fbx,obj}` | GLB/FBX/OBJ | Signs and road markings | Same verified colormap setup | Operational/visual dressing; collision suitability is not verified |
| `traffic-light*` | `Models/{GLB,FBX,OBJ} format/traffic-light*.{glb,fbx,obj}` | GLB/FBX/OBJ | Traffic lights | Same verified colormap setup | Useful intersection dressing; animated behavior is not present/verified |
| `tile-low`, `tile-high`, `tile-slant`, `tile-slantHigh` | `Models/{GLB,FBX,OBJ} format/tile-*.{glb,fbx,obj}` | GLB/FBX/OBJ | Tiles/terrain pieces | Same verified colormap setup | Candidate for modular ground composition |
| `bridge-pillar*`, `construction-*`, `dumpster`, `electricity-*`, `light-*` | `Models/{GLB,FBX,OBJ} format/<name>.{glb,fbx,obj}` | GLB/FBX/OBJ | Supporting environment/street furniture | Same verified colormap setup | Useful dressing and obstacle context; not road surface pieces |

### Verified model dimensions and pivots

Dimensions below are raw GLB POSITION accessor extents in model units, measured without modifying the files. The inspected samples have node translation `[0, 0, 0]` and scale `[1, 1, 1]`, so their pivot/origin is at the model node origin. The full pack has not been dimension-audited model-by-model.

| Asset | GLB path | Extents (X, Y, Z) | Pivot observation |
| --- | --- | --- | --- |
| `road-straight` | `Models/GLB format/road-straight.glb` | `1 × 0.02 × 1` | Node translation 0; scale 1 |
| `road-curve` | `Models/GLB format/road-curve.glb` | `2 × 0.02 × 2` | Node translation 0; scale 1 |
| `road-crossroad` | `Models/GLB format/road-crossroad.glb` | `1 × 0.02 × 1` | Node translation 0; scale 1 |
| `road-intersection` | `Models/GLB format/road-intersection.glb` | `1 × 0.02 × 1` | Node translation 0; scale 1 |
| `road-bend-sidewalk` | `Models/GLB format/road-bend-sidewalk.glb` | `1 × 0.02 × 1` | Node translation 0; scale 1 |
| `road-crossing` | `Models/GLB format/road-crossing.glb` | `1 × 0.02 × 1` | Node translation 0; scale 1 |
| `road-roundabout` | `Models/GLB format/road-roundabout.glb` | `3 × 0.02 × 3` | Node translation 0; scale 1 |

### Texture/material details

- `Models/GLB format/road-straight.glb` and `road-curve.glb` each contain one material named `colormap`, one texture, and one embedded image.
- OBJ material sample `Models/OBJ format/road-straight.mtl` defines `colormap` and references `Textures/colormap.png`.
- The extracted pack contains 102 PNG files: format-specific colormaps, one model variation texture, per-model previews, and pack previews. Exact visual material behavior should be checked in the future loader.
- No external package or runtime dependency is declared by the archive. OBJ requires its matching MTL and texture path to remain resolvable; GLB is self-contained for the sampled files.

## Recommended inspection after download

Prioritize `road-straight`, `road-curve`, `road-crossroad`, `road-intersection`, `road-roundabout`, `road-split`, `road-driveway-*`, `road-bend-sidewalk`, `road-crossing`, and `road-end*` for reusable layouts and building connections. Use `road-sign-*` and `traffic-light*` as visual/operational dressing after collision and scale policy is established. Before integration, audit all tile dimensions, up-axis, forward direction, origins, collision needs, and whether the 1-unit samples map to the Environment Builder's meter convention. Do not modify the source models.

## Preservation notes

The original archive and extracted source files are preserved. No application code, Object Library UI, camera, renderer, scene logic, Warehouse Lab files, or Three.js integration were changed for this task.
