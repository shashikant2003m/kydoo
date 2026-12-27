import { useEffect, useState } from 'react';

const THEMES = { magic: 'Magic', flat: 'Flat', material: 'Material', skeuo: 'Skeuomorphism', glass: 'Glassmorphism', neu: 'Neumorphism', minimal: 'Minimalism', brutal: 'Neubrutalism' };
const TABS = ['General', 'Appearance', 'Theme', 'Data and storage', 'Shortcuts', 'Updates', 'About'];
const KEYS = [['Esc', 'Close a popup or note'], ['Enter', 'Open the selected card, or add a subtask'], ['Right-click a card', 'Move, archive or bin it'], ['Drag a column header', 'Reorder columns']];

export default function Settings({ prefs, set, onClose }) {
  const [tab, setTab] = useState('General');
  const [info, setInfo] = useState({});
  const [confirming, setConfirming] = useState(false);
  const [copied, setCopied] = useState(false);
  const [problem, setProblem] = useState('');
  const unreadable = 'Could not read the folder location. Close the app completely and open it again.';
  const refresh = () => window.app.info().then(setInfo, () => setInfo({ failed: true }));
  useEffect(() => {
    refresh();
    const key = (e) => e.key === 'Escape' && onClose();
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, []);
  const change = async (mode) => {
    setConfirming(false);
    setProblem('');
    setCopied(false);
    const r = await window.notes.folder(mode).catch((e) => ({ failed: e.message }));
    if (!r) return;
    if (r.failed) return setProblem(r.failed);
    dispatchEvent(new CustomEvent('kydoo:data', { detail: r }));
    refresh();
  };
  const copy = () => window.app.copyPath().then(() => setCopied(true), (e) => setProblem(e.message));
  const seg = (key, options) => (
    <div className="choices">
      {options.map(([v, t]) => <button key={v} aria-pressed={prefs[key] === v} onClick={() => set(key, v)}>{t}</button>)}
    </div>
  );

  return (
    <div className="scrim" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="prefs" role="dialog" aria-label="Settings">
        <nav>
          <h3>Settings</h3>
          {TABS.map((t) => <button key={t} aria-pressed={tab === t} onClick={() => { setTab(t); setConfirming(false); }}>{t}</button>)}
        </nav>
        <section key={tab}>
          <div className="top"><h2>{tab}</h2><button aria-label="Close settings" onClick={onClose}>✕</button></div>
          {tab === 'General' && (
            <>
              <label>Your name <input value={prefs.name} onChange={(e) => set('name', e.target.value)} /></label>
              <label>Open the app on <select value={prefs.start} onChange={(e) => set('start', e.target.value)}>{['Dashboard', 'Notes', 'Files', 'Tools'].map((p) => <option key={p}>{p}</option>)}</select></label>
              {info.version && !info.store && <label>Start with Windows <input type="checkbox" checked={!!info.autostart} onChange={(e) => window.app.autostart(e.target.checked).then(refresh)} /></label>}
            </>
          )}
          {tab === 'Appearance' && (
            <>
              <p>Mode</p>{seg('theme', [['system', 'System'], ['light', 'Light'], ['dark', 'Dark']])}
              <p>Interface size</p>{seg('zoom', [['0.9', 'Small'], ['1', 'Normal'], ['1.15', 'Large'], ['1.3', 'Extra large']])}
              <p>Animations</p>{seg('motion', [['on', 'On'], ['off', 'Off']])}
              <p>Sidebar</p>{seg('nav', [['wide', 'Full'], ['small', 'Icons only']])}
            </>
          )}
          {tab === 'Theme' && (
            <div className="themes">
              {Object.entries(THEMES).map(([k, name]) => (
                <button key={k} aria-pressed={prefs.look === k} onClick={() => set('look', k)}><i className={`swatch ${k}`} />{name}</button>
              ))}
            </div>
          )}
          {tab === 'Data and storage' && (
            <>
              <p>Your notes, drawings and backups are stored in:</p>
              {info.dir ? <code>{info.dir}</code> : <p className="hint">{info.failed ? unreadable : 'Reading folder location…'}</p>}
              <div className="choices">
                <button onClick={() => window.app.openFolder()}>Open folder</button>
                <button onClick={copy} disabled={!info.dir}>{copied ? 'Copied' : 'Copy path'}</button>
                <button onClick={() => { setProblem(''); setConfirming(true); }}>Change folder</button>
              </div>
              {problem && <div className="warn" role="alert">{problem}</div>}
              {confirming && (
                <div className="warn" role="alert">
                  <strong>Change the data folder?</strong>
                  <p><b>Copy my files there</b> takes your notes, drawings, reminders, watch faces, desk files and backups to the new folder.</p>
                  <p><b>Open another folder</b> shows the data already in that folder, or an empty board if it has none.</p>
                  <p>Either way, the files in your current folder are not deleted.</p>
                  <div className="choices">
                    <button onClick={() => setConfirming(false)}>Cancel</button>
                    <button onClick={() => change('copy')}>Copy my files there</button>
                    <button onClick={() => change('open')}>Open another folder</button>
                  </div>
                </div>
              )}
              <p className="hint">Notes, drawings, reminders and watch faces are backed up once a day in the “backups” folder. The last 30 daily backups are kept. Files on your desks are not part of these backups, so keep your own copy of important ones.</p>
            </>
          )}
          {tab === 'Shortcuts' && KEYS.map(([k, t]) => <label key={k}>{t}<kbd>{k}</kbd></label>)}
          {tab === 'Updates' && <><p>You are using version {info.version}.</p><p className="hint">Automatic updates are not set up yet.</p></>}
          {tab === 'About' && <><p><strong>Kydoo desktop</strong>, version {info.version}</p><p>Notes, tasks and study tools for students, stored on your own computer.</p><p className="hint">Kydoo.in</p></>}
        </section>
      </div>
    </div>
  );
}
