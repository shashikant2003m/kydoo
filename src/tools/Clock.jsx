import { memo, useEffect, useState } from 'react';
import Face, { FACES } from './Faces.jsx';
import { useArrows } from './keys.js';
import FullScreen from './FullScreen.jsx';
import MyFaces from './custom/MyFaces.jsx';
import { useNow } from './store.js';

const CITIES = [['London', 'Europe/London'], ['New York', 'America/New_York'], ['Tokyo', 'Asia/Tokyo'], ['Sydney', 'Australia/Sydney']];
const hello = (h) => (h < 5 ? 'Late night study' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening');

export default function Clock() {
  const [tab, setTab] = useState(() => sessionStorage.getItem('kydoo.clocktab') || 'built');
  useEffect(() => sessionStorage.setItem('kydoo.clocktab', tab), [tab]);
  return (
    <>
      <div className="t-chips cf-tabs">
        <button aria-pressed={tab === 'built'} onClick={() => setTab('built')}>Clock</button>
        <button aria-pressed={tab === 'mine'} onClick={() => setTab('mine')}>My faces</button>
      </div>
      {tab === 'mine' ? <MyFaces /> : <BuiltIn />}
    </>
  );
}

// The small previews show a fixed time: redrawn only when the choice changes.
const STILL = new Date(2026, 0, 1, 10, 9, 36).getTime();
const Thumbs = memo(({ index, h12, onPick }) => FACES.map((f, i) => (
  <button key={f.name} aria-pressed={i === index} onClick={() => onPick(i)}>
    <Face face={f} time={STILL} h12={h12} /><small>{f.name}</small>
  </button>
)));

function BuiltIn() {
  const now = useNow(1000);
  const [full, setFull] = useState(false);
  const [caption, setCaption] = useState(() => localStorage.getItem('kydoo.caption') !== 'no');
  useEffect(() => localStorage.setItem('kydoo.caption', caption ? 'yes' : 'no'), [caption]);
  const [index, setIndex] = useState(() => Math.max(0, FACES.findIndex((f) => f.name === localStorage.getItem('kydoo.face'))));
  const face = FACES[index];
  useEffect(() => localStorage.setItem('kydoo.face', face.name), [face]);
  const step = (by) => setIndex((i) => (i + by + FACES.length) % FACES.length);
  useArrows(step);
  const [h12, setH12] = useState(() => localStorage.getItem('kydoo.h12') !== 'no');
  useEffect(() => localStorage.setItem('kydoo.h12', h12 ? 'yes' : 'no'), [h12]);
  const date = new Date(now);
  const time = (zone, seconds) => date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit', ...(seconds && { second: '2-digit' }), hour12: h12, timeZone: zone });
  const day = (date.getHours() * 60 + date.getMinutes()) / 1440;

  return (
    <div className="t-split">
      <div className="t-stack">
        <div className="t-panel t-center">
          <div className="wf-main"><Face face={face} time={now} h12={h12} /></div>
          <div className="t-actions">
            <button className="t-btn" aria-label="Previous face" onClick={() => step(-1)}>‹</button>
            <strong className="wf-name">{face.name}</strong>
            <button className="t-btn" aria-label="Next face" onClick={() => step(1)}>›</button>
            <button className="t-btn" onClick={() => setFull(true)}>⛶ Full screen</button>
          </div>
        </div>
        <div className="t-panel">
          <h3>Watch faces</h3>
          <div className="wf-grid">
            <Thumbs index={index} h12={h12} onPick={setIndex} />
          </div>
        </div>
      </div>
      {full && (
        <FullScreen tool="clock" onClose={() => setFull(false)} controls={<>
          <button className="t-btn" onClick={() => step(-1)}>‹ Face</button>
          <button className="t-btn" onClick={() => setH12(!h12)}>{h12 ? '24-hour' : '12-hour'}</button>
          <button className="t-btn" onClick={() => step(1)}>Face ›</button>
          <button className="t-btn" aria-pressed={caption} onClick={() => setCaption(!caption)}>{caption ? 'Hide time & date' : 'Show time & date'}</button>
        </>}>
          <div className="wf-main fs-main"><Face face={face} time={now} h12={h12} /></div>
          {caption && <p className="fs-caption">{!face.k && <b className="t-digits">{time(undefined, true)}</b>}{date.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}</p>}
        </FullScreen>
      )}
      <div className="t-stack">
        <div className="t-panel">
          <p className="t-muted">{hello(date.getHours())}</p>
          <p className="t-digits huge">{time(undefined, true)}</p>
          <p>{date.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p>
          <div className="t-meter" role="img" aria-label={`${Math.round(day * 100)}% of today has passed`}><i style={{ width: `${day * 100}%` }} /></div>
          <p className="t-muted">{Math.round(day * 100)}% of today has passed</p>
          <div className="t-chips">
            <button aria-pressed={h12} onClick={() => setH12(true)}>12-hour</button>
            <button aria-pressed={!h12} onClick={() => setH12(false)}>24-hour</button>
          </div>
        </div>
        <div className="t-panel">
          <h3>Around the world</h3>
          <ul className="t-list">
            {CITIES.map(([city, zone]) => (
              <li key={zone}><span>{city}<small>{date.toLocaleDateString(undefined, { weekday: 'short', timeZone: zone })}</small></span><b className="t-digits">{time(zone)}</b></li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
