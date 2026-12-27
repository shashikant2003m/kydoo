// One folder on screen. The desktop and the explorer both use it, so everything behaves the same.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Icon, { typeName } from './Icons.jsx';
import Menu from './Menu.jsx';
import * as fsx from './store.js';
import { autoScroll, scrollerOf } from './autoscroll.js';
import { openWindow, raise } from './windows.js';
import { startDrag, takeOutgoing } from './drag.js';

export const CELLS = { large: [118, 124], medium: [96, 104], small: [80, 86] };
export const WALLS = [
  ['Ocean', 'linear-gradient(140deg,#0f3b6e,#1d7ab5 55%,#6cc3c9)'], ['Sunset', 'linear-gradient(160deg,#2b1b54,#a23b72 55%,#f29e4c)'],
  ['Forest', 'linear-gradient(150deg,#0b2e22,#1f6b45 60%,#8cbf6b)'], ['Night', 'radial-gradient(circle at 75% 15%,#3b4a8c,#0b1026 65%)'],
  ['Slate', 'linear-gradient(150deg,#2f3542,#596275)'], ['Plain', 'var(--panel, var(--bg))'],
  ['Aurora', 'linear-gradient(160deg,#04121f,#0f5e59 45%,#7c3aed 85%)'], ['Candy', 'linear-gradient(135deg,#ff7eb3,#8f7bff 60%,#5ad1ff)'],
  ['Desert', 'linear-gradient(170deg,#f6d7a7,#d98c5f 55%,#7a3e2b)'], ['Carbon', 'repeating-linear-gradient(45deg,#15171c 0 6px,#1b1e25 6px 12px)'],
];

export const bytes = (n) => (n < 1024 ? `${n} bytes` : n < 1048576 ? `${(n / 1024).toFixed(1)} KB` : n < 1073741824 ? `${(n / 1048576).toFixed(1)} MB` : `${(n / 1073741824).toFixed(2)} GB`);
const date = (ms) => new Date(ms).toLocaleString(undefined, { day: '2-digit', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });

export function useFolder(path, gone) {
  const { changed, ready } = fsx.status.use();
  const [state, setState] = useState({ path: null, items: [] });
  const [focus, setFocus] = useState(0);
  useEffect(() => { // files can change outside the app: look again on return
    const again = () => setFocus((n) => n + 1);
    addEventListener('focus', again);
    return () => removeEventListener('focus', again);
  }, []);
  useEffect(() => {
    if (!ready) return;
    let on = true;
    window.files.list(path).then(
      (items) => on && setState({ path, items }),
      (e) => {
        if (!on) return;
        setState({ path, items: [] });
        // a folder that was deleted, renamed or moved elsewhere: step up to the one that still exists
        if (/ENOENT/.test(e.message) && path.includes('/') && gone) gone(fsx.parentOf(path));
        else fsx.fail(e);
      });
    return () => { on = false; };
  }, [path, changed, focus, ready]);
  return state.path === path ? state.items : [];
}

// Where each desktop icon sits: its saved cell, or the first free one going down then across.
export function arrange(items, places, rows, auto) {
  const used = new Set(), out = {};
  const take = (path, c, r) => { used.add(`${c},${r}`); out[path] = [c, r]; };
  if (!auto) for (const item of items) {
    const p = places[item.path];
    if (p && p[1] < rows && !used.has(`${p[0]},${p[1]}`)) take(item.path, p[0], p[1]);
  }
  let n = 0;
  for (const item of items) {
    if (out[item.path]) continue;
    while (used.has(`${Math.floor(n / rows)},${n % rows}`)) n += 1;
    take(item.path, Math.floor(n / rows), n % rows);
  }
  return out;
}
function Properties({ path, onClose }) {
  const [info, setInfo] = useState(null);
  useEffect(() => { window.files.properties(path).then(setInfo, (e) => { fsx.fail(e); onClose(); }); }, [path]);
  return createPortal(
    <div className="confirm-back" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="confirm-box f-props" role="dialog" aria-label="Properties">
        <h3>{fsx.nameOf(path)}</h3>
        {!info ? <p>Reading…</p> : (
          <dl>
            <dt>Type</dt><dd>{typeName({ name: fsx.nameOf(path), dir: info.dir })}</dd>
            <dt>Location</dt><dd>{info.location}</dd>
            <dt>Size</dt><dd>{bytes(info.size)}</dd>
            {info.dir && <><dt>Contains</dt><dd>{info.files} files, {info.folders} folders</dd></>}
            <dt>Created</dt><dd>{date(info.created)}</dd>
            <dt>Modified</dt><dd>{date(info.modified)}</dd>
          </dl>
        )}
        <div className="confirm-buttons"><button autoFocus onClick={onClose}>Close</button></div>
      </div>
    </div>,
    document.body
  );
}

// Only the top view (a folder window above the desktop, say) receives keys and paste.
const stack = [];

export default function FolderView({ folder, layout, onOpenFolder, onUp, filter = '', rows = 1, locked = false, onMaximise, onCustomise }) {
  const all = useFolder(folder, onOpenFolder);
  const p = fsx.prefs.use();
  const { layout: saved } = fsx.status.use();
  const clipboard = fsx.clip.use();
  const { undo: history } = fsx.status.use();
  const [chosen, setChosen] = useState([]);
  const [menu, setMenu] = useState(null);
  const [renaming, setRenaming] = useState(null);
  const [props, setProps] = useState(null);
  const [band, setBand] = useState(null);
  const [over, setOver] = useState(false); // files from Windows hovering
  const box = useRef(null);
  const anchor = useRef(null);
  const me = useRef({});

  const desk = layout === 'desk';
  const root = !folder; // the list of desks
  const [cw, ch] = CELLS[p.size];
  const items = useMemo(() => fsx.sortItems(all.filter((i) => i.name.toLowerCase().includes(filter.toLowerCase())), p.sort, p.down), [all, filter, p.sort, p.down]);
  const places = useMemo(() => (desk ? arrange(items, saved.places, rows, p.auto) : null), [desk, items, saved.places, rows, p.auto]);
  const selected = chosen.filter((path) => items.some((i) => i.path === path));

  // Remember where new icons landed, so they stay there.
  useEffect(() => {
    // Only new icons are saved. An icon shown elsewhere for lack of room keeps its own saved place.
    const fresh = items.filter((i) => !saved.places[i.path]);
    if (!desk || locked || p.auto || !fresh.length) return;
    fsx.saveLayout((l) => ({ ...l, places: { ...l.places, ...Object.fromEntries(fresh.map((i) => [i.path, places[i.path]])) } }));
  }, [desk, locked, p.auto, places]);
  useEffect(() => { setChosen([]); setRenaming(null); setMenu(null); }, [folder]);
  useEffect(() => { if (locked) { setRenaming(null); setChosen([]); } }, [locked]);

  const open = (item) => {
    if (item.dir) return onOpenFolder(item.path);
    window.files.open(item.path).catch(fsx.fail);
  };
  const makeNew = async (isDir) => {
    const path = await fsx.create(folder, isDir);
    if (path) { setChosen([path]); setRenaming(path); }
  };
  const startRename = (path) => { if (!root && !locked && path) setRenaming(path); };
  const finishRename = async (input, item) => {
    const name = input.value.trim();
    setRenaming(null);
    box.current.focus({ preventScroll: true });
    if (name && name !== item.name) { const to = await fsx.rename(item.path, name); if (to) setChosen([to]); }
  };
  const paste = () => fsx.pasteItems(folder);
  const undoItem = () => history.length > 0 && { label: `Undo ${history[history.length - 1].label}`, keys: 'Ctrl+Z', run: fsx.undo };
  const resort = (key) => {
    const down = p.sort === key ? !p.down : false;
    fsx.prefs.set({ sort: key, down });
    if (desk) fsx.saveLayout((l) => ({ ...l, places: { ...l.places, ...arrange(fsx.sortItems(all, key, down), {}, rows, true) } }));
  };

  const itemMenu = (item, paths) => {
    const one = paths.length === 1;
    if (locked) return [{ label: 'Open', run: () => open(item) }, { label: 'Properties', run: () => setProps(item.path) }, '-', { label: 'Maximise to make changes', run: onMaximise }];
    return [
      { label: 'Open', keys: 'Enter', run: () => open(item) },
      one && item.dir && { label: 'Open in new window', run: () => { openWindow(item.path); fsx.prefs.set({ view: 'desktop' }); } },
      one && !item.dir && window.files.isWindows && { label: 'Open with…', run: () => window.files.openWith(item.path) },
      one && { label: 'Show in Windows Explorer', run: () => window.files.reveal(item.path) },
      '-',
      !root && { label: 'Cut', keys: 'Ctrl+X', run: () => fsx.copyItems(paths, 'cut') },
      !root && { label: 'Copy', keys: 'Ctrl+C', run: () => fsx.copyItems(paths, 'copy') },
      item.dir && one && clipboard.count > 0 && { label: 'Paste into folder', run: () => fsx.pasteItems(item.path) },
      !root && { label: 'Duplicate', run: () => fsx.transfer(paths, folder, 'copy') },
      { label: 'Copy to computer…', run: () => fsx.exportItems(paths) },
      '-',
      root ? { label: 'Delete desk', danger: true, disabled: item.path === 'Desk1', run: () => fsx.removeDesk(item.path) }
        : { label: 'Delete', keys: 'Del', danger: true, run: () => fsx.remove(paths) },
      !root && one && { label: 'Rename', keys: 'F2', run: () => startRename(item.path) },
      one && { label: 'Properties', keys: 'Alt+Enter', run: () => setProps(item.path) },
    ];
  };
  const pick = (key, value, label) => ({ label, on: p[key] === value, run: () => fsx.prefs.set({ [key]: value }) });
  const spaceMenu = () => {
    const view = { label: 'View', items: [
      pick('size', 'large', 'Large icons'), pick('size', 'medium', 'Medium icons'), pick('size', 'small', 'Small icons'), '-',
      desk ? { label: 'Auto arrange icons', on: p.auto, run: () => fsx.prefs.set({ auto: !p.auto }) } : pick('list', 'icons', 'Icons'),
      !desk && pick('list', 'details', 'Details'),
    ] };
    const sort = { label: 'Sort by', items: [['name', 'Name'], ['size', 'Size'], ['type', 'Item type'], ['date', 'Date modified']].map(([k, label]) => ({ label: `${label}${p.sort === k ? (p.down ? ' ↓' : ' ↑') : ''}`, on: p.sort === k, run: () => resort(k) })) };
    const again = { label: 'Refresh', keys: 'F5', run: fsx.refresh };
    if (locked) return [view, again, '-', { label: 'Maximise to make changes', run: onMaximise }];
    if (root) return [view, sort, again, '-', { label: 'New desk', run: fsx.addDesk }];
    return [
      view, sort, again, '-',
      clipboard.count > 0 && { label: `Paste${clipboard.count > 1 ? ` ${clipboard.count} items` : ''}`, keys: 'Ctrl+V', run: paste },
      undoItem(),
      (clipboard.count > 0 || history.length > 0) && '-',
      { label: 'New', items: [{ label: 'Folder', keys: 'Ctrl+Shift+N', run: () => makeNew(true) }, { label: 'Text document', run: () => makeNew(false) }] },
      { label: 'Select all', keys: 'Ctrl+A', run: () => setChosen(items.map((i) => i.path)) },
      '-',
      { label: 'Open in Windows Explorer', run: () => window.files.open(folder).catch(fsx.fail) },
      desk && { label: 'Customise this desk…', run: onCustomise },
      desk && { label: 'Add a new desk', run: fsx.addDesk },
      { label: 'Properties', run: () => setProps(folder) },
    ];
  };
  const context = (e, item) => {
    e.preventDefault();
    e.stopPropagation();
    let paths = selected;
    if (item && !selected.includes(item.path)) { paths = [item.path]; setChosen(paths); }
    if (!item) setChosen([]);
    const { clientX: x, clientY: y } = e;
    setMenu({ x, y, items: item ? itemMenu(item, paths) : spaceMenu() });
  };
  const closeMenu = useCallback(() => { setMenu(null); box.current?.focus({ preventScroll: true }); }, []);

  const click = (e, item) => {
    e.stopPropagation();
    if (e.shiftKey && anchor.current) {
      const a = items.findIndex((i) => i.path === anchor.current), b = items.findIndex((i) => i.path === item.path);
      if (a >= 0) return setChosen(items.slice(Math.min(a, b), Math.max(a, b) + 1).map((i) => i.path));
    }
    anchor.current = item.path;
    if (e.ctrlKey || e.metaKey) setChosen(selected.includes(item.path) ? selected.filter((x) => x !== item.path) : [...selected, item.path]);
    else setChosen([item.path]);
  };

  // Arrow keys go to the nearest icon in that direction.
  const step = (key) => {
    const els = [...box.current.querySelectorAll('[data-path]')];
    const from = els.find((el) => el.dataset.path === selected[selected.length - 1]);
    if (!from) return els[0]?.dataset.path;
    const [dx, dy] = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[key];
    const a = from.getBoundingClientRect();
    let best, score = Infinity;
    for (const el of els) {
      const b = el.getBoundingClientRect(), x = b.left - a.left, y = b.top - a.top;
      const along = x * dx + y * dy, across = Math.abs(x * dy) + Math.abs(y * dx);
      if (along > 4 && along + across * 3 < score) { best = el; score = along + across * 3; }
    }
    best?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    return best?.dataset.path;
  };
  const onKey = (e) => {
    if (e.target.closest?.('input, select, textarea, .f-menu, .t-alerts') || document.querySelector('.confirm-back, .prefs')) return;
    const ctrl = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
    const first = items.find((i) => i.path === selected[0]);
    const done = () => { e.preventDefault(); e.stopPropagation(); };
    if (e.key === 'F5') { done(); fsx.refresh(); }
    else if (ctrl && k === 'a') { done(); if (!locked) setChosen(items.map((i) => i.path)); }
    else if (e.key === 'Escape') { setChosen([]); fsx.cancelCut(); }
    else if (e.key === 'Enter' && e.altKey && first) { done(); setProps(first.path); }
    else if (e.key === 'Enter' && first && !e.repeat) { done(); open(first); }
    else if (e.key === 'Backspace' && onUp) { done(); onUp(); }
    else if (e.key.startsWith('Arrow') && !e.altKey) { done(); const next = step(e.key); if (next) { setChosen(e.shiftKey ? [...new Set([...selected, next])] : [next]); anchor.current = next; } }
    else if (locked) return;
    else if (ctrl && e.shiftKey && k === 'n' && !root) { done(); makeNew(true); }
    else if (ctrl && (k === 'c' || k === 'x') && !root) { done(); fsx.copyItems(selected, k === 'c' ? 'copy' : 'cut'); }
    else if (ctrl && k === 'v' && !root) { done(); if (!e.repeat) paste(); }
    else if (ctrl && k === 'z') { done(); if (!e.repeat) fsx.undo(); }
    else if (e.key === 'F2' && first) { done(); startRename(first.path); }
    else if (e.key === 'Delete' && !root && !e.repeat) { done(); fsx.remove(selected, e.shiftKey); }
    else if (!ctrl && !e.altKey && e.key.length === 1) { // jump to a name by typing its first letter
      const from = items.findIndex((i) => i.path === selected[0]);
      const next = [...items.slice(from + 1), ...items.slice(0, from + 1)].find((i) => i.name.toLowerCase().startsWith(k));
      if (next) { done(); setChosen([next.path]); }
    }
  };
  me.current = { onKey };
  useEffect(() => {
    stack.push(me);
    const key = (e) => { if (stack[stack.length - 1] === me) me.current.onKey(e); };
    addEventListener('keydown', key);
    box.current.focus({ preventScroll: true });
    // keys and paste go to the window that was clicked last
    const area = box.current.closest('.f-window') || box.current;
    const activate = () => { stack.splice(stack.indexOf(me), 1); stack.push(me); };
    area.addEventListener('pointerdown', activate, true);
    // something may have been copied in Windows: look when this view opens and when the app is returned to
    const look = () => { if (stack[stack.length - 1] === me) fsx.syncClip(); };
    addEventListener('focus', look);
    look();
    return () => { area.removeEventListener('pointerdown', activate, true); stack.splice(stack.indexOf(me), 1); removeEventListener('keydown', key); removeEventListener('focus', look); };
  }, []);

  /* ---- dropping ---- */
  // Puts the icons where they were dropped, keeping their arrangement and never stacking them.
  const cellAt = (x, y, dx, dy) => {
    const bounds = box.current.querySelector('.f-canvas')?.getBoundingClientRect();
    if (!desk || p.auto || !bounds) return null;
    return [Math.max(0, Math.floor((x - dx - bounds.left + cw / 2) / cw)), Math.max(0, Math.min(rows - 1, Math.floor((y - dy - bounds.top + ch / 2) / ch)))];
  };
  // As in Windows: the group keeps its shape, and whatever runs past the bottom carries on at the top of the next column.
  const cellsFor = (at, paths, main) => {
    const used = new Set(Object.entries(places).filter(([path]) => !paths.includes(path)).map(([, c]) => String(c)));
    const base = places[main];
    const offs = paths.map((path) => ({ path, off: base && places[path] ? [places[path][0] - base[0], places[path][1] - base[1]] : [0, 0] }))
      .sort((a, b) => a.off[0] - b.off[0] || a.off[1] - b.off[1]);
    const c = Math.max(at[0], -Math.min(...offs.map((o) => o.off[0])));
    const r = Math.max(at[1], -Math.min(...offs.map((o) => o.off[1])));
    const cell = (n) => [Math.floor(n / rows), n % rows];
    const next = {};
    for (const { path, off } of offs) {
      let n = (c + off[0]) * rows + r + off[1];
      while (used.has(String(cell(n)))) n += 1;
      next[path] = cell(n);
      used.add(String(next[path]));
    }
    return next;
  };
  // Icons dragged from this or another view and let go on the background here.
  const dropIcons = async ({ paths, main, mode, x, y, dx, dy }) => {
    if (locked || root) return;
    const at = cellAt(x, y, dx, dy);
    const here = paths.every((path) => fsx.parentOf(path) === folder);
    if (here && mode === 'move') { if (at) fsx.placeIcons(cellsFor(at, paths, main)); return; }
    const result = await fsx.transfer(paths, folder, mode);
    if (!result || !at) return;
    const added = result.done.map((d) => d.to);
    const next = cellsFor(at, added, result.done.find((d) => d.from === main)?.to);
    fsx.saveLayout((l) => ({ ...l, places: { ...l.places, ...next } }));
  };
  useEffect(() => { box.current.kydooDrop = dropIcons; });
  // Files dragged in from Windows.
  const dragOver = (e) => {
    if (root || !e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    setOver(true);
  };
  const drop = async (e, target) => {
    if (root || !e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    e.stopPropagation();
    setOver(false);
    // our own icons that went outside and came back are moved, not copied a second time
    const back = takeOutgoing(e.dataTransfer.files);
    if (back) {
      if (locked || back.paths.includes(target)) return;
      if (target) return fsx.transfer(back.paths, target, 'move');
      return dropIcons({ ...back, mode: 'move', x: e.clientX, y: e.clientY, dx: cw / 2, dy: ch / 2 });
    }
    const at = !target && cellAt(e.clientX, e.clientY, cw / 2, ch / 2);
    const result = await fsx.bringIn(e.dataTransfer.files, target || folder);
    if (result && at && result.done.length) {
      const next = cellsFor(at, result.done.map((d) => d.to), result.done[0].to);
      fsx.saveLayout((l) => ({ ...l, places: { ...l.places, ...next } }));
    }
  };

  /* ---- pressing an icon: select, then maybe drag ---- */
  const sweeps = (e, path) => layout === 'details' && !selected.includes(path) && !e.target.closest('.f-first > *');
  const down = (e, item) => {
    if (sweeps(e, item.path)) return;
    if (root || renaming === item.path || e.button !== 0) return;
    const paths = selected.includes(item.path) ? selected : e.ctrlKey ? [...selected, item.path] : [item.path];
    if (!selected.includes(item.path) && !e.ctrlKey && !e.shiftKey) setChosen(paths);
    // Alt + drag hands the files to Windows, to drop into Explorer or another program
    if (e.altKey) { e.currentTarget.draggable = true; return; }
    e.preventDefault();
    box.current.focus({ preventScroll: true });
    startDrag(e, { paths, main: item.path, outOnly: locked });
  };
  const dragOut = (e, item) => {
    e.preventDefault();
    e.currentTarget.draggable = false;
    window.files.startDrag(selected.includes(item.path) ? selected : [item.path]);
  };

  /* ---- drag on empty space to select several ---- */
  const press = (e) => {
    const row = e.target.closest('[data-path]');
    if (e.button || e.target.closest('input, .f-head') || (row && !sweeps(e, row.dataset.path))) return;
    box.current.focus({ preventScroll: true });
    if (locked) return;
    const keep = e.ctrlKey ? selected : [];
    setChosen(keep);
    const view = box.current, scroller = scrollerOf(view);
    const top0 = scroller?.scrollTop || 0, x = e.clientX, y = e.clientY;
    let at = { x, y }, last = '', drawn = false;
    const update = () => {
      const moved = (scroller?.scrollTop || 0) - top0, anchor = y - moved; // the start point travels with the content
      const r = { left: Math.min(x, at.x), top: Math.min(anchor, at.y), right: Math.max(x, at.x), bottom: Math.max(anchor, at.y) };
      if (!drawn && r.right - r.left < 4 && r.bottom - r.top < 4) return;
      if (String(Object.values(r)) === last) return;
      last = String(Object.values(r));
      drawn = true;
      const seen = (scroller || view).getBoundingClientRect(); // the box is drawn inside its own list only
      setBand({ left: Math.max(r.left, seen.left), top: Math.max(r.top, seen.top), right: Math.min(r.right, seen.right), bottom: Math.min(r.bottom, seen.bottom) });
      const hit = [...view.querySelectorAll('[data-path]')].filter((el) => {
        const b = el.getBoundingClientRect();
        return b.left < r.right && b.right > r.left && b.top < r.bottom && b.bottom > r.top;
      }).map((el) => el.dataset.path);
      setChosen([...new Set([...keep, ...hit])]);
    };
    const move = (ev) => { at = { x: ev.clientX, y: ev.clientY }; };
    const stop = autoScroll(() => scroller, () => at, update);
    const end = (ev) => {
      move(ev); update(); stop(); setBand(null);
      if (drawn) { // the click that ends a drag must not replace the selection
        const eat = (c) => c.stopPropagation();
        addEventListener('click', eat, true);
        setTimeout(() => removeEventListener('click', eat, true));
      }
      removeEventListener('pointermove', move); removeEventListener('pointerup', end); removeEventListener('pointercancel', end);
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', end);
    addEventListener('pointercancel', end);
  };

  const label = (item) => (renaming === item.path ? (
    <input className="f-rename" autoFocus defaultValue={item.name} aria-label="New name" maxLength={200}
      onFocus={(e) => { const dot = item.name.lastIndexOf('.'); e.target.setSelectionRange(0, !item.dir && dot > 0 ? dot : item.name.length); }}
      onClick={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { e.currentTarget.value = item.name; e.currentTarget.blur(); } }}
      onBlur={(e) => finishRename(e.target, item)} />
  ) : <span className="f-name">{shownName(item)}</span>);
  const shownName = (item) => (root ? fsx.deskName(item.name) : item.dir ? item.name : item.name.replace(/\.(lnk|url)$/i, ''));
  const itemProps = (item) => ({
    'data-path': item.path, title: `${item.name}\n${typeName(item)}${item.dir ? '' : ` · ${bytes(item.size)}`}`,
    className: `f-item${selected.includes(item.path) ? ' on' : ''}${selected.length === 1 && selected[0] === item.path ? ' only' : ''}${clipboard.cut && clipboard.rels.includes(item.path) ? ' cut' : ''}`,
    onClick: (e) => click(e, item), onDoubleClick: () => open(item), onContextMenu: (e) => context(e, item),
    onPointerDown: (e) => down(e, item), onDragStart: (e) => dragOut(e, item),
    ...(item.dir && { 'data-drop': item.path, onDragOver: dragOver, onDrop: (e) => drop(e, item.path) }),
  });

  const columns = desk ? Math.max(0, ...Object.values(places).map((c) => c[0] + 1)) : 0;
  return (
    <div ref={box} tabIndex={-1} className={`f-view f-${layout} f-${p.size}${over ? ' incoming' : ''}`} style={{ '--cw': `${cw}px`, '--ch': `${ch}px` }} data-drop={root || locked ? undefined : folder}
      onPointerDown={press} onContextMenu={(e) => context(e, null)} onDragOver={dragOver} onDrop={(e) => drop(e, null)} onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget) && setOver(false)}>
      {desk && (
        <div className="f-canvas" style={{ minWidth: columns * cw, height: rows * ch }}>
          {items.map((item) => (
            <div key={item.path} {...itemProps(item)} style={{ left: places[item.path][0] * cw, top: places[item.path][1] * ch }}>
              <Icon item={item} />{label(item)}
            </div>
          ))}
        </div>
      )}
      {layout === 'icons' && <div className="f-grid">{items.map((item) => <div key={item.path} {...itemProps(item)}><Icon item={item} />{label(item)}</div>)}</div>}
      {layout === 'details' && (
        <div className="f-table">
          <div className="f-head">
            {[['name', 'Name'], ['date', 'Date modified'], ['type', 'Type'], ['size', 'Size']].map(([k, t]) => <button key={k} onClick={() => resort(k)}>{t}{p.sort === k ? (p.down ? ' ↓' : ' ↑') : ''}</button>)}
          </div>
          {items.map((item) => (
            <div key={item.path} {...itemProps(item)}>
              <span className="f-first"><Icon item={item} />{label(item)}</span><small>{date(item.modified)}</small><small>{typeName(item)}</small><small>{item.dir ? '' : bytes(item.size)}</small>
            </div>
          ))}
        </div>
      )}
      {!items.length && <p className="f-empty">{filter ? 'Nothing matches your search.' : locked ? 'This desk is empty.' : 'Drop files here, or right-click to make something new.'}</p>}
      {band && createPortal(<div className="f-band" style={{ left: band.left, top: band.top, width: band.right - band.left, height: band.bottom - band.top }} />, document.body)}
      {menu && <Menu {...menu} onClose={closeMenu} />}
      {props && <Properties path={props} onClose={() => setProps(null)} />}
    </div>
  );
}
