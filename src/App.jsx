import { useEffect, useState } from 'react';
import Settings from './Settings.jsx';
import Dashboard from './Dashboard.jsx';
import Logo from './Logo.jsx';
import { board } from './tools/store.js';
import Notes from './Notes.jsx';
import Files from './files/Files.jsx';
import DrawingPage from './DrawingPage.jsx';
import Tools from './tools/Tools.jsx';
import Alerts from './tools/Alerts.jsx';
import WindowControls from './WindowControls.jsx';
import ConfirmHost from './Confirm.jsx';
import Progress from './files/Progress.jsx';

// One line per section: name and what the empty page says.
const pages = {
  Dashboard: 'Upcoming work and recent notes.',
  Notes: 'Your notes will live here.',
  Files: 'Your document library will live here.',
  Tools: 'Student tools.',
  Settings: 'Make the app yours.',
};
const ICON = {
  Dashboard: 'M4 4h7v7H4zM13 4h7v4h-7zM13 11h7v9h-7zM4 14h7v6H4z',
  Notes: 'M6 3h9l4 4v14H6zM9 11h7M9 15h7',
  Files: 'M3 6h6l2 2h10v11H3z',
  Tools: 'M14 6a4 4 0 005 5l-9 9-4-4 9-9z',
  Settings: 'M4 7h10M18 7h2M4 17h4M12 17h8M16 5v4M10 15v4',
};
const Icon = ({ name }) => <svg viewBox="0 0 24 24" aria-hidden="true"><path d={ICON[name]} /></svg>;
const menu = ['Dashboard', 'Notes', 'Files', 'Tools'];

const DEFAULTS = { theme: 'system', look: 'flat', zoom: '1', motion: 'on', nav: 'wide', name: 'Shashi', start: 'Dashboard' };
const KEY = { theme: 'look', look: 'style' }; // older storage names, so saved choices survive

export default function App() {
  const [prefs, setPrefs] = useState(() => Object.fromEntries(Object.entries(DEFAULTS).map(([k, v]) => [k, localStorage.getItem(KEY[k] || k) ?? v])));
  const [systemDark, setSystemDark] = useState(() => matchMedia('(prefers-color-scheme: dark)').matches);
  const [page, setPage] = useState(pages[prefs.start] ? prefs.start : 'Dashboard');
  const [toolOpen, setToolOpen] = useState(() => sessionStorage.getItem('kydoo.tool') || '');
  const [settings, setSettings] = useState(false);
  const set = (k, v) => setPrefs((p) => ({ ...p, [k]: v }));
  const small = prefs.nav === 'small';
  const selectTool = (id) => {
    sessionStorage.setItem('kydoo.tool', id);
    setToolOpen(id);
  };

  useEffect(() => {
    const media = matchMedia('(prefers-color-scheme: dark)');
    const update = () => setSystemDark(media.matches);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    Object.entries(prefs).forEach(([k, v]) => localStorage.setItem(KEY[k] || k, v));
    const theme = prefs.theme === 'system' ? (systemDark ? 'dark' : 'light') : prefs.theme;
    Object.assign(document.documentElement.dataset, { theme, style: prefs.look, motion: prefs.motion });
    window.app.zoom(Number(prefs.zoom));
  }, [prefs, systemDark]);

  if (window.location.hash === '#drawings') {
    return (
      <div className="drawing-window">
        <header className="drawing-window-header">
          <div>
            <strong>My drawings</strong>
            <span>Choose or create a drawing for your note</span>
          </div>
          <WindowControls />
        </header>
        <main><DrawingPage pickerMode /></main>
        <ConfirmHost />
      </div>
    );
  }

  const openTool = (id) => { selectTool(id); setPage('Tools'); };
  const openNote = (id) => { setPage('Notes'); board.get().open?.(id); };
  const newNote = () => { setPage('Notes'); board.get().add?.(); };

  const item = (name) => (
    <button key={name} className={page === name ? 'item active' : 'item'} title={name} onClick={() => (name === 'Settings' ? setSettings(true) : setPage(name))}>
      <Icon name={name} /><span>{name}</span>
    </button>
  );

  return (
    <div className={small ? 'app small' : 'app'}>
      <aside>
        <div className="brand"><Logo /><span>Kydoo</span></div>
        <button className="fold" aria-label={small ? 'Expand sidebar' : 'Collapse sidebar'} title={small ? 'Expand sidebar' : 'Collapse sidebar'} onClick={() => set('nav', small ? 'wide' : 'small')}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d={small ? 'M9 6l6 6-6 6' : 'M15 6l-6 6 6 6'} /></svg>
        </button>
        <nav>{menu.map(item)}</nav>
        <div className="bottom">
          {item('Settings')}
          <div className="user"><b>{(prefs.name[0] || '?').toUpperCase()}</b><span>{prefs.name}</span></div>
        </div>
      </aside>

      <header>
        <h1>{page}</h1>
        <WindowControls />
      </header>

      <main className={page === 'Tools' && toolOpen ? 'tool-open' : undefined}>
        <div className="page" hidden={page !== 'Notes'}><Notes /></div>
        {page === 'Dashboard' && <Dashboard name={prefs.name} openTool={openTool} openNote={openNote} newNote={newNote} />}
        {page === 'Files' && <Files />}
        {page === 'Tools' && <Tools open={toolOpen} onOpenChange={selectTool} />}
      </main>
      <Alerts />
      <ConfirmHost />
      <Progress />
      {settings && <Settings prefs={prefs} set={set} onClose={() => setSettings(false)} />}
    </div>
  );
}
