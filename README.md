# Tornado Sandbox

A browser-based 3D sandbox for playing with a tornado: real-time rigid-body physics, debris that gets sucked up and flung around, and detailed houses that come apart piece by piece when the wind gets strong enough.

Built with [Three.js](https://threejs.org/) (vendored under `vendor/`, so it runs offline). The web version has no build step — just ES modules.

## Running

ES modules need a local server:

```bash
npx serve .
# or
python -m http.server 8080
```

Then open http://localhost:8080.

## Windows desktop app (.exe)

```bash
npm install
npm start        # run in an Electron window
npm run build    # package -> dist/TornadoSandbox-win32-x64/TornadoSandbox.exe
```

The packaged app bundles its own tiny static server and Electron runtime; no local server or internet needed. Press `F11` to toggle fullscreen.

## Controls

| Input | Action |
| --- | --- |
| Left-drag | Orbit camera |
| Right-drag | Pan camera |
| Wheel | Zoom |
| Click ground | Drop a clump of debris there |
| Space | Pause / resume |

The panel on the right has everything else.

## Tornado tuning

| Slider | Range | What it does |
| --- | --- | --- |
| Radius | 2 – 30 m | Core radius at the ground. The funnel widens with altitude. |
| Wind speed | 5 – 95 m/s | Tangential wind at the core edge; drives the drag, lift and HUD rating. |
| Strength | 0.2 – 2.5× | Multiplier on the whole wind field. |
| Height | 20 – 90 m | Funnel height; the cloud cap sits on top. |
| Move speed | 0 – 16 m/s | How fast the tornado travels. |
| Turbulence | 0 – 2 | Gust pulsing and local chaotic wind components. |

**Presets:** EF0 through EF5 on the Vortex section quickly dial in a storm rating.

**World actions:** drop debris around the tornado, build a random house nearby, clear loose debris, reset the neighborhood, and toggle camera follow, auto-wander and wind audio.

## How it works

- **Wind field** — a Rankine-style vortex: solid-body rotation inside the core, decay outside, inward suction near the edge, an updraft that peaks in the middle of the funnel, and altitude widening.
- **Physics** — a custom rigid-body solver on fixed 60 Hz substeps. Every body is an oriented box with its full inertia tensor and realistic mass. Wind is applied as pressure drag at all 8 corners, so flat sheets and slim planks naturally catch the air, spin, and weathervane into the flow. Gravity is 9.81 m/s². Contacts against the ground and between boxes use sequential impulses with Coulomb friction and restitution, found with a 15-axis separating-axis test over a spatial-hash broadphase. Resting pieces get rolling resistance and fall asleep once they settle.
- **Houses** — each house is assembled from about 290 separate pieces on a concrete foundation. Exterior walls are built from four rows of small clapboard or brick panels, split around the door and window openings so damage opens up in small holes instead of whole walls vanishing. There are 2×2 glazed windows with sills, a front door with casing and knob, corner boards, panelled gable walls with attic vents, shingled roof panels with a ridge cap, and six exterior styles from clapboard to painted brick. Inside, timber floorboards run wall to wall, plaster partition walls with doorways divide the plan into a living room, bedroom and kitchen/diner, and the rooms are furnished with a sofa, rug and coffee table, TV and bookshelf, bed, nightstand, lamp and dresser, kitchen cabinets, a fridge, and a dining table with chairs. A brick chimney and covered porch are optional per style.
- **Destruction** — every anchored piece has a wind-resistance rating, and the tiers escalate gradually: an EF0 pass leaves a house untouched, EF1 only rattles a few window panes, sills and trim loose, EF2 tears off roofs, porches, doors and glazing plus patches of wall and gable panels near the core, and EF3 and above strip the house down to its foundation and furniture. When local wind beats a piece's rating it releases into the simulation. Fast, heavy debris can knock anchored pieces loose on impact, but the hit has to carry enough momentum for the target's rating, so light debris can't snowball a house into collapse.
- **Rendering** — all rigid bodies share one `InstancedMesh` with a patched Phong material: per-instance pattern IDs draw procedural clapboard siding (outside) with plaster on the room side, staggered roof shingles, sash-framed sky-tinted glazing, running-bond brick with mortar, painted plaster, timber floorboards, woven rugs and soft fabric in the shader. The funnel is three concentric shader shells that swirl faster near the ground, with seamless procedural streak noise, edge softening and a dusty base flare. Above it a storm-wide procedural cloud deck covers the map, slowly rotating around the tornado and dipping into a darker wall cloud where the funnel meets it.
- **Audio** — looping filtered noise whose gain and filter frequency react to wind speed and camera distance.

## Project layout

```
index.html          page shell, import map, HUD and panel markup
styles.css          glass panel + HUD styling
package.json        electron dev scripts + packaging config
desktop/main.cjs    electron main process + local static server
scripts/            icon generator and @electron/packager build script
vendor/             vendored three.js r160 and OrbitControls
src/
  main.js           bootstrap, world reset, input and render loop
  config.js         world bounds, default tuning, slider limits, presets, EF rating
  world.js          ground, grid, storm sky dome, fog and lights
  camera.js         orbit camera rig with follow mode
  tornado.js        vortex wind model, wander steering and gusts
  physics.js        rigid-body solver, corner-level aerodynamics, OBB contacts
  debris.js         instanced rendering, procedural surface patterns, spawners
  structures.js     piece-by-piece houses, styles and anchored parts
  particles.js      shader funnel shells and storm-wide cloud deck
  audio.js          procedural wind sound
  ui.js             panel, sliders, toggles, presets and HUD stats
```

## Ideas / roadmap

- Trees, cars and fences as extra destructible props
- Waypoint steering (send the tornado somewhere specific)
- Wind-field visualisation overlay
- Rain, lightning and a proper storm sky
- Debris fire trails and dust clouds
- Save / load storm setups
