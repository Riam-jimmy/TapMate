/**
 * 无大桌同源连体整图模式（renderMode: 'unified'）纯逻辑帧选择器。
 * 遵循高内聚低耦合：不依赖 DOM / Canvas，可供渲染器与 Node 单元测试直接复用。
 */

export const UNIFIED_REQUIRED_KEYS = [
  'unifiedIdle',
  'unifiedBlink',
  'unifiedTypeLeft',
  'unifiedTypeRight',
  'unifiedMouseClickL',
  'unifiedMouseClickR',
  'unifiedYawn',
  'unifiedDaze'
];

export const UNIFIED_MOUSE_FOLLOW_KEYS = [
  'unifiedIdleBody',
  'unifiedBlinkBody',
  'unifiedYawnBody',
  'unifiedDazeBody',
  'unifiedMouseArmIdle',
  'unifiedMouseArmClickL',
  'unifiedMouseArmClickR'
];

export const UNIFIED_DUAL_TYPING_KEYS = [
  'unifiedTypingBodyIdle',
  'unifiedTypingBodyBlink',
  'unifiedTypingBodyYawn',
  'unifiedTypingBodyDaze',
  'unifiedTypeArmLeft',
  'unifiedTypeArmRight'
];

export const FULL_BODY_KEYS = [
  'fullStand',
  'fullSipTea',
  'fullBlink',
  'fullYawn',
  'fullDaze'
];

export const DEFAULT_UNIFIED_TYPING_RIG = {
  elbowY: 372,
  wristY: 424,
  armBottomY: 460,
  restDy: -10,
  strikeDy: 2.5,
  leftGlowCenter: { x: 184, y: 444 },
  rightGlowCenter: { x: 318, y: 444 }
};

export const DEFAULT_UNIFIED_ARM_RIG = {
  elbow: { x: 178, y: 370 },
  wrist: { x: 137, y: 426 },
  box: { x0: 66, y0: 356, x1: 202, y1: 492 },
  minDx: -24,
  maxDx: 4,
  minDy: -12,
  maxDy: 12,
  handRotFactor: 0.32,
  cols: 6,
  rows: 8
};

function clampVal(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function smoothstep01(t) {
  const c = clampVal(t, 0, 1);
  return c * c * (3 - 2 * c);
}

/**
 * 将屏幕归一化鼠标坐标 (nx, ny) 映射为 512 像素空间下的安全跟鼠偏移 (dx, dy)。
 */
export function computeUnifiedMouseOffset(nx = 0.5, ny = 0.5, rig = DEFAULT_UNIFIED_ARM_RIG) {
  const cfg = { ...DEFAULT_UNIFIED_ARM_RIG, ...(rig || {}) };
  const cx = clampVal(Number.isFinite(nx) ? nx : 0.5, 0, 1);
  const cy = clampVal(Number.isFinite(ny) ? ny : 0.5, 0, 1);
  return {
    dx: cfg.minDx + (cfg.maxDx - cfg.minDx) * cx,
    dy: cfg.minDy + (cfg.maxDy - cfg.minDy) * cy
  };
}

/**
 * 纯数学计算 60fps 局部握鼠前臂网格顶点（512 像素坐标系）：
 * - 肘轴以上（t <= 0）：严格 0.00 px 焊死，彻底消除肩/肘接缝与脱臼；
 * - 前臂段（0 < t < 1）：保体积局部骨骼弯曲 + 伸缩，袖面花纹自然跟随；
 * - 手腕以下（t >= 1）：100% 刚体随动，小手与无线鼠标零橡皮泥拉伸变形。
 */
export function computeUnifiedArmMeshVertices(dx512 = 0, dy512 = 0, rig = DEFAULT_UNIFIED_ARM_RIG) {
  const cfg = { ...DEFAULT_UNIFIED_ARM_RIG, ...(rig || {}) };
  const elbow = cfg.elbow || DEFAULT_UNIFIED_ARM_RIG.elbow;
  const wrist = cfg.wrist || DEFAULT_UNIFIED_ARM_RIG.wrist;
  const box = cfg.box || DEFAULT_UNIFIED_ARM_RIG.box;
  const cols = Math.max(2, Math.round(cfg.cols || 6));
  const rows = Math.max(2, Math.round(cfg.rows || 8));

  const dx = clampVal(Number(dx512) || 0, cfg.minDx - 6, cfg.maxDx + 6);
  const dy = clampVal(Number(dy512) || 0, cfg.minDy - 6, cfg.maxDy + 6);

  const wx0 = wrist.x - elbow.x;
  const wy0 = wrist.y - elbow.y;
  const L0 = Math.max(1, Math.hypot(wx0, wy0));
  const ux0 = wx0 / L0;
  const uy0 = wy0 / L0;
  const nx0 = -uy0;
  const ny0 = ux0;

  const wx1 = wx0 + dx;
  const wy1 = wy0 + dy;
  const L1 = Math.max(24, Math.hypot(wx1, wy1));
  const angle0 = Math.atan2(wy0, wx0);
  const angle1 = Math.atan2(wy1, wx1);
  let dAng = angle1 - angle0;
  while (dAng > Math.PI) dAng -= Math.PI * 2;
  while (dAng < -Math.PI) dAng += Math.PI * 2;
  const lenScale = L1 / L0;

  const handRot = dAng * (cfg.handRotFactor ?? 0.32);
  const cosH = Math.cos(handRot);
  const sinH = Math.sin(handRot);
  const newWx = elbow.x + wx1;
  const newWy = elbow.y + wy1;

  const grid = [];
  for (let r = 0; r <= rows; r++) {
    const row = [];
    const v = box.y0 + ((box.y1 - box.y0) * r) / rows;
    for (let c = 0; c <= cols; c++) {
      const u = box.x0 + ((box.x1 - box.x0) * c) / cols;
      const relX = u - elbow.x;
      const relY = v - elbow.y;
      const along = relX * ux0 + relY * uy0;
      const perp = relX * nx0 + relY * ny0;
      const tRaw = along / L0;

      let px;
      let py;
      if (tRaw <= 0) {
        px = u;
        py = v;
      } else if (tRaw < 1) {
        const w = smoothstep01(tRaw);
        const curAng = dAng * w;
        const ca = Math.cos(curAng);
        const sa = Math.sin(curAng);
        const scaledAlong = along * (1 + (lenScale - 1) * w);
        const localX = scaledAlong * ux0 + perp * nx0;
        const localY = scaledAlong * uy0 + perp * ny0;
        px = elbow.x + localX * ca - localY * sa;
        py = elbow.y + localX * sa + localY * ca;
      } else {
        const rx = u - wrist.x;
        const ry = v - wrist.y;
        px = newWx + rx * cosH - ry * sinH;
        py = newWy + rx * sinH + ry * cosH;
      }
      row.push({ x: px, y: py, u, v, t: tRaw });
    }
    grid.push(row);
  }
  return { grid, cols, rows, elbow, wrist, newWrist: { x: newWx, y: newWy }, dAng, handRot };
}

const _armCropCache = new WeakMap();

/**
 * 紧包围盒离屏裁剪缓存：把 512x512 透明大图里的前臂+鼠标区域（如 136x136）缓存起来，
 * 让每帧三角形变形绘制的像素面积直接降低 93%，消除透明窗口 GPU 合成抖动。
 */
function getCroppedArmCache(armImg, box) {
  if (typeof document === 'undefined' || !armImg || typeof armImg !== 'object') {
    return null;
  }
  const x0 = Math.max(0, Math.floor(box.x0));
  const y0 = Math.max(0, Math.floor(box.y0));
  const w = Math.max(1, Math.ceil(box.x1 - x0));
  const h = Math.max(1, Math.ceil(box.y1 - y0));
  const key = `${x0},${y0},${w},${h}`;

  const cached = _armCropCache.get(armImg);
  if (cached && cached.key === key) {
    return cached;
  }
  const srcW = armImg.naturalWidth || armImg.width || 0;
  const srcH = armImg.naturalHeight || armImg.height || 0;
  if (srcW <= 0 || srcH <= 0) {
    return null;
  }
  try {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const cctx = canvas.getContext('2d');
    cctx.drawImage(armImg, x0, y0, w, h, 0, 0, w, h);
    const entry = { key, canvas, ox: x0, oy: y0 };
    _armCropCache.set(armImg, entry);
    return entry;
  } catch {
    return null;
  }
}

function drawTexturedTriangle(ctx, img, x0, y0, x1, y1, x2, y2, u0, v0, u1, v1, u2, v2) {
  const denom = u0 * (v1 - v2) + u1 * (v2 - v0) + u2 * (v0 - v1);
  if (Math.abs(denom) < 1e-4) return;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.closePath();
  ctx.clip();
  const a = (x0 * (v1 - v2) + x1 * (v2 - v0) + x2 * (v0 - v1)) / denom;
  const b = (y0 * (v1 - v2) + y1 * (v2 - v0) + y2 * (v0 - v1)) / denom;
  const c = (x0 * (u2 - u1) + x1 * (u0 - u2) + x2 * (u1 - u0)) / denom;
  const d = (y0 * (u2 - u1) + y1 * (u0 - u2) + y2 * (u1 - u0)) / denom;
  const e = (x0 * (u1 * v2 - u2 * v1) + x1 * (u2 * v0 - u0 * v2) + x2 * (u0 * v1 - u1 * v0)) / denom;
  const f = (y0 * (u1 * v2 - u2 * v1) + y1 * (u2 * v0 - u0 * v2) + y2 * (u0 * v1 - u1 * v0)) / denom;
  ctx.transform(a, b, c, d, e, f);
  ctx.drawImage(img, 0, 0);
  ctx.restore();
}

/**
 * 在角色已对齐的绘制坐标系中渲染实时跟鼠的局部变形前臂与刚体鼠标层。
 * 调用方坐标系原点位于底边中点，整图占据 [-drawSize/2, -drawSize, drawSize, drawSize]。
 */
export function renderUnifiedMouseArm(ctx, armImg, dx512, dy512, rig, drawSize = 336) {
  if (!armImg) return;
  const cfg = { ...DEFAULT_UNIFIED_ARM_RIG, ...(rig || {}) };
  const { grid, cols, rows } = computeUnifiedArmMeshVertices(dx512, dy512, cfg);
  const scale = drawSize / 512;
  const crop = getCroppedArmCache(armImg, cfg.box || DEFAULT_UNIFIED_ARM_RIG.box);
  const drawSrc = crop ? crop.canvas : armImg;
  const uOff = crop ? crop.ox : 0;
  const vOff = crop ? crop.oy : 0;

  ctx.save();
  ctx.translate(-drawSize * 0.5, -drawSize);
  ctx.scale(scale, scale);

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const p00 = grid[r][c];
      const p10 = grid[r][c + 1];
      const p01 = grid[r + 1][c];
      const p11 = grid[r + 1][c + 1];
      drawTexturedTriangle(
        ctx, drawSrc,
        p00.x, p00.y, p10.x, p10.y, p11.x, p11.y,
        p00.u - uOff, p00.v - vOff, p10.u - uOff, p10.v - vOff, p11.u - uOff, p11.v - vOff
      );
      drawTexturedTriangle(
        ctx, drawSrc,
        p00.x, p00.y, p11.x, p11.y, p01.x, p01.y,
        p00.u - uOff, p00.v - vOff, p11.u - uOff, p11.v - vOff, p01.u - uOff, p01.v - vOff
      );
    }
  }
  ctx.restore();
}

/**
 * 渲染固定肘轴弹性敲键盘独立前臂（512 像素坐标系映射）：
 * - elbowY 以上严格 0.00px 焊死在泡泡袖内；
 * - [elbowY..wristY] 前臂段保体积垂直弹性伸缩；
 * - [wristY..armBottomY] 手掌与蕾丝 100% 刚体跟随下砸与回弹，手指零畸变！
 */
export function renderUnifiedTypingArm(ctx, armImg, dy512 = 0, rig = DEFAULT_UNIFIED_TYPING_RIG, drawSize = 336) {
  if (!armImg) return;
  const cfg = { ...DEFAULT_UNIFIED_TYPING_RIG, ...(rig || {}) };
  const elbowY = cfg.elbowY ?? 372;
  const wristY = cfg.wristY ?? 424;
  const bottomY = cfg.armBottomY ?? 460;
  const segH = Math.max(10, wristY - elbowY);
  const handH = Math.max(10, bottomY - wristY);
  const clampedDy = clampVal(Number(dy512) || 0, -22, 8);
  const nextSegH = Math.max(24, segH + clampedDy);
  const scale = drawSize / 512;

  ctx.save();
  ctx.translate(-drawSize * 0.5, -drawSize);
  ctx.scale(scale, scale);
  // 上段前臂连续弹性伸缩（锚定 elbowY）
  ctx.drawImage(armImg, 0, elbowY, 512, segH, 0, elbowY, 512, nextSegH);
  // 下段手掌刚体下砸/抬起（零拉伸畸变）
  ctx.drawImage(armImg, 0, wristY, 512, handH, 0, elbowY + nextSegH, 512, handH);
  ctx.restore();
}

/**
 * 在干净机械键盘面左右击键区实时绘制动态冰蓝/主题色发光击键涟漪。
 */
export function renderUnifiedTypingGlow(ctx, side, intensity = 0, rig = DEFAULT_UNIFIED_TYPING_RIG, drawSize = 336, colorRgb = '56, 189, 248') {
  const alpha = clampVal(Number(intensity) || 0, 0, 1);
  if (alpha <= 0.03) return;
  const cfg = { ...DEFAULT_UNIFIED_TYPING_RIG, ...(rig || {}) };
  const pt = side === 'left'
    ? (cfg.leftGlowCenter || DEFAULT_UNIFIED_TYPING_RIG.leftGlowCenter)
    : (cfg.rightGlowCenter || DEFAULT_UNIFIED_TYPING_RIG.rightGlowCenter);
  const scale = drawSize / 512;

  ctx.save();
  ctx.translate(-drawSize * 0.5, -drawSize);
  ctx.scale(scale, scale);
  const r = 24 + (1 - alpha) * 14;
  const grad = ctx.createRadialGradient(pt.x, pt.y, 2, pt.x, pt.y, r);
  grad.addColorStop(0, `rgba(${colorRgb}, ${(alpha * 0.72).toFixed(3)})`);
  grad.addColorStop(1, `rgba(${colorRgb}, 0)`);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.ellipse(pt.x, pt.y, r, r * 0.65, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * 为支持“固定肘轴动态跟鼠 + 独立双敲键盘前臂”的无大桌角色解析分层键名。
 * 返回 renderMode: 'dualTyping' | 'mouseFollow' | 'fullFrame'
 */
export function selectUnifiedLayeredKeys(params = {}) {
  const frameKey = selectUnifiedFrameKey(params);
  const sprites = params.sprites || null;
  const hasMouseLayers = Boolean(sprites && sprites.unifiedIdleBody && sprites.unifiedMouseArmIdle);
  const hasDualTypingLayers = Boolean(
    sprites
    && sprites.unifiedTypingBodyIdle
    && sprites.unifiedTypeArmLeft
    && sprites.unifiedTypeArmRight
  );

  const pickTypingBody = () => {
    if (frameKey === 'unifiedBlink' && sprites.unifiedTypingBodyBlink) return 'unifiedTypingBodyBlink';
    if (frameKey === 'unifiedYawn' && sprites.unifiedTypingBodyYawn) return 'unifiedTypingBodyYawn';
    if (frameKey === 'unifiedDaze' && sprites.unifiedTypingBodyDaze) return 'unifiedTypingBodyDaze';
    return 'unifiedTypingBodyIdle';
  };

  if (frameKey === 'unifiedTypeLeft' || frameKey === 'unifiedTypeRight') {
    if (hasDualTypingLayers) {
      return {
        layerMode: 'dualTyping',
        frameKey,
        bodyKey: pickTypingBody(),
        armKey: null
      };
    }
    return { layerMode: 'fullFrame', frameKey, bodyKey: frameKey, armKey: null };
  }

  if (!hasMouseLayers) {
    return { layerMode: 'fullFrame', frameKey, bodyKey: frameKey, armKey: null };
  }

  let bodyKey = 'unifiedIdleBody';
  if (frameKey === 'unifiedBlink' && sprites.unifiedBlinkBody) bodyKey = 'unifiedBlinkBody';
  else if (frameKey === 'unifiedYawn' && sprites.unifiedYawnBody) bodyKey = 'unifiedYawnBody';
  else if (frameKey === 'unifiedDaze' && sprites.unifiedDazeBody) bodyKey = 'unifiedDazeBody';

  let armKey = 'unifiedMouseArmIdle';
  if (frameKey === 'unifiedMouseClickR' && sprites.unifiedMouseArmClickR) {
    armKey = 'unifiedMouseArmClickR';
  } else if (frameKey === 'unifiedMouseClickL' && sprites.unifiedMouseArmClickL) {
    armKey = 'unifiedMouseArmClickL';
  }

  return { layerMode: 'mouseFollow', frameKey, bodyKey, armKey };
}

/**
 * 判断当前敲键应使用左区拍键还是右区拍键：
 * - 键盘左区 ('left') -> 'left'
 * - 键盘右区 ('right') -> 'right'
 * - 中区 ('mid') / 空格 ('space') -> 按击键序号奇偶左右双爪交替，还原 Clack-Clack 灵动手感
 *
 * @param {'left'|'mid'|'right'|'space'} activeKeyZone
 * @param {number} keyStrikeCount
 * @returns {'left'|'right'}
 */
export function resolveTypingHandSide(activeKeyZone = 'mid', keyStrikeCount = 0) {
  if (activeKeyZone === 'left') return 'left';
  if (activeKeyZone === 'right') return 'right';
  return (Math.abs(Number(keyStrikeCount) || 0) % 2 === 1) ? 'left' : 'right';
}

/**
 * 根据状态机与键鼠实时输入，以 0ms 优先级返回当前应绘制的无大桌同源连体整图键名。
 *
 * @param {object} params
 * @returns {string}
 */
export function selectUnifiedFrameKey({
  mode = 'ACTIVE',
  expression = 'neutral',
  isTypingActive = false,
  activeKeyZone = 'mid',
  keyStrikeCount = 0,
  mouseButtons = { l: false, r: false },
  clickPulse = 0,
  lastClickButton = null,
  sprites = null
} = {}) {
  const has = (key) => (!sprites || Boolean(sprites[key]));
  const pick = (preferred, fallback = 'unifiedIdle') => (has(preferred) ? preferred : fallback);

  // 1. 强互动/特殊情绪优先（摸摸头 / 戳脸 / 晃晕 / 投喂 / 哈欠 / 发呆 / 打盹）
  if (mode === 'PAT' || mode === 'DOZE') {
    return pick('unifiedBlink');
  }
  if (mode === 'YAWN') {
    return pick('unifiedYawn', pick('unifiedBlink'));
  }
  if (mode === 'DAZE' || mode === 'POKE' || mode === 'DIZZY') {
    return pick('unifiedDaze');
  }
  if (mode === 'FEED') {
    return expression === 'yawn' ? pick('unifiedYawn', pick('unifiedBlink')) : pick('unifiedBlink');
  }

  // 2. 敲键盘活跃期：双爪交替拍键
  if (isTypingActive) {
    const side = resolveTypingHandSide(activeKeyZone, keyStrikeCount);
    const key = side === 'left' ? 'unifiedTypeLeft' : 'unifiedTypeRight';
    if (has(key)) return key;
    return has('unifiedTypeRight') ? 'unifiedTypeRight' : pick('unifiedTypeLeft');
  }

  // 3. 鼠标点击期：精准区分左键（冰蓝）与右键（樱粉）
  const pulseActive = (Number(clickPulse) || 0) > 0.2;
  const isRight = Boolean(mouseButtons?.r) || (pulseActive && lastClickButton === 'r');
  const isLeft = Boolean(mouseButtons?.l) || (pulseActive && lastClickButton === 'l');
  if (isRight) {
    return pick('unifiedMouseClickR', pick('unifiedMouseClickL'));
  }
  if (isLeft) {
    return pick('unifiedMouseClickL');
  }

  // 4. 常规待机（含自然眨眼）
  if (expression === 'blink') {
    return pick('unifiedBlink');
  }
  if (expression === 'yawn') {
    return pick('unifiedYawn', pick('unifiedBlink'));
  }
  if (expression === 'daze') {
    return pick('unifiedDaze');
  }
  return 'unifiedIdle';
}
