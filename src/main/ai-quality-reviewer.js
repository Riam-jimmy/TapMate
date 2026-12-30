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

function parseSpriteSheetReviewResponse(rawText) {
  return parseAssetReviewResponse(rawText);
}

const SPRITE_SHEET_REVIEW_PROMPTS = {
  core:
    'Inspect this 2x2 Bongo-Cat-style desktop pet sprite sheet (Image 2) against the character reference (Image 1).\n' +
    'Note perspective: viewer\'s LEFT = character\'s RIGHT hand (mouse); viewer\'s RIGHT = character\'s LEFT hand (keyboard).\n' +
    'Expected 4 quadrants:\n' +
    '- Top-Left: Idle behind desk, RIGHT hand (viewer\'s LEFT) resting ON the mouse, LEFT hand (viewer\'s RIGHT) resting near keyboard.\n' +
    '- Top-Right: Clicking mouse — RIGHT hand (viewer\'s LEFT) visibly pressing DOWN directly ON the mouse, LEFT hand idle.\n' +
    '- Bottom-Left: Tapping keyboard — LEFT hand (viewer\'s RIGHT) visibly lifting/tapping DOWN directly ON the keyboard keys, RIGHT hand resting on mouse.\n' +
    '- Bottom-Right: Simultaneous combo — RIGHT hand clicking mouse AND LEFT hand tapping keyboard at the same time.\n' +
    'STRICT PASS/FAIL RULES (reject if ANY fails):\n' +
    '1. Hand-to-Mouse & Hand-to-Keyboard Contact (CRITICAL): Every quadrant MUST show the rounded desk, mouse (left), and keyboard (right), with the character\'s hands PHYSICALLY touching/resting ON the mouse and keyboard — NEVER floating awkwardly in mid-air near the chest! If hands are floating/disconnected from mouse or keyboard, or mouse/keyboard are missing, you MUST set passed=false and score <= 60.\n' +
    '2. Fixed Desk & Character Alignment: Desk shape, mouse position, keyboard position, and character head/body scale stay locked and identical across all 4 quadrants.\n' +
    '3. Clear Action Differentiation: The 4 hand poses are visibly distinct across TL / TR / BL / BR.\n' +
    '4. Clean 2x2 Separation & Pure Chroma Background: No grid divider black lines, no text/numbers, no white sticker outline halos, no comic speed lines/floating impact strokes, solid flat neon green (#00FF00) outer background.\n' +
    '5. Identity & Style Fidelity: Preserves Image 1 hair, glasses, face, outfit, and 3D/2D rendering style faithfully.',
  extra:
    'Inspect this 2x2 optional expression/action sprite sheet (Image 2) against Reference Image 1.\n' +
    'Expected 4 quadrants: Top-Left=behind desk happy closed-eyes blink, Top-Right=behind desk cute sleepy yawn, Bottom-Left=behind desk raising both arms high in a happy stretch, Bottom-Right=full-body dangled/lifted by collar in mid-air with NO desk.\n' +
    'Strict checks:\n' +
    '1. Clean 2x2 quadrant separation with solid flat #00FF00 green background, no divider lines, no text, no white sticker borders.\n' +
    '2. Identity, hair, outfit, and style match Image 1 faithfully across all 4 quadrants.\n' +
    '3. Top-Left / Top-Right / Bottom-Left sit cleanly behind a consistent desk while Bottom-Right shows full-body lifted pose.'
};

/**
 * 对一次性生成的 2x2 动作图集做整体终审评分（核查手与鼠键物理贴合、角色与桌面四格一致、无漂浮杂线）
 */
async function reviewSpriteSheetWithVision({
  sheetType = 'core',
  referenceImageDataUrl,
  sheetImageDataUrl,
  customReviewPrompt = '',
  chatAiConfig,
  fetchImpl = globalThis.fetch
} = {}) {
  const overridden = customReviewPrompt && String(customReviewPrompt).trim();
  const criteria = overridden
    ? String(customReviewPrompt).trim()
    : (SPRITE_SHEET_REVIEW_PROMPTS[sheetType] || SPRITE_SHEET_REVIEW_PROMPTS.core);

  const prompt = `You are a strict senior 2D game art QA director. Image 1 is the original character reference. Image 2 is the generated 2x2 sprite sheet (${sheetType}).

${criteria}

Output ONLY valid JSON:
{
  "passed": true,
  "score": 89,
  "defects": [],
  "fixPrompt": ""
}
If score < 78, set passed=false, list concise Simplified Chinese defects in "defects", and provide an actionable English "fixPrompt" telling the generator exactly what to fix on retry (for example: place character's right hand physically touching the mouse and left hand touching the keyboard).`;

  const rawText = await callChatVision({
    chatAiConfig,
    prompt,
    images: [referenceImageDataUrl, sheetImageDataUrl],
    fetchImpl
  });
  return parseSpriteSheetReviewResponse(rawText);
}

const ANCHORED_FRAME_REVIEW_PROMPTS = {
  idle:
    'Inspect Image 2 (the generated locked IDLE base frame behind a desk) against Image 1 (original character).\n' +
    'Remember perspective: viewer\'s LEFT = character\'s RIGHT hand (mouse); viewer\'s RIGHT = character\'s LEFT hand (keyboard).\n' +
    'STRICT PASS/FAIL RULES:\n' +
    '1. Hand-to-Mouse & Hand-to-Keyboard Contact (CRITICAL): Image 2 MUST show a clean curved pastel desk in front of the character, a mini white mouse on the viewer\'s LEFT, and a compact mechanical keyboard on the viewer\'s RIGHT, with BOTH hands physically resting/touching ON the mouse and keyboard — NEVER floating in mid-air near the chest! If hands do not touch the mouse/keyboard, set passed=false and score <= 60.\n' +
    '2. Identity & Original Art Style: Preserves Image 1 exact style (3D chibi / 2D anime / pixel), hair, glasses, face, and outfit with NO white sticker cutout outline and NO comic speed lines.\n' +
    '3. Solid Pure Neon Green Background (#00FF00): Clean outer #00FF00 background around all sides including below the desk.',
  action:
    'Compare Image 2 (edited action frame) directly against Image 1 (the LOCKED IDLE base frame).\n' +
    'STRICT PASS/FAIL RULES:\n' +
    '1. Base Frame Lock Consistency (CRITICAL): Character head, face, hair, clothing, desk silhouette, mouse position (viewer\'s left), keyboard position (viewer\'s right), and framing scale MUST stay closely aligned with Image 1 with NO desk shifting/shrinking.\n' +
    '2. Clear Target Hand Action Change: Compared to Image 1, the requested target hand/action MUST show a visibly distinct pose (clicking mouse down on viewer\'s left / tapping keyboard down on viewer\'s right / combo / expression change) while physically touching the mouse/keyboard — if the hand pose looks identical to Image 1 with no visible change, set passed=false and score <= 62.\n' +
    '3. Pure #00FF00 background with NO white sticker border and NO comic motion/speed lines.'
};

/**
 * 锁底逐帧质检：frameIdle 对比原图校验手部贴合鼠键；动作/扩展帧直接对比已锁定的 frameIdle 底图校验一致性与动作差异
 */
async function reviewAnchoredFrameWithVision({
  frameKey = 'frameIdle',
  referenceImageDataUrl,
  baseIdleDataUrl = null,
  generatedImageDataUrl,
  customReviewPrompt = '',
  chatAiConfig,
  fetchImpl = globalThis.fetch
} = {}) {
  const isIdle = frameKey === 'frameIdle' || frameKey === 'frameLifted' || !baseIdleDataUrl;
  const compareImage = isIdle ? referenceImageDataUrl : baseIdleDataUrl;
  const defaultCriteria = isIdle ? ANCHORED_FRAME_REVIEW_PROMPTS.idle : ANCHORED_FRAME_REVIEW_PROMPTS.action;
  const criteria = (customReviewPrompt && String(customReviewPrompt).trim())
    ? String(customReviewPrompt).trim()
    : defaultCriteria;

  const actionHints = {
    frameIdle: 'IDLE pose behind desk (RIGHT hand on viewer\'s left mouse, LEFT hand on viewer\'s right keyboard)',
    frameTapLeft: 'MOUSE CLICK pose — ONLY character\'s RIGHT hand (viewer\'s LEFT) clearly pressing DOWN on mouse while LEFT hand stays still',
    frameTapRight: 'KEYBOARD TAP pose — ONLY character\'s LEFT hand (viewer\'s RIGHT) clearly lifting/tapping DOWN on keyboard keys while RIGHT hand stays resting on mouse',
    frameTapBoth: 'SIMULTANEOUS COMBO — RIGHT hand pressing mouse AND LEFT hand tapping keyboard at the same time',
    frameBlink: 'BLINK expression — same sitting pose as Image 1 with gentle closed smiling eyes',
    frameYawn: 'YAWN expression — same sitting pose as Image 1 with cute sleepy yawn mouth',
    frameStretch: 'STRETCH pose — same character sitting behind desk raising both arms high overhead',
    frameLifted: 'LIFTED pose — NO desk, full-body dangling gently in air'
  };

  const prompt = `You are a strict senior 2D game art QA director inspecting frame "${frameKey}" (${actionHints[frameKey] || frameKey}).
${isIdle ? 'Image 1 is the original character reference. Image 2 is the generated locked IDLE base frame.' : 'Image 1 is the LOCKED IDLE base frame. Image 2 is the edited action/expression frame that must keep Image 1\'s body and desk locked.'}

${criteria}

Output ONLY valid JSON:
{
  "passed": true,
  "score": 89,
  "defects": [],
  "fixPrompt": ""
}
If score < 78, set passed=false, list concise Simplified Chinese defects in "defects", and provide an actionable English "fixPrompt" instruction for retry.`;

  const rawText = await callChatVision({
    chatAiConfig,
    prompt,
    images: [compareImage, generatedImageDataUrl],
    fetchImpl
  });
  return parseAssetReviewResponse(rawText);
}

const VALID_SLEEVE_STYLES = new Set(['tshirt', 'hoodie', 'puff', 'shirt', 'paw']);
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

function sanitizeHexColor(val, fallback) {
  const s = String(val || '').trim();
  return HEX_COLOR_RE.test(s) ? s.toUpperCase() : fallback;
}

/**
 * 解析模式 B 会话 AI 识袖型与配色提取结果
 */
function parseStyleAnalysisResponse(rawText) {
  const cleaned = stripJsonFence(rawText);
  let parsed = {};
  if (cleaned) {
    try {
      parsed = JSON.parse(cleaned) || {};
    } catch {
      parsed = {};
    }
  }
  const rawStyle = String(parsed.sleeveStyle || '').trim().toLowerCase();
  const sleeveStyle = VALID_SLEEVE_STYLES.has(rawStyle) ? rawStyle : 'hoodie';
  const rawPal = parsed.palette && typeof parsed.palette === 'object' ? parsed.palette : {};

  return {
    sleeveStyle,
    palette: {
      sleeveMain: sanitizeHexColor(rawPal.sleeveMain, '#60A5FA'),
      sleeveTrim: sanitizeHexColor(rawPal.sleeveTrim, '#FFFFFF'),
      skin: sanitizeHexColor(rawPal.skin, '#FFE8DD'),
      outline: sanitizeHexColor(rawPal.outline, '#2B3A67'),
      bowColor: sanitizeHexColor(rawPal.bowColor, '#F472B6')
    },
    characterSummary: String(parsed.characterSummary || '').trim(),
    reason: String(parsed.reason || '已自动匹配最适合角色服装的 Q 版袖型与配色').trim()
  };
}

/**
 * 模式 B：让会话 AI 观察原图，自动选择袖型模板并提取衣色/肤色/点缀色
 */
async function analyzeCharacterStyleWithVision({ imageDataUrl, chatAiConfig, fetchImpl = globalThis.fetch } = {}) {
  const prompt = `Inspect the character in Image 1 and choose the best matching chibi foreground arm/sleeve style for a desktop pet, plus extract exact hex colors.
Available sleeveStyle choices (pick ONE):
- "tshirt": short sleeves showing bare forearms/hands (casual t-shirt, sleeveless, summer top)
- "hoodie": cozy long sleeves / sweater / casual jacket with ribbed cuffs
- "puff": frilly maid dress, magical girl, lolita, or puffy lace sleeves with ribbon bow
- "shirt": crisp school uniform / button-up shirt / formal folded cuffs
- "paw": animal mascot, furry cat/dog/bear paws, onesie or kigurumi

Output ONLY valid JSON:
{
  "sleeveStyle": "tshirt",
  "palette": {
    "sleeveMain": "#FFFFFF",
    "sleeveTrim": "#60A5FA",
    "skin": "#FFE4D6",
    "outline": "#2B3A67",
    "bowColor": "#F472B6"
  },
  "characterSummary": "concise English description of hair, glasses, eyes, and outfit",
  "reason": "一句简短中文说明为什么选该袖型（如：身穿白色短袖 T 恤与蓝色牛仔裤）"
}`;

  const rawText = await callChatVision({
    chatAiConfig,
    prompt,
    images: [imageDataUrl],
    fetchImpl
  });
  return parseStyleAnalysisResponse(rawText);
}

/**
 * 校验绿幕首帧基准图是否满足：#00FF00 绿幕背景 + 单个正面人物 + 桌 + 左鼠右键盘且手放鼠键上
 */
async function validateGreenScreenBaseWithVision({
  imageDataUrl,
  customReviewPrompt = '',
  chatAiConfig,
  fetchImpl = globalThis.fetch
} = {}) {
  const defaultCriteria =
    'Check whether Image 1 is a valid green-screen Bongo-Cat desktop pet first frame:\n' +
    '1. Pure solid flat bright neon green background (#00FF00) around all sides and below the desk (NOT white/room/transparent-checker/photo background).\n' +
    '2. Single clear forward-facing character sitting behind a clean curved desk.\n' +
    '3. Desk has a mini mouse on the viewer\'s LEFT side and a compact keyboard on the viewer\'s RIGHT side.\n' +
    '4. Hands physically rest ON or right over the mouse and keyboard (reject if hands float in mid-air at chest level or peripherals are missing).\n' +
    'Set usable=false and score < 72 if ANY of the 4 criteria fails.';

  const criteria = (customReviewPrompt && String(customReviewPrompt).trim())
    ? String(customReviewPrompt).trim()
    : defaultCriteria;

  const prompt = `You are a strict technical art validator for a green-screen desktop pet video generator.
${criteria}

Output ONLY valid JSON:
{
  "usable": true,
  "score": 90,
  "issues": [],
  "suggestions": [],
  "characterSummary": "concise English description of hair, glasses, outfit colors",
  "recommendedMode": "auto",
  "armsSeparated": true
}
issues and suggestions must be concise Simplified Chinese strings.`;

  const rawText = await callChatVision({
    chatAiConfig,
    prompt,
    images: [imageDataUrl],
    fetchImpl
  });
  const parsed = parseReferenceValidationResponse(rawText);
  const usable = parsed.usable && parsed.score >= 72;
  return {
    ...parsed,
    usable
  };
}

module.exports = {
  PASS_SCORE_THRESHOLD,
  SPRITE_SHEET_REVIEW_PROMPTS,
  ANCHORED_FRAME_REVIEW_PROMPTS,
  parseReferenceValidationResponse,
  parseAssetReviewResponse,
  parseSpriteSheetReviewResponse,
  parseStyleAnalysisResponse,
  validateReferenceImageWithVision,
  validateGreenScreenBaseWithVision,
  reviewGeneratedAssetWithVision,
  reviewSpriteSheetWithVision,
  reviewAnchoredFrameWithVision,
  analyzeCharacterStyleWithVision
};
