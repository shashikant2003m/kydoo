import { useEffect, useRef, useState } from 'react';
import { floodRegion } from './draw/fill.js';
import { BLANK, SHAPES, SIZES, bounds, compact, fitContent, mirror, offPage, parse, place, shift, sizeName, touches, uid, withPage } from './draw/model.js';
import { importImage, render, renderLayer, thumbnail } from './draw/paint.js';
import './drawing.css';

const TOOLS = [
  ['select', 'Select', 'V', 'M5 3l14 8-6 2-3 6z'], ['pen', 'Pen', 'P', 'M4 20l4-1L19 8l-3-3L5 16z'],
  ['marker', 'Marker', 'H', 'M4 20h7M9 15l8-11 4 3-8 11H9z'], ['spray', 'Spray', 'B', 'M8 10h7v10H8zM10 10V6h3v4M17 5h.1M19 8h.1M20 4h.1'],
  ['eraser', 'Eraser', 'E', 'M4 16L14 5l6 6-8 9H8zM9 11l6 6M12 20h8'], ['fill', 'Paint fill', 'F', 'M5 11l7-7 7 7-7 7zM5 11h14M20 16v3'],
  ['picker', 'Picker', 'I', 'M4 20v-4L14 6l4 4L8 20zM14 4l6 6'], ['text', 'Text', 'T', 'M5 5h14M12 5v15'],
  ['stamp', 'Stamp', 'M', 'M9 4h6l-1 8h4v4H6v-4h4zM5 20h14'], ['line', 'Line', 'L', 'M5 19L19 5'],
  ['arrow', 'Arrow', 'A', 'M5 19L19 5M10 5h9v9'], ['rect', 'Box', 'R', 'M4 6h16v12H4z'],
  ['circle', 'Ellipse', 'C', 'M12 5a8 7 0 100 14 8 7 0 100-14'], ['triangle', 'Triangle', 'G', 'M12 4l9 16H3z'],
  ['diamond', 'Diamond', 'D', 'M12 3l9 9-9 9-9-9z'], ['star', 'Star', 'S', 'M12 3l3 6 6 1-4 4 1 7-6-3-6 3 1-7-4-4 6-1z'],
  ['hexagon', 'Hexagon', 'X', 'M8 4h8l5 8-5 8H8l-5-8z'], ['heart', 'Heart', 'K', 'M12 20C3 13 3 5 8 5c2 0 4 2 4 3 0-1 2-3 4-3 5 0 5 8-4 15z'],
];
const SWATCHES = ['#111827', '#ffffff', '#6b7280', '#ef4444', '#f97316', '#facc15', '#22c55e', '#14b8a6', '#3b82f6', '#6366f1', '#a855f7', '#ec4899'];
const PAPERS = { plain: 'Plain', ruled: 'Ruled', grid: 'Graph', dots: 'Dotted', board: 'Blackboard' };
const STAMPS = ['⭐', '✅', '❌', '❗', '❓', '❤️', '🔥', '💡', '📌', '👍', '😀', '🎯'];
const HINTS = {
  select: 'Click to pick · drag to move · drag a corner to resize (Shift keeps proportions) · double-click text to edit · arrows nudge',
  fill: 'Hover to preview, click to paint. Raise “Close gaps” if paint leaks through an open outline.',
  eraser: 'Drag to erase. [ and ] change the size.',
  text: 'Click where the text should start, type, then press Enter.',
  stamp: 'Pick a sticker above, then click the page.',
  picker: 'Click a colour on the page to use it.',
};
const HOLD = 'Shift keeps shapes even · [ ] size · Ctrl+wheel zoom · Space+drag to pan · paste or drop images';
const hex = (r, g, b) => `#${[r, g, b].map((n) => n.toString(16).padStart(2, '0')).join('')}`;

const Icon = ({ d }) => <svg viewBox="0 0 24 24" aria-hidden="true"><path d={d} /></svg>;

export default function DrawingCanvas({ value, resourceId, name = 'drawing', onChange = () => {}, readOnly = false }) {
  const canvasRef = useRef(null), overRef = useRef(null), stageRef = useRef(null), fileRef = useRef(null), ringRef = useRef(null);
  const images = useRef(new Map()), past = useRef([]), future = useRef([]), drag = useRef(null), merged = useRef({ key: '', at: 0 });
  const pixels = useRef(null), preview = useRef(null), frame = useRef(0), space = useRef(false), typingRef = useRef(null), sprayTimer = useRef(0);
  // `live` is always the newest document, even between two renders.
  const live = useRef({ objects: [], canvas: BLANK });
  const [doc, setDoc] = useState(live.current);
  const [tool, setTool] = useState('pen');
  const [style, setStyle] = useState({ color: '#111827', fillColor: '#facc15', lineWidth: 4, alpha: 1, fill: false, dash: false, fontSize: 32 });
  const [bucket, setBucket] = useState({ tolerance: 40, gap: 2, gradient: false, color2: '#ec4899' });
  const [stamp, setStamp] = useState(STAMPS[0]);
  const [symmetry, setSymmetry] = useState(false);
  const [recent, setRecent] = useState([]);
  const [selected, setSelected] = useState(null);
  const [zoom, setZoom] = useState(1);
  const [fit, setFit] = useState(900);
  const [typing, setTypingState] = useState(null);
  const [missing, setMissing] = useState(false);
  const [notice, setNotice] = useState('');
  const [focus, setFocus] = useState(false);
  const [loaded, setLoaded] = useState(0);
  const { objects, canvas: size } = doc;
  const setTyping = (t) => { typingRef.current = t; setTypingState(t); };

  const show = (next) => { live.current = next; setDoc(next); };
  const image = (src) => {
    let img = images.current.get(src);
    if (!img) { img = new Image(); img.onload = () => setLoaded((n) => n + 1); img.src = src; images.current.set(src, img); }
    return img;
  };

  // The editor reads its data once; after that it is the source of truth (the parent only saves it).
  useEffect(() => {
    if (!resourceId) return show(parse(value));
    window.notes.drawings.load(resourceId).then((d) => { show(parse(d?.data)); setMissing(!d); }, () => setMissing(true));
  }, [resourceId]);

  const emit = (next) => onChange({ objects: next.objects.map(compact), canvas: next.canvas }, () => thumbnail(next, image));
  const save = (next) => { show(next); emit(next); };
  // History holds the whole document, so undo also brings back the page size and paper.
  const remember = (snapshot = live.current) => { past.current = [...past.current.slice(-99), snapshot]; future.current = []; };
  // Quick repeats with the same key (dragging a slider, holding an arrow) become one undo step.
  const commit = (next, key) => {
    const now = Date.now();
    if (!key || merged.current.key !== key || now - merged.current.at > 700) remember();
    merged.current = { key, at: now };
    save(next);
  };
  const setObjects = (list, key) => commit({ ...live.current, objects: list }, key);
  const step = (from, to) => {
    if (!from.current.length) return;
    to.current.push(live.current);
    merged.current.key = '';
    setSelected(null);
    save(from.current.pop());
  };
  const undo = () => step(past, future);
  const redo = () => step(future, past);

  const current = () => live.current.objects.find((o) => o.id === selected);
  const remove = () => { if (selected) { setObjects(live.current.objects.filter((o) => o.id !== selected)); setSelected(null); } };
  const duplicate = () => {
    const o = current();
    if (!o) return;
    const copy = { ...shift(o, 20, 20), id: uid() };
    setObjects([...live.current.objects, copy]); setSelected(copy.id);
  };
  const order = (front) => {
    const o = current();
    if (!o) return;
    const rest = live.current.objects.filter((x) => x.id !== o.id);
    const moved = { ...o, behind: false };
    setObjects(front ? [...rest, moved] : [moved, ...rest]);
  };
  // Changing a control also restyles the selected object.
  const set = (patch) => {
    setStyle((s) => ({ ...s, ...patch }));
    const o = current();
    if (!o) return;
    // A paint-fill takes the main colour; other objects take the control as it is.
    const change = o.type === 'region' ? { ...('color' in patch && { color: patch.color }), ...('alpha' in patch && { alpha: patch.alpha }) } : patch;
    if (Object.keys(change).length) setObjects(live.current.objects.map((x) => (x.id === o.id ? { ...x, ...change } : x)), `${o.id}:${Object.keys(change)}`);
  };
  const use = (color) => set({ color });
  const used = (color) => { if (!SWATCHES.includes(color)) setRecent((r) => [color, ...r.filter((c) => c !== color)].slice(0, 6)); };

  const scale = (fit * zoom) / size.width; // screen pixels per page unit
  const handle = 10 / scale;

  useEffect(() => {
    if (canvasRef.current) render(canvasRef.current, objects, size, image);
    pixels.current = null; // the bucket must look at the new picture
    preview.current = null;
  }, [objects, size, loaded, missing]);

  // Selection box and bucket preview live on their own sheet, so they are never exported or picked.
  const drawOverlay = () => {
    const c = overRef.current?.getContext('2d');
    if (!c) return;
    c.clearRect(0, 0, size.width, size.height);
    const r = preview.current;
    if (r && tool === 'fill') {
      c.fillStyle = style.color;
      c.globalAlpha = 0.4;
      for (let i = 0; i < r.runs.length; i += 3) c.fillRect(r.x + r.runs[i + 1], r.y + r.runs[i], r.runs[i + 2], 1);
      c.globalAlpha = 1;
    }
    const o = current();
    if (!o) return;
    const b = bounds(o);
    c.strokeStyle = '#2563eb'; c.lineWidth = 1.5 / scale; c.setLineDash([6 / scale, 4 / scale]);
    c.strokeRect(b.x, b.y, b.width, b.height);
    c.setLineDash([]); c.fillStyle = '#fff';
    corners(b).forEach(([x, y]) => { c.fillRect(x - handle / 2, y - handle / 2, handle, handle); c.strokeRect(x - handle / 2, y - handle / 2, handle, handle); });
  };
  useEffect(drawOverlay);

  useEffect(() => {
    if (readOnly || !stageRef.current) return;
    const watch = new ResizeObserver(([e]) => setFit(Math.max(200, Math.min(e.contentRect.width, (e.contentRect.height * size.width) / size.height))));
    watch.observe(stageRef.current);
    return () => watch.disconnect();
  }, [size.width, size.height, readOnly, missing]);

  // Ctrl+wheel (or a touchpad pinch) zooms towards the pointer.
  useEffect(() => {
    const stage = stageRef.current;
    if (readOnly || !stage) return;
    const wheel = (e) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const r = stage.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
      setZoom((z) => {
        const next = Math.min(4, Math.max(0.5, z * Math.exp(-e.deltaY * 0.002)));
        const k = next / z, left = (stage.scrollLeft + x) * k - x, top = (stage.scrollTop + y) * k - y;
        requestAnimationFrame(() => stage.scrollTo(left, top));
        return next;
      });
    };
    stage.addEventListener('wheel', wheel, { passive: false });
    return () => stage.removeEventListener('wheel', wheel);
  }, [readOnly, missing]);

  useEffect(() => () => { clearInterval(sprayTimer.current); cancelAnimationFrame(frame.current); }, []);

  const point = (e) => {
    const r = canvasRef.current.getBoundingClientRect();
    return { x: ((e.clientX - r.left) * size.width) / r.width, y: ((e.clientY - r.top) * size.height) / r.height };
  };
  const hit = (p) => [...live.current.objects].reverse().find((o) => touches(o, p));
  const corners = (b) => [[b.x, b.y], [b.x + b.width, b.y], [b.x + b.width, b.y + b.height], [b.x, b.y + b.height]];

  const snapshot = (list) => renderLayer(list, live.current.canvas, image).getContext('2d').getImageData(0, 0, size.width, size.height).data;
  const region = (p) => {
    pixels.current ||= snapshot(live.current.objects);
    return floodRegion(pixels.current, size.width, size.height, p.x, p.y, bucket);
  };

  const pour = (p) => {
    const list = live.current.objects;
    const inside = p.x >= 0 && p.y >= 0 && p.x < size.width && p.y < size.height;
    if (!inside) return;
    const color = style.color, color2 = bucket.gradient ? bucket.color2 : undefined;
    used(color);
    // Clicking an earlier paint-fill that is still visible there just recolours it.
    const old = [...list].reverse().find((o) => o.type === 'region' && touches(o, p));
    if (old && snapshot(list.filter((o) => o !== old))[(Math.floor(p.y) * size.width + Math.floor(p.x)) * 4 + 3] < 16) {
      if (old.color === color && old.color2 === color2 && old.alpha === style.alpha) return;
      return setObjects(list.map((o) => (o === old ? { ...o, color, color2, alpha: style.alpha } : o)));
    }
    const r = region(p);
    if (!r) return;
    const { cols, rows, ...rest } = r;
    setObjects([...list, { id: uid(), type: 'region', ...rest, cols, rows, width: cols, height: rows, color, color2, alpha: style.alpha }]);
  };

  // The ring under the pointer is as thick as the stroke it will draw.
  const freehand = ['pen', 'marker', 'eraser', 'spray'].includes(tool);
  const wide = tool === 'marker' || tool === 'eraser' ? 4 : tool === 'spray' ? 4 : 1;
  const diameter = Math.max(4, style.lineWidth * wide * (tool === 'spray' ? 2 : 1) * scale);
  const follow = (e) => {
    const ring = ringRef.current;
    if (!ring) return;
    const r = canvasRef.current.getBoundingClientRect();
    ring.style.left = `${e.clientX - r.left}px`;
    ring.style.top = `${e.clientY - r.top}px`;
    ring.style.opacity = 1;
  };
  const leave = () => {
    if (ringRef.current) ringRef.current.style.opacity = 0;
    cancelAnimationFrame(frame.current);
    preview.current = null;
    drawOverlay();
  };
  const hover = (p) => {
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      const r = preview.current;
      if (r && touches({ ...r, type: 'region', width: r.cols, height: r.rows }, p)) return; // still in the same area
      preview.current = region(p);
      drawOverlay();
    });
  };

  const addText = () => {
    const t = typingRef.current;
    if (!t) return;
    setTyping(null);
    const list = live.current.objects;
    const text = t.text.trim() && t.text;
    if (t.id) {
      const before = list.find((o) => o.id === t.id);
      if (before && before.text !== text) setObjects(text ? list.map((o) => (o.id === t.id ? { ...o, text } : o)) : list.filter((o) => o.id !== t.id));
      return;
    }
    if (text) setObjects([...list, { id: uid(), type: 'text', x: t.x, y: t.y + style.fontSize / 2, text, fontSize: style.fontSize, color: style.color, alpha: style.alpha }]);
  };
  const editText = (e) => {
    if (tool !== 'select') return;
    const o = hit(point(e));
    if (o?.type === 'text') { setSelected(null); setTyping({ id: o.id, x: o.x, y: o.y - o.fontSize / 2, text: o.text, fontSize: o.fontSize, color: o.color }); }
  };

  // While drawing, `drag.before` is the untouched document and the new stroke is added on top of it.
  const withStroke = (before, o) => ({ ...before, objects: [...before.objects, o, ...(drag.current?.symmetry ? [mirror(o, before.canvas.width)] : [])] });
  const grow = (p) => {
    const d = drag.current;
    if (!d?.stroke) return;
    d.stroke = { ...d.stroke, points: [...d.stroke.points, p] };
    d.last = p;
    show(withStroke(d.before, d.stroke));
  };

  const begin = (e) => {
    if (readOnly) return;
    if (e.button === 1 || (e.button === 0 && space.current)) {
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      drag.current = { pan: true, x: e.clientX, y: e.clientY };
      return;
    }
    if (e.button || drag.current) return;
    e.preventDefault();
    if (typingRef.current) addText();
    const p = point(e);
    if (tool === 'text') return setTyping({ ...p, text: '' });
    if (tool === 'picker') {
      const [r, g, b] = canvasRef.current.getContext('2d').getImageData(p.x, p.y, 1, 1).data;
      setStyle((s) => ({ ...s, color: hex(r, g, b) }));
      used(hex(r, g, b));
      return setTool('pen');
    }
    if (tool === 'fill') return pour(p);
    if (tool === 'stamp') {
      const fontSize = style.fontSize * 2;
      return setObjects([...live.current.objects, { id: uid(), type: 'text', x: p.x - fontSize * 0.6, y: p.y + fontSize * 0.35, text: stamp, fontSize, color: style.color, alpha: style.alpha }]);
    }
    canvasRef.current.setPointerCapture(e.pointerId);
    if (tool === 'select') {
      const chosen = current();
      const b = chosen && bounds(chosen);
      const corner = b ? corners(b).findIndex(([x, y]) => Math.abs(p.x - x) <= handle && Math.abs(p.y - y) <= handle) : -1;
      const o = corner >= 0 ? chosen : hit(p);
      setSelected(o?.id || null);
      if (o) drag.current = { id: o.id, corner, start: p, original: o, before: live.current };
      return;
    }
    const { fontSize, ...look } = style;
    const base = { id: uid(), ...look };
    used(style.color);
    let o;
    if (tool === 'pen') o = { ...base, type: 'pen', points: [p] };
    else if (tool === 'spray') o = { ...base, type: 'spray', points: [p], lineWidth: style.lineWidth * 4 };
    else if (tool === 'marker') o = { ...base, type: 'pen', points: [p], alpha: 0.35, lineWidth: style.lineWidth * 4, dash: false };
    else if (tool === 'eraser') o = { ...base, type: 'pen', points: [p], erase: true, alpha: 1, lineWidth: style.lineWidth * 4, dash: false };
    else o = { ...base, type: tool, x: p.x, y: p.y, width: 0, height: 0, fill2: style.fill && bucket.gradient ? bucket.color2 : undefined };
    drag.current = { draw: true, start: p, last: p, before: live.current, stroke: o, symmetry: symmetry && tool !== 'eraser' };
    setSelected(null);
    show(withStroke(live.current, o));
    if (tool === 'spray') sprayTimer.current = setInterval(() => grow(drag.current?.last), 60); // holding still keeps spraying
  };

  const move = (e) => {
    follow(e);
    const d = drag.current;
    if (!d) { if (tool === 'fill' && !readOnly) hover(point(e)); return; }
    if (d.pan) {
      stageRef.current.scrollBy(d.x - e.clientX, d.y - e.clientY);
      d.x = e.clientX; d.y = e.clientY;
      return;
    }
    const p = point(e);
    let dx = p.x - d.start.x, dy = p.y - d.start.y;
    d.moved = true;
    if (d.draw) {
      if (d.stroke.points) {
        // The browser can deliver several points per frame; keeping them all gives rounder curves.
        const extra = e.nativeEvent.getCoalescedEvents?.() || [];
        const points = (extra.length ? extra : [e]).map(point);
        d.stroke = { ...d.stroke, points: [...d.stroke.points, ...points] };
        d.last = p;
      } else {
        if (e.shiftKey) { // squares, circles and 45° lines
          if (SHAPES.includes(d.stroke.type)) { const s = Math.max(Math.abs(dx), Math.abs(dy)); dx = (Math.sign(dx) || 1) * s; dy = (Math.sign(dy) || 1) * s; }
          else { const a = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4), len = Math.hypot(dx, dy); dx = Math.cos(a) * len; dy = Math.sin(a) * len; }
        }
        d.stroke = { ...d.stroke, width: dx, height: dy };
      }
      return show(withStroke(d.before, d.stroke));
    }
    const b = bounds(d.original);
    let to = { ...b, x: b.x + dx, y: b.y + dy };
    if (d.corner >= 0) {
      const points = corners(b), [ax, ay] = points[(d.corner + 2) % 4], [cx, cy] = points[d.corner];
      let w = Math.max(8, Math.abs(cx + dx - ax)), h = Math.max(8, Math.abs(cy + dy - ay));
      if ((e.shiftKey || d.original.type === 'image' || d.original.type === 'text') && b.width && b.height) {
        const k = Math.max(w / b.width, h / b.height); w = b.width * k; h = b.height * k;
      }
      to = { x: cx < ax ? ax - w : ax, y: cy < ay ? ay - h : ay, width: w, height: h };
    }
    const next = place(d.original, b, to);
    show({ ...d.before, objects: d.before.objects.map((o) => (o.id === d.id ? next : o)) });
  };

  const end = () => {
    const d = drag.current;
    drag.current = null;
    clearInterval(sprayTimer.current);
    if (!d || d.pan || (!d.draw && !d.moved)) return;
    if (d.draw && !d.moved && !d.stroke.points) return show(d.before); // a click leaves no empty shape
    remember(d.before);
    merged.current.key = '';
    save(live.current);
  };

  const addImage = async (file, at) => {
    if (!file?.type.startsWith('image/')) return;
    try {
      const { src, width, height } = await importImage(file);
      const page = live.current.canvas;
      const k = Math.min(1, (page.width * 0.8) / width, (page.height * 0.8) / height);
      const o = { id: uid(), type: 'image', src, x: at ? at.x - (width * k) / 2 : 40, y: at ? at.y - (height * k) / 2 : 40, width: width * k, height: height * k };
      setObjects([...live.current.objects, o]); setSelected(o.id); setTool('select'); setNotice('');
    } catch (e) { setNotice(e.message); }
  };

  useEffect(() => {
    if (readOnly) return;
    const busy = (e) => e.target.closest?.('input:not([type=range]):not([type=checkbox]):not([type=color]), textarea, select') || document.querySelector('.scrim, .drawing-modal-backdrop, .drawing-context-menu');
    const key = (e) => {
      if (busy(e)) return;
      const k = e.key.toLowerCase();
      if (e.ctrlKey || e.metaKey) {
        const run = { z: e.shiftKey ? redo : undo, y: redo, d: duplicate }[k];
        if (run) { e.preventDefault(); run(); }
      } else if (k === ' ') { e.preventDefault(); space.current = true; }
      else if (k === 'delete' || k === 'backspace') remove();
      else if (k === 'escape') { setSelected(null); setFocus(false); }
      else if (k === '[' || k === ']') set({ lineWidth: Math.min(30, Math.max(1, style.lineWidth + (k === ']' ? 1 : -1))) });
      else if (k.startsWith('arrow') && selected && e.target.type !== 'range') {
        e.preventDefault();
        const by = e.shiftKey ? 10 : 1;
        const [dx, dy] = { arrowleft: [-by, 0], arrowright: [by, 0], arrowup: [0, -by], arrowdown: [0, by] }[k];
        setObjects(live.current.objects.map((o) => (o.id === selected ? shift(o, dx, dy) : o)), `${selected}:nudge`);
      } else { const t = TOOLS.find((x) => x[2].toLowerCase() === k); if (t) { setTool(t[0]); setSelected(null); } }
    };
    const up = (e) => { if (e.key === ' ') space.current = false; };
    const paste = (e) => {
      if (busy(e)) return;
      const file = [...(e.clipboardData?.files || [])].find((f) => f.type.startsWith('image/'));
      if (file) { e.preventDefault(); addImage(file); }
    };
    addEventListener('keydown', key); addEventListener('keyup', up); addEventListener('paste', paste);
    return () => { removeEventListener('keydown', key); removeEventListener('keyup', up); removeEventListener('paste', paste); };
  });

  const download = () => {
    const out = document.createElement('canvas');
    out.width = size.width * 2; out.height = size.height * 2; // twice the size, so prints stay sharp
    render(out, live.current.objects, size, image, 2);
    const a = document.createElement('a');
    a.href = out.toDataURL('image/png'); a.download = `${name.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'drawing'}.png`; a.click();
  };

  if (missing) return <p>Drawing not found. It may have been deleted.</p>;

  const paper = (
    <canvas ref={canvasRef} width={size.width} height={size.height} className={`dw-canvas ${tool}`} aria-label="Drawing canvas"
      style={readOnly ? { width: '100%' } : { width: fit * zoom }} onPointerDown={begin} onPointerMove={move} onPointerUp={end} onPointerCancel={end}
      onPointerLeave={leave} onDoubleClick={editText} />
  );
  if (readOnly) return <div className="drawing-editor">{paper}</div>;

  const slider = (label, value, onValue, min, max, stepBy = 1, text = value) => (
    <label>{label}<input type="range" min={min} max={max} step={stepBy} value={value} onChange={(e) => onValue(Number(e.target.value))} /><output>{text}</output></label>
  );
  const chosen = current();
  const shaping = SHAPES.includes(tool) || SHAPES.includes(chosen?.type);

  return (
    <div className={focus ? 'drawing-editor dw focus' : 'drawing-editor dw'}>
      <div className="dw-bar">
        <button onClick={undo} disabled={!past.current.length} title="Undo (Ctrl+Z)">↶ Undo</button>
        <button onClick={redo} disabled={!future.current.length} title="Redo (Ctrl+Y)">↷ Redo</button>
        {tool !== 'fill' && slider('Size', style.lineWidth, (v) => set({ lineWidth: v }), 1, 30)}
        {slider('Opacity', style.alpha, (v) => set({ alpha: v }), 0.1, 1, 0.05, `${Math.round(style.alpha * 100)}%`)}
        {(tool === 'text' || tool === 'stamp') && slider('Text', style.fontSize, (v) => set({ fontSize: v }), 14, 96)}
        {tool === 'fill' && <>
          {slider('Tolerance', bucket.tolerance, (v) => setBucket((b) => ({ ...b, tolerance: v })), 0, 120)}
          {slider('Close gaps', bucket.gap, (v) => setBucket((b) => ({ ...b, gap: v })), 0, 12)}
        </>}
        {shaping && <>
          <label><input type="checkbox" checked={style.fill} onChange={(e) => set({ fill: e.target.checked })} />Fill shape</label>
          <input type="color" aria-label="Shape fill colour" title="Shape fill colour" value={style.fillColor} onChange={(e) => set({ fillColor: e.target.value })} />
          <label><input type="checkbox" checked={style.dash} onChange={(e) => set({ dash: e.target.checked })} />Dashed</label>
        </>}
        {(tool === 'fill' || shaping) && <>
          <label><input type="checkbox" checked={bucket.gradient} onChange={(e) => setBucket((b) => ({ ...b, gradient: e.target.checked }))} />Gradient to</label>
          <input type="color" aria-label="Gradient end colour" title="Gradient end colour" value={bucket.color2} onChange={(e) => setBucket((b) => ({ ...b, color2: e.target.value, gradient: true }))} />
        </>}
        {tool === 'stamp' && <div className="dw-stamps">{STAMPS.map((s) => <button key={s} aria-pressed={stamp === s} onClick={() => setStamp(s)}>{s}</button>)}</div>}
        {chosen && <>
          <button onClick={duplicate} title="Ctrl+D">Duplicate</button>
          <button onClick={() => order(true)}>To front</button>
          <button onClick={() => order(false)}>To back</button>
          <button onClick={remove} title="Delete">Delete object</button>
        </>}
        <span className="dw-space" />
        <button aria-pressed={symmetry} onClick={() => setSymmetry((v) => !v)} title="Draw both halves at once">⇋ Mirror</button>
        <button onClick={() => fileRef.current.click()}>Add image</button>
        <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => { addImage(e.target.files?.[0]); e.target.value = ''; }} />
        <button onClick={download}>Export PNG</button>
        <button onClick={() => { setSelected(null); if (objects.length) setObjects([]); }} title="You can undo this">Clear</button>
        <button aria-pressed={focus} onClick={() => setFocus((v) => !v)} title="Use the whole window (Esc to leave)">⛶ Focus</button>
      </div>
      <div className="dw-main">
        {(notice || offPage(objects, size)) && (
          <div className="dw-note" role="status">
            {notice || 'Part of the drawing is outside this page. Nothing is lost: switch back to see it, or fit it here.'}
            {!notice && <button onClick={() => setObjects(fitContent(live.current.objects, size))}>Fit to page</button>}
            {notice && <button onClick={() => setNotice('')}>OK</button>}
          </div>
        )}
        <div className="dw-tools">
          {TOOLS.map(([id, label, k, d]) => (
            <button key={id} aria-label={label} title={`${label} (${k})`} aria-pressed={tool === id} onClick={() => { setTool(id); setSelected(null); }}><Icon d={d} /><span>{label}</span></button>
          ))}
        </div>
        <div className="dw-stage" ref={stageRef} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); addImage(e.dataTransfer.files?.[0], point(e)); }}>
          <div className="dw-sheet">
            {paper}
            <canvas ref={overRef} width={size.width} height={size.height} className="dw-over" />
            {symmetry && <div className="dw-axis" />}
            {freehand && (
              <div className="dw-ring-layer">
                <i ref={ringRef} className="dw-ring" style={{ width: diameter, height: diameter, background: tool === 'eraser' ? '#ffffffaa' : `${style.color}55` }} />
              </div>
            )}
            {typing && (
              <input className="dw-type" autoFocus value={typing.text} placeholder="Type, then Enter"
                style={{ left: `${(typing.x / size.width) * 100}%`, top: `${(typing.y / size.height) * 100}%`, color: typing.color || style.color, fontSize: (typing.fontSize || style.fontSize) * scale }}
                onChange={(e) => setTyping({ ...typing, text: e.target.value })} onBlur={addText}
                onKeyDown={(e) => { if (e.key === 'Enter') addText(); if (e.key === 'Escape') { e.stopPropagation(); setTyping(null); } }} />
            )}
          </div>
        </div>
      </div>
      <div className="dw-hint">{HINTS[tool] || HOLD}</div>
      <div className="dw-bar">
        <div className="dw-swatches">
          {SWATCHES.map((c) => <button key={c} aria-label={`Colour ${c}`} aria-pressed={style.color === c} style={{ background: c }} onClick={() => use(c)} />)}
          <input type="color" aria-label="Custom colour" title="Custom colour" value={style.color} onChange={(e) => use(e.target.value)} />
          {recent.length > 0 && <small>Recent</small>}
          {recent.map((c) => <button key={c} aria-label={`Recent colour ${c}`} aria-pressed={style.color === c} style={{ background: c }} onClick={() => use(c)} />)}
        </div>
        <span className="dw-space" />
        <label>Paper<select value={size.paper} onChange={(e) => commit({ ...live.current, canvas: { ...live.current.canvas, paper: e.target.value } })}>{Object.entries(PAPERS).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>
        <label>Page<select value={sizeName(size)} onChange={(e) => { setSelected(null); commit(withPage(live.current, e.target.value)); }}>{Object.keys(SIZES).map((k) => <option key={k}>{k}</option>)}</select></label>
        <button onClick={() => setObjects(fitContent(live.current.objects, size))} disabled={!objects.length} title="Scale the drawing to fill this page">Fit drawing</button>
        {slider('Zoom', zoom, setZoom, 0.5, 4, 0.1, '')}
        <button title="Reset zoom" onClick={() => setZoom(1)}>{Math.round(zoom * 100)}%</button>
      </div>
    </div>
  );
}
