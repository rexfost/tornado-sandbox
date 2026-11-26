import * as THREE from "three";
import { WORLD } from "./config.js";

export function createWorld(scene) {
  scene.background = new THREE.Color(0x9db4c8);
  scene.fog = new THREE.Fog(0x9db4c8, 90, 320);

  const hemi = new THREE.HemisphereLight(0xd6e3ee, 0x4b4636, 1.1);
  const sun = new THREE.DirectionalLight(0xfff2d8, 1.9);
  sun.position.set(40, 70, 25);
  scene.add(hemi, sun);

  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(WORLD.size, WORLD.size),
    new THREE.MeshLambertMaterial({ color: 0x5f7a4a })
  );
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);

  const grid = new THREE.GridHelper(WORLD.size, 80, 0x3d4a33, 0x4c6440);
  grid.position.y = 0.02;
  grid.material.transparent = true;
  grid.material.opacity = 0.35;
  scene.add(grid);

  return { ground, grid };
}
