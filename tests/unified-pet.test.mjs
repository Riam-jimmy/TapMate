import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { CHARACTERS, isUnifiedCharacter } from '../src/renderer/config/characters.js';
import {
  PRIVACY_KEY_SYMBOLS,
  formatFloatingKeyText,
  mapVkToKeyLabel
} from '../src/renderer/config/keymap.js';
import {
  FULL_BODY_KEYS,
  UNIFIED_DUAL_TYPING_KEYS,
  UNIFIED_MOUSE_FOLLOW_KEYS,
  UNIFIED_REQUIRED_KEYS,
  computeUnifiedArmMeshVertices,
  computeUnifiedMouseOffset,
  renderUnifiedMouseArm,
  renderUnifiedTypingArm,
  renderUnifiedTypingGlow,
  resolveTypingHandSide,
  selectUnifiedFrameKey,
  selectUnifiedLayeredKeys
} from '../src/renderer/engine/unified-selector.js';
import {
  DEFAULT_FEATURES,
  FREE_ACTIONS,
  PetStateMachine,
  normalizeCostumeMode,
  normalizeFloatingKeyBadgeMode,
  normalizeFreeIdleDelaySec
} from '../src/renderer/engine/state-machine.js';
import { COSTUME_IDS, drawCostumeAccessory } from '../src/renderer/engine/costume-renderer.js';
import { ParticleSystem } from '../src/renderer/engine/particles.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

test('Phase 1 配置与资产完整性：鲸鱼娘 / 星光娘 / Gemini 娘全部启用 unified 无大桌双形态引擎', () => {
  for (const id of ['whale', 'starlight', 'gemini']) {
    assert.equal(CHARACTERS[id].renderMode, 'unified', `${id} 应启用 unified 模式`);
    assert.equal(isUnifiedCharacter(CHARACTERS[id]), true);
    assert.ok(CHARACTERS[id].unifiedConfig?.drawSize > 200);

    const requiredKeys = [...UNIFIED_REQUIRED_KEYS, ...UNIFIED_MOUSE_FOLLOW_KEYS, ...UNIFIED_DUAL_TYPING_KEYS, ...FULL_BODY_KEYS];

    for (const key of requiredKeys) {
      const rel = CHARACTERS[id].assets[key];
      assert.ok(rel, `${id} 缺少 ${key} 资产配置`);
      const abs = path.resolve(ROOT, 'src', 'renderer', rel);
      assert.equal(fs.existsSync(abs), true, `${id} 无大桌资产文件应存在: ${abs}`);
      assert.ok(fs.statSync(abs).size > 2000, `${id} 资产文件体积不应为空: ${abs}`);
    }
  }
  for (const id of ['whale', 'starlight', 'gemini']) {
    assert.ok(CHARACTERS[id].assets.fullStretch, `${id} 应配置完整全身伸懒腰 fullStretch`);
    const fullStretchAbs = path.resolve(ROOT, 'src', 'renderer', CHARACTERS[id].assets.fullStretch);
    assert.equal(fs.existsSync(fullStretchAbs), true, `${id} full/stretch.png 应存在`);
  }
});

test('mapVkToKeyLabel 与 formatFloatingKeyText 支持三档隐私模式与全常用键位', () => {
  assert.equal(mapVkToKeyLabel(0x41), 'A');
  assert.equal(mapVkToKeyLabel(0x5a), 'Z');
  assert.equal(mapVkToKeyLabel(0x37), '7');
  assert.equal(mapVkToKeyLabel(0x65), '5');
  assert.equal(mapVkToKeyLabel(0x70), 'F1');
  assert.equal(mapVkToKeyLabel(0x7b), 'F12');
  assert.equal(mapVkToKeyLabel(0x20), 'SPC');
  assert.equal(mapVkToKeyLabel(0x0d), '↵');
  assert.equal(mapVkToKeyLabel(0x08), '⌫');
  assert.equal(mapVkToKeyLabel(0x25), '←');
  assert.equal(mapVkToKeyLabel(0xba), ';');
  assert.equal(mapVkToKeyLabel(0xfffe), '✦');

  // 三档模式：key / symbol / off
  assert.equal(formatFloatingKeyText(0x4b, 'key', 1), 'K');
  assert.equal(formatFloatingKeyText(0x4b, 'symbol', 0), PRIVACY_KEY_SYMBOLS[0]);
  assert.equal(formatFloatingKeyText(0x4b, 'symbol', 2), PRIVACY_KEY_SYMBOLS[2]);
  assert.equal(formatFloatingKeyText(0x4b, 'off', 1), null);
});

test('resolveTypingHandSide 按左区/右区与中区奇偶实现双爪交替敲击', () => {
  assert.equal(resolveTypingHandSide('left', 1), 'left');
  assert.equal(resolveTypingHandSide('left', 2), 'left');
  assert.equal(resolveTypingHandSide('right', 1), 'right');
  assert.equal(resolveTypingHandSide('right', 2), 'right');
  assert.equal(resolveTypingHandSide('mid', 1), 'left');
  assert.equal(resolveTypingHandSide('mid', 2), 'right');
  assert.equal(resolveTypingHandSide('space', 3), 'left');
  assert.equal(resolveTypingHandSide('space', 4), 'right');
});

test('selectUnifiedFrameKey 0ms 切换优先级与双键鼠标点击区分准确', () => {
  const allSprites = Object.fromEntries(UNIFIED_REQUIRED_KEYS.map((k) => [k, { ok: true }]));

  // 1. 强互动/情绪优先
  assert.equal(selectUnifiedFrameKey({ mode: 'PAT', isTypingActive: true, sprites: allSprites }), 'unifiedBlink');
  assert.equal(selectUnifiedFrameKey({ mode: 'DOZE', sprites: allSprites }), 'unifiedBlink');
  assert.equal(selectUnifiedFrameKey({ mode: 'YAWN', sprites: allSprites }), 'unifiedYawn');
  assert.equal(selectUnifiedFrameKey({ mode: 'DAZE', sprites: allSprites }), 'unifiedDaze');
  assert.equal(selectUnifiedFrameKey({ mode: 'POKE', sprites: allSprites }), 'unifiedDaze');
  assert.equal(selectUnifiedFrameKey({ mode: 'DIZZY', sprites: allSprites }), 'unifiedDaze');

  // 2. 打字优先于鼠标点击，且双爪交替
  assert.equal(
    selectUnifiedFrameKey({
      mode: 'ACTIVE',
      isTypingActive: true,
      activeKeyZone: 'left',
      mouseButtons: { l: true, r: false },
      sprites: allSprites
    }),
    'unifiedTypeLeft'
  );
  assert.equal(
    selectUnifiedFrameKey({
      mode: 'ACTIVE',
      isTypingActive: true,
      activeKeyZone: 'right',
      sprites: allSprites
    }),
    'unifiedTypeRight'
  );
  assert.equal(
    selectUnifiedFrameKey({
      mode: 'ACTIVE',
      isTypingActive: true,
      activeKeyZone: 'space',
      keyStrikeCount: 5,
      sprites: allSprites
    }),
    'unifiedTypeLeft'
  );

  // 3. 鼠标左键与右键点击精准区分（含短点击 clickPulse 保持）
  assert.equal(
    selectUnifiedFrameKey({
      mode: 'ACTIVE',
      isTypingActive: false,
      mouseButtons: { l: true, r: false },
      sprites: allSprites
    }),
    'unifiedMouseClickL'
  );
  assert.equal(
    selectUnifiedFrameKey({
      mode: 'ACTIVE',
      isTypingActive: false,
      mouseButtons: { l: false, r: false },
      clickPulse: 0.6,
      lastClickButton: 'r',
      sprites: allSprites
    }),
    'unifiedMouseClickR'
  );

  // 4. 待机与自然眨眼
  assert.equal(
    selectUnifiedFrameKey({ mode: 'ACTIVE', expression: 'blink', sprites: allSprites }),
    'unifiedBlink'
  );
  assert.equal(
    selectUnifiedFrameKey({ mode: 'ACTIVE', expression: 'neutral', sprites: allSprites }),
    'unifiedIdle'
  );

  // 5. 缺失帧时安全回退
  assert.equal(
    selectUnifiedFrameKey({ mode: 'YAWN', sprites: { unifiedIdle: {} } }),
    'unifiedIdle'
  );
});

test('PetStateMachine 默认启用浮出键名并支持三档安全归一化', () => {
  assert.equal(DEFAULT_FEATURES.floatingKeyBadge, 'key');
  assert.equal(normalizeFloatingKeyBadgeMode('symbol'), 'symbol');
  assert.equal(normalizeFloatingKeyBadgeMode('off'), 'off');
  assert.equal(normalizeFloatingKeyBadgeMode('invalid'), 'key');

  const sm = new PetStateMachine();
  assert.equal(sm.features.floatingKeyBadge, 'key');
  sm.setFeatures({ floatingKeyBadge: 'symbol' });
  assert.equal(sm.features.floatingKeyBadge, 'symbol');
  sm.setFeatures({ floatingKeyBadge: 'off' });
  assert.equal(sm.features.floatingKeyBadge, 'off');
  sm.setFeatures({ hyperTyping: false });
  assert.equal(sm.features.floatingKeyBadge, 'off');
});

test('ParticleSystem 正确限制 keybadge 同屏上限并可完整绘制圆角键帽', () => {
  const ps = new ParticleSystem();
  for (let i = 0; i < 14; i++) {
    ps.emit({ type: 'keybadge', x: 200, y: 270, vy: -50, text: `K${i}`, life: 0.7 });
  }
  const badges = ps.items.filter((p) => p.type === 'keybadge');
  assert.equal(badges.length, 8, '同屏 keybadge 上限应严格控制在 8 个防止遮脸');
  assert.equal(badges[0].text, 'K6', '应淘汰最早生成的旧键帽');

  const drawnTexts = [];
  const mockCtx = {
    globalAlpha: 1,
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    textAlign: '',
    textBaseline: '',
    save() {},
    restore() {},
    translate() {},
    rotate() {},
    scale() {},
    beginPath() {},
    roundRect() {},
    fill() {},
    stroke() {},
    measureText(t) { return { width: t.length * 7 }; },
    fillText(t) { drawnTexts.push(t); }
  };

  ps.update(0.1);
  ps.render(mockCtx);
  assert.equal(drawnTexts.length, 8);
  assert.equal(drawnTexts[drawnTexts.length - 1], 'K13');
});

test('v4.1.1 固定肘轴无接缝鼠标跟随：边界安全、肘端 0.00px 焊死、鼠标段刚体保真与分层切换', () => {
  const rig = CHARACTERS.whale.unifiedConfig.mouseArmRig;

  // 1. 屏幕坐标映射与防撞键盘安全边界
  const topLeft = computeUnifiedMouseOffset(0, 0, rig);
  const botRight = computeUnifiedMouseOffset(1, 1, rig);
  assert.equal(topLeft.dx, rig.minDx);
  assert.equal(topLeft.dy, rig.minDy);
  assert.equal(botRight.dx, rig.maxDx);
  assert.equal(botRight.dy, rig.maxDy);
  assert.ok(botRight.dx <= 6, '右移上限必须严格避免碰撞左侧键盘边沿');

  // 2. 网格顶点验证：t <= 0 肘端绝对 0.000px 不移位；t >= 1 鼠标刚体段两点欧氏距离严格守恒；无 NaN
  const mesh = computeUnifiedArmMeshVertices(-24, 12, rig);
  const rigidPts = [];
  for (const row of mesh.grid) {
    for (const p of row) {
      assert.equal(Number.isFinite(p.x) && Number.isFinite(p.y), true, '顶点不得出现 NaN/Infinity');
      if (p.t <= 0) {
        assert.ok(Math.abs(p.x - p.u) < 1e-6 && Math.abs(p.y - p.v) < 1e-6, '肘轴以上顶点必须 0.00px 焊死');
      }
      if (p.t >= 1) {
        rigidPts.push(p);
      }
    }
  }
  assert.ok(rigidPts.length >= 2, '应包含手腕以下刚体顶点');
  const a = rigidPts[0];
  const b = rigidPts[rigidPts.length - 1];
  const srcDist = Math.hypot(b.u - a.u, b.v - a.v);
  const dstDist = Math.hypot(b.x - a.x, b.y - a.y);
  assert.ok(Math.abs(srcDist - dstDist) < 1e-4, '手腕以下手+鼠标刚体段必须零拉伸畸变');

  // 3. 分层切换：非打字态返回 body + arm，敲键盘切回整图 armKey=null
  const allSprites = Object.fromEntries(
    [...UNIFIED_REQUIRED_KEYS, ...UNIFIED_MOUSE_FOLLOW_KEYS].map((k) => [k, { ok: true }])
  );
  const idleLayer = selectUnifiedLayeredKeys({ mode: 'ACTIVE', sprites: allSprites });
  assert.equal(idleLayer.bodyKey, 'unifiedIdleBody');
  assert.equal(idleLayer.armKey, 'unifiedMouseArmIdle');

  const rightClickLayer = selectUnifiedLayeredKeys({
    mode: 'ACTIVE',
    mouseButtons: { l: false, r: true },
    sprites: allSprites
  });
  assert.equal(rightClickLayer.bodyKey, 'unifiedIdleBody');
  assert.equal(rightClickLayer.armKey, 'unifiedMouseArmClickR');

  const blinkLayer = selectUnifiedLayeredKeys({ mode: 'PAT', sprites: allSprites });
  assert.equal(blinkLayer.bodyKey, 'unifiedBlinkBody');
  assert.equal(blinkLayer.armKey, 'unifiedMouseArmIdle');

  const typingLayer = selectUnifiedLayeredKeys({
    mode: 'ACTIVE',
    isTypingActive: true,
    activeKeyZone: 'left',
    sprites: allSprites
  });
  assert.equal(typingLayer.bodyKey, 'unifiedTypeLeft');
  assert.equal(typingLayer.armKey, null);

  // 4. 渲染函数在 Mock Context 下正确绘制全部三角形（6 * 8 * 2 = 96 triangles）
  let drawCalls = 0;
  const mockCtx = {
    save() {},
    restore() {},
    translate() {},
    scale() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    closePath() {},
    clip() {},
    transform() {},
    drawImage() { drawCalls++; }
  };
  renderUnifiedMouseArm(mockCtx, { fake: true }, -12, 6, rig, 336);
  assert.equal(drawCalls, 96);
});

test('v4.2 独立双敲键盘臂防卡手：同键连打重触发脉冲、1.8s 自愈与 dualTyping 分层', () => {
  const sm = new PetStateMachine();
  // 连敲两次左侧 A 键：每次都强制重触发 leftStrikePulse=1.0
  sm.onKeyDown(0x41, 100);
  assert.equal(sm.lastTypedSide, 'left');
  assert.equal(sm.leftStrikePulse, 1.0);
  sm.update(0.08, 180);
  assert.ok(sm.leftStrikePulse < 1.0);
  sm.onKeyUp(0x41, 190);
  sm.onKeyDown(0x41, 200);
  assert.equal(sm.lastTypedSide, 'left');
  assert.equal(sm.leftStrikePulse, 1.0, '同键连打必须再次注入冲击脉冲');

  // 中区/空格严格左右交替
  sm.onKeyDown(0x20, 300);
  const firstSpaceSide = sm.lastTypedSide;
  sm.onKeyDown(0x20, 350);
  assert.notEqual(sm.lastTypedSide, firstSpaceSide, '连按空格应左右双臂交替');

  // 防卡键自愈：滞留超过 1800ms 未收到 keyup 自动清理
  assert.ok(sm.pressedKeys.size > 0);
  sm.update(0.05, 2500);
  assert.equal(sm.pressedKeys.size, 0, '超时滞留按键应自动释放防止卡手');

  // dualTyping 分层调度与弹性绘制
  const allSprites = Object.fromEntries(
    [...UNIFIED_REQUIRED_KEYS, ...UNIFIED_MOUSE_FOLLOW_KEYS, ...UNIFIED_DUAL_TYPING_KEYS].map((k) => [k, { ok: true }])
  );
  const tLayer = selectUnifiedLayeredKeys({
    mode: 'ACTIVE',
    isTypingActive: true,
    activeKeyZone: 'left',
    sprites: allSprites
  });
  assert.equal(tLayer.layerMode, 'dualTyping');
  assert.equal(tLayer.bodyKey, 'unifiedTypingBodyIdle');

  let draws = 0;
  let fills = 0;
  const mockCtx = {
    fillStyle: '',
    save() {}, restore() {}, translate() {}, scale() {},
    beginPath() {}, ellipse() {},
    fill() { fills++; },
    createRadialGradient() { return { addColorStop() {} }; },
    drawImage() { draws++; }
  };
  renderUnifiedTypingArm(mockCtx, { fake: true }, -12, CHARACTERS.whale.unifiedConfig.typingArmRig, 336);
  assert.equal(draws, 2, '弹性敲键臂应分上臂伸缩段+下掌刚体段 2 次绘制');
  renderUnifiedTypingGlow(mockCtx, 'left', 0.85, CHARACTERS.whale.unifiedConfig.typingArmRig, 336);
  assert.equal(fills, 1, '击键发光涟漪应正常绘制');
});

test('v4.2 双形态切换与魔法变装：5s 进自由全身态、防微抖、敲键秒回保留装扮及 5 款配件渲染', () => {
  assert.equal(DEFAULT_FEATURES.freeIdleDelaySec, 5);
  assert.equal(normalizeFreeIdleDelaySec(0), 0);
  assert.equal(normalizeFreeIdleDelaySec(3), 3);
  assert.equal(normalizeFreeIdleDelaySec(10), 10);
  assert.equal(normalizeCostumeMode('headphones'), 'headphones');
  assert.equal(normalizeCostumeMode('bad_val'), 'auto');
  assert.equal(FREE_ACTIONS.length, 6);

  const sm = new PetStateMachine({ random: () => 0.25 });
  assert.equal(sm.lifePhase, 'WORK');
  sm.update(0.016, 4800);
  assert.equal(sm.lifePhase, 'WORK');
  sm.update(0.016, 5100);
  assert.equal(sm.lifePhase, 'FREE_IDLE');
  assert.equal(sm.consumeEvents().justEnteredFreeIdle, true);

  // 魔法变装后，微抖鼠标不应退出自由态，有效移动/敲键立刻回工作态并保留配饰！
  sm.applyCostume('crown');
  assert.equal(sm.activeCostume, 'crown');
  sm.onMouseMove(0.505, 0.505, 5200);
  assert.equal(sm.lifePhase, 'FREE_IDLE', '微小桌震不应打断自由态');

  sm.onKeyDown(0x41, 5300);
  assert.equal(sm.lifePhase, 'WORK');
  assert.equal(sm.consumeEvents().justReturnedToWork, true);
  assert.equal(sm.activeCostume, 'crown', '切回工作态后已佩戴的变装配件必须继续保留');

  // 5 款魔法配饰渲染零异常
  const mockCtx = {
    globalAlpha: 1, fillStyle: '', strokeStyle: '', lineWidth: 1, lineCap: '',
    save() {}, restore() {}, translate() {}, rotate() {}, scale() {}, clip() {},
    beginPath() {}, closePath() {}, moveTo() {}, lineTo() {},
    quadraticCurveTo() {}, bezierCurveTo() {}, arc() {}, ellipse() {}, roundRect() {},
    fill() {}, stroke() {},
    createLinearGradient() { return { addColorStop() {} }; }
  };
  for (const cid of COSTUME_IDS) {
    assert.doesNotThrow(() => drawCostumeAccessory(mockCtx, cid, { anchorX: 0, anchorY: -210, scale: 0.85, time: 1.2 }));
  }
});
