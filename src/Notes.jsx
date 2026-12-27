import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import DrawingCanvas from './DrawingCanvas.jsx';
import When from './When.jsx';
import { ask } from './Confirm.jsx';
import { board, noteReminders } from './tools/store.js';
import './notes.css';

const LISTS = [['todo', 'To do', '#e5484d'], ['doing', 'Doing', '#e8890c'], ['done', 'Done', '#30a46c']];
const COLORS = ['', '#fff3a3', '#ffc9de', '#c7f0bd', '#bfe3ff', '#e3d0ff', '#ffd8a8'];
const ICONS = ['', '📌', '📝', '💡', '📚', '🎯', '💻', '🔥', '❤️', '📅'];
const FONTS = { Clean: 'inherit', Handwritten: '"Segoe Print", cursive', Serif: 'Georgia, serif', Mono: 'Consolas, monospace' };
const paint = (n) => {
  const s = { fontFamily: FONTS[n.font] || 'inherit', '--size': `${n.size || 13}px` };
  if (!/^#[0-9a-f]{6}$/i.test(n.color)) return s;
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(n.color.slice(i, i + 2), 16));
  return { ...s, background: n.color, color: r * 0.3 + g * 0.6 + b * 0.1 > 140 ? '#1f2430' : '#fff' };
};
const empty = (n) => !n.title.trim() && !n.text.trim() && !n.drawing && !n.items?.length && !n.date && !n.remind && !n.labels?.length;
const str = (v) => (typeof v === 'string' ? v : '');
const arr = (v) => (Array.isArray(v) ? v.filter((x) => x !== null && x !== undefined) : []);
const NARROW = '(max-width: 1100px)';
const reason = (e) => String(e?.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
const IMPORTANT = { id: 'important', icon: '⭐', name: 'Important' };
const day = (d) => new Date(`${d}T00:00`).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });

export default function Notes() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [unsaved, setUnsaved] = useState('');
  const [narrow, setNarrow] = useState(() => matchMedia(NARROW).matches);
  const [docked, setDocked] = useState(() => localStorage.getItem('upcoming') !== 'hidden'); // wide windows, remembered
  const [drawer, setDrawer] = useState(false); // narrow windows, starts closed
  const [openId, setOpenId] = useState(null);
  const [view, setView] = useState('active');
  const [q, setQ] = useState('');
  const [menu, setMenu] = useState(null);
  const [drag, setDrag] = useState(null);
  const [picked, setPicked] = useState(null); // ids while selecting, otherwise null
  const viewNow = useRef('active');
  const dragged = useRef(false);
  const latest = useRef(null);
  const target = useRef(null);

  // Every change goes through here, so timers and IPC callbacks never use stale data.
  const save = (change) => {
    if (!latest.current) return;
    const next = change(latest.current);
    latest.current = next;
    setData(next);
    const { dir, ...file } = next;
    window.notes.save(file).then(() => setUnsaved(''), (e) => setUnsaved(reason(e)));
  };
  const patch = (id, p) => save((d) => ({ ...d, notes: d.notes.map((n) => (n.id === id ? { ...n, ...p, updatedAt: new Date().toISOString() } : n)) }));

  const show = (r) => {
    if (r.error) {
      latest.current = null; // stops timers writing old notes into another folder
      setData(null);
      return setError(r);
    }
    setError(null);
    setUnsaved('');
    const labels = arr(r.data?.labels).filter((l) => l.id !== IMPORTANT.id);
    let lists = arr(r.data?.lists).filter((l) => l.id);
    if (!lists.length) lists = LISTS.map(([id, name, tint]) => ({ id, name, tint }));
    if (lists.every((l) => l.deleted)) lists = [{ ...lists[0], deleted: false }, ...lists.slice(1)];
    const home = lists.find((l) => !l.deleted).id;
    const seen = new Set();
    // Repair anything a hand edit or an old version may have left, so one bad card cannot break the board.
    const notes = arr(r.data?.notes).filter((n) => typeof n === 'object').map((n) => {
      const id = n.id && !seen.has(n.id) ? n.id : crypto.randomUUID();
      seen.add(id);
      return {
        ...n, id, title: str(n.title), text: str(n.text), date: str(n.date), remind: str(n.remind), labels: arr(n.labels),
        items: arr(n.items).map((i) => ({ text: str(i.text), done: !!i.done })), drawing: str(n.drawing) || null,
        list: lists.some((l) => l.id === n.list) ? n.list : home, state: ['archive', 'bin'].includes(n.state) ? n.state : 'active',
      };
    });
    latest.current = { ...r.data, dir: r.dir, notes, lists, labels: [{ ...IMPORTANT, color: '#e5484d' }, ...labels] };
    setData(latest.current);
  };
  const reload = () => window.notes.load().then(show, (e) => setError({ error: reason(e) }));
  const recover = () => window.notes.restore().then(show, (e) => setError((was) => ({ ...was, error: reason(e) })));
  const chooseFolder = () => window.notes.folder('open').then((r) => r && (r.failed ? setError((was) => ({ ...was, error: r.failed })) : show(r)));

  useEffect(() => {
    reload();
    const off = window.notes.drawings.onSelected?.((drawing) => patch(target.current, { drawing, drawingAt: Date.now() }));
    const close = () => setMenu(null);
    const key = (e) => {
      if (e.key !== 'Escape') return;
      setMenu(null);
      const cancel = document.querySelector('.picker .cancel');
      if (cancel) return cancel.click();
      const done = document.querySelector('.dialog .ok');
      if (!done) { setPicked(null); return setDrawer(false); }
      document.activeElement?.blur(); // keeps a subtask that was typed but not entered
      done.click();
    };
    const moved = (e) => { setPicked(null); setOpenId(null); setMenu(null); setView('active'); show(e.detail); };
    addEventListener('blur', close);
    addEventListener('resize', close);
    addEventListener('kydoo:data', moved);
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', key);
    return () => {
      off?.(); removeEventListener('kydoo:data', moved);
      removeEventListener('blur', close); removeEventListener('resize', close);
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', key);
    };
  }, []);

  // Hand the reminders to the alerts, which ring whichever page is open.
  useEffect(() => {
    noteReminders.set({
      items: (data?.notes || []).filter((n) => n.remind && n.state !== 'bin')
        .map((n) => ({ id: n.id, title: n.title || 'Note reminder', at: new Date(n.remind).getTime(), snooze: n.remindSnooze }))
        .filter((r) => r.at),
      done: (id) => patch(id, { remind: '', remindSnooze: null }),
      snooze: (id) => patch(id, { remindSnooze: Date.now() + 10 * 60000 }),
    });
  }, [data]);
  // Let the dashboard list the notes, open one, or start a new one.
  useEffect(() => {
    const open = (id) => { setPicked(null); setView('active'); setOpenId(id); };
    board.set({
      notes: data?.notes || null,
      failed: !!error,
      open,
      add: () => {
        const list = latest.current?.lists.find((l) => !l.deleted)?.id;
        if (!list) return;
        const card = { id: crypto.randomUUID(), title: '', text: '', items: [], drawing: null, color: '#fff3a3', labels: [], date: '', remind: '', list, state: 'active', updatedAt: new Date().toISOString() };
        save((d) => ({ ...d, notes: [card, ...d.notes] }));
        open(card.id);
      },
    });
  }, [data, error]);
  // If the data folder was not ready (a drive still connecting at sign-in), keep trying.
  useEffect(() => {
    if (error?.kind !== 'folder') return;
    const id = setInterval(reload, 30000);
    return () => clearInterval(id);
  }, [error?.kind]);

  useEffect(() => {
    const query = matchMedia(NARROW);
    const change = () => { setNarrow(query.matches); setDrawer(false); };
    query.addEventListener('change', change);
    return () => query.removeEventListener('change', change);
  }, []);
  useEffect(() => localStorage.setItem('upcoming', docked ? 'shown' : 'hidden'), [docked]);

  // Slide cards and columns from where they were to where they are now.
  const spots = useRef(new Map());
  useLayoutEffect(() => {
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.motion === 'off';
    document.querySelectorAll('[data-flip]').forEach((el) => {
      const key = el.dataset.flip;
      if (!el.offsetWidth) return spots.current.delete(key);
      // Add up the whole chain: the nearest offsetParent changes while the page or a column is animating in.
      let x = 0, y = 0;
      for (let node = el; node; node = node.offsetParent) {
        x += node.offsetLeft + (node === el ? 0 : node.clientLeft);
        y += node.offsetTop + (node === el ? 0 : node.clientTop);
      }
      const now = [x, y], old = spots.current.get(key);
      spots.current.set(key, now);
      if (calm || !old || (old[0] === now[0] && old[1] === now[1])) return;
      el.animate([{ translate: `${old[0] - now[0]}px ${old[1] - now[1]}px` }, { translate: '0 0' }], { duration: 260, easing: 'cubic-bezier(.2,.8,.2,1)' });
    });
  });

  if (error) return (
    <div className="board trouble" role="alert">
      <h2>Your notes could not be opened</h2>
      <p>{error.error}</p>
      {error.dir && <code>{error.dir}</code>}
      <p>Nothing has been changed.</p>
      <div className="row">
        <button onClick={reload}>Try again</button>
        {error.kind === 'file' && <button onClick={recover}>Restore latest backup</button>}
        <button onClick={chooseFolder}>Choose a folder</button>
      </div>
    </div>
  );
  if (!data) return <p>Loading…</p>;

  const add = (list) => {
    const card = { id: crypto.randomUUID(), title: '', text: '', items: [], drawing: null, color: '#fff3a3', labels: [], date: '', remind: '', list, state: 'active', updatedAt: new Date().toISOString() };
    save((d) => ({ ...d, notes: [card, ...d.notes] }));
    setOpenId(card.id);
  };
  const close = () => {
    save((d) => ({ ...d, notes: d.notes.filter((n) => n.id !== openId || !empty(n)) }));
    setOpenId(null);
  };
  const addSub = (input) => {
    const text = input.value.trim();
    if (!text) return;
    input.value = '';
    save((d) => ({ ...d, notes: d.notes.map((n) => (n.id === openId ? { ...n, items: [...(n.items || []), { text, done: false }], updatedAt: new Date().toISOString() } : n)) }));
  };
  // One place for every move. `list` drops into a column; `state` alone only changes the section.
  const send = (ids, { state = 'active', list, before }) => save((d) => {
    const going = new Set(ids);
    const open = (id) => d.lists.some((l) => l.id === id && !l.deleted);
    const first = d.lists.find((l) => !l.deleted).id;
    const change = (n) => {
      if (list) return { ...n, state, list };
      if (state !== 'active') return { ...n, state };
      return { ...n, state, list: d.lists.some((l) => l.id === n.list) ? n.list : first };
    };
    const moved = d.notes.filter((n) => going.has(n.id)).map(change);
    if (!moved.length) return d;
    let notes;
    if (list) {
      notes = d.notes.filter((n) => !going.has(n.id));
      const at = notes.findIndex((n) => n.id === before);
      notes.splice(at < 0 ? notes.length : at, 0, ...moved);
    } else {
      const byId = new Map(moved.map((n) => [n.id, n]));
      notes = d.notes.map((n) => byId.get(n.id) || n);
    }
    // Restoring a card brings its deleted column back.
    const back = new Set(state === 'active' ? moved.map((n) => n.list).filter((id) => !open(id)) : []);
    return { ...d, notes, lists: d.lists.map((l) => (back.has(l.id) ? { ...l, deleted: false } : l)) };
  });
  const toggle = (id) => setPicked((set) => {
    const next = new Set(set);
    next.delete(id) || next.add(id);
    return next;
  });
  // Pointer-based drag: a press only becomes a drag after 6px, so ordinary clicks always open the card.
  const press = (e, id) => {
    if (e.button || e.target.closest('label, input, button')) return;
    const el = e.currentTarget, box = el.getBoundingClientRect(), x = e.clientX, y = e.clientY;
    // Dragging a selected card takes the whole selection (only what is on screen).
    const ids = picked?.has(id) ? shown.filter((n) => picked.has(n.id)).map((n) => n.id) : [id];
    let ghost, spot, spring;
    dragged.current = false;
    const stopSpring = () => { clearTimeout(spring); spring = null; };
    const moving = (ev) => {
      if (!ghost) {
        if (Math.hypot(ev.clientX - x, ev.clientY - y) < 6) return;
        dragged.current = true;
        ghost = el.cloneNode(true);
        ghost.removeAttribute('data-flip');
        ghost.removeAttribute('data-id');
        ghost.classList.remove('picked');
        ghost.classList.add('ghost');
        ghost.style.width = `${box.width}px`;
        if (ids.length > 1) ghost.insertAdjacentHTML('afterbegin', `<b class="count">${ids.length} cards</b>`);
        ghost.style.transformOrigin = `${x - box.left}px ${y - box.top}px`; // shrinks towards the pointer
        document.body.appendChild(ghost);
      }
      ghost.style.left = `${box.left + ev.clientX - x}px`;
      ghost.style.top = `${box.top + ev.clientY - y}px`;
      ghost.style.rotate = `${Math.max(-8, Math.min(8, ev.movementX / 2))}deg`;
      const under = document.elementFromPoint(ev.clientX, ev.clientY);
      const tab = under?.closest('[data-drop]')?.dataset.drop;
      const column = under?.closest('section[data-list]');
      // Over a target (or near the top bar) the card turns into a small preview, so the target stays visible.
      const nearBar = ev.clientY < (document.querySelector('.board .bar')?.getBoundingClientRect().bottom ?? 0) + 40;
      ghost.classList.toggle('mini', !!tab || nearBar || !!under?.closest('.dock'));
      ghost.classList.toggle('aside', !!under?.closest('.dock')); // keeps the zone's label readable
      // Resting on the Board tab opens the board, so a card can be dropped into a chosen column.
      if (tab === 'active' && viewNow.current !== 'active') spring ??= setTimeout(() => setView('active'), 700);
      else stopSpring();
      if (tab) spot = { tab: tab === viewNow.current ? null : tab };
      else if (column && !under.closest('.slot')) {
        // Pinned cards always sit on top, so a card can only be dropped among its own kind.
        const isPinned = (c) => !!latest.current.notes.find((n) => n.id === c)?.pinned;
        const others = [...column.querySelectorAll('article[data-id]')].filter((c) => !ids.includes(c.dataset.id));
        const pinned = isPinned(id);
        const next = others.filter((c) => isPinned(c.dataset.id) === pinned)
          .find((c) => { const r = c.getBoundingClientRect(); return ev.clientY < r.top + r.height / 2; })
          || (pinned ? others.find((c) => !isPinned(c.dataset.id)) : null);
        spot = { list: column.dataset.list, before: next?.dataset.id || null };
      } else if (!column) spot = null;
      setDrag({ ...spot, ids, height: box.height });
    };
    const end = (ev) => {
      removeEventListener('pointermove', moving);
      removeEventListener('pointerup', end);
      removeEventListener('pointercancel', end);
      removeEventListener('blur', end);
      removeEventListener('keydown', escape, true);
      stopSpring();
      ghost?.remove();
      setDrag(null);
      if (ev.type !== 'pointerup' || !ghost || !(spot?.list || spot?.tab)) return;
      send(ids, spot.list ? { list: spot.list, before: spot.before } : { state: spot.tab });
      if (ids.length > 1) setPicked(null);
    };
    const escape = (ev) => {
      if (ev.key !== 'Escape' || !ghost) return;
      ev.stopPropagation();
      end(ev);
    };
    addEventListener('pointermove', moving);
    addEventListener('pointerup', end);
    addEventListener('pointercancel', end);
    addEventListener('blur', end);
    addEventListener('keydown', escape, true);
  };
  const pressColumn = (e, id) => {
    if (e.button || e.target.closest('input, button:not(.grip)')) return;
    const el = e.currentTarget.closest('section'), box = el.getBoundingClientRect(), x = e.clientX, y = e.clientY;
    let ghost;
    const moving = (ev) => {
      if (!ghost) {
        if (Math.hypot(ev.clientX - x, ev.clientY - y) < 6) return;
        ghost = el.cloneNode(true);
        ghost.removeAttribute('data-flip');
        ghost.querySelectorAll('[data-flip]').forEach((c) => c.removeAttribute('data-flip'));
        ghost.classList.add('ghost');
        Object.assign(ghost.style, { width: `${box.width}px`, height: `${box.height}px` });
        document.body.appendChild(ghost);
        el.classList.add('holding');
      }
      ghost.style.left = `${box.left + ev.clientX - x}px`;
      ghost.style.top = `${box.top + ev.clientY - y}px`;
      const over = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('section[data-list]');
      const to = over?.dataset.list;
      if (!to || to === id) return;
      const r = over.getBoundingClientRect(), after = ev.clientX > r.left + r.width / 2;
      const ids = latest.current.lists.map((l) => l.id), from = ids.indexOf(id), at = ids.indexOf(to);
      if ((from < at) !== after) return;
      save((d) => {
        const lists = [...d.lists];
        lists.splice(at, 0, ...lists.splice(from, 1));
        return { ...d, lists };
      });
    };
    const end = () => {
      removeEventListener('pointermove', moving);
      removeEventListener('pointerup', end);
      removeEventListener('pointercancel', end);
      removeEventListener('blur', end);
      ghost?.remove();
      el.classList.remove('holding');
    };
    addEventListener('pointermove', moving);
    addEventListener('pointerup', end);
    addEventListener('pointercancel', end);
    addEventListener('blur', end);
  };
  // Deleting a column only hides it and bins its cards, so restoring a card brings the column back.
  const removeList = (l) => {
    if (lists.length < 2) return;
    ask(`Delete the “${l.name}” column? Its cards go to the Bin.`).then((yes) => yes && save((d) => ({
      ...d,
      lists: d.lists.map((x) => (x.id === l.id ? { ...x, deleted: true } : x)),
      notes: d.notes.map((n) => (n.list === l.id && n.state === 'active' ? { ...n, state: 'bin' } : n)),
    })));
  };
  const restoreDefaults = () => save((d) => ({ ...d, lists: [
    ...LISTS.map(([id, name, tint]) => ({ ...(d.lists.find((l) => l.id === id) || { id, name, tint }), deleted: false })),
    ...d.lists.filter((l) => !LISTS.some(([id]) => id === l.id)),
  ] }));
  const setList = (id, p) => save((d) => ({ ...d, lists: d.lists.map((l) => (l.id === id ? { ...l, ...p } : l)) }));
  const removeLabel = (id) => ask('Delete this label from all cards?').then((yes) => yes &&
    save((d) => ({ ...d, labels: d.labels.filter((l) => l.id !== id), notes: d.notes.map((n) => ({ ...n, labels: n.labels.filter((x) => x !== id) })) })));
  const addLabel = (e) => {
    e.preventDefault();
    const name = e.target.elements.name.value.trim();
    const color = e.target.elements.color.value;
    if (name && !data.labels.some((l) => l.name.toLowerCase() === name.toLowerCase())) save((d) => ({ ...d, labels: [...d.labels, { id: crypto.randomUUID(), icon: '🏷️', name, color }] }));
    e.target.reset();
  };
  const remove = (ids, text) => ask(text).then((yes) => {
    if (!yes) return;
    setPicked(null);
    save((d) => ({ ...d, notes: d.notes.filter((n) => !ids.includes(n.id)) }));
    setOpenId(null);
  });

  const shown = [...data.notes].sort((a, b) => !!b.pinned - !!a.pinned).filter((n) => n.state === view
    && [n.title, n.text, ...n.items.map((i) => i.text), ...data.labels.filter((l) => n.labels.includes(l.id)).map((l) => l.name)].join(' ').toLowerCase().includes(q.toLowerCase()));
  const upcoming = data.notes.filter((n) => n.state === 'active' && n.date && n.list !== 'done').sort((a, b) => a.date.localeCompare(b.date));
  const lists = data.lists.filter((l) => !l.deleted);
  const tasksOpen = narrow ? drawer : docked;
  const showTasks = (on) => (narrow ? setDrawer(on) : setDocked(on));
  const face = (n) => (
    <>
      <strong>{n.pinned && '📌 '}{n.icon} {n.title || 'Untitled'}</strong>
      {n.text && <p>{n.text}</p>}
      {n.drawing && (n.drawing.startsWith('data:image') ? <img src={n.drawing} alt="" /> : <DrawingCanvas key={`${n.drawing}:${n.drawingAt}`} resourceId={n.drawing} readOnly />)}
      {n.items?.length > 0 && (
        <ul>
          <li>{n.items.filter((i) => i.done).length}/{n.items.length} done</li>
          {n.items.map((it, i) => (
            <li key={i}><label className={it.done ? 'struck' : ''} onClick={(e) => e.stopPropagation()}>
              <input type="checkbox" checked={it.done} disabled={n.state !== 'active'} onChange={() => patch(n.id, { items: n.items.map((v, x) => (x === i ? { ...v, done: !v.done } : v)) })} /> {it.text}
            </label></li>
          ))}
        </ul>
      )}
      <div className="chips">
        {n.date && <span>📅 {day(n.date)}</span>}
        {data.labels.filter((l) => n.labels.includes(l.id)).map((l) => <span key={l.id} style={{ background: l.color || '#667085', color: '#fff' }}>{l.name}</span>)}
      </div>
    </>
  );
  viewNow.current = view;
  const chosen = picked ? shown.filter((n) => picked.has(n.id)) : [];
  const chosenIds = chosen.map((n) => n.id);
  // Run a bulk action, then leave selection mode.
  const bulk = (action) => { action(); setPicked(null); };
  const pin = (ids, pinned) => save((d) => ({ ...d, notes: d.notes.map((n) => (ids.includes(n.id) ? { ...n, pinned } : n)) }));
  const forever = (ids) => remove(ids, ids.length > 1 ? `Delete ${ids.length} cards forever?` : 'Delete this card forever?');
  const openMenu = (e, id) => { e.preventDefault(); setMenu({ id, x: Math.min(e.clientX, innerWidth - 180), y: Math.min(e.clientY, innerHeight - 220) }); };
  const card = (n, extra) => (
    <article key={n.id} data-id={n.id} data-flip={view === 'active' ? n.id : undefined} tabIndex={0} style={paint(n)}
      className={`${drag?.ids.includes(n.id) ? 'lifted' : ''} ${picked?.has(n.id) ? 'picked' : ''}`} aria-selected={picked ? picked.has(n.id) : undefined}
      onPointerDown={(e) => press(e, n.id)} onDragStart={(e) => e.preventDefault()}
      onClick={(e) => {
        if (dragged.current || e.target.closest('button')) return;
        if (e.ctrlKey || e.metaKey || picked) toggle(n.id);
        else if (view === 'active') setOpenId(n.id);
      }}
      onKeyDown={(e) => { if (e.key !== 'Enter' || e.target !== e.currentTarget) return; if (picked) toggle(n.id); else if (view === 'active') setOpenId(n.id); }}
      onContextMenu={(e) => openMenu(e, n.id)}>
      {face(n)}
      {extra}
    </article>
  );
  const note = data.notes.find((n) => n.id === openId);
  const items = note?.items || [];
  const setItem = (i, p) => patch(note.id, { items: items.map((it, x) => (x === i ? { ...it, ...p } : it)) });

  return (
    <div className="board">
      <div className="bar">
        <input aria-label="Search" placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} />
        {[['active', 'Board'], ['archive', 'Archive'], ['bin', 'Bin']].map(([v, t]) => (
          <button key={v} data-drop={v} className={`${view === v ? 'on' : ''} ${drag?.ids ? 'target' : ''} ${drag?.tab === v ? 'drop' : ''}`}
            onClick={() => { setView(v); setPicked(null); }}>{t}</button>
        ))}
        <button className="tasks-toggle" aria-pressed={tasksOpen} title={tasksOpen ? 'Hide upcoming tasks' : 'Show upcoming tasks'} onClick={() => showTasks(!tasksOpen)}>
          Tasks{upcoming.length > 0 && <b>{upcoming.length}</b>}
        </button>
      </div>
      {picked && (
        <div className="selection" role="toolbar" aria-label="Selected cards">
          <strong>{chosen.length} selected</strong>
          <button onClick={() => setPicked(new Set(shown.map((n) => n.id)))}>Select all</button>
          <select aria-label="Move selected to column" value="" disabled={!chosen.length} onChange={(e) => bulk(() => send(chosenIds, { list: e.target.value }))}>
            <option value="" disabled>Move to…</option>
            {lists.map((l) => <option key={l.id} value={l.id}>{l.name.trim() || 'Untitled column'}</option>)}
          </select>
          {view === 'active' && <button disabled={!chosen.length} onClick={() => bulk(() => pin(chosenIds, !chosen.every((n) => n.pinned)))}>{chosen.length && chosen.every((n) => n.pinned) ? 'Unpin' : 'Pin'}</button>}
          {view !== 'active' && <button disabled={!chosen.length} onClick={() => bulk(() => send(chosenIds, {}))}>Restore</button>}
          {view !== 'archive' && <button disabled={!chosen.length} onClick={() => bulk(() => send(chosenIds, { state: 'archive' }))}>Archive</button>}
          {view !== 'bin' && <button disabled={!chosen.length} onClick={() => bulk(() => send(chosenIds, { state: 'bin' }))}>Move to Bin</button>}
          {view === 'bin' && <button disabled={!chosen.length} onClick={() => forever(chosenIds)}>Delete forever</button>}
          <button className="end" onClick={() => setPicked(null)}>Cancel</button>
        </div>
      )}
      {unsaved && (
        <div className="unsaved" role="alert">
          <span><b>Your latest changes are not saved.</b> Keep the app open. {unsaved}</span>
          <button onClick={() => save((d) => d)}>Retry</button>
        </div>
      )}

      <div className="body">
        {view !== 'active' ? (
          <div className="shelf">
            {view === 'bin' && shown.length > 0 && <button className="wide" onClick={() => remove(data.notes.filter((n) => n.state === 'bin').map((n) => n.id), 'Empty the Bin? This cannot be undone.')}>Empty Bin</button>}
            {!shown.length && <p>{view === 'bin' ? 'The Bin is empty.' : 'Nothing archived.'}</p>}
            {shown.map((n) => card(n, !picked && (
              <div className="row">
                <button onClick={() => send([n.id], {})}>Restore</button>
                {view === 'bin'
                  ? <button onClick={() => forever([n.id])}>Delete forever</button>
                  : <button onClick={() => send([n.id], { state: 'bin' })}>Move to Bin</button>}
              </div>
            )))}
          </div>
        ) : (
          <div className="lists">
            {lists.map((l) => {
              const cards = shown.filter((n) => n.list === l.id);
              const slot = <div key="slot" className="slot" style={{ height: drag?.height }} />;
              const here = drag?.list === l.id;
              return (
                <section key={l.id} data-list={l.id} data-flip={l.id} className={here ? 'over' : ''} style={{ '--tint': l.tint }}>
                  <h3 onPointerDown={(e) => pressColumn(e, l.id)}>
                    <button className="grip" title="Drag to move column" aria-label="Move column">⠿</button>
                    <input type="color" className="dot" aria-label="Column colour" value={l.tint} onChange={(e) => setList(l.id, { tint: e.target.value })} />
                    <input className="colname" aria-label="Column name" value={l.name} onChange={(e) => setList(l.id, { name: e.target.value })} />
                    <small>{cards.length}</small>
                    <button aria-label={`Add card to ${l.name}`} onClick={() => add(l.id)}>＋</button>
                    <button aria-label={`Delete ${l.name} column`} disabled={lists.length < 2} title={lists.length < 2 ? 'The last column cannot be deleted' : 'Delete column'} onClick={() => removeList(l)}>✕</button>
                  </h3>
                  <div className="cards">
                    {cards.flatMap((n) => [
                      here && drag.before === n.id && slot,
                      card(n),
                    ])}
                    {here && !drag.before && slot}
                  </div>
                </section>
              );
            })}
            <button className="addcol" title="Add column" aria-label="Add column" onClick={() => save((d) => ({ ...d, lists: [...d.lists, { id: crypto.randomUUID(), name: 'New column', tint: '#5b8def' }] }))}>＋<span> Column</span></button>
            {LISTS.some(([id]) => !lists.some((l) => l.id === id)) && <button className="addcol" onClick={restoreDefaults}>Restore default columns</button>}
          </div>
        )}
        {tasksOpen && <aside className={narrow ? 'upcoming over' : 'upcoming'}>
          <div className="head">
            <h3>Upcoming tasks</h3>
            <button aria-label="Hide upcoming tasks" title="Hide" onClick={() => showTasks(false)}>✕</button>
          </div>
          {!upcoming.length && <p>Give a card a due date to see it here.</p>}
          {upcoming.map((n) => (
            <button key={n.id} onClick={() => setOpenId(n.id)}>
              <small>{day(n.date)}{new Date(`${n.date}T23:59`) < new Date() && ' (overdue)'}</small>{n.title || 'Untitled'}
            </button>
          ))}
        </aside>}
      </div>

      {drag?.ids && (
        <div className="dock" aria-hidden="true">
          {[['active', 'Board', 'M4 5h16v14H4zM10 5v14M15 5v14'], ['archive', 'Archive', 'M4 5h16v4H4zM6 9v10h12V9M10 13h4'], ['bin', 'Bin', 'M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13']]
            .filter(([v]) => v !== view).map(([v, t, path]) => (
              <div key={v} data-drop={v} className={`${v} ${drag.tab === v ? 'drop' : ''}`}>
                <svg viewBox="0 0 24 24"><path d={path} /></svg>
                <span>{drag.tab === v ? (v === 'active' ? 'Release to restore' : `Release to ${v === 'bin' ? 'move to Bin' : 'archive'}`) : t}</span>
              </div>
            ))}
        </div>
      )}

      {menu && (() => {
        const target = data.notes.find((n) => n.id === menu.id);
        if (!target) return null;
        // On a selected card the menu acts on the whole selection.
        const many = picked?.has(target.id) && chosen.length > 1;
        const ids = many ? chosenIds : [target.id];
        const all = many ? chosen : [target];
        const pinned = all.every((n) => n.pinned);
        const count = many ? ` ${ids.length} cards` : '';
        const act = (action) => { action(); if (many) setPicked(null); };
        const side = `${menu.x + 350 > innerWidth ? ' left' : ''}${menu.y + 320 > innerHeight ? ' up' : ''}`;
        return (
          <div className={`menu${side}`} style={{ left: menu.x, top: menu.y }} onPointerDown={(e) => e.stopPropagation()} onClick={() => setMenu(null)}>
            <button onClick={() => (picked ? toggle(target.id) : setPicked(new Set([target.id])))}>{picked?.has(target.id) ? 'Deselect' : 'Select'}</button>
            {view === 'active' && <button onClick={() => act(() => pin(ids, !pinned))}>{pinned ? 'Unpin' : 'Pin'}{count}</button>}
            {view !== 'active' && <button onClick={() => act(() => send(ids, {}))}>Restore{count}</button>}
            <div className="sub">
              <button aria-haspopup="true" onClick={(e) => { e.stopPropagation(); e.currentTarget.focus(); }}>Move{count} to <span>›</span></button>
              <div className="menu flyout">
                {lists.map((l) => {
                  const here = view === 'active' && all.every((n) => n.list === l.id);
                  return (
                    <button key={l.id} disabled={here} onClick={() => act(() => send(ids, { list: l.id }))}>
                      <i style={{ background: l.tint }} /><em>{l.name.trim() || 'Untitled column'}</em>{here && ' ✓'}
                    </button>
                  );
                })}
              </div>
            </div>
            {view !== 'archive' && <button onClick={() => act(() => send(ids, { state: 'archive' }))}>Archive{count}</button>}
            {view !== 'bin' && <button onClick={() => act(() => send(ids, { state: 'bin' }))}>Move{count} to Bin</button>}
            {view === 'bin' && <button onClick={() => forever(ids)}>Delete{count} forever</button>}
          </div>
        );
      })()}

      {note && (
        <div className="scrim" onPointerDown={(e) => e.target === e.currentTarget && close()}>
          <div className="dialog" role="dialog" aria-label="Card details" style={paint(note)}>
            <small className="stamp">Last modified: {note.updatedAt ? new Date(note.updatedAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : 'not recorded yet'}</small>
            <input autoFocus className="name" value={note.title} placeholder="Title" onChange={(e) => patch(note.id, { title: e.target.value })} />
            <textarea rows={5} value={note.text} placeholder="Description" onChange={(e) => patch(note.id, { text: e.target.value })} />
            {items.map((it, i) => (
              <div className="row" key={i}>
                <input type="checkbox" checked={it.done} onChange={() => setItem(i, { done: !it.done })} />
                <input value={it.text} onChange={(e) => setItem(i, { text: e.target.value })} />
                <button aria-label="Remove subtask" onClick={() => patch(note.id, { items: items.filter((_, x) => x !== i) })}>✕</button>
              </div>
            ))}
            <input key={note.id} placeholder="Add subtask, then Enter" onBlur={(e) => addSub(e.target)} onKeyDown={(e) => {
              if (e.key === 'Enter') addSub(e.target);
            }} />
            <div className="row">
              <When label="Due date" value={note.date || ''} onChange={(date) => patch(note.id, { date })} />
              <When label="Reminder" time value={note.remind || ''} onChange={(remind) => patch(note.id, { remind, remindSnooze: null })} />
            </div>
            <div className="row">
              <span>Note colour</span>
              {COLORS.map((c) => <button key={c} aria-label={c || 'No colour'} className="dot" aria-pressed={(note.color || '') === c} style={{ background: c }} onClick={() => patch(note.id, { color: c })} />)}
              <input type="color" className="dot" aria-label="Custom colour" value={note.color || '#ffffff'} onChange={(e) => patch(note.id, { color: e.target.value })} />
            </div>
            <div className="row">
              <label>Icon <select value={note.icon || ''} onChange={(e) => patch(note.id, { icon: e.target.value })}>{ICONS.map((i) => <option key={i} value={i}>{i || 'None'}</option>)}</select></label>
              <label>Font <select value={note.font || 'Clean'} onChange={(e) => patch(note.id, { font: e.target.value })}>{Object.keys(FONTS).map((f) => <option key={f}>{f}</option>)}</select></label>
              <label>Size <select value={note.size || 13} onChange={(e) => patch(note.id, { size: Number(e.target.value) })}>{[12, 13, 15, 18].map((v) => <option key={v}>{v}</option>)}</select></label>
              <button className={note.pinned ? 'on' : ''} onClick={() => patch(note.id, { pinned: !note.pinned })}>{note.pinned ? 'Pinned' : 'Pin'}</button>
            </div>
            <div className="row">
              <span>Labels</span>
              {data.labels.map((l) => (
                <span key={l.id} className="tag" style={{ background: l.color || '#667085' }}>
                  <button aria-pressed={note.labels.includes(l.id)}
                    onClick={() => patch(note.id, { labels: note.labels.includes(l.id) ? note.labels.filter((x) => x !== l.id) : [...note.labels, l.id] })}>{note.labels.includes(l.id) && '✓ '}{l.name}</button>
                  {l.id !== IMPORTANT.id && <button aria-label={`Delete ${l.name} label`} onClick={() => removeLabel(l.id)}>✕</button>}
                </span>
              ))}
            </div>
            <form className="row" onSubmit={addLabel}>
              <input type="color" name="color" className="dot" aria-label="Label colour" defaultValue="#5b8def" />
              <input name="name" placeholder="New label" />
              <button>Add label</button>
            </form>
            <div className="row">
              <button onClick={() => { target.current = note.id; window.notes.drawings.open(); }}>{note.drawing ? 'Change drawing' : 'Add drawing'}</button>
              {note.drawing && <button onClick={() => patch(note.id, { drawing: null })}>Remove drawing</button>}
              <button onClick={() => { patch(note.id, { state: 'bin' }); setOpenId(null); }}>Move to bin</button>
              <button className="on ok" onClick={close}>Done</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
