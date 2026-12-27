// Small shared state that lives outside the pages, so a stopwatch or timer keeps going while you are elsewhere.
import { useEffect, useState, useSyncExternalStore } from 'react';

export function createStore(initial, key) {
  let value = initial;
  if (key) {
    try { value = { ...initial, ...JSON.parse(localStorage.getItem(key)) }; } catch {}
  }
  const listeners = new Set();
  const get = () => value;
  const subscribe = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
  const set = (change) => {
    value = { ...value, ...(typeof change === 'function' ? change(value) : change) };
    if (key) localStorage.setItem(key, JSON.stringify(value));
    listeners.forEach((fn) => fn());
  };
  return { get, set, use: () => useSyncExternalStore(subscribe, get) };
}

// The window is hidden or minimised: nothing on screen needs redrawing.
let asleep = false;
const wakers = new Set();
window.win?.onVisible((visible) => {
  asleep = !visible;
  document.documentElement.toggleAttribute('data-asleep', asleep);
  if (visible) wakers.forEach((fn) => fn());
});

// Ticks on the boundary (each new second), so clocks change exactly when the time does.
// `always` is for alarms, which must keep checking while hidden.
export function useNow(every = 500, always = false) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    let id;
    const tick = () => setNow(Date.now());
    const next = () => { id = setTimeout(() => { if (always || !asleep) tick(); next(); }, every - (Date.now() % every) + 5); };
    tick();
    if (!every) return;
    next();
    wakers.add(tick);
    return () => { clearTimeout(id); wakers.delete(tick); };
  }, [every, always]);
  return now;
}

const two = (n) => String(n).padStart(2, '0');
// 83450 -> "01:23"; with hundredths -> "01:23.45"
export function format(ms, hundredths = false) {
  const total = hundredths ? Math.floor(ms / 1000) : Math.ceil(ms / 1000);
  const h = Math.floor(total / 3600);
  const text = `${h ? `${h}:` : ''}${two(Math.floor(total / 60) % 60)}:${two(total % 60)}`;
  return hundredths ? `${text}.${two(Math.floor(ms / 10) % 100)}` : text;
}

/* Stopwatch and timer keep timestamps, not counters, so they stay exact. */
export const stopwatch = createStore({ start: null, acc: 0, laps: [] }, 'kydoo.stopwatch');
export const elapsed = (s, now = Date.now()) => s.acc + (s.start ? Math.max(0, now - s.start) : 0);
export const toggleStopwatch = () => stopwatch.set((s) => (s.start ? { start: null, acc: elapsed(s) } : { start: Date.now() }));
export const lapStopwatch = () => stopwatch.set((s) => (s.start ? { laps: [elapsed(s), ...s.laps] } : {}));
export const resetStopwatch = () => stopwatch.set({ start: null, acc: 0, laps: [] });

const FIVE = 5 * 60000;
export const timer = createStore({ total: FIVE, left: FIVE, end: null, done: false, label: '' }, 'kydoo.timer');
export const remaining = (t, now = Date.now()) => (t.end ? Math.max(0, t.end - now) : t.left);
export const setTimer = (ms, label = '') => timer.set({ total: ms, left: ms, end: null, done: false, label });
export const resetTimer = () => timer.set((t) => ({ left: t.total, end: null, done: false }));
export const toggleTimer = () => timer.set((t) => {
  if (t.end) return { end: null, left: remaining(t) };
  const left = t.done || !t.left ? t.total : t.left;
  return left ? { end: Date.now() + left, left, done: false } : {};
});
export const addMinute = () => timer.set((t) => ({ total: t.total + 60000, left: remaining(t) + 60000, end: t.end && t.end + 60000, done: false }));

/* Reminders are saved in the data folder, next to the notes. */
export const reminders = createStore({ items: [], ready: false, error: '' });
const reason = (e) => e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
export const loadReminders = () => window.reminders.load().then(
  (items) => reminders.set({ items, ready: true, error: '' }),
  (e) => reminders.set({ items: [], ready: false, error: reason(e) }),
);
export function saveReminders(change) {
  if (!reminders.get().ready) return; // never write over a file that could not be read
  reminders.set((s) => ({ items: change(s.items), error: '' }));
  window.reminders.save(reminders.get().items).catch((e) => reminders.set({ error: `Not saved: ${reason(e)}` }));
}
export const dueAt = (r) => r.snooze || r.at;
// The latest time this reminder should have rung. A repeating one moves on even if nobody pressed Done.
export function ringAt(r, now = Date.now()) {
  if (r.snooze > now) return r.snooze;
  let at = r.at;
  if (r.repeat === 'daily' || r.repeat === 'weekly') {
    const next = new Date(r.at);
    for (;;) {
      next.setDate(next.getDate() + (r.repeat === 'daily' ? 1 : 7));
      if (next > now) break;
      at = next.getTime();
    }
  }
  return Math.max(at, r.snooze || 0);
}
export function finishReminder(id) {
  saveReminders((items) => items.map((r) => {
    if (r.id !== id) return r;
    if (r.repeat === 'once') return { ...r, done: true, snooze: null };
    const next = new Date(r.at);
    do next.setDate(next.getDate() + (r.repeat === 'daily' ? 1 : 7)); while (next <= Date.now());
    return { ...r, at: next.getTime(), snooze: null };
  }));
}
export const snoozeReminder = (id) => saveReminders((items) => items.map((r) => (r.id === id ? { ...r, snooze: Date.now() + 10 * 60000 } : r)));

/* The notes page shares its cards here, so the dashboard can show and open them. */
export const board = createStore({ notes: null, failed: false, open: null, add: null });

/* Note reminders: the notes page owns the data and lists them here, so they ring like the others. */
export const noteReminders = createStore({ items: [], done: () => {}, snooze: () => {} });
