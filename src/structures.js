import * as THREE from "three";
import { createBody } from "./physics.js";

const BLOCK = 1.6;
const W = 4;
const D = 3;
const WALL_LEVELS = 3;

const WALL_COLORS = [0xc9bfa8, 0xbdb29a, 0xd6ccb6];
const ROOF_COLORS = [0x8a4a35, 0x7a4030, 0x96543c];
const GLASS_COLORS = [0x8fb8d0, 0x7ba7c2];

const RESISTANCE = {
  wall: 17,
  roof: 11,
  glass: 8,
};

function pick(arr) {
  return arr[(Math.random() * arr.length) | 0];
}

function addBlock(physics, debris, cx, cz, cos, sin, lx, ly, lz, color, resistance) {
  const body = createBody({
    pos: new THREE.Vector3(cx + lx * cos - lz * sin, ly, cz + lx * sin + lz * cos),
    half: BLOCK / 2,
    mass: 2.4,
    color,
    held: true,
    resistance,
    restitution: 0.15,
    kind: "block",
  });
  const index = physics.add(body).id;
  debris.setColor(index, color);
  return body;
}

export function buildHouse(physics, debris, cx, cz, rotation = 0) {
  const cos = Math.cos(rotation);
  const sin = Math.sin(rotation);
  const halfW = (W - 1) / 2;
  const halfD = (D - 1) / 2;

  for (let level = 0; level < WALL_LEVELS; level++) {
    for (let i = 0; i < W; i++) {
      for (let k = 0; k < D; k++) {
        const perimeter = i === 0 || i === W - 1 || k === 0 || k === D - 1;
        if (!perimeter) continue;
        // Door opening on the front wall.
        if (k === D - 1 && i === 1 && level < 2) continue;

        const isGlass =
          level === 1 && ((k === 0 && i === 1) || (i === 0 && k === 1) || (i === W - 1 && k === 1));
        const color = isGlass ? pick(GLASS_COLORS) : pick(WALL_COLORS);
        const resistance = isGlass ? RESISTANCE.glass : RESISTANCE.wall;
        const lx = (i - halfW) * BLOCK;
        const lz = (k - halfD) * BLOCK;
        const ly = level * BLOCK + BLOCK / 2;
        addBlock(physics, debris, cx, cz, cos, sin, lx, ly, lz, color, resistance);
      }
    }
  }

  // Stepped roof.
  for (let layer = 0; layer < 2; layer++) {
    for (let i = layer; i < W - layer; i++) {
      for (let k = layer; k < D - layer; k++) {
        const lx = (i - halfW) * BLOCK;
        const lz = (k - halfD) * BLOCK;
        const ly = (WALL_LEVELS + layer) * BLOCK + BLOCK / 2;
        addBlock(physics, debris, cx, cz, cos, sin, lx, ly, lz, pick(ROOF_COLORS), RESISTANCE.roof);
      }
    }
  }
}

export const DEFAULT_HOUSES = [
  [-27, -19, 0.1],
  [-12, -31, -0.25],
  [13, -28, 0.2],
  [30, -16, -0.1],
  [-32, 11, 0.35],
  [-16, 20, 0.05],
  [12, 24, -0.2],
  [29, 13, 0.15],
];

export function buildNeighborhood(physics, debris) {
  for (const [x, z, rot] of DEFAULT_HOUSES) buildHouse(physics, debris, x, z, rot);
}
