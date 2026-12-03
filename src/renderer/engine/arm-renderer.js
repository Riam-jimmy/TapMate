import { clamp, lerp } from './spring.js';

/**
 * 二次元 Q 版手臂与手部渲染器：
 * - 变宽立体渐变袖管（开放肩部衔接，消除突兀黑圆头）
 * - 蓬松连续波浪白蕾丝袖口 + 双瓣蝴蝶结
 * - 四种专属手型：'rest'（待机轻搭桌沿）/ 'type'（拍击键盘）/ 'mouse'（贴合握鼠分指按压）/ 'stretch'（伸懒腰与挥手）
 */
export function renderArms(ctx, {
  character,
  leftHandPos,
  leftExtendedAmount,
  keyStrikePulse,
  mousePos,
  mouseButtons,
  hideWorkingArms = false,
  wavePhase = null,
  stretchProgress = 0,
  time = 0
}) {
  const { theme, anchors } = character;

  if (wavePhase !== null) {
    drawWavingHand(ctx, character, wavePhase);
    return;
  }

  if (stretchProgress > 0.01) {
    drawStretchingArms(ctx, character, stretchProgress, time);
    return;
  }

  if (hideWorkingArms) {
    return;
  }

  // 1. 左手：不按键盘时自然缩回桌后隐藏（完全露出小键盘），按键盘时从桌沿顺滑伸出拍击对应键区
  const ext = clamp(leftExtendedAmount, 0, 1);
  const leftAnchor = anchors.leftShoulder;
  const tapLift = Math.sin(ext * Math.PI) * 5;
  const targetX = leftHandPos.x;
  const targetY = leftHandPos.y - tapLift + keyStrikePulse * 2.5;

  if (ext > 0.08) {
    ctx.save();
    // 裁剪保留桌沿及桌面上方区域，让手臂自然从桌沿边缘伸出，不压住胸口头发与衣服
    clipToDeskSurface(ctx);
    ctx.globalAlpha = Math.min(1, (ext - 0.08) / 0.25);
    drawArticulatedArm(ctx, {
      theme,
      startX: leftAnchor.x - 4,
      startY: leftAnchor.y - 2,
      endX: targetX,
      endY: targetY,
      elbowOffsetX: -10,
      elbowOffsetY: 10,
      handAngle: -0.2,
      handPose: 'type',
      isLeft: true,
      squash: keyStrikePulse * 0.14,
      fingerState: {
        tap: keyStrikePulse > 0.2,
        leftDown: false,
        rightDown: false
      },
      handScale: lerp(0.84, 0.94, ext),
      shoulderHalfWidth: 7.4,
      wristHalfWidth: 5.5,
      wristOffset: 9.5
    });
    ctx.restore();
  }

  // 2. 右手：从右侧桌沿自然弯出轻覆在鼠标背部，食指与中指分别搭在左右按键上
  const rightAnchor = anchors.rightShoulder;
  const clickDrop = (mouseButtons.l || mouseButtons.r) ? 1.8 : 0;
  ctx.save();
  clipToDeskSurface(ctx);
  drawArticulatedArm(ctx, {
    theme,
    startX: rightAnchor.x + 2,
    startY: rightAnchor.y - 2,
    endX: mousePos.x + 1,
    endY: mousePos.y - 1 + clickDrop,
    elbowOffsetX: 10,
    elbowOffsetY: 10,
    handAngle: 0.1 + (mousePos.tilt || 0),
    handPose: 'mouse',
    isLeft: false,
    squash: clickDrop > 0 ? 0.06 : 0,
    fingerState: {
      tap: false,
      leftDown: Boolean(mouseButtons.l),
      rightDown: Boolean(mouseButtons.r)
    },
    handScale: 0.92,
    shoulderHalfWidth: 7.6,
    wristHalfWidth: 5.8,
    wristOffset: 9.5
  });
  ctx.restore();
}

/**
 * 裁剪保留桌面上沿以下的桌面工作区域，使工作手臂自然从桌后翻过桌沿伸出，
 * 既不遮挡角色胸前衣服与长发，又彻底消除肩部起点的拼接感。
 */
function clipToDeskSurface(ctx) {
  ctx.beginPath();
  ctx.moveTo(42, 270);
  ctx.quadraticCurveTo(210, 242, 378, 282);
  ctx.lineTo(390, 380);
  ctx.lineTo(30, 380);
  ctx.closePath();
  ctx.clip();
}

function drawStretchingArms(ctx, character, progress, time) {
  const { theme, anchors } = character;
  const sway = Math.sin(time * 3.8) * 4.5 * progress;
  const lift = progress;
  const ls = anchors.stretchLeftShoulder || anchors.leftShoulder;
  const rs = anchors.stretchRightShoulder || anchors.rightShoulder;

  // 左臂向左上高举伸懒腰（画在角色层背后，肩部自然藏入发丝与衣肩后）
  drawArticulatedArm(ctx, {
    theme,
    startX: ls.x,
    startY: ls.y,
    endX: lerp(ls.x - 10, 126 + sway, lift),
    endY: lerp(ls.y + 12, 138 - Math.abs(sway) * 0.4, lift),
    elbowOffsetX: lerp(-6, -28, lift),
    elbowOffsetY: lerp(6, -8, lift),
    handAngle: lerp(0.15, -0.62, lift),
    handPose: 'stretch',
    isLeft: true,
    squash: 0,
    fingerState: { tap: false, leftDown: false, rightDown: false },
    handScale: 0.92,
    shoulderHalfWidth: 9.0,
    wristHalfWidth: 6.0,
    wristOffset: 11
  });

  // 右臂向右上高举伸懒腰
  drawArticulatedArm(ctx, {
    theme,
    startX: rs.x,
    startY: rs.y,
    endX: lerp(rs.x + 10, 294 - sway, lift),
    endY: lerp(rs.y + 12, 138 - Math.abs(sway) * 0.4, lift),
    elbowOffsetX: lerp(6, 28, lift),
    elbowOffsetY: lerp(6, -8, lift),
    handAngle: lerp(-0.15, 0.62, lift),
    handPose: 'stretch',
    isLeft: false,
    squash: 0,
    fingerState: { tap: false, leftDown: false, rightDown: false },
    handScale: 0.92,
    shoulderHalfWidth: 9.0,
    wristHalfWidth: 6.0,
    wristOffset: 11
  });
}

function drawWavingHand(ctx, character, wavePhase) {
  const { theme, anchors } = character;
  const start = anchors.stretchRightShoulder || anchors.rightShoulder;
  const swing = Math.sin(wavePhase * Math.PI * 6);
  const endX = start.x + 34 + swing * 11;
  const endY = start.y - 34 + Math.abs(swing) * 3;

  drawArticulatedArm(ctx, {
    theme,
    startX: start.x,
    startY: start.y,
    endX,
    endY,
    elbowOffsetX: 16,
    elbowOffsetY: 2,
    handAngle: -0.35 + swing * 0.32,
    handPose: 'stretch',
    isLeft: false,
    squash: 0,
    fingerState: { tap: false, leftDown: false, rightDown: false },
    handScale: 0.9,
    shoulderHalfWidth: 8.8,
    wristHalfWidth: 5.8,
    wristOffset: 11
  });
}

function drawArticulatedArm(ctx, opts) {
  const {
    theme,
    startX,
    startY,
    endX,
    endY,
    elbowOffsetX,
    elbowOffsetY,
    handAngle,
    handPose,
    isLeft,
    squash,
    fingerState,
    handScale,
    shoulderHalfWidth,
    wristHalfWidth,
    wristOffset
  } = opts;

  const ctrlX = (startX + endX) * 0.5 + elbowOffsetX;
  const ctrlY = (startY + endY) * 0.5 + elbowOffsetY;

  const dx = endX - ctrlX;
  const dy = endY - ctrlY;
  const len = Math.max(1, Math.hypot(dx, dy));
  const wristX = endX - (dx / len) * wristOffset;
  const wristY = endY - (dy / len) * wristOffset;
  const cuffAngle = Math.atan2(endY - wristY, endX - wristX);

  // 1. 变宽立体渐变袖管（开放肩部描边，无缝融入原画衣肩）
  drawTaperedSleeve(ctx, {
    theme,
    p0: { x: startX, y: startY },
    p1: { x: ctrlX, y: ctrlY },
    p2: { x: wristX, y: wristY },
    r0: shoulderHalfWidth,
    r1: wristHalfWidth
  });

  // 2. 蓬松连续波浪白蕾丝袖口 + 双瓣蝴蝶结
  drawFrillyCuff(ctx, {
    theme,
    x: wristX,
    y: wristY,
    angle: cuffAngle,
    isLeft,
    scale: handScale
  });

  // 3. 按动作定制的 Q 版软萌手掌
  drawCuteHand(ctx, {
    theme,
    x: endX,
    y: endY,
    angle: handAngle,
    pose: handPose,
    isLeft,
    squash,
    fingerState,
    scale: handScale
  });
}

/**
 * 沿二次贝塞尔曲线构造变宽立体袖管多边形：
 * 肩部较宽且不封死黑线，中段微鼓、腕部收束，配垂直方向三段立体渐变与袖口金线边
 */
function drawTaperedSleeve(ctx, { theme, p0, p1, p2, r0, r1 }) {
  const steps = 16;
  const leftSide = [];
  const rightSide = [];
  const centerPts = [];

  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const omt = 1 - t;
    const x = omt * omt * p0.x + 2 * omt * t * p1.x + t * t * p2.x;
    const y = omt * omt * p0.y + 2 * omt * t * p1.y + t * t * p2.y;

    const tx = 2 * omt * (p1.x - p0.x) + 2 * t * (p2.x - p1.x);
    const ty = 2 * omt * (p1.y - p0.y) + 2 * t * (p2.y - p1.y);
    const tLen = Math.max(0.001, Math.hypot(tx, ty));
    const nx = -ty / tLen;
    const ny = tx / tLen;

    // 泡泡袖顺滑过渡到前臂：起点宽，中段微柔和弧度，腕部收束
    const puff = Math.sin(t * Math.PI) * 1.1;
    const halfW = lerp(r0, r1, Math.pow(t, 0.85)) + puff;

    centerPts.push({ x, y, nx, ny, halfW });
    leftSide.push({ x: x + nx * halfW, y: y + ny * halfW });
    rightSide.push({ x: x - nx * halfW, y: y - ny * halfW });
  }

  ctx.save();

  // 袖管闭合填充路径
  ctx.beginPath();
  ctx.moveTo(leftSide[0].x, leftSide[0].y);
  for (let i = 1; i <= steps; i++) {
    ctx.lineTo(leftSide[i].x, leftSide[i].y);
  }
  for (let i = steps; i >= 0; i--) {
    ctx.lineTo(rightSide[i].x, rightSide[i].y);
  }
  ctx.closePath();

  // 垂直于袖管中段的赛璐璐立体渐变
  const mid = centerPts[Math.floor(steps * 0.5)];
  const grad = ctx.createLinearGradient(
    mid.x + mid.nx * mid.halfW,
    mid.y + mid.ny * mid.halfW,
    mid.x - mid.nx * mid.halfW,
    mid.y - mid.ny * mid.halfW
  );
  grad.addColorStop(0, theme.sleeveLight || theme.sleeveMain);
  grad.addColorStop(0.55, theme.sleeveMain);
  grad.addColorStop(1, theme.sleeveDark || theme.sleeveMain);
  ctx.fillStyle = grad;
  ctx.fill();

  // 靠近袖口的精致金线缝饰（呼应原画女仆袖口细节）
  const trimIdx = steps - 2;
  ctx.beginPath();
  ctx.moveTo(leftSide[trimIdx].x, leftSide[trimIdx].y);
  ctx.lineTo(rightSide[trimIdx].x, rightSide[trimIdx].y);
  ctx.strokeStyle = theme.sleeveGold || theme.sleeveTrim;
  ctx.lineWidth = 1.25;
  ctx.globalAlpha = 0.78;
  ctx.stroke();
  ctx.globalAlpha = 1;

  // 仅绘制两侧外轮廓线，肩端补一个柔和同色圆弧自然收进泡泡袖中心（消除斜切硬断面）
  ctx.beginPath();
  ctx.arc(p0.x, p0.y, r0, 0, Math.PI * 2);
  ctx.fillStyle = theme.sleeveMain;
  ctx.fill();

  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 1.8;
  ctx.strokeStyle = theme.outline;

  ctx.beginPath();
  ctx.moveTo(leftSide[0].x, leftSide[0].y);
  for (let i = 1; i <= steps; i++) {
    ctx.lineTo(leftSide[i].x, leftSide[i].y);
  }
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(rightSide[0].x, rightSide[0].y);
  for (let i = 1; i <= steps; i++) {
    ctx.lineTo(rightSide[i].x, rightSide[i].y);
  }
  ctx.stroke();

  ctx.restore();
}

/**
 * 连续波浪状蓬松白蕾丝荷叶边袖口 + 双瓣蝴蝶结
 */
function drawFrillyCuff(ctx, { theme, x, y, angle, isLeft, scale }) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(scale, scale);

  // 蓬松连贯荷叶边（沿手腕法线 Y 轴展开）
  ctx.beginPath();
  ctx.moveTo(-2.2, -9.0);
  ctx.quadraticCurveTo(3.0, -8.2, 2.8, -5.4);
  ctx.quadraticCurveTo(5.0, -3.4, 3.0, -1.4);
  ctx.quadraticCurveTo(5.2, 0.2, 3.0, 2.0);
  ctx.quadraticCurveTo(4.8, 4.0, 2.8, 5.8);
  ctx.quadraticCurveTo(3.0, 8.6, -2.2, 9.0);
  ctx.quadraticCurveTo(-3.8, 0, -2.2, -9.0);
  ctx.closePath();

  const laceGrad = ctx.createLinearGradient(0, -9, 0, 9);
  laceGrad.addColorStop(0, theme.laceColor);
  laceGrad.addColorStop(0.65, theme.laceColor);
  laceGrad.addColorStop(1, theme.laceShade || '#DCE8F8');
  ctx.fillStyle = laceGrad;
  ctx.fill();

  ctx.lineWidth = 1.6;
  ctx.strokeStyle = theme.outline;
  ctx.stroke();

  // 精致双瓣小蝴蝶结端正贴合在手腕袖口正中
  ctx.save();
  ctx.translate(-1.8, 0);
  ctx.fillStyle = theme.bowColor;
  ctx.strokeStyle = theme.outline;
  ctx.lineWidth = 1.1;

  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(-2.8, -4.4, 0, -5.0);
  ctx.quadraticCurveTo(2.8, -4.4, 0, 0);
  ctx.quadraticCurveTo(-2.8, 4.4, 0, 5.0);
  ctx.quadraticCurveTo(2.8, 4.4, 0, 0);
  ctx.fill();
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(0, 0, 1.4, 0, Math.PI * 2);
  ctx.fillStyle = theme.laceColor;
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  ctx.restore();
}

/**
 * 二次元 Q 版软萌手掌：按姿势绘制拇指、手掌弧度与指尖细节
 */
function drawCuteHand(ctx, { theme, x, y, angle, pose, isLeft, squash, fingerState, scale }) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(scale * (1 + squash), scale * (1 - squash));

  if (pose === 'mouse') {
    drawMouseHandShape(ctx, theme, fingerState);
  } else if (pose === 'type') {
    drawTypingHandShape(ctx, theme, fingerState.tap);
  } else if (pose === 'rest') {
    drawRestingHandShape(ctx, theme);
  } else {
    drawStretchHandShape(ctx, theme, isLeft);
  }

  ctx.restore();
}

function drawRestingHandShape(ctx, theme) {
  // 轻搭桌沿的娇小乖巧手背：圆润五指并拢向下，内侧微微带出小拇指弧度
  ctx.beginPath();
  ctx.ellipse(0.5, 2.2, 8.6, 6.4, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(20, 28, 56, 0.14)';
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(-7.2, -3.5);
  ctx.bezierCurveTo(-8.5, 1.5, -5.0, 6.2, 0.5, 6.4);
  ctx.bezierCurveTo(6.0, 6.4, 8.8, 2.2, 7.6, -2.6);
  ctx.bezierCurveTo(5.8, -5.6, -4.5, -6.2, -7.2, -3.5);
  ctx.closePath();

  ctx.fillStyle = theme.skin;
  ctx.fill();
  ctx.lineWidth = 1.75;
  ctx.strokeStyle = theme.outline;
  ctx.stroke();

  // 柔和指节红晕
  ctx.beginPath();
  ctx.ellipse(0.6, 2.2, 4.6, 2.4, 0, 0, Math.PI * 2);
  ctx.fillStyle = theme.skinShade;
  ctx.globalAlpha = 0.42;
  ctx.fill();
  ctx.globalAlpha = 1;
}

function drawTypingHandShape(ctx, theme, isTap) {
  // 俯视敲键盘手型：内侧（右侧）伸出一枚圆润小大拇指，前方微弯弧形小指尖轻拍键帽
  ctx.beginPath();
  ctx.ellipse(0, 2.5, 9.6, 7.5, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(20, 28, 56, 0.16)';
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(-7.8, -3.6);
  // 左侧外缘到小指指尖
  ctx.bezierCurveTo(-10.2, 0.5, -8.5, 6.4, -3.2, 7.2);
  // 拍向键盘的指尖弧线
  ctx.bezierCurveTo(-0.5, 7.6, 3.2, 7.2, 5.4, 5.2);
  // 右侧伸出的可爱小大拇指
  ctx.bezierCurveTo(9.4, 4.6, 10.4, 1.4, 7.2, -0.4);
  // 回到腕部
  ctx.bezierCurveTo(6.8, -3.8, 2.2, -6.0, -7.8, -3.6);
  ctx.closePath();

  ctx.fillStyle = theme.skin;
  ctx.fill();
  ctx.lineWidth = 1.85;
  ctx.strokeStyle = theme.outline;
  ctx.stroke();

  // 掌心淡粉红晕
  ctx.beginPath();
  ctx.ellipse(-1.2, 2.5, 5.2, 2.8, 0, 0, Math.PI * 2);
  ctx.fillStyle = theme.skinShade;
  ctx.globalAlpha = 0.45;
  ctx.fill();
  ctx.globalAlpha = 1;

  // 小巧精致的指缝刻画
  ctx.beginPath();
  ctx.moveTo(-3.6, 4.2);
  ctx.lineTo(-3.4, 6.9);
  ctx.moveTo(0.8, 4.4);
  ctx.lineTo(1.2, 6.8);
  ctx.lineWidth = 1.3;
  ctx.lineCap = 'round';
  ctx.strokeStyle = theme.outline;
  ctx.stroke();

  if (isTap) {
    // 敲击瞬间指尖下方轻微光晕提示
    ctx.beginPath();
    ctx.ellipse(-1.2, 6.2, 5.5, 2.0, 0, 0, Math.PI * 2);
    ctx.fillStyle = theme.bowColor;
    ctx.globalAlpha = 0.25;
    ctx.fill();
    ctx.globalAlpha = 1;
  }
}

function drawMouseHandShape(ctx, theme, fingerState) {
  // 贴合迷你无线鼠标背部的 Q 版萌手：左侧拇指轻托鼠腰，前部左右分指搭在左右按键上
  const lDrop = fingerState.leftDown ? 2.2 : 0;
  const rDrop = fingerState.rightDown ? 2.2 : 0;

  // 柔和掌心阴影
  ctx.beginPath();
  ctx.ellipse(0, 2.2, 10.2, 8.0, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(20, 28, 56, 0.15)';
  ctx.fill();

  // 手背与左侧小拇指/拇指轮廓
  ctx.beginPath();
  // 腕部出发
  ctx.moveTo(-6.2, 6.2);
  // 左侧内托大拇指凸起
  ctx.bezierCurveTo(-11.4, 3.8, -11.4, -1.8, -7.2, -3.2);
  // 左键食指前弧
  ctx.bezierCurveTo(-6.6, -8.2 + lDrop, -2.0, -9.2 + lDrop, -0.4, -5.8);
  // 右键中指前弧
  ctx.bezierCurveTo(1.4, -9.4 + rDrop, 6.4, -8.2 + rDrop, 6.6, -3.0);
  // 右侧外掌缘收束回手腕
  ctx.bezierCurveTo(9.8, 0.4, 8.6, 5.8, 4.5, 6.8);
  ctx.bezierCurveTo(1.0, 7.6, -2.8, 7.4, -6.2, 6.2);
  ctx.closePath();

  ctx.fillStyle = theme.skin;
  ctx.fill();
  ctx.lineWidth = 1.85;
  ctx.strokeStyle = theme.outline;
  ctx.stroke();

  // 手背淡淡暖色红晕
  ctx.beginPath();
  ctx.ellipse(0.4, 1.5, 5.4, 3.2, 0, 0, Math.PI * 2);
  ctx.fillStyle = theme.skinShade;
  ctx.globalAlpha = 0.42;
  ctx.fill();
  ctx.globalAlpha = 1;

  // 拇指与食指间小折线 + 中缝指缝
  ctx.beginPath();
  ctx.moveTo(-6.8, -2.8);
  ctx.quadraticCurveTo(-5.2, -1.0, -5.4, 1.2);
  ctx.moveTo(-0.3, -5.8);
  ctx.lineTo(-0.1, -1.5);
  ctx.lineWidth = 1.3;
  ctx.lineCap = 'round';
  ctx.strokeStyle = theme.outline;
  ctx.stroke();

  // 点击指尖高亮小晕
  if (fingerState.leftDown) {
    ctx.beginPath();
    ctx.arc(-3.6, -5.4 + lDrop, 2.2, 0, Math.PI * 2);
    ctx.fillStyle = theme.bowColor;
    ctx.globalAlpha = 0.55;
    ctx.fill();
    ctx.globalAlpha = 1;
  }
  if (fingerState.rightDown) {
    ctx.beginPath();
    ctx.arc(3.8, -5.2 + rDrop, 2.2, 0, Math.PI * 2);
    ctx.fillStyle = theme.bowColor;
    ctx.globalAlpha = 0.55;
    ctx.fill();
    ctx.globalAlpha = 1;
  }
}

function drawStretchHandShape(ctx, theme, isLeft) {
  // 伸懒腰 / 挥手张开的可爱肉肉手掌：内侧伸出小大拇指，外侧圆润指头扇形舒展
  const dir = isLeft ? 1 : -1;

  ctx.beginPath();
  ctx.ellipse(0, 1.5, 8.8, 7.5, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(20, 28, 56, 0.12)';
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(-6.2 * dir, 5.4);
  ctx.bezierCurveTo(-9.2 * dir, 1.5, -8.5 * dir, -4.8, -3.5 * dir, -7.2);
  ctx.bezierCurveTo(-0.2 * dir, -8.4, 3.6 * dir, -7.6, 5.4 * dir, -4.4);
  // 内侧翘起的小大拇指
  ctx.bezierCurveTo(9.2 * dir, -3.4, 9.6 * dir, 0.6, 6.4 * dir, 2.0);
  ctx.bezierCurveTo(5.8 * dir, 5.2, 1.8 * dir, 6.6, -6.2 * dir, 5.4);
  ctx.closePath();

  ctx.fillStyle = theme.skin;
  ctx.fill();
  ctx.lineWidth = 1.8;
  ctx.strokeStyle = theme.outline;
  ctx.stroke();

  // 掌心柔粉
  ctx.beginPath();
  ctx.ellipse(0.5 * dir, -0.5, 4.4, 3.2, 0, 0, Math.PI * 2);
  ctx.fillStyle = theme.skinShade;
  ctx.globalAlpha = 0.48;
  ctx.fill();
  ctx.globalAlpha = 1;
}
