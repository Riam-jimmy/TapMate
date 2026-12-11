const { JOINT_KEYS, normalizeRigData } = require('../shared/rig2d-engine');

const VISION_SKELETON_PROMPT = `Analyze the 2D character illustration (anime, chibi, Q-version, hand-drawn, or illustration) and output ONLY valid JSON (no markdown fences, no commentary) describing normalized [0.0, 1.0] coordinates for a 2D desktop pet rig.
IMPORTANT: The input image has a semi-transparent 10x10 coordinate ruler grid overlaid at steps 0.1, 0.2, ... 0.9 along X (left-to-right) and Y (top-to-bottom). Read the EXACT grid coordinate lines passing through each body landmark instead of guessing rough center values!
Note on left/right naming (screen-space):
- "leftEye" is viewer's LEFT side (smaller x); "rightEye" is viewer's RIGHT side (larger x).
- "leftArmShoulder/Elbow/Wrist" is the arm on the VIEWER'S LEFT side of the canvas (the desk mouse arm).
- "rightArmShoulder/Elbow/Wrist" is the arm on the VIEWER'S RIGHT side of the canvas (the desk keyboard arm).

Return JSON with this exact schema:
{
  "joints": {
    "headTop": {"x": 0.5, "y": 0.08},
    "headCenter": {"x": 0.5, "y": 0.30},
    "leftEye": {"x": 0.42, "y": 0.31},
    "rightEye": {"x": 0.58, "y": 0.31},
    "mouth": {"x": 0.5, "y": 0.41},
    "neck": {"x": 0.5, "y": 0.49},
    "chest": {"x": 0.5, "y": 0.65},
    "hip": {"x": 0.5, "y": 0.90},
    "leftArmShoulder": {"x": 0.33, "y": 0.56},
    "leftArmElbow": {"x": 0.23, "y": 0.72},
    "leftArmWrist": {"x": 0.24, "y": 0.85},
    "rightArmShoulder": {"x": 0.67, "y": 0.56},
    "rightArmElbow": {"x": 0.77, "y": 0.72},
    "rightArmWrist": {"x": 0.76, "y": 0.85}
  },
  "armsSeparated": true,
  "recommendedArmMode": "cutout",
  "armWidthRatio": 0.13,
  "eyeRadius": 0.036,
  "mouthRadius": 0.028,
  "palette": {
    "sleeveMain": "#38BDF8",
    "sleeveTrim": "#F8FAFC",
    "skin": "#FFE8DD",
    "outline": "#273152",
    "bowColor": "#F472B6"
  },
  "warnings": []
}

Guidance:
- Set "armsSeparated": false and "recommendedArmMode": "procedural" if the arms are crossed/hidden behind torso/cropped off in a bust portrait.
- Set "armWidthRatio" between 0.07 and 0.20 based on sleeve thickness relative to image width.
- Every x and y must be a float between 0.01 and 0.99.`;

function parseBase64Image(dataUrl) {
  const match = /^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=\s]+)$/i.exec(String(dataUrl || '').trim());
  if (!match) {
    throw new Error('图像格式无效，请提供 PNG/JPG/WebP 图片');
  }
  return {
    mimeType: match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase(),
    data: match[2].replace(/\s+/g, '')
  };
}

function stripCodeFences(rawText) {
  let text = String(rawText || '').trim();
  const fenceMatch = /```(?:json)?\s*([\s\S]*?)```/i.exec(text);
  if (fenceMatch) {
    text = fenceMatch[1].trim();
  }
  const firstBrace = text.indexOf('{');
  const lastBrace = text.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    text = text.slice(firstBrace, lastBrace + 1);
  }
  return text;
}

const JOINT_ALIASES = {
  head_top: 'headTop',
  head_center: 'headCenter',
  left_eye: 'leftEye',
  right_eye: 'rightEye',
  left_shoulder: 'leftArmShoulder',
  left_elbow: 'leftArmElbow',
  left_wrist: 'leftArmWrist',
  right_shoulder: 'rightArmShoulder',
  right_elbow: 'rightArmElbow',
  right_wrist: 'rightArmWrist'
};

/**
 * 容错解析多模态视觉模型返回的 JSON，补全缺失关节点并规范化所有坐标与配色
 */
function parseVisionRigResponse(rawText) {
  const cleaned = stripCodeFences(rawText);
  if (!cleaned) {
    throw new Error('视觉模型未返回有效骨骼 JSON');
  }

  let parsed;
  try {
    parsed = JSON.parse(cleaned);
  } catch (err) {
    throw new Error(`骨骼 JSON 解析失败: ${err.message}`);
  }

  const rawJoints = parsed.joints && typeof parsed.joints === 'object' ? { ...parsed.joints } : {};
  for (const [alias, canonical] of Object.entries(JOINT_ALIASES)) {
    if (!rawJoints[canonical] && rawJoints[alias]) {
      rawJoints[canonical] = rawJoints[alias];
    }
    if (!rawJoints[canonical] && parsed[canonical]) {
      rawJoints[canonical] = parsed[canonical];
    }
    if (!rawJoints[canonical] && parsed[alias]) {
      rawJoints[canonical] = parsed[alias];
    }
  }
  for (const key of JOINT_KEYS) {
    if (!rawJoints[key] && parsed[key]) {
      rawJoints[key] = parsed[key];
    }
  }

  // 若视觉模型漏掉部分关节点，基于已识别关节点进行几何插值兜底
  const hasPt = (k) => rawJoints[k] && Number.isFinite(Number(rawJoints[k].x)) && Number.isFinite(Number(rawJoints[k].y));
  if (!hasPt('headCenter') && hasPt('leftEye') && hasPt('rightEye')) {
    rawJoints.headCenter = {
      x: (Number(rawJoints.leftEye.x) + Number(rawJoints.rightEye.x)) / 2,
      y: (Number(rawJoints.leftEye.y) + Number(rawJoints.rightEye.y)) / 2
    };
  }
  if (!hasPt('chest') && hasPt('neck') && hasPt('hip')) {
    rawJoints.chest = {
      x: (Number(rawJoints.neck.x) + Number(rawJoints.hip.x)) / 2,
      y: (Number(rawJoints.neck.y) + Number(rawJoints.hip.y)) / 2
    };
  }
  if (!hasPt('leftArmElbow') && hasPt('leftArmShoulder') && hasPt('leftArmWrist')) {
    rawJoints.leftArmElbow = {
      x: (Number(rawJoints.leftArmShoulder.x) + Number(rawJoints.leftArmWrist.x)) / 2 - 0.04,
      y: (Number(rawJoints.leftArmShoulder.y) + Number(rawJoints.leftArmWrist.y)) / 2
    };
  }
  if (!hasPt('rightArmElbow') && hasPt('rightArmShoulder') && hasPt('rightArmWrist')) {
    rawJoints.rightArmElbow = {
      x: (Number(rawJoints.rightArmShoulder.x) + Number(rawJoints.rightArmWrist.x)) / 2 + 0.04,
      y: (Number(rawJoints.rightArmShoulder.y) + Number(rawJoints.rightArmWrist.y)) / 2
    };
  }

  const armMode =
    parsed.recommendedArmMode === 'procedural' || parsed.armsSeparated === false
      ? 'procedural'
      : 'cutout';

  const rigData = normalizeRigData({
    armMode,
    armWidthRatio: parsed.armWidthRatio,
    eyeRadius: parsed.eyeRadius,
    mouthRadius: parsed.mouthRadius,
    joints: rawJoints,
    palette: parsed.palette,
    warnings: parsed.warnings
  });

  return {
    rigData,
    armsSeparated: parsed.armsSeparated !== false,
    recommendedArmMode: armMode,
    warnings: rigData.warnings
  };
}

function resolveVisionModel(provider, aiConfig = {}) {
  const explicit = String(aiConfig.visionModel || '').trim();
  if (explicit) return explicit;
  const imgModel = String(aiConfig.model || '').trim();
  // 若用户填写了通用多模态 chat 模型而非纯 image-gen 模型，直接沿用；否则采用各平台默认高速视觉理解模型
  if (imgModel && !/image|dall-e|imagen/i.test(imgModel)) {
    return imgModel;
  }
  return provider === 'openai' ? 'gpt-4o-mini' : 'gemini-2.5-flash';
}

async function detectWithGemini({ apiKey, endpoint, model, img }) {
  const base = (endpoint || 'https://generativelanguage.googleapis.com').replace(/\/+$/, '');
  const url = `${base}/v1beta/models/${encodeURIComponent(model)}:generateContent`;

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey
    },
    body: JSON.stringify({
      contents: [
        {
          parts: [
            { text: VISION_SKELETON_PROMPT },
            { inlineData: { mimeType: img.mimeType, data: img.data } }
          ]
        }
      ],
      generationConfig: {
        temperature: 0.1,
        responseMimeType: 'application/json'
      }
    })
  });

  const raw = await res.text();
  if (!res.ok) {
    throw new Error(`Gemini 视觉识骨请求失败 (${res.status}): ${raw.slice(0, 260)}`);
  }

  const json = JSON.parse(raw);
  const parts = json?.candidates?.[0]?.content?.parts || [];
  const textPart = parts.map((p) => p.text || '').join('\n').trim();
  if (!textPart) {
    throw new Error('Gemini 视觉接口未返回骨骼识别文本');
  }
  return textPart;
}

async function detectWithOpenAI({ apiKey, endpoint, model, img }) {
  const base = (endpoint || 'https://api.openai.com/v1').replace(/\/+$/, '');
  const url = base.endsWith('/chat/completions') ? base : `${base}/chat/completions`;
  const imageUrl = `data:${img.mimeType};base64,${img.data}`;

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model,
      temperature: 0.1,
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: VISION_SKELETON_PROMPT },
            { type: 'image_url', image_url: { url: imageUrl } }
          ]
        }
      ]
    })
  });

  const raw = await res.text();
  if (!res.ok) {
    throw new Error(`OpenAI 兼容视觉识骨失败 (${res.status}): ${raw.slice(0, 260)}`);
  }

  const json = JSON.parse(raw);
  const content = json?.choices?.[0]?.message?.content;
  const textPart = Array.isArray(content)
    ? content.map((c) => c.text || '').join('\n').trim()
    : String(content || '').trim();
  if (!textPart) {
    throw new Error('视觉接口未返回骨骼识别内容');
  }
  return textPart;
}

/**
 * 调用多模态视觉 API 识别单图 14 关节点骨架与服装配色
 */
async function detectSkeletonWithVision({ imageDataUrl, aiConfig = {} } = {}) {
  const apiKey = String(aiConfig.apiKey || '').trim();
  if (!apiKey) {
    throw new Error('尚未配置 AI API Key');
  }
  const provider = aiConfig.provider === 'openai' ? 'openai' : 'gemini';
  const model = resolveVisionModel(provider, aiConfig);
  const img = parseBase64Image(imageDataUrl);

  const rawText = provider === 'openai'
    ? await detectWithOpenAI({ apiKey, endpoint: aiConfig.endpoint || '', model, img })
    : await detectWithGemini({ apiKey, endpoint: aiConfig.endpoint || '', model, img });

  const parsed = parseVisionRigResponse(rawText);
  return {
    ...parsed,
    provider,
    model
  };
}

module.exports = {
  VISION_SKELETON_PROMPT,
  parseVisionRigResponse,
  resolveVisionModel,
  detectSkeletonWithVision
};
