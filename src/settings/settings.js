(function () {
  const BUILTIN_PREVIEW = [
    { id: 'whale', name: '鲸鱼娘', builtin: true, avatar: '../../assets/characters/whale/neutral.png' },
    { id: 'starlight', name: '星光娘', builtin: true, avatar: '../../assets/characters/starlight/neutral.png' }
  ];

  const StudioPreview = window.TapMateStudioPreview;
  const SLOT_DEFINITIONS = StudioPreview ? StudioPreview.SLOT_DEFINITIONS : [];

  let appState = { settings: {}, customCharacters: [], appVersion: '1.0.0', isPortable: false };
  let selectedRefDataUrl = null;
  let toastTimer = null;

  // 工坊 v3.1 草稿状态
  let primaryMode = 'auto'; // 'auto' | 'rig' | 'classic'
  let studioMode = 'ai'; // 'ai' | 'manual'
  let previewMode = 'idle'; // 'idle' | 'typing' | 'clicking' | 'blink'
  let refValidationState = null;
  let bodyOffsetY = 0;
  let bodyScale = 1.0;
  let leftArmDx = 0;
  let leftArmDy = 0;
  let leftArmScale = 1.0;
  let rightArmDx = 0;
  let rightArmDy = 0;
  let rightArmScale = 1.0;
  let bodyMetrics = null;
  let lastBodyCheck = null;
  let pendingUploadSlotKey = null;
  let lastPreviewUpdateAt = performance.now();
  let previewTime = 0;

  const draftSlots = {}; // { [key]: { dataUrl, imgEl, note, busy, statusText } }
  let derivedClick = { dataUrl: null, imgEl: null };

  // 自动更新状态
  let latestUpdateInfo = null;
  let downloadedUpdatePath = null;

  const $ = (id) => document.getElementById(id);

  function showToast(msg) {
    const el = $('toast');
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add('hidden'), 2800);
  }

  function switchToTab(tabName) {
    document.querySelectorAll('.nav-item').forEach((b) => {
      b.classList.toggle('active', b.dataset.tab === tabName);
    });
    document.querySelectorAll('.tab-panel').forEach((p) => {
      p.classList.toggle('active', p.id === `tab-${tabName}`);
    });
  }

  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.addEventListener('click', () => switchToTab(btn.dataset.tab));
  });

  async function initState() {
    appState = await window.settingsAPI.getState();
    renderGeneralSettings();
    renderRoster();
    renderAiSettings();
    renderUpdaterInfo();
    switchStudioPrimaryMode(primaryMode);
    updateCommitGate();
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

    $('opt-autoCheckUpdate').checked = s.autoCheckUpdate !== false;
    $('opt-updateMirror').value = s.updateMirror || '';
  }

  function renderUpdaterInfo() {
    const ver = appState.appVersion || '1.0.0';
    const modeText = appState.isPortable ? '便携版' : '安装版';
    $('update-version-badge').textContent = `当前版本 v${ver} (${modeText})`;
  }

  function renderAiSettings() {
    const s = appState.settings || {};
    const profiles = Array.isArray(s.aiProfiles) ? s.aiProfiles : [];

    const imgSelect = $('active-image-ai-select');
    const chatSelect = $('active-chat-ai-select');
    if (imgSelect && chatSelect) {
      const fillSelect = (sel, activeId, role) => {
        sel.innerHTML = '';
        const candidates = profiles.filter((p) => p.capability === 'both' || p.capability === role);
        const emptyOpt = document.createElement('option');
        emptyOpt.value = '';
        emptyOpt.textContent = candidates.length ? '-- 请选择或留空禁用 --' : '尚未保存可用配置，请在下方新增';
        sel.appendChild(emptyOpt);
        for (const p of candidates) {
          const opt = document.createElement('option');
          opt.value = p.id;
          opt.textContent = `${p.name} (${p.provider} · ${p.model})`;
          sel.appendChild(opt);
        }
        sel.value = activeId && candidates.some((c) => c.id === activeId) ? activeId : '';
      };
      fillSelect(imgSelect, s.activeImageAiId, 'image');
      fillSelect(chatSelect, s.activeChatAiId, 'chat');
    }

    const listEl = $('ai-profiles-list');
    if (listEl) {
      listEl.innerHTML = '';
      if (profiles.length === 0) {
        listEl.innerHTML = '<div class="hint-text">尚未保存任何 AI 配置，请在下方填写并点击「💾 保存到 AI 库」。</div>';
      } else {
        const capLabels = { both: '🌟 全能', image: '🎨 仅生图', chat: '🧠 仅校验/识骨' };
        for (const p of profiles) {
          const isImg = s.activeImageAiId === p.id;
          const isChat = s.activeChatAiId === p.id;
          const card = document.createElement('div');
          card.className = `ai-profile-card${isImg || isChat ? ' active-role' : ''}`;
          const roleTags = [isImg ? '🎨 生图中' : '', isChat ? '🧠 校验中' : ''].filter(Boolean).join(' · ');
          card.innerHTML = `
            <div class="ai-profile-head">
              <span class="ai-profile-name">${p.name}</span>
              <span class="ver-badge">${roleTags || (capLabels[p.capability] || '全能')}</span>
            </div>
            <div class="ai-profile-meta">${p.provider} · ${p.model}${p.endpoint ? ` · ${p.endpoint}` : ''}</div>
            <div class="ai-profile-actions">
              <button type="button" class="btn secondary btn-xs" data-prof-edit="${p.id}">编辑</button>
              ${(p.capability === 'both' || p.capability === 'image') ? `<button type="button" class="btn secondary btn-xs" data-prof-use-img="${p.id}">设为生图</button>` : ''}
              ${(p.capability === 'both' || p.capability === 'chat') ? `<button type="button" class="btn secondary btn-xs" data-prof-use-chat="${p.id}">设为校验</button>` : ''}
              <button type="button" class="btn danger btn-xs" data-prof-del="${p.id}">删除</button>
            </div>
          `;
          listEl.appendChild(card);
        }
      }
    }

    // 同步工坊顶部双 AI 状态徽章
    const activeImg = resolveClientAiConfig('image');
    const activeChat = resolveClientAiConfig('chat');
    if ($('badge-active-image-ai')) {
      $('badge-active-image-ai').textContent = activeImg.apiKey
        ? `🎨 生图：${activeImg.name || activeImg.model}`
        : '🎨 生图：未配置 Key';
    }
    if ($('badge-active-chat-ai')) {
      $('badge-active-chat-ai').textContent = activeChat.apiKey
        ? `🧠 校验：${activeChat.name || activeChat.model}`
        : '🧠 校验：未配置（跳过自动打分）';
    }

    // 如果当前表单为空，回填当前遗留或首个配置
    if ($('ai-profile-id') && !$('ai-profile-id').value && !$('ai-apikey').value) {
      const first = profiles[0] || s.aiConfig || {};
      $('ai-profile-name').value = first.name || '';
      $('ai-profile-capability').value = first.capability || 'both';
      $('ai-provider').value = first.provider || 'gemini';
      $('ai-endpoint').value = first.endpoint || '';
      $('ai-model').value = first.model || 'gemini-2.5-flash-image';
      $('ai-apikey').value = first.apiKey || '';
    }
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
        renderMode: c.renderMode || 'sprites',
        avatar: c.assets?.neutral || c.assets?.neutralArmless || c.assets?.rigSource || ''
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
      const typeLabel = item.builtin ? '内置角色' : (item.renderMode === 'rig2d' ? '🦴 2D骨骼宠' : '自定义多图');
      tag.textContent = activeId === item.id ? `正在值班 · ${typeLabel}` : typeLabel;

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
        if (item.renderMode === 'rig2d') {
          const editBtn = document.createElement('button');
          editBtn.className = 'btn secondary';
          editBtn.textContent = '✏️ 编辑';
          editBtn.addEventListener('click', () => {
            switchStudioPrimaryMode('rig');
            rigController?.loadCustomCharacter(item.id);
          });
          actions.appendChild(editBtn);
        }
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
  $('opt-autoCheckUpdate').addEventListener('change', (e) => saveGeneralPatch({ autoCheckUpdate: e.target.checked }));
  $('btn-save-mirror').addEventListener('click', () => {
    saveGeneralPatch({ updateMirror: $('opt-updateMirror').value.trim() });
  });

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

  // --- 内置更新器 UI 逻辑 ---
  async function handleCheckUpdate() {
    const btn = $('btn-check-update');
    btn.disabled = true;
    $('update-status-text').textContent = '正在连接 GitHub Releases 检查最新版本...';
    $('btn-download-update').classList.add('hidden');
    $('btn-install-update').classList.add('hidden');
    $('update-notes-box').classList.add('hidden');

    try {
      const mirrorPrefix = $('opt-updateMirror').value.trim();
      const info = await window.settingsAPI.checkUpdate({ mirrorPrefix });
      latestUpdateInfo = info;
      downloadedUpdatePath = null;

      if (info.hasUpdate) {
        $('update-status-text').textContent = `发现新版本 v${info.latestVersion}（当前 v${info.currentVersion}）${info.asset ? ` · 匹配安装包：${info.asset.name}` : ' · 请打开发布页手动下载'}`;
        if (info.releaseNotes) {
          $('update-notes-box').textContent = info.releaseNotes;
          $('update-notes-box').classList.remove('hidden');
        }
        if (info.asset) {
          $('btn-download-update').classList.remove('hidden');
          $('btn-download-update').disabled = false;
        }
      } else {
        $('update-status-text').textContent = `当前已是最新版本 v${info.currentVersion} 🎉`;
      }
    } catch (err) {
      $('update-status-text').textContent = `检查更新失败：${err.message || err}`;
      showToast(`检查更新失败：${err.message || err}`);
    } finally {
      btn.disabled = false;
    }
  }

  $('btn-check-update').addEventListener('click', handleCheckUpdate);

  $('btn-download-update').addEventListener('click', async () => {
    if (!latestUpdateInfo?.asset) return;
    $('btn-download-update').disabled = true;
    $('update-progress-box').classList.remove('hidden');
    $('update-progress-bar').style.width = '0%';
    $('update-progress-text').textContent = `正在下载 ${latestUpdateInfo.asset.name}...`;

    try {
      const mirrorPrefix = $('opt-updateMirror').value.trim();
      const res = await window.settingsAPI.downloadUpdate({
        asset: latestUpdateInfo.asset,
        mirrorPrefix
      });
      downloadedUpdatePath = res.filePath;
      $('update-progress-bar').style.width = '100%';
      $('update-progress-text').textContent = `下载完成：${res.fileName} ✓`;
      $('update-status-text').textContent = `更新包已就绪，点击「立即安装新版」即可${appState.isPortable ? '打开文件夹替换' : '自动启动安装程序'}`;
      $('btn-install-update').classList.remove('hidden');
      showToast('更新包下载完成！');
    } catch (err) {
      $('update-progress-text').textContent = `下载失败：${err.message || err}`;
      showToast(`下载失败：${err.message || err}`);
      $('btn-download-update').disabled = false;
    }
  });

  $('btn-install-update').addEventListener('click', async () => {
    if (!downloadedUpdatePath) return;
    try {
      const res = await window.settingsAPI.installUpdate({ filePath: downloadedUpdatePath });
      if (res?.mode === 'portable') {
        showToast('已在文件管理器定位新版便携包，关闭当前窗口后替换运行即可');
      } else {
        showToast('正在启动安装程序并退出 TapMate...');
      }
    } catch (err) {
      showToast(`启动安装失败：${err.message || err}`);
    }
  });

  $('btn-open-release').addEventListener('click', async () => {
    const url = latestUpdateInfo?.htmlUrl || 'https://github.com/Riam-jimmy/TapMate/releases';
    try {
      await window.settingsAPI.openReleasePage(url);
    } catch (err) {
      showToast(err.message || '打开页面失败');
    }
  });

  window.settingsAPI.onUpdateProgress((info) => {
    $('update-progress-box').classList.remove('hidden');
    const pct = Math.max(0, Math.min(100, info.percent || 0));
    $('update-progress-bar').style.width = `${pct}%`;
    const mbDone = ((info.transferred || 0) / (1024 * 1024)).toFixed(1);
    const mbTotal = ((info.total || 0) / (1024 * 1024)).toFixed(1);
    $('update-progress-text').textContent = `正在下载 (${pct}%)：${mbDone} MB / ${mbTotal} MB`;
  });

  window.settingsAPI.onFocusUpdate(() => {
    switchToTab('general');
    $('update-card').scrollIntoView({ behavior: 'smooth', block: 'center' });
    handleCheckUpdate();
  });

  // Tab 3: 多 AI 配置中心交互
  function fillAiFormFromProfile(p = {}) {
    $('ai-profile-id').value = p.id || '';
    $('ai-profile-name').value = p.name || '';
    $('ai-profile-capability').value = p.capability || 'both';
    $('ai-provider').value = p.provider || 'gemini';
    $('ai-endpoint').value = p.endpoint || '';
    $('ai-model').value = p.model || '';
    $('ai-apikey').value = p.apiKey || '';
    $('ai-form-title').textContent = p.id ? `编辑 AI 配置：${p.name || p.id}` : '新增 AI 配置';
    $('ai-test-result').classList.add('hidden');
  }

  function readAiProfileForm() {
    return {
      id: $('ai-profile-id').value.trim() || undefined,
      name: $('ai-profile-name').value.trim(),
      capability: $('ai-profile-capability').value,
      provider: $('ai-provider').value,
      endpoint: $('ai-endpoint').value.trim(),
      model: $('ai-model').value.trim(),
      apiKey: $('ai-apikey').value.trim()
    };
  }

  $('btn-goto-ai-tab')?.addEventListener('click', () => switchToTab('ai'));

  $('active-image-ai-select')?.addEventListener('change', async (e) => {
    const res = await window.settingsAPI.setActiveAiProfile({ role: 'image', profileId: e.target.value || null });
    appState.settings = res.settings;
    renderAiSettings();
    showToast('已更新「当前生图 AI」');
  });

  $('active-chat-ai-select')?.addEventListener('change', async (e) => {
    const res = await window.settingsAPI.setActiveAiProfile({ role: 'chat', profileId: e.target.value || null });
    appState.settings = res.settings;
    renderAiSettings();
    showToast('已更新「当前会话 / 校验 AI」');
  });

  $('btn-new-ai-profile')?.addEventListener('click', () => {
    fillAiFormFromProfile({});
    $('ai-profile-name').focus();
  });

  $('ai-profiles-list')?.addEventListener('click', async (e) => {
    const editBtn = e.target.closest('[data-prof-edit]');
    if (editBtn) {
      const p = (appState.settings?.aiProfiles || []).find((x) => x.id === editBtn.dataset.profEdit);
      if (p) fillAiFormFromProfile(p);
      return;
    }
    const imgBtn = e.target.closest('[data-prof-use-img]');
    if (imgBtn) {
      const res = await window.settingsAPI.setActiveAiProfile({ role: 'image', profileId: imgBtn.dataset.profUseImg });
      appState.settings = res.settings;
      renderAiSettings();
      showToast('已设为当前生图 AI');
      return;
    }
    const chatBtn = e.target.closest('[data-prof-use-chat]');
    if (chatBtn) {
      const res = await window.settingsAPI.setActiveAiProfile({ role: 'chat', profileId: chatBtn.dataset.profUseChat });
      appState.settings = res.settings;
      renderAiSettings();
      showToast('已设为当前会话/校验 AI');
      return;
    }
    const delBtn = e.target.closest('[data-prof-del]');
    if (delBtn) {
      const id = delBtn.dataset.profDel;
      const res = await window.settingsAPI.deleteAiProfile(id);
      appState.settings = res.settings;
      if ($('ai-profile-id').value === id) fillAiFormFromProfile({});
      renderAiSettings();
      showToast('已删除该 AI 配置');
    }
  });

  $('btn-toggle-key').addEventListener('click', () => {
    const input = $('ai-apikey');
    const isPwd = input.type === 'password';
    input.type = isPwd ? 'text' : 'password';
    $('btn-toggle-key').textContent = isPwd ? '隐藏' : '显示';
  });

  $('btn-test-ai-profile')?.addEventListener('click', async () => {
    const box = $('ai-test-result');
    box.classList.remove('hidden');
    box.textContent = '⏳ 正在测试接口连通性与 Key 鉴权...';
    const profile = readAiProfileForm();
    const res = await window.settingsAPI.testAiProfile(profile);
    box.textContent = res.ok ? `✅ ${res.message}` : `❌ ${res.message}`;
  });

  $('btn-save-ai').addEventListener('click', async () => {
    const profile = readAiProfileForm();
    if (!profile.apiKey) {
      showToast('请填写 API Key');
      return;
    }
    const res = await window.settingsAPI.upsertAiProfile(profile);
    appState.settings = res.settings;
    fillAiFormFromProfile(res.profile);
    renderAiSettings();
    showToast(`已保存 AI 配置「${res.profile.name}」`);
  });

  // --- 图片工具：加载、取色与通用绿幕抠像 ---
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

  function buildThemeFromInputs() {
    const primary = $('char-primary-color').value || '#38BDF8';
    const sleeveMain = $('char-sleeve-color').value || '#30385F';
    const bowColor = $('char-bow-color').value || '#F472B6';
    const rightClickGlow = window.TapMateArmRecolor
      ? window.TapMateArmRecolor.hexToRgba(bowColor, 0.34)
      : 'rgba(244, 114, 182, 0.34)';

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
      rightClickGlow,
      skin: '#FFE8DD',
      skinShade: '#F6BEB2',
      outline: '#273152',
      particleType: 'sparkle',
      particleColors: [primary, bowColor, '#FDE68A', '#FFFFFF']
    };
  }

  async function cutoutAndNormalize(dataUrl, { outSize = 512, rightFlush = false, paddingRatio = 0.86 } = {}) {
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

    let transparentBorder = 0;
    for (let x = 0; x < w; x += 2) {
      if (d[x * 4 + 3] < 40) transparentBorder++;
    }

    if (transparentBorder < w * 0.2) {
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

      if (isGreenScreen) {
        for (let p = 0; p < w * h; p++) {
          const idx = p * 4;
          if (d[idx + 3] === 0) continue;
          const rbMax = Math.max(d[idx], d[idx + 2]);
          if (d[idx + 1] > rbMax + 16) {
            d[idx + 1] = Math.round(rbMax + 6);
          }
        }
      }
      wCtx.putImageData(imgData, 0, 0);
    }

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

    const fitScale = Math.min((outSize * paddingRatio) / cropW, (outSize * (paddingRatio + 0.02)) / cropH);
    const dw = cropW * fitScale;
    const dh = cropH * fitScale;
    const half = outSize / 2;

    oCtx.save();
    if (rightFlush) {
      oCtx.translate(outSize - dw / 2, half + outSize * 0.01);
    } else {
      oCtx.translate(half, half);
    }
    oCtx.drawImage(work, minX, minY, cropW, cropH, -dw / 2, -dh / 2, dw, dh);
    oCtx.restore();

    return out.toDataURL('image/png');
  }

  // --- 工坊 v2.2 槽位状态管理 ---
  async function setSlotImageFromRaw(slotKey, rawDataUrl) {
    const isArm = slotKey.startsWith('arm');
    const cleanDataUrl = await cutoutAndNormalize(rawDataUrl, {
      outSize: 512,
      rightFlush: slotKey === 'wallPeek',
      paddingRatio: isArm ? 0.80 : 0.86
    });
    const imgEl = await loadImageEl(cleanDataUrl);
    draftSlots[slotKey] = {
      ...(draftSlots[slotKey] || {}),
      dataUrl: cleanDataUrl,
      imgEl,
      busy: false,
      statusText: '✓ 已就绪'
    };

    if (slotKey === 'armMouseIdle' && StudioPreview) {
      await refreshDerivedClick();
    }
    if (slotKey === 'neutralArmless' && StudioPreview) {
      updateBodyMetricsFromImg(imgEl);
    }
    renderSlotCards();
    updateCommitGate();
  }

  function updateBodyMetricsFromImg(imgEl) {
    if (!imgEl || !StudioPreview) {
      bodyMetrics = null;
      refreshBodyCheck();
      return;
    }
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(imgEl, 0, 0, 512, 512);
    const data = ctx.getImageData(0, 0, 512, 512).data;
    bodyMetrics = StudioPreview.extractBodyMetrics(data, 512, 512);
    refreshBodyCheck();
  }

  function refreshBodyCheck() {
    const banner = $('body-check-banner');
    const textEl = $('body-check-text');
    const autoBtn = $('btn-auto-fit-body');
    if (!bodyMetrics || !StudioPreview) {
      lastBodyCheck = null;
      banner.classList.add('hidden');
      banner.classList.remove('ok', 'warn', 'error');
      autoBtn.classList.add('hidden');
      return;
    }

    lastBodyCheck = StudioPreview.analyzeBodySuitability(bodyMetrics, { bodyOffsetY, bodyScale });
    banner.classList.remove('hidden', 'ok', 'warn', 'error');
    banner.classList.add(lastBodyCheck.level);

    if (lastBodyCheck.level === 'ok') {
      const pct = Math.round((lastBodyCheck.stats?.aboveDeskRatio || 0) * 100);
      textEl.textContent = `✅ 主体构图良好：桌面上方露出约 ${pct}%（高度 ${lastBodyCheck.stats.visHeightAboveDesk}px），贴合桌面与双臂。`;
      autoBtn.classList.add('hidden');
    } else {
      const prefix = lastBodyCheck.level === 'error' ? '❌ 主体图异常：' : '⚠️ 提示：';
      textEl.textContent = prefix + lastBodyCheck.issues.map((i) => i.message).join(' ');
      autoBtn.classList.toggle('hidden', !lastBodyCheck.canAutoFit);
    }
  }

  async function refreshDerivedClick() {
    const idleImg = draftSlots.armMouseIdle?.imgEl;
    if (!idleImg || !StudioPreview) {
      derivedClick = { dataUrl: null, imgEl: null };
      return;
    }
    const accent = $('char-primary-color').value || '#38BDF8';
    const clickUrl = StudioPreview.deriveMouseClickDataUrl(idleImg, accent);
    const clickEl = await loadImageEl(clickUrl);
    derivedClick = { dataUrl: clickUrl, imgEl: clickEl };
  }

  function renderRefValidationBanner(localRes, visionRes = null) {
    const banner = $('ref-validation-banner');
    const textEl = $('ref-validation-text');
    if (!banner || !textEl) return;
    if (!localRes) {
      banner.classList.add('hidden');
      refValidationState = null;
      return;
    }

    const issues = [...(localRes.issues || []), ...(visionRes?.issues || [])];
    const suggestions = [...(localRes.suggestions || []), ...(visionRes?.suggestions || [])];
    let level = localRes.status;
    if (visionRes && !visionRes.usable) level = 'error';
    else if (visionRes && visionRes.score < 70 && level === 'ok') level = 'warn';

    refValidationState = { level, usable: level !== 'error', localRes, visionRes };
    banner.classList.remove('hidden', 'ok', 'warn', 'error');
    banner.classList.add(level);

    if (level === 'ok') {
      const trait = visionRes?.characterSummary ? ` · 识别特征：${visionRes.characterSummary}` : '';
      textEl.textContent = `✅ 原图体检通过（${localRes.metrics.width}×${localRes.metrics.height}，适合直接造宠）${trait}`;
    } else {
      const prefix = level === 'error' ? '❌ 图片不可用：' : '⚠️ 提示：';
      textEl.textContent = `${prefix}${issues.join('；')} ${suggestions.length ? '建议：' + suggestions[0] : ''}`;
    }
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

      // 入图双层体检：1. 毫秒本地体检；2. 可选会话 AI 语义体检
      const Engine = window.Rig2DEngine;
      if (Engine) {
        const c = document.createElement('canvas');
        const s = Math.min(1, 448 / Math.max(img.naturalWidth || img.width, img.naturalHeight || img.height));
        c.width = Math.max(1, Math.round((img.naturalWidth || img.width) * s));
        c.height = Math.max(1, Math.round((img.naturalHeight || img.height) * s));
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        const id = c.getContext('2d').getImageData(0, 0, c.width, c.height);
        const localRes = Engine.validateUploadedImageLocal(id);
        renderRefValidationBanner(localRes);

        const chatCfg = resolveClientAiConfig('chat');
        if (localRes.usable && chatCfg.apiKey && window.settingsAPI.validateReferenceImage) {
          window.settingsAPI.validateReferenceImage({ imageDataUrl: dataUrl, chatAiConfig: chatCfg })
            .then((vRes) => {
              if (selectedRefDataUrl === dataUrl) {
                renderRefValidationBanner(localRes, vRes);
              }
            })
            .catch(() => {});
        }
      }
      await refreshDerivedClick();
    } catch {
      // 忽略自动取色失败
    }
  }

  // 主参考图上传事件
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

  // 槽位单独文件选择
  $('slot-file-input').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    const targetKey = pendingUploadSlotKey;
    e.target.value = '';
    if (!file || !targetKey) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        await setSlotImageFromRaw(targetKey, reader.result);
        showToast(`已替换素材「${SLOT_DEFINITIONS.find((s) => s.key === targetKey)?.label || targetKey}」`);
      } catch (err) {
        showToast(`处理失败：${err.message || err}`);
      }
    };
    reader.readAsDataURL(file);
  });

  function resolveClientAiConfig(role = 'image') {
    const s = appState.settings || {};
    const profiles = Array.isArray(s.aiProfiles) ? s.aiProfiles : [];
    const activeId = role === 'chat' ? s.activeChatAiId : s.activeImageAiId;
    const matchRole = (p) => p && (p.capability === 'both' || p.capability === role);

    let chosen = activeId ? profiles.find((p) => p.id === activeId && p.apiKey) : null;
    if (!chosen) chosen = profiles.find((p) => matchRole(p) && p.apiKey) || null;
    if (!chosen) chosen = profiles.find((p) => p.apiKey) || null;
    if (chosen) {
      return {
        id: chosen.id,
        name: chosen.name,
        provider: chosen.provider,
        endpoint: chosen.endpoint || '',
        model: chosen.model || '',
        apiKey: chosen.apiKey || ''
      };
    }

    const legacy = s.aiConfig || {};
    const provider = legacy.provider === 'openai' ? 'openai' : 'gemini';
    return {
      provider,
      endpoint: legacy.endpoint || '',
      model: role === 'chat'
        ? (legacy.visionModel || (provider === 'openai' ? 'gpt-4o-mini' : 'gemini-2.5-flash'))
        : (legacy.model || (provider === 'openai' ? 'gpt-image-1' : 'gemini-2.5-flash-image')),
      apiKey: legacy.apiKey || ''
    };
  }

  function readAiConfigFromInputs() {
    return resolveClientAiConfig('image');
  }

  function switchStudioPrimaryMode(mode) {
    primaryMode = ['auto', 'rig', 'classic'].includes(mode) ? mode : 'auto';
    const isRig = primaryMode === 'rig';
    const isClassic = primaryMode === 'classic';
    studioMode = isClassic ? 'manual' : 'ai';

    $('rig-studio-root')?.classList.toggle('hidden', !isRig);
    $('classic-studio-root')?.classList.toggle('hidden', isRig);
    $('ai-ref-column')?.classList.toggle('hidden', isClassic);
    $('studio-top-layout')?.classList.toggle('manual-full', isClassic);
    $('ai-batch-bar')?.classList.toggle('hidden', isClassic);
    $('manual-tip-bar')?.classList.toggle('hidden', !isClassic);

    const detailsEl = $('classic-slots-details');
    if (detailsEl) detailsEl.open = isClassic;

    document.querySelectorAll('input[name="studio-primary-mode"]').forEach((r) => {
      r.checked = r.value === primaryMode;
    });
    renderSlotCards();
  }

  document.querySelectorAll('input[name="studio-primary-mode"]').forEach((radio) => {
    radio.addEventListener('change', (e) => switchStudioPrimaryMode(e.target.value));
  });

  const rigController = window.RigStudio?.createRigStudioController({
    showToast,
    readAiConfig: () => resolveClientAiConfig('chat'),
    readImageAiConfig: () => resolveClientAiConfig('image'),
    readChatAiConfig: () => resolveClientAiConfig('chat'),
    keyOutGeneratedDataUrl: async (rawUrl) => cutoutAndNormalize(rawUrl, { outSize: 512, paddingRatio: 0.86 }),
    onSaved: (res) => {
      appState.customCharacters = res.customCharacters;
      appState.settings = res.settings;
      renderRoster();
    }
  });

  function appendReviewLog(line) {
    const logEl = $('auto-review-log');
    if (!logEl) return;
    logEl.classList.remove('hidden');
    logEl.textContent = (logEl.textContent ? `${logEl.textContent}\n` : '') + line;
    logEl.scrollTop = logEl.scrollHeight;
  }

  async function generateOneSlotWithAi(slotKey, customNote = '', withReview = false) {
    if (!selectedRefDataUrl) {
      throw new Error('请先在第 1 步上传一张角色正面参考图');
    }
    const imageAiCfg = resolveClientAiConfig('image');
    if (!imageAiCfg.apiKey) {
      throw new Error('请先在「多 AI 配置中心」填写并指派生图 AI');
    }
    const chatAiCfg = resolveClientAiConfig('chat');

    draftSlots[slotKey] = {
      ...(draftSlots[slotKey] || {}),
      busy: true,
      note: customNote,
      statusText: '⏳ AI 生成中...'
    };
    renderSlotCards();

    try {
      let extraRef = null;
      if (slotKey === 'armTypeTap' && draftSlots.armMouseIdle?.imgEl && StudioPreview) {
        extraRef = StudioPreview.mirrorImageDataUrl(draftSlots.armMouseIdle.imgEl);
      }

      const refForExpr = (['blink', 'yawn', 'daze'].includes(slotKey) && draftSlots.neutralArmless?.dataUrl)
        ? draftSlots.neutralArmless.dataUrl
        : selectedRefDataUrl;

      let res;
      if (withReview && window.settingsAPI.generateSlotReviewed) {
        res = await window.settingsAPI.generateSlotReviewed({
          slotKey,
          referenceImageDataUrl: refForExpr,
          extraReferenceDataUrl: extraRef,
          customNote,
          imageAiConfig: imageAiCfg,
          chatAiConfig: chatAiCfg.apiKey ? chatAiCfg : null,
          maxRetries: 2
        });
      } else {
        res = await window.settingsAPI.generateAiSlot({
          slotKey,
          referenceImageDataUrl: refForExpr,
          extraReferenceDataUrl: extraRef,
          customNote,
          aiConfig: imageAiCfg
        });
      }
      await setSlotImageFromRaw(slotKey, res.dataUrl);
      if (res.score != null) {
        draftSlots[slotKey].statusText = `✓ 质检 ${res.score}分`;
        renderSlotCards();
      }
    } catch (err) {
      draftSlots[slotKey] = {
        ...(draftSlots[slotKey] || {}),
        busy: false,
        statusText: `⚠ ${err.message || '生成失败'}`
      };
      renderSlotCards();
      throw err;
    }
  }

  function applyAutoFitIfPossible() {
    if (!bodyMetrics || !StudioPreview) return;
    const rec = StudioPreview.recommendBodyTransform(bodyMetrics);
    bodyOffsetY = rec.bodyOffsetY;
    bodyScale = rec.bodyScale;
    syncTuneSlidersToUi();
    refreshBodyCheck();
  }

  async function runAiBatch(slotKeys, withReview = false) {
    if (!selectedRefDataUrl) {
      showToast('请先在第 1 步拖入或选择一张角色正面参考图');
      return;
    }
    $('btn-auto-agentic-build').disabled = true;
    $('btn-ai-core').disabled = true;
    $('btn-ai-all').disabled = true;
    $('btn-ai-extended-only').disabled = true;
    $('progress-box').classList.remove('hidden');

    try {
      for (let i = 0; i < slotKeys.length; i++) {
        const key = slotKeys[i];
        const meta = SLOT_DEFINITIONS.find((s) => s.key === key);
        const pct = Math.round((i / slotKeys.length) * 100);
        $('progress-bar').style.width = `${pct}%`;
        $('progress-text').textContent = `AI 补全进度 (${i + 1}/${slotKeys.length})：正在生成「${meta?.label || key}」...`;
        await generateOneSlotWithAi(key, draftSlots[key]?.note || '', withReview);
      }
      applyAutoFitIfPossible();
      updateCommitGate();
      $('progress-bar').style.width = '100%';
      $('progress-text').textContent = `已完成 ${slotKeys.length} 项生成 ✓ 请在下方预览成品`;
      showToast('全部指定素材已完成！');
    } catch (err) {
      $('progress-text').textContent = `中断：${err.message || err}`;
      showToast(`生成出错：${err.message || err}`);
    } finally {
      $('btn-auto-agentic-build').disabled = false;
      $('btn-ai-core').disabled = false;
      $('btn-ai-all').disabled = false;
      $('btn-ai-extended-only').disabled = false;
    }
  }

  $('btn-auto-agentic-build')?.addEventListener('click', async () => {
    if (!selectedRefDataUrl) {
      showToast('请先在第 1 步拖入或选择一张人物图');
      return;
    }
    if (refValidationState?.usable === false) {
      showToast('原图未通过入图体检，请更换清晰人物图');
      return;
    }
    const imageAiCfg = resolveClientAiConfig('image');
    if (!imageAiCfg.apiKey) {
      showToast('请先前往「🤖 多 AI 配置中心」添加并指定「当前生图 AI」');
      return;
    }
    const chatAiCfg = resolveClientAiConfig('chat');
    const includeExtended = Boolean($('chk-auto-include-extended')?.checked);

    $('btn-auto-agentic-build').disabled = true;
    $('btn-ai-core').disabled = true;
    $('btn-ai-all').disabled = true;
    $('btn-ai-extended-only').disabled = true;
    $('progress-box').classList.remove('hidden');
    if ($('auto-review-log')) {
      $('auto-review-log').textContent = '';
      $('auto-review-log').classList.remove('hidden');
    }

    const off = window.settingsAPI.onAutoBuildProgress(async (info) => {
      if (info.message) {
        $('progress-text').textContent = info.message;
        appendReviewLog(info.message);
      }
      if (info.total && info.step) {
        const pct = Math.round(((info.step - 1) / info.total) * 100);
        $('progress-bar').style.width = `${Math.max(6, pct)}%`;
      }
      if (info.phase === 'slot-done' && info.dataUrl && info.slotKey) {
        await setSlotImageFromRaw(info.slotKey, info.dataUrl);
        if (info.review?.score != null) {
          draftSlots[info.slotKey].statusText = `✓ 质检 ${info.review.score}分`;
          renderSlotCards();
        }
      }
    });

    try {
      const res = await window.settingsAPI.autoBuildPet({
        referenceImageDataUrl: selectedRefDataUrl,
        includeExtended,
        maxRetries: 2,
        imageAiConfig: imageAiCfg,
        chatAiConfig: chatAiCfg.apiKey ? chatAiCfg : null
      });

      for (const [k, url] of Object.entries(res.images || {})) {
        if (url && !draftSlots[k]?.dataUrl) {
          await setSlotImageFromRaw(k, url);
        }
      }
      applyAutoFitIfPossible();
      updateCommitGate();
      $('progress-bar').style.width = '100%';
      $('progress-text').textContent = '🎉 双 AI 全自动造宠与自检已完成！下方可直接预览并保存上岗';
      showToast('成品已自动完成校验与对齐，满意点击「保存并立即上岗」！');
    } catch (err) {
      $('progress-text').textContent = `中止：${err.message || err}`;
      appendReviewLog(`❌ ${err.message || err}`);
      showToast(`全自动造宠中止：${err.message || err}`);
    } finally {
      off();
      $('btn-auto-agentic-build').disabled = false;
      $('btn-ai-core').disabled = false;
      $('btn-ai-all').disabled = false;
      $('btn-ai-extended-only').disabled = false;
    }
  });

  $('btn-ai-core').addEventListener('click', () => {
    runAiBatch(['neutralArmless', 'armMouseIdle', 'armTypeHover', 'armTypeTap'], false);
  });
  $('btn-ai-all').addEventListener('click', () => {
    runAiBatch(SLOT_DEFINITIONS.map((s) => s.key), false);
  });
  $('btn-ai-extended-only')?.addEventListener('click', () => {
    runAiBatch(['blink', 'yawn', 'daze', 'stretch', 'lifted', 'wallPeek'], true);
  });

  function renderSlotCards() {
    const coreGrid = $('core-slots-grid');
    const optGrid = $('optional-slots-grid');
    coreGrid.innerHTML = '';
    optGrid.innerHTML = '';

    let optReady = 0;

    for (const def of SLOT_DEFINITIONS) {
      const state = draftSlots[def.key] || {};
      const isReady = Boolean(state.dataUrl);
      if (!def.required && isReady) optReady += 1;

      const card = document.createElement('div');
      card.className = `slot-card${isReady ? ' ready' : ''}`;

      // 支持直接向卡片拖入图片替换
      card.addEventListener('dragover', (e) => {
        e.preventDefault();
        card.classList.add('dragover');
      });
      card.addEventListener('dragleave', () => card.classList.remove('dragover'));
      card.addEventListener('drop', (e) => {
        e.preventDefault();
        card.classList.remove('dragover');
        const file = e.dataTransfer?.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = async () => {
          try {
            await setSlotImageFromRaw(def.key, reader.result);
            showToast(`已替换素材「${def.label}」`);
          } catch (err) {
            showToast(`处理失败：${err.message || err}`);
          }
        };
        reader.readAsDataURL(file);
      });

      const head = document.createElement('div');
      head.className = 'slot-head';

      const titleWrap = document.createElement('div');
      titleWrap.className = 'slot-title-wrap';
      const title = document.createElement('span');
      title.className = 'slot-title';
      title.textContent = def.label;
      const tag = document.createElement('span');
      tag.className = `slot-tag ${def.required ? 'req' : 'opt'}`;
      tag.textContent = def.required ? '核心必填' : '可选';
      titleWrap.appendChild(title);
      titleWrap.appendChild(tag);

      const status = document.createElement('span');
      status.className = `slot-status${state.busy ? ' busy' : isReady ? ' ready' : ''}`;
      status.textContent = state.statusText || (isReady ? '✓ 已就绪' : '待填充');

      head.appendChild(titleWrap);
      head.appendChild(status);
      card.appendChild(head);

      const box = document.createElement('div');
      box.className = 'checkerboard slot-preview-box';
      if (state.dataUrl) {
        const img = document.createElement('img');
        img.src = state.dataUrl;
        img.alt = def.label;
        box.appendChild(img);
      } else {
        const hint = document.createElement('div');
        hint.className = 'slot-empty-hint';
        hint.textContent = studioMode === 'ai' ? '点击下方生成，或直接拖图至此' : '拖入或点击「上传替换」补全';
        box.appendChild(hint);
      }
      card.appendChild(box);

      const desc = document.createElement('div');
      desc.className = 'slot-desc';
      desc.textContent = def.desc;
      card.appendChild(desc);

      if (studioMode === 'ai') {
        const noteInput = document.createElement('input');
        noteInput.type = 'text';
        noteInput.className = 'text-input slot-note-input';
        noteInput.placeholder = '修改意见（可选，如：手画小一点/袖口加蝴蝶结）';
        noteInput.value = state.note || '';
        noteInput.addEventListener('input', (e) => {
          draftSlots[def.key] = { ...(draftSlots[def.key] || {}), note: e.target.value };
        });
        card.appendChild(noteInput);
      }

      const actions = document.createElement('div');
      actions.className = 'slot-actions';

      const uploadBtn = document.createElement('button');
      uploadBtn.type = 'button';
      uploadBtn.className = 'btn secondary btn-xs';
      uploadBtn.textContent = '📁 上传替换';
      uploadBtn.disabled = Boolean(state.busy);
      uploadBtn.addEventListener('click', () => {
        pendingUploadSlotKey = def.key;
        $('slot-file-input').click();
      });
      actions.appendChild(uploadBtn);

      if (studioMode === 'ai') {
        const regenBtn = document.createElement('button');
        regenBtn.type = 'button';
        regenBtn.className = 'btn primary btn-xs';
        regenBtn.textContent = isReady ? '🔄 重生成' : '✨ AI 生成';
        regenBtn.disabled = Boolean(state.busy);
        regenBtn.addEventListener('click', async () => {
          try {
            await generateOneSlotWithAi(def.key, draftSlots[def.key]?.note || '');
            showToast(`「${def.label}」生成完成，请在下方预览确认`);
          } catch (err) {
            showToast(err.message || '生成失败');
          }
        });
        actions.appendChild(regenBtn);
      }

      const copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.className = 'btn secondary btn-xs';
      copyBtn.textContent = '📋 提示词';
      copyBtn.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(def.copyPrompt);
          showToast(`已复制「${def.label}」生图提示词，可粘贴到 ChatGPT/豆包`);
        } catch {
          showToast('剪贴板复制失败');
        }
      });
      actions.appendChild(copyBtn);

      if (isReady) {
        const clearBtn = document.createElement('button');
        clearBtn.type = 'button';
        clearBtn.className = 'btn danger btn-xs';
        clearBtn.textContent = '✕';
        clearBtn.addEventListener('click', () => {
          delete draftSlots[def.key];
          if (def.key === 'armMouseIdle') {
            derivedClick = { dataUrl: null, imgEl: null };
          }
          if (def.key === 'neutralArmless') {
            bodyMetrics = null;
            refreshBodyCheck();
          }
          renderSlotCards();
          updateCommitGate();
        });
        actions.appendChild(clearBtn);
      }

      card.appendChild(actions);

      if (def.required) coreGrid.appendChild(card);
      else optGrid.appendChild(card);
    }

    $('optional-ready-count').textContent = `${optReady}/6 扩展已就绪`;
  }

  function updateCommitGate() {
    const coreDefs = SLOT_DEFINITIONS.filter((s) => s.required);
    const doneCount = coreDefs.filter((s) => Boolean(draftSlots[s.key]?.dataUrl)).length;
    const allReady = doneCount === coreDefs.length && coreDefs.length > 0;
    const bodyBlocked = lastBodyCheck?.level === 'error';
    const summary = $('studio-ready-summary');

    if (allReady && !bodyBlocked) {
      summary.textContent = lastBodyCheck?.level === 'warn'
        ? '核心 4 项已就绪（建议留意上方提示或一键适配），可确认生成宠物'
        : '核心 4 项已全部就绪且主体体检通过 ✓ 可确认生成宠物';
      summary.classList.add('all-ready');
      $('btn-commit-pet').disabled = false;
    } else if (allReady && bodyBlocked) {
      summary.textContent = '主体图未通过体检（被桌面严重遮挡/未去背/空白），请先自动适配或换图后再生成';
      summary.classList.remove('all-ready');
      $('btn-commit-pet').disabled = true;
    } else {
      const missingLabels = coreDefs
        .filter((s) => !draftSlots[s.key]?.dataUrl)
        .map((s) => s.label)
        .join('、');
      summary.textContent = `核心必填已完成 ${doneCount}/${coreDefs.length} 项（还缺：${missingLabels}）`;
      summary.classList.remove('all-ready');
      $('btn-commit-pet').disabled = true;
    }
  }

  function syncTuneSlidersToUi() {
    $('tune-body-y').value = String(bodyOffsetY);
    $('tune-body-scale').value = String(bodyScale);
    $('tune-left-dx').value = String(leftArmDx);
    $('tune-left-dy').value = String(leftArmDy);
    $('tune-left-scale').value = String(leftArmScale);
    $('tune-right-dx').value = String(rightArmDx);
    $('tune-right-dy').value = String(rightArmDy);
    $('tune-right-scale').value = String(rightArmScale);

    $('val-body-y').textContent = `${bodyOffsetY} px`;
    $('val-body-scale').textContent = `${Math.round(bodyScale * 100)}%`;
    $('val-left-dx').textContent = `${leftArmDx} px`;
    $('val-left-dy').textContent = `${leftArmDy} px`;
    $('val-left-scale').textContent = `${Math.round(leftArmScale * 100)}%`;
    $('val-right-dx').textContent = `${rightArmDx} px`;
    $('val-right-dy').textContent = `${rightArmDy} px`;
    $('val-right-scale').textContent = `${Math.round(rightArmScale * 100)}%`;
  }

  // 实时预览交互 & 分部件独立微调滑块
  document.querySelectorAll('.preview-mode-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      previewMode = btn.dataset.studioMode;
      document.querySelectorAll('.preview-mode-btn').forEach((b) => {
        b.classList.toggle('active', b === btn);
      });
    });
  });

  $('tune-body-y').addEventListener('input', (e) => {
    bodyOffsetY = parseFloat(e.target.value) || 0;
    $('val-body-y').textContent = `${bodyOffsetY} px`;
    refreshBodyCheck();
    updateCommitGate();
  });
  $('tune-body-scale').addEventListener('input', (e) => {
    bodyScale = parseFloat(e.target.value) || 1;
    $('val-body-scale').textContent = `${Math.round(bodyScale * 100)}%`;
    refreshBodyCheck();
    updateCommitGate();
  });
  $('tune-left-dx').addEventListener('input', (e) => {
    leftArmDx = parseFloat(e.target.value) || 0;
    $('val-left-dx').textContent = `${leftArmDx} px`;
  });
  $('tune-left-dy').addEventListener('input', (e) => {
    leftArmDy = parseFloat(e.target.value) || 0;
    $('val-left-dy').textContent = `${leftArmDy} px`;
  });
  $('tune-left-scale').addEventListener('input', (e) => {
    leftArmScale = parseFloat(e.target.value) || 1;
    $('val-left-scale').textContent = `${Math.round(leftArmScale * 100)}%`;
  });
  $('tune-right-dx').addEventListener('input', (e) => {
    rightArmDx = parseFloat(e.target.value) || 0;
    $('val-right-dx').textContent = `${rightArmDx} px`;
  });
  $('tune-right-dy').addEventListener('input', (e) => {
    rightArmDy = parseFloat(e.target.value) || 0;
    $('val-right-dy').textContent = `${rightArmDy} px`;
  });
  $('tune-right-scale').addEventListener('input', (e) => {
    rightArmScale = parseFloat(e.target.value) || 1;
    $('val-right-scale').textContent = `${Math.round(rightArmScale * 100)}%`;
  });

  $('btn-auto-fit-body').addEventListener('click', () => {
    if (!lastBodyCheck?.recommended) return;
    bodyOffsetY = lastBodyCheck.recommended.bodyOffsetY;
    bodyScale = lastBodyCheck.recommended.bodyScale;
    syncTuneSlidersToUi();
    refreshBodyCheck();
    updateCommitGate();
    showToast(`已自动适配主体（上下 ${bodyOffsetY}px，缩放 ${Math.round(bodyScale * 100)}%）`);
  });

  $('btn-reset-tune').addEventListener('click', () => {
    bodyOffsetY = 0;
    bodyScale = 1.0;
    leftArmDx = 0;
    leftArmDy = 0;
    leftArmScale = 1.0;
    rightArmDx = 0;
    rightArmDy = 0;
    rightArmScale = 1.0;
    syncTuneSlidersToUi();
    refreshBodyCheck();
    updateCommitGate();
  });

  $('char-primary-color').addEventListener('input', () => {
    refreshDerivedClick();
  });

  function previewLoop(now) {
    const dt = Math.min(0.05, (now - lastPreviewUpdateAt) / 1000);
    lastPreviewUpdateAt = now;
    previewTime += dt;

    const canvas = $('studio-live-canvas');
    const classicRoot = $('classic-studio-root');
    const tabStudio = $('tab-studio');
    const isVisible =
      !document.hidden &&
      canvas &&
      classicRoot &&
      !classicRoot.classList.contains('hidden') &&
      tabStudio &&
      tabStudio.classList.contains('active');

    if (isVisible && StudioPreview) {
      const ctx = canvas.getContext('2d');
      const customAnchors = StudioPreview.buildCustomAnchors({
        bodyOffsetY,
        bodyScale,
        leftArmDx,
        leftArmDy,
        leftArmScale,
        rightArmDx,
        rightArmDy,
        rightArmScale
      });
      StudioPreview.renderStudioPreviewFrame(ctx, {
        bodyImg: draftSlots.neutralArmless?.imgEl || null,
        mouseIdleImg: draftSlots.armMouseIdle?.imgEl || null,
        mouseClickImg: derivedClick.imgEl || draftSlots.armMouseIdle?.imgEl || null,
        typeHoverImg: draftSlots.armTypeHover?.imgEl || null,
        typeTapImg: draftSlots.armTypeTap?.imgEl || null,
        theme: buildThemeFromInputs(),
        bodyAnchors: customAnchors,
        fullArms: customAnchors.fullArms,
        previewMode,
        time: previewTime
      });
    }
    requestAnimationFrame(previewLoop);
  }
  requestAnimationFrame(previewLoop);

  // 确认生成保存宠物（仅当核心 4 项全部完成、主体可用且由用户点击时写入）
  $('btn-commit-pet').addEventListener('click', async () => {
    const btn = $('btn-commit-pet');
    const origText = btn.textContent;
    btn.textContent = '⏳ 正在保存并切换上岗...';
    btn.disabled = true;
    await new Promise((r) => setTimeout(r, 16));
    try {
      const name = $('char-name').value.trim() || '新桌宠';
      const greeting = $('char-greeting').value.trim() || `${name} 来陪你工作啦~`;
      const theme = buildThemeFromInputs();
      await refreshDerivedClick();

      const bodyUrl = draftSlots.neutralArmless?.dataUrl;
      const images = {
        neutral: bodyUrl,
        neutralArmless: bodyUrl,
        armMouseIdle: draftSlots.armMouseIdle?.dataUrl,
        armMouseClick: derivedClick.dataUrl || draftSlots.armMouseIdle?.dataUrl,
        armTypeHover: draftSlots.armTypeHover?.dataUrl,
        armTypeTap: draftSlots.armTypeTap?.dataUrl,
        handMouse: draftSlots.armMouseIdle?.dataUrl,
        handType: draftSlots.armTypeTap?.dataUrl
      };

      if (draftSlots.blink?.dataUrl) {
        images.blink = draftSlots.blink.dataUrl;
        images.blinkArmless = draftSlots.blink.dataUrl;
      }
      if (draftSlots.yawn?.dataUrl) {
        images.yawn = draftSlots.yawn.dataUrl;
        images.yawnArmless = draftSlots.yawn.dataUrl;
      }
      if (draftSlots.daze?.dataUrl) {
        images.daze = draftSlots.daze.dataUrl;
        images.dazeArmless = draftSlots.daze.dataUrl;
      }
      if (draftSlots.stretch?.dataUrl) {
        images.stretch = draftSlots.stretch.dataUrl;
        images.stretch1 = draftSlots.stretch.dataUrl;
        images.stretch3 = draftSlots.stretch.dataUrl;
      }
      if (draftSlots.lifted?.dataUrl) {
        images.lifted = draftSlots.lifted.dataUrl;
      }
      if (draftSlots.wallPeek?.dataUrl) {
        images.wallPeek = draftSlots.wallPeek.dataUrl;
      }

      const anchors = StudioPreview
        ? StudioPreview.buildCustomAnchors({
            bodyOffsetY,
            bodyScale,
            leftArmDx,
            leftArmDy,
            leftArmScale,
            rightArmDx,
            rightArmDy,
            rightArmScale
          })
        : undefined;

      const charId = `pet_${Date.now().toString(36)}`;
      const res = await window.settingsAPI.saveCustomCharacter({
        id: charId,
        name,
        greeting,
        farewell: `${name} 先休息咯~`,
        theme,
        anchors,
        images,
        activateImmediately: true
      });

      appState.customCharacters = res.customCharacters;
      appState.settings = res.settings;
      renderRoster();
      showToast(`「${name}」已生成并切换上岗！`);
    } catch (err) {
      showToast(`保存失败：${err.message || err}`);
    } finally {
      btn.textContent = origText;
      updateCommitGate();
    }
  });

  $('btn-clear-draft').addEventListener('click', () => {
    for (const k of Object.keys(draftSlots)) delete draftSlots[k];
    derivedClick = { dataUrl: null, imgEl: null };
    bodyMetrics = null;
    lastBodyCheck = null;
    selectedRefDataUrl = null;
    refValidationState = null;
    $('ref-preview').classList.add('hidden');
    $('drop-placeholder').classList.remove('hidden');
    $('ref-file-label').textContent = '尚未选择参考图';
    $('ref-validation-banner')?.classList.add('hidden');
    $('progress-box').classList.add('hidden');
    if ($('auto-review-log')) {
      $('auto-review-log').textContent = '';
      $('auto-review-log').classList.add('hidden');
    }
    refreshBodyCheck();
    renderSlotCards();
    updateCommitGate();
    showToast('已清空当前创作草稿');
  });

  initState().catch((err) => {
    console.error('[Settings Init Error]', err);
    showToast('设置面板加载失败，请检查控制台日志');
  });
})();
