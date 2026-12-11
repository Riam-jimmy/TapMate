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
      key: 'yawn',
      label: '打哈欠 / 投喂张嘴',
      required: false,
      category: 'optional',
      desc: '打哈欠与投喂零食时的开心/困倦张嘴表情（未提供时沿用坐姿）',
      copyPrompt:
        '保持与【参考图/坐姿主体】完全相同的Q版二头身半身角度、发型、发饰与服装轮廓（无下垂手臂），仅将面部改为可爱的半闭眼打哈欠或开心张嘴表情（脸颊微红）。纯平 #00FF00 亮绿幕背景，不要改变构图大小。'
    },
    {
      key: 'daze',
      label: '发呆 / 戳脸晕乎',
      required: false,
      category: 'optional',
      desc: '发呆与被戳脸眩晕时的萌系呆滞/蚊香眼表情（未提供时沿用坐姿）',
      copyPrompt:
        '保持与【参考图/坐姿主体】完全相同的Q版二头身半身角度、发型、发饰与服装轮廓（无下垂手臂），仅将面部改为呆萌发呆或晕乎蚊香眼表情。纯平 #00FF00 亮绿幕背景，不要改变构图大小。'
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

  const DESK_TOP_Y = 253;

  function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
  }

  function buildCustomAnchors({
    bodyOffsetY = 0,
    bodyScale = 1,
    leftArmDx = 0,
    leftArmDy = 0,
    leftArmScale = 1,
    rightArmDx = 0,
    rightArmDy = 0,
    rightArmScale = 1
  } = {}) {
    const bScale = clamp(Number(bodyScale) || 1, 0.70, 1.40);
    const bOffY = clamp(Number(bodyOffsetY) || 0, -60, 60);
    const bodyWidth = Math.round(256 * bScale);
    const bodyHeight = Math.round(256 * bScale);
    const bodyBottomY = Math.round(202 + bOffY + bodyHeight * 0.5);

    const lDx = clamp(Number(leftArmDx) || 0, -30, 30);
    const lDy = clamp(Number(leftArmDy) || 0, -25, 25);
    const lScale = clamp(Number(leftArmScale) || 1, 0.70, 1.30);

    const rDx = clamp(Number(rightArmDx) || 0, -30, 30);
    const rDy = clamp(Number(rightArmDy) || 0, -25, 25);
    const rScale = clamp(Number(rightArmScale) || 1, 0.70, 1.30);

    return {
      bodyCenterX: 210,
      bodyBottomY,
      bodyWidth,
      bodyHeight,
      fullArms: {
        mouse: {
          ...BASE_FULL_ARMS.mouse,
          destX: Number((BASE_FULL_ARMS.mouse.destX + lDx).toFixed(2)),
          destY: Number((BASE_FULL_ARMS.mouse.destY + lDy).toFixed(2)),
          scale: Number((BASE_FULL_ARMS.mouse.scale * lScale).toFixed(4)),
          shadow: { ...BASE_FULL_ARMS.mouse.shadow },
          rippleCenter: { ...BASE_FULL_ARMS.mouse.rippleCenter }
        },
        typeHover: {
          ...BASE_FULL_ARMS.typeHover,
          destX: Number((BASE_FULL_ARMS.typeHover.destX + rDx).toFixed(2)),
          destY: Number((BASE_FULL_ARMS.typeHover.destY + rDy).toFixed(2)),
          scale: Number((BASE_FULL_ARMS.typeHover.scale * rScale).toFixed(4)),
          shadow: { ...BASE_FULL_ARMS.typeHover.shadow }
        },
        typeTap: {
          ...BASE_FULL_ARMS.typeTap,
          destX: Number((BASE_FULL_ARMS.typeTap.destX + rDx).toFixed(2)),
          destY: Number((BASE_FULL_ARMS.typeTap.destY + rDy).toFixed(2)),
          scale: Number((BASE_FULL_ARMS.typeTap.scale * rScale).toFixed(4)),
          shadow: { ...BASE_FULL_ARMS.typeTap.shadow }
        }
      }
    };
  }

  function buildCustomFullArms({ armScale = 1, shoulderDx = 0, shoulderDy = 0 } = {}) {
    const s = clamp(Number(armScale) || 1, 0.75, 1.3);
    const dx = clamp(Number(shoulderDx) || 0, -18, 18);
    const dy = clamp(Number(shoulderDy) || 0, -18, 18);

    return buildCustomAnchors({
      leftArmDx: -dx,
      leftArmDy: dy,
      leftArmScale: s,
      rightArmDx: dx,
      rightArmDy: dy,
      rightArmScale: s
    }).fullArms;
  }

  /**
   * 从 512x512 RGBA 图像缓冲区统计主体有效像素与逐行水平边界，供工坊实时可用性检测使用
   */
  function extractBodyMetrics(rgba, w, h, alphaThresh = 20) {
    let opaquePixels = 0;
    let borderPixels = 0;
    let borderOpaquePixels = 0;
    let minX = w;
    let minY = h;
    let maxX = -1;
    let maxY = -1;

    const rowOpaqueCounts = new Int32Array(h);
    const rowMinX = new Int32Array(h);
    const rowMaxX = new Int32Array(h);

    for (let y = 0; y < h; y++) {
      const rowOff = y * w * 4;
      let rCount = 0;
      let rMin = w;
      let rMax = -1;
      for (let x = 0; x < w; x++) {
        const isBorder = x < 2 || y < 2 || x >= w - 2 || y >= h - 2;
        if (isBorder) borderPixels += 1;

        if (rgba[rowOff + x * 4 + 3] > alphaThresh) {
          opaquePixels += 1;
          if (isBorder) borderOpaquePixels += 1;
          rCount += 1;
          if (x < rMin) rMin = x;
          if (x > rMax) rMax = x;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
      rowOpaqueCounts[y] = rCount;
      rowMinX[y] = rMin;
      rowMaxX[y] = rMax;
    }

    const bbox = maxX < minX || maxY < minY
      ? { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }
      : { left: minX, top: minY, right: maxX, bottom: maxY, width: maxX - minX + 1, height: maxY - minY + 1 };

    return {
      width: w,
      height: h,
      opaquePixels,
      opaqueRatio: opaquePixels / Math.max(1, w * h),
      borderOpaqueRatio: borderOpaquePixels / Math.max(1, borderPixels),
      bbox,
      rowOpaqueCounts,
      rowMinX,
      rowMaxX
    };
  }

  function recommendBodyTransform(metrics) {
    if (!metrics || metrics.opaquePixels < 10 || metrics.bbox.height <= 0) {
      return { bodyOffsetY: 0, bodyScale: 1 };
    }
    const { bbox, height } = metrics;
    const aspectRatio = bbox.height / Math.max(1, bbox.width);
    const effBoxH = aspectRatio > 1.38 ? bbox.height * 0.65 : bbox.height;
    const effRatioH = effBoxH / height;

    const rawScale = 180 / Math.max(24, effRatioH * 256);
    const bodyScale = Number(clamp(rawScale, 0.70, 1.40).toFixed(2));

    const topRatio = bbox.top / height;
    const effBottomRatio = (bbox.top + effBoxH) / height;
    const midRatio = (topRatio + effBottomRatio) * 0.5;
    const rawOffsetY = 176 - 202 - (midRatio - 0.5) * 256 * bodyScale;
    const bodyOffsetY = Math.round(clamp(rawOffsetY, -60, 60));

    return { bodyOffsetY, bodyScale };
  }

  /**
   * 评估当前主体图在 420x380 桌宠画布下的可用性（检测只剩头、全身过小、去背失败、悬空等问题）
   */
  function analyzeBodySuitability(metrics, { bodyOffsetY = 0, bodyScale = 1 } = {}) {
    if (!metrics || metrics.opaquePixels < 10 || metrics.opaqueRatio < 0.01) {
      return {
        level: 'error',
        canAutoFit: false,
        recommended: { bodyOffsetY: 0, bodyScale: 1 },
        issues: [{ code: 'EMPTY_IMAGE', level: 'error', message: '未检测到有效人物像素（空白图片），请重新上传或生成。', autoFixable: false }],
        stats: { aboveDeskRatio: 0, occludedRatio: 0, visHeightAboveDesk: 0, shoulderWidthPx: 0, aspectRatio: 0 }
      };
    }

    if (metrics.borderOpaqueRatio > 0.78 && metrics.opaqueRatio > 0.82) {
      return {
        level: 'error',
        canAutoFit: false,
        recommended: { bodyOffsetY: 0, bodyScale: 1 },
        issues: [{ code: 'BG_NOT_REMOVED', level: 'error', message: '背景未抠干净（四周保留大面积不透明底色），放进桌宠会遮挡屏幕，请换纯色/绿幕/透明底图或重生成。', autoFixable: false }],
        stats: { aboveDeskRatio: 0, occludedRatio: 0, visHeightAboveDesk: 0, shoulderWidthPx: 0, aspectRatio: metrics.bbox.height / Math.max(1, metrics.bbox.width) }
      };
    }

    const anchors = buildCustomAnchors({ bodyOffsetY, bodyScale });
    const drawTop = anchors.bodyBottomY - anchors.bodyHeight;
    const scaleX = anchors.bodyWidth / metrics.width;
    const scaleY = anchors.bodyHeight / metrics.height;

    let aboveDeskPixels = 0;
    let visTopY = 9999;
    let visBottomY = -9999;
    let shoulderSpanSum = 0;
    let shoulderSpanRows = 0;

    for (let y = 0; y < metrics.height; y++) {
      const cnt = metrics.rowOpaqueCounts[y];
      if (cnt <= 0) continue;
      const canvasY = drawTop + (y + 0.5) * scaleY;
      if (canvasY < visTopY) visTopY = canvasY;
      if (canvasY > visBottomY) visBottomY = canvasY;
      if (canvasY <= DESK_TOP_Y) {
        aboveDeskPixels += cnt;
      }
      if (canvasY >= 216 && canvasY <= 252 && metrics.rowMaxX[y] >= metrics.rowMinX[y]) {
        shoulderSpanSum += (metrics.rowMaxX[y] - metrics.rowMinX[y] + 1) * scaleX;
        shoulderSpanRows += 1;
      }
    }

    const aboveDeskRatio = aboveDeskPixels / Math.max(1, metrics.opaquePixels);
    const occludedRatio = 1 - aboveDeskRatio;
    const visHeightAboveDesk = visTopY < DESK_TOP_Y ? Math.min(visBottomY, DESK_TOP_Y) - visTopY : 0;
    const shoulderWidthPx = shoulderSpanRows > 0 ? shoulderSpanSum / shoulderSpanRows : 0;
    const aspectRatio = metrics.bbox.height / Math.max(1, metrics.bbox.width);
    const recommended = recommendBodyTransform(metrics);

    const issues = [];
    const buried = aboveDeskRatio < 0.22 || visHeightAboveDesk < 55;
    if (buried) {
      issues.push({
        code: 'BURIED_BEHIND_DESK',
        level: 'error',
        message: '人物位置过低，几乎只剩头顶或完全被桌子挡住！请点击「一键自动适配」或手动调高「主体上下偏移」与「主体缩放」。',
        autoFixable: true
      });
    } else if (aboveDeskRatio < 0.48 || (aspectRatio > 1.38 && aboveDeskRatio < 0.65) || shoulderWidthPx < 34) {
      issues.push({
        code: 'ONLY_HEAD_OR_FULLBODY',
        level: 'warn',
        message: aspectRatio > 1.38
          ? '检测到疑似全身或长竖构图，桌面遮挡较多可能显得肩膀太窄/只剩头；建议点击「一键自动适配」放大并上提上半身。'
          : '桌面上方露出比例偏少或肩部偏窄，可能像“只露出一个头”；建议适当上移或放大主体。',
        autoFixable: true
      });
    }

    if (visBottomY < 246) {
      issues.push({
        code: 'FLOATING_ABOVE_DESK',
        level: 'warn',
        message: '人物底部未触及桌面顶沿，看起来会悬空漂浮；建议往下拉低「主体上下偏移」贴住桌面。',
        autoFixable: true
      });
    }

    if (aspectRatio < 0.62 || (metrics.bbox.height / metrics.height) < 0.28) {
      issues.push({
        code: 'TOO_WIDE_OR_SMALL',
        level: 'warn',
        message: '人物主体有效占比偏小或构图过宽，建议裁切单人近景后再上传以获得最佳清晰度。',
        autoFixable: false
      });
    }

    const level = issues.some((i) => i.level === 'error')
      ? 'error'
      : issues.length > 0
        ? 'warn'
        : 'ok';

    const diffRec = Math.abs(recommended.bodyOffsetY - bodyOffsetY) >= 2 || Math.abs(recommended.bodyScale - bodyScale) >= 0.03;
    const canAutoFit = issues.some((i) => i.autoFixable) && (diffRec || level !== 'ok');

    return {
      level,
      canAutoFit,
      recommended,
      issues,
      stats: {
        aboveDeskRatio: Number(aboveDeskRatio.toFixed(2)),
        occludedRatio: Number(occludedRatio.toFixed(2)),
        visHeightAboveDesk: Math.round(visHeightAboveDesk),
        shoulderWidthPx: Math.round(shoulderWidthPx),
        aspectRatio: Number(aspectRatio.toFixed(2))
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
    bodyAnchors = null,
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

    const bCx = bodyAnchors?.bodyCenterX ?? 210;
    const bBottom = bodyAnchors?.bodyBottomY ?? 330;
    const bW = bodyAnchors?.bodyWidth ?? 256;
    const bH = bodyAnchors?.bodyHeight ?? 256;

    ctx.save();
    ctx.clearRect(0, 0, 420, 380);

    // L1: 坐姿主体（沿桌面底弧裁剪下摆，坐标与实机 _drawCharacterInstance 1:1 一致）
    if (bodyImg) {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(420, 0);
      ctx.lineTo(420, 314);
      ctx.quadraticCurveTo(210, 294, 0, 312);
      ctx.closePath();
      ctx.clip();
      ctx.drawImage(bodyImg, bCx - bW * 0.5, bBottom - bH + breathY, bW, bH);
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
    buildCustomAnchors,
    buildCustomFullArms,
    extractBodyMetrics,
    recommendBodyTransform,
    analyzeBodySuitability,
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
