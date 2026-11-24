import * as THREE from "three";

const canvas = document.getElementById("scene");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9db4c8);

const camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.1, 1200);
camera.position.set(36, 30, 44);
camera.lookAt(0, 4, 0);

const sun = new THREE.DirectionalLight(0xfff2d8, 1.9);
sun.position.set(40, 70, 25);
scene.add(sun, new THREE.AmbientLight(0xaebdcc, 0.9));

const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(400, 400),
  new THREE.MeshLambertMaterial({ color: 0x5f7a4a })
);
ground.rotation.x = -Math.PI / 2;
scene.add(ground);

addEventListener("resize", () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

function frame() {
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
frame();
