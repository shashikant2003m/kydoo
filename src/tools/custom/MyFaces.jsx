import { useEffect, useState } from 'react';
import CustomFace, { usePicture } from './CustomFace.jsx';
import Editor from './Editor.jsx';
import FullScreen from '../FullScreen.jsx';
import { useArrows } from '../keys.js';
import { ask } from '../../Confirm.jsx';
import { useNow } from '../store.js';
import { DEFAULT, draft, faces, loadFaces, saveFaces } from './model.js';
import './custom.css';

function Card({ face, now, onOpen, onEdit }) {
  const src = usePicture(face.image, null, true);
  const remove = async () => {
    if (await ask(`“${face.name}” will be deleted.`, { title: 'Delete this watch face?' })) saveFaces((list) => list.filter((x) => x.id !== face.id));
  };
  const copy = () => saveFaces((list) => [{ ...face, id: crypto.randomUUID(), name: `${face.name} copy`.slice(0, 40) }, ...list]);
  return (
    <article className="t-panel cf-card">
      <button className="cf-thumb" style={{ '--screen': screen.width / screen.height }} aria-label={`Show ${face.name} full screen`} onClick={onOpen}>
        <CustomFace face={face} src={src} time={now} />
      </button>
      <strong>{face.name}</strong>
      <div className="t-chips">
        <button onClick={onOpen}>⛶ View</button>
        <button onClick={onEdit}>Edit</button>
        <button onClick={copy}>Duplicate</button>
        <button onClick={remove}>Delete</button>
      </div>
    </article>
  );
}

// Full screen for saved faces (arrows switch between them) or for the one being edited.
function Show({ list, start, picture, onClose }) {
  const [index, setIndex] = useState(start);
  const face = list[index % list.length];
  const src = usePicture(face.image, picture);
  const now = useNow(1000);
  const step = (by) => setIndex((i) => (i + by + list.length) % list.length);
  useArrows(step);
  return (
    <FullScreen tool="clock" onClose={onClose} controls={list.length > 1 && <>
      <button className="t-btn" onClick={() => step(-1)}>‹ Previous</button>
      <strong className="cf-shown">{face.name}</strong>
      <button className="t-btn" onClick={() => step(1)}>Next ›</button>
    </>}>
      <CustomFace face={face} src={src} time={now} className="cf-full" />
    </FullScreen>
  );
}

export default function MyFaces() {
  const { items, ready, error } = faces.use();
  const { face: editing, picture } = draft.use();
  const [show, setShow] = useState(null);
  const now = useNow(1000);
  useEffect(() => { loadFaces(); }, []);

  const edit = (face) => draft.set({ face: { ...face }, picture: null, dirty: false });
  const close = () => draft.set({ face: null, picture: null, dirty: false });
  const add = () => edit({ ...DEFAULT, name: `My face ${items.length + 1}` });

  return (
    <>
      {editing ? <Editor onClose={close} onPreview={() => setShow('draft')} /> : (
        <>
          <div className="cf-bar">
            <p className="t-muted">Your own picture with a live clock on it. Make as many as you like.</p>
            <button className="t-btn primary" disabled={!ready} onClick={add}>＋ New face</button>
          </div>
          {error && <div className="warn" role="alert">{error} <button className="t-btn" onClick={loadFaces}>Try again</button></div>}
          {ready && !items.length && (
            <button className="cf-empty" onClick={add}><span>🖼️</span><strong>Create your first watch face</strong><small>Pick a photo, place a clock on it and save it</small></button>
          )}
          <div className="cf-gallery">
            {items.map((face, i) => <Card key={face.id} face={face} now={now} onOpen={() => setShow(i)} onEdit={() => edit(face)} />)}
          </div>
        </>
      )}
      {show === 'draft' && editing && <Show list={[editing]} start={0} picture={picture} onClose={() => setShow(null)} />}
      {typeof show === 'number' && items.length > 0 && <Show list={items} start={show} onClose={() => setShow(null)} />}
    </>
  );
}
