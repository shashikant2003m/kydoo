import { useState } from 'react';
import When from '../When.jsx';
import { ask } from '../Confirm.jsx';
import { dueAt, loadReminders, reminders, saveReminders, useNow } from './store.js';

const two = (n) => String(n).padStart(2, '0');
// The date picker works with local "YYYY-MM-DDTHH:mm" text.
const local = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}T${two(d.getHours())}:${two(d.getMinutes())}`; };
export const when = (ms) => new Date(ms).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
function until(ms, now) {
  const min = Math.ceil((ms - now) / 60000);
  if (min <= 0) return 'now';
  if (min < 60) return `in ${min} min`;
  if (min < 1440) return `in ${Math.floor(min / 60)} h ${min % 60} min`;
  return `in ${Math.round(min / 1440)} days`;
}
const QUICK = [['In 10 minutes', 10], ['In 30 minutes', 30], ['In 1 hour', 60], ['In 3 hours', 180]];
const REPEAT = { once: 'Once', daily: 'Every day', weekly: 'Every week' };

export default function Reminders() {
  const { items, ready, error } = reminders.use();
  const now = useNow(10000);
  const [title, setTitle] = useState('');
  const [at, setAt] = useState('');
  const [quick, setQuick] = useState(0);
  const [repeat, setRepeat] = useState('once');
  const time = quick ? Date.now() + quick * 60000 : at ? new Date(at).getTime() : 0;
  const can = ready && title.trim() && time > Date.now();

  const add = () => {
    if (!can) return;
    saveReminders((list) => [...list, { id: crypto.randomUUID(), title: title.trim(), at: time, repeat, done: false }]);
    setTitle(''); setAt(''); setQuick(0); setRepeat('once');
  };
  const remove = async ({ id, title }) => { if (await ask(`Delete the reminder “${title}”?`)) saveReminders((list) => list.filter((r) => r.id !== id)); };
  const clearDone = async () => { if (await ask(`Delete all ${done.length} finished reminders?`)) saveReminders((list) => list.filter((r) => !r.done)); };
  const upcoming = items.filter((r) => !r.done).sort((a, b) => dueAt(a) - dueAt(b));
  const done = items.filter((r) => r.done).sort((a, b) => b.at - a.at);

  return (
    <div className="t-split">
      <div className="t-panel t-form">
        <h3>New reminder</h3>
        <input aria-label="What should we remind you about?" placeholder="Submit DBMS assignment" maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
        <div className="t-chips">
          {QUICK.map(([name, min]) => <button key={min} aria-pressed={quick === min} onClick={() => { setQuick(min); setAt(''); }}>{name}</button>)}
        </div>
        <When label="Pick date and time" time value={quick ? local(time) : at} onChange={(v) => { setAt(v); setQuick(0); }} />
        <div className="t-chips">
          {Object.entries(REPEAT).map(([k, name]) => <button key={k} aria-pressed={repeat === k} onClick={() => setRepeat(k)}>{name}</button>)}
        </div>
        <button className="t-btn primary" disabled={!can} onClick={add}>Add reminder</button>
        <p className="t-muted">Reminders ring while the app is open or in the tray. Missed ones show when your PC wakes or the app opens again.</p>
      </div>
      <div className="t-panel">
        <h3>Coming up</h3>
        {error && <div className="warn" role="alert">{error}<button className="t-btn" onClick={loadReminders}>Try again</button></div>}
        {ready && !upcoming.length && <p className="t-muted">Nothing coming up. Add your next deadline or class.</p>}
        <ul className="t-list">
          {upcoming.map((r) => (
            <li key={r.id}>
              <span>{r.title}<small>{when(dueAt(r))}{r.repeat !== 'once' && `, ${REPEAT[r.repeat].toLowerCase()}`}</small></span>
              <span className="t-right"><em>{until(dueAt(r), now)}</em><button aria-label={`Delete ${r.title}`} title="Delete" onClick={() => remove(r)}>✕</button></span>
            </li>
          ))}
        </ul>
        {done.length > 0 && (
          <details>
            <summary>Done ({done.length})</summary>
            <ul className="t-list">
              {done.map((r) => <li key={r.id} className="done"><span>{r.title}<small>{when(r.at)}</small></span><button aria-label={`Delete ${r.title}`} onClick={() => remove(r)}>✕</button></li>)}
            </ul>
            <button className="t-btn" onClick={clearDone}>Clear done</button>
          </details>
        )}
      </div>
    </div>
  );
}
