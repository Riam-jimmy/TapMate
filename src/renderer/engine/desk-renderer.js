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
 * 计算归一化鼠标坐标 (nx, ny) 映射到透视鼠标垫上的中心坐标
 */
export function mapMouseToPad(nx, ny) {
  const cx = 276;
  const cy = 294;
  // 鼠标垫区域斜向透视：X 轴跨度 ±24px，Y 轴跨度 ±12px
  const ox = (nx - 0.5) * 48 + (ny - 0.5) * 6;
  const oy = (ny - 0.5) * 24 + (nx - 0.5) * 5;
  return {
    x: cx + ox,
    y: cy + oy,
    tilt: (nx - 0.5) * 0.14
  };
}

/**
 * 绘制斜透视软萌桌面、4分区发光机械小键盘、鼠标垫和实时同步迷你鼠标
 */
export function renderDeskAndPeripherals(ctx, {
  themeA,
  themeB = null,
  themeBlend = 0,
  activeKeyZone = 'mid',
  keyStrikePulse = 0,
  isKeyDown = false,
  mousePos = { x: 276, y: 294, tilt: 0 },
  mouseButtons = { l: false, r: false, m: false },
  wheelImpulse = 0
}) {
  const t = mixTheme(themeA, themeB, themeBlend);

  ctx.save();

  // 1. 桌面柔和投影（紧凑围绕角色身前 x: 52..368）
  ctx.beginPath();
  ctx.moveTo(50, 278);
  ctx.quadraticCurveTo(210, 250, 370, 290);
  ctx.lineTo(366, 342);
  ctx.quadraticCurveTo(210, 322, 46, 334);
  ctx.closePath();
  ctx.fillStyle = 'rgba(20, 28, 56, 0.14)';
  ctx.fill();

  // 2. 桌面厚度侧边
  ctx.beginPath();
  ctx.moveTo(52, 272);
  ctx.quadraticCurveTo(210, 244, 368, 284);
  ctx.lineTo(366, 334);
  ctx.quadraticCurveTo(210, 314, 48, 324);
  ctx.closePath();
  ctx.fillStyle = t.deskEdge;
  ctx.fill();
  ctx.lineWidth = 2.4;
  ctx.strokeStyle = t.deskOutline;
  ctx.stroke();

  // 3. 桌面顶面
  ctx.beginPath();
  ctx.moveTo(54, 270);
  ctx.quadraticCurveTo(210, 242, 367, 282);
  ctx.lineTo(362, 320);
  ctx.quadraticCurveTo(210, 302, 52, 312);
  ctx.closePath();
  ctx.fillStyle = t.deskTop;
  ctx.fill();
  ctx.lineWidth = 2.2;
  ctx.strokeStyle = t.deskOutline;
  ctx.stroke();

  // 桌面高光边线
  ctx.beginPath();
  ctx.moveTo(62, 272);
  ctx.quadraticCurveTo(210, 246, 359, 283);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.74)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // 4. 左侧 Q 版小机械键盘
  drawKeyboard(ctx, t, { activeKeyZone, keyStrikePulse, isKeyDown });

  // 5. 右侧透视鼠标垫
  drawMousepad(ctx, t);

  // 6. 迷你无线鼠标
  drawMouse(ctx, t, { mousePos, mouseButtons, wheelImpulse });

  ctx.restore();
}

function drawKeyboard(ctx, t, { activeKeyZone, keyStrikePulse, isKeyDown }) {
  ctx.save();
  ctx.translate(134, 292);
  ctx.rotate(0.06);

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

  // 三排圆角键帽 + 空格键
  const rows = [
    { y: -14.5, h: 7.5, zones: ['left', 'left', 'mid', 'mid', 'right', 'right'] },
    { y: -4.5, h: 7.5, zones: ['left', 'left', 'mid', 'mid', 'right', 'right'] },
    { y: 5.5, h: 8.5, zones: ['left', 'space', 'space', 'space', 'right'] }
  ];

  rows.forEach((row, rIdx) => {
    if (rIdx < 2) {
      for (let i = 0; i < 6; i++) {
        const zone = row.zones[i];
        const isHit = pressIntensity > 0.05 && zone === activeKeyZone;
        const kx = -45 + i * 15.2;
        const ky = row.y + (isHit ? pressIntensity * 2.1 : 0);
        drawKeycap(ctx, kx, ky, 12.8, row.h, t, isHit ? pressIntensity : 0);
      }
    } else {
      // 左 Shift/Ctrl
      const hitLeft = pressIntensity > 0.05 && activeKeyZone === 'left';
      drawKeycap(ctx, -45, row.y + (hitLeft ? pressIntensity * 2.1 : 0), 17.5, row.h, t, hitLeft ? pressIntensity : 0);
      // 空格键
      const hitSpace = pressIntensity > 0.05 && activeKeyZone === 'space';
      drawKeycap(ctx, -24.5, row.y + (hitSpace ? pressIntensity * 2.3 : 0), 49, row.h, t, hitSpace ? pressIntensity : 0);
      // 右侧功能键
      const hitRight = pressIntensity > 0.05 && activeKeyZone === 'right';
      drawKeycap(ctx, 27.5, row.y + (hitRight ? pressIntensity * 2.1 : 0), 17.5, row.h, t, hitRight ? pressIntensity : 0);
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
  ctx.moveTo(234, 274);
  ctx.lineTo(324, 286);
  ctx.quadraticCurveTo(331, 288, 328, 295);
  ctx.lineTo(316, 317);
  ctx.quadraticCurveTo(312, 321, 303, 320);
  ctx.lineTo(224, 309);
  ctx.quadraticCurveTo(217, 307, 221, 299);
  ctx.lineTo(227, 279);
  ctx.quadraticCurveTo(229, 274, 234, 274);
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
  ctx.rotate(0.12 + (mousePos.tilt || 0));

  // 鼠标阴影
  ctx.beginPath();
  ctx.ellipse(1.5, 3.5, 13, 17, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(20, 28, 56, 0.16)';
  ctx.fill();

  // 鼠标主体 (12.5 x 16.5)
  ctx.beginPath();
  ctx.ellipse(0, 0, 12.5, 16.5, 0, 0, Math.PI * 2);
  ctx.fillStyle = t.mouseBody;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = t.mouseOutline;
  ctx.stroke();

  // 左键按下高亮
  if (mouseButtons.l) {
    ctx.beginPath();
    ctx.ellipse(-4.6, -5.8, 5.2, 6.8, -0.1, Math.PI, Math.PI * 2);
    ctx.fillStyle = t.mouseAccent;
    ctx.globalAlpha = 0.68;
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  // 右键按下高亮
  if (mouseButtons.r) {
    ctx.beginPath();
    ctx.ellipse(4.6, -5.8, 5.2, 6.8, 0.1, Math.PI, Math.PI * 2);
    ctx.fillStyle = t.mouseAccent;
    ctx.globalAlpha = 0.68;
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  // 按键分割线
  ctx.beginPath();
  ctx.moveTo(-11.5, -1.5);
  ctx.quadraticCurveTo(0, 1, 11.5, -1.5);
  ctx.moveTo(0, -16);
  ctx.lineTo(0, -0.5);
  ctx.lineWidth = 1.3;
  ctx.strokeStyle = t.mouseOutline;
  ctx.stroke();

  // 滚轮
  roundRectPath(ctx, -2, -11 + wheelImpulse * 1.4, 4, 6.8, 2);
  ctx.fillStyle = mouseButtons.m ? t.mouseAccent : t.mousepadBorder;
  ctx.fill();
  ctx.lineWidth = 1.1;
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
