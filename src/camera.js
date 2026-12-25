import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

export function createCameraRig(canvas) {
  const camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.1, 1200);
  camera.position.set(80, 24, 98);

  const controls = new OrbitControls(camera, canvas);
  controls.target.set(0, 18, 0);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.minDistance = 8;
  controls.maxDistance = 260;
  controls.maxPolarAngle = Math.PI * 0.495;
  controls.mouseButtons = {
    LEFT: THREE.MOUSE.ROTATE,
    MIDDLE: THREE.MOUSE.DOLLY,
    RIGHT: THREE.MOUSE.PAN,
  };

  const follow = { enabled: true };

  function resize() {
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
  }

  // When follow is enabled the orbit target (and camera) drift with the tornado.
  function update(dt = 0, target) {
    if (follow.enabled && target) {
      const k = 1 - Math.exp(-dt * 2.5);
      const dx = (target.x - controls.target.x) * k;
      const dz = (target.z - controls.target.z) * k;
      const dy = (16 - controls.target.y) * k * 0.2;
      controls.target.x += dx;
      controls.target.y += dy;
      controls.target.z += dz;
      camera.position.x += dx;
      camera.position.y += dy;
      camera.position.z += dz;
    }
    controls.update();
  }

  return { camera, controls, follow, resize, update };
}
