// Small dependency-free SVG line chart. series: [{name, color, values}]
export function lineChart(labels, series, title) {
  if (labels.length < 2) return '<p class="muted">Add at least two matches to see a trend.</p>';
  const W = 340, H = 200, L = 38, R = 10, T = 10, B = 26;
  const max = Math.max(1, ...series.flatMap(s => s.values)) * 1.1;
  const x = i => L + i * (W - L - R) / (labels.length - 1);
  const y = v => T + (1 - v / max) * (H - T - B);
  const grid = [0, .25, .5, .75, 1].map(f => {
    const v = f * max;
    return `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="#e2e9e5"/>
      <text x="${L - 6}" y="${y(v) + 4}" text-anchor="end" font-size="11" fill="#5d6f68">${Math.round(v)}</text>`;
  }).join('');
  const lines = series.map(s => `<polyline fill="none" stroke="${s.color}" stroke-width="2"
      points="${s.values.map((v, i) => `${x(i)},${y(v)}`).join(' ')}"/>` +
    s.values.map((v, i) => `<circle cx="${x(i)}" cy="${y(v)}" r="3" fill="${s.color}">
      <title>${labels[i]} · ${s.name}: ${Math.round(v * 10) / 10}</title></circle>`).join('')).join('');
  const legend = series.map(s => `<span><b style="color:${s.color}">●</b> ${s.name}</span>`).join(' ');
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${title}">${grid}${lines}
    <text x="${L}" y="${H - 6}" font-size="11" fill="#5d6f68">${labels[0]}</text>
    <text x="${W - R}" y="${H - 6}" font-size="11" text-anchor="end" fill="#5d6f68">${labels.at(-1)}</text></svg>
    <div class="row muted">${legend}</div>`;
}

export const rolling = (values, n = 5) => values.map((_, i) => {
  const part = values.slice(Math.max(0, i - n + 1), i + 1);
  return part.reduce((a, b) => a + b, 0) / part.length;
});
