#!/usr/bin/env node
// Sinkronisasi data CPNS 2026 Monitor.
// - Formasi: diambil dari endpoint publik portal SSCASN BKN (api-rekrutmen.bkn.go.id).
// - Statistik pelamar: dibangun dari berkas rilis terverifikasi
//   public/data/releases/applicants-releases.json.
// Data lama TIDAK pernah ditimpa kalau data baru kosong/rusak (validasi dulu).
//
// Pemakaian:
//   node scripts/sync.mjs            -> ambil formasi + bangun statistik
//   node scripts/sync.mjs --offline  -> hanya bangun statistik dari berkas rilis
//   node scripts/sync.mjs --force-formasi -> tetap tulis formasi meski total turun >50%

import { readFile, writeFile, rename, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = path.join(ROOT, 'public', 'data');
const RELEASES = path.join(DATA, 'releases', 'applicants-releases.json');
const API_BASE = 'https://api-rekrutmen.bkn.go.id';
const EVENT_RE = /seleksi casn nasional\s+2026/i;
const args = new Set(process.argv.slice(2));
const OFFLINE = args.has('--offline');

const PROVINSI = [
  'ACEH', 'SUMATERA UTARA', 'SUMATERA BARAT', 'RIAU', 'JAMBI', 'BENGKULU', 'SUMATERA SELATAN',
  'KEPULAUAN BANGKA BELITUNG', 'KEPULAUAN RIAU', 'LAMPUNG', 'BANTEN', 'DKI JAKARTA', 'JAWA BARAT',
  'JAWA TENGAH', 'DI YOGYAKARTA', 'JAWA TIMUR', 'BALI', 'NUSA TENGGARA BARAT', 'NUSA TENGGARA TIMUR',
  'KALIMANTAN BARAT', 'KALIMANTAN TENGAH', 'KALIMANTAN SELATAN', 'KALIMANTAN TIMUR',
  'KALIMANTAN UTARA', 'SULAWESI UTARA', 'SULAWESI TENGAH', 'SULAWESI SELATAN', 'SULAWESI TENGGARA',
  'GORONTALO', 'SULAWESI BARAT', 'MALUKU', 'MALUKU UTARA', 'PAPUA', 'PAPUA BARAT', 'PAPUA SELATAN',
  'PAPUA TENGAH', 'PAPUA PEGUNUNGAN', 'PAPUA BARAT DAYA'
];
const PROV_ALIAS = {
  'DKI JAKARTA': ['DKI JAKARTA', 'JAKARTA PUSAT', 'JAKARTA SELATAN', 'JAKARTA UTARA', 'JAKARTA BARAT', 'JAKARTA TIMUR'],
  'DI YOGYAKARTA': ['DI YOGYAKARTA', 'DAERAH ISTIMEWA YOGYAKARTA', 'YOGYAKARTA', 'SLEMAN', 'BANTUL', 'GUNUNGKIDUL', 'KULON PROGO'],
  'KEPULAUAN BANGKA BELITUNG': ['KEPULAUAN BANGKA BELITUNG', 'BANGKA BELITUNG', 'BANGKA', 'BELITUNG'],
  'KEPULAUAN RIAU': ['KEPULAUAN RIAU', 'TANJUNG PINANG', 'BATAM', 'BINTAN'],
  'NUSA TENGGARA BARAT': ['NUSA TENGGARA BARAT', 'NTB', 'MATARAM'],
  'NUSA TENGGARA TIMUR': ['NUSA TENGGARA TIMUR', 'NTT', 'KUPANG'],
  'SUMATERA UTARA': ['SUMATERA UTARA', 'SUMATRA UTARA'],
  'SUMATERA BARAT': ['SUMATERA BARAT', 'SUMATRA BARAT'],
  'SUMATERA SELATAN': ['SUMATERA SELATAN', 'SUMATRA SELATAN'],
  'JAWA BARAT': ['JAWA BARAT', 'BANDUNG', 'BEKASI', 'BOGOR', 'DEPOK', 'CIREBON', 'TASIKMALAYA', 'GARUT', 'SUKABUMI', 'KARAWANG', 'SUBANG', 'INDRAMAYU', 'CIANJUR', 'PURWAKARTA', 'MAJALENGKA', 'KUNINGAN', 'CIAMIS', 'BANJAR', 'PANGANDARAN', 'SUMEDANG', 'CIKAMPEK'],
  'JAWA TENGAH': ['JAWA TENGAH', 'SEMARANG', 'SURAKARTA', 'SOLO', 'MAGELANG', 'PURWOKERTO', 'TEGAL', 'PEKALONGAN', 'KUDUS', 'JEPARA', 'PATI', 'BLORA', 'REMBANG', 'DEMAK', 'KENDAL', 'BATANG', 'PEMALANG', 'BREBES', 'CILACAP', 'BANYUMAS', 'PURBALINGGA', 'BANJARNEGARA', 'WONOSOBO', 'TEMANGGUNG', 'BOYOLALI', 'KLATEN', 'SUKOHARJO', 'KARANGANYAR', 'SRAGEN', 'GROBOGAN', 'KARANGANYAR', 'WONOGIRI', 'KEBUMEN', 'PURWOREJO', 'SALATIGA'],
  'JAWA TIMUR': ['JAWA TIMUR', 'SURABAYA', 'MALANG', 'SIDOARJO', 'GRESIK', 'PASURUAN', 'PROBOLINGGO', 'BANYUWANGI', 'JEMBER', 'MADIUN', 'KEDIRI', 'BLITAR', 'TULUNGAGUNG', 'TRENGGALEK', 'PONOROGO', 'MAGETAN', 'NGAWI', 'NGAJUK', 'BOJONEGORO', 'TUBAN', 'LAMONGAN', 'JOMBANG', 'MOJOKERTO', 'SITUBONDO', 'BONDOWOSO', 'LUMAJANG', 'BANGKALAN', 'SAMPANG', 'PAMEKASAN', 'SUMENEP', 'BATU'],
  'BANTEN': ['BANTEN', 'SERANG', 'CILEGON', 'TANGERANG', 'PANDEGLANG', 'LEBAK'],
  'BALI': ['BALI', 'DENPASAR', 'SINGARAJA', 'TABANAN', 'GIANYAR', 'KLUNGKUNG', 'BANGLI', 'KARANGASEM', 'BULELENG', 'JEMBRANA', 'BADUNG'],
  'KALIMANTAN TIMUR': ['KALIMANTAN TIMUR', 'SAMARINDA', 'BALIKPAPAN', 'BONTANG', 'BERAU', 'KUTAI'],
  'KALIMANTAN SELATAN': ['KALIMANTAN SELATAN', 'BANJARMASIN', 'BANJARBARU', 'TANAH LAUT', 'BATULICIN'],
  'SULAWESI SELATAN': ['SULAWESI SELATAN', 'MAKASSAR', 'PAREPARE', 'PALOPO', 'BONE', 'GOWA', 'MAROS', 'SINJAI', 'BULUKUMBA', 'BANTAENG', 'JENEPONTO', 'TAKALAR', 'PANGKEP', 'BARRU', 'SOPPENG', 'WAJO', 'SIDRAP', 'PINRANG', 'ENREKANG', 'LUWU', 'TANA TORAJA', 'TORAJA UTARA', 'LUWU UTARA', 'LUWU TIMUR', 'PALOPO'],
  'MALUKU': ['MALUKU', 'AMBON', 'TUAL', 'MASOHI'],
  'PAPUA': ['PAPUA', 'JAYAPURA', 'MERAUKE', 'MIMIKA', 'NABIRE'],
  'PAPUA BARAT': ['PAPUA BARAT', 'MANOKWARI', 'SORONG', 'FAKFAK', 'KAIMANA', 'WONDAMA', 'BINTUNI'],
  'PAPUA SELATAN': ['PAPUA SELATAN', 'MERAUKE', 'TANAH MERAH'],
  'KEPULAUAN RIAU': ['KEPULAUAN RIAU', 'BATAM', 'TANJUNG PINANG', 'BINTAN', 'KARIMUN', 'NATUNA', 'LINGGA', 'ANAMBAS'],
  'SULAWESI UTARA': ['SULAWESI UTARA', 'MANADO', 'BITUNG', 'TOMOHON', 'KOTAMOBAGU'],
  'SULAWESI TENGGARA': ['SULAWESI TENGGARA', 'KENDARI', 'BAUBAU', 'KOLAKA'],
  'SULAWESI TENGAH': ['SULAWESI TENGAH', 'PALU', 'POSO', 'LUWUK', 'TOLI-TOLI', 'MOROWALI'],
  'GORONTALO': ['GORONTALO'],
  'SULAWESI BARAT': ['SULAWESI BARAT', 'MAMUJU', 'MAJENE', 'POLEWALI', 'MAMASA', 'MAMASA'],
  'KALIMANTAN BARAT': ['KALIMANTAN BARAT', 'PONTIANAK', 'SINGKAWANG', 'SINTANG', 'KETAPANG'],
  'KALIMANTAN TENGAH': ['KALIMANTAN TENGAH', 'PALANGKA RAYA', 'SAMPIT', 'PANGKALAN BUN'],
  'KALIMANTAN UTARA': ['KALIMANTAN UTARA', 'TANJUNG SELOR', 'TARAKAN', 'NUNUKAN', 'MALINAU'],
  'MALUKU UTARA': ['MALUKU UTARA', 'TERNATE', 'TIDORE', 'SOFIFI'],
  'PAPUA TENGAH': ['PAPUA TENGAH', 'NABIRE', 'TIMIKA', 'ENAROTALI'],
  'PAPUA PEGUNUNGAN': ['PAPUA PEGUNUNGAN', 'JAYAWIJAYA', 'WAMENA'],
  'PAPUA BARAT DAYA': ['PAPUA BARAT DAYA', 'SORONG', 'RAJA AMPAT', 'TAMBRAUW', 'MAYBRAT', 'SOUTHWEST PAPUA'],
  'ACEH': ['ACEH', 'BANDA ACEH', 'LHOKSEUMAWE', 'LANGSA', 'SABANG', 'MEULABOH', 'TAKENGON', 'TAPAKTUAN', 'SIGLI', 'BIREUEN', 'CALANG', 'JANTHO'],
  'RIAU': ['RIAU', 'PEKANBARU', 'DUMAI', 'BENGKALIS', 'SIAK', 'KAMPAR', 'INDRAGIRI', 'KUALA KAMPAR', 'RENGAT', 'TELUK KUANTAN', 'PASIR PENGARAIAN'],
  'JAMBI': ['JAMBI', 'SUNGAIPENUH', 'MUARA BUNGO', 'BANGKO', 'MUARA BULIAN', 'KUALA TUNGKAL', 'SENGETI'],
  'BENGKULU': ['BENGKULU', 'CURUP', 'MANNA', 'ARGA MAKMUR', 'MUARA AMAN'],
  'LAMPUNG': ['LAMPUNG', 'BANDAR LAMPUNG', 'METRO', 'KALIANDA', 'KOTAAGUNG', 'LIWA', 'BLAMBANGAN UMPU', 'GUNUNG SUGIH', 'SUKADANA', 'MENGGALA', 'KOTABUMI'],
  'SUMATERA SELATAN': ['SUMATERA SELATAN', 'PALEMBANG', 'PRABUMULIH', 'PAGAR ALAM', 'LUBUKLINGGAU', 'KAYUAGUNG', 'BATURAJA', 'LAHAT', 'MUARA ENIM', 'SEKAYU', 'INDRALAYA', 'KAYU AGUNG'],
  'SUMATERA BARAT': ['SUMATERA BARAT', 'PADANG', 'BUKITTINGGI', 'PAYAKUMBUH', 'SOLOK', 'SAWAHLUNTO', 'PADANG PANJANG', 'PARIAMAN', 'PAINAN', 'LUBUK SIKAPING', 'BATUSANGKAR', 'SARILAMAK', 'MUARO'],
  'SUMATERA UTARA': ['SUMATERA UTARA', 'MEDAN', 'BINJAI', 'TEBING TINGGI', 'PEMATANGSIANTAR', 'TANJUNGBALAI', 'SIBOLGA', 'PADANGSIDEMPUAN', 'GUNUNGSITOLI', 'KISARAN', 'RANTAU PRAPAT', 'TARUTUNG', 'BALIGE', 'SIDIKALANG', 'SEI RAMPAH', 'LUBUK PAKAM', 'STABAT', 'TANJUNG BALAI']
};

function log(...a) { console.log(`[sync ${new Date().toISOString()}]`, ...a); }
function norm(s) { return String(s ?? '').toLowerCase().replace(/\s+/g, ' ').trim(); }

async function writeJsonAtomic(file, obj) {
  await mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp-${process.pid}`;
  await writeFile(tmp, JSON.stringify(obj), 'utf8');
  await rename(tmp, file);
}

async function readJson(file) {
  return JSON.parse(await readFile(file, 'utf8'));
}

// Kalau isi data sama dengan berkas sebelumnya, pertahankan generatedAt lama
// supaya git tidak mencatat commit palsu hanya karena jam berubah.
async function stableGeneratedAt(file, obj) {
  try {
    const prev = await readJson(file);
    if (prev && prev.generatedAt && JSON.stringify({ ...prev, generatedAt: '' }) === JSON.stringify({ ...obj, generatedAt: '' })) {
      obj.generatedAt = prev.generatedAt;
    }
  } catch { /* berkas belum ada / rusak: pakai generatedAt baru */ }
  return obj;
}

function detectProvinsi(lokasi) {
  const s = String(lokasi ?? '').toUpperCase();
  let best = null, bestIdx = Infinity;
  for (const prov of PROVINSI) {
    for (const alias of (PROV_ALIAS[prov] || [prov])) {
      const re = new RegExp(`(^|[^A-Z])${alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^A-Z]|$)`);
      const m = re.exec(s);
      if (m && m.index < bestIdx) { bestIdx = m.index; best = prov; }
    }
  }
  return best;
}

async function fetchJson(url, tries = 4) {
  let lastErr;
  for (let i = 1; i <= tries; i++) {
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 90000);
      const res = await fetch(url, {
        signal: ctrl.signal,
        headers: {
          'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
          'Accept': 'application/json',
          'Origin': 'https://sscasn.bkn.go.id',
          'Referer': 'https://sscasn.bkn.go.id/'
        }
      });
      clearTimeout(t);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      return json;
    } catch (e) {
      lastErr = e;
      log(`percobaan ${i}/${tries} gagal: ${e.message}`);
      await new Promise(r => setTimeout(r, 2500 * i));
    }
  }
  throw lastErr;
}

function trimText(s, max) {
  s = String(s ?? '').replace(/\s+/g, ' ').trim();
  return s.length > max ? s.slice(0, max - 1).trimEnd() + '…' : s;
}

async function syncFormasi(instansiList) {
  const aliasToKey = new Map();
  for (const ins of instansiList) for (const a of [ins.nama, ...(ins.aliases || [])]) aliasToKey.set(norm(a), ins.key);
  const byKey = new Map(instansiList.map(i => [i.key, i]));

  const outFile = path.join(DATA, 'formasi.json');
  let prev = null;
  if (existsSync(outFile)) { try { prev = await readJson(outFile); } catch { prev = null; } }

  let evRes;
  try {
    evRes = await fetchJson(`${API_BASE}/portal/api/event`);
  } catch (e) {
    log(`GAGAL mengambil daftar event SSCASN: ${e.message}. Data formasi lama dipertahankan.`);
    return false;
  }
  const events = evRes?.data;
  if (!Array.isArray(events)) { log('Respons daftar event tidak valid. Data formasi lama dipertahankan.'); return false; }
  const ev = events.find(e => EVENT_RE.test(e?.nama_event || ''));
  if (!ev) { log(`Event "Seleksi CASN Nasional 2026" tidak ditemukan. Event tersedia: ${events.map(e => e.nama_event).join(', ')}`); return false; }
  log(`event: ${ev.nama_event} (${ev.event_id})`);

  let spfRes;
  try {
    spfRes = await fetchJson(`${API_BASE}/portal/api/spf/${encodeURIComponent(ev.event_id)}`);
  } catch (e) {
    log(`GAGAL mengambil data formasi: ${e.message}. Data formasi lama dipertahankan.`);
    return false;
  }
  const raw = spfRes?.data;
  // ---------- VALIDASI ----------
  const fail = (msg) => { log(`VALIDASI GAGAL: ${msg}. Data formasi lama dipertahankan.`); return false; };
  if (spfRes?.error !== false || !Array.isArray(raw)) return fail('respons bukan array data yang valid');
  if (raw.length < 1000) return fail(`jumlah baris terlalu sedikit (${raw.length})`);
  const badRows = raw.filter(r => !r || !r.id || !r.instansi || !r.nama_jabatan || !(Number(r.jumlah) > 0));
  if (badRows.length > raw.length * 0.01) return fail(`${badRows.length} baris tidak lengkap`);
  const nonCpns = raw.filter(r => r.jenis_pengadaan && r.jenis_pengadaan !== 'CPNS');
  if (nonCpns.length > 0) return fail(`${nonCpns.length} baris bukan CPNS (event tercampur)`);
  const totalKebutuhan = raw.reduce((s, r) => s + (Number(r.jumlah) || 0), 0);
  if (totalKebutuhan < 100000) return fail(`total kebutuhan tidak wajar (${totalKebutuhan})`);
  const unmapped = [...new Set(raw.filter(r => !aliasToKey.has(norm(r.instansi))).map(r => r.instansi))];
  if (unmapped.length > 0) log(`PERINGATAN: instansi belum ada di registry: ${unmapped.join('; ')}`);
  if (prev && prev.totalKebutuhan > 0 && totalKebutuhan < prev.totalKebutuhan * 0.5 && !args.has('--force-formasi')) {
    return fail(`total kebutuhan turun drastis (${prev.totalKebutuhan} -> ${totalKebutuhan})`);
  }

  const seen = new Set();
  const rows = [];
  const perInstansi = {};
  const syaratKamus = [];
  const syaratIndex = new Map();
  const syaratId = (nama) => {
    if (!syaratIndex.has(nama)) { syaratIndex.set(nama, syaratKamus.length); syaratKamus.push(nama); }
    return syaratIndex.get(nama);
  };
  for (const r of raw) {
    const key = aliasToKey.get(norm(r.instansi)) || 'lainnya';
    if (!perInstansi[key]) perInstansi[key] = { baris: 0, kebutuhan: 0 };
    perInstansi[key].baris += 1;
    perInstansi[key].kebutuhan += Number(r.jumlah) || 0;
    const id = String(r.id);
    if (seen.has(id)) continue;
    seen.add(id);
    const syarat = [];
    for (const p of (Array.isArray(r.persyaratan) ? r.persyaratan : [])) {
      const nama = trimText(p?.nama, 600);
      if (nama && !syarat.includes(nama)) syarat.push(nama);
    }
    const syaratIdx = syarat.map(syaratId);
    // instansiNama tidak disimpan di tiap baris; ambil dari instansi.json lewat key `instansi`
    void byKey;
    rows.push({
      id,
      instansi: key,
      jabatan: trimText(r.nama_jabatan, 180),
      kode: r.jabatan_kode || '',
      jenisFormasi: r.jenis_formasi || '',
      jumlah: Number(r.jumlah) || 0,
      jenjang: r.group_pendidikan || '',
      pendidikan: trimText(r.nama_pendidikan, 420),
      lokasi: trimText(r.lokasi_formasi, 280),
      provinsi: detectProvinsi(r.lokasi_formasi) || '',
      usiaMin: r.usia_min ?? null,
      usiaMax: r.usia_max ?? null,
      gajiMin: r.penghasilan_min ?? null,
      gajiMax: r.penghasilan_max ?? null,
      deskripsi: trimText(r.jobdesc, 400),
      syarat: syaratIdx
    });
  }
  if (rows.length < 1000) return fail(`baris unik terlalu sedikit (${rows.length})`);

  const now = new Date().toISOString();
  const out = {
    generatedAt: now,
    sumber: {
      nama: 'SSCASN BKN — endpoint publik portal',
      url: `${API_BASE}/portal/api/spf/${ev.event_id}`,
      halaman: 'https://sscasn.bkn.go.id/daftar-formasi',
      event: ev.nama_event,
      eventId: ev.event_id
    },
    jumlahBaris: rows.length,
    totalKebutuhan,
    jumlahInstansi: Object.keys(perInstansi).length,
    perInstansi,
    syaratKamus,
    rows
  };
  await stableGeneratedAt(outFile, out);
  await writeJsonAtomic(outFile, out);
  // ringkasan ringan untuk tabel instansi & beranda (tanpa 28 ribu baris formasi)
  const ringkasFile = path.join(DATA, 'formasi-ringkas.json');
  const ringkas = {
    generatedAt: now,
    sumber: out.sumber,
    jumlahBaris: rows.length,
    totalKebutuhan,
    jumlahInstansi: out.jumlahInstansi,
    perInstansi
  };
  await stableGeneratedAt(ringkasFile, ringkas);
  await writeJsonAtomic(ringkasFile, ringkas);
  log(`formasi tersimpan: ${rows.length} baris, ${totalKebutuhan} kebutuhan, ${Object.keys(perInstansi).length} instansi, ${(JSON.stringify(out).length / 1048576).toFixed(2)} MB`);
  return true;
}

function validateRelease(rel, idx, prevTime, keys) {
  const errs = [];
  const tag = `rilis #${idx + 1} (${rel?.id || 'tanpa id'})`;
  if (!rel || typeof rel !== 'object') return [`${tag}: bukan objek`];
  if (!rel.id) errs.push(`${tag}: id kosong`);
  const t = Date.parse(rel.waktuData);
  if (!Number.isFinite(t)) errs.push(`${tag}: waktuData tidak valid`);
  else {
    if (t > Date.now() + 36 * 3600 * 1000) errs.push(`${tag}: waktuData di masa depan`);
    if (prevTime !== null && t <= prevTime) errs.push(`${tag}: waktuData tidak lebih baru dari rilis sebelumnya`);
  }
  if (!rel.waktuLabel) errs.push(`${tag}: waktuLabel kosong`);
  if (!rel.sumber?.url) errs.push(`${tag}: sumber.url kosong`);
  const nas = rel.nasional || {};
  if (!(Number.isInteger(nas.pelamar) && nas.pelamar > 0)) errs.push(`${tag}: nasional.pelamar tidak valid`);
  if (!(Number.isInteger(nas.submit) && nas.submit >= 0)) errs.push(`${tag}: nasional.submit tidak valid`);
  if (nas.submit > nas.pelamar) errs.push(`${tag}: submit nasional lebih besar dari pelamar`);
  const rows = rel.rows || {};
  const rowKeys = Object.keys(rows);
  if (rowKeys.length < 20) errs.push(`${tag}: hanya ${rowKeys.length} instansi (minimal 20)`);
  let sumP = 0, sumS = 0;
  for (const k of rowKeys) {
    if (!keys.has(k)) errs.push(`${tag}: instansi tidak dikenal "${k}"`);
    const r = rows[k];
    if (!r || !Number.isInteger(r.pelamar) || !Number.isInteger(r.submit) || r.pelamar < 0 || r.submit < 0 || r.submit > r.pelamar) {
      errs.push(`${tag}: angka ${k} tidak valid`);
      continue;
    }
    sumP += r.pelamar; sumS += r.submit;
  }
  if (rowKeys.length >= 20) {
    // rincian per instansi harus mendekati total nasional (toleransi 0,1%)
    if (Math.abs(sumP - nas.pelamar) > Math.max(5, nas.pelamar * 0.001)) errs.push(`${tag}: jumlah pelamar per instansi (${sumP}) jauh dari total nasional (${nas.pelamar})`);
    if (Math.abs(sumS - nas.submit) > Math.max(5, nas.submit * 0.001)) errs.push(`${tag}: jumlah submit per instansi (${sumS}) jauh dari total nasional (${nas.submit})`);
  }
  return errs;
}

async function buildStats(releases, instansiList) {
  const keys = new Set(instansiList.map(i => i.key));
  const sorted = [...releases].sort((a, b) => Date.parse(a.waktuData) - Date.parse(b.waktuData));
  let prevTime = null;
  const allErrs = [];
  sorted.forEach((rel, i) => {
    const errs = validateRelease(rel, i, prevTime, keys);
    if (errs.length === 0) prevTime = Date.parse(rel.waktuData);
    allErrs.push(...errs);
  });
  if (allErrs.length) {
    log('VALIDASI RILIS GAGAL. Data pelamar lama dipertahankan:');
    for (const e of allErrs) log(' - ' + e);
    return false;
  }

  const snapshots = sorted.map(rel => {
    const rows = {};
    let sumP = 0, sumS = 0, n = 0;
    for (const k of Object.keys(rel.rows || {})) {
      const r = rel.rows[k];
      rows[k] = { pelamar: r.pelamar, submit: r.submit };
      sumP += r.pelamar; sumS += r.submit; n++;
    }
    return {
      id: rel.id,
      waktuData: rel.waktuData,
      waktuLabel: rel.waktuLabel,
      resmi: rel.resmi === true,
      statusLabel: rel.statusLabel || (rel.resmi ? 'Rilis resmi BKN' : 'Rilis BKN (disalin dari pemberitaan)'),
      sumber: rel.sumber,
      sumberLain: rel.sumberLain || [],
      jumlahInstansiBerdata: n,
      selisihRincian: { pelamar: (rel.nasional?.pelamar ?? 0) - sumP, submit: (rel.nasional?.submit ?? 0) - sumS },
      nasional: {
        pelamar: rel.nasional.pelamar,
        submit: rel.nasional.submit,
        belumSubmit: rel.nasional.pelamar - rel.nasional.submit,
        persenSubmit: Math.round((rel.nasional.submit / rel.nasional.pelamar) * 10000) / 100
      },
      rows
    };
  });

  const latest = snapshots[snapshots.length - 1];
  const prev = snapshots.length > 1 ? snapshots[snapshots.length - 2] : null;
  const generatedAt = new Date().toISOString();

  const rows = instansiList.map(ins => {
    const r = latest.rows[ins.key];
    if (!r) return { key: ins.key, adaData: false, status: 'Belum ada rilis', pelamar: null, submit: null, belumSubmit: null, persenSubmit: null };
    return {
      key: ins.key, adaData: true, status: 'Ada data',
      pelamar: r.pelamar, submit: r.submit, belumSubmit: r.pelamar - r.submit,
      persenSubmit: Math.round((r.submit / r.pelamar) * 10000) / 100
    };
  });

  const applicants = {
    generatedAt,
    waktuData: latest.waktuData,
    waktuLabel: latest.waktuLabel,
    resmi: latest.resmi,
    statusLabel: latest.statusLabel,
    sumber: latest.sumber,
    sumberLain: latest.sumberLain,
    catatan: sorted[sorted.length - 1].catatan || '',
    jumlahInstansiBerdata: latest.jumlahInstansiBerdata,
    selisihRincian: latest.selisihRincian,
    nasional: {
      ...latest.nasional,
      perubahan: prev ? {
        sejakLabel: prev.waktuLabel,
        pelamar: latest.nasional.pelamar - prev.nasional.pelamar,
        submit: latest.nasional.submit - prev.nasional.submit
      } : null
    },
    rows
  };

  const history = {
    generatedAt,
    sumberCatatan: 'Setiap titik adalah satu rilis BKN yang tersimpan di public/data/releases/applicants-releases.json.',
    snapshots
  };

  const historyFile = path.join(DATA, 'history.json');
  const applicantsFile = path.join(DATA, 'applicants.json');
  await stableGeneratedAt(historyFile, history);
  await stableGeneratedAt(applicantsFile, applicants);
  await writeJsonAtomic(historyFile, history);
  await writeJsonAtomic(applicantsFile, applicants);
  log(`statistik tersimpan: ${snapshots.length} snapshot; terbaru ${latest.waktuLabel}: ${latest.nasional.pelamar} pelamar / ${latest.nasional.submit} submit`);
  return true;
}

async function main() {
  const instansiList = await readJson(path.join(DATA, 'instansi.json'));
  let ok = true;
  if (!OFFLINE) {
    const formasiOk = await syncFormasi(instansiList);
    ok = ok && formasiOk;
  } else {
    log('mode offline: lewati pengambilan formasi SSCASN');
  }
  let releases;
  try {
    releases = (await readJson(RELEASES)).releases;
    if (!Array.isArray(releases)) throw new Error('releases bukan array');
  } catch (e) {
    log(`GAGAL membaca berkas rilis: ${e.message}. Data pelamar lama dipertahankan.`);
    process.exitCode = 1; return;
  }
  const statsOk = await buildStats(releases, instansiList);
  ok = ok && statsOk;
  if (!ok) process.exitCode = 1;
}

main().catch(e => { console.error('[sync] error tak terduga:', e); process.exitCode = 1; });
