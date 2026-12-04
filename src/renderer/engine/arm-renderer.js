import { clamp, lerp } from './spring.js';

/**
 * 原画级透明 PNG 手部与手臂贴图渲染器（左鼠右键盘镜像布局）：
 * - 左侧握鼠标右手（`sprites.handMouse`）：正面 3/4 弓指悬扣于 180° 翻转鼠标上方，袖管向右上对齐身体裙摆，
 *   食指与中指间隙天然露出下方滚轮
 * - 右侧敲键盘左手（`sprites.handType`）：闲置时收至桌后隐藏，按键时从右侧桌沿伸出拍击 180° 翻转键盘
 * - 换班挥手态：复用 `sprites.handType` 贴图做轻量摇摆打招呼
 */
export function renderArms(ctx, {
  character,
  sprites = null,
  leftHandPos,
  leftExtendedAmount,
  keyStrikePulse,
  mousePos,
  mouseButtons,
  hideWorkingArms = false,
  wavePhase = null
}) {
  const { theme, anchors } = character;
  const spriteAnchors = anchors.handSprites;
  // 按人物 UI 基准宽度动态等比缩放双手与袖筒，保证手部粗细与角色身型一致
  const uiRatio = (anchors.bodyWidth || 256) / 256;

  if (wavePhase !== null) {
    drawWavingHand(ctx, character, sprites, spriteAnchors.type, wavePhase, uiRatio);
    return;
  }

  if (hideWorkingArms) {
    return;
  }

  // 1. 屏幕左侧 — 宠物右手（Q版小手握鼠标）：完全盖住鼠标背部，前方多露出左右键与滚轮，袖管正对角色泡芙袖
  if (sprites?.handMouse) {
    const mouseAnchor = anchors.mouseShoulder || anchors.leftShoulder;
    const isPressed = Boolean(mouseButtons.l || mouseButtons.r);
    const clickDrop = isPressed ? 1.8 : 0;
    const targetX = mousePos.x;
    const targetY = mousePos.y + clickDrop;

    ctx.save();
    clipToDeskSurface(ctx);
    drawTexturedHand(ctx, sprites.handMouse, spriteAnchors.mouse, {
      theme,
      anchorX: mouseAnchor.x,
      anchorY: mouseAnchor.y - 2,
      targetX,
      targetY,
      scale: spriteAnchors.mouse.scale * uiRatio,
      squash: isPressed ? 0.065 : 0,
      angleFactor: 0.55,
      maxAngleDelta: 0.24,
      extraRotate: (mousePos.tilt || 0) * 0.5
    });
    ctx.restore();
  }

  // 2. 屏幕右侧 — 宠物左手（敲键盘）：未按键时收回桌后隐藏，按键时从左侧桌肩沿伸出敲击右侧翻转键盘
  const ext = clamp(leftExtendedAmount, 0, 1);
  if (ext > 0.08 && sprites?.handType) {
    const typeAnchor = anchors.typeShoulder || anchors.rightShoulder;
    const tapLift = Math.sin(ext * Math.PI) * 5;
    const targetX = leftHandPos.x;
    const targetY = leftHandPos.y - tapLift + keyStrikePulse * 2.5;
    const handScale = lerp(0.88, 1.0, ext) * spriteAnchors.type.scale * uiRatio;

    ctx.save();
    clipToDeskSurface(ctx);
    ctx.globalAlpha = Math.min(1, (ext - 0.08) / 0.25);
    drawTexturedHand(ctx, sprites.handType, spriteAnchors.type, {
      theme,
      anchorX: typeAnchor.x,
      anchorY: typeAnchor.y - 2,
      targetX,
      targetY,
      scale: handScale,
      squash: keyStrikePulse * 0.12,
      angleFactor: 0.4,
      maxAngleDelta: 0.22,
      extraRotate: 0.05 + keyStrikePulse * 0.05
    });
    ctx.restore();
  }
}

/**
 * 裁剪保留对称桌面上沿以下的桌面工作区域，让双臂自然从桌沿伸出且不遮挡身体与长发
 */
function clipToDeskSurface(ctx) {
  ctx.beginPath();
  ctx.moveTo(52, 276);
  ctx.quadraticCurveTo(210, 242, 368, 276);
  ctx.lineTo(390, 380);
  ctx.lineTo(30, 380);
  ctx.closePath();
  ctx.clip();
}

/**
 * 通用贴图手部绘制：将精灵图 `palm` 锚点对齐桌面目标点 `(targetX, targetY)`，
 * 在原图袖端边缘背后无缝续接同色袖筒，避免极限位移时出现斜角截断。
 */
function drawTexturedHand(ctx, img, cfg, {
  theme,
  anchorX,
  anchorY,
  targetX,
  targetY,
  scale,
  squash = 0,
  angleFactor = 0.4,
  maxAngleDelta = 0.22,
  extraRotate = 0
}) {
  const srcAngle = Math.atan2(cfg.palmY - cfg.pivotY, cfg.palmX - cfg.pivotX);
  const dstAngle = Math.atan2(targetY - anchorY, targetX - anchorX);
  const rawDelta = normalizeAngle(dstAngle - srcAngle);
  const angleDelta = clamp(rawDelta * angleFactor, -maxAngleDelta, maxAngleDelta) + extraRotate;

  const sx = scale * (1 + squash * 0.4);
  const sy = scale * (1 - squash * 0.72);

  ctx.save();
  ctx.translate(targetX, targetY);
  ctx.rotate(angleDelta);
  ctx.scale(sx, sy);

  if (cfg.sleeveCap && theme) {
    const { a, b, dir, taper = 1 } = cfg.sleeveCap;
    const ax = a[0] - cfg.palmX;
    const ay = a[1] - cfg.palmY;
    const bx = b[0] - cfg.palmX;
    const by = b[1] - cfg.palmY;
    const insetX = -dir[0] * 0.04;
    const insetY = -dir[1] * 0.04;

    const farAx = ax + dir[0];
    const farAy = ay + dir[1];
    const farBx = bx + dir[0];
    const farBy = by + dir[1];
    const midX = (farAx + farBx) * 0.5;
    const midY = (farAy + farBy) * 0.5;
    const tapAx = midX + (farAx - midX) * taper;
    const tapAy = midY + (farAy - midY) * taper;
    const tapBx = midX + (farBx - midX) * taper;
    const tapBy = midY + (farBy - midY) * taper;

    ctx.beginPath();
    ctx.moveTo(ax + insetX, ay + insetY);
    ctx.lineTo(tapAx, tapAy);
    ctx.lineTo(tapBx, tapBy);
    ctx.lineTo(bx + insetX, by + insetY);
    ctx.closePath();
    ctx.fillStyle = theme.sleeveMain;
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(ax + insetX, ay + insetY);
    ctx.lineTo(tapAx, tapAy);
    ctx.moveTo(bx + insetX, by + insetY);
    ctx.lineTo(tapBx, tapBy);
    ctx.lineWidth = 4.2;
    ctx.strokeStyle = theme.outline;
    ctx.stroke();
  }

  ctx.drawImage(img, -cfg.palmX, -cfg.palmY);
  ctx.restore();
}

function drawWavingHand(ctx, character, sprites, typeCfg, wavePhase, uiRatio = 1) {
  if (!sprites?.handType) {
    return;
  }
  const { anchors } = character;
  const start = anchors.stretchRightShoulder || anchors.rightShoulder;
  const swing = Math.sin(wavePhase * Math.PI * 6);
  const s = (typeCfg?.scale || 0.195) * uiRatio * 0.92;
  const pivotX = typeCfg?.pivotX ?? 48;
  const pivotY = typeCfg?.pivotY ?? 38;

  ctx.save();
  ctx.translate(start.x + 12, start.y + 4);
  ctx.rotate(-1.45 + swing * 0.24);
  ctx.scale(s, s);
  ctx.drawImage(sprites.handType, -pivotX, -pivotY);
  ctx.restore();
}

function normalizeAngle(rad) {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}
