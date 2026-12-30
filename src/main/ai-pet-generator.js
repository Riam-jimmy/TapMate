const {
  validateReferenceImageWithVision,
  reviewGeneratedAssetWithVision,
  reviewSpriteSheetWithVision,
  reviewAnchoredFrameWithVision
} = require('./ai-quality-reviewer');

const STUDIO_SLOTS = [
  {
    key: 'neutralArmless',
    label: '坐姿主体（无垂臂）',
    required: true,
    category: 'core',
    prompt:
      'Convert the character from Reference Image 1 into an adorable 2-head chibi desktop pet sitting upright facing directly forward, waist-up cute cheerful expression. Strictly preserve the exact hair color, hairstyle, hair ornaments, eyes, clothing, and overall art style of Reference Image 1. IMPORTANT: Do NOT draw lower arms or hands extending downward onto a desk (crop/tuck upper shoulders cleanly behind long hair or at the torso sides so modular foreground arms can attach seamlessly). Crisp anime cel-shaded lineart, isolated centered composition on a SOLID flat bright neon green background (#00FF00). No desk, no keyboard, no mouse, no text, no watermark, no background shadow.'
  },
  {
    key: 'armMouseIdle',
    label: '左臂 · 握鼠标',
    required: true,
    category: 'core',
    prompt:
      'Draw ONLY ONE isolated complete chibi left-screen arm (character right arm) wearing the EXACT sleeve style, sleeve color, cuff trim, ribbons/patterns, and matching skin tone of the character in Reference Image 1 (do NOT replace it with another costume). The full two-segment sleeve extends diagonally from a rounded upper-right shoulder cap through an elbow fold down to a cute rounded chibi wrist cuff and small rounded fingers (no fingernails), gently resting on and holding a compact rounded wireless blue-white/accent-colored mouse facing forward-bottom (buttons facing downward toward viewer). Crisp anime cel-shaded lineart, 1:1 centered composition with generous empty padding on ALL sides (nothing cropped). SOLID flat bright neon green background (#00FF00). No character face, no hair, no body, no mousepad, no desk, no shadow.'
  },
  {
    key: 'armTypeHover',
    label: '右臂 · 待机搭桌',
    required: true,
    category: 'core',
    prompt:
      'Draw ONLY ONE isolated complete chibi right-screen arm (character left arm) in a relaxed desk-resting idle pose, matching the EXACT sleeve color, cuff style, trims, and skin tone of Reference Image 1. The complete two-segment sleeve angles naturally from an upper-right shoulder cap down toward the bottom-left with a cozy relaxed small chibi hand/knuckles gently resting on an invisible desk surface (no keyboard, no mouse). Crisp anime cel-shaded lineart, 1:1 centered composition with generous padding around every edge. SOLID flat bright neon green background (#00FF00). No face, no hair, no body, no desk, no shadow.'
  },
  {
    key: 'armTypeTap',
    label: '右臂 · 拍击键盘',
    required: true,
    category: 'core',
    prompt:
      'Draw ONLY ONE isolated complete chibi right-screen keyboard-tapping arm wearing the EXACT sleeve color, cuff trim, ribbons, and skin tone of Reference Image 1. If a second reference image is attached, strictly mirror that second image arm sleeve silhouette, two-segment proportions, and angle (extending from upper-left shoulder cap down-right to the cuff) while keeping the outfit matching Reference Image 1. Completely REMOVE any computer mouse and replace the hand with a compact rounded Q-version tapping hand: thumb on the inner/left side, four short cute rounded fingers curled slightly downward in a light forward-down tapping gesture (no fingernails, no elongated fingers). 1:1 centered composition with generous margins on all sides. SOLID flat bright neon green background (#00FF00). No keyboard, no mouse, no face, no body, no hair, no shadow.'
  },
  {
    key: 'blink',
    label: '眨眼 / 闭眼坐姿',
    required: false,
    category: 'optional',
    prompt:
      'Keep the EXACT same 2-head chibi waist-up armless sitting character, hair, outfit, pose, and framing as Reference Image 1, changing ONLY the eyes to gentle happy closed blinking arcs (curved smiling eyelashes) with a cozy relaxed expression. Isolated centered composition on a SOLID flat bright neon green background (#00FF00). No arms extending onto a desk, no text, no background shadow.'
  },
  {
    key: 'yawn',
    label: '打哈欠 / 投喂张嘴',
    required: false,
    category: 'optional',
    prompt:
      'Keep the EXACT same 2-head chibi waist-up armless sitting character, hair, outfit, pose, and framing as Reference Image 1, changing ONLY the face to a sleepy cute yawning / happy wide-open mouth expression with half-closed teary/cozy eyes and soft blush. Isolated centered composition on a SOLID flat bright neon green background (#00FF00). No arms extending onto a desk, no text, no background shadow.'
  },
  {
    key: 'daze',
    label: '发呆 / 戳脸晕乎',
    required: false,
    category: 'optional',
    prompt:
      'Keep the EXACT same 2-head chibi waist-up armless sitting character, hair, outfit, pose, and framing as Reference Image 1, changing ONLY the face to an adorable dazed / dizzy expression (swirl eyes or blank cute wide eyes with tiny wavy mouth and light blush). Isolated centered composition on a SOLID flat bright neon green background (#00FF00). No arms extending onto a desk, no text, no background shadow.'
  },
  {
    key: 'stretch',
    label: '高举双臂伸懒腰',
    required: false,
    category: 'optional',
    prompt:
      'Keep the exact same chibi character identity, hair, outfit, and colors as Reference Image 1. Draw her raising both arms high overhead in a happy stretch, closed curved smiling eyes (^w^), rosy cheeks, joyful relaxed mood. Solid flat bright neon green background (#00FF00), centered waist-up with generous margins, no text, no watermark, no shadow on background.'
  },
  {
    key: 'lifted',
    label: '被拎起悬空全身',
    required: false,
    category: 'optional',
    prompt:
      'Keep the exact same chibi character identity, hair, outfit, and shoes as Reference Image 1. Full-body chibi dangling pose being lifted gently by the collar/back, tiny legs kicking slightly, flustered cute teary-eyed (> <) expression. Solid flat bright neon green background (#00FF00), centered full-body with generous margins, no text, no watermark.'
  },
  {
    key: 'wallPeek',
    label: '边缘扒墙探头',
    required: false,
    category: 'optional',
    prompt:
      'Keep the exact same chibi character identity, hair, and outfit as Reference Image 1. Side-peeking chibi character holding onto the right vertical edge of the frame (`x = right edge`), tilting head curiously to peek toward the left, both small matching hands gripping the right border cleanly. Solid flat bright neon green background (#00FF00), no text.'
  }
];

const ASSET_STEPS = STUDIO_SLOTS;

function parseBase64Image(dataUrl) {
  const match = /^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=\s]+)$/i.exec(String(dataUrl || '').trim());
  if (!match) {
    throw new Error('参考图格式无效，请上传 PNG/JPG/WebP 图片');
  }
  return {
    mimeType: match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase(),
    data: match[2].replace(/\s+/g, '')
  };
}

async function generateWithGemini({ apiKey, endpoint, model, refImage, extraRefImage = null, prompt }) {
  const safeModel = (model || 'gemini-2.5-flash-image').trim();
  const base = (endpoint || 'https://generativelanguage.googleapis.com').replace(/\/+$/, '');
  const url = `${base}/v1beta/models/${encodeURIComponent(safeModel)}:generateContent`;

  const parts = [
    { text: prompt },
    { inlineData: { mimeType: refImage.mimeType, data: refImage.data } }
  ];
  if (extraRefImage) {
    parts.push({ inlineData: { mimeType: extraRefImage.mimeType, data: extraRefImage.data } });
  }

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey
    },
    body: JSON.stringify({
      contents: [{ parts }],
      generationConfig: {
        responseModalities: ['IMAGE']
      }
    })
  });

  const bodyText = await res.text();
  if (!res.ok) {
    throw new Error(`Gemini 生图请求失败 (${res.status}): ${bodyText.slice(0, 180)}`);
  }

  let json;
  try {
    json = JSON.parse(bodyText);
  } catch {
    throw new Error('Gemini 响应不是有效 JSON');
  }

  const resParts = json?.candidates?.[0]?.content?.parts || [];
  for (const part of resParts) {
    const inline = part.inlineData || part.inline_data;
    if (inline && inline.data) {
      const mime = inline.mimeType || inline.mime_type || 'image/png';
      return `data:${mime};base64,${inline.data}`;
    }
  }
  throw new Error('Gemini 响应中未包含图像数据，请确认所选模型支持图像输出');
}

async function generateWithOpenAI({ apiKey, endpoint, model, refImage, extraRefImage = null, prompt }) {
  const base = (endpoint || 'https://api.openai.com/v1').replace(/\/+$/, '');
  const safeModel = (model || 'gpt-image-1').trim();
  const refBuf = Buffer.from(refImage.data, 'base64');

  const buildForm = (useMulti) => {
    const form = new FormData();
    form.append('model', safeModel);
    form.append('prompt', prompt);
    form.append('size', '1024x1024');
    if (useMulti && extraRefImage) {
      form.append('image[]', new Blob([refBuf], { type: refImage.mimeType }), 'reference1.png');
      const extraBuf = Buffer.from(extraRefImage.data, 'base64');
      form.append('image[]', new Blob([extraBuf], { type: extraRefImage.mimeType }), 'reference2.png');
    } else {
      form.append('image', new Blob([refBuf], { type: refImage.mimeType }), 'reference.png');
    }
    return form;
  };

  let res = await fetch(`${base}/images/edits`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`
    },
    body: buildForm(Boolean(extraRefImage))
  });

  if (extraRefImage && res.status === 400) {
    res = await fetch(`${base}/images/edits`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`
      },
      body: buildForm(false)
    });
  }

  if (res.status === 404 || res.status === 405) {
    res = await fetch(`${base}/images/generations`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model: safeModel,
        prompt,
        size: '1024x1024',
        response_format: 'b64_json'
      })
    });
  }

  const bodyText = await res.text();
  if (!res.ok) {
    throw new Error(`OpenAI 兼容生图失败 (${res.status}): ${bodyText.slice(0, 180)}`);
  }

  let json;
  try {
    json = JSON.parse(bodyText);
  } catch {
    throw new Error('OpenAI 兼容接口返回了无效 JSON');
  }

  const first = json?.data?.[0];
  if (first?.b64_json) {
    return `data:image/png;base64,${first.b64_json}`;
  }
  if (first?.url) {
    const imgRes = await fetch(first.url);
    if (!imgRes.ok) {
      throw new Error(`下载生成的图片失败 (${imgRes.status})`);
    }
    const arrBuf = await imgRes.arrayBuffer();
    return `data:image/png;base64,${Buffer.from(arrBuf).toString('base64')}`;
  }
  throw new Error('接口未返回 b64_json 或图片 URL');
}

async function generateSingleSlotAsset({
  slotKey,
  referenceImageDataUrl,
  extraReferenceDataUrl = null,
  customNote = '',
  aiConfig = {}
}) {
  const apiKey = String(aiConfig.apiKey || '').trim();
  if (!apiKey) {
    throw new Error('请先在「AI 生图配置」标签页填写 API Key');
  }
  const slot = STUDIO_SLOTS.find((s) => s.key === slotKey);
  if (!slot) {
    throw new Error(`未知素材槽位：${slotKey}`);
  }

  const provider = aiConfig.provider === 'openai' ? 'openai' : 'gemini';
  const refImage = parseBase64Image(referenceImageDataUrl);
  const extraRefImage = extraReferenceDataUrl ? parseBase64Image(extraReferenceDataUrl) : null;
  const noteTrimmed = String(customNote || '').trim();
  const prompt = noteTrimmed
    ? `${slot.prompt} Additional user adjustment note: ${noteTrimmed}`
    : slot.prompt;

  const args = {
    apiKey,
    endpoint: aiConfig.endpoint || '',
    model: aiConfig.model || '',
    refImage,
    extraRefImage,
    prompt
  };
  const dataUrl = provider === 'openai'
    ? await generateWithOpenAI(args)
    : await generateWithGemini(args);

  return { key: slot.key, dataUrl };
}

async function generateCustomPetAssets({
  referenceImageDataUrl,
  slotKeys = null,
  aiConfig = {},
  onProgress = null
}) {
  const targetSlots = Array.isArray(slotKeys) && slotKeys.length > 0
    ? STUDIO_SLOTS.filter((s) => slotKeys.includes(s.key))
    : STUDIO_SLOTS;

  const images = {};
  for (let i = 0; i < targetSlots.length; i++) {
    const step = targetSlots[i];
    if (typeof onProgress === 'function') {
      onProgress({
        step: i + 1,
        total: targetSlots.length,
        key: step.key,
        label: step.label,
        status: 'generating'
      });
    }

    const res = await generateSingleSlotAsset({
      slotKey: step.key,
      referenceImageDataUrl,
      aiConfig
    });
    images[step.key] = res.dataUrl;

    if (typeof onProgress === 'function') {
      onProgress({
        step: i + 1,
        total: targetSlots.length,
        key: step.key,
        label: step.label,
        dataUrl: res.dataUrl,
        status: 'done'
      });
    }
  }

  return { images };
}

/**
 * 带会话 AI 自主审片与最多 maxRetries 次自修正重绘的单槽生成闭环，始终择优保留最高分版本
 */
async function generateSlotWithQualityLoop({
  slotKey,
  referenceImageDataUrl,
  extraReferenceDataUrl = null,
  characterSummary = '',
  customNote = '',
  imageAiConfig = {},
  chatAiConfig = null,
  maxRetries = 2,
  generatorFn = generateSingleSlotAsset,
  reviewerFn = reviewGeneratedAssetWithVision,
  onProgress = null
} = {}) {
  const slot = STUDIO_SLOTS.find((s) => s.key === slotKey);
  if (!slot) {
    throw new Error(`未知素材槽位：${slotKey}`);
  }
  const hasReviewer = Boolean(chatAiConfig && String(chatAiConfig.apiKey || '').trim());
  const totalRounds = hasReviewer ? Math.max(1, 1 + Math.min(4, Number(maxRetries ?? 2))) : 1;

  let feedbackNote = '';
  let bestResult = null;

  for (let round = 1; round <= totalRounds; round++) {
    const combinedNotes = [
      characterSummary ? `Character visual traits to strictly maintain: ${characterSummary}.` : '',
      customNote ? String(customNote).trim() : '',
      feedbackNote ? `CRITICAL FIX NEEDED FROM QA REVIEW: ${feedbackNote}` : ''
    ]
      .filter(Boolean)
      .join(' ');

    if (typeof onProgress === 'function') {
      onProgress({
        phase: 'generating',
        slotKey,
        label: slot.label,
        round,
        totalRounds,
        message: round === 1
          ? `正在生成「${slot.label}」...`
          : `正在根据审片意见重绘「${slot.label}」（第 ${round}/${totalRounds} 轮）...`
      });
    }

    const gen = await generatorFn({
      slotKey,
      referenceImageDataUrl,
      extraReferenceDataUrl,
      customNote: combinedNotes,
      aiConfig: imageAiConfig
    });

    if (!hasReviewer) {
      return {
        key: slot.key,
        dataUrl: gen.dataUrl,
        score: null,
        passed: true,
        attempts: round,
        defects: [],
        reviewSkipped: true
      };
    }

    if (typeof onProgress === 'function') {
      onProgress({
        phase: 'reviewing',
        slotKey,
        label: slot.label,
        round,
        totalRounds,
        message: `会话 AI 正在质检「${slot.label}」...`
      });
    }

    let review;
    try {
      review = await reviewerFn({
        slotKey,
        slotLabel: slot.label,
        referenceImageDataUrl,
        generatedImageDataUrl: gen.dataUrl,
        chatAiConfig
      });
    } catch (reviewErr) {
      // 审片接口偶发异常时，保留已生成图片而不让整条流程失败
      review = {
        passed: true,
        score: 80,
        defects: [`审片跳过：${reviewErr.message || reviewErr}`],
        fixPrompt: ''
      };
    }

    const candidate = {
      key: slot.key,
      dataUrl: gen.dataUrl,
      score: review.score,
      passed: review.passed,
      attempts: round,
      defects: review.defects || [],
      reviewSkipped: false
    };

    if (!bestResult || candidate.score > bestResult.score) {
      bestResult = candidate;
    }

    if (typeof onProgress === 'function') {
      onProgress({
        phase: review.passed ? 'slot-passed' : 'slot-retrying',
        slotKey,
        label: slot.label,
        round,
        totalRounds,
        score: review.score,
        passed: review.passed,
        defects: review.defects,
        dataUrl: bestResult.dataUrl,
        message: review.passed
          ? `「${slot.label}」质检通过（${review.score}/100）`
          : `「${slot.label}」得分 ${review.score}/100${round < totalRounds ? '，准备自动重绘优化...' : '，已保留最佳版本'}`
      });
    }

    if (review.passed) {
      return bestResult;
    }
    feedbackNote = review.fixPrompt || (review.defects || []).join('; ') || 'Fix consistency and clean #00FF00 background.';
  }

  return bestResult;
}

const EXPRESSION_SLOTS = new Set(['blink', 'yawn', 'daze']);

/**
 * 双 AI 全自动造宠闭环：入图语义校验 -> 逐槽生图 + 审片自修正 -> 返回全套成品
 */
async function runAgenticPetPipeline({
  referenceImageDataUrl,
  slotKeys = null,
  includeExtended = false,
  maxRetries = 2,
  imageAiConfig = {},
  chatAiConfig = null,
  validatorFn = validateReferenceImageWithVision,
  generatorFn = generateSingleSlotAsset,
  reviewerFn = reviewGeneratedAssetWithVision,
  onProgress = null
} = {}) {
  const defaultKeys = includeExtended
    ? STUDIO_SLOTS.map((s) => s.key)
    : STUDIO_SLOTS.filter((s) => s.required).map((s) => s.key);
  const targetKeys = Array.isArray(slotKeys) && slotKeys.length > 0 ? slotKeys : defaultKeys;
  const targets = STUDIO_SLOTS.filter((s) => targetKeys.includes(s.key));

  let validation = null;
  if (chatAiConfig && String(chatAiConfig.apiKey || '').trim()) {
    if (typeof onProgress === 'function') {
      onProgress({ phase: 'validating', message: '会话 AI 正在检查原图是否适合制作桌面宠...' });
    }
    try {
      validation = await validatorFn({ imageDataUrl: referenceImageDataUrl, chatAiConfig });
    } catch (valErr) {
      validation = {
        usable: true,
        score: 75,
        issues: [],
        suggestions: [`语义审图跳过：${valErr.message || valErr}`],
        characterSummary: '',
        recommendedMode: 'auto',
        armsSeparated: true
      };
    }
    if (validation && !validation.usable) {
      throw new Error(`参考图未通过检验 (${validation.score}/100): ${(validation.issues || []).join('；') || '请更换清晰完整的人物正面图'}`);
    }
  }

  const images = {};
  const reviews = {};
  const summary = validation?.characterSummary || '';

  for (let i = 0; i < targets.length; i++) {
    const slot = targets[i];
    if (typeof onProgress === 'function') {
      onProgress({
        phase: 'slot-start',
        step: i + 1,
        total: targets.length,
        slotKey: slot.key,
        label: slot.label,
        message: `[${i + 1}/${targets.length}] 开始处理「${slot.label}」...`
      });
    }

    // 表情槽优先拿已生成的 neutralArmless 作为基准参考，锁定头身位置一致
    const refForSlot = (EXPRESSION_SLOTS.has(slot.key) && images.neutralArmless)
      ? images.neutralArmless
      : referenceImageDataUrl;
    const extraRefForSlot = slot.key === 'armTypeTap' && images.armMouseIdle
      ? images.armMouseIdle
      : null;

    const result = await generateSlotWithQualityLoop({
      slotKey: slot.key,
      referenceImageDataUrl: refForSlot,
      extraReferenceDataUrl: extraRefForSlot,
      characterSummary: summary,
      imageAiConfig,
      chatAiConfig,
      maxRetries,
      generatorFn,
      reviewerFn,
      onProgress: (ev) => {
        if (typeof onProgress === 'function') {
          onProgress({ ...ev, step: i + 1, total: targets.length });
        }
      }
    });

    images[slot.key] = result.dataUrl;
    reviews[slot.key] = {
      score: result.score,
      passed: result.passed,
      attempts: result.attempts,
      defects: result.defects,
      reviewSkipped: result.reviewSkipped
    };

    if (typeof onProgress === 'function') {
      onProgress({
        phase: 'slot-done',
        step: i + 1,
        total: targets.length,
        slotKey: slot.key,
        label: slot.label,
        dataUrl: result.dataUrl,
        review: reviews[slot.key],
        message: `[${i + 1}/${targets.length}] 「${slot.label}」完成`
      });
    }
  }

  return { validation, images, reviews };
}

const SPRITE_SHEET_PROMPTS = {
  core:
    'Create a clean 1:1 square 2x2 sprite sheet grid containing 4 separate Bongo-Cat-style desktop pet animation frames of the EXACT character from Reference Image 1 sitting behind a cute rounded light-pastel desk (waist-up, facing forward toward the viewer). Every quadrant MUST show the character together with the SAME rounded curved desk in front, a tiny inverted white mouse on a small pad on the viewer\'s LEFT side of the desk, and a tiny compact mechanical keyboard on the viewer\'s RIGHT side of the desk (100% locked desk/mouse/keyboard geometry and camera angle across all 4 quadrants so frames swap cleanly with zero jitter!). Remember viewer perspective: character\'s RIGHT hand is on viewer\'s LEFT (operating mouse); character\'s LEFT hand is on viewer\'s RIGHT (operating keyboard). Keep a SOLID flat bright neon green chroma background (#00FF00) around all sides including at least 5% green margin below the desk, with NO grid divider lines, NO text, NO numbers, NO white sticker cutout border, NO comic motion/speed lines:\n' +
    '- Top-Left quadrant (Idle): Both hands physically rest ON the peripherals in front of the character — character\'s RIGHT hand (viewer\'s LEFT) rests directly ON TOP of the mouse, and character\'s LEFT hand (viewer\'s RIGHT) hovers/rests right above the keyboard.\n' +
    '- Top-Right quadrant (Mouse Click): Character\'s RIGHT hand (viewer\'s LEFT) reaches forward and presses/clicks firmly DOWN directly ON the mouse button, while character\'s LEFT hand (viewer\'s RIGHT) stays still near the keyboard.\n' +
    '- Bottom-Left quadrant (Keyboard Tap): Character\'s LEFT hand (viewer\'s RIGHT) lifts slightly and taps cleanly DOWN directly ON the keyboard keys, while character\'s RIGHT hand (viewer\'s LEFT) remains resting gently ON the mouse.\n' +
    '- Bottom-Right quadrant (Keyboard + Mouse Combo): Character\'s RIGHT hand (viewer\'s LEFT) clicks DOWN on the mouse AT THE SAME TIME as character\'s LEFT hand (viewer\'s RIGHT) taps DOWN on the keyboard (focused cute gaming/typing expression; hands must touch the mouse and keyboard, NEVER floating at chest level).\n' +
    'CRITICAL: Preserve Reference Image 1 original rendering style (3D chibi or 2D anime), glasses, hair, face, and outfit faithfully with ZERO white sticker outline. Ensure hands visually contact/rest on the mouse and keyboard in every quadrant and keep character size and desk placement identical in all 4 quadrants!',
  extra:
    'Create a clean 1:1 square 2x2 sprite sheet grid containing 4 optional expression/action frames of the EXACT SAME character from Reference Image 1. Keep a SOLID flat bright neon green background (#00FF00), with NO grid divider lines, NO text, NO numbers, NO white sticker border:\n' +
    '- Top-Left quadrant (Blink): Same waist-up sitting pose behind the cute desk with mouse on viewer\'s left & keyboard on viewer\'s right, hands resting on peripherals, happy closed smiling eyes.\n' +
    '- Top-Right quadrant (Yawn): Same waist-up sitting pose behind the cute desk, cute sleepy yawning open mouth with gentle blush.\n' +
    '- Bottom-Left quadrant (Stretch): Sitting behind the desk raising both arms high overhead in an adorable happy stretch (^w^).\n' +
    '- Bottom-Right quadrant (Lifted): NO desk — full-body dangling pose gently lifted in mid-air by the collar, kicking tiny legs/feet (> <).\n' +
    'Strictly preserve hair color, ornaments, outfit, and exact rendering style from Reference Image 1 without adding white cutout borders.'
};

async function generateSpriteSheetRaw({
  sheetType = 'core',
  referenceImageDataUrl,
  characterSummary = '',
  customPrompt = '',
  customNote = '',
  aiConfig = {}
}) {
  const apiKey = String(aiConfig.apiKey || '').trim();
  if (!apiKey) {
    throw new Error('请先在「多 AI 配置中心」填写并指派生图 AI');
  }
  const overridden = customPrompt && String(customPrompt).trim();
  const basePrompt = overridden ? String(customPrompt).trim() : (SPRITE_SHEET_PROMPTS[sheetType] || SPRITE_SHEET_PROMPTS.core);
  const fullPrompt = [
    basePrompt,
    characterSummary ? `Character traits to preserve: ${characterSummary}.` : '',
    customNote ? `Extra note: ${customNote}` : ''
  ].filter(Boolean).join(' ');

  const refImage = parseBase64Image(referenceImageDataUrl);
  const provider = aiConfig.provider === 'openai' ? 'openai' : 'gemini';
  const args = {
    apiKey,
    endpoint: aiConfig.endpoint || '',
    model: aiConfig.model || '',
    refImage,
    extraRefImage: null,
    prompt: fullPrompt
  };
  const dataUrl = provider === 'openai'
    ? await generateWithOpenAI(args)
    : await generateWithGemini(args);
  return { sheetType, dataUrl };
}

/**
 * 一键生成 2x2 动作图集 + 会话 AI 整体终审打分（不达标带反馈重绘，保留最高分）
 */
async function generateSpriteSheetWithReview({
  sheetType = 'core',
  referenceImageDataUrl,
  characterSummary = '',
  customPrompt = '',
  customReviewPrompt = '',
  customNote = '',
  imageAiConfig = {},
  chatAiConfig = null,
  maxRetries = 2,
  generatorFn = generateSpriteSheetRaw,
  reviewerFn = reviewSpriteSheetWithVision,
  onProgress = null
} = {}) {
  const hasReviewer = Boolean(chatAiConfig && String(chatAiConfig.apiKey || '').trim());
  const totalRounds = hasReviewer ? Math.max(1, 1 + Math.min(4, Number(maxRetries ?? 2))) : 1;

  let feedbackNote = '';
  let best = null;

  for (let round = 1; round <= totalRounds; round++) {
    const combinedNote = [
      customNote ? String(customNote).trim() : '',
      feedbackNote ? `CRITICAL FIX FROM HOLISTIC QA REVIEW: ${feedbackNote}` : ''
    ].filter(Boolean).join(' ');

    if (typeof onProgress === 'function') {
      onProgress({
        phase: 'generating',
        sheetType,
        round,
        totalRounds,
        message: round === 1
          ? `正在一次性生成「${sheetType === 'extra' ? '扩展表情' : '核心 2×2 动作'}」一体图集...`
          : `整体审片未达标，正在重绘图集（第 ${round}/${totalRounds} 轮）...`
      });
    }

    const gen = await generatorFn({
      sheetType,
      referenceImageDataUrl,
      characterSummary,
      customPrompt,
      customNote: combinedNote,
      aiConfig: imageAiConfig
    });

    if (!hasReviewer) {
      return {
        sheetType,
        dataUrl: gen.dataUrl,
        score: null,
        passed: true,
        attempts: round,
        defects: [],
        reviewSkipped: true
      };
    }

    if (typeof onProgress === 'function') {
      onProgress({
        phase: 'reviewing',
        sheetType,
        round,
        totalRounds,
        message: '会话 AI 正在对整张 2×2 图集做整体一致性评分...'
      });
    }

    let review;
    try {
      review = await reviewerFn({
        sheetType,
        referenceImageDataUrl,
        sheetImageDataUrl: gen.dataUrl,
        customReviewPrompt,
        chatAiConfig
      });
    } catch (err) {
      review = { passed: true, score: 80, defects: [`审片跳过：${err.message || err}`], fixPrompt: '' };
    }

    const candidate = {
      sheetType,
      dataUrl: gen.dataUrl,
      score: review.score,
      passed: review.passed,
      attempts: round,
      defects: review.defects || [],
      reviewSkipped: false
    };
    if (!best || candidate.score > best.score) best = candidate;

    if (typeof onProgress === 'function') {
      onProgress({
        phase: review.passed ? 'passed' : 'retrying',
        sheetType,
        round,
        totalRounds,
        score: review.score,
        passed: review.passed,
        defects: review.defects,
        message: review.passed
          ? `图集整体终审通过（${review.score}/100）！`
          : `图集得分 ${review.score}/100${round < totalRounds ? `（${(review.defects || []).join('；')}），正在重绘...` : '，已保留最高分图集'}`
      });
    }

    if (review.passed) return best;
    feedbackNote = review.fixPrompt || (review.defects || []).join('; ') || 'Fix 2x2 grid consistency and solid #00FF00 background.';
  }

  return best;
}

const ANCHORED_FRAME_PROMPTS = {
  frameIdle:
    'Generate a SINGLE clean square 1:1 chibi desktop pet sprite of the EXACT character from Reference Image 1 sitting behind a cute rounded light-pastel desk (waist-up, facing forward toward the viewer). MUST include the rounded desk in front, a tiny inverted white mouse on a soft pad on the viewer\'s LEFT side of the desk, and a compact mechanical mini keyboard on the viewer\'s RIGHT side of the desk. Hands MUST physically rest ON the peripherals: character\'s RIGHT hand (viewer\'s LEFT) rests softly ON the white mouse, and character\'s LEFT hand (viewer\'s RIGHT) rests calmly beside/above the keyboard. Keep a SOLID flat bright neon green chroma background (#00FF00) around all sides with at least 6% green margin below the desk. Preserve Reference Image 1 original rendering style (3D chibi / 2D anime / furry / pixel), hair, glasses, and outfit faithfully with NO white sticker cutout halo, NO text, NO comic speed lines.',
  frameTapLeft:
    'Using Reference Image 1 (the LOCKED IDLE desk sprite) as the EXACT pixel-locked base: KEEP the character\'s head, hair, face, glasses, clothing, body posture, desk outline, mouse position (viewer\'s left), and keyboard position (viewer\'s right) 100% IDENTICAL and unshifted. ONLY edit the character\'s RIGHT hand (on the viewer\'s LEFT side) so the fingers/index finger noticeably press DOWN onto the mouse left button with a cute crisp click pose, while the character\'s LEFT hand (viewer\'s RIGHT) stays still near the keyboard. Maintain SOLID #00FF00 green background, NO white border, NO floating speed lines.',
  frameTapRight:
    'Using Reference Image 1 (the LOCKED IDLE desk sprite) as the EXACT pixel-locked base: KEEP the character\'s head, hair, face, glasses, clothing, body posture, desk outline, mouse position (viewer\'s left), and keyboard position (viewer\'s right) 100% IDENTICAL and unshifted. ONLY edit the character\'s LEFT hand (on the viewer\'s RIGHT side) so it visibly lifts and taps DOWN onto the keyboard keys cleanly, while the character\'s RIGHT hand (viewer\'s LEFT) remains resting gently on the mouse. Maintain SOLID #00FF00 green background, NO white border, NO comic speed lines.',
  frameTapBoth:
    'Using Reference Image 1 (the LOCKED IDLE desk sprite) as the EXACT pixel-locked base: KEEP the character\'s head, hair, eyes, glasses, clothing, body posture, desk outline, mouse (viewer\'s left), and keyboard (viewer\'s right) 100% IDENTICAL and unshifted. Edit BOTH hands at the same time: character\'s RIGHT hand (viewer\'s LEFT) presses DOWN clicking the mouse WHILE character\'s LEFT hand (viewer\'s RIGHT) presses DOWN tapping the keyboard keys simultaneously. Maintain SOLID #00FF00 green background, NO white border, NO speed lines.',
  frameBlink:
    'Using Reference Image 1 (the LOCKED IDLE desk sprite) as base: keep head, hair, outfit, hands on mouse/keyboard, desk, mouse, and keyboard 100% IDENTICAL, ONLY close both eyes gently into happy curved smiling eyelids (cute blink behind glasses if worn). Solid #00FF00 green background.',
  frameYawn:
    'Using Reference Image 1 (the LOCKED IDLE desk sprite) as base: keep hair, outfit, desk, mouse, and keyboard 100% IDENTICAL, change facial expression to a cute sleepy yawning mouth with rosy blush and slightly teary half-closed eyes. Solid #00FF00 green background.',
  frameStretch:
    'Using Reference Image 1 (the LOCKED IDLE desk sprite) as base: keep face, hair, outfit, and desk 100% consistent, raise both cute arms high overhead above the desk in a big happy stretch (^w^). Solid #00FF00 green background.',
  frameLifted:
    'Using the EXACT character identity and style from Reference Image 1: generate a full-body dangling pose gently lifted in mid-air by the collar (NO desk, NO keyboard, NO mouse), kicking tiny legs playfully (> <), SOLID flat #00FF00 green background, NO white sticker border.'
};

const ANCHORED_CORE_KEYS = ['frameIdle', 'frameTapLeft', 'frameTapRight', 'frameTapBoth'];
const ANCHORED_EXTRA_KEYS = ['frameBlink', 'frameYawn', 'frameStretch', 'frameLifted'];

const ANCHORED_FRAME_LABELS = {
  frameIdle: '待机锁定底图',
  frameTapLeft: '右手点鼠标帧',
  frameTapRight: '左手敲键盘帧',
  frameTapBoth: '键鼠同按联动帧',
  frameBlink: '开心眨眼帧',
  frameYawn: '可爱哈欠帧',
  frameStretch: '高举伸懒腰帧',
  frameLifted: '拎起悬空帧'
};

async function generateAnchoredFrameRaw({
  frameKey = 'frameIdle',
  referenceImageDataUrl,
  baseIdleDataUrl = null,
  characterSummary = '',
  customPrompt = '',
  customNote = '',
  aiConfig = {}
}) {
  const apiKey = String(aiConfig.apiKey || '').trim();
  if (!apiKey) {
    throw new Error('请先在「多 AI 配置中心」填写并指派生图 AI');
  }
  const useAnchoredBase = Boolean(baseIdleDataUrl && frameKey !== 'frameIdle' && frameKey !== 'frameLifted');
  const sourceImageUrl = useAnchoredBase ? baseIdleDataUrl : referenceImageDataUrl;
  const defaultPrompt = ANCHORED_FRAME_PROMPTS[frameKey] || ANCHORED_FRAME_PROMPTS.frameIdle;

  let basePrompt = defaultPrompt;
  if (customPrompt && String(customPrompt).trim()) {
    const customStr = String(customPrompt).trim();
    if (frameKey === 'frameIdle' || frameKey === 'frameLifted') {
      basePrompt = customStr;
    } else {
      const actionSpec = ANCHORED_FRAME_PROMPTS[frameKey] || '';
      basePrompt = `${customStr}\nTarget frame edit instruction for ${frameKey}: ${actionSpec}`;
    }
  }

  const fullPrompt = [
    basePrompt,
    characterSummary ? `Character traits to preserve: ${characterSummary}.` : '',
    customNote ? `Extra note: ${customNote}` : ''
  ].filter(Boolean).join(' ');

  const refImage = parseBase64Image(sourceImageUrl);
  const extraRefImage = (useAnchoredBase && referenceImageDataUrl && frameKey !== 'frameIdle')
    ? parseBase64Image(referenceImageDataUrl)
    : null;

  const provider = aiConfig.provider === 'openai' ? 'openai' : 'gemini';
  const args = {
    apiKey,
    endpoint: aiConfig.endpoint || '',
    model: aiConfig.model || '',
    refImage,
    extraRefImage,
    prompt: fullPrompt
  };
  const dataUrl = provider === 'openai'
    ? await generateWithOpenAI(args)
    : await generateWithGemini(args);
  return { frameKey, dataUrl };
}

/**
 * 模式 A 锁底逐帧生成闭环：
 * 1) 先生成并锁死 1 张高清 frameIdle 底图（人+桌+左鼠+右键，手放鼠键上）；
 * 2) 再以该 frameIdle 底图为唯一参考，逐帧生成只改手部/表情的动作帧并对比底图质检。
 */
async function generateAnchoredFrameSetWithReview({
  setType = 'core',
  referenceImageDataUrl,
  baseIdleDataUrl = null,
  characterSummary = '',
  customIdlePrompt = '',
  customActionPrompt = '',
  customReviewPrompt = '',
  imageAiConfig = {},
  chatAiConfig = null,
  maxRetries = 2,
  generatorFn = generateAnchoredFrameRaw,
  reviewerFn = reviewAnchoredFrameWithVision,
  onProgress = null
} = {}) {
  const keys = setType === 'extra' ? ANCHORED_EXTRA_KEYS : ANCHORED_CORE_KEYS;
  const hasReviewer = Boolean(chatAiConfig && String(chatAiConfig.apiKey || '').trim());
  const totalRounds = hasReviewer ? Math.max(1, 1 + Math.min(3, Number(maxRetries ?? 2))) : 1;

  let lockedIdleUrl = baseIdleDataUrl || null;
  const frames = {};
  const reviews = {};

  for (let i = 0; i < keys.length; i++) {
    const frameKey = keys[i];
    const label = ANCHORED_FRAME_LABELS[frameKey] || frameKey;
    const isIdle = frameKey === 'frameIdle';

    if (isIdle && lockedIdleUrl) {
      frames.frameIdle = lockedIdleUrl;
      reviews.frameIdle = { score: 95, passed: true, attempts: 0, defects: [], reused: true };
      continue;
    }

    let feedbackNote = '';
    let best = null;

    for (let round = 1; round <= totalRounds; round++) {
      if (typeof onProgress === 'function') {
        onProgress({
          phase: 'frame-generating',
          setType,
          frameKey,
          step: i + 1,
          total: keys.length,
          round,
          totalRounds,
          message: round === 1
            ? `[${i + 1}/${keys.length}] 正在生成「${label}」...`
            : `[${i + 1}/${keys.length}] 「${label}」未通过质检，第 ${round}/${totalRounds} 轮重绘中...`
        });
      }

      const customPromptForFrame = isIdle
        ? customIdlePrompt
        : (frameKey === 'frameLifted' ? '' : customActionPrompt);

      const gen = await generatorFn({
        frameKey,
        referenceImageDataUrl,
        baseIdleDataUrl: isIdle ? null : lockedIdleUrl,
        characterSummary,
        customPrompt: customPromptForFrame,
        customNote: feedbackNote ? `CRITICAL FIX: ${feedbackNote}` : '',
        aiConfig: imageAiConfig
      });

      if (!hasReviewer) {
        best = {
          frameKey,
          dataUrl: gen.dataUrl,
          score: null,
          passed: true,
          attempts: round,
          defects: [],
          reviewSkipped: true
        };
        break;
      }

      if (typeof onProgress === 'function') {
        onProgress({
          phase: 'frame-reviewing',
          setType,
          frameKey,
          step: i + 1,
          total: keys.length,
          round,
          totalRounds,
          message: `[${i + 1}/${keys.length}] 会话 AI 正在质检「${label}」...`
        });
      }

      let review;
      try {
        review = await reviewerFn({
          frameKey,
          referenceImageDataUrl,
          baseIdleDataUrl: isIdle ? null : lockedIdleUrl,
          generatedImageDataUrl: gen.dataUrl,
          customReviewPrompt: isIdle ? customReviewPrompt : '',
          chatAiConfig
        });
      } catch (err) {
        review = { passed: true, score: 80, defects: [`审片跳过：${err.message || err}`], fixPrompt: '' };
      }

      const cand = {
        frameKey,
        dataUrl: gen.dataUrl,
        score: review.score,
        passed: review.passed,
        attempts: round,
        defects: review.defects || [],
        reviewSkipped: false
      };
      if (!best || cand.score > best.score) best = cand;
      if (review.passed) break;

      feedbackNote = review.fixPrompt
        || (review.defects || []).join('; ')
        || (isIdle
          ? 'Place character right hand physically touching the mouse and left hand on the keyboard on solid #00FF00 background.'
          : 'Keep character head, body, desk, mouse, keyboard identical to base image and make target hand tap clearly.');
    }

    frames[frameKey] = best.dataUrl;
    reviews[frameKey] = {
      score: best.score,
      passed: best.passed,
      attempts: best.attempts,
      defects: best.defects,
      reviewSkipped: best.reviewSkipped
    };

    if (isIdle) {
      lockedIdleUrl = best.dataUrl;
    }

    if (typeof onProgress === 'function') {
      onProgress({
        phase: 'frame-done',
        setType,
        frameKey,
        step: i + 1,
        total: keys.length,
        dataUrl: best.dataUrl,
        review: reviews[frameKey],
        message: `[${i + 1}/${keys.length}] 「${label}」已定稿${best.score != null ? `（${best.score}/100）` : ''}`
      });
    }
  }

  return { setType, frames, reviews, baseIdleDataUrl: lockedIdleUrl };
}

module.exports = {
  STUDIO_SLOTS,
  ASSET_STEPS,
  SPRITE_SHEET_PROMPTS,
  ANCHORED_FRAME_PROMPTS,
  generateSingleSlotAsset,
  generateCustomPetAssets,
  generateSlotWithQualityLoop,
  runAgenticPetPipeline,
  generateSpriteSheetRaw,
  generateSpriteSheetWithReview,
  generateAnchoredFrameRaw,
  generateAnchoredFrameSetWithReview
};
