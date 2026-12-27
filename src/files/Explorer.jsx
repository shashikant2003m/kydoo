import { useEffect, useState } from 'react';
import FolderView from './FolderView.jsx';
import Bin from './Bin.jsx';
import { addDesk, deskName, nameOf, parentOf, prefs, status, transfer } from './store.js';

export default function Explorer({ start, onPath }) {
  const [trail, setTrail] = useState({ list: [start], at: 0 });
  const [search, setSearch] = useState('');
  const p = prefs.use();
  const { desks } = status.use();
  const [bin, setBin] = useState(false);
  const folder = trail.list[trail.at];
  useEffect(() => { onPath?.(folder); }, [folder]);
  const go = (path) => { if (path === folder) return; setSearch(''); setTrail((t) => ({ list: [...t.list.slice(0, t.at + 1), path], at: t.at + 1 })); };
  const move = (by) => { setSearch(''); setTrail((t) => ({ ...t, at: Math.max(0, Math.min(t.list.length - 1, t.at + by)) })); };
  const up = folder ? () => go(parentOf(folder)) : null;
  const crumbs = folder ? folder.split('/').map((_, i, all) => all.slice(0, i + 1).join('/')) : [];
  return (
    <div className="f-explorer">
      <div className="f-bar">
        <button title="Back" aria-label="Back" disabled={!bin && !trail.at} onClick={() => (bin ? setBin(false) : move(-1))}>←</button>
        <button title="Forward" aria-label="Forward" disabled={bin || trail.at === trail.list.length - 1} onClick={() => move(1)}>→</button>
        <button title="Up (Backspace)" aria-label="Up" disabled={bin || !up} onClick={up}>↑</button>
        <nav className="f-crumbs" aria-label="Location">
          <button onClick={() => { setBin(false); go(''); }}>Files</button>
          {bin ? <button>› Recycle Bin</button> : crumbs.map((path) => <button key={path} onClick={() => go(path)}>› {nameOf(path)}</button>)}
        </nav>
        {!bin && <input aria-label="Search this folder" placeholder="Search this folder" value={search} onChange={(e) => setSearch(e.target.value)} />}
        {!bin && <button title="Change between icons and details" onClick={() => prefs.set({ list: p.list === 'icons' ? 'details' : 'icons' })}>{p.list === 'icons' ? '☰ Details' : '▦ Icons'}</button>}
      </div>
      <div className="f-body">
        <div className="f-side">
          {desks.map((desk) => <button key={desk} className={!bin && folder.split('/')[0] === desk ? 'on' : ''} data-drop={desk} onClick={() => { setBin(false); go(desk); }}>🖥 {deskName(desk)}</button>)}
          <button onClick={addDesk}>＋ New desk</button>
          <button className={bin ? 'on' : ''} data-drop=":bin" onClick={() => setBin(true)}>🗑 Recycle Bin</button>
        </div>
        {bin ? <Bin embedded /> : <FolderView folder={folder} layout={p.list} filter={search} onOpenFolder={go} onUp={up} />}
      </div>
    </div>
  );
}
