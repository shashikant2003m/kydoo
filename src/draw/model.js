// Drawing data: page sizes, object geometry and file clean-up. No DOM in here.
import { inRuns } from './fill.js';

export const SIZES = { '16:9': [900, 506], '4:3': [900, 675], '1:1': [900, 900], A4: [900, 1273], 'A4 wide': [900, 636] };
export const SHAPES = ['rect', 'circle', 'triangle', 'diamond', 'star', 'hexagon', 'heart'];
export const BLANK = { width: 900, height: 506, paper: 'plain' };
export const uid = () => crypto.randomUUID();
export const sizeName = ({ width, height }) => Object.keys(SIZES).find((k) => SIZES[k][0] === width && SIZES[k][1] === height) || '16:9';

// Changing the page never touches the objects, so switching back shows exactly what was there.
export const withPage = (doc, name) => ({ ...doc, canvas: { ...doc.canvas, width: SIZES[name][0], height: SIZES[name][1] } });

let measure = (text, size) => text.length * size * 0.6;
export const setMeasure = (fn) => { measure = fn; };

export function bounds(o) {
  if (o.points) {
    let x = Infinity, y = Infinity, r = -Infinity, b = -Infinity;
    o.points.forEach((p) => { x = Math.min(x, p.x); y = Math.min(y, p.y); r = Math.max(r, p.x); b = Math.max(b, p.y); });
    return { x, y, width: r - x, height: b - y };
  }
  if (o.type === 'text') return { x: o.x, y: o.y - o.fontSize, width: measure(o.text, o.fontSize), height: o.fontSize * 1.25 };
  return { x: Math.min(o.x, o.x + o.width), y: Math.min(o.y, o.y + o.height), width: Math.abs(o.width), height: Math.abs(o.height) };
}

// Moves and scales any object from one box to another.
export function place(o, from, to) {
  const sx = from.width ? to.width / from.width : 1, sy = from.height ? to.height / from.height : 1;
  const X = (x) => to.x + (x - from.x) * sx, Y = (y) => to.y + (y - from.y) * sy;
  if (o.points) return { ...o, points: o.points.map((p) => ({ x: X(p.x), y: Y(p.y) })) };
  if (o.type === 'text') return { ...o, x: X(o.x), y: Y(o.y), fontSize: o.fontSize * sy };
  return { ...o, x: X(o.x), y: Y(o.y), width: o.width * sx, height: o.height * sy };
}

export const shift = (o, dx, dy) => { const b = bounds(o); return place(o, b, { ...b, x: b.x + dx, y: b.y + dy }); };

// Left-to-right flip around the middle of the page, for symmetry drawing.
export function mirror(o, pageWidth) {
  const copy = { ...o, id: `${o.id}-m` };
  if (o.points) return { ...copy, points: o.points.map((p) => ({ x: pageWidth - p.x, y: p.y })) };
  return { ...copy, x: pageWidth - o.x, width: -o.width };
}

// The box around everything that leaves a mark.
export function contentBounds(objects) {
  let x = Infinity, y = Infinity, r = -Infinity, b = -Infinity;
  objects.forEach((o) => {
    if (o.erase) return;
    const box = bounds(o);
    x = Math.min(x, box.x); y = Math.min(y, box.y); r = Math.max(r, box.x + box.width); b = Math.max(b, box.y + box.height);
  });
  return x === Infinity ? null : { x, y, width: r - x, height: b - y };
}

export const offPage = (objects, page) => {
  const b = contentBounds(objects);
  return !!b && (b.x < -12 || b.y < -12 || b.x + b.width > page.width + 12 || b.y + b.height > page.height + 12);
};

// Scales everything together so it sits centred on the page. Only runs when asked.
export function fitContent(objects, page) {
  const from = contentBounds(objects);
  if (!from) return objects;
  const k = Math.min((page.width * 0.9) / Math.max(1, from.width), (page.height * 0.9) / Math.max(1, from.height));
  const ox = (page.width - from.width * k) / 2, oy = (page.height - from.height * k) / 2;
  return objects.map((o) => {
    const b = bounds(o);
    const next = place(o, b, { x: ox + (b.x - from.x) * k, y: oy + (b.y - from.y) * k, width: b.width * k, height: b.height * k });
    if (o.lineWidth) next.lineWidth = o.lineWidth * k;
    if (o.type === 'text') next.fontSize = o.fontSize * k; // a one-letter text has no usable box to scale from
    return next;
  });
}

const nearSegment = (p, a, b, reach) => {
  const dx = b.x - a.x, dy = b.y - a.y;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(p.x - a.x - dx * t, p.y - a.y - dy * t) <= reach;
};

export function touches(o, p) {
  if (o.erase) return false;
  const reach = Math.max(8, (o.lineWidth || 0) / 2 + 4);
  if (o.points) {
    const extra = o.type === 'spray' ? o.lineWidth : 0;
    return o.points.some((a, i) => nearSegment(p, a, o.points[i + 1] || a, reach + extra));
  }
  if (o.type === 'line' || o.type === 'arrow') return nearSegment(p, o, { x: o.x + o.width, y: o.y + o.height }, reach);
  const b = bounds(o);
  if (o.type === 'region') {
    if (!b.width || !b.height) return false;
    return inRuns(o.runs, Math.floor(((p.x - b.x) / b.width) * o.cols), Math.floor(((p.y - b.y) / b.height) * o.rows));
  }
  return p.x >= b.x - 8 && p.x <= b.x + b.width + 8 && p.y >= b.y - 8 && p.y <= b.y + b.height + 8;
}

const round = (n) => Math.round(n * 10) / 10;
const number = Number.isFinite;
const valid = (o) => {
  if (!o || typeof o !== 'object') return false;
  if (o.type === 'pen' || o.type === 'spray') return Array.isArray(o.points) && o.points.length > 0 && o.points.every((p) => number(p?.x) && number(p?.y));
  if (!number(o.x) || !number(o.y)) return false;
  if (o.type === 'text') return typeof o.text === 'string' && number(o.fontSize);
  if (!number(o.width) || !number(o.height)) return false;
  if (o.type === 'image') return typeof o.src === 'string';
  if (o.type === 'region') return Array.isArray(o.runs) && number(o.cols) && number(o.rows);
  return ['line', 'arrow', ...SHAPES].includes(o.type);
};

// Accepts anything read from disk (including old formats) and returns a safe document.
export function parse(value) {
  let data = value;
  if (typeof value === 'string') {
    if (value.startsWith('data:image')) data = { objects: [{ type: 'image', src: value, x: 80, y: 60, width: 740, height: 380 }] };
    else try { data = JSON.parse(value); } catch { data = {}; }
  }
  const page = { ...BLANK, ...data?.canvas };
  if (!(page.width > 0 && page.height > 0)) Object.assign(page, BLANK);
  return { canvas: page, objects: (Array.isArray(data?.objects) ? data.objects : []).filter(valid).map((o) => ({ ...o, id: o.id || uid() })) };
}

// Sub-pixel noise from pointer events only makes files bigger.
export const compact = (o) => (o.points ? { ...o, points: o.points.map((p) => ({ x: round(p.x), y: round(p.y) })) } : o);
