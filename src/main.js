import './style.css';
import { groupedBarChart, fmtCompact } from './charts.js';

// Basis aset & data: './' saat di GitHub Pages (subfolder repo), '/' di root.
const BASE = import.meta.env.BASE_URL;

/* ================= util ================= */
const nf = new Intl.NumberFormat('id-ID');
const fmt = (n) => (n == null ? '—' : nf.format(n));
const fmtPct = (v, d = 1) => (v == null ? '—' : v.toLocaleString('id-ID', { minimumFractionDigits: d, maximumFractionDigits: d }) + '%');
const fmtRp = (n) => (n == null ? '—' : 'Rp ' + nf.format(n));
const fmtSigned = (n) => (n == null ? '—' : (n > 0 ? '+' : '') + nf.format(n));
const pctOf = (a, b) => (b > 0 && a != null ? (a / b) * 100 : null);
const ratioOf = (p, k) => (k > 0 && p != null ? p / k : null);
const fmtRatio = (r) => (r == null ? '—' : r.toLocaleString('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '×');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = (s) => String(s ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
// Kategori rasio pelamar per kursi: 1 sangat ketat, 2 ketat, 3 sedang, 4 longgar.
const ratioCat = (r) => (r == null ? 0 : r >= 40 ? 1 : r >= 15 ? 2 : r >= 5 ? 3 : 4);
const RATIO_LABEL = { 1: 'Sangat ketat', 2: 'Ketat', 3: 'Sedang', 4: 'Longgar' };

function fmtWaktu(iso) {
  try {
    return new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' }).format(new Date(iso)) + ' WIB';
  } catch { return String(iso ?? '—'); }
}
// Waktu build (diisi saat build oleh Vite) = kapan data terakhir dicek otomatis.
const BUILD_TIME = typeof __BUILD_TIME__ !== 'undefined' ? __BUILD_TIME__ : null;
const dicekTeks = () => (BUILD_TIME ? `dicek otomatis ${fmtWaktu(BUILD_TIME)}` : 'dicek otomatis oleh workflow');

function shortLabel(iso) {
  try {
    const d = new Date(iso);
    const day = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', timeZone: 'Asia/Jakarta' }).format(d);
    const tm = new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' }).format(d);
    return `${day} ${tm}`;
  } catch { return String(iso); }
}

/* ================= state ================= */
const D = { profil: null, instansi: [], applicants: null, history: null, ringkas: null, formasi: null, formasiOptions: null };
const byKey = new Map();
const S = {
  route: 'ringkasan', detailKey: null,
  instQuery: '', instSort: 'pelamar', instDir: -1,
  formasiLoading: false, formasiError: null, formasiSearching: false,
  f: { q: '', instansi: '', jenjang: '', provinsi: '', jenis: '', jurusan: '', lokasi: '', page: 1, perPage: 10 },
  modalId: null
};
let cdTimer = null;
let deferredPrompt = null;
let debounceTimer = null;
let formasiSearchTimer = null;

const NAV = [
  { id: 'ringkasan', href: '#/', label: 'Ringkasan', icon: 'home' },
  { id: 'instansi', href: '#/instansi', label: 'Instansi', icon: 'building' },
  { id: 'formasi', href: '#/formasi', label: 'Formasi', icon: 'search' },
  { id: 'jadwal', href: '#/jadwal', label: 'Jadwal', icon: 'calendar' }
];
const TITLES = { ringkasan: 'Ringkasan', instansi: 'Statistik Instansi', 'instansi-detail': 'Detail Instansi', formasi: 'Penjelajah Formasi', jadwal: 'Jadwal & Portal' };

function icon(name) {
  const p = {
    home: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
    building: '<path d="M4 21V5a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2v16"/><path d="M15 9h3a2 2 0 0 1 2 2v10"/><path d="M2 21h20"/><path d="M8 7h3M8 11h3M8 15h3"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>',
    reset: '<path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/>',
    external: '<path d="M14 4h6v6"/><path d="M20 4l-9 9"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
    chevron: '<path d="M9 6l6 6-6 6"/>',
    download: '<path d="M12 4v11"/><path d="M7 11l5 5 5-5"/><path d="M4 20h16"/>',
    chart: '<path d="M4 20v-8"/><path d="M10 20V5"/><path d="M16 20v-6"/><path d="M2 20h20"/>'
  }[name] || '';
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
}

/* ================= data helpers ================= */
const insOf = (key) => byKey.get(key);
const insNama = (key) => byKey.get(key)?.nama || key;
const insSingkat = (key) => byKey.get(key)?.singkat || key;
const statOf = (key) => D.applicants?.rows.find((r) => r.key === key);
const formasiOf = (key) => D.ringkas?.perInstansi?.[key] || null;
// BKN hanya merilis pelamar per instansi (bukan per jabatan). Estimasi per formasi:
// pelamar instansi ÷ total kursi instansi × kebutuhan formasi ini (rata-rata, bukan angka resmi).
function estPelamar(r) {
  const stat = statOf(r.instansi), fm = formasiOf(r.instansi);
  if (!stat?.adaData || !fm || !(fm.kebutuhan > 0) || !(r.jumlah > 0)) return null;
  return { est: (stat.pelamar / fm.kebutuhan) * r.jumlah, stat, formasi: fm };
}
// Logo instansi dari public/logos/<key>.png (kosong jika berkas belum ada).
const logoImg = (key, cls = '') => `<img class="logo${cls ? ' ' + cls : ''}" src="${BASE}logos/${esc(key)}.png" alt="" width="24" height="24" loading="lazy" decoding="async" onerror="this.remove()">`;

function sortedInstansi() {
  const q = norm(S.instQuery);
  const list = D.instansi
    .map((ins) => {
      const stat = statOf(ins.key);
      const f = formasiOf(ins.key);
      return {
        ins, stat, f,
        pelamar: stat?.adaData ? stat.pelamar : null,
        submit: stat?.adaData ? stat.submit : null,
        persen: stat?.adaData ? stat.persenSubmit : null,
        formasi: f ? f.kebutuhan : null,
        rasio: f && stat?.adaData ? ratioOf(stat.pelamar, f.kebutuhan) : null
      };
    })
    .filter((x) => !q || norm(x.ins.nama).includes(q) || norm(x.ins.singkat).includes(q) || norm(x.ins.key).includes(q));

  const dir = S.instDir;
  const key = S.instSort;
  list.sort((a, b) => {
    if (key === 'nama') return dir * a.ins.nama.localeCompare(b.ins.nama, 'id');
    const va = a[key], vb = b[key];
    if (va == null && vb == null) return a.ins.nama.localeCompare(b.ins.nama, 'id');
    if (va == null) return 1;
    if (vb == null) return -1;
    if (va === vb) return a.ins.nama.localeCompare(b.ins.nama, 'id');
    return dir * (va - vb);
  });
  return list;
}

/* ================= ringkasan ================= */
function viewRingkasan() {
  const a = D.applicants;
  const n = a.nasional;
  const r = D.ringkas;
  const totalResmi = D.profil.seleksi.totalFormasiResmi;
  const selisih = totalResmi - r.totalKebutuhan;
  const top = a.rows.filter((x) => x.adaData).sort((x, y) => y.pelamar - x.pelamar);
  const maxP = top[0]?.pelamar || 1;
  const chg = n.perubahan;

  const maxRasio = Math.max(...top.map((x) => ratioOf(x.pelamar, formasiOf(x.key)?.kebutuhan) ?? 0), 1);

  return `
  <section class="hero">
    <div class="hero-inner">
      <div class="hero-top">
        <div>
          <p class="hero-kicker">Seleksi CASN Nasional 2026 · 24 instansi pusat</p>
          <h1>Statistik pendaftar <span>CPNS 2026</span></h1>
          <p class="hero-sub">Pelamar: rilis BKN ${esc(a.waktuLabel)} · Formasi SSCASN, data terakhir berubah ${esc(fmtWaktu(r.generatedAt))} · ${esc(dicekTeks())}</p>
        </div>
        <div class="hero-actions">
          <a class="btn primary" href="#/formasi">${icon('search')}Daftar formasi</a>
          <a class="btn hero-ghost" href="#/instansi">${icon('building')}Instansi</a>
        </div>
      </div>
      <div class="hero-stats">
        <div class="hstat">
          <div class="hl">Pelamar</div>
          <div class="hv gold">${fmt(n.pelamar)}</div>
          <div class="hs">${chg ? `<span class="up">${fmtSigned(chg.pelamar)}</span> sejak ${esc(chg.sejakLabel)}` : 'sudah pilih formasi'}</div>
        </div>
        <div class="hstat">
          <div class="hl">Sudah submit</div>
          <div class="hv">${fmt(n.submit)}</div>
          <div class="hs">${chg ? `<span class="up">${fmtSigned(chg.submit)}</span> sejak rilis sebelumnya` : 'selesai daftar'}</div>
        </div>
        <div class="hstat">
          <div class="hl">Belum submit</div>
          <div class="hv">${fmt(n.belumSubmit)}</div>
          <div class="hs">belum kirim</div>
        </div>
        <div class="hstat">
          <div class="hl">Persentase submit</div>
          <div class="hv">${fmtPct(n.persenSubmit, 2)}</div>
          <div class="progress" aria-hidden="true"><i style="width:${Math.min(100, n.persenSubmit).toFixed(2)}%"></i></div>
          <div class="hs">${fmt(n.submit)} dari ${fmt(n.pelamar)} pelamar</div>
        </div>
      </div>
      <div class="hero-foot">
        <div class="hero-cd"><span class="hl">Pendaftaran ditutup 27 Des 2026, 23.59 WIB</span><span id="countdown" class="countdown">…</span></div>
        <p id="countdown-note" class="hero-note">Menghitung mundur ke penutupan pendaftaran (27 Nov – 27 Des 2026). Diperpanjang dari semula 21 Desember.</p>
      </div>
    </div>
  </section>

  <div class="notice">
    <strong>Pelamar: rilis BKN ${esc(a.waktuLabel)}</strong> (${a.jumlahInstansiBerdata} instansi) · disalin dari <a href="${esc(a.sumber.url)}" target="_blank" rel="noopener">${esc(a.sumber.nama)} ↗</a> · Kemenpora belum ada rilis.
  </div>

  <div class="cols">
    <section class="card">
      <div class="spread"><h2 style="margin:0">Instansi dengan pelamar terbanyak</h2><a class="small" href="#/instansi">Semua ${D.instansi.length} instansi →</a></div>
      <div class="top-list">
        ${top.slice(0, 5).map((x, i) => {
          const rasio = ratioOf(x.pelamar, formasiOf(x.key)?.kebutuhan);
          return `
          <a class="top-row" href="#/instansi/${x.key}">
            <span class="rank">${String(i + 1).padStart(2, '0')}</span>
            <span class="nm">${esc(insSingkat(x.key))}<span class="ratio-bar cat-${ratioCat(rasio)}" aria-hidden="true"><i style="width:${rasio == null ? 0 : Math.max(4, Math.min(100, (rasio / maxRasio) * 100)).toFixed(1)}%"></i></span></span>
            <span class="bar" aria-hidden="true"><i style="width:${Math.max(2, (x.pelamar / maxP) * 100).toFixed(1)}%"></i></span>
            <span class="val">${fmt(x.pelamar)}<small>${fmt(x.submit)} submit · ${fmtPct(x.persenSubmit)}</small></span>
          </a>`;
        }).join('')}
      </div>
      <p class="small muted" style="margin:12px 0 0">Garis di bawah nama = rasio pelamar per kursi.</p>
    </section>

    <section class="card">
      <div class="spread"><h2 style="margin:0">Formasi CPNS 2026</h2><span class="pill green">Sumber resmi SSCASN</span></div>
      <div class="stats" style="grid-template-columns:1fr 1fr;margin:12px 0 12px">
        <div class="stat">
          <div class="label">Tayang di SSCASN</div>
          <div class="value accent">${fmt(r.totalKebutuhan)}</div>
          <div class="sub">kebutuhan · ${r.jumlahInstansi} instansi</div>
        </div>
        <div class="stat">
          <div class="label">Total resmi nasional</div>
          <div class="value">${fmt(totalResmi)}</div>
          <div class="sub">24 instansi (15 kementerian + 9 lembaga)</div>
        </div>
      </div>
      <div class="notice warn" style="margin-bottom:12px">
        <strong>Belum lengkap:</strong> Kemenpora belum merilis rincian formasi di SSCASN. Selisih <strong>${fmt(selisih)}</strong> formasi dari total resmi ${fmt(totalResmi)}.
      </div>
    </section>
  </div>

  <section class="card">
    <details class="notes" style="margin-top:0">
      <summary>Catatan data &amp; sumber</summary>
      <ul class="source-list" style="margin-top:8px">
        ${D.profil.catatanData.map((c) => `<li>${esc(c)}</li>`).join('')}
        ${a.catatan ? `<li>Catatan: ${esc(a.catatan)}</li>` : ''}
      </ul>
      <ul class="source-list" style="margin-top:8px">
        ${D.profil.seleksi.sumberResmi.map((s) => `<li><a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.nama)} ↗</a></li>`).join('')}
      </ul>
    </details>
  </section>`;
}

function startCountdown() {
  clearInterval(cdTimer);
  const target = Date.parse(D.profil.seleksi.pendaftaran.selesai);
  const tick = () => {
    const el = document.getElementById('countdown');
    if (!el) { clearInterval(cdTimer); return; }
    const note = document.getElementById('countdown-note');
    const diff = target - Date.now();
    if (diff <= 0) {
      el.textContent = 'Pendaftaran sudah ditutup';
      el.classList.add('closed');
      if (note) note.textContent = 'Pendaftaran CPNS 2026 berakhir 27 Desember 2026 pukul 23.59 WIB. Lanjut ke tahap seleksi administrasi.';
      clearInterval(cdTimer);
      return;
    }
    const d = Math.floor(diff / 86400000);
    const h = Math.floor(diff / 3600000) % 24;
    const m = Math.floor(diff / 60000) % 60;
    const s = Math.floor(diff / 1000) % 60;
    const pad = (x) => String(x).padStart(2, '0');
    el.textContent = d > 0 ? `${d} hari ${pad(h)}:${pad(m)}:${pad(s)}` : `${pad(h)}:${pad(m)}:${pad(s)}`;
    if (note) note.textContent = d > 0
      ? 'Menghitung mundur ke penutupan pendaftaran, 27 Desember 2026 pukul 23.59 WIB.'
      : 'Kurang dari satu hari lagi! Pastikan pendaftaran sudah di-submit sebelum pukul 23.59 WIB.';
  };
  tick();
  cdTimer = setInterval(tick, 1000);
}

/* ================= instansi list ================= */
const SORT_OPTIONS = [
  ['pelamar', 'Pelamar', 'Pelamar terbanyak', -1], ['submit', 'Submit', 'Submit terbanyak', -1], ['rasio', 'Terpadat', 'Rasio terpadat', -1],
  ['rasio', 'Terlonggar', 'Rasio terlonggar', 1], ['formasi', 'Formasi', 'Formasi terbanyak', -1], ['persen', '% Submit', '% submit tertinggi', -1],
  ['nama', 'A–Z', 'Nama A–Z', 1]
];

function viewInstansiList() {
  return `
  <div class="view-head">
    <h1>Statistik per instansi</h1>
    <p>Pelamar, submit, dan formasi per instansi.</p>
  </div>
  <div class="card">
    <div class="controls" style="margin-bottom:12px">
      <div class="search-field">
        <span class="si" aria-hidden="true">${icon('search')}</span>
        <input id="inst-search" type="search" placeholder="Cari instansi…" aria-label="Cari instansi" value="${esc(S.instQuery)}" autocomplete="off">
      </div>
      <div class="chips" role="group" aria-label="Urutkan instansi">
        ${SORT_OPTIONS.map(([v, l, full, d]) => {
          const on = S.instSort === v && S.instDir === d;
          return `<button type="button" class="chip ${on ? 'active' : ''}" data-action="inst-sort" data-sort="${v}" data-dir="${d}" aria-pressed="${on}" aria-label="${esc(full)}" title="${esc(full)}">${esc(l)}</button>`;
        }).join('')}
      </div>
    </div>
    <p class="small muted" id="instansi-count" style="margin:0 0 12px">${instansiCountText(sortedInstansi().length)}</p>
    <div id="instansi-list">${instansiListHtml()}</div>
    <p class="small muted" style="margin:16px 0 0">Pelamar: rilis BKN ${esc(D.applicants.waktuLabel)} · Formasi SSCASN, data terakhir berubah ${esc(fmtWaktu(D.ringkas.generatedAt))} · ${esc(dicekTeks())}.</p>
  </div>`;
}

function instansiCountText(showing) {
  return `${showing} dari ${D.instansi.length} instansi`;
}

function instansiListHtml() {
  const list = sortedInstansi();
  const cnt = document.getElementById('instansi-count');
  if (cnt) cnt.textContent = instansiCountText(list.length);
  if (!list.length) return `<div class="notice">Tidak ada instansi yang cocok dengan "<strong>${esc(S.instQuery)}</strong>". Coba kata kunci lain.</div>`;
  const maxRasio = Math.max(...D.instansi.map((ins) => {
    const st = statOf(ins.key), fm = formasiOf(ins.key);
    return st?.adaData && fm ? ratioOf(st.pelamar, fm.kebutuhan) ?? 0 : 0;
  }), 1);
  return `
    <div class="table" role="table" aria-label="Statistik pelamar per instansi">
      <div class="thead" role="row">
        <span>Instansi</span><span>Pelamar</span><span>Submit</span><span>% Submit</span><span>Formasi</span><span>Rasio</span>
      </div>
      ${list.map((x, i) => {
        const ins = x.ins;
        const cat = ratioCat(x.rasio);
        const ratioBar = x.rasio == null ? '' : `<span class="ratio-bar cat-${cat}" title="Rasio pelamar per kursi ${fmtRatio(x.rasio)} · ${RATIO_LABEL[cat]}" aria-hidden="true"><i style="width:${Math.max(4, Math.min(100, (x.rasio / maxRasio) * 100)).toFixed(1)}%"></i></span>`;
        const head = `<div class="main-col"><span class="name">${logoImg(ins.key)}<span class="rank">${String(i + 1).padStart(2, '0')}</span><span class="nm">${esc(ins.nama)}</span></span><span class="meta">${esc(ins.jenis)} · ${esc(ins.singkat)}</span>${ratioBar}</div>`;
        if (!x.stat?.adaData) {
          return `<a class="trow nodata" href="#/instansi/${ins.key}" role="row">${head}
            <div class="cells"><span class="pill warn">Belum ada rilis</span></div></a>`;
        }
        const formasiCell = x.f
          ? `<div class="cell"><div class="cl">Formasi</div><div class="cv">${fmt(x.f.kebutuhan)}</div></div>`
          : `<div class="cell"><div class="cl">Formasi</div><div class="cv"><span class="pill warn">Belum ada rilis</span></div></div>`;
        const rasioCell = `<div class="cell"><div class="cl">Rasio</div><div class="cv">${x.rasio == null ? '—' : fmtRatio(x.rasio)}</div></div>`;
        return `<a class="trow" href="#/instansi/${ins.key}" role="row">${head}
          <div class="cells">
            <div class="cell primary"><div class="cl">Pelamar</div><div class="cv">${fmt(x.pelamar)}</div></div>
            <div class="cell"><div class="cl">Submit</div><div class="cv">${fmt(x.submit)}</div></div>
            <div class="cell"><div class="cl">% Submit</div><div class="cv">${fmtPct(x.persen)}</div></div>
            ${formasiCell}${rasioCell}
          </div></a>`;
      }).join('')}
    </div>`;
}

function renderInstansiList() {
  const el = document.getElementById('instansi-list');
  if (!el) return;
  el.innerHTML = instansiListHtml();
}

/* ================= detail instansi ================= */
function viewInstansiDetail(key) {
  const ins = insOf(key);
  if (!ins) return `<div class="card"><a class="back" href="#/instansi">← Semua instansi</a><h1 class="detail-title">Instansi tidak ditemukan</h1></div>`;

  const a = D.applicants;
  const stat = statOf(key);
  const f = formasiOf(key);
  const snaps = D.history.snapshots;
  const series = snaps.map((s) => ({ s, r: s.rows[key] || null }));
  const withData = series.filter((x) => x.r);
  const prev = withData.length > 1 ? withData[withData.length - 2].r : null;
  const latest = stat?.adaData ? stat : null;

  const head = `
    <a class="back" href="#/instansi">← Semua instansi</a>
    <div class="detail-top">
      <div class="row" style="gap:6px">
        <span class="pill">${esc(ins.jenis)}</span>
        ${f ? `<span class="pill green">Formasi tayang</span>` : `<span class="pill warn">Formasi belum ada</span>`}
      </div>
      <h1 class="detail-title">${logoImg(ins.key, 'lg')}<span>${esc(ins.nama)}</span></h1>
      ${latest && f ? (() => {
        const rasio = ratioOf(latest.pelamar, f.kebutuhan);
        const cat = ratioCat(rasio);
        return `<div class="ratio-line"><span class="ratio-bar cat-${cat}" aria-hidden="true" style="margin-top:0"><i style="width:${Math.min(100, Math.max(4, ((rasio ?? 0) / 80) * 100)).toFixed(1)}%"></i></span><span class="small">${fmtRatio(rasio)} pelamar per kursi · <span class="cat-text-${cat}">${RATIO_LABEL[cat]}</span></span></div>`;
      })() : ''}
      <div class="actions">
        <a class="btn primary" href="${esc(ins.portal)}" target="_blank" rel="noopener">${icon('external')}Portal resmi</a>
        ${ins.statistikUrl ? `<a class="btn icon-btn" href="${esc(ins.statistikUrl)}" target="_blank" rel="noopener" aria-label="Statistik resmi instansi" title="Statistik resmi instansi">${icon('chart')}</a>` : ''}
        ${f ? `<button class="btn" type="button" data-action="lihat-formasi-inst" data-key="${ins.key}">${icon('search')}${fmt(f.kebutuhan)} formasi</button>` : ''}
      </div>
    </div>`;

  const sumberCard = `
    <section class="card">
      <h2>Sumber resmi &amp; catatan</h2>
      <ul class="source-list">
        <li>Portal: <a href="${esc(ins.portal)}" target="_blank" rel="noopener">${esc(ins.portalNama)} ↗</a></li>
        ${ins.statistikUrl ? `<li>Statistik: <a href="${esc(ins.statistikUrl)}" target="_blank" rel="noopener">${esc(ins.statistikUrl)} ↗</a></li>` : ''}
        <li>Formasi: <a href="https://sscasn.bkn.go.id/daftar-formasi" target="_blank" rel="noopener">SSCASN BKN ↗</a> · data terakhir berubah ${esc(fmtWaktu(D.ringkas.generatedAt))} · ${esc(dicekTeks())}</li>
        ${latest ? `<li>Pelamar: <a href="${esc(a.sumber.url)}" target="_blank" rel="noopener">${esc(a.sumber.nama)} ↗</a> · rilis BKN ${esc(a.waktuLabel)}</li>` : ''}
        ${(a.sumberLain || []).map((s) => `<li>Pembanding: <a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.nama)} ↗</a></li>`).join('')}
      </ul>
      <p class="small muted" style="margin:10px 0 0">${esc(D.profil.catatanData[0])}</p>
    </section>`;

  if (!latest) {
    return `<div class="view">${head}
      <div class="notice warn" style="margin-bottom:13px">
        <strong>Belum ada rilis.</strong> BKN belum mencantumkan statistik pelamar instansi ini di rilis ${esc(a.waktuLabel)}, dan SSCASN belum memuat rincian formasinya. Total resmi nasional tetap ${fmt(D.profil.seleksi.totalFormasiResmi)} formasi untuk 24 instansi; selisih ${fmt(D.profil.seleksi.totalFormasiResmi - D.ringkas.totalKebutuhan)} formasi belum dirilis di SSCASN.
        Cek berkala portal resmi instansi di bawah.
      </div>
      ${sumberCard}
    </div>`;
  }

  const chgP = prev ? latest.pelamar - prev.pelamar : null;
  const chgS = prev ? latest.submit - prev.submit : null;
  const maxP = Math.max(...a.rows.filter((x) => x.adaData).map((x) => x.pelamar));
  const cmp = a.rows.filter((x) => x.adaData).sort((x, y) => y.pelamar - x.pelamar);

  const labels = withData.map((x) => shortLabel(x.s.waktuData));
  const sublabels = withData.map((x, i) => (i === 0 ? '' : fmtSigned(x.r.pelamar - withData[i - 1].r.pelamar)));
  const chartHtml = withData.length >= 2
    ? `<div class="legend"><span><i style="background:#2f5f96"></i>Pelamar</span><span><i style="background:#a9c4e4"></i>Sudah submit</span><span class="muted">Angka hijau di bawah tanggal = tambahan pelamar sejak rilis sebelumnya</span></div>
       ${groupedBarChart({
          labels,
          sublabels,
          series: [
            { name: 'Pelamar', color: '#2f5f96', values: withData.map((x) => x.r.pelamar), valueColor: '#14315e' },
            { name: 'Submit', color: '#a9c4e4', values: withData.map((x) => x.r.submit), valueColor: '#4b5565' }
          ],
          title: `Tren pelamar dan submit ${ins.nama}`
        })}`
    : `<div class="notice">Tren belum terbentuk. Grafik akan muncul setelah ada minimal 2 snapshot rilis BKN untuk instansi ini (sekarang ${withData.length} snapshot).</div>`;

  return `<div class="view">
    ${head}
    <div class="stats five">
      <div class="stat hl"><div class="label">Pelamar</div><div class="value accent">${fmt(latest.pelamar)}</div><div class="sub">${chgP == null ? 'sudah pilih formasi' : `<span class="up">${fmtSigned(chgP)}</span> sejak ${esc(shortLabel(prev && withData[withData.length - 2].s.waktuData))}`}</div></div>
      <div class="stat"><div class="label">Submit</div><div class="value">${fmt(latest.submit)}</div><div class="sub">${chgS == null ? 'selesai daftar' : `<span class="up">${fmtSigned(chgS)}</span> sejak rilis sebelumnya`}</div></div>
      <div class="stat"><div class="label">Belum submit</div><div class="value">${fmt(latest.belumSubmit)}</div><div class="sub">belum kirim</div></div>
      <div class="stat"><div class="label">% Submit</div><div class="value">${fmtPct(latest.persenSubmit)}</div><div class="progress" aria-hidden="true"><i style="width:${Math.min(100, latest.persenSubmit).toFixed(1)}%"></i></div><div class="sub">dari pelamar</div></div>
      <div class="stat"><div class="label">Formasi</div><div class="value">${f ? fmt(f.kebutuhan) : '—'}</div><div class="sub">${f ? `${fmt(f.baris)} baris · ${fmtRatio(ratioOf(latest.pelamar, f.kebutuhan))} pelamar/kursi` : 'Belum ada rilis'}</div></div>
    </div>

    <div class="cols">
      <section class="card">
        <div class="spread"><h2 style="margin:0">Tren pelamar &amp; submit</h2><span class="small muted">${withData.length} snapshot</span></div>
        ${chartHtml}
        <p class="small muted" style="margin:8px 0 0">Terakhir: rilis BKN ${esc(a.waktuLabel)}.</p>
      </section>

      <section class="card">
        <h2>Perbandingan antarinstansi</h2>
        <div class="legend" style="margin:0 0 8px"><span><i style="background:#2f5f96"></i>Pelamar</span><span><i style="background:#a9c4e4"></i>Submit</span><span class="muted">Kuning = instansi ini</span></div>
        <div class="cmp">
          ${cmp.map((x) => `
            <a class="cmp-row ${x.key === key ? 'sel' : ''}" href="#/instansi/${x.key}" title="${esc(insNama(x.key))}">
              <span class="nm">${esc(insSingkat(x.key))}</span>
              <span class="cmp-bars" aria-hidden="true">
                <i class="p" style="width:${Math.max(1.5, (x.pelamar / maxP) * 100).toFixed(1)}%"></i>
                <i class="s" style="width:${Math.max(1, (x.submit / maxP) * 100).toFixed(1)}%"></i>
              </span>
              <span class="val">${fmtCompact(x.pelamar)}<small>${fmtCompact(x.submit)} submit</small></span>
            </a>`).join('')}
        </div>
      </section>
    </div>

    ${f ? '' : `<div class="notice warn" style="margin-bottom:13px"><strong>Formasi belum ada rilis.</strong> SSCASN BKN belum memuat rincian formasi untuk ${esc(ins.nama)}.</div>`}
    ${sumberCard}
  </div>`;
}

/* ================= formasi ================= */
async function loadFormasi() {
  if (D.formasi || S.formasiLoading) return;
  S.formasiLoading = true;
  S.formasiError = null;
  try {
    const res = await fetch(`${BASE}data/formasi.json`, { cache: 'no-cache' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (!data || !Array.isArray(data.rows) || data.rows.length < 1000) throw new Error('Data formasi tidak valid');
    // Pecah daftar program studi per baris sekali saja untuk filter jurusan.
    for (const r of data.rows) {
      r._jur = String(r.pendidikan || '').split('|').map((s) => norm(s)).filter(Boolean);
    }
    D.formasi = data;
    const jenjangSet = new Set();
    const provSet = new Set();
    const jenisSet = new Set();
    for (const r of data.rows) {
      for (const j of String(r.jenjang || '').split('|')) { const t = j.trim(); if (t) jenjangSet.add(t); }
      if (r.provinsi) provSet.add(r.provinsi);
      if (r.jenisFormasi) jenisSet.add(r.jenisFormasi);
    }
    const order = ['SLTA', 'SLTA Kejuruan', 'Diploma III/Sarjana Muda', 'Diploma IV', 'S-1/Sarjana', 'S-2', 'S-3/Doktor', 'Profesi', 'Subspesialis'];
    const jenjangList = [...jenjangSet].sort((x, y) => {
      const ix = order.indexOf(x), iy = order.indexOf(y);
      if (ix !== -1 || iy !== -1) return (ix === -1 ? 99 : ix) - (iy === -1 ? 99 : iy);
      return x.localeCompare(y, 'id');
    });
    D.formasiOptions = { jenjangList, provinsiList: [...provSet].sort((x, y) => x.localeCompare(y, 'id')), jenisList: [...jenisSet].sort() };
  } catch (e) {
    S.formasiError = e.message || 'Gagal memuat';
  } finally {
    S.formasiLoading = false;
  }
}

function formasiLoadingCard() {
  return `<div class="card search-load" role="status" aria-live="polite">
    <span class="spinner" aria-hidden="true"></span>
    <div><strong>Memuat formasi…</strong><div class="small muted">${fmt(D.ringkas.jumlahBaris)} baris dari SSCASN</div></div>
  </div>`;
}

function formasiSearchingCard() {
  return `<div class="card search-load" role="status" aria-live="polite">
    <span class="spinner" aria-hidden="true"></span>
    <div><strong>Mencari formasi…</strong><div class="small muted">Memeriksa ${fmt(D.ringkas.jumlahBaris)} baris formasi</div></div>
  </div>`;
}

function viewFormasi() {
  if (S.formasiError) {
    return `<div class="view-head"><h1>Formasi CPNS 2026</h1></div>
      <div class="card"><div class="notice warn"><strong>Gagal memuat data formasi.</strong> ${esc(S.formasiError)}</div>
      <div class="actions" style="margin-top:10px"><button class="btn primary" type="button" data-action="retry-formasi">Coba lagi</button></div></div>`;
  }
  const opts = D.formasiOptions;
  const f = S.f;
  const insOptions = [...D.instansi].sort((x, y) => x.singkat.localeCompare(y.singkat, 'id'));
  return `
  <div class="view-head">
    <h1>Formasi CPNS 2026</h1>
    <p>Sumber resmi SSCASN BKN · data terakhir berubah ${esc(fmtWaktu(D.ringkas.generatedAt))} · ${esc(dicekTeks())}</p>
  </div>
  <div class="card">
    <div class="controls" style="margin-bottom:0">
      <div class="two">
        <div class="field">
          <label for="f-q">Jabatan</label>
          <input id="f-q" type="search" placeholder="Contoh: perawat, analis" value="${esc(f.q)}" autocomplete="off" ${opts ? '' : 'disabled'}>
        </div>
        <div class="field">
          <label for="f-jurusan">Jurusan</label>
          <input id="f-jurusan" type="search" placeholder="Contoh: akuntansi, informatika" value="${esc(f.jurusan)}" autocomplete="off" ${opts ? '' : 'disabled'}>
        </div>
      </div>
      <div class="two">
        <div class="field">
          <label for="f-instansi">Instansi</label>
          <select id="f-instansi" ${opts ? '' : 'disabled'}>
            <option value="">Semua instansi</option>
            ${insOptions.map((ins) => `<option value="${ins.key}" ${f.instansi === ins.key ? 'selected' : ''}>${esc(ins.singkat)}${formasiOf(ins.key) ? '' : ' (belum ada rilis)'}</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label for="f-jenjang">Jenjang</label>
          <select id="f-jenjang" ${opts ? '' : 'disabled'}>
            <option value="">Semua jenjang</option>
            ${(opts?.jenjangList || []).map((j) => `<option value="${esc(j)}" ${f.jenjang === j ? 'selected' : ''}>${esc(j)}</option>`).join('')}
          </select>
        </div>
      </div>
      <div class="two">
        <div class="field">
          <label for="f-provinsi">Provinsi</label>
          <select id="f-provinsi" ${opts ? '' : 'disabled'}>
            <option value="">Semua provinsi</option>
            ${(opts?.provinsiList || []).map((p) => `<option value="${esc(p)}" ${f.provinsi === p ? 'selected' : ''}>${esc(p)}</option>`).join('')}
            <option value="__none__" ${f.provinsi === '__none__' ? 'selected' : ''}>Tidak disebutkan di lokasi</option>
          </select>
        </div>
        <div class="field">
          <label for="f-jenis">Jenis formasi</label>
          <select id="f-jenis" ${opts ? '' : 'disabled'}>
            <option value="">Semua jenis</option>
            ${(opts?.jenisList || []).map((j) => `<option value="${esc(j)}" ${f.jenis === j ? 'selected' : ''}>${esc(j)}</option>`).join('')}
          </select>
        </div>
      </div>
      <div class="field">
        <label for="f-lokasi">Lokasi</label>
        <input id="f-lokasi" type="search" placeholder="Contoh: Bandung, Makassar" value="${esc(f.lokasi)}" autocomplete="off" ${opts ? '' : 'disabled'}>
      </div>
      <div class="search-row">
        <button class="btn primary" id="f-cari" type="button" data-action="cari-formasi" ${opts ? '' : 'disabled'}>${icon('search')}<span>Cari formasi</span></button>
        <button class="btn ghost icon-btn" type="button" data-action="reset-formasi" aria-label="Reset filter" title="Reset filter">${icon('reset')}</button>
      </div>
    </div>
  </div>
  <div id="formasi-results">${D.formasi ? formasiResultsHtml() : formasiLoadingCard()}</div>`;
}

function cariFormasi() {
  if (!D.formasi) return;
  S.f.page = 1;
  S.formasiSearching = true;
  clearTimeout(formasiSearchTimer);
  const el = document.getElementById('formasi-results');
  const btn = document.getElementById('f-cari');
  if (btn) { btn.disabled = true; btn.classList.add('is-loading'); btn.innerHTML = `<span class="spinner" aria-hidden="true"></span><span>Mencari…</span>`; }
  if (el) el.innerHTML = formasiSearchingCard();
  formasiSearchTimer = setTimeout(() => {
    S.formasiSearching = false;
    const b = document.getElementById('f-cari');
    if (b) { b.disabled = false; b.classList.remove('is-loading'); b.innerHTML = `${icon('search')}<span>Cari formasi</span>`; }
    renderFormasiResults();
  }, 450);
}

function formasiFiltered() {
  const f = S.f;
  const q = norm(f.q), lok = norm(f.lokasi), jur = norm(f.jurusan);
  const jurWords = jur ? jur.split(' ').filter(Boolean) : null;
  const out = [];
  let kebutuhan = 0;
  for (const r of D.formasi.rows) {
    if (f.instansi && r.instansi !== f.instansi) continue;
    if (q && !norm(r.jabatan).includes(q)) continue;
    if (jurWords && !jurWords.every((w) => (r._jur || []).some((t) => t.includes(w)))) continue;
    if (f.jenjang && !String(r.jenjang || '').split('|').some((j) => j.trim() === f.jenjang)) continue;
    if (f.provinsi) {
      if (f.provinsi === '__none__') { if (r.provinsi) continue; }
      else if (r.provinsi !== f.provinsi) continue;
    }
    if (f.jenis && r.jenisFormasi !== f.jenis) continue;
    if (lok && !norm(r.lokasi).includes(lok)) continue;
    out.push(r);
    kebutuhan += r.jumlah;
  }
  return { list: out, kebutuhan };
}

function pageWindow(cur, total) {
  const set = new Set([1, total, cur - 1, cur, cur + 1]);
  if (cur <= 3) { set.add(2); set.add(3); set.add(4); }
  if (cur >= total - 2) { set.add(total - 1); set.add(total - 2); set.add(total - 3); }
  const pages = [...set].filter((p) => p >= 1 && p <= total).sort((a, b) => a - b);
  const out = [];
  let last = 0;
  for (const p of pages) { if (p - last > 1) out.push('…'); out.push(p); last = p; }
  return out;
}

function formasiResultsHtml() {
  const f = S.f;
  const { list, kebutuhan } = formasiFiltered();
  const total = list.length;
  const pages = Math.max(1, Math.ceil(total / f.perPage));
  if (f.page > pages) f.page = pages;
  const start = (f.page - 1) * f.perPage;
  const slice = list.slice(start, start + f.perPage);

  let html = '';
  if (f.instansi === 'kemenpora') {
    html += `<div class="notice warn" style="margin-bottom:10px"><strong>Belum ada rilis.</strong> SSCASN BKN belum memuat rincian formasi Kemenpora. Kemenpora termasuk 24 instansi CPNS 2026, tetapi formasinya belum tayang.</div>`;
  }
  html += `<p class="small muted" id="formasi-count" style="margin:0 0 10px" role="status">${total === 0 ? 'Tidak ada formasi yang cocok.' : `Menampilkan <strong style="color:var(--text)">${fmt(start + 1)}–${fmt(start + slice.length)}</strong> dari <strong style="color:var(--text)">${fmt(total)}</strong> formasi · <strong style="color:var(--text)">${fmt(kebutuhan)}</strong> kebutuhan`}</p>`;
  if (f.instansi && formasiOf(f.instansi)) {
    const st = statOf(f.instansi), fm = formasiOf(f.instansi), nm = insNama(f.instansi);
    if (st?.adaData) {
      const rasio = ratioOf(st.pelamar, fm.kebutuhan);
      html += `<div class="stats pelamar-stats">
        <div class="stat hl"><div class="label">Pelamar ${esc(insSingkat(f.instansi))}</div><div class="value accent">${fmt(st.pelamar)}</div><div class="sub">rilis BKN ${esc(D.applicants.waktuLabel)}</div></div>
        <div class="stat"><div class="label">Sudah submit</div><div class="value">${fmt(st.submit)}</div><div class="sub">${fmtPct(st.persenSubmit)} dari pelamar</div></div>
        <div class="stat"><div class="label">Pelamar per kursi</div><div class="value">${fmtRatio(rasio)}</div><div class="sub">${fmt(fm.kebutuhan)} kursi ${esc(insSingkat(f.instansi))}</div></div>
        <div class="stat"><div class="label">Per jabatan</div><div class="value" style="font-size:15px">Belum ada rilis</div><div class="sub">angka di kartu = estimasi</div></div>
      </div>`;
    } else {
      html += `<div class="notice warn"><strong>Pelamar ${esc(nm)}: belum ada rilis.</strong> BKN belum merilis statistik pelamar instansi ini.</div>`;
    }
  } else if (total > 0) {
    html += `<p class="small muted" style="margin:0 0 10px">Pelamar resmi BKN hanya per instansi. Angka pelamar di tiap kartu = estimasi rata-rata; pilih instansi untuk lihat angka resminya.</p>`;
  }
  if (total === 0) {
    html += `<div class="card"><div class="notice">Coba longgarkan filter atau <button class="btn sm" type="button" data-action="reset-formasi">reset filter</button>.</div></div>`;
    return html;
  }
  const estTitle = 'Estimasi rata-rata: pelamar instansi dibagi rata ke semua kursi instansi, lalu dikali kebutuhan formasi ini. BKN belum merilis pelamar per jabatan.';
  html += `<div class="formasi-list">${slice.map((r) => {
    const pe = estPelamar(r);
    return `
    <button class="fcard" type="button" data-action="open-formasi" data-id="${esc(r.id)}">
      <div class="top">
        <span class="jt">${esc(r.jabatan)}</span>
        <span class="pill accent">${fmt(r.jumlah)} formasi</span>
      </div>
      <div class="inst">${esc(insNama(r.instansi))}</div>
      <div class="line" title="${estTitle}"><b>Pelamar:</b> ${pe ? `≈ <strong style="color:var(--ink)">${fmt(Math.max(1, Math.round(pe.est)))}</strong> orang <span class="muted">(estimasi)</span>` : '<span class="muted">belum ada rilis</span>'}</div>
      <div class="line"><b>Jenjang:</b> ${esc(r.jenjang || '—')} · <b>Jenis:</b> ${esc(r.jenisFormasi || '—')}</div>
      <div class="line"><b>Lokasi:</b> ${esc(r.lokasi || '—')}${r.provinsi ? ` · <b>Provinsi:</b> ${esc(r.provinsi)}` : ''}</div>
    </button>`;
  }).join('')}</div>`;

  html += `<div class="pager">
    <button type="button" data-action="page" data-page="${f.page - 1}" ${f.page <= 1 ? 'disabled' : ''} aria-label="Halaman sebelumnya">‹</button>
    ${pageWindow(f.page, pages).map((p) => p === '…'
      ? `<span class="muted" aria-hidden="true">…</span>`
      : `<button type="button" data-action="page" data-page="${p}" class="${p === f.page ? 'active' : ''}" aria-current="${p === f.page ? 'page' : 'false'}">${p}</button>`).join('')}
    <button type="button" data-action="page" data-page="${f.page + 1}" ${f.page >= pages ? 'disabled' : ''} aria-label="Halaman berikutnya">›</button>
    <span class="pinfo">Halaman ${f.page} dari ${fmt(pages)} · <label for="f-perpage">per halaman</label>
      <select id="f-perpage" aria-label="Jumlah formasi per halaman">
        ${[10, 20, 50].map((n) => `<option value="${n}" ${f.perPage === n ? 'selected' : ''}>${n}</option>`).join('')}
      </select>
    </span>
  </div>`;
  return html;
}

function renderFormasiResults() {
  if (S.formasiSearching) return;
  const el = document.getElementById('formasi-results');
  if (!el) return;
  if (!D.formasi) {
    el.innerHTML = S.formasiError
      ? `<div class="card"><div class="notice warn"><strong>Gagal memuat data formasi.</strong> ${esc(S.formasiError)}.</div><div class="actions" style="margin-top:10px"><button class="btn primary" type="button" data-action="retry-formasi">Coba lagi</button></div></div>`
      : formasiLoadingCard();
    return;
  }
  el.innerHTML = formasiResultsHtml();
}

function syncFormasiControls() {
  const f = S.f;
  const set = (id, val) => { const el = document.getElementById(id); if (el && el.value !== val) el.value = val; };
  set('f-q', f.q); set('f-instansi', f.instansi); set('f-jenjang', f.jenjang); set('f-provinsi', f.provinsi); set('f-jenis', f.jenis); set('f-jurusan', f.jurusan); set('f-lokasi', f.lokasi);
}

function openFormasiModal(id) {
  if (!D.formasi) return;
  const r = D.formasi.rows.find((x) => x.id === id);
  if (!r) return;
  S.modalId = id;
  const syarat = (r.syarat || []).map((i) => D.formasi.syaratKamus?.[i]).filter(Boolean);
  const dl = (dt, dd) => `<div><div class="dt">${dt}</div><div class="dd">${dd}</div></div>`;
  const pe = estPelamar(r);
  const pelamarDd = pe
    ? `<strong>Belum ada rilis resmi.</strong> BKN belum merilis pelamar per jabatan.<br><span class="small muted">Estimasi ≈ ${fmt(Math.max(1, Math.round(pe.est)))} pelamar (pelamar instansi dibagi rata ke ${fmt(pe.formasi.kebutuhan)} kursi ${esc(insSingkat(r.instansi))}).</span><br><span class="small">Pelamar instansi (BKN ${esc(D.applicants.waktuLabel)}): ${fmt(pe.stat.pelamar)} · submit ${fmt(pe.stat.submit)}</span>`
    : '<span class="muted">Belum ada rilis. BKN belum merilis statistik pelamar untuk instansi ini.</span>';
  const gaji = (r.gajiMin || r.gajiMax) ? `${fmtRp(r.gajiMin)} – ${fmtRp(r.gajiMax)} <span class="muted">/ bulan (estimasi)</span>` : '—';
  const usia = (r.usiaMin != null || r.usiaMax != null) ? `${r.usiaMin ?? '—'}–${r.usiaMax ?? '—'} tahun` : '—';
  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  backdrop.id = 'modal';
  backdrop.innerHTML = `
    <div class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
      <div class="modal-head">
        <div>
          <span class="pill accent">${esc(r.jenisFormasi || 'Formasi')}</span> <span class="pill">${fmt(r.jumlah)} formasi</span>
          <h2 id="modal-title">${esc(r.jabatan)}</h2>
          <div class="small" style="color:var(--accent);font-weight:600">${esc(insNama(r.instansi))}</div>
        </div>
        <button class="btn ghost sm" type="button" data-action="close-modal" aria-label="Tutup detail formasi">✕</button>
      </div>
      <div class="dl">
        ${dl('Kode jabatan', esc(r.kode || '—'))}
        ${dl('Jumlah kebutuhan', `<strong>${fmt(r.jumlah)}</strong> orang`)}
        ${dl('Pelamar formasi ini', pelamarDd)}
        ${dl('Jenis formasi', esc(r.jenisFormasi || '—'))}
        ${dl('Jenjang / kualifikasi pendidikan', esc(r.jenjang || '—'))}
        ${dl('Program studi / pendidikan', esc(r.pendidikan || '—'))}
        ${dl('Lokasi penempatan', `${esc(r.lokasi || '—')}${r.provinsi ? `<br><span class="muted">Provinsi terdeteksi: ${esc(r.provinsi)}</span>` : ''}`)}
        ${dl('Rentang usia', esc(usia))}
        ${dl('Estimasi gaji', gaji)}
        ${dl('Deskripsi jabatan', r.deskripsi ? esc(r.deskripsi) : '<span class="muted">Tidak ada deskripsi di data SSCASN.</span>')}
        ${dl(`Persyaratan (${syarat.length})`, syarat.length ? `<ol class="syarat">${syarat.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>` : '<span class="muted">Tidak ada daftar persyaratan tambahan di data SSCASN.</span>')}
      </div>
      <div class="actions">
        <a class="btn primary" href="https://sscasn.bkn.go.id/daftar-formasi" target="_blank" rel="noopener">Cek di SSCASN ↗</a>
        <button class="btn" type="button" data-action="close-modal">Tutup</button>
      </div>
      <p class="small muted" style="margin:10px 0 0">Disalin dari API publik SSCASN BKN (event "Seleksi CASN Nasional 2026"). Teks panjang dipotong; rujukan resmi tetap laman SSCASN.</p>
    </div>`;
  backdrop.addEventListener('click', (e) => { if (e.target === backdrop) closeModal(); });
  document.body.appendChild(backdrop);
  document.body.style.overflow = 'hidden';
  const btn = backdrop.querySelector('[data-action="close-modal"]');
  if (btn) btn.focus();
}

function closeModal() {
  const m = document.getElementById('modal');
  if (m) m.remove();
  document.body.style.overflow = '';
  S.modalId = null;
}

/* ================= jadwal & portal ================= */
function tahapStatus(t) {
  const now = Date.now();
  const s = Date.parse(t.mulai + 'T00:00:00+07:00');
  const e = Date.parse(t.selesai + 'T23:59:59+07:00');
  if (now > e) return 'selesai';
  if (now < s) return 'akan';
  return 'berlangsung';
}

function viewJadwal() {
  const j = D.profil.jadwal;
  const items = j.tahapan.map((t) => ({ ...t, status: tahapStatus(t) }));
  const nowItems = items.filter((t) => t.status === 'berlangsung');
  const next = items.find((t) => t.status === 'akan');
  const kementerian = D.instansi.filter((i) => i.jenis === 'Kementerian');
  const lembaga = D.instansi.filter((i) => i.jenis === 'Lembaga');

  const portalList = (arr) => arr.map((ins) => {
    const s = statOf(ins.key);
    return `<div class="portal">
      <div>
        <div class="pn">${esc(ins.nama)}</div>
        <div class="pu"><a href="${esc(ins.portal)}" target="_blank" rel="noopener">${esc(ins.portalNama)} ↗</a></div>
      </div>
      <div class="row" style="gap:5px">
        ${s?.adaData ? '' : '<span class="pill warn">Belum ada statistik</span>'}
        <a class="btn sm icon-btn" href="#/instansi/${ins.key}" aria-label="Detail ${esc(ins.nama)}" title="Detail">${icon('chevron')}</a>
      </div>
    </div>`;
  }).join('');

  return `
  <div class="view-head">
    <h1>Jadwal &amp; portal resmi</h1>
    <p>27 tahap seleksi CPNS 2026.</p>
  </div>

  <section class="card">
    <span class="pill accent">Status sekarang</span>
    <div style="margin-top:8px;font-weight:700;font-size:15px">
      ${nowItems.length ? `Sedang berlangsung: ${nowItems.map((t) => esc(t.nama)).join(', ')}` : next ? `Berikutnya: ${esc(next.nama)} (${esc(next.label)})` : 'Semua tahap seleksi sudah selesai.'}
    </div>
    <p class="small muted" style="margin:6px 0 0">Status dari jam perangkatmu · jadwal mengikuti ${esc(j.sumber)}.</p>
    ${j.catatan ? `<div class="notice warn" style="margin:12px 0 0"><strong>Jadwal diperbarui:</strong> ${esc(j.catatan)}</div>` : ''}
  </section>

  <div class="cols">
    <section class="card">
      <h2>${esc(j.judul)}</h2>
      <div class="timeline">
        ${items.map((t) => `
          <div class="tl-item ${t.status === 'selesai' ? 'done' : ''} ${t.status === 'berlangsung' ? 'now' : ''} ${t.no === 2 ? 'key' : ''}">
            <span class="tl-dot" aria-hidden="true"></span>
            <div>
              <div class="tl-name">${t.no}. ${esc(t.nama)}</div>
              <div class="tl-date">${esc(t.label)}</div>
              <div class="tl-badges">
                <span class="pill">${esc(t.tahap)}</span>
                <span class="pill ${t.status === 'berlangsung' ? 'accent' : t.status === 'selesai' ? 'green' : ''}">${t.status === 'berlangsung' ? 'Berlangsung' : t.status === 'selesai' ? 'Selesai' : 'Akan datang'}</span>
                ${t.no === 2 && t.status === 'berlangsung' ? '<span class="pill warn">Diperpanjang s.d. 27 Des · submit sebelum 23.59 WIB</span>' : ''}
              </div>
            </div>
          </div>`).join('')}
      </div>
      <p class="small muted" style="margin:10px 0 0">Sumber jadwal: <a href="${esc(j.sumberUrl)}" target="_blank" rel="noopener">${esc(j.sumberUrl)} ↗</a> dan <a href="https://sscasn.bkn.go.id/" target="_blank" rel="noopener">SSCASN BKN ↗</a>.</p>
    </section>

    <div>
      <section class="card">
        <h2>Kementerian (15)</h2>
        ${portalList(kementerian)}
        <p class="small muted" style="margin:8px 0 0">Tautan dari pemberitaan resmi dan pengecekan berkala.</p>
      </section>
      <section class="card">
        <h2>Lembaga (9)</h2>
        ${portalList(lembaga)}
      </section>
    </div>
  </div>

  <section class="card" id="tentang-data">
    <h2>Tentang data &amp; pembaruan</h2>
    <ul class="source-list">
      <li><strong>Formasi:</strong> otomatis dari endpoint publik <a href="https://sscasn.bkn.go.id/daftar-formasi" target="_blank" rel="noopener">SSCASN BKN</a>. Data terakhir berubah ${esc(fmtWaktu(D.ringkas.generatedAt))} · ${esc(dicekTeks())}.</li>
      <li><strong>Pelamar:</strong> rilis BKN <a href="https://www.instagram.com/bkngoidofficial/" target="_blank" rel="noopener">@bkngoidofficial</a> (infografik Instagram/X), disalin dari pemberitaan.</li>
      <li><strong>Terakhir:</strong> ${esc(D.applicants.waktuLabel)} · ${fmt(D.applicants.nasional.pelamar)} pelamar · ${fmt(D.applicants.nasional.submit)} submit.</li>
      <li><strong>Belum lengkap:</strong> Kemenpora belum ada rilis. Selisih ${fmt(D.profil.seleksi.totalFormasiResmi - D.ringkas.totalKebutuhan)} dari ${fmt(D.profil.seleksi.totalFormasiResmi)} formasi.</li>
      <li><strong>Offline:</strong> bisa dipasang sebagai PWA dan dibuka tanpa internet.</li>
    </ul>
    <ul class="source-list" style="margin-top:8px">
      ${D.profil.seleksi.sumberResmi.map((s) => `<li><a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.nama)} ↗</a></li>`).join('')}
    </ul>
    <p class="small muted" style="margin:10px 0 0">Dasar hukum: ${esc(D.profil.seleksi.dasarHukum)}.</p>
  </section>`;
}

/* ================= router & shell ================= */
function parseHash() {
  const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  if (parts[0] === 'instansi') {
    if (parts[1]) return { name: 'instansi-detail', key: decodeURIComponent(parts[1]) };
    return { name: 'instansi' };
  }
  if (parts[0] === 'formasi') return { name: 'formasi' };
  if (parts[0] === 'jadwal') return { name: 'jadwal' };
  return { name: 'ringkasan' };
}

function navActive(nav, route) {
  if (nav.id === 'instansi') return route === 'instansi' || route === 'instansi-detail';
  return nav.id === route;
}

function shell(viewHtml) {
  const r = S.route;
  return `
  <div id="offline-bar" class="offline-bar ${navigator.onLine ? 'hidden' : ''}" role="status">Kamu sedang offline. Menampilkan data terakhir yang tersimpan di perangkat.</div>
  <header class="top">
    <div class="top-inner">
      <a class="brand" href="#/">
        <span class="brand-mark" aria-hidden="true">26</span>
        <span><strong>CPNS 2026 Monitor</strong><small>Formasi &amp; pelamar CPNS 2026</small></span>
      </a>
      <nav class="tabs" aria-label="Navigasi utama">
        ${NAV.map((n) => `<a href="${n.href}" class="${navActive(n.id, r) ? 'active' : ''}">${n.label}</a>`).join('')}
      </nav>
      <button class="btn ghost sm icon-btn" id="install-btn" type="button" data-action="install" aria-label="Pasang aplikasi" title="Pasang aplikasi" ${deferredPrompt ? '' : 'hidden'}>${icon('download')}</button>
    </div>
  </header>
  <main id="main">${viewHtml}</main>
  <nav class="bottomnav" aria-label="Navigasi bawah">
    ${NAV.map((n) => `<a href="${n.href}" class="${navActive(n.id, r) ? 'active' : ''}" ${navActive(n.id, r) ? 'aria-current="page"' : ''}>${icon(n.icon)}<span>${n.label}</span></a>`).join('')}
  </nav>`;
}

function render() {
  const route = parseHash();
  S.route = route.name;
  S.detailKey = route.key || null;
  const viewHtml = route.name === 'ringkasan' ? viewRingkasan()
    : route.name === 'instansi' ? viewInstansiList()
    : route.name === 'instansi-detail' ? viewInstansiDetail(route.key)
    : route.name === 'formasi' ? viewFormasi()
    : viewJadwal();
  document.getElementById('app').innerHTML = shell(viewHtml);
  document.title = `${TITLES[route.name] || 'CPNS 2026 Monitor'} · CPNS 2026 Monitor`;
  window.scrollTo(0, 0);
  afterRender(route);
}

function afterRender(route) {
  clearInterval(cdTimer);
  const installBtn = document.getElementById('install-btn');
  if (installBtn) installBtn.hidden = !deferredPrompt;
  if (route.name === 'ringkasan') startCountdown();
  if (route.name === 'formasi') {
    if (!D.formasi) {
      if (!S.formasiError) loadFormasi().then(() => { if (S.route === 'formasi') render(); });
    } else {
      renderFormasiResults();
    }
  }
}

function onHashChange() {
  closeModal();
  clearTimeout(formasiSearchTimer);
  S.formasiSearching = false;
  if (parseHash().name !== 'formasi') S.formasiError = null;
  render();
}

/* ================= events ================= */
function debounce(fn) {
  clearTimeout(debounceTimer);
  debounceTimer = setTimeout(fn, 160);
}

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-action]');
  if (!el) return;
  const act = el.dataset.action;
  if (act === 'inst-sort') {
    S.instSort = el.dataset.sort;
    S.instDir = Number(el.dataset.dir) || -1;
    document.querySelectorAll('[data-action="inst-sort"]').forEach((b) => {
      const on = b.dataset.sort === S.instSort && Number(b.dataset.dir) === S.instDir;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', String(on));
    });
    renderInstansiList();
  } else if (act === 'page') {
    const p = Number(el.dataset.page);
    if (!Number.isFinite(p) || p < 1) return;
    S.f.page = p;
    renderFormasiResults();
    const res = document.getElementById('formasi-results');
    if (res) res.scrollIntoView({ behavior: 'smooth', block: 'start' });
  } else if (act === 'cari-formasi') {
    cariFormasi();
  } else if (act === 'reset-formasi') {
    clearTimeout(formasiSearchTimer);
    S.formasiSearching = false;
    const b = document.getElementById('f-cari');
    if (b) { b.disabled = false; b.classList.remove('is-loading'); b.innerHTML = `${icon('search')}<span>Cari formasi</span>`; }
    S.f = { ...S.f, q: '', instansi: '', jenjang: '', provinsi: '', jenis: '', jurusan: '', lokasi: '', page: 1 };
    syncFormasiControls();
    renderFormasiResults();
  } else if (act === 'open-formasi') {
    openFormasiModal(el.dataset.id);
  } else if (act === 'close-modal') {
    closeModal();
  } else if (act === 'lihat-formasi-inst') {
    S.f = { ...S.f, q: '', instansi: el.dataset.key, jenjang: '', provinsi: '', jenis: '', jurusan: '', lokasi: '', page: 1 };
    if (location.hash === '#/formasi') { syncFormasiControls(); renderFormasiResults(); } else location.hash = '#/formasi';
  } else if (act === 'retry-formasi') {
    S.formasiError = null;
    S.formasiLoading = false;
    loadFormasi().then(() => { if (S.route === 'formasi') render(); });
  } else if (act === 'install') {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      deferredPrompt.userChoice.finally(() => { deferredPrompt = null; const b = document.getElementById('install-btn'); if (b) b.hidden = true; });
    }
  }
});

document.addEventListener('input', (e) => {
  const t = e.target;
  if (t.id === 'inst-search') {
    S.instQuery = t.value;
    debounce(renderInstansiList);
  } else if (t.id === 'f-q') {
    S.f.q = t.value; S.f.page = 1;
  } else if (t.id === 'f-jurusan') {
    S.f.jurusan = t.value; S.f.page = 1;
  } else if (t.id === 'f-lokasi') {
    S.f.lokasi = t.value; S.f.page = 1;
  }
});

document.addEventListener('change', (e) => {
  const t = e.target;
  if (t.id === 'f-instansi') { S.f.instansi = t.value; S.f.page = 1; }
  else if (t.id === 'f-jenjang') { S.f.jenjang = t.value; S.f.page = 1; }
  else if (t.id === 'f-provinsi') { S.f.provinsi = t.value; S.f.page = 1; }
  else if (t.id === 'f-jenis') { S.f.jenis = t.value; S.f.page = 1; }
  else if (t.id === 'f-perpage') { S.f.perPage = Number(t.value) || 10; S.f.page = 1; renderFormasiResults(); }
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeModal();
  if (e.key === 'Enter' && ['f-q', 'f-jurusan', 'f-lokasi'].includes(e.target.id)) { e.preventDefault(); cariFormasi(); }
});

window.addEventListener('hashchange', onHashChange);
window.addEventListener('online', () => { const b = document.getElementById('offline-bar'); if (b) b.classList.add('hidden'); });
window.addEventListener('offline', () => { const b = document.getElementById('offline-bar'); if (b) b.classList.remove('hidden'); });

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredPrompt = e;
  const b = document.getElementById('install-btn');
  if (b) b.hidden = false;
});
window.addEventListener('appinstalled', () => {
  deferredPrompt = null;
  const b = document.getElementById('install-btn');
  if (b) b.hidden = true;
});

/* ================= boot ================= */
async function fetchJson(url) {
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`${url} (HTTP ${res.status})`);
  return res.json();
}

async function boot() {
  try {
    const [profil, instansi, applicants, history, ringkas] = await Promise.all([
      fetchJson(`${BASE}data/profil.json`), fetchJson(`${BASE}data/instansi.json`), fetchJson(`${BASE}data/applicants.json`),
      fetchJson(`${BASE}data/history.json`), fetchJson(`${BASE}data/formasi-ringkas.json`)
    ]);
    Object.assign(D, { profil, instansi, applicants, history, ringkas });
    byKey.clear();
    instansi.forEach((i) => byKey.set(i.key, i));
    render();
  } catch (err) {
    document.getElementById('app').innerHTML = `<div class="boot"><p><strong>Gagal memuat data CPNS 2026.</strong></p><p class="small">${esc(err.message || err)}</p><button class="btn primary" type="button" onclick="location.reload()">Coba lagi</button></div>`;
  }
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register(`${BASE}sw.js`, { scope: BASE }).catch(() => {});
  }
}

boot();
