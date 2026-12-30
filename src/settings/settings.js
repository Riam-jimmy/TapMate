(function () {
  const BUILTIN_PREVIEW = [
    { id: 'whale', name: '鲸鱼娘', builtin: true, avatar: '../../assets/characters/whale/unified/idle.png' },
    { id: 'starlight', name: '星光娘', builtin: true, avatar: '../../assets/characters/starlight/unified/idle.png' },
    { id: 'gemini', name: 'Gemini 娘', builtin: true, avatar: '../../assets/characters/gemini/unified/idle.png' }
  ];

  let appState = { settings: {}, customCharacters: [], appVersion: '1.0.0', isPortable: false };
  let toastTimer = null;
  let latestUpdateInfo = null;
  let downloadedUpdatePath = null;

  const $ = (id) => document.getElementById(id);

  function showToast(msg) {
    const el = $('toast');
    if (!el) return;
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

  function resolveClientAiConfig(role = 'image') {
    const s = appState.settings || {};
    const profiles = Array.isArray(s.aiProfiles) ? s.aiProfiles : [];
    const activeId = role === 'chat'
      ? s.activeChatAiId
      : (role === 'video' ? s.activeVideoAiId : s.activeImageAiId);
    const matchRole = (p) => {
      if (!p) return false;
      if (role === 'video') return p.capability === 'video';
      return p.capability === 'both' || p.capability === role;
    };

    let chosen = activeId ? profiles.find((p) => p.id === activeId && p.apiKey) : null;
    if (!chosen) chosen = profiles.find((p) => matchRole(p) && p.apiKey) || null;
    if (!chosen && role !== 'video') chosen = profiles.find((p) => p.apiKey) || null;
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

    if (role === 'video') {
      return {
        provider: 'gemini',
        endpoint: '',
        model: 'veo-2.0-generate-001',
        apiKey: ''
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

  async function initState() {
    appState = await window.settingsAPI.getState();
    renderGeneralSettings();
    renderRoster();
    renderAiSettings();
    renderUpdaterInfo();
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
    if ($('feat-floatingKeyBadge')) {
      $('feat-floatingKeyBadge').value = ['key', 'symbol', 'off'].includes(f.floatingKeyBadge) ? f.floatingKeyBadge : 'key';
    }
    if ($('feat-freeIdleDelaySec')) {
      const d = Number(f.freeIdleDelaySec);
      $('feat-freeIdleDelaySec').value = [0, 3, 5, 10].includes(d) ? String(d) : '5';
    }
    if ($('feat-freeRoamBottom')) {
      $('feat-freeRoamBottom').checked = Boolean(f.freeRoamBottom);
    }
    if ($('feat-costumeMode')) {
      const validModes = ['auto', 'none', 'headphones', 'sunglasses', 'crown', 'beret', 'nightcap'];
      $('feat-costumeMode').value = validModes.includes(f.costumeMode) ? f.costumeMode : 'auto';
    }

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
    const vidSelect = $('active-video-ai-select');
    if (imgSelect && chatSelect && vidSelect) {
      const fillSelect = (sel, activeId, role) => {
        sel.innerHTML = '';
        const candidates = profiles.filter((p) => {
          if (role === 'video') return p.capability === 'video' || p.capability === 'both';
          return p.capability === 'both' || p.capability === role;
        });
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
      fillSelect(vidSelect, s.activeVideoAiId, 'video');
    }

    const listEl = $('ai-profiles-list');
    if (listEl) {
      listEl.innerHTML = '';
      if (profiles.length === 0) {
        listEl.innerHTML = '<div class="hint-text">尚未保存任何 AI 配置，请在下方填写并点击「💾 保存到 AI 库」。</div>';
      } else {
        const capLabels = { both: '🌟 全能', image: '🎨 仅生图', chat: '🧠 仅校验', video: '🎬 仅视频' };
        for (const p of profiles) {
          const isImg = s.activeImageAiId === p.id;
          const isChat = s.activeChatAiId === p.id;
          const isVid = s.activeVideoAiId === p.id;
          const card = document.createElement('div');
          card.className = `ai-profile-card${isImg || isChat || isVid ? ' active-role' : ''}`;
          const roleTags = [isImg ? '🎨 生图中' : '', isChat ? '🧠 校验中' : '', isVid ? '🎬 视频中' : ''].filter(Boolean).join(' · ');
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
              ${(p.capability === 'both' || p.capability === 'video') ? `<button type="button" class="btn secondary btn-xs" data-prof-use-video="${p.id}">设为视频</button>` : ''}
              <button type="button" class="btn danger btn-xs" data-prof-del="${p.id}">删除</button>
            </div>
          `;
          listEl.appendChild(card);
        }
      }
    }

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
    if (!roster) return;
    roster.innerHTML = '';
    const activeId = appState.settings?.characterId || 'whale';

    const list = [
      ...BUILTIN_PREVIEW,
      ...(appState.customCharacters || []).map((c) => ({
        id: c.id,
        name: c.name,
        builtin: false,
        renderMode: c.renderMode || 'sprites',
        frameMode: c.frameData?.mode || null,
        avatar: c.assets?.neutral || c.assets?.idle_0 || c.assets?.frameIdle || c.assets?.seq0 || c.assets?.neutralArmless || c.assets?.rigSource || ''
      }))
    ];

    for (const item of list) {
      const card = document.createElement('div');
      card.className = `pet-card${activeId === item.id ? ' active' : ''}${item.id === 'gemini' ? ' gemini-card' : ''}`;

      const top = document.createElement('div');
      top.className = 'pet-card-top';

      const img = document.createElement('img');
      img.className = 'pet-avatar';
      img.src = item.avatar;
      img.alt = item.name;

      const info = document.createElement('div');
      const title = document.createElement('div');
      title.className = 'pet-name';
      title.textContent = item.id === 'gemini' ? `✦ ${item.name}` : item.name;
      const tag = document.createElement('div');
      tag.className = 'pet-tag';
      const typeLabel = item.builtin
        ? (item.id === 'gemini' ? '极光异色瞳 · 内置' : '内置角色')
        : (item.renderMode === 'frames'
            ? (item.frameMode === 'clips' ? '🎬 视频帧动画宠' : '🎬 2D帧动画')
            : (item.renderMode === 'smooth'
                ? '⚡ 60fps丝滑宠'
                : (item.renderMode === 'rig2d' ? '🦴 2D骨骼宠' : '自定义多图')));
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

  $('opt-autoLaunch')?.addEventListener('change', (e) => saveGeneralPatch({ autoLaunch: e.target.checked }));
  $('opt-alwaysOnTop')?.addEventListener('change', (e) => saveGeneralPatch({ alwaysOnTop: e.target.checked }));
  $('opt-clickThrough')?.addEventListener('change', (e) => saveGeneralPatch({ clickThrough: e.target.checked }));
  $('opt-scale')?.addEventListener('change', (e) => saveGeneralPatch({ scale: parseFloat(e.target.value) || 1 }));
  $('opt-autoCheckUpdate')?.addEventListener('change', (e) => saveGeneralPatch({ autoCheckUpdate: e.target.checked }));
  $('btn-save-mirror')?.addEventListener('click', () => {
    saveGeneralPatch({ updateMirror: $('opt-updateMirror').value.trim() });
  });

  for (const key of ['hyperTyping', 'keyEasterEggs', 'pokeAndLook', 'feeding', 'breakReminder', 'visitorAndNightCap', 'forceNightCap']) {
    $(`feat-${key}`)?.addEventListener('change', (e) => {
      saveGeneralPatch({ features: { [key]: e.target.checked } });
    });
  }
  $('feat-floatingKeyBadge')?.addEventListener('change', (e) => {
    saveGeneralPatch({ features: { floatingKeyBadge: e.target.value } });
  });
  $('feat-freeIdleDelaySec')?.addEventListener('change', (e) => {
    saveGeneralPatch({ features: { freeIdleDelaySec: parseInt(e.target.value, 10) } });
  });
  $('feat-freeRoamBottom')?.addEventListener('change', (e) => {
    saveGeneralPatch({ features: { freeRoamBottom: e.target.checked } });
  });
  $('feat-costumeMode')?.addEventListener('change', (e) => {
    const val = e.target.value;
    saveGeneralPatch({ features: { costumeMode: val } });
    window.settingsAPI.previewAction(`costume:${val}`);
  });

  document.querySelectorAll('[data-preview]').forEach((btn) => {
    btn.addEventListener('click', () => {
      window.settingsAPI.previewAction(btn.dataset.preview);
      showToast('已在桌宠窗口触发演示动作');
    });
  });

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

  $('btn-check-update')?.addEventListener('click', handleCheckUpdate);
  $('btn-download-update')?.addEventListener('click', async () => {
    if (!latestUpdateInfo?.asset) return;
    $('btn-download-update').disabled = true;
    $('update-progress-box').classList.remove('hidden');
    $('update-progress-bar').style.width = '0%';
    $('update-progress-text').textContent = `正在下载 ${latestUpdateInfo.asset.name}...`;

    try {
      const mirrorPrefix = $('opt-updateMirror').value.trim();
      const res = await window.settingsAPI.downloadUpdate({ asset: latestUpdateInfo.asset, mirrorPrefix });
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
  $('btn-install-update')?.addEventListener('click', async () => {
    if (!downloadedUpdatePath) return;
    try {
      const res = await window.settingsAPI.installUpdate({ filePath: downloadedUpdatePath });
      showToast(res?.mode === 'portable' ? '已在文件管理器定位新版便携包，关闭当前窗口后替换运行即可' : '正在启动安装程序并退出 TapMate...');
    } catch (err) {
      showToast(`启动安装失败：${err.message || err}`);
    }
  });
  $('btn-open-release')?.addEventListener('click', async () => {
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

  $('active-video-ai-select')?.addEventListener('change', async (e) => {
    const res = await window.settingsAPI.setActiveAiProfile({ role: 'video', profileId: e.target.value || null });
    appState.settings = res.settings;
    renderAiSettings();
    showToast('已更新「当前视频 AI」');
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
    const vidBtn = e.target.closest('[data-prof-use-video]');
    if (vidBtn) {
      const res = await window.settingsAPI.setActiveAiProfile({ role: 'video', profileId: vidBtn.dataset.profUseVideo });
      appState.settings = res.settings;
      renderAiSettings();
      showToast('已设为当前视频 AI');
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

  $('btn-toggle-key')?.addEventListener('click', () => {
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

  $('btn-save-ai')?.addEventListener('click', async () => {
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

  // Tab 2: 挂载 v4.0 视频动画宠物工坊控制器
  window.VideoStudio?.createVideoStudioController({
    showToast,
    readImageAiConfig: () => resolveClientAiConfig('image'),
    readChatAiConfig: () => resolveClientAiConfig('chat'),
    readVideoAiConfig: () => resolveClientAiConfig('video'),
    onSaved: (res) => {
      appState.customCharacters = res.customCharacters;
      appState.settings = res.settings;
      renderRoster();
    }
  });

  initState().catch((err) => {
    console.error('[Settings Init Error]', err);
    showToast('设置面板加载失败，请检查控制台日志');
  });
})();
