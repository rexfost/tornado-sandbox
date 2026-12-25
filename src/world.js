import * as THREE from "three";
import { WORLD } from "./config.js";

const HORIZON = 0x8a95a2;
const ZENITH = 0x1f2835;

export function createWorld(scene) {
  scene.background = new THREE.Color(HORIZON);
  scene.fog = new THREE.Fog(HORIZON, 120, 360);

  const hemi = new THREE.HemisphereLight(0xbfcddb, 0x3f4237, 1.15);
  const sun = new THREE.DirectionalLight(0xfff0d8, 1.5);
  sun.position.set(40, 70, 25);
  scene.add(hemi, sun);

  // Storm sky dome: dark overhead fading into haze at the horizon.
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(900, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uZenith: { value: new THREE.Color(ZENITH) },
        uHorizon: { value: new THREE.Color(HORIZON) },
      },
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uZenith;
        uniform vec3 uHorizon;
        varying vec3 vDir;
        void main() {
          float t = smoothstep(-0.02, 0.62, vDir.y);
          vec3 col = mix(uHorizon, uZenith, pow(t, 0.75));
          gl_FragColor = vec4(col, 1.0);
          #include <colorspace_fragment>
        }
      `,
    })
  );
  sky.frustumCulled = false;
  sky.renderOrder = -10;
  scene.add(sky);

  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(WORLD.size, WORLD.size),
    new THREE.MeshLambertMaterial({ color: 0x5a7447 })
  );
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);

  const grid = new THREE.GridHelper(WORLD.size, 80, 0x3a4632, 0x48603d);
  grid.position.y = 0.02;
  grid.material.transparent = true;
  grid.material.opacity = 0.32;
  scene.add(grid);

  return { ground, grid, sky };
}
