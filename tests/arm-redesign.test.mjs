import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { CHARACTERS, hasFullArmSprites } from '../src/renderer/config/characters.js';
import { KEY_ZONE_TARGETS } from '../src/renderer/config/keymap.js';
import { MOUSEPAD_CENTER, mapMouseToPad, renderDeskAndPeripherals } from '../src/renderer/engine/desk-renderer.js';
import { renderArms } from '../src/renderer/engine/arm-renderer.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function createMockCtx() {
  const draws = [];
  const ellipses = [];
  const strokes = [];
  let currentStrokeStyle = null;

  const ctx = {
    globalAlpha: 1,
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    fillStyle: '#000',
    shadowColor: 'transparent',
    shadowBlur: 0,
    set strokeStyle(v) {
      currentStrokeStyle = v;
    },
    get strokeStyle() {
      return currentStrokeStyle;
    },
    save() {},
    restore() {},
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
    ellipse(...args) {
      ellipses.push(args);
    },
    clip() {},
    fill() {},
    stroke() {
      strokes.push(currentStrokeStyle);
    },
    drawImage(img, ...rest) {
      draws.push({ img, rest });
    },
    createLinearGradient() {
      return { addColorStop() {} };
    },
    createRadialGradient() {
      return { addColorStop() {} };
    }
  };

  return { ctx, draws, ellipses, strokes };
}

test('鲸鱼娘 v2.1 完整双节整臂资源与锚点配置完整，旧发丝遮罩已移除', () => {
  const whale = CHARACTERS.whale;
  assert.ok(whale.assets.armMouseIdle);
  assert.ok(whale.assets.armMouseClick);
  assert.ok(whale.assets.armTypeHover);
  assert.ok(whale.assets.armTypeTap);
  assert.ok(whale.anchors.fullArms?.mouse);
  assert.ok(whale.anchors.fullArms?.typeHover);
  assert.ok(whale.anchors.fullArms?.typeTap);

  const whaleAssetDir = path.join(ROOT, 'assets', 'characters', 'whale');
  for (const name of ['arm_mouse_idle.png', 'arm_mouse_click.png', 'arm_type_hover.png', 'arm_type_tap.png']) {
    assert.equal(fs.existsSync(path.join(whaleAssetDir, name)), true, `${name} 应存在`);
  }
  assert.equal(fs.existsSync(path.join(whaleAssetDir, 'arm_hair_mask.png')), false, 'arm_hair_mask.png 应已归档移除');
});

test('hasFullArmSprites 正确识别 v2.1 整臂角色并兼容星光娘回退模式', () => {
  const whaleSprites = {
    armMouseIdle: { name: 'armMouseIdle' },
    armMouseClick: { name: 'armMouseClick' },
    armTypeHover: { name: 'armTypeHover' },
    armTypeTap: { name: 'armTypeTap' }
  };
  assert.equal(hasFullArmSprites(CHARACTERS.whale, whaleSprites), true);
  assert.equal(hasFullArmSprites(CHARACTERS.whale, { handMouse: {}, handType: {} }), false);
  assert.equal(hasFullArmSprites(CHARACTERS.starlight, { handMouse: {}, handType: {} }), false);
});

test('mapMouseToPad 返回 (151, 280) 中心点且收敛在 ±12px / ±6px 范围内', () => {
  const center = mapMouseToPad(0.5, 0.5);
  assert.equal(center.x, MOUSEPAD_CENTER.x);
  assert.equal(center.y, MOUSEPAD_CENTER.y);
  assert.equal(center.x, 151);
  assert.equal(center.y, 280);

  for (const [nx, ny] of [[0, 0], [1, 1], [-0.5, 1.5], [0.25, 0.75]]) {
    const pos = mapMouseToPad(nx, ny);
    assert.ok(Math.abs(pos.x - MOUSEPAD_CENTER.x) <= 12.001);
    assert.ok(Math.abs(pos.y - MOUSEPAD_CENTER.y) <= 6.001);
  }
});

test('renderDeskAndPeripherals 在 hideMouse 为 true 时跳过独立鼠标绘制', () => {
  const mockShown = createMockCtx();
  renderDeskAndPeripherals(mockShown.ctx, {
    themeA: CHARACTERS.whale.theme,
    hideMouse: false
  });
  assert.ok(mockShown.ellipses.length > 0, '兼容模式应绘制独立鼠标椭圆');

  const mockHidden = createMockCtx();
  renderDeskAndPeripherals(mockHidden.ctx, {
    themeA: CHARACTERS.whale.theme,
    hideMouse: true
  });
  assert.equal(mockHidden.ellipses.length, 0, 'v2.1 整臂自带鼠标时不应绘制独立鼠标椭圆');
});

test('renderArms 在待机/打字/左键/右键间正确切换整臂帧并保留星光娘回退', () => {
  const whaleSprites = {
    armMouseIdle: { id: 'armMouseIdle' },
    armMouseClick: { id: 'armMouseClick' },
    armTypeHover: { id: 'armTypeHover' },
    armTypeTap: { id: 'armTypeTap' }
  };

  // 1. 待机态：armMouseIdle + armTypeHover
  const idleMock = createMockCtx();
  renderArms(idleMock.ctx, {
    character: CHARACTERS.whale,
    sprites: whaleSprites,
    leftHandPos: KEY_ZONE_TARGETS.mid,
    leftExtendedAmount: 0,
    keyStrikePulse: 0,
    mousePos: mapMouseToPad(0.5, 0.5),
    mouseButtons: { l: false, r: false, m: false },
    isKeyDown: false
  });
  assert.deepEqual(idleMock.draws.map((d) => d.img.id), ['armMouseIdle', 'armTypeHover']);

  // 2. 打字态：armMouseIdle + armTypeTap
  const typeMock = createMockCtx();
  renderArms(typeMock.ctx, {
    character: CHARACTERS.whale,
    sprites: whaleSprites,
    leftHandPos: KEY_ZONE_TARGETS.left,
    leftExtendedAmount: 0.9,
    keyStrikePulse: 0.8,
    mousePos: mapMouseToPad(0.5, 0.5),
    mouseButtons: { l: false, r: false, m: false },
    isKeyDown: true
  });
  assert.deepEqual(typeMock.draws.map((d) => d.img.id), ['armMouseIdle', 'armTypeTap']);

  // 3. 右键点击：切换 armMouseClick 且带粉色区分点击环
  const rClickMock = createMockCtx();
  renderArms(rClickMock.ctx, {
    character: CHARACTERS.whale,
    sprites: whaleSprites,
    leftHandPos: KEY_ZONE_TARGETS.mid,
    leftExtendedAmount: 0,
    keyStrikePulse: 0,
    mousePos: mapMouseToPad(0.5, 0.5),
    mouseButtons: { l: false, r: true, m: false },
    isKeyDown: false
  });
  assert.deepEqual(rClickMock.draws.map((d) => d.img.id), ['armMouseClick', 'armTypeHover']);
  assert.ok(rClickMock.strokes.includes('#F472B6'), '右键点击应绘制粉色高亮环区分左键');

  // 4. 星光娘未配备整臂图时走旧版 handMouse 兼容分支
  const starlightSprites = {
    handMouse: { id: 'handMouse' },
    handType: { id: 'handType' }
  };
  const starMock = createMockCtx();
  renderArms(starMock.ctx, {
    character: CHARACTERS.starlight,
    sprites: starlightSprites,
    leftHandPos: KEY_ZONE_TARGETS.mid,
    leftExtendedAmount: 0,
    keyStrikePulse: 0,
    mousePos: mapMouseToPad(0.5, 0.5),
    mouseButtons: { l: false, r: false, m: false }
  });
  assert.deepEqual(starMock.draws.map((d) => d.img.id), ['handMouse']);
});
