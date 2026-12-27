import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { WALLS } from './FolderView.jsx';
import { deskName, fail, prefs, saveLayout, setDeskName, setLook, status } from './store.js';
import { readPicture } from '../tools/custom/model.js';

const COLOURS = ['#5b8def', '#e5484d', '#f59e0b', '#10b981', '#ec4899', '#8b5cf6'];

export default function Customise({ desk, onClose }) {
  const { layout } = status.use();
  const p = prefs.use();
  const look = layout.looks[desk] || {};
  const [name, setName] = useState(deskName(desk));
  const input = useRef(null);
  useEffect(() => {
    const key = (e) => { if (e.key === 'Escape' && !document.querySelector('.confirm-box')) { e.stopPropagation(); onClose(); } };
    addEventListener('keydown', key, true);
    return () => removeEventListener('keydown', key, true);
  }, [onClose]);
  const picture = async (file) => {
    if (!file) return;
    try { setLook(desk, { picture: await window.files.wallSave((await readPicture(file)).data) }); } catch (e) { fail(e); }
  };
  const chips = (value, options, pick) => (
    <div className="f-chips">{options.map(([v, t]) => <button key={v} aria-pressed={value === v} onClick={() => pick(v)}>{t}</button>)}</div>
  );

  return createPortal(
    <div className="confirm-back f-clear" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="f-custom" role="dialog" aria-label="Customise desk">
        <div className="f-custom-top"><h3>Customise desk</h3><button aria-label="Close" onClick={onClose}>✕</button></div>
        <label>Desk name
          <input autoFocus maxLength={24} placeholder="Study PC, Personal…" value={name} onChange={(e) => { setName(e.target.value); setDeskName(desk, e.target.value); }} />
        </label>
        <span>Wallpaper</span>
        <div className="f-walls">
          {WALLS.map(([title, css], i) => (
            <button key={title} title={title} aria-label={title} aria-pressed={!look.picture && (layout.walls[desk] ?? 0) === i} style={{ background: css }}
              onClick={() => { setLook(desk, { picture: null }); saveLayout((l) => ({ ...l, walls: { ...l.walls, [desk]: i } })); }} />
          ))}
        </div>
        <input ref={input} type="file" accept="image/*" hidden onChange={(e) => { picture(e.target.files[0]); e.target.value = ''; }} />
        <div className="f-chips">
          <button aria-pressed={!!look.picture} onClick={() => input.current.click()}>🖼 Use my own picture…</button>
        </div>
        <label>Darken wallpaper<input type="range" min="0" max="70" value={look.dim || 0} onChange={(e) => setLook(desk, { dim: Number(e.target.value) })} /></label>
        <span>Highlight colour</span>
        <div className="f-walls">
          {COLOURS.map((c) => <button key={c} aria-label={c} aria-pressed={(look.colour || COLOURS[0]) === c} style={{ background: c }} onClick={() => setLook(desk, { colour: c })} />)}
        </div>
        <span>Clock on desk</span>
        {chips(look.clock || 'off', [['off', 'Off'], ['tr', 'Top right'], ['centre', 'Centre'], ['br', 'Bottom right']], (v) => setLook(desk, { clock: v }))}
        <span>Icon size</span>
        {chips(p.size, [['small', 'Small'], ['medium', 'Medium'], ['large', 'Large']], (v) => prefs.set({ size: v }))}
      </div>
    </div>,
    document.body
  );
}
