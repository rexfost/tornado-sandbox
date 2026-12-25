import * as THREE from "three";
import { WORLD } from "./config.js";
import { createBody } from "./physics.js";

// Material patterns understood by the instanced box shader.
export const PATTERN = {
  PLAIN: 0,
  SIDING: 1,
  SHINGLE: 2,
  GLASS: 3,
  BRICK: 4,
  WOOD: 5,
};

export const KINDS = {
  crate: { mass: 38, half: [0.55, 0.55, 0.55], colors: [0xa9773f, 0x8c6234, 0xb98a4e], pattern: PATTERN.WOOD },
  block: { mass: 70, half: [0.4, 0.2, 0.2], colors: [0xc2b8a3, 0xa89c86, 0xd0c7b4], pattern: PATTERN.PLAIN },
  plank: { mass: 11, half: [1.3, 0.05, 0.14], colors: [0x9c6b3c, 0x855a30, 0xb07f4a], pattern: PATTERN.WOOD },
  sheet: { mass: 16, half: [0.9, 0.04, 0.65], colors: [0x9aa4ad, 0x7d8891, 0xb7bfc5], pattern: PATTERN.PLAIN },
  barrel: { mass: 22, half: [0.32, 0.46, 0.32], colors: [0x3d7ea6, 0xa84a3a, 0x5c8f4f, 0xd9a13b], pattern: PATTERN.PLAIN },
  pole: { mass: 22, half: [0.08, 1.6, 0.08], colors: [0x6e6e6e, 0x8a6a45], pattern: PATTERN.WOOD },
  tire: { mass: 10, half: [0.42, 0.16, 0.42], colors: [0x1f1f1f, 0x2a2a2a], pattern: PATTERN.PLAIN },
};

const KIND_NAMES = Object.keys(KINDS);

function pick(arr) {
  return arr[(Math.random() * arr.length) | 0];
}

// Procedural surface patterns evaluated in the shader from the box's local
// dimensions in metres, so boards, shingles and bricks keep a consistent
// real-world scale whatever size the piece is.
const PATTERN_GLSL = /* glsl */ `
varying float vPattern;
varying vec3 vLocalM;
varying vec3 vLocalN;

float pHash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

void applyPattern(inout vec4 diffuseColor) {
  int p = int(vPattern + 0.5);

  if (p == 1) {
    // Clapboard siding: overlapping horizontal boards on the vertical faces.
    float vert = 1.0 - step(0.5, abs(vLocalN.y));
    float y = vLocalM.y / 0.24;
    float f = fract(y);
    float board = pHash(vec2(floor(y), 3.0));
    float shade = 1.0 - 0.27 * (1.0 - smoothstep(0.0, 0.20, f));
    shade *= 0.95 + 0.10 * board;
    diffuseColor.rgb *= mix(1.0, shade, vert);
  } else if (p == 2) {
    // Asphalt shingles: staggered tabs running down the roof slope (local z).
    float row = (vLocalM.z + 2.0) / 0.30;
    float r = floor(row);
    float fy = fract(row);
    float tx = (vLocalM.x + mod(r, 2.0) * 0.135) / 0.27;
    float fx = fract(tx);
    float tab = pHash(vec2(floor(tx), r));
    float shade = (0.82 + 0.18 * smoothstep(0.0, 0.15, fy));
    shade *= 0.90 + 0.20 * tab;
    shade *= mix(0.70, 1.0, smoothstep(0.0, 0.10, fx) * smoothstep(0.0, 0.10, 1.0 - fx));
    diffuseColor.rgb *= shade;
  } else if (p == 3) {
    // Glazing: pale sky reflection brightening toward the top plus highlights.
    float g = clamp(vLocalM.y * 0.8 + 0.5, 0.0, 1.0);
    vec3 low = vec3(0.07, 0.13, 0.19);
    vec3 high = vec3(0.36, 0.52, 0.66);
    float band = sin((vLocalM.x * 0.9 + vLocalM.y * 1.3) * 4.0);
    float streak = smoothstep(0.84, 0.98, band) * 0.22;
    streak += smoothstep(0.55, 0.75, sin((vLocalM.x * 0.7 + vLocalM.y * 1.0) * 2.2 + 1.7) * 0.5 + 0.5) * 0.05;
    diffuseColor.rgb = mix(low, high, g) + vec3(0.72, 0.84, 0.94) * streak;
    diffuseColor.a = 1.0;
  } else if (p == 4) {
    // Running-bond brickwork with pale mortar joints.
    vec2 b = vec2(vLocalM.x / 0.32, vLocalM.y / 0.115);
    b.x += 0.5 * mod(floor(b.y), 2.0);
    vec2 f = fract(b);
    float mx = smoothstep(0.03, 0.075, f.x) * smoothstep(0.0, 0.045, 1.0 - f.x);
    float my = smoothstep(0.06, 0.14, f.y) * smoothstep(0.0, 0.08, 1.0 - f.y);
    float mortar = 1.0 - mx * my;
    float tint = 0.84 + 0.28 * pHash(floor(b));
    vec3 brickCol = diffuseColor.rgb * tint;
    diffuseColor.rgb = mix(brickCol, vec3(0.50, 0.48, 0.44), mortar);
  } else if (p == 5) {
    // Timber boards: vertical seams with subtle grain.
    float x = vLocalM.x / 0.15;
    float fx = fract(x);
    float id = floor(x);
    float seam = smoothstep(0.0, 0.06, fx) * smoothstep(0.0, 0.06, 1.0 - fx);
    float tint = 0.88 + 0.24 * pHash(vec2(id, 11.0));
    float grain = 0.94 + 0.10 * sin(vLocalM.y * 22.0 + id * 3.7);
    diffuseColor.rgb *= mix(0.60, 1.0, seam) * tint * grain;
  }
}
`;

function createMaterial() {
  const material = new THREE.MeshPhongMaterial({
    color: 0xffffff,
    shininess: 16,
    specular: 0x1b1b1b,
  });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nattribute float aPattern;\nvarying float vPattern;\nvarying vec3 vLocalM;\nvarying vec3 vLocalN;"
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        vPattern = aPattern;
        vLocalN = normal;
        #ifdef USE_INSTANCING
          vec3 iScale = vec3(
            length(instanceMatrix[0].xyz),
            length(instanceMatrix[1].xyz),
            length(instanceMatrix[2].xyz)
          );
          vLocalM = position * iScale;
        #else
          vLocalM = position;
        #endif`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\n" + PATTERN_GLSL)
      .replace("#include <color_fragment>", "#include <color_fragment>\n  applyPattern(diffuseColor);");
  };
  return material;
}

export class DebrisSystem {
  constructor(scene, physics) {
    this.physics = physics;
    this.capacity = WORLD.maxBodies;
    const geometry = new THREE.BoxGeometry(1, 1, 1);
    this.patternAttr = new THREE.InstancedBufferAttribute(new Float32Array(this.capacity), 1);
    this.patternAttr.setUsage(THREE.DynamicDrawUsage);
    this.patterns = this.patternAttr.array;
    geometry.setAttribute("aPattern", this.patternAttr);
    this.mesh = new THREE.InstancedMesh(geometry, createMaterial(), this.capacity);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    // The shared box can be mirrored or stretched freely; patterns still line up.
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
      friction: kind.friction ?? 0.6,
      restitution: kind.restitution ?? 0.18,
    });
    body.pos.y = Math.max(body.pos.y, kind.half[1]);
    const index = this.physics.add(body).id;
    this.setColor(index, body.color);
    this.setPattern(index, kind.pattern ?? PATTERN.PLAIN);
    return body;
  }

  setColor(index, color) {
    this._c.setHex(color);
    this.mesh.setColorAt(index, this._c);
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  setPattern(index, pattern) {
    this.patterns[index] = pattern;
    this.patternAttr.needsUpdate = true;
    const body = this.physics.bodies[index];
    if (body) body.pattern = pattern;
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
      this.patterns[i] = b.pattern ?? PATTERN.PLAIN;
    }
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    this.patternAttr.needsUpdate = true;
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
