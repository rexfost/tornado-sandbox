import * as THREE from "three";
import { WORLD } from "./config.js";

const _wind = new THREE.Vector3();
const _rel = new THREE.Vector3();
const _dq = new THREE.Quaternion();
const _axis = new THREE.Vector3();

export function createBody({
  pos,
  half,
  mass = 1,
  color = 0xffffff,
  resistance = 0,
  held = false,
  restitution = 0.25,
  kind = "block",
}) {
  const h = half instanceof THREE.Vector3 ? half : new THREE.Vector3(half, half, half);
  return {
    id: 0,
    pos: pos.clone(),
    vel: new THREE.Vector3(),
    quat: new THREE.Quaternion(),
    angVel: new THREE.Vector3(),
    half: h,
    mass,
    color,
    held,
    sleeping: false,
    sleepTimer: 0,
    resistance,
    restitution,
    contactRadius: h.length(),
    phase: Math.random() * 100,
    kind,
  };
}

// Half-extent of the rotated box along the world Y axis.
export function groundSupport(b) {
  const { x, y, z, w } = b.quat;
  const m01 = 2 * (x * y + z * w);
  const m11 = 1 - 2 * (x * x + z * z);
  const m21 = 2 * (y * z - x * w);
  return Math.abs(m01) * b.half.x + Math.abs(m11) * b.half.y + Math.abs(m21) * b.half.z;
}

export class PhysicsWorld {
  constructor(tornado) {
    this.tornado = tornado;
    this.bodies = [];
    this.fixedStep = 1 / 60;
    this.accumulator = 0;
    this.drag = 2.3;
    this.stats = { released: 0 };
    this.grid = new Map();
  }

  add(body) {
    body.id = this.bodies.length;
    this.bodies.push(body);
    return body;
  }

  clear() {
    this.bodies.length = 0;
    this.stats.released = 0;
  }

  release(b) {
    if (!b.held) return;
    b.held = false;
    b.sleeping = false;
    b.sleepTimer = 0;
    this.stats.released++;
  }

  step(dt) {
    this.accumulator += Math.min(dt, 0.1);
    let steps = 0;
    while (this.accumulator >= this.fixedStep && steps < 4) {
      this.substep(this.fixedStep);
      this.accumulator -= this.fixedStep;
      steps++;
    }
    if (steps === 4) this.accumulator = 0;
  }

  wake(b) {
    b.sleeping = false;
    b.sleepTimer = 0;
  }

  substep(h) {
    const g = WORLD.gravity;
    const tornado = this.tornado;

    for (const b of this.bodies) {
      const windSpeed = tornado.windAt(b.pos.x, b.pos.y, b.pos.z, _wind);

      // Anchored structure blocks let go once the wind overwhelms them.
      if (b.held) {
        if (windSpeed > b.resistance) this.release(b);
        continue;
      }

      if (b.sleeping) {
        if (windSpeed < 3) continue;
        this.wake(b);
      }

      // Aerodynamic drag pulls the body toward the local wind velocity.
      const dragK = this.drag / Math.cbrt(b.mass);
      _rel.copy(_wind).sub(b.vel).multiplyScalar(dragK * h);
      b.vel.add(_rel);
      b.vel.y += g * h;
      b.pos.addScaledVector(b.vel, h);

      // Tumble in strong wind.
      if (windSpeed > 1) {
        const spin = (windSpeed * h * 0.12) / Math.cbrt(b.mass);
        b.angVel.x += Math.sin(b.pos.y * 0.7 + b.phase + tornado.time * 1.3) * spin;
        b.angVel.y += Math.cos(b.pos.x * 0.5 + b.phase + tornado.time * 0.9) * spin * 0.6;
        b.angVel.z += Math.sin(b.pos.z * 0.6 + b.phase * 1.7 - tornado.time * 1.1) * spin;
      }

      // Integrate orientation.
      const omega = b.angVel.length();
      if (omega > 1e-5) {
        _axis.copy(b.angVel).multiplyScalar(1 / omega);
        _dq.setFromAxisAngle(_axis, omega * h);
        b.quat.premultiply(_dq).normalize();
      }
      b.angVel.multiplyScalar(Math.exp(-h * 0.35));

      // Ground contact.
      const floor = groundSupport(b);
      if (b.pos.y <= floor) {
        b.pos.y = floor;
        if (b.vel.y < 0) {
          b.vel.y = b.vel.y < -2.5 ? -b.vel.y * b.restitution : 0;
        }
        const fr = Math.exp(-h * 4.5);
        b.vel.x *= fr;
        b.vel.z *= fr;
        b.angVel.x *= Math.exp(-h * 6);
        b.angVel.z *= Math.exp(-h * 6);
        b.angVel.y *= Math.exp(-h * 2.5);

        if (windSpeed < 0.8 && b.vel.lengthSq() < 0.35 && b.angVel.lengthSq() < 0.4) {
          b.sleepTimer += h;
          if (b.sleepTimer > 0.8) {
            b.sleeping = true;
            b.vel.set(0, 0, 0);
            b.angVel.set(0, 0, 0);
          }
        } else {
          b.sleepTimer = 0;
        }
      } else {
        b.sleepTimer = 0;
      }

      // World bounds.
      const lim = WORLD.half - 4;
      if (Math.abs(b.pos.x) > lim) {
        b.pos.x = Math.sign(b.pos.x) * lim;
        b.vel.x *= -0.3;
      }
      if (Math.abs(b.pos.z) > lim) {
        b.pos.z = Math.sign(b.pos.z) * lim;
        b.vel.z *= -0.3;
      }
      if (b.pos.y > 170) {
        b.pos.y = 170;
        if (b.vel.y > 0) b.vel.y = 0;
      }
    }

    this.resolveCollisions();
  }

  cellKey(x, y, z, cell) {
    const ix = Math.floor(x / cell);
    const iy = Math.floor(y / cell);
    const iz = Math.floor(z / cell);
    return ((ix * 73856093) ^ (iy * 19349663) ^ (iz * 83492791)) | 0;
  }

  // Sphere-sphere impulses over a spatial hash grid.
  resolveCollisions() {
    const cell = 3.2;
    const grid = this.grid;
    grid.clear();
    const bodies = this.bodies;

    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i];
      const key = this.cellKey(b.pos.x, b.pos.y, b.pos.z, cell);
      let bucket = grid.get(key);
      if (!bucket) {
        bucket = [];
        grid.set(key, bucket);
      }
      bucket.push(b);
    }

    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i];
      if (b.held) continue;

      const cx = Math.floor(b.pos.x / cell);
      const cy = Math.floor(b.pos.y / cell);
      const cz = Math.floor(b.pos.z / cell);

      for (let ox = -1; ox <= 1; ox++) {
        for (let oy = -1; oy <= 1; oy++) {
          for (let oz = -1; oz <= 1; oz++) {
            const key = (((cx + ox) * 73856093) ^ ((cy + oy) * 19349663) ^ ((cz + oz) * 83492791)) | 0;
            const bucket = grid.get(key);
            if (!bucket) continue;
            for (let j = 0; j < bucket.length; j++) {
              const o = bucket[j];
              if (o === b) continue;
              if (!o.held && o.id < b.id) continue;
              if (b.sleeping && (o.sleeping || o.held)) continue;
              this.collide(b, o);
            }
          }
        }
      }
    }
  }

  collide(b, o) {
    const dx = o.pos.x - b.pos.x;
    const dy = o.pos.y - b.pos.y;
    const dz = o.pos.z - b.pos.z;
    const minD = b.contactRadius + o.contactRadius;
    const d2 = dx * dx + dy * dy + dz * dz;
    if (d2 >= minD * minD || d2 < 1e-8) return;

    const d = Math.sqrt(d2);
    const nx = dx / d;
    const ny = dy / d;
    const nz = dz / d;
    const rvx = o.vel.x - b.vel.x;
    const rvy = o.vel.y - b.vel.y;
    const rvz = o.vel.z - b.vel.z;
    const vn = rvx * nx + rvy * ny + rvz * nz;

    if (o.held) {
      // Fast debris can knock an anchored block loose.
      if (-vn > 6) {
        this.release(o);
      } else {
        const overlap = minD - d;
        b.pos.x -= nx * overlap;
        b.pos.y -= ny * overlap;
        b.pos.z -= nz * overlap;
        if (vn < 0) {
          const j = -(1 + 0.25) * vn;
          b.vel.x -= nx * j;
          b.vel.y -= ny * j;
          b.vel.z -= nz * j;
        }
        return;
      }
    }

    if (o.sleeping) this.wake(o);
    if (b.sleeping) this.wake(b);

    const wb = 1 / b.mass;
    const wo = 1 / o.mass;
    const total = wb + wo;
    const overlap = (minD - d) * 0.8;

    b.pos.x -= nx * overlap * (wb / total);
    b.pos.y -= ny * overlap * (wb / total);
    b.pos.z -= nz * overlap * (wb / total);
    o.pos.x += nx * overlap * (wo / total);
    o.pos.y += ny * overlap * (wo / total);
    o.pos.z += nz * overlap * (wo / total);

    if (vn < 0) {
      const j = (-(1 + 0.15) * vn) / total;
      b.vel.x -= nx * j * wb;
      b.vel.y -= ny * j * wb;
      b.vel.z -= nz * j * wb;
      o.vel.x += nx * j * wo;
      o.vel.y += ny * j * wo;
      o.vel.z += nz * j * wo;
    }
  }
}
