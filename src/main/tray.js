const { app, Tray, Menu, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');

const BUILTIN_CHARACTERS = [
  { id: 'whale', name: '鲸鱼娘' },
  { id: 'starlight', name: '星光娘' },
  { id: 'gemini', name: 'Gemini 娘' }
];

const SCALE_OPTIONS = [
  { value: 0.75, label: '75% (迷你)' },
  { value: 1.0, label: '100% (标准)' },
  { value: 1.25, label: '125% (较大)' },
  { value: 1.5, label: '150% (超大)' }
];

function buildContextMenuTemplate(getSettings, actions) {
  const settings = getSettings();
  const customChars = typeof actions.getCustomCharacters === 'function' ? actions.getCustomCharacters() : [];
  const allChars = [
    ...BUILTIN_CHARACTERS,
    ...customChars.map((c) => ({ id: c.id, name: c.name || c.id }))
  ];
  const activeChar = allChars.find((c) => c.id === settings.characterId) || BUILTIN_CHARACTERS[0];

  return [
    {
      label: `当前值班：${activeChar.name}`,
      enabled: false
    },
    {
      label: '换班！（下一位宠物）',
      click: () => actions.switchCharacter()
    },
    {
      label: '选择值班宠物',
      submenu: allChars.map((c) => ({
        label: c.name,
        type: 'radio',
        checked: settings.characterId === c.id,
        click: () => actions.switchCharacter(c.id)
      }))
    },
    {
      label: '⚙️ 设置与宠物工坊...',
      click: () => actions.openSettings()
    },
    { type: 'separator' },
    {
      label: '🐟 投喂小零食',
      click: () => actions.triggerCommand({ type: 'feed' })
    },
    {
      label: '✨ 互动动作预览',
      submenu: [
        { label: '摸摸头', click: () => actions.triggerPat() },
        { label: '戳戳脸蛋', click: () => actions.triggerCommand({ type: 'poke' }) },
        { label: '喝水休息提醒', click: () => actions.triggerCommand({ type: 'remind' }) },
        { label: '搭档串门探头', click: () => actions.triggerCommand({ type: 'visitor' }) },
        { type: 'separator' },
        { label: '左侧边缘挂壁探头', click: () => actions.setDockSide('left') },
        { label: '右侧边缘挂壁探头', click: () => actions.setDockSide('right') },
        { label: '解除挂壁回桌面', enabled: Boolean(settings.dockSide), click: () => actions.setDockSide(null) }
      ]
    },
    {
      label: '闲置表演预览',
      submenu: [
        { label: '打哈欠', click: () => actions.triggerIdleAction('YAWN') },
        { label: '伸懒腰', click: () => actions.triggerIdleAction('STRETCH') },
        { label: '发呆', click: () => actions.triggerIdleAction('DAZE') },
        { label: '小憩打盹', click: () => actions.triggerIdleAction('DOZE') },
        { type: 'separator' },
        { label: '🧋 全身喝奶茶', click: () => actions.triggerCommand({ type: 'free-action', action: 'SIP_TEA' }) },
        { label: '🫧 全身吹泡泡', click: () => actions.triggerCommand({ type: 'free-action', action: 'PLAY_BUBBLE' }) },
        { label: '👀 东张西望', click: () => actions.triggerCommand({ type: 'free-action', action: 'LOOK_AROUND' }) },
        { label: '🐾 全身小踱步', click: () => actions.triggerCommand({ type: 'free-action', action: 'STROLL' }) },
        { label: '🙆 全身伸懒腰', click: () => actions.triggerCommand({ type: 'free-action', action: 'STRETCH' }) },
        { label: '✨ 魔法变装秀', click: () => actions.triggerCommand({ type: 'free-action', action: 'DRESS_UP' }) }
      ]
    },
    {
      label: '🎀 魔法变装',
      submenu: [
        { label: '自动随机变装', type: 'radio', checked: (settings.features?.costumeMode || 'auto') === 'auto', click: () => (actions.setCostumeMode ? actions.setCostumeMode('auto') : actions.triggerCommand({ type: 'costume', costumeId: 'auto' })) },
        { label: '原版女仆', type: 'radio', checked: settings.features?.costumeMode === 'none', click: () => (actions.setCostumeMode ? actions.setCostumeMode('none') : actions.triggerCommand({ type: 'costume', costumeId: 'none' })) },
        { type: 'separator' },
        { label: '🎧 3D 音乐耳机', type: 'radio', checked: settings.features?.costumeMode === 'headphones', click: () => (actions.setCostumeMode ? actions.setCostumeMode('headphones') : actions.triggerCommand({ type: 'costume', costumeId: 'headphones' })) },
        { label: '🕶️ 酷炫墨镜', type: 'radio', checked: settings.features?.costumeMode === 'sunglasses', click: () => (actions.setCostumeMode ? actions.setCostumeMode('sunglasses') : actions.triggerCommand({ type: 'costume', costumeId: 'sunglasses' })) },
        { label: '👑 星光小皇冠', type: 'radio', checked: settings.features?.costumeMode === 'crown', click: () => (actions.setCostumeMode ? actions.setCostumeMode('crown') : actions.triggerCommand({ type: 'costume', costumeId: 'crown' })) },
        { label: '🎀 海军贝雷帽', type: 'radio', checked: settings.features?.costumeMode === 'beret', click: () => (actions.setCostumeMode ? actions.setCostumeMode('beret') : actions.triggerCommand({ type: 'costume', costumeId: 'beret' })) },
        { label: '🧢 星月睡帽', type: 'radio', checked: settings.features?.costumeMode === 'nightcap', click: () => (actions.setCostumeMode ? actions.setCostumeMode('nightcap') : actions.triggerCommand({ type: 'costume', costumeId: 'nightcap' })) }
      ]
    },
    { type: 'separator' },
    {
      label: '窗口缩放',
      submenu: SCALE_OPTIONS.map((opt) => ({
        label: opt.label,
        type: 'radio',
        checked: Math.abs((settings.scale || 1.0) - opt.value) < 0.01,
        click: () => actions.setScale(opt.value)
      }))
    },
    {
      label: '锁定鼠标穿透',
      type: 'checkbox',
      checked: Boolean(settings.clickThrough),
      click: (item) => actions.setClickThrough(item.checked)
    },
    {
      label: '始终置顶',
      type: 'checkbox',
      checked: Boolean(settings.alwaysOnTop),
      click: (item) => actions.setAlwaysOnTop(item.checked)
    },
    {
      label: '重置窗口位置',
      click: () => actions.resetPosition()
    },
    { type: 'separator' },
    {
      label: '🔄 检查更新...',
      click: () => actions.checkForUpdates && actions.checkForUpdates()
    },
    {
      label: '退出',
      click: () => actions.quit()
    }
  ];
}

function createTrayManager(getSettings, actions) {
  const iconPath = app && app.isPackaged
    ? path.join(process.resourcesPath, 'assets', 'tray-icon.png')
    : path.resolve(__dirname, '..', '..', 'assets', 'tray-icon.png');
  let icon = nativeImage.createEmpty();
  if (fs.existsSync(iconPath)) {
    icon = nativeImage.createFromPath(iconPath);
  }

  const tray = new Tray(icon);
  tray.setToolTip('TapMate 桌面宠物');

  function refreshMenu() {
    const template = buildContextMenuTemplate(getSettings, actions);
    const menu = Menu.buildFromTemplate(template);
    tray.setContextMenu(menu);
  }

  function popupAtWindow(win) {
    const template = buildContextMenuTemplate(getSettings, actions);
    const menu = Menu.buildFromTemplate(template);
    menu.popup({ window: win });
  }

  tray.on('double-click', () => {
    actions.openSettings();
  });

  refreshMenu();

  return {
    tray,
    refreshMenu,
    popupAtWindow,
    destroy: () => tray.destroy()
  };
}

module.exports = { createTrayManager };
