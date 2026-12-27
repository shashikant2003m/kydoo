import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import DrawingCanvas from './DrawingCanvas.jsx';
import DrawingThumb from './DrawingThumb.jsx';
import { ask } from './Confirm.jsx';

const RECENT_SIZE = 8;
const dateLabel = (value) => value ? new Date(value).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : '';

// With onSelect (the library) a click selects and a double-click opens, as in File Explorer.
function DrawingFile({ drawing, selected, checked = false, mode = 'grid', onOpen, onSelect, onContext }) {
  const context = (event) => {
    event.preventDefault();
    event.stopPropagation();
    onContext(event, drawing);
  };
  return (
    <button
      className={`drawing-file ${mode} ${selected ? 'on' : ''} ${checked ? 'checked' : ''}`}
      data-drawing-id={drawing.id}
      aria-haspopup="menu"
      aria-pressed={onSelect ? checked : undefined}
      title={drawing.name}
      onClick={(event) => { event.stopPropagation(); if (onSelect) onSelect(drawing.id, event); else onOpen(drawing.id); }}
      onDoubleClick={onSelect ? () => onOpen(drawing.id) : undefined}
      onDragStart={(event) => event.preventDefault()}
      onContextMenu={context}
      onKeyDown={(event) => {
        if (event.shiftKey && event.key === 'F10') context(event);
      }}
    >
      <DrawingThumb drawing={drawing} />
      <span className="drawing-caption"><strong>{drawing.name}</strong><small>{dateLabel(drawing.updatedAt)}</small></span>
    </button>
  );
}

export default function DrawingPage({ pickerMode = false }) {
  const [recent, setRecent] = useState([]);
  const [browseItems, setBrowseItems] = useState([]);
  const [browseTotal, setBrowseTotal] = useState(0);
  const [browseQuery, setBrowseQuery] = useState('');
  const [browseOpen, setBrowseOpen] = useState(false);
  const [browseFilter, setBrowseFilter] = useState('all');
  const [browseSort, setBrowseSort] = useState('updated');
  const [browseDirection, setBrowseDirection] = useState('desc');
  const [viewMode, setViewMode] = useState('grid');
  const [browseLoading, setBrowseLoading] = useState(false);
  const [binView, setBinView] = useState(false);
  const [marquee, setMarquee] = useState(null);
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [selectionAnchor, setSelectionAnchor] = useState(null);
  const [open, setOpen] = useState(null); // { id, data } of the drawing on screen
  const [name, setName] = useState('');
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [renaming, setRenaming] = useState(null); // { id, name }
  const selected = open?.id;
  const [folder, setFolder] = useState('');
  const [damaged, setDamaged] = useState([]);
  const [outdated, setOutdated] = useState(false);
  // Kept in refs so a delayed save always writes the right drawing, with its latest name and strokes.
  const doc = useRef(null), dirty = useRef(false), timer = useRef(null), queue = useRef(Promise.resolve());
  // Guards for one-at-a-time operations so rapid double-clicks don't create duplicate files.
  const creating = useRef(false);
  const browsing = useRef(false);
  browsing.current = browseOpen;
  const [context, setContext] = useState(null);
  const browseRequestRef = useRef(0);
  const selectionDrag = useRef(null);
  const skipClick = useRef(false);
  const busy = useRef(false);
  const keys = useRef(null);
  // One file operation at a time, so a double-click or a held key cannot run it twice.
  const exclusive = (fn) => async (...args) => {
    if (busy.current) return;
    busy.current = true;
    try { await fn(...args); } finally { busy.current = false; }
  };
  const listRef = useRef(null);

  // An older main.js answers with a plain array. Show those files anyway and say what is wrong.
  const readList = async (options) => {
    const result = await window.notes.drawings.list(options);
    if (!Array.isArray(result)) {
      setOutdated(false);
      setDamaged(result.damaged || []);
      return result;
    }
    setOutdated(true);
    const query = (options.query || '').toLowerCase();
    const found = result.filter((item) => item.name.toLowerCase().includes(query));
    return { items: found.slice(options.offset, options.offset + options.limit), total: found.length };
  };

  const loadRecent = async () => {
    try {
      const result = await readList({ limit: RECENT_SIZE, offset: 0 });
      setRecent(result.items || []);
    } catch (e) {
      setError(`Your drawings could not be listed: ${e.message}`);
    }
  };

  // Loads every match. The background part answers at most 100 at a time.
  const loadBrowse = async (query = browseQuery) => {
    const request = ++browseRequestRef.current;
    setBrowseLoading(true);
    try {
      const options = { query, filter: browseFilter, sort: browseSort, direction: browseDirection, bin: binView, limit: 100 };
      const items = [];
      let total = 0;
      do {
        const page = await readList({ ...options, offset: items.length });
        if (request !== browseRequestRef.current) return;
        total = page.total;
        if (!page.items.length) break;
        items.push(...page.items);
      } while (items.length < total);
      setBrowseItems(items);
      setBrowseTotal(total);
    } catch (e) {
      if (request !== browseRequestRef.current) return;
      setError(`Your drawings could not be listed: ${e.message}`);
    } finally {
      if (request === browseRequestRef.current) setBrowseLoading(false);
    }
  };

  const refreshLibrary = async () => {
    // The browser reloads itself when opened, so only refresh it while it is on screen.
    await Promise.all([loadRecent(), browsing.current && loadBrowse(browseQuery)]);
  };

  useEffect(() => {
    loadRecent();
    window.app.info().then((info) => info?.dir && setFolder(`${info.dir}${info.dir.includes('\\') ? '\\' : '/'}drawings`), () => {});
  }, []);

  useEffect(() => {
    if (!browseOpen) return;
    // Never leave hidden drawings selected.
    setSelectedIds(new Set());
    setSelectionAnchor(null);
    const timer = setTimeout(() => loadBrowse(browseQuery), 250);
    return () => clearTimeout(timer);
  }, [browseOpen, binView, browseQuery, browseFilter, browseSort, browseDirection]);

  useEffect(() => {
    const close = () => setContext(null);
    const key = (event) => keys.current(event);
    const outside = (event) => { if (!event.target.closest('.drawing-context-menu')) close(); };
    window.addEventListener('pointerdown', outside, true);
    window.addEventListener('wheel', close, true);
    window.addEventListener('blur', close);
    window.addEventListener('resize', close);
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('wheel', close, true);
      window.removeEventListener('blur', close);
      window.removeEventListener('resize', close);
      window.removeEventListener('keydown', key);
    };
  }, []);

  // Writes pending changes now. Saves run one after another, in order.
  const flush = () => {
    clearTimeout(timer.current);
    if (!dirty.current || !doc.current) return queue.current;
    dirty.current = false;
    const { id, name: title, data, thumb, makeThumb } = doc.current;
    const drawing = { id, name: title.trim() || 'Untitled drawing', data, thumb: makeThumb?.() ?? thumb };
    queue.current = queue.current
      .then(() => window.notes.drawings.save(drawing))
      .then((saved) => {
        if (doc.current?.id === id && saved?.name) {
          doc.current.name = saved.name;
          setName(saved.name);
        }
        setStatus('Saved');
        return refreshLibrary();
      })
      .catch((e) => {
        if (doc.current?.id === id) dirty.current = true; // try again with the next change
        setStatus('Not saved');
        setError(e.message || 'The drawing could not be saved.');
      });
    return queue.current;
  };
  const changed = (patch) => {
    if (!doc.current) return;
    Object.assign(doc.current, patch);
    dirty.current = true;
    setStatus('Saving...');
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, 350);
  };

  // Keep a stable ref to flush so the beforeunload handler always calls the latest version.
  const flushRef = useRef(flush);
  flushRef.current = flush;
  useEffect(() => {
    const onUnload = () => flushRef.current();
    addEventListener('beforeunload', onUnload);
    return () => { removeEventListener('beforeunload', onUnload); flushRef.current(); };
  }, []);

  const show = (next) => {
    doc.current = next;
    dirty.current = false;
    setName(next?.name || '');
    setStatus('');
    setOpen(next && { id: next.id, data: next.data });
  };

  const openDrawing = async (id) => {
    setBrowseOpen(false);
    setError('');
    if (id === selected) return;
    await flush();
    try {
      const drawing = await window.notes.drawings.load(id);
      if (!drawing) throw new Error('This drawing no longer exists.');
      show({ id, name: drawing.name || 'Untitled drawing', data: drawing.data || { objects: [] }, thumb: drawing.thumb });
    } catch {
      setError('This drawing could not be opened. The file may be damaged; check the backups folder.');
      refreshLibrary();
    }
  };

  const create = async () => {
    // Guard: ignore concurrent calls (e.g. double-click) so only one new file is ever created.
    if (creating.current) return;
    creating.current = true;
    try {
      setError('');
      const current = doc.current;
      const isBlank = current && !current.data?.objects?.length &&
        (!current.name?.trim() || /^Untitled drawing(?: \d+)?$/i.test(current.name.trim()));
      if (isBlank) {
        setStatus('Blank drawing already open');
        return;
      }
      await flush();
      if (dirty.current) return; // flush failed, don't create on top of unsaved work
      show({ id: crypto.randomUUID(), name: 'Untitled drawing', data: { objects: [] } });
      changed({});
      await flush();
    } finally {
      creating.current = false;
    }
  };

  const saveNow = () => { setError(''); changed({}); return flush(); };

  const closeDrawing = async () => {
    await flush();
    if (!dirty.current) show(null);
  };

  const insert = async () => {
    await saveNow();
    if (dirty.current) return; // the save failed, the reason is already on screen
    try { await window.notes.drawings.pick(selected); } catch (e) { setError(e.message || 'The drawing could not be inserted.'); }
  };

  const binNow = exclusive(async (ids) => {
    if (!ids.length) return;
    setError('');
    const current = doc.current?.id;
    const pending = dirty.current;
    try {
      if (ids.includes(current)) {
        await flush(); // the Bin copy must have the latest strokes
        if (dirty.current) return;
      }
      await queue.current;
      for (const id of ids) await window.notes.drawings.delete(id);
      if (ids.includes(current)) show(null);
    } catch (e) {
      dirty.current = pending;
      setError(e.message || 'Some drawings could not be moved to the Bin.');
    }
    setSelectedIds(new Set());
    await refreshLibrary();
  });
  const moveToBin = async (ids) => {
    if (ids.length && await ask(ids.length > 1 ? `Move ${ids.length} drawings to the Bin?` : 'Move this drawing to the Bin?', { yes: 'Move to Bin' })) binNow(ids);
  };
  const remove = (id = selected) => { if (id) moveToBin([id]); };

  const fromBin = exclusive(async (action, ids) => {
    if (!ids.length) return;
    if (action === 'purge' && !await ask(`Delete ${ids.length} drawing${ids.length === 1 ? '' : 's'} forever? This cannot be undone.`)) return;
    setError('');
    try {
      for (const id of ids) await window.notes.drawings[action](id);
    } catch (e) {
      setError(e.message || 'That did not work for every drawing.');
    }
    setSelectedIds(new Set());
    await refreshLibrary();
  });

  const emptyBin = async () => {
    try {
      const { items, total } = await readList({ bin: true, limit: 100, offset: 0 });
      const ids = items.map((d) => d.id);
      for (let offset = ids.length; offset < total; offset += 100) {
        ids.push(...(await readList({ bin: true, limit: 100, offset })).items.map((d) => d.id));
      }
      await fromBin('purge', ids);
    } catch (e) {
      setError(e.message || 'The Bin could not be emptied.');
    }
  };

  const duplicateSelected = exclusive(async () => {
    const ids = [...selectedIds];
    if (!ids.length) return;
    setError('');
    const completed = [];
    try {
      await flush();
      if (dirty.current) return;
      for (const id of ids) {
        const source = await window.notes.drawings.load(id);
        if (!source) throw new Error('A selected drawing no longer exists.');
        await window.notes.drawings.save({
          id: crypto.randomUUID(),
          name: `${source.name || 'Untitled drawing'} copy`,
          data: source.data || { objects: [] },
          thumb: source.thumb,
        });
        completed.push(id);
      }
      setSelectedIds(new Set());
      await refreshLibrary();
    } catch (e) {
      setSelectedIds(new Set(ids.filter((id) => !completed.includes(id))));
      setError(e.message || 'Some drawings could not be duplicated.');
      await refreshLibrary();
    }
  });

  const selectDrawing = (id, event) => {
    if (skipClick.current) return;
    if (event.shiftKey && selectionAnchor) {
      const ids = browseItems.map((drawing) => drawing.id);
      const [a, b] = [ids.indexOf(selectionAnchor), ids.indexOf(id)].sort((x, y) => x - y);
      if (a >= 0) {
        setSelectedIds((current) => new Set([...(event.ctrlKey || event.metaKey ? current : []), ...ids.slice(a, b + 1)]));
        return; // the anchor stays put
      }
    }
    if (event.ctrlKey || event.metaKey) {
      setSelectedIds((current) => {
        const next = new Set(current);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
      });
    } else setSelectedIds(new Set([id]));
    setSelectionAnchor(id);
  };

  // Rubber-band selection. Coordinates are relative to the scrolled content, so scrolling keeps the start point.
  const startDrag = (event) => {
    skipClick.current = false;
    if (event.button !== 0) return;
    const list = event.currentTarget;
    const rect = list.getBoundingClientRect();
    if (event.clientX - rect.left > list.clientWidth) return; // the scrollbar
    selectionDrag.current = {
      x: event.clientX - rect.left, y: event.clientY - rect.top + list.scrollTop,
      px: event.clientX, py: event.clientY, moved: false,
      toggle: event.ctrlKey || event.metaKey,
      base: event.ctrlKey || event.metaKey || event.shiftKey ? new Set(selectedIds) : new Set(),
    };
  };
  const stretch = (clientX, clientY) => {
    const drag = selectionDrag.current, list = listRef.current;
    const rect = list.getBoundingClientRect();
    const x = Math.max(0, Math.min(clientX - rect.left, list.clientWidth));
    const y = Math.max(0, Math.min(clientY - rect.top + list.scrollTop, list.scrollHeight));
    const box = { left: Math.min(x, drag.x), top: Math.min(y, drag.y), width: Math.abs(x - drag.x), height: Math.abs(y - drag.y) };
    const next = new Set(drag.base);
    list.querySelectorAll('[data-drawing-id]').forEach((el) => {
      const hit = el.offsetLeft < box.left + box.width && el.offsetLeft + el.offsetWidth > box.left
        && el.offsetTop < box.top + box.height && el.offsetTop + el.offsetHeight > box.top;
      if (!hit) return;
      const id = el.dataset.drawingId;
      if (drag.toggle && drag.base.has(id)) next.delete(id);
      else next.add(id);
    });
    setMarquee(box);
    setSelectedIds(next);
  };
  const moveDrag = (event) => {
    const drag = selectionDrag.current;
    if (!drag) return;
    if (!(event.buttons & 1)) { endDrag(); return; }
    if (!drag.moved) {
      if (Math.hypot(event.clientX - drag.px, event.clientY - drag.py) < 5) return;
      drag.moved = true;
      event.currentTarget.setPointerCapture(event.pointerId);
      listRef.current.focus({ preventScroll: true });
    }
    const list = event.currentTarget, rect = list.getBoundingClientRect();
    if (event.clientY < rect.top + 30) list.scrollTop -= 14;
    if (event.clientY > rect.bottom - 30) list.scrollTop += 14;
    drag.last = [event.clientX, event.clientY];
    stretch(event.clientX, event.clientY);
  };
  const endDrag = () => {
    if (selectionDrag.current?.moved) skipClick.current = true; // the click that follows a drag is not a click
    selectionDrag.current = null;
    setMarquee(null);
  };

  const libraryKeys = (event) => {
    if (event.key === 'Escape') { // close only the top layer
      if (context) setContext(null);
      else if (renaming) setRenaming(null);
      else if (browseOpen) closeBrowse();
      return;
    }
    if (!browseOpen || renaming || event.target.matches('input, select')) return;
    const ids = [...selectedIds];
    const one = ids.length === 1 && browseItems.find((drawing) => drawing.id === ids[0]);
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'a') {
      event.preventDefault();
      setSelectedIds(new Set(browseItems.map((drawing) => drawing.id)));
    } else if (event.key === 'Delete') {
      if (binView) fromBin('purge', ids);
      else moveToBin(ids);
    } else if (event.key === 'F2' && one && !binView) {
      setRenaming({ id: one.id, name: one.name });
    } else if (event.key === 'Enter' && event.target.matches('[data-drawing-id]') && !binView) {
      event.preventDefault();
      openDrawing(event.target.dataset.drawingId);
    }
  };

  const closeBrowse = () => {
    setBrowseOpen(false);
    setBinView(false);
    setContext(null);
    setSelectedIds(new Set());
    setSelectionAnchor(null);
  };

  // Electron has no window.prompt(), so renaming uses its own small dialog.
  const rename = async (event) => {
    event.preventDefault();
    const { id } = renaming, trimmed = renaming.name.trim();
    if (!trimmed) return;
    setRenaming(null);
    setError('');
    try {
      await flush();
      const saved = await window.notes.drawings.rename(id, trimmed);
      // The backend may have adjusted the name to avoid a duplicate; use whatever it returned.
      const finalName = saved?.name || trimmed;
      if (selected === id) { doc.current.name = finalName; setName(finalName); }
      if (finalName !== trimmed) {
        setError(`"${trimmed}" was already taken. The drawing was saved as "${finalName}".`);
      }
      await refreshLibrary();
    } catch (e) {
      setError(e.message || 'The drawing could not be renamed.');
    }
  };

  const duplicate = async (drawing) => {
    if (creating.current) return;
    creating.current = true;
    setError('');
    try {
      await flush();
      const source = await window.notes.drawings.load(drawing.id);
      if (!source) throw new Error('This drawing no longer exists.');
      const id = crypto.randomUUID();
      await window.notes.drawings.save({ id, name: `${source.name || 'Untitled drawing'} copy`, data: source.data || { objects: [] }, thumb: source.thumb });
      await refreshLibrary();
      await openDrawing(id);
    } catch (e) {
      setError(e.message || 'The drawing could not be duplicated.');
    } finally {
      creating.current = false;
    }
  };

  // Right-clicking outside the selection selects only that drawing; inside it, the menu acts on all of it.
  const showContext = (event, drawing) => {
    event.preventDefault();
    const rect = event.currentTarget.getBoundingClientRect();
    const clientX = event.clientX || rect.left;
    const clientY = event.clientY || rect.bottom;
    let ids = [drawing.id];
    if (browseOpen) {
      if (selectedIds.has(drawing.id)) ids = [...selectedIds];
      else { setSelectedIds(new Set(ids)); setSelectionAnchor(drawing.id); }
    }
    setContext({
      drawing, ids,
      x: Math.max(8, Math.min(clientX, window.innerWidth - 190)),
      y: Math.max(8, Math.min(clientY, window.innerHeight - 210)),
    });
  };

  const runContext = (action) => {
    if (!context) return;
    const { drawing, ids } = context;
    setContext(null);
    if (action === 'open') openDrawing(drawing.id);
    if (action === 'rename') setRenaming({ id: drawing.id, name: drawing.name });
    if (action === 'duplicate') { if (ids.length > 1) duplicateSelected(); else duplicate(drawing); }
    if (action === 'bin') moveToBin(ids);
    if (action === 'restore' || action === 'purge') fromBin(action, ids);
  };

  keys.current = libraryKeys;

  return (
    <section className="tool-page">
      <div className="tool-heading">
        <span className="eyebrow">Creative workspace</span>
        <h2>My drawings</h2>
        <p>Create, edit and reuse drawings in your notes.</p>
      </div>

      {error && <p className="drawing-error" role="alert">{error}</p>}

      {outdated && <p className="drawing-error" role="alert">The app is still running its old background part. Close the app completely, make sure main.js and preload.js were updated, then start it again. Your files are safe.</p>}
      {damaged.length > 0 && <p className="drawing-error" role="alert">These files could not be read (they were not changed): {damaged.join(', ')}</p>}

      <div className={`drawing-library${selected ? ' drawing-open' : ''}`}>
        <div className="drawing-browser">
          <div className="drawing-browser-heading">
            <button className="primary" onClick={create}>＋ New drawing</button>
            <strong>Recent drawings</strong>
          </div>
          <div className="drawing-recent">
            {recent.map((drawing) => (
              <DrawingFile key={drawing.id} drawing={drawing} selected={selected === drawing.id} onOpen={openDrawing} onContext={showContext} />
            ))}
            {!recent.length && <p className="drawing-empty">No drawings yet.</p>}
          </div>
          <div className="drawing-files-row">
            <button className="drawing-browse-toggle" aria-expanded={browseOpen} onClick={() => setBrowseOpen(true)}>
              Browse all drawings
            </button>
            {folder && <small title={folder}>Saved in {folder}</small>}
            {folder && <button className="drawing-browse-toggle" onClick={() => window.app.openFolder()}>Open folder</button>}
          </div>
        </div>

        <div className="drawing-workspace">
          {selected ? (
            <>
              <div className="drawing-name-row">
                <button className="drawing-back" onClick={closeDrawing} aria-label="Back to drawing library">‹ Back</button>
                <button className="drawing-new primary" onClick={create}>＋ New drawing</button>
                <input aria-label="Drawing name" value={name} onChange={(event) => { setName(event.target.value); changed({ name: event.target.value }); }} onBlur={flush} />
                <span className="drawing-save-status" aria-live="polite">{status}</span>
                <button onClick={saveNow}>Save drawing</button>
                {pickerMode && <button className="primary" onClick={insert}>Insert into note</button>}
                <button className="danger" onClick={() => remove()}>Delete</button>
                <button className="drawing-close" onClick={closeDrawing} aria-label="Close drawing panel" title="Close drawing panel">× Close</button>
              </div>
              <DrawingCanvas key={selected} value={open.data} name={name} onChange={(data, makeThumb) => changed({ data, makeThumb })} />
            </>
          ) : (
            <div className="empty-state">
              <h3>Choose or create a drawing</h3>
              <p>Your saved drawings will appear here.</p>
            </div>
          )}
        </div>
      </div>

      {browseOpen && createPortal(
        <div
          className="drawing-modal-backdrop"
          onClick={(event) => { if (event.target === event.currentTarget) closeBrowse(); }}
        >
          <section className="drawing-modal" role="dialog" aria-modal="true" aria-labelledby="drawing-browser-title">
            <header className="drawing-modal-header">
              <div>
                <span>Drawing library</span>
                <h2 id="drawing-browser-title">{binView ? 'Bin' : 'Browse all drawings'}</h2>
              </div>
              <button
                type="button"
                aria-label="Close drawing browser"
                onClick={(event) => {
                  event.stopPropagation();
                  closeBrowse();
                }}
              >×</button>
            </header>

            <div className="drawing-modal-toolbar">
              <input
                aria-label="Search drawings"
                placeholder="Search drawings..."
                value={browseQuery}
                onChange={(event) => setBrowseQuery(event.target.value)}
              />
              <label>Filter
                <select value={browseFilter} onChange={(event) => setBrowseFilter(event.target.value)}>
                  <option value="all">All drawings</option>
                  <option value="today">Modified today</option>
                  <option value="week">Past 7 days</option>
                  <option value="month">Past month</option>
                </select>
              </label>
              <label>Sort
                <select value={browseSort} onChange={(event) => setBrowseSort(event.target.value)}>
                  <option value="updated">Date modified</option>
                  <option value="name">Name</option>
                </select>
              </label>
              <button aria-label={`Sort ${browseDirection === 'desc' ? 'ascending' : 'descending'}`} title="Reverse sort order" onClick={() => setBrowseDirection((value) => value === 'desc' ? 'asc' : 'desc')}>
                {browseDirection === 'desc' ? '↓' : '↑'}
              </button>
              <div className="drawing-view-switch" aria-label="Drawing view">
                {['grid', 'list', 'details'].map((mode) => (
                  <button key={mode} aria-label={`${mode} view`} aria-pressed={viewMode === mode} onClick={() => setViewMode(mode)}>
                    {mode === 'grid' ? '▦' : mode === 'list' ? '☷' : '☰'}
                  </button>
                ))}
              </div>
              <button aria-pressed={binView} onClick={() => { setBrowseItems([]); setBrowseTotal(0); setBinView(!binView); }}>
                {binView ? '‹ Drawings' : '🗑 Bin'}
              </button>
            </div>

            <div
              ref={listRef}
              tabIndex={-1}
              className={`drawing-modal-list ${viewMode}`}
              onPointerDown={startDrag}
              onPointerMove={moveDrag}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
              onScroll={() => selectionDrag.current?.last && stretch(...selectionDrag.current.last)}
              onClick={(event) => { if (!skipClick.current && !event.ctrlKey && !event.metaKey && !event.shiftKey) setSelectedIds(new Set()); }}
              onContextMenu={(event) => event.preventDefault()}
            >
              {viewMode === 'details' && browseItems.length > 0 && (
                <div className="drawing-details-header" aria-hidden="true"><span>Name</span><span>Modified</span></div>
              )}
              {browseItems.map((drawing) => (
                <DrawingFile
                  key={drawing.id}
                  drawing={drawing}
                  mode={viewMode}
                  selected={!binView && selected === drawing.id}
                  checked={selectedIds.has(drawing.id)}
                  onOpen={binView ? () => {} : openDrawing}
                  onSelect={selectDrawing}
                  onContext={showContext}
                />
              ))}
              {!browseLoading && !browseItems.length && <p className="drawing-empty">{binView && !browseQuery ? 'The Bin is empty.' : 'No drawings match this view.'}</p>}
              {browseLoading && <p className="drawing-loading">Loading drawings...</p>}
              {marquee && <div className="drawing-marquee" style={marquee} />}
            </div>
            <footer className="drawing-modal-footer">
              <small>{browseTotal} drawing{browseTotal === 1 ? '' : 's'}{selectedIds.size > 0 && ` · ${selectedIds.size} selected`}</small>
              <div>
                {selectedIds.size > 0 && (binView ? (
                  <>
                    <button onClick={() => fromBin('restore', [...selectedIds])}>Restore</button>
                    <button className="danger" onClick={() => fromBin('purge', [...selectedIds])}>Delete forever</button>
                  </>
                ) : (
                  <>
                    <button onClick={duplicateSelected}>Duplicate</button>
                    <button className="danger" onClick={() => moveToBin([...selectedIds])}>Move to Bin</button>
                  </>
                ))}
                {binView && browseTotal > 0 && <button className="danger" onClick={emptyBin}>Empty Bin</button>}
              </div>
            </footer>
          </section>
        </div>,
        document.body
      )}

      {renaming && createPortal(
        <div className="drawing-modal-backdrop" onClick={(event) => { if (event.target === event.currentTarget) setRenaming(null); }}>
          <form className="drawing-rename" role="dialog" aria-modal="true" aria-label="Rename drawing" onSubmit={rename}>
            <strong>Rename drawing</strong>
            <input aria-label="New name" autoFocus value={renaming.name} onFocus={(event) => event.target.select()} onChange={(event) => setRenaming({ ...renaming, name: event.target.value })} />
            <div>
              <button type="button" onClick={() => setRenaming(null)}>Cancel</button>
              <button type="submit" className="primary" disabled={!renaming.name.trim()}>Rename</button>
            </div>
          </form>
        </div>,
        document.body
      )}

      {context && createPortal(
        <div className="drawing-context-menu" role="menu" style={{ left: context.x, top: context.y }} onContextMenu={(event) => event.preventDefault()}>
          {browseOpen && binView ? (
            <>
              <button role="menuitem" onClick={() => runContext('restore')}>Restore</button>
              <button role="menuitem" className="danger" onClick={() => runContext('purge')}>Delete forever</button>
            </>
          ) : (
            <>
              {context.ids.length === 1 && <button role="menuitem" onClick={() => runContext('open')}>Open & edit</button>}
              {context.ids.length === 1 && <button role="menuitem" onClick={() => runContext('rename')}>Rename</button>}
              <button role="menuitem" onClick={() => runContext('duplicate')}>Duplicate</button>
              <button role="menuitem" className="danger" onClick={() => runContext('bin')}>Move to Bin</button>
            </>
          )}
        </div>,
        document.body
      )}
    </section>
  );
}
