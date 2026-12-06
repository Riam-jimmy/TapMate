import { clamp, lerp } from './spring.js';
import { hasFullArmSprites } from '../config/characters.js';
import { MOUSEPAD_CENTER } from './desk-renderer.js';

/**
 * 前景手臂与手部渲染器：
 * - 当角色具备 v2.1 完整双节整臂贴图 (`anchors.fullArms` + `armMouseIdle`/`armTypeHover`/`armTypeTap`) 时，
 *   采用简化三层对称整臂渲染：桌面 AO 接触阴影 + 肩轴对齐整臂立绘（带鼠标收敛跟随/点击帧与切键压扁回弹）
 * - 否则回退至兼容模式（星光娘 / 自定义角色沿用跨桌沿前景袖桥 `drawBridgedArm`）
 */
export function renderArms(ctx, {
  character,
  sprites = null,
  leftHandPos,
  leftExtendedAmount,
  keyStrikePulse,
  mousePos,
  mouseButtons,
  activeKeyZone = 'mid',
  isKeyDown = false,
  wheelImpulse = 0,
  hideWorkingArms = false,
  wavePhase = null,
  time = 0,
  bodyOffsetX = 0,
  bodyOffsetY = 0,
  clickPulse = 0,
  lastClickButton = null,
  keyStrikeCount = 0,
  isHyper = false,
  mode = 'ACTIVE'
}) {
  const { theme, anchors } = character;
  const spriteAnchors = anchors.handSprites;
  // 按人物 UI 基准宽度动态等比缩放双手与袖筒，确保粗细完全跟随人物身型
  const uiRatio = (anchors.bodyWidth || 256) / 256;

  if (wavePhase !== null) {
    drawWavingHand(ctx, character, sprites, spriteAnchors.type, wavePhase, uiRatio);
    return;
  }

  if (hideWorkingArms) {
    return;
  }

  if (hasFullArmSprites(character, sprites)) {
    renderFullArms(ctx, {
      character,
      sprites,
      leftHandPos,
      leftExtendedAmount,
      keyStrikePulse,
      mousePos,
      mouseButtons,
      activeKeyZone,
      isKeyDown,
      wheelImpulse,
      uiRatio,
      time,
      bodyOffsetX,
      bodyOffsetY,
      clickPulse,
      lastClickButton,
      keyStrikeCount,
      isHyper,
      mode
    });
    return;
  }

  // 1. 屏幕左侧 — 宠物右手（握鼠标）：从左侧泡芙袖自然跨越桌沿搭向 180° 翻转鼠标
  if (sprites?.handMouse) {
    const mouseAnchor = anchors.mouseShoulder || anchors.leftShoulder;
    const isPressed = Boolean(mouseButtons.l || mouseButtons.r);
    const clickDrop = isPressed ? 1.8 : 0;
    const targetX = mousePos.x;
    const targetY = mousePos.y + clickDrop;

    drawBridgedArm(ctx, sprites.handMouse, spriteAnchors.mouse, {
      theme,
      anchorX: mouseAnchor.x,
      anchorY: mouseAnchor.y,
      targetX,
      targetY,
      scale: spriteAnchors.mouse.scale * uiRatio,
      squash: isPressed ? 0.065 : 0,
      angleFactor: 0.55,
      maxAngleDelta: 0.24,
      extraRotate: (mousePos.tilt || 0) * 0.5,
      alpha: 1
    });
  }

  // 2. 屏幕右侧 — 宠物左手（敲键盘）：闲置缩回桌沿隐藏，按键时从右侧泡芙袖跨桌伸出敲击
  const ext = clamp(leftExtendedAmount, 0, 1);
  if (ext > 0.08 && sprites?.handType) {
    const typeAnchor = anchors.typeShoulder || anchors.rightShoulder;
    const tapLift = Math.sin(ext * Math.PI) * 5;
    const targetX = leftHandPos.x;
    const targetY = leftHandPos.y - tapLift + keyStrikePulse * 2.5;
    const handScale = lerp(0.88, 1.0, ext) * spriteAnchors.type.scale * uiRatio;

    drawBridgedArm(ctx, sprites.handType, spriteAnchors.type, {
      theme,
      anchorX: typeAnchor.x,
      anchorY: typeAnchor.y,
      targetX,
      targetY,
      scale: handScale,
      squash: keyStrikePulse * 0.12,
      angleFactor: 0.4,
      maxAngleDelta: 0.22,
      extraRotate: 0.05 + keyStrikePulse * 0.05,
      alpha: Math.min(1, (ext - 0.08) / 0.25)
    });
  }
}

/**
 * 仅用于接触阴影裁剪的桌面顶面区域，避免手臂阴影悬浮到桌面以上的空气中
 */
function clipToDeskTopSurface(ctx) {
  ctx.beginPath();
  ctx.moveTo(52, 276);
  ctx.quadraticCurveTo(210, 242, 368, 276);
  ctx.lineTo(380, 355);
  ctx.lineTo(40, 355);
  ctx.closePath();
  ctx.clip();
}

/**
 * 绘制一体跨桌沿前景臂（桌面接触 AO 软影 + 肩袖顺滑桥接袖管 + 手部透明精灵）
 */
function drawBridgedArm(ctx, img, cfg, {
  theme,
  anchorX,
  anchorY,
  targetX,
  targetY,
  scale,
  squash = 0,
  angleFactor = 0.4,
  maxAngleDelta = 0.22,
  extraRotate = 0,
  alpha = 1
}) {
  const srcAngle = Math.atan2(cfg.palmY - cfg.pivotY, cfg.palmX - cfg.pivotX);
  const dstAngle = Math.atan2(targetY - anchorY, targetX - anchorX);
  const rawDelta = normalizeAngle(dstAngle - srcAngle);
  const angleDelta = clamp(rawDelta * angleFactor, -maxAngleDelta, maxAngleDelta) + extraRotate;

  const sx = scale * (1 + squash * 0.4);
  const sy = scale * (1 - squash * 0.72);
  const cos = Math.cos(angleDelta);
  const sin = Math.sin(angleDelta);

  const toWorld = (lx, ly) => {
    const px = lx * sx;
    const py = ly * sy;
    return {
      x: targetX + px * cos - py * sin,
      y: targetY + px * sin + py * cos
    };
  };

  ctx.save();
  ctx.globalAlpha = alpha;

  // 若配置了 sleeveCap 端点，构建从角色肩部泡芙袖口到贴图袖端的一体化顺滑袖桥与桌面阴影
  if (cfg.sleeveCap && theme) {
    const { a, b, taper = 0.80 } = cfg.sleeveCap;
    const cuffA = toWorld(a[0] - cfg.palmX, a[1] - cfg.palmY);
    const cuffB = toWorld(b[0] - cfg.palmX, b[1] - cfg.palmY);
    const cuffMidX = (cuffA.x + cuffB.x) * 0.5;
    const cuffMidY = (cuffA.y + cuffB.y) * 0.5;

    // 计算与肩端连线垂直的肩袖收口两端，向肩部温柔收窄为圆润泡泡袖
    const cuffVecX = cuffB.x - cuffA.x;
    const cuffVecY = cuffB.y - cuffA.y;
    const halfCuffW = Math.hypot(cuffVecX, cuffVecY) * 0.5;
    const shoulderHalfW = halfCuffW * Math.min(0.68, taper);

    const dirX = cuffMidX - anchorX;
    const dirY = cuffMidY - anchorY;
    const dirLen = Math.max(1, Math.hypot(dirX, dirY));
    const ux = dirX / dirLen;
    const uy = dirY / dirLen;
    // 垂直向量选与 cuffVec 同向一侧，彻底避免交叉自相交
    let nx = -uy;
    let ny = ux;
    if (nx * cuffVecX + ny * cuffVecY < 0) {
      nx = -nx;
      ny = -ny;
    }

    const shA = { x: anchorX - nx * shoulderHalfW, y: anchorY - ny * shoulderHalfW };
    const shB = { x: anchorX + nx * shoulderHalfW, y: anchorY + ny * shoulderHalfW };
    const shApex = { x: anchorX - ux * (shoulderHalfW * 0.85), y: anchorY - uy * (shoulderHalfW * 0.85) };

    // 微调入袖重叠 1.8px 消除接缝发丝隙
    const inCuffA = { x: cuffA.x + ux * 1.8, y: cuffA.y + uy * 1.8 };
    const inCuffB = { x: cuffB.x + ux * 1.8, y: cuffB.y + uy * 1.8 };

    // A. 桌面接触柔和阴影（严格裁切于桌面内侧）
    ctx.save();
    clipToDeskTopSurface(ctx);
    ctx.fillStyle = `rgba(22, 32, 68, ${0.13 * alpha})`;
    ctx.beginPath();
    ctx.moveTo(shA.x + 1.5, shA.y + 4);
    ctx.lineTo(inCuffA.x + 1.5, inCuffA.y + 4.5);
    ctx.lineTo(inCuffB.x + 1.5, inCuffB.y + 4.5);
    ctx.lineTo(shB.x + 1.5, shB.y + 4);
    ctx.closePath();
    ctx.fill();

    // 手掌下方椭圆柔影
    ctx.beginPath();
    ctx.ellipse(targetX + 1.5, targetY + 4, 15 * (scale / 0.2), 7.5 * (scale / 0.2), angleDelta * 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // B. 跨桌沿无缝圆润袖桥填充 + 外轮廓双边线（顶部以贝塞尔圆弧收进肩部）
    const ctrlA = { x: lerp(shA.x, inCuffA.x, 0.48) - nx * 1.6, y: lerp(shA.y, inCuffA.y, 0.48) - ny * 1.6 };
    const ctrlB = { x: lerp(shB.x, inCuffB.x, 0.48) + nx * 1.6, y: lerp(shB.y, inCuffB.y, 0.48) + ny * 1.6 };

    ctx.beginPath();
    ctx.moveTo(shA.x, shA.y);
    ctx.quadraticCurveTo(ctrlA.x, ctrlA.y, inCuffA.x, inCuffA.y);
    ctx.lineTo(inCuffB.x, inCuffB.y);
    ctx.quadraticCurveTo(ctrlB.x, ctrlB.y, shB.x, shB.y);
    ctx.quadraticCurveTo(shApex.x, shApex.y, shA.x, shA.y);
    ctx.closePath();
    ctx.fillStyle = theme.sleeveMain;
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(inCuffA.x, inCuffA.y);
    ctx.quadraticCurveTo(ctrlA.x, ctrlA.y, shA.x, shA.y);
    ctx.quadraticCurveTo(shApex.x, shApex.y, shB.x, shB.y);
    ctx.quadraticCurveTo(ctrlB.x, ctrlB.y, inCuffB.x, inCuffB.y);
    ctx.lineWidth = Math.max(1.1, 4.2 * scale);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = theme.outline;
    ctx.stroke();

    // 在肩头处叠加一小圈泡芙袖高光与蕾丝暗边，让衔接像是从衣服肩头生长出来
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(anchorX, anchorY, shoulderHalfW * 1.05, shoulderHalfW * 0.72, Math.atan2(uy, ux) + Math.PI * 0.5, 0, Math.PI * 2);
    ctx.fillStyle = theme.sleeveDark;
    ctx.globalAlpha = alpha * 0.35;
    ctx.fill();
    ctx.restore();
  }

  // C. 手部与蕾丝蝴蝶结透明精灵图
  ctx.translate(targetX, targetY);
  ctx.rotate(angleDelta);
  ctx.scale(sx, sy);
  ctx.drawImage(img, -cfg.palmX, -cfg.palmY);
  ctx.restore();
}

function renderFullArms(ctx, {
  character,
  sprites,
  leftHandPos,
  leftExtendedAmount,
  keyStrikePulse,
  mousePos,
  mouseButtons,
  isKeyDown,
  wheelImpulse,
  uiRatio,
  time,
  bodyOffsetX = 0,
  bodyOffsetY = 0,
  clickPulse = 0,
  lastClickButton = null,
  keyStrikeCount = 0,
  isHyper = false,
  mode = 'ACTIVE'
}) {
  const { theme, anchors } = character;
  const fullArms = anchors.fullArms;
  // 肩部随主体呼吸/弹跳/打盹轻量微同步，确保身体与双臂连接自然一体
  const shDx = clamp(bodyOffsetX * 0.35, -3.5, 3.5);
  const shDy = clamp(bodyOffsetY * 0.42, -3.0, 4.0);

  // 1. 屏幕左侧 — 宠物右手（完整两节袖握鼠标）：肩轴紧贴，桌面内收跟随与左右键点击反馈
  const mouseCfg = fullArms.mouse;
  if (mouseCfg && sprites.armMouseIdle) {
    const mdx = clamp((mousePos?.x ?? MOUSEPAD_CENTER.x) - MOUSEPAD_CENTER.x, -12, 12);
    const mdy = clamp((mousePos?.y ?? MOUSEPAD_CENTER.y) - MOUSEPAD_CENTER.y, -6, 6);
    const pulseClick = clamp(clickPulse || 0, 0, 1);
    const isLeft = Boolean(mouseButtons?.l) || (pulseClick > 0.35 && lastClickButton === 'l');
    const isRight = Boolean(mouseButtons?.r) || (pulseClick > 0.35 && lastClickButton === 'r');
    const isPressed = isLeft || isRight;
    const mouseImg = isPressed && sprites.armMouseClick ? sprites.armMouseClick : sprites.armMouseIdle;

    const shadow = mouseCfg.shadow;
    drawArmContactShadow(
      ctx,
      shadow.cx + mdx * 0.75,
      shadow.cy + mdy * 0.65,
      shadow.rx,
      shadow.ry,
      shadow.deg
    );

    const ripple = mouseCfg.rippleCenter;
    if (isPressed && ripple) {
      const rx = ripple.x + mdx * 0.75;
      const ry = ripple.y + mdy * 0.65;
      const ringScale = 1 + (1 - pulseClick) * 0.32;
      const ringAlpha = Math.max(0.55, pulseClick * 0.88);
      if (isLeft) {
        ctx.save();
        ctx.strokeStyle = theme?.mouseAccent || '#38BDF8';
        ctx.globalAlpha = ringAlpha;
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.ellipse(rx, ry, 8.5 * ringScale, 6.0 * ringScale, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      if (isRight) {
        ctx.save();
        ctx.fillStyle = theme?.rightClickGlow || 'rgba(244, 114, 182, 0.32)';
        ctx.beginPath();
        ctx.ellipse(rx - 4.0, ry, 5.5, 4.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = theme?.rightClickColor || '#F472B6';
        ctx.globalAlpha = ringAlpha;
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.ellipse(rx - 2.0, ry, 8.5 * ringScale, 6.0 * ringScale, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    const wheelY = wheelImpulse * 1.1;
    const wheelRot = wheelImpulse * 1.4;
    const baseScale = mouseCfg.scale * uiRatio;
    drawSpriteTransform(ctx, mouseImg, {
      destX: mouseCfg.destX + shDx + mdx * 0.28,
      destY: mouseCfg.destY + shDy + mdy * 0.25 + (isPressed ? 1.0 : 0) + wheelY,
      scaleX: baseScale * (isPressed ? 1.015 : 1),
      scaleY: baseScale * (1 + mdy * 0.008) * (isPressed ? 0.978 : 1),
      pivotX: mouseCfg.pivotX,
      pivotY: mouseCfg.pivotY,
      angleDeg: (isPressed ? mouseCfg.clickRotDeg : mouseCfg.baseRotDeg) - mdx * 0.72 + wheelRot
    });
  }

  // 2. 屏幕右侧 — 宠物左手（待机往左搭桌 ↔ 按键切换完整拍键整臂带压扁回弹）
  const ext = clamp(leftExtendedAmount, 0, 1);
  const isTypingActive = Boolean(isKeyDown) || ext > 0.15;

  if (!isTypingActive && fullArms.typeHover && sprites.armTypeHover) {
    const hoverCfg = fullArms.typeHover;
    const isDoze = mode === 'DOZE';
    const idleSway = isDoze ? Math.sin(time * 1.1) * 0.45 : Math.sin(time * 2.2) * 0.7;
    const dozeDrop = isDoze ? 1.2 : 0;
    const shadow = hoverCfg.shadow;
    drawArmContactShadow(ctx, shadow.cx, shadow.cy, shadow.rx, shadow.ry, shadow.deg);

    const baseScale = hoverCfg.scale * uiRatio;
    drawSpriteTransform(ctx, sprites.armTypeHover, {
      destX: hoverCfg.destX + shDx,
      destY: hoverCfg.destY + shDy + dozeDrop,
      scaleX: baseScale,
      scaleY: baseScale,
      pivotX: hoverCfg.pivotX,
      pivotY: hoverCfg.pivotY,
      angleDeg: hoverCfg.baseRotDeg + idleSway
    });
  } else if (isTypingActive && fullArms.typeTap && sprites.armTypeTap) {
    const tapCfg = fullArms.typeTap;
    const zoneDx = clamp(((leftHandPos?.x ?? 268) - 268) / 24, -1, 1);
    const zoneDy = clamp(((leftHandPos?.y ?? 282) - 282) / 12, -1, 1);
    const polarity = keyStrikeCount % 2 === 0 ? 1 : -1;
    const pulse = clamp(keyStrikePulse || 0, 0, 1);
    const strikeSnap = Math.sin(pulse * Math.PI);
    const energy = isHyper ? 1.22 : 1.0;
    const easeExt = 1 - Math.pow(1 - ext, 2);
    const liftY = -(1 - easeExt) * 3.2;
    const squash = pulse * 0.068 * energy;

    const shadow = tapCfg.shadow;
    drawArmContactShadow(
      ctx,
      shadow.cx + zoneDx * 7,
      shadow.cy + zoneDy * 2,
      shadow.rx,
      shadow.ry,
      shadow.deg
    );

    const baseScale = tapCfg.scale * uiRatio;
    drawSpriteTransform(ctx, sprites.armTypeTap, {
      destX: tapCfg.destX + shDx + zoneDx * 2.8,
      destY: tapCfg.destY + shDy + zoneDy * 1.6 + liftY + pulse * 2.4 * energy,
      scaleX: baseScale * (1 + squash * 0.45),
      scaleY: baseScale * (1 - squash * 0.72),
      pivotX: tapCfg.pivotX,
      pivotY: tapCfg.pivotY,
      angleDeg: tapCfg.baseRotDeg - zoneDx * 7.5 + (pulse * 1.8 + polarity * strikeSnap * 2.2) * energy
    });
  }
}

function drawArmContactShadow(ctx, cx, cy, rx, ry, deg, alpha = 1) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate((deg * Math.PI) / 180);
  ctx.scale(rx, ry);
  const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  grad.addColorStop(0, `rgba(24, 38, 74, ${0.20 * alpha})`);
  grad.addColorStop(1, 'rgba(24, 38, 74, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, 1, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawSpriteTransform(ctx, img, { destX, destY, scaleX, scaleY, pivotX, pivotY, angleDeg }) {
  ctx.save();
  ctx.translate(destX, destY);
  ctx.rotate((angleDeg * Math.PI) / 180);
  ctx.scale(scaleX, scaleY);
  ctx.drawImage(img, -pivotX, -pivotY);
  ctx.restore();
}

function drawWavingHand(ctx, character, sprites, typeCfg, wavePhase, uiRatio = 1) {
  const waveImg = sprites?.handType || sprites?.armTypeTap;
  if (!waveImg) {
    return;
  }
  const { anchors } = character;
  const start = anchors.stretchRightShoulder || anchors.rightShoulder;
  const swing = Math.sin(wavePhase * Math.PI * 6);
  const useFullTap = !sprites?.handType && Boolean(anchors.fullArms?.typeTap);
  const tapCfg = useFullTap ? anchors.fullArms.typeTap : typeCfg;
  const s = (tapCfg?.scale || 0.2) * uiRatio * 0.92;
  const pivotX = tapCfg?.pivotX ?? 71;
  const pivotY = tapCfg?.pivotY ?? 40;

  ctx.save();
  ctx.translate(start.x + 12, start.y + 4);
  ctx.rotate(-1.45 + swing * 0.24);
  ctx.scale(s, s);
  ctx.drawImage(waveImg, -pivotX, -pivotY);
  ctx.restore();
}

function normalizeAngle(rad) {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}
