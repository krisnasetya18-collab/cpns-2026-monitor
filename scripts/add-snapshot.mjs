#!/usr/bin/env node
// Menambah snapshot statistik pelamar baru dari rilis BKN @bkngoidofficial.
// Pemakaian:
//   node scripts/add-snapshot.mjs <berkas.json>
//   node scripts/add-snapshot.mjs --json '<json>' --offline
// Format berkas/JSON:
// {
//   "waktuData": "2026-12-21T12:30:00+07:00",
//   "waktuLabel": "21 Desember 2026, 12.30 WIB",
//   "sumber": { "nama": "BKN @bkngoidofficial via ...", "url": "https://..." },
//   "sumberLain": [ { "nama": "...", "url": "https://..." } ],   // opsional
//   "catatan": "...",                                             // opsional
//   "nasional": { "pelamar": 3000000, "submit": 2500000 },
//   "rows": { "kemenhut": { "pelamar": 470000, "submit": 360000 }, ... }  // key = key di instansi.json
// }

import { readFile, writeFile, rename } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RELEASES = path.join(ROOT, 'public', 'data', 'releases', 'applicants-releases.json');

function fail(msg) { console.error('GAGAL: ' + msg); process.exit(1); }

const argv = process.argv.slice(2);
let input = null, offline = false;
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === '--offline') offline = true;
  else if (argv[i] === '--json') input = JSON.parse(argv[++i] || 'null');
  else input = JSON.parse(await readFile(argv[i], 'utf8'));
}
if (!input) fail('beri berkas JSON atau --json \'<json>\'');

const rawText = await readFile(RELEASES, 'utf8');
const file = JSON.parse(rawText);
const releases = Array.isArray(file.releases) ? file.releases : [];
const waktu = new Date(input.waktuData);
if (Number.isNaN(waktu.getTime())) fail('waktuData tidak valid (pakai ISO 8601, contoh 2026-12-21T12:30:00+07:00)');
const last = releases[releases.length - 1];
if (last && waktu.getTime() <= new Date(last.waktuData).getTime()) fail(`waktuData harus lebih baru dari rilis terakhir (${last.waktuLabel})`);

const rel = {
  id: input.id || waktu.toISOString().slice(0, 16).replace(/[-:T]/g, '').replace(/(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})/, '$1-$2-$3-$4$5'),
  waktuData: input.waktuData,
  waktuLabel: input.waktuLabel,
  resmi: input.resmi === true,
  statusLabel: input.statusLabel || 'Rilis BKN @bkngoidofficial (disalin dari pemberitaan)',
  sumber: input.sumber,
  sumberLain: input.sumberLain || [],
  catatan: input.catatan || '',
  nasional: input.nasional,
  rows: input.rows
};
if (releases.some(r => r.id === rel.id)) fail(`id "${rel.id}" sudah ada`);

releases.push(rel);
const tmp = `${RELEASES}.tmp-${process.pid}`;
await writeFile(tmp, JSON.stringify({ ...file, releases }, null, 2) + '\n', 'utf8');
await rename(tmp, RELEASES);
console.log(`Snapshot ${rel.id} (${rel.waktuLabel}) ditambahkan ke berkas rilis.`);

try {
  execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'sync.mjs'), ...(offline ? ['--offline'] : [])], { stdio: 'inherit' });
} catch {
  // sync sudah mencetak alasan validasi; kembalikan berkas rilis supaya data tidak setengah jadi
  console.error('Validasi sinkronisasi gagal. Berkas rilis dikembalikan ke keadaan sebelumnya.');
  releases.pop();
  await writeFile(RELEASES, rawText, 'utf8');
  process.exit(1);
}
