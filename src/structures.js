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
const Z_WALL = D / 2 - T / 2; // centre plane of front/back walls (2.92)
const X_WALL = W / 2 - T / 2; // centre plane of side/gable walls (3.92)
const SIDE_LEN = D - 2 * T; // 5.68 between front and back walls
const INNER_X = W / 2 - T; // 3.84 inner face of the gable walls
const INNER_Z = D / 2 - T; // 2.84 inner face of the front/back walls
const ROW = 0.7; // exterior siding panel height (4 rows = 2.8 m)
const ROWS = 4;
const ROW_Y = (r) => FLOOR + (r + 0.5) * ROW;
const WIN_W = 1.1;
const WIN_H = 1.4;
const FLOOR_TH = 0.07;
const FLOOR_TOP = FLOOR + FLOOR_TH; // 0.42 walking surface
const PART_H = 2.6;
const PART_T = 0.1;
const ROOF_SLOPE = ROOF_RISE / (D / 2 + OVERHANG); // 0.5429
const ROOF_TOP_RIDGE = RIDGE_Y + 0.096; // top surface at the ridge

// Wind-resistance ratings: local wind speed (m/s) at which an anchored piece
// tears loose. Tuned against the EF presets:
//   EF0 peels nothing; EF1 only rattles a few window panes, sills and trim;
//   EF2 strips roofs, porch, doors and glass, plus patches of wall near the
//   core edge; EF3 and up flatten the house down to its foundation.
const SIDING_DENSITY = 55;
const BRICK_DENSITY = 130;
const RES = {
  foundation: 1e9,
  glass: 26,
  trim: 26.5,
  sill: 27,
  porchRoof: 27.5,
  ridge: 28,
  roof: 29,
  door: 30,
  porchPost: 33,
  gable: 39,
  corner: 39.5,
  header: 39.5,
  wall: 45,
  lamp: 46,
  chimneyCap: 30,
  chimney: 47.5,
  rug: 47.5,
  partition: 49,
  blanket: 49.5,
  floor: 52,
  furniture: 53,
};

const STYLES = [
  { siding: 0xcdc7b6, trim: 0xf1eee4, roof: 0x565a62, door: 0x7d3527, brick: 0x9e5c46, porch: true, chimney: true, floor: 0xa9794d, interior: 0xdad2c0, sofa: 0x6b8598, blanket: 0x9a6a4e, rug: 0x9d4b3d },
  { siding: 0xb8c4c9, trim: 0xf4f2ea, roof: 0x6e4638, door: 0x30465a, brick: 0x8f523e, porch: true, chimney: false, floor: 0x9c7248, interior: 0xd6d6cf, sofa: 0x7a7f5c, blanket: 0x51657d, rug: 0x3f5a70 },
  { siding: 0xd8cfb8, trim: 0xffffff, roof: 0x4d5157, door: 0x2f513c, brick: 0xa3644a, porch: false, chimney: true, floor: 0xb0895c, interior: 0xe0d9c8, sofa: 0x8c5a4b, blanket: 0x5f7352, rug: 0xb48a4a },
  { siding: 0xc2a98d, trim: 0xf0eadb, roof: 0x5c3f33, door: 0x5a2c28, brick: 0x96563f, porch: true, chimney: true, floor: 0x8f663f, interior: 0xd8ccb4, sofa: 0x5f6f7f, blanket: 0xa8763f, rug: 0x7c3b34 },
  { siding: 0xa9b3a4, trim: 0xf2f0e8, roof: 0x4a4b50, door: 0x8a5a22, brick: 0x9b5d48, porch: false, chimney: false, floor: 0xa67f56, interior: 0xdcd9cc, sofa: 0x6f7a88, blanket: 0x8d5b4a, rug: 0x4f6a5c },
  { siding: 0x9e5c46, trim: 0xf4f1ea, roof: 0x5a5d64, door: 0x2d3a46, brick: 0x9e5c46, porch: true, chimney: true, brickWalls: true, floor: 0x9a7046, interior: 0xded7c7, sofa: 0x7b6a5a, blanket: 0x445c73, rug: 0x8c3f35 },
];

const CONCRETE = 0x8b877f;
const GLASS_COLOR = 0xffffff; // the pattern shader supplies the glazing and sash colours
const OAK = 0x7a5638;
const DARK_WOOD = 0x6b4a2f;
const CABINET = 0xb9b3a2;
const STONE = 0xcfc9bd;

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
// depth pokes outward from its centre plane. Local +Z is the outward face,
// which is what the siding and brick patterns rely on.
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

// Subtract intervals (door/window openings) from the solid runs of a wall row.
function wallSegments(uMin, uMax, cuts) {
  let segs = [[uMin, uMax]];
  for (const [c0, c1] of cuts) {
    const next = [];
    for (const [a, b] of segs) {
      if (c1 <= a || c0 >= b) {
        next.push([a, b]);
        continue;
      }
      if (c0 > a + 0.02) next.push([a, c0]);
      if (c1 < b - 0.02) next.push([c1, b]);
    }
    segs = next;
  }
  return segs;
}

// Split a solid run into equal panels no wider than maxW.
function panelRun(a, b, maxW) {
  const len = b - a;
  const n = Math.max(1, Math.ceil(len / maxW - 1e-6));
  const pw = len / n;
  const out = [];
  for (let i = 0; i < n; i++) out.push([a + i * pw, a + (i + 1) * pw]);
  return out;
}

// One wall: 4 rows of small siding panels with openings cut out of the grid.
function addWallGrid(ctx, wall, uMin, uMax, openings) {
  const dens = ctx.wallDensity;
  for (let r = 0; r < ROWS; r++) {
    const cuts = [];
    for (const o of openings) if (r >= o.r0 && r <= o.r1) cuts.push([o.u0, o.u1]);
    for (const [a, b] of wallSegments(uMin, uMax, cuts)) {
      for (const [p0, p1] of panelRun(a, b, 1.4)) {
        const pw = p1 - p0;
        if (pw < 0.12) continue;
        wallPiece(ctx, wall, (p0 + p1) / 2, ROW_Y(r), 0, pw, ROW, T, {
          ...ctx.wallSpec,
          mass: pw * ROW * T * dens,
          resistance: RES.wall,
        });
      }
    }
  }
}

// Four separate glazing panes (each draws its own white sash border) and a
// projecting timber sill. Rows 1-2 of the siding grid are left open for it.
function addWindow(ctx, wall, u) {
  const yMid = FLOOR + 1.5 * ROW; // 1.75
  for (const sy of [-1, 1]) {
    for (const sx of [-1, 1]) {
      wallPiece(ctx, wall, u + sx * 0.277, yMid + sy * 0.35, 0.045, 0.525, 0.675, 0.03, {
        color: GLASS_COLOR,
        pattern: PATTERN.GLASS,
        mass: 5,
        resistance: RES.glass,
        restitution: 0.05,
        friction: 0.35,
        kind: "glass",
      });
    }
  }
  wallPiece(ctx, wall, u, FLOOR + ROW - 0.045, 0.085, WIN_W + 0.18, 0.09, 0.24, {
    color: ctx.style.trim,
    pattern: PATTERN.PLAIN,
    mass: 3.2,
    resistance: RES.sill,
    friction: 0.6,
    kind: "trim",
  });
}

function addDoor(ctx) {
  const wall = WALLS.front;
  const style = ctx.style;
  const doorH = 2.08;
  wallPiece(ctx, wall, 0, FLOOR + doorH / 2, 0.03, 1.0, doorH, 0.07, {
    color: style.door,
    pattern: PATTERN.WOOD,
    mass: 30,
    resistance: RES.door,
    kind: "door",
  });
  const trim = { color: style.trim, pattern: PATTERN.PLAIN, kind: "trim", friction: 0.6 };
  for (const s of [-1, 1]) {
    wallPiece(ctx, wall, s * 0.545, FLOOR + 1.05, 0.075, 0.09, 2.1, 0.05, {
      ...trim,
      mass: 2.5,
      resistance: RES.trim,
    });
  }
  wallPiece(ctx, wall, 0, FLOOR + 2.145, 0.075, 1.18, 0.09, 0.05, {
    ...trim,
    mass: 2.4,
    resistance: RES.trim,
  });
  // Door knob.
  wallPiece(ctx, wall, 0.38, FLOOR + 1.02, 0.085, 0.07, 0.07, 0.09, {
    color: 0xc9a24b,
    pattern: PATTERN.PLAIN,
    mass: 0.4,
    resistance: RES.door,
    kind: "trim",
  });
}

function addWalls(ctx) {
  const win = (u) => ({ u0: u - WIN_W / 2, u1: u + WIN_W / 2, r0: 1, r1: 2 });
  const door = { u0: -0.55, u1: 0.55, r0: 0, r1: 2 };

  // Long walls under the eaves: two windows each and the front door.
  addWallGrid(ctx, WALLS.front, -W / 2, W / 2, [win(-2.35), door, win(2.35)]);
  addWallGrid(ctx, WALLS.back, -W / 2, W / 2, [win(-2.35), win(2.35)]);
  // Gable ends: one window centered on each side.
  addWallGrid(ctx, WALLS.left, -SIDE_LEN / 2, SIDE_LEN / 2, [win(0)]);
  addWallGrid(ctx, WALLS.right, -SIDE_LEN / 2, SIDE_LEN / 2, [win(0)]);

  addDoor(ctx);
  addWindow(ctx, WALLS.front, -2.35);
  addWindow(ctx, WALLS.front, 2.35);
  addWindow(ctx, WALLS.back, -2.35);
  addWindow(ctx, WALLS.back, 2.35);
  addWindow(ctx, WALLS.left, 0);
  addWindow(ctx, WALLS.right, 0);

  // Top plates close the gap between the long walls and the eaves.
  for (const wall of [WALLS.front, WALLS.back]) {
    wallPiece(ctx, wall, 0, WALL_TOP + 0.12, 0, W, 0.24, T, {
      ...ctx.wallSpec,
      mass: W * 0.24 * T * ctx.wallDensity,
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

// Gable ends: thin horizontal siding courses stacked under the roof. Each
// course is wide enough that its bottom corners tuck against the roof
// underside while its top corners stay just under the roof's top surface, so
// the stepped wall never pokes through the roof or leaves a see-through gap.
const GABLE_COURSES = 11;
const GABLE_COURSE_H = 0.175; // matches one clapboard course (ROW / 4)

function addGables(ctx) {
  const { wallSpec, style } = ctx;
  const dens = ctx.wallDensity;
  for (const side of [1, -1]) {
    const ry = (side * Math.PI) / 2; // local +Z points outward
    for (let k = 0; k < GABLE_COURSES; k++) {
      const y0 = WALL_TOP + k * GABLE_COURSE_H;
      const h = GABLE_COURSE_H;
      const halfW = Math.min(SIDE_LEN / 2, (ROOF_TOP_RIDGE - h - y0) / ROOF_SLOPE);
      const w = halfW * 2;
      if (w < 0.1) continue;
      // Split each course into small panels so the gable breaks apart like
      // the walls below it instead of coming off in long strips.
      const n = Math.max(1, Math.ceil(w / 1.35 - 1e-6));
      const pw = w / n;
      for (let i = 0; i < n; i++) {
        place(ctx, {
          x: side * X_WALL,
          y: y0 + h / 2,
          z: (i - (n - 1) / 2) * pw,
          sx: pw - 0.004,
          sy: h,
          sz: T,
          ry,
          ...wallSpec,
          mass: pw * h * T * dens,
          resistance: RES.gable,
        });
      }
    }
    // Attic vent louvre in the middle of the gable.
    place(ctx, {
      x: side * (X_WALL + T / 2 + 0.025),
      y: WALL_TOP + 0.52,
      z: 0,
      sx: 0.62,
      sy: 0.42,
      sz: 0.05,
      ry,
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
  const sinT = Math.sin(theta);
  const cosT = Math.cos(theta);
  const halfThick = 0.055;
  const totalW = W + GABLE_OVERHANG * 2; // 8.9
  const cols = 4;
  const slopeRows = 2;
  const pw = totalW / cols;
  const plen = len / slopeRows;

  for (const side of [1, -1]) {
    for (let i = 0; i < cols; i++) {
      for (let j = 0; j < slopeRows; j++) {
        const d = (j + 0.5) * plen;
        place(ctx, {
          x: (i - (cols - 1) / 2) * pw,
          y: RIDGE_Y - sinT * d + halfThick * cosT,
          z: side * (cosT * d + halfThick * sinT),
          sx: pw - 0.012,
          sy: halfThick * 2,
          sz: plen - 0.012,
          rx: side * theta,
          color: style.roof,
          pattern: PATTERN.SHINGLE,
          mass: 85,
          resistance: RES.roof,
          restitution: 0.06,
          friction: 0.72,
          kind: "roof",
        });
      }
    }
  }

  // Ridge cap in three pieces.
  const capW = (totalW + 0.1) / 3;
  for (let i = 0; i < 3; i++) {
    place(ctx, {
      x: (i - 1) * capW,
      y: RIDGE_Y + 0.15,
      z: 0,
      sx: capW,
      sy: 0.15,
      sz: 0.38,
      color: style.roof,
      pattern: PATTERN.SHINGLE,
      mass: 15,
      resistance: RES.ridge,
      friction: 0.7,
      kind: "roof",
    });
  }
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
    resistance: RES.chimneyCap,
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
  // Low step up to the stoop.
  place(ctx, {
    x: 0,
    y: 0.055,
    z: D / 2 + 1.65,
    sx: 1.5,
    sy: 0.11,
    sz: 0.5,
    color: CONCRETE,
    pattern: PATTERN.PLAIN,
    mass: 400,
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
  // Beam across the posts.
  place(ctx, {
    x: 0,
    y: 2.82,
    z: 4.25,
    sx: 2.42,
    sy: 0.14,
    sz: 0.14,
    color: style.trim,
    pattern: PATTERN.PLAIN,
    mass: 8,
    resistance: RES.porchPost,
    kind: "post",
  });
  // Gently pitched porch roof in two panels, tucked against the wall face.
  for (const s of [-1, 1]) {
    place(ctx, {
      x: s * 0.73,
      y: 2.99,
      z: 3.84,
      sx: 1.43,
      sy: 0.12,
      sz: 1.62,
      rx: 0.12,
      color: style.roof,
      pattern: PATTERN.SHINGLE,
      mass: 15,
      resistance: RES.porchRoof,
      restitution: 0.06,
      friction: 0.7,
      kind: "roof",
    });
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
  if (!ctx.style.porch) {
    // Small concrete door step.
    place(ctx, {
      x: 0,
      y: 0.11,
      z: D / 2 + 0.45,
      sx: 1.6,
      sy: 0.22,
      sz: 0.9,
      color: CONCRETE,
      pattern: PATTERN.PLAIN,
      mass: 500,
      resistance: RES.foundation,
      friction: 0.85,
      restitution: 0.04,
      kind: "foundation",
    });
  }
}

// Timber floor boards: 4 x 3 panels laid over the slab inside the walls.
function addFloor(ctx) {
  const cols = 4;
  const rows = 3;
  const pw = (INNER_X * 2) / cols;
  const pd = (INNER_Z * 2) / rows;
  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < rows; j++) {
      place(ctx, {
        x: -INNER_X + (i + 0.5) * pw,
        y: FLOOR + FLOOR_TH / 2,
        z: -INNER_Z + (j + 0.5) * pd,
        sx: pw - 0.004,
        sy: FLOOR_TH,
        sz: pd - 0.004,
        color: ctx.style.floor,
        pattern: PATTERN.FLOOR,
        mass: 110,
        resistance: RES.floor,
        friction: 0.75,
        restitution: 0.05,
        kind: "floor",
      });
    }
  }
}

// Interior drywall partitions in 3 rows of 0.867 m, with door openings left
// open for the bottom two rows and a header panel above.
function addPartitionWall(ctx, alongX, fixed, aMin, aMax, cuts, rows) {
  const rowH = PART_H / rows;
  const color = ctx.style.interior;
  for (let r = 0; r < rows; r++) {
    const cutsR = [];
    for (const c of cuts) if (r >= c.r0 && r <= c.r1) cutsR.push([c.a0, c.a1]);
    const y = FLOOR_TOP + (r + 0.5) * rowH;
    for (const [a, b] of wallSegments(aMin, aMax, cutsR)) {
      for (const [p0, p1] of panelRun(a, b, 1.5)) {
        const pw = p1 - p0;
        if (pw < 0.14) continue;
        const c = (p0 + p1) / 2;
        const geom = alongX
          ? { x: c, y, z: fixed, sx: pw - 0.003, sy: rowH - 0.003, sz: PART_T }
          : { x: fixed, y, z: c, sx: PART_T, sy: rowH - 0.003, sz: pw - 0.003 };
        place(ctx, {
          ...geom,
          color,
          pattern: PATTERN.PLASTER,
          mass: pw * rowH * PART_T * 420,
          resistance: RES.partition,
          friction: 0.65,
          kind: "wall",
        });
      }
    }
  }
}

function addPartitions(ctx) {
  // Wall along Z at x = 0.5 splitting the long right-hand room off; doorway
  // at z in [0.2, 1.1].
  addPartitionWall(ctx, false, 0.5, -INNER_Z, INNER_Z, [{ a0: 0.2, a1: 1.1, r0: 0, r1: 1 }], 3);
  // Wall along X at z = -0.4 separating the back-left bedroom from the
  // living room; doorway at x in [-2.25, -1.35].
  addPartitionWall(ctx, true, -0.4, -INNER_X, 0.45, [{ a0: -2.25, a1: -1.35, r0: 0, r1: 1 }], 3);
}

// ── Furniture ───────────────────────────────────────────────────────────
// All pieces are anchored to the house until the wind beats their rating,
// positioned by the height of their underside (y0) so they stack cleanly.
function furn(ctx, x, y0, z, sx, sy, sz, spec) {
  place(ctx, {
    x,
    y: y0 + sy / 2,
    z,
    sx,
    sy,
    sz,
    color: spec.color,
    pattern: spec.pattern ?? PATTERN.PLAIN,
    mass: spec.mass ?? 12,
    resistance: spec.resistance ?? RES.furniture,
    friction: spec.friction ?? 0.7,
    restitution: spec.restitution ?? 0.08,
    kind: spec.kind ?? "furniture",
    rx: spec.rx,
  });
}

function addFurniture(ctx) {
  const { style } = ctx;
  const B = FLOOR_TOP; // 0.42

  // ── Back-left bedroom (x -3.84..0.45, z -2.84..-0.45) ──
  furn(ctx, -2.65, B, -1.8, 1.45, 0.26, 1.95, { color: DARK_WOOD, pattern: PATTERN.WOOD, mass: 32 });
  furn(ctx, -2.65, B + 0.26, -1.8, 1.36, 0.2, 1.86, { color: 0xe9e3d5, pattern: PATTERN.FABRIC, mass: 28 });
  furn(ctx, -2.65, B + 0.46, -1.4, 1.42, 0.055, 1.12, {
    color: style.blanket,
    pattern: PATTERN.FABRIC,
    mass: 6,
    resistance: RES.blanket,
  });
  furn(ctx, -2.65, B + 0.46, -2.56, 0.75, 0.12, 0.34, { color: 0xf4f1e8, pattern: PATTERN.FABRIC, mass: 2.5 });
  // Nightstand, lamp.
  furn(ctx, -1.6, B, -2.55, 0.5, 0.52, 0.42, { color: OAK, pattern: PATTERN.WOOD, mass: 14 });
  furn(ctx, -1.6, B + 0.52, -2.55, 0.14, 0.3, 0.14, { color: 0x3d3b3a, mass: 2, resistance: RES.lamp, kind: "trim" });
  furn(ctx, -1.6, B + 0.82, -2.55, 0.3, 0.22, 0.3, {
    color: 0xf0e3c2,
    pattern: PATTERN.FABRIC,
    mass: 1,
    resistance: RES.lamp,
    kind: "trim",
  });
  // Dresser against the bedroom side of the partition.
  furn(ctx, -0.6, B, -0.75, 1.0, 0.82, 0.42, { color: OAK, pattern: PATTERN.WOOD, mass: 30 });

  // ── Front-left living room (x -3.84..0.45, z -0.35..2.84) ──
  // Sofa along the left wall: back, seat, two arms, two seat cushions.
  furn(ctx, -3.71, B, 1.35, 0.22, 0.62, 2.0, { color: style.sofa, pattern: PATTERN.FABRIC, mass: 18 });
  furn(ctx, -3.29, B, 1.35, 0.62, 0.4, 1.64, { color: style.sofa, pattern: PATTERN.FABRIC, mass: 26 });
  furn(ctx, -3.29, B, 0.44, 0.62, 0.58, 0.18, { color: style.sofa, pattern: PATTERN.FABRIC, mass: 8 });
  furn(ctx, -3.29, B, 2.26, 0.62, 0.58, 0.18, { color: style.sofa, pattern: PATTERN.FABRIC, mass: 8 });
  furn(ctx, -3.29, B + 0.4, 0.94, 0.56, 0.11, 0.78, { color: style.sofa, pattern: PATTERN.FABRIC, mass: 5 });
  furn(ctx, -3.29, B + 0.4, 1.76, 0.56, 0.11, 0.78, { color: style.sofa, pattern: PATTERN.FABRIC, mass: 5 });
  // Rug with the coffee table standing on it.
  furn(ctx, -1.98, B, 1.35, 2.0, 0.03, 1.5, {
    color: style.rug,
    pattern: PATTERN.RUG,
    mass: 6,
    resistance: RES.rug,
    friction: 0.8,
  });
  const rugTop = B + 0.03;
  furn(ctx, -1.98, rugTop + 0.36, 1.35, 0.9, 0.06, 0.55, { color: DARK_WOOD, pattern: PATTERN.WOOD, mass: 10 });
  for (const s of [-1, 1]) {
    furn(ctx, -1.98 + s * 0.36, rugTop, 1.35, 0.05, 0.36, 0.46, { color: DARK_WOOD, pattern: PATTERN.WOOD, mass: 3 });
  }
  // TV stand and TV against the partition; TV stand sits left of the doorway.
  furn(ctx, -2.95, B, -0.15, 1.2, 0.5, 0.4, { color: 0x5a3d28, pattern: PATTERN.WOOD, mass: 22 });
  furn(ctx, -2.95, B + 0.5, -0.17, 0.95, 0.55, 0.06, { color: 0x1b1d20, mass: 9 });
  // Bookshelf right of the doorway.
  furn(ctx, -0.05, B, -0.18, 0.8, 1.85, 0.3, { color: DARK_WOOD, pattern: PATTERN.WOOD, mass: 38 });

  // ── Right-hand room: kitchen along the back wall, dining set up front ──
  for (const x of [1.3, 2.3]) {
    furn(ctx, x, B, -2.52, 1.0, 0.86, 0.6, { color: CABINET, mass: 38 });
    furn(ctx, x, B + 0.86, -2.5, 1.03, 0.05, 0.66, { color: STONE, mass: 22 });
  }
  furn(ctx, 1.3, B + 1.33, -2.65, 1.1, 0.65, 0.34, { color: CABINET, pattern: PATTERN.WOOD, mass: 16 });
  // Fridge in the back-right corner.
  furn(ctx, 3.36, B, -2.44, 0.8, 1.85, 0.76, { color: 0xc9cdd0, mass: 75 });
  // Dining table: top on two slab legs.
  furn(ctx, 2.25, B + 0.7, 1.15, 1.25, 0.06, 0.8, { color: OAK, pattern: PATTERN.WOOD, mass: 18 });
  for (const s of [-1, 1]) {
    furn(ctx, 2.25 + s * 0.5, B, 1.15, 0.06, 0.7, 0.66, { color: OAK, pattern: PATTERN.WOOD, mass: 5 });
  }
  // Two simple block chairs facing the table.
  for (const [cz, dir] of [
    [0.42, -1],
    [1.88, 1],
  ]) {
    furn(ctx, 2.25, B, cz, 0.36, 0.44, 0.36, { color: OAK, pattern: PATTERN.WOOD, mass: 6 });
    furn(ctx, 2.25, B + 0.44, cz, 0.46, 0.06, 0.44, { color: OAK, pattern: PATTERN.WOOD, mass: 3 });
    furn(ctx, 2.25, B + 0.44, cz + dir * 0.25, 0.46, 0.5, 0.05, { color: OAK, pattern: PATTERN.WOOD, mass: 4 });
  }
}

export function buildHouse(physics, debris, cx, cz, rotation = 0, styleIndex = null) {
  // Conservative piece budget per house so the instance buffer never overflows.
  if (physics.bodies.length + 300 > WORLD.maxBodies) return null;
  const style = STYLES[styleIndex == null ? (Math.random() * STYLES.length) | 0 : styleIndex % STYLES.length];
  const ctx = makeContext(physics, debris, cx, cz, rotation, style);
  addFoundation(ctx);
  addFloor(ctx);
  addPartitions(ctx);
  addWalls(ctx);
  addGables(ctx);
  addRoof(ctx);
  addFurniture(ctx);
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
