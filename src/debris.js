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
  PLASTER: 6,
  FLOOR: 7,
  RUG: 8,
  FABRIC: 9,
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
varying vec3 vScaleM;
varying vec3 vInstPos;
varying vec3 vWorldN;

float pHash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

vec3 plasterTone(vec2 q) {
  float grain = pHash(floor(q * 7.0)) * 0.035;
  float grad = 0.965 + 0.035 * smoothstep(0.0, 2.8, q.y);
  return vec3(grad - grain * 0.5 - 0.01, grad - grain * 0.5 - 0.012, grad - grain * 0.5 - 0.022);
}

void applyPattern(inout vec4 diffuseColor) {
  int pat = int(vPattern + 0.5);
  // Piece-local coordinates from the bottom-left-back corner, in metres.
  vec3 pl = vLocalM + vScaleM * 0.5;
  float pw = max(vScaleM.x, 0.001);
  float ph = max(vScaleM.y, 0.001);
  float pd = max(vScaleM.z, 0.001);

  if (pat == 1) {
    // Clapboard siding on the outward face of a wall panel (+Z), plaster inside.
    if (vLocalN.z < -0.5) {
      diffuseColor.rgb = vec3(0.84, 0.81, 0.74) * plasterTone(pl.xy);
    } else if (vLocalN.z > 0.5) {
      float n = max(1.0, floor(ph / 0.175 + 0.5));
      float b = pl.y / ph * n;
      float id = floor(b);
      float f = fract(b);
      float shade = 1.0 - 0.27 * (1.0 - smoothstep(0.0, 0.22, f));
      shade *= 0.94 + 0.10 * pHash(vec2(id, 3.0));
      float ex = smoothstep(0.0, 0.018, min(pl.x, pw - pl.x));
      float ey = smoothstep(0.0, 0.012, min(pl.y, ph - pl.y));
      shade *= mix(0.76, 1.0, min(ex, ey));
      diffuseColor.rgb *= shade;
    } else {
      diffuseColor.rgb *= 0.8;
    }
  } else if (pat == 2) {
    // Asphalt shingles: staggered tabs running down the roof slope.
    float rows = max(1.0, floor(pd / 0.30 + 0.5));
    float qz = vWorldN.z >= 0.0 ? pl.z : (pd - pl.z);
    float r = qz / pd * rows;
    float ri = floor(r);
    float fy = fract(r);
    float cols = max(1.0, floor(pw / 0.27 + 0.5));
    float tx = pl.x / pw * cols + 0.5 * mod(ri, 2.0);
    float ti = floor(tx);
    float fx = fract(tx);
    float seed = floor(vInstPos.x * 0.31 + vInstPos.z * 0.23);
    float tab = pHash(vec2(ti + mod(ri, 2.0) * 5.0 + seed, ri + 1.0));
    float shade = 0.86 + 0.14 * smoothstep(0.0, 0.2, fy);
    shade *= 0.89 + 0.21 * tab;
    shade *= mix(0.66, 1.0, smoothstep(0.0, 0.09, fx) * smoothstep(0.0, 0.09, 1.0 - fx));
    diffuseColor.rgb *= shade;
  } else if (pat == 3) {
    // Window pane: white sash border around reflective, sky-tinted glazing.
    float frame = 0.046;
    float ex = min(pl.x, pw - pl.x);
    float ey = min(pl.y, ph - pl.y);
    float edge = min(ex, ey);
    if (edge < frame) {
      float bevel = smoothstep(frame - 0.012, frame, edge);
      vec3 sash = vec3(0.86, 0.85, 0.80) * (0.84 + 0.16 * bevel);
      sash *= 0.94 + 0.06 * smoothstep(0.0, ph, pl.y);
      diffuseColor.rgb = sash;
    } else {
      float g = clamp(pl.y / ph * 0.85 + 0.08, 0.0, 1.0);
      vec3 low = vec3(0.06, 0.11, 0.16);
      vec3 high = vec3(0.40, 0.56, 0.70);
      float seed = pHash(vInstPos.xz * 0.731 + vec2(vInstPos.y * 0.37));
      float band = sin((pl.x * 1.6 + pl.y * 1.3) * 3.6 + seed * 6.283);
      float streak = smoothstep(0.86, 0.99, band) * 0.25;
      streak += smoothstep(0.55, 0.78, sin((pl.x * 1.1 + pl.y * 0.9) * 2.4 + seed * 4.0) * 0.5 + 0.5) * 0.05;
      float inner = smoothstep(frame, frame + 0.02, edge);
      diffuseColor.rgb = (mix(low, high, g) + vec3(0.72, 0.84, 0.94) * streak) * inner;
    }
    diffuseColor.a = 1.0;
  } else if (pat == 4) {
    // Brick wall: running-bond brickwork outside, plaster on the inner face.
    if (vLocalN.z < -0.5) {
      diffuseColor.rgb = vec3(0.84, 0.81, 0.74) * plasterTone(pl.xy);
    } else if (vLocalN.z > 0.5) {
      float rows = max(1.0, floor(ph / 0.0875 + 0.5));
      float ny = pl.y / ph * rows;
      float idy = floor(ny);
      float fy = fract(ny);
      float cols = max(1.0, floor(pw / 0.34 + 0.5));
      float nx = pl.x / pw * cols + 0.5 * mod(idy, 2.0);
      float idx = floor(nx);
      float fx = fract(nx);
      float mx = smoothstep(0.03, 0.075, fx) * smoothstep(0.0, 0.045, 1.0 - fx);
      float my = smoothstep(0.08, 0.18, fy) * smoothstep(0.0, 0.10, 1.0 - fy);
      float mortar = 1.0 - mx * my;
      float seed = mod(idy, 7.0) * 13.0 + floor(vInstPos.x * 0.5 + vInstPos.z * 0.7);
      float tint = 0.84 + 0.28 * pHash(vec2(idx + seed, idy + seed * 0.37));
      vec3 brickCol = diffuseColor.rgb * tint;
      float ex = smoothstep(0.0, 0.02, min(pl.x, pw - pl.x));
      vec3 mortarCol = vec3(0.54, 0.52, 0.47) * mix(0.86, 1.0, ex);
      diffuseColor.rgb = mix(brickCol, mortarCol, mortar);
    } else {
      diffuseColor.rgb *= 0.8;
    }
  } else if (pat == 5) {
    // Timber boards: vertical seams with subtle grain.
    float x = pl.x / 0.15;
    float fx = fract(x);
    float id = floor(x);
    float seam = smoothstep(0.0, 0.06, fx) * smoothstep(0.0, 0.06, 1.0 - fx);
    float tint = 0.88 + 0.24 * pHash(vec2(id, 11.0));
    float grain = 0.94 + 0.10 * sin(pl.y * 22.0 + id * 3.7);
    float edge = smoothstep(0.0, 0.015, min(pl.x, pw - pl.x));
    diffuseColor.rgb *= mix(0.62, 1.0, seam * edge) * tint * grain;
  } else if (pat == 6) {
    // Painted plaster / drywall: tinted by the instance colour, faint texture.
    float n = pHash(floor(pl.xy * 6.0)) * 0.04;
    float grad = 0.96 + 0.04 * smoothstep(0.42, 3.0, pl.y);
    diffuseColor.rgb *= grad - n * 0.6;
    if (abs(vLocalN.z) < 0.5) diffuseColor.rgb *= 0.86;
  } else if (pat == 7) {
    // Timber floor boards with seams, staggered butt joints and grain.
    if (vLocalN.y > 0.5) {
      float plankW = 0.17;
      float bpx = pl.x / plankW;
      float pid = floor(bpx);
      float fx = fract(bpx);
      float seam = smoothstep(0.0, 0.05, fx) * smoothstep(0.0, 0.05, 1.0 - fx);
      float rowLen = 1.35;
      float pseed = floor(vInstPos.x * 0.3 + vInstPos.z * 0.5);
      float jz = fract((pl.z + pHash(vec2(pid, 9.0 + pseed)) * rowLen) / rowLen);
      float joint = smoothstep(0.0, 0.012, min(jz, 1.0 - jz));
      float tint = 0.86 + 0.24 * pHash(vec2(pid, 7.0 + pseed));
      float grain = 0.93 + 0.09 * sin(pl.z * 11.0 + pid * 4.1 + vInstPos.x);
      diffuseColor.rgb *= mix(0.74, 1.0, seam) * mix(0.8, 1.0, joint) * tint * grain;
    } else {
      diffuseColor.rgb *= 0.78;
    }
  } else if (pat == 8) {
    // Woven rug with a border and a diamond medallion.
    if (vLocalN.y > 0.5) {
      vec2 q = vec2(pl.x / pw - 0.5, pl.z / pd - 0.5);
      float weave = 0.93 + 0.07 * sin(pl.x * 90.0) * sin(pl.z * 90.0 + 1.0);
      vec3 base = diffuseColor.rgb;
      vec3 accent = base * 0.55 + vec3(0.30, 0.26, 0.20);
      float border = step(0.42, max(abs(q.x), abs(q.y)));
      float diamond = abs(q.x) * 1.2 + abs(q.y) * 0.9;
      vec3 inner = mix(accent, base, smoothstep(0.28, 0.34, diamond));
      inner = mix(inner, accent, smoothstep(0.10, 0.16, diamond) * 0.65);
      inner = mix(inner, accent, 0.55 * border);
      diffuseColor.rgb = inner * weave;
    } else {
      diffuseColor.rgb *= 0.7;
    }
  } else if (pat == 9) {
    // Soft woven fabric for upholstery, mattresses and shades.
    float weave = 0.93 + 0.07 * sin(pl.x * 120.0 + pl.z * 90.0) * sin(pl.y * 110.0 + pl.x * 60.0);
    float edge = smoothstep(0.0, 0.03, min(min(pl.x, pw - pl.x), min(pl.y, ph - pl.y)));
    diffuseColor.rgb *= weave * (0.93 + 0.07 * edge);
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
        "#include <common>\nattribute float aPattern;\nvarying float vPattern;\nvarying vec3 vLocalM;\nvarying vec3 vLocalN;\nvarying vec3 vScaleM;\nvarying vec3 vInstPos;\nvarying vec3 vWorldN;"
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
          vScaleM = iScale;
          vInstPos = instanceMatrix[3].xyz;
          vWorldN = normalize(mat3(instanceMatrix) * (normal / max(iScale, vec3(0.0001))));
        #else
          vLocalM = position;
          vScaleM = vec3(1.0);
          vInstPos = vec3(0.0);
          vWorldN = normal;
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
