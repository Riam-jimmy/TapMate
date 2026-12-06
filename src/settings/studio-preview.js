(function (root) {
  const SLOT_DEFINITIONS = [
    {
      key: 'neutralArmless',
      label: '坐姿主体（无垂臂）',
      required: true,
      category: 'core',
      desc: '正面半身Q版坐姿（肩袖收在体侧，无下垂手臂；兼作头像与通用底座）',
      copyPrompt:
        '请将【参考图】的角色画成可爱的 Q 版二头身桌面宠物正面坐姿（只画到腰部以上，表情开心元气），严格保留参考图的发色、发型、头饰、瞳色与服装设计。重要：不要画向前伸在桌面上的手臂与手（将上臂/肩膀干净地收在体侧或长发后方，方便后续拼接前景双臂）。纯平 #00FF00 亮绿幕背景，无桌面/键鼠/文字/水印/投影。'
    },
    {
      key: 'armMouseIdle',
      label: '左臂 · 握鼠标',
      required: true,
      category: 'core',
      desc: '画面左侧完整两节袖手臂 + Q版小手轻握无线小鼠标（自动派生点击态）',
      copyPrompt:
        '请仅绘制一条孤立的「画面左侧（角色右手）握鼠标完整手臂」，严格还原【参考图】角色的袖子样式、颜色、袖口装饰、蝴蝶结与肤色，不要换成其他服装！完整两节袖从右上方圆润肩帽延伸至手肘褶皱再到袖口与小巧圆润的 Q 版小手（无指甲），小手下方轻握一只圆润可爱的 180° 翻转无线小鼠（左右键与滚轮朝向前下方）。1:1 正方形居中、四周留白充足不裁切，纯平 #00FF00 绿幕背景，不要画脸、身体、桌面或鼠标垫。'
    },
    {
      key: 'armTypeHover',
      label: '右臂 · 待机搭桌',
      required: true,
      category: 'core',
      desc: '画面右侧完整手臂，不打字时往左轻搭在胸前桌面（露出小键盘）',
      copyPrompt:
        '请仅绘制一条孤立的「画面右侧（角色左手）待机搭桌完整手臂」，严格还原【参考图】角色的袖子颜色、花边装饰与肤色。完整两节袖从右上肩帽自然斜向左下方延伸，末端是一只小巧圆润的 Q 版小手乖巧放松地向左轻搭在看不见的桌面上（无鼠标、无键盘）。1:1 正方形居中、四周留足边距，纯平 #00FF00 绿幕背景，不要画脸、身体或桌面。'
    },
    {
      key: 'armTypeTap',
      label: '右臂 · 拍击键盘',
      required: true,
      category: 'core',
      desc: '画面右侧完整两节袖拍键手臂（无鼠标，四指短圆轻拍下方按键）',
      copyPrompt:
        '请仅绘制一条孤立的「画面右侧（角色左手）拍击键盘完整手臂」，袖型结构与角度严格对称【左握鼠臂水平镜像】（从左上肩帽斜向右下袖口），服饰颜色与细节严格还原【参考图】角色。务必彻底去掉鼠标，把末端手掌改为 Q 版短圆小手轻拍按键姿势：大拇指在左侧内侧，其余四根短圆小手指微微向下弯、向前下方轻拍（不要画长手指与指甲）。1:1 正方形居中留足边距，纯平 #00FF00 绿幕背景，不要画键盘或身体。'
    },
    {
      key: 'blink',
      label: '眨眼 / 闭眼坐姿',
      required: false,
      category: 'optional',
      desc: '自然眨眼与惬意闭眼表情（未提供时沿用坐姿）',
      copyPrompt:
        '保持与【参考图/坐姿主体】完全相同的Q版二头身半身角度、发型、发饰与服装轮廓（无下垂手臂），仅将双眼改为温柔弯弯的笑眼闭眼眨眼表情。纯平 #00FF00 亮绿幕背景，不要改变构图大小。'
    },
    {
      key: 'stretch',
      label: '高举双臂伸懒腰',
      required: false,
      category: 'optional',
      desc: '闲置表演时高举双臂满足伸懒腰全图（未提供时动态微拉伸替代）',
      copyPrompt:
        '保持【参考图】同一角色的发型、服饰与配色，绘制她开心高举双臂伸懒腰的Q版半身立绘，眼睛眯成满足可爱的 ^w^ 笑眼、脸颊微红。居中构图且头顶与举起的手指四周留白不裁切，纯平 #00FF00 绿幕背景。'
    },
    {
      key: 'lifted',
      label: '被拎起悬空全身',
      required: false,
      category: 'optional',
      desc: '鼠标拖拽窗口拎起时的 Q 版全身晃动姿态（未提供时坐姿缩放代替）',
      copyPrompt:
        '保持【参考图】同一角色的发型、服饰与鞋子设计，绘制从背后衣领被轻轻拎起悬空的 Q 版全身二头身立绘：小脚微微踢腾、小表情略带慌张害羞 (> <)。居中完整全身留白不裁切，纯平 #00FF00 绿幕背景。'
    },
    {
      key: 'wallPeek',
      label: '边缘扒墙探头',
      required: false,
      category: 'optional',
      desc: '靠屏幕左右边缘自动贴边时的好奇探头姿态（未提供时自动贴边裁剪）',
      copyPrompt:
        '保持【参考图】同一角色的发型与服饰，绘制从画布右边缘（紧贴右侧边框）探出半个身子向左好奇张望的 Q 版扒墙立绘，两只小手扶在右边框边缘。纯平 #00FF00 绿幕背景。'
    }
  ];

  const BASE_FULL_ARMS = {
    mouse: {
      pivotX: 308,
      pivotY: 92,
      destX: 171,
      destY: 238,
      scale: 0.138,
      baseRotDeg: 2,
      clickRotDeg: 3,
      shadow: { cx: 151, cy: 281, rx: 14, ry: 6, deg: 12 },
      rippleCenter: { x: 151.5, y: 282 }
    },
    typeHover: {
      pivotX: 345,
      pivotY: 118,
      destX: 246,
      destY: 239,
      scale: 0.135,
      baseRotDeg: 4,
      shadow: { cx: 222, cy: 270, rx: 12, ry: 5, deg: 12 }
    },
    typeTap: {
      pivotX: 204,
      pivotY: 92,
      destX: 247,
      destY: 238,
      scale: 0.138,
      baseRotDeg: -6,
      shadow: { cx: 261, cy: 274, rx: 14, ry: 6, deg: -12 }
    }
  };

  function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
  }

  function buildCustomFullArms({ armScale = 1, shoulderDx = 0, shoulderDy = 0 } = {}) {
    const s = clamp(Number(armScale) || 1, 0.75, 1.3);
    const dx = clamp(Number(shoulderDx) || 0, -18, 18);
    const dy = clamp(Number(shoulderDy) || 0, -18, 18);

    return {
      mouse: {
        ...BASE_FULL_ARMS.mouse,
        destX: Number((BASE_FULL_ARMS.mouse.destX - dx).toFixed(2)),
        destY: Number((BASE_FULL_ARMS.mouse.destY + dy).toFixed(2)),
        scale: Number((BASE_FULL_ARMS.mouse.scale * s).toFixed(4)),
        shadow: { ...BASE_FULL_ARMS.mouse.shadow },
        rippleCenter: { ...BASE_FULL_ARMS.mouse.rippleCenter }
      },
      typeHover: {
        ...BASE_FULL_ARMS.typeHover,
        destX: Number((BASE_FULL_ARMS.typeHover.destX + dx).toFixed(2)),
        destY: Number((BASE_FULL_ARMS.typeHover.destY + dy).toFixed(2)),
        scale: Number((BASE_FULL_ARMS.typeHover.scale * s).toFixed(4)),
        shadow: { ...BASE_FULL_ARMS.typeHover.shadow }
      },
      typeTap: {
        ...BASE_FULL_ARMS.typeTap,
        destX: Number((BASE_FULL_ARMS.typeTap.destX + dx).toFixed(2)),
        destY: Number((BASE_FULL_ARMS.typeTap.destY + dy).toFixed(2)),
        scale: Number((BASE_FULL_ARMS.typeTap.scale * s).toFixed(4)),
        shadow: { ...BASE_FULL_ARMS.typeTap.shadow }
      }
    };
  }

  function findRgbaBbox(rgba, w, h, alphaThresh = 16) {
    let minX = w;
    let minY = h;
    let maxX = -1;
    let maxY = -1;
    for (let y = 0; y < h; y++) {
      const row = y * w * 4;
      for (let x = 0; x < w; x++) {
        if (rgba[row + x * 4 + 3] > alphaThresh) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (maxX < minX || maxY < minY) {
      return { left: 0, top: 0, width: w, height: h };
    }
    return { left: minX, top: minY, width: maxX - minX + 1, height: maxY - minY + 1 };
  }

  function sampleBilinearRgba(src, w, h, sx, sy) {
    if (sx < 0 || sy < 0 || sx >= w - 1 || sy >= h - 1) {
      return [0, 0, 0, 0];
    }
    const x0 = Math.floor(sx);
    const y0 = Math.floor(sy);
    const fx = sx - x0;
    const fy = sy - y0;
    const stride = w * 4;
    const i00 = y0 * stride + x0 * 4;
    const i10 = i00 + 4;
    const i01 = i00 + stride;
    const i11 = i01 + 4;
    const w00 = (1 - fx) * (1 - fy);
    const w10 = fx * (1 - fy);
    const w01 = (1 - fx) * fy;
    const w11 = fx * fy;
    return [
      src[i00] * w00 + src[i10] * w10 + src[i01] * w01 + src[i11] * w11,
      src[i00 + 1] * w00 + src[i10 + 1] * w10 + src[i01 + 1] * w01 + src[i11 + 1] * w11,
      src[i00 + 2] * w00 + src[i10 + 2] * w10 + src[i01 + 2] * w01 + src[i11 + 2] * w11,
      src[i00 + 3] * w00 + src[i10 + 3] * w10 + src[i01 + 3] * w01 + src[i11 + 3] * w11
    ];
  }

  /**
   * 由左臂握鼠标静止帧直接派生像素级对齐的点击帧（食指下压 + 纯白左键主题柔光，不染皮肤）
   */
  function deriveMouseClickBuffer(srcRgba, w, h, accentRgb = { r: 56, g: 189, b: 248 }) {
    const out = new Uint8ClampedArray(srcRgba.length);
    const bb = findRgbaBbox(srcRgba, w, h, 16);
    const fingerCx = bb.left + bb.width * 0.56;
    const fingerCy = bb.top + bb.height * 0.72;
    const btnCx = bb.left + bb.width * 0.56;
    const btnCy = bb.top + bb.height * 0.79;
    const minBtnY = bb.top + bb.height * 0.72;

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const nx = (x - fingerCx) / (22 * (w / 512));
        const ny = (y - fingerCy) / (36 * (h / 512));
        const d2 = nx * nx + ny * ny;
        const wFinger = d2 < 2.6 ? Math.exp(-d2 * 1.35) : 0;

        const srcX = x - (-2 * (w / 512) * wFinger);
        const srcY = y - (13 * (h / 512) * wFinger);
        let [r, g, b, a] = sampleBilinearRgba(srcRgba, w, h, srcX, srcY);

        const bnx = (x - btnCx) / (34 * (w / 512));
        const bny = (y - btnCy) / (32 * (h / 512));
        const bw = Math.exp(-(bnx * bnx + bny * bny) * 1.3);
        const isSkin = r > b + 6;
        const isMouseButton = !isSkin && r > 200 && g > 202 && b > 210 && a > 180 && y >= minBtnY;

        if (isMouseButton && bw > 0.05) {
          const t = bw * 0.72;
          r = r * (1 - t) + accentRgb.r * t;
          g = g * (1 - t) + accentRgb.g * t;
          b = b * (1 - t) + accentRgb.b * t;
        }

        const off = (y * w + x) * 4;
        out[off] = Math.max(0, Math.min(255, Math.round(r)));
        out[off + 1] = Math.max(0, Math.min(255, Math.round(g)));
        out[off + 2] = Math.max(0, Math.min(255, Math.round(b)));
        out[off + 3] = Math.max(0, Math.min(255, Math.round(a)));
      }
    }

    return out;
  }

  function hexToRgb(hex) {
    const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(String(hex || '').trim());
    if (!m) return { r: 56, g: 189, b: 248 };
    return {
      r: parseInt(m[1], 16),
      g: parseInt(m[2], 16),
      b: parseInt(m[3], 16)
    };
  }

  function deriveMouseClickDataUrl(idleImg, accentHex = '#38BDF8') {
    const w = 512;
    const h = 512;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(idleImg, 0, 0, w, h);
    const srcData = ctx.getImageData(0, 0, w, h);
    const clickBuf = deriveMouseClickBuffer(srcData.data, w, h, hexToRgb(accentHex));
    const dstData = ctx.createImageData(w, h);
    dstData.data.set(clickBuf);
    ctx.putImageData(dstData, 0, 0);
    return c.toDataURL('image/png');
  }

  function mirrorImageDataUrl(img) {
    const size = 512;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#00FF00';
    ctx.fillRect(0, 0, size, size);
    ctx.save();
    ctx.translate(size, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(img, 0, 0, size, size);
    ctx.restore();
    return c.toDataURL('image/png');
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

  function drawAoShadow(ctx, cx, cy, rx, ry, deg) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate((deg * Math.PI) / 180);
    ctx.scale(rx, ry);
    const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    grad.addColorStop(0, 'rgba(24, 38, 74, 0.22)');
    grad.addColorStop(1, 'rgba(24, 38, 74, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, 1, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawArmPart(ctx, img, { destX, destY, scaleX, scaleY, pivotX, pivotY, angleDeg }) {
    if (!img) return;
    ctx.save();
    ctx.translate(destX, destY);
    ctx.rotate((angleDeg * Math.PI) / 180);
    ctx.scale(scaleX, scaleY);
    const w = img.width || 512;
    const h = img.height || 512;
    ctx.drawImage(img, -pivotX, -pivotY, w, h);
    ctx.restore();
  }

  /**
   * 在工坊 420x380 逻辑坐标系中渲染实机合体预览图（待机 / 打字 / 点击）
   */
  function renderStudioPreviewFrame(ctx, {
    bodyImg = null,
    mouseIdleImg = null,
    mouseClickImg = null,
    typeHoverImg = null,
    typeTapImg = null,
    theme = {},
    fullArms = BASE_FULL_ARMS,
    previewMode = 'idle',
    time = 0
  }) {
    const t = {
      deskTop: theme.deskTop || '#EBF5FF',
      deskEdge: theme.deskEdge || '#B8DBFF',
      deskOutline: theme.deskOutline || '#2B3A67',
      mousepad: theme.mousepad || '#D8ECFF',
      mousepadBorder: theme.mousepadBorder || '#7DD3FC',
      keyboardBody: theme.keyboardBody || '#27365B',
      keyboardTrim: theme.keyboardTrim || '#60A5FA',
      keycapIdle: theme.keycapIdle || '#EFF6FF',
      keycapIdleBorder: theme.keycapIdleBorder || '#93C5FD',
      keycapActive: theme.keycapActive || '#38BDF8',
      mouseAccent: theme.mouseAccent || '#38BDF8'
    };
    const isTyping = previewMode === 'typing';
    const isClicking = previewMode === 'clicking';
    const breathY = Math.sin(time * 2.6) * 1.8;

    ctx.save();
    ctx.clearRect(0, 0, 420, 380);

    // L1: 坐姿主体（沿桌面底弧裁剪下摆）
    if (bodyImg) {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(420, 0);
      ctx.lineTo(420, 314);
      ctx.quadraticCurveTo(210, 294, 0, 312);
      ctx.closePath();
      ctx.clip();
      ctx.drawImage(bodyImg, 82, 74 + breathY, 256, 256);
      ctx.restore();
    }

    // L2: 渐变弧形桌面 + 对称内八字鼠标垫(+12°)与 180° 翻转机械小键盘(-12°)
    ctx.beginPath();
    ctx.moveTo(54, 278);
    ctx.bezierCurveTo(155, 256, 265, 256, 366, 278);
    ctx.lineTo(362, 336);
    ctx.bezierCurveTo(260, 320, 160, 320, 58, 336);
    ctx.closePath();
    ctx.fillStyle = 'rgba(20, 30, 62, 0.12)';
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(56, 272);
    ctx.bezierCurveTo(155, 250, 265, 250, 364, 272);
    ctx.lineTo(361, 328);
    ctx.bezierCurveTo(260, 312, 160, 312, 59, 328);
    ctx.closePath();
    ctx.fillStyle = t.deskEdge;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = t.deskOutline;
    ctx.stroke();

    const grad = ctx.createLinearGradient(210, 248, 210, 318);
    grad.addColorStop(0, '#FFFFFF');
    grad.addColorStop(1, t.deskTop);
    ctx.beginPath();
    ctx.moveTo(58, 270);
    ctx.bezierCurveTo(155, 248, 265, 248, 362, 270);
    ctx.lineTo(357, 316);
    ctx.bezierCurveTo(260, 300, 160, 300, 63, 316);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = t.deskOutline;
    ctx.stroke();

    // 鼠标垫
    ctx.save();
    ctx.translate(151, 280);
    ctx.rotate((12 * Math.PI) / 180);
    roundRectPath(ctx, -36, -20, 72, 40, 9);
    ctx.fillStyle = t.mousepad;
    ctx.fill();
    ctx.lineWidth = 1.8;
    ctx.strokeStyle = t.mousepadBorder;
    ctx.stroke();
    ctx.restore();

    // 小键盘
    ctx.save();
    ctx.translate(268, 280);
    ctx.rotate((-12 * Math.PI) / 180);
    roundRectPath(ctx, -45, -20, 90, 39, 8);
    ctx.fillStyle = t.keyboardBody;
    ctx.fill();
    ctx.lineWidth = 1.9;
    ctx.strokeStyle = t.deskOutline;
    ctx.stroke();
    roundRectPath(ctx, -41.5, -16.5, 83, 32, 6);
    ctx.strokeStyle = t.keyboardTrim;
    ctx.lineWidth = 1.1;
    ctx.stroke();

    const drawKey = (kx, ky, kw, kh, hit) => {
      roundRectPath(ctx, kx, ky + (hit ? 1.8 : 0), kw, kh, 2.5);
      ctx.fillStyle = hit ? t.keycapActive : t.keycapIdle;
      ctx.fill();
      ctx.lineWidth = 1.1;
      ctx.strokeStyle = hit ? t.keycapActive : t.keycapIdleBorder;
      ctx.stroke();
    };
    drawKey(-38, -13.5, 15, 7, false);
    drawKey(-20.5, -13.5, 41, 7, false);
    drawKey(23, -13.5, 15, 7, false);
    for (let i = 0; i < 6; i++) {
      const kx = -38 + i * 13;
      const hit = isTyping && (i === 1 || i === 2 || i === 3);
      drawKey(kx, -4.5, 11, 6.8, hit);
      drawKey(kx, 4.2, 11, 6.8, hit);
    }
    ctx.restore();

    // L3: 前景双整臂
    const shDy = breathY * 0.42;
    const mCfg = fullArms.mouse || BASE_FULL_ARMS.mouse;
    const mImg = isClicking && mouseClickImg ? mouseClickImg : mouseIdleImg;
    if (mImg) {
      drawAoShadow(ctx, mCfg.shadow.cx, mCfg.shadow.cy, mCfg.shadow.rx, mCfg.shadow.ry, mCfg.shadow.deg);
      if (isClicking) {
        ctx.save();
        ctx.strokeStyle = t.mouseAccent;
        ctx.globalAlpha = 0.82;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(mCfg.rippleCenter.x, mCfg.rippleCenter.y, 9, 6.5, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      drawArmPart(ctx, mImg, {
        destX: mCfg.destX,
        destY: mCfg.destY + shDy + (isClicking ? 1 : 0),
        scaleX: mCfg.scale * (isClicking ? 1.015 : 1),
        scaleY: mCfg.scale * (isClicking ? 0.978 : 1),
        pivotX: mCfg.pivotX,
        pivotY: mCfg.pivotY,
        angleDeg: isClicking ? mCfg.clickRotDeg : mCfg.baseRotDeg
      });
    }

    if (isTyping && typeTapImg) {
      const tCfg = fullArms.typeTap || BASE_FULL_ARMS.typeTap;
      const tapWave = Math.abs(Math.sin(time * 9));
      drawAoShadow(ctx, tCfg.shadow.cx, tCfg.shadow.cy, tCfg.shadow.rx, tCfg.shadow.ry, tCfg.shadow.deg);
      drawArmPart(ctx, typeTapImg, {
        destX: tCfg.destX,
        destY: tCfg.destY + shDy + tapWave * 2.1,
        scaleX: tCfg.scale * (1 + tapWave * 0.025),
        scaleY: tCfg.scale * (1 - tapWave * 0.045),
        pivotX: tCfg.pivotX,
        pivotY: tCfg.pivotY,
        angleDeg: tCfg.baseRotDeg + tapWave * 2.2
      });
    } else if (typeHoverImg) {
      const hCfg = fullArms.typeHover || BASE_FULL_ARMS.typeHover;
      drawAoShadow(ctx, hCfg.shadow.cx, hCfg.shadow.cy, hCfg.shadow.rx, hCfg.shadow.ry, hCfg.shadow.deg);
      drawArmPart(ctx, typeHoverImg, {
        destX: hCfg.destX,
        destY: hCfg.destY + shDy,
        scaleX: hCfg.scale,
        scaleY: hCfg.scale,
        pivotX: hCfg.pivotX,
        pivotY: hCfg.pivotY,
        angleDeg: hCfg.baseRotDeg + Math.sin(time * 2.2) * 0.7
      });
    }

    ctx.restore();
  }

  const api = {
    SLOT_DEFINITIONS,
    BASE_FULL_ARMS,
    buildCustomFullArms,
    deriveMouseClickBuffer,
    deriveMouseClickDataUrl,
    mirrorImageDataUrl,
    renderStudioPreviewFrame
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.TapMateStudioPreview = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
