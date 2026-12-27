import { useEffect, useRef, useState } from 'react';
import Explorer from './Explorer.jsx';
import FolderView, { CELLS, WALLS } from './FolderView.jsx';
import Customise from './Customise.jsx';
import Menu from './Menu.jsx';
import Bin from './Bin.jsx';
import FolderWindow from './FolderWindow.jsx';
import { openWindow, wins } from './windows.js';
import { addDesk, deskName, loadFiles, pasteToBin, prefs, removeDesk, setDeskName, status, undo } from './store.js';
import { useNow } from '../tools/store.js';
import './files.css';

function DeskClock({ at }) {
  const now = new Date(useNow(1000));
  return (
    <div className={`f-clock ${at}`}>
      <b>{now.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</b>
      <span>{now.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}</span>
    </div>
  );
}

function useWallpaper(name) {
  const [src, setSrc] = useState(null);
  useEffect(() => {
    let on = true;
    setSrc(null);
    if (name) window.files.wallLoad(name).then((v) => on && setSrc(v), () => {});
    return () => { on = false; };
  }, [name]);
  return src;
}

// The desktop keeps the size it has in a full window. In a smaller one you slide around it, like a picture.
function Desktop() {
  const p = prefs.use();
  const { desks, layout } = status.use();
  const desk = desks.includes(p.desk) ? p.desk : desks[0];
  const [big, setBig] = useState(null);
  const [size, setSize] = useState(() => {
    try { return JSON.parse(localStorage.getItem('kydoo.deskSize')) || null; } catch { return null; }
  });
  const { list: windows } = wins.use();
  const scroller = useRef(null);
  const [custom, setCustom] = useState(false);
  const [bin, setBin] = useState(false);
  const [tabMenu, setTabMenu] = useState(null);
  const [naming, setNaming] = useState(null);
  const look = layout.looks[desk] || {};
  const picture = useWallpaper(look.picture);

  useEffect(() => {
    window.win.isBig().then(setBig);
    return window.win.onBig(setBig);
  }, []);
  useEffect(() => {
    if (!big) return;
    const measure = async () => {
      if (!(await window.win.isBig())) return; // a shrinking window must not become the desktop size
      const el = scroller.current;
      if (!el?.clientWidth) return;
      const next = { w: el.clientWidth, h: el.clientHeight };
      setSize(next);
      localStorage.setItem('kydoo.deskSize', JSON.stringify(next));
    };
    const watch = new ResizeObserver(measure);
    watch.observe(scroller.current);
    return () => watch.disconnect();
  }, [big]);

  const canvas = size || { w: screen.availWidth - 170, h: screen.availHeight - 120 };
  const rows = Math.max(1, Math.floor((canvas.h - 8) / CELLS[p.size][1]));
  const locked = big === false;

  // In a small window, dragging empty space slides the desktop.
  const slide = (e) => {
    if (!locked || e.button || e.target.closest('[data-path], .f-window, .f-menu')) return;
    const el = scroller.current, from = { x: e.clientX, y: e.clientY, l: el.scrollLeft, t: el.scrollTop };
    const move = (ev) => { el.scrollLeft = from.l - (ev.clientX - from.x); el.scrollTop = from.t - (ev.clientY - from.y); };
    const end = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', end); removeEventListener('pointercancel', end); };
    addEventListener('pointermove', move);
    addEventListener('pointerup', end);
    addEventListener('pointercancel', end);
  };
  const tabItems = (d) => [
    { label: 'Open', run: () => prefs.set({ desk: d }) },
    { label: 'Rename', run: () => setNaming(d) },
    { label: 'Customise…', disabled: locked, run: () => { prefs.set({ desk: d }); setCustom(true); } },
    '-',
    { label: 'New desk', run: addDesk },
    { label: 'Delete desk', danger: true, disabled: d === 'Desk1' || locked, run: () => removeDesk(d) },
  ];
  const named = (input, d) => { if (input.value.trim()) setDeskName(d, input.value); setNaming(null); };

  return (
    <div className="f-desktop">
      {locked && (
        <div className="f-note">
          <span>Drag to look around. Maximise the window to move or change files.</span>
          <button onClick={() => window.win.maximizeNow()}>Maximise</button>
        </div>
      )}
      <div className="f-wall" style={{ background: WALLS[layout.walls[desk] ?? 0]?.[1], '--accent': look.colour }}>
        {picture && <img className="f-picture" src={picture} alt="" />}
        {!!look.dim && <div className="f-dim" style={{ opacity: look.dim / 100 }} />}
        {look.clock && look.clock !== 'off' && <DeskClock at={look.clock} />}
        <div ref={scroller} className={`f-scroll${locked ? ' locked' : ''}`} onPointerDown={slide}>
          <div className="f-sheet" key={desk} style={locked ? { width: canvas.w, height: canvas.h } : undefined}>
            <FolderView folder={desk} layout="desk" rows={rows} locked={big !== true} onMaximise={() => window.win.maximizeNow()} onOpenFolder={openWindow} onCustomise={() => setCustom(true)} />
          </div>
        </div>
        <button className="f-binicon" data-drop=":bin" title="Recycle Bin (double-click to open)" onDoubleClick={() => setBin(true)}
          onKeyDown={(e) => { if (e.ctrlKey && e.key.toLowerCase() === 'v') { e.stopPropagation(); e.preventDefault(); if (!e.repeat) pasteToBin(); } if (e.key === 'Enter') { e.stopPropagation(); setBin(true); } }}><span>🗑</span>Recycle Bin</button>
        {bin && <Bin onClose={() => setBin(false)} />}
        {windows.map((w) => <FolderWindow key={w.id} win={w} />)}
      </div>
      <div className="f-taskbar" role="tablist" aria-label="Desks">
        {desks.map((d) => (naming === d
          ? <input key={d} autoFocus maxLength={24} aria-label="Desk name" defaultValue={deskName(d)} onFocus={(e) => e.target.select()} onBlur={(e) => named(e.target, d)}
              onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') named(e.currentTarget, d); if (e.key === 'Escape') setNaming(null); }} />
          : <button key={d} role="tab" aria-selected={d === desk} data-drop={locked ? undefined : d} data-spring={d === desk ? undefined : d}
              title={`${deskName(d)} (double-click to rename, right-click for more)`}
              onClick={() => { prefs.set({ desk: d }); setBin(false); }} onDoubleClick={() => setNaming(d)}
              onContextMenu={(e) => { e.preventDefault(); setTabMenu({ x: e.clientX, y: e.clientY, d }); }}>{deskName(d)}</button>))}
        <button title="Add a desk" aria-label="Add a desk" onClick={addDesk}>＋</button>
        {!locked && <button className="end" title="Name, wallpaper, clock and colours" onClick={() => setCustom(true)}>🎨 Customise</button>}
      </div>
      {tabMenu && <Menu x={tabMenu.x} y={tabMenu.y} items={tabItems(tabMenu.d)} onClose={() => setTabMenu(null)} />}
      {custom && !locked && <Customise desk={desk} onClose={() => setCustom(false)} />}
    </div>
  );
}

export default function Files() {
  const p = prefs.use();
  const { busy, error, ready, undo: history } = status.use();
  useEffect(() => { loadFiles(); }, []);
  return (
    <div className="f-page">
      <div className="f-top">
        <div className="f-switch" role="group" aria-label="How to show files">
          <button aria-pressed={p.view === 'desktop'} onClick={() => prefs.set({ view: 'desktop' })}>🖥 Desktop view</button>
          <button aria-pressed={p.view === 'files'} onClick={() => prefs.set({ view: 'files' })}>🗂 File view</button>
        </div>
        {history.length > 0 && <button className="f-undo" disabled={!!busy} title="Ctrl+Z" onClick={undo}>↶ Undo {history[history.length - 1].label}</button>}
        {busy && <span className="f-busy" role="status">{busy}</span>}
      </div>
      {error && <div className="f-error" role="alert"><span>{error}</span><button onClick={() => (ready ? status.set({ error: '' }) : loadFiles())}>{ready ? 'OK' : 'Try again'}</button></div>}
      {ready && (p.view === 'desktop' ? <Desktop /> : <Explorer start={p.desk} />)}
    </div>
  );
}
