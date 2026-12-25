# Tornado Sandbox

A browser-based 3D sandbox for playing with a tornado: real-time rigid-body physics, debris that gets sucked up and flung around, and voxel houses that break apart when the wind gets strong enough.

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
- **Physics** — fixed 60 Hz substeps. Bodies feel drag toward the local wind velocity, gravity, tumbling torque, ground contact against their true rotated support height, friction and sleep. Debris collides through a spatial hash with sphere-sphere impulses.
- **Destruction** — every structure block is anchored with a wind-resistance threshold. When local wind beats it, the block releases into the simulation. Fast debris impacts can knock blocks loose too.
- **Rendering** — all rigid bodies share one `InstancedMesh`. The funnel is three concentric shader shells that swirl faster near the ground, with seamless procedural streak noise, edge softening and a dusty base flare. Above it a storm-wide procedural cloud deck covers the map, slowly rotating around the tornado and dipping into a darker wall cloud where the funnel meets it.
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
  physics.js        bodies, solver, ground contact, collisions
  debris.js         instanced debris rendering and spawners
  structures.js     voxel houses and anchored blocks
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
