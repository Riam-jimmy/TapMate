const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('petAPI', {
  getInitialSettings: () => ipcRenderer.invoke('pet:get-initial-settings'),
  getCustomCharacters: () => ipcRenderer.invoke('pet:get-custom-characters'),
  setIgnoreMouse: (ignore) => ipcRenderer.send('window:set-ignore-mouse', ignore),
  moveWindow: (x, y) => ipcRenderer.send('window:drag-move', { x, y }),
  roamStep: (dx) => ipcRenderer.send('window:roam-step', { dx }),
  endDrag: () => ipcRenderer.send('window:drag-end'),
  showContextMenu: () => ipcRenderer.send('window:show-context-menu'),
  requestSwitchCharacter: () => ipcRenderer.send('pet:request-switch-character'),
  onInput: (cb) => {
    const listener = (_event, evt) => cb(evt);
    ipcRenderer.on('pet:input', listener);
    return () => ipcRenderer.removeListener('pet:input', listener);
  },
  onCommand: (cb) => {
    const listener = (_event, cmd) => cb(cmd);
    ipcRenderer.on('pet:command', listener);
    return () => ipcRenderer.removeListener('pet:command', listener);
  },
  onSettings: (cb) => {
    const listener = (_event, nextSettings) => cb(nextSettings);
    ipcRenderer.on('pet:settings', listener);
    return () => ipcRenderer.removeListener('pet:settings', listener);
  },
  onDockState: (cb) => {
    const listener = (_event, dockState) => cb(dockState);
    ipcRenderer.on('pet:dock-state', listener);
    return () => ipcRenderer.removeListener('pet:dock-state', listener);
  },
  onCustomCharacters: (cb) => {
    const listener = (_event, chars) => cb(chars);
    ipcRenderer.on('pet:custom-characters', listener);
    return () => ipcRenderer.removeListener('pet:custom-characters', listener);
  },
  isPreviewCaptureMode: () => process.argv.includes('--capture-previews'),
  savePreviewFrame: (name, dataUrl) => ipcRenderer.invoke('pet:save-preview', { name, dataUrl }),
  finishPreviewCapture: () => ipcRenderer.send('pet:finish-preview')
});
