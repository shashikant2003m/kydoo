// Dragging icons: every chosen icon travels with the pointer, as on the Windows desktop.
// (Windows' own drag picture would show only one and fade the rest.)
import * as fsx from './store.js';
import { autoScroll, scrollerOf } from './autoscroll.js';

let outgoing = null; // what was last handed to Windows
export function takeOutgoing(files) {
  const out = outgoing;
  outgoing = null;
  const names = out?.paths.map((p) => p.split('/').pop()).sort().join('|');
  return out && names === [...files].map((f) => f.name).sort().join('|') ? out : null;
}

export function startDrag(event, { paths, main, outOnly = false, onDrop }) {
  outgoing = null;
  if (event.button !== 0) return;
  const origin = { x: event.clientX, y: event.clientY };
  const view = event.currentTarget.closest('.f-view');
  const grabbed = event.currentTarget.getBoundingClientRect();
  let ghost, badge, hover, spring, pointer, stopScroll;

  const lift = () => {
    ghost = document.createElement('div');
    ghost.className = `f-ghost ${view.className.replace('f-view', '')}`;
    ghost.style.cssText = view.style.cssText;
    const chosen = [...view.querySelectorAll('[data-path]')].filter((el) => paths.includes(el.dataset.path));
    for (const el of chosen.slice(0, 80)) {
      const r = el.getBoundingClientRect(), copy = el.cloneNode(true);
      copy.removeAttribute('data-path');
      copy.removeAttribute('data-drop');
      Object.assign(copy.style, { position: 'fixed', left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`, margin: 0 });
      ghost.appendChild(copy);
    }
    badge = document.createElement('b');
    ghost.appendChild(badge);
    document.body.appendChild(ghost);
    document.body.classList.add('f-dragging');
  };
  const mark = (el) => {
    if (el === hover) return;
    hover?.classList.remove('over');
    clearTimeout(spring);
    hover = el;
    if (!hover) return;
    hover.classList.add('over');
    // resting on a desk tab opens that desk, so the icons can be placed exactly
    if (hover.dataset.spring) spring = setTimeout(() => fsx.prefs.set({ desk: hover.dataset.spring }), 700);
  };
  const targetAt = (x, y) => {
    if (outOnly) return null;
    const el = document.elementFromPoint(x, y)?.closest('[data-drop]');
    return el && !paths.includes(el.dataset.drop) ? el : null;
  };
  const move = (e) => {
    if (!ghost) {
      if (Math.hypot(e.clientX - origin.x, e.clientY - origin.y) < 6) return;
      lift();
      stopScroll = autoScroll(() => scrollerOf(document.elementFromPoint(pointer.x, pointer.y)), () => pointer);
    }
    pointer = { x: e.clientX, y: e.clientY };
    // past the window edge: hand the files to Windows (desktop, Explorer, mail…)
    if (!onDrop && (e.clientX < 0 || e.clientY < 0 || e.clientX >= innerWidth || e.clientY >= innerHeight)) {
      stop();
      outgoing = { paths, main };
      window.files.startDrag(paths);
      return;
    }
    for (const copy of ghost.children) if (copy !== badge) copy.style.translate = `${e.clientX - origin.x}px ${e.clientY - origin.y}px`;
    mark(targetAt(e.clientX, e.clientY));
    const to = hover?.dataset.drop;
    badge.textContent = `${paths.length > 1 ? `${paths.length} items · ` : ''}${outOnly ? 'Drag outside the window' : onDrop ? (to ? 'Restore' : 'Drop on a desk or folder') : to === ':bin' ? 'Delete' : e.ctrlKey ? '+ Copy' : 'Move'}`;
    badge.style.translate = `${e.clientX + 14}px ${e.clientY + 18}px`;
  };
  const stop = () => {
    removeEventListener('pointermove', move);
    removeEventListener('pointerup', up);
    removeEventListener('pointercancel', stop);
    removeEventListener('keydown', escape, true);
    removeEventListener('blur', stop);
    mark(null);
    stopScroll?.();
    ghost?.remove();
    document.body.classList.remove('f-dragging');
  };
  const up = (e) => {
    const dragged = !!ghost;
    const target = dragged && targetAt(e.clientX, e.clientY);
    stop();
    if (!dragged) return;
    // the click that follows a drag must not change the selection
    const eat = (c) => c.stopPropagation();
    addEventListener('click', eat, true);
    setTimeout(() => removeEventListener('click', eat, true));
    if (!target) return;
    if (onDrop) return onDrop(target, { x: e.clientX, y: e.clientY, dx: origin.x - grabbed.left, dy: origin.y - grabbed.top });
    const to = target.dataset.drop, mode = e.ctrlKey ? 'copy' : 'move';
    if (to === ':bin') fsx.remove(paths, false, true);
    else if (target.kydooDrop) target.kydooDrop({ paths, main, mode, x: e.clientX, y: e.clientY, dx: origin.x - grabbed.left, dy: origin.y - grabbed.top });
    else fsx.transfer(paths, to, mode);
  };
  const escape = (e) => { if (e.key === 'Escape') { e.stopPropagation(); stop(); } };
  addEventListener('pointermove', move);
  addEventListener('pointerup', up);
  addEventListener('pointercancel', stop);
  addEventListener('keydown', escape, true);
  addEventListener('blur', stop);
}
