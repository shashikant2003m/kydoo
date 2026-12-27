// Always mounted: rings the timer and reminders whichever page is open.
import { useEffect, useReducer, useRef } from 'react';
import { when } from './Reminders.jsx';
import { finishReminder, loadReminders, noteReminders, reminders, ringAt, resetTimer, snoozeReminder, timer, toggleTimer, addMinute, useNow } from './store.js';

let audio;
function chime() {
  audio ||= new AudioContext();
  audio.resume();
  [660, 880, 1320].forEach((pitch, i) => {
    const tone = audio.createOscillator();
    const volume = audio.createGain();
    const start = audio.currentTime + i * 0.18;
    tone.frequency.value = pitch;
    volume.gain.setValueAtTime(0.0001, start);
    volume.gain.exponentialRampToValueAtTime(0.2, start + 0.02);
    volume.gain.exponentialRampToValueAtTime(0.0001, start + 0.6);
    tone.connect(volume).connect(audio.destination);
    tone.start(start);
    tone.stop(start + 0.65);
  });
}

export default function Alerts() {
  const [, wake] = useReducer((n) => n + 1, 0);
  useNow(500, true);
  const now = Date.now(); // always fresh, also right after sleep
  const t = timer.use();
  const { items, ready, error } = reminders.use();
  const notes = noteReminders.use();
  const told = useRef(new Set());

  useEffect(() => {
    loadReminders();
    addEventListener('kydoo:data', loadReminders);
    const off = window.win.onWake(wake);
    return () => { removeEventListener('kydoo:data', loadReminders); off(); };
  }, []);
  // The data folder may not be ready yet (a drive still connecting): keep trying.
  useEffect(() => {
    if (ready || !error) return;
    const id = setInterval(loadReminders, 30000);
    return () => clearInterval(id);
  }, [ready, error]);
  useEffect(() => {
    if (t.end && t.end <= now) timer.set({ end: null, left: 0, done: true });
  }, [now, t.end]);

  const due = [
    ...(ready ? items.filter((r) => !r.done).map((r) => ({ ...r, time: ringAt(r, now), done: () => finishReminder(r.id), snoozeIt: () => snoozeReminder(r.id) })) : []),
    ...notes.items.map((r) => ({ ...r, time: ringAt(r, now), done: () => notes.done(r.id), snoozeIt: () => notes.snooze(r.id) })),
  ].filter((r) => r.time <= now);
  const ringing = [
    ...(t.done ? [{ key: `timer-${t.total}`, title: t.label ? `${t.label} finished` : 'Time is up', text: 'Your timer has ended.' }] : []),
    ...due.map((r) => ({ key: `${r.id}-${r.time}`, id: r.id, title: r.title, text: when(r.time), done: r.done, snoozeIt: r.snoozeIt })),
  ];
  const keys = ringing.map((r) => r.key).join();

  useEffect(() => {
    const fresh = ringing.filter((r) => !told.current.has(r.key));
    told.current = new Set(ringing.map((r) => r.key));
    fresh.forEach((r) => { new Notification(r.title, { body: r.text }).onclick = () => window.win.show(); });
    if (!ringing.length) return;
    chime();
    let times = 1;
    const id = setInterval(() => { chime(); if (++times >= 10) clearInterval(id); }, 3000);
    return () => clearInterval(id);
  }, [keys]);

  if (!ringing.length) return null;
  return (
    <div className="t-alerts" role="alert">
      {ringing.slice(0, 3).map((r) => (
        <div key={r.key} className="t-alert">
          <span className="bell" aria-hidden="true">🔔</span>
          <div><strong>{r.title}</strong><small>{r.text}</small></div>
          <div className="t-actions">
            {r.id
              ? <><button className="t-btn" onClick={r.snoozeIt}>Snooze 10 min</button><button className="t-btn primary" onClick={r.done}>Done</button></>
              : <><button className="t-btn" onClick={() => { addMinute(); toggleTimer(); }}>+1 min</button><button className="t-btn primary" onClick={resetTimer}>Stop</button></>}
          </div>
        </div>
      ))}
      {ringing.length > 3 && <p className="t-alert">{ringing.length - 3} more waiting</p>}
    </div>
  );
}
