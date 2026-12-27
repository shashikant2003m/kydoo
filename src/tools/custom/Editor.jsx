import { memo, useDeferredValue, useRef, useState } from 'react';
import CustomFace, { usePicture } from './CustomFace.jsx';
import { DEFAULT, FONTS, LOOKS, STYLES, applyLook, draft, faces, matchColours, readPicture, saveFaces } from './model.js';
import { useNow } from '../store.js';
import { ask } from '../../Confirm.jsx';

const TABS = ['Looks', 'Picture', 'Clock', 'Date & text', 'Wallpaper'];
const STILL = new Date(2026, 0, 1, 10, 9, 36).getTime();
const clamp = (v) => Math.round(Math.max(0, Math.min(100, v)) * 10) / 10;

const StylePicker = memo(function StylePicker({ face, src, onPick }) {
  return (
    <div className="cf-styles">
      {STYLES.map((style) => (
        <button key={style} aria-pressed={face.style === style} onClick={() => onPick(style)}>
          <CustomFace src={src} time={STILL} face={{ ...face, style, shape: 'square', wall: 'color', ringWidth: 0, size: 86, cx: 50, cy: 50, date: 'none', text: '', blur: 0 }} />
          <small>{style}</small>
        </button>
      ))}
    </div>
  );
});

export default function Editor({ onPreview, onClose }) {
  const { face: f, picture, dirty } = draft.use();
  const { error } = faces.use();
  const src = usePicture(f.image, picture);
  const now = useNow(1000);
  const thumbSrc = usePicture(f.image, picture, true);
  const later = useDeferredValue(f); // thumbnails catch up after the preview, so sliders stay smooth
  const [tab, setTab] = useState(f.image ? 'Looks' : 'Picture');
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const [before, setBefore] = useState(null); // the face as it was before the last look
  const stage = useRef(null);
  const input = useRef(null);

  const set = (change) => { setBefore(null); draft.set((d) => ({ face: { ...d.face, ...change }, dirty: true })); };
  const pickStyle = useRef((style) => set({ style })).current;

  const choose = async (file) => {
    if (!file) return;
    setProblem('');
    setBusy(true);
    try {
      const next = await readPicture(file);
      draft.set({ picture: next });
      set({ image: next.name, zoom: 1, x: 50, y: 50, rotate: 0, flip: false });
    } catch (e) { setProblem(e.message); }
    setBusy(false);
  };
  const save = async () => {
    setBusy(true);
    const face = { ...f, name: f.name.trim() || DEFAULT.name, id: f.id || crypto.randomUUID() };
    const ok = await saveFaces((list) => (list.some((x) => x.id === face.id) ? list.map((x) => (x.id === face.id ? face : x)) : [face, ...list]),
      picture && picture.name === face.image ? picture : undefined);
    setBusy(false);
    if (ok) onClose();
  };
  const back = async () => {
    if (!dirty || await ask('Your changes to this face are not saved.', { title: 'Leave without saving?', yes: 'Discard', no: 'Keep editing' })) onClose();
  };
  const useLook = (look) => {
    const was = before || f;
    draft.set((d) => ({ face: applyLook(d.face, look), dirty: true }));
    setBefore(was);
  };
  const undoLook = () => { draft.set({ face: before }); setBefore(null); };

  // Move the clock, date or message by dragging it on the preview.
  const drag = (e, kind) => {
    e.preventDefault();
    const [kx, ky] = { clock: ['cx', 'cy'], date: ['dx', 'dy'], text: ['tx', 'ty'] }[kind];
    const box = stage.current.querySelector('.cf-face').getBoundingClientRect();
    const from = { x: e.clientX, y: e.clientY, a: f[kx], b: f[ky] };
    const snap = (v) => (Math.abs(v - 50) < 1.5 ? 50 : clamp(v));
    const move = (ev) => set({ [kx]: snap(from.a + ((ev.clientX - from.x) / box.width) * 100), [ky]: snap(from.b + ((ev.clientY - from.y) / box.height) * 100) });
    const end = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', end); removeEventListener('pointercancel', end); };
    addEventListener('pointermove', move);
    addEventListener('pointerup', end);
    addEventListener('pointercancel', end);
  };

  const range = (label, key, min, max, step = 1) => (
    <label className="cf-range"><span>{label}<b>{f[key]}</b></span>
      <input type="range" min={min} max={max} step={step} value={f[key]} onChange={(e) => set({ [key]: Number(e.target.value) })} onDoubleClick={() => set({ [key]: DEFAULT[key] })} />
    </label>
  );
  const chips = (label, key, options) => (
    <div className="cf-row"><span>{label}</span>
      <div className="t-chips">{options.map(([v, t]) => <button key={String(v)} aria-pressed={f[key] === v} onClick={() => set({ [key]: v })}>{t}</button>)}</div>
    </div>
  );
  const colour = (label, key) => (
    <label className="cf-colour"><input type="color" value={f[key]} onChange={(e) => set({ [key]: e.target.value })} /><span>{label}</span></label>
  );
  const select = (label, key, options) => (
    <label className="cf-row"><span>{label}</span>
      <select value={f[key]} onChange={(e) => set({ [key]: e.target.value })}>{options.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
    </label>
  );

  return (
    <div className="cf-editor">
      <div className="cf-bar">
        <button className="t-btn" onClick={back}>‹ My faces</button>
        <input aria-label="Face name" placeholder="Name this face" maxLength={40} value={f.name} onChange={(e) => set({ name: e.target.value })} />
        <button className="t-btn" onClick={onPreview}>⛶ Preview</button>
        <button className="t-btn primary" disabled={busy} onClick={save}>Save face</button>
      </div>
      {(problem || error) && <div className="warn" role="alert">{problem || error}</div>}
      <div className="cf-work">
        <div className="cf-side">
          <div ref={stage} className={`cf-stage cf-is-${f.shape}`} style={{ '--screen': screen.width / screen.height }}
            onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); choose(e.dataTransfer.files[0]); }}>
            <CustomFace face={f} src={src} time={now} onDrag={drag} />
          </div>
          <p className="t-muted">Drag the clock, date or message to move it. You can also drop a picture here.</p>
        </div>
        <div className="t-panel cf-settings">
          <div className="t-chips cf-settabs">{TABS.map((t) => <button key={t} aria-pressed={tab === t} onClick={() => setTab(t)}>{t}</button>)}</div>
          {tab === 'Looks' && (
            <>
              <p className="t-muted">Start from a ready look, then fine-tune it in the other tabs.</p>
              <div className="cf-looks">
                {Object.entries(LOOKS).map(([name, look]) => (
                  <button key={name} onClick={() => useLook(look)}>
                    <CustomFace src={thumbSrc} time={STILL} face={{ ...applyLook(later, look), text: '' }} /><small>{name}</small>
                  </button>
                ))}
              </div>
              {before && <button className="t-btn" onClick={undoLook}>↶ Undo look</button>}
            </>
          )}
          {tab === 'Picture' && (
            <>
              <input ref={input} type="file" accept="image/*" hidden onChange={(e) => { choose(e.target.files[0]); e.target.value = ''; }} />
              <div className="t-actions">
                <button className="t-btn primary" disabled={busy} onClick={() => input.current.click()}>{f.image ? 'Change picture' : 'Choose picture'}</button>
                {f.image && <button className="t-btn" onClick={() => set({ image: null })}>Remove</button>}
              </div>
              {chips('Fit', 'fit', [['cover', 'Fill'], ['contain', 'Whole picture'], ['fill', 'Stretch']])}
              {range('Zoom', 'zoom', 1, 4, 0.05)}
              {range('Move left / right', 'x', 0, 100)}
              {range('Move up / down', 'y', 0, 100)}
              <div className="t-chips">
                <button onClick={() => set({ rotate: (f.rotate + 90) % 360 })}>⟳ Rotate</button>
                <button aria-pressed={f.flip} onClick={() => set({ flip: !f.flip })}>⇋ Mirror</button>
              </div>
              <h3>Adjust</h3>
              <div className="t-chips">
                {[['Original', {}], ['Mono', { gray: 100 }], ['Warm', { sepia: 35, saturate: 120 }], ['Cool', { hue: 15, saturate: 90 }], ['Vivid', { saturate: 150, contrast: 110 }], ['Dreamy', { blur: 3, brightness: 108 }]].map(([name, change]) => (
                  <button key={name} onClick={() => set({ brightness: 100, contrast: 100, saturate: 100, blur: 0, sepia: 0, gray: 0, hue: 0, ...change })}>{name}</button>
                ))}
              </div>
              {range('Brightness', 'brightness', 20, 180)}
              {range('Contrast', 'contrast', 50, 160)}
              {range('Colour strength', 'saturate', 0, 200)}
              {range('Blur', 'blur', 0, 20)}
              {range('Sepia', 'sepia', 0, 100)}
              {range('Hue shift', 'hue', -180, 180)}
              <h3>Shade over picture</h3>
              <div className="cf-colours">{colour('Shade colour', 'tint')}</div>
              {range('Shade strength', 'tintAmount', 0, 90)}
              {range('Dark edges', 'vignette', 0, 90)}
            </>
          )}
          {tab === 'Clock' && (
            <>
              <h3>Colours</h3>
              <div className="cf-colours">{colour('Numbers', 'color')}{colour('Hands', 'hands')}{colour('Accent', 'accent')}</div>
              <button className="t-btn" disabled={!src} onClick={() => matchColours(src).then(set, () => setProblem('Colours could not be read from this picture.'))}>✨ Match colours to my picture</button>
              <h3>Design</h3>
              <StylePicker face={later} src={thumbSrc} onPick={pickStyle} />
              {select('Font', 'font', Object.keys(FONTS).map((k) => [k, k]))}
              {range('Size', 'size', 15, 100)}
              {range('Position left / right', 'cx', 0, 100)}
              {range('Position up / down', 'cy', 0, 100)}
              {range('Opacity', 'opacity', 20, 100)}
              {chips('Time', 'h12', [[true, '12-hour'], [false, '24-hour']])}
              {chips('Seconds', 'seconds', [[true, 'Show'], [false, 'Hide']])}
              {chips('Effect', 'effect', [['none', 'None'], ['shadow', 'Shadow'], ['glow', 'Glow'], ['outline', 'Outline']])}
              <h3>Plate behind clock</h3>
              {chips('Shape', 'plate', [['none', 'None'], ['circle', 'Circle'], ['card', 'Card']])}
              {f.plate !== 'none' && <>
                <div className="cf-colours">{colour('Plate colour', 'plateColor')}</div>
                {range('Plate strength', 'plateAmount', 0, 100)}
                {range('Frosted blur', 'plateBlur', 0, 30)}
              </>}
            </>
          )}
          {tab === 'Date & text' && (
            <>
              <h3>Date</h3>
              {select('Format', 'date', [['none', 'Hidden'], ['long', 'Weekday, day, month'], ['short', 'Short'], ['full', 'With year'], ['numeric', 'Numbers only'], ['day', 'Weekday only']])}
              <div className="cf-colours">{colour('Date colour', 'dateColor')}</div>
              {range('Date size', 'dateSize', 2, 14, 0.5)}
              {range('Date left / right', 'dx', 0, 100)}
              {range('Date up / down', 'dy', 0, 100)}
              <h3>Your message</h3>
              <input className="cf-text" aria-label="Your message" placeholder="Focus. Exams in May." maxLength={80} value={f.text} onChange={(e) => set({ text: e.target.value })} />
              <div className="cf-colours">{colour('Message colour', 'textColor')}</div>
              {range('Message size', 'textSize', 2, 12, 0.5)}
              {range('Message left / right', 'tx', 0, 100)}
              {range('Message up / down', 'ty', 0, 100)}
            </>
          )}
          {tab === 'Wallpaper' && (
            <>
              {chips('Face shape', 'shape', [['screen', 'Full screen'], ['round', 'Round watch'], ['square', 'Square watch']])}
              {f.shape === 'screen'
                ? <p className="t-muted">The picture covers the whole screen. Choose a watch shape to set a separate wallpaper behind it.</p>
                : <>
                  {chips('Wallpaper behind', 'wall', [['blur', 'Blurred picture'], ['color', 'Solid colour'], ['gradient', 'Gradient']])}
                  <div className="cf-colours">{colour('Watch rim', 'ring')}</div>
                  {range('Rim width', 'ringWidth', 0, 8, 0.5)}
                </>}
              <div className="cf-colours">{colour('Colour 1', 'wallColor')}{colour('Colour 2', 'wallColor2')}</div>
              <p className="t-muted">These colours also show when there is no picture, or around a “Whole picture” fit.</p>
            </>
          )}
          <p className="t-muted">Tip: double-click a slider to reset it.</p>
        </div>
      </div>
    </div>
  );
}
