import { board, dueAt, elapsed, format, remaining, reminders, stopwatch, timer, useNow } from './tools/store.js';
import { when } from './tools/Reminders.jsx';
import './dashboard.css';

const endOfDay = (d) => new Date(`${d}T23:59`).getTime();
const dayName = (d) => new Date(`${d}T00:00`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
const greet = (hour) => (hour < 5 ? 'Hello' : hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening');

// Only shown while a stopwatch or timer is running.
function Running({ openTool }) {
  const now = useNow(500);
  const s = stopwatch.use();
  const t = timer.use();
  if (!s.start && !t.end) return null;
  return (
    <div className="d-running">
      {t.end && <button onClick={() => openTool('timer')}>{t.label || 'Timer'}<b>{format(remaining(t, now))}</b></button>}
      {s.start && <button onClick={() => openTool('stopwatch')}>Stopwatch<b>{format(Math.floor(elapsed(s, now) / 1000) * 1000)}</b></button>}
    </div>
  );
}

export default function Dashboard({ name, openTool, openNote, newNote }) {
  const now = useNow(30000);
  const { notes, failed } = board.use();
  const { items, error: reminderError } = reminders.use();
  const active = (notes || []).filter((n) => n.state === 'active');

  // Reminders and dated notes in one list, oldest first, so overdue ones are on top.
  const upcoming = [
    ...items.filter((r) => !r.done).map((r) => ({ key: r.id, title: r.title, at: dueAt(r), text: when(dueAt(r)), open: () => openTool('reminder') })),
    ...active.filter((n) => n.list !== 'done' && (n.date || n.remind)).map((n) => {
      const at = n.date ? endOfDay(n.date) : new Date(n.remind).getTime();
      return { key: n.id, title: n.title || 'Untitled note', at, text: n.date ? dayName(n.date) : when(at), open: () => openNote(n.id) };
    }),
  ].sort((a, b) => a.at - b.at);
  const late = upcoming.filter((u) => u.at < now).length;

  const recent = [...active]
    .sort((a, b) => !!b.pinned - !!a.pinned || String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')))
    .slice(0, 6);

  return (
    <div className="dash">
      <div className="d-head">
        <div>
          <h2>{greet(new Date(now).getHours())}, {name || 'there'}</h2>
          <p>{new Date(now).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}{late > 0 && <em> · {late} overdue</em>}</p>
        </div>
        <div className="d-actions">
          <button className="main" onClick={newNote}>+ New note</button>
          <button onClick={() => openTool('reminder')}>Reminder</button>
          <button onClick={() => openTool('drawing')}>Drawing</button>
          <button onClick={() => openTool('timer')}>Timer</button>
        </div>
      </div>

      <Running openTool={openTool} />

      <div className="d-grid">
        <section className="d-card">
          <h3>Upcoming</h3>
          {reminderError && <p className="d-empty" role="alert">{reminderError}</p>}
          {!upcoming.length && <p className="d-empty">Nothing due. Add a reminder or give a note a due date.</p>}
          <ul>
            {upcoming.slice(0, 8).map((u) => (
              <li key={u.key}>
                <button className={u.at < now ? 'late' : undefined} onClick={u.open}>
                  <span>{u.title}</span><small>{u.text}{u.at < now && ' · overdue'}</small>
                </button>
              </li>
            ))}
          </ul>
        </section>

        <section className="d-card">
          <h3>Recent notes</h3>
          {failed && <p className="d-empty" role="alert">Your notes could not be opened. Go to Notes to fix this.</p>}
          {!failed && notes === null && <p className="d-empty">Loading…</p>}
          {notes !== null && !recent.length && <p className="d-empty">No notes yet. Start with “New note”.</p>}
          <div className="d-notes">
            {recent.map((n) => (
              <button key={n.id} style={{ '--tint': n.color || 'var(--accent)' }} onClick={() => openNote(n.id)}>
                <strong>{n.pinned && '📌 '}{n.title || 'Untitled'}</strong>
                <small>{n.text || (n.items.length ? `${n.items.filter((i) => i.done).length}/${n.items.length} done` : n.drawing ? 'Drawing' : '')}</small>
              </button>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
