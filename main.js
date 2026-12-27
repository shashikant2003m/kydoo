const { app, BrowserWindow, ipcMain, dialog, shell, clipboard, Tray, Menu, nativeImage, powerMonitor, Notification } = require('electron');
const path = require('path');
const fs = require('fs');
const registerFiles = require('./files');

// Settings saved before the rename stay where they are, so nothing is lost.
const oldUserData = path.join(app.getPath('appData'), 'gfc-desktop');
if (fs.existsSync(oldUserData)) app.setPath('userData', oldUserData);
app.setName('Kydoo');
// The development server is never loaded by an installed copy.
const DEV = !app.isPackaged && process.argv.includes('--dev');
// The app never opens web pages or new windows of its own.
app.on('web-contents-created', (e, contents) => contents.setWindowOpenHandler(() => ({ action: 'deny' })));

const APP_ICON = path.join(__dirname, 'assets', process.platform === 'win32' ? 'kydoo.ico' : 'kydoo-512.png');
const configFile = () => path.join(app.getPath('userData'), 'config.json');
function dataDir() {
  try { return JSON.parse(fs.readFileSync(configFile(), 'utf8')).dir; } catch {}
  const home = process.platform !== 'win32' ? app.getPath('documents') : fs.existsSync('D:\\') ? 'D:\\' : 'C:\\';
  const old = path.join(home, 'Geeksforcampus'), next = path.join(home, 'Kydoo');
  return !fs.existsSync(next) && fs.existsSync(old) ? old : next; // keep using data saved under the old name
}
const dataFile = (dir = dataDir()) => path.join(dir, 'notes.json');
const drawingsDir = (dir = dataDir()) => path.join(dir, 'drawings');
const binDir = (dir = dataDir()) => path.join(dir, 'drawings-bin');
// Don't nest if the data folder itself was chosen.
const insideOf = (picked) => ['kydoo', 'geeksforcampus'].includes(path.basename(picked).toLowerCase()) ? picked : path.join(picked, 'Kydoo');
function saveDataDir(dir) {
  ensureDirectory(dir);
  fs.mkdirSync(path.dirname(configFile()), { recursive: true });
  fs.writeFileSync(configFile(), JSON.stringify({ dir }, null, 2));
}
const remindersFile = (dir = dataDir()) => path.join(dir, 'reminders.json');
const facesFile = (dir = dataDir()) => path.join(dir, 'faces.json');
const facesDir = (dir = dataDir()) => path.join(dir, 'faces'); // pictures of custom watch faces
const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
function parseNotes(file) {
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!isObject(data) || ['notes', 'lists', 'labels'].some((k) => data[k] !== undefined && !Array.isArray(data[k]))) throw new Error('This is not a notes file.');
  return data;
}
// The folder the user picked, if it has gone missing (drive unplugged, folder moved or deleted).
function missingFolder() {
  try {
    const { dir } = JSON.parse(fs.readFileSync(configFile(), 'utf8'));
    return dir && !fs.existsSync(dir) ? dir : null;
  } catch { return null; }
}
// Never silently recreate a missing folder: that would hide the real notes behind an empty board.
function assertFolder() {
  const gone = missingFolder();
  if (gone) throw new Error(`Data folder not found: ${gone}`);
}
const backupNames = (dir) => {
  try { return fs.readdirSync(path.join(dir, 'backups')).filter((n) => /^notes-\d{4}-\d{2}-\d{2}\.json$/.test(n)).sort().reverse(); }
  catch { return []; }
};
// Write to a temporary file, flush it to disk, then swap it in.
function replaceFile(file, text) {
  const fd = fs.openSync(file + '.tmp', 'w');
  try { fs.writeFileSync(fd, text); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  for (let attempt = 1; ; attempt += 1) {
    try { return fs.renameSync(file + '.tmp', file); }
    catch (e) { // antivirus and sync tools can lock the file for a moment
      if (attempt === 5 || !['EPERM', 'EACCES', 'EBUSY'].includes(e.code)) throw e;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 60);
    }
  }
}
// The Kydoo logo for the system tray.
const TRAY_ICON = 'data:image/png;base64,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';
let mainWindow;
let tray;
let quitting = false;
let toldAboutTray = false;
const startHidden = process.argv.includes('--hidden'); // how "Start with Windows" opens us
// Saving and reading the sign-in setting must use the same arguments.
const loginArgs = () => (app.isPackaged ? ['--hidden'] : [app.getAppPath(), '--hidden']);
let drawingWindow;
let drawingCache = { dir: null, entries: new Map() };

function ensureDirectory(dir) {
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(path.join(dir, 'backups'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'drawings'), { recursive: true });
}

async function chooseDataDirectory() {
  try {
    const saved = JSON.parse(fs.readFileSync(configFile(), 'utf8'));
    // At sign-in the drive may not be ready yet: stay quiet in the tray, the app retries by itself.
    if (saved.dir && (startHidden || fs.existsSync(saved.dir))) return saved.dir;
  } catch {}
  const result = await dialog.showOpenDialog({
    title: 'Choose where Kydoo should store your data',
    message: 'Select a drive or folder. A Kydoo folder will be created inside it.',
    properties: ['openDirectory', 'createDirectory'],
  });
  if (result.canceled) return dataDir();
  const dir = insideOf(result.filePaths[0]);
  saveDataDir(dir);
  return dir;
}

function read() {
  const dir = dataDir();
  if (missingFolder()) return { dir, kind: 'folder', error: 'Your data folder was not found. If it is on a removable or network drive, connect it and try again.' };
  if (!fs.existsSync(dataFile(dir))) {
    return backupNames(dir).length ? { dir, kind: 'file', error: 'notes.json is missing, but there are backups.' } : { dir, data: null };
  }
  try { return { dir, data: parseNotes(dataFile(dir)) }; }
  catch (e) { return { dir, kind: 'file', error: `notes.json could not be read: ${e.message}` }; }
}

// Puts back the newest backup that can be read. The damaged file is kept beside it.
function restoreBackup() {
  const dir = dataDir();
  for (const name of backupNames(dir)) {
    const file = path.join(dir, 'backups', name);
    try { parseNotes(file); } catch { continue; }
    if (fs.existsSync(dataFile(dir))) fs.copyFileSync(dataFile(dir), `${dataFile(dir)}.damaged-${Date.now()}`);
    replaceFile(dataFile(dir), fs.readFileSync(file, 'utf8'));
    return read();
  }
  return { dir, kind: 'file', error: 'No readable backup was found.' };
}

const KEEP = 30; // daily backups kept of each kind

// Copies notes and drawings as they were before the first change of the day.
function backup(dir) {
  try {
    const now = new Date();
    const day = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
    const backups = path.join(dir, 'backups');
    const notes = path.join(backups, `notes-${day}.json`);
    if (fs.existsSync(dataFile(dir)) && !fs.existsSync(notes)) fs.copyFileSync(dataFile(dir), notes);
    const drawings = path.join(backups, `drawings-${day}`);
    if (!fs.existsSync(drawings)) {
      fs.cpSync(drawingsDir(dir), drawings + '.tmp', { recursive: true });
      fs.renameSync(drawings + '.tmp', drawings);
    }
    const reminders = path.join(backups, `reminders-${day}.json`);
    if (fs.existsSync(remindersFile(dir)) && !fs.existsSync(reminders)) fs.copyFileSync(remindersFile(dir), reminders);
    if (fs.existsSync(facesFile(dir)) && !fs.existsSync(path.join(backups, `faces-${day}.json`))) fs.copyFileSync(facesFile(dir), path.join(backups, `faces-${day}.json`));
    for (const kind of [/^faces-\d{4}-\d{2}-\d{2}\.json$/, /^notes-\d{4}-\d{2}-\d{2}\.json$/, /^reminders-\d{4}-\d{2}-\d{2}\.json$/, /^drawings-\d{4}-\d{2}-\d{2}$/]) {
      fs.readdirSync(backups).filter((name) => kind.test(name)).sort().slice(0, -KEEP)
        .forEach((name) => fs.rmSync(path.join(backups, name), { recursive: true, force: true }));
    }
  } catch (e) {
    console.error('Backup failed:', e.message); // never block saving
  }
}

function write(data) {
  assertFolder();
  const dir = dataDir();
  ensureDirectory(dir);
  backup(dir);
  replaceFile(dataFile(dir), JSON.stringify(data, null, 2));
}

ipcMain.handle('notes:load', read);
ipcMain.handle('notes:save', (e, data) => write(data));
ipcMain.handle('notes:restore', restoreBackup);
ipcMain.handle('reminders:load', () => {
  assertFolder();
  if (!fs.existsSync(remindersFile())) return [];
  const items = JSON.parse(fs.readFileSync(remindersFile(), 'utf8'));
  if (!Array.isArray(items)) throw new Error('reminders.json could not be read.');
  return items;
});
ipcMain.handle('reminders:save', (e, items) => {
  assertFolder();
  const dir = dataDir();
  ensureDirectory(dir);
  backup(dir);
  replaceFile(remindersFile(dir), JSON.stringify(items, null, 2));
});
function readFaces(file) {
  if (!fs.existsSync(file)) return [];
  const items = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!Array.isArray(items)) throw new Error('faces.json could not be read.');
  return items;
}
// Removes pictures that neither the saved faces nor any backup of them still use.
function cleanFacePictures(dir) {
  try {
    const backups = path.join(dir, 'backups');
    const files = [facesFile(dir), ...fs.readdirSync(backups).filter((n) => /^faces-.*\.json$/.test(n)).map((n) => path.join(backups, n))];
    const used = new Set(files.flatMap((f) => readFaces(f).map((face) => face.image)));
    for (const name of fs.readdirSync(facesDir(dir))) if (!used.has(name)) fs.rmSync(path.join(facesDir(dir), name), { force: true });
  } catch (e) {
    console.error('Picture clean-up skipped:', e.message); // if unsure, keep every picture
  }
}
ipcMain.handle('faces:load', () => { assertFolder(); return readFaces(facesFile()); });
ipcMain.handle('faces:save', (e, items, picture) => {
  assertFolder();
  const dir = dataDir();
  ensureDirectory(dir);
  fs.mkdirSync(facesDir(dir), { recursive: true });
  if (picture) {
    const data = /^data:image\/[a-z]+;base64,(.+)$/.exec(picture.data);
    if (!data) throw new Error('This picture could not be saved.');
    fs.writeFileSync(path.join(facesDir(dir), path.basename(picture.name)), Buffer.from(data[1], 'base64'));
  }
  backup(dir);
  replaceFile(facesFile(dir), JSON.stringify(items, null, 2));
  cleanFacePictures(dir);
});
ipcMain.handle('faces:picture', (e, name) => {
  assertFolder();
  const file = path.join(facesDir(), path.basename(name));
  const type = path.extname(file).slice(1) === 'webp' ? 'webp' : 'png';
  return `data:image/${type};base64,${fs.readFileSync(file).toString('base64')}`;
});
ipcMain.handle('app:info', () => ({ dir: dataDir(), version: app.getVersion(), store: !!process.windowsStore, autostart: app.getLoginItemSettings({ args: loginArgs() }).openAtLogin }));
ipcMain.handle('app:open-folder', () => { ensureDirectory(dataDir()); return shell.openPath(dataDir()); });
ipcMain.handle('app:autostart', (e, on) => app.setLoginItemSettings({ openAtLogin: on, args: loginArgs() }));
ipcMain.handle('app:copy-path', () => clipboard.writeText(dataDir()));
// mode 'copy' takes the current files to the new folder; 'open' just switches to it.
ipcMain.handle('notes:folder', async (e, mode) => {
  const r = await dialog.showOpenDialog({
    title: 'Choose a new Kydoo data location',
    message: 'A Kydoo folder will be created inside the selected folder.',
    properties: ['openDirectory', 'createDirectory'],
  });
  if (r.canceled) return null;
  const old = dataDir();
  const dir = insideOf(r.filePaths[0]);
  if (path.resolve(dir) === path.resolve(old)) return null;
  try {
    if (mode === 'copy') await copyData(old, dir);
    saveDataDir(dir);
  } catch (err) {
    return { failed: err.message };
  }
  return read();
});

// Never overwrites, and leaves the original files where they are.
async function copyData(from, to) {
  const rel = path.relative(from, to);
  if (rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel)) throw new Error('Choose a folder outside your current data folder. Nothing was copied.');
  if (fs.existsSync(dataFile(to))) throw new Error('That folder already has notes. Nothing was copied. Use "Open another folder" to see them.');
  ensureDirectory(from);
  ensureDirectory(to);
  for (const name of ['drawings', 'backups']) {
    fs.cpSync(path.join(from, name), path.join(to, name), { recursive: true, force: false });
  }
  if (fs.existsSync(binDir(from))) fs.cpSync(binDir(from), binDir(to), { recursive: true, force: false });
  if (fs.existsSync(remindersFile(from)) && !fs.existsSync(remindersFile(to))) fs.copyFileSync(remindersFile(from), remindersFile(to));
  // The desks can be large, so they are copied without freezing the window.
  for (const name of fs.readdirSync(from).filter((n) => /^Desk[1-9]\d*$/.test(n))) {
    await fs.promises.cp(path.join(from, name), path.join(to, name), { recursive: true, force: false });
  }
  for (const name of ['.recycle', '.wallpapers']) {
    if (fs.existsSync(path.join(from, name))) await fs.promises.cp(path.join(from, name), path.join(to, name), { recursive: true, force: false });
  }
  if (fs.existsSync(path.join(from, 'files.json')) && !fs.existsSync(path.join(to, 'files.json'))) fs.copyFileSync(path.join(from, 'files.json'), path.join(to, 'files.json'));
  if (fs.existsSync(facesDir(from))) fs.cpSync(facesDir(from), facesDir(to), { recursive: true, force: false });
  if (fs.existsSync(facesFile(from)) && !fs.existsSync(facesFile(to))) fs.copyFileSync(facesFile(from), facesFile(to));
  if (!fs.existsSync(dataFile(from))) return;
  fs.copyFileSync(dataFile(from), dataFile(to) + '.tmp'); // notes go last, so a failed copy can be retried
  fs.renameSync(dataFile(to) + '.tmp', dataFile(to));
}
function rememberDrawing(dir, value, stat) {
  if (drawingCache.dir !== dir) return;
  drawingCache.entries.set(value.id, {
    id: value.id,
    name: value.name || 'Untitled drawing',
    updatedAt: value.updatedAt,
    thumb: value.thumb,
    mtimeMs: stat.mtimeMs,
    size: stat.size,
  });
}

function saveDrawing(drawing, { skipNameDedup = false } = {}) {
  const id = path.basename(drawing.id);
  assertFolder();
  if (!isObject(drawing.data) || !Array.isArray(drawing.data.objects)) throw new Error('Nothing to save.');
  const dir = dataDir();
  ensureDirectory(dir);
  backup(dir);
  const file = path.join(drawingsDir(dir), `${id}.json`);
  let name = String(drawing.name || '').trim() || 'Untitled drawing';
  // Deduplicate names for new files and for renames (skipNameDedup=false).
  // On a plain content-save of an existing file we skip dedup to avoid silently renaming.
  if (!skipNameDedup) {
    const names = new Set(
      drawingMetadata().entries
        .filter((entry) => entry.id !== id) // exclude the file being saved from the check
        .map((entry) => entry.name.trim().toLowerCase())
    );
    if (names.has(name.toLowerCase())) {
      let suffix = 1;
      while (names.has(`${name} ${suffix}`.toLowerCase())) suffix += 1;
      name = `${name} ${suffix}`;
    }
  }
  const value = { ...drawing, id, name, updatedAt: new Date().toISOString() };
  replaceFile(file, JSON.stringify(value)); // not indented: thousands of points would double the file
  rememberDrawing(dir, value, fs.statSync(file));
  return value;
}

function drawingMetadata() {
  assertFolder(); // never recreate a missing data folder
  const dir = dataDir();
  ensureDirectory(dir);
  if (drawingCache.dir !== dir) drawingCache = { dir, entries: new Map() };
  const folder = drawingsDir(dir);
  const names = fs.readdirSync(folder, { withFileTypes: true })
    // not isFile(): cloud-synced folders can report real files as links
    .filter((entry) => !entry.isDirectory() && entry.name.endsWith('.json'))
    .map((entry) => entry.name);
  const present = new Set(names);
  const damaged = [];

  for (const name of names) {
    const file = path.join(folder, name);
    const id = path.basename(name, '.json');
    let stat;
    try { stat = fs.statSync(file); } catch { damaged.push(name); continue; }
    const cached = drawingCache.entries.get(id);
    if (cached && cached.mtimeMs === stat.mtimeMs && cached.size === stat.size) continue;
    try {
      const value = JSON.parse(fs.readFileSync(file, 'utf8'));
      drawingCache.entries.set(id, {
        id,
        name: value.name || 'Untitled drawing',
        updatedAt: value.updatedAt || '',
        thumb: value.thumb,
        mtimeMs: stat.mtimeMs,
        size: stat.size,
      });
    } catch {
      drawingCache.entries.delete(id);
      damaged.push(name);
    }
  }
  for (const id of drawingCache.entries.keys()) {
    if (!present.has(`${id}.json`)) drawingCache.entries.delete(id);
  }
  return { entries: [...drawingCache.entries.values()], damaged };
}

ipcMain.handle('drawings:save', (e, drawing) => {
  const id = path.basename(drawing.id);
  const file = path.join(drawingsDir(), `${id}.json`);
  // New file: always deduplicate the name. Existing file: skip dedup (name was already confirmed).
  return saveDrawing(drawing, { skipNameDedup: fs.existsSync(file) });
});
function binMetadata() {
  assertFolder();
  const folder = binDir();
  const entries = [], damaged = [];
  if (!fs.existsSync(folder)) return { entries, damaged };
  for (const name of fs.readdirSync(folder).filter((n) => n.endsWith('.json'))) {
    try {
      const value = JSON.parse(fs.readFileSync(path.join(folder, name), 'utf8'));
      entries.push({ id: path.basename(name, '.json'), name: value.name || 'Untitled drawing', updatedAt: value.updatedAt || '', thumb: value.thumb });
    } catch { damaged.push(name); }
  }
  return { entries, damaged };
}
ipcMain.handle('drawings:list', (e, options = {}) => {
  const { entries, damaged } = options.bin ? binMetadata() : drawingMetadata();
  const query = String(options.query || '').trim().toLowerCase();
  const filter = String(options.filter || 'all');
  const sort = String(options.sort || 'updated');
  const direction = options.direction === 'asc' ? 1 : -1;
  const limit = Math.max(1, Math.min(100, Number(options.limit) || 20));
  const offset = Math.max(0, Number(options.offset) || 0);
  const now = new Date();
  const start = new Date(now);
  if (filter === 'today') start.setHours(0, 0, 0, 0);
  if (filter === 'week') start.setDate(start.getDate() - 7);
  if (filter === 'month') start.setMonth(start.getMonth() - 1);
  const filtered = entries
    .filter((item) => !query || item.name.toLowerCase().includes(query))
    .filter((item) => filter === 'all' || (item.updatedAt && new Date(item.updatedAt) >= start))
    .sort((a, b) => {
      if (sort === 'name') return direction * a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
      return direction * (String(a.updatedAt).localeCompare(String(b.updatedAt)) || a.name.localeCompare(b.name));
    });
  return { items: filtered.slice(offset, offset + limit).map(({ mtimeMs, size, ...item }) => item), total: filtered.length, damaged };
});
ipcMain.handle('drawings:load', (e, id) => {
  const file = path.join(drawingsDir(), `${path.basename(id)}.json`);
  if (!fs.existsSync(file)) return null;
  const value = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!isObject(value)) throw new Error('This is not a drawing file.');
  return value;
});
// Delete only moves the file to the Bin folder, so it can be restored (notes keep the same drawing id).
ipcMain.handle('drawings:delete', (e, id) => {
  assertFolder();
  const name = `${path.basename(id)}.json`;
  const file = path.join(drawingsDir(), name);
  if (!fs.existsSync(file)) return;
  backup(dataDir());
  fs.mkdirSync(binDir(), { recursive: true });
  fs.renameSync(file, path.join(binDir(), name));
  if (drawingCache.dir === dataDir()) drawingCache.entries.delete(path.basename(id));
});
ipcMain.handle('drawings:restore', (e, id) => {
  assertFolder();
  const file = path.join(binDir(), `${path.basename(id)}.json`);
  if (!fs.existsSync(file)) throw new Error('This drawing is no longer in the Bin.');
  const drawing = JSON.parse(fs.readFileSync(file, 'utf8'));
  // never overwrite a live drawing that has the same id
  const taken = fs.existsSync(path.join(drawingsDir(), `${path.basename(id)}.json`));
  saveDrawing({ ...drawing, id: taken ? require('crypto').randomUUID() : path.basename(id) });
  fs.rmSync(file);
});
ipcMain.handle('drawings:purge', (e, id) => {
  assertFolder();
  fs.rmSync(path.join(binDir(), `${path.basename(id)}.json`), { force: true });
});
ipcMain.handle('drawings:rename', (e, id, name) => {
  const file = path.join(drawingsDir(), `${path.basename(id)}.json`);
  if (!fs.existsSync(file)) throw new Error('This drawing no longer exists.');
  const drawing = JSON.parse(fs.readFileSync(file, 'utf8'));
  const nextName = String(name || '').trim();
  if (!nextName) throw new Error('A drawing name cannot be empty.');
  // Always deduplicate the new name against all other drawings.
  return saveDrawing({ ...drawing, name: nextName }, { skipNameDedup: false });
});
ipcMain.handle('drawings:open', (e) => {
  createDrawingWindow(from(e));
});
ipcMain.handle('drawings:pick', (e, id) => {
  const child = from(e);
  const parent = child.getParentWindow();
  if (parent && !parent.isDestroyed()) parent.webContents.send('drawings:selected', id);
  child.close();
});
ipcMain.handle('notes:csv', async (e, text) => {
  const r = await dialog.showSaveDialog({ defaultPath: 'notes.csv' });
  if (!r.canceled) fs.writeFileSync(r.filePath, '\ufeff' + text);
});

registerFiles({ dataDir, assertFolder, replaceFile, dragIcon: TRAY_ICON });

// Desktop view needs a full window, so the page is told its size state.
const isBig = (w) => w.isMaximized() || w.isFullScreen();
ipcMain.handle('win:is-big', (e) => isBig(BrowserWindow.fromWebContents(e.sender)));

function createWindow() {
  const win = new BrowserWindow({
    width: 1100, height: 700, minWidth: 800, minHeight: 500,
    frame: false, // we draw our own title bar
    icon: APP_ICON,
    show: !startHidden,
    // backgroundThrottling off: timers and reminders must ring on time while minimised or in the tray
    webPreferences: { preload: path.join(__dirname, 'preload.js'), backgroundThrottling: false },
  });
  mainWindow = win;
  if (DEV) win.loadURL('http://localhost:5173');
  else win.loadFile(path.join(__dirname, 'dist', 'index.html'));
  // Tell the page when nobody can see it, so clocks and animations can rest.
  const seen = (visible) => () => win.webContents.send('app:visible', visible);
  win.on('hide', seen(false)).on('minimize', seen(false)).on('show', seen(true)).on('restore', seen(true));
  win.webContents.on('did-finish-load', () => seen(win.isVisible() && !win.isMinimized())());
  const size = () => win.webContents.send('app:big', isBig(win));
  win.on('maximize', size).on('unmaximize', size).on('enter-full-screen', size).on('leave-full-screen', size);
  // A file dropped on the window must never replace the app with that file.
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  // Closing only hides the window, so reminders keep ringing. Quit is in the tray menu.
  win.on('close', (e) => {
    if (quitting) return;
    e.preventDefault();
    hideToTray();
  });
  // Never hold up Windows shutdown or sign-out.
  win.on('query-session-end', () => { quitting = true; });
  win.on('session-end', () => { quitting = true; });
}

function hideToTray() {
  if (drawingWindow && !drawingWindow.isDestroyed()) drawingWindow.hide(); // kept, so nothing drawn is lost
  mainWindow.hide();
  if (!toldAboutTray) new Notification({ title: 'Kydoo is still running', body: 'Reminders will ring. To quit, right-click the tray icon.' }).show();
  toldAboutTray = true;
}

function showWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
  if (drawingWindow && !drawingWindow.isDestroyed()) drawingWindow.show();
}

function createTray() {
  tray = new Tray(nativeImage.createFromDataURL(TRAY_ICON));
  tray.setToolTip('Kydoo');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Open Kydoo', click: showWindow },
    { type: 'separator' },
    { label: 'Quit (reminders stop)', click: () => app.quit() },
  ]));
  tray.on('click', showWindow);
}

function createDrawingWindow(parent) {
  if (drawingWindow && !drawingWindow.isDestroyed()) {
    drawingWindow.focus();
    return;
  }
  drawingWindow = new BrowserWindow({
    width: 1050,
    height: 720,
    minWidth: 760,
    minHeight: 560,
    frame: false,
    icon: APP_ICON,
    parent,
    modal: false,
    webPreferences: { preload: path.join(__dirname, 'preload.js') },
  });
  drawingWindow.on('closed', () => { drawingWindow = null; });
  if (DEV) drawingWindow.loadURL('http://localhost:5173/#drawings');
  else drawingWindow.loadFile(path.join(__dirname, 'dist', 'index.html'), { hash: 'drawings' });
}

const from = (e) => BrowserWindow.fromWebContents(e.sender);
ipcMain.on('win:minimize', (e) => from(e).minimize());
ipcMain.on('win:maximize', (e) => {
  const w = from(e);
  w.isMaximized() ? w.unmaximize() : w.maximize();
});
ipcMain.on('win:close', (e) => from(e).close());
ipcMain.on('win:show', showWindow);

// Only one copy may run: two would overwrite each other's notes.
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', showWindow);
  app.whenReady().then(async () => {
    // Windows needs this to show notifications. A Store package already has its own identity.
    if (!process.windowsStore) app.setAppUserModelId('com.kydoo.desktop');
    if (app.isPackaged) Menu.setApplicationMenu(null); // no reload or developer tools shortcuts
    await chooseDataDirectory();
    createWindow();
    createTray();
    // Timers pause during sleep: check for due reminders as soon as the PC is back.
    const wake = () => mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents.send('app:wake');
    powerMonitor.on('resume', wake);
    powerMonitor.on('unlock-screen', wake);
  });
}
app.on('before-quit', () => { quitting = true; });
app.on('window-all-closed', () => process.platform !== 'darwin' && app.quit());
app.on('activate', () => BrowserWindow.getAllWindows().length === 0 && createWindow());
