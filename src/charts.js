// Grafik SVG ringan tanpa pustaka luar.
export function fmtCompact(v) {
  if (v == null) return '';
  if (v >= 1e6) return (v / 1e6).toLocaleString('id-ID', { maximumFractionDigits: v >= 1e7 ? 0 : 1 }) + ' jt';
  if (v >= 1e3) return (v / 1e3).toLocaleString('id-ID', { maximumFractionDigits: v >= 1e4 ? 0 : 1 }) + ' rb';
  return String(Math.round(v));
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Batang berpasangan per rilis: satu kelompok per label, satu batang per seri.
// labels: string[]; sublabels: string[] (boleh kosong); series: [{ name, color, values: (number|null)[], valueColor? }]
export function groupedBarChart({ labels, sublabels = [], series, title = 'Grafik tren', labelFormat = fmtCompact }) {
  const W = 360, H = 232, padL = 10, padR = 10, padT = 26, padB = 56;
  const all = series.flatMap((s) => s.values).filter((v) => v != null);
  const max = Math.max(1, ...all) * 1.14;
  const iw = W - padL - padR, ih = H - padT - padB;
  const n = Math.max(1, labels.length);
  const gw = iw / n;
  const barW = Math.min(22, Math.max(8, (gw - 20) / series.length - 4));
  const gap = 4;
  const groupW = barW * series.length + gap * (series.length - 1);
  const y0 = padT + ih;
  let g = '';

  g += `<line x1="${padL}" y1="${y0}" x2="${W - padR}" y2="${y0}" stroke="#d5dce7" stroke-width="1"/>`;

  labels.forEach((lb, i) => {
    const cx = padL + gw * i + gw / 2;
    const startX = cx - groupW / 2;
    series.forEach((s, si) => {
      const v = s.values[i];
      if (v == null) return;
      const h = Math.max(2, (ih * v) / max);
      const x = startX + si * (barW + gap);
      const y = y0 - h;
      g += `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${h.toFixed(1)}" rx="3" fill="${s.color}"/>`;
      const label = esc(labelFormat(v));
      g += `<text x="${(x + barW / 2).toFixed(1)}" y="${(y - 6).toFixed(1)}" text-anchor="middle" font-size="10" font-weight="600" fill="${s.valueColor || '#111827'}">${label}</text>`;
    });
    g += `<text x="${cx.toFixed(1)}" y="${(y0 + 17).toFixed(1)}" text-anchor="middle" font-size="10.5" font-weight="600" fill="#111827">${esc(lb)}</text>`;
    if (sublabels[i]) {
      g += `<text x="${cx.toFixed(1)}" y="${(y0 + 32).toFixed(1)}" text-anchor="middle" font-size="9.5" fill="#167a52">${esc(sublabels[i])}</text>`;
    }
  });

  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(title)}" preserveAspectRatio="xMidYMid meet">${g}</svg>`;
}
