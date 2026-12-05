const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('settingsAPI', {
  getState: () => ipcRenderer.invoke('settings:get-state'),
  saveSettings: (patch) => ipcRenderer.invoke('settings:save', patch),
  selectImageFile: () => ipcRenderer.invoke('settings:select-image'),
  saveCustomCharacter: (payload) => ipcRenderer.invoke('settings:save-custom-char', payload),
  deleteCustomCharacter: (id) => ipcRenderer.invoke('settings:delete-custom-char', id),
  generateAiAssets: (payload) => ipcRenderer.invoke('settings:ai-generate', payload),
  onAiProgress: (cb) => {
    const listener = (_event, info) => cb(info);
    ipcRenderer.on('settings:ai-progress', listener);
    return () => ipcRenderer.removeListener('settings:ai-progress', listener);
  },
  previewAction: (action) => ipcRenderer.send('settings:preview-action', action),
  switchCharacter: (id) => ipcRenderer.send('settings:switch-character', id)
});
