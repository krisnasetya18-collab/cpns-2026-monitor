#!/usr/bin/env node
// Membuat ikon PNG PWA tanpa pustaka luar (encoder PNG memakai zlib bawaan Node).
import { deflateSync } from 'node:zlib';
import { writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'public', 'icons');

function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td), 0);
  return Buffer.concat([len, td, crc]);
}
function encodePng(w, h, rgba) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0;
    rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))
  ]);
}

// Gambar: latar gelap membulat, tiga batang grafik kuning-hijau, garis tren.
function drawIcon(size, { maskable = false } = {}) {
  const px = Buffer.alloc(size * size * 4);
  const S = size;
  const full = maskable; // maskable: latar penuh tanpa sudut membulat
  const radius = S * 0.22;
  const inRounded = (x, y) => {
    if (full) return true;
    const r = radius;
    const cx = Math.min(Math.max(x, r), S - r), cy = Math.min(Math.max(y, r), S - r);
    return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
  };
  const rect = (x0, y0, x1, y1) => (x, y) => x >= x0 && x < x1 && y >= y0 && y < y1;
  const circle = (cx, cy, r) => (x, y) => (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
  const s = S / 100;
  const pad = full ? 0 : 26; // area aman maskable
  const bars = full
    ? [rect(24 * s, 58 * s, 38 * s, 80 * s), rect(43 * s, 42 * s, 57 * s, 80 * s), rect(62 * s, 28 * s, 76 * s, 80 * s)]
    : [rect(pad * s + 8 * s, 58 * s, pad * s + 22 * s, 80 * s), rect(pad * s + 27 * s, 42 * s, pad * s + 41 * s, 80 * s), rect(pad * s + 46 * s, 28 * s, pad * s + 60 * s, 80 * s)];
  const dots = [circle(pad * s + 15 * s, 48 * s, 5.5 * s), circle(pad * s + 34 * s, 36 * s, 5.5 * s), circle(pad * s + 53 * s, 22 * s, 5.5 * s)];
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const i = (y * S + x) * 4;
      if (!inRounded(x + 0.5, y + 0.5)) { px[i + 3] = 0; continue; }
      // latar gradasi gelap
      const t = (x / S) * 0.5 + (y / S) * 0.5;
      let r = Math.round(13 + 8 * (1 - t)), g = Math.round(22 + 10 * (1 - t)), b = Math.round(40 + 18 * (1 - t));
      let a = 255;
      if (dots.some((fn) => fn(x + 0.5, y + 0.5))) { r = 56; g = 224; b = 165; }
      else if (bars.some((fn) => fn(x + 0.5, y + 0.5))) {
        const top = (y - 28 * s) / (52 * s);
        r = 255; g = Math.round(210 - 60 * Math.max(0, Math.min(1, top))); b = Math.round(63 - 20 * Math.max(0, Math.min(1, top)));
      }
      px[i] = r; px[i + 1] = g; px[i + 2] = b; px[i + 3] = a;
    }
  }
  return encodePng(S, S, px);
}

await mkdir(OUT, { recursive: true });
const files = [
  ['icon-192.png', 192, {}], ['icon-512.png', 512, {}], ['icon-maskable-512.png', 512, { maskable: true }],
  ['apple-touch-icon.png', 180, { maskable: true }], ['favicon-32.png', 32, {}]
];
for (const [name, size, opt] of files) {
  await writeFile(path.join(OUT, name), drawIcon(size, opt));
  console.log('ikon dibuat:', name, size);
}
