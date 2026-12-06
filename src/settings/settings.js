(function () {
  const BUILTIN_PREVIEW = [
    { id: 'whale', name: '鲸鱼娘', builtin: true, avatar: '../../assets/characters/whale/neutral.png' },
    { id: 'starlight', name: '星光娘', builtin: true, avatar: '../../assets/characters/starlight/neutral.png' }
  ];

  let appState = { settings: {}, customCharacters: [] };
  let selectedRefDataUrl = null;
  let toastTimer = null;

  const $ = (id) => document.getElementById(id);

  function showToast(msg) {
    const el = $('toast');
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add('hidden'), 2600);
  }

  // 标签页切换
  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.nav-item').forEach((b) => b.classList.remove('active'));
      document.querySelectorAll('.tab-panel').forEach((p) => p.classList.remove('active'));
      btn.classList.add('active');
      $(`tab-${btn.dataset.tab}`).classList.add('active');
    });
  });

  async function initState() {
    appState = await window.settingsAPI.getState();
    renderGeneralSettings();
    renderRoster();
    renderAiSettings();
  }

  function renderGeneralSettings() {
    const s = appState.settings || {};
    const f = s.features || {};
    $('opt-autoLaunch').checked = Boolean(s.autoLaunch);
    $('opt-alwaysOnTop').checked = Boolean(s.alwaysOnTop);
    $('opt-clickThrough').checked = Boolean(s.clickThrough);
    $('opt-scale').value = String(s.scale || 1);

    $('feat-hyperTyping').checked = f.hyperTyping !== false;
    $('feat-keyEasterEggs').checked = f.keyEasterEggs !== false;
    $('feat-pokeAndLook').checked = f.pokeAndLook !== false;
    $('feat-feeding').checked = f.feeding !== false;
    $('feat-breakReminder').checked = f.breakReminder !== false;
    $('feat-visitorAndNightCap').checked = f.visitorAndNightCap !== false;
    $('feat-forceNightCap').checked = Boolean(f.forceNightCap);
  }

  function renderAiSettings() {
    const ai = appState.settings?.aiConfig || {};
    $('ai-provider').value = ai.provider || 'gemini';
    $('ai-endpoint').value = ai.endpoint || '';
    $('ai-model').value = ai.model || 'gemini-2.5-flash-image';
    $('ai-apikey').value = ai.apiKey || '';
  }

  function renderRoster() {
    const roster = $('pet-roster');
    roster.innerHTML = '';
    const activeId = appState.settings?.characterId || 'whale';

    const list = [
      ...BUILTIN_PREVIEW,
      ...(appState.customCharacters || []).map((c) => ({
        id: c.id,
        name: c.name,
        builtin: false,
        avatar: c.assets?.neutral || ''
      }))
    ];

    for (const item of list) {
      const card = document.createElement('div');
      card.className = `pet-card${activeId === item.id ? ' active' : ''}`;

      const top = document.createElement('div');
      top.className = 'pet-card-top';

      const img = document.createElement('img');
      img.className = 'pet-avatar';
      img.src = item.avatar;
      img.alt = item.name;

      const info = document.createElement('div');
      const title = document.createElement('div');
      title.className = 'pet-name';
      title.textContent = item.name;
      const tag = document.createElement('div');
      tag.className = 'pet-tag';
      tag.textContent = activeId === item.id ? '正在值班' : (item.builtin ? '内置角色' : '自定义宠物');

      info.appendChild(title);
      info.appendChild(tag);
      top.appendChild(img);
      top.appendChild(info);

      const actions = document.createElement('div');
      actions.className = 'pet-card-actions';

      const switchBtn = document.createElement('button');
      switchBtn.className = 'btn secondary';
      switchBtn.textContent = activeId === item.id ? '值班中' : '换班上岗';
      switchBtn.disabled = activeId === item.id;
      switchBtn.addEventListener('click', () => {
        window.settingsAPI.switchCharacter(item.id);
        appState.settings.characterId = item.id;
        renderRoster();
        showToast(`已切换为「${item.name}」`);
      });
      actions.appendChild(switchBtn);

      if (!item.builtin) {
        const delBtn = document.createElement('button');
        delBtn.className = 'btn danger';
        delBtn.textContent = '删除';
        delBtn.addEventListener('click', async () => {
          const res = await window.settingsAPI.deleteCustomCharacter(item.id);
          appState.customCharacters = res.customCharacters;
          appState.settings = res.settings;
          renderRoster();
          showToast(`已删除「${item.name}」`);
        });
        actions.appendChild(delBtn);
      }

      card.appendChild(top);
      card.appendChild(actions);
      roster.appendChild(card);
    }
  }

  async function saveGeneralPatch(patch) {
    appState = await window.settingsAPI.saveSettings(patch);
    showToast('设置已保存并实时同步');
  }

  $('opt-autoLaunch').addEventListener('change', (e) => saveGeneralPatch({ autoLaunch: e.target.checked }));
  $('opt-alwaysOnTop').addEventListener('change', (e) => saveGeneralPatch({ alwaysOnTop: e.target.checked }));
  $('opt-clickThrough').addEventListener('change', (e) => saveGeneralPatch({ clickThrough: e.target.checked }));
  $('opt-scale').addEventListener('change', (e) => saveGeneralPatch({ scale: parseFloat(e.target.value) || 1 }));

  const featureIds = [
    'hyperTyping',
    'keyEasterEggs',
    'pokeAndLook',
    'feeding',
    'breakReminder',
    'visitorAndNightCap',
    'forceNightCap'
  ];
  for (const key of featureIds) {
    $(`feat-${key}`).addEventListener('change', (e) => {
      saveGeneralPatch({ features: { [key]: e.target.checked } });
    });
  }

  document.querySelectorAll('[data-preview]').forEach((btn) => {
    btn.addEventListener('click', () => {
      window.settingsAPI.previewAction(btn.dataset.preview);
      showToast('已在桌宠窗口触发演示动作');
    });
  });

  // Tab 3: AI 配置保存
  $('btn-toggle-key').addEventListener('click', () => {
    const input = $('ai-apikey');
    const isPwd = input.type === 'password';
    input.type = isPwd ? 'text' : 'password';
    $('btn-toggle-key').textContent = isPwd ? '隐藏' : '显示';
  });

  $('btn-save-ai').addEventListener('click', async () => {
    await saveGeneralPatch({
      aiConfig: {
        provider: $('ai-provider').value,
        endpoint: $('ai-endpoint').value.trim(),
        model: $('ai-model').value.trim(),
        apiKey: $('ai-apikey').value.trim()
      }
    });
    showToast('AI 生图配置已保存到本机');
  });

  // --- 图片上传与颜色提取 ---
  function loadImageEl(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('图片加载失败'));
      img.src = src;
    });
  }

  function rgbToHex(r, g, b) {
    return (
      '#' +
      [r, g, b]
        .map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0'))
        .join('')
    );
  }

  function darkenHex(hex, factor = 0.45) {
    const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
    if (!m) return '#30385F';
    return rgbToHex(parseInt(m[1], 16) * factor, parseInt(m[2], 16) * factor, parseInt(m[3], 16) * factor);
  }

  function lightenHex(hex, amount = 0.72) {
    const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
    if (!m) return '#EBF5FF';
    const r = parseInt(m[1], 16);
    const g = parseInt(m[2], 16);
    const b = parseInt(m[3], 16);
    return rgbToHex(r + (255 - r) * amount, g + (255 - g) * amount, b + (255 - b) * amount);
  }

  function extractDominantColors(img) {
    const c = document.createElement('canvas');
    c.width = 96;
    c.height = 96;
    const ctx = c.getContext('2d');
    ctx.drawImage(img, 0, 0, 96, 96);
    const data = ctx.getImageData(0, 0, 96, 96).data;

    let bestBucket = null;
    let bestScore = -1;
    let accentBucket = null;
    let accentScore = -1;
    const buckets = new Map();

    for (let i = 0; i < data.length; i += 4) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const a = data[i + 3];
      if (a < 180) continue;
      const maxC = Math.max(r, g, b);
      const minC = Math.min(r, g, b);
      const sat = maxC - minC;
      // 跳过纯绿幕与过白/过灰背景
      if (g > 180 && r < 110 && b < 110) continue;
      if (maxC > 242 && sat < 20) continue;
      if (maxC < 32) continue;

      const key = `${Math.floor(r / 24)},${Math.floor(g / 24)},${Math.floor(b / 24)}`;
      const entry = buckets.get(key) || { r: 0, g: 0, b: 0, count: 0, satSum: 0 };
      entry.r += r;
      entry.g += g;
      entry.b += b;
      entry.count += 1;
      entry.satSum += sat;
      buckets.set(key, entry);
    }

    for (const entry of buckets.values()) {
      const avgSat = entry.satSum / entry.count;
      const score = entry.count * (1 + avgSat / 60);
      if (score > bestScore) {
        bestScore = score;
        bestBucket = entry;
      }
      if (avgSat > 45 && entry.count > 12 && entry !== bestBucket && score > accentScore) {
        accentScore = score;
        accentBucket = entry;
      }
    }

    const primary = bestBucket
      ? rgbToHex(bestBucket.r / bestBucket.count, bestBucket.g / bestBucket.count, bestBucket.b / bestBucket.count)
      : '#38BDF8';
    const bow = accentBucket
      ? rgbToHex(accentBucket.r / accentBucket.count, accentBucket.g / accentBucket.count, accentBucket.b / accentBucket.count)
      : '#F472B6';
    const sleeve = darkenHex(primary, 0.48);

    return { primary, sleeve, bow };
  }

  async function setReferenceImage(dataUrl, fileLabel = '已载入参考图') {
    selectedRefDataUrl = dataUrl;
    $('ref-preview').src = dataUrl;
    $('ref-preview').classList.remove('hidden');
    $('drop-placeholder').classList.add('hidden');
    $('ref-file-label').textContent = fileLabel;

    try {
      const img = await loadImageEl(dataUrl);
      const colors = extractDominantColors(img);
      $('char-primary-color').value = colors.primary;
      $('char-sleeve-color').value = colors.sleeve;
      $('char-bow-color').value = colors.bow;
      if (!$('char-name').value.trim()) {
        $('char-name').value = fileLabel.replace(/\.[^.]+$/, '').slice(0, 12) || '新桌宠';
      }
    } catch {
      // 忽略自动取色失败
    }
  }

  $('btn-pick-file').addEventListener('click', async () => {
    const picked = await window.settingsAPI.selectImageFile();
    if (picked?.dataUrl) {
      await setReferenceImage(picked.dataUrl, picked.fileName);
    }
  });

  const dropZone = $('drop-zone');
  dropZone.addEventListener('click', () => $('file-input').click());
  $('file-input').addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setReferenceImage(reader.result, file.name);
    reader.readAsDataURL(file);
  });

  dropZone.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropZone.classList.add('dragover');
  });
  dropZone.addEventListener('dragleave', () => dropZone.classList.remove('dragover'));
  dropZone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropZone.classList.remove('dragover');
    const file = e.dataTransfer?.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setReferenceImage(reader.result, file.name);
    reader.readAsDataURL(file);
  });

  // --- 纯 Canvas 自动去背 + Green Despill + 512x512(或256x256) 归一化 ---
  async function cutoutAndNormalize(dataUrl, { outSize = 512, rightFlush = false, stretchScaleX = 1, stretchScaleY = 1, tiltRad = 0, blushOverlay = false } = {}) {
    const img = await loadImageEl(dataUrl);
    const maxSide = 512;
    const scale = Math.min(maxSide / img.width, maxSide / img.height, 1);
    const w = Math.max(32, Math.round(img.width * scale));
    const h = Math.max(32, Math.round(img.height * scale));

    const work = document.createElement('canvas');
    work.width = w;
    work.height = h;
    const wCtx = work.getContext('2d', { willReadFrequently: true });
    wCtx.drawImage(img, 0, 0, w, h);

    const imgData = wCtx.getImageData(0, 0, w, h);
    const d = imgData.data;

    // 检查是否已有显著透明区域
    let transparentBorder = 0;
    for (let x = 0; x < w; x += 2) {
      if (d[x * 4 + 3] < 40) transparentBorder++;
    }

    if (transparentBorder < w * 0.2) {
      // 采样四角估计背景色
      const corners = [
        [2, 2],
        [w - 3, 2],
        [2, h - 3],
        [w - 3, h - 3]
      ];
      let bgR = 0;
      let bgG = 0;
      let bgB = 0;
      for (const [cx, cy] of corners) {
        const idx = (cy * w + cx) * 4;
        bgR += d[idx];
        bgG += d[idx + 1];
        bgB += d[idx + 2];
      }
      bgR /= 4;
      bgG /= 4;
      bgB /= 4;

      const isGreenScreen = bgG > 170 && bgG - bgR > 65 && bgG - bgB > 55;
      const distThresh = isGreenScreen ? 105 : 46;

      // 四边洪泛 BFS 去除背景连通域
      const visited = new Uint8Array(w * h);
      const queue = new Int32Array(w * h);
      let head = 0;
      let tail = 0;

      const pushIfBg = (px, py) => {
        const p = py * w + px;
        if (visited[p]) return;
        const idx = p * 4;
        if (d[idx + 3] < 20) {
          visited[p] = 1;
          queue[tail++] = p;
          return;
        }
        const dr = d[idx] - bgR;
        const dg = d[idx + 1] - bgG;
        const db = d[idx + 2] - bgB;
        const dist = Math.hypot(dr, dg, db);
        const greenLike = isGreenScreen && d[idx + 1] > 120 && d[idx + 1] - Math.max(d[idx], d[idx + 2]) > 28;
        if (dist < distThresh || greenLike) {
          visited[p] = 1;
          queue[tail++] = p;
        }
      };

      for (let x = 0; x < w; x++) {
        pushIfBg(x, 0);
        pushIfBg(x, h - 1);
      }
      for (let y = 0; y < h; y++) {
        pushIfBg(0, y);
        pushIfBg(w - 1, y);
      }

      while (head < tail) {
        const p = queue[head++];
        const idx = p * 4;
        d[idx + 3] = 0;
        const px = p % w;
        const py = (p - px) / w;
        if (px > 0) pushIfBg(px - 1, py);
        if (px + 1 < w) pushIfBg(px + 1, py);
        if (py > 0) pushIfBg(px, py - 1);
        if (py + 1 < h) pushIfBg(px, py + 1);
      }

      // 对绿幕模式执行 Despill 去绿边
      if (isGreenScreen) {
        for (let p = 0; p < w * h; p++) {
          const idx = p * 4;
          if (d[idx + 3] === 0) continue;
          const rbMax = Math.max(d[idx], d[idx + 2]);
          if (d[idx + 1] > rbMax + 18) {
            d[idx + 1] = Math.round(rbMax + 10);
          }
        }
      }
      wCtx.putImageData(imgData, 0, 0);
    }

    // 计算非透明内容包围盒
    let minX = w;
    let minY = h;
    let maxX = 0;
    let maxY = 0;
    const cleanData = wCtx.getImageData(0, 0, w, h).data;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (cleanData[(y * w + x) * 4 + 3] > 20) {
          if (x < minX) minX = x;
          if (y < minY) minY = y;
          if (x > maxX) maxX = x;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (maxX <= minX || maxY <= minY) {
      minX = 0;
      minY = 0;
      maxX = w - 1;
      maxY = h - 1;
    }

    const cropW = maxX - minX + 1;
    const cropH = maxY - minY + 1;
    const out = document.createElement('canvas');
    out.width = outSize;
    out.height = outSize;
    const oCtx = out.getContext('2d');

    const fitScale = Math.min((outSize * 0.86) / cropW, (outSize * 0.89) / cropH);
    const dw = cropW * fitScale * stretchScaleX;
    const dh = cropH * fitScale * stretchScaleY;
    const half = outSize / 2;

    oCtx.save();
    if (rightFlush) {
      oCtx.translate(outSize - dw / 2, half + outSize * 0.01);
    } else {
      oCtx.translate(half, half + outSize * 0.02);
    }
    if (tiltRad) oCtx.rotate(tiltRad);
    oCtx.drawImage(work, minX, minY, cropW, cropH, -dw / 2, -dh / 2, dw, dh);
    if (blushOverlay) {
      oCtx.fillStyle = 'rgba(251, 113, 133, 0.28)';
      oCtx.beginPath();
      oCtx.ellipse(-55, -18, 28, 16, 0, 0, Math.PI * 2);
      oCtx.ellipse(55, -18, 28, 16, 0, 0, Math.PI * 2);
      oCtx.fill();
    }
    oCtx.restore();

    return out.toDataURL('image/png');
  }

  // 根据主题色自动绘制适配 SHARED_HAND_SPRITES 的高精度 Q 版手部精灵
  function synthesizeHandSprite(kind, { sleeveMain, bowColor, outline = '#273152' }) {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d');
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const drawSleeveAndCuff = (startX, startY, endX, endY, angleRad) => {
      ctx.save();
      // 主袖管
      ctx.beginPath();
      ctx.moveTo(startX - 38, startY + 26);
      ctx.lineTo(endX - 44, endY + 28);
      ctx.lineTo(endX + 44, endY - 28);
      ctx.lineTo(startX + 38, startY - 26);
      ctx.closePath();
      ctx.fillStyle = sleeveMain;
      ctx.fill();
      ctx.lineWidth = 7;
      ctx.strokeStyle = outline;
      ctx.stroke();

      // 白色花边袖口
      ctx.translate(endX, endY);
      ctx.rotate(angleRad);
      ctx.fillStyle = '#FFFFFF';
      for (let i = -38; i <= 38; i += 19) {
        ctx.beginPath();
        ctx.arc(i, 6, 12, 0, Math.PI * 2);
        ctx.fill();
        ctx.lineWidth = 4;
        ctx.strokeStyle = outline;
        ctx.stroke();
      }

      // 蝴蝶结饰品
      ctx.fillStyle = bowColor;
      ctx.strokeStyle = outline;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(0, -14);
      ctx.lineTo(-22, -26);
      ctx.lineTo(-18, -4);
      ctx.closePath();
      ctx.moveTo(0, -14);
      ctx.lineTo(22, -26);
      ctx.lineTo(18, -4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, -14, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    };

    const drawCuteHand = (cx, cy, angleRad, palmW, palmH) => {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(angleRad);
      ctx.fillStyle = '#FFE8DD';
      ctx.strokeStyle = outline;
      ctx.lineWidth = 6.5;

      // 掌心
      ctx.beginPath();
      ctx.ellipse(0, 0, palmW, palmH, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // 五根软萌圆润手指
      const fingerAngles = [-0.62, -0.25, 0.08, 0.42, 0.85];
      const fingerLens = [26, 34, 38, 33, 24];
      for (let i = 0; i < 5; i++) {
        ctx.save();
        ctx.translate(Math.sin(fingerAngles[i]) * (palmW * 0.65), palmH * 0.45);
        ctx.rotate(fingerAngles[i] * 0.35);
        ctx.beginPath();
        ctx.roundRect(-9, -6, 18, fingerLens[i], 9);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
      ctx.restore();
    };

    if (kind === 'mouse') {
      // 对齐 SHARED_HAND_SPRITES.mouse: pivot(178,44), palm(98,200), sleeveCap a(141,31) b(236,100)
      drawCuteHand(98, 178, 0.12, 40, 34);
      drawSleeveAndCuff(188, 65, 134, 128, -0.62);
    } else {
      // 对齐 SHARED_HAND_SPRITES.type: pivot(71,40), palm(164,184), sleeveCap a(102,25) b(20,96)
      drawCuteHand(160, 176, -0.14, 39, 32);
      drawSleeveAndCuff(62, 60, 118, 126, 0.68);
    }
    return c.toDataURL('image/png');
  }

  function buildThemeFromInputs() {
    const primary = $('char-primary-color').value || '#38BDF8';
    const sleeveMain = $('char-sleeve-color').value || '#30385F';
    const bowColor = $('char-bow-color').value || '#F472B6';
    return {
      deskTop: lightenHex(primary, 0.86),
      deskEdge: lightenHex(primary, 0.62),
      deskOutline: '#2B3A67',
      keyboardBody: darkenHex(sleeveMain, 0.92),
      keyboardTrim: primary,
      keycapIdle: '#F8FAFF',
      keycapIdleBorder: lightenHex(primary, 0.45),
      keycapActive: primary,
      keycapGlow: `${primary}B5`,
      mousepad: lightenHex(primary, 0.72),
      mousepadBorder: primary,
      mouseBody: '#FFFFFF',
      mouseAccent: primary,
      mouseOutline: '#2B3A67',
      sleeveMain,
      sleeveLight: lightenHex(sleeveMain, 0.2),
      sleeveDark: darkenHex(sleeveMain, 0.65),
      sleeveGold: '#D8B979',
      sleeveTrim: '#E2E8F0',
      laceColor: '#FFFFFF',
      laceShade: '#E2E8F0',
      bowColor,
      rightClickColor: bowColor,
      rightClickGlow: window.TapMateArmRecolor
        ? window.TapMateArmRecolor.hexToRgba(bowColor, 0.34)
        : 'rgba(244, 114, 182, 0.34)',
      skin: '#FFE8DD',
      skinShade: '#F6BEB2',
      outline: '#273152',
      particleType: 'sparkle',
      particleColors: [primary, bowColor, '#FDE68A', '#FFFFFF']
    };
  }

  async function synthesizeFullArmsFromTemplate(theme) {
    const recolor = window.TapMateArmRecolor;
    if (!recolor || typeof recolor.recolorWhaleArmBuffer !== 'function') {
      return {};
    }
    const templates = [
      { key: 'armMouseIdle', kind: 'mouse_idle', src: '../../assets/characters/whale/arm_mouse_idle.png' },
      { key: 'armMouseClick', kind: 'mouse_click', src: '../../assets/characters/whale/arm_mouse_click.png' },
      { key: 'armTypeHover', kind: 'type_hover', src: '../../assets/characters/whale/arm_type_hover.png' },
      { key: 'armTypeTap', kind: 'type_tap', src: '../../assets/characters/whale/arm_type_tap.png' }
    ];
    try {
      const result = {};
      for (const tpl of templates) {
        const img = await loadImageEl(tpl.src);
        const w = img.width || 512;
        const h = img.height || 512;
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        const ctx = c.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(img, 0, 0, w, h);
        const imgData = ctx.getImageData(0, 0, w, h);
        recolor.recolorWhaleArmBuffer(imgData.data, w, h, {
          sleeveMain: theme.sleeveMain,
          bowColor: theme.bowColor,
          primary: theme.mouseAccent || '#38BDF8',
          kind: tpl.kind
        });
        ctx.putImageData(imgData, 0, 0);
        result[tpl.key] = c.toDataURL('image/png');
      }
      return result;
    } catch {
      return {};
    }
  }

  // 进度回调监听
  window.settingsAPI.onAiProgress((info) => {
    $('progress-box').classList.remove('hidden');
    const pct = Math.round((info.step / info.total) * 100);
    $('progress-text').textContent = `AI 精绘进度 (${info.step}/${info.total})：${info.label}${info.status === 'done' ? ' ✓' : '...'}`;
    $('progress-bar').style.width = `${pct}%`;
  });

  $('btn-generate').addEventListener('click', async () => {
    if (!selectedRefDataUrl) {
      showToast('请先选择或拖入一张参考角色图片');
      return;
    }

    const genMode = document.querySelector('input[name="gen-mode"]:checked')?.value || 'local';
    const name = $('char-name').value.trim() || '新桌宠';
    const greeting = $('char-greeting').value.trim() || `${name} 来陪你工作啦~`;
    const theme = buildThemeFromInputs();
    const btn = $('btn-generate');
    btn.disabled = true;

    try {
      let images = {};

      if (genMode === 'local') {
        $('progress-box').classList.remove('hidden');
        $('progress-text').textContent = '正在执行智能去背与Q版动作合成...';
        $('progress-bar').style.width = '45%';

        const neutral = await cutoutAndNormalize(selectedRefDataUrl);
        const stretch = await cutoutAndNormalize(selectedRefDataUrl, {
          stretchScaleX: 1.05,
          stretchScaleY: 0.96,
          blushOverlay: true
        });
        const stretch3 = await cutoutAndNormalize(selectedRefDataUrl, {
          stretchScaleX: 1.08,
          stretchScaleY: 0.93,
          blushOverlay: true
        });
        const lifted = await cutoutAndNormalize(selectedRefDataUrl, {
          stretchScaleX: 0.94,
          stretchScaleY: 1.05,
          tiltRad: 0.06
        });
        const wallPeek = await cutoutAndNormalize(selectedRefDataUrl, { rightFlush: true });
        const handMouse = synthesizeHandSprite('mouse', theme);
        const handType = synthesizeHandSprite('type', theme);
        const fullArms = await synthesizeFullArmsFromTemplate(theme);

        images = {
          neutral,
          neutralArmless: neutral,
          stretch,
          stretch1: neutral,
          stretch3,
          lifted,
          wallPeek,
          handMouse,
          handType,
          ...fullArms
        };
        $('progress-bar').style.width = '100%';
        $('progress-text').textContent = '本地极速生成完成 ✓';
      } else {
        const rawResult = await window.settingsAPI.generateAiAssets({
          referenceImageDataUrl: selectedRefDataUrl,
          aiConfig: {
            provider: $('ai-provider').value,
            endpoint: $('ai-endpoint').value.trim(),
            model: $('ai-model').value.trim(),
            apiKey: $('ai-apikey').value.trim()
          }
        });
        $('progress-text').textContent = 'AI 原画生成完成，正在自动绿幕抠图与归一化...';
        const raw = rawResult.images;
        const neutral = await cutoutAndNormalize(raw.neutral);
        const stretch = raw.stretch ? await cutoutAndNormalize(raw.stretch) : neutral;
        const lifted = raw.lifted ? await cutoutAndNormalize(raw.lifted) : neutral;
        const wallPeek = raw.wallPeek ? await cutoutAndNormalize(raw.wallPeek, { rightFlush: true }) : await cutoutAndNormalize(raw.neutral, { rightFlush: true });
        const handMouse = raw.handMouse ? await cutoutAndNormalize(raw.handMouse, { outSize: 256 }) : synthesizeHandSprite('mouse', theme);
        const handType = raw.handType ? await cutoutAndNormalize(raw.handType, { outSize: 256 }) : synthesizeHandSprite('type', theme);
        const fullArms = await synthesizeFullArmsFromTemplate(theme);

        images = {
          neutral,
          neutralArmless: neutral,
          stretch,
          stretch1: neutral,
          stretch3: stretch,
          lifted,
          wallPeek,
          handMouse,
          handType,
          ...fullArms
        };
      }

      $('gen-prev-neutral').src = images.neutral;
      $('gen-prev-hand').src = images.armMouseIdle || images.handMouse;
      $('gen-prev-wall').src = images.wallPeek;
      $('generated-preview-section').classList.remove('hidden');

      const charId = `pet_${Date.now().toString(36)}`;
      const res = await window.settingsAPI.saveCustomCharacter({
        id: charId,
        name,
        greeting,
        farewell: `${name} 先休息咯~`,
        theme,
        images,
        activateImmediately: true
      });

      appState.customCharacters = res.customCharacters;
      appState.settings = res.settings;
      renderRoster();
      showToast(`「${name}」已生成并切换上岗！`);
    } catch (err) {
      showToast(`生成失败：${err.message || err}`);
      $('progress-text').textContent = `失败：${err.message || err}`;
    } finally {
      btn.disabled = false;
    }
  });

  initState().catch((err) => {
    console.error('[Settings Init Error]', err);
    showToast('设置面板加载失败，请检查控制台日志');
  });
})();
