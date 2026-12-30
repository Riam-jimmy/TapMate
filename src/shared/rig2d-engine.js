(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.Rig2DEngine = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const LOGICAL_WIDTH = 420;
  const LOGICAL_HEIGHT = 380;
  const DESK_ANCHOR_X = 210;
  const DESK_ANCHOR_Y = 326;

  const JOINT_KEYS = [
    'headTop',
    'headCenter',
    'leftEye',
    'rightEye',
    'mouth',
    'neck',
    'chest',
    'hip',
    'leftArmShoulder',
    'leftArmElbow',
    'leftArmWrist',
    'rightArmShoulder',
    'rightArmElbow',
    'rightArmWrist'
  ];

  const JOINT_LABELS = {
    headTop: '头顶',
    headCenter: '头部中心',
    leftEye: '左眼（画面左）',
    rightEye: '右眼（画面右）',
    mouth: '嘴巴',
    neck: '颈部',
    chest: '胸口重心',
    hip: '坐姿腰底',
    leftArmShoulder: '鼠标肩（左）',
    leftArmElbow: '鼠标肘（左）',
    leftArmWrist: '鼠标腕（左）',
    rightArmShoulder: '键盘肩（右）',
    rightArmElbow: '键盘肘（右）',
    rightArmWrist: '键盘腕（右）'
  };

  const DEFAULT_PALETTE = {
    sleeveMain: '#38BDF8',
    sleeveLight: '#7DD3FC',
    sleeveDark: '#1E293B',
    sleeveTrim: '#F8FAFC',
    skin: '#FFE8DD',
    skinShade: '#F6BEB2',
    outline: '#273152',
    bowColor: '#F472B6'
  };

  const DEFAULT_JOINTS = {
    headTop: { x: 0.5, y: 0.08 },
    headCenter: { x: 0.5, y: 0.30 },
    leftEye: { x: 0.42, y: 0.31 },
    rightEye: { x: 0.58, y: 0.31 },
    mouth: { x: 0.5, y: 0.41 },
    neck: { x: 0.5, y: 0.49 },
    chest: { x: 0.5, y: 0.65 },
    hip: { x: 0.5, y: 0.90 },
    leftArmShoulder: { x: 0.33, y: 0.56 },
    leftArmElbow: { x: 0.23, y: 0.72 },
    leftArmWrist: { x: 0.24, y: 0.85 },
    rightArmShoulder: { x: 0.67, y: 0.56 },
    rightArmElbow: { x: 0.77, y: 0.72 },
    rightArmWrist: { x: 0.76, y: 0.85 }
  };

  const HEX_RE = /^#[0-9a-fA-F]{6}$/;

  function clamp(val, min, max) {
    if (!Number.isFinite(val)) return min;
    return Math.max(min, Math.min(max, val));
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function sanitizeHex(val, fallback) {
    const str = String(val || '').trim();
    return HEX_RE.test(str) ? str.toUpperCase() : fallback;
  }

  function createImageData(width, height, sourceData = null) {
    const data = sourceData
      ? new Uint8ClampedArray(sourceData)
      : new Uint8ClampedArray(width * height * 4);
    if (typeof ImageData !== 'undefined') {
      try {
        return new ImageData(data, width, height);
      } catch {
        // Fallback for non-browser shims
      }
    }
    return { width, height, data };
  }

  function rgbToHex(r, g, b) {
    const toHex = (n) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0').toUpperCase();
    return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
  }

  function adjustHex(hex, factor) {
    const clean = sanitizeHex(hex, '#38BDF8');
    const r = parseInt(clean.slice(1, 3), 16);
    const g = parseInt(clean.slice(3, 5), 16);
    const b = parseInt(clean.slice(5, 7), 16);
    if (factor >= 0) {
      return rgbToHex(
        lerp(r, 255, factor),
        lerp(g, 255, factor),
        lerp(b, 255, factor)
      );
    }
    const dark = -factor;
    return rgbToHex(
      lerp(r, 18, dark),
      lerp(g, 24, dark),
      lerp(b, 42, dark)
    );
  }

  /**
   * 规范化 2D 骨骼绑定数据结构，保证所有 14 关节点、缩放参数与配色主题合法完整
   */
  function normalizeRigData(raw = {}) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const rawJoints = src.joints && typeof src.joints === 'object' ? src.joints : {};
    const joints = {};
    for (const key of JOINT_KEYS) {
      const def = DEFAULT_JOINTS[key];
      const pt = rawJoints[key];
      joints[key] = {
        x: clamp(Number(pt?.x ?? def.x), 0.01, 0.99),
        y: clamp(Number(pt?.y ?? def.y), 0.01, 0.99)
      };
    }

    // 确保右眼位于左眼右侧、颈低于头
    if (joints.rightEye.x < joints.leftEye.x) {
      const tmp = joints.leftEye;
      joints.leftEye = joints.rightEye;
      joints.rightEye = tmp;
    }

    const rawPalette = src.palette && typeof src.palette === 'object' ? src.palette : {};
    const sleeveMain = sanitizeHex(rawPalette.sleeveMain, DEFAULT_PALETTE.sleeveMain);
    const palette = {
      sleeveMain,
      sleeveLight: sanitizeHex(rawPalette.sleeveLight, adjustHex(sleeveMain, 0.28)),
      sleeveDark: sanitizeHex(rawPalette.sleeveDark, adjustHex(sleeveMain, -0.35)),
      sleeveTrim: sanitizeHex(rawPalette.sleeveTrim, DEFAULT_PALETTE.sleeveTrim),
      skin: sanitizeHex(rawPalette.skin, DEFAULT_PALETTE.skin),
      skinShade: sanitizeHex(rawPalette.skinShade, DEFAULT_PALETTE.skinShade),
      outline: sanitizeHex(rawPalette.outline, DEFAULT_PALETTE.outline),
      bowColor: sanitizeHex(rawPalette.bowColor, DEFAULT_PALETTE.bowColor)
    };

    const rawBBox = src.bbox && typeof src.bbox === 'object' ? src.bbox : null;
    const bbox = rawBBox
      ? {
          minX: Math.max(0, Math.round(Number(rawBBox.minX) || 0)),
          minY: Math.max(0, Math.round(Number(rawBBox.minY) || 0)),
          maxX: Math.max(1, Math.round(Number(rawBBox.maxX) || 1)),
          maxY: Math.max(1, Math.round(Number(rawBBox.maxY) || 1)),
          width: Math.max(1, Math.round(Number(rawBBox.width) || 1)),
          height: Math.max(1, Math.round(Number(rawBBox.height) || 1))
        }
      : null;

    return {
      version: 1,
      armMode: src.armMode === 'procedural' ? 'procedural' : 'cutout',
      bodyOffsetY: clamp(Number(src.bodyOffsetY ?? 0), -80, 80),
      bodyScale: clamp(Number(src.bodyScale ?? 1), 0.65, 1.5),
      armWidthRatio: clamp(Number(src.armWidthRatio ?? 0.13), 0.06, 0.24),
      eyeRadius: clamp(Number(src.eyeRadius ?? 0.036), 0.015, 0.08),
      mouthRadius: clamp(Number(src.mouthRadius ?? 0.028), 0.012, 0.07),
      joints,
      palette,
      ...(bbox ? { bbox } : {}),
      warnings: Array.isArray(src.warnings) ? src.warnings.slice(0, 6).map((w) => String(w)) : []
    };
  }

  /**
   * 统计非透明前景包围盒 (alpha > threshold)
   */
  function extractForegroundBBox(imageData, alphaThreshold = 20) {
    if (!imageData || !imageData.data || !imageData.width || !imageData.height) {
      return { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0, pixelCount: 0 };
    }
    const { width, height, data } = imageData;
    let minX = width;
    let minY = height;
    let maxX = -1;
    let maxY = -1;
    let pixelCount = 0;

    for (let y = 0; y < height; y++) {
      const rowOffset = y * width * 4;
      for (let x = 0; x < width; x++) {
        const a = data[rowOffset + x * 4 + 3];
        if (a > alphaThreshold) {
          pixelCount++;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }

    if (pixelCount === 0 || maxX < minX || maxY < minY) {
      return { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0, pixelCount: 0 };
    }
    return {
      minX,
      minY,
      maxX,
      maxY,
      width: maxX - minX + 1,
      height: maxY - minY + 1,
      pixelCount
    };
  }

  /**
   * 无 API Key 或离线时的启发式 14 关节点模板（按前景包围盒自动生成合理 Q 版/半身比例）
   */
  function buildHeuristicRigFromBBox(bbox, imgW, imgH) {
    const safeW = Math.max(1, imgW || 512);
    const safeH = Math.max(1, imgH || 512);
    const box = bbox && bbox.width > 4 && bbox.height > 4
      ? bbox
      : { minX: safeW * 0.15, minY: safeH * 0.08, maxX: safeW * 0.85, maxY: safeH * 0.94 };

    const nx = (rx) => clamp((box.minX + (box.maxX - box.minX) * rx) / safeW, 0.02, 0.98);
    const ny = (ry) => clamp((box.minY + (box.maxY - box.minY) * ry) / safeH, 0.02, 0.98);

    return normalizeRigData({
      armMode: 'cutout',
      joints: {
        headTop: { x: nx(0.5), y: ny(0.05) },
        headCenter: { x: nx(0.5), y: ny(0.28) },
        leftEye: { x: nx(0.41), y: ny(0.29) },
        rightEye: { x: nx(0.59), y: ny(0.29) },
        mouth: { x: nx(0.5), y: ny(0.39) },
        neck: { x: nx(0.5), y: ny(0.48) },
        chest: { x: nx(0.5), y: ny(0.66) },
        hip: { x: nx(0.5), y: ny(0.92) },
        leftArmShoulder: { x: nx(0.29), y: ny(0.55) },
        leftArmElbow: { x: nx(0.18), y: ny(0.71) },
        leftArmWrist: { x: nx(0.17), y: ny(0.84) },
        rightArmShoulder: { x: nx(0.71), y: ny(0.55) },
        rightArmElbow: { x: nx(0.82), y: ny(0.71) },
        rightArmWrist: { x: nx(0.83), y: ny(0.84) }
      },
      bbox: {
        minX: Math.round(box.minX),
        minY: Math.round(box.minY),
        maxX: Math.round(box.maxX),
        maxY: Math.round(box.maxY),
        width: Math.round(box.maxX - box.minX + 1),
        height: Math.round(box.maxY - box.minY + 1)
      }
    });
  }

  /**
   * 从人物躯干袖区/面颊区/描边自动提取配色主题，供骨骼萌手与桌面外设自动配色
   */
  function samplePaletteFromImageData(imageData, rigData) {
    if (!imageData || !imageData.data) return { ...DEFAULT_PALETTE };
    const { width, height, data } = imageData;
    const rig = normalizeRigData(rigData);

    const sampleRegion = (cxNorm, cyNorm, radNorm, filterFn) => {
      const cx = Math.round(cxNorm * width);
      const cy = Math.round(cyNorm * height);
      const rad = Math.max(3, Math.round(radNorm * Math.min(width, height)));
      let sumR = 0;
      let sumG = 0;
      let sumB = 0;
      let count = 0;
      const y0 = Math.max(0, cy - rad);
      const y1 = Math.min(height - 1, cy + rad);
      const x0 = Math.max(0, cx - rad);
      const x1 = Math.min(width - 1, cx + rad);
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          const i = (y * width + x) * 4;
          const a = data[i + 3];
          if (a < 180) continue;
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          if (!filterFn || filterFn(r, g, b)) {
            sumR += r;
            sumG += g;
            sumB += b;
            count++;
          }
        }
      }
      if (count === 0) return null;
      return rgbToHex(sumR / count, sumG / count, sumB / count);
    };

    const j = rig.joints;
    const sleeveSample =
      sampleRegion(j.chest.x, j.chest.y, 0.12, (r, g, b) => (r + g + b) > 90 && (r + g + b) < 700) ||
      sampleRegion(j.leftArmShoulder.x, j.leftArmShoulder.y, 0.08, (r, g, b) => (r + g + b) > 90) ||
      DEFAULT_PALETTE.sleeveMain;

    const skinSample =
      sampleRegion(j.mouth.x, lerp(j.leftEye.y, j.mouth.y, 0.45), 0.06, (r, g, b) => r >= b && r > 175 && g > 130) ||
      DEFAULT_PALETTE.skin;

    const outlineSample =
      sampleRegion(j.chest.x, j.chest.y, 0.18, (r, g, b) => r < 95 && g < 95 && b < 110) ||
      DEFAULT_PALETTE.outline;

    return {
      sleeveMain: sleeveSample,
      sleeveLight: adjustHex(sleeveSample, 0.25),
      sleeveDark: adjustHex(sleeveSample, -0.34),
      sleeveTrim: DEFAULT_PALETTE.sleeveTrim,
      skin: skinSample,
      skinShade: adjustHex(skinSample, -0.14),
      outline: outlineSample,
      bowColor: adjustHex(sleeveSample, 0.15)
    };
  }

  /**
   * 本地智能去背兜底（顶部/侧边采样 + 绿幕自动识别 + 外围 BFS 泛洪剥离 + 2px 柔边羽化与绿边净化）
   * 若图片周边本来已是透明通道 (>60% 边缘透明) 且非 force，则保留原图透明像素不误伤
   */
  function smartRemoveBackground(imageData, options = {}) {
    const { width, height, data } = imageData;
    const out = new Uint8ClampedArray(data);
    const tolerance = clamp(Number(options.tolerance ?? 42), 12, 120);
    const featherRange = clamp(Number(options.feather ?? 18), 4, 48);
    const force = Boolean(options.force);

    // 1. 四条边透明比例检测 + 仅从顶部与左右上半边采样背景（避开底边紧贴的头发/衣物）
    let borderTotal = 0;
    let borderTransparent = 0;
    const bgSamples = [];
    const upperLimitY = Math.floor(height * 0.62);
    const sampleBorder = (x, y, collectBg) => {
      const i = (y * width + x) * 4;
      borderTotal++;
      const a = data[i + 3];
      if (a < 25) {
        borderTransparent++;
      } else if (collectBg) {
        bgSamples.push([data[i], data[i + 1], data[i + 2]]);
      }
    };

    const stepX = Math.max(1, Math.floor(width / 48));
    const stepY = Math.max(1, Math.floor(height / 48));
    for (let x = 0; x < width; x += stepX) {
      sampleBorder(x, 0, true);
      sampleBorder(x, height - 1, false);
    }
    for (let y = 0; y < height; y += stepY) {
      const collect = y < upperLimitY;
      sampleBorder(0, y, collect);
      sampleBorder(width - 1, y, collect);
    }

    if (!force && borderTotal > 0 && borderTransparent / borderTotal > 0.6) {
      return createImageData(width, height, out);
    }
    if (bgSamples.length === 0) {
      return createImageData(width, height, out);
    }

    // 2. 自动识别绿幕模式，防止角色头发/衣物颜色混入背景色簇
    const isChromaGreenSample = (r, g, b) => g > 110 && g - Math.max(r, b) > 30;
    let greenCount = 0;
    for (const [r, g, b] of bgSamples) {
      if (isChromaGreenSample(r, g, b)) greenCount++;
    }
    const isGreenScreen = greenCount / bgSamples.length >= 0.35;

    const aggregateClusters = (samples) => {
      const buckets = new Map();
      for (const [r, g, b] of samples) {
        const key = `${r >> 4}_${g >> 4}_${b >> 4}`;
        let entry = buckets.get(key);
        if (!entry) {
          entry = { r: 0, g: 0, b: 0, count: 0 };
          buckets.set(key, entry);
        }
        entry.r += r;
        entry.g += g;
        entry.b += b;
        entry.count++;
      }
      return Array.from(buckets.values())
        .sort((a, b) => b.count - a.count)
        .map((c) => ({
          r: c.r / c.count,
          g: c.g / c.count,
          b: c.b / c.count,
          count: c.count
        }));
    };

    let clusters = [];
    if (isGreenScreen) {
      const greenSamples = bgSamples.filter(([r, g, b]) => isChromaGreenSample(r, g, b));
      clusters = aggregateClusters(greenSamples)
        .filter((c) => c.g > Math.max(c.r, c.b) + 25)
        .slice(0, 4);
    } else {
      const sorted = aggregateClusters(bgSamples);
      if (sorted.length > 0) {
        const primary = sorted[0];
        clusters.push(primary);
        for (let k = 1; k < sorted.length && clusters.length < 2; k++) {
          const cand = sorted[k];
          const dr = cand.r - primary.r;
          const dg = cand.g - primary.g;
          const db = cand.b - primary.b;
          const dist = Math.sqrt(dr * dr + dg * dg + db * db);
          if (dist <= 32 || cand.count >= bgSamples.length * 0.3) {
            clusters.push(cand);
          }
        }
      }
    }

    if (clusters.length === 0) {
      return createImageData(width, height, out);
    }

    const bgDist = (r, g, b) => {
      let best = Infinity;
      for (let k = 0; k < clusters.length; k++) {
        const c = clusters[k];
        const dr = r - c.r;
        const dg = g - c.g;
        const db = b - c.b;
        const d = Math.sqrt(dr * dr + dg * dg + db * db);
        if (d < best) best = d;
      }
      return best;
    };

    const isBgPixel = (r, g, b, tol) => {
      if (isGreenScreen) {
        if (g > 105 && g - Math.max(r, b) > 28) return true;
        return g > Math.max(r, b) + 12 && bgDist(r, g, b) <= tol;
      }
      return bgDist(r, g, b) <= tol;
    };

    const totalPx = width * height;
    const visited = new Uint8Array(totalPx);
    const removed = new Uint8Array(totalPx);
    const queue = new Int32Array(totalPx);
    let head = 0;
    let tail = 0;

    const tryEnqueue = (x, y, maxTol = tolerance) => {
      const idx = y * width + x;
      if (visited[idx]) return;
      visited[idx] = 1;
      const p = idx * 4;
      if (out[p + 3] < 20) {
        removed[idx] = 1;
        queue[tail++] = idx;
        return;
      }
      if (isBgPixel(out[p], out[p + 1], out[p + 2], maxTol)) {
        removed[idx] = 1;
        out[p + 3] = 0;
        queue[tail++] = idx;
      }
    };

    const bottomTol = isGreenScreen ? tolerance : tolerance * 0.75;
    for (let x = 0; x < width; x++) {
      tryEnqueue(x, 0, tolerance);
      tryEnqueue(x, height - 1, bottomTol);
    }
    for (let y = 1; y < height - 1; y++) {
      tryEnqueue(0, y, tolerance);
      tryEnqueue(width - 1, y, tolerance);
    }

    while (head < tail) {
      const idx = queue[head++];
      const x = idx % width;
      const y = (idx - x) / width;
      if (x > 0) tryEnqueue(x - 1, y, tolerance);
      if (x + 1 < width) tryEnqueue(x + 1, y, tolerance);
      if (y > 0) tryEnqueue(x, y - 1, tolerance);
      if (y + 1 < height) tryEnqueue(x, y + 1, tolerance);
    }

    // 3. 对紧邻被移除背景的前景边缘 1-2px 做柔羽化与绿幕溢色净化
    const dirs = [-1, 1, -width, width];
    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        const idx = y * width + x;
        if (removed[idx]) continue;
        const p = idx * 4;
        if (out[p + 3] === 0) continue;

        let touchesRemoved1px = false;
        for (let k = 0; k < 4; k++) {
          if (removed[idx + dirs[k]]) {
            touchesRemoved1px = true;
            break;
          }
        }
        let touchesRemoved2px = touchesRemoved1px;
        if (!touchesRemoved2px && isGreenScreen) {
          outer: for (let dy = -2; dy <= 2; dy++) {
            const ny = y + dy;
            if (ny < 0 || ny >= height) continue;
            for (let dx = -2; dx <= 2; dx++) {
              const nx = x + dx;
              if (nx < 0 || nx >= width) continue;
              if (removed[ny * width + nx]) {
                touchesRemoved2px = true;
                break outer;
              }
            }
          }
        }
        if (!touchesRemoved2px) continue;

        const r = out[p];
        const g = out[p + 1];
        const b = out[p + 2];
        if (touchesRemoved1px && (!isGreenScreen || g > Math.max(r, b) + 12)) {
          const d = bgDist(r, g, b);
          if (d < tolerance + featherRange) {
            const factor = clamp((d - tolerance * 0.65) / (tolerance * 0.35 + featherRange), 0.12, 1);
            out[p + 3] = Math.round(out[p + 3] * factor);
          }
        }
        // 绿幕溢色净化
        if (g > Math.max(r, b) + 12) {
          out[p + 1] = Math.round(Math.max(r, b) + 6);
        }
      }
    }

    return createImageData(width, height, out);
  }

  function pointToSegmentDistSq(px, py, ax, ay, bx, by) {
    const abx = bx - ax;
    const aby = by - ay;
    const lenSq = abx * abx + aby * aby;
    if (lenSq < 1e-6) {
      const dx = px - ax;
      const dy = py - ay;
      return { distSq: dx * dx + dy * dy, t: 0 };
    }
    const t = clamp(((px - ax) * abx + (py - ay) * aby) / lenSq, 0, 1);
    const cx = ax + abx * t;
    const cy = ay + aby * t;
    const dx = px - cx;
    const dy = py - cy;
    return { distSq: dx * dx + dy * dy, t };
  }

  /**
   * 依据 14 关节点胶囊距离场自动生成手臂分区遮罩
   * 返回 Uint8Array(w * h)：0=躯干与头部，1=画面左臂(鼠标)，2=画面右臂(键盘)
   */
  function generateAutoArmMask(imageData, rigData) {
    const width = imageData.width;
    const height = imageData.height;
    const data = imageData.data;
    const rig = normalizeRigData(rigData);
    const j = rig.joints;

    const toPx = (pt) => ({ x: pt.x * width, y: pt.y * height });
    const headCenter = toPx(j.headCenter);
    const neck = toPx(j.neck);
    const chest = toPx(j.chest);
    const hip = toPx(j.hip);

    const ls = toPx(j.leftArmShoulder);
    const le = toPx(j.leftArmElbow);
    const lw = toPx(j.leftArmWrist);

    const rs = toPx(j.rightArmShoulder);
    const re = toPx(j.rightArmElbow);
    const rw = toPx(j.rightArmWrist);

    const baseScale = Math.max(40, Math.hypot(hip.x - headCenter.x, hip.y - headCenter.y));
    const armRadius = Math.max(6, rig.armWidthRatio * Math.min(width, height) * 0.52);
    const armRadiusSq = armRadius * armRadius;
    const handRadiusSq = (armRadius * 1.25) * (armRadius * 1.25);

    // 保护头与中轴躯干不被手臂误切
    const headProtectSq = Math.pow(baseScale * 0.25, 2);
    const torsoCoreWidth = Math.max(8, Math.abs(rs.x - ls.x) * 0.36);

    const mask = new Uint8Array(width * height);

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const idx = y * width + x;
        if (data[idx * 4 + 3] < 16) continue;

        // 头部以上受保护不切
        const dHeadSq = (x - headCenter.x) ** 2 + (y - headCenter.y) ** 2;
        if (dHeadSq < headProtectSq && y < neck.y + armRadius * 0.35) {
          continue;
        }

        // 中心脊柱安全走廊保护（chest <-> hip）
        const spineSeg = pointToSegmentDistSq(x, y, neck.x, neck.y, hip.x, hip.y);
        if (spineSeg.distSq < torsoCoreWidth * torsoCoreWidth) {
          continue;
        }

        const lUpper = pointToSegmentDistSq(x, y, ls.x, ls.y, le.x, le.y);
        const lLower = pointToSegmentDistSq(x, y, le.x, le.y, lw.x, lw.y);
        const lHandDistSq = (x - lw.x) ** 2 + (y - lw.y) ** 2;
        const leftHit =
          lUpper.distSq <= armRadiusSq ||
          lLower.distSq <= armRadiusSq ||
          lHandDistSq <= handRadiusSq;
        const leftScore = Math.min(lUpper.distSq, lLower.distSq, lHandDistSq);

        const rUpper = pointToSegmentDistSq(x, y, rs.x, rs.y, re.x, re.y);
        const rLower = pointToSegmentDistSq(x, y, re.x, re.y, rw.x, rw.y);
        const rHandDistSq = (x - rw.x) ** 2 + (y - rw.y) ** 2;
        const rightHit =
          rUpper.distSq <= armRadiusSq ||
          rLower.distSq <= armRadiusSq ||
          rHandDistSq <= handRadiusSq;
        const rightScore = Math.min(rUpper.distSq, rLower.distSq, rHandDistSq);

        if (leftHit && rightHit) {
          mask[idx] = leftScore <= rightScore ? 1 : 2;
        } else if (leftHit) {
          mask[idx] = 1;
        } else if (rightHit) {
          mask[idx] = 2;
        }
      }
    }

    return mask;
  }

  /**
   * 按分区遮罩把原图拆分为独立图层（torsoData / leftArmData / rightArmData），
   * 并对被手臂遮挡剥离后的躯干肩腋邻域做纹理扩散修补，避免抬臂露洞
   */
  function segmentCharacterLayers(sourceImageData, rigData, customArmMask = null) {
    const { width, height, data } = sourceImageData;
    const armMask =
      customArmMask && customArmMask.length === width * height
        ? new Uint8Array(customArmMask)
        : generateAutoArmMask(sourceImageData, rigData);

    const torsoOut = new Uint8ClampedArray(width * height * 4);
    const leftOut = new Uint8ClampedArray(width * height * 4);
    const rightOut = new Uint8ClampedArray(width * height * 4);

    for (let idx = 0; idx < width * height; idx++) {
      const p = idx * 4;
      const a = data[p + 3];
      if (a === 0) continue;
      const label = armMask[idx];
      if (label === 1) {
        leftOut[p] = data[p];
        leftOut[p + 1] = data[p + 1];
        leftOut[p + 2] = data[p + 2];
        leftOut[p + 3] = a;
      } else if (label === 2) {
        rightOut[p] = data[p];
        rightOut[p + 1] = data[p + 1];
        rightOut[p + 2] = data[p + 2];
        rightOut[p + 3] = a;
      } else {
        torsoOut[p] = data[p];
        torsoOut[p + 1] = data[p + 1];
        torsoOut[p + 2] = data[p + 2];
        torsoOut[p + 3] = a;
      }
    }

    // 仅对“挨着躯干边缘而被归类为手臂”的空洞接缝区域向外扩散填补 8px（仅扫描接缝包围盒提速 10x）
    const seamBuffer = new Uint8ClampedArray(torsoOut);
    const holeMask = new Uint8Array(width * height);
    let minHX = width;
    let minHY = height;
    let maxHX = -1;
    let maxHY = -1;
    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        const idx = y * width + x;
        if (armMask[idx] === 0 || data[idx * 4 + 3] < 20) continue;
        if (
          torsoOut[(idx - 1) * 4 + 3] > 20 ||
          torsoOut[(idx + 1) * 4 + 3] > 20 ||
          torsoOut[(idx - width) * 4 + 3] > 20 ||
          torsoOut[(idx + width) * 4 + 3] > 20
        ) {
          holeMask[idx] = 1;
          if (x < minHX) minHX = x;
          if (x > maxHX) maxHX = x;
          if (y < minHY) minHY = y;
          if (y > maxHY) maxHY = y;
        }
      }
    }

    if (maxHX >= minHX && maxHY >= minHY) {
      const scanX0 = Math.max(1, minHX - 9);
      const scanY0 = Math.max(1, minHY - 9);
      const scanX1 = Math.min(width - 2, maxHX + 9);
      const scanY1 = Math.min(height - 2, maxHY + 9);
      const neighborOffsets = [
        [-1, 0], [1, 0], [0, -1], [0, 1],
        [-1, -1], [1, -1], [-1, 1], [1, 1]
      ];

      for (let pass = 0; pass < 8; pass++) {
        const nextSnapshot = new Uint8ClampedArray(seamBuffer);
        let filledAny = false;
        for (let y = scanY0; y <= scanY1; y++) {
          for (let x = scanX0; x <= scanX1; x++) {
            const idx = y * width + x;
            if (armMask[idx] === 0 || data[idx * 4 + 3] < 20) continue;
            const p = idx * 4;
            if (seamBuffer[p + 3] > 180) continue;
            if (pass === 0 && !holeMask[idx]) continue;

            let sumR = 0;
            let sumG = 0;
            let sumB = 0;
            let sumA = 0;
            let cnt = 0;
            for (let k = 0; k < neighborOffsets.length; k++) {
              const nx = x + neighborOffsets[k][0];
              const ny = y + neighborOffsets[k][1];
              const np = (ny * width + nx) * 4;
              if (seamBuffer[np + 3] > 120) {
                sumR += seamBuffer[np];
                sumG += seamBuffer[np + 1];
                sumB += seamBuffer[np + 2];
                sumA += seamBuffer[np + 3];
                cnt++;
              }
            }
            if (cnt > 0) {
              nextSnapshot[p] = Math.round(sumR / cnt);
              nextSnapshot[p + 1] = Math.round(sumG / cnt);
              nextSnapshot[p + 2] = Math.round(sumB / cnt);
              nextSnapshot[p + 3] = Math.round((sumA / cnt) * (1 - pass * 0.08));
              filledAny = true;
            }
          }
        }
        seamBuffer.set(nextSnapshot);
        if (!filledAny) break;
      }
    }

    return {
      torsoData: createImageData(width, height, seamBuffer),
      leftArmData: createImageData(width, height, leftOut),
      rightArmData: createImageData(width, height, rightOut),
      armMask
    };
  }

  /**
   * 2-Bone Analytical IK 求解器（含安全软距离钳位与方向防反转）
   */
  function solveTwoBoneIK(shoulder, target, len1, len2, bendSign = 1) {
    const l1 = Math.max(4, Number(len1) || 40);
    const l2 = Math.max(4, Number(len2) || 40);
    const dx = (target?.x ?? shoulder.x) - shoulder.x;
    const dy = (target?.y ?? shoulder.y) - shoulder.y;
    const rawDist = Math.hypot(dx, dy);

    const minDist = Math.abs(l1 - l2) + 2;
    const maxDist = (l1 + l2) * 0.985;
    const dist = clamp(rawDist < 1e-4 ? minDist : rawDist, minDist, Math.max(minDist + 0.5, maxDist));
    const clamped = rawDist < minDist || rawDist > maxDist;

    const baseAngle = rawDist < 1e-4 ? Math.PI * 0.5 : Math.atan2(dy, dx);
    const cosAngle1 = clamp((l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist), -1, 1);
    const angleOffset1 = Math.acos(cosAngle1);
    const sign = bendSign >= 0 ? 1 : -1;
    const upperAngle = baseAngle + sign * angleOffset1;

    const elbow = {
      x: shoulder.x + Math.cos(upperAngle) * l1,
      y: shoulder.y + Math.sin(upperAngle) * l1
    };
    const wrist = {
      x: shoulder.x + Math.cos(baseAngle) * dist,
      y: shoulder.y + Math.sin(baseAngle) * dist
    };
    const lowerAngle = Math.atan2(wrist.y - elbow.y, wrist.x - elbow.x);

    return {
      shoulder: { x: shoulder.x, y: shoulder.y },
      elbow,
      wrist,
      upperAngle,
      lowerAngle,
      clamped
    };
  }

  /**
   * 为指定区域生成三角网格（跳过全透明网格单元）
   */
  function buildGridMesh(bbox, cols = 12, rows = 14, alphaData = null, imgW = 0, imgH = 0) {
    const x0 = bbox?.minX ?? 0;
    const y0 = bbox?.minY ?? 0;
    const bw = Math.max(4, bbox?.width ?? (imgW || 128));
    const bh = Math.max(4, bbox?.height ?? (imgH || 128));
    const c = Math.max(2, cols | 0);
    const r = Math.max(2, rows | 0);
    const safeW = Math.max(1, imgW || x0 + bw);
    const safeH = Math.max(1, imgH || y0 + bh);

    const vertCount = (c + 1) * (r + 1);
    const vertices = new Float32Array(vertCount * 2);
    const uvs = new Float32Array(vertCount * 2);

    for (let j = 0; j <= r; j++) {
      const ty = j / r;
      const py = y0 + ty * bh;
      for (let i = 0; i <= c; i++) {
        const tx = i / c;
        const px = x0 + tx * bw;
        const vIdx = (j * (c + 1) + i) * 2;
        vertices[vIdx] = px;
        vertices[vIdx + 1] = py;
        uvs[vIdx] = clamp(px, 0, safeW);
        uvs[vIdx + 1] = clamp(py, 0, safeH);
      }
    }

    const cellHasAlpha = (cellX0, cellY0, cellX1, cellY1) => {
      if (!alphaData || alphaData.length < safeW * safeH) return true;
      const sx0 = clamp(Math.floor(cellX0) - 1, 0, safeW - 1);
      const sy0 = clamp(Math.floor(cellY0) - 1, 0, safeH - 1);
      const sx1 = clamp(Math.ceil(cellX1) + 1, 0, safeW - 1);
      const sy1 = clamp(Math.ceil(cellY1) + 1, 0, safeH - 1);
      for (let y = sy0; y <= sy1; y++) {
        const rowOff = y * safeW;
        for (let x = sx0; x <= sx1; x++) {
          if (alphaData[rowOff + x] > 10) return true;
        }
      }
      return false;
    };

    const rawIndices = [];
    for (let j = 0; j < r; j++) {
      for (let i = 0; i < c; i++) {
        const i0 = j * (c + 1) + i;
        const i1 = i0 + 1;
        const i2 = i0 + (c + 1);
        const i3 = i2 + 1;

        const cx0 = x0 + (i / c) * bw;
        const cy0 = y0 + (j / r) * bh;
        const cx1 = x0 + ((i + 1) / c) * bw;
        const cy1 = y0 + ((j + 1) / r) * bh;
        if (!cellHasAlpha(cx0, cy0, cx1, cy1)) continue;

        rawIndices.push(i0, i1, i3, i0, i3, i2);
      }
    }

    return {
      vertices,
      uvs,
      indices: new Uint16Array(rawIndices),
      cols: c,
      rows: r,
      bbox: { minX: x0, minY: y0, width: bw, height: bh },
      imgW: safeW,
      imgH: safeH
    };
  }

  /**
   * 躯干脊柱 LBS 蒙皮变形 + 眼部闭合/嘴部张开局部零重绘微变形
   */
  function deformTorsoMesh(mesh, rigData, pose = {}, imgW = 0, imgH = 0) {
    const w = imgW || mesh.imgW || 512;
    const h = imgH || mesh.imgH || 512;
    const rig = normalizeRigData(rigData);
    const j = rig.joints;

    const src = mesh.vertices;
    const out = new Float32Array(src.length);

    const hipX = j.hip.x * w;
    const hipY = j.hip.y * h;
    const neckX = j.neck.x * w;
    const neckY = j.neck.y * h;
    const headX = j.headCenter.x * w;
    const headY = j.headCenter.y * h;
    const leftEyeX = j.leftEye.x * w;
    const leftEyeY = j.leftEye.y * h;
    const rightEyeX = j.rightEye.x * w;
    const rightEyeY = j.rightEye.y * h;
    const mouthX = j.mouth.x * w;
    const mouthY = j.mouth.y * h;

    const spineSpan = Math.max(20, hipY - neckY);
    const headSpan = Math.max(16, neckY - j.headTop.y * h);

    const breathScaleY = Number(pose.stretchY ?? 1);
    const breathScaleX = Number(pose.stretchX ?? 1);
    const breathY = Number(pose.breathY ?? 0);
    const headTilt = Number(pose.headTilt ?? 0);
    const headShiftX = Number(pose.headShiftX ?? 0);
    const headShiftY = Number(pose.headShiftY ?? 0);
    const blinkAmount = clamp(Number(pose.blinkAmount ?? 0), 0, 1);
    const yawnAmount = clamp(Number(pose.yawnAmount ?? 0), 0, 1);
    const dizzyWobble = Number(pose.dizzyWobble ?? 0);

    const cosTilt = Math.cos(headTilt);
    const sinTilt = Math.sin(headTilt);
    const eyeRx = Math.max(5, rig.eyeRadius * w * 1.45);
    const eyeRy = Math.max(4, rig.eyeRadius * h * 0.95);
    const mouthR = Math.max(4, rig.mouthRadius * Math.min(w, h));

    for (let idx = 0; idx < src.length; idx += 2) {
      let x = src[idx];
      let y = src[idx + 1];

      // 1. 眼部闭合局部高斯压扁（在头骨旋转前进行以保持绝对对称精准）
      if (blinkAmount > 0.01) {
        const applyEyeBlink = (ex, ey) => {
          const dx = (x - ex) / eyeRx;
          const dy = (y - ey) / eyeRy;
          const dSq = dx * dx + dy * dy;
          if (dSq < 4.5) {
            const weight = Math.exp(-dSq * 0.9) * blinkAmount * 0.78;
            y = lerp(y, ey + eyeRy * 0.12, weight);
          }
        };
        applyEyeBlink(leftEyeX, leftEyeY);
        applyEyeBlink(rightEyeX, rightEyeY);
      }

      // 2. 嘴部打哈欠/投喂微张开局部变形
      if (yawnAmount > 0.01) {
        const dx = (x - mouthX) / (mouthR * 1.35);
        const dy = (y - mouthY) / (mouthR * 1.15);
        const dSq = dx * dx + dy * dy;
        if (dSq < 4.5) {
          const wMouth = Math.exp(-dSq * 0.95) * yawnAmount;
          if (dy >= 0) {
            y += mouthR * 0.68 * wMouth;
          } else {
            y -= mouthR * 0.25 * wMouth;
          }
        }
      }

      // 3. 躯干伸缩（围绕臀部锚点）
      const torsoWeight = clamp((hipY - y) / Math.max(40, hipY - j.headTop.y * h), 0, 1.25);
      x = hipX + (x - hipX) * lerp(1, breathScaleX, torsoWeight) + dizzyWobble * torsoWeight;
      y = hipY + (y - hipY) * lerp(1, breathScaleY, torsoWeight) + breathY * torsoWeight;

      // 4. 头部围绕 neck 枢纽随鼠微歪头（仅作用于颈部及以上并柔和过渡）
      const headWeight = clamp((neckY + spineSpan * 0.12 - y) / (headSpan * 0.65), 0, 1);
      if (headWeight > 0.001 && (Math.abs(headTilt) > 1e-4 || Math.abs(headShiftX) > 0.01 || Math.abs(headShiftY) > 0.01)) {
        const rx = x - neckX;
        const ry = y - neckY;
        const rotX = neckX + rx * cosTilt - ry * sinTilt + headShiftX;
        const rotY = neckY + rx * sinTilt + ry * cosTilt + headShiftY;
        x = lerp(x, rotX, headWeight);
        y = lerp(y, rotY, headWeight);
      }

      out[idx] = x;
      out[idx + 1] = y;
    }

    return out;
  }

  /**
   * 沿双节臂骨链对原图切臂纹理网格进行平滑 2-Bone LBS 蒙皮变形
   */
  function deformArmMesh(mesh, shoulder, elbow, wrist, origShoulder, origElbow, origWrist) {
    const src = mesh.vertices;
    const out = new Float32Array(src.length);

    const ux0 = origElbow.x - origShoulder.x;
    const uy0 = origElbow.y - origShoulder.y;
    const uLen0 = Math.max(4, Math.hypot(ux0, uy0));
    const uAng0 = Math.atan2(uy0, ux0);

    const lx0 = origWrist.x - origElbow.x;
    const ly0 = origWrist.y - origElbow.y;
    const lLen0 = Math.max(4, Math.hypot(lx0, ly0));
    const lAng0 = Math.atan2(ly0, lx0);

    const ux1 = elbow.x - shoulder.x;
    const uy1 = elbow.y - shoulder.y;
    const uLen1 = Math.max(4, Math.hypot(ux1, uy1));
    const uAng1 = Math.atan2(uy1, ux1);

    const lx1 = wrist.x - elbow.x;
    const ly1 = wrist.y - elbow.y;
    const lLen1 = Math.max(4, Math.hypot(lx1, ly1));
    const lAng1 = Math.atan2(ly1, lx1);

    const uRot = uAng1 - uAng0;
    const uCos = Math.cos(uRot);
    const uSin = Math.sin(uRot);
    const uStretch = clamp(uLen1 / uLen0, 0.55, 1.55);

    const lRot = lAng1 - lAng0;
    const lCos = Math.cos(lRot);
    const lSin = Math.sin(lRot);
    const lStretch = clamp(lLen1 / lLen0, 0.55, 1.55);

    const totalX = origWrist.x - origShoulder.x;
    const totalY = origWrist.y - origShoulder.y;
    const totalLenSq = Math.max(16, totalX * totalX + totalY * totalY);

    for (let idx = 0; idx < src.length; idx += 2) {
      const vx = src[idx];
      const vy = src[idx + 1];

      // 计算顶点在肩->腕投影比例以平顺过渡肩肘与肘腕权重
      const tProj = ((vx - origShoulder.x) * totalX + (vy - origShoulder.y) * totalY) / totalLenSq;
      const lowerWeight = clamp((tProj - 0.36) / 0.28, 0, 1);

      // Upper bone transform
      const urx = (vx - origShoulder.x) * uStretch;
      const ury = vy - origShoulder.y;
      const pUpperX = shoulder.x + urx * uCos - ury * uSin;
      const pUpperY = shoulder.y + urx * uSin + ury * uCos;

      // Lower bone transform
      const lrx = (vx - origElbow.x) * lStretch;
      const lry = vy - origElbow.y;
      const pLowerX = elbow.x + lrx * lCos - lry * lSin;
      const pLowerY = elbow.y + lrx * lSin + lry * lCos;

      out[idx] = lerp(pUpperX, pLowerX, lowerWeight);
      out[idx + 1] = lerp(pUpperY, pLowerY, lowerWeight);
    }

    return out;
  }

  /**
   * Canvas 2D 三角仿射贴图（按三角形 UV 局部小包围盒裁剪绘制 + 三顶点外扩 0.65px 抗接缝，消除卡顿）
   */
  function drawTexturedMesh(ctx, img, mesh, deformedVertices) {
    if (!ctx || !img || !mesh || !mesh.indices || !deformedVertices) return;
    const indices = mesh.indices;
    const uvs = mesh.uvs;
    const srcW = img.naturalWidth || img.width || mesh.imgW || 0;
    const srcH = img.naturalHeight || img.height || mesh.imgH || 0;
    if (srcW < 2 || srcH < 2) return;

    for (let k = 0; k < indices.length; k += 3) {
      const i0 = indices[k] * 2;
      const i1 = indices[k + 1] * 2;
      const i2 = indices[k + 2] * 2;

      const u0 = uvs[i0];
      const v0 = uvs[i0 + 1];
      const u1 = uvs[i1];
      const v1 = uvs[i1 + 1];
      const u2 = uvs[i2];
      const v2 = uvs[i2 + 1];

      const uvDet = (u1 - u0) * (v2 - v0) - (u2 - u0) * (v1 - v0);
      if (Math.abs(uvDet) < 1e-4) continue;

      let x0 = deformedVertices[i0];
      let y0 = deformedVertices[i0 + 1];
      let x1 = deformedVertices[i1];
      let y1 = deformedVertices[i1 + 1];
      let x2 = deformedVertices[i2];
      let y2 = deformedVertices[i2 + 1];

      const dstDet = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
      if (Math.abs(dstDet) < 1e-4) continue;

      const minU = Math.max(0, Math.floor(Math.min(u0, u1, u2)) - 2);
      const minV = Math.max(0, Math.floor(Math.min(v0, v1, v2)) - 2);
      const maxU = Math.min(srcW, Math.ceil(Math.max(u0, u1, u2)) + 2);
      const maxV = Math.min(srcH, Math.ceil(Math.max(v0, v1, v2)) + 2);
      const sw = maxU - minU;
      const sh = maxV - minV;
      if (sw <= 0 || sh <= 0) continue;

      // 沿三角形质心微外扩 0.65px 消除 Canvas subpixel 接缝
      const cx = (x0 + x1 + x2) / 3;
      const cy = (y0 + y1 + y2) / 3;
      const expand = (px, py) => {
        const dx = px - cx;
        const dy = py - cy;
        const len = Math.hypot(dx, dy) || 1;
        return [px + (dx / len) * 0.65, py + (dy / len) * 0.65];
      };
      const [ex0, ey0] = expand(x0, y0);
      const [ex1, ey1] = expand(x1, y1);
      const [ex2, ey2] = expand(x2, y2);

      // 解 2x3 仿射矩阵：[x; y] = M * [u; v; 1]
      const invDet = 1 / uvDet;
      const du1 = u1 - u0;
      const dv1 = v1 - v0;
      const du2 = u2 - u0;
      const dv2 = v2 - v0;

      const a = ((x1 - x0) * dv2 - (x2 - x0) * dv1) * invDet;
      const b = ((y1 - y0) * dv2 - (y2 - y0) * dv1) * invDet;
      const c = (-(x1 - x0) * du2 + (x2 - x0) * du1) * invDet;
      const d = (-(y1 - y0) * du2 + (y2 - y0) * du1) * invDet;
      const e = x0 - a * u0 - c * v0;
      const f = y0 - b * u0 - d * v0;

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(ex0, ey0);
      ctx.lineTo(ex1, ey1);
      ctx.lineTo(ex2, ey2);
      ctx.closePath();
      ctx.clip();
      ctx.transform(a, b, c, d, e, f);
      ctx.drawImage(img, minU, minV, sw, sh, minU, minV, sw, sh);
      ctx.restore();
    }
  }

  /**
   * 统一计算当前时刻的全状态 2D 骨骼驱动姿态参数
   */
  function computeRigPose({
    mode = 'ACTIVE',
    time = 0,
    mousePos = { x: 151, y: 280, tilt: 0 },
    keyStrikePulse = 0,
    isKeyDown = false,
    leftExtendedAmount = 0,
    clickPulse = 0,
    stretchProgress = 0,
    dragSwing = 0,
    wallPeek = 1,
    isHyper = false,
    expression = 'neutral'
  } = {}) {
    const breathSpeed = mode === 'IDLE_CALM' || mode === 'DOZE' ? 1.8 : isHyper ? 5.0 : 2.8;
    const breathWave = Math.sin(time * breathSpeed);
    const breathY = breathWave * (mode === 'STRETCH' ? 2.6 : 2.0);
    const isBlinking = expression === 'blink' || mode === 'DOZE';
    const isYawning = expression === 'yawn' || mode === 'FEED' || mode === 'YAWN';
    const isDaze = expression === 'daze' || mode === 'POKE' || mode === 'DIZZY';

    const lookFactorX = clamp(((mousePos?.x ?? 151) - 151) / 36, -1, 1);
    const patSquash = mode === 'PAT' ? 0.055 : 0;
    const pokeSway = mode === 'POKE' ? Math.sin(time * 20) * 6 : 0;
    const dizzyWobble = mode === 'DIZZY' ? Math.sin(time * 11) * 5 : 0;

    return {
      breathY: breathY - stretchProgress * 4 + patSquash * 18,
      stretchY: 1 + breathWave * 0.012 + stretchProgress * 0.075 - patSquash,
      stretchX: 1 - breathWave * 0.008 - stretchProgress * 0.04 + patSquash * 0.9,
      headTilt:
        lookFactorX * 0.07 +
        Math.sin(time * 1.4) * 0.025 +
        (mode === 'DIZZY' ? Math.sin(time * 9) * 0.08 : 0) +
        (stretchProgress > 0 ? Math.sin(time * 3.2) * 0.04 * stretchProgress : 0),
      headShiftX: lookFactorX * 3.2 + pokeSway,
      headShiftY: (mode === 'DOZE' ? Math.max(0, Math.sin(time * 1.2)) * 4 : 0) + patSquash * 14,
      blinkAmount: isBlinking ? 1 : (isDaze ? 0.25 : 0),
      yawnAmount: isYawning ? 0.85 + Math.sin(time * 5.2) * 0.12 : 0,
      dizzyWobble,
      stretchProgress: clamp(stretchProgress, 0, 1),
      dragSwing: Number(dragSwing || 0),
      wallPeek: clamp(Number(wallPeek ?? 1), 0, 1),
      clickPulse: clamp(Number(clickPulse || 0), 0, 1),
      keyStrikePulse: clamp(Number(keyStrikePulse || 0), 0, 1),
      isKeyDown: Boolean(isKeyDown),
      leftExtendedAmount: clamp(Number(leftExtendedAmount || 0), 0, 1)
    };
  }

  // 缓存每个图像对象的网格与透明数组，保证 60fps 渲染极低开销
  const meshCache = new WeakMap();

  function getCachedImageMesh(img, cols, rows, rigData, layerKey) {
    if (!img) return null;
    const w = img.naturalWidth || img.width || 0;
    const h = img.naturalHeight || img.height || 0;
    if (w < 4 || h < 4) return null;

    let entry = meshCache.get(img);
    const cacheSig = `${w}x${h}:${cols}x${rows}:${layerKey}`;
    if (entry && entry.sig === cacheSig) {
      return entry;
    }

    let alphaData = null;
    let bbox = { minX: 0, minY: 0, width: w, height: h };
    if (typeof document !== 'undefined') {
      try {
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        const cctx = c.getContext('2d');
        cctx.drawImage(img, 0, 0);
        const id = cctx.getImageData(0, 0, w, h);
        alphaData = new Uint8Array(w * h);
        for (let i = 0; i < w * h; i++) {
          alphaData[i] = id.data[i * 4 + 3];
        }
        const extracted = extractForegroundBBox(id, 14);
        if (extracted.width > 4 && extracted.height > 4) {
          bbox = extracted;
        }
      } catch {
        // Fallback silently to full quad grid
      }
    }

    const mesh = buildGridMesh(bbox, cols, rows, alphaData, w, h);
    entry = { sig: cacheSig, mesh, bbox, w, h };
    meshCache.set(img, entry);
    return entry;
  }

  function computeStageTransform(rig, sourceW, sourceH, bbox) {
    const fgH = Math.max(16, bbox?.height || sourceH);
    const fgW = Math.max(16, bbox?.width || sourceW);
    const targetDisplayH = 228 * rig.bodyScale;
    const scale = clamp(Math.min(targetDisplayH / fgH, (290 * rig.bodyScale) / fgW), 0.12, 3.2);
    const anchorHipX = rig.joints.hip.x * sourceW;
    const anchorHipY = rig.joints.hip.y * sourceH;
    const stageX = DESK_ANCHOR_X;
    const stageY = DESK_ANCHOR_Y + rig.bodyOffsetY;
    return { scale, anchorHipX, anchorHipY, stageX, stageY };
  }

  /**
   * 渲染 2D 骨骼角色主体（支持可选高阶覆盖贴图 + 零重绘 2D 网格脊柱与眼嘴蒙皮 + 桌面后缘裁剪）
   */
  function renderRig2DBody(ctx, {
    character,
    sprites = null,
    pose = null,
    bodyOffsetX = 0,
    bodyOffsetY = 0,
    clipToDesk = true,
    mode = 'ACTIVE',
    expression = 'neutral',
    time = 0
  } = {}) {
    if (!ctx || !character) return;
    const rig = normalizeRigData(character.rigData);
    const currentPose = pose || computeRigPose({ mode, time, expression });

    // 高阶玩家如果单独上传了对应表情/特殊态覆盖图，则优先展示覆盖图
    const overrideKey =
      mode === 'STRETCH'
        ? (sprites?.stretch ? 'stretch' : null)
        : (expression && expression !== 'neutral' && sprites?.[expression] ? expression : null);
    const bodyImg =
      (overrideKey && sprites?.[overrideKey]) ||
      sprites?.rigTorso ||
      sprites?.rigSource ||
      sprites?.neutral;
    if (!bodyImg) return;

    const cached = getCachedImageMesh(bodyImg, 7, 9, rig, overrideKey || 'torso');
    if (!cached) return;
    const { mesh, bbox, w, h } = cached;
    const tr = computeStageTransform(rig, w, h, bbox);

    ctx.save();
    if (clipToDesk) {
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(LOGICAL_WIDTH, 0);
      ctx.lineTo(LOGICAL_WIDTH, 314);
      ctx.quadraticCurveTo(210, 294, 0, 312);
      ctx.closePath();
      ctx.clip();
    }

    ctx.translate(tr.stageX + bodyOffsetX, tr.stageY + bodyOffsetY);
    ctx.scale(tr.scale, tr.scale);
    ctx.translate(-tr.anchorHipX, -tr.anchorHipY);

    const needsMeshDeform =
      !overrideKey &&
      (currentPose.blinkAmount >= 0.02 ||
        currentPose.yawnAmount >= 0.02 ||
        Math.abs(currentPose.headTilt) >= 0.045 ||
        currentPose.stretchProgress >= 0.02 ||
        Math.abs(currentPose.dizzyWobble) >= 0.5);

    if (overrideKey) {
      ctx.drawImage(bodyImg, 0, 0);
    } else if (!needsMeshDeform) {
      // 无五官/大幅旋转微变形时走极速单次直绘通道，单帧耗时 < 0.3ms
      ctx.save();
      ctx.translate(tr.anchorHipX, tr.anchorHipY + currentPose.breathY * 0.5);
      ctx.scale(currentPose.stretchX, currentPose.stretchY);
      ctx.translate(-tr.anchorHipX, -tr.anchorHipY);
      ctx.drawImage(bodyImg, 0, 0);
      ctx.restore();
    } else {
      const deformed = deformTorsoMesh(mesh, rig, currentPose, w, h);
      drawTexturedMesh(ctx, bodyImg, mesh, deformed);

      // 柔和闭合弯月眼线弧（仅在眨眼过半且无覆盖图时轻柔勾勒，加强零重绘闭眼观感）
      if (currentPose.blinkAmount > 0.6) {
        const bodyCached = cached;
    if (!bodyCached) return;

    const tr = computeStageTransform(rig, bodyCached.w, bodyCached.h, bodyCached.bbox);
    tr.sourceW = bodyCached.w;
    tr.sourceH = bodyCached.h;

    const j = rig.joints;
        const eyeW = Math.max(4, rig.eyeRadius * w * 0.72);
        const eyeAlpha = (currentPose.blinkAmount - 0.6) / 0.4 * 0.72;
        ctx.save();
        ctx.strokeStyle = rig.palette.outline;
        ctx.lineWidth = Math.max(1.8, 2.2 / tr.scale);
        ctx.lineCap = 'round';
        ctx.globalAlpha = eyeAlpha;
        for (const eyePt of [j.leftEye, j.rightEye]) {
          const ex = eyePt.x * w + currentPose.headShiftX;
          const ey = eyePt.y * h + currentPose.headShiftY + currentPose.breathY * 0.7;
          ctx.beginPath();
          ctx.arc(ex, ey - eyeW * 0.2, eyeW, Math.PI * 0.2, Math.PI * 0.8);
          ctx.stroke();
        }
        ctx.restore();
      }

      // 柔和哈欠小口阴影提示
      if (currentPose.yawnAmount > 0.45) {
        const bodyCached = cached;
    if (!bodyCached) return;

    const tr = computeStageTransform(rig, bodyCached.w, bodyCached.h, bodyCached.bbox);
    tr.sourceW = bodyCached.w;
    tr.sourceH = bodyCached.h;

    const j = rig.joints;
        const mx = j.mouth.x * w + currentPose.headShiftX;
        const my = j.mouth.y * h + currentPose.headShiftY + currentPose.breathY * 0.7;
        const mr = Math.max(3, rig.mouthRadius * Math.min(w, h) * 0.55 * currentPose.yawnAmount);
        ctx.save();
        ctx.fillStyle = '#E87A88';
        ctx.globalAlpha = clamp((currentPose.yawnAmount - 0.45) * 1.1, 0, 0.58);
        ctx.beginPath();
        ctx.ellipse(mx, my + mr * 0.2, mr * 0.85, mr * 1.05, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    ctx.restore();
  }

  /**
   * 将原图某关节投影到当前舞台坐标系（与 renderRig2DBody 严格对齐）
   */
  function mapJointToStage(rig, jointPt, tr, bodyOffsetX = 0, bodyOffsetY = 0) {
    const sx = jointPt.x * (tr.sourceW || 1);
    const sy = jointPt.y * (tr.sourceH || 1);
    return {
      x: tr.stageX + bodyOffsetX + (sx - tr.anchorHipX) * tr.scale,
      y: tr.stageY + bodyOffsetY + (sy - tr.anchorHipY) * tr.scale
    };
  }

  /**
   * 渲染程序化自动取色 2D 骨骼萌臂（2-Bone IK 双节袖管 + 小爪，适用于缺手/抱胸立绘）
   */
  function drawProceduralIKArm(ctx, ik, palette, side, squash = 0) {
    const { shoulder, elbow, wrist, lowerAngle } = ik;
    const upperWidth = 22 * (1 - squash * 0.08);
    const lowerWidth = 20 * (1 + squash * 0.08);

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // 外轮廓
    ctx.strokeStyle = palette.outline;
    ctx.lineWidth = upperWidth + 4.5;
    ctx.beginPath();
    ctx.moveTo(shoulder.x, shoulder.y);
    ctx.lineTo(elbow.x, elbow.y);
    ctx.lineTo(wrist.x, wrist.y);
    ctx.stroke();

    // 主色袖筒填充
    ctx.strokeStyle = palette.sleeveMain;
    ctx.lineWidth = upperWidth;
    ctx.beginPath();
    ctx.moveTo(shoulder.x, shoulder.y);
    ctx.lineTo(elbow.x, elbow.y);
    ctx.lineTo(wrist.x, wrist.y);
    ctx.stroke();

    // 柔和袖筒高光条
    ctx.strokeStyle = palette.sleeveLight;
    ctx.lineWidth = Math.max(4, lowerWidth * 0.34);
    ctx.beginPath();
    ctx.moveTo(lerp(shoulder.x, elbow.x, 0.2), lerp(shoulder.y, elbow.y, 0.2) - 2);
    ctx.lineTo(lerp(elbow.x, wrist.x, 0.85), lerp(elbow.y, wrist.y, 0.85) - 2);
    ctx.stroke();

    // 袖口白边环
    ctx.save();
    ctx.translate(wrist.x, wrist.y);
    ctx.rotate(lowerAngle);
    ctx.fillStyle = palette.sleeveTrim;
    ctx.strokeStyle = palette.outline;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.ellipse(-4, 0, 5.5, lowerWidth * 0.56, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Q 版圆润小手/小爪
    ctx.fillStyle = palette.skin;
    ctx.strokeStyle = palette.outline;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.ellipse(5.5, side === 'left' ? 1.5 : 0, 10.5, 8.5 * (1 - squash * 0.14), 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.restore();
  }

  function clipToDeskSurfaceForShadow(ctx) {
    ctx.beginPath();
    ctx.moveTo(52, 276);
    ctx.quadraticCurveTo(210, 242, 368, 276);
    ctx.lineTo(380, 355);
    ctx.lineTo(40, 355);
    ctx.closePath();
    ctx.clip();
  }

  /**
   * 渲染 2D 骨骼前景双臂：
   * - armMode === 'cutout': 对原图剥离的 rigLeftArm / rigRightArm 执行 2-Bone Analytical IK + 网格蒙皮
   * - armMode === 'procedural': 使用自动取色 2D 骨骼萌手实时追踪鼠标与键盘
   */
  function renderRig2DArms(ctx, {
    character,
    sprites = null,
    pose = null,
    leftHandPos = { x: 248, y: 264 },
    leftExtendedAmount = 0,
    keyStrikePulse = 0,
    mousePos = { x: 151, y: 280, tilt: 0 },
    mouseButtons = { l: false, r: false },
    hideWorkingArms = false,
    bodyOffsetX = 0,
    bodyOffsetY = 0,
    clickPulse = 0,
    time = 0,
    mode = 'ACTIVE'
  } = {}) {
    if (!ctx || !character || hideWorkingArms) return;
    const rig = normalizeRigData(character.rigData);
    const currentPose = pose || computeRigPose({ mode, time, mousePos, keyStrikePulse, leftExtendedAmount, clickPulse });

    const bodyImg = sprites?.rigTorso || sprites?.rigSource || sprites?.neutral;
    if (!bodyImg) return;
    const cached = getCachedImageMesh(bodyImg, 7, 9, rig, 'torso');

    const bodyCached = cached;
    if (!bodyCached) return;

    const tr = computeStageTransform(rig, bodyCached.w, bodyCached.h, bodyCached.bbox);
    tr.sourceW = bodyCached.w;
    tr.sourceH = bodyCached.h;

    const j = rig.joints;
    const shLeftStage = mapJointToStage(rig, j.leftArmShoulder, tr, bodyOffsetX, bodyOffsetY + currentPose.breathY * 0.4);
    const elLeftStage = mapJointToStage(rig, j.leftArmElbow, tr, bodyOffsetX, bodyOffsetY);
    const wrLeftStage = mapJointToStage(rig, j.leftArmWrist, tr, bodyOffsetX, bodyOffsetY);

    const shRightStage = mapJointToStage(rig, j.rightArmShoulder, tr, bodyOffsetX, bodyOffsetY + currentPose.breathY * 0.4);
    const elRightStage = mapJointToStage(rig, j.rightArmElbow, tr, bodyOffsetX, bodyOffsetY);
    const wrRightStage = mapJointToStage(rig, j.rightArmWrist, tr, bodyOffsetX, bodyOffsetY);

    const lUpperLen = clamp(Math.hypot(elLeftStage.x - shLeftStage.x, elLeftStage.y - shLeftStage.y), 26, 78);
    const lLowerLen = clamp(Math.hypot(wrLeftStage.x - elLeftStage.x, wrLeftStage.y - elLeftStage.y), 26, 82);
    const rUpperLen = clamp(Math.hypot(elRightStage.x - shRightStage.x, elRightStage.y - shRightStage.y), 26, 78);
    const rLowerLen = clamp(Math.hypot(wrRightStage.x - elRightStage.x, wrRightStage.y - elRightStage.y), 26, 82);

    // 1. 画面左侧手臂（鼠标臂）：追踪 mousePos 并在点击时轻轻下压回弹
    const isPressed = Boolean(mouseButtons?.l || mouseButtons?.r);
    const clickDrop = isPressed ? 2.4 : (currentPose.clickPulse * 2.2);
    const mouseTarget = {
      x: clamp((mousePos?.x ?? 151) + 2, 108, 196),
      y: clamp((mousePos?.y ?? 280) - 2 + clickDrop, 246, 304)
    };
    const leftIK = solveTwoBoneIK(shLeftStage, mouseTarget, lUpperLen, lLowerLen, 1);

    // 2. 画面右侧手臂（键盘臂）：未打字搭桌轻呼吸，打字时向键位区伸出拍击
    const ext = clamp(leftExtendedAmount, 0, 1);
    const restTargetX = 248 + Math.sin(time * 2.1) * 1.4;
    const restTargetY = 266 + currentPose.breathY * 0.45;
    const tapLift = Math.sin(ext * Math.PI) * 5.5;
    const typeTarget = {
      x: lerp(restTargetX, clamp(leftHandPos?.x ?? 254, 218, 298), ext),
      y: lerp(restTargetY, clamp((leftHandPos?.y ?? 272) - tapLift + currentPose.keyStrikePulse * 5.2, 242, 298), ext)
    };
    const rightIK = solveTwoBoneIK(shRightStage, typeTarget, rUpperLen, rLowerLen, -1);

    // 3. 桌面接触 AO 柔影
    ctx.save();
    clipToDeskSurfaceForShadow(ctx);
    ctx.fillStyle = 'rgba(22, 32, 60, 0.17)';
    ctx.beginPath();
    ctx.ellipse(leftIK.wrist.x, leftIK.wrist.y + 5, 14, 5.5, 0.18, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(rightIK.wrist.x, rightIK.wrist.y + 5, 13, 5.2, -0.18, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    const drawCutoutArm = (armImg, armKey, ik, origShPt, origElPt, origWrPt) => {
      const armCached = getCachedImageMesh(armImg, 4, 6, rig, armKey);
      if (!armCached || armCached.mesh.indices.length === 0) return false;
      const toSrc = (stagePt) => ({
        x: (stagePt.x - (tr.stageX + bodyOffsetX)) / tr.scale + tr.anchorHipX,
        y: (stagePt.y - (tr.stageY + bodyOffsetY)) / tr.scale + tr.anchorHipY
      });
      const deformed = deformArmMesh(
        armCached.mesh,
        toSrc(ik.shoulder),
        toSrc(ik.elbow),
        toSrc(ik.wrist),
        { x: origShPt.x * armCached.w, y: origShPt.y * armCached.h },
        { x: origElPt.x * armCached.w, y: origElPt.y * armCached.h },
        { x: origWrPt.x * armCached.w, y: origWrPt.y * armCached.h }
      );
      ctx.save();
      ctx.translate(tr.stageX + bodyOffsetX, tr.stageY + bodyOffsetY);
      ctx.scale(tr.scale, tr.scale);
      ctx.translate(-tr.anchorHipX, -tr.anchorHipY);
      drawTexturedMesh(ctx, armImg, armCached.mesh, deformed);
      ctx.restore();
      return true;
    };

    // 4. 绘制左/右臂（cutout 优先用原图剥离臂，缺臂像素自动回退 procedural 萌手）
    if (rig.armMode === 'cutout' && sprites?.rigLeftArm) {
      const ok = drawCutoutArm(sprites.rigLeftArm, 'leftArm', leftIK, j.leftArmShoulder, j.leftArmElbow, j.leftArmWrist);
      if (!ok) drawProceduralIKArm(ctx, leftIK, rig.palette, 'left', isPressed ? 0.65 : currentPose.clickPulse);
    } else {
      drawProceduralIKArm(ctx, leftIK, rig.palette, 'left', isPressed ? 0.65 : currentPose.clickPulse);
    }

    if (rig.armMode === 'cutout' && sprites?.rigRightArm) {
      const ok = drawCutoutArm(sprites.rigRightArm, 'rightArm', rightIK, j.rightArmShoulder, j.rightArmElbow, j.rightArmWrist);
      if (!ok) drawProceduralIKArm(ctx, rightIK, rig.palette, 'right', currentPose.keyStrikePulse);
    } else {
      drawProceduralIKArm(ctx, rightIK, rig.palette, 'right', currentPose.keyStrikePulse);
    }
  }

  /**
   * 毫秒级本地入图可用性体检：检测分辨率、空白图、极端长宽比及透明度特征
   */
  function validateUploadedImageLocal(imageData) {
    if (!imageData || !imageData.width || !imageData.height || !imageData.data) {
      return {
        status: 'error',
        usable: false,
        score: 0,
        metrics: { width: 0, height: 0, fgRatio: 0, aspect: 1, hasAlpha: false },
        issues: ['图片无效或未能读取像素数据'],
        suggestions: ['请重新选择有效的 PNG/JPG/WebP 人物图片']
      };
    }

    const { width, height, data } = imageData;
    const minSide = Math.min(width, height);
    const maxSide = Math.max(width, height);
    const aspect = width / height;

    // 检查四角与边缘是否已带透明底，若未去背则在内部临时估算前景色面积或按去背后统计
    let transparentPx = 0;
    for (let i = 0; i < width * height; i++) {
      if (data[i * 4 + 3] < 25) transparentPx++;
    }
    const alreadyTransparent = transparentPx / (width * height) > 0.12;
    const checkImg = alreadyTransparent ? imageData : smartRemoveBackground(imageData, { tolerance: 42 });
    const bbox = extractForegroundBBox(checkImg, 20);
    const fgRatio = bbox.pixelCount / (width * height);

    const issues = [];
    const suggestions = [];
    let score = 95;
    let status = 'ok';
    let usable = true;

    if (minSide < 128) {
      status = 'error';
      usable = false;
      score = 15;
      issues.push(`图片分辨率过低（${width}×${height}），放大后会严重模糊`);
      suggestions.push('请上传短边至少 256px（建议 512px 以上）的清晰人物图');
    } else if (minSide < 256) {
      status = 'warn';
      score -= 18;
      issues.push(`图片尺寸偏小（${width}×${height}），建议 512px 以上清晰立绘效果更佳`);
    }

    if (fgRatio < 0.03 || bbox.width < 16 || bbox.height < 16) {
      status = 'error';
      usable = false;
      score = Math.min(score, 10);
      issues.push('未能检测到清晰人物主体（几乎全透明或全纯色背景）');
      suggestions.push('请更换包含明显单人角色的立绘或插画');
    } else if (fgRatio > 0.90 && !alreadyTransparent) {
      status = status === 'error' ? 'error' : 'warn';
      score -= 18;
      issues.push('图片背景色彩复杂或与人物接近，纯本地算法可能难以自动扣干净');
      suggestions.push('建议优先使用「✨ AI 全自动成品」重绘，或在精细模式用橡皮擦微调边缘');
    }

    if (aspect > 2.6 || aspect < 0.38) {
      status = status === 'error' ? 'error' : 'warn';
      score -= 20;
      issues.push(`图片长宽比偏极端（${width}×${height}），人物可能会被桌面过度缩小或裁切`);
      suggestions.push('建议裁剪为接近 1:1 或 3:4 的半身正面图');
    }

    if (bbox.height > 0 && bbox.width / bbox.height > 1.75) {
      status = status === 'error' ? 'error' : 'warn';
      score -= 15;
      issues.push('主体横向较宽或可能是横版双人图，坐进桌宠工位后可能会显得太小');
    }

    return {
      status,
      usable,
      score: clamp(score, 0, 100),
      metrics: {
        width,
        height,
        minSide,
        maxSide,
        aspect: Number(aspect.toFixed(2)),
        alreadyTransparent,
        fgRatio: Number(fgRatio.toFixed(3)),
        bbox
      },
      issues,
      suggestions
    };
  }

  /**
   * 轮廓吸附精修：将 14 关节点自动贴合到已抠图人物真实非透明前景像素边界与重心内
   */
  function snapRigJointsToForeground(rigData, imageData) {
    const rig = normalizeRigData(rigData);
    if (!imageData || !imageData.data || !imageData.width || !imageData.height) {
      return rig;
    }
    const { width, height, data } = imageData;
    const bbox = extractForegroundBBox(imageData, 24);
    if (bbox.pixelCount < 20 || bbox.width < 8 || bbox.height < 8) {
      return rig;
    }

    const joints = JSON.parse(JSON.stringify(rig.joints));
    const fgTopY = clamp((bbox.minY + bbox.height * 0.025) / height, 0.01, 0.96);
    const fgBottomY = clamp((bbox.maxY - bbox.height * 0.03) / height, 0.20, 0.99);

    // 1. 头顶与腰底垂直贴边校准
    if (Math.abs(joints.headTop.y - fgTopY) > 0.04) {
      joints.headTop.y = clamp(lerp(joints.headTop.y, fgTopY, 0.75), 0.01, joints.headCenter.y - 0.03);
    }
    if (joints.hip.y > bbox.maxY / height + 0.02 || joints.hip.y < joints.chest.y + 0.08) {
      joints.hip.y = fgBottomY;
    }

    // 2. 辅助查找某归一化坐标所在水平带内的最近实心像素质心
    const hasAlphaAt = (nx, ny) => {
      const px = clamp(Math.round(nx * width), 0, width - 1);
      const py = clamp(Math.round(ny * height), 0, height - 1);
      return data[(py * width + px) * 4 + 3] > 28;
    };

    const snapPointToFgRow = (pt, preferLeft) => {
      if (hasAlphaAt(pt.x, pt.y)) return pt;
      const py = clamp(Math.round(pt.y * height), 0, height - 1);
      const centerX = Math.round(((bbox.minX + bbox.maxX) / 2));
      let bestX = null;
      let bestDist = Infinity;
      const startX = preferLeft ? bbox.minX : centerX;
      const endX = preferLeft ? centerX : bbox.maxX;
      for (let x = startX; x <= endX; x++) {
        if (data[(py * width + x) * 4 + 3] > 28) {
          const d = Math.abs(x - pt.x * width);
          if (d < bestDist) {
            bestDist = d;
            bestX = x;
          }
        }
      }
      if (bestX === null) return pt;
      return {
        x: clamp(bestX / width, 0.02, 0.98),
        y: pt.y
      };
    };

    // 3. 将飘到透明背景中的肩膀/肘/腕拉回各自半区前景像素边缘内部
    joints.leftArmShoulder = snapPointToFgRow(joints.leftArmShoulder, true);
    joints.leftArmElbow = snapPointToFgRow(joints.leftArmElbow, true);
    joints.leftArmWrist = snapPointToFgRow(joints.leftArmWrist, true);

    joints.rightArmShoulder = snapPointToFgRow(joints.rightArmShoulder, false);
    joints.rightArmElbow = snapPointToFgRow(joints.rightArmElbow, false);
    joints.rightArmWrist = snapPointToFgRow(joints.rightArmWrist, false);

    // 保证头中心/颈部/胸/腰不越界到主体包围盒外部
    const boxMinXNorm = bbox.minX / width;
    const boxMaxXNorm = bbox.maxX / width;
    for (const midKey of ['headTop', 'headCenter', 'neck', 'chest', 'hip']) {
      joints[midKey].x = clamp(joints[midKey].x, boxMinXNorm + 0.04, boxMaxXNorm - 0.04);
    }

    // 4. 依据实测肩宽修正合理的切臂胶囊半径
    const shoulderSpan = Math.abs(joints.rightArmShoulder.x - joints.leftArmShoulder.x);
    const adaptiveArmWidth = clamp(shoulderSpan * 0.34, 0.08, 0.19);

    return normalizeRigData({
      ...rig,
      armWidthRatio: rig.armWidthRatio || adaptiveArmWidth,
      bbox,
      joints
    });
  }

  return {
    LOGICAL_WIDTH,
    LOGICAL_HEIGHT,
    JOINT_KEYS,
    JOINT_LABELS,
    DEFAULT_PALETTE,
    DEFAULT_JOINTS,
    normalizeRigData,
    extractForegroundBBox,
    buildHeuristicRigFromBBox,
    samplePaletteFromImageData,
    smartRemoveBackground,
    validateUploadedImageLocal,
    snapRigJointsToForeground,
    generateAutoArmMask,
    segmentCharacterLayers,
    solveTwoBoneIK,
    buildGridMesh,
    deformTorsoMesh,
    deformArmMesh,
    drawTexturedMesh,
    computeRigPose,
    renderRig2DBody,
    renderRig2DArms,
    createImageData
  };
});
