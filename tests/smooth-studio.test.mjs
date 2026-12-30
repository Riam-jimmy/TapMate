import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import {
  getCharacter,
  hasFullArmSprites,
  isSmoothPetCharacter,
  registerCustomCharacters
} from '../src/renderer/config/characters.js';

const require = createRequire(import.meta.url);
const SleeveRenderer = require('../src/shared/sleeve-arm-renderer.js');
const { parseStyleAnalysisResponse } = require('../src/main/ai-quality-reviewer.js');
const { CharacterStore } = require('../src/main/character-store.js');

const TINY_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

function createMockCanvasCtx() {
  const ops = [];
  return {
    ops,
    save() {},
    restore() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    quadraticCurveTo() {},
    bezierCurveTo() {},
    ellipse() {},
    arc() {},
    clip() {},
    translate() {},
    rotate() {},
    scale() {},
    fill() { ops.push('fill'); },
    stroke() { ops.push('stroke'); },
    drawImage() { ops.push('drawImage'); },
    globalAlpha: 1,
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    lineCap: 'round',
    lineJoin: 'round'
  };
}

test('normalizeSmoothData 校验 5 种袖型、数值边界与明暗派生配色', () => {
  const sd = SleeveRenderer.normalizeSmoothData({
    sleeveStyle: 'PUFF',
    bodyOffsetY: -150,
    bodyScale: 3.2,
    armScale: 0.2,
    shoulderSpread: 99,
    palette: {
      sleeveMain: '#ff8800',
      skin: '#ffe0cc',
      outline: 'invalid-color'
    }
  });

  assert.equal(sd.sleeveStyle, 'puff');
  assert.equal(sd.bodyOffsetY, -80);
  assert.equal(sd.bodyScale, 1.5);
  assert.equal(sd.armScale, 0.7);
  assert.equal(sd.shoulderSpread, 30);
  assert.equal(sd.palette.sleeveMain, '#FF8800');
  assert.equal(sd.palette.skin, '#FFE0CC');
  assert.equal(sd.palette.outline, SleeveRenderer.DEFAULT_SMOOTH_PALETTE.outline);
  assert.match(sd.palette.sleeveLight, /^#[0-9A-F]{6}$/);
  assert.match(sd.palette.sleeveDark, /^#[0-9A-F]{6}$/);

  const fallback = SleeveRenderer.normalizeSmoothData({ sleeveStyle: 'unknown_style' });
  assert.equal(fallback.sleeveStyle, 'hoodie');
});

test('renderSmoothBody 与 renderSmoothArms 在 5 种袖型与挥手态下均零报错正常绘制', () => {
  const sprites = { neutralArmless: { width: 320, height: 320 } };

  for (const styleObj of SleeveRenderer.SLEEVE_STYLES) {
    const ctx = createMockCanvasCtx();
    const charCfg = {
      id: `smooth_${styleObj.id}`,
      renderMode: 'smooth',
      smoothData: { sleeveStyle: styleObj.id }
    };

    SleeveRenderer.renderSmoothBody(ctx, { character: charCfg, sprites, clipToDesk: true });
    SleeveRenderer.renderSmoothArms(ctx, {
      character: charCfg,
      leftHandPos: { x: 266, y: 274 },
      leftExtendedAmount: 0.9,
      keyStrikePulse: 0.7,
      mousePos: { x: 151, y: 280 },
      mouseButtons: { l: true, r: false },
      clickPulse: 0.8
    });

    assert.ok(ctx.ops.includes('drawImage'), `${styleObj.id} should draw body sprite`);
    assert.ok(ctx.ops.filter((o) => o === 'fill').length >= 4, `${styleObj.id} should render mouse & typing arms`);
  }

  // 换班挥手态
  const waveCtx = createMockCanvasCtx();
  SleeveRenderer.renderSmoothArms(waveCtx, {
    character: { id: 'waver', renderMode: 'smooth', smoothData: { sleeveStyle: 'paw' } },
    wavePhase: 0.5
  });
  assert.ok(waveCtx.ops.includes('fill'));
});

test('parseStyleAnalysisResponse 正确解析识袖 JSON 并安全回退异常值', () => {
  const res = parseStyleAnalysisResponse(
    '```json\n{"sleeveStyle":"shirt","palette":{"sleeveMain":"#3366ff","sleeveTrim":"#ffffff","skin":"#ffd9c4","outline":"#1a2238","bowColor":"#ff6b81"},"characterSummary":"dark hair boy in shirt","reason":"身穿蓝白校服衬衫"}\n```'
  );
  assert.equal(res.sleeveStyle, 'shirt');
  assert.equal(res.palette.sleeveMain, '#3366FF');
  assert.equal(res.characterSummary, 'dark hair boy in shirt');
  assert.match(res.reason, /衬衫/);

  const bad = parseStyleAnalysisResponse('{"sleeveStyle":"alien","palette":{"sleeveMain":"oops"}}');
  assert.equal(bad.sleeveStyle, 'hoodie');
  assert.equal(bad.palette.sleeveMain, '#60A5FA');
});

test('CharacterStore 与 characters 注册完整持久化与识别 renderMode=smooth（保留独立鼠标绘制）', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tapmate-smooth-'));
  try {
    const store = new CharacterStore(tmpDir);
    const saved = store.saveCustomCharacter({
      id: 'smooth_cat_girl',
      name: '猫爪酱',
      renderMode: 'smooth',
      smoothData: {
        sleeveStyle: 'paw',
        bodyOffsetY: -12,
        palette: { sleeveMain: '#FFB7D5', bowColor: '#FF4D8D' }
      },
      images: { neutralArmless: TINY_PNG }
    });

    assert.equal(saved.renderMode, 'smooth');
    assert.equal(saved.smoothData.sleeveStyle, 'paw');
    assert.equal(saved.smoothData.bodyOffsetY, -12);
    assert.ok(saved.assets.neutralArmless);
    assert.ok(saved.assets.neutral);

    registerCustomCharacters([saved]);
    const loaded = getCharacter('smooth_cat_girl');
    assert.equal(isSmoothPetCharacter(loaded), true);
    assert.equal(hasFullArmSprites(loaded, {}), false);
    registerCustomCharacters([]);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
