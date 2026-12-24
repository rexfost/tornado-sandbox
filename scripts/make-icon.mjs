// Generates build/icon.png and build/icon.ico (256x256) with no image dependencies.
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const SIZE = 256;
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outDir = path.join(root, "build");
fs.mkdirSync(outDir, { recursive: true });

function crc32(buf) {
  let crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    let c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}

function encodePng(width, height, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }

  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", idat),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

// ── Draw ────────────────────────────────────────────────
const rgba = Buffer.alloc(SIZE * SIZE * 4);
const px = (x, y, r, g, b, a) => {
  if (x < 0 || y < 0 || x >= SIZE || y >= SIZE) return;
  const i = (y * SIZE + x) * 4;
  const sa = Math.max(0, Math.min(1, a));
  if (sa <= 0) return;
  const da = rgba[i + 3] / 255;
  const outA = sa + da * (1 - sa);
  rgba[i] = Math.round(((r * sa + (rgba[i] / 255) * da * (1 - sa)) / outA) * 255);
  rgba[i + 1] = Math.round(((g * sa + (rgba[i + 1] / 255) * da * (1 - sa)) / outA) * 255);
  rgba[i + 2] = Math.round(((b * sa + (rgba[i + 2] / 255) * da * (1 - sa)) / outA) * 255);
  rgba[i + 3] = Math.round(outA * 255);
};

// Cloud cap.
for (let y = 10; y < 74; y++) {
  for (let x = 8; x < 248; x++) {
    const dx = (x - 128) / 112;
    const dy = (y - 40) / 28;
    const d = Math.sqrt(dx * dx + dy * dy);
    const cov = Math.max(0, Math.min(1, (1 - d) * 14));
    if (cov <= 0) continue;
    const shade = 0.34 + 0.16 * (1 - Math.abs(dy)) + 0.05 * Math.sin(x * 0.11 + y * 0.07);
    px(x, y, shade * 0.82, shade * 0.9, shade * 1.05, cov * 0.97);
  }
}

// Funnel body (wide at the top, narrow at the bottom, swaying).
for (let y = 26; y < 236; y++) {
  const t = (y - 26) / 210;
  const half = 10 + 98 * Math.pow(1 - t, 1.6);
  const cx = 128 + Math.sin(t * 5.0 + 0.5) * 12 * (1 - t * 0.4);
  for (let x = 0; x < SIZE; x++) {
    const d = (x - cx) / half;
    if (Math.abs(d) > 1.04) continue;
    const edge = Math.max(0, Math.min(1, (1.04 - Math.abs(d)) * half * 0.55));
    const band = 0.5 + 0.5 * Math.sin(d * 3.4 + t * 10.5);
    const brightness = 0.74 + 0.26 * band;
    // White at the top fading to warm amber at the base.
    const r = (0.93 + (0.95 - 0.93) * t) * brightness;
    const g = (0.95 + (0.66 - 0.95) * t) * brightness;
    const b = (0.98 + (0.22 - 0.98) * t) * brightness;
    px(x, y, r, g, b, edge * 0.96);
  }
}

// Swirling debris specks.
const specks = [
  [58, 96, 6], [206, 118, 5], [84, 150, 4], [182, 168, 5],
  [72, 190, 4], [196, 74, 4], [34, 132, 3], [226, 156, 3],
];
for (const [sx, sy, sr] of specks) {
  for (let y = sy - sr - 1; y <= sy + sr + 1; y++) {
    for (let x = sx - sr - 1; x <= sx + sr + 1; x++) {
      const d = Math.hypot(x - sx, y - sy);
      const cov = Math.max(0, Math.min(1, (sr - d) * 0.9 + 0.4));
      px(x, y, 0.94, 0.72, 0.36, cov * 0.95);
    }
  }
}

const png = encodePng(SIZE, SIZE, rgba);
fs.writeFileSync(path.join(outDir, "icon.png"), png);

// ICO container with a single 256x256 PNG entry.
const header = Buffer.alloc(6);
header.writeUInt16LE(0, 0);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(1, 4);
const entry = Buffer.alloc(16);
entry[0] = 0; // 256px
entry[1] = 0;
entry[2] = 0;
entry[3] = 0;
entry.writeUInt16LE(1, 4);
entry.writeUInt16LE(32, 6);
entry.writeUInt32LE(png.length, 8);
entry.writeUInt32LE(22, 12);
fs.writeFileSync(path.join(outDir, "icon.ico"), Buffer.concat([header, entry, png]));

console.log("wrote build/icon.png and build/icon.ico");
