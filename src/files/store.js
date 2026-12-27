// Shared by both views: preferences, icon places, the clipboard and the file actions.
import { createStore } from '../tools/store.js';
import { ask } from '../Confirm.jsx';

export const prefs = createStore({ view: 'desktop', size: 'medium', sort: 'name', down: false, list: 'icons', auto: false, desk: 'Desk1' }, 'kydoo.files');
// What is on the clipboard (Windows' own), so menus only offer Paste when there is something to paste.
export const clip = createStore({ count: 0, cut: false, rels: [] });
// Items cut out of the Recycle Bin are remembered here until something else is copied.
let binCut = null;
const stamp = (c) => JSON.stringify([c.count, c.cut, c.rels]);
export const syncClip = () => window.files.clipGet().then((c) => {
  if (binCut && stamp(c) !== binCut.stamp) binCut = null;
  clip.set(binCut ? { count: binCut.ids.length, cut: true, rels: [] } : c);
}, () => {});
export async function cutFromBin(ids) {
  if (!ids.length) return;
  binCut = { ids, stamp: stamp(await window.files.clipGet()) };
  await syncClip();
}
// As in Windows: the Recycle Bin takes cut items, not copies.
export async function pasteToBin() {
  await syncClip();
  const { count, cut, rels } = clip.get();
  if (binCut || !count) return;
  if (!cut || !rels.length) return fail(new Error('Only items cut inside Kydoo can be pasted into the Recycle Bin. Select them, press Ctrl+X, then Ctrl+V here.'));
  await remove(rels, false, true);
  await syncClip();
}
const BLANK = { places: {}, walls: {}, names: {}, looks: {} };
export const status = createStore({ busy: '', error: '', changed: 0, desks: ['Desk1'], layout: BLANK, ready: false, undo: [] });

const reason = (e) => String(e?.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
export const fail = (e) => status.set({ error: reason(e) });
export const refresh = () => status.set((s) => ({ changed: s.changed + 1 }));
// A desk's folder stays Desk1, Desk2...; the name shown can be anything.
export const deskName = (desk) => status.get().layout.names?.[desk] || desk.replace('Desk', 'Desk ');
export const parentOf = (path) => path.slice(0, Math.max(0, path.lastIndexOf('/')));
export const nameOf = (path) => (path.includes('/') ? path.slice(path.lastIndexOf('/') + 1) : deskName(path));

export async function loadFiles() {
  try {
    const [desks, layout] = await Promise.all([window.files.desks(), window.files.loadLayout()]);
    status.set((s) => ({ desks, layout: { ...BLANK, ...layout }, ready: true, error: '', changed: s.changed + 1 }));
    if (!desks.includes(prefs.get().desk)) prefs.set({ desk: desks[0] });
  } catch (e) { status.set({ ready: false, error: reason(e) }); }
}
addEventListener('kydoo:data', () => { status.set({ undo: [] }); loadFiles(); });

export function saveLayout(change) {
  if (!status.get().ready) return; // never write over a file that could not be read
  status.set((s) => ({ layout: change(s.layout) }));
  window.files.saveLayout(status.get().layout).catch(fail);
}
// Keeps icon places when something is renamed or moved (folders take their contents' places along).
function carry(pairs) {
  saveLayout((layout) => ({
    ...layout,
    places: Object.fromEntries(Object.entries(layout.places).map(([path, place]) => {
      const pair = pairs.find((p) => path === p.from || path.startsWith(`${p.from}/`));
      if (!pair) return [path, place];
      // a moved item needs a new place in its new folder; things inside it keep theirs
      if (path === pair.from && parentOf(pair.from) !== parentOf(pair.to)) return [path, null];
      return [pair.to + path.slice(pair.from.length), place];
    }).filter(([, place]) => place)),
  }));
}

// The progress window. A finished job stays a moment at 100%, so even quick ones can be seen.
export const progress = createStore({ job: null });
let hide;
window.files.onProgress((job) => {
  clearTimeout(hide);
  progress.set({ job });
  if (job.finished) hide = setTimeout(() => progress.set({ job: null }), 1200);
});

const remember = (entry) => status.set((s) => ({ undo: [...s.undo, entry].slice(-30) }));

// Runs a file job with a "working" notice, shows anything that failed, and notes it for Ctrl+Z.
async function job(label, work, undoName) {
  if (status.get().busy) return fail(new Error('Please wait, another file job is still running.'));
  status.set({ busy: label, error: '' });
  const places = status.get().layout.places;
  try {
    const result = await work();
    if (result?.errors?.length) status.set({ error: result.errors.join('\n') });
    if (undoName && result && result.undoable !== false) remember({ label: undoName, files: true, places });
    return result;
  } catch (e) { if (!/Cancelled$/.test(e.message)) fail(e); } finally { status.set({ busy: '' }); refresh(); }
}

// Icon moves can be undone too.
export function placeIcons(next) {
  const places = status.get().layout.places;
  remember({ label: 'move icons', places });
  saveLayout((l) => ({ ...l, places: { ...l.places, ...next } }));
}
export async function undo() {
  const { undo: list, busy } = status.get();
  const last = list[list.length - 1];
  if (!last || busy) return;
  status.set({ undo: list.slice(0, -1) });
  if (last.files) {
    const result = await job(`Undoing ${last.label}…`, () => window.files.undo());
    if (result) carry(result.done.filter((d) => d.from && d.to));
    loadFiles(); // a desk may have come back
  }
  saveLayout((l) => ({ ...l, places: { ...l.places, ...last.places } }));
}

export const create = (folder, isDir) => job('Creating…', () => window.files.create(folder, isDir ? 'New folder' : 'New Text Document.txt', isDir), isDir ? 'new folder' : 'new file');
export const rename = (path, name) => job('Renaming…', async () => {
  const to = await window.files.rename(path, name);
  carry([{ from: path, to }]);
  return to;
}, 'rename');
export async function transfer(paths, dest, mode) {
  const result = await job(mode === 'copy' ? 'Copying…' : 'Moving…', () => window.files.transfer(paths, dest, mode), mode);
  if (mode === 'move' && result) carry(result.done.filter((p) => p.from !== p.to));
  return result;
}
export const bringIn = (files, dest) => {
  const sources = [...files].map((f) => window.files.pathOf(f)).filter(Boolean);
  if (!sources.length) return fail(new Error('These items could not be read. Drag them in from File Explorer instead.'));
  return job(`Copying ${sources.length} item${sources.length > 1 ? 's' : ''}…`, () => window.files.import(sources, dest), 'copy');
};
export async function remove(paths, forever = false, quiet = false) {
  if (!paths.length) return;
  const what = paths.length > 1 ? `these ${paths.length} items` : `“${nameOf(paths[0])}”`;
  const yes = quiet || await ask(forever ? `Delete ${what} permanently? This cannot be undone.` : `Move ${what} to the Recycle Bin?`,
    { title: forever ? 'Delete permanently?' : 'Delete?', yes: forever ? 'Delete forever' : 'Delete' });
  if (!yes) return;
  const result = await job('Deleting…', () => window.files.remove(paths, forever), forever ? null : 'delete');
  if (result) saveLayout((l) => ({ ...l, places: Object.fromEntries(Object.entries(l.places).filter(([p]) => !result.done.some((d) => p === d.from || p.startsWith(`${d.from}/`)))) }));
  return result;
}
export async function restore(ids) {
  const result = await job('Restoring…', () => window.files.binRestore(ids), 'restore');
  await loadFiles();
  return result;
}
export async function emptyBin(ids) {
  if (!ids.length || !await ask(`Empty ${ids.length} item${ids.length > 1 ? 's' : ''} out of the Recycle Bin? They go on to the Windows Recycle Bin.`, { title: 'Empty Recycle Bin?', yes: 'Empty' })) return;
  await job('Emptying…', () => window.files.binEmpty(ids));
}
export async function cancelCut() {
  if (!clip.get().cut) return;
  if (binCut) binCut = null; // cut in the Recycle Bin: only remembered here
  else await window.files.clipCancel().catch(fail);
  await syncClip();
}
export async function copyItems(paths, mode) {
  if (!paths.length) return;
  const cut = mode === 'cut';
  binCut = null;
  clip.set({ count: paths.length, cut, rels: paths }); // show it at once
  await window.files.clipSet(paths, cut).then(clip.set, fail);
}
export async function pasteItems(dest) {
  await syncClip();
  if (binCut) { // cut in the Recycle Bin: put back, then move to where it was pasted
    const { ids } = binCut;
    binCut = null;
    const back = await restore(ids);
    const away = (back?.done || []).map((d) => d.to).filter((p) => p.includes('/') && parentOf(p) !== dest);
    if (away.length) await transfer(away, dest, 'move');
    return syncClip();
  }
  const { rels, cut } = clip.get();
  const result = await job('Pasting…', () => window.files.clipPaste(dest), 'paste');
  if (result && cut) carry(result.done.filter((d) => d.from && rels.includes(d.from)));
  await syncClip();
  return result;
}
export const exportItems = (paths) => job('Copying to your computer…', () => window.files.export(paths));
export async function addDesk() {
  try { const desk = await window.files.addDesk(); await loadFiles(); prefs.set({ desk }); } catch (e) { fail(e); }
}
export async function removeDesk(desk) {
  const result = await remove([desk]);
  if (result?.done.length) { prefs.set({ desk: 'Desk1' }); loadFiles(); }
}
export const setDeskName = (desk, name) => saveLayout((l) => ({ ...l, names: { ...l.names, [desk]: name.trim().slice(0, 24) } }));
export const setLook = (desk, change) => saveLayout((l) => ({ ...l, looks: { ...l.looks, [desk]: { ...l.looks[desk], ...change } } }));
export function sortItems(items, sort, down) {
  const by = { name: () => 0, size: (a, b) => a.size - b.size, date: (a, b) => a.modified - b.modified, type: (a, b) => a.name.split('.').pop().localeCompare(b.name.split('.').pop()) }[sort];
  // folders first, as in Windows
  return [...items].sort((a, b) => (b.dir - a.dir) || ((by(a, b) || a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })) * (down ? -1 : 1)));
}
