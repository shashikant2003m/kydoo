import { useEffect, useRef, useState } from 'react';
import Icon, { typeName } from './Icons.jsx';
import Menu from './Menu.jsx';
import { raise } from './windows.js';
import { autoScroll } from './autoscroll.js';
import { startDrag } from './drag.js';
import { cancelCut, clip, cutFromBin, deskName, emptyBin, fail, pasteToBin, syncClip, undo, parentOf, restore, status, transfer } from './store.js';

const where = (from) => (from.includes('/') ? [deskName(from.split('/')[0]), ...from.split('/').slice(1, -1)].join(' › ') : 'Desks');
const key = (i) => `bin:${i.id}`;

const DAY = 86400000;
const PERIODS = { any: () => true, today: (t) => t >= new Date().setHours(0, 0, 0, 0), week: (t) => t >= Date.now() - 7 * DAY, month: (t) => t >= Date.now() - 30 * DAY, older: (t) => t < Date.now() - 30 * DAY };
const COLUMNS = [['name', 'Name'], ['from', 'Original location'], ['deleted', 'Date deleted'], ['type', 'Type']];
const shownName = (i) => (i.from.includes('/') ? i.name : deskName(i.from));
const text = { name: shownName, from: (i) => where(i.from), type: typeName };

// embedded: a page inside File view. Otherwise a window on the desktop.
export default function Bin({ onClose, embedded = false }) {
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState('');
  const [place, setPlace] = useState('');
  const [period, setPeriod] = useState('any');
  const [sort, setSort] = useState({ by: 'deleted', down: true });
  const { changed } = status.use();
  const clipboard = clip.use();
  useEffect(() => { syncClip(); addEventListener('focus', syncClip); return () => removeEventListener('focus', syncClip); }, []);
  const [items, setItems] = useState([]);
  const [chosen, setChosen] = useState([]);
  const [menu, setMenu] = useState(null);
  const [rect, setRect] = useState(null);
  const [max, setMax] = useState(false);
  const [wall, setWall] = useState(null);
  const [band, setBand] = useState(null);
  const box = useRef(null), anchor = useRef(null);
  useEffect(() => { window.files.binList().then(setItems, fail); }, [changed]);
  useEffect(() => {
    box.current.focus();
    if (!embedded) raise(box.current);
    if (embedded) return undefined;
    const el = box.current.parentElement;
    const watch = new ResizeObserver(() => setWall({ w: el.clientWidth, h: el.clientHeight }));
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  const visible = items.filter((i) => shownName(i).toLowerCase().includes(query.trim().toLowerCase())
    && (!kind || typeName(i) === kind) && (!place || where(i.from) === place) && PERIODS[period](i.deleted))
    .sort((a, b) => (sort.by === 'deleted' ? a.deleted - b.deleted : text[sort.by](a).localeCompare(text[sort.by](b), undefined, { numeric: true })) * (sort.down ? -1 : 1));
  const filtered = !!(query || kind || place || period !== 'any');
  const clear = () => { setQuery(''); setKind(''); setPlace(''); setPeriod('any'); };
  const choices = (get) => [...new Set(items.map(get))].sort();
  const sortBy = (by) => setSort((s) => ({ by, down: s.by === by ? !s.down : by === 'deleted' }));
  // only what can be seen is ever restored or deleted
  const picked = visible.filter((i) => chosen.includes(key(i)));
  const ids = (list) => list.map((i) => i.id);

  const select = (e, item) => {
    const k = key(item);
    const a = visible.findIndex((i) => key(i) === anchor.current), b = visible.indexOf(item);
    if (e.shiftKey && a >= 0) return setChosen(visible.slice(Math.min(a, b), Math.max(a, b) + 1).map(key));
    anchor.current = k;
    if (e.ctrlKey) setChosen(chosen.includes(k) ? chosen.filter((x) => x !== k) : [...chosen, k]);
    else setChosen([k]);
  };
  const down = (e, item) => {
    box.current.focus();
    if (e.button || e.ctrlKey || e.shiftKey) return;
    const paths = chosen.includes(key(item)) ? picked.map(key) : [key(item)];
    setChosen(paths);
    e.preventDefault();
    // dropped on a desk or folder: restore, then move it there
    startDrag(e, { paths, main: key(item), onDrop: async (target, at) => {
      const dest = target.dataset.drop;
      if (dest === ':bin') return;
      const result = await restore(ids(items.filter((i) => paths.includes(key(i)))));
      if (!result?.done.length) return;
      const restored = result.done.filter((d) => d.from.includes('/')).map((d) => d.to);
      const away = restored.filter((p) => parentOf(p) !== dest);
      const moved = away.length ? await transfer(away, dest, 'move') : null;
      const final = [...restored.filter((p) => parentOf(p) === dest), ...(moved?.done.map((d) => d.to) || [])];
      if (final.length && target.isConnected) target.kydooDrop?.({ paths: final, main: final[0], mode: 'move', ...at });
    } });
  };
  const context = (e, item) => {
    e.preventDefault();
    e.stopPropagation();
    const list = chosen.includes(key(item)) ? picked : [item];
    setChosen(list.map(key));
    setMenu({ x: e.clientX, y: e.clientY, items: [
      { label: 'Cut', keys: 'Ctrl+X', run: () => cutFromBin(ids(list)) },
      { label: list.length > 1 ? `Restore ${list.length} items` : 'Restore', run: () => restore(ids(list)) },
      { label: list.length > 1 ? `Delete ${list.length} items` : 'Delete', danger: true, run: () => emptyBin(ids(list)) },
    ] });
  };
  const keys = (e) => {
    e.stopPropagation(); // keys pressed here must never act on the desktop underneath
    if (e.ctrlKey && e.key.toLowerCase() === 'a') { e.preventDefault(); setChosen(visible.map(key)); }
    else if (e.target.closest('input, select')) return;
    else if (e.ctrlKey && e.key.toLowerCase() === 'x') { e.preventDefault(); cutFromBin(ids(picked)); }
    else if (e.ctrlKey && e.key.toLowerCase() === 'v') { e.preventDefault(); if (!e.repeat) pasteToBin(); }
    else if (e.ctrlKey && e.key.toLowerCase() === 'z') { e.preventDefault(); if (!e.repeat) undo(); }
    else if (e.ctrlKey && e.key.toLowerCase() === 'c') fail(new Error('As in Windows, items in the Recycle Bin can be cut (Ctrl+X) but not copied.'));
    else if (e.key === 'Escape' && clipboard.cut) cancelCut();
    else if (e.key === 'Escape') { if (onClose) onClose(); else setChosen([]); }
    else if (e.key === 'Delete' && picked.length) emptyBin(ids(picked));
    else if (e.key === 'Enter' && picked.length) restore(ids(picked));
  };
  // The window can be moved and resized, but never leaves the desktop.
  const fit = (r) => {
    const w = Math.min(wall.w, Math.max(460, r.w)), h = Math.min(wall.h, Math.max(260, r.h));
    return { w, h, x: Math.max(0, Math.min(r.x, wall.w - w)), y: Math.max(0, Math.min(r.y, wall.h - h)) };
  };
  const shown = wall && (max ? { x: 0, y: 0, ...wall } : fit(rect || { x: wall.w * 0.12, y: wall.h * 0.08, w: wall.w * 0.76, h: wall.h * 0.84 }));
  const track = (move, done) => {
    const end = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', end); removeEventListener('pointercancel', end); done?.(); };
    addEventListener('pointermove', move);
    addEventListener('pointerup', end);
    addEventListener('pointercancel', end);
  };
  const shape = (e, edge) => { // edge: 'move', or any of n s e w
    if (e.button || max || !shown || e.target.closest('button')) return;
    e.preventDefault();
    const from = { x: e.clientX, y: e.clientY }, r = shown;
    track((ev) => {
      const dx = ev.clientX - from.x, dy = ev.clientY - from.y;
      if (edge === 'move') return setRect(fit({ ...r, x: r.x + dx, y: r.y + dy }));
      let left = r.x, top = r.y, right = r.x + r.w, bottom = r.y + r.h;
      if (edge.includes('w')) left = Math.max(0, Math.min(left + dx, right - 460));
      if (edge.includes('e')) right = Math.min(wall.w, Math.max(right + dx, left + 460));
      if (edge.includes('n')) top = Math.max(0, Math.min(top + dy, bottom - 260));
      if (edge.includes('s')) bottom = Math.min(wall.h, Math.max(bottom + dy, top + 260));
      setRect({ x: left, y: top, w: right - left, h: bottom - top });
    });
  };
  // Drag a box over the rows to choose several, as in Windows. Ctrl adds to what is chosen.
  const onName = (e) => e.target.closest('.w11-row > span:first-child');
  const sweep = (e) => {
    const row = e.target.closest('[data-path]');
    box.current.focus();
    if (e.button || (row && !e.ctrlKey && (onName(e) || chosen.includes(row.dataset.path)))) return;
    const list = e.currentTarget, from = { x: e.clientX, y: e.clientY }, top0 = list.scrollTop, base = e.ctrlKey ? chosen : [];
    if (!row && !e.ctrlKey) setChosen([]);
    let swept = false, at = from, last = '';
    const update = () => {
      const ev = { clientX: at.x, clientY: at.y }, y0 = from.y - (list.scrollTop - top0);
      const stamp = `${at.x},${at.y},${y0}`;
      if (stamp === last) return;
      last = stamp;
      if (!swept && Math.hypot(ev.clientX - from.x, ev.clientY - from.y) < 5) return;
      swept = true;
      const l = Math.min(from.x, ev.clientX), t = Math.min(y0, ev.clientY);
      const b = { left: l, top: t, width: Math.abs(ev.clientX - from.x), height: Math.abs(ev.clientY - y0) };
      const seen = list.getBoundingClientRect(), top = Math.max(b.top, seen.top);
      setBand({ ...b, top, height: Math.max(0, Math.min(b.top + b.height, seen.bottom) - top) });
      const hit = [...list.querySelectorAll('[data-path]')].filter((el) => {
        const r = el.getBoundingClientRect();
        return r.right > l && r.left < l + b.width && r.bottom > t && r.top < t + b.height;
      }).map((el) => el.dataset.path);
      setChosen([...new Set([...base, ...hit])]);
    };
    const stop = autoScroll(() => list, () => swept && at, update);
    track((ev) => { at = { x: ev.clientX, y: ev.clientY }; update(); }, () => {
      stop();
      setBand(null);
      if (!swept) return;
      const eat = (c) => c.stopPropagation();
      addEventListener('click', eat, true);
      setTimeout(() => removeEventListener('click', eat, true));
    });
  };
  const blankMenu = (e) => {
    e.preventDefault();
    setMenu({ x: e.clientX, y: e.clientY, items: [
      { label: 'Paste', keys: 'Ctrl+V', disabled: !(clipboard.cut && clipboard.rels.length), run: pasteToBin },
      { label: 'Select all', keys: 'Ctrl+A', disabled: !visible.length, run: () => setChosen(visible.map(key)) },
      { label: 'Sort by', items: [...COLUMNS.map(([by, label]) => ({ label, on: sort.by === by, run: () => setSort((s) => ({ ...s, by })) })), '-',
        { label: 'Ascending', on: !sort.down, run: () => setSort((s) => ({ ...s, down: false })) }, { label: 'Descending', on: sort.down, run: () => setSort((s) => ({ ...s, down: true })) }] },
      { label: 'Clear filters', disabled: !filtered, run: clear },
      '-',
      { label: 'Restore all items', disabled: !items.length, run: () => restore(ids(items)) },
      { label: 'Empty Recycle Bin', danger: true, disabled: !items.length, run: () => emptyBin(ids(items)) },
    ] });
  };

  return (
    <div ref={box} onPointerDownCapture={() => !embedded && raise(box.current)} tabIndex={-1} className={embedded ? 'w11 w11-page' : 'f-window w11'} role={embedded ? 'region' : 'dialog'} aria-label="Recycle Bin" data-drop=":bin" style={shown ? { left: shown.x, top: shown.y, width: shown.w, height: shown.h, right: 'auto', bottom: 'auto' } : undefined} onKeyDown={keys} onContextMenu={(e) => e.preventDefault()}>
      {!embedded && !max && ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'].map((d) => <i key={d} className={`w11-grip ${d}`} onPointerDown={(e) => shape(e, d)} />)}
      {band && <div className="w11-band" style={band} />}
      {!embedded && (
        <div className="w11-title" onPointerDown={(e) => shape(e, 'move')} onDoubleClick={(e) => !e.target.closest('button') && setMax(!max)}><span>🗑 Recycle Bin</span><button className="w11-max" aria-label={max ? 'Restore window size' : 'Maximise'} onClick={() => setMax(!max)}>{max ? '❐' : '□'}</button><button aria-label="Close" onClick={onClose}>✕</button></div>
      )}
      <div className="w11-bar">
        <button disabled={!items.length} onClick={() => emptyBin(ids(items))}>Empty Recycle Bin</button>
        <button disabled={!items.length} onClick={() => restore(ids(items))}>Restore all items</button>
        <button disabled={!picked.length} onClick={() => restore(ids(picked))}>Restore selected</button>
      </div>
      <div className="w11-bar w11-filters">
        <input aria-label="Search the Recycle Bin" placeholder="Search Recycle Bin" value={query} onChange={(e) => setQuery(e.target.value)} />
        <select aria-label="Filter by type" value={kind} onChange={(e) => setKind(e.target.value)}><option value="">All types</option>{choices(typeName).map((v) => <option key={v}>{v}</option>)}</select>
        <select aria-label="Filter by original location" value={place} onChange={(e) => setPlace(e.target.value)}><option value="">All locations</option>{choices((i) => where(i.from)).map((v) => <option key={v}>{v}</option>)}</select>
        <select aria-label="Filter by date deleted" value={period} onChange={(e) => setPeriod(e.target.value)}>
          <option value="any">Any date</option><option value="today">Today</option><option value="week">Last 7 days</option><option value="month">Last 30 days</option><option value="older">Older than 30 days</option>
        </select>
        <button disabled={!filtered} onClick={clear}>Clear filters</button>
        <button disabled={!picked.length} onClick={() => emptyBin(ids(picked))}>Delete selected</button>
      </div>
      <div className="w11-row w11-head">{COLUMNS.map(([by, label]) => <button key={by} onClick={() => sortBy(by)}>{label}{sort.by === by ? (sort.down ? ' ▾' : ' ▴') : ''}</button>)}</div>
      <div className="f-view f-details w11-list" onPointerDown={sweep} onContextMenu={blankMenu}>
        {visible.map((item) => (
          <div key={item.id} data-path={key(item)} className={`f-item w11-row${chosen.includes(key(item)) ? ' on' : ''}`}
            onPointerDown={(e) => (onName(e) || chosen.includes(key(item))) && down(e, item)} onClick={(e) => select(e, item)} onDoubleClick={() => restore([item.id])} onContextMenu={(e) => context(e, item)}>
            <span><Icon item={{ name: item.dir ? item.name : `x.${item.name.split('.').pop()}`, dir: item.dir, path: `bin/${item.id}`, modified: 0 }} />{item.from.includes('/') ? item.name : deskName(item.from)}</span>
            <span>{where(item.from)}</span><span>{new Date(item.deleted).toLocaleString()}</span><span>{typeName(item)}</span>
          </div>
        ))}
        {!items.length && <p className="f-empty">The Recycle Bin is empty. Drag items here to delete them.</p>}
        {items.length > 0 && !visible.length && <p className="f-empty">Nothing matches these filters.</p>}
      </div>
      <div className="w11-status">{filtered ? `${visible.length} of ${items.length}` : items.length} items{picked.length > 0 && `, ${picked.length} selected`}</div>
      {menu && <Menu {...menu} onClose={() => { setMenu(null); box.current?.focus(); }} />}
    </div>
  );
}
