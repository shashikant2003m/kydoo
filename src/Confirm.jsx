// One warning pop-up for everything that deletes. `await ask(...)` gives true for yes.
// Enter presses the highlighted button (yes to begin with), Esc says no, arrows and Tab switch.
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import './confirm.css';

let open = null; // set by the host below
export const ask = (message, { title = 'Are you sure?', yes = 'Delete', no = 'Cancel' } = {}) =>
  (open ? open({ message, title, yes, no }) : Promise.resolve(false));

export default function ConfirmHost() {
  const [box, setBox] = useState(null);
  const current = useRef(null);
  const yesButton = useRef(null);
  const noButton = useRef(null);

  const answer = (value) => {
    const was = current.current;
    if (!was) return;
    current.current = null;
    setBox(null);
    was.before?.focus?.({ preventScroll: true });
    was.resolve(value);
  };

  useEffect(() => {
    open = (options) => new Promise((resolve) => {
      if (current.current) return resolve(false); // one question at a time
      current.current = { ...options, resolve, before: document.activeElement };
      setBox(current.current);
    });
    const cancel = () => answer(false);
    addEventListener('kydoo:data', cancel); // the data folder changed under the question
    return () => { open = null; removeEventListener('kydoo:data', cancel); };
  }, []);

  useEffect(() => {
    if (!box) return;
    yesButton.current.focus();
    // Capture, and stop here: nothing behind the pop-up may react to these keys.
    const key = (e) => {
      e.stopPropagation();
      e.preventDefault();
      if (e.type !== 'keydown' || e.repeat) return; // a held Enter must not confirm
      const onNo = document.activeElement === noButton.current;
      if (e.key === 'Escape') answer(false);
      else if (e.key === 'Enter' || e.key === ' ') answer(!onNo);
      else if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Tab'].includes(e.key)) (onNo ? yesButton : noButton).current.focus();
    };
    addEventListener('keydown', key, true);
    addEventListener('keyup', key, true);
    return () => { removeEventListener('keydown', key, true); removeEventListener('keyup', key, true); };
  }, [box]);

  if (!box) return null;
  return createPortal(
    <div className="confirm-back" onPointerDown={(e) => { e.stopPropagation(); if (e.target === e.currentTarget) answer(false); }}>
      <div className="confirm-box" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" aria-describedby="confirm-text">
        <span className="confirm-icon" aria-hidden="true">⚠</span>
        <h3 id="confirm-title">{box.title}</h3>
        <p id="confirm-text">{box.message}</p>
        <div className="confirm-buttons">
          <button ref={noButton} onClick={() => answer(false)}>{box.no}</button>
          <button ref={yesButton} className="yes" onClick={() => answer(true)}>{box.yes}</button>
        </div>
        <small>Enter to confirm · Esc to cancel · arrows to switch</small>
      </div>
    </div>,
    document.body
  );
}
