// The Files section. Everything lives in real folders (Desk1, Desk2, ...) inside the data folder.
// The page only ever sends paths relative to it, and every one is checked here.
const { app, BrowserWindow, ipcMain, dialog, shell, nativeImage } = require('electron');
const { execFile } = require('child_process');
const path = require('path');
const fs = require('fs');
const fsp = fs.promises;
const winclip = require('./winclip');
const progress = require('./progress');
const WINDOWS = process.platform === 'win32';

const DESK = /^Desk([1-9]\d*)$/;
const HIDDEN = /^(\.|desktop\.ini$|thumbs\.db$)/i;
const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i;

module.exports = function registerFiles({ dataDir, assertFolder, replaceFile, dragIcon }) {
  const root = () => { assertFolder(); return dataDir(); };

  // "Desk1/a/b.pdf" -> full path, refusing anything that leaves the desks.
  function full(rel) {
    const parts = String(rel).split('/');
    if (!DESK.test(parts[0]) || parts.some((p) => !p || p === '.' || p === '..' || p.includes('\\') || p.includes('\0'))) throw new Error('This location is not inside your desks.');
    return path.join(root(), ...parts);
  }
  function checkName(name) {
    const text = String(name || '').trim();
    if (!text) throw new Error('A name cannot be empty.');
    if (/[<>:"/\\|?*\x00-\x1f]/.test(text)) throw new Error('A name cannot contain  < > : " / \\ | ? *');
    if (/[. ]$/.test(text) || RESERVED.test(text) || HIDDEN.test(text) || text.length > 200) throw new Error(`"${text}" cannot be used as a name.`);
    return text;
  }
  // Never overwrite: "report (2).pdf", or "report - Copy.pdf" beside the original.
  function freeName(folder, name, isDir, copy) {
    if (!fs.existsSync(path.join(folder, name))) return name;
    const ext = isDir ? '' : path.extname(name), stem = name.slice(0, name.length - ext.length);
    for (let n = copy ? 1 : 2; ; n += 1) {
      const next = copy ? `${stem} - Copy${n > 1 ? ` (${n})` : ''}${ext}` : `${stem} (${n})${ext}`;
      if (!fs.existsSync(path.join(folder, next))) return next;
    }
  }
  const inside = (folder, target) => { const r = path.relative(folder, target); return !r || (r !== '..' && !r.startsWith(`..${path.sep}`) && !path.isAbsolute(r)); };
  const why = (e) => ({ EBUSY: 'it is open in another program', EPERM: 'Windows did not allow it (is it open?)', EACCES: 'access was denied', ENOSPC: 'the disk is full', ENOENT: 'it no longer exists' }[e.code] || e.message);

  const { copy } = progress;
  async function move(source, target) {
    progress.check();
    progress.naming(source);
    try { await fsp.rename(source, target); }
    catch (e) {
      if (e.code !== 'EXDEV') throw e; // a different drive: copy, then remove the original
      await copy(source, target);
      await fsp.rm(source, { recursive: true });
    }
  }
  // What has to be read and written: everything for a copy, only other drives for a move.
  const toCopy = (sources, folder, mode) => sources.filter((s) => {
    try { return mode === 'copy' || fs.statSync(s).dev !== fs.statSync(folder).dev; } catch { return false; }
  });
  const several = (word, n) => `${word} ${n} item${n === 1 ? '' : 's'}`;

  const desks = () => {
    const dir = root();
    const list = () => fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory() && DESK.test(e.name))
      .map((e) => e.name).sort((a, b) => Number(a.slice(4)) - Number(b.slice(4)));
    fs.mkdirSync(dir, { recursive: true });
    if (!list().length) fs.mkdirSync(path.join(dir, 'Desk1'));
    return list();
  };
  async function info(folder, rel, name) {
    try {
      const s = await fsp.stat(path.join(folder, name));
      return { name, path: rel ? `${rel}/${name}` : name, dir: s.isDirectory(), size: s.isDirectory() ? 0 : s.size, modified: s.mtimeMs };
    } catch { return null; } // vanished, or not readable
  }

  ipcMain.handle('files:desks', desks);
  ipcMain.handle('files:add-desk', () => {
    const all = desks();
    let n = Number(all[all.length - 1].slice(4)) + 1;
    while (fs.existsSync(path.join(root(), `Desk${n}`))) n += 1;
    fs.mkdirSync(path.join(root(), `Desk${n}`));
    return `Desk${n}`;
  });
  ipcMain.handle('files:list', async (e, rel) => {
    const names = rel ? await fsp.readdir(full(rel)) : desks();
    const folder = rel ? full(rel) : root();
    return (await Promise.all(names.filter((n) => !HIDDEN.test(n)).map((n) => info(folder, rel, n)))).filter(Boolean);
  });
  /* ---- undo: each job remembers how to reverse itself ---- */
  let journal = [], journalDir = null;
  const remember = (undo) => {
    if (journalDir !== dataDir()) { journal = []; journalDir = dataDir(); }
    journal.push(undo);
    if (journal.length > 30) journal.shift();
  };
  const relOf = (file) => path.relative(dataDir(), file).split(path.sep).join('/');
  const onDesk = (file) => DESK.test(relOf(file).split('/')[0]);
  const trash = (file) => shell.trashItem(file); // the Windows Recycle Bin
  // Runs one step per item, collecting what failed instead of stopping.
  async function each(list, label, step) {
    const done = [], errors = [];
    for (const item of list) {
      if (progress.cancelled()) break; // what is already done stays done, and can be undone
      try { const result = await step(item); if (result) done.push(result); progress.itemDone(); }
      catch (err) {
        if (err.cancelled) break;
        errors.push(`${label(item).split(/[\\/]/).pop()}: ${why(err)}`);
      }
    }
    return { done, errors };
  }
  // Moves something back to the folder it came from, without overwriting what is there now.
  async function putBack(now, was) {
    const folder = fs.existsSync(path.dirname(was)) ? path.dirname(was) : path.join(root(), desks()[0]);
    const to = path.join(folder, freeName(folder, path.basename(was), fs.statSync(now).isDirectory()));
    await move(now, to);
    return to;
  }

  async function transfer(rels, dest, mode) {
    const folder = full(dest);
    return each(rels, (r) => r, async (rel) => {
      const source = full(rel), isDir = fs.statSync(source).isDirectory();
      if (!rel.includes('/')) throw new Error('a desk cannot be moved');
      if (isDir && inside(source, folder)) throw new Error('a folder cannot go inside itself');
      const same = path.resolve(path.dirname(source)) === path.resolve(folder);
      if (same && mode === 'move') return null;
      const to = path.join(folder, freeName(folder, path.basename(source), isDir, same));
      await (mode === 'copy' ? copy : move)(source, to);
      return { from: rel, to: relOf(to), source, target: to };
    });
  }
  // Files from anywhere else on the computer. A copy, unless they were cut in File Explorer.
  async function bring(sources, dest, mode) {
    const folder = full(dest);
    return each(sources, (s) => s, async (source) => {
      const isDir = fs.statSync(source).isDirectory();
      if (isDir && inside(path.resolve(source), path.resolve(folder))) throw new Error('this folder contains the place you are copying to');
      if (path.resolve(path.dirname(source)) === path.resolve(folder)) return null; // already here
      const to = path.join(folder, freeName(folder, path.basename(source), isDir));
      await (mode === 'move' ? move : copy)(source, to);
      return { to: relOf(to), source, target: to };
    });
  }
  const reversal = (done, mode) => async () => each(done, (d) => d.target, async (d) => {
    if (mode === 'copy') { await trash(d.target); return null; }
    const back = await putBack(d.target, d.source);
    return onDesk(back) ? { from: relOf(d.target), to: relOf(back) } : null;
  });
  const finished = (result, mode) => {
    if (result.done.length) remember(Object.assign(reversal(result.done, mode), { items: result.done.length }));
    return { done: result.done.map(({ from, to }) => ({ from, to })), errors: result.errors, undoable: result.done.length > 0 };
  };

  ipcMain.handle('files:create', async (e, rel, name, isDir) => {
    const folder = full(rel);
    const to = path.join(folder, freeName(folder, checkName(name), isDir));
    if (isDir) await fsp.mkdir(to);
    else await fsp.writeFile(to, '', { flag: 'wx' });
    remember(async () => { await trash(to); return { errors: [], done: [] }; });
    return relOf(to);
  });
  ipcMain.handle('files:rename', async (e, rel, name) => {
    if (!rel.includes('/')) throw new Error('A desk cannot be renamed.');
    const from = full(rel), next = checkName(name), to = path.join(path.dirname(from), next);
    // changing only capital letters points at the same file, which is fine
    if (next.toLowerCase() !== path.basename(from).toLowerCase() && fs.existsSync(to)) throw new Error(`There is already something called "${next}" here.`);
    await fsp.rename(from, to).catch((err) => { throw new Error(`Could not rename: ${why(err)}.`); });
    remember(async () => {
      if (fs.existsSync(from) && from.toLowerCase() !== to.toLowerCase()) throw new Error('The old name is taken now.');
      await fsp.rename(to, from);
      return { errors: [], done: [{ from: relOf(to), to: relOf(from) }] };
    });
    return relOf(to);
  });
  ipcMain.on('files:cancel', () => progress.cancel());
  ipcMain.handle('files:transfer', (e, rels, dest, mode) => progress.run(e.sender, several(mode === 'copy' ? 'Copying' : 'Moving', rels.length), rels.length, async () => {
    await progress.measure(toCopy(rels.map(full), full(dest), mode));
    return finished(await transfer(rels, dest, mode), mode);
  }));
  ipcMain.handle('files:import', (e, sources, dest) => progress.run(e.sender, several('Copying', sources.length), sources.length, async () => {
    await progress.measure(sources);
    return finished(await bring(sources, dest, 'copy'), 'copy');
  }));
  ipcMain.handle('files:undo', async (e) => {
    if (journalDir !== dataDir() || !journal.length) return { done: [], errors: ['There is nothing to undo.'] };
    const step = journal.pop();
    try { return await progress.run(e.sender, 'Undoing', step.items || 1, step); }
    catch (err) { return { done: [], errors: err.cancelled ? [] : [why(err)] }; }
  });

  /* ---- the app's Recycle Bin, so a delete can be undone ---- */
  const binDir = () => path.join(root(), '.recycle');
  const binIndex = () => path.join(binDir(), 'index.json');
  const readBin = () => (fs.existsSync(binIndex()) ? JSON.parse(fs.readFileSync(binIndex(), 'utf8')) : []);
  const writeBin = (items) => { fs.mkdirSync(binDir(), { recursive: true }); replaceFile(binIndex(), JSON.stringify(items, null, 2)); };
  const binned = (item) => path.join(binDir(), path.basename(item.id), path.basename(item.from));

  async function toBin(rels) {
    const items = readBin();
    const result = await each(rels, (r) => r, async (rel) => {
      if (rel === 'Desk1') throw new Error('Desk 1 cannot be deleted');
      const source = full(rel), item = { id: require('crypto').randomUUID(), from: rel, dir: fs.statSync(source).isDirectory(), deleted: Date.now() };
      fs.mkdirSync(path.dirname(binned(item)), { recursive: true });
      await move(source, binned(item));
      items.push(item);
      writeBin(items); // written after each one, so nothing is ever lost track of
      return { from: rel, id: item.id };
    });
    return result;
  }
  async function fromBin(ids) {
    return each(ids, (id) => id, async (id) => {
      const items = readBin(), item = items.find((i) => i.id === id);
      if (!item) throw new Error('it is no longer in the Recycle Bin');
      let to;
      if (item.from.includes('/')) to = await putBack(binned(item), full(item.from));
      else { // a whole desk
        let n = Number(item.from.slice(4));
        while (fs.existsSync(path.join(root(), `Desk${n}`))) n += 1;
        to = path.join(root(), `Desk${n}`);
        await move(binned(item), to);
      }
      writeBin(items.filter((i) => i.id !== id));
      fs.rmSync(path.join(binDir(), path.basename(id)), { recursive: true, force: true });
      return { from: item.from, to: relOf(to) };
    });
  }
  ipcMain.handle('files:bin-list', () => readBin().map((i) => ({ ...i, name: path.basename(i.from) })));
  ipcMain.handle('files:delete', (e, rels, forever) => progress.run(e.sender, several('Deleting', rels.length), rels.length, async () => {
    if (forever) {
      await progress.measure(rels.filter((r) => r !== 'Desk1').map(full), false);
      return each(rels, (r) => r, async (rel) => {
        if (rel === 'Desk1') throw new Error('Desk 1 cannot be deleted');
        await progress.erase(full(rel));
        return { from: rel };
      });
    }
    const result = await toBin(rels);
    if (result.done.length) remember(Object.assign(() => fromBin(result.done.map((d) => d.id)), { items: result.done.length }));
    return { ...result, undoable: result.done.length > 0 };
  }));
  ipcMain.handle('files:bin-restore', (e, ids) => progress.run(e.sender, several('Restoring', ids.length), ids.length, async () => {
    const result = await fromBin(ids);
    if (result.done.length) remember(Object.assign(() => toBin(result.done.map((d) => d.to)), { items: result.done.length }));
    return { ...result, undoable: result.done.length > 0 };
  }));
  // Emptying sends everything on to the Windows Recycle Bin: one more chance to get it back.
  ipcMain.handle('files:bin-empty', (e, ids) => progress.run(e.sender, several('Emptying', ids.length), ids.length, () => each(ids, (id) => id, async (id) => {
    const items = readBin(), item = items.find((i) => i.id === id);
    if (!item) return null;
    progress.naming(item.from);
    if (fs.existsSync(binned(item))) await trash(binned(item));
    fs.rmSync(path.join(binDir(), path.basename(id)), { recursive: true, force: true });
    writeBin(items.filter((i) => i.id !== id));
    return { id };
  })));

  /* ---- clipboard ---- */
  let own = { paths: [], cut: false }, windowsFailed = false;
  async function readClip() {
    if (WINDOWS && !windowsFailed) {
      try { return await winclip.read(); } catch (e) { console.error('Clipboard:', e.message); }
    }
    return own;
  }
  async function writeClip(paths, cut) {
    own = { paths, cut };
    if (!WINDOWS) return;
    try { await winclip.write(paths, cut); windowsFailed = false; }
    catch (e) { console.error('Clipboard:', e.message); windowsFailed = true; }
  }
  const describe = ({ paths = [], cut }) => ({ count: paths.length, cut: !!cut && paths.length > 0, rels: paths.filter(onDesk).map(relOf) });
  ipcMain.handle('files:clip-get', async () => describe(await readClip()));
  // Esc after Cut: nothing moves, so the clipboard is emptied and the icons look normal again.
  ipcMain.handle('files:clip-cancel', async () => {
    if (!(await readClip()).cut) return false;
    own = { paths: [], cut: false };
    require('electron').clipboard.clear();
    return true;
  });
  ipcMain.handle('files:clip-set', async (e, rels, cut) => { const paths = rels.map(full); await writeClip(paths, cut); return describe({ paths, cut }); });
  ipcMain.handle('files:clip-paste', async (e, dest) => {
    const { paths = [], cut } = await readClip();
    if (!paths.length) return { done: [], errors: [] };
    const mode = cut ? 'move' : 'copy';
    const here = paths.filter(onDesk).map(relOf), outside = paths.filter((p) => !onDesk(p));
    return progress.run(e.sender, several(cut ? 'Moving' : 'Copying', paths.length), paths.length, async () => {
      await progress.measure(toCopy(paths, full(dest), mode));
      const a = await transfer(here, dest, mode), b = await bring(outside, dest, mode);
      const result = finished({ done: [...a.done, ...b.done], errors: [...a.errors, ...b.errors] }, mode);
      if (cut && !result.errors.length && !progress.cancelled()) await writeClip([], false);
      return result;
    });
  });
  // Alt + drag takes files out to Windows.
  ipcMain.on('files:start-drag', (e, rels) => {
    try {
      const files = rels.map(full);
      e.sender.startDrag({ file: files[0], files, icon: nativeImage.createFromDataURL(dragIcon) });
    } catch (err) { console.error('Drag:', err.message); }
  });
  // The real Windows icon of programs and shortcuts.
  ipcMain.handle('files:icon', async (e, rel) => {
    let file = full(rel);
    try {
      if (WINDOWS && file.toLowerCase().endsWith('.lnk')) {
        const link = shell.readShortcutLink(file);
        const target = link.icon || link.target;
        if (target && fs.existsSync(target)) file = target;
      }
      return (await app.getFileIcon(file, { size: 'large' })).toDataURL();
    } catch { return null; }
  });

  /* ---- each desk's own wallpaper picture ---- */
  const wallDir = () => path.join(root(), '.wallpapers');
  ipcMain.handle('files:wall-save', (e, data) => {
    const match = /^data:image\/webp;base64,(.+)$/.exec(data);
    if (!match) throw new Error('This picture could not be saved.');
    fs.mkdirSync(wallDir(), { recursive: true });
    const name = `${require('crypto').randomUUID()}.webp`;
    fs.writeFileSync(path.join(wallDir(), name), Buffer.from(match[1], 'base64'));
    return name;
  });
  ipcMain.handle('files:wall-load', (e, name) => {
    const file = path.join(wallDir(), path.basename(name));
    return fs.existsSync(file) ? `data:image/webp;base64,${fs.readFileSync(file).toString('base64')}` : null;
  });

  ipcMain.handle('files:open', async (e, rel) => {
    const problem = await shell.openPath(full(rel));
    if (problem) throw new Error(problem);
  });
  ipcMain.handle('files:open-with', (e, rel) => { if (process.platform === 'win32') execFile(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'rundll32.exe'), ['shell32.dll,OpenAs_RunDLL', full(rel)]); });
  ipcMain.handle('files:reveal', (e, rel) => shell.showItemInFolder(full(rel)));
  ipcMain.handle('files:export', async (e, rels) => {
    const r = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), { title: 'Copy to which folder?', properties: ['openDirectory', 'createDirectory'] });
    if (r.canceled) return null;
    const folder = r.filePaths[0];
    return progress.run(e.sender, several('Copying', rels.length), rels.length, async () => {
      await progress.measure(rels.map(full));
      const { errors } = await each(rels, (rel) => rel, async (rel) => {
        const source = full(rel), isDir = fs.statSync(source).isDirectory();
        if (isDir && inside(source, folder)) throw new Error('a folder cannot go inside itself');
        await copy(source, path.join(folder, freeName(folder, path.basename(source), isDir)));
        return true;
      });
      return { errors };
    });
  });
  ipcMain.handle('files:properties', async (e, rel) => {
    const target = full(rel), top = await fsp.stat(target);
    let size = 0, files = 0, folders = 0;
    const walk = async (at, stat) => {
      if (!stat.isDirectory()) { size += stat.size; files += 1; return; }
      for (const name of await fsp.readdir(at)) {
        const next = path.join(at, name), s = await fsp.lstat(next).catch(() => null);
        if (!s) continue;
        if (s.isDirectory()) folders += 1;
        await walk(next, s);
      }
    };
    await walk(target, top);
    return { location: target, dir: top.isDirectory(), size, files, folders, created: top.birthtimeMs, modified: top.mtimeMs };
  });
  ipcMain.handle('files:thumb', async (e, rel) => {
    const file = full(rel);
    try {
      if (process.platform !== 'linux') return (await nativeImage.createThumbnailFromPath(file, { width: 96, height: 96 })).toDataURL();
      if (fs.statSync(file).size > 15e6) return null;
      const image = nativeImage.createFromPath(file);
      return image.isEmpty() ? null : image.resize({ width: 96 }).toDataURL();
    } catch { return null; }
  });
  // Icon places and desk wallpapers.
  const layoutFile = () => path.join(root(), 'files.json');
  ipcMain.handle('files:layout-load', () => (fs.existsSync(layoutFile()) ? JSON.parse(fs.readFileSync(layoutFile(), 'utf8')) : {}));
  ipcMain.handle('files:layout-save', (e, layout) => replaceFile(layoutFile(), JSON.stringify(layout)));
};
