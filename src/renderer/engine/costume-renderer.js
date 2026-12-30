/**
 * TapMate v4.2 魔法叠层变装配件库（工作态 & 全身自由态双态通用跟随）。
 * 数据模型预留 outfits: {} 整套换衣插槽，便于后续扩展整套皮肤。
 */

export const COSTUME_IDS = ['none', 'headphones', 'sunglasses', 'crown', 'beret', 'nightcap'];
export const RANDOM_COSTUME_POOL = ['headphones', 'sunglasses', 'crown', 'beret', 'nightcap'];

export const COSTUME_LABELS = {
  none: '原版女仆',
  headphones: '3D 音乐耳机',
  sunglasses: '酷炫墨镜',
  crown: '星光小皇冠',
  beret: '海军贝雷帽',
  nightcap: '星月睡帽'
};

/**
 * 在当前坐标系中，以 (anchorX, anchorY) 为头部基准中心绘制指定变装配件。
 * 支持传入 Seedream 5.5 高精贴图 (costumeSprite) 与角色+姿态专属锚点 (costumePlacement)，
 * 未传贴图时自动回退至矢量绘制以兼容无 DOM 单元测试与自定义角色。
 */
export function drawCostumeAccessory(ctx, costumeId, {
  anchorX = 0,
  anchorY = 0,
  scale = 1,
  eyeAnchor = null,
  time = 0,
  theme = {},
  sway = 0,
  costumeSprite = null,
  costumePlacement = null,
  nightCapSprite = null,
  nightCapPlacement = null
} = {}) {
  if (!costumeId || costumeId === 'none') return;
  const sprite = costumeSprite || (costumeId === 'nightcap' ? nightCapSprite : null);
  const placement = costumePlacement || (costumeId === 'nightcap' ? nightCapPlacement : null);

  ctx.save();
  if (sprite && placement) {
    drawSpriteAccessory(ctx, costumeId, sprite, placement, { time, theme, sway });
  } else if (costumeId === 'sunglasses' && eyeAnchor) {
    ctx.translate(eyeAnchor.x, eyeAnchor.y);
    ctx.scale(eyeAnchor.scale ?? scale, eyeAnchor.scale ?? scale);
    drawSunglasses(ctx, time, theme, 0);
  } else {
    ctx.translate(anchorX, anchorY);
    ctx.scale(scale, scale);
    switch (costumeId) {
      case 'headphones':
        drawHeadphones(ctx, time, theme);
        break;
      case 'sunglasses':
        drawSunglasses(ctx, time, theme, 32);
        break;
      case 'crown':
        drawCrown(ctx, time, theme);
        break;
      case 'beret':
        drawBeret(ctx, time, theme, sway);
        break;
      case 'nightcap':
        drawNightCapAccessory(ctx, time, theme, sway, sprite, placement);
        break;
      default:
        break;
    }
  }

  ctx.restore();
}

/**
 * 统一绘制高精原画级变装贴图，并按配件种类叠加精致微动画（星芒闪烁/律动微弹/轻盈摇曳）。
 */
function drawSpriteAccessory(ctx, costumeId, sprite, placement, { time = 0, theme = {}, sway = 0 } = {}) {
  const w = placement.w ?? 140;
  const h = placement.h ?? w;
  const px = placement.pivotX ?? 0.5;
  const py = placement.pivotY ?? 0.5;
  let dy = 0;
  let rot = placement.rot ?? 0;
  let sx = 1;
  let sy = 1;

  if (costumeId === 'nightcap') {
    dy = Math.sin(time * 2.1) * 1.4;
    rot += sway * 0.08 + Math.sin(time * 2.0) * 0.022;
  } else if (costumeId === 'beret') {
    dy = Math.sin(time * 2.0) * 1.1;
    rot += sway * 0.06 + Math.sin(time * 1.8) * 0.018;
  } else if (costumeId === 'crown') {
    dy = Math.sin(time * 2.6) * 1.3;
    rot += sway * 0.04 + Math.sin(time * 2.2) * 0.016;
  } else if (costumeId === 'headphones') {
    const beat = Math.sin(time * 5.2) * 0.012;
    sx = 1 + beat;
    sy = 1 - beat * 0.6;
    rot += sway * 0.03;
  } else if (costumeId === 'sunglasses') {
    rot += sway * 0.03;
  }

  ctx.save();
  ctx.translate((placement.x ?? 0), (placement.y ?? 0) + dy);
  ctx.rotate(rot);
  ctx.scale(sx, sy);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(sprite, -w * px, -h * py, w, h);

  if (costumeId === 'crown') {
    const twinkle = 0.35 + Math.max(0, Math.sin(time * 5.2)) * 0.65;
    ctx.globalAlpha = twinkle;
    ctx.fillStyle = '#FFFFFF';
    drawTinyFourPointStar(ctx, w * 0.32, -h * 0.54, 4.8);
    ctx.globalAlpha = 0.4 + Math.max(0, Math.sin(time * 4.4 + 1.8)) * 0.6;
    drawTinyFourPointStar(ctx, -w * 0.34, -h * 0.42, 3.4);
  } else if (costumeId === 'sunglasses') {
    const glint = (time * 0.55) % 1;
    if (glint < 0.24) {
      const a = Math.sin((glint / 0.24) * Math.PI);
      ctx.globalAlpha = a * 0.85;
      ctx.fillStyle = '#FFFFFF';
      drawTinyFourPointStar(ctx, -w * 0.26, -h * 0.08, 4.8 * a + 1);
    }
  } else if (costumeId === 'headphones') {
    const glow = 0.18 + Math.sin(time * 5.2) * 0.14;
    ctx.globalAlpha = glow;
    ctx.fillStyle = theme.mouseAccent || '#38BDF8';
    ctx.beginPath();
    ctx.arc(-w * 0.39, h * 0.08, 5.5, 0, Math.PI * 2);
    ctx.arc(w * 0.39, h * 0.08, 5.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawTinyFourPointStar(ctx, x, y, r) {
  const ir = r * 0.28;
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.lineTo(x + ir, y - ir);
  ctx.lineTo(x + r, y);
  ctx.lineTo(x + ir, y + ir);
  ctx.lineTo(x, y + r);
  ctx.lineTo(x - ir, y + ir);
  ctx.lineTo(x - r, y);
  ctx.lineTo(x - ir, y - ir);
  ctx.closePath();
  ctx.fill();
}

function drawHeadphones(ctx, time, theme) {
  const accent = theme.mouseAccent || '#38BDF8';
  const outline = theme.outline || '#232E54';
  const pulse = 0.78 + Math.sin(time * 5.2) * 0.22;

  // 头梁（立体圆弧，贴合发箍上方）
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(0, -8, 62, Math.PI * 1.12, Math.PI * 1.88);
  ctx.lineWidth = 11;
  ctx.strokeStyle = outline;
  ctx.stroke();
  ctx.lineWidth = 7.5;
  ctx.strokeStyle = '#F8FAFC';
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, -10, 62, Math.PI * 1.24, Math.PI * 1.76);
  ctx.lineWidth = 3.2;
  ctx.strokeStyle = accent;
  ctx.stroke();

  // 左右发光软皮耳罩
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(side * 58, 12);
    ctx.rotate(side * -0.14);

    // 软垫内圈
    ctx.fillStyle = '#334155';
    ctx.strokeStyle = outline;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.roundRect(-side * 4 - 8, -22, 16, 44, 8);
    ctx.fill();
    ctx.stroke();

    // 珍珠白外壳
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.roundRect(side * 2 - 11, -19, 22, 38, 10);
    ctx.fill();
    ctx.stroke();

    // 发光律动 LED 环
    ctx.strokeStyle = accent;
    ctx.lineWidth = 3.2;
    ctx.globalAlpha = pulse;
    ctx.beginPath();
    ctx.ellipse(side * 5, 0, 5.5, 11, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.restore();
  }
}

function drawSunglasses(ctx, time, theme, yOffset = 32) {
  const outline = theme.outline || '#1E293B';
  const glint = ((time * 0.7) % 1);
  // 以双眼正中心 (0, yOffset) 为基准绘制，左右镜片刚好稳稳罩住萌系大眼
  ctx.save();
  ctx.translate(0, yOffset);

  // 镜架横梁与两侧镜腿
  ctx.strokeStyle = outline;
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.moveTo(-48, -5);
  ctx.lineTo(-42, -4);
  ctx.moveTo(-8, -3);
  ctx.quadraticCurveTo(0, -8, 8, -3);
  ctx.moveTo(42, -4);
  ctx.lineTo(48, -5);
  ctx.stroke();

  // 左右微酷渐变镜片（圆润梯形贴合二次元眼眶，居中对称）
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(side * 25, 0);
    ctx.beginPath();
    ctx.moveTo(-19, -11);
    ctx.quadraticCurveTo(0, -14, 19, -11);
    ctx.quadraticCurveTo(21, 12, 0, 14);
    ctx.quadraticCurveTo(-21, 12, -19, -11);
    ctx.closePath();

    const grad = ctx.createLinearGradient(-16, -12, 16, 16);
    grad.addColorStop(0, '#0F172A');
    grad.addColorStop(0.55, '#1E293B');
    grad.addColorStop(1, '#334155');
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.lineWidth = 2.6;
    ctx.strokeStyle = outline;
    ctx.stroke();

    // 斜向高光扫光
    ctx.clip();
    const gx = -28 + glint * 64;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.34)';
    ctx.beginPath();
    ctx.moveTo(gx, -16);
    ctx.lineTo(gx + 9, -16);
    ctx.lineTo(gx - 4, 18);
    ctx.lineTo(gx - 13, 18);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

function drawCrown(ctx, time, theme) {
  const outline = theme.outline || '#78350F';
  const gemColor = theme.mouseAccent || '#38BDF8';
  const bob = Math.sin(time * 2.8) * 1.4;
  ctx.save();
  ctx.translate(10, -56 + bob);
  ctx.rotate(0.16 + Math.sin(time * 2.0) * 0.03);

  // 皇冠主体
  ctx.beginPath();
  ctx.moveTo(-24, 10);
  ctx.lineTo(-27, -14);
  ctx.lineTo(-11, -2);
  ctx.lineTo(0, -22);
  ctx.lineTo(11, -2);
  ctx.lineTo(27, -14);
  ctx.lineTo(24, 10);
  ctx.closePath();

  const grad = ctx.createLinearGradient(0, -22, 0, 10);
  grad.addColorStop(0, '#FEF08A');
  grad.addColorStop(0.55, '#FACC15');
  grad.addColorStop(1, '#EAB308');
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.lineWidth = 2.3;
  ctx.strokeStyle = outline;
  ctx.stroke();

  // 顶部小珍珠
  for (const [px, py] of [[-27, -14], [0, -22], [27, -14]]) {
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(px, py, 3.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // 中央蓝宝石
  ctx.fillStyle = gemColor;
  ctx.beginPath();
  ctx.ellipse(0, 1, 4.5, 6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = '#FFFFFF';
  ctx.stroke();

  // 闪烁小星芒
  const twinkle = 0.55 + Math.sin(time * 6.4) * 0.45;
  ctx.globalAlpha = twinkle;
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.arc(16, -24, 2.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawBeret(ctx, time, theme, sway = 0) {
  const outline = theme.outline || '#1E293B';
  const main = theme.sleeveMain || '#2B3A67';
  const accent = theme.bowColor || '#38BDF8';
  ctx.save();
  ctx.translate(-8, -50);
  ctx.rotate(-0.18 + sway * 0.08 + Math.sin(time * 1.9) * 0.02);

  // 贝雷帽软糯主体
  ctx.beginPath();
  ctx.moveTo(-48, 8);
  ctx.bezierCurveTo(-56, -24, 42, -32, 46, -2);
  ctx.quadraticCurveTo(8, 16, -48, 8);
  ctx.closePath();
  ctx.fillStyle = main;
  ctx.fill();
  ctx.lineWidth = 2.6;
  ctx.strokeStyle = outline;
  ctx.stroke();

  // 顶部小揪揪
  ctx.beginPath();
  ctx.ellipse(4, -22, 4, 7, 0.25, 0, Math.PI * 2);
  ctx.fillStyle = main;
  ctx.fill();
  ctx.stroke();

  // 边沿金线与主题蝴蝶结
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.ellipse(26, 2, 7.5, 5, 0.2, 0, Math.PI * 2);
  ctx.ellipse(36, 0, 7.5, 5, -0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 1.8;
  ctx.strokeStyle = outline;
  ctx.stroke();
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.arc(31, 1, 2.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawNightCapAccessory(ctx, time, theme, sway = 0, sprite = null, placement = null) {
  const bob = Math.sin(time * 2.1) * 1.4;
  if (sprite) {
    // 使用 Seedream 5.5 高精原画丝绒星月睡帽贴图
    // 以白色羊羔绒帽口中心 (pivotX, pivotY) 为旋转与定位原点，避免右下毛球拖偏视觉重心
    if (placement) {
      const w = placement.w ?? 160;
      const h = placement.h ?? w;
      const px = placement.pivotX ?? 0.355;
      const py = placement.pivotY ?? 0.635;
      const rot = (placement.rot ?? -0.14) + sway * 0.08 + Math.sin(time * 2.0) * 0.022;
      ctx.save();
      ctx.translate(placement.x ?? 0, (placement.y ?? -250) + bob);
      ctx.rotate(rot);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(sprite, -w * px, -h * py, w, h);
      ctx.restore();
      return;
    }
    const w = 148;
    const h = 148;
    ctx.save();
    ctx.translate(12, -48 + bob);
    ctx.rotate(-0.02 + sway * 0.08 + Math.sin(time * 2.0) * 0.024);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(sprite, -w * 0.5, -h * 0.5, w, h);
    ctx.restore();
    return;
  }

  const outline = theme.outline || '#232E54';
  const accent = theme.mouseAccent || '#38BDF8';
  ctx.save();
  ctx.translate(14, -52);
  ctx.rotate(0.24 + sway * 0.09 + Math.sin(time * 2.1) * 0.03);

  ctx.beginPath();
  ctx.moveTo(-36, 12);
  ctx.quadraticCurveTo(-10, -34, 34, -18);
  ctx.quadraticCurveTo(18, 6, 28, 16);
  ctx.closePath();
  ctx.fillStyle = accent;
  ctx.fill();
  ctx.lineWidth = 2.4;
  ctx.strokeStyle = outline;
  ctx.stroke();

  // 奶白绒毛边
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.roundRect(-38, 8, 68, 12, 6);
  ctx.fill();
  ctx.stroke();

  // 晃动毛球
  const pomY = -18 + Math.sin(time * 3.8) * 2.5;
  ctx.beginPath();
  ctx.arc(36, pomY, 8.5, 0, Math.PI * 2);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}
