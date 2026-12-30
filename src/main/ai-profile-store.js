const CAPABILITIES = ['image', 'chat', 'video', 'both'];
const PROVIDERS = ['gemini', 'volcengine', 'openai'];

const DEFAULT_MODELS = {
  gemini: {
    image: 'gemini-2.5-flash-image',
    chat: 'gemini-2.5-flash',
    video: 'veo-2.0-generate-001',
    both: 'gemini-2.5-flash-image'
  },
  volcengine: {
    image: 'doubao-seedream-3-0-t2i-250415',
    chat: 'doubao-1-5-vision-pro-32k-250115',
    video: 'doubao-seedance-1-0-pro-250528',
    both: 'doubao-seedance-1-0-pro-250528'
  },
  openai: {
    image: 'gpt-image-1',
    chat: 'gpt-4o-mini',
    video: 'sora-2',
    both: 'gpt-image-1'
  }
};

function normalizeCapability(cap) {
  return CAPABILITIES.includes(cap) ? cap : 'both';
}

function normalizeProvider(provider) {
  if (provider === 'openai') return 'openai';
  if (provider === 'volcengine') return 'volcengine';
  return 'gemini';
}

function sanitizeProfileId(rawId) {
  const cleaned = String(rawId || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '-');
  if (cleaned) return cleaned.slice(0, 48);
  return `ai_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

function sanitizeProfile(raw = {}, fallbackId = null) {
  const provider = normalizeProvider(raw.provider);
  const capability = normalizeCapability(raw.capability);
  const id = sanitizeProfileId(raw.id || fallbackId);
  const defaultModel = DEFAULT_MODELS[provider][capability] || DEFAULT_MODELS[provider].both;
  const model = String(raw.model || defaultModel).trim().slice(0, 120) || defaultModel;
  const endpoint = String(raw.endpoint || '').trim().replace(/\/+$/, '').slice(0, 260);
  const apiKey = String(raw.apiKey || '').trim().slice(0, 512);
  const providerLabel = provider === 'openai' ? 'OpenAI' : (provider === 'volcengine' ? '即梦/方舟' : 'Gemini');
  const name =
    String(raw.name || `${providerLabel} (${model})`)
      .trim()
      .slice(0, 40) || '未命名 AI';

  return {
    id,
    name,
    capability,
    provider,
    endpoint,
    model,
    apiKey,
    updatedAt: Number(raw.updatedAt) || Date.now()
  };
}

function syncLegacyAiConfigProjection(settings) {
  const imgCfg = resolveActiveAiConfig(settings, 'image');
  const chatCfg = resolveActiveAiConfig(settings, 'chat');
  settings.aiConfig = {
    provider: imgCfg.provider || chatCfg.provider || 'gemini',
    endpoint: imgCfg.endpoint || chatCfg.endpoint || '',
    model: imgCfg.model || 'gemini-2.5-flash-image',
    visionModel: chatCfg.model || '',
    apiKey: imgCfg.apiKey || chatCfg.apiKey || ''
  };
  return settings;
}

/**
 * 将旧版单对象 settings.aiConfig 无损迁移至 aiProfiles 数组与生图/会话双激活绑定
 */
function migrateLegacyAiConfig(rawSettings = {}) {
  const settings = rawSettings && typeof rawSettings === 'object' ? rawSettings : {};
  const existingProfiles = Array.isArray(settings.aiProfiles)
    ? settings.aiProfiles.map((p) => sanitizeProfile(p))
    : [];

  if (existingProfiles.length === 0 && settings.aiConfig && String(settings.aiConfig.apiKey || '').trim()) {
    const legacy = settings.aiConfig;
    const provider = normalizeProvider(legacy.provider);
    const endpoint = String(legacy.endpoint || '').trim();
    const apiKey = String(legacy.apiKey || '').trim();
    const imgModel = String(legacy.model || DEFAULT_MODELS[provider].image).trim();
    const chatModel = String(legacy.visionModel || '').trim();

    if (chatModel && chatModel !== imgModel) {
      const imgProf = sanitizeProfile({
        id: 'legacy_image_ai',
        name: `默认生图 AI (${imgModel})`,
        capability: 'image',
        provider,
        endpoint,
        model: imgModel,
        apiKey
      });
      const chatProf = sanitizeProfile({
        id: 'legacy_chat_ai',
        name: `默认会话/校验 AI (${chatModel})`,
        capability: 'chat',
        provider,
        endpoint,
        model: chatModel,
        apiKey
      });
      existingProfiles.push(imgProf, chatProf);
      settings.activeImageAiId = settings.activeImageAiId || imgProf.id;
      settings.activeChatAiId = settings.activeChatAiId || chatProf.id;
    } else {
      const bothProf = sanitizeProfile({
        id: 'legacy_default_ai',
        name: `默认 AI (${imgModel})`,
        capability: 'both',
        provider,
        endpoint,
        model: imgModel,
        apiKey
      });
      existingProfiles.push(bothProf);
      settings.activeImageAiId = settings.activeImageAiId || bothProf.id;
      settings.activeChatAiId = settings.activeChatAiId || bothProf.id;
    }
  }

  settings.aiProfiles = existingProfiles;
  const ids = new Set(existingProfiles.map((p) => p.id));
  if (!settings.activeImageAiId || !ids.has(settings.activeImageAiId)) {
    const preferredImg = existingProfiles.find((p) => p.capability === 'image' || p.capability === 'both');
    settings.activeImageAiId = preferredImg ? preferredImg.id : null;
  }
  if (!settings.activeChatAiId || !ids.has(settings.activeChatAiId)) {
    const preferredChat = existingProfiles.find((p) => p.capability === 'chat' || p.capability === 'both');
    settings.activeChatAiId = preferredChat ? preferredChat.id : null;
  }
  if (!settings.activeVideoAiId || !ids.has(settings.activeVideoAiId)) {
    const preferredVideo = existingProfiles.find((p) => p.capability === 'video');
    settings.activeVideoAiId = preferredVideo ? preferredVideo.id : null;
  }

  return syncLegacyAiConfigProjection(settings);
}

function profileSupportsRole(profile, role) {
  if (!profile) return false;
  if (role === 'video') {
    return profile.capability === 'video';
  }
  if (profile.capability === 'both') return true;
  return profile.capability === role;
}

/**
 * 解析当前工作流角色 ('image' | 'chat' | 'video') 实际生效的 AI 配置
 */
function resolveActiveAiConfig(rawSettings = {}, role = 'image') {
  const settings = rawSettings && typeof rawSettings === 'object' ? rawSettings : {};
  const profiles = Array.isArray(settings.aiProfiles) ? settings.aiProfiles : [];
  const activeId = role === 'chat'
    ? settings.activeChatAiId
    : (role === 'video' ? settings.activeVideoAiId : settings.activeImageAiId);

  let chosen = activeId ? profiles.find((p) => p.id === activeId && String(p.apiKey || '').trim()) : null;
  if (!chosen) {
    chosen = profiles.find((p) => profileSupportsRole(p, role) && String(p.apiKey || '').trim()) || null;
  }
  if (!chosen && role !== 'video') {
    chosen = profiles.find((p) => String(p.apiKey || '').trim()) || null;
  }

  if (chosen) {
    return {
      id: chosen.id,
      name: chosen.name,
      capability: chosen.capability,
      provider: chosen.provider,
      endpoint: chosen.endpoint || '',
      model: chosen.model || DEFAULT_MODELS[chosen.provider][role] || DEFAULT_MODELS[chosen.provider].both,
      apiKey: chosen.apiKey || ''
    };
  }

  if (role === 'video') {
    return {
      id: null,
      name: '未配置视频 AI',
      capability: 'video',
      provider: 'gemini',
      endpoint: '',
      model: DEFAULT_MODELS.gemini.video,
      apiKey: ''
    };
  }

  const legacy = settings.aiConfig || {};
  const provider = normalizeProvider(legacy.provider);
  const fallbackModel = role === 'chat'
    ? String(legacy.visionModel || DEFAULT_MODELS[provider].chat).trim()
    : String(legacy.model || DEFAULT_MODELS[provider].image).trim();
  return {
    id: null,
    name: '默认配置',
    capability: role,
    provider,
    endpoint: String(legacy.endpoint || '').trim(),
    model: fallbackModel,
    apiKey: String(legacy.apiKey || '').trim()
  };
}

function upsertAiProfile(rawSettings = {}, profileInput = {}) {
  const settings = migrateLegacyAiConfig(rawSettings);
  const existingIdx = profileInput.id
    ? settings.aiProfiles.findIndex((p) => p.id === profileInput.id)
    : -1;
  const clean = sanitizeProfile(
    { ...profileInput, updatedAt: Date.now() },
    existingIdx >= 0 ? settings.aiProfiles[existingIdx].id : null
  );

  if (existingIdx >= 0) {
    settings.aiProfiles[existingIdx] = clean;
  } else {
    settings.aiProfiles.push(clean);
  }

  if (!settings.activeImageAiId && profileSupportsRole(clean, 'image')) {
    settings.activeImageAiId = clean.id;
  }
  if (!settings.activeChatAiId && profileSupportsRole(clean, 'chat')) {
    settings.activeChatAiId = clean.id;
  }
  if (!settings.activeVideoAiId && clean.capability === 'video') {
    settings.activeVideoAiId = clean.id;
  }

  return {
    profile: clean,
    settings: syncLegacyAiConfigProjection(settings)
  };
}

function deleteAiProfile(rawSettings = {}, profileId) {
  const settings = migrateLegacyAiConfig(rawSettings);
  const prevLen = settings.aiProfiles.length;
  settings.aiProfiles = settings.aiProfiles.filter((p) => p.id !== profileId);
  const removed = settings.aiProfiles.length < prevLen;

  if (settings.activeImageAiId === profileId) {
    const fallback = settings.aiProfiles.find((p) => profileSupportsRole(p, 'image')) || settings.aiProfiles[0];
    settings.activeImageAiId = fallback ? fallback.id : null;
  }
  if (settings.activeChatAiId === profileId) {
    const fallback = settings.aiProfiles.find((p) => profileSupportsRole(p, 'chat')) || settings.aiProfiles[0];
    settings.activeChatAiId = fallback ? fallback.id : null;
  }
  if (settings.activeVideoAiId === profileId) {
    const fallback = settings.aiProfiles.find((p) => p.capability === 'video');
    settings.activeVideoAiId = fallback ? fallback.id : null;
  }

  return {
    removed,
    settings: syncLegacyAiConfigProjection(settings)
  };
}

function setActiveAiProfile(rawSettings = {}, { role, profileId } = {}) {
  const settings = migrateLegacyAiConfig(rawSettings);
  const validProfile = profileId ? settings.aiProfiles.find((p) => p.id === profileId) : null;
  if (profileId && !validProfile) {
    throw new Error(`找不到指定的 AI 配置: ${profileId}`);
  }
  if (role === 'chat') {
    settings.activeChatAiId = validProfile ? validProfile.id : null;
  } else if (role === 'video') {
    settings.activeVideoAiId = validProfile ? validProfile.id : null;
  } else {
    settings.activeImageAiId = validProfile ? validProfile.id : null;
  }
  return syncLegacyAiConfigProjection(settings);
}

async function testAiProfileConnection(rawProfile = {}, fetchImpl = globalThis.fetch) {
  const profile = sanitizeProfile(rawProfile);
  if (!profile.apiKey) {
    return { ok: false, status: 0, latencyMs: 0, message: '请先填写 API Key' };
  }
  if (typeof fetchImpl !== 'function') {
    return { ok: false, status: 0, latencyMs: 0, message: '当前环境不支持 fetch 请求' };
  }

  const startedAt = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);

  try {
    if (profile.provider === 'gemini') {
      const base = (profile.endpoint || 'https://generativelanguage.googleapis.com').replace(/\/+$/, '');
      const url = `${base}/v1beta/models/${encodeURIComponent(profile.model)}`;
      const res = await fetchImpl(url, {
        method: 'GET',
        headers: { 'x-goog-api-key': profile.apiKey },
        signal: controller.signal
      });
      const latencyMs = Date.now() - startedAt;
      if (res.ok) {
        return { ok: true, status: res.status, latencyMs, message: `连接成功 (${latencyMs}ms)` };
      }
      const errText = await res.text().catch(() => '');
      return {
        ok: false,
        status: res.status,
        latencyMs,
        message: `HTTP ${res.status}: ${errText.slice(0, 140) || '鉴权或模型名异常'}`
      };
    }

    if (profile.provider === 'volcengine') {
      const base = (profile.endpoint || 'https://ark.cn-beijing.volces.com/api/v3').replace(/\/+$/, '');
      const arkUrl = `${base}/contents/generations/tasks?page_num=1&page_size=1`;
      const res = await fetchImpl(arkUrl, {
        method: 'GET',
        headers: { Authorization: `Bearer ${profile.apiKey}` },
        signal: controller.signal
      });
      const latencyMs = Date.now() - startedAt;
      if (res.ok) {
        return { ok: true, status: res.status, latencyMs, message: `即梦/方舟接口连接成功 (${latencyMs}ms)` };
      }
      const errText = await res.text().catch(() => '');
      return {
        ok: false,
        status: res.status,
        latencyMs,
        message: `HTTP ${res.status}: ${errText.slice(0, 140) || '方舟鉴权或地址异常'}`
      };
    }

    const base = (profile.endpoint || 'https://api.openai.com/v1').replace(/\/+$/, '');
    const modelsUrl = base.endsWith('/chat/completions')
      ? base.replace(/\/chat\/completions$/, '/models')
      : `${base}/models`;

    const res = await fetchImpl(modelsUrl, {
      method: 'GET',
      headers: { Authorization: `Bearer ${profile.apiKey}` },
      signal: controller.signal
    });
    if (res.ok) {
      const latencyMs = Date.now() - startedAt;
      return { ok: true, status: res.status, latencyMs, message: `连接成功 (${latencyMs}ms)` };
    }

    // 部分中转站未开放 /models 但支持 /chat/completions
    if (profile.capability !== 'image' && profile.capability !== 'video') {
      const chatUrl = base.endsWith('/chat/completions') ? base : `${base}/chat/completions`;
      const pingRes = await fetchImpl(chatUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${profile.apiKey}`
        },
        body: JSON.stringify({
          model: profile.model,
          max_tokens: 4,
          messages: [{ role: 'user', content: 'ping' }]
        }),
        signal: controller.signal
      });
      const latencyMs = Date.now() - startedAt;
      if (pingRes.ok) {
        return { ok: true, status: pingRes.status, latencyMs, message: `对话接口连接成功 (${latencyMs}ms)` };
      }
      const errText = await pingRes.text().catch(() => '');
      return {
        ok: false,
        status: pingRes.status,
        latencyMs,
        message: `HTTP ${pingRes.status}: ${errText.slice(0, 140) || '鉴权或模型名异常'}`
      };
    }

    const latencyMs = Date.now() - startedAt;
    const errText = await res.text().catch(() => '');
    return {
      ok: false,
      status: res.status,
      latencyMs,
      message: `HTTP ${res.status}: ${errText.slice(0, 140) || '鉴权或地址异常'}`
    };
  } catch (err) {
    const latencyMs = Date.now() - startedAt;
    return {
      ok: false,
      status: 0,
      latencyMs,
      message: err?.name === 'AbortError' ? '连接超时 (12s)' : `请求失败: ${err?.message || err}`
    };
  } finally {
    clearTimeout(timer);
  }
}

module.exports = {
  CAPABILITIES,
  PROVIDERS,
  DEFAULT_MODELS,
  sanitizeProfile,
  migrateLegacyAiConfig,
  resolveActiveAiConfig,
  upsertAiProfile,
  deleteAiProfile,
  setActiveAiProfile,
  testAiProfileConnection
};
