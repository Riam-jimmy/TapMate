import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  SLOT_DEFINITIONS,
  BASE_FULL_ARMS,
  buildCustomFullArms,
  deriveMouseClickBuffer,
  renderStudioPreviewFrame
} = require('../src/settings/studio-preview.js');

const { STUDIO_SLOTS } = require('../src/main/ai-pet-generator.js');

test('SLOT_DEFINITIONS 与 STUDIO_SLOTS 对齐：含 4 个核心必填与 4 个可选扩展槽位', () => {
  assert.equal(SLOT_DEFINITIONS.length, 8);
  assert.equal(STUDIO_SLOTS.length, 8);

  const requiredKeys = SLOT_DEFINITIONS.filter((s) => s.required).map((s) => s.key);
  assert.deepEqual(requiredKeys, ['neutralArmless', 'armMouseIdle', 'armTypeHover', 'armTypeTap']);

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
