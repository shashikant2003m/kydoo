// Right-click menu with sub-menus. Mouse, or arrows, Enter and Esc.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

function List({ items, close, sub }) {
  const [open, setOpen] = useState(null);
  return (
    <div className={sub ? 'f-menu f-sub' : 'f-menu'} role="menu">
      {items.filter(Boolean).map((item, i) => item === '-' ? <hr key={i} /> : (
        <div key={item.label} className="f-row" onPointerEnter={() => setOpen(item.items ? i : null)}>
          <button role="menuitem" disabled={item.disabled} className={item.danger ? 'danger' : ''} aria-haspopup={!!item.items}
            onClick={() => { if (item.items) return setOpen(open === i ? null : i); close(); item.run(); }}
            onKeyDown={(e) => { if (item.items && e.key === 'ArrowRight') { e.stopPropagation(); setOpen(i); } }}>
            <span className="tick">{item.on ? '●' : ''}</span><span>{item.label}</span><kbd>{item.items ? '▸' : item.keys || ''}</kbd>
          </button>
          {item.items && open === i && <List sub items={item.items} close={close} />}
        </div>
      ))}
    </div>
  );
}

export default function Menu({ x, y, items, onClose }) {
  const box = useRef(null);
  const [at, setAt] = useState({ left: x, top: y, flip: false });
  useLayoutEffect(() => {
    const r = box.current.firstChild.getBoundingClientRect();
    setAt({ left: Math.max(4, Math.min(x, innerWidth - r.width - 4)), top: Math.max(4, Math.min(y, innerHeight - r.height - 4)), flip: x + r.width * 2 > innerWidth });
    box.current.querySelector('button:not(:disabled)')?.focus();
  }, [x, y]);
  useEffect(() => {
    const away = (e) => { if (!box.current.contains(e.target)) onClose(); };
    const key = (e) => {
      e.stopPropagation();
      if (e.key === 'Escape') { e.preventDefault(); return onClose(); }
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'ArrowLeft') return;
      e.preventDefault();
      const menu = document.activeElement.closest('.f-menu');
      if (!menu) return;
      if (e.key === 'ArrowLeft') return menu.parentElement.querySelector(':scope > button')?.focus();
      const buttons = [...menu.querySelectorAll(':scope > .f-row > button:not(:disabled)')];
      buttons[(buttons.indexOf(document.activeElement) + (e.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length]?.focus();
    };
    addEventListener('pointerdown', away, true);
    addEventListener('keydown', key, true);
    addEventListener('resize', onClose);
    addEventListener('blur', onClose);
    return () => { removeEventListener('pointerdown', away, true); removeEventListener('keydown', key, true); removeEventListener('resize', onClose); removeEventListener('blur', onClose); };
  }, [onClose]);
  return createPortal(
    <div ref={box} className={`f-menu-at${at.flip ? ' flip' : ''}`} style={{ left: at.left, top: at.top }} onContextMenu={(e) => e.preventDefault()}>
      <List items={items} close={onClose} />
    </div>,
    document.body
  );
}
