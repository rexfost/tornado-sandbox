import * as THREE from "three";
import { WORLD } from "./config.js";
import { createBody } from "./physics.js";

export const KINDS = {
  crate: { mass: 1.1, half: [0.55, 0.55, 0.55], colors: [0xa9773f, 0x8c6234, 0xb98a4e] },
  block: { mass: 2.6, half: [0.8, 0.8, 0.8], colors: [0xc2b8a3, 0xa89c86, 0xd0c7b4] },
  plank: { mass: 0.45, half: [1.3, 0.1, 0.28], colors: [0x9c6b3c, 0x855a30, 0xb07f4a] },
  sheet: { mass: 0.7, half: [0.9, 0.06, 0.65], colors: [0x9aa4ad, 0x7d8891, 0xb7bfc5] },
  barrel: { mass: 1.3, half: [0.38, 0.55, 0.38], colors: [0x3d7ea6, 0xa84a3a, 0x5c8f4f, 0xd9a13b] },
  pole: { mass: 0.9, half: [0.1, 1.6, 0.1], colors: [0x6e6e6e, 0x8a6a45] },
  tire: { mass: 0.8, half: [0.6, 0.2, 0.6], colors: [0x1f1f1f, 0x2a2a2a] },
};

const KIND_NAMES = Object.keys(KINDS);

function pick(arr) {
  return arr[(Math.random() * arr.length) | 0];
}

export class DebrisSystem {
  constructor(scene, physics) {
    this.physics = physics;
    this.capacity = WORLD.maxBodies;
    this.mesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshLambertMaterial(),
      this.capacity
    );
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
    this._m = new THREE.Matrix4();
    this._s = new THREE.Vector3();
    this._c = new THREE.Color();
  }

  reset() {
    this.mesh.count = 0;
    this.physics.clear();
  }

  spawn(kindName, pos) {
    if (this.physics.bodies.length >= this.capacity) return null;
    const kind = KINDS[kindName];
    const body = createBody({
      pos,
      half: kind.half,
      mass: kind.mass,
      color: pick(kind.colors),
      kind: kindName,
    });
    body.pos.y = Math.max(body.pos.y, kind.half[1]);
    const index = this.physics.add(body).id;
    this.setColor(index, body.color);
    return body;
  }

  setColor(index, color) {
    this._c.setHex(color);
    this.mesh.setColorAt(index, this._c);
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  scatter(count, cx = 0, cz = 0, spread = 40) {
    for (let i = 0; i < count; i++) {
      const kindName = pick(KIND_NAMES);
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * spread;
      this.spawn(kindName, new THREE.Vector3(cx + Math.cos(a) * r, 1.2 + Math.random() * 2.5, cz + Math.sin(a) * r));
    }
  }

  clearLoose() {
    const bodies = this.physics.bodies;
    let write = 0;
    for (let i = 0; i < bodies.length; i++) {
      if (bodies[i].held) bodies[write++] = bodies[i];
    }
    bodies.length = write;
    for (let i = 0; i < write; i++) {
      const b = bodies[i];
      b.id = i;
      this._c.setHex(b.color);
      this.mesh.setColorAt(i, this._c);
    }
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  spawnClump(point, count = 5) {
    const names = ["crate", "plank", "sheet", "barrel", "tire", "block"];
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * 1.4;
      const kindName = pick(names);
      const lift = 2.4 + KINDS[kindName].half[1] + Math.random() * 1.2;
      this.spawn(
        kindName,
        new THREE.Vector3(point.x + Math.cos(a) * r, lift, point.z + Math.sin(a) * r)
      );
    }
  }

  sync() {
    const bodies = this.physics.bodies;
    const n = Math.min(bodies.length, this.capacity);
    this.mesh.count = n;
    for (let i = 0; i < n; i++) {
      const b = bodies[i];
      this._s.set(b.half.x * 2, b.half.y * 2, b.half.z * 2);
      this._m.compose(b.pos, b.quat, this._s);
      this.mesh.setMatrixAt(i, this._m);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
