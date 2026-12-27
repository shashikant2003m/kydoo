const { contextBridge, ipcRenderer, webFrame, webUtils } = require('electron');
contextBridge.exposeInMainWorld('win', {
  minimize: () => ipcRenderer.send('win:minimize'),
  maximize: () => ipcRenderer.send('win:maximize'),
  close: () => ipcRenderer.send('win:close'),
  show: () => ipcRenderer.send('win:show'),
  maximizeNow: () => ipcRenderer.send('win:maximize'),
  isBig: () => ipcRenderer.invoke('win:is-big'),
  onBig: (callback) => {
    const handler = (e, big) => callback(big);
    ipcRenderer.on('app:big', handler);
    return () => ipcRenderer.removeListener('app:big', handler);
  },
  onVisible: (callback) => ipcRenderer.on('app:visible', (e, visible) => callback(visible)),
  onWake: (callback) => {
    ipcRenderer.on('app:wake', callback);
    return () => ipcRenderer.removeListener('app:wake', callback);
  },
});
contextBridge.exposeInMainWorld('notes', {
  load: () => ipcRenderer.invoke('notes:load'),
  save: (d) => ipcRenderer.invoke('notes:save', d),
  restore: () => ipcRenderer.invoke('notes:restore'),
  folder: (mode) => ipcRenderer.invoke('notes:folder', mode),
  csv: (t) => ipcRenderer.invoke('notes:csv', t),
  drawings: {
    save: (drawing) => ipcRenderer.invoke('drawings:save', drawing),
    list: (options) => ipcRenderer.invoke('drawings:list', options),
    load: (id) => ipcRenderer.invoke('drawings:load', id),
    delete: (id) => ipcRenderer.invoke('drawings:delete', id),
    restore: (id) => ipcRenderer.invoke('drawings:restore', id),
    purge: (id) => ipcRenderer.invoke('drawings:purge', id),
    rename: (id, name) => ipcRenderer.invoke('drawings:rename', id, name),
    open: () => ipcRenderer.invoke('drawings:open'),
    pick: (id) => ipcRenderer.invoke('drawings:pick', id),
    onSelected: (callback) => {
      const handler = (_, id) => callback(id);
      ipcRenderer.on('drawings:selected', handler);
      return () => ipcRenderer.removeListener('drawings:selected', handler);
    },
  },
});
contextBridge.exposeInMainWorld('reminders', {
  load: () => ipcRenderer.invoke('reminders:load'),
  save: (items) => ipcRenderer.invoke('reminders:save', items),
});
contextBridge.exposeInMainWorld('faces', {
  load: () => ipcRenderer.invoke('faces:load'),
  save: (items, picture) => ipcRenderer.invoke('faces:save', items, picture),
  picture: (name) => ipcRenderer.invoke('faces:picture', name),
});
const call = (name) => (...args) => ipcRenderer.invoke(`files:${name}`, ...args);
contextBridge.exposeInMainWorld('files', {
  desks: call('desks'), addDesk: call('add-desk'), list: call('list'), create: call('create'), rename: call('rename'),
  transfer: call('transfer'), import: call('import'), remove: call('delete'), undo: call('undo'), open: call('open'), openWith: call('open-with'),
  reveal: call('reveal'), export: call('export'), properties: call('properties'), thumb: call('thumb'), icon: call('icon'),
  clipGet: call('clip-get'), clipSet: call('clip-set'), clipPaste: call('clip-paste'), clipCancel: call('clip-cancel'),
  binList: call('bin-list'), binRestore: call('bin-restore'), binEmpty: call('bin-empty'),
  wallSave: call('wall-save'), wallLoad: call('wall-load'), loadLayout: call('layout-load'), saveLayout: call('layout-save'),
  cancel: () => ipcRenderer.send('files:cancel'),
  onProgress: (listener) => ipcRenderer.on('files:progress', (e, job) => listener(job)),
  startDrag: (rels) => ipcRenderer.send('files:start-drag', rels),
  // where a dropped or pasted file is on this computer
  pathOf: (file) => webUtils.getPathForFile(file),
  isWindows: process.platform === 'win32',
});
contextBridge.exposeInMainWorld('app', {
  info: () => ipcRenderer.invoke('app:info'),
  openFolder: () => ipcRenderer.invoke('app:open-folder'),
  copyPath: () => ipcRenderer.invoke('app:copy-path'),
  autostart: (on) => ipcRenderer.invoke('app:autostart', on),
  zoom: (z) => webFrame.setZoomFactor(z),
});
