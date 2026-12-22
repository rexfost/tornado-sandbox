import * as THREE from "three";

function makeSoftDot() {
  const size = 64;
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d");
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.35, "rgba(255,255,255,0.5)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class Funnel {
  constructor(scene, count = 2600) {
    this.count = count;
    // h, radius factor, angle, speed jitter
    this.data = new Float32Array(count * 4);
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const low = [0.46, 0.42, 0.37];
    const high = [0.86, 0.88, 0.9];

    for (let i = 0; i < count; i++) {
      const dust = Math.random() < 0.18;
      const h = dust ? Math.random() * 0.05 : Math.random() * 1.1;
      const rFactor = dust ? 0.9 + Math.random() * 1.1 : 0.2 + Math.pow(Math.random(), 1.5) * 1.05;
      this.data[i * 4] = h;
      this.data[i * 4 + 1] = rFactor;
      this.data[i * 4 + 2] = Math.random() * Math.PI * 2;
      this.data[i * 4 + 3] = 0.65 + Math.random() * 0.7;

      const k = Math.min(1, h * 1.4);
      colors[i * 3] = low[0] + (high[0] - low[0]) * k;
      colors[i * 3 + 1] = low[1] + (high[1] - low[1]) * k;
      colors[i * 3 + 2] = low[2] + (high[2] - low[2]) * k;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    this.material = new THREE.PointsMaterial({
      size: 1.1,
      map: makeSoftDot(),
      transparent: true,
      opacity: 0.6,
      depthWrite: false,
      vertexColors: true,
      sizeAttenuation: true,
    });
    this.points = new THREE.Points(geometry, this.material);
    this.points.frustumCulled = false;
    scene.add(this.points);

    this.cloud = new THREE.Mesh(
      new THREE.SphereGeometry(1, 24, 12),
      new THREE.MeshLambertMaterial({ color: 0x59636f, transparent: true, opacity: 0.95 })
    );
    scene.add(this.cloud);
  }

  update(dt, tornado) {
    const p = tornado.tuning;
    const t = tornado.time;
    const pos = this.points.geometry.attributes.position.array;
    const d = this.data;
    const riseRate = 0.05 + (p.wind / 65) * 0.11;

    for (let i = 0; i < this.count; i++) {
      const o = i * 4;
      let h = d[o] + dt * riseRate * d[o + 3];
      let rFactor = d[o + 1];
      let angle = d[o + 2];
      if (h > 1.12) {
        h = Math.random() * 0.03;
        rFactor = 0.2 + Math.pow(Math.random(), 1.5) * 1.05;
        angle = Math.random() * Math.PI * 2;
        d[o + 1] = rFactor;
      }
      const y = h * p.height;
      const Rr = tornado.radiusAt(y) * rFactor;
      angle += (dt * p.wind * (0.5 + 0.5 * p.strength) * d[o + 3] * 0.75) / Math.max(Rr, 1.5);
      angle += Math.sin(t * 1.3 + h * 9.0 + i) * dt * p.turbulence * 0.6;
      const sway = 0.04 + p.turbulence * 0.05;
      const swayX = Math.sin(t * 0.8 + h * 5.0) * Rr * sway;
      const swayZ = Math.cos(t * 0.7 + h * 4.0) * Rr * sway;
      pos[i * 3] = tornado.x + Math.cos(angle) * Rr + swayX;
      pos[i * 3 + 1] = y + 0.1;
      pos[i * 3 + 2] = tornado.z + Math.sin(angle) * Rr + swayZ;
      d[o] = h;
      d[o + 2] = angle;
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    this.material.size = Math.max(0.7, 0.45 + p.radius * 0.06);
    this.material.opacity = 0.32 + Math.min(0.4, p.strength * 0.25);

    // Storm cloud cap above the funnel.
    this.cloud.position.set(tornado.x, p.height * 1.06, tornado.z);
    const topR = tornado.radiusAt(p.height) * 1.9;
    this.cloud.scale.set(topR, Math.max(4, p.height * 0.11), topR);
    this.cloud.rotation.y = t * 0.03;
  }
}
