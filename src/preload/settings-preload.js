const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('settingsAPI', {
  getState: () => ipcRenderer.invoke('settings:get-state'),
  saveSettings: (patch) => ipcRenderer.invoke('settings:save', patch),
  selectImageFile: () => ipcRenderer.invoke('settings:select-image'),
  saveCustomCharacter: (payload) => ipcRenderer.invoke('settings:save-custom-char', payload),
  deleteCustomCharacter: (id) => ipcRenderer.invoke('settings:delete-custom-char', id),
  generateAiAssets: (payload) => ipcRenderer.invoke('settings:ai-generate', payload),
  generateAiSlot: (payload) => ipcRenderer.invoke('settings:ai-generate-slot', payload),
  onAiProgress: (cb) => {
    const listener = (_event, info) => cb(info);
    ipcRenderer.on('settings:ai-progress', listener);
    return () => ipcRenderer.removeListener('settings:ai-progress', listener);
  },
  upsertAiProfile: (profile) => ipcRenderer.invoke('ai:upsert-profile', profile),
  deleteAiProfile: (profileId) => ipcRenderer.invoke('ai:delete-profile', profileId),
  setActiveAiProfile: (payload) => ipcRenderer.invoke('ai:set-active-profile', payload),
  testAiProfile: (profile) => ipcRenderer.invoke('ai:test-profile', profile),
  validateReferenceImage: (payload) => ipcRenderer.invoke('ai:validate-reference', payload),
  autoBuildPet: (payload) => ipcRenderer.invoke('ai:auto-build-pet', payload),
  generateSlotReviewed: (payload) => ipcRenderer.invoke('ai:generate-slot-reviewed', payload),
  onAutoBuildProgress: (cb) => {
    const listener = (_event, info) => cb(info);
    ipcRenderer.on('ai:auto-build-progress', listener);
    return () => ipcRenderer.removeListener('ai:auto-build-progress', listener);
  },
  detectSkeleton: (payload) => ipcRenderer.invoke('rig:detect-skeleton', payload),
  getBgModelStatus: (modelId) => ipcRenderer.invoke('rig:bg-model-status', modelId),
  downloadBgModel: (payload) => ipcRenderer.invoke('rig:bg-model-download', payload),
  deleteBgModel: (modelId) => ipcRenderer.invoke('rig:bg-model-delete', modelId),
  readBgModel: (modelId) => ipcRenderer.invoke('rig:read-bg-model', modelId),
  onBgModelProgress: (cb) => {
    const listener = (_event, info) => cb(info);
    ipcRenderer.on('rig:bg-model-progress', listener);
    return () => ipcRenderer.removeListener('rig:bg-model-progress', listener);
  },
  loadCharacterAssets: (id) => ipcRenderer.invoke('rig:load-character-assets', id),
  previewAction: (action) => ipcRenderer.send('settings:preview-action', action),
  switchCharacter: (id) => ipcRenderer.send('settings:switch-character', id),
  checkUpdate: (payload) => ipcRenderer.invoke('updater:check', payload),
  downloadUpdate: (payload) => ipcRenderer.invoke('updater:download', payload),
  installUpdate: (payload) => ipcRenderer.invoke('updater:install', payload),
  openReleasePage: (url) => ipcRenderer.invoke('updater:open-release', url),
  onUpdateProgress: (cb) => {
    const listener = (_event, info) => cb(info);
    ipcRenderer.on('updater:progress', listener);
    return () => ipcRenderer.removeListener('updater:progress', listener);
  },
  onFocusUpdate: (cb) => {
    const listener = () => cb();
    ipcRenderer.on('settings:focus-update', listener);
    return () => ipcRenderer.removeListener('settings:focus-update', listener);
  }
});

