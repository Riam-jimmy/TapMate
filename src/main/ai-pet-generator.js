const ASSET_STEPS = [
  {
    key: 'neutral',
    label: 'Q版乖巧坐姿基础立绘',
    prompt:
      'Convert this character into an adorable 2-head chibi desktop pet sitting upright facing forward, waist-up cute relaxed expression, matching the exact hair color, outfit and accessories of the reference image. Crisp anime cel-shaded lineart, isolated centered composition on a SOLID flat bright neon green background (#00FF00). No text, no watermark, no shadow on background, no props.'
  },
  {
    key: 'stretch',
    label: '高举双臂伸懒腰姿态',
    prompt:
      'Keep the exact same chibi character identity, hair, outfit and colors as the reference. Draw her raising both arms high overhead in a happy stretch, closed curved smiling eyes (>_< or ^w^), rosy cheeks, joyful relaxed mood. Solid flat bright green background (#00FF00), centered waist-up, no text, no shadow on background.'
  },
  {
    key: 'lifted',
    label: '被拎起悬空全身Q版',
    prompt:
      'Keep the exact same chibi character identity, hair, outfit and shoes as the reference. Full-body chibi dangling pose being lifted gently by the collar/back, tiny legs kicking slightly, flustered cute teary-eyed (> <) expression. Solid flat bright green background (#00FF00), centered full-body, no text, no watermark.'
  },
  {
    key: 'wallPeek',
    label: '屏幕右侧边缘探头扒墙姿态',
    prompt:
      'Keep the exact same chibi character identity, hair and outfit as the reference. Side-peeking chibi character holding onto a vertical edge on the right side of the frame (`x = right edge`), tilting head curiously to peek toward the left, both small matching hands gripping the right border cleanly. Solid flat bright green background (#00FF00), no text.'
  },
  {
    key: 'handMouse',
    label: '前景右手轻扶鼠标精灵',
    prompt:
      'Top-down diagonal close-up of ONLY ONE isolated chibi right hand and sleeve cuff matching the reference character outfit colors and cute cuff style, fingers gently curved to hold a mouse downward. Solid flat bright green background (#00FF00), crisp anime lineart, no face, no body, no mouse hardware.'
  },
  {
    key: 'handType',
    label: '前景左手敲击键盘精灵',
    prompt:
      'Top-down diagonal close-up of ONLY ONE isolated chibi left hand and sleeve cuff matching the reference character outfit colors and cute cuff style, relaxed open tapping hand angled toward bottom-right. Solid flat bright green background (#00FF00), crisp anime lineart, no face, no body, no keyboard.'
  }
];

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

async function generateWithGemini({ apiKey, endpoint, model, refImage, prompt }) {
  const safeModel = (model || 'gemini-2.5-flash-image').trim();
  const base = (endpoint || 'https://generativelanguage.googleapis.com').replace(/\/+$/, '');
  const url = `${base}/v1beta/models/${encodeURIComponent(safeModel)}:generateContent`;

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
            { text: prompt },
            { inlineData: { mimeType: refImage.mimeType, data: refImage.data } }
          ]
        }
      ],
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

  const parts = json?.candidates?.[0]?.content?.parts || [];
  for (const part of parts) {
    const inline = part.inlineData || part.inline_data;
    if (inline && inline.data) {
      const mime = inline.mimeType || inline.mime_type || 'image/png';
      return `data:${mime};base64,${inline.data}`;
    }
  }
  throw new Error('Gemini 响应中未包含图像数据，请确认所选模型支持图像输出');
}

async function generateWithOpenAI({ apiKey, endpoint, model, refImage, prompt }) {
  const base = (endpoint || 'https://api.openai.com/v1').replace(/\/+$/, '');
  const safeModel = (model || 'gpt-image-1').trim();
  const refBuf = Buffer.from(refImage.data, 'base64');
  const form = new FormData();
  form.append('model', safeModel);
  form.append('prompt', prompt);
  form.append('size', '1024x1024');
  form.append('image', new Blob([refBuf], { type: refImage.mimeType }), 'reference.png');

  let res = await fetch(`${base}/images/edits`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`
    },
    body: form
  });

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

async function generateCustomPetAssets({ referenceImageDataUrl, aiConfig = {}, onProgress = null }) {
  const apiKey = String(aiConfig.apiKey || '').trim();
  if (!apiKey) {
    throw new Error('请先在「AI 生图配置」标签页填写 API Key');
  }
  const provider = aiConfig.provider === 'openai' ? 'openai' : 'gemini';
  const refImage = parseBase64Image(referenceImageDataUrl);
  const images = {};

  for (let i = 0; i < ASSET_STEPS.length; i++) {
    const step = ASSET_STEPS[i];
    if (typeof onProgress === 'function') {
      onProgress({
        step: i + 1,
        total: ASSET_STEPS.length,
        key: step.key,
        label: step.label,
        status: 'generating'
      });
    }

    const args = {
      apiKey,
      endpoint: aiConfig.endpoint || '',
      model: aiConfig.model || '',
      refImage,
      prompt: step.prompt
    };
    const dataUrl = provider === 'openai'
      ? await generateWithOpenAI(args)
      : await generateWithGemini(args);

    images[step.key] = dataUrl;
    if (typeof onProgress === 'function') {
      onProgress({
        step: i + 1,
        total: ASSET_STEPS.length,
        key: step.key,
        label: step.label,
        status: 'done'
      });
    }
  }

  return { images };
}

module.exports = {
  ASSET_STEPS,
  generateCustomPetAssets
};
