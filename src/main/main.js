const { app, BrowserWindow, ipcMain, screen } = require('electron');
const path = require('path');
const fs = require('fs');
const { InputBridge } = require('./input-bridge');
const { createTrayManager } = require('./tray');

const BASE_WIDTH = 420;
const BASE_HEIGHT = 380;

const DEFAULT_SETTINGS = {
  x: null,
  y: null,
  scale: 1.0,
  characterId: 'whale',
  alwaysOnTop: true,
  clickThrough: false,
  dockSide: null
};

let mainWindow = null;
let trayManager = null;
let inputBridge = null;
let settings = { ...DEFAULT_SETTINGS };
let lastIgnoreState = null;

function getSettingsPath() {
  return path.join(app.getPath('userData'), 'settings.json');
}

function loadSettings() {
  try {
    const raw = fs.readFileSync(getSettingsPath(), 'utf8');
    const parsed = JSON.parse(raw);
    settings = { ...DEFAULT_SETTINGS, ...parsed };
  } catch {
    settings = { ...DEFAULT_SETTINGS };
  }
}

function saveSettings() {
  try {
    fs.mkdirSync(path.dirname(getSettingsPath()), { recursive: true });
    fs.writeFileSync(getSettingsPath(), JSON.stringify(settings, null, 2), 'utf8');
  } catch {
    // 忽略持久化偶发写入异常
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

  if (side === 'left' || side === 'right') {
    const snapX = side === 'left' ? area.x : area.x + area.width - width;
    const minY = area.y - Math.round(height * 0.12);
    const maxY = area.y + area.height - Math.round(height * 0.72);
    const snapY = Math.max(minY, Math.min(maxY, Math.round(curY)));
    settings.dockSide = side;
    settings.x = snapX;
    settings.y = snapY;
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.setBounds({ x: snapX, y: snapY, width, height });
    }
  } else {
    settings.dockSide = null;
    if (nudgeIfUndocked) {
      const safeX = Math.max(area.x + 24, Math.min(area.x + area.width - width - 24, Math.round(curX)));
      const safeY = Math.max(area.y + 16, Math.min(area.y + area.height - height - 16, Math.round(curY)));
      settings.x = safeX;
      settings.y = safeY;
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.setBounds({ x: safeX, y: safeY, width, height });
      }
    }
  }

  saveSettings();
  syncDockStateToRenderer();
  if (trayManager) trayManager.refreshMenu();
}

function createWindow() {
  const scale = settings.scale || 1.0;
  const width = Math.round(BASE_WIDTH * scale);
  const height = Math.round(BASE_HEIGHT * scale);

  let pos;
  if (typeof settings.x === 'number' && typeof settings.y === 'number') {
    pos = clampPositionToDisplays(settings.x, settings.y, width, height);
  } else {
    pos = getDefaultWindowPosition(width, height);
    settings.x = pos.x;
    settings.y = pos.y;
    saveSettings();
  }

  const extraArgv = process.argv.includes('--capture-previews') ? ['--capture-previews'] : [];

  mainWindow = new BrowserWindow({
    x: pos.x,
    y: pos.y,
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

function switchCharacter() {
  const nextId = settings.characterId === 'whale' ? 'starlight' : 'whale';
  settings.characterId = nextId;
  saveSettings();
  if (trayManager) trayManager.refreshMenu();
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('pet:command', { type: 'switch-character', targetId: nextId });
  }
}

function setupTray() {
  trayManager = createTrayManager(() => settings, {
    switchCharacter,
    setScale: (newScale) => {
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
      trayManager.refreshMenu();
    },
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
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('pet:command', { type: 'idle-action', action });
      }
    },
    triggerPat: () => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('pet:command', { type: 'pat' });
      }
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
    quit: () => app.quit()
  });
}

function registerIpc() {
  ipcMain.handle('pet:get-initial-settings', () => settings);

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
    // 使用 setBounds 显式锁定 width/height，避免多屏/高分屏 DPI 缩放漂移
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

  ipcMain.on('window:show-context-menu', () => {
    if (trayManager && mainWindow && !mainWindow.isDestroyed()) {
      trayManager.popupAtWindow(mainWindow);
    }
  });

  ipcMain.on('pet:request-switch-character', () => {
    switchCharacter();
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
  });
}

app.on('before-quit', () => {
  if (inputBridge) inputBridge.stop();
  if (trayManager) trayManager.destroy();
});

app.on('window-all-closed', () => {
  app.quit();
});
