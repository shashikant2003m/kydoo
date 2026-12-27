import { useState } from 'react';
import { createPortal } from 'react-dom';

const two = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
const plus = (days) => { const d = new Date(); d.setDate(d.getDate() + days); return ymd(d); };
const nice = (v, time) => new Date(time ? v : `${v}T00:00`).toLocaleString(undefined,
  { weekday: 'short', day: 'numeric', month: 'short', ...(time && { hour: 'numeric', minute: '2-digit' }) });
const TIMES = [['Morning', '09:00'], ['Afternoon', '13:00'], ['Evening', '18:00'], ['Night', '21:00']];

// Values keep the same format as before: "YYYY-MM-DD", or "YYYY-MM-DDTHH:mm" with time.
export default function When({ label, value, time, onChange }) {
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState('');
  const [clock, setClock] = useState('09:00');
  const [month, setMonth] = useState(new Date());
  const show = () => {
    const d = value ? value.slice(0, 10) : plus(time ? 1 : 0);
    setDate(d);
    setClock(value?.slice(11, 16) || '09:00');
    setMonth(new Date(`${d}T00:00`));
    setOpen(true);
  };
  const pick = (d) => { setDate(d); setMonth(new Date(`${d}T00:00`)); };
  const [h, m] = clock.split(':').map(Number);
  const setTime = (hour, min) => setClock(`${two(hour)}:${two(min)}`);
  const past = time && new Date(`${date}T${clock}`) <= new Date();
  const turn = (n) => setMonth(new Date(month.getFullYear(), month.getMonth() + n, 1));
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const cells = Array.from({ length: 42 }, (_, i) => new Date(first.getFullYear(), first.getMonth(), 1 - first.getDay() + i));
  const done = (v) => { onChange(v); setOpen(false); };

  return (
    <>
      <span className="when">
        <button type="button" onClick={show}>{time ? '⏰' : '📅'} {value ? nice(value, time) : label}</button>
        {value && <button type="button" aria-label={`Clear ${label}`} onClick={() => onChange('')}>✕</button>}
      </span>
      {open && createPortal(
        <div className="scrim confirm" onPointerDown={(e) => e.target === e.currentTarget && setOpen(false)}>
          <div className="picker" role="dialog" aria-label={label}>
            <h4>{label}<small>{date && nice(time ? `${date}T${clock}` : date, time)}</small></h4>
            <div className="quick">
              {[['Today', 0], ['Tomorrow', 1], ['In 3 days', 3], ['Next week', 7]].map(([t, n]) => (
                <button key={t} aria-pressed={date === plus(n)} onClick={() => pick(plus(n))}>{t}</button>
              ))}
            </div>
            <div className="monthbar">
              <button aria-label="Previous month" onClick={() => turn(-1)}>‹</button>
              <strong>{month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</strong>
              <button aria-label="Next month" onClick={() => turn(1)}>›</button>
            </div>
            <div className="days" key={ymd(first)}>
              {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map((d) => <small key={d}>{d}</small>)}
              {cells.map((d) => (
                <button key={ymd(d)} aria-pressed={ymd(d) === date} onClick={() => pick(ymd(d))}
                  className={`${d.getMonth() !== month.getMonth() ? 'out' : ''} ${ymd(d) === ymd(new Date()) ? 'today' : ''}`}>{d.getDate()}</button>
              ))}
            </div>
            {time && (
              <>
                <div className="quick">
                  {TIMES.map(([t, v]) => <button key={t} aria-pressed={clock === v} onClick={() => setClock(v)}>{t}</button>)}
                </div>
                <div className="clock">
                  <select aria-label="Hour" value={h % 12 || 12} onChange={(e) => setTime((Number(e.target.value) % 12) + (h >= 12 ? 12 : 0), m)}>
                    {Array.from({ length: 12 }, (_, i) => <option key={i} value={i + 1}>{two(i + 1)}</option>)}
                  </select>
                  :
                  <select aria-label="Minute" value={m} onChange={(e) => setTime(h, Number(e.target.value))}>
                    {Array.from({ length: 60 }, (_, i) => <option key={i} value={i}>{two(i)}</option>)}
                  </select>
                  {['AM', 'PM'].map((p, i) => <button key={p} aria-pressed={(h >= 12) === !!i} onClick={() => setTime((h % 12) + i * 12, m)}>{p}</button>)}
                </div>
              </>
            )}
            {past && <p role="alert">That time has passed. Pick a later one.</p>}
            <div className="foot">
              <button className="cancel" onClick={() => setOpen(false)}>Cancel</button>
              <button className="go" disabled={past} onClick={() => done(time ? `${date}T${clock}` : date)}>{time ? 'Set reminder' : 'Set date'}</button>
            </div>
          </div>
        </div>, document.body)}
    </>
  );
}
