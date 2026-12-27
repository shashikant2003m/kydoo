// One file job at a time, with progress sent to the window and a way to cancel it.
const path = require('path');
const fs = require('fs');
const fsp = fs.promises;

const BIG = 4 * 1024 * 1024; // larger files are copied piece by piece, so the bar can move inside them
const PIECE = 1024 * 1024;

let job = null;
const cancelledError = () => Object.assign(new Error('Cancelled'), { cancelled: true });
const check = () => { if (job?.cancelled) throw cancelledError(); };
const cancelled = () => !!job?.cancelled;
const cancel = () => { if (job) job.cancelled = true; };

function send(force) {
  if (!job) return;
  const now = Date.now();
  if (!force && now - job.sent < 100) return;
  const passed = (now - job.at) / 1000;
  if (job.bytes && passed >= 0.25) {
    const rate = (job.done - job.atDone) / passed;
    job.speed = job.speed ? job.speed * 0.7 + rate * 0.3 : rate;
    job.at = now;
    job.atDone = job.done;
  }
  job.sent = now;
  const { sender, title, name, done, total, bytes, speed, items, itemsDone, finished } = job;
  if (!sender.isDestroyed()) sender.send('files:progress', { title, name, done, total, bytes, speed, items, itemsDone, finished, cancelled: job.cancelled });
}

async function run(sender, title, items, work) {
  if (job) throw new Error('Please wait, another file job is still running.');
  job = { sender, title, items, itemsDone: 0, name: '', done: 0, total: 0, bytes: false, speed: 0, at: Date.now(), atDone: 0, sent: 0, cancelled: false, finished: false };
  send(true);
  try { return await work(); }
  finally {
    job.finished = true;
    send(true);
    job = null;
  }
}
const itemDone = () => { if (job) { job.itemsDone += 1; send(); } };
const naming = (file) => { if (job) { job.name = path.basename(file); send(); } };
const advance = (amount) => { if (job) { job.done += amount; send(); } };

async function walk(at, visit) {
  check();
  const stat = await fsp.lstat(at);
  if (stat.isDirectory()) for (const name of await fsp.readdir(at)) await walk(path.join(at, name), visit);
  else visit(stat);
}
// Adds up what is about to be copied (bytes) or removed (number of files).
async function measure(sources, bytes = true) {
  if (!job) return;
  job.bytes = bytes;
  for (const source of sources) {
    try { await walk(source, (s) => { job.total += bytes ? s.size : 1; send(); }); }
    catch (e) { if (e.cancelled) throw e; } // what cannot be read is reported when its turn comes
  }
}

async function copyFile(source, target, stat) {
  if (stat.size <= BIG) {
    await fsp.copyFile(source, target, fs.constants.COPYFILE_EXCL);
    advance(stat.size);
    return;
  }
  const from = await fsp.open(source, 'r');
  let to;
  try {
    to = await fsp.open(target, 'wx');
    const piece = Buffer.allocUnsafe(PIECE);
    for (;;) {
      check();
      const { bytesRead } = await from.read(piece, 0, PIECE, null);
      if (!bytesRead) break;
      await to.writeFile(piece.subarray(0, bytesRead));
      advance(bytesRead);
    }
    await to.utimes(stat.atime, stat.mtime);
  } finally {
    await from.close();
    await to?.close();
  }
}
async function copyInto(source, target) {
  check();
  const stat = await fsp.lstat(source);
  if (stat.isDirectory()) {
    await fsp.mkdir(target);
    for (const name of await fsp.readdir(source)) await copyInto(path.join(source, name), path.join(target, name));
  } else if (stat.isSymbolicLink()) await fsp.symlink(await fsp.readlink(source), target);
  else {
    naming(source);
    await copyFile(source, target, stat);
  }
}
// Copy without leaving half a copy behind, and never on top of something that is already there.
async function copy(source, target) {
  if (fs.existsSync(target)) throw new Error('something with this name is already there');
  try { await copyInto(source, target); }
  catch (e) {
    if (e.code !== 'EEXIST') await fsp.rm(target, { recursive: true, force: true }).catch(() => {});
    throw e;
  }
}
// Delete file by file, so the bar moves and Cancel stops what is left.
async function erase(target) {
  check();
  const stat = await fsp.lstat(target);
  if (stat.isDirectory()) {
    for (const name of await fsp.readdir(target)) await erase(path.join(target, name));
    await fsp.rmdir(target);
  } else {
    naming(target);
    await fsp.rm(target, { force: true });
    advance(1);
  }
}

module.exports = { run, cancel, cancelled, check, itemDone, naming, measure, copy, erase };
