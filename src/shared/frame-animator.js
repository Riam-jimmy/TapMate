(function (root, factory) {
  let rigEngine = root?.Rig2DEngine || null;
  if (!rigEngine && typeof require === 'function') {
    try {
      rigEngine = require('./rig2d-engine');
    } catch {
      rigEngine = null;
    }
  }
  const api = factory(rigEngine);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.FrameAnimator = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (RigEngine) {
  const FRAME_SHEET_KEYS = ['frameIdle', 'frameTapLeft', 'frameTapRight', 'frameTapBoth'];
  const FRAME_EXTRA_KEYS = ['frameBlink', 'frameYawn', 'frameStretch', 'frameLifted'];
  const VIDEO_CLIP_KEYS = ['idle', 'typing', 'clicking'];
  const MAX_SEQ_FRAMES = 12;
  const MAX_CLIP_FRAMES = 16;

  function clamp(val, min, max) {
    if (!Number.isFinite(val)) return min;
    return Math.max(min, Math.min(max, val));
  }

  function createImgData(width, height, source = null) {
    if (RigEngine?.createImageData) {
      return RigEngine.createImageData(width, height, source);
    }
    const data = source ? new Uint8ClampedArray(source) : new Uint8ClampedArray(width * height * 4);
    if (typeof ImageData !== 'undefined') {
      try {
        return new ImageData(data, width, height);
      } catch {
        // Fallback for non-DOM environments
      }
    }
    return { width, height, data };
  }

  function extractBBox(imageData, alphaThreshold = 20) {
    if (RigEngine?.extractForegroundBBox) {
      return RigEngine.extractForegroundBBox(imageData, alphaThreshold);
    }
    const { width, height, data } = imageData;
    let minX = width;
    let minY = height;
    let maxX = -1;
    let maxY = -1;
    let pixelCount = 0;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (data[(y * width + x) * 4 + 3] > alphaThreshold) {
          pixelCount++;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (!pixelCount) return { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0, pixelCount: 0 };
    return { minX, minY, maxX, maxY, width: maxX - minX + 1, height: maxY - minY + 1, pixelCount };
  }

  function removeBg(imageData, tolerance = 46) {
    if (RigEngine?.smartRemoveBackground) {
      return RigEngine.smartRemoveBackground(imageData, { tolerance });
    }
    return createImgData(imageData.width, imageData.height, imageData.data);
  }

  /**
   * 规范化 2D 游戏帧动画 / 视频片段帧序列配置参数
   */
  function normalizeFrameData(raw = {}) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const mode = src.mode === 'clips'
      ? 'clips'
      : (src.mode === 'sequence' ? 'sequence' : 'sheet');
    const loopMode = src.loopMode === 'loop' ? 'loop' : 'pingpong';
    const rawClips = src.clips && typeof src.clips === 'object' ? src.clips : {};
    const clips = {};
    for (const k of VIDEO_CLIP_KEYS) {
      const c = rawClips[k] && typeof rawClips[k] === 'object' ? rawClips[k] : {};
      clips[k] = {
        count: clamp(Math.round(Number(c.count ?? 0)), 0, MAX_CLIP_FRAMES),
        loopMode: c.loopMode === 'loop' ? 'loop' : (c.loopMode === 'pingpong' ? 'pingpong' : loopMode)
      };
    }

    return {
      version: 2,
      mode,
      fps: clamp(Math.round(Number(src.fps ?? (mode === 'clips' ? 10 : 8))), 4, 16),
      frameCount: clamp(Math.round(Number(src.frameCount ?? 4)), 1, MAX_SEQ_FRAMES),
      loopMode,
      clips,
      bodyOffsetY: clamp(Number(src.bodyOffsetY ?? 0), -80, 80),
      bodyScale: clamp(Number(src.bodyScale ?? 1.0), 0.65, 1.5),
      showDesk: src.showDesk !== false
    };
  }

  /**
   * 计算往返 Ping-Pong 或顺序循环帧索引
   */
  function computeLoopFrameIndex(tick, count, loopMode = 'pingpong') {
    const safeCount = Math.max(0, Math.floor(Number(count) || 0));
    if (safeCount <= 1) return 0;
    const safeTick = Math.max(0, Math.floor(Number(tick) || 0));
    if (loopMode === 'loop' || safeCount === 2) {
      return safeTick % safeCount;
    }
    const period = (safeCount - 1) * 2;
    const pos = safeTick % period;
    return pos < safeCount ? pos : period - pos;
  }

  /**
   * 将一组去背后的帧按统一最大前景尺寸与底部中心对齐重采样（预乘 Alpha 双线性插值，杜绝锯齿与大小跳变）
   */
  function alignFramesToCommonAnchor(cleanedFrames, targetSize = 384) {
    const size = clamp(Math.round(targetSize), 64, 640);
    const bboxes = cleanedFrames.map((f) => extractBBox(f, 18));
    let maxFgW = 16;
    let maxFgH = 16;
    for (const b of bboxes) {
      if (b.pixelCount > 10) {
        if (b.width > maxFgW) maxFgW = b.width;
        if (b.height > maxFgH) maxFgH = b.height;
      }
    }

    const fitScale = Math.min((size * 0.84) / maxFgW, (size * 0.86) / maxFgH);
    const baseBottomY = size * 0.94;
    const baseCenterX = size * 0.5;

    return cleanedFrames.map((srcImg, idx) => {
      const dst = createImgData(size, size);
      const b = bboxes[idx];
      if (!b || b.pixelCount < 4 || b.width < 2 || b.height < 2) {
        return dst;
      }
      const fgCenterX = (b.minX + b.maxX) * 0.5;
      const fgBottomY = b.maxY;
      const drawW = b.width * fitScale;
      const drawH = b.height * fitScale;
      const originX = baseCenterX - (fgCenterX - b.minX) * fitScale;
      const originY = baseBottomY - (fgBottomY - b.minY) * fitScale;
      const dstX0 = Math.max(0, Math.floor(originX) - 1);
      const dstY0 = Math.max(0, Math.floor(originY) - 1);
      const dstX1 = Math.min(size - 1, Math.ceil(originX + drawW) + 1);
      const dstY1 = Math.min(size - 1, Math.ceil(originY + drawH) + 1);

      const samplePx = (ix, iy) => {
        if (ix < 0 || ix >= srcImg.width || iy < 0 || iy >= srcImg.height) {
          return [0, 0, 0, 0];
        }
        const sp = (iy * srcImg.width + ix) * 4;
        return [srcImg.data[sp], srcImg.data[sp + 1], srcImg.data[sp + 2], srcImg.data[sp + 3]];
      };

      for (let dy = dstY0; dy <= dstY1; dy++) {
        const sy = b.minY + (dy - originY) / fitScale;
        if (sy < -0.5 || sy > srcImg.height - 0.5) continue;
        const y0 = Math.floor(sy);
        const y1 = y0 + 1;
        const wy = sy - y0;
        for (let dx = dstX0; dx <= dstX1; dx++) {
          const sx = b.minX + (dx - originX) / fitScale;
          if (sx < -0.5 || sx > srcImg.width - 0.5) continue;
          const x0 = Math.floor(sx);
          const x1 = x0 + 1;
          const wx = sx - x0;

          const p00 = samplePx(x0, y0);
          const p10 = samplePx(x1, y0);
          const p01 = samplePx(x0, y1);
          const p11 = samplePx(x1, y1);

          const w00 = (1 - wx) * (1 - wy);
          const w10 = wx * (1 - wy);
          const w01 = (1 - wx) * wy;
          const w11 = wx * wy;

          const a00 = p00[3] * w00;
          const a10 = p10[3] * w10;
          const a01 = p01[3] * w01;
          const a11 = p11[3] * w11;
          const aSum = a00 + a10 + a01 + a11;
          if (aSum < 1) continue;

          const dp = (dy * size + dx) * 4;
          dst.data[dp] = Math.round((p00[0] * a00 + p10[0] * a10 + p01[0] * a01 + p11[0] * a11) / aSum);
          dst.data[dp + 1] = Math.round((p00[1] * a00 + p10[1] * a10 + p01[1] * a01 + p11[1] * a11) / aSum);
          dst.data[dp + 2] = Math.round((p00[2] * a00 + p10[2] * a10 + p01[2] * a01 + p11[2] * a11) / aSum);
          dst.data[dp + 3] = Math.min(255, Math.round(aSum));
        }
      }
      return dst;
    });
  }

  /**
   * 切分 2x2 动作图集并自动内缩边线 + 绿幕/纯色去背 + 统一底边对齐，返回 [tl, tr, bl, br]
   */
  function sliceSpriteSheet2x2(sheetImageData, options = {}) {
    if (!sheetImageData || !sheetImageData.width || !sheetImageData.height) {
      throw new Error('图集像素数据无效');
    }
    const { width, height, data } = sheetImageData;
    const halfW = Math.floor(width / 2);
    const halfH = Math.floor(height / 2);
    const padX = Math.max(1, Math.floor(halfW * Number(options.insetRatio ?? 0.025)));
    const padY = Math.max(1, Math.floor(halfH * Number(options.insetRatio ?? 0.025)));
    const tolerance = Number(options.tolerance ?? 44);
    const targetSize = Number(options.targetSize ?? 384);

    const quadrants = [
      { x0: padX, y0: padY, x1: halfW - padX, y1: halfH - padY }, // 左上：frameIdle / frameBlink
      { x0: halfW + padX, y0: padY, x1: width - padX, y1: halfH - padY }, // 右上：frameTapLeft / frameYawn
      { x0: padX, y0: halfH + padY, x1: halfW - padX, y1: height - padY }, // 左下：frameTapRight / frameStretch
      { x0: halfW + padX, y0: halfH + padY, x1: width - padX, y1: height - padY } // 右下：frameTapBoth / frameLifted
    ];

    const cleaned = quadrants.map((q) => {
      const qw = Math.max(4, q.x1 - q.x0);
      const qh = Math.max(4, q.y1 - q.y0);
      const sub = createImgData(qw, qh);
      for (let y = 0; y < qh; y++) {
        const sy = q.y0 + y;
        for (let x = 0; x < qw; x++) {
          const sx = q.x0 + x;
          const sp = (sy * width + sx) * 4;
          const dp = (y * qw + x) * 4;
          sub.data[dp] = data[sp];
          sub.data[dp + 1] = data[sp + 1];
          sub.data[dp + 2] = data[sp + 2];
          sub.data[dp + 3] = data[sp + 3];
        }
      }
      return removeBg(sub, tolerance);
    });

    return alignFramesToCommonAnchor(cleaned, targetSize);
  }

  /**
   * 规范化视频/GIF 抽取的连续帧序列（去背 + 统一底边对齐）
   */
  function normalizeFrameSequence(rawFrames = [], options = {}) {
    if (!Array.isArray(rawFrames) || rawFrames.length === 0) {
      throw new Error('帧序列不能为空');
    }
    const tolerance = Number(options.tolerance ?? 42);
    const targetSize = Number(options.targetSize ?? 320);
    const skipBg = Boolean(options.skipBgRemoval);
    const cleaned = rawFrames.slice(0, MAX_SEQ_FRAMES).map((f) => (skipBg ? f : removeBg(f, tolerance)));
    return alignFramesToCommonAnchor(cleaned, targetSize);
  }

  /**
   * 根据实时键鼠状态与宠物模式选取当前应播放的帧资源 Key
   */
  function selectActiveFrameKey({
    frameData = {},
    sprites = null,
    mode = 'ACTIVE',
    expression = 'neutral',
    isKeyDown = false,
    keyStrikeCount = 0,
    isMouseClicking = false,
    isHyper = false,
    time = 0
  } = {}) {
    const fd = normalizeFrameData(frameData);

    if (fd.mode === 'clips') {
      const getKeys = (clipKey) => {
        if (sprites) {
          const found = [];
          for (let i = 0; i < MAX_CLIP_FRAMES; i++) {
            const k = `${clipKey}_${i}`;
            if (sprites[k]) found.push(k);
          }
          return found;
        }
        const n = fd.clips[clipKey]?.count || 0;
        return Array.from({ length: n }, (_, i) => `${clipKey}_${i}`);
      };

      const idleKeys = getKeys('idle');
      const typingKeys = getKeys('typing');
      const clickingKeys = getKeys('clicking');

      let chosenClip = 'idle';
      let activeList = idleKeys;
      if (isKeyDown && typingKeys.length > 0) {
        chosenClip = 'typing';
        activeList = typingKeys;
      } else if (isMouseClicking && clickingKeys.length > 0) {
        chosenClip = 'clicking';
        activeList = clickingKeys;
      } else if (idleKeys.length === 0) {
        if (typingKeys.length > 0) {
          chosenClip = 'typing';
          activeList = typingKeys;
        } else if (clickingKeys.length > 0) {
          chosenClip = 'clicking';
          activeList = clickingKeys;
        }
      }

      if (activeList.length === 0) {
        return sprites?.frameIdle ? 'frameIdle' : 'neutral';
      }
      const tick = Math.floor(Math.max(0, time) * fd.fps);
      const clipLoop = fd.clips[chosenClip]?.loopMode || fd.loopMode;
      const idx = computeLoopFrameIndex(tick, activeList.length, clipLoop);
      return activeList[idx];
    }

    if (fd.mode === 'sequence') {
      const availCount = sprites
        ? Array.from({ length: fd.frameCount }, (_, i) => `seq${i}`).filter((k) => Boolean(sprites[k]))
        : Array.from({ length: fd.frameCount }, (_, i) => `seq${i}`);
      const list = availCount.length > 0 ? availCount : ['frameIdle', 'neutral'];
      const speedMul = isHyper ? 2.2 : (isKeyDown || isMouseClicking ? 1.75 : 0.65);
      const idx = Math.floor(Math.max(0, time) * fd.fps * speedMul) % list.length;
      return list[idx];
    }

    const pickValid = (...candidates) => {
      if (!sprites) return candidates[0];
      for (const k of candidates) {
        if (sprites[k]) return k;
      }
      return 'frameIdle';
    };

    if (mode === 'DRAGGED') {
      return pickValid('frameLifted', 'frameIdle', 'neutral');
    }
    if (mode === 'STRETCH') {
      return pickValid('frameStretch', 'frameTapBoth', 'frameIdle', 'neutral');
    }
    if (mode === 'YAWN' || mode === 'FEED' || expression === 'yawn') {
      return pickValid('frameYawn', 'frameIdle', 'neutral');
    }
    if (expression === 'blink' || mode === 'DOZE') {
      return pickValid('frameBlink', 'frameIdle', 'neutral');
    }

    if (isKeyDown && isMouseClicking) {
      return pickValid('frameTapBoth', 'frameTapRight', 'frameTapLeft', 'frameIdle');
    }
    if (isKeyDown) {
      // 纯按键盘：仅用角色左手（画面右侧）敲键盘，不误动右手鼠标动作
      return pickValid('frameTapRight', 'frameTapBoth', 'frameIdle');
    }
    if (isMouseClicking) {
      // 纯点鼠标：仅用角色右手（画面左侧）点击鼠标
      return pickValid('frameTapLeft', 'frameTapBoth', 'frameIdle');
    }
    return pickValid('frameIdle', 'neutral');
  }

  /**
   * 渲染 2D 游戏一体帧动画角色（含呼吸微弹、敲击瞬态挤压反馈与可选桌面贴合）
   */
  function renderFramePet(ctx, {
    character,
    sprites = null,
    mode = 'ACTIVE',
    expression = 'neutral',
    isKeyDown = false,
    keyStrikeCount = 0,
    isMouseClicking = false,
    keyStrikePulse = 0,
    clickPulse = 0,
    isHyper = false,
    time = 0,
    bodyOffsetX = 0,
    bodyOffsetY = 0,
    rotation = 0,
    scaleX = 1,
    scaleY = 1,
    clipToDesk = true
  } = {}) {
    if (!ctx || !character || !sprites) return null;
    const fd = normalizeFrameData(character.frameData);
    const activeKey = selectActiveFrameKey({
      frameData: fd,
      sprites,
      mode,
      expression,
      isKeyDown,
      keyStrikeCount,
      isMouseClicking,
      isHyper,
      time
    });
    const img = sprites[activeKey] || sprites.idle_0 || sprites.frameIdle || sprites.seq0 || sprites.neutral;
    if (!img) return null;

    const iw = img.naturalWidth || img.width || 384;
    const ih = img.naturalHeight || img.height || 384;
    const drawH = (fd.showDesk ? 246 : 274) * fd.bodyScale;
    const drawW = drawH * (iw / Math.max(1, ih));

    const impulse = fd.showDesk ? Math.max(Number(keyStrikePulse || 0), Number(clickPulse || 0)) : 0;
    const tapSquashY = fd.showDesk ? (1 - impulse * 0.045) : 1;
    const tapSquashX = fd.showDesk ? (1 + impulse * 0.032) : 1;

    const centerX = 210 + bodyOffsetX;
    const bottomY = (fd.showDesk ? 278 : 344) + fd.bodyOffsetY + bodyOffsetY;

    ctx.save();
    if (clipToDesk && fd.showDesk) {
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
    ctx.scale(scaleX * tapSquashX, scaleY * tapSquashY);
    ctx.drawImage(img, -drawW * 0.5, -drawH, drawW, drawH);
    ctx.restore();
    return activeKey;
  }

  /**
   * 锁底逐帧重采样对齐：以整组前景最大包络防举手裁切，同时将每帧底部中心精准锚定至共同底线
   */
  function alignFramesToReferenceAnchor(cleanedFrames, targetSize = 384) {
    if (!Array.isArray(cleanedFrames) || cleanedFrames.length === 0) return [];
    return alignFramesToCommonAnchor(cleanedFrames, targetSize);
  }

  /**
   * 本地校验绿幕首帧基准图是否合规（分辨率、#00FF00 绿幕占比与主体大小）
   */
  function validateGreenScreenBaseLocal(imageData) {
    if (!imageData || !imageData.width || !imageData.height || !imageData.data) {
      return {
        usable: false,
        status: 'error',
        greenRatio: 0,
        borderGreenRatio: 0,
        issues: ['图片像素数据无效'],
        metrics: { width: 0, height: 0, fgWRatio: 0, fgHRatio: 0 }
      };
    }

    const { width, height, data } = imageData;
    const issues = [];
    if (width < 220 || height < 220) {
      issues.push(`图片分辨率过低 (${width}×${height})，建议使用 320×320 以上清晰图片`);
    }

    const isChromaGreen = (r, g, b, a) => a > 120 && g > 105 && g - Math.max(r, b) > 28;
    let borderSamples = 0;
    let borderGreen = 0;
    const upperLimitY = Math.floor(height * 0.65);
    const stepX = Math.max(1, Math.floor(width / 48));
    const stepY = Math.max(1, Math.floor(height / 48));

    for (let x = 0; x < width; x += stepX) {
      const p = x * 4;
      borderSamples++;
      if (isChromaGreen(data[p], data[p + 1], data[p + 2], data[p + 3])) borderGreen++;
    }
    for (let y = 0; y < upperLimitY; y += stepY) {
      const pL = (y * width) * 4;
      const pR = (y * width + (width - 1)) * 4;
      borderSamples += 2;
      if (isChromaGreen(data[pL], data[pL + 1], data[pL + 2], data[pL + 3])) borderGreen++;
      if (isChromaGreen(data[pR], data[pR + 1], data[pR + 2], data[pR + 3])) borderGreen++;
    }
    const borderGreenRatio = borderSamples > 0 ? borderGreen / borderSamples : 0;

    let totalSamples = 0;
    let totalGreen = 0;
    const gridStep = Math.max(2, Math.floor(Math.min(width, height) / 80));
    for (let y = 0; y < height; y += gridStep) {
      for (let x = 0; x < width; x += gridStep) {
        const p = (y * width + x) * 4;
        totalSamples++;
        if (isChromaGreen(data[p], data[p + 1], data[p + 2], data[p + 3])) totalGreen++;
      }
    }
    const greenRatio = totalSamples > 0 ? totalGreen / totalSamples : 0;

    if (borderGreenRatio < 0.45 || greenRatio < 0.15 || greenRatio > 0.88) {
      issues.push('未检测到纯绿幕背景 (#00FF00)，请先点「AI 生成绿幕带桌首帧」或对照参考图上传绿幕图');
    }

    const cleaned = removeBg(imageData, 46);
    const bbox = extractBBox(cleaned, 20);
    const fgWRatio = bbox.width / width;
    const fgHRatio = bbox.height / height;
    if (bbox.pixelCount < 100 || fgWRatio < 0.28 || fgHRatio < 0.32) {
      issues.push('主体人物或桌面占比过小，请确保人+桌居中饱满构图');
    }

    return {
      usable: issues.length === 0,
      status: issues.length === 0 ? 'ok' : 'error',
      greenRatio,
      borderGreenRatio,
      issues,
      metrics: { width, height, fgWRatio, fgHRatio }
    };
  }

  /**
   * 对 3 段视频抽出的原始帧执行绿幕去背，并共享同一刚性坐标变换锚定到目标画布（保证切动作 0 晃动）
   */
  function alignVideoClipsToLockedBase(clipsMap = {}, options = {}) {
    const size = clamp(Math.round(Number(options.targetSize ?? 384)), 64, 640);
    const tolerance = Number(options.tolerance ?? 44);
    const skipBg = Boolean(options.skipBgRemoval);

    const cleanedClips = {};
    const allCleaned = [];
    for (const k of VIDEO_CLIP_KEYS) {
      const list = Array.isArray(clipsMap[k]) ? clipsMap[k].slice(0, MAX_CLIP_FRAMES) : [];
      cleanedClips[k] = list.map((f) => {
        const c = skipBg ? createImgData(f.width, f.height, f.data) : removeBg(f, tolerance);
        allCleaned.push(c);
        return c;
      });
    }

    const baseCleaned = clipsMap.baseFrame
      ? (skipBg
          ? createImgData(clipsMap.baseFrame.width, clipsMap.baseFrame.height, clipsMap.baseFrame.data)
          : removeBg(clipsMap.baseFrame, tolerance))
      : null;

    if (allCleaned.length === 0 && !baseCleaned) {
      return { idle: [], typing: [], clicking: [] };
    }

    const refFrame = baseCleaned || allCleaned[0];
    const refW = refFrame.width;
    const refH = refFrame.height;

    let minX = refW;
    let minY = refH;
    let maxX = -1;
    let maxY = -1;
    const unionTargets = baseCleaned ? [baseCleaned, ...allCleaned] : allCleaned;
    for (const img of unionTargets) {
      const b = extractBBox(img, 18);
      if (b.pixelCount < 10) continue;
      const sxMul = img.width ? (refW / img.width) : 1;
      const syMul = img.height ? (refH / img.height) : 1;
      minX = Math.min(minX, b.minX * sxMul);
      minY = Math.min(minY, b.minY * syMul);
      maxX = Math.max(maxX, b.maxX * sxMul);
      maxY = Math.max(maxY, b.maxY * syMul);
    }

    if (maxX <= minX || maxY <= minY) {
      minX = refW * 0.1;
      minY = refH * 0.08;
      maxX = refW * 0.9;
      maxY = refH * 0.94;
    }

    const uWidth = Math.max(16, maxX - minX + 1);
    const uHeight = Math.max(16, maxY - minY + 1);
    const fitScale = Math.min((size * 0.86) / uWidth, (size * 0.88) / uHeight);
    const originX = size * 0.5 - ((minX + maxX) * 0.5) * fitScale;
    const originY = size * 0.94 - maxY * fitScale;

    const resampleRigid = (srcImg) => {
      const dst = createImgData(size, size);
      const sxMul = srcImg.width / refW;
      const syMul = srcImg.height / refH;
      const samplePx = (ix, iy) => {
        if (ix < 0 || ix >= srcImg.width || iy < 0 || iy >= srcImg.height) {
          return [0, 0, 0, 0];
        }
        const sp = (iy * srcImg.width + ix) * 4;
        return [srcImg.data[sp], srcImg.data[sp + 1], srcImg.data[sp + 2], srcImg.data[sp + 3]];
      };

      for (let dy = 0; dy < size; dy++) {
        const sy = ((dy - originY) / fitScale) * syMul;
        if (sy < -0.5 || sy > srcImg.height - 0.5) continue;
        const y0 = Math.floor(sy);
        const y1 = y0 + 1;
        const wy = sy - y0;
        for (let dx = 0; dx < size; dx++) {
          const sx = ((dx - originX) / fitScale) * sxMul;
          if (sx < -0.5 || sx > srcImg.width - 0.5) continue;
          const x0 = Math.floor(sx);
          const x1 = x0 + 1;
          const wx = sx - x0;

          const p00 = samplePx(x0, y0);
          const p10 = samplePx(x1, y0);
          const p01 = samplePx(x0, y1);
          const p11 = samplePx(x1, y1);
          const w00 = (1 - wx) * (1 - wy);
          const w10 = wx * (1 - wy);
          const w01 = (1 - wx) * wy;
          const w11 = wx * wy;
          const a00 = p00[3] * w00;
          const a10 = p10[3] * w10;
          const a01 = p01[3] * w01;
          const a11 = p11[3] * w11;
          const aSum = a00 + a10 + a01 + a11;
          if (aSum < 1) continue;

          const dp = (dy * size + dx) * 4;
          dst.data[dp] = Math.round((p00[0] * a00 + p10[0] * a10 + p01[0] * a01 + p11[0] * a11) / aSum);
          dst.data[dp + 1] = Math.round((p00[1] * a00 + p10[1] * a10 + p01[1] * a01 + p11[1] * a11) / aSum);
          dst.data[dp + 2] = Math.round((p00[2] * a00 + p10[2] * a10 + p01[2] * a01 + p11[2] * a11) / aSum);
          dst.data[dp + 3] = Math.min(255, Math.round(aSum));
        }
      }
      return dst;
    };

    const result = {};
    for (const k of VIDEO_CLIP_KEYS) {
      result[k] = cleanedClips[k].map(resampleRigid);
    }
    return result;
  }

  return {
    FRAME_SHEET_KEYS,
    FRAME_EXTRA_KEYS,
    VIDEO_CLIP_KEYS,
    MAX_SEQ_FRAMES,
    MAX_CLIP_FRAMES,
    normalizeFrameData,
    computeLoopFrameIndex,
    alignFramesToCommonAnchor,
    alignFramesToReferenceAnchor,
    alignVideoClipsToLockedBase,
    validateGreenScreenBaseLocal,
    sliceSpriteSheet2x2,
    normalizeFrameSequence,
    selectActiveFrameKey,
    renderFramePet
  };
});
