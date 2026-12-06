(function (root) {
  function clamp01(v) {
    return v < 0 ? 0 : (v > 1 ? 1 : v);
  }

  function smoothStep(e0, e1, x) {
    const t = clamp01((x - e0) / Math.max(1e-6, e1 - e0));
    return t * t * (3 - 2 * t);
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function hexToRgb(hex, fallback = { r: 56, g: 189, b: 248 }) {
    const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(String(hex || '').trim());
    if (!m) return { ...fallback };
    return {
      r: parseInt(m[1], 16),
      g: parseInt(m[2], 16),
      b: parseInt(m[3], 16)
    };
  }

  function hexToRgba(hex, alpha = 0.34) {
    const { r, g, b } = hexToRgb(hex, { r: 244, g: 114, b: 182 });
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  function rgbToHsv(r, g, b) {
    const rd = r / 255;
    const gd = g / 255;
    const bd = b / 255;
    const max = Math.max(rd, gd, bd);
    const min = Math.min(rd, gd, bd);
    const d = max - min;
    const v = max;
    const s = max <= 1e-6 ? 0 : d / max;
    let h = 0;
    if (d > 1e-6) {
      if (max === rd) h = 60 * (((gd - bd) / d) % 6);
      else if (max === gd) h = 60 * ((bd - rd) / d + 2);
      else h = 60 * ((rd - gd) / d + 4);
      if (h < 0) h += 360;
    }
    return { h, s, v };
  }

  function hsvToRgb(h, s, v) {
    const hn = ((h % 360) + 360) % 360;
    const c = v * s;
    const x = c * (1 - Math.abs(((hn / 60) % 2) - 1));
    const m = v - c;
    let rp = 0;
    let gp = 0;
    let bp = 0;
    if (hn < 60) {
      rp = c;
      gp = x;
    } else if (hn < 120) {
      rp = x;
      gp = c;
    } else if (hn < 180) {
      gp = c;
      bp = x;
    } else if (hn < 240) {
      gp = x;
      bp = c;
    } else if (hn < 300) {
      rp = x;
      bp = c;
    } else {
      rp = c;
      bp = x;
    }
    return {
      r: Math.max(0, Math.min(255, Math.round((rp + m) * 255))),
      g: Math.max(0, Math.min(255, Math.round((gp + m) * 255))),
      b: Math.max(0, Math.min(255, Math.round((bp + m) * 255)))
    };
  }

  function hexToHsv(hex, fallback) {
    const { r, g, b } = hexToRgb(hex, fallback);
    return rgbToHsv(r, g, b);
  }

  /**
   * 将鲸鱼娘 v2.1 双节整臂模板像素精确重着色为自定义宠物主题色：
   * - 保留暖肤色、金色 + + + 绣纹及纯白/纯黑描边
   * - 深藏青袖管 -> theme.sleeveMain
   * - 蝴蝶结天蓝色 -> theme.bowColor
   * - 鼠标外壳/滚轮及左键微光 -> theme.primary
   */
  function recolorWhaleArmBuffer(rgba, width, height, {
    sleeveMain = '#30385F',
    bowColor = '#F472B6',
    primary = '#38BDF8',
    kind = 'mouse_idle'
  } = {}) {
    const sleeveTarget = hexToHsv(sleeveMain, { r: 48, g: 56, b: 95 });
    const bowTarget = hexToHsv(bowColor, { r: 244, g: 114, b: 182 });
    const primaryTarget = hexToHsv(primary, { r: 56, g: 189, b: 248 });
    const isMouseKind = kind === 'mouse_idle' || kind === 'mouse_click';
    const mouseSplitY = height * 0.56;

    for (let y = 0; y < height; y++) {
      const row = y * width * 4;
      for (let x = 0; x < width; x++) {
        const off = row + x * 4;
        const a = rgba[off + 3];
        if (a < 2) continue;

        const r = rgba[off];
        const g = rgba[off + 1];
        const b = rgba[off + 2];
        const { h: hue, s: sat, v: val } = rgbToHsv(r, g, b);

        // 保留暖肤色、金色 + + + 绣线与无彩黑白灰
        if (hue < 155 || hue > 295 || sat <= 0.025) continue;

        const wCool = smoothStep(168, 184, hue) * (1 - smoothStep(260, 285, hue));
        if (wCool <= 0.001) continue;

        const wNavy = smoothStep(217, 227, hue) * (1 - smoothStep(0.50, 0.64, val));
        const wLace = smoothStep(0.54, 0.64, val) * (1 - smoothStep(0.18, 0.30, sat));
        const wSky = Math.max(0, 1 - wNavy - wLace);

        // 1. 深袖管像素重映射（保留暗部/高光明度比例）
        const hNavy = sleeveTarget.h;
        const sNavy = clamp01(sleeveTarget.s * (0.45 + 0.55 * (sat / 0.55)));
        const vNavyScale = Math.max(0.55, Math.min(1.65, sleeveTarget.v / 0.40));
        const vNavy = clamp01(val * vNavyScale);

        // 2. 蝴蝶结 / 鼠标外壳天蓝色重映射
        const accentTarget = isMouseKind && y >= mouseSplitY ? primaryTarget : bowTarget;
        const hSky = accentTarget.h;
        const sSky = clamp01(accentTarget.s * (0.45 + 0.55 * (sat / 0.62)));
        const vSkyScale = Math.max(0.70, Math.min(1.22, accentTarget.v / 0.85));
        const vSky = clamp01(val * vSkyScale);

        // 3. 白色蕾丝冷灰蓝阴影轻柔贴近主题色相
        const hLace = primaryTarget.h;
        const sLace = clamp01(sat * 0.72);
        const vLace = val;

        const wSum = wSky + wNavy + wLace;
        if (wSum <= 1e-6) continue;

        const tHue = (wSky * hSky + wNavy * hNavy + wLace * hLace) / wSum;
        const tSat = (wSky * sSky + wNavy * sNavy + wLace * sLace) / wSum;
        const tVal = (wSky * vSky + wNavy * vNavy + wLace * vLace) / wSum;

        const newH = lerp(hue, tHue, wCool);
        const newS = lerp(sat, tSat, wCool);
        const newV = lerp(val, tVal, wCool);

        const out = hsvToRgb(newH, clamp01(newS), clamp01(newV));
        rgba[off] = out.r;
        rgba[off + 1] = out.g;
        rgba[off + 2] = out.b;
      }
    }
    return rgba;
  }

  const api = {
    hexToRgb,
    hexToRgba,
    rgbToHsv,
    hsvToRgb,
    recolorWhaleArmBuffer
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.TapMateArmRecolor = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
