(function (root) {
  function clamp(val, min, max) {
    if (!Number.isFinite(val)) return min;
    return Math.max(min, Math.min(max, val));
  }

  function loadImg(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('图片加载失败'));
      img.src = src;
    });
  }

  function imgDataToCanvas(imageData) {
    const c = document.createElement('canvas');
    c.width = imageData.width;
    c.height = imageData.height;
    c.getContext('2d').putImageData(
      new ImageData(new Uint8ClampedArray(imageData.data), imageData.width, imageData.height),
      0,
      0
    );
    return c;
  }

  async function dataUrlToImageData(dataUrl, maxSide = 768) {
    const img = await loadImg(dataUrl);
    const scale = Math.min(1, maxSide / Math.max(img.naturalWidth || img.width, img.naturalHeight || img.height));
    const w = Math.max(16, Math.round((img.naturalWidth || img.width) * scale));
    const h = Math.max(16, Math.round((img.naturalHeight || img.height) * scale));
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    ctx.drawImage(img, 0, 0, w, h);
    return { width: w, height: h, data: ctx.getImageData(0, 0, w, h).data };
  }

  function sourceToBlobInfo(source) {
    if (source && typeof source !== 'string' && typeof source.arrayBuffer === 'function') {
      const name = String(source.name || '');
      const type = String(source.type || '');
      return {
        isGif: type === 'image/gif' || /\.gif$/i.test(name),
        objectUrl: URL.createObjectURL(source),
        readBuffer: () => source.arrayBuffer()
      };
    }

    const str = String(source || '').trim();
    const match = /^data:([^;]+);base64,([A-Za-z0-9+/=\s]+)$/i.exec(str);
    if (!match) {
      throw new Error('不支持的视频/动图数据源格式');
    }
    const mime = match[1].toLowerCase();
    const b64 = match[2].replace(/\s+/g, '');
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    const blob = new Blob([bytes], { type: mime });
    return {
      isGif: mime === 'image/gif',
      objectUrl: URL.createObjectURL(blob),
      readBuffer: async () => bytes.buffer
    };
  }

  async function extractGifFramesRange(info, { startPct = 0, endPct = 100, count = 12 }) {
    if (typeof ImageDecoder !== 'function') {
      throw new Error('当前环境不支持 GIF 解码，请使用 MP4 / WebM 短片');
    }
    const buf = await info.readBuffer();
    const decoder = new ImageDecoder({ data: buf, type: 'image/gif' });
    await decoder.tracks.ready;
    const track = decoder.tracks.selectedTrack;
    const total = Math.max(1, track?.frameCount || 1);

    const startIdx = clamp(Math.floor((total * clamp(startPct, 0, 95)) / 100), 0, Math.max(0, total - 1));
    const endIdx = clamp(Math.ceil((total * clamp(endPct, 5, 100)) / 100) - 1, startIdx, Math.max(0, total - 1));
    const span = Math.max(1, endIdx - startIdx + 1);
    const pickCount = Math.min(span, clamp(count, 4, 16));
    const frames = [];

    try {
      for (let i = 0; i < pickCount; i++) {
        const idx = startIdx + Math.min(span - 1, Math.floor((i * span) / pickCount));
        const res = await decoder.decode({ frameIndex: idx });
        const bmp = res.image;
        const w0 = bmp.displayWidth || bmp.codedWidth || 384;
        const h0 = bmp.displayHeight || bmp.codedHeight || 384;
        const scale = Math.min(1, 480 / Math.max(w0, h0));
        const w = Math.max(32, Math.round(w0 * scale));
        const h = Math.max(32, Math.round(h0 * scale));
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        const ctx = c.getContext('2d');
        ctx.drawImage(bmp, 0, 0, w, h);
        bmp.close?.();
        frames.push({ width: w, height: h, data: ctx.getImageData(0, 0, w, h).data });
      }
    } finally {
      decoder.close?.();
    }
    return frames;
  }

  async function extractVideoFramesRange(info, { startPct = 0, endPct = 100, count = 12 }) {
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.src = info.objectUrl;

    await new Promise((resolve, reject) => {
      video.onloadeddata = () => resolve();
      video.onerror = () => reject(new Error('视频解码失败，请确认文件为常见 MP4 / WebM 格式'));
    });

    const duration = Math.max(0.25, Number(video.duration) || 3);
    const sPct = clamp(startPct, 0, 95);
    const ePct = Math.max(sPct + 5, clamp(endPct, 5, 100));
    const t0 = duration * (sPct / 100);
    const t1 = Math.min(duration - 0.02, duration * (ePct / 100));
    const safeEnd = Math.max(t0 + 0.08, t1);

    const w0 = video.videoWidth || 480;
    const h0 = video.videoHeight || 480;
    const scale = Math.min(1, 480 / Math.max(w0, h0));
    const w = Math.max(32, Math.round(w0 * scale));
    const h = Math.max(32, Math.round(h0 * scale));
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d', { willReadFrequently: true });

    const pickCount = clamp(count, 4, 16);
    const frames = [];
    for (let i = 0; i < pickCount; i++) {
      const ratio = pickCount === 1 ? 0 : i / (pickCount - 1);
      const targetTime = clamp(t0 + ratio * (safeEnd - t0), 0, Math.max(0, duration - 0.01));
      await new Promise((resolve) => {
        const onSeeked = () => {
          video.removeEventListener('seeked', onSeeked);
          resolve();
        };
        video.addEventListener('seeked', onSeeked);
        video.currentTime = targetTime;
      });
      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(video, 0, 0, w, h);
      frames.push({ width: w, height: h, data: ctx.getImageData(0, 0, w, h).data });
    }
    return frames;
  }

  async function extractFramesFromSource(source, rangeOpts) {
    const info = sourceToBlobInfo(source);
    try {
      return info.isGif
        ? await extractGifFramesRange(info, rangeOpts)
        : await extractVideoFramesRange(info, rangeOpts);
    } finally {
      URL.revokeObjectURL(info.objectUrl);
    }
  }

  function createVideoStudioController(deps = {}) {
    const Animator = root.FrameAnimator;
    const $ = (id) => document.getElementById(id);
    const getToast = deps.showToast || (() => {});
    const readImageAiConfig = deps.readImageAiConfig || (() => ({}));
    const readChatAiConfig = deps.readChatAiConfig || (() => ({}));
    const readVideoAiConfig = deps.readVideoAiConfig || (() => ({}));
    const onSaved = deps.onSaved || (() => {});

    const PROMPT_STORAGE_KEY = 'tapmate_video_prompts_v1';
    const defaultPrompts = {
      baseImage: '',
      baseReview: '',
      idle: '',
      typing: '',
      clicking: ''
    };

    const CLIP_METAS = [
      { key: 'idle', title: '😌 待机呼吸循环', desc: '自然呼吸、眨眼微动（右手停在鼠标、左手停在键盘旁）' },
      { key: 'typing', title: '⌨️ 敲键盘循环', desc: '仅角色左手（画面右侧）灵动敲击键盘，右手稳放鼠标' },
      { key: 'clicking', title: '🖱️ 点鼠标循环', desc: '仅角色右手（画面左侧）轻快点击鼠标，左手保持静止' }
    ];

    const makeEmptyClip = () => ({
      source: null,
      sourceLabel: '',
      startPct: 0,
      endPct: 100,
      targetCount: 12,
      loopMode: 'pingpong',
      rawFrames: [],
      alignedFrames: [], // { dataUrl, canvas }[]
      skipBgRemoval: false
    });

    const state = {
      refDataUrl: null,
      characterSummary: '',
      baseImageDataUrl: null,
      baseRawImageData: null,
      baseValidation: null, // { usable, localOk, status, issues, score }
      forceUnlocked: false,
      clips: {
        idle: makeEmptyClip(),
        typing: makeEmptyClip(),
        clicking: makeEmptyClip()
      },
      frameData: Animator.normalizeFrameData({
        mode: 'clips',
        fps: 10,
        loopMode: 'pingpong',
        showDesk: false
      }),
      trialMode: 'auto', // 'auto' | 'idle' | 'typing' | 'clicking'
      liveKeyDown: false,
      liveKeyHoldUntil: 0,
      liveClickDown: false,
      busy: false,
      rafId: null
    };

    function isBaseApproved() {
      if (!state.baseImageDataUrl || !state.baseValidation) return false;
      if (!state.baseValidation.localOk) return false;
      return Boolean(state.baseValidation.usable || state.forceUnlocked);
    }

    function syncControls() {
      const baseOk = isBaseApproved();
      if ($('btn-vid-gen-base')) $('btn-vid-gen-base').disabled = !state.refDataUrl || state.busy;
      if ($('btn-vid-gen-all')) $('btn-vid-gen-all').disabled = !baseOk || state.busy;

      document.querySelectorAll('[data-vid-gen]').forEach((btn) => {
        btn.disabled = !baseOk || state.busy;
      });
      document.querySelectorAll('[data-vid-upload]').forEach((btn) => {
        btn.disabled = state.busy;
      });

      const hasIdle = state.clips.idle.alignedFrames.length > 0;
      if ($('btn-vid-save')) $('btn-vid-save').disabled = !hasIdle || state.busy;

      if ($('vid-fps')) $('vid-fps').value = String(state.frameData.fps);
      if ($('val-vid-fps')) $('val-vid-fps').textContent = `${state.frameData.fps} FPS`;
      if ($('vid-offset-y')) $('vid-offset-y').value = String(state.frameData.bodyOffsetY);
      if ($('val-vid-offset-y')) $('val-vid-offset-y').textContent = `${Math.round(state.frameData.bodyOffsetY)} px`;
      if ($('vid-scale')) $('vid-scale').value = String(state.frameData.bodyScale);
      if ($('val-vid-scale')) $('val-vid-scale').textContent = `${Math.round(state.frameData.bodyScale * 100)}%`;

      const readyCount = CLIP_METAS.filter((m) => state.clips[m.key].alignedFrames.length > 0).length;
      const sumEl = $('vid-ready-summary');
      if (sumEl) {
        if (readyCount === 3) {
          sumEl.textContent = '✅ 待机 / 敲键盘 / 点鼠标 3 段视频帧已全部对齐就绪，试玩测试后可直接保存上岗！';
        } else if (hasIdle) {
          sumEl.textContent = `已完成 ${readyCount}/3 段动作视频（已有待机帧可先保存，建议补全 3 段完整动作）`;
        } else {
          sumEl.textContent = baseOk
            ? '✅ 首帧基准图已锁定，请在上方生成或导入 3 段动作短片！'
            : '请先在第 1 步锁定并校验通过 1 张「纯绿幕带桌首帧基准图」';
        }
        sumEl.classList.toggle('all-ready', readyCount === 3);
      }
    }

    function renderBaseBanner() {
      const banner = $('vid-base-banner');
      const text = $('vid-base-text');
      const forceBtn = $('btn-vid-force-unlock');
      if (!banner || !text) return;

      const v = state.baseValidation;
      if (!v) {
        banner.classList.add('hidden');
        return;
      }
      banner.classList.remove('hidden', 'ok', 'warn', 'error');

      if (!v.localOk) {
        banner.classList.add('error');
        text.textContent = `❌ 本地检测未通过：${(v.issues || []).join('；')}`;
        forceBtn?.classList.add('hidden');
      } else if (v.usable || state.forceUnlocked) {
        banner.classList.add('ok');
        const scoreTag = v.score != null ? `（质检 ${v.score}/100）` : '';
        const pctTag = `绿幕 ${Math.round((v.greenRatio || 0) * 100)}%`;
        text.textContent = state.forceUnlocked
          ? `✅ 已人工放行解锁第 2 步（${pctTag}），可开始生成 3 段动作视频`
          : `✅ 绿幕首帧校验通过${scoreTag}（${pctTag}）！可直接生成 3 段视频`;
        forceBtn?.classList.add('hidden');
      } else {
        banner.classList.add('warn');
        text.textContent = `⚠️ AI 质检提醒${v.score != null ? ` (${v.score}/100)` : ''}：${(v.issues || []).join('；')}`;
        forceBtn?.classList.remove('hidden');
      }
      syncControls();
    }

    function renderClipCards() {
      const container = $('vid-clips-grid');
      if (!container) return;
      container.innerHTML = '';

      for (const meta of CLIP_METAS) {
        const clip = state.clips[meta.key];
        const ready = clip.alignedFrames.length > 0;
        const card = document.createElement('div');
        card.className = `vid-clip-card${ready ? ' ready' : ''}`;
        card.innerHTML = `
          <div class="vid-clip-head">
            <div>
              <div class="vid-clip-title">${meta.title}</div>
              <div class="vid-clip-desc">${meta.desc}</div>
            </div>
            <span class="slot-status ${ready ? 'ready' : ''}">${ready ? `✓ ${clip.alignedFrames.length} 帧就绪` : '待生成/导入'}</span>
          </div>

          <div class="vid-clip-actions">
            <button type="button" class="btn primary btn-xs" data-vid-gen="${meta.key}">🎬 视频 AI 生成</button>
            <button type="button" class="btn secondary btn-xs" data-vid-upload="${meta.key}">📁 导入 MP4/WebM/GIF</button>
            ${ready ? `<button type="button" class="btn danger btn-xs" data-vid-clear-clip="${meta.key}">清空</button>` : ''}
          </div>

          <div class="vid-trim-grid">
            <label class="vid-trim-item">
              <span>起点 <b>${clip.startPct}%</b></span>
              <input type="range" min="0" max="80" step="5" value="${clip.startPct}" data-vid-start="${meta.key}" ${!clip.source ? 'disabled' : ''} />
            </label>
            <label class="vid-trim-item">
              <span>终点 <b>${clip.endPct}%</b></span>
              <input type="range" min="20" max="100" step="5" value="${clip.endPct}" data-vid-end="${meta.key}" ${!clip.source ? 'disabled' : ''} />
            </label>
            <label class="vid-trim-item">
              <span>抽帧数</span>
              <select class="select-input select-xs" data-vid-count="${meta.key}">
                <option value="8" ${clip.targetCount === 8 ? 'selected' : ''}>8 帧</option>
                <option value="12" ${clip.targetCount === 12 ? 'selected' : ''}>12 帧</option>
                <option value="16" ${clip.targetCount === 16 ? 'selected' : ''}>16 帧</option>
              </select>
            </label>
            <label class="vid-trim-item">
              <span>循环方式</span>
              <select class="select-input select-xs" data-vid-loop="${meta.key}">
                <option value="pingpong" ${clip.loopMode === 'pingpong' ? 'selected' : ''}>🔄 往返 Ping-Pong</option>
                <option value="loop" ${clip.loopMode === 'loop' ? 'selected' : ''}>➡️ 顺序循环</option>
              </select>
            </label>
          </div>

          <div class="vid-strip-wrap">
            ${ready
              ? clip.alignedFrames.map((f, idx) => `
                  <div class="vid-thumb-item checkerboard">
                    <img src="${f.dataUrl}" alt="${meta.key}_${idx}" />
                    <button type="button" class="vid-thumb-del" title="剔除此废帧" data-vid-del-frame="${meta.key}:${idx}">×</button>
                  </div>
                `).join('')
              : `<div class="vid-strip-empty">生成或导入视频后，将自动抽帧去背并锁定首帧机位展示在此</div>`
            }
          </div>
        `;
        container.appendChild(card);
      }
      syncControls();
    }

    function realignAllClips() {
      const alignedMap = Animator.alignVideoClipsToLockedBase(
        {
          baseFrame: state.baseRawImageData,
          idle: state.clips.idle.rawFrames,
          typing: state.clips.typing.rawFrames,
          clicking: state.clips.clicking.rawFrames
        },
        {
          targetSize: 384,
          tolerance: 44
        }
      );

      for (const m of CLIP_METAS) {
        const list = alignedMap[m.key] || [];
        state.clips[m.key].alignedFrames = list.map((imgData) => {
          const canvas = imgDataToCanvas(imgData);
          return { dataUrl: canvas.toDataURL('image/png'), canvas };
        });
        state.frameData.clips[m.key] = {
          count: list.length,
          loopMode: state.clips[m.key].loopMode
        };
      }
      renderClipCards();
    }

    async function loadClipSource(clipKey, source, sourceLabel = '') {
      const clip = state.clips[clipKey];
      clip.source = source;
      clip.sourceLabel = sourceLabel;
      const frames = await extractFramesFromSource(source, {
        startPct: clip.startPct,
        endPct: clip.endPct,
        count: clip.targetCount
      });
      clip.rawFrames = frames;
      realignAllClips();
    }

    async function setBaseImage(dataUrl, label = 'base.png') {
      state.baseImageDataUrl = dataUrl;
      state.forceUnlocked = false;
      $('vid-base-preview').src = dataUrl;
      $('vid-base-preview').classList.remove('hidden');
      $('vid-base-placeholder')?.classList.add('hidden');
      if ($('vid-base-label')) $('vid-base-label').textContent = label;

      const id = await dataUrlToImageData(dataUrl, 768);
      state.baseRawImageData = id;
      const localRes = Animator.validateGreenScreenBaseLocal(id);

      state.baseValidation = {
        localOk: localRes.usable,
        usable: localRes.usable,
        status: localRes.status,
        greenRatio: localRes.greenRatio,
        issues: [...(localRes.issues || [])],
        score: null
      };
      renderBaseBanner();

      if (localRes.usable) {
        const chatCfg = readChatAiConfig();
        if (chatCfg?.apiKey && window.settingsAPI?.validateGreenBase) {
          try {
            const vRes = await window.settingsAPI.validateGreenBase({
              imageDataUrl: dataUrl,
              customReviewPrompt: ($('vid-prompt-review')?.value || '').trim(),
              chatAiConfig: chatCfg
            });
            if (state.baseImageDataUrl !== dataUrl) return;
            if (vRes.characterSummary) state.characterSummary = vRes.characterSummary;
            state.baseValidation = {
              localOk: true,
              usable: vRes.usable,
              status: vRes.usable ? 'ok' : 'warn',
              greenRatio: localRes.greenRatio,
              issues: vRes.usable ? [] : (vRes.issues || ['语义检查未完全达标']),
              score: vRes.score
            };
            renderBaseBanner();
          } catch {
            // 视觉校验接口不可用时保留本地绿幕检验结果
          }
        }
        if (state.clips.idle.rawFrames.length > 0 || state.clips.typing.rawFrames.length > 0 || state.clips.clicking.rawFrames.length > 0) {
          realignAllClips();
        }
      }
    }

    async function setRawReferenceImage(dataUrl, fileName = 'character.png') {
      state.refDataUrl = dataUrl;
      $('vid-ref-preview').src = dataUrl;
      $('vid-ref-preview').classList.remove('hidden');
      $('vid-ref-placeholder')?.classList.add('hidden');
      if ($('vid-ref-label')) $('vid-ref-label').textContent = fileName;
      if ($('vid-char-name') && !$('vid-char-name').value.trim()) {
        $('vid-char-name').value = fileName.replace(/\.[^.]+$/, '').slice(0, 16) || '视频萌宠';
      }
      syncControls();
    }

    async function runGenerateGreenBase() {
      if (!state.refDataUrl) {
        getToast('请先上传 1 张角色参考图');
        return;
      }
      const imgCfg = readImageAiConfig();
      if (!imgCfg?.apiKey) {
        getToast('请先在「多 AI 配置中心」填写并指派生图 AI');
        return;
      }
      const chatCfg = readChatAiConfig();
      state.busy = true;
      syncControls();
      $('vid-progress-box').classList.remove('hidden');
      $('vid-progress-bar').style.width = '22%';
      $('vid-progress-text').textContent = '🎨 正在根据参考图生成纯绿幕带桌首帧基准图...';

      const off = window.settingsAPI.onVideoClipProgress((info) => {
        if (info.message) $('vid-progress-text').textContent = info.message;
        if (info.phase === 'reviewing-base') $('vid-progress-bar').style.width = '75%';
      });

      try {
        const res = await window.settingsAPI.generateGreenBase({
          referenceImageDataUrl: state.refDataUrl,
          characterSummary: state.characterSummary,
          customBasePrompt: ($('vid-prompt-base')?.value || '').trim(),
          customReviewPrompt: ($('vid-prompt-review')?.value || '').trim(),
          imageAiConfig: imgCfg,
          chatAiConfig: chatCfg?.apiKey ? chatCfg : null,
          maxRetries: 1
        });
        $('vid-progress-bar').style.width = '100%';
        await setBaseImage(res.dataUrl, 'AI 绿幕首帧基准图');
        if (res.validation?.score != null) {
          $('vid-progress-text').textContent = `🎉 绿幕首帧生成完成（质检 ${res.validation.score}/100）`;
        } else {
          $('vid-progress-text').textContent = '🎉 绿幕首帧生成完成！';
        }
        getToast('绿幕首帧基准图已就绪');
      } catch (err) {
        $('vid-progress-text').textContent = `❌ 生成首帧失败：${err.message || err}`;
        getToast(`首帧生成失败：${err.message || err}`);
      } finally {
        off();
        state.busy = false;
        syncControls();
      }
    }

    async function runGenerateSingleClip(clipKey) {
      if (!isBaseApproved()) {
        getToast('请先锁定并校验通过绿幕首帧基准图');
        return;
      }
      const vidCfg = readVideoAiConfig();
      if (!vidCfg?.apiKey) {
        getToast('请先在「多 AI 配置中心」填写并指派「🎬 视频 AI」（或点击卡片拖入本地视频）');
        return;
      }

      const promptInputId = { idle: 'vid-prompt-idle', typing: 'vid-prompt-typing', clicking: 'vid-prompt-clicking' }[clipKey];
      const customPrompt = ($(promptInputId)?.value || '').trim();
      const res = await window.settingsAPI.generateVideoClip({
        clipKey,
        firstFrameDataUrl: state.baseImageDataUrl,
        customPrompt,
        videoAiConfig: vidCfg
      });

      $('vid-progress-text').textContent = `✂️ 正在从「${clipKey}」视频抽取透明帧并对齐锁定首帧...`;
      await loadClipSource(clipKey, res.videoDataUrl, `${clipKey}.mp4`);
    }

    async function runGenerateClips(keys) {
      if (!isBaseApproved()) {
        getToast('请先完成第 1 步绿幕首帧锁定与校验');
        return;
      }
      const vidCfg = readVideoAiConfig();
      if (!vidCfg?.apiKey) {
        getToast('请先在「多 AI 配置中心」配置「🎬 视频 AI」，或使用卡片上的本地 MP4/GIF 导入');
        return;
      }

      state.busy = true;
      syncControls();
      $('vid-progress-box').classList.remove('hidden');

      const off = window.settingsAPI.onVideoClipProgress((info) => {
        if (info.message) $('vid-progress-text').textContent = info.message;
      });

      try {
        for (let i = 0; i < keys.length; i++) {
          const k = keys[i];
          $('vid-progress-bar').style.width = `${Math.round(((i + 0.15) / keys.length) * 90)}%`;
          $('vid-progress-text').textContent = `[${i + 1}/${keys.length}] 正在调用视频 AI 生成「${k}」动作短片...`;
          await runGenerateSingleClip(k);
        }
        $('vid-progress-bar').style.width = '100%';
        $('vid-progress-text').textContent = '🎉 动作视频抽帧与绿幕对齐全部完成！请在第 3 步实时试玩并保存';
        getToast('视频动作帧序列已就绪！');
      } catch (err) {
        $('vid-progress-text').textContent = `❌ 生成失败：${err.message || err}`;
        getToast(`视频生成失败：${err.message || err}`);
      } finally {
        off();
        state.busy = false;
        syncControls();
      }
    }

    function drawTrialStage(t) {
      const canvas = $('vid-trial-canvas');
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      const sprites = {};
      for (const m of CLIP_METAS) {
        state.clips[m.key].alignedFrames.forEach((f, idx) => {
          if (f?.canvas) sprites[`${m.key}_${idx}`] = f.canvas;
        });
      }

      if (Object.keys(sprites).length === 0) {
        ctx.fillStyle = '#64748B';
        ctx.font = '13px "Microsoft YaHei", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('实时 0ms 瞬切试玩台（敲键盘或点鼠标即刻切换动作）', canvas.width / 2, 185);
        return;
      }

      const typingAuto = state.liveKeyDown || performance.now() < state.liveKeyHoldUntil;
      const isKeyDown = state.trialMode === 'typing' || (state.trialMode === 'auto' && typingAuto);
      const isMouseClicking = state.trialMode === 'clicking' || (state.trialMode === 'auto' && state.liveClickDown);

      const charMock = { id: 'video_preview', renderMode: 'frames', frameData: state.frameData };
      const activeKey = Animator.renderFramePet(ctx, {
        character: charMock,
        sprites,
        mode: 'ACTIVE',
        isKeyDown,
        isMouseClicking,
        time: t,
        bodyOffsetY: 0,
        rotation: 0,
        scaleX: 1,
        scaleY: 1,
        clipToDesk: false
      });

      ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
      ctx.fillRect(10, 10, 148, 22);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '11px monospace';
      ctx.textAlign = 'left';
      ctx.fillText(`ClipFrame: ${activeKey || 'idle_0'}`, 16, 25);
    }

    function startPreviewLoop() {
      if (state.rafId) return;
      const t0 = performance.now();
      const step = () => {
        const rootEl = $('video-studio-root');
        const tabEl = $('tab-studio');
        const visible = !document.hidden && rootEl && tabEl && tabEl.classList.contains('active');
        if (visible) {
          drawTrialStage((performance.now() - t0) / 1000);
        }
        state.rafId = requestAnimationFrame(step);
      };
      state.rafId = requestAnimationFrame(step);
    }

    function loadPromptsIntoDom() {
      let saved = {};
      try {
        saved = JSON.parse(localStorage.getItem(PROMPT_STORAGE_KEY) || '{}') || {};
      } catch {
        saved = {};
      }
      const pairs = [
        ['vid-prompt-base', 'baseImage'],
        ['vid-prompt-review', 'baseReview'],
        ['vid-prompt-idle', 'idle'],
        ['vid-prompt-typing', 'typing'],
        ['vid-prompt-clicking', 'clicking']
      ];
      for (const [elId, key] of pairs) {
        if ($(elId)) $(elId).value = saved[key] || defaultPrompts[key] || '';
      }
    }

    function persistPrompts() {
      const payload = {
        baseImage: ($('vid-prompt-base')?.value || '').trim(),
        baseReview: ($('vid-prompt-review')?.value || '').trim(),
        idle: ($('vid-prompt-idle')?.value || '').trim(),
        typing: ($('vid-prompt-typing')?.value || '').trim(),
        clicking: ($('vid-prompt-clicking')?.value || '').trim()
      };
      try {
        localStorage.setItem(PROMPT_STORAGE_KEY, JSON.stringify(payload));
      } catch {
        // Ignore
      }
    }

    function initPrompts() {
      ['vid-prompt-base', 'vid-prompt-review', 'vid-prompt-idle', 'vid-prompt-typing', 'vid-prompt-clicking'].forEach((id) => {
        $(id)?.addEventListener('input', persistPrompts);
      });
      $('btn-vid-prompts-reset')?.addEventListener('click', () => {
        try {
          localStorage.removeItem(PROMPT_STORAGE_KEY);
        } catch {
          // Ignore
        }
        loadPromptsIntoDom();
        getToast('已恢复内置默认首帧、质检与 3 段视频提示词');
      });
      loadPromptsIntoDom();
      window.settingsAPI?.getVideoPrompts?.()
        .then((defs) => {
          if (!defs) return;
          Object.assign(defaultPrompts, defs);
          loadPromptsIntoDom();
        })
        .catch(() => {});
    }

    function bindEvents() {
      let pendingUploadClipKey = null;

      $('btn-vid-pick-ref')?.addEventListener('click', async () => {
        const picked = await window.settingsAPI.selectImageFile();
        if (picked?.dataUrl) await setRawReferenceImage(picked.dataUrl, picked.fileName);
      });

      const refDrop = $('vid-ref-drop-zone');
      if (refDrop) {
        refDrop.addEventListener('dragover', (e) => {
          e.preventDefault();
          refDrop.classList.add('dragover');
        });
        refDrop.addEventListener('dragleave', () => refDrop.classList.remove('dragover'));
        refDrop.addEventListener('drop', (e) => {
          e.preventDefault();
          refDrop.classList.remove('dragover');
          const file = e.dataTransfer?.files?.[0];
          if (!file) return;
          const reader = new FileReader();
          reader.onload = () => setRawReferenceImage(reader.result, file.name);
          reader.readAsDataURL(file);
        });
      }

      $('btn-vid-pick-base')?.addEventListener('click', async () => {
        const picked = await window.settingsAPI.selectImageFile();
        if (picked?.dataUrl) await setBaseImage(picked.dataUrl, picked.fileName);
      });

      const baseDrop = $('vid-base-drop-zone');
      if (baseDrop) {
        baseDrop.addEventListener('dragover', (e) => {
          e.preventDefault();
          baseDrop.classList.add('dragover');
        });
        baseDrop.addEventListener('dragleave', () => baseDrop.classList.remove('dragover'));
        baseDrop.addEventListener('drop', (e) => {
          e.preventDefault();
          baseDrop.classList.remove('dragover');
          const file = e.dataTransfer?.files?.[0];
          if (!file) return;
          const reader = new FileReader();
          reader.onload = () => setBaseImage(reader.result, file.name);
          reader.readAsDataURL(file);
        });
      }

      $('btn-vid-force-unlock')?.addEventListener('click', () => {
        if (!state.baseValidation?.localOk) return;
        state.forceUnlocked = true;
        renderBaseBanner();
      });

      $('btn-vid-gen-base')?.addEventListener('click', runGenerateGreenBase);
      $('btn-vid-gen-all')?.addEventListener('click', () => runGenerateClips(['idle', 'typing', 'clicking']));

      const clipsGrid = $('vid-clips-grid');
      if (clipsGrid) {
        clipsGrid.addEventListener('click', (e) => {
          const genBtn = e.target.closest('[data-vid-gen]');
          if (genBtn) {
            runGenerateClips([genBtn.dataset.vidGen]);
            return;
          }
          const upBtn = e.target.closest('[data-vid-upload]');
          if (upBtn) {
            pendingUploadClipKey = upBtn.dataset.vidUpload;
            $('vid-clip-file-input')?.click();
            return;
          }
          const clrBtn = e.target.closest('[data-vid-clear-clip]');
          if (clrBtn) {
            const k = clrBtn.dataset.vidClearClip;
            state.clips[k] = makeEmptyClip();
            realignAllClips();
            return;
          }
          const delBtn = e.target.closest('[data-vid-del-frame]');
          if (delBtn) {
            const [k, idxStr] = delBtn.dataset.vidDelFrame.split(':');
            const idx = Number(idxStr);
            if (state.clips[k] && Number.isInteger(idx) && state.clips[k].rawFrames.length > 1) {
              state.clips[k].rawFrames.splice(idx, 1);
              realignAllClips();
              getToast(`已剔除「${k}」第 ${idx + 1} 帧`);
            } else {
              getToast('每段至少保留 1 帧，如需重做请点「清空」');
            }
          }
        });

        clipsGrid.addEventListener('change', async (e) => {
          const t = e.target;
          const startKey = t.dataset?.vidStart;
          const endKey = t.dataset?.vidEnd;
          const countKey = t.dataset?.vidCount;
          const loopKey = t.dataset?.vidLoop;

          if (loopKey) {
            state.clips[loopKey].loopMode = t.value === 'loop' ? 'loop' : 'pingpong';
            state.frameData.clips[loopKey].loopMode = state.clips[loopKey].loopMode;
            return;
          }

          const key = startKey || endKey || countKey;
          if (!key || !state.clips[key]) return;
          const clip = state.clips[key];
          if (startKey) clip.startPct = Math.min(Number(t.value) || 0, clip.endPct - 10);
          if (endKey) clip.endPct = Math.max(Number(t.value) || 100, clip.startPct + 10);
          if (countKey) clip.targetCount = clamp(Number(t.value) || 12, 4, 16);

          if (clip.source) {
            state.busy = true;
            syncControls();
            try {
              await loadClipSource(key, clip.source, clip.sourceLabel);
            } catch (err) {
              getToast(`重新抽帧失败：${err.message || err}`);
            } finally {
              state.busy = false;
              syncControls();
            }
          }
        });
      }

      $('vid-clip-file-input')?.addEventListener('change', async (e) => {
        const file = e.target.files?.[0];
        const key = pendingUploadClipKey;
        e.target.value = '';
        if (!file || !key) return;
        state.busy = true;
        syncControls();
        $('vid-progress-box')?.classList.remove('hidden');
        $('vid-progress-bar').style.width = '40%';
        $('vid-progress-text').textContent = `✂️ 正在从「${file.name}」抽帧去背并锚定到首帧...`;
        try {
          await loadClipSource(key, file, file.name);
          $('vid-progress-bar').style.width = '100%';
          $('vid-progress-text').textContent = `✅ 已导入并对齐「${file.name}」`;
          getToast(`已成功导入「${key}」动作段`);
        } catch (err) {
          $('vid-progress-text').textContent = `❌ 导入失败：${err.message || err}`;
          getToast(`导入失败：${err.message || err}`);
        } finally {
          state.busy = false;
          syncControls();
        }
      });

      const trialCanvas = $('vid-trial-canvas');
      if (trialCanvas) {
        trialCanvas.addEventListener('mousedown', () => {
          state.liveClickDown = true;
        });
      }
      window.addEventListener('mouseup', () => {
        state.liveClickDown = false;
      });
      window.addEventListener('keydown', (e) => {
        const rootEl = $('video-studio-root');
        const tabEl = $('tab-studio');
        if (!rootEl || !tabEl || !tabEl.classList.contains('active')) return;
        if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
        state.liveKeyDown = true;
        state.liveKeyHoldUntil = performance.now() + 160;
        if (e.code === 'Space') e.preventDefault();
      });
      window.addEventListener('keyup', () => {
        state.liveKeyDown = false;
      });

      document.querySelectorAll('[data-vid-trial]').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.trialMode = btn.dataset.vidTrial;
          document.querySelectorAll('[data-vid-trial]').forEach((b) => b.classList.toggle('active', b === btn));
        });
      });

      $('vid-fps')?.addEventListener('input', (e) => {
        state.frameData.fps = clamp(Number(e.target.value) || 10, 4, 16);
        syncControls();
      });
      $('vid-offset-y')?.addEventListener('input', (e) => {
        state.frameData.bodyOffsetY = clamp(Number(e.target.value) || 0, -80, 80);
        syncControls();
      });
      $('vid-scale')?.addEventListener('input', (e) => {
        state.frameData.bodyScale = clamp(Number(e.target.value) || 1, 0.65, 1.5);
        syncControls();
      });

      $('btn-vid-save')?.addEventListener('click', async () => {
        const btn = $('btn-vid-save');
        const orig = btn.textContent;
        btn.textContent = '⏳ 正在保存并切换上岗...';
        state.busy = true;
        syncControls();

        try {
          const name = $('vid-char-name')?.value.trim() || '视频萌宠';
          const greeting = $('vid-char-greeting')?.value.trim() || `你好呀~ 我是 ${name}！`;
          const images = {};
          for (const m of CLIP_METAS) {
            const frames = state.clips[m.key].alignedFrames;
            frames.forEach((f, idx) => {
              images[`${m.key}_${idx}`] = f.dataUrl;
            });
            state.frameData.clips[m.key] = {
              count: frames.length,
              loopMode: state.clips[m.key].loopMode
            };
          }
          images.frameIdle = images.idle_0;
          images.neutral = images.idle_0;

          const charId = `vid_${Date.now().toString(36)}`;
          const res = await window.settingsAPI.saveCustomCharacter({
            id: charId,
            name,
            greeting,
            farewell: `${name} 去休息啦~`,
            renderMode: 'frames',
            frameData: state.frameData,
            theme: {
              deskTop: '#EBF5FF',
              deskEdge: '#B8DBFF',
              deskOutline: '#2B3A67',
              keyboardBody: '#27365B',
              keyboardTrim: '#60A5FA',
              keycapIdle: '#EFF6FF',
              keycapIdleBorder: '#93C5FD',
              keycapActive: '#38BDF8',
              keycapGlow: 'rgba(56, 189, 248, 0.72)',
              mousepad: '#D8ECFF',
              mousepadBorder: '#7DD3FC',
              mouseBody: '#F8FBFF',
              mouseAccent: '#38BDF8',
              mouseOutline: '#2B3A67',
              sleeveMain: '#30385F',
              sleeveLight: '#3E4B78',
              sleeveDark: '#1E2440',
              sleeveTrim: '#E2E8F0',
              laceColor: '#FFFFFF',
              laceShade: '#DCE8F8',
              bowColor: '#F472B6',
              skin: '#FFE8DD',
              skinShade: '#F6BEB2',
              outline: '#273152',
              particleType: 'bubble',
              particleColors: ['#7DD3FC', '#38BDF8', '#BAE6FD', '#FFFFFF'],
              rightClickColor: '#F472B6',
              rightClickGlow: 'rgba(244, 114, 182, 0.32)'
            },
            images,
            activateImmediately: true
          });

          onSaved(res);
          getToast(`「${name}」已保存并切换上岗（支持抓起拎起与像素防穿透）！`);
        } catch (err) {
          getToast(`保存失败：${err.message || err}`);
        } finally {
          state.busy = false;
          btn.textContent = orig;
          syncControls();
        }
      });

      $('btn-vid-clear')?.addEventListener('click', () => {
        state.refDataUrl = null;
        state.characterSummary = '';
        state.baseImageDataUrl = null;
        state.baseRawImageData = null;
        state.baseValidation = null;
        state.forceUnlocked = false;
        state.clips = { idle: makeEmptyClip(), typing: makeEmptyClip(), clicking: makeEmptyClip() };
        state.frameData = Animator.normalizeFrameData({ mode: 'clips', fps: 10, loopMode: 'pingpong', showDesk: false });
        if ($('vid-char-name')) $('vid-char-name').value = '';
        if ($('vid-char-greeting')) $('vid-char-greeting').value = '';
        $('vid-ref-preview')?.classList.add('hidden');
        $('vid-ref-placeholder')?.classList.remove('hidden');
        if ($('vid-ref-label')) $('vid-ref-label').textContent = '尚未选择参考图';
        $('vid-base-preview')?.classList.add('hidden');
        $('vid-base-placeholder')?.classList.remove('hidden');
        if ($('vid-base-label')) $('vid-base-label').textContent = '尚未锁定首帧图';
        $('vid-progress-box')?.classList.add('hidden');
        renderBaseBanner();
        renderClipCards();
        getToast('已清空视频工坊草稿');
      });
    }

    bindEvents();
    initPrompts();
    renderClipCards();
    startPreviewLoop();

    return { state, renderClipCards, syncControls };
  }

  root.VideoStudio = {
    createVideoStudioController
  };
})(typeof window !== 'undefined' ? window : globalThis);
