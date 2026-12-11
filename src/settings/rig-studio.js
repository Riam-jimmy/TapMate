(function (root) {
  const MAX_WORKING_SIDE = 448;
  const MAX_UNDO_STEPS = 15;
  const OVERRIDE_KEYS = ['blink', 'yawn', 'daze', 'stretch', 'lifted', 'wallPeek'];

  const JOINT_COLORS = {
    headTop: '#F59E0B',
    headCenter: '#F59E0B',
    leftEye: '#10B981',
    rightEye: '#10B981',
    mouth: '#EC4899',
    neck: '#3B82F6',
    chest: '#3B82F6',
    hip: '#6366F1',
    leftArmShoulder: '#06B6D4',
    leftArmElbow: '#06B6D4',
    leftArmWrist: '#0284C7',
    rightArmShoulder: '#F43F5E',
    rightArmElbow: '#F43F5E',
    rightArmWrist: '#E11D48'
  };

  function imageDataToCanvas(imageData) {
    const c = document.createElement('canvas');
    c.width = imageData.width;
    c.height = imageData.height;
    const ctx = c.getContext('2d');
    ctx.putImageData(new ImageData(new Uint8ClampedArray(imageData.data), imageData.width, imageData.height), 0, 0);
    return c;
  }

  function imageDataToPngDataUrl(imageData) {
    return imageDataToCanvas(imageData).toDataURL('image/png');
  }

  function encodeMaskToPngDataUrl(mask, w, h) {
    const rgba = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) {
      const v = mask[i] === 1 ? 100 : mask[i] === 2 ? 200 : 0;
      const p = i * 4;
      rgba[p] = v;
      rgba[p + 1] = v;
      rgba[p + 2] = v;
      rgba[p + 3] = 255;
    }
    return imageDataToPngDataUrl({ width: w, height: h, data: rgba });
  }

  function decodeMaskFromImage(img, expectedW, expectedH) {
    const c = document.createElement('canvas');
    c.width = expectedW;
    c.height = expectedH;
    const ctx = c.getContext('2d');
    ctx.drawImage(img, 0, 0, expectedW, expectedH);
    const id = ctx.getImageData(0, 0, expectedW, expectedH);
    const out = new Uint8Array(expectedW * expectedH);
    for (let i = 0; i < out.length; i++) {
      const r = id.data[i * 4];
      if (r >= 150) out[i] = 2;
      else if (r >= 50) out[i] = 1;
      else out[i] = 0;
    }
    return out;
  }

  function loadImg(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('图片加载失败'));
      img.src = src;
    });
  }

  function scaleImageToImageData(img) {
    const scale = Math.min(1, MAX_WORKING_SIDE / Math.max(img.naturalWidth || img.width, img.naturalHeight || img.height));
    const w = Math.max(32, Math.round((img.naturalWidth || img.width) * scale));
    const h = Math.max(32, Math.round((img.naturalHeight || img.height) * scale));
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    ctx.drawImage(img, 0, 0, w, h);
    return { width: w, height: h, data: ctx.getImageData(0, 0, w, h).data };
  }

  function buildDemoTheme(palette) {
    return {
      deskTop: '#F0F6FF',
      deskEdge: palette.sleeveLight || '#BFDFFF',
      deskOutline: palette.outline || '#273152',
      keyboardBody: palette.sleeveDark || '#27365B',
      keyboardTrim: palette.sleeveMain || '#38BDF8',
      keycapIdle: '#F8FBFF',
      keycapIdleBorder: palette.sleeveLight || '#93C5FD',
      keycapActive: palette.sleeveMain || '#38BDF8',
      mousepad: '#E8F2FF',
      mousepadBorder: palette.sleeveMain || '#38BDF8',
      mouseBody: '#F8FBFF',
      mouseAccent: palette.sleeveMain || '#38BDF8',
      mouseOutline: palette.outline || '#273152',
      ...palette
    };
  }

  function createRigStudioController(deps = {}) {
    const Engine = root.Rig2DEngine;
    const $ = (id) => document.getElementById(id);
    const getToast = deps.showToast || (() => {});
    const readAiConfig = deps.readAiConfig || (() => ({}));
    const readImageAiConfig = deps.readImageAiConfig || readAiConfig;
    const readChatAiConfig = deps.readChatAiConfig || readAiConfig;
    const keyOutGeneratedDataUrl = deps.keyOutGeneratedDataUrl || (async (u) => u);
    const onSaved = deps.onSaved || (() => {});

    const state = {
      editingId: null,
      editingName: '',
      rawSourceDataUrl: null,
      originalImageData: null, // 未经擦除保留的原图 RGBA（用于抠图恢复画笔）
      workingImageData: null, // 当前抠图结果 RGBA
      armMask: null, // Uint8Array(w * h): 0/1/2
      customMaskEdited: false,
      layers: null, // { torsoData, leftArmData, rightArmData }
      layerCanvases: { torso: null, leftArm: null, rightArm: null },
      overrideDataUrls: {},
      overrideImages: {},
      validationResult: null,
      rigData: Engine.normalizeRigData({}),
      editMode: 'simple', // 'simple' | 'fine'
      fineTool: 'joint', // 'joint' | 'erase' | 'restore' | 'maskLeft' | 'maskRight' | 'maskTorso'
      brushRadius: 14,
      zoom: 1,
      activeJoint: null,
      hoverJoint: null,
      isDrawing: false,
      undoStack: [],
      previewMode: 'idle',
      previewMouse: { x: 151, y: 280, nx: 0.5, ny: 0.5 },
      rafId: null,
      bgModelStatus: null,
      busy: false
    };

    function getEditCanvasTransform() {
      const canvas = $('rig-edit-canvas');
      const cw = canvas.width;
      const ch = canvas.height;
      const img = state.workingImageData;
      if (!img) {
        return { scale: 1, offsetX: 0, offsetY: 0, drawW: cw, drawH: ch };
      }
      const baseScale = Math.min((cw - 24) / img.width, (ch - 24) / img.height);
      const scale = baseScale * state.zoom;
      const drawW = img.width * scale;
      const drawH = img.height * scale;
      const offsetX = (cw - drawW) / 2;
      const offsetY = (ch - drawH) / 2;
      return { scale, offsetX, offsetY, drawW, drawH };
    }

    function canvasToImgNorm(clientX, clientY) {
      const canvas = $('rig-edit-canvas');
      const rect = canvas.getBoundingClientRect();
      const cx = ((clientX - rect.left) / rect.width) * canvas.width;
      const cy = ((clientY - rect.top) / rect.height) * canvas.height;
      const tr = getEditCanvasTransform();
      const w = state.workingImageData?.width || 1;
      const h = state.workingImageData?.height || 1;
      const ix = (cx - tr.offsetX) / tr.scale;
      const iy = (cy - tr.offsetY) / tr.scale;
      return {
        cx,
        cy,
        ix,
        iy,
        nx: Math.max(0.01, Math.min(0.99, ix / w)),
        ny: Math.max(0.01, Math.min(0.99, iy / h))
      };
    }

    function pushUndoSnapshot() {
      if (!state.workingImageData) return;
      state.undoStack.push({
        alpha: new Uint8ClampedArray(state.workingImageData.data),
        mask: state.armMask ? new Uint8Array(state.armMask) : null,
        customMaskEdited: state.customMaskEdited,
        joints: JSON.parse(JSON.stringify(state.rigData.joints))
      });
      if (state.undoStack.length > MAX_UNDO_STEPS) {
        state.undoStack.shift();
      }
      updateUndoBtn();
    }

    function performUndo() {
      const snap = state.undoStack.pop();
      if (!snap || !state.workingImageData) return;
      state.workingImageData.data.set(snap.alpha);
      state.armMask = snap.mask ? new Uint8Array(snap.mask) : null;
      state.customMaskEdited = snap.customMaskEdited;
      state.rigData.joints = snap.joints;
      rebuildSegmentedLayers();
      renderEditCanvas();
      updateUndoBtn();
      getToast('已撤销上一步微调');
    }

    function updateUndoBtn() {
      const btn = $('btn-rig-undo');
      if (btn) btn.disabled = state.undoStack.length === 0;
    }

    function rebuildSegmentedLayers() {
      if (!state.workingImageData) {
        state.layers = null;
        state.layerCanvases = { torso: null, leftArm: null, rightArm: null };
        return;
      }
      const seg = Engine.segmentCharacterLayers(
        state.workingImageData,
        state.rigData,
        state.customMaskEdited ? state.armMask : null
      );
      state.armMask = seg.armMask;
      state.layers = seg;
      state.layerCanvases = {
        torso: imageDataToCanvas(seg.torsoData),
        leftArm: imageDataToCanvas(seg.leftArmData),
        rightArm: imageDataToCanvas(seg.rightArmData)
      };
    }

    function syncInputsFromState() {
      $('rig-offset-y').value = String(state.rigData.bodyOffsetY);
      $('val-rig-offset-y').textContent = `${Math.round(state.rigData.bodyOffsetY)} px`;
      $('rig-scale').value = String(state.rigData.bodyScale);
      $('val-rig-scale').textContent = `${Math.round(state.rigData.bodyScale * 100)}%`;
      $('rig-arm-width').value = String(state.rigData.armWidthRatio);
      $('val-rig-arm-width').textContent = `${Math.round(state.rigData.armWidthRatio * 100)}%`;

      document.querySelectorAll('input[name="rig-arm-mode"]').forEach((r) => {
        r.checked = r.value === state.rigData.armMode;
      });
      document.querySelectorAll('input[name="rig-edit-mode"]').forEach((r) => {
        r.checked = r.value === state.editMode;
      });
      $('rig-fine-toolbar').classList.toggle('hidden', state.editMode !== 'fine');

      const hasWork = Boolean(state.workingImageData);
      $('btn-rig-save').disabled = !hasWork || state.busy || state.validationResult?.usable === false;
      $('btn-rig-local-bg').disabled = !state.originalImageData || state.busy;
      $('btn-rig-detect-only').disabled = !hasWork || state.busy;
      $('btn-rig-auto-pipeline').disabled = !state.originalImageData || state.busy;
      $('btn-rig-resample-palette').disabled = !hasWork || state.busy;
      if ($('btn-rig-ai-all-overrides')) {
        $('btn-rig-ai-all-overrides').disabled = !state.rawSourceDataUrl || state.busy;
      }

      const badge = $('rig-editing-badge');
      const saveAsWrap = $('rig-save-as-wrap');
      if (state.editingId) {
        badge.textContent = `正在编辑「${state.editingName || state.editingId}」（保存将直接原位覆盖更新）`;
        saveAsWrap.classList.remove('hidden');
      } else {
        badge.textContent = hasWork ? '2D 骨骼已就绪 · 确认无误即可生成上岗' : '请先在上方上传 1 张人物图片';
        saveAsWrap.classList.add('hidden');
      }
      renderOverrideSlots();
    }

    function renderEditCanvas() {
      const canvas = $('rig-edit-canvas');
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      const cw = canvas.width;
      const ch = canvas.height;
      ctx.clearRect(0, 0, cw, ch);

      if (!state.workingImageData) {
        ctx.fillStyle = '#64748B';
        ctx.font = '13px "Microsoft YaHei", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('上传人物单图后在此校准 14 个关节点 / 画笔精修', cw / 2, ch / 2);
        return;
      }

      const tr = getEditCanvasTransform();
      const w = state.workingImageData.width;
      const h = state.workingImageData.height;

      // 1. 绘制当前抠图主体
      const workCanvas = imageDataToCanvas(state.workingImageData);
      ctx.drawImage(workCanvas, tr.offsetX, tr.offsetY, tr.drawW, tr.drawH);

      // 2. 在手臂蒙皮画笔模式或切臂模式下显示半透明左右臂着色遮罩
      const showMaskOverlay =
        (state.editMode === 'fine' && ['maskLeft', 'maskRight', 'maskTorso'].includes(state.fineTool)) ||
        state.rigData.armMode === 'cutout';
      if (showMaskOverlay && state.armMask) {
        const overlayId = new ImageData(w, h);
        const alphaWeight = state.editMode === 'fine' && state.fineTool.startsWith('mask') ? 135 : 58;
        for (let i = 0; i < w * h; i++) {
          const lbl = state.armMask[i];
          if (lbl === 0 || state.workingImageData.data[i * 4 + 3] < 20) continue;
          const p = i * 4;
          if (lbl === 1) {
            overlayId.data[p] = 6;
            overlayId.data[p + 1] = 182;
            overlayId.data[p + 2] = 212;
            overlayId.data[p + 3] = alphaWeight;
          } else {
            overlayId.data[p] = 244;
            overlayId.data[p + 1] = 63;
            overlayId.data[p + 2] = 94;
            overlayId.data[p + 3] = alphaWeight;
          }
        }
        const oc = document.createElement('canvas');
        oc.width = w;
        oc.height = h;
        oc.getContext('2d').putImageData(overlayId, 0, 0);
        ctx.drawImage(oc, tr.offsetX, tr.offsetY, tr.drawW, tr.drawH);
      }

      // 3. 绘制 14 关节点骨架连线
      const j = state.rigData.joints;
      const toScreen = (pt) => ({
        x: tr.offsetX + pt.x * tr.drawW,
        y: tr.offsetY + pt.y * tr.drawH
      });

      const drawLink = (k1, k2, color, width = 2.5) => {
        const a = toScreen(j[k1]);
        const b = toScreen(j[k2]);
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      };

      ctx.save();
      drawLink('hip', 'chest', '#6366F1', 2.8);
      drawLink('chest', 'neck', '#3B82F6', 2.8);
      drawLink('neck', 'headCenter', '#F59E0B', 2.5);
      drawLink('headCenter', 'headTop', '#F59E0B', 2);
      drawLink('neck', 'leftArmShoulder', '#94A3B8', 2);
      drawLink('leftArmShoulder', 'leftArmElbow', '#06B6D4', 2.8);
      drawLink('leftArmElbow', 'leftArmWrist', '#0284C7', 2.8);
      drawLink('neck', 'rightArmShoulder', '#94A3B8', 2);
      drawLink('rightArmShoulder', 'rightArmElbow', '#F43F5E', 2.8);
      drawLink('rightArmElbow', 'rightArmWrist', '#E11D48', 2.8);

      // 4. 绘制关节圆点（仅当处于关节模式或简易模式可拖拽）
      for (const key of Engine.JOINT_KEYS) {
        const pt = toScreen(j[key]);
        const isActive = state.activeJoint === key || state.hoverJoint === key;
        const r = isActive ? 6.5 : 4.6;
        ctx.fillStyle = JOINT_COLORS[key] || '#38BDF8';
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        if (isActive) {
          ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
          const label = Engine.JOINT_LABELS[key] || key;
          ctx.font = '600 11px "Microsoft YaHei", sans-serif';
          const tw = ctx.measureText(label).width + 10;
          ctx.fillRect(pt.x - tw / 2, pt.y - 24, tw, 18);
          ctx.fillStyle = '#FFFFFF';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(label, pt.x, pt.y - 15);
        }
      }
      ctx.restore();
    }

    function applyBrushAt(ix, iy) {
      if (!state.workingImageData || !state.originalImageData) return;
      const w = state.workingImageData.width;
      const h = state.workingImageData.height;
      const rad = state.brushRadius * (w / 340);
      const radSq = rad * rad;
      const x0 = Math.max(0, Math.floor(ix - rad));
      const x1 = Math.min(w - 1, Math.ceil(ix + rad));
      const y0 = Math.max(0, Math.floor(iy - rad));
      const y1 = Math.min(h - 1, Math.ceil(iy + rad));

      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          const dSq = (x - ix) ** 2 + (y - iy) ** 2;
          if (dSq > radSq) continue;
          const idx = y * w + x;
          const p = idx * 4;
          if (state.fineTool === 'erase') {
            state.workingImageData.data[p + 3] = 0;
          } else if (state.fineTool === 'restore') {
            state.workingImageData.data[p] = state.originalImageData.data[p];
            state.workingImageData.data[p + 1] = state.originalImageData.data[p + 1];
            state.workingImageData.data[p + 2] = state.originalImageData.data[p + 2];
            state.workingImageData.data[p + 3] = state.originalImageData.data[p + 3];
          } else if (state.fineTool === 'maskLeft' && state.armMask) {
            state.armMask[idx] = 1;
            state.customMaskEdited = true;
          } else if (state.fineTool === 'maskRight' && state.armMask) {
            state.armMask[idx] = 2;
            state.customMaskEdited = true;
          } else if (state.fineTool === 'maskTorso' && state.armMask) {
            state.armMask[idx] = 0;
            state.customMaskEdited = true;
          }
        }
      }
      renderEditCanvas();
    }

    function startPreviewLoop() {
      if (state.rafId) return;
      const startTime = performance.now();
      const step = () => {
        const canvas = $('rig-preview-canvas');
        const rigRoot = $('rig-studio-root');
        const tabStudio = $('tab-studio');
        const visible =
          !document.hidden &&
          canvas &&
          rigRoot &&
          !rigRoot.classList.contains('hidden') &&
          tabStudio &&
          tabStudio.classList.contains('active');
        if (visible) {
          drawLiveTrialFrame(canvas, (performance.now() - startTime) / 1000);
        }
        state.rafId = requestAnimationFrame(step);
      };
      state.rafId = requestAnimationFrame(step);
    }

    function roundRectPath(ctx, x, y, w, h, r) {
      const rr = Math.min(r, w / 2, h / 2);
      ctx.beginPath();
      ctx.moveTo(x + rr, y);
      ctx.arcTo(x + w, y, x + w, y + h, rr);
      ctx.arcTo(x + w, y + h, x, y + h, rr);
      ctx.arcTo(x, y + h, x, y, rr);
      ctx.arcTo(x, y, x + w, y, rr);
      ctx.closePath();
    }

    function drawTrialDeskAndPeripherals(ctx, theme, {
      isTyping = false,
      isClicking = false,
      mousePos = { x: 151, y: 280 },
      keyPulse = 0
    } = {}) {
      ctx.save();
      // 1. 桌面阴影与侧面厚度
      ctx.beginPath();
      ctx.moveTo(54, 278);
      ctx.bezierCurveTo(155, 256, 265, 256, 366, 278);
      ctx.lineTo(362, 336);
      ctx.bezierCurveTo(260, 320, 160, 320, 58, 336);
      ctx.closePath();
      ctx.fillStyle = 'rgba(20, 30, 62, 0.12)';
      ctx.fill();

      // 2. 桌面表面
      ctx.beginPath();
      ctx.moveTo(58, 272);
      ctx.bezierCurveTo(155, 250, 265, 250, 362, 272);
      ctx.lineTo(360, 320);
      ctx.bezierCurveTo(260, 304, 160, 304, 60, 320);
      ctx.closePath();
      ctx.fillStyle = theme.deskTop || '#F0F6FF';
      ctx.fill();
      ctx.lineWidth = 2.4;
      ctx.strokeStyle = theme.deskOutline || '#273152';
      ctx.stroke();

      // 3. 左侧 +12° 鼠标垫 + 无线小鼠
      ctx.save();
      ctx.translate(151, 282);
      ctx.rotate(0.21);
      roundRectPath(ctx, -34, -20, 68, 40, 10);
      ctx.fillStyle = theme.mousepad || '#D8ECFF';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = theme.mousepadBorder || '#7DD3FC';
      ctx.stroke();
      ctx.restore();

      const mx = mousePos?.x ?? 151;
      const my = mousePos?.y ?? 280;
      ctx.save();
      ctx.translate(mx, my);
      ctx.rotate(0.21);
      roundRectPath(ctx, -11, -15, 22, 30, 10);
      ctx.fillStyle = isClicking ? (theme.mouseAccent || '#38BDF8') : (theme.mouseBody || '#F8FBFF');
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = theme.mouseOutline || '#273152';
      ctx.stroke();
      ctx.fillStyle = theme.mouseAccent || '#38BDF8';
      roundRectPath(ctx, -2, 3, 4, 7, 2);
      ctx.fill();
      ctx.restore();

      // 4. 右侧 -12° 机械小键盘
      ctx.save();
      ctx.translate(258, 281 + (isTyping ? keyPulse * 1.4 : 0));
      ctx.rotate(-0.21);
      roundRectPath(ctx, -46, -18, 92, 36, 8);
      ctx.fillStyle = theme.keyboardBody || '#27365B';
      ctx.fill();
      ctx.lineWidth = 2.2;
      ctx.strokeStyle = theme.deskOutline || '#273152';
      ctx.stroke();

      for (let r = 0; r < 2; r++) {
        for (let c = 0; c < 6; c++) {
          const kx = -39 + c * 13.5;
          const ky = -12 + r * 13;
          const isLit = isTyping && ((r + c) % 3 === Math.floor(keyPulse * 3));
          roundRectPath(ctx, kx, ky, 11, 10, 2.5);
          ctx.fillStyle = isLit ? (theme.keycapActive || '#38BDF8') : (theme.keycapIdle || '#EFF6FF');
          ctx.fill();
        }
      }
      ctx.restore();
      ctx.restore();
    }

    function drawLiveTrialFrame(canvas, t) {
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      const theme = buildDemoTheme(state.rigData.palette);
      if (!state.workingImageData || !state.layerCanvases.torso) {
        drawTrialDeskAndPeripherals(ctx, theme, {
          isClicking: false,
          isTyping: false,
          mousePos: state.previewMouse
        });
        ctx.fillStyle = '#64748B';
        ctx.font = '13px "Microsoft YaHei", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('实时试玩台（上传单图后移动鼠标即可交互）', canvas.width / 2, 160);
        return;
      }

      const modeMap = {
        idle: { mode: 'ACTIVE', expression: 'neutral', isTyping: false, isClicking: false },
        typing: { mode: 'ACTIVE', expression: 'neutral', isTyping: true, isClicking: false },
        clicking: { mode: 'ACTIVE', expression: 'neutral', isTyping: false, isClicking: true },
        blink: { mode: 'IDLE_CALM', expression: 'blink', isTyping: false, isClicking: false },
        yawn: { mode: 'YAWN', expression: 'yawn', isTyping: false, isClicking: false },
        daze: { mode: 'POKE', expression: 'daze', isTyping: false, isClicking: false },
        stretch: { mode: 'STRETCH', expression: 'stretch', isTyping: false, isClicking: false },
        lifted: { mode: 'DRAGGED', expression: 'lifted', isTyping: false, isClicking: false },
        wallPeek: { mode: 'WALL_PEEK', expression: 'wallPeek', isTyping: false, isClicking: false }
      };
      const cfgMode = modeMap[state.previewMode] || modeMap.idle;
      const charMock = {
        id: 'rig_preview',
        renderMode: 'rig2d',
        rigData: state.rigData,
        theme
      };
      const sprites = {
        rigTorso: state.layerCanvases.torso,
        rigLeftArm: state.layerCanvases.leftArm,
        rigRightArm: state.layerCanvases.rightArm,
        ...state.overrideImages
      };

      const stretchProgress = cfgMode.mode === 'STRETCH' ? (0.5 + 0.5 * Math.sin(t * 2.2)) : 0;
      const pose = Engine.computeRigPose({
        mode: cfgMode.mode,
        time: t,
        mousePos: state.previewMouse,
        keyStrikePulse: cfgMode.isTyping ? Math.abs(Math.sin(t * 14)) : 0,
        isKeyDown: cfgMode.isTyping,
        leftExtendedAmount: cfgMode.isTyping ? 0.95 : 0,
        clickPulse: cfgMode.isClicking ? Math.abs(Math.sin(t * 8)) : 0,
        stretchProgress,
        dragSwing: cfgMode.mode === 'DRAGGED' ? Math.sin(t * 3.8) * 0.14 : 0,
        expression: cfgMode.expression
      });

      if (cfgMode.mode === 'DRAGGED') {
        const liftImg = sprites.lifted || sprites.rigTorso;
        ctx.save();
        ctx.translate(210, 148);
        ctx.rotate(pose.dragSwing);
        const s = 230 / Math.max(liftImg.width, liftImg.height);
        ctx.drawImage(liftImg, (-liftImg.width * s) / 2, -68, liftImg.width * s, liftImg.height * s);
        ctx.restore();
        return;
      }

      if (cfgMode.mode === 'WALL_PEEK') {
        const wallImg = sprites.wallPeek || sprites.rigTorso;
        ctx.save();
        ctx.translate(366, 220 + Math.sin(t * 2.4) * 2);
        ctx.rotate(-0.15);
        const s = 220 / Math.max(wallImg.width, wallImg.height);
        ctx.drawImage(wallImg, -wallImg.width * s * 0.65, -wallImg.height * s * 0.5, wallImg.width * s, wallImg.height * s);
        ctx.restore();
        return;
      }

      Engine.renderRig2DBody(ctx, {
        character: charMock,
        sprites,
        pose,
        clipToDesk: true,
        mode: cfgMode.mode,
        expression: cfgMode.expression,
        time: t
      });

      drawTrialDeskAndPeripherals(ctx, theme, {
        isClicking: cfgMode.isClicking && Math.sin(t * 8) > 0,
        isTyping: cfgMode.isTyping,
        mousePos: state.previewMouse,
        keyPulse: cfgMode.isTyping ? Math.abs(Math.sin(t * 14)) : 0
      });

      const tapPhase = cfgMode.isTyping ? Math.sin(t * 14) : 0;
      Engine.renderRig2DArms(ctx, {
        character: charMock,
        sprites,
        pose,
        leftHandPos: { x: 254 + Math.cos(t * 7) * 10, y: 270 + tapPhase * 4 },
        leftExtendedAmount: cfgMode.isTyping ? 1 : 0,
        keyStrikePulse: cfgMode.isTyping ? Math.max(0, tapPhase) : 0,
        mousePos: state.previewMouse,
        mouseButtons: { l: cfgMode.isClicking && Math.sin(t * 8) > 0, r: false },
        hideWorkingArms: stretchProgress > 0.02,
        clickPulse: pose.clickPulse,
        time: t,
        mode: cfgMode.mode
      });
    }

    async function refreshBgModelUi() {
      try {
        const status = await window.settingsAPI.getBgModelStatus();
        state.bgModelStatus = status;
        const activeModelId = $('rig-bg-model-select')?.value || 'u2netp';
        const target = status.models.find((m) => m.id === activeModelId) || status.models[0];
        const statusEl = $('rig-bg-status');
        const dlBtn = $('btn-rig-bg-download');
        const delBtn = $('btn-rig-bg-delete');
        if (target?.downloaded) {
          const mb = (target.sizeBytes / 1024 / 1024).toFixed(1);
          statusEl.textContent = `已缓存本地模型：${target.name}（${mb} MB，当前运行智能抠图就绪）`;
          dlBtn.textContent = '✓ 模型已缓存';
          delBtn.classList.remove('hidden');
        } else {
          statusEl.textContent = `内置发丝级本地去背兜底已就绪（可选下载 ${target?.fileName} 约 ${target?.approxSizeMB} MB）`;
          dlBtn.textContent = `⬇ 下载模型 (${target?.approxSizeMB || 4.7} MB)`;
          delBtn.classList.add('hidden');
        }
      } catch {
        // ignore in mock env
      }
    }

    function createGridAnnotatedDataUrl(imageData) {
      const c = document.createElement('canvas');
      c.width = imageData.width;
      c.height = imageData.height;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, c.width, c.height);
      const srcC = imageDataToCanvas(imageData);
      ctx.drawImage(srcC, 0, 0);

      // 叠加 10x10 半透明标尺坐标网格（0.1–0.9），辅助视觉 AI 精确读取关节位置
      ctx.save();
      ctx.font = 'bold 11px monospace';
      for (let i = 1; i <= 9; i++) {
        const gx = Math.round((i / 10) * c.width);
        const gy = Math.round((i / 10) * c.height);
        ctx.strokeStyle = 'rgba(239, 68, 68, 0.36)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, c.height);
        ctx.moveTo(0, gy);
        ctx.lineTo(c.width, gy);
        ctx.stroke();

        ctx.fillStyle = 'rgba(185, 28, 28, 0.85)';
        ctx.fillText(`.${i}`, gx + 2, 12);
        ctx.fillText(`.${i}`, 2, gy - 2);
      }
      ctx.restore();
      return c.toDataURL('image/png');
    }

    function renderValidationBanner(localRes, visionRes = null) {
      const banner = $('rig-validation-banner');
      const textEl = $('rig-validation-text');
      if (!banner || !textEl) return;
      if (!localRes) {
        banner.classList.add('hidden');
        return;
      }

      const issues = [...(localRes.issues || []), ...(visionRes?.issues || [])];
      const suggestions = [...(localRes.suggestions || []), ...(visionRes?.suggestions || [])];
      let level = localRes.status;
      if (visionRes && !visionRes.usable) level = 'error';
      else if (visionRes && visionRes.score < 70 && level === 'ok') level = 'warn';

      banner.classList.remove('hidden', 'ok', 'warn', 'error');
      banner.classList.add(level);

      if (level === 'ok') {
        const summary = visionRes?.characterSummary ? `（识别角色：${visionRes.characterSummary}）` : '';
        textEl.textContent = `✅ 原图体检通过（${localRes.metrics.width}×${localRes.metrics.height}，清晰主体）${summary}`;
      } else {
        const prefix = level === 'error' ? '❌ 原图不可用：' : '⚠️ 体检提示：';
        textEl.textContent = `${prefix}${issues.join('；')} ${suggestions.length ? '建议：' + suggestions[0] : ''}`;
      }
    }

    async function runLocalBgRemoval() {
      if (!state.originalImageData) return;
      state.workingImageData = Engine.smartRemoveBackground(state.originalImageData, { tolerance: 44 });
      state.customMaskEdited = false;
      const bbox = Engine.extractForegroundBBox(state.workingImageData);
      state.rigData.bbox = bbox;
      state.rigData.palette = Engine.samplePaletteFromImageData(state.workingImageData, state.rigData);
      rebuildSegmentedLayers();
      renderEditCanvas();
      syncInputsFromState();
    }

    async function runSkeletonDetection(isFullPipeline = false) {
      if (!state.originalImageData) {
        getToast('请先选择或拖入 1 张人物图片');
        return;
      }
      if (state.validationResult && state.validationResult.usable === false) {
        getToast('上传图片未通过可用性体检，请更换清晰人物图');
        return;
      }
      state.busy = true;
      syncInputsFromState();
      const statusPill = $('rig-pipeline-status');
      try {
        if (isFullPipeline) {
          statusPill.textContent = '⏳ 正在执行本地去背与取色...';
          await runLocalBgRemoval();
        }
        const chatCfg = readChatAiConfig();
        const workImg = state.workingImageData || state.originalImageData;
        const bbox = Engine.extractForegroundBBox(workImg);
        if (chatCfg && chatCfg.apiKey) {
          statusPill.textContent = '🧠 正在用会话 AI 标尺定位 14 关节点...';
          const gridDataUrl = createGridAnnotatedDataUrl(workImg);
          const detected = await window.settingsAPI.detectSkeleton({
            imageDataUrl: gridDataUrl,
            aiConfig: chatCfg
          });
          // 自动轮廓吸附：确保关节准确落在前景像素轮廓内部
          const snapped = Engine.snapRigJointsToForeground(
            { ...state.rigData, ...detected.rigData, bbox },
            workImg
          );
          state.rigData = snapped;
          state.rigData.palette = Engine.samplePaletteFromImageData(workImg, state.rigData);
          statusPill.textContent = `✓ 标尺识骨 + 轮廓吸附完成（${detected.model}）`;
        } else {
          const heuristic = Engine.buildHeuristicRigFromBBox(bbox, workImg.width, workImg.height);
          state.rigData = Engine.snapRigJointsToForeground(heuristic, workImg);
          state.rigData.palette = Engine.samplePaletteFromImageData(workImg, state.rigData);
          statusPill.textContent = '✓ 已自动轮廓对齐骨架（未配置会话 AI，可手动拖点微调）';
        }
        state.customMaskEdited = false;
        rebuildSegmentedLayers();
        renderEditCanvas();
        getToast('单图骨骼自动对齐完成！');
      } catch (err) {
        const workImg = state.workingImageData || state.originalImageData;
        const bbox = Engine.extractForegroundBBox(workImg);
        const fallback = Engine.buildHeuristicRigFromBBox(bbox, workImg.width, workImg.height);
        state.rigData = Engine.snapRigJointsToForeground(fallback, workImg);
        rebuildSegmentedLayers();
        renderEditCanvas();
        statusPill.textContent = `⚠ 会话 AI 失败已自动轮廓吸附兜底：${err.message || err}`;
        getToast(`识骨已回退轮廓对齐模板：${err.message || err}`);
      } finally {
        state.busy = false;
        syncInputsFromState();
      }
    }

    async function setSourceImage(dataUrl, fileName = 'character.png') {
      const img = await loadImg(dataUrl);
      const id = scaleImageToImageData(img);
      const localCheck = Engine.validateUploadedImageLocal(Engine.createImageData(id.width, id.height, id.data));
      state.validationResult = localCheck;
      renderValidationBanner(localCheck);

      state.rawSourceDataUrl = dataUrl;
      state.originalImageData = Engine.createImageData(id.width, id.height, id.data);
      state.workingImageData = Engine.createImageData(id.width, id.height, id.data);
      state.customMaskEdited = false;
      state.undoStack = [];
      updateUndoBtn();

      const preview = $('rig-ref-preview');
      preview.src = dataUrl;
      preview.classList.remove('hidden');
      $('rig-drop-placeholder').classList.add('hidden');
      $('rig-file-label').textContent = fileName;

      if (!$('rig-char-name').value.trim()) {
        $('rig-char-name').value = fileName.replace(/\.[^.]+$/, '').slice(0, 18) || '我的骨骼萌宠';
      }

      if (!localCheck.usable) {
        $('rig-pipeline-status').textContent = '❌ 入图体检未通过';
        syncInputsFromState();
        getToast('该图片未通过体检，请检查下方红色提示');
        return;
      }

      // 并行触发会话 AI 语义审图与自动识骨
      const chatCfg = readChatAiConfig();
      if (chatCfg && chatCfg.apiKey) {
        window.settingsAPI.validateReferenceImage({ imageDataUrl: dataUrl, chatAiConfig: chatCfg })
          .then((vRes) => {
            if (state.rawSourceDataUrl === dataUrl) {
              renderValidationBanner(localCheck, vRes);
            }
          })
          .catch(() => {});
      }

      await runSkeletonDetection(true);
    }

    function renderOverrideSlots() {
      const container = $('rig-overrides-grid');
      if (!container) return;
      const labels = {
        blink: '眨眼覆盖图',
        yawn: '哈欠/投喂图',
        daze: '发呆/晕乎图',
        stretch: '伸懒腰大图',
        lifted: '拎起全身图',
        wallPeek: '贴边探头图'
      };
      container.innerHTML = '';
      let count = 0;
      for (const key of OVERRIDE_KEYS) {
        const url = state.overrideDataUrls[key];
        if (url) count++;
        const card = document.createElement('div');
        card.className = 'rig-override-item';
        const thumb = url
          ? `<img src="${url}" alt="${labels[key]}" />`
          : `<span class="rig-override-empty">默认程序自动驱动</span>`;
        card.innerHTML = `
          <div class="rig-override-title">${labels[key]}</div>
          <div class="rig-override-thumb checkerboard">${thumb}</div>
          <div class="rig-override-btns">
            <button type="button" class="btn primary btn-xs" data-ov-ai="${key}" ${!state.rawSourceDataUrl || state.busy ? 'disabled' : ''}>✨ AI</button>
            <button type="button" class="btn secondary btn-xs" data-ov-upload="${key}">上传</button>
            ${url ? `<button type="button" class="btn danger btn-xs" data-ov-clear="${key}">✕</button>` : ''}
          </div>
        `;
        container.appendChild(card);
      }
      const badge = $('rig-overrides-count');
      if (badge) badge.textContent = `${count}/6 已自定义覆盖`;
    }

    async function generateOverrideSlotWithAi(key) {
      if (!state.rawSourceDataUrl) {
        getToast('请先上传 1 张人物图');
        return;
      }
      const imageCfg = readImageAiConfig();
      if (!imageCfg || !imageCfg.apiKey) {
        getToast('请先在「多 AI 配置中心」填写并指派生图 AI');
        return;
      }
      const chatCfg = readChatAiConfig();
      const refForExpr = ['blink', 'yawn', 'daze'].includes(key) && state.workingImageData
        ? imageDataToPngDataUrl(state.workingImageData)
        : state.rawSourceDataUrl;

      const res = await window.settingsAPI.generateSlotReviewed({
        slotKey: key,
        referenceImageDataUrl: refForExpr,
        imageAiConfig: imageCfg,
        chatAiConfig: chatCfg && chatCfg.apiKey ? chatCfg : null,
        maxRetries: 2
      });
      const cleanedUrl = await keyOutGeneratedDataUrl(res.dataUrl);
      state.overrideDataUrls[key] = cleanedUrl;
      state.overrideImages[key] = await loadImg(cleanedUrl);
      renderOverrideSlots();
    }

    async function loadCustomCharacter(charId) {
      try {
        const loaded = await window.settingsAPI.loadCharacterAssets(charId);
        const char = loaded.character;
        const dataUrls = loaded.dataUrls || {};
        if (!char || char.renderMode !== 'rig2d') {
          getToast('该宠物为经典多图角色，请切换到经典模式管理');
          return;
        }
        const baseSrc = dataUrls.rigSource || dataUrls.rigTorso || dataUrls.neutral;
        if (!baseSrc) throw new Error('缺少骨骼原图文件');

        const srcImg = await loadImg(baseSrc);
        const origId = scaleImageToImageData(srcImg);
        state.originalImageData = Engine.createImageData(origId.width, origId.height, origId.data);

        // 若保存了扣除背景后的 torso + leftArm + rightArm，重建完整 workingImageData
        const workingData = Engine.createImageData(origId.width, origId.height, origId.data);
        if (dataUrls.rigTorso) {
          const tImg = await loadImg(dataUrls.rigTorso);
          const tid = scaleImageToImageData(tImg);
          state.workingImageData = Engine.createImageData(tid.width, tid.height, tid.data);
          // 合并左右臂回到工作层，确保可继续改蒙皮切线
          for (const armKey of ['rigLeftArm', 'rigRightArm']) {
            if (!dataUrls[armKey]) continue;
            const aImg = await loadImg(dataUrls[armKey]);
            const ac = document.createElement('canvas');
            ac.width = tid.width;
            ac.height = tid.height;
            ac.getContext('2d').drawImage(aImg, 0, 0, tid.width, tid.height);
            const aid = ac.getContext('2d').getImageData(0, 0, tid.width, tid.height);
            for (let p = 0; p < aid.data.length; p += 4) {
              if (aid.data[p + 3] > state.workingImageData.data[p + 3]) {
                state.workingImageData.data[p] = aid.data[p];
                state.workingImageData.data[p + 1] = aid.data[p + 1];
                state.workingImageData.data[p + 2] = aid.data[p + 2];
                state.workingImageData.data[p + 3] = aid.data[p + 3];
              }
            }
          }
        } else {
          state.workingImageData = workingData;
        }

        if (dataUrls.rigArmMask) {
          const mImg = await loadImg(dataUrls.rigArmMask);
          state.armMask = decodeMaskFromImage(mImg, state.workingImageData.width, state.workingImageData.height);
          state.customMaskEdited = true;
        } else {
          state.customMaskEdited = false;
        }

        state.editingId = char.id;
        state.editingName = char.name;
        state.rawSourceDataUrl = baseSrc;
        state.rigData = Engine.normalizeRigData(char.rigData || {});
        state.overrideDataUrls = {};
        state.overrideImages = {};
        for (const k of OVERRIDE_KEYS) {
          if (dataUrls[k]) {
            state.overrideDataUrls[k] = dataUrls[k];
            state.overrideImages[k] = await loadImg(dataUrls[k]);
          }
        }

        $('rig-char-name').value = char.name || '';
        $('rig-char-greeting').value = char.greeting || '';
        $('rig-ref-preview').src = baseSrc;
        $('rig-ref-preview').classList.remove('hidden');
        $('rig-drop-placeholder').classList.add('hidden');
        $('rig-file-label').textContent = `${char.name}.png`;
        $('rig-pipeline-status').textContent = `✓ 已载入「${char.name}」骨骼档案，可任意修改并保存`;

        rebuildSegmentedLayers();
        renderEditCanvas();
        syncInputsFromState();
        getToast(`已将「${char.name}」加载进单图骨骼工坊`);
      } catch (err) {
        getToast(`载入失败：${err.message || err}`);
      }
    }

    function bindEvents() {
      let pendingOverrideKey = null;

      $('btn-rig-pick-file').addEventListener('click', async () => {
        const picked = await window.settingsAPI.selectImageFile();
        if (picked?.dataUrl) {
          await setSourceImage(picked.dataUrl, picked.fileName);
        }
      });

      const dropZone = $('rig-drop-zone');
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
        reader.onload = () => setSourceImage(reader.result, file.name);
        reader.readAsDataURL(file);
      });

      $('btn-rig-auto-pipeline').addEventListener('click', () => runSkeletonDetection(true));
      $('btn-rig-local-bg').addEventListener('click', () => {
        pushUndoSnapshot();
        runLocalBgRemoval();
        getToast('已按原图重新执行本地智能去背');
      });
      $('btn-rig-detect-only').addEventListener('click', () => runSkeletonDetection(false));

      $('rig-bg-model-select').addEventListener('change', refreshBgModelUi);
      $('btn-rig-bg-download').addEventListener('click', async () => {
        const modelId = $('rig-bg-model-select').value;
        const progBox = $('rig-bg-progress');
        const progBar = $('rig-bg-progress-bar');
        progBox.classList.remove('hidden');
        progBar.style.width = '5%';
        const off = window.settingsAPI.onBgModelProgress((info) => {
          if (info.modelId === modelId && info.percent > 0) {
            progBar.style.width = `${info.percent}%`;
          }
        });
        try {
          await window.settingsAPI.downloadBgModel({ modelId });
          progBar.style.width = '100%';
          await refreshBgModelUi();
          getToast('本地抠图模型缓存完成！');
        } catch (err) {
          getToast(`模型下载失败：${err.message || err}`);
        } finally {
          off();
          setTimeout(() => progBox.classList.add('hidden'), 800);
        }
      });
      $('btn-rig-bg-delete').addEventListener('click', async () => {
        const modelId = $('rig-bg-model-select').value;
        await window.settingsAPI.deleteBgModel(modelId);
        await refreshBgModelUi();
        getToast('已清理本地模型缓存');
      });

      // 模式切换与精细工具栏
      document.querySelectorAll('input[name="rig-edit-mode"]').forEach((r) => {
        r.addEventListener('change', (e) => {
          state.editMode = e.target.value;
          if (state.editMode === 'simple') state.fineTool = 'joint';
          syncInputsFromState();
          renderEditCanvas();
        });
      });

      document.querySelectorAll('[data-fine-tool]').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.fineTool = btn.dataset.fineTool;
          document.querySelectorAll('[data-fine-tool]').forEach((b) => b.classList.toggle('active', b === btn));
          renderEditCanvas();
        });
      });

      $('rig-brush-size').addEventListener('input', (e) => {
        state.brushRadius = Number(e.target.value) || 14;
        $('val-rig-brush-size').textContent = `${state.brushRadius} px`;
      });

      document.querySelectorAll('[data-rig-zoom]').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.zoom = Number(btn.dataset.rigZoom) || 1;
          document.querySelectorAll('[data-rig-zoom]').forEach((b) => b.classList.toggle('active', b === btn));
          renderEditCanvas();
        });
      });

      $('btn-rig-undo').addEventListener('click', performUndo);
      window.addEventListener('keydown', (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
          const rigRoot = $('rig-studio-root');
          if (rigRoot && !rigRoot.classList.contains('hidden')) {
            e.preventDefault();
            performUndo();
          }
        }
      });

      $('btn-rig-reset-mask').addEventListener('click', () => {
        pushUndoSnapshot();
        state.customMaskEdited = false;
        rebuildSegmentedLayers();
        renderEditCanvas();
        getToast('已按当前 14 关节点重新自动生成手臂切分');
      });

      // 关节点画布拖拽 / 画笔绘制
      const editCanvas = $('rig-edit-canvas');
      editCanvas.addEventListener('pointerdown', (e) => {
        if (!state.workingImageData) return;
        const pos = canvasToImgNorm(e.clientX, e.clientY);
        const allowJointDrag = state.editMode === 'simple' || state.fineTool === 'joint';

        if (allowJointDrag) {
          const tr = getEditCanvasTransform();
          let bestKey = null;
          let bestDist = 14;
          for (const key of Engine.JOINT_KEYS) {
            const pt = state.rigData.joints[key];
            const sx = tr.offsetX + pt.x * tr.drawW;
            const sy = tr.offsetY + pt.y * tr.drawH;
            const d = Math.hypot(pos.cx - sx, pos.cy - sy);
            if (d < bestDist) {
              bestDist = d;
              bestKey = key;
            }
          }
          if (bestKey) {
            pushUndoSnapshot();
            state.activeJoint = bestKey;
            editCanvas.setPointerCapture(e.pointerId);
            renderEditCanvas();
          }
        } else {
          pushUndoSnapshot();
          state.isDrawing = true;
          editCanvas.setPointerCapture(e.pointerId);
          applyBrushAt(pos.ix, pos.iy);
        }
      });

      editCanvas.addEventListener('pointermove', (e) => {
        if (!state.workingImageData) return;
        const pos = canvasToImgNorm(e.clientX, e.clientY);
        if (state.activeJoint) {
          state.rigData.joints[state.activeJoint] = { x: pos.nx, y: pos.ny };
          renderEditCanvas();
          return;
        }
        if (state.isDrawing) {
          applyBrushAt(pos.ix, pos.iy);
          return;
        }
        const tr = getEditCanvasTransform();
        let bestKey = null;
        let bestDist = 13;
        for (const key of Engine.JOINT_KEYS) {
          const pt = state.rigData.joints[key];
          const sx = tr.offsetX + pt.x * tr.drawW;
          const sy = tr.offsetY + pt.y * tr.drawH;
          const d = Math.hypot(pos.cx - sx, pos.cy - sy);
          if (d < bestDist) {
            bestDist = d;
            bestKey = key;
          }
        }
        if (bestKey !== state.hoverJoint) {
          state.hoverJoint = bestKey;
          renderEditCanvas();
        }
      });

      const endPointer = () => {
        if (state.activeJoint) {
          state.activeJoint = null;
          rebuildSegmentedLayers();
          renderEditCanvas();
        }
        if (state.isDrawing) {
          state.isDrawing = false;
          rebuildSegmentedLayers();
          renderEditCanvas();
        }
      };
      editCanvas.addEventListener('pointerup', endPointer);
      editCanvas.addEventListener('pointercancel', endPointer);

      // 实时试玩台鼠标移动交互
      const previewCanvas = $('rig-preview-canvas');
      previewCanvas.addEventListener('mousemove', (e) => {
        const rect = previewCanvas.getBoundingClientRect();
        const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
        const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
        state.previewMouse = {
          nx,
          ny,
          x: 151 + (nx - 0.5) * 26,
          y: 280 + (ny - 0.5) * 14
        };
      });

      document.querySelectorAll('[data-rig-preview-mode]').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.previewMode = btn.dataset.rigPreviewMode;
          document.querySelectorAll('[data-rig-preview-mode]').forEach((b) => b.classList.toggle('active', b === btn));
        });
      });

      document.querySelectorAll('input[name="rig-arm-mode"]').forEach((r) => {
        r.addEventListener('change', (e) => {
          state.rigData.armMode = e.target.value;
          renderEditCanvas();
        });
      });

      $('rig-offset-y').addEventListener('input', (e) => {
        state.rigData.bodyOffsetY = Number(e.target.value) || 0;
        $('val-rig-offset-y').textContent = `${Math.round(state.rigData.bodyOffsetY)} px`;
      });
      $('rig-scale').addEventListener('input', (e) => {
        state.rigData.bodyScale = Number(e.target.value) || 1;
        $('val-rig-scale').textContent = `${Math.round(state.rigData.bodyScale * 100)}%`;
      });
      $('rig-arm-width').addEventListener('input', (e) => {
        state.rigData.armWidthRatio = Number(e.target.value) || 0.13;
        $('val-rig-arm-width').textContent = `${Math.round(state.rigData.armWidthRatio * 100)}%`;
        state.customMaskEdited = false;
        rebuildSegmentedLayers();
        renderEditCanvas();
      });

      $('btn-rig-resample-palette').addEventListener('click', () => {
        if (!state.workingImageData) return;
        state.rigData.palette = Engine.samplePaletteFromImageData(state.workingImageData, state.rigData);
        getToast('已重新从原图提取袖口与皮肤配色');
      });

      // 折叠高阶覆盖图上传 & AI 生成全部扩展动作
      $('btn-rig-ai-all-overrides')?.addEventListener('click', async () => {
        if (!state.rawSourceDataUrl) {
          getToast('请先上传 1 张人物图');
          return;
        }
        state.busy = true;
        syncInputsFromState();
        const btn = $('btn-rig-ai-all-overrides');
        const origText = btn.textContent;
        try {
          for (let i = 0; i < OVERRIDE_KEYS.length; i++) {
            const k = OVERRIDE_KEYS[i];
            btn.textContent = `⏳ AI 生成扩展动作 (${i + 1}/${OVERRIDE_KEYS.length}: ${k})...`;
            await generateOverrideSlotWithAi(k);
          }
          getToast('全部 6 个扩展动作已生成并自动去背！');
        } catch (err) {
          getToast(`生成扩展动作失败：${err.message || err}`);
        } finally {
          state.busy = false;
          btn.textContent = origText;
          syncInputsFromState();
        }
      });

      $('rig-overrides-grid').addEventListener('click', async (e) => {
        const aiBtn = e.target.closest('[data-ov-ai]');
        if (aiBtn) {
          const k = aiBtn.dataset.ovAi;
          state.busy = true;
          syncInputsFromState();
          try {
            getToast(`正在用生图 AI 生成「${k}」...`);
            await generateOverrideSlotWithAi(k);
            getToast(`已生成扩展动作：${k}`);
          } catch (err) {
            getToast(`生成失败：${err.message || err}`);
          } finally {
            state.busy = false;
            syncInputsFromState();
          }
          return;
        }
        const up = e.target.closest('[data-ov-upload]');
        if (up) {
          pendingOverrideKey = up.dataset.ovUpload;
          $('rig-override-file-input').click();
          return;
        }
        const clr = e.target.closest('[data-ov-clear]');
        if (clr) {
          const k = clr.dataset.ovClear;
          delete state.overrideDataUrls[k];
          delete state.overrideImages[k];
          renderOverrideSlots();
          getToast(`已清除「${k}」覆盖图，恢复 2D 骨骼自动驱动`);
        }
      });

      $('rig-override-file-input').addEventListener('change', (e) => {
        const file = e.target.files?.[0];
        const key = pendingOverrideKey;
        e.target.value = '';
        if (!file || !key) return;
        const reader = new FileReader();
        reader.onload = async () => {
          const img = await loadImg(reader.result);
          const id = scaleImageToImageData(img);
          const cleaned = Engine.smartRemoveBackground(Engine.createImageData(id.width, id.height, id.data), { tolerance: 42 });
          const cleanUrl = imageDataToPngDataUrl(cleaned);
          state.overrideDataUrls[key] = cleanUrl;
          state.overrideImages[key] = await loadImg(cleanUrl);
          renderOverrideSlots();
          getToast(`已上传高阶覆盖图：${key}`);
        };
        reader.readAsDataURL(file);
      });

      // 保存宠物（让出 UI 帧防假死 + 去重编码 PNG）
      $('btn-rig-save').addEventListener('click', async () => {
        if (!state.workingImageData || !state.layers) return;
        const name = $('rig-char-name').value.trim() || '我的骨骼桌宠';
        const greeting = $('rig-char-greeting').value.trim() || `你好呀~ 我是 ${name}！`;
        const saveAsNew = $('chk-rig-save-as-new')?.checked;
        const targetId = (state.editingId && !saveAsNew) ? state.editingId : `pet_${Date.now().toString(36)}`;

        const saveBtn = $('btn-rig-save');
        const origText = saveBtn.textContent;
        saveBtn.textContent = '⏳ 正在保存并切换上岗...';
        state.busy = true;
        syncInputsFromState();
        // 让出主线程 1 帧，确保按钮文字与禁用状态先绘制出来不卡界面
        await new Promise((r) => setTimeout(r, 16));

        try {
          const w = state.workingImageData.width;
          const h = state.workingImageData.height;
          const rigSourceUrl = imageDataToPngDataUrl(state.workingImageData);
          const images = {
            rigSource: rigSourceUrl,
            rigTorso: imageDataToPngDataUrl(state.layers.torsoData),
            rigLeftArm: imageDataToPngDataUrl(state.layers.leftArmData),
            rigRightArm: imageDataToPngDataUrl(state.layers.rightArmData),
            rigArmMask: encodeMaskToPngDataUrl(state.armMask || new Uint8Array(w * h), w, h),
            neutral: rigSourceUrl,
            ...state.overrideDataUrls
          };

          const res = await window.settingsAPI.saveCustomCharacter({
            id: targetId,
            name,
            greeting,
            farewell: `${name} 先休息咯~`,
            renderMode: 'rig2d',
            rigData: state.rigData,
            theme: buildDemoTheme(state.rigData.palette),
            images,
            activateImmediately: true
          });

          state.editingId = res.saved.id;
          state.editingName = res.saved.name;
          if ($('chk-rig-save-as-new')) $('chk-rig-save-as-new').checked = false;
          onSaved(res);
          getToast(`「${name}」已保存并立即切换上岗！`);
        } catch (err) {
          getToast(`保存失败：${err.message || err}`);
        } finally {
          state.busy = false;
          saveBtn.textContent = origText;
          syncInputsFromState();
        }
      });

      $('btn-rig-clear').addEventListener('click', () => {
        state.editingId = null;
        state.editingName = '';
        state.rawSourceDataUrl = null;
        state.originalImageData = null;
        state.workingImageData = null;
        state.armMask = null;
        state.customMaskEdited = false;
        state.layers = null;
        state.layerCanvases = { torso: null, leftArm: null, rightArm: null };
        state.overrideDataUrls = {};
        state.overrideImages = {};
        state.undoStack = [];
        $('rig-char-name').value = '';
        $('rig-char-greeting').value = '';
        $('rig-ref-preview').classList.add('hidden');
        $('rig-drop-placeholder').classList.remove('hidden');
        $('rig-file-label').textContent = '尚未选择人物图';
        $('rig-pipeline-status').textContent = '等待上传 1 张人物单图';
        renderEditCanvas();
        syncInputsFromState();
        getToast('已重置单图骨骼工坊草稿');
      });
    }

    bindEvents();
    refreshBgModelUi();
    syncInputsFromState();
    renderEditCanvas();
    startPreviewLoop();

    return {
      loadCustomCharacter,
      refreshBgModelUi,
      state
    };
  }

  root.RigStudio = {
    createRigStudioController
  };
})(typeof window !== 'undefined' ? window : globalThis);
