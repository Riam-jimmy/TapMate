const { app, BrowserWindow, ipcMain, screen, protocol, dialog, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const { InputBridge } = require('./input-bridge');
const { createTrayManager } = require('./tray');
const { CharacterStore } = require('./character-store');
const {
  generateCustomPetAssets,
  generateSingleSlotAsset,
  generateSlotWithQualityLoop,
  runAgenticPetPipeline,
  generateSpriteSheetWithReview,
  SPRITE_SHEET_PROMPTS,
  ANCHORED_FRAME_PROMPTS,
  generateAnchoredFrameRaw,
  generateAnchoredFrameSetWithReview
} = require('./ai-pet-generator');
const {
  migrateLegacyAiConfig,
  resolveActiveAiConfig,
  upsertAiProfile,
  deleteAiProfile,
  setActiveAiProfile,
  testAiProfileConnection
} = require('./ai-profile-store');
const {
  validateReferenceImageWithVision,
  validateGreenScreenBaseWithVision,
  SPRITE_SHEET_REVIEW_PROMPTS,
  ANCHORED_FRAME_REVIEW_PROMPTS,
  analyzeCharacterStyleWithVision
} = require('./ai-quality-reviewer');
const {
  DEFAULT_VIDEO_PROMPTS,
  generateActionVideoClip
} = require('./ai-video-generator');
const { detectSkeletonWithVision } = require('./rig-vision');
const { BgModelManager } = require('./bg-remover');
const { AppUpdater } = require('./auto-updater');

const BASE_WIDTH = 420;
const BASE_HEIGHT = 380;

const DEFAULT_FEATURES = {
  hyperTyping: true,
  keyEasterEggs: true,
  pokeAndLook: true,
  feeding: true,
  breakReminder: true,
  visitorAndNightCap: true,
  forceNightCap: false,
  floatingKeyBadge: 'key',
  freeIdleDelaySec: 5,
  freeRoamBottom: false,
  costumeMode: 'auto'
};

const DEFAULT_AI_CONFIG = {
  provider: 'gemini',
  endpoint: '',
  model: 'gemini-2.5-flash-image',
  visionModel: '',
  apiKey: ''
};

const DEFAULT_SETTINGS = {
  x: null,
  y: null,
  scale: 1.0,
  characterId: 'whale',
  alwaysOnTop: true,
  clickThrough: false,
  dockSide: null,
  autoLaunch: false,
  autoCheckUpdate: true,
  updateMirror: '',
  features: { ...DEFAULT_FEATURES },
  aiConfig: { ...DEFAULT_AI_CONFIG },
  aiProfiles: [],
  activeImageAiId: null,
  activeChatAiId: null
};

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'tapmate-custom',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true
    }
  }
]);

let mainWindow = null;
let settingsWindow = null;
let trayManager = null;
let inputBridge = null;
let settings = {
  ...DEFAULT_SETTINGS,
  features: { ...DEFAULT_FEATURES },
  aiConfig: { ...DEFAULT_AI_CONFIG }
};
let lastIgnoreState = null;

const characterStore = new CharacterStore();
const bgModelManager = new BgModelManager();
const appUpdater = new AppUpdater({
  currentVersion: app ? app.getVersion() : require('../../package.json').version,
  isPortable: Boolean(process.env.PORTABLE_EXECUTABLE_FILE)
});

function getSettingsPath() {
  return path.join(app.getPath('userData'), 'settings.json');
}

function loadSettings() {
  try {
    const raw = fs.readFileSync(getSettingsPath(), 'utf8');
    const parsed = JSON.parse(raw);
    settings = {
      ...DEFAULT_SETTINGS,
      ...parsed,
      features: { ...DEFAULT_FEATURES, ...(parsed.features || {}) },
      aiConfig: { ...DEFAULT_AI_CONFIG, ...(parsed.aiConfig || {}) }
    };
  } catch {
    settings = {
      ...DEFAULT_SETTINGS,
      features: { ...DEFAULT_FEATURES },
      aiConfig: { ...DEFAULT_AI_CONFIG },
      aiProfiles: []
    };
  }
  migrateLegacyAiConfig(settings);
}

function saveSettings() {
  try {
    fs.mkdirSync(path.dirname(getSettingsPath()), { recursive: true });
    fs.writeFileSync(getSettingsPath(), JSON.stringify(settings, null, 2), 'utf8');
  } catch {
    // 忽略持久化偶发写入异常
  }
}

function applyAutoLaunchSetting(enabled) {
  if (isTestMode || !app.isPackaged) {
    // 打包运行或显式用户设置时均允许安全写入开机启动项（测试模式跳过）
  }
  if (isTestMode) return;
  try {
    app.setLoginItemSettings({
      openAtLogin: Boolean(enabled)
    });
  } catch {
    // 忽略沙盒/权限限制
  }
}

function getDefaultWindowPosition(width, height) {
  const workArea = screen.getPrimaryDisplay().workArea;
  return {
    x: Math.round(workArea.x + workArea.width - width - 24),
    y: Math.round(workArea.y + workArea.height - height - 16)
  };
}

function clampPositionToDisplays(x, y, width, height) {
  const displays = screen.getAllDisplays();
  const centerPoint = { x: Math.round(x + width / 2), y: Math.round(y + height / 2) };
  const targetDisplay = screen.getDisplayNearestPoint(centerPoint) || displays[0];
  const area = targetDisplay.workArea;
  const minX = area.x - Math.round(width * 0.45);
  const maxX = area.x + area.width - Math.round(width * 0.55);
  const minY = area.y - Math.round(height * 0.3);
  const maxY = area.y + area.height - Math.round(height * 0.45);
  return {
    x: Math.max(minX, Math.min(maxX, Math.round(x))),
    y: Math.max(minY, Math.min(maxY, Math.round(y)))
  };
}

function applyMouseIgnore(ignore) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const effectiveIgnore = settings.clickThrough ? true : Boolean(ignore);
  if (lastIgnoreState === effectiveIgnore) return;
  lastIgnoreState = effectiveIgnore;
  mainWindow.setIgnoreMouseEvents(effectiveIgnore, { forward: true });
}

function syncSettingsToRenderer() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.webContents.send('pet:settings', settings);
}

function syncDockStateToRenderer() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.webContents.send('pet:dock-state', { side: settings.dockSide || null });
}

function syncCustomCharactersToRenderer(activateId = null) {
  const list = characterStore.listCustomCharacters();
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('pet:custom-characters', activateId ? { characters: list, activateId } : list);
  }
  if (trayManager) {
    trayManager.refreshMenu();
  }
  return list;
}

function sendPetCommand(cmd) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('pet:command', cmd);
  }
}

function applyScaleSetting(newScale) {
  settings.scale = newScale;
  const width = Math.round(BASE_WIDTH * newScale);
  const height = Math.round(BASE_HEIGHT * newScale);
  if (mainWindow && !mainWindow.isDestroyed()) {
    const bounds = mainWindow.getBounds();
    const clamped = clampPositionToDisplays(bounds.x, bounds.y, width, height);
    settings.x = clamped.x;
    settings.y = clamped.y;
    mainWindow.setBounds({ x: clamped.x, y: clamped.y, width, height });
  }
  saveSettings();
  syncSettingsToRenderer();
  if (trayManager) trayManager.refreshMenu();
}

function applyDockSide(side, { nudgeIfUndocked = false } = {}) {
  const scale = settings.scale || 1.0;
  const width = Math.round(BASE_WIDTH * scale);
  const height = Math.round(BASE_HEIGHT * scale);
  const curX = typeof settings.x === 'number' ? settings.x : 0;
  const curY = typeof settings.y === 'number' ? settings.y : 0;
  const display = screen.getDisplayNearestPoint({
    x: Math.round(curX + width / 2),
    y: Math.round(curY + height / 2)
  }) || screen.getPrimaryDisplay();
  const area = display.workArea;

  if (side === 'left') {
    settings.dockSide = 'left';
    settings.x = area.x;
    settings.y = Math.max(area.y, Math.min(area.y + area.height - height, Math.round(curY)));
  } else if (side === 'right') {
    settings.dockSide = 'right';
    settings.x = area.x + area.width - width;
    settings.y = Math.max(area.y, Math.min(area.y + area.height - height, Math.round(curY)));
  } else {
    settings.dockSide = null;
    if (nudgeIfUndocked) {
      const clamped = clampPositionToDisplays(
        Math.round(area.x + (area.width - width) / 2),
        curY,
        width,
        height
      );
      settings.x = clamped.x;
      settings.y = clamped.y;
    } else {
      const clamped = clampPositionToDisplays(curX, curY, width, height);
      settings.x = clamped.x;
      settings.y = clamped.y;
    }
  }

  saveSettings();
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.setBounds({ x: settings.x, y: settings.y, width, height });
  }
  syncDockStateToRenderer();
  if (trayManager) trayManager.refreshMenu();
}

function getAllAvailableIds() {
  const customIds = characterStore.listCustomCharacters().map((c) => c.id);
  return ['whale', 'starlight', 'gemini', ...customIds];
}

function switchCharacter(targetId = null) {
  const allIds = getAllAvailableIds();
  let nextId;
  if (targetId && allIds.includes(targetId)) {
    nextId = targetId;
  } else {
    const idx = allIds.indexOf(settings.characterId);
    nextId = allIds[(idx + 1) % allIds.length] || 'whale';
  }
  if (nextId === settings.characterId) {
    return nextId;
  }
  settings.characterId = nextId;
  saveSettings();
  if (trayManager) trayManager.refreshMenu();
  sendPetCommand({ type: 'switch-character', targetId: nextId });
  return nextId;
}

function createWindow() {
  const scale = settings.scale || 1.0;
  const width = Math.round(BASE_WIDTH * scale);
  const height = Math.round(BASE_HEIGHT * scale);

  if (typeof settings.x !== 'number' || typeof settings.y !== 'number') {
    const pos = getDefaultWindowPosition(width, height);
    settings.x = pos.x;
    settings.y = pos.y;
  } else {
    const clamped = clampPositionToDisplays(settings.x, settings.y, width, height);
    settings.x = clamped.x;
    settings.y = clamped.y;
  }

  const extraArgv = process.argv.filter((arg) => arg.startsWith('--capture-previews'));

  mainWindow = new BrowserWindow({
    x: settings.x,
    y: settings.y,
    width,
    height,
    transparent: true,
    frame: false,
    alwaysOnTop: settings.alwaysOnTop,
    skipTaskbar: true,
    resizable: false,
    hasShadow: false,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'preload.js'),
      additionalArguments: extraArgv,
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  if (settings.alwaysOnTop) {
    mainWindow.setAlwaysOnTop(true, 'screen-saver');
  }

  mainWindow.webContents.on('console-message', (event) => {
    if (event.level >= 3) {
      console.error('[Renderer Console Error]', event.message);
    }
  });

  mainWindow.webContents.on('render-process-gone', (_e, details) => {
    console.error('[Render Process Gone]', details);
    process.exitCode = 1;
    app.quit();
  });

  mainWindow.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));

  mainWindow.webContents.on('did-finish-load', () => {
    syncCustomCharactersToRenderer();
    syncSettingsToRenderer();
    syncDockStateToRenderer();
    applyMouseIgnore(false);

    if (process.argv.includes('--smoke-test') && !process.argv.includes('--capture-previews')) {
      setTimeout(() => {
        app.quit();
      }, 1500);
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function openSettingsWindow() {
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    if (settingsWindow.isMinimized()) settingsWindow.restore();
    settingsWindow.show();
    settingsWindow.focus();
    return settingsWindow;
  }

  const iconPath = app && app.isPackaged
    ? path.join(process.resourcesPath, 'assets', 'tray-icon.png')
    : path.resolve(__dirname, '..', '..', 'assets', 'tray-icon.png');

  settingsWindow = new BrowserWindow({
    width: 960,
    height: 700,
    minWidth: 820,
    minHeight: 600,
    title: 'TapMate 设置与宠物工坊',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    autoHideMenuBar: true,
    backgroundColor: '#F5F7FC',
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'settings-preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  settingsWindow.setMenuBarVisibility(false);
  settingsWindow.loadFile(path.join(__dirname, '..', 'settings', 'settings.html'));
  settingsWindow.on('closed', () => {
    settingsWindow = null;
  });
  return settingsWindow;
}

function setupTray() {
  trayManager = createTrayManager(() => settings, {
    getCustomCharacters: () => characterStore.listCustomCharacters(),
    switchCharacter,
    openSettings: openSettingsWindow,
    triggerCommand: sendPetCommand,
    setScale: applyScaleSetting,
    setClickThrough: (enabled) => {
      settings.clickThrough = Boolean(enabled);
      saveSettings();
      lastIgnoreState = null;
      applyMouseIgnore(settings.clickThrough);
      syncSettingsToRenderer();
      trayManager.refreshMenu();
    },
    setAlwaysOnTop: (enabled) => {
      settings.alwaysOnTop = Boolean(enabled);
      saveSettings();
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.setAlwaysOnTop(settings.alwaysOnTop, settings.alwaysOnTop ? 'screen-saver' : 'normal');
      }
      trayManager.refreshMenu();
    },
    triggerIdleAction: (action) => {
      sendPetCommand({ type: 'idle-action', action });
    },
    triggerPat: () => {
      sendPetCommand({ type: 'pat' });
    },
    setCostumeMode: (costumeId) => {
      const valid = ['auto', 'none', 'headphones', 'sunglasses', 'crown', 'beret', 'nightcap'];
      const next = valid.includes(costumeId) ? costumeId : 'auto';
      settings.features = {
        ...DEFAULT_FEATURES,
        ...(settings.features || {}),
        costumeMode: next
      };
      saveSettings();
      sendPetCommand({ type: 'costume', costumeId: next });
      syncSettingsToRenderer();
      if (trayManager) trayManager.refreshMenu();
    },
    setDockSide: (side) => {
      applyDockSide(side, { nudgeIfUndocked: side === null });
    },
    resetPosition: () => {
      const scale = settings.scale || 1.0;
      const width = Math.round(BASE_WIDTH * scale);
      const height = Math.round(BASE_HEIGHT * scale);
      const pos = getDefaultWindowPosition(width, height);
      settings.x = pos.x;
      settings.y = pos.y;
      settings.dockSide = null;
      saveSettings();
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.setBounds({ x: pos.x, y: pos.y, width, height });
      }
      syncDockStateToRenderer();
      if (trayManager) trayManager.refreshMenu();
    },
    checkForUpdates: () => {
      const win = openSettingsWindow();
      if (win.webContents.isLoading()) {
        win.webContents.once('did-finish-load', () => {
          if (!win.isDestroyed()) win.webContents.send('settings:focus-update');
        });
      } else {
        win.webContents.send('settings:focus-update');
      }
    },
    quit: () => app.quit()
  });
}

function registerCustomProtocol() {
  protocol.handle('tapmate-custom', async (request) => {
    try {
      if (request.method === 'OPTIONS') {
        return new Response(null, {
          status: 204,
          headers: {
            'access-control-allow-origin': '*',
            'access-control-allow-methods': 'GET, HEAD, OPTIONS',
            'cross-origin-resource-policy': 'cross-origin'
          }
        });
      }
      const parsed = new URL(request.url);
      const charId = decodeURIComponent(parsed.hostname || '');
      const relFile = decodeURIComponent(parsed.pathname || '').replace(/^\/+/, '');
      const filePath = characterStore.resolveCustomAssetPath(charId, relFile);
      if (!filePath || !fs.existsSync(filePath)) {
        return new Response('Not Found', {
          status: 404,
          headers: { 'access-control-allow-origin': '*' }
        });
      }
      const data = await fs.promises.readFile(filePath);
      return new Response(data, {
        status: 200,
        headers: {
          'content-type': 'image/png',
          'cache-control': 'no-cache',
          'access-control-allow-origin': '*',
          'cross-origin-resource-policy': 'cross-origin'
        }
      });
    } catch {
      return new Response('Bad Request', {
        status: 400,
        headers: { 'access-control-allow-origin': '*' }
      });
    }
  });
}

function registerIpc() {
  ipcMain.handle('pet:get-initial-settings', () => settings);
  ipcMain.handle('pet:get-custom-characters', () => characterStore.listCustomCharacters());

  ipcMain.on('window:set-ignore-mouse', (_event, ignore) => {
    applyMouseIgnore(ignore);
  });

  ipcMain.on('window:drag-move', (_event, pos) => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    const scale = settings.scale || 1.0;
    const width = Math.round(BASE_WIDTH * scale);
    const height = Math.round(BASE_HEIGHT * scale);
    const nextX = Math.round(pos.x);
    const nextY = Math.round(pos.y);
    mainWindow.setBounds({ x: nextX, y: nextY, width, height });
    settings.x = nextX;
    settings.y = nextY;
  });

  ipcMain.on('window:drag-end', () => {
    if (!mainWindow || mainWindow.isDestroyed()) {
      saveSettings();
      return;
    }
    const bounds = mainWindow.getBounds();
    const display = screen.getDisplayNearestPoint({
      x: Math.round(bounds.x + bounds.width / 2),
      y: Math.round(bounds.y + bounds.height / 2)
    }) || screen.getPrimaryDisplay();
    const area = display.workArea;
    const dockThreshold = 28;
    if (bounds.x <= area.x + dockThreshold) {
      applyDockSide('left');
    } else if (bounds.x + bounds.width >= area.x + area.width - dockThreshold) {
      applyDockSide('right');
    } else {
      applyDockSide(null);
    }
  });

  ipcMain.on('window:roam-step', (_event, payload = {}) => {
    if (!mainWindow || mainWindow.isDestroyed() || !settings.features?.freeRoamBottom) return;
    if (settings.dockSide) return;
    const dx = Number(payload.dx) || 0;
    if (Math.abs(dx) < 0.01) return;
    const bounds = mainWindow.getBounds();
    const display = screen.getDisplayNearestPoint({
      x: Math.round(bounds.x + bounds.width / 2),
      y: Math.round(bounds.y + bounds.height / 2)
    }) || screen.getPrimaryDisplay();
    const area = display.workArea;
    const targetY = area.y + area.height - bounds.height + 8;
    const minX = area.x + 8;
    const maxX = Math.max(minX, area.x + area.width - bounds.width - 8);
    let nextX = Math.round(bounds.x + dx);
    let hitEdge = null;
    if (nextX <= minX) {
      nextX = minX;
      hitEdge = 'left';
    } else if (nextX >= maxX) {
      nextX = maxX;
      hitEdge = 'right';
    }
    if (nextX !== bounds.x || Math.abs(bounds.y - targetY) > 2) {
      mainWindow.setBounds({ x: nextX, y: Math.round(targetY), width: bounds.width, height: bounds.height });
      settings.x = nextX;
      settings.y = Math.round(targetY);
    }
    if (hitEdge && mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('pet:command', { type: 'roam-edge', side: hitEdge });
    }
  });

  ipcMain.on('window:show-context-menu', () => {
    if (trayManager && mainWindow && !mainWindow.isDestroyed()) {
      trayManager.popupAtWindow(mainWindow);
    }
  });

  ipcMain.on('pet:request-switch-character', () => {
    switchCharacter();
  });

  // 设置与宠物工坊 IPC
  ipcMain.handle('settings:get-state', () => ({
    settings,
    customCharacters: characterStore.listCustomCharacters(),
    appVersion: app.getVersion(),
    isPortable: Boolean(process.env.PORTABLE_EXECUTABLE_FILE)
  }));

  ipcMain.handle('settings:save', (_event, patch = {}) => {
    if (typeof patch.scale === 'number' && Math.abs(patch.scale - settings.scale) > 0.001) {
      applyScaleSetting(patch.scale);
    }
    if (typeof patch.alwaysOnTop === 'boolean') {
      settings.alwaysOnTop = patch.alwaysOnTop;
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.setAlwaysOnTop(settings.alwaysOnTop, settings.alwaysOnTop ? 'screen-saver' : 'normal');
      }
    }
    if (typeof patch.clickThrough === 'boolean') {
      settings.clickThrough = patch.clickThrough;
      lastIgnoreState = null;
      applyMouseIgnore(settings.clickThrough);
    }
    if (typeof patch.autoLaunch === 'boolean') {
      settings.autoLaunch = patch.autoLaunch;
      applyAutoLaunchSetting(settings.autoLaunch);
    }
    if (typeof patch.autoCheckUpdate === 'boolean') {
      settings.autoCheckUpdate = patch.autoCheckUpdate;
    }
    if (typeof patch.updateMirror === 'string') {
      settings.updateMirror = patch.updateMirror.trim();
    }
    if (patch.features && typeof patch.features === 'object') {
      settings.features = { ...settings.features, ...patch.features };
      sendPetCommand({ type: 'update-features', features: settings.features });
    }
    if (patch.aiConfig && typeof patch.aiConfig === 'object') {
      settings.aiConfig = { ...settings.aiConfig, ...patch.aiConfig };
    }
    saveSettings();
    syncSettingsToRenderer();
    if (trayManager) trayManager.refreshMenu();
    return {
      settings,
      customCharacters: characterStore.listCustomCharacters(),
      appVersion: app.getVersion(),
      isPortable: Boolean(process.env.PORTABLE_EXECUTABLE_FILE)
    };
  });

  ipcMain.handle('settings:select-image', async () => {
    const parent = settingsWindow && !settingsWindow.isDestroyed() ? settingsWindow : mainWindow;
    const result = await dialog.showOpenDialog(parent, {
      title: '选择宠物角色参考图',
      properties: ['openFile'],
      filters: [{ name: '图片文件', extensions: ['png', 'jpg', 'jpeg', 'webp'] }]
    });
    if (result.canceled || !result.filePaths.length) {
      return null;
    }
    const filePath = result.filePaths[0];
    const ext = path.extname(filePath).toLowerCase().replace('.', '');
    const mime = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : ext === 'webp' ? 'image/webp' : 'image/png';
    const b64 = fs.readFileSync(filePath).toString('base64');
    return {
      fileName: path.basename(filePath),
      dataUrl: `data:${mime};base64,${b64}`
    };
  });

  ipcMain.handle('settings:save-custom-char', (_event, payload) => {
    const saved = characterStore.saveCustomCharacter(payload);
    const shouldActivate = Boolean(payload?.activateImmediately);
    if (shouldActivate) {
      settings.characterId = saved.id;
      saveSettings();
    }
    const list = syncCustomCharactersToRenderer(shouldActivate ? saved.id : null);
    return { saved, customCharacters: list, settings };
  });

  ipcMain.handle('settings:delete-custom-char', (_event, id) => {
    const removed = characterStore.deleteCustomCharacter(id);
    if (removed && settings.characterId === id) {
      switchCharacter('whale');
    }
    const list = syncCustomCharactersToRenderer();
    return { removed, customCharacters: list, settings };
  });

  ipcMain.handle('settings:ai-generate', async (event, payload = {}) => {
    const baseCfg = resolveActiveAiConfig(settings, 'image');
    const aiCfg = { ...baseCfg, ...(payload.aiConfig || {}) };
    return generateCustomPetAssets({
      referenceImageDataUrl: payload.referenceImageDataUrl,
      slotKeys: payload.slotKeys || null,
      aiConfig: aiCfg,
      onProgress: (info) => {
        if (!event.sender.isDestroyed()) {
          event.sender.send('settings:ai-progress', info);
        }
      }
    });
  });

  ipcMain.handle('settings:ai-generate-slot', async (_event, payload = {}) => {
    const baseCfg = resolveActiveAiConfig(settings, 'image');
    const aiCfg = { ...baseCfg, ...(payload.aiConfig || {}) };
    return generateSingleSlotAsset({
      slotKey: payload.slotKey,
      referenceImageDataUrl: payload.referenceImageDataUrl,
      extraReferenceDataUrl: payload.extraReferenceDataUrl || null,
      customNote: payload.customNote || '',
      aiConfig: aiCfg
    });
  });

  // v3.1 多 AI 配置中心 & 双 AI 自主校验生图 IPC
  ipcMain.handle('ai:upsert-profile', (_event, profileInput = {}) => {
    const res = upsertAiProfile(settings, profileInput);
    settings = res.settings;
    saveSettings();
    return { profile: res.profile, settings };
  });

  ipcMain.handle('ai:delete-profile', (_event, profileId) => {
    const res = deleteAiProfile(settings, profileId);
    settings = res.settings;
    saveSettings();
    return { removed: res.removed, settings };
  });

  ipcMain.handle('ai:set-active-profile', (_event, payload = {}) => {
    settings = setActiveAiProfile(settings, payload);
    saveSettings();
    return { settings };
  });

  ipcMain.handle('ai:test-profile', async (_event, profile = {}) => {
    return testAiProfileConnection(profile);
  });

  ipcMain.handle('ai:validate-reference', async (_event, payload = {}) => {
    const chatCfg = payload.chatAiConfig || resolveActiveAiConfig(settings, 'chat');
    return validateReferenceImageWithVision({
      imageDataUrl: payload.imageDataUrl,
      chatAiConfig: chatCfg
    });
  });

  ipcMain.handle('ai:auto-build-pet', async (event, payload = {}) => {
    const imageAiConfig = payload.imageAiConfig || resolveActiveAiConfig(settings, 'image');
    const chatAiConfig = payload.chatAiConfig || resolveActiveAiConfig(settings, 'chat');
    return runAgenticPetPipeline({
      referenceImageDataUrl: payload.referenceImageDataUrl,
      slotKeys: payload.slotKeys || null,
      includeExtended: Boolean(payload.includeExtended),
      maxRetries: typeof payload.maxRetries === 'number' ? payload.maxRetries : 2,
      imageAiConfig,
      chatAiConfig,
      onProgress: (info) => {
        if (!event.sender.isDestroyed()) {
          event.sender.send('ai:auto-build-progress', info);
        }
      }
    });
  });

  ipcMain.handle('ai:get-sprite-prompts', () => ({
    genCore: SPRITE_SHEET_PROMPTS.core,
    genExtra: SPRITE_SHEET_PROMPTS.extra,
    reviewCore: SPRITE_SHEET_REVIEW_PROMPTS.core,
    reviewExtra: SPRITE_SHEET_REVIEW_PROMPTS.extra,
    anchoredIdle: ANCHORED_FRAME_PROMPTS.frameIdle,
    anchoredAction: 'Lock 100% of head, hair, face, outfit, desk, mouse & keyboard to Reference Image 1 (frameIdle) and ONLY move the target hand.',
    anchoredReviewIdle: ANCHORED_FRAME_REVIEW_PROMPTS.idle,
    anchoredReviewAction: ANCHORED_FRAME_REVIEW_PROMPTS.action
  }));

  ipcMain.handle('ai:generate-anchored-frames', async (event, payload = {}) => {
    const imageAiConfig = payload.imageAiConfig || resolveActiveAiConfig(settings, 'image');
    const chatAiConfig = payload.chatAiConfig || resolveActiveAiConfig(settings, 'chat');
    return generateAnchoredFrameSetWithReview({
      setType: payload.setType === 'extra' ? 'extra' : 'core',
      referenceImageDataUrl: payload.referenceImageDataUrl,
      baseIdleDataUrl: payload.baseIdleDataUrl || null,
      characterSummary: payload.characterSummary || '',
      customIdlePrompt: payload.customIdlePrompt || '',
      customActionPrompt: payload.customActionPrompt || '',
      customReviewPrompt: payload.customReviewPrompt || '',
      imageAiConfig,
      chatAiConfig,
      maxRetries: typeof payload.maxRetries === 'number' ? payload.maxRetries : 2,
      onProgress: (info) => {
        if (!event.sender.isDestroyed()) {
          event.sender.send('ai:anchored-frames-progress', info);
        }
      }
    });
  });

  ipcMain.handle('ai:analyze-character-style', async (_event, payload = {}) => {
    const chatAiConfig = payload.chatAiConfig || resolveActiveAiConfig(settings, 'chat');
    return analyzeCharacterStyleWithVision({
      imageDataUrl: payload.imageDataUrl,
      chatAiConfig
    });
  });

  ipcMain.handle('ai:get-video-prompts', () => ({ ...DEFAULT_VIDEO_PROMPTS }));

  ipcMain.handle('ai:validate-green-base', async (_event, payload = {}) => {
    const chatAiConfig = payload.chatAiConfig || resolveActiveAiConfig(settings, 'chat');
    return validateGreenScreenBaseWithVision({
      imageDataUrl: payload.imageDataUrl,
      customReviewPrompt: payload.customReviewPrompt || '',
      chatAiConfig
    });
  });

  ipcMain.handle('ai:generate-green-base', async (event, payload = {}) => {
    const imageAiConfig = payload.imageAiConfig || resolveActiveAiConfig(settings, 'image');
    const chatAiConfig = payload.chatAiConfig || resolveActiveAiConfig(settings, 'chat');
    const hasReviewer = Boolean(chatAiConfig && String(chatAiConfig.apiKey || '').trim());
    const maxRetries = typeof payload.maxRetries === 'number' ? payload.maxRetries : 1;
    const totalRounds = hasReviewer ? Math.max(1, 1 + Math.min(2, maxRetries)) : 1;

    const sendProgress = (info) => {
      if (!event.sender.isDestroyed()) {
        event.sender.send('ai:video-clip-progress', info);
      }
    };

    let feedbackNote = '';
    let best = null;
    for (let round = 1; round <= totalRounds; round++) {
      sendProgress({
        phase: 'generating-base',
        round,
        totalRounds,
        message: round === 1
          ? '🎨 正在用生图 AI 绘制纯绿幕带桌首帧基准图...'
          : `♻️ 首帧质检未通过，正在带反馈重绘（第 ${round}/${totalRounds} 轮）...`
      });

      const gen = await generateAnchoredFrameRaw({
        frameKey: 'frameIdle',
        referenceImageDataUrl: payload.referenceImageDataUrl,
        characterSummary: payload.characterSummary || '',
        customPrompt: (payload.customBasePrompt || '').trim() || DEFAULT_VIDEO_PROMPTS.baseImage,
        customNote: feedbackNote ? `CRITICAL FIX: ${feedbackNote}` : '',
        aiConfig: imageAiConfig
      });

      if (!hasReviewer) {
        return {
          dataUrl: gen.dataUrl,
          validation: { usable: true, score: null, issues: [], suggestions: [], reviewSkipped: true }
        };
      }

      sendProgress({
        phase: 'reviewing-base',
        round,
        totalRounds,
        message: '🧠 会话 AI 正在核检绿幕首帧（检查 #00FF00、桌与左鼠右键盘贴合度）...'
      });

      let validation;
      try {
        validation = await validateGreenScreenBaseWithVision({
          imageDataUrl: gen.dataUrl,
          customReviewPrompt: (payload.customReviewPrompt || '').trim() || DEFAULT_VIDEO_PROMPTS.baseReview,
          chatAiConfig
        });
      } catch (err) {
        validation = { usable: true, score: 80, issues: [], suggestions: [`语义校验跳过: ${err.message || err}`] };
      }

      const cand = { dataUrl: gen.dataUrl, validation };
      if (!best || (validation.score || 0) > (best.validation?.score || 0)) {
        best = cand;
      }
      if (validation.usable) {
        return best;
      }
      feedbackNote = [...(validation.issues || []), ...(validation.suggestions || [])].join('; ')
        || 'Ensure pure solid #00FF00 background, curved desk, left mouse, right keyboard, and hands resting directly ON peripherals.';
    }

    return best;
  });

  ipcMain.handle('ai:generate-video-clip', async (event, payload = {}) => {
    const videoAiConfig = payload.videoAiConfig || resolveActiveAiConfig(settings, 'video');
    return generateActionVideoClip({
      clipKey: payload.clipKey || 'idle',
      firstFrameDataUrl: payload.firstFrameDataUrl,
      customPrompt: payload.customPrompt || '',
      videoAiConfig,
      onProgress: (info) => {
        if (!event.sender.isDestroyed()) {
          event.sender.send('ai:video-clip-progress', info);
        }
      }
    });
  });

  ipcMain.handle('ai:generate-sprite-sheet', async (event, payload = {}) => {
    const imageAiConfig = payload.imageAiConfig || resolveActiveAiConfig(settings, 'image');
    const chatAiConfig = payload.chatAiConfig || resolveActiveAiConfig(settings, 'chat');
    return generateSpriteSheetWithReview({
      sheetType: payload.sheetType === 'extra' ? 'extra' : 'core',
      referenceImageDataUrl: payload.referenceImageDataUrl,
      characterSummary: payload.characterSummary || '',
      customPrompt: payload.customPrompt || '',
      customReviewPrompt: payload.customReviewPrompt || '',
      customNote: payload.customNote || '',
      imageAiConfig,
      chatAiConfig,
      maxRetries: typeof payload.maxRetries === 'number' ? payload.maxRetries : 2,
      onProgress: (info) => {
        if (!event.sender.isDestroyed()) {
          event.sender.send('ai:sheet-progress', info);
        }
      }
    });
  });

  ipcMain.handle('ai:generate-slot-reviewed', async (event, payload = {}) => {
    const imageAiConfig = payload.imageAiConfig || resolveActiveAiConfig(settings, 'image');
    const chatAiConfig = payload.chatAiConfig || resolveActiveAiConfig(settings, 'chat');
    return generateSlotWithQualityLoop({
      slotKey: payload.slotKey,
      referenceImageDataUrl: payload.referenceImageDataUrl,
      extraReferenceDataUrl: payload.extraReferenceDataUrl || null,
      characterSummary: payload.characterSummary || '',
      customNote: payload.customNote || '',
      imageAiConfig,
      chatAiConfig,
      maxRetries: typeof payload.maxRetries === 'number' ? payload.maxRetries : 2,
      onProgress: (info) => {
        if (!event.sender.isDestroyed()) {
          event.sender.send('ai:auto-build-progress', info);
        }
      }
    });
  });

  // v3.0 单图骨骼识别与本地轻量抠图模型 IPC
  ipcMain.handle('rig:detect-skeleton', async (_event, payload = {}) => {
    const chatCfg = resolveActiveAiConfig(settings, 'chat');
    const aiCfg = { ...chatCfg, ...(payload.aiConfig || {}) };
    return detectSkeletonWithVision({
      imageDataUrl: payload.imageDataUrl,
      aiConfig: aiCfg
    });
  });

  ipcMain.handle('rig:bg-model-status', (_event, modelId = null) => {
    return bgModelManager.getModelStatus(modelId);
  });

  ipcMain.handle('rig:bg-model-download', async (event, payload = {}) => {
    const mirror = typeof payload.mirrorPrefix === 'string' ? payload.mirrorPrefix : settings.updateMirror;
    return bgModelManager.downloadModel({
      modelId: payload.modelId || 'u2netp',
      mirrorPrefix: mirror,
      onProgress: (info) => {
        if (!event.sender.isDestroyed()) {
          event.sender.send('rig:bg-model-progress', info);
        }
      }
    });
  });

  ipcMain.handle('rig:bg-model-delete', (_event, modelId = 'u2netp') => {
    bgModelManager.deleteModel(modelId);
    return bgModelManager.getModelStatus();
  });

  ipcMain.handle('rig:read-bg-model', (_event, modelId = 'u2netp') => {
    const buf = bgModelManager.readModelBytes(modelId);
    return new Uint8Array(buf);
  });

  ipcMain.handle('rig:load-character-assets', (_event, id) => {
    return characterStore.readCharacterAssetDataUrls(id);
  });

  // 内置 GitHub Releases 更新器 IPC
  ipcMain.handle('updater:check', async (_event, payload = {}) => {
    const mirror = typeof payload.mirrorPrefix === 'string' ? payload.mirrorPrefix : settings.updateMirror;
    return appUpdater.checkForUpdates({ mirrorPrefix: mirror });
  });

  ipcMain.handle('updater:download', async (event, payload = {}) => {
    const mirror = typeof payload.mirrorPrefix === 'string' ? payload.mirrorPrefix : settings.updateMirror;
    const destDir = path.join(app.getPath('userData'), 'updates');
    return appUpdater.downloadUpdate({
      asset: payload.asset,
      mirrorPrefix: mirror,
      destDir,
      onProgress: (info) => {
        if (!event.sender.isDestroyed()) {
          event.sender.send('updater:progress', info);
        }
      }
    });
  });

  ipcMain.handle('updater:install', async (_event, payload = {}) => {
    return appUpdater.installUpdate({
      filePath: payload.filePath,
      isPortable: Boolean(process.env.PORTABLE_EXECUTABLE_FILE),
      onBeforeQuit: () => {
        setTimeout(() => app.quit(), 250);
      }
    });
  });

  ipcMain.handle('updater:open-release', async (_event, url) => {
    const safeUrl = String(url || '').trim();
    if (!safeUrl.startsWith('https://github.com/')) {
      throw new Error('仅允许打开 GitHub 官方 Release 页面');
    }
    await shell.openExternal(safeUrl);
    return true;
  });

  ipcMain.on('settings:preview-action', (_event, action) => {
    if (typeof action === 'string' && action.startsWith('free:')) {
      sendPetCommand({ type: 'free-action', action: action.slice(5) });
    } else if (typeof action === 'string' && action.startsWith('costume:')) {
      sendPetCommand({ type: 'costume', costumeId: action.slice(8) });
    } else if (action === 'pat') sendPetCommand({ type: 'pat' });
    else if (action === 'poke') sendPetCommand({ type: 'poke' });
    else if (action === 'feed') sendPetCommand({ type: 'feed' });
    else if (action === 'remind') sendPetCommand({ type: 'remind' });
    else if (action === 'visitor') sendPetCommand({ type: 'visitor' });
    else if (action === 'STRETCH' || action === 'YAWN' || action === 'DAZE' || action === 'DOZE') {
      sendPetCommand({ type: 'idle-action', action });
    }
  });

  ipcMain.on('settings:switch-character', (_event, targetId) => {
    switchCharacter(targetId);
  });

  ipcMain.handle('pet:save-preview', (_event, { name, dataUrl }) => {
    const outArg = process.argv.find((a) => a.startsWith('--preview-dir='));
    const outDir = outArg
      ? outArg.slice('--preview-dir='.length)
      : path.resolve(__dirname, '..', '..', 'scratch');
    fs.mkdirSync(outDir, { recursive: true });
    const base64 = dataUrl.replace(/^data:image\/png;base64,/, '');
    const filePath = path.join(outDir, `${name}.png`);
    fs.writeFileSync(filePath, Buffer.from(base64, 'base64'));
    return filePath;
  });

  ipcMain.on('pet:finish-preview', () => {
    app.quit();
  });
}

const isTestMode = process.argv.includes('--capture-previews') || process.argv.includes('--smoke-test');
if (isTestMode) {
  app.setPath('userData', path.join(require('os').tmpdir(), 'tapmate-test-profile'));
}

const gotSingleInstanceLock = isTestMode ? true : app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.show();
    }
  });

  app.whenReady().then(() => {
    loadSettings();
    registerCustomProtocol();
    registerIpc();
    createWindow();
    setupTray();

    inputBridge = new InputBridge({
      onEvent: (evt) => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('pet:input', evt);
        }
      },
      onError: (err) => {
        console.error('[InputBridge]', err.message);
      }
    });
    inputBridge.start();

    if (!isTestMode && settings.autoCheckUpdate !== false) {
      setTimeout(async () => {
        try {
          const res = await appUpdater.checkForUpdates({ mirrorPrefix: settings.updateMirror });
          if (res.hasUpdate && mainWindow && !mainWindow.isDestroyed()) {
            const choice = await dialog.showMessageBox(mainWindow, {
              type: 'info',
              buttons: ['前往更新面板', '暂不更新'],
              defaultId: 0,
              cancelId: 1,
              title: 'TapMate 发现新版本',
              message: `发现新版本 v${res.latestVersion}（当前 v${res.currentVersion}）`,
              detail: res.releaseNotes ? res.releaseNotes.slice(0, 300) : '建议前往更新面板下载最新版本。'
            });
            if (choice.response === 0) {
              const win = openSettingsWindow();
              if (win.webContents.isLoading()) {
                win.webContents.once('did-finish-load', () => {
                  if (!win.isDestroyed()) win.webContents.send('settings:focus-update');
                });
              } else {
                win.webContents.send('settings:focus-update');
              }
            }
          }
        } catch {
          // 启动静默检查忽略离线/网络波动
        }
      }, 6000);
    }
  });
}

app.on('before-quit', () => {
  if (inputBridge) inputBridge.stop();
  if (trayManager) trayManager.destroy();
});

app.on('window-all-closed', () => {
  app.quit();
});
