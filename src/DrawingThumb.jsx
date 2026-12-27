import { useEffect, useState } from 'react';
import { parse } from './draw/model.js';
import { preview } from './draw/paint.js';

const made = new Map(); // id + last change -> picture
let queue = Promise.resolve(); // one at a time, so a full gallery does not freeze the window

function build(id, key) {
  if (!made.has(key)) {
    const job = queue.then(async () => {
      const file = await window.notes.drawings.load(id);
      return file ? preview(parse(file.data)) : null;
    });
    queue = job.catch(() => {});
    made.set(key, job);
    job.catch(() => made.delete(key));
  }
  return made.get(key);
}

// Shows the picture saved with the drawing, or draws one for older files that have none.
export default function DrawingThumb({ drawing }) {
  const key = `${drawing.id}:${drawing.updatedAt}`;
  const [small, setSmall] = useState(false); // saved by an earlier version, would look blurry
  const [own, setOwn] = useState(null);
  const [failed, setFailed] = useState(false);
  const needed = !drawing.thumb || small;

  useEffect(() => {
    setFailed(false);
    if (!needed) return;
    let current = true;
    build(drawing.id, key).then((src) => current && setOwn(src), () => current && setFailed(true));
    return () => { current = false; };
  }, [key, needed]);

  const src = own && needed ? own : drawing.thumb;
  return (
    <span className="drawing-picture">
      {failed && !src ? <em>No preview</em>
        : src && <img src={src} alt="" onLoad={(e) => { if (src === drawing.thumb && e.target.naturalWidth < 200) setSmall(true); }} />}
    </span>
  );
}
