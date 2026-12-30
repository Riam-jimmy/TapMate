(function (root) {
  const MAX_SIDE = 480;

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

  function imgDataToPngUrl(imageData) {
    return imgDataToCanvas(imageData).toDataURL('image/png');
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

  async function extractFramesFromGifFile(file, targetCount = 8) {
    if (typeof ImageDecoder !== 'function') {
      throw new Error('当前环境不支持 GIF 解码，请优先使用 MP4/WebM 视频或动作图集');
    }
    const buf = await file.arrayBuffer();
    const decoder = new ImageDecoder({ data: buf, type: 'image/gif' });
    await decoder.tracks.ready;
    const track = decoder.tracks.selectedTrack;
    const total = Math.max(1, track?.frameCount || 1);
    const pickCount = Math.min(total, targetCount);
    const step = total / pickCount;
    const frames = [];

    try {
      for (let i = 0; i < pickCount; i++) {
        const frameIdx = Math.min(total - 1, Math.floor(i * step));
        const res = await decoder.decode({ frameIndex: frameIdx });
        const bmp = res.image;
        const w0 = bmp.displayWidth || bmp.codedWidth || 320;
        const h0 = bmp.displayHeight || bmp.codedHeight || 320;
        const scale = Math.min(1, MAX_SIDE / Math.max(w0, h0));
        const w = Math.max(32, Math.round(w0 * scale));
        const h = Math.max(32, Math.round(h0 * scale));
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        const ctx = c.getContext('2d');
        ctx.drawImage(bmp, 0, 0, w, h);
        bmp.close();
        frames.push({ width: w, height: h, data: ctx.getImageData(0, 0, w, h).data });
      }
    } finally {
      decoder.close();
    }
    return frames;
  }

  async function extractFramesFromVideoFile(file, targetCount = 8) {
    const objectUrl = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.src = objectUrl;

    try {
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('视频加载超时')), 10000);
        video.onloadeddata = () => {
          clearTimeout(timer);
          resolve();
        };
        video.onerror = () => {
          clearTimeout(timer);
          reject(new Error('不支持的视频编码格式，请转为 MP4(H.264) 或 WebM'));
        };
      });

      const dur = Math.max(0.2, Math.min(20, Number(video.duration) || 2));
      const vw = video.videoWidth || 320;
      const vh = video.videoHeight || 320;
      const scale = Math.min(1, MAX_SIDE / Math.max(vw, vh));
      const w = Math.max(32, Math.round(vw * scale));
      const h = Math.max(32, Math.round(vh * scale));
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d');
      const frames = [];

      for (let i = 0; i < targetCount; i++) {
        const targetTime = targetCount === 1 ? 0 : (i / (targetCount - 1)) * Math.max(0.05, dur - 0.05);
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
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  }

  function createFrameStudioController(deps = {}) {
    const Animator = root.FrameAnimator;
    const RigEngine = root.Rig2DEngine;
    const $ = (id) => document.getElementById(id);
    const getToast = deps.showToast || (() => {});
    const readImageAiConfig = deps.readImageAiConfig || (() => ({}));
    const readChatAiConfig = deps.readChatAiConfig || (() => ({}));
    const onSaved = deps.onSaved || (() => {});

    const PROMPT_STORAGE_KEY = 'tapmate_frame_prompts_v3';
    const defaultPrompts = {
      anchoredIdle: '',
      anchoredAction: '',
      anchoredReviewIdle: '',
      anchoredReviewAction: '',
      genCore: '',
      genExtra: '',
      reviewCore: '',
      reviewExtra: ''
    };

    const state = {
      subMode: 'sheet', // 'sheet' | 'sequence'
      refDataUrl: null,
      validation: null,
      characterSummary: '',
      frames: {}, // { [frameKey]: { dataUrl, canvas } }
      seqFrames: [], // [{ dataUrl, canvas }]
      frameData: Animator.normalizeFrameData({ mode: 'sheet', fps: 8, bodyOffsetY: 0, bodyScale: 1, showDesk: false }),
      trialAction: 'auto', // 'auto' | 'typing' | 'clicking' | 'blink' | 'yawn' | 'stretch' | 'lifted'
      liveKeyDown: false,
      liveKeyHoldUntil: 0,
      liveStrikeCount: 0,
      liveClickDown: false,
      livePulse: 0,
      busy: false,
      rafId: null
    };

    const CORE_META = [
      { key: 'frameIdle', label: '帧 1 · 乖巧待机', desc: '双手自然轻放于鼠键上方' },
      { key: 'frameTapLeft', label: '帧 2 · 右手点击鼠标', desc: '角色右手（画面左侧）按下鼠标' },
      { key: 'frameTapRight', label: '帧 3 · 左手敲击键盘', desc: '角色左手（画面右侧）敲击键盘' },
      { key: 'frameTapBoth', label: '帧 4 · 键鼠同时操作', desc: '左手敲键盘 + 右手点鼠标联动' }
    ];
    const EXTRA_META = [
      { key: 'frameBlink', label: '扩展 · 开心眨眼', desc: '眨眼与打盹时显示' },
      { key: 'frameYawn', label: '扩展 · 打哈欠/投喂', desc: '闲置哈欠与投喂显示' },
      { key: 'frameStretch', label: '扩展 · 高举伸懒腰', desc: '高举双臂伸懒腰显示' },
      { key: 'frameLifted', label: '扩展 · 被拎起悬空', desc: '鼠标抓起窗口时显示' }
    ];

    function syncControls() {
      const hasCore = Boolean(state.frames.frameIdle?.dataUrl);
      const hasSeq = state.seqFrames.length >= 2;
      const canSave = (state.subMode === 'sheet' ? hasCore : hasSeq) && !state.busy;

      $('btn-frame-save').disabled = !canSave;
      $('btn-frame-ai-core').disabled = !state.refDataUrl || state.busy || state.validation?.usable === false;
      $('btn-frame-ai-extra').disabled = !state.refDataUrl || state.busy || state.validation?.usable === false;

      $('frame-offset-y').value = String(state.frameData.bodyOffsetY);
      $('val-frame-offset-y').textContent = `${Math.round(state.frameData.bodyOffsetY)} px`;
      $('frame-scale').value = String(state.frameData.bodyScale);
      $('val-frame-scale').textContent = `${Math.round(state.frameData.bodyScale * 100)}%`;
      $('frame-fps').value = String(state.frameData.fps);
      $('val-frame-fps').textContent = `${state.frameData.fps} FPS`;
      $('chk-frame-show-desk').checked = state.frameData.showDesk !== false;
      $('frame-fps-row').classList.toggle('hidden', state.subMode !== 'sequence');

      const summaryEl = $('frame-ready-summary');
      if (state.subMode === 'sheet') {
        const done = CORE_META.filter((m) => state.frames[m.key]?.dataUrl).length;
        summaryEl.textContent = done >= 4
          ? '✅ 核心 4 帧已切分对齐就绪，下方敲键盘/点击可立即试玩并保存！'
          : (hasCore ? `已完成 ${done}/4 帧（已可保存，建议生成 4 帧完整动作）` : '上传 1 张图后点击「一键生成 2×2 动作图集」即可直出 4 帧');
        summaryEl.classList.toggle('all-ready', done >= 4);
      } else {
        summaryEl.textContent = hasSeq
          ? `✅ 已提取并对齐 ${state.seqFrames.length} 帧循环动画，直接保存即可上岗！`
          : '拖入 MP4 / WebM / GIF 短片，自动抽帧并去背对齐';
        summaryEl.classList.toggle('all-ready', hasSeq);
      }
    }

    function renderFrameGrids() {
      const renderGroup = (containerId, metas) => {
        const box = $(containerId);
        if (!box) return;
        box.innerHTML = '';
        for (const m of metas) {
          const item = state.frames[m.key];
          const card = document.createElement('div');
          card.className = `slot-card${item?.dataUrl ? ' ready' : ''}`;
          card.innerHTML = `
            <div class="slot-head">
              <span class="slot-title">${m.label}</span>
              <span class="slot-status ${item?.dataUrl ? 'ready' : ''}">${item?.dataUrl ? '✓ 就绪' : '待生成'}</span>
            </div>
            <div class="checkerboard slot-preview-box">
              ${item?.dataUrl ? `<img src="${item.dataUrl}" alt="${m.label}" />` : `<div class="slot-empty-hint">${m.desc}</div>`}
            </div>
            <div class="slot-actions">
              <button type="button" class="btn secondary btn-xs" data-frame-upload="${m.key}">📁 替换单帧</button>
              ${item?.dataUrl ? `<button type="button" class="btn danger btn-xs" data-frame-clear="${m.key}">✕</button>` : ''}
            </div>
          `;
          box.appendChild(card);
        }
      };

      renderGroup('frame-core-grid', CORE_META);
      renderGroup('frame-extra-grid', EXTRA_META);

      const seqGrid = $('frame-seq-grid');
      if (seqGrid) {
        seqGrid.innerHTML = '';
        state.seqFrames.forEach((f, idx) => {
          const tile = document.createElement('div');
          tile.className = 'frame-seq-tile';
          tile.innerHTML = `
            <div class="checkerboard frame-seq-thumb"><img src="${f.dataUrl}" alt="帧 ${idx + 1}" /></div>
            <div class="frame-seq-foot">
              <span>#${idx + 1}</span>
              <button type="button" class="btn danger btn-xs" data-seq-del="${idx}">✕</button>
            </div>
          `;
          seqGrid.appendChild(tile);
        });
      }
      syncControls();
    }

    function renderValidation(localRes, visionRes = null) {
      const banner = $('frame-validation-banner');
      const text = $('frame-validation-text');
      if (!banner || !text) return;
      if (!localRes) {
        banner.classList.add('hidden');
        state.validation = null;
        return;
      }
      const issues = [...(localRes.issues || []), ...(visionRes?.issues || [])];
      let level = localRes.status;
      if (visionRes && !visionRes.usable) level = 'error';
      else if (visionRes && visionRes.score < 70 && level === 'ok') level = 'warn';
      state.validation = { usable: level !== 'error', level, localRes, visionRes };
      if (visionRes?.characterSummary) state.characterSummary = visionRes.characterSummary;

      banner.classList.remove('hidden', 'ok', 'warn', 'error');
      banner.classList.add(level);
      if (level === 'ok') {
        const trait = visionRes?.characterSummary ? ` · 角色特征：${visionRes.characterSummary}` : '';
        text.textContent = `✅ 原图体检通过（${localRes.metrics.width}×${localRes.metrics.height}）${trait}`;
      } else {
        text.textContent = `${level === 'error' ? '❌ 原图不可用：' : '⚠️ 提示：'}${issues.join('；')}`;
      }
      syncControls();
    }

    async function setReferenceImage(dataUrl, fileName = 'character.png') {
      state.refDataUrl = dataUrl;
      state.characterSummary = '';
      $('frame-ref-preview').src = dataUrl;
      $('frame-ref-preview').classList.remove('hidden');
      $('frame-drop-placeholder').classList.add('hidden');
      $('frame-file-label').textContent = fileName;

      if (!$('frame-char-name').value.trim()) {
        $('frame-char-name').value = fileName.replace(/\.[^.]+$/, '').slice(0, 16) || '帧动画萌宠';
      }

      if (RigEngine) {
        const id = await dataUrlToImageData(dataUrl, 448);
        const localRes = RigEngine.validateUploadedImageLocal(id);
        renderValidation(localRes);
        const chatCfg = readChatAiConfig();
        if (localRes.usable && chatCfg?.apiKey && window.settingsAPI.validateReferenceImage) {
          window.settingsAPI.validateReferenceImage({ imageDataUrl: dataUrl, chatAiConfig: chatCfg })
            .then((vRes) => {
              if (state.refDataUrl === dataUrl) renderValidation(localRes, vRes);
            })
            .catch(() => {});
        }
      }
      syncControls();
    }

    async function runSheetGeneration(sheetType = 'core') {
      if (!state.refDataUrl) {
        getToast('请先上传 1 张人物参考图');
        return;
      }
      if (sheetType === 'extra' && !state.frames.frameIdle?.dataUrl) {
        getToast('请先生成「锁定待机底图 + 3 动作帧」，再补生成扩展表情');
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
      $('frame-progress-box').classList.remove('hidden');
      $('frame-progress-bar').style.width = '10%';

      const keys = sheetType === 'extra' ? Animator.FRAME_EXTRA_KEYS : Animator.FRAME_SHEET_KEYS;
      const rawCutouts = {};
      const cleanOne = async (frameKey, dataUrl) => {
        const id = await dataUrlToImageData(dataUrl, 768);
        const cleaned = RigEngine ? RigEngine.smartRemoveBackground(id, { tolerance: 44 }) : id;
        rawCutouts[frameKey] = cleaned;
        const [aligned] = Animator.alignFramesToReferenceAnchor([cleaned], 384);
        const canvas = imgDataToCanvas(aligned);
        state.frames[frameKey] = { dataUrl: canvas.toDataURL('image/png'), canvas };
        renderFrameGrids();
      };

      const cleanQueue = [];
      const off = window.settingsAPI.onAnchoredFramesProgress((info) => {
        if (info.message) $('frame-progress-text').textContent = info.message;
        if (info.step && info.total) {
          const frac = info.phase === 'frame-done'
            ? info.step / info.total
            : (info.step - 0.55) / info.total;
          $('frame-progress-bar').style.width = `${Math.max(10, Math.min(92, Math.round(frac * 92)))}%`;
        }
        if (info.phase === 'frame-done' && info.frameKey && info.dataUrl) {
          cleanQueue.push(cleanOne(info.frameKey, info.dataUrl));
        }
      });

      try {
        const idlePromptVal = ($('frame-prompt-core')?.value || '').trim();
        const extraPromptVal = ($('frame-prompt-extra')?.value || '').trim();
        const reviewIdleVal = ($('frame-review-prompt-core')?.value || '').trim();

        const res = await window.settingsAPI.generateAnchoredFrames({
          setType: sheetType,
          referenceImageDataUrl: state.refDataUrl,
          baseIdleDataUrl: sheetType === 'extra' ? (state.frames.frameIdle?.dataUrl || null) : null,
          characterSummary: state.characterSummary,
          customIdlePrompt: idlePromptVal,
          customActionPrompt: sheetType === 'extra' ? extraPromptVal : '',
          customReviewPrompt: reviewIdleVal,
          imageAiConfig: imgCfg,
          chatAiConfig: chatCfg?.apiKey ? chatCfg : null,
          maxRetries: 2
        });

        await Promise.all(cleanQueue);
        for (const k of keys) {
          if (!rawCutouts[k] && res.frames?.[k]) {
            await cleanOne(k, res.frames[k]);
          }
        }

        // 全组联合像素级锚定对齐：防止抬手/动作切换时整体大小缩放抖动
        $('frame-progress-text').textContent = '✂️ 正在执行锁底逐帧像素锚定对齐...';
        const anchorGroupKeys = sheetType === 'extra'
          ? ['frameIdle', 'frameBlink', 'frameYawn', 'frameStretch']
          : keys;
        const validGroupKeys = anchorGroupKeys.filter((k) => Boolean(rawCutouts[k]));
        if (validGroupKeys.length >= 2) {
          const alignedList = Animator.alignFramesToReferenceAnchor(
            validGroupKeys.map((k) => rawCutouts[k]),
            384
          );
          validGroupKeys.forEach((k, idx) => {
            if (k === 'frameIdle' && sheetType === 'extra') return;
            const canvas = imgDataToCanvas(alignedList[idx]);
            state.frames[k] = { dataUrl: canvas.toDataURL('image/png'), canvas };
          });
        }

        $('frame-progress-bar').style.width = '100%';
        const scores = Object.values(res.reviews || {}).map((r) => r?.score).filter((n) => typeof n === 'number');
        const avg = scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null;
        const scoreTag = avg != null ? `（锁底逐帧质检均分 ${avg}/100）` : '';
        $('frame-progress-text').textContent = `🎉 锁底逐帧生成与对齐完成${scoreTag}！试玩台敲键盘/点鼠标验证效果`;
        renderFrameGrids();
        getToast(`已完成锁底逐帧生成${scoreTag}`);
      } catch (err) {
        $('frame-progress-text').textContent = `❌ 生成失败：${err.message || err}`;
        getToast(`生成失败：${err.message || err}`);
      } finally {
        off();
        state.busy = false;
        syncControls();
      }
    }

    async function handleMediaUpload(file) {
      if (!file) return;
      state.busy = true;
      syncControls();
      $('frame-progress-box').classList.remove('hidden');
      $('frame-progress-bar').style.width = '25%';
      $('frame-progress-text').textContent = `正在从「${file.name}」抽帧...`;

      try {
        const count = Math.max(4, Math.min(12, Number($('frame-extract-count').value) || 8));
        const isGif = file.type === 'image/gif' || /\.gif$/i.test(file.name);
        const rawFrames = isGif
          ? await extractFramesFromGifFile(file, count)
          : await extractFramesFromVideoFile(file, count);

        $('frame-progress-bar').style.width = '70%';
        $('frame-progress-text').textContent = `正在对 ${rawFrames.length} 帧执行自动去背与底边对齐...`;
        const aligned = Animator.normalizeFrameSequence(rawFrames, {
          targetSize: 320,
          skipBgRemoval: Boolean($('chk-frame-keep-bg')?.checked)
        });
        state.seqFrames = aligned.map((imgData) => {
          const canvas = imgDataToCanvas(imgData);
          return { dataUrl: canvas.toDataURL('image/png'), canvas };
        });
        state.frameData.frameCount = state.seqFrames.length;
        if (!$('frame-char-name').value.trim()) {
          $('frame-char-name').value = file.name.replace(/\.[^.]+$/, '').slice(0, 16) || '动画萌宠';
        }

        $('frame-progress-bar').style.width = '100%';
        $('frame-progress-text').textContent = `✅ 已提取并对齐 ${state.seqFrames.length} 帧动画！`;
        renderFrameGrids();
        getToast(`成功导入 ${state.seqFrames.length} 帧循环动画`);
      } catch (err) {
        $('frame-progress-text').textContent = `❌ 抽帧失败：${err.message || err}`;
        getToast(`扣帧失败：${err.message || err}`);
      } finally {
        state.busy = false;
        syncControls();
      }
    }

    function drawDeskFront(ctx, isTyping, isClicking, keyPulse, t = 0) {
      const rr = (x, y, w, h, r) => {
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, r);
      };
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(58, 272);
      ctx.bezierCurveTo(155, 250, 265, 250, 362, 272);
      ctx.lineTo(360, 322);
      ctx.bezierCurveTo(260, 306, 160, 306, 60, 322);
      ctx.closePath();
      ctx.fillStyle = '#EBF5FF';
      ctx.fill();
      ctx.lineWidth = 2.4;
      ctx.strokeStyle = '#2B3A67';
      ctx.stroke();

      // 左侧 +12° 鼠标垫
      ctx.save();
      ctx.translate(151, 282);
      ctx.rotate(0.21);
      rr(-34, -18, 68, 36, 9);
      ctx.fillStyle = '#D8ECFF';
      ctx.fill();
      ctx.strokeStyle = '#7DD3FC';
      ctx.stroke();
      ctx.restore();

      // 立体迷你鼠标（180° 翻转：上方为圆润掌托，下方前沿为左右键、滚轮与出线，与桌面主渲染完全一致）
      ctx.save();
      const mx = Math.sin(t * 2.1) * 5;
      const my = Math.cos(t * 1.6) * 2.5 + (isClicking ? 1.5 : 0);
      ctx.translate(151 + mx, 280 + my);
      ctx.rotate(-0.08 + (mx / 5) * 0.04);

      ctx.beginPath();
      ctx.ellipse(1, 2.5, 13.5, 17, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(20, 28, 56, 0.16)';
      ctx.fill();

      // 下方前端出线
      ctx.beginPath();
      ctx.moveTo(0, 16);
      ctx.quadraticCurveTo(2, 21, 9, 20.5);
      ctx.lineWidth = 1.9;
      ctx.lineCap = 'round';
      ctx.strokeStyle = '#2B3A67';
      ctx.stroke();

      // 鼠标主体
      ctx.beginPath();
      ctx.ellipse(0, 0, 13, 16.5, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.lineWidth = 1.9;
      ctx.strokeStyle = '#2B3A67';
      ctx.stroke();

      // 角色右手食指按下左键 -> 180° 翻转后位于右下区 (x > 0, y > 0)
      if (isClicking) {
        ctx.beginPath();
        ctx.ellipse(5.2, 7.5, 5.2, 6.8, -0.1, 0, Math.PI);
        ctx.fillStyle = '#7DD3FC';
        ctx.globalAlpha = 0.72;
        ctx.fill();
        ctx.globalAlpha = 1;
      }

      // 掌托分界弧线 + 向下延伸的左右键中缝
      ctx.beginPath();
      ctx.moveTo(-11.5, 1);
      ctx.quadraticCurveTo(0, -1.2, 11.5, 1);
      ctx.moveTo(0, 0);
      ctx.lineTo(0, 16);
      ctx.lineWidth = 1.3;
      ctx.strokeStyle = '#2B3A67';
      ctx.stroke();

      // 朝下正中滚轮
      rr(-2.1, 4.2, 4.2, 7.2, 2);
      ctx.fillStyle = isClicking ? '#38BDF8' : '#7DD3FC';
      ctx.fill();
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = '#2B3A67';
      ctx.stroke();
      ctx.restore();

      // 右侧 -12° 机械小键盘
      ctx.save();
      ctx.translate(258, 281 + (isTyping ? keyPulse * 1.4 : 0));
      ctx.rotate(-0.21);
      rr(-46, -16, 92, 32, 8);
      ctx.fillStyle = '#27365B';
      ctx.fill();
      for (let r = 0; r < 2; r++) {
        for (let c = 0; c < 6; c++) {
          rr(-39 + c * 13.5, -10 + r * 12, 11, 9, 2.5);
          ctx.fillStyle = (isTyping && ((r + c) % 3 === Math.floor(keyPulse * 3))) ? '#38BDF8' : '#EFF6FF';
          ctx.fill();
        }
      }
      ctx.restore();
      ctx.restore();
    }

    function drawTrialStage(t) {
      const canvas = $('frame-trial-canvas');
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      const sprites = {};
      if (state.subMode === 'sheet') {
        for (const [k, v] of Object.entries(state.frames)) {
          if (v?.canvas) sprites[k] = v.canvas;
        }
      } else {
        state.seqFrames.forEach((f, idx) => {
          if (f?.canvas) sprites[`seq${idx}`] = f.canvas;
        });
      }

      const modeMap = {
        auto: {
          mode: 'ACTIVE',
          expr: 'neutral',
          typing: state.liveKeyDown || performance.now() < state.liveKeyHoldUntil,
          clicking: state.liveClickDown
        },
        typing: { mode: 'ACTIVE', expr: 'neutral', typing: true, clicking: false },
        clicking: { mode: 'ACTIVE', expr: 'neutral', typing: false, clicking: true },
        blink: { mode: 'IDLE_CALM', expr: 'blink', typing: false, clicking: false },
        yawn: { mode: 'YAWN', expr: 'yawn', typing: false, clicking: false },
        stretch: { mode: 'STRETCH', expr: 'stretch', typing: false, clicking: false },
        lifted: { mode: 'DRAGGED', expr: 'lifted', typing: false, clicking: false }
      };
      const cfg = modeMap[state.trialAction] || modeMap.auto;
      const isTyping = cfg.typing || state.trialAction === 'typing';
      const isClicking = cfg.clicking || state.trialAction === 'clicking';
      const strikeCnt = state.trialAction === 'typing' ? Math.floor(t * 7) : state.liveStrikeCount;
      const pulse = isTyping ? Math.abs(Math.sin(t * 14)) : state.livePulse;
      state.livePulse = Math.max(0, state.livePulse - 0.08);
      const showDeskNow = state.frameData.showDesk && cfg.mode !== 'DRAGGED';

      if (Object.keys(sprites).length === 0) {
        if (showDeskNow) {
          drawDeskFront(ctx, isTyping, isClicking, pulse, t);
        }
        ctx.fillStyle = '#64748B';
        ctx.font = '13px "Microsoft YaHei", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('2D 游戏帧动画试玩台（在此点击或直接按键盘测试）', canvas.width / 2, 145);
        return;
      }

      const hasBuiltInDesk = !state.frameData.showDesk;
      const charMock = { id: 'frame_preview', renderMode: 'frames', frameData: state.frameData };
      const activeKey = Animator.renderFramePet(ctx, {
        character: charMock,
        sprites,
        mode: cfg.mode,
        expression: cfg.expr,
        isKeyDown: isTyping,
        keyStrikeCount: strikeCnt,
        isMouseClicking: isClicking,
        keyStrikePulse: pulse,
        clickPulse: isClicking ? 0.8 : 0,
        isHyper: false,
        time: t,
        bodyOffsetY: hasBuiltInDesk ? 0 : Math.sin(t * 2.6) * 1.6,
        rotation: cfg.mode === 'DRAGGED' ? Math.sin(t * 4) * 0.12 : 0,
        clipToDesk: showDeskNow
      });

      if (showDeskNow) {
        drawDeskFront(ctx, isTyping, isClicking, pulse, t);
      }

      ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
      ctx.fillRect(10, 10, 128, 22);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '11px monospace';
      ctx.textAlign = 'left';
      ctx.fillText(`Frame: ${activeKey || 'idle'}`, 16, 25);
    }

    function startPreviewLoop() {
      if (state.rafId) return;
      const t0 = performance.now();
      const step = () => {
        const rootEl = $('frame-studio-root');
        const tabEl = $('tab-studio');
        const visible =
          !document.hidden &&
          rootEl &&
          !rootEl.classList.contains('hidden') &&
          tabEl &&
          tabEl.classList.contains('active');
        if (visible) {
          drawTrialStage((performance.now() - t0) / 1000);
        }
        state.rafId = requestAnimationFrame(step);
      };
      state.rafId = requestAnimationFrame(step);
    }

    function bindEvents() {
      let pendingSingleKey = null;

      document.querySelectorAll('input[name="frame-sub-mode"]').forEach((r) => {
        r.addEventListener('change', (e) => {
          state.subMode = e.target.value;
          state.frameData.mode = state.subMode === 'sequence' ? 'sequence' : 'sheet';
          $('frame-sheet-panel').classList.toggle('hidden', state.subMode !== 'sheet');
          $('frame-seq-panel').classList.toggle('hidden', state.subMode !== 'sequence');
          renderFrameGrids();
        });
      });

      $('btn-frame-pick-ref').addEventListener('click', async () => {
        const picked = await window.settingsAPI.selectImageFile();
        if (picked?.dataUrl) await setReferenceImage(picked.dataUrl, picked.fileName);
      });

      const dropZone = $('frame-ref-drop-zone');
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

      $('btn-frame-ai-core').addEventListener('click', () => runSheetGeneration('core'));
      $('btn-frame-ai-extra').addEventListener('click', () => runSheetGeneration('extra'));

      $('btn-frame-pick-video').addEventListener('click', () => $('frame-video-input').click());
      $('frame-video-input').addEventListener('change', (e) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (file) handleMediaUpload(file);
      });

      const vidDrop = $('frame-video-drop');
      vidDrop.addEventListener('dragover', (e) => {
        e.preventDefault();
        vidDrop.classList.add('dragover');
      });
      vidDrop.addEventListener('dragleave', () => vidDrop.classList.remove('dragover'));
      vidDrop.addEventListener('drop', (e) => {
        e.preventDefault();
        vidDrop.classList.remove('dragover');
        const file = e.dataTransfer?.files?.[0];
        if (file) handleMediaUpload(file);
      });

      $('frame-studio-root').addEventListener('click', (e) => {
        const up = e.target.closest('[data-frame-upload]');
        if (up) {
          pendingSingleKey = up.dataset.frameUpload;
          $('frame-single-input').click();
          return;
        }
        const clr = e.target.closest('[data-frame-clear]');
        if (clr) {
          delete state.frames[clr.dataset.frameClear];
          renderFrameGrids();
          return;
        }
        const delSeq = e.target.closest('[data-seq-del]');
        if (delSeq) {
          const idx = Number(delSeq.dataset.seqDel);
          state.seqFrames.splice(idx, 1);
          state.frameData.frameCount = state.seqFrames.length;
          renderFrameGrids();
        }
      });

      $('frame-single-input').addEventListener('change', (e) => {
        const file = e.target.files?.[0];
        const key = pendingSingleKey;
        e.target.value = '';
        if (!file || !key) return;
        const reader = new FileReader();
        reader.onload = async () => {
          const id = await dataUrlToImageData(reader.result, 480);
          const cleaned = RigEngine ? RigEngine.smartRemoveBackground(id, { tolerance: 44 }) : id;
          const [aligned] = Animator.alignFramesToCommonAnchor([cleaned], 384);
          const c = imgDataToCanvas(aligned);
          state.frames[key] = { dataUrl: c.toDataURL('image/png'), canvas: c };
          renderFrameGrids();
          getToast(`已替换帧「${key}」并自动去背对齐`);
        };
        reader.readAsDataURL(file);
      });

      // 试玩台键盘/鼠标实机互动
      const trialCanvas = $('frame-trial-canvas');
      trialCanvas.addEventListener('mousedown', () => {
        state.liveClickDown = true;
        state.livePulse = 1;
      });
      window.addEventListener('mouseup', () => {
        state.liveClickDown = false;
      });
      window.addEventListener('keydown', (e) => {
        const rootEl = $('frame-studio-root');
        if (!rootEl || rootEl.classList.contains('hidden')) return;
        if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
        state.liveKeyDown = true;
        state.liveKeyHoldUntil = performance.now() + 160;
        state.liveStrikeCount++;
        state.livePulse = 1;
        if (e.code === 'Space') e.preventDefault();
      });
      window.addEventListener('keyup', () => {
        state.liveKeyDown = false;
      });

      document.querySelectorAll('[data-frame-trial]').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.trialAction = btn.dataset.frameTrial;
          document.querySelectorAll('[data-frame-trial]').forEach((b) => b.classList.toggle('active', b === btn));
        });
      });

      $('frame-offset-y').addEventListener('input', (e) => {
        state.frameData.bodyOffsetY = Number(e.target.value) || 0;
        $('val-frame-offset-y').textContent = `${Math.round(state.frameData.bodyOffsetY)} px`;
      });
      $('frame-scale').addEventListener('input', (e) => {
        state.frameData.bodyScale = Number(e.target.value) || 1;
        $('val-frame-scale').textContent = `${Math.round(state.frameData.bodyScale * 100)}%`;
      });
      $('frame-fps').addEventListener('input', (e) => {
        state.frameData.fps = Number(e.target.value) || 8;
        $('val-frame-fps').textContent = `${state.frameData.fps} FPS`;
      });
      $('chk-frame-show-desk').addEventListener('change', (e) => {
        state.frameData.showDesk = e.target.checked;
      });

      $('btn-frame-save').addEventListener('click', async () => {
        const btn = $('btn-frame-save');
        const origText = btn.textContent;
        btn.textContent = '⏳ 正在保存并切换上岗...';
        state.busy = true;
        syncControls();
        await new Promise((r) => setTimeout(r, 16));

        try {
          const name = $('frame-char-name').value.trim() || '帧动画萌宠';
          const greeting = $('frame-char-greeting').value.trim() || `你好呀~ 我是 ${name}！`;
          const images = {};
          if (state.subMode === 'sheet') {
            for (const [k, v] of Object.entries(state.frames)) {
              if (v?.dataUrl) images[k] = v.dataUrl;
            }
            images.neutral = images.frameIdle;
          } else {
            state.seqFrames.forEach((f, idx) => {
              images[`seq${idx}`] = f.dataUrl;
            });
            images.neutral = state.seqFrames[0]?.dataUrl;
            state.frameData.frameCount = state.seqFrames.length;
          }

          const charId = `pet_${Date.now().toString(36)}`;
          const res = await window.settingsAPI.saveCustomCharacter({
            id: charId,
            name,
            greeting,
            farewell: `${name} 下班咯~`,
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
          getToast(`「${name}」已保存并切换上岗（支持拖动拎起，绝不误穿透）！`);
        } catch (err) {
          getToast(`保存失败：${err.message || err}`);
        } finally {
          state.busy = false;
          btn.textContent = origText;
          syncControls();
        }
      });

      $('btn-frame-clear').addEventListener('click', () => {
        state.refDataUrl = null;
        state.validation = null;
        state.frames = {};
        state.seqFrames = [];
        $('frame-char-name').value = '';
        $('frame-char-greeting').value = '';
        $('frame-ref-preview').classList.add('hidden');
        $('frame-drop-placeholder').classList.remove('hidden');
        $('frame-file-label').textContent = '尚未选择人物图';
        $('frame-validation-banner').classList.add('hidden');
        $('frame-progress-box').classList.add('hidden');
        renderFrameGrids();
        getToast('已清空帧动画工坊草稿');
      });
    }

    function loadCustomPromptsIntoDom() {
      let saved = {};
      try {
        saved = JSON.parse(localStorage.getItem(PROMPT_STORAGE_KEY) || '{}') || {};
      } catch {
        saved = {};
      }
      if ($('frame-prompt-core')) {
        $('frame-prompt-core').value = saved.anchoredIdle || defaultPrompts.anchoredIdle || '';
      }
      if ($('frame-prompt-extra')) {
        $('frame-prompt-extra').value = saved.anchoredAction || defaultPrompts.anchoredAction || '';
      }
      if ($('frame-review-prompt-core')) {
        $('frame-review-prompt-core').value = saved.anchoredReviewIdle || defaultPrompts.anchoredReviewIdle || '';
      }
    }

    function persistCustomPrompts() {
      const payload = {
        anchoredIdle: ($('frame-prompt-core')?.value || '').trim(),
        anchoredAction: ($('frame-prompt-extra')?.value || '').trim(),
        anchoredReviewIdle: ($('frame-review-prompt-core')?.value || '').trim()
      };
      try {
        localStorage.setItem(PROMPT_STORAGE_KEY, JSON.stringify(payload));
      } catch {
        // Ignore storage errors
      }
    }

    function initPromptsEditor() {
      ['frame-prompt-core', 'frame-prompt-extra', 'frame-review-prompt-core'].forEach((id) => {
        const el = $(id);
        if (el) el.addEventListener('input', persistCustomPrompts);
      });
      if ($('btn-frame-prompts-reset')) {
        $('btn-frame-prompts-reset').addEventListener('click', () => {
          try {
            localStorage.removeItem(PROMPT_STORAGE_KEY);
          } catch {
            // Ignore
          }
          if ($('frame-prompt-core')) $('frame-prompt-core').value = defaultPrompts.anchoredIdle || '';
          if ($('frame-prompt-extra')) $('frame-prompt-extra').value = defaultPrompts.anchoredAction || '';
          if ($('frame-review-prompt-core')) $('frame-review-prompt-core').value = defaultPrompts.anchoredReviewIdle || '';
          getToast('已恢复内置默认锁底生图与质检提示词');
        });
      }
      loadCustomPromptsIntoDom();
      if (window.settingsAPI?.getSpritePrompts) {
        window.settingsAPI.getSpritePrompts()
          .then((defs) => {
            if (!defs) return;
            defaultPrompts.anchoredIdle = defs.anchoredIdle || defs.genCore || '';
            defaultPrompts.anchoredAction = defs.anchoredAction || '';
            defaultPrompts.anchoredReviewIdle = defs.anchoredReviewIdle || defs.reviewCore || '';
            defaultPrompts.anchoredReviewAction = defs.anchoredReviewAction || '';
            defaultPrompts.genCore = defs.genCore || '';
            defaultPrompts.genExtra = defs.genExtra || '';
            defaultPrompts.reviewCore = defs.reviewCore || '';
            defaultPrompts.reviewExtra = defs.reviewExtra || '';
            loadCustomPromptsIntoDom();
          })
          .catch(() => {});
      }
    }

    bindEvents();
    initPromptsEditor();
    renderFrameGrids();
    startPreviewLoop();

    return { state, renderFrameGrids };
  }

  root.FrameStudio = {
    createFrameStudioController
  };
})(typeof window !== 'undefined' ? window : globalThis);
