import * as THREE from "three";
import { createWorld } from "./world.js";
import { createCameraRig } from "./camera.js";
import { Tornado } from "./tornado.js";
import { PhysicsWorld } from "./physics.js";
import { DebrisSystem } from "./debris.js";
import { DEFAULT_TUNING } from "./config.js";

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

debris.scatter(90, 0, 0, 46);

addEventListener("resize", () => {
  rig.resize();
  renderer.setSize(innerWidth, innerHeight);
});

let last = performance.now();
function frame(now) {
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;

  tornado.update(dt);
  physics.step(dt);
  debris.sync();
  rig.update();
  renderer.render(scene, rig.camera);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
