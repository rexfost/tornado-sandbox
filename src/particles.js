import * as THREE from "three";

// Shared value-noise toolkit for the funnel and storm shaders.
const NOISE_GLSL = /* glsl */ `
  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float fbm2(vec2 p) {
    return 0.62 * vnoise(p) + 0.38 * vnoise(p * 2.07 + vec2(17.1, 9.2));
  }

  float fbm3(vec2 p) {
    float v = 0.5 * vnoise(p);
    p = p * 2.03 + vec2(17.1, 9.2);
    v += 0.28 * vnoise(p);
    p = p * 2.11 + vec2(5.3, 23.7);
    v += 0.15 * vnoise(p);
    return v;
  }

  float fbm4(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * vnoise(p);
      p = p * 2.03 + vec2(17.1, 9.2);
      a *= 0.5;
    }
    return v;
  }
`;

const FUNNEL_VERTEX = /* glsl */ `
  uniform float uTime;
  uniform float uHeight;
  uniform float uRadius;
  uniform float uTurb;
  uniform float uFlare;
  uniform float uScale;
  uniform vec3 uCenter;

  varying vec3 vWorld;
  varying vec2 vCyl;
  varying vec3 vRadial;

  void main() {
    float h = position.y;
    float ang = atan(position.z, position.x);

    // Same profile as Tornado.radiusAt, with a dusty flare at the ground.
    float radius = uRadius * (1.0 + 1.35 * pow(h, 1.3));
    radius *= 1.0 + uFlare * exp(-h * 24.0);

    float wob = sin(uTime * 1.9 + h * 17.0 + ang * 3.0)
              + 0.6 * sin(uTime * 2.7 - h * 11.0 + ang * 5.0);
    radius *= 1.0 + wob * 0.04 * uTurb * (0.35 + h);
    radius *= uScale;

    float swayX = sin(uTime * 0.8 + h * 5.0) * radius * (0.04 + 0.07 * h);
    float swayZ = cos(uTime * 0.7 + h * 4.0) * radius * (0.04 + 0.07 * h);

    vec3 wp = vec3(
      uCenter.x + cos(ang) * radius + swayX,
      h * uHeight,
      uCenter.z + sin(ang) * radius + swayZ
    );

    vWorld = wp;
    vCyl = vec2(ang / 6.2831853, h);
    vRadial = vec3(cos(ang), 0.0, sin(ang));

    gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
  }
`;

const FUNNEL_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uSpin;
  uniform float uOpacity;
  uniform float uSeed;
  uniform vec3 uSunDir;
  uniform vec3 uLow;
  uniform vec3 uHigh;

  varying vec3 vWorld;
  varying vec2 vCyl;
  varying vec3 vRadial;

  ${NOISE_GLSL}

  void main() {
    float ang = vCyl.x * 6.2831853;
    float h = vCyl.y;

    // Swirl faster near the ground where the funnel is narrow.
    float spin = uTime * uSpin * 1.25 / (0.45 + h * 1.25);
    float a1 = ang + spin + uSeed;

    // Seamless around the circumference: noise sampled on a circle with a
    // helical shear so the streaks spiral upward.
    vec2 c1 = vec2(cos(a1), sin(a1)) * 1.9 + vec2(h * 9.0 - uTime * 0.55, 3.7 + uSeed);
    float n1 = fbm3(c1);

    float a2 = ang * 2.0 + spin * 1.35 + uSeed * 2.3;
    vec2 c2 = vec2(cos(a2), sin(a2)) * 1.35 + vec2(-uTime * 0.35 + h * 5.0, 12.1 + h * 8.0);
    float n2 = fbm2(c2);

    float pattern = n1 * 0.68 + n2 * 0.32;
    float streak = smoothstep(0.30, 0.74, pattern);

    float a3 = a1 * 3.0 - uTime * 0.4;
    vec2 c3 = vec2(cos(a3), sin(a3)) * 2.2 + vec2(h * 24.0, -uTime * 0.9);
    float wisp = vnoise(c3);

    // Fake volume: optically thick through the middle, soft at the silhouette.
    vec3 viewDir = normalize(cameraPosition - vWorld);
    float facing = abs(dot(normalize(vRadial), viewDir));
    float thick = smoothstep(0.0, 0.55, facing);

    float bottom = smoothstep(0.0, 0.04, h);
    float top = 1.0 - smoothstep(0.84, 1.0, h);

    float alpha = uOpacity * thick * bottom * top;
    alpha *= mix(0.26, 1.0, streak);
    alpha *= 0.82 + 0.36 * wisp;

    vec3 col = mix(uLow, uHigh, smoothstep(0.0, 0.62, h));
    col *= 0.68 + 0.55 * streak;
    col *= 0.86 + 0.28 * dot(vRadial, uSunDir);
    col *= 0.92 + 0.16 * wisp;

    gl_FragColor = vec4(col, clamp(alpha, 0.0, 1.0));
    #include <colorspace_fragment>
  }
`;

const CLOUD_VERTEX = /* glsl */ `
  uniform float uTime;
  uniform float uHeight;
  uniform float uDrop;
  uniform float uSigma;
  uniform vec2 uTornado;

  varying vec3 vWorld;
  varying float vWall;

  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);

    float d = distance(wp.xz, uTornado);
    float wall = exp(-(d * d) / (uSigma * uSigma));

    // Lumpy cloud base; the lowering hugs the tornado as a wall cloud.
    float lumps = sin(wp.x * 0.06 + uTime * 0.25) * cos(wp.z * 0.052 - uTime * 0.20);
    lumps += 0.65 * sin(wp.x * 0.14 - uTime * 0.33 + wp.z * 0.09);
    lumps += 0.40 * sin(wp.z * 0.23 + uTime * 0.30) * cos(wp.x * 0.19 - uTime * 0.24);
    wp.y = uHeight - uDrop * wall + lumps * (1.3 + 5.0 * wall) + 1.5;

    vWorld = wp.xyz;
    vWall = wall;

    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const CLOUD_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uSwirl;
  uniform float uCoverage;
  uniform vec2 uTornado;
  uniform vec3 uDark;
  uniform vec3 uMid;
  uniform vec3 uLight;

  varying vec3 vWorld;
  varying float vWall;

  ${NOISE_GLSL}

  void main() {
    vec2 xz = vWorld.xz;
    vec2 rel = xz - uTornado;

    // Mesocyclone: the storm body slowly rotates, shearing with distance.
    float sw = uSwirl * uTime / (1.0 + length(rel) * 0.0035);
    float cs = cos(sw);
    float sn = sin(sw);
    vec2 rr = vec2(cs * rel.x - sn * rel.y, sn * rel.x + cs * rel.y);
    vec2 p = (uTornado + rr) * 0.0062 + vec2(uTime * 0.012, uTime * 0.007);

    vec2 wq = vec2(
      vnoise(p + vec2(0.0, 3.1)),
      vnoise(p + vec2(7.3, 1.7) + vec2(uTime * 0.016, 0.0))
    );
    vec2 q = p * 1.9 + wq * 2.4;

    float density = fbm4(q + vec2(11.0, 5.0));
    float detail = 0.62 * vnoise(q * 3.5 + wq * 3.0 + vec2(uTime * 0.04, 7.0))
                 + 0.38 * vnoise(q * 8.0 - wq * 2.0 + vec2(0.0, uTime * 0.05 + 2.0));

    float d = density * 0.86 + detail * 0.24 + vWall * 0.24 - 0.09;
    float cover = smoothstep(uCoverage, uCoverage + 0.16, d);

    // Dissolve into the horizon haze near the edge of the storm.
    float r = length(xz);
    float edge = 1.0 - smoothstep(430.0, 580.0, r);

    vec3 col = mix(uLight, uMid, smoothstep(uCoverage - 0.04, uCoverage + 0.16, d));
    col = mix(col, uDark, smoothstep(uCoverage + 0.12, uCoverage + 0.34, d));
    // Wall cloud: darker, with a faint green cast like a hail-loaded updraft.
    col = mix(col, uDark * vec3(0.86, 0.97, 0.94), vWall * 0.55);
    col *= 0.58 + 0.80 * detail;

    gl_FragColor = vec4(col, cover * edge * 0.97);
    #include <colorspace_fragment>
  }
`;

// Concentric shader shells that make up the funnel, outermost first.
const SHELLS = [
  { scale: 1.08, opacity: 0.48, spin: 0.72, flare: 0.65, seed: 11.7, turb: 1.6, low: 0x80735f, high: 0xccd4dc },
  { scale: 0.86, opacity: 0.76, spin: 1.0, flare: 0.25, seed: 4.3, turb: 1.0, low: 0x695f53, high: 0xb0b8c1 },
  { scale: 0.6, opacity: 0.95, spin: 1.35, flare: 0.0, seed: 27.9, turb: 0.6, low: 0x484138, high: 0x86909b },
];

// Horizontal direction toward the sun, used for fake side lighting.
const SUN_DIR = new THREE.Vector3(0.85, 0, 0.53);

export class Storm {
  constructor(scene) {
    this.time = 0;
    this.shells = [];

    const geometry = new THREE.CylinderGeometry(1, 1, 1, 64, 80, true);
    geometry.translate(0, 0.5, 0);

    SHELLS.forEach((cfg, i) => {
      const material = new THREE.ShaderMaterial({
        vertexShader: FUNNEL_VERTEX,
        fragmentShader: FUNNEL_FRAGMENT,
        uniforms: {
          uTime: { value: 0 },
          uHeight: { value: 42 },
          uRadius: { value: 7 },
          uTurb: { value: 1 },
          uFlare: { value: cfg.flare },
          uScale: { value: cfg.scale },
          uCenter: { value: new THREE.Vector3() },
          uSpin: { value: cfg.spin },
          uOpacity: { value: cfg.opacity },
          uSeed: { value: cfg.seed },
          uSunDir: { value: SUN_DIR },
          uLow: { value: new THREE.Color(cfg.low) },
          uHigh: { value: new THREE.Color(cfg.high) },
        },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(geometry, material);
      mesh.frustumCulled = false;
      mesh.renderOrder = 2 + i; // outer veil first, dense core last
      scene.add(mesh);
      this.shells.push({ ...cfg, mesh, material });
    });

    const cloudGeometry = new THREE.PlaneGeometry(1200, 1200, 150, 150);
    cloudGeometry.rotateX(-Math.PI / 2);

    this.cloud = new THREE.Mesh(
      cloudGeometry,
      new THREE.ShaderMaterial({
        vertexShader: CLOUD_VERTEX,
        fragmentShader: CLOUD_FRAGMENT,
        uniforms: {
          uTime: { value: 0 },
          uHeight: { value: 42 },
          uDrop: { value: 12 },
          uSigma: { value: 26 },
          uSwirl: { value: 0.16 },
          uCoverage: { value: 0.38 },
          uTornado: { value: new THREE.Vector2() },
          uDark: { value: new THREE.Color(0x202632) },
          uMid: { value: new THREE.Color(0x434d5b) },
          uLight: { value: new THREE.Color(0x939eab) },
        },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    this.cloud.frustumCulled = false;
    this.cloud.renderOrder = 0; // draw the deck before the funnel layers
    scene.add(this.cloud);
  }

  update(dt, tornado) {
    this.time += dt;
    const p = tornado.tuning;
    const t = this.time;

    const windFactor = 0.45 + 0.55 * Math.min(1.6, p.wind / 34);

    for (const s of this.shells) {
      const u = s.material.uniforms;
      u.uTime.value = t;
      u.uHeight.value = p.height;
      u.uRadius.value = p.radius;
      u.uTurb.value = p.turbulence * s.turb;
      u.uCenter.value.set(tornado.x, 0, tornado.z);
      u.uSpin.value = s.spin * windFactor * (0.75 + 0.25 * p.strength);
      u.uOpacity.value = s.opacity * (0.82 + 0.18 * Math.min(1.5, p.strength));
    }

    const topRadius = tornado.radiusAt(p.height);
    const c = this.cloud.material.uniforms;
    c.uTime.value = t;
    c.uHeight.value = p.height;
    c.uDrop.value = 7 + p.height * 0.18;
    c.uSigma.value = Math.max(20, topRadius * 1.1 + 10);
    c.uSwirl.value = 0.08 + Math.min(1.5, p.wind / 70) * 0.16 + p.turbulence * 0.03;
    c.uTornado.value.set(tornado.x, tornado.z);
  }
}
