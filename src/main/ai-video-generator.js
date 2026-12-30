const DEFAULT_VIDEO_PROMPTS = {
  baseImage:
    'Generate ONE clean square 1:1 desktop pet sprite of the EXACT character from Reference Image 1 sitting behind a cute rounded light-pastel curved desk (waist-up, facing forward toward the viewer). Must include: (1) smooth rounded pastel desk in the lower foreground, (2) a tiny white mouse on a small pad on the viewer\'s LEFT side of the desk, (3) a tiny compact mechanical keyboard on the viewer\'s RIGHT side of the desk, (4) character\'s RIGHT hand (viewer\'s LEFT) resting naturally ON TOP of the mouse, and character\'s LEFT hand (viewer\'s RIGHT) resting right beside/above the keyboard. Surround all outer edges AND at least 6% margin below the desk with a SOLID flat pure neon green chroma background (#00FF00). Preserve Reference Image 1 exact art style, face, hair, glasses, and outfit with NO text, NO watermark, NO white sticker cutout halo.',
  baseReview:
    'Check whether Image 1 is a valid green-screen Bongo-Cat desktop pet first frame:\n' +
    '1. Pure solid flat bright neon green background (#00FF00) around all sides and below the desk (not white/room/photo background).\n' +
    '2. Single clear forward-facing character sitting behind a clean curved desk.\n' +
    '3. Desk has a mini mouse on viewer\'s LEFT side and a mini keyboard on viewer\'s RIGHT side.\n' +
    '4. Hands physically rest ON or right over the mouse and keyboard (reject if hands float in front of chest or peripherals are missing).\n' +
    'Score below 72 (usable=false) if ANY of the 4 criteria fails.',
  idle:
    'Fixed static camera lock. Keep the desk, white mouse on viewer\'s left, mini keyboard on viewer\'s right, character framing, and pure solid #00FF00 neon green background 100% still and unmoving. Animate ONLY a gentle cozy idle breathing motion: subtle hair sway, cute natural eye blink, soft chest rise and fall, while right hand rests calmly on the mouse and left hand rests calmly on/near the keyboard. Smooth seamless loop, zero camera pan or zoom.',
  typing:
    'Fixed static camera lock. Keep the desk, white mouse on viewer\'s left, mini keyboard on viewer\'s right, character body position, and pure solid #00FF00 neon green background 100% locked. Animate the character\'s LEFT hand (on the viewer\'s RIGHT side) actively tapping the keyboard keys rhythmically up and down with lively fingers, while the character\'s RIGHT hand (on the viewer\'s LEFT side) remains gently resting on the mouse. Focused happy typing expression, zero camera movement.',
  clicking:
    'Fixed static camera lock. Keep the desk, white mouse on viewer\'s left, mini keyboard on viewer\'s right, character body position, and pure solid #00FF00 neon green background 100% locked. Animate the character\'s RIGHT hand (on the viewer\'s LEFT side) rhythmically pressing and clicking DOWN on the mouse left button while subtly sliding the wrist slightly on the mousepad; the character\'s LEFT hand (on the viewer\'s RIGHT side) stays relaxed and still near the keyboard. Zero camera movement.'
};

function parseBase64Image(dataUrl) {
  const match = /^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=\s]+)$/i.exec(String(dataUrl || '').trim());
  if (!match) {
    throw new Error('首帧图片格式无效，请提供 PNG/JPG/WebP 图片');
  }
  return {
    mimeType: match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase(),
    data: match[2].replace(/\s+/g, '')
  };
}

function sleep(ms) {
  if (!ms || ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function downloadVideoAsDataUrl(videoUrl, headers = {}, fetchImpl = globalThis.fetch) {
  const res = await fetchImpl(videoUrl, { method: 'GET', headers });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`视频下载失败 (${res.status}): ${errText.slice(0, 160)}`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  if (!buf || buf.length < 8) {
    throw new Error('下载的视频数据为空');
  }
  const rawCt = res.headers?.get ? String(res.headers.get('content-type') || '').toLowerCase() : '';
  const mimeType = rawCt.startsWith('video/') ? rawCt.split(';')[0] : 'video/mp4';
  return `data:${mimeType};base64,${buf.toString('base64')}`;
}

/**
 * 1. Google Veo 原生异步图生视频适配器
 */
async function generateVideoWithGoogleVeo({
  apiKey,
  endpoint = '',
  model = '',
  firstFrame,
  prompt,
  fetchImpl = globalThis.fetch,
  pollIntervalMs = 3500,
  maxWaitMs = 240000,
  onProgress = null
}) {
  const safeModel = String(model || 'veo-2.0-generate-001').trim();
  const base = String(endpoint || 'https://generativelanguage.googleapis.com').replace(/\/+$/, '');
  const startUrl = `${base}/v1beta/models/${encodeURIComponent(safeModel)}:predictLongRunning`;

  const makeBody = (withRatio) => ({
    instances: [
      {
        prompt,
        image: {
          bytesBase64Encoded: firstFrame.data,
          mimeType: firstFrame.mimeType
        }
      }
    ],
    ...(withRatio ? { parameters: { aspectRatio: '1:1', sampleCount: 1 } } : {})
  });

  let startRes = await fetchImpl(startUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey
    },
    body: JSON.stringify(makeBody(true))
  });

  if (startRes.status === 400) {
    startRes = await fetchImpl(startUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey
      },
      body: JSON.stringify(makeBody(false))
    });
  }

  const startText = await startRes.text();
  if (!startRes.ok) {
    throw new Error(`Google Veo 提交任务失败 (${startRes.status}): ${startText.slice(0, 180)}`);
  }

  let op;
  try {
    op = JSON.parse(startText);
  } catch {
    throw new Error('Google Veo 返回了无效 JSON');
  }

  const opName = op.name;
  if (!opName && !op.done) {
    throw new Error('Google Veo 未返回任务 operation name');
  }

  const deadline = Date.now() + maxWaitMs;
  while (!op.done) {
    if (Date.now() > deadline) {
      throw new Error('Google Veo 视频生成超时，请稍后重试或检查模型状态');
    }
    if (typeof onProgress === 'function') {
      onProgress({ phase: 'polling', provider: 'gemini', message: '⏳ Google Veo 正在渲染动作视频...' });
    }
    await sleep(pollIntervalMs);
    const pollUrl = `${base}/v1beta/${String(opName).replace(/^\/+/, '')}`;
    const pollRes = await fetchImpl(pollUrl, {
      method: 'GET',
      headers: { 'x-goog-api-key': apiKey }
    });
    const pollText = await pollRes.text();
    if (!pollRes.ok) {
      throw new Error(`Google Veo 轮询失败 (${pollRes.status}): ${pollText.slice(0, 180)}`);
    }
    op = JSON.parse(pollText);
  }

  if (op.error) {
    throw new Error(`Google Veo 生成失败: ${op.error.message || JSON.stringify(op.error)}`);
  }

  const sample =
    op.response?.generateVideoResponse?.generatedSamples?.[0]?.video
    || op.response?.generatedSamples?.[0]?.video
    || op.response?.videos?.[0]
    || null;

  if (sample?.bytesBase64Encoded) {
    const mime = sample.mimeType || 'video/mp4';
    return `data:${mime};base64,${sample.bytesBase64Encoded}`;
  }
  const videoUri = sample?.uri || sample?.url;
  if (!videoUri) {
    throw new Error('Google Veo 任务完成但未返回视频地址或数据');
  }
  return downloadVideoAsDataUrl(videoUri, { 'x-goog-api-key': apiKey }, fetchImpl);
}

/**
 * 2. 火山方舟 / 即梦 Seedance 图生视频适配器
 */
async function generateVideoWithVolcengineArk({
  apiKey,
  endpoint = '',
  model = '',
  firstFrame,
  prompt,
  fetchImpl = globalThis.fetch,
  pollIntervalMs = 3000,
  maxWaitMs = 240000,
  onProgress = null
}) {
  const safeModel = String(model || 'doubao-seedance-1-0-pro-250528').trim();
  const base = String(endpoint || 'https://ark.cn-beijing.volces.com/api/v3').replace(/\/+$/, '');
  const tasksUrl = `${base}/contents/generations/tasks`;
  const frameUrl = `data:${firstFrame.mimeType};base64,${firstFrame.data}`;

  const submit = async (withRole) => fetchImpl(tasksUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model: safeModel,
      content: [
        { type: 'text', text: prompt },
        {
          type: 'image_url',
          image_url: { url: frameUrl },
          ...(withRole ? { role: 'first_frame' } : {})
        }
      ]
    })
  });

  let startRes = await submit(true);
  if (startRes.status === 400) {
    startRes = await submit(false);
  }

  const startText = await startRes.text();
  if (!startRes.ok) {
    throw new Error(`即梦/方舟提交视频任务失败 (${startRes.status}): ${startText.slice(0, 180)}`);
  }

  const startJson = JSON.parse(startText);
  const taskId = startJson.id || startJson.task_id || startJson.data?.id;
  if (!taskId) {
    throw new Error('即梦/方舟未返回任务 ID');
  }

  const deadline = Date.now() + maxWaitMs;
  let taskState = startJson;
  while (true) {
    const status = String(taskState.status || taskState.data?.status || '').toLowerCase();
    if (status === 'succeeded' || status === 'completed') {
      break;
    }
    if (status === 'failed' || status === 'cancelled' || status === 'expired') {
      const errMsg = taskState.error?.message || taskState.message || status;
      throw new Error(`即梦/方舟视频生成失败: ${errMsg}`);
    }
    if (Date.now() > deadline) {
      throw new Error('即梦/方舟视频生成超时');
    }
    if (typeof onProgress === 'function') {
      onProgress({ phase: 'polling', provider: 'volcengine', message: '⏳ 即梦 Seedance 正在生成动作视频...' });
    }
    await sleep(pollIntervalMs);

    const pollRes = await fetchImpl(`${tasksUrl}/${encodeURIComponent(taskId)}`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${apiKey}` }
    });
    const pollText = await pollRes.text();
    if (!pollRes.ok) {
      throw new Error(`即梦/方舟轮询失败 (${pollRes.status}): ${pollText.slice(0, 180)}`);
    }
    taskState = JSON.parse(pollText);
  }

  const videoUrl =
    taskState.content?.video_url
    || taskState.content?.file_url
    || taskState.data?.video_url
    || taskState.video_url;
  if (!videoUrl) {
    throw new Error('即梦/方舟任务完成但未返回 video_url');
  }
  return downloadVideoAsDataUrl(videoUrl, {}, fetchImpl);
}

/**
 * 3. OpenAI 兼容 / 通用中转站视频接口适配器
 */
async function generateVideoWithOpenAICompat({
  apiKey,
  endpoint = '',
  model = '',
  firstFrame,
  prompt,
  fetchImpl = globalThis.fetch,
  pollIntervalMs = 3000,
  maxWaitMs = 240000,
  onProgress = null
}) {
  const safeModel = String(model || 'sora-2').trim();
  const base = String(endpoint || 'https://api.openai.com/v1').replace(/\/+$/, '');
  const frameUrl = `data:${firstFrame.mimeType};base64,${firstFrame.data}`;

  let usedPath = `${base}/videos`;
  let startRes = await fetchImpl(usedPath, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model: safeModel,
      prompt,
      image: frameUrl,
      input_reference: frameUrl
    })
  });

  if (startRes.status === 404 || startRes.status === 405) {
    usedPath = `${base}/video/generations`;
    startRes = await fetchImpl(usedPath, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model: safeModel,
        prompt,
        image_url: frameUrl
      })
    });
  }

  const startText = await startRes.text();
  if (!startRes.ok) {
    throw new Error(`OpenAI 兼容视频生成失败 (${startRes.status}): ${startText.slice(0, 180)}`);
  }

  let data = JSON.parse(startText);
  const extractDirect = (obj) => {
    const b64 = obj?.data?.[0]?.b64_json || obj?.b64_json;
    if (b64) return `data:video/mp4;base64,${b64}`;
    return (
      obj?.url
      || obj?.video_url
      || obj?.data?.[0]?.url
      || obj?.data?.[0]?.video_url
      || obj?.output?.[0]?.url
      || null
    );
  };

  const direct = extractDirect(data);
  if (direct) {
    return direct.startsWith('data:') ? direct : downloadVideoAsDataUrl(direct, { Authorization: `Bearer ${apiKey}` }, fetchImpl);
  }

  const taskId = data.id || data.task_id || data.data?.id;
  if (!taskId) {
    throw new Error('视频接口未返回视频 URL 或异步任务 ID');
  }

  const deadline = Date.now() + maxWaitMs;
  const pollBase = `${usedPath}/${encodeURIComponent(taskId)}`;
  while (true) {
    const status = String(data.status || data.state || '').toLowerCase();
    if (status === 'completed' || status === 'succeeded') {
      break;
    }
    if (status === 'failed' || status === 'error' || status === 'cancelled') {
      throw new Error(`视频任务失败: ${data.error?.message || data.message || status}`);
    }
    if (Date.now() > deadline) {
      throw new Error('视频生成轮询超时');
    }
    if (typeof onProgress === 'function') {
      onProgress({ phase: 'polling', provider: 'openai', message: '⏳ 正在轮询视频生成任务...' });
    }
    await sleep(pollIntervalMs);

    const pollRes = await fetchImpl(pollBase, {
      method: 'GET',
      headers: { Authorization: `Bearer ${apiKey}` }
    });
    const pollText = await pollRes.text();
    if (!pollRes.ok) {
      throw new Error(`视频任务轮询失败 (${pollRes.status}): ${pollText.slice(0, 180)}`);
    }
    data = JSON.parse(pollText);
  }

  const finalUrl = extractDirect(data);
  if (finalUrl) {
    return finalUrl.startsWith('data:') ? finalUrl : downloadVideoAsDataUrl(finalUrl, { Authorization: `Bearer ${apiKey}` }, fetchImpl);
  }
  return downloadVideoAsDataUrl(`${pollBase}/content`, { Authorization: `Bearer ${apiKey}` }, fetchImpl);
}

/**
 * 统一入口：根据激活的视频 AI 协议与锁定首帧生成单个动作视频段
 */
async function generateActionVideoClip({
  clipKey = 'idle',
  firstFrameDataUrl,
  customPrompt = '',
  videoAiConfig = {},
  fetchImpl = globalThis.fetch,
  pollIntervalMs = 3000,
  maxWaitMs = 240000,
  onProgress = null
}) {
  const apiKey = String(videoAiConfig?.apiKey || '').trim();
  if (!apiKey) {
    throw new Error('请先在「多 AI 配置中心」填写并指派「🎬 视频 AI」');
  }
  const firstFrame = parseBase64Image(firstFrameDataUrl);
  const defaultPrompt = DEFAULT_VIDEO_PROMPTS[clipKey] || DEFAULT_VIDEO_PROMPTS.idle;
  const prompt = (customPrompt && String(customPrompt).trim()) ? String(customPrompt).trim() : defaultPrompt;

  const provider = videoAiConfig.provider === 'volcengine'
    ? 'volcengine'
    : (videoAiConfig.provider === 'openai' ? 'openai' : 'gemini');

  if (typeof onProgress === 'function') {
    onProgress({
      phase: 'submitting',
      clipKey,
      provider,
      message: `🎬 正在提交「${clipKey}」动作视频生成任务...`
    });
  }

  const args = {
    apiKey,
    endpoint: videoAiConfig.endpoint || '',
    model: videoAiConfig.model || '',
    firstFrame,
    prompt,
    fetchImpl,
    pollIntervalMs,
    maxWaitMs,
    onProgress: (info) => {
      if (typeof onProgress === 'function') {
        onProgress({ ...info, clipKey });
      }
    }
  };

  let videoDataUrl;
  if (provider === 'volcengine') {
    videoDataUrl = await generateVideoWithVolcengineArk(args);
  } else if (provider === 'openai') {
    videoDataUrl = await generateVideoWithOpenAICompat(args);
  } else {
    videoDataUrl = await generateVideoWithGoogleVeo(args);
  }

  return { clipKey, videoDataUrl };
}

module.exports = {
  DEFAULT_VIDEO_PROMPTS,
  generateVideoWithGoogleVeo,
  generateVideoWithVolcengineArk,
  generateVideoWithOpenAICompat,
  generateActionVideoClip
};
