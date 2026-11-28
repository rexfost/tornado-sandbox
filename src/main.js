import * as THREE from "three";
import { createWorld } from "./world.js";
import { createCameraRig } from "./camera.js";

const canvas = document.getElementById("scene");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
createWorld(scene);

const rig = createCameraRig(canvas);

addEventListener("resize", () => {
  rig.resize();
  renderer.setSize(innerWidth, innerHeight);
});

function frame() {
  rig.update();
  renderer.render(scene, rig.camera);
  requestAnimationFrame(frame);
}
frame();
