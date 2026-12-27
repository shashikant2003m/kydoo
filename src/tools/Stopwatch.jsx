import { useState } from 'react';
import TimeFace, { TimeFacePicker, useTimeFace } from './TimeFaces.jsx';
import FullScreen from './FullScreen.jsx';
import { useArrows, useSpace } from './keys.js';
import { elapsed, format, lapStopwatch, resetStopwatch, stopwatch, toggleStopwatch, useNow } from './store.js';

export default function Stopwatch() {
  const s = stopwatch.use();
  const now = useNow(s.start ? 33 : 0);
  const ms = elapsed(s, now);
  const [full, setFull] = useState(false);
  const [face, setFace, stepFace] = useTimeFace('kydoo.swface');
  useSpace(toggleStopwatch);
  useArrows(stepFace);
  // laps are stored as total times, newest first
  const laps = s.laps.map((total, i) => ({ n: s.laps.length - i, total, split: total - (s.laps[i + 1] || 0) }));
  const splits = laps.map((l) => l.split);
  const [fastest, slowest] = [Math.min(...splits), Math.max(...splits)];

  return (
    <div className="t-split">
      <div className="t-stack">
      <div className="t-panel t-center">
        <TimeFace face={face} text={format(ms, true)} part={(ms % 60000) / 60000} sub={laps[0] ? `Lap ${laps[0].n} · ${format(laps[0].split, true)}` : ''} />
        <div className="t-actions">
          <button className="t-btn" disabled={!ms || !!s.start} onClick={resetStopwatch}>Reset</button>
          <button className="t-btn primary" onClick={toggleStopwatch}>{s.start ? 'Pause' : ms ? 'Resume' : 'Start'}</button>
          <button className="t-btn" disabled={!s.start} onClick={lapStopwatch}>Lap</button>
        </div>
        <p className="t-muted">Press Space to start or pause.</p>
        <button className="t-btn" onClick={() => setFull(true)}>⛶ Full screen</button>
        {full && (
          <FullScreen tool="stopwatch" onClose={() => setFull(false)} controls={<>
            <button className="t-btn" disabled={!ms || !!s.start} onClick={resetStopwatch}>Reset</button>
            <button className="t-btn primary" onClick={toggleStopwatch}>{s.start ? 'Pause' : ms ? 'Resume' : 'Start'}</button>
            <button className="t-btn" disabled={!s.start} onClick={lapStopwatch}>Lap</button>
            <button className="t-btn" onClick={() => stepFace(-1)}>‹ Face</button>
            <button className="t-btn" onClick={() => stepFace(1)}>Face ›</button>
          </>}>
            <TimeFace className="fs-main" face={face} text={format(ms, true)} part={(ms % 60000) / 60000} sub={laps[0] ? `Lap ${laps[0].n} · ${format(laps[0].split, true)}` : ''} />
          </FullScreen>
        )}
      </div>
      <TimeFacePicker face={face} onPick={setFace} />
      </div>
      <div className="t-panel">
        <h3>Laps</h3>
        {!laps.length && <p className="t-muted">Press Lap while the stopwatch runs to record a split.</p>}
        <ul className="t-list">
          {laps.map((l) => {
            const mark = laps.length > 1 && (l.split === fastest ? 'Fastest' : l.split === slowest ? 'Slowest' : '');
            return (
              <li key={l.n} className={mark ? mark.toLowerCase() : ''}>
                <span>Lap {l.n}<small>{mark || ''}</small></span>
                <span className="t-right"><b className="t-digits">{format(l.split, true)}</b><small>{format(l.total, true)}</small></span>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
