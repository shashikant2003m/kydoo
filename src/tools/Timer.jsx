import { useState } from 'react';
import TimeFace, { TIMER_FACES, TimeFacePicker, useTimeFace } from './TimeFaces.jsx';
import FullScreen from './FullScreen.jsx';
import { useArrows, useSpace } from './keys.js';
import { addMinute, format, remaining, resetTimer, setTimer, timer, toggleTimer, useNow } from './store.js';

const PRESETS = [['Short break', 5], ['Quick revision', 15], ['Focus session', 25], ['Deep study', 50], ['Exam section', 60]];

export default function Timer() {
  const t = timer.use();
  const now = useNow(t.end ? 200 : 0);
  const left = remaining(t, now);
  const part = t.total ? left / t.total : 0;
  const running = !!t.end;
  const [full, setFull] = useState(false);
  const [face, setFace, stepFace] = useTimeFace('kydoo.tmface', TIMER_FACES);
  useSpace(toggleTimer);
  useArrows(stepFace);
  const parts = [Math.floor(t.total / 3600000), Math.floor(t.total / 60000) % 60, Math.floor(t.total / 1000) % 60];
  const edit = (i, value) => {
    const next = [...parts];
    next[i] = Math.min(i ? 59 : 23, Math.max(0, Math.floor(Number(value)) || 0));
    setTimer((next[0] * 3600 + next[1] * 60 + next[2]) * 1000);
  };

  return (
    <div className="t-split">
      <div className="t-stack">
      <div className="t-panel t-center">
        <TimeFace className={running && left <= 10000 ? 'ending' : ''} face={face} text={format(left)} part={part} running={running} sub={t.done ? 'Time is up' : running ? `Ends ${new Date(t.end).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}` : t.label} />
        <div className="t-actions">
          <button className="t-btn" onClick={resetTimer}>Reset</button>
          <button className="t-btn primary" disabled={!t.total} onClick={toggleTimer}>{running ? 'Pause' : t.done ? 'Start again' : left < t.total ? 'Resume' : 'Start'}</button>
          <button className="t-btn" onClick={addMinute}>+1 min</button>
          <button className="t-btn" onClick={() => setFull(true)}>⛶ Full screen</button>
        </div>
        {full && (
          <FullScreen tool="timer" onClose={() => setFull(false)} controls={<>
            <button className="t-btn" onClick={resetTimer}>Reset</button>
            <button className="t-btn primary" disabled={!t.total} onClick={toggleTimer}>{running ? 'Pause' : t.done ? 'Start again' : left < t.total ? 'Resume' : 'Start'}</button>
            <button className="t-btn" onClick={addMinute}>+1 min</button>
            <button className="t-btn" onClick={() => stepFace(-1)}>‹ Face</button>
            <button className="t-btn" onClick={() => stepFace(1)}>Face ›</button>
          </>}>
            <TimeFace className={`fs-main ${(running && left <= 10000) || t.done ? 'ending' : ''}`} face={face} text={format(left)} part={part} running={running} sub={t.done ? 'Time is up' : t.label} />
          </FullScreen>
        )}
      </div>
      <TimeFacePicker face={face} onPick={setFace} list={TIMER_FACES} />
      </div>
      <div className="t-stack">
        <div className="t-panel">
          <h3>Study presets</h3>
          <div className="t-presets">
            {PRESETS.map(([name, min]) => (
              <button key={name} disabled={running} aria-pressed={t.total === min * 60000 && t.label === name} onClick={() => setTimer(min * 60000, name)}>
                <b className="t-digits">{min}</b><span>min</span><small>{name}</small>
              </button>
            ))}
          </div>
        </div>
        <div className="t-panel">
          <h3>Your own time</h3>
          <div className="t-fields">
            {['Hours', 'Minutes', 'Seconds'].map((name, i) => (
              <label key={name}>{name}<input type="number" min="0" max={i ? 59 : 23} disabled={running} value={parts[i]} onFocus={(e) => e.target.select()} onChange={(e) => edit(i, e.target.value)} /></label>
            ))}
          </div>
          {running && <p className="t-muted">Pause the timer to change its length.</p>}
        </div>
      </div>
    </div>
  );
}
