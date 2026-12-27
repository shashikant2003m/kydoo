// What a custom watch face is made of, and where it is kept.
import { createStore } from '../store.js';
import { FACES } from '../Faces.jsx';

// Extra designs that are only words and numbers, made to sit on a photo.
export const TEXT_STYLES = ['Big time', 'Stacked', 'Thin'];
export const STYLES = [...TEXT_STYLES, ...FACES.map((f) => f.name)];

export const FONTS = {
  Modern: 'Bahnschrift, "Segoe UI", sans-serif', Clean: '"Segoe UI", system-ui, sans-serif', Serif: 'Georgia, serif',
  Mono: 'Consolas, monospace', Handwritten: '"Segoe Print", cursive', Heavy: 'Impact, "Arial Black", sans-serif',
};

export const DEFAULT = {
  name: 'My face', image: null,
  shape: 'screen', // screen | round | square
  // picture
  fit: 'cover', zoom: 1, x: 50, y: 50, rotate: 0, flip: false,
  brightness: 100, contrast: 100, saturate: 100, blur: 0, sepia: 0, gray: 0, hue: 0,
  tint: '#000000', tintAmount: 20, vignette: 30,
  // wallpaper behind a round or square face
  wall: 'blur', wallColor: '#10131f', wallColor2: '#3b2a6b', ring: '#ffffff', ringWidth: 2,
  // clock
  style: 'Big time', font: 'Modern', color: '#ffffff', hands: '#ffffff', accent: '#ffcc4d',
  size: 60, cx: 50, cy: 45, opacity: 100, seconds: true, h12: true, effect: 'shadow',
  plate: 'none', plateColor: '#000000', plateAmount: 40, plateBlur: 8,
  // date and message
  date: 'long', dateColor: '#ffffff', dateSize: 5, dx: 50, dy: 80,
  text: '', textColor: '#ffffff', textSize: 4, tx: 50, ty: 12,
};

// One-click starting looks. They leave the picture and name alone.
export const LOOKS = {
  'Lock screen': { shape: 'screen', style: 'Big time', size: 62, cx: 50, cy: 36, date: 'long', dy: 58, plate: 'none', effect: 'shadow', tintAmount: 20, blur: 0 },
  'Corner clock': { shape: 'screen', style: 'Thin', size: 38, cx: 24, cy: 74, date: 'long', dx: 24, dy: 88, plate: 'none', effect: 'shadow', tintAmount: 10, blur: 0 },
  'Frosted card': { shape: 'screen', style: 'Big time', size: 55, cx: 50, cy: 48, date: 'short', dy: 66, plate: 'card', plateColor: '#ffffff', plateAmount: 16, plateBlur: 14, effect: 'none' },
  'Photo watch': { shape: 'round', style: 'Classic', size: 92, cx: 50, cy: 50, date: 'short', dy: 66, dateSize: 4, plate: 'none', tintAmount: 30, effect: 'shadow' },
  'Poster': { shape: 'screen', style: 'Stacked', font: 'Heavy', size: 80, cx: 74, cy: 50, date: 'day', dx: 74, dy: 92, plate: 'none', effect: 'none', tintAmount: 25 },
  'Neon night': { shape: 'screen', style: 'Neon', size: 65, cx: 50, cy: 46, accent: '#22d3ee', color: '#ffffff', effect: 'glow', tintAmount: 45, dy: 84 },
};

// A look starts from the defaults every time, so one never piles on top of another.
// Only the user's own things stay: picture and its framing, name, message and time format.
const KEEP = ['id', 'name', 'image', 'fit', 'zoom', 'x', 'y', 'rotate', 'flip', 'text', 'textColor', 'textSize', 'tx', 'ty', 'h12', 'seconds'];
export const applyLook = (face, look) => ({
  ...DEFAULT, ...look, ...Object.fromEntries(KEEP.filter((k) => face[k] !== undefined).map((k) => [k, face[k]])),
});

const reason = (e) => e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
export const faces = createStore({ items: [], ready: false, error: '' });
// The face being edited lives here, so moving to another page does not lose it.
export const draft = createStore({ face: null, picture: null, dirty: false });

export const loadFaces = () => window.faces.load().then(
  (items) => faces.set({ items: items.map((f) => ({ ...DEFAULT, ...f })), ready: true, error: '' }),
  (e) => faces.set({ items: [], ready: false, error: reason(e) }),
);
// Resolves true once it is on disk.
export async function saveFaces(change, picture) {
  if (!faces.get().ready) return false; // never write over a file that could not be read
  const items = change(faces.get().items);
  try {
    await window.faces.save(items, picture);
    if (picture) { keep(picture.name, false, Promise.resolve(picture.data)); keep(picture.name, true, Promise.resolve(picture.thumb)); }
    faces.set({ items, error: '' });
    return true;
  } catch (e) {
    faces.set({ error: `Not saved: ${reason(e)}` });
    return false;
  }
}

// Full pictures are big: keep only the last few. Lists and thumbnails use small copies.
const FULL = 3;
const full = new Map();
const small = new Map();
export const ready = new Map(); // already loaded, so a picture can show on the very first frame

const fetchPicture = (name) => window.faces.picture(name);
async function shrink(src) {
  const image = new Image();
  image.src = src;
  await image.decode();
  const scale = Math.min(1, 480 / Math.max(image.width, image.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/webp', 0.85);
}
function keep(name, thumb, job) {
  const cache = thumb ? small : full;
  const key = `${thumb ? 's' : 'f'}:${name}`;
  cache.set(name, job);
  job.then((src) => ready.set(key, src), () => cache.delete(name));
  if (!thumb && full.size > FULL) {
    const oldest = full.keys().next().value;
    full.delete(oldest);
    ready.delete(`f:${oldest}`);
  }
}
export function loadPicture(name, thumb) {
  const cache = thumb ? small : full;
  if (!cache.has(name)) keep(name, thumb, thumb ? (full.get(name) || fetchPicture(name)).then(shrink) : fetchPicture(name));
  return cache.get(name).catch(() => null);
}

addEventListener('kydoo:data', () => { // the data folder changed
  full.clear(); small.clear(); ready.clear();
  draft.set({ face: null, picture: null, dirty: false });
  faces.set({ items: [], ready: false, error: '' });
  loadFaces();
});

// Shrinks a chosen photo to at most 2560px, so faces stay quick to open and small on disk.
export async function readPicture(file) {
  const image = await createImageBitmap(file).catch(() => { throw new Error('This picture could not be opened. Try a JPG, PNG or WebP file.'); });
  const scale = Math.min(1, 2560 / Math.max(image.width, image.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round(image.height * scale);
  canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
  const data = canvas.toDataURL('image/webp', 0.9);
  return { name: `${crypto.randomUUID()}.webp`, data, thumb: await shrink(data) };
}

// Looks at the picture and picks readable clock colours.
export async function matchColours(src) {
  const image = new Image();
  image.src = src;
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 48;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(image, 0, 0, 48, 48);
  const data = ctx.getImageData(0, 0, 48, 48).data;
  let light = 0, best = null, score = 0;
  for (let i = 0; i < data.length; i += 4) {
    const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
    light += r * 0.3 + g * 0.6 + b * 0.1;
    const max = Math.max(r, g, b), s = (max - Math.min(r, g, b)) * (max / 255);
    if (s > score) { score = s; best = [r, g, b]; }
  }
  const dark = light / (data.length / 4) > 150;
  const main = dark ? '#111827' : '#ffffff';
  // push the strongest colour towards light or dark so it stands out
  const accent = best && score > 40
    ? `#${best.map((v) => Math.round(dark ? v * 0.55 : v + (255 - v) * 0.3).toString(16).padStart(2, '0')).join('')}`
    : dark ? '#b45309' : '#ffcc4d';
  return { color: main, hands: main, dateColor: main, textColor: main, accent, ring: main };
}
