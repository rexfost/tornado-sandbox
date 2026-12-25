import * as THREE from "three";
import { WORLD } from "./config.js";

// ── Scratch objects (no per-frame allocations in the hot paths) ──────────
const _wind = new THREE.Vector3();
const _qi = new THREE.Quaternion();
const _vl = new THREE.Vector3();
const _ol = new THREE.Vector3();
const _fl = new THREE.Vector3();
const _tl = new THREE.Vector3();
const _dq = new THREE.Quaternion();
const _axis = new THREE.Vector3();
const _rxn = new THREE.Vector3();
const _rxt = new THREE.Vector3();
const _t = new THREE.Vector3();
const _t2 = new THREE.Vector3();
const _imp = new THREE.Vector3();
const _n = new THREE.Vector3();
const _d = new THREE.Vector3();
const _rB = new THREE.Vector3();
const _rO = new THREE.Vector3();
const _rv = new THREE.Vector3();
const _vt = new THREE.Vector3();
const _tmpA = new THREE.Vector3();
const _tmpB = new THREE.Vector3();
const _tmpP = new THREE.Vector3();
const _tmpQ = new THREE.Vector3();
const _ZERO = new THREE.Vector3();
const _ext = new THREE.Vector3();
const _bestL = new THREE.Vector3();
const _L = new THREE.Vector3();
const _U = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
const _V = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];

// 0.5 * rho * Cd — air at sea level, blunt box-like bodies. Pressure drag
// is summed over the 8 corners for the total force and the torque, with a
// quarter weight each so the net force matches the classic quadratic law.
const DRAG = 0.5 * 1.2 * 1.05;
const QUARTER_DRAG = DRAG * 0.25;
const BREAK_SPEED = 6.5;
// Foundations and other fixed masonry never get knocked loose by impacts.
const IMPACT_BREAK_LIMIT = 500;

export function createBody({
  pos,
  half,
  mass = 1,
  color = 0xffffff,
  resistance = 0,
  held = false,
  restitution = 0.2,
  friction = 0.55,
  kind = "block",
  quat = null,
  grounded = false,
}) {
  const h =
    half instanceof THREE.Vector3
      ? half.clone()
      : Array.isArray(half)
        ? new THREE.Vector3(half[0], half[1], half[2])
        : new THREE.Vector3(half, half, half);
  const m = Math.max(0.05, mass);
  const invIx = 3 / (m * (h.y * h.y + h.z * h.z));
  const invIy = 3 / (m * (h.x * h.x + h.z * h.z));
  const invIz = 3 / (m * (h.x * h.x + h.y * h.y));
  // Areas of the three face pairs. Used for aerodynamic drag and for
  // working out which way a thin body wants to swing in the wind.
  const areas = [4 * h.y * h.z, 4 * h.x * h.z, 4 * h.x * h.y];
  let minI = 0;
  let maxI = 0;
  for (let i = 1; i < 3; i++) {
    if (areas[i] < areas[minI]) minI = i;
    if (areas[i] > areas[maxI]) maxI = i;
  }
  return {
    id: 0,
    pos: pos.clone(),
    vel: new THREE.Vector3(),
    quat: quat ? quat.clone() : new THREE.Quaternion(),
    angVel: new THREE.Vector3(),
    half: h,
    mass: m,
    invMass: 1 / m,
    invI: new THREE.Vector3(invIx, invIy, invIz),
    areas,
    slim: areas[maxI] > areas[minI] * 2.5 + 1e-6,
    slimAxis: minI,
    color,
    held,
    sleeping: false,
    sleepTimer: 0,
    resistance,
    restitution,
    friction,
    grounded,
    contactRadius: h.length(),
    structure: null,
    kind,
    lastWind: 0,
  };
}

// Rotation matrix columns (local X, Y and Z axes in world space).
function axesFromQuat(q, out) {
  const x = q.x, y = q.y, z = q.z, w = q.w;
  const xx = x * x, yy = y * y, zz = z * z;
  const xy = x * y, xz = x * z, yz = y * z, wx = w * x, wy = w * y, wz = w * z;
  out[0].set(1 - 2 * (yy + zz), 2 * (xy + wz), 2 * (xz - wy));
  out[1].set(2 * (xy - wz), 1 - 2 * (xx + zz), 2 * (yz + wx));
  out[2].set(2 * (xz + wy), 2 * (yz - wx), 1 - 2 * (xx + yy));
}

// Half-extents of the world-space AABB around an oriented box.
function worldExtents(b, out) {
  const q = b.quat;
  const x = q.x, y = q.y, z = q.z, w = q.w;
  const xx = x * x, yy = y * y, zz = z * z;
  const xy = x * y, xz = x * z, yz = y * z, wx = w * x, wy = w * y, wz = w * z;
  const m00 = Math.abs(1 - 2 * (yy + zz)), m01 = Math.abs(2 * (xy - wz)), m02 = Math.abs(2 * (xz + wy));
  const m10 = Math.abs(2 * (xy + wz)), m11 = Math.abs(1 - 2 * (xx + zz)), m12 = Math.abs(2 * (yz - wx));
  const m20 = Math.abs(2 * (xz - wy)), m21 = Math.abs(2 * (yz + wx)), m22 = Math.abs(1 - 2 * (xx + yy));
  out.set(
    m00 * b.half.x + m01 * b.half.y + m02 * b.half.z,
    m10 * b.half.x + m11 * b.half.y + m12 * b.half.z,
    m20 * b.half.x + m21 * b.half.y + m22 * b.half.z
  );
}

// out = world-space inverse inertia tensor applied to world vector v.
function invIWorld(b, v, out) {
  _qi.copy(b.quat).invert();
  out.copy(v).applyQuaternion(_qi);
  out.x *= b.invI.x;
  out.y *= b.invI.y;
  out.z *= b.invI.z;
  return out.applyQuaternion(b.quat);
}

// Deepest point of a box along dir (scaled by sign): out = pos + Σ ±half·axis.
function supportPoint(box, axes, dir, sign, out) {
  const h = box.half;
  out.copy(box.pos);
  for (let i = 0; i < 3; i++) {
    out.addScaledVector(axes[i], (sign * dir.dot(axes[i]) >= 0 ? 1 : -1) * h.getComponent(i));
  }
  return out;
}

// Clamp point p onto the face of box whose local axis is k; the face has
// outward normal outSign * n. Writes the world point to out.
function faceContact(box, axes, k, n, outSign, p, out) {
  const h = box.half;
  _tmpQ.copy(p).sub(box.pos);
  out.copy(box.pos);
  for (let i = 0; i < 3; i++) {
    let c;
    if (i === k) {
      c = (outSign * n.dot(axes[i]) >= 0 ? 1 : -1) * h.getComponent(i);
    } else {
      c = _tmpQ.dot(axes[i]);
      const lim = h.getComponent(i);
      if (c > lim) c = lim;
      else if (c < -lim) c = -lim;
    }
    out.addScaledVector(axes[i], c);
  }
  return out;
}

// Half-extent of the rotated box along world Y (used by structure placement / tests).
export function groundSupport(b) {
  const q = b.quat;
  const x = q.x, y = q.y, z = q.z, w = q.w;
  const m01 = 2 * (x * y - z * w);
  const m11 = 1 - 2 * (x * x + z * z);
  const m21 = 2 * (y * z + x * w);
  return Math.abs(m01) * b.half.x + Math.abs(m11) * b.half.y + Math.abs(m21) * b.half.z;
}

export class PhysicsWorld {
  constructor(tornado) {
    this.tornado = tornado;
    this.bodies = [];
    this.fixedStep = 1 / 60;
    this.accumulator = 0;
    this.stats = { released: 0 };
    this.grid = new Map();
    this.seen = new Set();
    this.structures = [];
    this.onAfterStep = null;
  }

  add(body) {
    body.id = this.bodies.length;
    this.bodies.push(body);
    return body;
  }

  clear() {
    this.bodies.length = 0;
    this.structures.length = 0;
    this.grid.clear();
    this.seen.clear();
    this.stats.released = 0;
  }

  release(b) {
    if (!b.held) return;
    b.held = false;
    b.sleeping = false;
    b.sleepTimer = 0;
    this.stats.released++;
    if (b.structure) b.structure.dirty = true;
  }

  wake(b) {
    b.sleeping = false;
    b.sleepTimer = 0;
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
    if (steps > 0 && this.onAfterStep) this.onAfterStep(this);
  }

  substep(h) {
    const g = WORLD.gravity;
    const tornado = this.tornado;
    const bodies = this.bodies;

    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i];
      const windSpeed = tornado.windAt(b.pos.x, b.pos.y, b.pos.z, _wind);
      b.lastWind = windSpeed;

      // Anchored parts stay put until the local wind beats their rating.
      if (b.held) {
        if (windSpeed > b.resistance) this.release(b);
        continue;
      }

      if (b.sleeping) {
        if (windSpeed < 2.2) continue;
        this.wake(b);
      }

      // Aerodynamic pressure on all 8 corners: anisotropic drag plus
      // rotational damping and a weathervane pull for slim shapes.
      this.applyAero(b, _wind, h);

      // Gravity.
      b.vel.y += g * h;

      // Safety clamps so a bad impulse can never explode the simulation.
      const v2 = b.vel.lengthSq();
      if (v2 > 8100) b.vel.multiplyScalar(90 / Math.sqrt(v2));
      const w2 = b.angVel.lengthSq();
      if (w2 > 900) b.angVel.multiplyScalar(30 / Math.sqrt(w2));

      // Semi-implicit Euler integration.
      b.pos.addScaledVector(b.vel, h);
      const omega = b.angVel.length();
      if (omega > 1e-5) {
        _axis.copy(b.angVel).multiplyScalar(1 / omega);
        _dq.setFromAxisAngle(_axis, omega * h);
        b.quat.premultiply(_dq).normalize();
      }

      // Slight air damping on spin (most of it comes from the aero model).
      b.angVel.multiplyScalar(Math.exp(-h * 0.35));

      // Contact with the ground plane, resolved at each penetrating corner.
      b.contact = false;
      b.grounded = false;
      this.groundContact(b);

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
    this.settle(h);
  }

  // Rolling resistance and sleep handling for bodies resting on the ground or
  // on other bodies. Runs after contacts so piles settle instead of buzzing.
  settle(h) {
    const bodies = this.bodies;
    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i];
      if (b.held || b.sleeping) continue;
      if (!b.contact) {
        b.sleepTimer = 0;
        continue;
      }
      const v2 = b.vel.lengthSq();
      const w2 = b.angVel.lengthSq();
      if (v2 < 2.5 && w2 < 150) {
        const damp = Math.exp(-h * 12);
        b.vel.x *= damp;
        b.vel.z *= damp;
        b.angVel.multiplyScalar(damp);
      }
      // Only bodies touching the ground may fall asleep, so pieces resting
      // on a stack can never be left hovering when their support leaves.
      if (b.grounded && b.lastWind < 1.8) {
        if (v2 < 0.16 && w2 < 1.0) b.sleepTimer += h;
        else if (v2 < 2.5 && w2 < 36) b.sleepTimer += h * 0.5;
        else b.sleepTimer = 0;
        if (b.sleepTimer > 0.55) {
          b.sleeping = true;
          b.vel.set(0, 0, 0);
          b.angVel.set(0, 0, 0);
        }
      } else {
        b.sleepTimer = 0;
      }
    }
  }

  // Pressure drag evaluated at the 8 corners of the box in its local frame.
  applyAero(b, wind, h) {
    _qi.copy(b.quat).invert();
    _vl.copy(wind).sub(b.vel).applyQuaternion(_qi);
    _ol.copy(b.angVel).applyQuaternion(_qi);

    const hx = b.half.x, hy = b.half.y, hz = b.half.z;
    const ax = QUARTER_DRAG * b.areas[0];
    const ay = QUARTER_DRAG * b.areas[1];
    const az = QUARTER_DRAG * b.areas[2];
    const vx = _vl.x, vy = _vl.y, vz = _vl.z;
    const ox = _ol.x, oy = _ol.y, oz = _ol.z;

    let fx = 0, fy = 0, fz = 0;
    let tx = 0, ty = 0, tz = 0;

    for (let i = 0; i < 8; i++) {
      const rx = (i & 1 ? 1 : -1) * hx;
      const ry = (i & 2 ? 1 : -1) * hy;
      const rz = (i & 4 ? 1 : -1) * hz;

      // Relative air velocity at the corner = wind - (v + ω × r).
      const wx = vx - (oy * rz - oz * ry);
      const wy = vy - (oz * rx - ox * rz);
      const wz = vz - (ox * ry - oy * rx);

      // Relative air velocity points from body toward air, so pressure drag
      // pushes the corner along it (and slows the body when air is still).
      const Fx = ax * wx * Math.abs(wx);
      const Fy = ay * wy * Math.abs(wy);
      const Fz = az * wz * Math.abs(wz);

      fx += Fx;
      fy += Fy;
      fz += Fz;
      tx += ry * Fz - rz * Fy;
      ty += rz * Fx - rx * Fz;
      tz += rx * Fy - ry * Fx;
    }

    // Weathervane alignment: sheets, planks and poles swing until their
    // smallest face points into the relative wind.
    let alx = 0, aly = 0, alz = 0;
    if (b.slim) {
      const sp = Math.sqrt(vx * vx + vy * vy + vz * vz);
      if (sp > 2) {
        const nx = vx / sp, ny = vy / sp, nz = vz / sp;
        const gain = 0.055 * sp;
        if (b.slimAxis === 0) {
          aly = -nz * gain;
          alz = ny * gain;
        } else if (b.slimAxis === 1) {
          alx = nz * gain;
          alz = -nx * gain;
        } else {
          alx = -ny * gain;
          aly = nx * gain;
        }
      }
    }

    // Force → world, apply to linear velocity.
    _fl.set(fx, fy, fz).applyQuaternion(b.quat);
    b.vel.addScaledVector(_fl, h * b.invMass);

    // Local torque × invI + alignment acceleration → world, apply to spin.
    _tl.set(tx * b.invI.x + alx, ty * b.invI.y + aly, tz * b.invI.z + alz).applyQuaternion(b.quat);
    b.angVel.addScaledVector(_tl, h);
  }

  // Impulse-based ground contact at the box corners.
  groundContact(b) {
    const q = b.quat;
    const x = q.x, y = q.y, z = q.z, w = q.w;
    const xx = x * x, yy = y * y, zz = z * z;
    const xy = x * y, xz = x * z, yz = y * z, wx = w * x, wy = w * y, wz = w * z;
    const m00 = 1 - 2 * (yy + zz), m01 = 2 * (xy - wz), m02 = 2 * (xz + wy);
    const m10 = 2 * (xy + wz), m11 = 1 - 2 * (xx + zz), m12 = 2 * (yz - wx);
    const m20 = 2 * (xz - wy), m21 = 2 * (yz + wx), m22 = 1 - 2 * (xx + yy);

    const hx = b.half.x, hy = b.half.y, hz = b.half.z;
    let maxPen = 0;
    let contact = false;

    for (let i = 0; i < 8; i++) {
      const sx = (i & 1 ? 1 : -1) * hx;
      const sy = (i & 2 ? 1 : -1) * hy;
      const sz = (i & 4 ? 1 : -1) * hz;
      const rx = m00 * sx + m01 * sy + m02 * sz;
      const ry = m10 * sx + m11 * sy + m12 * sz;
      const rz = m20 * sx + m21 * sy + m22 * sz;
      const py = b.pos.y + ry;
      if (py >= 0) continue;

      contact = true;
      if (-py > maxPen) maxPen = -py;

      // Velocity of the body at this corner.
      const vpx = b.vel.x + b.angVel.y * rz - b.angVel.z * ry;
      const vpy = b.vel.y + b.angVel.z * rx - b.angVel.x * rz;
      const vpz = b.vel.z + b.angVel.x * ry - b.angVel.y * rx;
      if (vpy >= 0) continue;

      // Normal impulse (n = +Y).
      _rxn.set(-rz, 0, rx);
      invIWorld(b, _rxn, _t);
      const denomN = b.invMass + (_t.z * rx - _t.x * rz);
      const bounce = vpy < -1.2 ? b.restitution : 0;
      const jn = (-(1 + bounce) * vpy) / denomN;
      b.vel.y += jn * b.invMass;
      _imp.set(-rz * jn, 0, rx * jn);
      invIWorld(b, _imp, _t);
      b.angVel.add(_t);

      // Coulomb friction against the tangential slip velocity.
      const vtLen = Math.hypot(vpx, vpz);
      if (vtLen > 1e-4) {
        const txn = -vpx / vtLen;
        const tzn = -vpz / vtLen;
        _rxt.set(ry * tzn, rz * txn - rx * tzn, -ry * txn);
        invIWorld(b, _rxt, _t);
        const cx = _t.y * rz - _t.z * ry;
        const cz = _t.x * ry - _t.y * rx;
        const denomT = b.invMass + cx * txn + cz * tzn;
        let jt = vtLen / denomT;
        const maxF = b.friction * jn;
        if (jt > maxF) jt = maxF;
        b.vel.x += txn * jt * b.invMass;
        b.vel.z += tzn * jt * b.invMass;
        const Jx = txn * jt, Jz = tzn * jt;
        _imp.set(ry * Jz, rz * Jx - rx * Jz, -ry * Jx);
        invIWorld(b, _imp, _t);
        b.angVel.add(_t);
      }
    }

    if (contact) {
      b.contact = true;
      b.grounded = true;
    }
    if (maxPen > 0) b.pos.y += maxPen;
    return contact;
  }

  resolveCollisions() {
    const cell = 4.5;
    const grid = this.grid;
    grid.clear();
    const bodies = this.bodies;

    // Insert every body into each cell its world AABB overlaps.
    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i];
      worldExtents(b, _ext);
      const ix0 = Math.floor((b.pos.x - _ext.x) / cell);
      const ix1 = Math.floor((b.pos.x + _ext.x) / cell);
      const iy0 = Math.floor((b.pos.y - _ext.y) / cell);
      const iy1 = Math.floor((b.pos.y + _ext.y) / cell);
      const iz0 = Math.floor((b.pos.z - _ext.z) / cell);
      const iz1 = Math.floor((b.pos.z + _ext.z) / cell);
      for (let ix = ix0; ix <= ix1; ix++) {
        for (let iy = iy0; iy <= iy1; iy++) {
          for (let iz = iz0; iz <= iz1; iz++) {
            const key = ((ix * 73856093) ^ (iy * 19349663) ^ (iz * 83492791)) | 0;
            let bucket = grid.get(key);
            if (!bucket) {
              bucket = [];
              grid.set(key, bucket);
            }
            bucket.push(b);
          }
        }
      }
    }

    const seen = this.seen;
    seen.clear();

    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i];
      if (b.held) continue;

      worldExtents(b, _ext);
      const ix0 = Math.floor((b.pos.x - _ext.x) / cell);
      const ix1 = Math.floor((b.pos.x + _ext.x) / cell);
      const iy0 = Math.floor((b.pos.y - _ext.y) / cell);
      const iy1 = Math.floor((b.pos.y + _ext.y) / cell);
      const iz0 = Math.floor((b.pos.z - _ext.z) / cell);
      const iz1 = Math.floor((b.pos.z + _ext.z) / cell);
      for (let ix = ix0; ix <= ix1; ix++) {
        for (let iy = iy0; iy <= iy1; iy++) {
          for (let iz = iz0; iz <= iz1; iz++) {
            const key = ((ix * 73856093) ^ (iy * 19349663) ^ (iz * 83492791)) | 0;
            const bucket = grid.get(key);
            if (!bucket) continue;
            for (let j = 0; j < bucket.length; j++) {
              const o = bucket[j];
              if (o === b) continue;
              if (o.held) {
                if (b.sleeping) continue;
              } else {
                if (o.id <= b.id) continue;
                if (b.sleeping && o.sleeping) continue;
              }
              const pkey = b.id * 65536 + o.id;
              if (seen.has(pkey)) continue;
              seen.add(pkey);
              this.collide(b, o);
            }
          }
        }
      }
    }
  }

  // Separating-axis test between two oriented boxes, then a contact impulse
  // with friction and angular response.
  collide(b, o) {
    _d.copy(o.pos).sub(b.pos);
    const rr = b.contactRadius + o.contactRadius;
    if (_d.lengthSq() >= rr * rr) return;

    axesFromQuat(b.quat, _U);
    axesFromQuat(o.quat, _V);
    const bh = b.half;
    const oh = o.half;

    // 6 face axes + 9 edge cross products.
    let best = Infinity;
    let bestAxis = -1;
    for (let a = 0; a < 15; a++) {
      if (a < 3) {
        _L.copy(_U[a]);
      } else if (a < 6) {
        _L.copy(_V[a - 3]);
      } else {
        const i = ((a - 6) / 3) | 0;
        const j = (a - 6) % 3;
        _L.crossVectors(_U[i], _V[j]);
        const len2 = _L.lengthSq();
        if (len2 < 1e-6) continue;
        _L.multiplyScalar(1 / Math.sqrt(len2));
      }

      const rU =
        bh.x * Math.abs(_U[0].dot(_L)) +
        bh.y * Math.abs(_U[1].dot(_L)) +
        bh.z * Math.abs(_U[2].dot(_L));
      const rV =
        oh.x * Math.abs(_V[0].dot(_L)) +
        oh.y * Math.abs(_V[1].dot(_L)) +
        oh.z * Math.abs(_V[2].dot(_L));
      const dist = _d.dot(_L);
      const overlap = rU + rV - Math.abs(dist);
      if (overlap <= 0) return;
      if (overlap < best) {
        best = overlap;
        bestAxis = a;
        _bestL.copy(_L);
        if (dist < 0) _bestL.negate();
      }
    }

    // _bestL points from b toward o.
    _n.copy(_bestL);
    b.contact = true;
    o.contact = true;

    // Contact point from the minimum-overlap axis. Midpointing the two
    // support points fails badly for a small box on a large slab, so
    // instead project the deepest point of one box onto the other's
    // contacting face and clamp it to that face.
    if (bestAxis < 3) {
      supportPoint(o, _V, _n, -1, _tmpP);
      faceContact(b, _U, bestAxis, _n, 1, _tmpP, _tmpB);
    } else if (bestAxis < 6) {
      supportPoint(b, _U, _n, 1, _tmpP);
      faceContact(o, _V, bestAxis - 3, _n, -1, _tmpP, _tmpB);
    } else {
      supportPoint(b, _U, _n, 1, _tmpP);
      supportPoint(o, _V, _n, -1, _tmpQ);
      _tmpB.copy(_tmpP).add(_tmpQ).multiplyScalar(0.5);
    }
    _rB.copy(_tmpB).sub(b.pos);
    _rO.copy(_tmpB).sub(o.pos);

    let oStatic = o.held;
    if (oStatic) {
      // A fast, heavy piece can knock an anchored part loose, but the impact
      // has to carry enough momentum for that part's rating: a light pane
      // can break glass, while walls and furniture shrug it off. This keeps
      // loose roof sheets from snowballing a house into total collapse.
      _rv.copy(b.angVel).cross(_rB).add(b.vel).negate();
      const vnHeld = _rv.dot(_n);
      const impactSpeed = -vnHeld;
      if (impactSpeed > BREAK_SPEED && o.resistance < IMPACT_BREAK_LIMIT) {
        const momentum = b.mass * impactSpeed;
        if (momentum > 1.5 * o.resistance * o.resistance) {
          this.release(o);
          oStatic = false;
        }
      }
    }

    if (!oStatic) {
      if (o.sleeping) this.wake(o);
      if (b.sleeping) this.wake(b);
    }

    // Relative velocity at the contact point: vO - vB.
    _rv.copy(oStatic ? _ZERO : o.vel).sub(b.vel);
    if (!oStatic) _rv.add(_tmpA.copy(o.angVel).cross(_rO));
    _rv.sub(_tmpA.copy(b.angVel).cross(_rB));
    const vn = _rv.dot(_n);

    if (vn < 0) {
      // Normal impulse.
      _rxn.copy(_rB).cross(_n);
      invIWorld(b, _rxn, _t);
      let denom = b.invMass + _n.dot(_tmpA.copy(_t).cross(_rB));
      if (!oStatic) {
        _rxn.copy(_rO).cross(_n);
        invIWorld(o, _rxn, _t2);
        denom += o.invMass + _n.dot(_tmpA.copy(_t2).cross(_rO));
      }
      const e = Math.min(b.restitution, oStatic ? 0.2 : o.restitution);
      const bounce = vn < -1.2 ? e : 0;
      const jn = (-(1 + bounce) * vn) / denom;

      b.vel.addScaledVector(_n, -jn * b.invMass);
      _tmpB.copy(_rB).cross(_n).multiplyScalar(-jn);
      invIWorld(b, _tmpB, _t);
      b.angVel.add(_t);

      if (!oStatic) {
        o.vel.addScaledVector(_n, jn * o.invMass);
        _tmpB.copy(_rO).cross(_n).multiplyScalar(jn);
        invIWorld(o, _tmpB, _t);
        o.angVel.add(_t);
      }

      // Friction impulse opposite to the tangential relative velocity.
      _vt.copy(_rv).addScaledVector(_n, -vn);
      const vtLen = _vt.length();
      if (vtLen > 1e-4) {
        _vt.multiplyScalar(1 / vtLen);
        _rxn.copy(_rB).cross(_vt);
        invIWorld(b, _rxn, _t);
        let denomT = b.invMass + _vt.dot(_tmpA.copy(_t).cross(_rB));
        if (!oStatic) {
          _rxn.copy(_rO).cross(_vt);
          invIWorld(o, _rxn, _t2);
          denomT += o.invMass + _vt.dot(_tmpA.copy(_t2).cross(_rO));
        }
        const mu = (b.friction + (oStatic ? 0.5 : o.friction)) * 0.5;
        let jt = vtLen / denomT;
        const maxF = mu * jn;
        if (jt > maxF) jt = maxF;

        b.vel.addScaledVector(_vt, jt * b.invMass);
        _tmpB.copy(_rB).cross(_vt).multiplyScalar(jt);
        invIWorld(b, _tmpB, _t);
        b.angVel.add(_t);

        if (!oStatic) {
          o.vel.addScaledVector(_vt, -jt * o.invMass);
          _tmpB.copy(_rO).cross(_vt).multiplyScalar(-jt);
          invIWorld(o, _tmpB, _t);
          o.angVel.add(_t);
        }
      }
    }

    // Positional correction proportional to inverse mass.
    const invMB = b.invMass;
    const invMO = oStatic ? 0 : o.invMass;
    const total = invMB + invMO;
    if (total > 0 && best > 0.004) {
      const corr = ((best - 0.004) * 0.6) / total;
      b.pos.addScaledVector(_n, -corr * invMB);
      if (!oStatic) o.pos.addScaledVector(_n, corr * invMO);
    }
  }
}
