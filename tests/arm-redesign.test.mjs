import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { createRequire } from 'node:module';

import {
  CHARACTERS,
  SHARED_FULL_ARMS,
  CUSTOM_CHARACTERS,
  getCharacter,
  hasFullArmSprites,
  registerCustomCharacters
} from '../src/renderer/config/characters.js';
import { KEY_ZONE_TARGETS } from '../src/renderer/config/keymap.js';
import { MOUSEPAD_CENTER, mapMouseToPad, renderDeskAndPeripherals } from '../src/renderer/engine/desk-renderer.js';
import { renderArms } from '../src/renderer/engine/arm-renderer.js';
import { PetStateMachine } from '../src/renderer/engine/state-machine.js';

const require = createRequire(import.meta.url);
const { recolorWhaleArmBuffer } = require('../src/settings/arm-recolor.js');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function createMockCtx() {
  const draws = [];
  const ellipses = [];
  const strokes = [];
  const translates = [];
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
    translate(x, y) {
      translates.push({ x, y });
    },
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

  return { ctx, draws, ellipses, strokes, translates };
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

test('手部动画精调：keyStrikeCount 递增、短点击视觉保持与肩部跟随主体偏移', () => {
  const sm = new PetStateMachine();
  assert.equal(sm.keyStrikeCount, 0);
  sm.onKeyDown(0x41, 100);
  sm.onKeyDown(0x42, 160);
  assert.equal(sm.keyStrikeCount, 2);

  const fullSprites = {
    armMouseIdle: { id: 'armMouseIdle' },
    armMouseClick: { id: 'armMouseClick' },
    armTypeHover: { id: 'armTypeHover' },
    armTypeTap: { id: 'armTypeTap' }
  };

  // mouseButtons 虽已松开，只要 clickPulse > 0.35 仍保持 armMouseClick 清晰点击视觉
  const baseMock = createMockCtx();
  renderArms(baseMock.ctx, {
    character: CHARACTERS.whale,
    sprites: fullSprites,
    leftHandPos: KEY_ZONE_TARGETS.mid,
    leftExtendedAmount: 0,
    keyStrikePulse: 0,
    mousePos: mapMouseToPad(0.5, 0.5),
    mouseButtons: { l: false, r: false, m: false },
    clickPulse: 0.65,
    lastClickButton: 'l',
    bodyOffsetX: 0,
    bodyOffsetY: 0
  });
  assert.deepEqual(baseMock.draws.map((d) => d.img.id), ['armMouseClick', 'armTypeHover']);

  const shiftedMock = createMockCtx();
  renderArms(shiftedMock.ctx, {
    character: CHARACTERS.whale,
    sprites: fullSprites,
    leftHandPos: KEY_ZONE_TARGETS.mid,
    leftExtendedAmount: 0,
    keyStrikePulse: 0,
    mousePos: mapMouseToPad(0.5, 0.5),
    mouseButtons: { l: false, r: false, m: false },
    clickPulse: 0.65,
    lastClickButton: 'l',
    bodyOffsetX: 4,
    bodyOffsetY: 5
  });
  // base mouse dest=(171, 238) + clickDrop 1.0 -> shDx = 4*0.35 = 1.4, shDy = 5*0.42 = 2.1 -> (172.4, 241.1)
  const mouseSpriteTr = shiftedMock.translates.find((p) => Math.abs(p.x - 172.4) < 0.05);
  assert.ok(mouseSpriteTr, '左臂肩部应跟随主体 offset 微同步');
  assert.ok(Math.abs(mouseSpriteTr.y - 241.1) < 0.05);
});

test('registerCustomCharacters 为含 v2.1 整臂的自定义角色自动注入 SHARED_FULL_ARMS 并兼容旧自定义角色', () => {
  try {
    registerCustomCharacters([
      {
        id: 'custom_v21',
        name: '草莓兔',
        assets: {
          neutral: 'tapmate-custom://custom_v21/neutral.png',
          armMouseIdle: 'tapmate-custom://custom_v21/armMouseIdle.png',
          armMouseClick: 'tapmate-custom://custom_v21/armMouseClick.png',
          armTypeHover: 'tapmate-custom://custom_v21/armTypeHover.png',
          armTypeTap: 'tapmate-custom://custom_v21/armTypeTap.png'
        }
      },
      {
        id: 'custom_v20',
        name: '旧版宠物',
        assets: {
          neutral: 'tapmate-custom://custom_v20/neutral.png',
          handMouse: 'tapmate-custom://custom_v20/handMouse.png',
          handType: 'tapmate-custom://custom_v20/handType.png'
        }
      }
    ]);

    assert.deepEqual(getCharacter('custom_v21').anchors.fullArms, SHARED_FULL_ARMS);
    assert.equal(hasFullArmSprites(getCharacter('custom_v21'), {
      armMouseIdle: {},
      armTypeHover: {},
      armTypeTap: {}
    }), true);

    assert.equal(getCharacter('custom_v20').anchors.fullArms, undefined);
    assert.equal(hasFullArmSprites(getCharacter('custom_v20'), {
      handMouse: {},
      handType: {}
    }), false);
  } finally {
    for (const k of Object.keys(CUSTOM_CHARACTERS)) delete CUSTOM_CHARACTERS[k];
  }
});

test('recolorWhaleArmBuffer 按自定义主题色准确重绘袖子/蝴蝶结/小鼠，同时严格保留暖肤色', () => {
  // 构造 1x100 像素缓冲区：y=10 袖子深藏青，y=20 上部蝴蝶结天蓝，y=60 暖肤色，y=80 下部小鼠天蓝
  const w = 1;
  const h = 100;
  const buf = new Uint8ClampedArray(w * h * 4);
  const setPx = (y, r, g, b, a = 255) => {
    const i = y * 4;
    buf[i] = r;
    buf[i + 1] = g;
    buf[i + 2] = b;
    buf[i + 3] = a;
  };
  setPx(10, 46, 57, 103);    // 深藏青袖子
  setPx(20, 85, 165, 225);   // 上部蝴蝶结天蓝
  setPx(60, 254, 237, 229);  // 暖奶油肤色
  setPx(80, 85, 165, 225);   // 下部小鼠天蓝

  recolorWhaleArmBuffer(buf, w, h, {
    sleeveMain: '#7A3548', // 绯红紫袖
    bowColor: '#F472B6',   // 樱花粉蝴蝶结
    primary: '#34D399',    // 薄荷绿小鼠
    kind: 'mouse_idle'
  });

  // 袖子：红色分量显著高于蓝色
  assert.ok(buf[10 * 4] > buf[10 * 4 + 2], '深藏青袖子应变为偏红紫的定制袖色');
  // 上部蝴蝶结：应呈粉色系 (r > g && r > b)
  assert.ok(buf[20 * 4] > buf[20 * 4 + 1] && buf[20 * 4] > buf[20 * 4 + 2], '上部蝴蝶结应映射为樱花粉');
  // 暖肤色：像素值 100% 不变
  assert.deepEqual([buf[60 * 4], buf[60 * 4 + 1], buf[60 * 4 + 2]], [254, 237, 229]);
  // 下部小鼠：应呈绿色系 (g > r && g > b)
  assert.ok(buf[80 * 4 + 1] > buf[80 * 4] && buf[80 * 4 + 1] > buf[80 * 4 + 2], '下部小鼠应映射为薄荷绿');
});
