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
- **Houses** — each house is built from around 90 separate pieces on a concrete foundation: framed wall bays with siding, windows with glass, mullions and sills, doors with casings, corner boards and trim, stepped gable walls with attic vents, shingled roof panels with a ridge cap, and optionally a brick chimney and a covered porch. Six exterior styles range from clapboard siding to painted brick.
- **Destruction** — every anchored piece has a wind-resistance rating. Glass and thin trim let go first, then shingles and doors, then walls and gables; foundations and stoops stay put. When local wind beats a piece's rating it releases into the simulation. Fast debris strikes can knock other pieces loose on impact, while heavy anchored parts shrug off light hits.
- **Rendering** — all rigid bodies share one `InstancedMesh` with a patched Phong material: per-instance pattern IDs draw procedural clapboard siding, staggered roof shingles, reflective sky-tinted glass, running-bond brick with mortar, and timber planks in the shader. The funnel is three concentric shader shells that swirl faster near the ground, with seamless procedural streak noise, edge softening and a dusty base flare. Above it a storm-wide procedural cloud deck covers the map, slowly rotating around the tornado and dipping into a darker wall cloud where the funnel meets it.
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
