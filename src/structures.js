import * as THREE from "three";
import { WORLD } from "./config.js";
import { createBody } from "./physics.js";
import { PATTERN } from "./debris.js";

// ── House dimensions (metres) ───────────────────────────────────────────
const W = 8; // along local X
const D = 6; // along local Z (front faces +Z)
const T = 0.16; // wall thickness
const FOUND_H = 0.35; // concrete slab height
const WALL_H = 2.8;
const FLOOR = FOUND_H;
const WALL_TOP = FLOOR + WALL_H; // 3.15
const ROOF_RISE = 1.9;
const RIDGE_Y = WALL_TOP + ROOF_RISE; // 5.05
const OVERHANG = 0.5; // eave overhang past the walls
const GABLE_OVERHANG = 0.45; // roof overhang at the gable ends
const Z_WALL = D / 2 - T / 2; // centre plane of front/back walls
const X_WALL = W / 2 - T / 2; // centre plane of side walls
const SIDE_LEN = D - 2 * T;
const WIN_H = 1.2;

// Material properties: density of the wall build-up (kg per m³ of panel) sets
// realistic-looking panel masses; resistance is the wind speed (m/s) at which
// the piece tears loose. Tuned so EF0 peels trim and glass, EF2 strips roofs
// and walls, and EF4–EF5 flatten everything down to the foundation.
const SIDING_DENSITY = 55;
const BRICK_DENSITY = 130;
const RES = {
  foundation: 1e9,
  wall: 17,
  header: 16,
  gable: 14,
  corner: 15.5,
  glass: 6.5,
  trim: 8.5,
  door: 10.5,
  roof: 10.5,
  ridge: 9.5,
  chimney: 16.5,
  porchRoof: 8.5,
  porchPost: 13.5,
};

const STYLES = [
  { siding: 0xcdc7b6, trim: 0xf1eee4, roof: 0x565a62, door: 0x7d3527, brick: 0x9e5c46, porch: true, chimney: true },
  { siding: 0xb8c4c9, trim: 0xf4f2ea, roof: 0x6e4638, door: 0x30465a, brick: 0x8f523e, porch: true, chimney: false },
  { siding: 0xd8cfb8, trim: 0xffffff, roof: 0x4d5157, door: 0x2f513c, brick: 0xa3644a, porch: false, chimney: true },
  { siding: 0xc2a98d, trim: 0xf0eadb, roof: 0x5c3f33, door: 0x5a2c28, brick: 0x96563f, porch: true, chimney: true },
  { siding: 0xa9b3a4, trim: 0xf2f0e8, roof: 0x4a4b50, door: 0x8a5a22, brick: 0x9b5d48, porch: false, chimney: false },
  { siding: 0x9e5c46, trim: 0xf4f1ea, roof: 0x5a5d64, door: 0x2d3a46, brick: 0x9e5c46, porch: true, chimney: true, brickWalls: true },
];

const CONCRETE = 0x8b877f;
const GLASS_COLOR = 0xffffff; // pattern shader supplies the glazing colour

const Y_AXIS = new THREE.Vector3(0, 1, 0);
const _localQ = new THREE.Quaternion();
const _euler = new THREE.Euler();

function makeContext(physics, debris, cx, cz, rotation, style) {
  return {
    physics,
    debris,
    cx,
    cz,
    cos: Math.cos(rotation),
    sin: Math.sin(rotation),
    qYaw: new THREE.Quaternion().setFromAxisAngle(Y_AXIS, -rotation),
    style,
    wallDensity: style.brickWalls ? BRICK_DENSITY : SIDING_DENSITY,
    wallSpec: {
      color: style.siding,
      pattern: style.brickWalls ? PATTERN.BRICK : PATTERN.SIDING,
    },
  };
}

// Place a piece given in house-local coordinates (origin at the centre of
// the footprint on the ground) with an optional local-frame rotation.
function place(ctx, o) {
  const { cx, cz, cos, sin, qYaw } = ctx;
  const pos = new THREE.Vector3(cx + o.x * cos - o.z * sin, o.y, cz + o.x * sin + o.z * cos);
  let quat = qYaw;
  if (o.rx || o.ry || o.rz) {
    _euler.set(o.rx || 0, o.ry || 0, o.rz || 0);
    quat = _localQ.setFromEuler(_euler).premultiply(qYaw).clone();
  } else {
    quat = qYaw;
  }
  const body = createBody({
    pos,
    quat,
    half: new THREE.Vector3(o.sx / 2, o.sy / 2, o.sz / 2),
    mass: o.mass,
    color: o.color,
    held: true,
    resistance: o.resistance,
    restitution: o.restitution ?? 0.1,
    friction: o.friction ?? 0.65,
    kind: o.kind ?? "piece",
  });
  const index = ctx.physics.add(body).id;
  ctx.debris.setColor(index, o.color);
  ctx.debris.setPattern(index, o.pattern ?? PATTERN.PLAIN);
  return body;
}

// Walls are described in their own 2D frame: u runs along the wall and
// depth pokes outward from its centre plane. Each map returns the local
// (x, z) inside the house for a point on that wall.
const WALLS = {
  front: { yaw: 0, map: (u, d) => [u, Z_WALL + d] },
  back: { yaw: Math.PI, map: (u, d) => [-u, -Z_WALL - d] },
  right: { yaw: Math.PI / 2, map: (u, d) => [X_WALL + d, -u] },
  left: { yaw: -Math.PI / 2, map: (u, d) => [-X_WALL - d, u] },
};

function wallPiece(ctx, wall, u, y, depth, su, sy, thick, spec) {
  const [x, z] = wall.map(u, depth);
  return place(ctx, { x, y, z, sx: su, sy, sz: thick, ry: wall.yaw, ...spec });
}

function addWindow(ctx, wall, u, bay, winW) {
  const sideW = (bay - winW) / 2;
  const yBot = FLOOR + 0.95;
  const yTop = yBot + WIN_H;
  const yMid = yBot + WIN_H / 2;
  const dens = ctx.wallDensity;
  const { wallSpec, style } = ctx;

  // Wall strips flanking the opening.
  for (const s of [-1, 1]) {
    wallPiece(ctx, wall, u + s * (winW / 2 + sideW / 2), FLOOR + WALL_H / 2, 0, sideW, WALL_H, T, {
      ...wallSpec,
      mass: sideW * WALL_H * T * dens,
      resistance: RES.wall,
    });
  }
  // Panel below the sill and header above the opening.
  wallPiece(ctx, wall, u, FLOOR + 0.95 / 2, 0, winW, 0.95, T, {
    ...wallSpec,
    mass: winW * 0.95 * T * dens,
    resistance: RES.wall,
  });
  const hdrH = WALL_TOP - yTop;
  wallPiece(ctx, wall, u, yTop + hdrH / 2, 0, winW, hdrH, T, {
    ...wallSpec,
    mass: winW * hdrH * T * dens,
    resistance: RES.header,
  });
  // Glazing, set slightly back into the opening.
  wallPiece(ctx, wall, u, yMid, 0.045, winW - 0.03, WIN_H - 0.03, 0.035, {
    color: GLASS_COLOR,
    pattern: PATTERN.GLASS,
    mass: 15,
    resistance: RES.glass,
    restitution: 0.05,
    friction: 0.35,
    kind: "glass",
  });
  // Cross mullions and the projecting sill board.
  const trim = { color: style.trim, pattern: PATTERN.PLAIN, kind: "trim", friction: 0.6 };
  wallPiece(ctx, wall, u, yMid, 0.075, 0.055, WIN_H, 0.05, { ...trim, mass: 1.6, resistance: RES.trim });
  wallPiece(ctx, wall, u, yMid, 0.075, winW, 0.055, 0.05, { ...trim, mass: 1.8, resistance: RES.trim });
  wallPiece(ctx, wall, u, yBot - 0.045, 0.085, winW + 0.16, 0.09, 0.24, { ...trim, mass: 3.2, resistance: 12 });
}

function addDoor(ctx, wall, u, bay) {
  const doorW = 0.98;
  const doorH = 2.16;
  const sideW = (bay - doorW) / 2;
  const dens = ctx.wallDensity;
  const { wallSpec, style } = ctx;

  const hdrH = WALL_TOP - (FLOOR + doorH);
  wallPiece(ctx, wall, u, FLOOR + doorH + hdrH / 2, 0, bay, hdrH, T, {
    ...wallSpec,
    mass: bay * hdrH * T * dens,
    resistance: RES.header,
  });
  // Narrow wall strips beside the door.
  for (const s of [-1, 1]) {
    wallPiece(ctx, wall, u + s * (doorW / 2 + sideW / 2), FLOOR + doorH / 2, 0, sideW, doorH, T, {
      ...wallSpec,
      mass: sideW * doorH * T * dens,
      resistance: RES.wall,
    });
  }
  // Timber door slab.
  wallPiece(ctx, wall, u, FLOOR + doorH / 2, 0.03, doorW, doorH, 0.07, {
    color: style.door,
    pattern: PATTERN.WOOD,
    mass: 34,
    resistance: RES.door,
    kind: "door",
  });
  // Door casing: two jambs and a head.
  const trim = { color: style.trim, pattern: PATTERN.PLAIN, kind: "trim", friction: 0.6 };
  for (const s of [-1, 1]) {
    wallPiece(ctx, wall, u + s * (doorW / 2 + 0.045), FLOOR + doorH / 2, 0.075, 0.09, doorH, 0.05, {
      ...trim,
      mass: 2.6,
      resistance: RES.trim,
    });
  }
  wallPiece(ctx, wall, u, FLOOR + doorH + 0.045, 0.075, doorW + 0.18, 0.09, 0.05, {
    ...trim,
    mass: 2.4,
    resistance: RES.trim,
  });
}

// Gable walls sit on the short ends (x = ±X_WALL) because the ridge runs
// along X. Each strip's width follows the roof triangle at its top edge so
// the stepped wall stays tucked under the roof planes.
const GABLE_STRIPS = [
  { w: 5.25, h: 0.475 },
  { w: 3.5, h: 0.475 },
  { w: 1.75, h: 0.475 },
  { w: 0.5, h: 0.33 },
];

function addGables(ctx) {
  const { wallSpec, style } = ctx;
  for (const side of [1, -1]) {
    let bottom = WALL_TOP;
    for (const strip of GABLE_STRIPS) {
      const y = bottom + strip.h / 2;
      place(ctx, {
        x: side * X_WALL,
        y,
        z: 0,
        sx: T,
        sy: strip.h,
        sz: strip.w,
        ...wallSpec,
        mass: strip.w * strip.h * T * ctx.wallDensity,
        resistance: RES.gable,
      });
      bottom += strip.h;
    }
    // Attic vent louvre in the lower gable.
    place(ctx, {
      x: side * (X_WALL + T / 2 + 0.03),
      y: WALL_TOP + 0.34,
      z: 0,
      sx: 0.62,
      sy: 0.46,
      sz: 0.05,
      ry: Math.PI / 2,
      color: style.trim,
      pattern: PATTERN.WOOD,
      mass: 3,
      resistance: RES.trim,
      kind: "trim",
    });
  }
}

function addRoof(ctx) {
  const { style } = ctx;
  const run = D / 2 + OVERHANG;
  const len = Math.hypot(run, ROOF_RISE);
  const theta = Math.atan2(ROOF_RISE, run);
  const halfThick = 0.07;
  const roofY = RIDGE_Y - ROOF_RISE / 2 + halfThick * Math.cos(theta);
  const roofZ = run / 2 + halfThick * Math.sin(theta);
  const panelW = (W + GABLE_OVERHANG * 2) / 3;

  for (const side of [1, -1]) {
    for (let i = 0; i < 3; i++) {
      place(ctx, {
        x: (i - 1) * panelW,
        y: roofY,
        z: side * roofZ,
        sx: panelW - 0.02,
        sy: halfThick * 2,
        sz: len,
        rx: side * theta,
        color: style.roof,
        pattern: PATTERN.SHINGLE,
        mass: 55,
        resistance: RES.roof,
        restitution: 0.06,
        friction: 0.72,
        kind: "roof",
      });
    }
  }

  // Ridge cap.
  place(ctx, {
    x: 0,
    y: RIDGE_Y + 0.15,
    z: 0,
    sx: W + GABLE_OVERHANG * 2 + 0.1,
    sy: 0.15,
    sz: 0.38,
    color: style.roof,
    pattern: PATTERN.SHINGLE,
    mass: 14,
    resistance: RES.ridge,
    friction: 0.7,
    kind: "roof",
  });
}

function addChimney(ctx) {
  const { style } = ctx;
  const x = 2.3;
  const z = -1.0;
  place(ctx, {
    x,
    y: 5.35,
    z,
    sx: 0.74,
    sy: 1.8,
    sz: 0.74,
    color: style.brick,
    pattern: PATTERN.BRICK,
    mass: 210,
    resistance: RES.chimney,
    friction: 0.7,
    kind: "chimney",
  });
  place(ctx, {
    x,
    y: 6.31,
    z,
    sx: 0.9,
    sy: 0.12,
    sz: 0.9,
    color: CONCRETE,
    pattern: PATTERN.PLAIN,
    mass: 14,
    resistance: 10.5,
    kind: "masonry",
  });
}

function addPorch(ctx) {
  const { style } = ctx;
  // Concrete stoop in front of the door.
  place(ctx, {
    x: 0,
    y: 0.125,
    z: D / 2 + 0.7,
    sx: 2.7,
    sy: 0.25,
    sz: 1.4,
    color: CONCRETE,
    pattern: PATTERN.PLAIN,
    mass: 3000,
    resistance: RES.foundation,
    friction: 0.85,
    restitution: 0.04,
    kind: "foundation",
  });
  // Two timber posts holding the porch roof.
  for (const s of [-1, 1]) {
    place(ctx, {
      x: s * 1.08,
      y: 1.56,
      z: 4.25,
      sx: 0.13,
      sy: 2.62,
      sz: 0.13,
      color: style.trim,
      pattern: PATTERN.PLAIN,
      mass: 10,
      resistance: RES.porchPost,
      kind: "post",
    });
  }
  // Gently pitched porch roof, tucked just in front of the wall face.
  place(ctx, {
    x: 0,
    y: 2.98,
    z: 3.82,
    sx: 2.9,
    sy: 0.12,
    sz: 1.62,
    rx: 0.12,
    color: style.roof,
    pattern: PATTERN.SHINGLE,
    mass: 30,
    resistance: RES.porchRoof,
    restitution: 0.06,
    friction: 0.7,
    kind: "roof",
  });
}

function addWalls(ctx) {
  const wallSpec = ctx.wallSpec;
  const dens = ctx.wallDensity;

  // Front and back: five bays of 1.6 m.
  const bayX = W / 5;
  for (const wall of [WALLS.front, WALLS.back]) {
    for (let i = 0; i < 5; i++) {
      const u = (i - 2) * bayX;
      if (i === 2 && wall === WALLS.front) {
        addDoor(ctx, wall, u, bayX);
      } else if (i === 1 || i === 3) {
        addWindow(ctx, wall, u, bayX, 1.0);
      } else {
        wallPiece(ctx, wall, u, FLOOR + WALL_H / 2, 0, bayX, WALL_H, T, {
          ...wallSpec,
          mass: bayX * WALL_H * T * dens,
          resistance: RES.wall,
        });
      }
    }
  }

  // Side walls: three bays between the front and back walls.
  const bayZ = SIDE_LEN / 3;
  for (const wall of [WALLS.left, WALLS.right]) {
    for (let i = 0; i < 3; i++) {
      const u = (i - 1) * bayZ;
      if (i === 1) {
        addWindow(ctx, wall, u, bayZ, 1.0);
      } else {
        wallPiece(ctx, wall, u, FLOOR + WALL_H / 2, 0, bayZ, WALL_H, T, {
          ...wallSpec,
          mass: bayZ * WALL_H * T * dens,
          resistance: RES.wall,
        });
      }
    }
  }

  // Top plates fill the gap between the front/back walls and the eaves.
  for (const wall of [WALLS.front, WALLS.back]) {
    wallPiece(ctx, wall, 0, WALL_TOP + 0.12, 0, W, 0.24, T, {
      ...wallSpec,
      mass: W * 0.24 * T * dens,
      resistance: RES.header,
    });
  }

  // Corner boards cover the seams between the walls.
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      place(ctx, {
        x: sx * (W / 2 - 0.06),
        y: FLOOR + WALL_H / 2,
        z: sz * (D / 2 - 0.06),
        sx: 0.24,
        sy: WALL_H,
        sz: 0.24,
        color: ctx.style.trim,
        pattern: PATTERN.PLAIN,
        mass: 7,
        resistance: RES.corner,
        kind: "trim",
      });
    }
  }
}

function addFoundation(ctx) {
  place(ctx, {
    x: 0,
    y: FOUND_H / 2,
    z: 0,
    sx: W + 0.5,
    sy: FOUND_H,
    sz: D + 0.5,
    color: CONCRETE,
    pattern: PATTERN.PLAIN,
    mass: 4000,
    resistance: RES.foundation,
    friction: 0.85,
    restitution: 0.04,
    kind: "foundation",
  });
}

export function buildHouse(physics, debris, cx, cz, rotation = 0, styleIndex = null) {
  // Rough piece budget per house so the instance buffer never overflows.
  if (physics.bodies.length + 110 > WORLD.maxBodies) return null;
  const style = STYLES[styleIndex == null ? (Math.random() * STYLES.length) | 0 : styleIndex % STYLES.length];
  const ctx = makeContext(physics, debris, cx, cz, rotation, style);
  addFoundation(ctx);
  addWalls(ctx);
  addGables(ctx);
  addRoof(ctx);
  if (style.chimney) addChimney(ctx);
  if (style.porch) addPorch(ctx);
  return ctx;
}

export const DEFAULT_HOUSES = [
  [-27, -19, 0.1, 0],
  [-12, -31, -0.25, 1],
  [13, -28, 0.2, 2],
  [30, -16, -0.1, 3],
  [-32, 11, 0.35, 4],
  [-16, 20, 0.05, 5],
  [12, 24, -0.2, 1],
  [29, 13, 0.15, 0],
];

export function buildNeighborhood(physics, debris) {
  for (const [x, z, rot, style] of DEFAULT_HOUSES) buildHouse(physics, debris, x, z, rot, style);
}
