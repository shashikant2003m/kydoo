// A folder window: move it by the title bar, resize it from any edge, open as many as you like.
import { useEffect, useRef, useState } from 'react';
import Explorer from './Explorer.jsx';
import { nameOf } from './store.js';
import { closeWindow, raise, setPath } from './windows.js';

const MIN_W = 420, MIN_H = 240;

export default function FolderWindow({ win }) {
  const box = useRef(null);
  const [wall, setWall] = useState(null);
  const [rect, setRect] = useState(null);
  const [max, setMax] = useState(false);
  useEffect(() => {
    raise(box.current);
    const el = box.current.parentElement;
    const watch = new ResizeObserver(() => setWall({ w: el.clientWidth, h: el.clientHeight }));
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  const fit = (r) => {
    const w = Math.min(wall.w, Math.max(MIN_W, r.w)), h = Math.min(wall.h, Math.max(MIN_H, r.h));
    return { w, h, x: Math.max(0, Math.min(r.x, wall.w - w)), y: Math.max(0, Math.min(r.y, wall.h - h)) };
  };
  const step = ((win.id - 1) % 6) * 32; // each new window a little further down
  const shown = wall && (max ? { x: 0, y: 0, ...wall } : fit(rect || { x: wall.w * 0.08 + step, y: wall.h * 0.06 + step, w: wall.w * 0.65, h: wall.h * 0.7 }));
  const shape = (e, edge) => {
    if (e.button || max || !shown || e.target.closest('button')) return;
    e.preventDefault();
    const from = { x: e.clientX, y: e.clientY }, r = shown;
    const move = (ev) => {
      const dx = ev.clientX - from.x, dy = ev.clientY - from.y;
      if (edge === 'move') return setRect(fit({ ...r, x: r.x + dx, y: r.y + dy }));
      let left = r.x, top = r.y, right = r.x + r.w, bottom = r.y + r.h;
      if (edge.includes('w')) left = Math.max(0, Math.min(left + dx, right - MIN_W));
      if (edge.includes('e')) right = Math.min(wall.w, Math.max(right + dx, left + MIN_W));
      if (edge.includes('n')) top = Math.max(0, Math.min(top + dy, bottom - MIN_H));
      if (edge.includes('s')) bottom = Math.min(wall.h, Math.max(bottom + dy, top + MIN_H));
      setRect({ x: left, y: top, w: right - left, h: bottom - top });
    };
    const end = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', end); removeEventListener('pointercancel', end); };
    addEventListener('pointermove', move);
    addEventListener('pointerup', end);
    addEventListener('pointercancel', end);
  };
  const title = win.path ? nameOf(win.path) : 'Files';
  return (
    <div ref={box} className="f-window f-folder" role="dialog" aria-label={title} onPointerDownCapture={() => raise(box.current)}
      style={shown ? { left: shown.x, top: shown.y, width: shown.w, height: shown.h, right: 'auto', bottom: 'auto' } : undefined}>
      {!max && ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'].map((d) => <i key={d} className={`w11-grip ${d}`} onPointerDown={(e) => shape(e, d)} />)}
      <div className="w11-title" onPointerDown={(e) => shape(e, 'move')} onDoubleClick={(e) => !e.target.closest('button') && setMax(!max)}>
        <span>📁 {title}</span>
        <button className="w11-max" aria-label={max ? 'Restore window size' : 'Maximise'} onClick={() => setMax(!max)}>{max ? '❐' : '□'}</button>
        <button aria-label="Close" onClick={() => closeWindow(win.id)}>✕</button>
      </div>
      <Explorer start={win.path} onPath={(path) => setPath(win.id, path)} />
    </div>
  );
}
