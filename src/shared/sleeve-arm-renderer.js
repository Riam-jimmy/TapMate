(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.SleeveArmRenderer = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const SLEEVE_STYLES = [
    { id: 'tshirt', label: '👕 短袖 T 恤', desc: '短袖圆口配肉感暖肤前臂与小手' },
    { id: 'hoodie', label: '🧥 宽松卫衣', desc: '软萌长袖套与罗纹收口' },
    { id: 'puff', label: '🎀 泡芙女仆袖', desc: '蓬松泡泡袖配白蕾丝与蝴蝶结' },
    { id: 'shirt', label: '👔 衬衫校服', desc: '翻折衬衣袖口与立体小纽扣' },
    { id: 'paw', label: '🐾 毛绒萌爪', desc: '兽娘毛绒袖套与粉色小肉垫' }
  ];

  const VALID_STYLE_SET = new Set(SLEEVE_STYLES.map((s) => s.id));
  const HEX_RE = /^#[0-9a-fA-F]{6}$/;

  const DEFAULT_SMOOTH_PALETTE = {
    sleeveMain: '#60A5FA',
    sleeveLight: '#93C5FD',
    sleeveDark: '#3B82F6',
    sleeveTrim: '#FFFFFF',
    skin: '#FFE8DD',
    skinShade: '#F6BEB2',
    outline: '#2B3A67',
    bowColor: '#F472B6'
  };

  function clamp(val, min, max) {
    if (!Number.isFinite(val)) return min;
    return Math.max(min, Math.min(max, val));
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function sanitizeHex(val, fallback) {
    const s = String(val || '').trim();
    return HEX_RE.test(s) ? s.toUpperCase() : fallback;
  }

  function adjustHex(hex, factor) {
    const clean = sanitizeHex(hex, '#60A5FA');
    const r = parseInt(clean.slice(1, 3), 16);
    const g = parseInt(clean.slice(3, 5), 16);
    const b = parseInt(clean.slice(5, 7), 16);
    const toHex = (n) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0').toUpperCase();
    if (factor >= 0) {
      return `#${toHex(lerp(r, 255, factor))}${toHex(lerp(g, 255, factor))}${toHex(lerp(b, 255, factor))}`;
    }
    const dark = -factor;
    return `#${toHex(lerp(r, 20, dark))}${toHex(lerp(g, 26, dark))}${toHex(lerp(b, 48, dark))}`;
  }

  function normalizeSmoothData(raw = {}) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const styleRaw = String(src.sleeveStyle || 'hoodie').trim().toLowerCase();
    const sleeveStyle = VALID_STYLE_SET.has(styleRaw) ? styleRaw : 'hoodie';

    const rawPal = src.palette && typeof src.palette === 'object' ? src.palette : {};
    const sleeveMain = sanitizeHex(rawPal.sleeveMain, DEFAULT_SMOOTH_PALETTE.sleeveMain);
    const skin = sanitizeHex(rawPal.skin, DEFAULT_SMOOTH_PALETTE.skin);

    return {
      version: 1,
      sleeveStyle,
      bodyOffsetY: clamp(Number(src.bodyOffsetY ?? 0), -80, 80),
      bodyScale: clamp(Number(src.bodyScale ?? 1), 0.65, 1.5),
      armScale: clamp(Number(src.armScale ?? 1), 0.7, 1.35),
      shoulderSpread: clamp(Number(src.shoulderSpread ?? 0), -30, 30),
      palette: {
        sleeveMain,
        sleeveLight: sanitizeHex(rawPal.sleeveLight, adjustHex(sleeveMain, 0.28)),
        sleeveDark: sanitizeHex(rawPal.sleeveDark, adjustHex(sleeveMain, -0.32)),
        sleeveTrim: sanitizeHex(rawPal.sleeveTrim, DEFAULT_SMOOTH_PALETTE.sleeveTrim),
        skin,
        skinShade: sanitizeHex(rawPal.skinShade, adjustHex(skin, -0.14)),
        outline: sanitizeHex(rawPal.outline, DEFAULT_SMOOTH_PALETTE.outline),
        bowColor: sanitizeHex(rawPal.bowColor, DEFAULT_SMOOTH_PALETTE.bowColor)
      }
    };
  }

  function roundRectPoly(ctx, x, y, w, h, r) {
    const rad = Math.min(r, w * 0.5, h * 0.5);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.lineTo(x + w - rad, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
    ctx.lineTo(x + w, y + h - rad);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
    ctx.lineTo(x + rad, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
    ctx.lineTo(x, y + rad);
    ctx.quadraticCurveTo(x, y, x + rad, y);
    ctx.closePath();
  }

  function clipToDeskTop(ctx) {
    ctx.beginPath();
    ctx.moveTo(52, 276);
    ctx.quadraticCurveTo(210, 242, 368, 276);
    ctx.lineTo(380, 355);
    ctx.lineTo(40, 355);
    ctx.closePath();
    ctx.clip();
  }

  /**
   * 渲染模式 B 桌后半身主体立绘（严格裁切桌面以下区域防止穿帮）
   */
  function renderSmoothBody(ctx, {
    character,
    sprites = null,
    expression = 'neutral',
    mode = 'ACTIVE',
    bodyOffsetX = 0,
    bodyOffsetY = 0,
    scaleX = 1,
    scaleY = 1,
    rotation = 0,
    clipToDesk = true
  } = {}) {
    if (!ctx || !character || !sprites) return;
    const sd = normalizeSmoothData(character.smoothData);

    let img = sprites.neutralArmless || sprites.neutral;
    if (mode === 'STRETCH') {
      img = sprites.stretch || img;
    } else if (mode === 'YAWN' || mode === 'FEED' || expression === 'yawn') {
      img = sprites.yawnArmless || sprites.yawn || img;
    } else if (expression === 'daze' || mode === 'DIZZY' || mode === 'DAZE') {
      img = sprites.dazeArmless || sprites.daze || img;
    } else if (expression === 'blink' || mode === 'DOZE') {
      img = sprites.blinkArmless || sprites.blink || img;
    }
    if (!img) return;

    const iw = img.naturalWidth || img.width || 384;
    const ih = img.naturalHeight || img.height || 384;
    const drawH = 246 * sd.bodyScale;
    const drawW = drawH * (iw / Math.max(1, ih));
    const centerX = 210 + bodyOffsetX;
    const bottomY = 290 + sd.bodyOffsetY + bodyOffsetY;

    ctx.save();
    if (clipToDesk) {
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(420, 0);
      ctx.lineTo(420, 314);
      ctx.quadraticCurveTo(210, 294, 0, 312);
      ctx.closePath();
      ctx.clip();
    }

    ctx.translate(centerX, bottomY);
    if (rotation) ctx.rotate(rotation);
    ctx.scale(scaleX, scaleY);
    ctx.drawImage(img, -drawW * 0.5, -drawH, drawW, drawH);
    ctx.restore();
  }

  /**
   * 依据 5 种服装袖型绘制高拟真 Q 版前臂 + 袖口细节 + 小手/肉垫
   */
  function drawStyledArm(ctx, {
    style = 'hoodie',
    palette,
    shoulderX,
    shoulderY,
    targetX,
    targetY,
    armScale = 1,
    side = 'mouse',
    squash = 0,
    isPressed = false,
    alpha = 1
  }) {
    const dx = targetX - shoulderX;
    const dy = targetY - shoulderY;
    const len = Math.max(18, Math.hypot(dx, dy));
    const angle = Math.atan2(dy, dx);
    const w = 13.5 * armScale;
    const outlineW = Math.max(1.8, 2.2 * armScale);

    // 1. 桌面接触投影（限定于桌面内侧）
    ctx.save();
    clipToDeskTop(ctx);
    ctx.globalAlpha = 0.14 * alpha;
    ctx.fillStyle = '#162044';
    ctx.beginPath();
    ctx.ellipse((shoulderX + targetX) * 0.5 + 1.5, (shoulderY + targetY) * 0.5 + 4, len * 0.52, w * 0.72, angle, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(targetX + 1, targetY + 4, w * 1.15, w * 0.62, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 2. 手臂与袖口主绘制（局部坐标：原点=肩部，+X 指向目标手掌）
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(shoulderX, shoulderY);
    ctx.rotate(angle);
    ctx.scale(1 + squash * 0.1, 1 - squash * 0.18);

    const drawSleeveSegment = (startX, endX, baseHalfW, endHalfW, fillColor) => {
      ctx.beginPath();
      ctx.moveTo(startX, -baseHalfW);
      ctx.quadraticCurveTo((startX + endX) * 0.5, -Math.max(baseHalfW, endHalfW) * 1.06, endX, -endHalfW);
      ctx.lineTo(endX, endHalfW);
      ctx.quadraticCurveTo((startX + endX) * 0.5, Math.max(baseHalfW, endHalfW) * 1.06, startX, baseHalfW);
      ctx.quadraticCurveTo(startX - baseHalfW * 0.75, 0, startX, -baseHalfW);
      ctx.closePath();
      ctx.fillStyle = fillColor;
      ctx.fill();
      ctx.lineWidth = outlineW;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.strokeStyle = palette.outline;
      ctx.stroke();
    };

    const drawSkinHand = (palmX, pawRadius) => {
      const rx = pawRadius * (1.08 + (isPressed ? 0.08 : 0));
      const ry = pawRadius * (0.94 - (isPressed ? 0.1 : 0));
      ctx.beginPath();
      ctx.ellipse(palmX, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.fillStyle = palette.skin;
      ctx.fill();
      ctx.lineWidth = outlineW;
      ctx.strokeStyle = palette.outline;
      ctx.stroke();

      // Q 版指缝微高光 & 软萌指头暗示
      ctx.beginPath();
      ctx.ellipse(palmX + rx * 0.18, -ry * 0.25, rx * 0.35, ry * 0.22, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.42)';
      ctx.fill();

      ctx.beginPath();
      const fingerY = side === 'mouse' ? -ry * 0.16 : ry * 0.14;
      ctx.moveTo(palmX + rx * 0.25, fingerY);
      ctx.lineTo(palmX + rx * 0.85, fingerY);
      ctx.lineWidth = Math.max(1.2, outlineW * 0.65);
      ctx.strokeStyle = palette.outline;
      ctx.stroke();
    };

    if (style === 'tshirt') {
      const sleeveEnd = len * 0.34;
      // 前臂裸肤段
      drawSleeveSegment(sleeveEnd * 0.65, len - w * 0.45, w * 0.78, w * 0.72, palette.skin);
      drawSkinHand(len, w * 0.82);
      // 短袖圆口
      drawSleeveSegment(0, sleeveEnd, w * 1.15, w * 1.05, palette.sleeveMain);
      // 短袖装饰边线
      ctx.beginPath();
      ctx.moveTo(sleeveEnd - 4, -w * 1.02);
      ctx.quadraticCurveTo(sleeveEnd - 1, 0, sleeveEnd - 4, w * 1.02);
      ctx.lineWidth = Math.max(1.8, 2.5 * armScale);
      ctx.strokeStyle = palette.sleeveTrim;
      ctx.stroke();
    } else if (style === 'puff') {
      const sleeveEnd = len - w * 0.68;
      // 蓬松泡泡袖主体
      ctx.beginPath();
      ctx.moveTo(0, -w * 1.12);
      ctx.bezierCurveTo(sleeveEnd * 0.35, -w * 1.48, sleeveEnd * 0.78, -w * 1.28, sleeveEnd, -w * 0.92);
      ctx.lineTo(sleeveEnd, w * 0.92);
      ctx.bezierCurveTo(sleeveEnd * 0.78, w * 1.28, sleeveEnd * 0.35, w * 1.48, 0, w * 1.12);
      ctx.quadraticCurveTo(-w * 0.72, 0, 0, -w * 1.12);
      ctx.closePath();
      ctx.fillStyle = palette.sleeveMain;
      ctx.fill();
      ctx.lineWidth = outlineW;
      ctx.strokeStyle = palette.outline;
      ctx.stroke();

      drawSkinHand(len, w * 0.8);

      // 白色花边袖口（小扇贝蕾丝）
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath();
        ctx.arc(sleeveEnd + 1, i * w * 0.48, w * 0.38, 0, Math.PI * 2);
        ctx.fillStyle = palette.sleeveTrim;
        ctx.fill();
        ctx.lineWidth = Math.max(1.4, outlineW * 0.75);
        ctx.strokeStyle = palette.outline;
        ctx.stroke();
      }
      // 小蝴蝶结
      const bowX = sleeveEnd - 3;
      const bowR = 3.8 * armScale;
      ctx.fillStyle = palette.bowColor;
      ctx.beginPath();
      ctx.ellipse(bowX - bowR * 0.7, -w * 0.85, bowR, bowR * 0.6, -0.4, 0, Math.PI * 2);
      ctx.ellipse(bowX + bowR * 0.7, -w * 0.85, bowR, bowR * 0.6, 0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (style === 'shirt') {
      const cuffStart = len - w * 1.2;
      drawSleeveSegment(0, cuffStart + 2, w * 0.98, w * 0.94, palette.sleeveMain);
      drawSkinHand(len, w * 0.8);
      // 翻折衬衣袖口
      roundRectPoly(ctx, cuffStart - 2, -w * 0.96, w * 0.68, w * 1.92, 3.5);
      ctx.fillStyle = palette.sleeveTrim;
      ctx.fill();
      ctx.lineWidth = outlineW * 0.9;
      ctx.strokeStyle = palette.outline;
      ctx.stroke();
      // 袖扣细节
      ctx.beginPath();
      ctx.arc(cuffStart + w * 0.28, w * 0.42, 2.2 * armScale, 0, Math.PI * 2);
      ctx.fillStyle = palette.bowColor;
      ctx.fill();
      ctx.stroke();
    } else if (style === 'paw') {
      const sleeveEnd = len - w * 0.6;
      drawSleeveSegment(0, sleeveEnd, w * 1.06, w * 1.1, palette.sleeveMain);
      // 蓬松绒毛环
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath();
        ctx.arc(sleeveEnd - 1, i * w * 0.5, w * 0.42, 0, Math.PI * 2);
        ctx.fillStyle = palette.sleeveTrim;
        ctx.fill();
        ctx.lineWidth = outlineW * 0.75;
        ctx.strokeStyle = palette.outline;
        ctx.stroke();
      }
      // 萌爪肉球圆掌
      const pawR = w * 0.94;
      ctx.beginPath();
      ctx.ellipse(len, 0, pawR * 1.05, pawR * 0.96, 0, 0, Math.PI * 2);
      ctx.fillStyle = palette.sleeveTrim;
      ctx.fill();
      ctx.lineWidth = outlineW;
      ctx.strokeStyle = palette.outline;
      ctx.stroke();

      // 粉色肉垫
      ctx.fillStyle = palette.bowColor;
      ctx.beginPath();
      ctx.ellipse(len - pawR * 0.08, 0, pawR * 0.36, pawR * 0.32, 0, 0, Math.PI * 2);
      ctx.fill();
      for (let t = -1; t <= 1; t++) {
        ctx.beginPath();
        ctx.arc(len + pawR * 0.45, t * pawR * 0.36, pawR * 0.16, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      // hoodie 默认：宽松卫衣长袖 + 罗纹收口
      const cuffStart = len - w * 1.18;
      drawSleeveSegment(0, cuffStart + 3, w * 1.08, w * 1.02, palette.sleeveMain);
      drawSkinHand(len, w * 0.8);
      roundRectPoly(ctx, cuffStart, -w * 0.96, w * 0.62, w * 1.92, 4);
      ctx.fillStyle = palette.sleeveDark;
      ctx.fill();
      ctx.lineWidth = outlineW * 0.88;
      ctx.strokeStyle = palette.outline;
      ctx.stroke();
      // 罗纹饰条
      ctx.beginPath();
      ctx.moveTo(cuffStart + w * 0.25, -w * 0.88);
      ctx.lineTo(cuffStart + w * 0.25, w * 0.88);
      ctx.lineWidth = 1.4;
      ctx.strokeStyle = palette.sleeveTrim;
      ctx.stroke();
    }

    ctx.restore();
  }

  /**
   * 渲染模式 B 60fps 物理跟鼠 + 分键区拍键手臂（或换班挥手）
   */
  function renderSmoothArms(ctx, {
    character,
    leftHandPos = { x: 258, y: 274 },
    leftExtendedAmount = 0,
    keyStrikePulse = 0,
    mousePos = { x: 151, y: 280 },
    mouseButtons = { l: false, r: false },
    clickPulse = 0,
    bodyOffsetX = 0,
    bodyOffsetY = 0,
    hideWorkingArms = false,
    wavePhase = null
  } = {}) {
    if (!ctx || !character) return;
    const sd = normalizeSmoothData(character.smoothData);
    const shDx = clamp(bodyOffsetX * 0.35, -4, 4);
    const shDy = clamp(bodyOffsetY * 0.42, -4, 5);
    const bodyYShift = sd.bodyOffsetY * 0.45;

    const leftShoulderX = 146 - sd.shoulderSpread + shDx;
    const leftShoulderY = 244 + bodyYShift + shDy;
    const rightShoulderX = 274 + sd.shoulderSpread + shDx;
    const rightShoulderY = 244 + bodyYShift + shDy;

    if (wavePhase !== null) {
      const waveAngle = Math.sin(wavePhase * Math.PI * 3.2) * 14;
      drawStyledArm(ctx, {
        style: sd.sleeveStyle,
        palette: sd.palette,
        shoulderX: rightShoulderX,
        shoulderY: rightShoulderY,
        targetX: rightShoulderX + 34 + waveAngle,
        targetY: rightShoulderY - 48,
        armScale: sd.armScale,
        side: 'type',
        squash: 0,
        alpha: 1
      });
      return;
    }

    if (hideWorkingArms) return;

    // 1. 画面左侧 — 角色右手：始终握在实时光标跟随鼠标上
    const isMouseDown = Boolean(mouseButtons?.l || mouseButtons?.r || clickPulse > 0.25);
    const mouseTargetY = (mousePos?.y ?? 280) + (isMouseDown ? 1.8 : 0);
    drawStyledArm(ctx, {
      style: sd.sleeveStyle,
      palette: sd.palette,
      shoulderX: leftShoulderX,
      shoulderY: leftShoulderY,
      targetX: mousePos?.x ?? 151,
      targetY: mouseTargetY,
      armScale: sd.armScale,
      side: 'mouse',
      squash: isMouseDown ? Math.max(0.45, clickPulse || 0.6) : 0,
      isPressed: isMouseDown,
      alpha: 1
    });

    // 2. 画面右侧 — 角色左手：敲键盘时伸出拍击对应键区，闲置时优雅收回桌后
    const ext = clamp(leftExtendedAmount, 0, 1);
    if (ext > 0.06) {
      const tapLift = Math.sin(ext * Math.PI) * 4.5;
      const targetX = lerp(rightShoulderX - 6, leftHandPos?.x ?? 258, ext);
      const targetY = lerp(rightShoulderY + 12, (leftHandPos?.y ?? 274) - tapLift + keyStrikePulse * 2.5, ext);
      drawStyledArm(ctx, {
        style: sd.sleeveStyle,
        palette: sd.palette,
        shoulderX: rightShoulderX,
        shoulderY: rightShoulderY,
        targetX,
        targetY,
        armScale: sd.armScale * lerp(0.88, 1, ext),
        side: 'type',
        squash: keyStrikePulse * 0.75,
        isPressed: keyStrikePulse > 0.2,
        alpha: Math.min(1, (ext - 0.06) / 0.24)
      });
    }
  }

  return {
    SLEEVE_STYLES,
    DEFAULT_SMOOTH_PALETTE,
    normalizeSmoothData,
    renderSmoothBody,
    renderSmoothArms
  };
});
