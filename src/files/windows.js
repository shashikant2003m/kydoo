// The folder windows that are open on the desktop.
import { createStore } from '../tools/store.js';

export const wins = createStore({ list: [] });
let z = 10, nextId = 0;
export const raise = (el) => { if (el && +el.style.zIndex !== z) el.style.zIndex = ++z; };
export const openWindow = (path) => wins.set((s) => ({ list: [...s.list, { id: ++nextId, path }] }));
export const setPath = (id, path) => wins.set((s) => ({ list: s.list.map((w) => (w.id === id ? { ...w, path } : w)) }));
export const closeWindow = (id) => wins.set((s) => ({ list: s.list.filter((w) => w.id !== id) }));
