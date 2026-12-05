import { lerp, lerpColor } from './spring.js';
import { KEY_ZONE_TARGETS } from '../config/keymap.js';

function mixTheme(themeA, themeB, t) {
  if (!themeB || t <= 0.001) return themeA;
  if (t >= 0.999) return themeB;
  return {
    deskTop: lerpColor(themeA.deskTop, themeB.deskTop, t),
    deskEdge: lerpColor(themeA.deskEdge, themeB.deskEdge, t),
    deskOutline: lerpColor(themeA.deskOutline, themeB.deskOutline, t),
    keyboardBody: lerpColor(themeA.keyboardBody, themeB.keyboardBody, t),
    keyboardTrim: lerpColor(themeA.keyboardTrim, themeB.keyboardTrim, t),
    keycapIdle: lerpColor(themeA.keycapIdle, themeB.keycapIdle, t),
    keycapIdleBorder: lerpColor(themeA.keycapIdleBorder, themeB.keycapIdleBorder, t),
    keycapActive: lerpColor(themeA.keycapActive, themeB.keycapActive, t),
    mousepad: lerpColor(themeA.mousepad, themeB.mousepad, t),
    mousepadBorder: lerpColor(themeA.mousepadBorder, themeB.mousepadBorder, t),
    mouseBody: lerpColor(themeA.mouseBody, themeB.mouseBody, t),
    mouseAccent: lerpColor(themeA.mouseAccent, themeB.mouseAccent, t),
    mouseOutline: lerpColor(themeA.mouseOutline, themeB.mouseOutline, t)
  };
}

/**
 * 计算归一化鼠标坐标 (nx, ny) 映射到左侧透视鼠标垫上的中心坐标
 */
export function mapMouseToPad(nx, ny) {
  const cx = 148;
  const cy = 293;
  // 左侧鼠标垫区域斜向透视：X 轴跨度 ±20px，Y 轴跨度 ±10px
  const ox = (nx - 0.5) * 40 - (ny - 0.5) * 4;
  const oy = (ny - 0.5) * 20 - (nx - 0.5) * 3;
  return {
    x: cx + ox,
    y: cy + oy,
    tilt: (nx - 0.5) * 0.14
  };
}

/**
 * 绘制对称斜透视软萌桌面、左侧 180° 翻转迷你鼠标与鼠标垫、右侧 180° 翻转发光机械小键盘
 */
export function renderDeskAndPeripherals(ctx, {
  themeA,
  themeB = null,
  themeBlend = 0,
  activeKeyZone = 'mid',
  keyStrikePulse = 0,
  isKeyDown = false,
  mousePos = { x: 148, y: 293, tilt: 0 },
  mouseButtons = { l: false, r: false, m: false },
  wheelImpulse = 0
}) {
  const t = mixTheme(themeA, themeB, themeBlend);

  ctx.save();

  // 1. 桌面柔和投影
  ctx.beginPath();
  ctx.moveTo(48, 282);
  ctx.quadraticCurveTo(210, 248, 372, 282);
  ctx.lineTo(368, 340);
  ctx.quadraticCurveTo(210, 324, 52, 340);
  ctx.closePath();
  ctx.fillStyle = 'rgba(20, 28, 56, 0.14)';
  ctx.fill();

  // 2. 桌面厚度侧边
  ctx.beginPath();
  ctx.moveTo(50, 278);
  ctx.quadraticCurveTo(210, 244, 370, 278);
  ctx.lineTo(366, 332);
  ctx.quadraticCurveTo(210, 316, 54, 332);
  ctx.closePath();
  ctx.fillStyle = t.deskEdge;
  ctx.fill();
  ctx.lineWidth = 2.4;
  ctx.strokeStyle = t.deskOutline;
  ctx.stroke();

  // 3. 桌面顶面（渐变高亮 + 柔化后边线，与跨桌沿前景手臂自然融合不切割）
  const topGrad = ctx.createLinearGradient(210, 242, 210, 318);
  topGrad.addColorStop(0, lerpColor(t.deskTop, '#FFFFFF', 0.55));
  topGrad.addColorStop(1, t.deskTop);

  ctx.beginPath();
  ctx.moveTo(52, 276);
  ctx.quadraticCurveTo(210, 242, 368, 276);
  ctx.lineTo(364, 318);
  ctx.quadraticCurveTo(210, 302, 56, 318);
  ctx.closePath();
  ctx.fillStyle = topGrad;
  ctx.fill();

  // 后边线仅保留低对比 1.5px 柔边，消除硬线条切手臂的割裂感
  ctx.beginPath();
  ctx.moveTo(52, 276);
  ctx.quadraticCurveTo(210, 242, 368, 276);
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = lerpColor(t.deskOutline, t.deskTop, 0.38);
  ctx.stroke();

  // 前/侧边保持清晰桌沿轮廓
  ctx.beginPath();
  ctx.moveTo(368, 276);
  ctx.lineTo(364, 318);
  ctx.quadraticCurveTo(210, 302, 56, 318);
  ctx.lineTo(52, 276);
  ctx.lineWidth = 2.0;
  ctx.strokeStyle = t.deskOutline;
  ctx.stroke();

  // 桌面柔和前高光边线
  ctx.beginPath();
  ctx.moveTo(60, 278);
  ctx.quadraticCurveTo(210, 246, 360, 278);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
  ctx.lineWidth = 1.8;
  ctx.stroke();

  // 4. 左侧透视鼠标垫与 180° 翻转朝外迷你鼠标
  drawMousepad(ctx, t);
  drawMouse(ctx, t, { mousePos, mouseButtons, wheelImpulse });

  // 5. 右侧 180° 翻转 Q 版小机械键盘（空格键在最上方贴近宠物）
  drawKeyboard(ctx, t, { activeKeyZone, keyStrikePulse, isKeyDown });

  ctx.restore();
}

function drawKeyboard(ctx, t, { activeKeyZone, keyStrikePulse, isKeyDown }) {
  ctx.save();
  ctx.translate(278, 292);
  ctx.rotate(-0.06);

  // 底座阴影
  roundRectPath(ctx, -52, -20, 106, 44, 10);
  ctx.fillStyle = 'rgba(20, 26, 48, 0.22)';
  ctx.fill();

  // 键盘外壳 (106 x 44)
  roundRectPath(ctx, -53, -22, 106, 44, 10);
  ctx.fillStyle = t.keyboardBody;
  ctx.fill();
  ctx.lineWidth = 2.1;
  ctx.strokeStyle = t.deskOutline;
  ctx.stroke();

  // 内框装饰边
  roundRectPath(ctx, -49, -18, 98, 36, 7);
  ctx.strokeStyle = t.keyboardTrim;
  ctx.lineWidth = 1.1;
  ctx.stroke();

  const pressIntensity = isKeyDown ? Math.max(0.55, keyStrikePulse) : keyStrikePulse;

  // 180° 翻转排布：第 1 排（最上方靠近身体）为空格+两侧功能键，第 2/3 排朝外为字母与数字键
  const row0HitRight = pressIntensity > 0.05 && activeKeyZone === 'right';
  drawKeycap(ctx, -45, -14.5 + (row0HitRight ? pressIntensity * 2.1 : 0), 17.5, 8.5, t, row0HitRight ? pressIntensity : 0);

  const row0HitSpace = pressIntensity > 0.05 && activeKeyZone === 'space';
  drawKeycap(ctx, -24.5, -14.5 + (row0HitSpace ? pressIntensity * 2.3 : 0), 49, 8.5, t, row0HitSpace ? pressIntensity : 0);

  const row0HitLeft = pressIntensity > 0.05 && activeKeyZone === 'left';
  drawKeycap(ctx, 27.5, -14.5 + (row0HitLeft ? pressIntensity * 2.1 : 0), 17.5, 8.5, t, row0HitLeft ? pressIntensity : 0);

  const outerRows = [
    { y: -3.5, h: 7.5, zones: ['right', 'right', 'mid', 'mid', 'left', 'left'] },
    { y: 6.5, h: 7.5, zones: ['right', 'right', 'mid', 'mid', 'left', 'left'] }
  ];

  outerRows.forEach((row) => {
    for (let i = 0; i < 6; i++) {
      const zone = row.zones[i];
      const isHit = pressIntensity > 0.05 && zone === activeKeyZone;
      const kx = -45 + i * 15.2;
      const ky = row.y + (isHit ? pressIntensity * 2.1 : 0);
      drawKeycap(ctx, kx, ky, 12.8, row.h, t, isHit ? pressIntensity : 0);
    }
  });

  // 击键发光涟漪
  if (pressIntensity > 0.15) {
    const pt = KEY_ZONE_TARGETS[activeKeyZone] || KEY_ZONE_TARGETS.mid;
    ctx.restore();
    ctx.save();
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, 10 + (1 - pressIntensity) * 12, 0, Math.PI * 2);
    ctx.fillStyle = t.keycapActive;
    ctx.globalAlpha = pressIntensity * 0.28;
    ctx.fill();
  }

  ctx.restore();
}

function drawKeycap(ctx, x, y, w, h, t, active) {
  if (active > 0.05) {
    ctx.save();
    ctx.shadowColor = t.keycapActive;
    ctx.shadowBlur = 8 * active;
    roundRectPath(ctx, x, y, w, h, 3);
    ctx.fillStyle = lerpColor(t.keycapIdle, t.keycapActive, active * 0.88);
    ctx.fill();
    ctx.restore();
  } else {
    roundRectPath(ctx, x, y, w, h, 3);
    ctx.fillStyle = t.keycapIdle;
    ctx.fill();
  }
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = active > 0.2 ? t.keycapActive : t.keycapIdleBorder;
  ctx.stroke();
}

function drawMousepad(ctx, t) {
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(100, 281);
  ctx.lineTo(192, 269);
  ctx.quadraticCurveTo(199, 269, 200, 276);
  ctx.lineTo(205, 299);
  ctx.quadraticCurveTo(205, 306, 196, 308);
  ctx.lineTo(106, 317);
  ctx.quadraticCurveTo(96, 317, 94, 309);
  ctx.lineTo(93, 288);
  ctx.quadraticCurveTo(93, 282, 100, 281);
  ctx.closePath();

  ctx.fillStyle = t.mousepad;
  ctx.fill();
  ctx.lineWidth = 1.9;
  ctx.strokeStyle = t.mousepadBorder;
  ctx.stroke();
  ctx.restore();
}

function drawMouse(ctx, t, { mousePos, mouseButtons, wheelImpulse }) {
  ctx.save();
  ctx.translate(mousePos.x, mousePos.y);
  ctx.rotate(-0.08 + (mousePos.tilt || 0));

  // 鼠标阴影
  ctx.beginPath();
  ctx.ellipse(1.0, 2.8, 13.8, 17.4, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(20, 28, 56, 0.16)';
  ctx.fill();

  // 下方前端出线（清晰强化 180° 翻转“左右键朝外面对用户”的方向感）
  ctx.beginPath();
  ctx.moveTo(0, 16.8);
  ctx.quadraticCurveTo(2, 22, 10, 21.5);
  ctx.lineWidth = 1.9;
  ctx.lineCap = 'round';
  ctx.strokeStyle = t.mouseOutline;
  ctx.stroke();

  // 鼠标主体（180° 翻转：上方为圆润掌托，下方为向外左右键与滚轮，匹配收细后的 Q 版小手）
  ctx.beginPath();
  ctx.ellipse(0, 0, 13.5, 17.2, 0, 0, Math.PI * 2);
  ctx.fillStyle = t.mouseBody;
  ctx.fill();
  ctx.lineWidth = 2.0;
  ctx.strokeStyle = t.mouseOutline;
  ctx.stroke();

  // 宠物右手食指在屏幕右半侧 -> 对应鼠标左键（180°翻转朝下右区 x > 0）
  if (mouseButtons.l) {
    ctx.beginPath();
    ctx.ellipse(5.4, 7.8, 5.5, 7.2, -0.1, 0, Math.PI);
    ctx.fillStyle = t.mouseAccent;
    ctx.globalAlpha = 0.72;
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  // 宠物右手中指在屏幕左半侧 -> 对应鼠标右键（180°翻转朝下左区 x < 0）
  if (mouseButtons.r) {
    ctx.beginPath();
    ctx.ellipse(-5.4, 7.8, 5.5, 7.2, 0.1, 0, Math.PI);
    ctx.fillStyle = t.mouseAccent;
    ctx.globalAlpha = 0.72;
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  // 按键与掌托分界弧线 + 左右键中缝（向下方前沿延伸）
  ctx.beginPath();
  ctx.moveTo(-12.6, 1.2);
  ctx.quadraticCurveTo(0, -1.3, 12.6, 1.2);
  ctx.moveTo(0, 0.2);
  ctx.lineTo(0, 16.9);
  ctx.lineWidth = 1.3;
  ctx.strokeStyle = t.mouseOutline;
  ctx.stroke();

  // 滚轮（位于下方正中，正对右手食指与中指间隙露出）
  roundRectPath(ctx, -2.2, 4.5 + wheelImpulse * 1.3, 4.4, 7.4, 2.0);
  ctx.fillStyle = mouseButtons.m ? t.mouseAccent : t.mousepadBorder;
  ctx.fill();
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = t.mouseOutline;
  ctx.stroke();

  ctx.restore();
}

function roundRectPath(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}
