import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  SLOT_DEFINITIONS,
  BASE_FULL_ARMS,
  buildCustomAnchors,
  buildCustomFullArms,
  extractBodyMetrics,
  analyzeBodySuitability,
  deriveMouseClickBuffer,
  renderStudioPreviewFrame
} = require('../src/settings/studio-preview.js');

const { STUDIO_SLOTS } = require('../src/main/ai-pet-generator.js');

test('SLOT_DEFINITIONS 与 STUDIO_SLOTS 对齐：含 4 个核心必填与 6 个可选扩展槽位（含 yawn 与 daze）', () => {
  assert.equal(SLOT_DEFINITIONS.length, 10);
  assert.equal(STUDIO_SLOTS.length, 10);

  const requiredKeys = SLOT_DEFINITIONS.filter((s) => s.required).map((s) => s.key);
  assert.deepEqual(requiredKeys, ['neutralArmless', 'armMouseIdle', 'armTypeHover', 'armTypeTap']);
  assert.ok(SLOT_DEFINITIONS.some((s) => s.key === 'yawn'));
  assert.ok(SLOT_DEFINITIONS.some((s) => s.key === 'daze'));

  for (const def of SLOT_DEFINITIONS) {
    assert.ok(def.copyPrompt && def.copyPrompt.length > 20, `${def.key} 应提供可直接复制的中文提示词`);
    assert.ok(STUDIO_SLOTS.some((s) => s.key === def.key && s.required === def.required));
  }
});

test('buildCustomFullArms 对手臂缩放与肩部 X/Y 偏移做安全裁剪与对称映射', () => {
  const adjusted = buildCustomFullArms({ armScale: 1.1, shoulderDx: 5, shoulderDy: -4 });
  assert.equal(adjusted.mouse.destX, BASE_FULL_ARMS.mouse.destX - 5);
  assert.equal(adjusted.typeHover.destX, BASE_FULL_ARMS.typeHover.destX + 5);
  assert.equal(adjusted.typeTap.destX, BASE_FULL_ARMS.typeTap.destX + 5);
  assert.equal(adjusted.mouse.destY, BASE_FULL_ARMS.mouse.destY - 4);
  assert.ok(Math.abs(adjusted.mouse.scale - BASE_FULL_ARMS.mouse.scale * 1.1) < 0.001);

  const clamped = buildCustomFullArms({ armScale: 3.0, shoulderDx: 999, shoulderDy: -999 });
  assert.equal(clamped.mouse.destX, BASE_FULL_ARMS.mouse.destX - 18);
  assert.equal(clamped.mouse.destY, BASE_FULL_ARMS.mouse.destY - 18);
  assert.ok(Math.abs(clamped.mouse.scale - BASE_FULL_ARMS.mouse.scale * 1.3) < 0.001);
});

test('deriveMouseClickBuffer 仅对白色鼠标左键叠加主题柔光，严格不染色暖肤色', () => {
  const w = 100;
  const h = 100;
  const rgba = new Uint8ClampedArray(w * h * 4);
  const setPx = (x, y, r, g, b, a = 255) => {
    const i = (y * w + x) * 4;
    rgba[i] = r;
    rgba[i + 1] = g;
    rgba[i + 2] = b;
    rgba[i + 3] = a;
  };
  // 填充主体轮廓角点 (10..89, 10..89)，bbox=[10, 10, 80, 80] -> minBtnY = 10 + 80*0.72 = 67.6
  setPx(10, 10, 50, 50, 80);
  setPx(89, 89, 50, 50, 80);
  // 暖肤色区域 (x=55, y=75)：r > b + 6
  setPx(55, 75, 254, 237, 229);
  // 白色鼠标按键表面区域 (x=56, y=79)：r=245, g=248, b=255
  setPx(56, 79, 245, 248, 255);

  const out = deriveMouseClickBuffer(rgba, w, h, { r: 236, g: 72, b: 153 }); // 玫瑰粉柔光
  const btnOff = (79 * w + 56) * 4;
  // 按键表面应明显偏向粉色 (r > b 或 r > g 且较原始高绿白明显染红)
  assert.ok(out[btnOff] > out[btnOff + 1], '白色按键表面应叠加玫瑰粉点击微光');

  const skinOff = (75 * w + 55) * 4;
  // 肤色附近应维持暖红调而不被误染青/蓝
  assert.ok(out[skinOff] >= out[skinOff + 2], '暖肤色不得被点击微光误染色');
});

test('renderStudioPreviewFrame 在无 DOM 环境下可稳定渲染待机/打字/点击三态', () => {
  const calls = [];
  const ctx = {
    globalAlpha: 1,
    lineWidth: 1,
    fillStyle: '#000',
    strokeStyle: '#000',
    save() {},
    restore() {},
    clearRect() {},
    translate() {},
    rotate() {},
    scale() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    quadraticCurveTo() {},
    bezierCurveTo() {},
    arc() {},
    ellipse() {},
    clip() {},
    fill() {},
    stroke() {},
    drawImage(img) {
      calls.push(img.id);
    },
    createLinearGradient() {
      return { addColorStop() {} };
    },
    createRadialGradient() {
      return { addColorStop() {} };
    }
  };

  const assets = {
    bodyImg: { id: 'body', width: 512, height: 512 },
    mouseIdleImg: { id: 'mouseIdle', width: 512, height: 512 },
    mouseClickImg: { id: 'mouseClick', width: 512, height: 512 },
    typeHoverImg: { id: 'typeHover', width: 512, height: 512 },
    typeTapImg: { id: 'typeTap', width: 512, height: 512 }
  };

  renderStudioPreviewFrame(ctx, { ...assets, previewMode: 'idle' });
  assert.deepEqual(calls.splice(0), ['body', 'mouseIdle', 'typeHover']);

  renderStudioPreviewFrame(ctx, { ...assets, previewMode: 'typing' });
  assert.deepEqual(calls.splice(0), ['body', 'mouseIdle', 'typeTap']);

  renderStudioPreviewFrame(ctx, { ...assets, previewMode: 'clicking' });
  assert.deepEqual(calls.splice(0), ['body', 'mouseClick', 'typeHover']);
});

test('buildCustomAnchors 支持主体上下/缩放及左右手臂独立位置与大小调节', () => {
  const custom = buildCustomAnchors({
    bodyOffsetY: -20,
    bodyScale: 1.2,
    leftArmDx: -8,
    leftArmDy: 6,
    leftArmScale: 0.9,
    rightArmDx: 10,
    rightArmDy: -5,
    rightArmScale: 1.15
  });
  assert.equal(custom.bodyWidth, Math.round(256 * 1.2));
  assert.equal(custom.bodyHeight, Math.round(256 * 1.2));
  assert.equal(custom.bodyBottomY, Math.round(202 - 20 + custom.bodyHeight * 0.5));
  assert.equal(custom.fullArms.mouse.destX, BASE_FULL_ARMS.mouse.destX - 8);
  assert.equal(custom.fullArms.mouse.destY, BASE_FULL_ARMS.mouse.destY + 6);
  assert.equal(custom.fullArms.typeHover.destX, BASE_FULL_ARMS.typeHover.destX + 10);
  assert.equal(custom.fullArms.typeHover.destY, BASE_FULL_ARMS.typeHover.destY - 5);
  assert.equal(custom.fullArms.typeTap.destX, BASE_FULL_ARMS.typeTap.destX + 10);
  assert.notEqual(custom.fullArms.mouse.scale, custom.fullArms.typeTap.scale);
});

test('extractBodyMetrics 与 analyzeBodySuitability 准确识别良好/未去背/被桌挡住/悬空主体图', () => {
  const mkBuf = (w, h, pred) => {
    const buf = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (pred(x, y)) {
          const i = (y * w + x) * 4;
          buf[i] = 120;
          buf[i + 1] = 160;
          buf[i + 2] = 240;
          buf[i + 3] = 255;
        }
      }
    }
    return buf;
  };

  // 1. 健康的半身坐姿 Q 版图 (y=40..440, x=110..400 in 512x512)
  const healthy = extractBodyMetrics(
    mkBuf(512, 512, (x, y) => x >= 110 && x <= 400 && y >= 40 && y <= 440),
    512,
    512
  );
  const resHealthy = analyzeBodySuitability(healthy, { bodyOffsetY: 0, bodyScale: 1 });
  assert.equal(resHealthy.level, 'ok');
  assert.equal(resHealthy.issues.length, 0);

  // 2. 四周全是不透明底色的未去背图片
  const dirtyBg = extractBodyMetrics(mkBuf(512, 512, () => true), 512, 512);
  const resDirty = analyzeBodySuitability(dirtyBg);
  assert.equal(resDirty.level, 'error');
  assert.equal(resDirty.issues[0].code, 'BG_NOT_REMOVED');

  // 3. 位置过低几乎被桌子挡住只剩头的图片 (y=310..505 -> 大部分落在 DESK_TOP_Y=253 以下)
  const buried = extractBodyMetrics(
    mkBuf(512, 512, (x, y) => x >= 150 && x <= 360 && y >= 310 && y <= 505),
    512,
    512
  );
  const resBuried = analyzeBodySuitability(buried, { bodyOffsetY: 0, bodyScale: 1 });
  assert.equal(resBuried.level, 'error');
  assert.equal(resBuried.canAutoFit, true);
  assert.ok(resBuried.issues.some((i) => i.code === 'BURIED_BEHIND_DESK'));

  // 使用一键自动适配推荐参数后，露出高度与可用状态应明显改善
  const resFixed = analyzeBodySuitability(buried, resBuried.recommended);
  assert.notEqual(resFixed.level, 'error');
  assert.ok(resFixed.stats.aboveDeskRatio > resBuried.stats.aboveDeskRatio);

  // 4. 悬空漂浮在桌面之上 (y=10..180)
  const floating = extractBodyMetrics(
    mkBuf(512, 512, (x, y) => x >= 130 && x <= 380 && y >= 10 && y <= 180),
    512,
    512
  );
  const resFloat = analyzeBodySuitability(floating, { bodyOffsetY: 0, bodyScale: 1 });
  assert.equal(resFloat.level, 'warn');
  assert.ok(resFloat.issues.some((i) => i.code === 'FLOATING_ABOVE_DESK'));
});
