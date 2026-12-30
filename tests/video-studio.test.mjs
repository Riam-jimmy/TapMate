import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Rig2DEngine = require('../src/shared/rig2d-engine.js');
const FrameAnimator = require('../src/shared/frame-animator.js');
const { CharacterStore } = require('../src/main/character-store.js');
const {
  upsertAiProfile,
  setActiveAiProfile,
  resolveActiveAiConfig,
  deleteAiProfile,
  testAiProfileConnection
} = require('../src/main/ai-profile-store.js');
const {
  DEFAULT_VIDEO_PROMPTS,
  generateActionVideoClip
} = require('../src/main/ai-video-generator.js');
const { validateGreenScreenBaseWithVision } = require('../src/main/ai-quality-reviewer.js');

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

test('ai-profile-store 支持 video 能力角色与 volcengine 即梦协议指派/回退及连通性测试', async () => {
  let settings = {};
  settings = upsertAiProfile(settings, {
    id: 'chat_only',
    name: '纯对话AI',
    capability: 'both',
    provider: 'openai',
    model: 'gpt-4o-mini',
    apiKey: 'chat-k'
  }).settings;

  // 未配置视频 AI 时绝不误把 gpt-4o-mini 当作视频模型
  assert.equal(resolveActiveAiConfig(settings, 'video').apiKey, '');

  settings = upsertAiProfile(settings, {
    id: 'jimeng_vid',
    name: '即梦 Seedance',
    capability: 'video',
    provider: 'volcengine',
    apiKey: 'ark-key'
  }).settings;
  assert.equal(settings.activeVideoAiId, 'jimeng_vid');
  const activeVid = resolveActiveAiConfig(settings, 'video');
  assert.equal(activeVid.provider, 'volcengine');
  assert.equal(activeVid.model, 'doubao-seedance-1-0-pro-250528');

  settings = upsertAiProfile(settings, {
    id: 'veo_vid',
    name: 'Google Veo',
    capability: 'video',
    provider: 'gemini',
    model: 'veo-2.0-generate-001',
    apiKey: 'gem-key'
  }).settings;
  settings = setActiveAiProfile(settings, { role: 'video', profileId: 'veo_vid' });
  assert.equal(resolveActiveAiConfig(settings, 'video').id, 'veo_vid');

  const del = deleteAiProfile(settings, 'veo_vid');
  assert.equal(del.settings.activeVideoAiId, 'jimeng_vid');

  let calledUrl = '';
  const connRes = await testAiProfileConnection(
    { provider: 'volcengine', capability: 'video', apiKey: 'ark-key' },
    async (url) => {
      calledUrl = url;
      return { ok: true, status: 200, text: async () => '{}' };
    }
  );
  assert.equal(connRes.ok, true);
  assert.match(calledUrl, /ark\.cn-beijing\.volces\.com\/api\/v3\/contents\/generations\/tasks/);
});

test('ai-video-generator 正确适配 Google Veo、火山方舟即梦与 OpenAI 兼容三协议轮询下载', async () => {
  assert.match(DEFAULT_VIDEO_PROMPTS.baseImage, /00FF00/);
  assert.match(DEFAULT_VIDEO_PROMPTS.typing, /keyboard/i);
  assert.match(DEFAULT_VIDEO_PROMPTS.clicking, /mouse/i);

  const fakeMp4 = Uint8Array.from([0, 0, 0, 24, 102, 116, 121, 112, 109, 112, 52, 50]).buffer;

  // 1. Google Veo
  let veoPoll = 0;
  const veoRes = await generateActionVideoClip({
    clipKey: 'idle',
    firstFrameDataUrl: TINY_PNG,
    videoAiConfig: { provider: 'gemini', model: 'veo-2.0-generate-001', apiKey: 'g-key' },
    pollIntervalMs: 0,
    fetchImpl: async (url, init = {}) => {
      if (url.includes(':predictLongRunning')) {
        return { ok: true, status: 200, text: async () => JSON.stringify({ name: 'operations/veo_123' }) };
      }
      if (url.includes('/v1beta/operations/veo_123')) {
        veoPoll++;
        return {
          ok: true,
          status: 200,
          text: async () => JSON.stringify(
            veoPoll === 1
              ? { name: 'operations/veo_123', done: false }
              : {
                  name: 'operations/veo_123',
                  done: true,
                  response: { generateVideoResponse: { generatedSamples: [{ video: { uri: 'https://dl.example/veo.mp4' } }] } }
                }
          )
        };
      }
      if (url === 'https://dl.example/veo.mp4') {
        assert.equal(init.headers['x-goog-api-key'], 'g-key');
        return { ok: true, status: 200, headers: new Map([['content-type', 'video/mp4']]), arrayBuffer: async () => fakeMp4 };
      }
      throw new Error(`Unexpected Veo url: ${url}`);
    }
  });
  assert.ok(veoRes.videoDataUrl.startsWith('data:video/mp4;base64,'));

  // 2. 火山方舟 / 即梦 Seedance（含 400 降级）
  let arkPostCount = 0;
  let arkPoll = 0;
  const arkRes = await generateActionVideoClip({
    clipKey: 'typing',
    firstFrameDataUrl: TINY_PNG,
    videoAiConfig: { provider: 'volcengine', model: 'doubao-seedance-1-0-pro-250528', apiKey: 'ark-k' },
    pollIntervalMs: 0,
    fetchImpl: async (url, init = {}) => {
      if (url.endsWith('/contents/generations/tasks') && init.method === 'POST') {
        arkPostCount++;
        if (arkPostCount === 1) {
          return { ok: false, status: 400, text: async () => 'role unsupported' };
        }
        return { ok: true, status: 200, text: async () => JSON.stringify({ id: 'task_ark_1', status: 'queued' }) };
      }
      if (url.endsWith('/contents/generations/tasks/task_ark_1')) {
        arkPoll++;
        return {
          ok: true,
          status: 200,
          text: async () => JSON.stringify(
            arkPoll === 1
              ? { id: 'task_ark_1', status: 'running' }
              : { id: 'task_ark_1', status: 'succeeded', content: { video_url: 'https://cdn.example/ark.mp4' } }
          )
        };
      }
      if (url === 'https://cdn.example/ark.mp4') {
        return { ok: true, status: 200, headers: new Map([['content-type', 'video/mp4']]), arrayBuffer: async () => fakeMp4 };
      }
      throw new Error(`Unexpected Ark url: ${url}`);
    }
  });
  assert.equal(arkPostCount, 2);
  assert.ok(arkRes.videoDataUrl.startsWith('data:video/mp4;base64,'));

  // 3. OpenAI 兼容视频中转
  let oaPoll = 0;
  const oaRes = await generateActionVideoClip({
    clipKey: 'clicking',
    firstFrameDataUrl: TINY_PNG,
    videoAiConfig: { provider: 'openai', endpoint: 'https://relay.example/v1', model: 'sora-2', apiKey: 'oa-k' },
    pollIntervalMs: 0,
    fetchImpl: async (url, init = {}) => {
      if (url === 'https://relay.example/v1/videos' && init.method === 'POST') {
        return { ok: true, status: 200, text: async () => JSON.stringify({ id: 'vid_oa_1', status: 'queued' }) };
      }
      if (url === 'https://relay.example/v1/videos/vid_oa_1') {
        oaPoll++;
        return {
          ok: true,
          status: 200,
          text: async () => JSON.stringify(
            oaPoll === 1
              ? { id: 'vid_oa_1', status: 'in_progress' }
              : { id: 'vid_oa_1', status: 'completed' }
          )
        };
      }
      if (url === 'https://relay.example/v1/videos/vid_oa_1/content') {
        return { ok: true, status: 200, headers: new Map([['content-type', 'video/mp4']]), arrayBuffer: async () => fakeMp4 };
      }
      throw new Error(`Unexpected OpenAI url: ${url}`);
    }
  });
  assert.ok(oaRes.videoDataUrl.startsWith('data:video/mp4;base64,'));
});

test('validateGreenScreenBaseLocal 与 validateGreenScreenBaseWithVision 精准拦截废图并放行合规绿幕图', async () => {
  const whiteImg = Rig2DEngine.createImageData(260, 260);
  fillRect(whiteImg, 0, 0, 259, 259, 255, 255, 255, 255);
  fillRect(whiteImg, 70, 50, 190, 220, 80, 100, 180, 255);
  const badLocal = FrameAnimator.validateGreenScreenBaseLocal(whiteImg);
  assert.equal(badLocal.usable, false);
  assert.match(badLocal.issues[0], /未检测到纯绿幕/);

  const goodImg = Rig2DEngine.createImageData(260, 260);
  fillRect(goodImg, 0, 0, 259, 259, 0, 255, 0, 255);
  fillRect(goodImg, 65, 45, 195, 230, 230, 190, 170, 255);
  const okLocal = FrameAnimator.validateGreenScreenBaseLocal(goodImg);
  assert.equal(okLocal.usable, true);

  const visionReject = await validateGreenScreenBaseWithVision({
    imageDataUrl: TINY_PNG,
    chatAiConfig: { provider: 'openai', apiKey: 'k' },
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({
        choices: [{ message: { content: '{"usable":false,"score":55,"issues":["双手悬空没放到鼠标上"],"suggestions":["Put right hand on mouse"]}' } }]
      })
    })
  });
  assert.equal(visionReject.usable, false);
  assert.equal(visionReject.score, 55);
});

test('computeLoopFrameIndex、alignVideoClipsToLockedBase 与 selectActiveFrameKey 适配 clips 三段循环及 CharacterStore 持久化', () => {
  // Ping-Pong 往返验证: 0,1,2,3,2,1,0,1
  const pingSeq = Array.from({ length: 8 }, (_, t) => FrameAnimator.computeLoopFrameIndex(t, 4, 'pingpong'));
  assert.deepEqual(pingSeq, [0, 1, 2, 3, 2, 1, 0, 1]);
  const loopSeq = Array.from({ length: 6 }, (_, t) => FrameAnimator.computeLoopFrameIndex(t, 4, 'loop'));
  assert.deepEqual(loopSeq, [0, 1, 2, 3, 0, 1]);

  // 刚性同机位去背对齐（idle 与 typing 的固定桌子中心必须像素零偏移）
  const makeFrame = (handUp) => {
    const f = Rig2DEngine.createImageData(240, 240);
    fillRect(f, 0, 0, 239, 239, 0, 255, 0, 255);
    fillRect(f, 40, 160, 200, 215, 235, 245, 255, 255); // 固定桌子
    fillRect(f, 85, 60, 155, 160, 180, 120, 90, 255);   // 固定身体
    if (handUp) {
      fillRect(f, 155, 130, 185, 165, 255, 220, 200, 255); // 抬手敲键盘
    }
    return f;
  };

  const aligned = FrameAnimator.alignVideoClipsToLockedBase(
    {
      baseFrame: makeFrame(false),
      idle: [makeFrame(false), makeFrame(false)],
      typing: [makeFrame(false), makeFrame(true)],
      clicking: [makeFrame(false)]
    },
    { targetSize: 128 }
  );

  assert.equal(aligned.idle.length, 2);
  assert.equal(aligned.typing.length, 2);
  assert.equal(aligned.clicking.length, 1);
  assert.equal(aligned.idle[0].data[3], 0);
  // 两段中桌面与头肩完全在同一像素位置（刚性锁死）
  assert.equal(aligned.idle[0].data[(64 * 128 + 64) * 4 + 3], 255);
  assert.equal(aligned.typing[1].data[(64 * 128 + 64) * 4 + 3], 255);

  // selectActiveFrameKey 响应 clips 模式
  const sprites = {
    idle_0: {}, idle_1: {}, idle_2: {},
    typing_0: {}, typing_1: {}, typing_2: {},
    clicking_0: {}, clicking_1: {}
  };
  const fd = FrameAnimator.normalizeFrameData({
    mode: 'clips',
    fps: 10,
    loopMode: 'pingpong',
    clips: { idle: { count: 3 }, typing: { count: 3 }, clicking: { count: 2 } }
  });
  assert.equal(FrameAnimator.selectActiveFrameKey({ frameData: fd, sprites, time: 0.2 }), 'idle_2');
  assert.equal(FrameAnimator.selectActiveFrameKey({ frameData: fd, sprites, isKeyDown: true, time: 0.1 }), 'typing_1');
  assert.equal(FrameAnimator.selectActiveFrameKey({ frameData: fd, sprites, isMouseClicking: true, time: 0.1 }), 'clicking_1');

  // CharacterStore 持久化与回读 clips 帧
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tapmate-clips-'));
  try {
    const store = new CharacterStore(tmpDir);
    const saved = store.saveCustomCharacter({
      id: 'vid_pet_1',
      name: '小动画',
      renderMode: 'frames',
      frameData: fd,
      images: { idle_0: TINY_PNG, typing_0: TINY_PNG, clicking_0: TINY_PNG }
    });
    assert.equal(saved.frameData.mode, 'clips');
    assert.ok(saved.assets.idle_0);
    assert.ok(saved.assets.typing_0);
    assert.ok(saved.assets.clicking_0);
    assert.ok(saved.assets.frameIdle);
    assert.ok(saved.assets.neutral);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
