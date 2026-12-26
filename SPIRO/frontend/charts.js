// Dependency-free animated SVG chart. series: [{name, color, values}]
export function lineChart(labels, series, title) {
  if (labels.length < 2) return '<p class="muted">Add at least two entries to see a trend.</p>';
  const W = 340, H = 200, L = 34, R = 10, T = 12, B = 24;
  const max = Math.max(1, ...series.flatMap(s => s.values)) * 1.1;
  const x = i => L + i * (W - L - R) / (labels.length - 1);
  const y = v => T + (1 - v / max) * (H - T - B);
  const grid = [0, .25, .5, .75, 1].map(f => `<line x1="${L}" x2="${W - R}" y1="${y(f * max)}" y2="${y(f * max)}" stroke="#e6eee8"/>
    <text x="${L - 6}" y="${y(f * max) + 4}" text-anchor="end" font-size="10" fill="#64766c">${Math.round(f * max)}</text>`).join('');
  const points = s => s.values.map((v, i) => `${x(i)},${y(v)}`).join(' ');
  const area = `<polygon class="area" fill="${series[0].color}" points="${L},${y(0)} ${points(series[0])} ${x(labels.length - 1)},${y(0)}"/>`;
  const lines = series.map(s => `<polyline class="line" pathLength="1" fill="none" stroke="${s.color}" stroke-width="2.5"
      stroke-linecap="round" stroke-linejoin="round" points="${points(s)}"/>` +
    s.values.map((v, i) => `<circle class="dot" style="--i:${i}" cx="${x(i)}" cy="${y(v)}" r="3.2" fill="#fff" stroke="${s.color}" stroke-width="2">
      <title>${labels[i]} · ${s.name}: ${Math.round(v * 10) / 10}</title></circle>`).join('')).join('');
  const legend = series.map(s => `<span><b style="color:${s.color}">●</b> ${s.name}</span>`).join(' ');
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${title}">${grid}${area}${lines}
    <text x="${L}" y="${H - 6}" font-size="10" fill="#64766c">${labels[0]}</text>
    <text x="${W - R}" y="${H - 6}" font-size="10" text-anchor="end" fill="#64766c">${labels.at(-1)}</text></svg>
    <div class="row muted">${legend}</div>`;
}

export const rolling = (values, n = 5) => values.map((_, i) => {
  const part = values.slice(Math.max(0, i - n + 1), i + 1);
  return part.reduce((a, b) => a + b, 0) / part.length;
});
