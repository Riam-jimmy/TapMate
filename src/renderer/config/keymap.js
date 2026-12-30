// Windows Virtual-Key Codes -> 桌面小键盘分区映射 ('left' | 'mid' | 'right' | 'space')

const LEFT_KEYS = new Set([
  0x1b, // ESC
  0x09, // TAB
  0x14, // CAPS LOCK
  0x10, 0xa0, // SHIFT / LSHIFT
  0x11, 0xa2, // CTRL / LCTRL
  0x5b, // LWIN
  0x12, 0xa4, // ALT / LMENU
  0x70, 0x71, 0x72, 0x73, // F1-F4
  0xc0, // `~
  0x31, 0x32, 0x33, 0x34, // 1-4
  0x51, 0x57, 0x45, 0x52, // Q W E R
  0x41, 0x53, 0x44, 0x46, // A S D F
  0x5a, 0x58, 0x43, 0x56  // Z X C V
]);

const MID_KEYS = new Set([
  0x74, 0x75, 0x76, 0x77, // F5-F8
  0x35, 0x36, 0x37, 0x38, // 5-8
  0x54, 0x59, 0x55,       // T Y U
  0x47, 0x48, 0x4a,       // G H J
  0x42, 0x4e, 0x4d        // B N M
]);

const RIGHT_KEYS = new Set([
  0x78, 0x79, 0x7a, 0x7b, // F9-F12
  0x39, 0x30, 0xbd, 0xbb, 0x08, // 9 0 - = Backspace
  0x49, 0x4f, 0x50, 0xdb, 0xdd, 0xdc, // I O P [ ] \
  0x4b, 0x4c, 0xba, 0xde, 0x0d, // K L ; ' Enter
  0xbc, 0xbe, 0xbf, 0xa1, 0xa3, 0xa5, 0x5c, 0x5d, // , . / RShift RCtrl RAlt RWin Apps
  0x25, 0x26, 0x27, 0x28, // Arrow keys
  0x2d, 0x2e, 0x24, 0x23, 0x21, 0x22, // Ins Del Home End PgUp PgDn
  0x60, 0x61, 0x62, 0x63, 0x64, 0x65, 0x66, 0x67, 0x68, 0x69, // Numpad 0-9
  0x6a, 0x6b, 0x6d, 0x6e, 0x6f // Numpad ops
]);

/**
 * 将 Windows 虚拟键码映射为桌面小键盘分区。
 * @param {number} vkCode
 * @returns {'left' | 'mid' | 'right' | 'space'}
 */
export function mapVkToZone(vkCode) {
  if (vkCode === 0x20) return 'space';
  if (LEFT_KEYS.has(vkCode)) return 'left';
  if (MID_KEYS.has(vkCode)) return 'mid';
  if (RIGHT_KEYS.has(vkCode)) return 'right';
  const fallback = ['left', 'mid', 'right'];
  return fallback[Math.abs(Number(vkCode) || 0) % 3];
}

// 桌面右侧 180° 翻转 -12° 紧凑机械小键盘打击点（420x380 逻辑画布，中心 (268, 280)）
export const KEY_ZONE_TARGETS = {
  left: { x: 292, y: 277 },
  mid: { x: 268, y: 282 },
  right: { x: 244, y: 287 },
  space: { x: 266, y: 270 }
};

export const PRIVACY_KEY_SYMBOLS = ['✦', '♪', '🐾', '♡', '★'];

const SPECIAL_KEY_LABELS = {
  0x08: '⌫',
  0x09: 'TAB',
  0x0d: '↵',
  0x10: '⇧',
  0x11: 'CTRL',
  0x12: 'ALT',
  0x14: 'CAPS',
  0x1b: 'ESC',
  0x20: 'SPC',
  0x21: 'PGUP',
  0x22: 'PGDN',
  0x23: 'END',
  0x24: 'HOME',
  0x25: '←',
  0x26: '↑',
  0x27: '→',
  0x28: '↓',
  0x2d: 'INS',
  0x2e: 'DEL',
  0x5b: 'WIN',
  0x5c: 'WIN',
  0x6a: '*',
  0x6b: '+',
  0x6d: '-',
  0x6e: '.',
  0x6f: '/',
  0xa0: '⇧',
  0xa1: '⇧',
  0xa2: 'CTRL',
  0xa3: 'CTRL',
  0xa4: 'ALT',
  0xa5: 'ALT',
  0xba: ';',
  0xbb: '=',
  0xbc: ',',
  0xbd: '-',
  0xbe: '.',
  0xbf: '/',
  0xc0: '`',
  0xdb: '[',
  0xdc: '\\',
  0xdd: ']',
  0xde: "'"
};

/**
 * 将 Windows 虚拟键码纯本地映射为简洁的圆角浮出键帽文字（仅用于即时渲染，不记录/不上传）。
 * @param {number} vkCode
 * @returns {string}
 */
export function mapVkToKeyLabel(vkCode) {
  const code = Number(vkCode);
  if (!Number.isFinite(code)) return '✦';
  if (code >= 0x41 && code <= 0x5a) {
    return String.fromCharCode(code);
  }
  if (code >= 0x30 && code <= 0x39) {
    return String.fromCharCode(code);
  }
  if (code >= 0x60 && code <= 0x69) {
    return String(code - 0x60);
  }
  if (code >= 0x70 && code <= 0x7b) {
    return `F${code - 0x6f}`;
  }
  return SPECIAL_KEY_LABELS[code] || '✦';
}

/**
 * 按隐私三档模式（'key' | 'symbol' | 'off'）格式化浮出键帽文本。
 * @param {number} vkCode
 * @param {'key'|'symbol'|'off'} mode
 * @param {number} strikeIndex
 * @returns {string|null}
 */
export function formatFloatingKeyText(vkCode, mode = 'key', strikeIndex = 0) {
  if (mode === 'off') return null;
  if (mode === 'symbol') {
    const idx = Math.abs(Number(strikeIndex) || 0) % PRIVACY_KEY_SYMBOLS.length;
    return PRIVACY_KEY_SYMBOLS[idx];
  }
  return mapVkToKeyLabel(vkCode);
}
