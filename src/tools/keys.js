import { useEffect, useRef } from 'react';

// True where keys belong to something else: typing fields, other dialogs and pop-ups.
const busy = (e) => e.ctrlKey || e.altKey || e.metaKey || document.querySelector('.scrim')
  || e.target.closest?.('input, select, textarea, .t-alerts, [role="dialog"]:not(.fs)');

// Space always runs the main action, even after another button (such as +1 min) was clicked.
export function useSpace(action) {
  useEffect(() => {
    const key = (e) => {
      if (e.code !== 'Space' || busy(e)) return;
      e.preventDefault(); // stops the focused button from being pressed too
      if (e.type === 'keydown' && !e.repeat) action();
    };
    addEventListener('keydown', key);
    addEventListener('keyup', key);
    return () => { removeEventListener('keydown', key); removeEventListener('keyup', key); };
  }, [action]);
}

// Left and right arrows step through the faces.
export function useArrows(step) {
  const latest = useRef(step);
  latest.current = step;
  useEffect(() => {
    const key = (e) => {
      const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (!by || busy(e)) return;
      e.preventDefault();
      latest.current(by);
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, []);
}
