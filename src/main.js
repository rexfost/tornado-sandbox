import * as THREE from "three";
import { createWorld } from "./world.js";
import { createCameraRig } from "./camera.js";
import { Tornado } from "./tornado.js";
import { PhysicsWorld } from "./physics.js";
import { DebrisSystem } from "./debris.js";
import { Funnel } from "./particles.js";
import { buildHouse, buildNeighborhood } from "./structures.js";
import { createUI } from "./ui.js";
import { WindAudio } from "./audio.js";
import { DEFAULT_TUNING, PRESETS, efRating } from "./config.js";

const canvas = document.getElementById("scene");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
createWorld(scene);

const rig = createCameraRig(canvas);
const tuning = { ...DEFAULT_TUNING };
const tornado = new Tornado(tuning);
const physics = new PhysicsWorld(tornado);
const debris = new DebrisSystem(scene, physics);
const funnel = new Funnel(scene);
const audio = new WindAudio();
const state = { paused: false };

function resetWorld() {
  debris.reset();
  tornado.x = 0;
  tornado.z = 0;
  tornado.heading = Math.random() * Math.PI * 2;
  buildNeighborhood(physics, debris);
  debris.scatter(90, 0, 0, 46);
}
resetWorld();

function buildRandomHouse() {
  const a = Math.random() * Math.PI * 2;
  const r = 16 + Math.random() * 22;
  buildHouse(
    physics,
    debris,
    tornado.x + Math.cos(a) * r,
    tornado.z + Math.sin(a) * r,
    Math.random() * Math.PI
  );
}

const ui = createUI({
  tuning,
  actions: {
    onSpawnDebris: () => debris.scatter(30, tornado.x, tornado.z, 20),
    onSpawnHouse: () => buildRandomHouse(),
    onClearDebris: () => debris.clearLoose(),
    onReset: () => resetWorld(),
    onToggleFollow: (v) => {
      rig.follow.enabled = v;
    },
    onToggleWander: (v) => {
      tornado.wander = v;
    },
    onPreset: (name) => applyPreset(name),
    onTogglePause: (v) => setPaused(v),
    onToggleSound: (v) => audio.setEnabled(v),
  },
});

function applyPreset(name) {
  const preset = PRESETS[name];
  if (!preset) return;
  for (const key in tuning) {
    if (key in preset) tuning[key] = preset[key];
  }
  ui.refresh();
  ui.setActivePreset(name);
}

function setPaused(paused) {
  state.paused = paused;
  ui.setPaused(paused);
}

addEventListener("keydown", (e) => {
  if (e.code !== "Space") return;
  const tag = e.target && e.target.tagName;
  if (tag === "INPUT" || tag === "BUTTON") return;
  e.preventDefault();
  setPaused(!state.paused);
});

// Click the ground to drop a clump of debris.
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const hit = new THREE.Vector3();
let downPos = null;

canvas.addEventListener("pointerdown", (e) => {
  if (e.button === 0) downPos = { x: e.clientX, y: e.clientY };
});

canvas.addEventListener("pointerup", (e) => {
  if (!downPos || e.button !== 0) return;
  const moved = Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y);
  downPos = null;
  if (moved > 5) return;
  pointer.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  raycaster.setFromCamera(pointer, rig.camera);
  if (raycaster.ray.intersectPlane(groundPlane, hit)) debris.spawnClump(hit);
});

addEventListener("resize", () => {
  rig.resize();
  renderer.setSize(innerWidth, innerHeight);
});

let last = performance.now();
let statsTimer = 0;
let statsFrames = 0;

function frame(now) {
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;

  if (!state.paused) {
    tornado.update(dt);
    physics.step(dt);
    funnel.update(dt, tornado);
  }
  debris.sync();
  rig.update(dt, tornado);
  audio.update(tornado, rig.camera, state.paused);
  renderer.render(scene, rig.camera);

  statsTimer += dt;
  statsFrames++;
  if (statsTimer >= 0.25) {
    ui.setStats({
      wind: tuning.wind,
      destroyed: physics.stats.released,
      debris: physics.bodies.length,
      fps: Math.round(statsFrames / statsTimer),
      rating: efRating(tuning.wind),
    });
    statsTimer = 0;
    statsFrames = 0;
  }

  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
