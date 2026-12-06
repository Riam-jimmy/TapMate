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

test('鲸鱼娘与星光娘 v2.1 完整双节整臂资源与锚点配置完整，旧发丝遮罩已移除', () => {
  for (const charId of ['whale', 'starlight']) {
    const ch = CHARACTERS[charId];
    assert.ok(ch.assets.armMouseIdle, `${charId} 缺少 armMouseIdle`);
    assert.ok(ch.assets.armMouseClick, `${charId} 缺少 armMouseClick`);
    assert.ok(ch.assets.armTypeHover, `${charId} 缺少 armTypeHover`);
    assert.ok(ch.assets.armTypeTap, `${charId} 缺少 armTypeTap`);
    assert.ok(ch.anchors.fullArms?.mouse, `${charId} 缺少 fullArms.mouse`);
    assert.ok(ch.anchors.fullArms?.typeHover, `${charId} 缺少 fullArms.typeHover`);
    assert.ok(ch.anchors.fullArms?.typeTap, `${charId} 缺少 fullArms.typeTap`);

    const assetDir = path.join(ROOT, 'assets', 'characters', charId);
    for (const name of ['arm_mouse_idle.png', 'arm_mouse_click.png', 'arm_type_hover.png', 'arm_type_tap.png']) {
      assert.equal(fs.existsSync(path.join(assetDir, name)), true, `${charId}/${name} 应存在`);
    }
  }
  assert.equal(
    fs.existsSync(path.join(ROOT, 'assets', 'characters', 'whale', 'arm_hair_mask.png')),
    false,
    'arm_hair_mask.png 应已归档移除'
  );
});

test('hasFullArmSprites 正确识别内置整臂角色并兼容自定义角色回退模式', () => {
  const fullSprites = {
    armMouseIdle: { name: 'armMouseIdle' },
    armMouseClick: { name: 'armMouseClick' },
    armTypeHover: { name: 'armTypeHover' },
    armTypeTap: { name: 'armTypeTap' }
  };
  assert.equal(hasFullArmSprites(CHARACTERS.whale, fullSprites), true);
  assert.equal(hasFullArmSprites(CHARACTERS.starlight, fullSprites), true);
  assert.equal(hasFullArmSprites(CHARACTERS.whale, { handMouse: {}, handType: {} }), false);

  const customChar = {
    id: 'custom_test',
    anchors: { ...CHARACTERS.whale.anchors, fullArms: undefined }
  };
  assert.equal(hasFullArmSprites(customChar, { handMouse: {}, handType: {} }), false);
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

test('renderArms 在待机/打字/左键/右键间正确切换鲸鱼娘与星光娘整臂并保留自定义回退', () => {
  const fullSprites = {
    armMouseIdle: { id: 'armMouseIdle' },
    armMouseClick: { id: 'armMouseClick' },
    armTypeHover: { id: 'armTypeHover' },
    armTypeTap: { id: 'armTypeTap' }
  };

  // 1. 鲸鱼娘待机态：armMouseIdle + armTypeHover
  const idleMock = createMockCtx();
  renderArms(idleMock.ctx, {
    character: CHARACTERS.whale,
    sprites: fullSprites,
    leftHandPos: KEY_ZONE_TARGETS.mid,
    leftExtendedAmount: 0,
    keyStrikePulse: 0,
    mousePos: mapMouseToPad(0.5, 0.5),
    mouseButtons: { l: false, r: false, m: false },
    isKeyDown: false
  });
  assert.deepEqual(idleMock.draws.map((d) => d.img.id), ['armMouseIdle', 'armTypeHover']);

  // 2. 鲸鱼娘右键点击：切换 armMouseClick 且带粉色 (#F472B6) 高亮环
  const rClickMock = createMockCtx();
  renderArms(rClickMock.ctx, {
    character: CHARACTERS.whale,
    sprites: fullSprites,
    leftHandPos: KEY_ZONE_TARGETS.mid,
    leftExtendedAmount: 0,
    keyStrikePulse: 0,
    mousePos: mapMouseToPad(0.5, 0.5),
    mouseButtons: { l: false, r: true, m: false },
    isKeyDown: false
  });
  assert.deepEqual(rClickMock.draws.map((d) => d.img.id), ['armMouseClick', 'armTypeHover']);
  assert.ok(rClickMock.strokes.includes('#F472B6'), '鲸鱼娘右键点击应绘制粉色高亮环');

  // 3. 星光娘三态：待机、打字与右键暖星金 (#FDE68A) 点击环
  const starIdleMock = createMockCtx();
  renderArms(starIdleMock.ctx, {
    character: CHARACTERS.starlight,
    sprites: fullSprites,
    leftHandPos: KEY_ZONE_TARGETS.mid,
    leftExtendedAmount: 0,
    keyStrikePulse: 0,
    mousePos: mapMouseToPad(0.5, 0.5),
    mouseButtons: { l: false, r: false, m: false },
    isKeyDown: false
  });
  assert.deepEqual(starIdleMock.draws.map((d) => d.img.id), ['armMouseIdle', 'armTypeHover']);

  const starTypeMock = createMockCtx();
  renderArms(starTypeMock.ctx, {
    character: CHARACTERS.starlight,
    sprites: fullSprites,
    leftHandPos: KEY_ZONE_TARGETS.left,
    leftExtendedAmount: 0.9,
    keyStrikePulse: 0.8,
    mousePos: mapMouseToPad(0.5, 0.5),
    mouseButtons: { l: false, r: false, m: false },
    isKeyDown: true
  });
  assert.deepEqual(starTypeMock.draws.map((d) => d.img.id), ['armMouseIdle', 'armTypeTap']);

  const starRClickMock = createMockCtx();
  renderArms(starRClickMock.ctx, {
    character: CHARACTERS.starlight,
    sprites: fullSprites,
    leftHandPos: KEY_ZONE_TARGETS.mid,
    leftExtendedAmount: 0,
    keyStrikePulse: 0,
    mousePos: mapMouseToPad(0.5, 0.5),
    mouseButtons: { l: false, r: true, m: false },
    isKeyDown: false
  });
  assert.deepEqual(starRClickMock.draws.map((d) => d.img.id), ['armMouseClick', 'armTypeHover']);
  assert.ok(starRClickMock.strokes.includes('#FDE68A'), '星光娘右键点击应绘制暖星金高亮环');

  // 4. 无 fullArms 的自定义角色走旧版 handMouse 兼容分支
  const customChar = {
    id: 'custom_legacy',
    theme: CHARACTERS.starlight.theme,
    anchors: {
      ...CHARACTERS.starlight.anchors,
      fullArms: undefined
    }
  };
  const customMock = createMockCtx();
  renderArms(customMock.ctx, {
    character: customChar,
    sprites: { handMouse: { id: 'handMouse' }, handType: { id: 'handType' } },
    leftHandPos: KEY_ZONE_TARGETS.mid,
    leftExtendedAmount: 0,
    keyStrikePulse: 0,
    mousePos: mapMouseToPad(0.5, 0.5),
    mouseButtons: { l: false, r: false, m: false }
  });
  assert.deepEqual(customMock.draws.map((d) => d.img.id), ['handMouse']);
});
