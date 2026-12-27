// Everything that puts pixels on a canvas.
import { bounds, setMeasure } from './model.js';

let meter;
setMeasure((text, size) => {
  meter ||= document.createElement('canvas').getContext('2d');
  meter.font = `700 ${size}px Segoe UI`;
  return meter.measureText(text).width;
});

const sheet = (width, height) => Object.assign(document.createElement('canvas'), { width, height });

// Fill shapes are stored as pixel runs; turn them into a picture once and reuse it.
const regions = new WeakMap();
function regionImage(o) {
  const key = `${o.color}|${o.color2 || ''}`;
  let cached = regions.get(o.runs);
  if (cached?.key === key) return cached.canvas;
  const canvas = sheet(o.cols, o.rows), c = canvas.getContext('2d');
  if (o.color2) {
    const g = c.createLinearGradient(0, 0, o.cols, o.rows);
    g.addColorStop(0, o.color); g.addColorStop(1, o.color2);
    c.fillStyle = g;
  } else c.fillStyle = o.color;
  for (let i = 0; i < o.runs.length; i += 3) c.fillRect(o.runs[i + 1], o.runs[i], o.runs[i + 2], 1);
  regions.set(o.runs, { key, canvas });
  return canvas;
}

function outline(c, type, x, y, w, h) {
  const path = (points) => { points.forEach(([a, b], i) => (i ? c.lineTo(a, b) : c.moveTo(a, b))); c.closePath(); };
  const cx = x + w / 2, cy = y + h / 2;
  c.beginPath();
  if (type === 'rect') c.rect(x, y, w, h);
  else if (type === 'circle') c.ellipse(cx, cy, Math.abs(w / 2), Math.abs(h / 2), 0, 0, Math.PI * 2);
  else if (type === 'triangle') path([[cx, y], [x + w, y + h], [x, y + h]]);
  else if (type === 'diamond') path([[cx, y], [x + w, cy], [cx, y + h], [x, cy]]);
  else if (type === 'hexagon') path([[x + w * 0.25, y], [x + w * 0.75, y], [x + w, cy], [x + w * 0.75, y + h], [x + w * 0.25, y + h], [x, cy]]);
  else if (type === 'heart') {
    c.moveTo(cx, y + h);
    c.bezierCurveTo(x - w * 0.2, y + h * 0.5, x + w * 0.1, y - h * 0.15, cx, y + h * 0.25);
    c.bezierCurveTo(x + w * 0.9, y - h * 0.15, x + w * 1.2, y + h * 0.5, cx, y + h);
    c.closePath();
  } else path(Array.from({ length: 10 }, (_, i) => { const a = (i * Math.PI) / 5 - Math.PI / 2, r = i % 2 ? 0.21 : 0.5; return [cx + Math.cos(a) * r * w, cy + Math.sin(a) * r * h]; }));
}

function paint(c, o, image) {
  c.save();
  c.globalAlpha = o.alpha ?? 1;
  if (o.erase) c.globalCompositeOperation = 'destination-out';
  else if (o.behind) c.globalCompositeOperation = 'destination-over';
  c.strokeStyle = c.fillStyle = o.color || '#111827';
  c.lineWidth = o.lineWidth || 4;
  c.lineCap = c.lineJoin = 'round';
  if (o.dash) c.setLineDash([c.lineWidth * 2.5, c.lineWidth * 2]);
  const { x, y, width: w, height: h } = o;
  if (o.type === 'region') { c.imageSmoothingEnabled = false; c.drawImage(regionImage(o), x, y, w, h); }
  else if (o.type === 'image') { const img = image(o.src); if (img.complete && img.naturalWidth) c.drawImage(img, x, y, w, h); }
  else if (o.type === 'text') { c.font = `700 ${o.fontSize}px Segoe UI`; c.fillText(o.text, x, y); }
  else if (o.type === 'spray') {
    // The "random" dots come from their index, so a redraw looks identical.
    const noise = (n) => { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };
    o.points.forEach((p, i) => {
      for (let j = 0; j < 14; j += 1) {
        const n = i * 14 + j, a = noise(n) * Math.PI * 2, r = Math.sqrt(noise(n + 0.5)) * o.lineWidth;
        c.fillRect(p.x + Math.cos(a) * r, p.y + Math.sin(a) * r, 2.2, 2.2);
      }
    });
  } else if (o.type === 'pen') {
    const p = o.points;
    c.beginPath(); c.moveTo(p[0].x, p[0].y);
    for (let i = 1; i < p.length - 1; i += 1) c.quadraticCurveTo(p[i].x, p[i].y, (p[i].x + p[i + 1].x) / 2, (p[i].y + p[i + 1].y) / 2);
    c.lineTo(p[p.length - 1].x + 0.01, p[p.length - 1].y);
    c.stroke();
  } else if (o.type === 'line' || o.type === 'arrow') {
    c.beginPath(); c.moveTo(x, y); c.lineTo(x + w, y + h); c.stroke();
    if (o.type === 'arrow') {
      const a = Math.atan2(h, w), size = 10 + c.lineWidth * 2;
      c.setLineDash([]);
      c.beginPath();
      c.moveTo(x + w - size * Math.cos(a - 0.5), y + h - size * Math.sin(a - 0.5));
      c.lineTo(x + w, y + h);
      c.lineTo(x + w - size * Math.cos(a + 0.5), y + h - size * Math.sin(a + 0.5));
      c.stroke();
    }
  } else {
    outline(c, o.type, x, y, w, h);
    if (o.fill) {
      const b = bounds(o);
      c.save();
      if (o.fill2) {
        const g = c.createLinearGradient(b.x, b.y, b.x + b.width, b.y + b.height);
        g.addColorStop(0, o.fillColor || o.color); g.addColorStop(1, o.fill2);
        c.fillStyle = g;
      } else c.fillStyle = o.fillColor || o.color;
      c.fill();
      c.restore();
    }
    c.stroke();
  }
  c.restore();
}

// The objects alone, on a transparent sheet: the eraser and the bucket never see the paper.
export function renderLayer(objects, page, image, scale = 1) {
  const layer = sheet(Math.round(page.width * scale), Math.round(page.height * scale));
  const c = layer.getContext('2d');
  c.scale(scale, scale);
  objects.forEach((o) => paint(c, o, image));
  return layer;
}

export function render(canvas, objects, page, image, scale = 1) {
  const c = canvas.getContext('2d'), { width, height, paper } = page;
  c.save();
  c.scale(scale, scale);
  c.fillStyle = paper === 'board' ? '#1f3d33' : '#ffffff';
  c.fillRect(0, 0, width, height);
  c.fillStyle = '#c7d7ee';
  if (paper === 'ruled') for (let y = 40; y < height; y += 32) c.fillRect(0, y, width, 1);
  if (paper === 'grid') { for (let y = 30; y < height; y += 30) c.fillRect(0, y, width, 1); for (let x = 30; x < width; x += 30) c.fillRect(x, 0, 1, height); }
  if (paper === 'dots') for (let y = 24; y < height; y += 24) for (let x = 24; x < width; x += 24) c.fillRect(x, y, 2, 2);
  c.restore();
  c.drawImage(renderLayer(objects, page, image, scale), 0, 0);
}

export function thumbnail(doc, image) {
  const scale = 360 / doc.canvas.width;
  const out = sheet(360, Math.round(doc.canvas.height * scale));
  render(out, doc.objects, doc.canvas, image, scale);
  return out.toDataURL('image/jpeg', 0.7);
}

// Big photos are shrunk on the way in so drawing files stay small and quick to open.
export function importImage(file, limit = 1800) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error);
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('That file is not an image this app can read.'));
      img.onload = () => {
        const w = img.naturalWidth || 600, h = img.naturalHeight || 400;
        const k = Math.min(1, limit / Math.max(w, h));
        if (k === 1 && file.type !== 'image/svg+xml') return resolve({ src: reader.result, width: w, height: h });
        const small = sheet(Math.round(w * k), Math.round(h * k));
        small.getContext('2d').drawImage(img, 0, 0, small.width, small.height);
        resolve({ src: small.toDataURL(file.type === 'image/jpeg' ? 'image/jpeg' : 'image/png', 0.9), width: small.width, height: small.height });
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

// A picture of a saved drawing. Waits for inserted photos, so they are not missing from it.
export async function preview(doc) {
  const images = new Map();
  await Promise.all(doc.objects.filter((o) => o.type === 'image').map((o) => {
    const img = new Image();
    img.src = o.src;
    images.set(o.src, img);
    return img.decode().catch(() => {});
  }));
  return thumbnail(doc, (src) => images.get(src));
}
