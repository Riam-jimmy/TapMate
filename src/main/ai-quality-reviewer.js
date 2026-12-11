const PASS_SCORE_THRESHOLD = 78;

function parseBase64Image(dataUrl) {
  const match = /^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=\s]+)$/i.exec(String(dataUrl || '').trim());
  if (!match) {
    throw new Error('参考图格式无效，请提供 PNG/JPG/WebP 图片');
  }
  return {
    mimeType: match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase(),
    data: match[2].replace(/\s+/g, '')
  };
}

function stripJsonFence(rawText) {
  let text = String(rawText || '').trim();
  const fenceMatch = /```(?:json)?\s*([\s\S]*?)```/i.exec(text);
  if (fenceMatch) {
    text = fenceMatch[1].trim();
  }
  const first = text.indexOf('{');
  const last = text.lastIndexOf('}');
  if (first >= 0 && last > first) {
    text = text.slice(first, last + 1);
  }
  return text;
}

function clampScore(val, fallback = 60) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(100, Math.round(n)));
}

function parseReferenceValidationResponse(rawText) {
  const cleaned = stripJsonFence(rawText);
  if (!cleaned) {
    throw new Error('会话 AI 未返回图片体检 JSON');
  }
  let parsed;
  try {
    parsed = JSON.parse(cleaned);
  } catch (err) {
    throw new Error(`图片体检 JSON 解析失败: ${err.message}`);
  }

  const score = clampScore(parsed.score, parsed.usable === false ? 30 : 85);
  const usable = parsed.usable !== false && score >= 40;
  return {
    usable,
    score,
    issues: Array.isArray(parsed.issues) ? parsed.issues.slice(0, 5).map((s) => String(s)) : [],
    suggestions: Array.isArray(parsed.suggestions) ? parsed.suggestions.slice(0, 5).map((s) => String(s)) : [],
    characterSummary: String(parsed.characterSummary || '').trim().slice(0, 260),
    recommendedMode: parsed.recommendedMode === 'rig' ? 'rig' : 'auto',
    armsSeparated: parsed.armsSeparated !== false
  };
}

function parseAssetReviewResponse(rawText) {
  const cleaned = stripJsonFence(rawText);
  if (!cleaned) {
    throw new Error('会话 AI 未返回素材审片 JSON');
  }
  let parsed;
  try {
    parsed = JSON.parse(cleaned);
  } catch (err) {
    throw new Error(`审片 JSON 解析失败: ${err.message}`);
  }

  const score = clampScore(parsed.score, parsed.passed ? 85 : 50);
  const passed = parsed.passed !== false && score >= PASS_SCORE_THRESHOLD;
  return {
    passed,
    score,
    defects: Array.isArray(parsed.defects) ? parsed.defects.slice(0, 5).map((s) => String(s)) : [],
    fixPrompt: String(parsed.fixPrompt || '').trim().slice(0, 320)
  };
}

async function callChatVision({ chatAiConfig, prompt, images = [], fetchImpl = globalThis.fetch }) {
  const apiKey = String(chatAiConfig?.apiKey || '').trim();
  if (!apiKey) {
    throw new Error('尚未配置会话/校验 AI 的 API Key');
  }
  const provider = chatAiConfig.provider === 'openai' ? 'openai' : 'gemini';
  const model = String(chatAiConfig.model || (provider === 'openai' ? 'gpt-4o-mini' : 'gemini-2.5-flash')).trim();
  const parsedImages = images.map(parseBase64Image);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 45000);

  try {
    if (provider === 'gemini') {
      const base = (chatAiConfig.endpoint || 'https://generativelanguage.googleapis.com').replace(/\/+$/, '');
      const url = `${base}/v1beta/models/${encodeURIComponent(model)}:generateContent`;
      const parts = [{ text: prompt }, ...parsedImages.map((img) => ({ inlineData: { mimeType: img.mimeType, data: img.data } }))];

      const res = await fetchImpl(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey
        },
        body: JSON.stringify({
          contents: [{ parts }],
          generationConfig: {
            temperature: 0.15,
            responseMimeType: 'application/json'
          }
        }),
        signal: controller.signal
      });
      const raw = await res.text();
      if (!res.ok) {
        throw new Error(`会话 AI 请求失败 (${res.status}): ${raw.slice(0, 200)}`);
      }
      const json = JSON.parse(raw);
      return (json?.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('\n').trim();
    }

    const base = (chatAiConfig.endpoint || 'https://api.openai.com/v1').replace(/\/+$/, '');
    const url = base.endsWith('/chat/completions') ? base : `${base}/chat/completions`;
    const content = [
      { type: 'text', text: prompt },
      ...parsedImages.map((img) => ({
        type: 'image_url',
        image_url: { url: `data:${img.mimeType};base64,${img.data}` }
      }))
    ];

    const res = await fetchImpl(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model,
        temperature: 0.15,
        messages: [{ role: 'user', content }]
      }),
      signal: controller.signal
    });
    const raw = await res.text();
    if (!res.ok) {
      throw new Error(`会话 AI 请求失败 (${res.status}): ${raw.slice(0, 200)}`);
    }
    const json = JSON.parse(raw);
    const msgContent = json?.choices?.[0]?.message?.content;
    return Array.isArray(msgContent)
      ? msgContent.map((c) => c.text || '').join('\n').trim()
      : String(msgContent || '').trim();
  } finally {
    clearTimeout(timer);
  }
}

const VALIDATE_REF_PROMPT = `Evaluate whether this uploaded image is suitable as a source character for a 2D desktop pet.
Output ONLY valid JSON (no markdown fences):
{
  "usable": true,
  "score": 90,
  "issues": [],
  "suggestions": [],
  "characterSummary": "blue hair anime girl in navy hoodie with yellow star hairpin",
  "recommendedMode": "auto",
  "armsSeparated": true
}
Criteria:
- usable=false and score < 40 if there is NO character/mascot, multiple crowded unrelated people, severe blur, watermark covering the face, or unusable extreme close-up/back-only view.
- characterSummary must concisely describe hair, eye color, outfit colors/accessories in English for consistent image generation.
- issues & suggestions must be concise Simplified Chinese strings.`;

/**
 * 会话 AI 语义审图校验上传原图是否可用，并提炼外观特征摘要供生图锁定风格
 */
async function validateReferenceImageWithVision({ imageDataUrl, chatAiConfig, fetchImpl = globalThis.fetch } = {}) {
  const rawText = await callChatVision({
    chatAiConfig,
    prompt: VALIDATE_REF_PROMPT,
    images: [imageDataUrl],
    fetchImpl
  });
  return parseReferenceValidationResponse(rawText);
}

const SLOT_REVIEW_CRITERIA = {
  neutralArmless: 'Waist-up front-facing chibi character torso & head ONLY, NO foreground arms extending down onto a desk, solid flat #00FF00 green background, preserves hair/eyes/clothes from Image 1.',
  armMouseIdle: 'ONLY ONE isolated left-screen arm holding a mouse on solid #00FF00 background; NO face, NO head, NO torso; sleeve matches Image 1.',
  armTypeHover: 'ONLY ONE isolated right-screen resting arm extending down-left on solid #00FF00 background; NO face/torso, NO mouse; sleeve matches Image 1.',
  armTypeTap: 'ONLY ONE isolated right-screen keyboard-tapping arm (chibi fingers, NO mouse, NO torso/face) on solid #00FF00 background; sleeve matches Image 1.',
  blink: 'Same chibi character & outfit as Image 1 with happy closed/blinking eyes, solid #00FF00 background, no desk arms.',
  yawn: 'Same chibi character & outfit as Image 1 with cute sleepy yawn / happy open mouth, solid #00FF00 background, no desk arms.',
  daze: 'Same chibi character & outfit as Image 1 with cute dizzy/dazed expression (swirl/blank eyes), solid #00FF00 background, no desk arms.',
  stretch: 'Same chibi character raising both arms overhead stretching happily on solid #00FF00 background.',
  lifted: 'Same chibi character full-body hanging/lifted by collar dangling feet on solid #00FF00 background.',
  wallPeek: 'Same chibi character peeking from the right vertical border holding the edge on solid #00FF00 background.'
};

/**
 * 会话 AI 双图对比审片（Image 1 = 原参考图，Image 2 = 生图 AI 新产出的素材）
 */
async function reviewGeneratedAssetWithVision({
  slotKey,
  slotLabel = slotKey,
  referenceImageDataUrl,
  generatedImageDataUrl,
  chatAiConfig,
  fetchImpl = globalThis.fetch
} = {}) {
  const criteria = SLOT_REVIEW_CRITERIA[slotKey] || 'Matches character from Image 1 cleanly on solid #00FF00 green background.';
  const prompt = `You are a strict QA art director inspecting a generated desktop pet sprite.
Image 1 is the original character reference. Image 2 is the newly generated asset for slot "${slotKey}" (${slotLabel}).
Slot requirement: ${criteria}

Check:
1. Consistency with Image 1's hair, outfit colors, sleeve style, skin tone, and art style.
2. Correct pose & isolated framing (e.g., armless body has no extra desk arms; isolated arm has no floating head/torso; background is clean solid neon green #00FF00 without text/desk/extra limbs).
3. No obvious AI deformities or cropping.

Output ONLY valid JSON:
{
  "passed": true,
  "score": 88,
  "defects": [],
  "fixPrompt": ""
}
If score < 78, set passed=false, list concise Chinese defects, and write a specific English "fixPrompt" instruction to correct Image 2 on retry.`;

  const rawText = await callChatVision({
    chatAiConfig,
    prompt,
    images: [referenceImageDataUrl, generatedImageDataUrl],
    fetchImpl
  });
  return parseAssetReviewResponse(rawText);
}

module.exports = {
  PASS_SCORE_THRESHOLD,
  parseReferenceValidationResponse,
  parseAssetReviewResponse,
  validateReferenceImageWithVision,
  reviewGeneratedAssetWithVision
};
