// Draws the partograph as SVG: fetal heart rate, cervicograph with alert/action lines,
// contractions per 10 minutes, and maternal pulse/BP/temperature.
import { HOUR } from './partograph.js';

const W = 860, L = 70, R = 20;
const ns = (tag, attrs, text) => {
  const a = Object.entries(attrs).map(([k, v]) => `${k}="${v}"`).join(' ');
  return text != null ? `<${tag} ${a}>${text}</${tag}>` : `<${tag} ${a}/>`;
};

export function partographSVG(p, now) {
  const start = p.admittedAt;
  const spanH = Math.max(12, Math.ceil((now - start) / HOUR) + 2);
  const x = (t) => L + ((t - start) / HOUR) * ((W - L - R) / spanH);
  const plotW = W - L - R;
  const parts = [];

  // Section layout
  const fhr = { top: 20, h: 150, min: 80, max: 200 };
  const cx = { top: 200, h: 230, min: 0, max: 10 };
  const ct = { top: 460, h: 60 };
  const vit = { top: 575, h: 110, min: 60, max: 180 };
  const H = 715;
  const side = (text, top, h) => ns('text', { x: 18, y: top + h / 2, class: 'label', 'text-anchor': 'middle', transform: `rotate(-90 18 ${top + h / 2})` }, text);

  const yF = (v) => fhr.top + fhr.h - ((v - fhr.min) / (fhr.max - fhr.min)) * fhr.h;
  const yC = (v) => cx.top + cx.h - (v / 10) * cx.h;
  const yV = (v) => vit.top + vit.h - ((v - vit.min) / (vit.max - vit.min)) * vit.h;

  // Hour grid
  for (let h = 0; h <= spanH; h++) {
    const gx = L + (h * plotW) / spanH;
    parts.push(ns('line', { x1: gx, y1: fhr.top, x2: gx, y2: vit.top + vit.h, class: 'grid' }));
    parts.push(ns('text', { x: gx, y: H - 8, class: 'axis', 'text-anchor': 'middle' }, h));
  }
  parts.push(ns('text', { x: L + plotW / 2, y: H + 10, class: 'axis', 'text-anchor': 'middle' }, 'Hours since admission'));

  // Fetal heart rate
  parts.push(ns('rect', { x: L, y: yF(160), width: plotW, height: yF(110) - yF(160), class: 'band' }));
  parts.push(side('Fetal heart', fhr.top, fhr.h));
  [80, 110, 160, 200].forEach((v) => parts.push(ns('text', { x: L - 6, y: yF(v) + 4, class: 'axis', 'text-anchor': 'end' }, v)));
  const fhrPts = p.readings.filter((r) => r.fhr != null);
  if (fhrPts.length) {
    parts.push(ns('polyline', { points: fhrPts.map((r) => `${x(r.t)},${yF(clamp(r.fhr, 80, 200))}`).join(' '), class: 'fhr' }));
    fhrPts.forEach((r) => parts.push(ns('circle', { cx: x(r.t), cy: yF(clamp(r.fhr, 80, 200)), r: 3.5, class: r.fhr < 110 || r.fhr > 160 ? 'pt bad' : 'pt' })));
  }

  // Cervicograph
  parts.push(side('Cervix (cm)', cx.top, cx.h));
  for (let v = 0; v <= 10; v += 2) parts.push(ns('text', { x: L - 6, y: yC(v) + 4, class: 'axis', 'text-anchor': 'end' }, v));
  parts.push(ns('rect', { x: L, y: cx.top, width: plotW, height: cx.h, class: 'frame' }));
  if (p.activeStart) {
    const a0 = p.activeStart;
    const aEnd = a0.t + (10 - a0.d) * HOUR;
    parts.push(ns('line', { x1: x(a0.t), y1: yC(a0.d), x2: x(aEnd), y2: yC(10), class: 'alertline' }));
    parts.push(ns('text', { x: x(aEnd) + 4, y: yC(10) + 12, class: 'linelabel alert' }, 'Alert'));
    parts.push(ns('line', { x1: x(a0.t + 4 * HOUR), y1: yC(a0.d), x2: x(aEnd + 4 * HOUR), y2: yC(10), class: 'actionline' }));
    parts.push(ns('text', { x: x(aEnd + 4 * HOUR) + 4, y: yC(10) + 12, class: 'linelabel action' }, 'Action'));
  }
  const dil = p.readings.filter((r) => r.dilatation != null);
  if (dil.length > 1) parts.push(ns('polyline', { points: dil.map((r) => `${x(r.t)},${yC(r.dilatation)}`).join(' '), class: 'dil' }));
  dil.forEach((r) => {
    const px = x(r.t), py = yC(r.dilatation), s = 6;
    const cls = r.confirmed === false ? 'xmark unconfirmed' : 'xmark';
    parts.push(ns('path', { d: `M${px - s},${py - s}L${px + s},${py + s}M${px + s},${py - s}L${px - s},${py + s}`, class: cls }));
  });

  // Contractions per 10 minutes
  parts.push(side('Contr./10 min', ct.top - 10, ct.h + 20));
  p.readings.filter((r) => r.contractions != null).forEach((r) => {
    const n = clamp(r.contractions, 0, 5), bw = 10, bh = (n / 5) * ct.h;
    const cls = (r.contractionSec ?? 0) >= 40 ? 'bar strong' : (r.contractionSec ?? 0) >= 20 ? 'bar mid' : 'bar';
    parts.push(ns('rect', { x: x(r.t) - bw / 2, y: ct.top + ct.h - bh, width: bw, height: bh, class: cls }));
  });

  // Maternal pulse (dots) and BP (vertical bars)
  parts.push(side('Pulse / BP', vit.top, vit.h));
  parts.push(ns('text', { x: 18, y: vit.top - 12, class: 'label', 'text-anchor': 'middle' }, 'Temp'));
  [60, 100, 140, 180].forEach((v) => parts.push(ns('text', { x: L - 6, y: yV(v) + 4, class: 'axis', 'text-anchor': 'end' }, v)));
  p.readings.forEach((r) => {
    if (r.pulse != null) parts.push(ns('circle', { cx: x(r.t), cy: yV(clamp(r.pulse, 60, 180)), r: 3, class: 'pulse' }));
    if (r.bpSys != null && r.bpDia != null) {
      parts.push(ns('line', { x1: x(r.t), y1: yV(clamp(r.bpSys, 60, 180)), x2: x(r.t), y2: yV(clamp(r.bpDia, 60, 180)), class: r.bpSys >= 140 || r.bpDia >= 90 ? 'bp bad' : 'bp' }));
    }
    if (r.tempC != null) parts.push(ns('text', { x: x(r.t), y: vit.top - 12, class: r.tempC >= 38 ? 'temp bad' : 'temp', 'text-anchor': 'middle' }, `${r.tempC}°`));
  });

  // Now marker
  parts.push(ns('line', { x1: x(now), y1: fhr.top, x2: x(now), y2: vit.top + vit.h, class: 'now' }));

  return `<svg viewBox="0 0 ${W} ${H + 16}" class="partograph" role="img" aria-label="Partograph for bed ${p.bed}">${parts.join('')}</svg>`;
}

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
