import { DEFAULT_TUNING, WORLD } from "./config.js";

function smoothstep(a, b, x) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

export class Tornado {
  constructor(tuning = { ...DEFAULT_TUNING }) {
    this.tuning = tuning;
    this.x = 0;
    this.z = 0;
    this.heading = Math.random() * Math.PI * 2;
    this.time = 0;
    this.wander = true;
    this.wanderTimer = 0;
    this.wanderHeading = this.heading;
  }

  // Funnel widens with altitude.
  radiusAt(y) {
    const t = Math.max(0, y) / this.tuning.height;
    return this.tuning.radius * (1 + 1.35 * Math.pow(t, 1.3));
  }

  // Wind velocity (m/s) at a world point. Returns the wind speed.
  windAt(x, y, z, out) {
    const p = this.tuning;
    const dx = x - this.x;
    const dz = z - this.z;
    const r = Math.hypot(dx, dz);
    const h = Math.max(0, y);
    const R = this.radiusAt(h);
    const s = r / R;

    if (s > 2.8) {
      out.set(0, 0, 0);
      return 0;
    }

    // Rankine-style vortex: solid rotation in the core, decay outside.
    const inner = s <= 1 ? s : Math.pow(1 / s, 0.9);
    const edge = 1 - smoothstep(1, 2.8, s);
    const hNorm = Math.min(1, h / p.height);
    const above = h > p.height ? Math.exp(-(h - p.height) / (p.height * 0.3)) : 1;
    const profile = inner * edge * above;
    const speed = p.wind * p.strength * profile;

    const inv = r > 1e-4 ? 1 / r : 0;
    const tx = -dz * inv;
    const tz = dx * inv;
    const rx = dx * inv;
    const rz = dz * inv;

    const inward = 0.42 * (s <= 1 ? s : Math.pow(1 / s, 0.5));
    const liftFade = 0.3 + 0.7 * smoothstep(0, 0.3, hNorm);
    const topFade = 1 - 0.75 * smoothstep(0.72, 1.05, hNorm);
    const up = speed * 0.55 * liftFade * topFade;

    out.set(
      tx * speed - rx * speed * inward,
      up,
      tz * speed - rz * speed * inward
    );
    return out.length();
  }

  update(dt) {
    this.time += dt;
    const p = this.tuning;

    if (this.wander) {
      this.wanderTimer -= dt;
      if (this.wanderTimer <= 0) {
        this.wanderTimer = 2.5 + Math.random() * 3.5;
        let target = Math.random() * Math.PI * 2;
        const dist = Math.hypot(this.x, this.z);
        if (dist > WORLD.tornadoBounds * 0.7) {
          const toCenter = Math.atan2(-this.x, -this.z);
          target = toCenter + (Math.random() - 0.5) * 1.6;
        }
        this.wanderHeading = target;
      }

      let diff = this.wanderHeading - this.heading;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      this.heading += diff * Math.min(1, dt * 0.9);
    }

    this.x += Math.sin(this.heading) * p.moveSpeed * dt;
    this.z += Math.cos(this.heading) * p.moveSpeed * dt;

    const lim = WORLD.tornadoBounds;
    if (Math.abs(this.x) > lim) {
      this.x = Math.sign(this.x) * lim;
      this.wanderHeading = Math.atan2(-this.x, -this.z);
    }
    if (Math.abs(this.z) > lim) {
      this.z = Math.sign(this.z) * lim;
      this.wanderHeading = Math.atan2(-this.x, -this.z);
    }
  }
}
