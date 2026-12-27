import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

// Covers the app and asks for real full screen. Esc leaves; controls and cursor hide when the mouse rests.
export default function FullScreen({ tool, onClose, controls, children }) {
  const [idle, setIdle] = useState(false);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    let timer, entered = false;
    const wake = () => {
      setIdle(false);
      clearTimeout(timer);
      timer = setTimeout(() => setIdle(true), 2500);
    };
    const key = (e) => { if (e.key === 'Escape') close.current(); if (e.key === 'Tab') wake(); };
    const change = () => { if (document.fullscreenElement) entered = true; else if (entered) close.current(); };
    document.activeElement?.blur(); // so Space does not press the button behind
    addEventListener('mousemove', wake);
    addEventListener('pointerdown', wake);
    addEventListener('keydown', key);
    document.addEventListener('fullscreenchange', change);
    // the whole document, so reminder pop-ups can still appear on top
    document.documentElement.requestFullscreen?.().catch(() => {});
    wake();
    return () => {
      clearTimeout(timer);
      removeEventListener('mousemove', wake);
      removeEventListener('pointerdown', wake);
      removeEventListener('keydown', key);
      document.removeEventListener('fullscreenchange', change);
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    };
  }, []);

  return createPortal(
    <div className={`fs t-page${idle ? ' idle' : ''}`} data-tool={tool} role="dialog" aria-label="Full screen">
      <button className="t-btn fs-exit fs-fade" onClick={onClose}>✕ Exit (Esc)</button>
      {children}
      <div className="t-actions fs-fade">{controls}</div>
    </div>,
    document.body
  );
}
