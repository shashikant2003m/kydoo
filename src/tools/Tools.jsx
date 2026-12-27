import DrawingPage from '../DrawingPage.jsx';
import Clock from './Clock.jsx';
import Stopwatch from './Stopwatch.jsx';
import Timer from './Timer.jsx';
import Reminders, { when } from './Reminders.jsx';
import Dial, { Hands } from './Dial.jsx';
import { dueAt, elapsed, format, remaining, reminders, stopwatch, timer, useNow } from './store.js';
import './tools.css';

const TOOLS = [
  { id: 'clock', name: 'Clock', about: 'Time, date and world clocks', View: Clock },
  { id: 'stopwatch', name: 'Stopwatch', about: 'Time your practice, lap by lap', View: Stopwatch },
  { id: 'timer', name: 'Timer', about: 'Count down a study session', View: Timer },
  { id: 'reminder', name: 'Reminder', about: 'Never miss a deadline', View: Reminders },
  { id: 'drawing', name: 'Drawing board', about: 'Sketch diagrams and ideas', View: DrawingPage },
];

// Each tile shows what its tool is doing right now.
function Preview({ id }) {
  const now = useNow(id === 'stopwatch' || id === 'timer' || id === 'clock' ? 500 : 10000);
  const s = stopwatch.use();
  const t = timer.use();
  const { items } = reminders.use();
  if (id === 'clock') return (
    <>
      <Dial hands={<Hands time={now} />} lit={new Date(now).getSeconds() + 1} />
      <b className="t-digits">{new Date(now).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</b>
    </>
  );
  if (id === 'stopwatch') return <><b className="t-digits">{format(Math.floor(elapsed(s, now) / 1000) * 1000)}</b>{s.start && <em>Running</em>}</>;
  if (id === 'timer') return <><b className="t-digits">{format(remaining(t, now))}</b>{t.end && <em>Running</em>}</>;
  if (id === 'reminder') {
    const next = items.filter((r) => !r.done).sort((a, b) => dueAt(a) - dueAt(b))[0];
    return next ? <span className="next"><strong>{next.title}</strong><small>{when(dueAt(next))}</small></span> : <span className="next"><small>No reminders yet</small></span>;
  }
  return (
    <svg className="t-doodle" viewBox="0 0 160 60" aria-hidden="true">
      <path d="M6 44C22 8 34 8 40 32s18 24 30-2 26-20 24 2-22 22-12 2 34-28 46-12 16 12 26 4" />
    </svg>
  );
}

export default function Tools({ open = '', onOpenChange }) {
  const go = (id) => onOpenChange(id);
  const tool = TOOLS.find((x) => x.id === open);

  if (!tool) return (
    <div className="t-grid">
      {TOOLS.map((x) => (
        <button key={x.id} className={`t-tile t-${x.id}`} data-tool={x.id} onClick={() => go(x.id)}>
          <span className="t-name"><strong>{x.name}</strong><small>{x.about}</small></span>
          <span className="t-preview"><Preview id={x.id} /></span>
        </button>
      ))}
    </div>
  );

  return (
    <div className="t-page" data-tool={tool.id}>
      <div className="t-back-row">
        <button className="t-btn" onClick={() => go('')}>‹ All tools</button>
        <span>{tool.name}</span>
      </div>
      <tool.View />
    </div>
  );
}
