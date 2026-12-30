(function (root) {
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

  function createSmoothStudioController(deps = {}) {
    const SleeveRenderer = root.SleeveArmRenderer;
    const RigEngine = root.Rig2DEngine;
    const $ = (id) => document.getElementById(id);
    const getToast = deps.showToast || (() => {});
    const readImageAiConfig = deps.readImageAiConfig || (() => ({}));
    const readChatAiConfig = deps.readChatAiConfig || (() => ({}));
    const onSaved = deps.onSaved || (() => {});

    const state = {
      refDataUrl: null,
      validation: null,
      characterSummary: '',
      slots: {}, // { neutralArmless, blinkArmless, yawnArmless, dazeArmless, stretch, lifted }
      smoothData: SleeveRenderer.normalizeSmoothData({ sleeveStyle: 'hoodie' }),
      trialAction: 'auto',
      liveKeyDown: false,
      liveKeyHoldUntil: 0,
      liveStrikeCount: 0,
      liveClickDown: false,
      livePulse: 0,
      clickPulse: 0,
      mouseNx: 0.5,
      mouseNy: 0.5,
      mouseXSpring: 151,
      mouseYSpring: 280,
      leftExtAmount: 0,
      busy: false,
      rafId: null
    };

    const EXTRA_SLOT_KEYS = ['blinkArmless', 'yawnArmless', 'stretch', 'lifted'];

    function syncPaletteInputs() {
      const p = state.smoothData.palette;
      if ($('smooth-color-sleeve')) $('smooth-color-sleeve').value = p.sleeveMain;
      if ($('smooth-color-skin')) $('smooth-color-skin').value = p.skin;
      if ($('smooth-color-trim')) $('smooth-color-trim').value = p.sleeveTrim;
      if ($('smooth-color-bow')) $('smooth-color-bow').value = p.bowColor;
    }

    function syncControls() {
      const hasBase = Boolean(state.slots.neutralArmless?.dataUrl);
      const canAi = Boolean(state.refDataUrl) && !state.busy && state.validation?.usable !== false;

      if ($('btn-smooth-ai-gen')) $('btn-smooth-ai-gen').disabled = !canAi;
      if ($('btn-smooth-use-raw')) $('btn-smooth-use-raw').disabled = !canAi;
      if ($('btn-smooth-ai-extra')) $('btn-smooth-ai-extra').disabled = !canAi || !hasBase;
      if ($('btn-smooth-save')) $('btn-smooth-save').disabled = !hasBase || state.busy;

      if ($('smooth-offset-y')) $('smooth-offset-y').value = String(state.smoothData.bodyOffsetY);
      if ($('val-smooth-offset-y')) $('val-smooth-offset-y').textContent = `${Math.round(state.smoothData.bodyOffsetY)} px`;
      if ($('smooth-body-scale')) $('smooth-body-scale').value = String(state.smoothData.bodyScale);
      if ($('val-smooth-body-scale')) $('val-smooth-body-scale').textContent = `${Math.round(state.smoothData.bodyScale * 100)}%`;
      if ($('smooth-arm-scale')) $('smooth-arm-scale').value = String(state.smoothData.armScale);
      if ($('val-smooth-arm-scale')) $('val-smooth-arm-scale').textContent = `${Math.round(state.smoothData.armScale * 100)}%`;
      if ($('smooth-shoulder-spread')) $('smooth-shoulder-spread').value = String(state.smoothData.shoulderSpread);
      if ($('val-smooth-shoulder-spread')) $('val-smooth-shoulder-spread').textContent = `${Math.round(state.smoothData.shoulderSpread)} px`;

      document.querySelectorAll('[data-smooth-style]').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.smoothStyle === state.smoothData.sleeveStyle);
      });
      syncPaletteInputs();

      const summaryEl = $('smooth-ready-summary');
      if (summaryEl) {
        const extraDone = EXTRA_SLOT_KEYS.filter((k) => state.slots[k]?.dataUrl).length;
        if (hasBase) {
          summaryEl.textContent = extraDone > 0
            ? `✅ 60fps 底图与 ${extraDone} 项扩展表情已就绪！移动下方鼠标与敲键盘试玩后保存上岗`
            : '✅ 60fps 底图已就绪！在左侧移动鼠标/敲键盘试玩手感，满意即可直接保存上岗';
        } else {
          summaryEl.textContent = '上传 1 张人物图后点击「一键 AI 重绘标准底图 + 自动配袖」即可实时试玩';
        }
        summaryEl.classList.toggle('all-ready', hasBase);
      }
    }

    function renderValidation(localRes, visionRes = null) {
      const banner = $('smooth-validation-banner');
      const text = $('smooth-validation-text');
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

    function renderStyleBanner(msg) {
      const el = $('smooth-style-banner');
      const txt = $('smooth-style-text');
      if (!el || !txt) return;
      if (!msg) {
        el.classList.add('hidden');
        return;
      }
      el.classList.remove('hidden');
      txt.textContent = msg;
    }

    async function autoDetectStyleAndPalette(dataUrl, localImgData) {
      if (RigEngine && localImgData) {
        const bbox = RigEngine.extractForegroundBBox(localImgData);
        const rig = RigEngine.buildHeuristicRigFromBBox(bbox, localImgData.width, localImgData.height);
        const localPal = RigEngine.samplePaletteFromImageData(localImgData, rig);
        state.smoothData = SleeveRenderer.normalizeSmoothData({
          ...state.smoothData,
          palette: {
            ...state.smoothData.palette,
            sleeveMain: localPal.sleeveMain,
            sleeveTrim: localPal.sleeveTrim,
            skin: localPal.skin,
            outline: localPal.outline,
            bowColor: localPal.bowColor
          }
        });
        syncControls();
      }

      const chatCfg = readChatAiConfig();
      if (chatCfg?.apiKey && window.settingsAPI?.analyzeCharacterStyle) {
        try {
          const styleRes = await window.settingsAPI.analyzeCharacterStyle({
            imageDataUrl: dataUrl,
            chatAiConfig: chatCfg
          });
          if (state.refDataUrl !== dataUrl) return;
          state.smoothData = SleeveRenderer.normalizeSmoothData({
            ...state.smoothData,
            sleeveStyle: styleRes.sleeveStyle,
            palette: styleRes.palette
          });
          if (styleRes.characterSummary && !state.characterSummary) {
            state.characterSummary = styleRes.characterSummary;
          }
          const styleObj = SleeveRenderer.SLEEVE_STYLES.find((s) => s.id === styleRes.sleeveStyle);
          renderStyleBanner(`🎨 会话 AI 自动识袖：已匹配「${styleObj?.label || styleRes.sleeveStyle}」· ${styleRes.reason}`);
          syncControls();
        } catch {
          renderStyleBanner('🎨 已基于本地采样自动匹配袖色与肤色（可在右侧手动切换 5 种袖型）');
        }
      } else {
        renderStyleBanner('🎨 已基于本地采样自动配袖与取色（在右侧可自由切换 5 种袖型与三色）');
      }
    }

    async function setReferenceImage(dataUrl, fileName = 'character.png') {
      state.refDataUrl = dataUrl;
      state.characterSummary = '';
      $('smooth-ref-preview').src = dataUrl;
      $('smooth-ref-preview').classList.remove('hidden');
      $('smooth-drop-placeholder').classList.add('hidden');
      $('smooth-file-label').textContent = fileName;

      if (!$('smooth-char-name').value.trim()) {
        $('smooth-char-name').value = fileName.replace(/\.[^.]+$/, '').slice(0, 16) || '60fps 萌宠';
      }

      if (RigEngine) {
        const id = await dataUrlToImageData(dataUrl, 448);
        const localRes = RigEngine.validateUploadedImageLocal(id);
        renderValidation(localRes);
        if (localRes.usable) {
          autoDetectStyleAndPalette(dataUrl, id);
          const chatCfg = readChatAiConfig();
          if (chatCfg?.apiKey && window.settingsAPI?.validateReferenceImage) {
            window.settingsAPI.validateReferenceImage({ imageDataUrl: dataUrl, chatAiConfig: chatCfg })
              .then((vRes) => {
                if (state.refDataUrl === dataUrl) renderValidation(localRes, vRes);
              })
              .catch(() => {});
          }
        }
      }
      syncControls();
    }

    async function cleanAndStoreSlot(slotKey, rawDataUrl) {
      const id = await dataUrlToImageData(rawDataUrl, 640);
      const cleaned = RigEngine ? RigEngine.smartRemoveBackground(id, { tolerance: 44 }) : id;
      const canvas = imgDataToCanvas(cleaned);
      state.slots[slotKey] = { dataUrl: canvas.toDataURL('image/png'), canvas };
    }

    async function runSmoothBaseGeneration() {
      if (!state.refDataUrl) {
        getToast('请先上传 1 张人物参考图');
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
      $('smooth-progress-box').classList.remove('hidden');
      $('smooth-progress-bar').style.width = '24%';
      $('smooth-progress-text').textContent = '⚡ 正在让 AI 重绘标准正面无垂臂底图 & 自动识袖取色...';

      const off = window.settingsAPI.onAutoBuildProgress((info) => {
        if (info.message) $('smooth-progress-text').textContent = info.message;
        if (info.phase === 'slot-review') $('smooth-progress-bar').style.width = '68%';
      });

      try {
        const genPromise = window.settingsAPI.generateSlotReviewed({
          slotKey: 'neutralArmless',
          referenceImageDataUrl: state.refDataUrl,
          characterSummary: state.characterSummary,
          imageAiConfig: imgCfg,
          chatAiConfig: chatCfg?.apiKey ? chatCfg : null,
          maxRetries: 2
        });

        const stylePromise = (chatCfg?.apiKey && window.settingsAPI?.analyzeCharacterStyle)
          ? window.settingsAPI.analyzeCharacterStyle({ imageDataUrl: state.refDataUrl, chatAiConfig: chatCfg }).catch(() => null)
          : Promise.resolve(null);

        const [genRes, styleRes] = await Promise.all([genPromise, stylePromise]);

        $('smooth-progress-bar').style.width = '88%';
        $('smooth-progress-text').textContent = '✂️ 正在自动去背并装配 60fps 双臂模板...';
        await cleanAndStoreSlot('neutralArmless', genRes.dataUrl);

        if (styleRes) {
          state.smoothData = SleeveRenderer.normalizeSmoothData({
            ...state.smoothData,
            sleeveStyle: styleRes.sleeveStyle,
            palette: styleRes.palette
          });
          const styleObj = SleeveRenderer.SLEEVE_STYLES.find((s) => s.id === styleRes.sleeveStyle);
          renderStyleBanner(`🎨 已匹配「${styleObj?.label || styleRes.sleeveStyle}」· ${styleRes.reason}`);
        }

        $('smooth-progress-bar').style.width = '100%';
        const scoreTag = genRes.score != null ? `（质检 ${genRes.score}/100）` : '';
        $('smooth-progress-text').textContent = `🎉 60fps 丝滑底图与配袖完成${scoreTag}！移动鼠标/敲键盘试玩吧`;
        syncControls();
        getToast(`已装配 60fps 丝滑互动宠物${scoreTag}`);
      } catch (err) {
        $('smooth-progress-text').textContent = `❌ 生成失败：${err.message || err}`;
        getToast(`生成失败：${err.message || err}`);
      } finally {
        off();
        state.busy = false;
        syncControls();
      }
    }

    async function useRawImageDirectly() {
      if (!state.refDataUrl) {
        getToast('请先上传 1 张人物参考图');
        return;
      }
      state.busy = true;
      syncControls();
      try {
        await cleanAndStoreSlot('neutralArmless', state.refDataUrl);
        renderStyleBanner('🖼️ 已直接使用原图去背作为底图，移动下方鼠标可实时测试 60fps 跟手效果');
        getToast('已直接使用原图装配 60fps 引擎！');
      } catch (err) {
        getToast(`处理失败：${err.message || err}`);
      } finally {
        state.busy = false;
        syncControls();
      }
    }

    async function runSmoothExtrasGeneration() {
      if (!state.slots.neutralArmless?.dataUrl) {
        getToast('请先生成或装配基础正面底图');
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
      $('smooth-progress-box').classList.remove('hidden');

      try {
        for (let i = 0; i < EXTRA_SLOT_KEYS.length; i++) {
          const slotKey = EXTRA_SLOT_KEYS[i];
          $('smooth-progress-bar').style.width = `${Math.round(((i + 0.3) / EXTRA_SLOT_KEYS.length) * 100)}%`;
          $('smooth-progress-text').textContent = `[${i + 1}/${EXTRA_SLOT_KEYS.length}] 正在生成扩展表情「${slotKey}」...`;
          const res = await window.settingsAPI.generateSlotReviewed({
            slotKey,
            referenceImageDataUrl: state.slots.neutralArmless.dataUrl,
            characterSummary: state.characterSummary,
            imageAiConfig: imgCfg,
            chatAiConfig: chatCfg?.apiKey ? chatCfg : null,
            maxRetries: 1
          });
          await cleanAndStoreSlot(slotKey, res.dataUrl);
        }
        $('smooth-progress-bar').style.width = '100%';
        $('smooth-progress-text').textContent = '🎉 4 项扩展表情（眨眼/哈欠/伸懒腰/拎起）已全部就绪！';
        getToast('扩展表情生成完成！');
      } catch (err) {
        $('smooth-progress-text').textContent = `❌ 生成失败：${err.message || err}`;
        getToast(`扩展表情生成失败：${err.message || err}`);
      } finally {
        state.busy = false;
        syncControls();
      }
    }

    function drawSmoothDesk(ctx, pal, isTyping, isClicking, keyPulse, mousePos) {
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
      ctx.lineWidth = 2.2;
      ctx.strokeStyle = pal.outline || '#2B3A67';
      ctx.stroke();

      // 左侧 +12° 鼠标垫
      ctx.save();
      ctx.translate(151, 282);
      ctx.rotate(0.21);
      rr(-36, -20, 72, 40, 9);
      ctx.fillStyle = '#D8ECFF';
      ctx.fill();
      ctx.strokeStyle = '#7DD3FC';
      ctx.lineWidth = 1.8;
      ctx.stroke();
      ctx.restore();

      // 180° 翻转迷你鼠标（紧随试玩光标）
      ctx.save();
      ctx.translate(mousePos.x, mousePos.y);
      ctx.rotate(-0.08 + (mousePos.x - 151) * 0.006);
      ctx.beginPath();
      ctx.ellipse(1, 2.5, 13.5, 17, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(20, 28, 56, 0.16)';
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(0, 16);
      ctx.quadraticCurveTo(2, 21, 9, 20.5);
      ctx.lineWidth = 1.9;
      ctx.lineCap = 'round';
      ctx.strokeStyle = pal.outline || '#2B3A67';
      ctx.stroke();

      ctx.beginPath();
      ctx.ellipse(0, 0, 13, 16.5, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.lineWidth = 1.9;
      ctx.strokeStyle = pal.outline || '#2B3A67';
      ctx.stroke();

      if (isClicking) {
        ctx.beginPath();
        ctx.ellipse(5.2, 7.5, 5.2, 6.8, -0.1, 0, Math.PI);
        ctx.fillStyle = pal.bowColor || '#38BDF8';
        ctx.globalAlpha = 0.72;
        ctx.fill();
        ctx.globalAlpha = 1;
      }

      ctx.beginPath();
      ctx.moveTo(-11.5, 1);
      ctx.quadraticCurveTo(0, -1.2, 11.5, 1);
      ctx.moveTo(0, 0);
      ctx.lineTo(0, 16);
      ctx.lineWidth = 1.3;
      ctx.strokeStyle = pal.outline || '#2B3A67';
      ctx.stroke();

      rr(-2.1, 4.2, 4.2, 7.2, 2);
      ctx.fillStyle = isClicking ? '#38BDF8' : '#7DD3FC';
      ctx.fill();
      ctx.restore();

      // 右侧 -12° 机械小键盘
      ctx.save();
      ctx.translate(268, 280 + (isTyping ? keyPulse * 1.4 : 0));
      ctx.rotate(-0.21);
      rr(-45, -20, 90, 39, 8);
      ctx.fillStyle = '#27365B';
      ctx.fill();
      for (let r = 0; r < 2; r++) {
        for (let c = 0; c < 6; c++) {
          rr(-38 + c * 13.2, -13 + r * 13, 10.8, 9.5, 2.5);
          ctx.fillStyle = (isTyping && ((r + c) % 3 === Math.floor(keyPulse * 3))) ? '#38BDF8' : '#EFF6FF';
          ctx.fill();
        }
      }
      ctx.restore();
      ctx.restore();
    }

    function drawTrialStage(t) {
      const canvas = $('smooth-trial-canvas');
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      const sprites = {};
      for (const [k, v] of Object.entries(state.slots)) {
        if (v?.canvas) sprites[k] = v.canvas;
      }

      const modeMap = {
        auto: { mode: 'ACTIVE', expr: 'neutral', typing: state.liveKeyDown || performance.now() < state.liveKeyHoldUntil, clicking: state.liveClickDown },
        typing: { mode: 'ACTIVE', expr: 'neutral', typing: true, clicking: false },
        clicking: { mode: 'ACTIVE', expr: 'neutral', typing: false, clicking: true },
        blink: { mode: 'IDLE_CALM', expr: 'blink', typing: false, clicking: false },
        yawn: { mode: 'YAWN', expr: 'yawn', typing: false, clicking: false },
        stretch: { mode: 'STRETCH', expr: 'stretch', typing: false, clicking: false },
        lifted: { mode: 'DRAGGED', expr: 'lifted', typing: false, clicking: false }
      };
      const cfg = modeMap[state.trialAction] || modeMap.auto;
      const isTyping = cfg.typing;
      const isClicking = cfg.clicking;
      const keyPulse = isTyping ? Math.abs(Math.sin(t * 14)) : state.livePulse;
      state.livePulse = Math.max(0, state.livePulse - 0.08);
      state.clickPulse = isClicking ? 0.85 : Math.max(0, state.clickPulse - 0.1);
      state.leftExtAmount += ((isTyping ? 1 : 0) - state.leftExtAmount) * 0.28;

      const targetMx = state.trialAction === 'auto' ? (151 + (state.mouseNx - 0.5) * 24) : (151 + Math.sin(t * 2.1) * 7);
      const targetMy = state.trialAction === 'auto' ? (280 + (state.mouseNy - 0.5) * 12) : (280 + Math.cos(t * 1.8) * 3);
      state.mouseXSpring += (targetMx - state.mouseXSpring) * 0.24;
      state.mouseYSpring += (targetMy - state.mouseYSpring) * 0.24;
      const mousePos = { x: state.mouseXSpring, y: state.mouseYSpring };

      const charMock = { id: 'smooth_preview', renderMode: 'smooth', smoothData: state.smoothData };
      const pal = state.smoothData.palette;

      if (cfg.mode === 'DRAGGED') {
        const img = sprites.lifted || sprites.neutralArmless;
        if (img) {
          ctx.save();
          ctx.translate(210, 146);
          ctx.rotate(Math.sin(t * 4) * 0.08);
          ctx.drawImage(img, -125, -80, 250, 250);
          ctx.restore();
        }
        return;
      }

      if (sprites.neutralArmless) {
        SleeveRenderer.renderSmoothBody(ctx, {
          character: charMock,
          sprites,
          expression: cfg.expr,
          mode: cfg.mode,
          bodyOffsetY: Math.sin(t * 2.6) * 1.8,
          clipToDesk: true
        });
      }

      drawSmoothDesk(ctx, pal, isTyping, isClicking, keyPulse, mousePos);

      if (sprites.neutralArmless) {
        const strikeOffsetX = ((state.liveStrikeCount % 3) - 1) * 12;
        SleeveRenderer.renderSmoothArms(ctx, {
          character: charMock,
          leftHandPos: { x: 266 + strikeOffsetX, y: 274 },
          leftExtendedAmount: state.leftExtAmount,
          keyStrikePulse: keyPulse,
          mousePos,
          mouseButtons: { l: isClicking, r: false },
          clickPulse: state.clickPulse,
          bodyOffsetY: Math.sin(t * 2.6) * 1.8,
          hideWorkingArms: cfg.mode === 'STRETCH'
        });
      } else {
        ctx.fillStyle = '#64748B';
        ctx.font = '13px "Microsoft YaHei", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('60fps 丝滑试玩台（移动鼠标跟着滑，敲键盘实时拍击）', canvas.width / 2, 145);
      }
    }

    function startPreviewLoop() {
      if (state.rafId) return;
      const t0 = performance.now();
      const step = () => {
        const rootEl = $('smooth-studio-root');
        const tabEl = $('tab-studio');
        const visible = !document.hidden && rootEl && !rootEl.classList.contains('hidden') && tabEl && tabEl.classList.contains('active');
        if (visible) {
          drawTrialStage((performance.now() - t0) / 1000);
        }
        state.rafId = requestAnimationFrame(step);
      };
      state.rafId = requestAnimationFrame(step);
    }

    function bindEvents() {
      $('btn-smooth-pick-ref')?.addEventListener('click', async () => {
        const picked = await window.settingsAPI.selectImageFile();
        if (picked?.dataUrl) await setReferenceImage(picked.dataUrl, picked.fileName);
      });

      const dropZone = $('smooth-ref-drop-zone');
      if (dropZone) {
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
      }

      $('btn-smooth-ai-gen')?.addEventListener('click', runSmoothBaseGeneration);
      $('btn-smooth-use-raw')?.addEventListener('click', useRawImageDirectly);
      $('btn-smooth-ai-extra')?.addEventListener('click', runSmoothExtrasGeneration);

      const trialCanvas = $('smooth-trial-canvas');
      if (trialCanvas) {
        trialCanvas.addEventListener('mousemove', (e) => {
          const rect = trialCanvas.getBoundingClientRect();
          state.mouseNx = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
          state.mouseNy = Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height)));
        });
        trialCanvas.addEventListener('mousedown', () => {
          state.liveClickDown = true;
          state.clickPulse = 1;
        });
      }
      window.addEventListener('mouseup', () => {
        state.liveClickDown = false;
      });
      window.addEventListener('keydown', (e) => {
        const rootEl = $('smooth-studio-root');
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

      document.querySelectorAll('[data-smooth-trial]').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.trialAction = btn.dataset.smoothTrial;
          document.querySelectorAll('[data-smooth-trial]').forEach((b) => b.classList.toggle('active', b === btn));
        });
      });

      document.querySelectorAll('[data-smooth-style]').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.smoothData = SleeveRenderer.normalizeSmoothData({
            ...state.smoothData,
            sleeveStyle: btn.dataset.smoothStyle
          });
          syncControls();
        });
      });

      const bindColor = (elId, key) => {
        $(elId)?.addEventListener('input', (e) => {
          state.smoothData = SleeveRenderer.normalizeSmoothData({
            ...state.smoothData,
            palette: { ...state.smoothData.palette, [key]: e.target.value }
          });
        });
      };
      bindColor('smooth-color-sleeve', 'sleeveMain');
      bindColor('smooth-color-skin', 'skin');
      bindColor('smooth-color-trim', 'sleeveTrim');
      bindColor('smooth-color-bow', 'bowColor');

      $('smooth-offset-y')?.addEventListener('input', (e) => {
        state.smoothData.bodyOffsetY = Number(e.target.value) || 0;
        syncControls();
      });
      $('smooth-body-scale')?.addEventListener('input', (e) => {
        state.smoothData.bodyScale = Number(e.target.value) || 1;
        syncControls();
      });
      $('smooth-arm-scale')?.addEventListener('input', (e) => {
        state.smoothData.armScale = Number(e.target.value) || 1;
        syncControls();
      });
      $('smooth-shoulder-spread')?.addEventListener('input', (e) => {
        state.smoothData.shoulderSpread = Number(e.target.value) || 0;
        syncControls();
      });

      $('btn-smooth-save')?.addEventListener('click', async () => {
        const btn = $('btn-smooth-save');
        const orig = btn.textContent;
        btn.textContent = '⏳ 正在保存并切换上岗...';
        state.busy = true;
        syncControls();

        try {
          const name = $('smooth-char-name')?.value.trim() || '60fps 萌宠';
          const greeting = $('smooth-char-greeting')?.value.trim() || `你好呀~ 我是 ${name}！`;
          const images = {};
          for (const [k, v] of Object.entries(state.slots)) {
            if (v?.dataUrl) images[k] = v.dataUrl;
          }
          images.neutral = images.neutralArmless;

          const pal = state.smoothData.palette;
          const charId = `smooth_${Date.now().toString(36)}`;
          const res = await window.settingsAPI.saveCustomCharacter({
            id: charId,
            name,
            greeting,
            farewell: `${name} 去休息啦~`,
            renderMode: 'smooth',
            smoothData: state.smoothData,
            theme: {
              deskTop: '#EBF5FF',
              deskEdge: '#B8DBFF',
              deskOutline: pal.outline,
              keyboardBody: '#27365B',
              keyboardTrim: pal.sleeveMain,
              keycapIdle: '#EFF6FF',
              keycapIdleBorder: '#93C5FD',
              keycapActive: pal.sleeveMain,
              keycapGlow: 'rgba(56, 189, 248, 0.72)',
              mousepad: '#D8ECFF',
              mousepadBorder: '#7DD3FC',
              mouseBody: '#F8FBFF',
              mouseAccent: pal.bowColor,
              mouseOutline: pal.outline,
              sleeveMain: pal.sleeveMain,
              sleeveLight: pal.sleeveLight,
              sleeveDark: pal.sleeveDark,
              sleeveTrim: pal.sleeveTrim,
              laceColor: '#FFFFFF',
              laceShade: '#DCE8F8',
              bowColor: pal.bowColor,
              skin: pal.skin,
              skinShade: pal.skinShade,
              outline: pal.outline,
              particleType: 'bubble',
              particleColors: [pal.sleeveMain, pal.bowColor, pal.sleeveTrim, '#FFFFFF'],
              rightClickColor: pal.bowColor,
              rightClickGlow: 'rgba(244, 114, 182, 0.32)'
            },
            images,
            activateImmediately: true
          });

          onSaved(res);
          getToast(`「${name}」已保存并切换上岗（60fps 丝滑跟鼠）！`);
        } catch (err) {
          getToast(`保存失败：${err.message || err}`);
        } finally {
          state.busy = false;
          btn.textContent = orig;
          syncControls();
        }
      });

      $('btn-smooth-clear')?.addEventListener('click', () => {
        state.refDataUrl = null;
        state.validation = null;
        state.slots = {};
        state.smoothData = SleeveRenderer.normalizeSmoothData({ sleeveStyle: 'hoodie' });
        if ($('smooth-char-name')) $('smooth-char-name').value = '';
        if ($('smooth-char-greeting')) $('smooth-char-greeting').value = '';
        $('smooth-ref-preview')?.classList.add('hidden');
        $('smooth-drop-placeholder')?.classList.remove('hidden');
        if ($('smooth-file-label')) $('smooth-file-label').textContent = '尚未选择人物图';
        $('smooth-validation-banner')?.classList.add('hidden');
        $('smooth-style-banner')?.classList.add('hidden');
        $('smooth-progress-box')?.classList.add('hidden');
        syncControls();
        getToast('已清空 60fps 工坊草稿');
      });
    }

    bindEvents();
    syncControls();
    startPreviewLoop();

    return { state, syncControls };
  }

  root.SmoothStudio = {
    createSmoothStudioController
  };
})(typeof window !== 'undefined' ? window : globalThis);
