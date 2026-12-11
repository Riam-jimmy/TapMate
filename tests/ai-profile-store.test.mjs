import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  migrateLegacyAiConfig,
  resolveActiveAiConfig,
  upsertAiProfile,
  deleteAiProfile,
  setActiveAiProfile,
  testAiProfileConnection
} = require('../src/main/ai-profile-store.js');

test('migrateLegacyAiConfig 自动无损迁移旧单对象配置，且当视觉模型不同时拆分为双 AI', () => {
  const settings = migrateLegacyAiConfig({
    aiConfig: {
      provider: 'gemini',
      endpoint: 'https://relay.example.com',
      model: 'gemini-2.5-flash-image',
      visionModel: 'gemini-2.5-flash',
      apiKey: 'secret-key-123'
    }
  });

  assert.equal(settings.aiProfiles.length, 2);
  assert.equal(settings.activeImageAiId, 'legacy_image_ai');
  assert.equal(settings.activeChatAiId, 'legacy_chat_ai');

  const imgCfg = resolveActiveAiConfig(settings, 'image');
  const chatCfg = resolveActiveAiConfig(settings, 'chat');
  assert.equal(imgCfg.model, 'gemini-2.5-flash-image');
  assert.equal(chatCfg.model, 'gemini-2.5-flash');
  assert.equal(imgCfg.endpoint, 'https://relay.example.com');
});

test('upsertAiProfile、setActiveAiProfile 与 deleteAiProfile 支持多 AI 保存、角色指派与回退', () => {
  let settings = {};
  const r1 = upsertAiProfile(settings, {
    id: 'img_main',
    name: '生图主力',
    capability: 'image',
    provider: 'openai',
    endpoint: 'https://api.example.com/v1',
    model: 'gpt-image-1',
    apiKey: 'k1'
  });
  settings = r1.settings;
  assert.equal(settings.activeImageAiId, 'img_main');
  assert.equal(settings.activeChatAiId, null);

  const r2 = upsertAiProfile(settings, {
    id: 'chat_qa',
    name: '审片助手',
    capability: 'chat',
    provider: 'gemini',
    model: 'gemini-2.5-flash',
    apiKey: 'k2'
  });
  settings = r2.settings;
  assert.equal(settings.activeChatAiId, 'chat_qa');

  const r3 = upsertAiProfile(settings, {
    id: 'chat_backup',
    name: '备用审片',
    capability: 'both',
    provider: 'openai',
    model: 'gpt-4o-mini',
    apiKey: 'k3'
  });
  settings = r3.settings;

  settings = setActiveAiProfile(settings, { role: 'chat', profileId: 'chat_backup' });
  assert.equal(resolveActiveAiConfig(settings, 'chat').id, 'chat_backup');

  // 删除正在激活的 chat_backup 时自动回退到同能力 chat_qa
  const del = deleteAiProfile(settings, 'chat_backup');
  assert.equal(del.removed, true);
  assert.equal(del.settings.activeChatAiId, 'chat_qa');
});

test('testAiProfileConnection 能校验缺失 Key 并识别成功/失败响应', async () => {
  const noKey = await testAiProfileConnection({ provider: 'openai', model: 'gpt-4o-mini', apiKey: '' });
  assert.equal(noKey.ok, false);

  const okRes = await testAiProfileConnection(
    { provider: 'gemini', model: 'gemini-2.5-flash', apiKey: 'g-key' },
    async () => ({ ok: true, status: 200, text: async () => '{}' })
  );
  assert.equal(okRes.ok, true);
  assert.equal(okRes.status, 200);

  const failRes = await testAiProfileConnection(
    { provider: 'openai', capability: 'image', model: 'gpt-image-1', apiKey: 'bad' },
    async () => ({ ok: false, status: 401, text: async () => 'Unauthorized' })
  );
  assert.equal(failRes.ok, false);
  assert.equal(failRes.status, 401);
});
