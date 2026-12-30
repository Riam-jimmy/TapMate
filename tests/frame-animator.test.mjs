import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { getCharacter, registerCustomCharacters } from '../src/renderer/config/characters.js';
import { lerpColor } from '../src/renderer/engine/spring.js';

const require = createRequire(import.meta.url);
const Rig2DEngine = require('../src/shared/rig2d-engine.js');
const FrameAnimator = require('../src/shared/frame-animator.js');
const { parseSpriteSheetReviewResponse, SPRITE_SHEET_REVIEW_PROMPTS, ANCHORED_FRAME_REVIEW_PROMPTS } = require('../src/main/ai-quality-reviewer.js');
const {
  generateSpriteSheetWithReview,
  SPRITE_SHEET_PROMPTS,
  ANCHORED_FRAME_PROMPTS,
  generateAnchoredFrameSetWithReview
} = require('../src/main/ai-pet-generator.js');

const TINY_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

function fillRect(img, x0, y0, x1, y1, r, g, b, a = 255) {
  const { width, height, data } = img;
  for (let y = Math.max(0, y0); y <= Math.min(height - 1, y1); y++) {
    for (let x = Math.max(0, x0); x <= Math.min(width - 1, x1); x++) {
      const i = (y * width + x) * 4;
      data[i] = r;
      data[i + 1] = g;
      data[i + 2] = b;
      data[i + 3] = a;
    }
  }
}

test('normalizeFrameData 安全校验模式、帧率与坐姿缩放边界', () => {
  const fd = FrameAnimator.normalizeFrameData({
    mode: 'sequence',
    fps: 99,
    frameCount: 40,
    bodyOffsetY: -200,
    bodyScale: 5,
    showDesk: false
  });
  assert.equal(fd.mode, 'sequence');
  assert.equal(fd.fps, 16);
  assert.equal(fd.frameCount, 12);
  assert.equal(fd.bodyOffsetY, -80);
  assert.equal(fd.bodyScale, 1.5);
  assert.equal(fd.showDesk, false);
});

test('sliceSpriteSheet2x2 精准切分 2x2 绿幕图集、去背并做底边统一对齐', () => {
  const size = 120;
  const sheet = Rig2DEngine.createImageData(size, size);
  // 纯绿幕背景
  fillRect(sheet, 0, 0, size - 1, size - 1, 0, 255, 0, 255);
  // 左上角人物 [15..45, 10..48]
  fillRect(sheet, 15, 10, 45, 48, 80, 120, 220, 255);
  // 右上角人物略偏高 [75..105, 8..44]
  fillRect(sheet, 75, 8, 105, 44, 220, 100, 140, 255);
  // 左下角人物
  fillRect(sheet, 15, 70, 45, 108, 90, 180, 200, 255);
  // 右下角人物
  fillRect(sheet, 75, 70, 105, 108, 240, 180, 90, 255);

  const frames = FrameAnimator.sliceSpriteSheet2x2(sheet, { targetSize: 128 });
  assert.equal(frames.length, 4);

  for (const f of frames) {
    assert.equal(f.width, 128);
    assert.equal(f.height, 128);
    // 边角绿幕应已被彻底去掉
    assert.equal(f.data[3], 0);
    const bbox = Rig2DEngine.extractForegroundBBox(f, 20);
    assert.ok(bbox.pixelCount > 100);
    // 验证所有帧底边均已统一对齐到底部基线 (~128 * 0.94 = 120)
    assert.ok(Math.abs(bbox.maxY - Math.floor(128 * 0.94)) <= 3, `expected aligned maxY near 120, got ${bbox.maxY}`);
  }
});

test('selectActiveFrameKey 在 sheet 与 sequence 模式下正确响应键鼠与表情态', () => {
  const sprites = {
    frameIdle: {},
    frameTapLeft: {},
    frameTapRight: {},
    frameTapBoth: {},
    frameBlink: {},
    frameStretch: {},
    frameLifted: {}
  };

  assert.equal(
    FrameAnimator.selectActiveFrameKey({ frameData: { mode: 'sheet' }, sprites, mode: 'ACTIVE' }),
    'frameIdle'
  );
  assert.equal(
    FrameAnimator.selectActiveFrameKey({ frameData: { mode: 'sheet' }, sprites, isKeyDown: true, keyStrikeCount: 2 }),
    'frameTapRight'
  );
  assert.equal(
    FrameAnimator.selectActiveFrameKey({ frameData: { mode: 'sheet' }, sprites, isKeyDown: true, keyStrikeCount: 3 }),
    'frameTapRight'
  );
  assert.equal(
    FrameAnimator.selectActiveFrameKey({ frameData: { mode: 'sheet' }, sprites, isKeyDown: true, isHyper: true }),
    'frameTapRight'
  );
  assert.equal(
    FrameAnimator.selectActiveFrameKey({ frameData: { mode: 'sheet' }, sprites, isMouseClicking: true }),
    'frameTapLeft'
  );
  assert.equal(
    FrameAnimator.selectActiveFrameKey({ frameData: { mode: 'sheet' }, sprites, isKeyDown: true, isMouseClicking: true }),
    'frameTapBoth'
  );
  assert.equal(
    FrameAnimator.selectActiveFrameKey({ frameData: { mode: 'sheet' }, sprites, mode: 'STRETCH' }),
    'frameStretch'
  );
  assert.equal(
    FrameAnimator.selectActiveFrameKey({ frameData: { mode: 'sheet' }, sprites, mode: 'DRAGGED' }),
    'frameLifted'
  );

  const seqSprites = { seq0: {}, seq1: {}, seq2: {}, seq3: {} };
  const k0 = FrameAnimator.selectActiveFrameKey({
    frameData: { mode: 'sequence', fps: 10, frameCount: 4 },
    sprites: seqSprites,
    isKeyDown: true,
    time: 0
  });
  const k1 = FrameAnimator.selectActiveFrameKey({
    frameData: { mode: 'sequence', fps: 10, frameCount: 4 },
    sprites: seqSprites,
    isKeyDown: true,
    time: 0.1
  });
  assert.equal(k0, 'seq0');
  assert.equal(k1, 'seq1');
});

test('generateSpriteSheetWithReview 对 2x2 图集执行整体终审并在低分时重绘择优', async () => {
  const parsed = parseSpriteSheetReviewResponse('{"passed": false, "score": 68, "defects": ["右下格缺左手"], "fixPrompt": "Draw both paws cleanly in quadrant 4"}');
  assert.equal(parsed.passed, false);
  assert.equal(parsed.score, 68);

  let round = 0;
  const res = await generateSpriteSheetWithReview({
    sheetType: 'core',
    referenceImageDataUrl: TINY_PNG,
    imageAiConfig: { apiKey: 'img-k' },
    chatAiConfig: { apiKey: 'chat-k' },
    maxRetries: 2,
    generatorFn: async ({ customNote }) => {
      round++;
      if (round === 2) assert.match(customNote, /Add distinct tapping pose/);
      return { sheetType: 'core', dataUrl: `${TINY_PNG}#s${round}` };
    },
    reviewerFn: async () => {
      if (round === 1) {
        return { passed: false, score: 62, defects: ['第3格动作不明显'], fixPrompt: 'Add distinct tapping pose' };
      }
      return { passed: true, score: 88, defects: [], fixPrompt: '' };
    }
  });

  assert.equal(round, 2);
  assert.equal(res.passed, true);
  assert.equal(res.score, 88);
  assert.ok(res.dataUrl.endsWith('#s2'));
});

test('sliceSpriteSheet2x2 在角色长棕发与白衣紧贴底边时绝不误伤发丝与衣物', () => {
  const size = 160;
  const sheet = Rig2DEngine.createImageData(size, size);
  fillRect(sheet, 0, 0, size - 1, size - 1, 0, 255, 0, 255);

  const quadrants = [
    [0, 0],
    [80, 0],
    [0, 80],
    [80, 80]
  ];
  for (const [ox, oy] of quadrants) {
    // 棕发主体 + 两侧长发直达四宫格底边
    fillRect(sheet, ox + 14, oy + 10, ox + 66, oy + 46, 140, 90, 55, 255);
    fillRect(sheet, ox + 14, oy + 47, ox + 23, oy + 79, 140, 90, 55, 255);
    fillRect(sheet, ox + 57, oy + 47, ox + 66, oy + 79, 140, 90, 55, 255);
    // 白色 T 恤紧贴底边
    fillRect(sheet, ox + 24, oy + 47, ox + 56, oy + 79, 248, 248, 248, 255);
  }

  const frames = FrameAnimator.sliceSpriteSheet2x2(sheet, { targetSize: 128 });
  assert.equal(frames.length, 4);

  const alphaAt = (img, x, y) => img.data[(y * img.width + x) * 4 + 3];
  for (const f of frames) {
    assert.equal(alphaAt(f, 0, 0), 0);
    assert.equal(alphaAt(f, 127, 0), 0);
    // 头部棕发、中心白衣以及靠底边的发丝/衣物均应保持实体不透明
    assert.ok(alphaAt(f, 64, 35) >= 220, `hair center alpha=${alphaAt(f, 64, 35)}`);
    assert.ok(alphaAt(f, 64, 95) >= 220, `shirt center alpha=${alphaAt(f, 64, 95)}`);
    assert.ok(alphaAt(f, 64, 114) >= 220, `shirt bottom alpha=${alphaAt(f, 64, 114)}`);
    assert.ok(alphaAt(f, 28, 110) >= 220, `side hair bottom alpha=${alphaAt(f, 28, 110)}`);
  }
});

test('registerCustomCharacters 为缺少 particleColors 的 frames 角色自动补全完整主题，且 hexToRgb 容错不崩溃', () => {
  registerCustomCharacters([
    {
      id: 'partial_frames_pet',
      name: '残缺主题帧宠',
      renderMode: 'frames',
      theme: { deskTop: '#FFFFFF' },
      assets: { frameIdle: TINY_PNG }
    }
  ]);

  const loaded = getCharacter('partial_frames_pet');
  assert.equal(loaded.id, 'partial_frames_pet');
  assert.equal(typeof loaded.theme.particleType, 'string');
  assert.ok(Array.isArray(loaded.theme.particleColors) && loaded.theme.particleColors.length >= 2);
  assert.equal(loaded.theme.deskTop, '#FFFFFF');
  assert.doesNotThrow(() => lerpColor(undefined, '#FFFFFF', 0.5));
  registerCustomCharacters([]);
});

test('默认图集生图与质检提示词强制要求一体桌面鼠键贴合，且支持自定义提示词透传', async () => {
  assert.match(SPRITE_SHEET_PROMPTS.core, /mouse/i);
  assert.match(SPRITE_SHEET_PROMPTS.core, /keyboard/i);
  assert.match(SPRITE_SHEET_PROMPTS.core, /desk/i);
  assert.match(SPRITE_SHEET_REVIEW_PROMPTS.core, /Hand-to-Mouse & Hand-to-Keyboard Contact/i);
  assert.match(SPRITE_SHEET_REVIEW_PROMPTS.core, /score <= 60/);

  let receivedGenPrompt = '';
  let receivedReviewPrompt = '';
  const res = await generateSpriteSheetWithReview({
    sheetType: 'core',
    referenceImageDataUrl: TINY_PNG,
    customPrompt: 'CUSTOM_GEN_PROMPT_ABC',
    customReviewPrompt: 'CUSTOM_REVIEW_PROMPT_XYZ',
    imageAiConfig: { apiKey: 'img-k' },
    chatAiConfig: { apiKey: 'chat-k' },
    generatorFn: async ({ customPrompt }) => {
      receivedGenPrompt = customPrompt;
      return { sheetType: 'core', dataUrl: TINY_PNG };
    },
    reviewerFn: async ({ customReviewPrompt }) => {
      receivedReviewPrompt = customReviewPrompt;
      return { passed: true, score: 92, defects: [], fixPrompt: '' };
    }
  });

  assert.equal(receivedGenPrompt, 'CUSTOM_GEN_PROMPT_ABC');
  assert.equal(receivedReviewPrompt, 'CUSTOM_REVIEW_PROMPT_XYZ');
  assert.equal(res.score, 92);
});

test('模式 A 锁底逐帧生成：先生成并锁定 frameIdle，再锚定生成 3 个动作帧并支持低分重绘', async () => {
  assert.match(ANCHORED_FRAME_PROMPTS.frameIdle, /mouse/i);
  assert.match(ANCHORED_FRAME_PROMPTS.frameTapLeft, /LOCKED IDLE/i);
  assert.match(ANCHORED_FRAME_REVIEW_PROMPTS.idle, /Hand-to-Mouse & Hand-to-Keyboard Contact/i);

  const calls = [];
  const res = await generateAnchoredFrameSetWithReview({
    setType: 'core',
    referenceImageDataUrl: TINY_PNG,
    imageAiConfig: { apiKey: 'img-k' },
    chatAiConfig: { apiKey: 'chat-k' },
    maxRetries: 1,
    generatorFn: async ({ frameKey, baseIdleDataUrl, customNote }) => {
      calls.push({ frameKey, baseIdleDataUrl, customNote });
      if (frameKey === 'frameTapRight' && calls.filter((c) => c.frameKey === 'frameTapRight').length === 1) {
        return { frameKey, dataUrl: `${TINY_PNG}#tapR_v1` };
      }
      return { frameKey, dataUrl: `${TINY_PNG}#${frameKey}_ok` };
    },
    reviewerFn: async ({ frameKey, baseIdleDataUrl, generatedImageDataUrl }) => {
      if (frameKey !== 'frameIdle') {
        assert.equal(baseIdleDataUrl, `${TINY_PNG}#frameIdle_ok`);
      } else {
        assert.equal(baseIdleDataUrl, null);
      }
      if (generatedImageDataUrl.endsWith('#tapR_v1')) {
        return { passed: false, score: 58, defects: ['键盘手没动'], fixPrompt: 'Lift left hand tapping keyboard' };
      }
      return { passed: true, score: 91, defects: [], fixPrompt: '' };
    }
  });

  assert.equal(res.baseIdleDataUrl, `${TINY_PNG}#frameIdle_ok`);
  assert.equal(res.frames.frameIdle, `${TINY_PNG}#frameIdle_ok`);
  assert.equal(res.frames.frameTapLeft, `${TINY_PNG}#frameTapLeft_ok`);
  assert.equal(res.frames.frameTapRight, `${TINY_PNG}#frameTapRight_ok`);
  assert.equal(res.frames.frameTapBoth, `${TINY_PNG}#frameTapBoth_ok`);
  assert.equal(res.reviews.frameTapRight.attempts, 2);
});

test('renderFramePet 在自带桌面（showDesk=false）时不施加橡胶压扁缩放，消除整桌晃动', () => {
  const scales = [];
  const mockCtx = {
    save() {},
    restore() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    quadraticCurveTo() {},
    closePath() {},
    clip() {},
    translate() {},
    rotate() {},
    scale(sx, sy) {
      scales.push([sx, sy]);
    },
    drawImage() {}
  };

  FrameAnimator.renderFramePet(mockCtx, {
    character: { id: 'no_desk_bounce', renderMode: 'frames', frameData: { showDesk: false } },
    sprites: { frameIdle: { width: 384, height: 384 }, frameTapRight: { width: 384, height: 384 } },
    isKeyDown: true,
    keyStrikePulse: 0.9,
    clickPulse: 0.8
  });

  assert.equal(scales.length, 1);
  assert.deepEqual(scales[0], [1, 1]);
});
