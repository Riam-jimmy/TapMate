import { PetCanvasEngine, LOGICAL_WIDTH, LOGICAL_HEIGHT } from './engine/pet-canvas.js';

async function bootstrap() {
  const canvas = document.getElementById('pet-canvas');
  const initialSettings = window.petAPI
    ? await window.petAPI.getInitialSettings()
    : { characterId: 'whale', clickThrough: false, scale: 1.0 };

  let currentScale = initialSettings.scale || 1.0;
  let globalClickThrough = Boolean(initialSettings.clickThrough);

  const engine = new PetCanvasEngine(canvas, initialSettings.characterId || 'whale');
  const initialCustomChars = window.petAPI?.getCustomCharacters
    ? await window.petAPI.getCustomCharacters()
    : [];
  await engine.loadAssets(initialCustomChars);
  if (initialSettings.features) {
    engine.setFeatures(initialSettings.features);
  }

  if (window.petAPI && window.petAPI.isPreviewCaptureMode && window.petAPI.isPreviewCaptureMode()) {
    await runPreviewCapture(engine, canvas);
    return;
  }

  if (window.petAPI) {
    window.petAPI.onInput((evt) => {
      engine.handleInput(evt, performance.now());
    });

    window.petAPI.onCommand((cmd) => {
      const now = performance.now();
      if (cmd.type === 'switch-character') {
        engine.startHandover(cmd.targetId);
      } else if (cmd.type === 'idle-action') {
        engine.triggerIdleAction(cmd.action, now);
      } else if (cmd.type === 'pat') {
        engine.triggerPat(now);
      } else if (cmd.type === 'poke') {
        engine.triggerPoke(now);
      } else if (cmd.type === 'feed') {
        engine.triggerFeed(now);
      } else if (cmd.type === 'remind') {
        engine.triggerReminder(now);
      } else if (cmd.type === 'visitor') {
        engine.triggerVisitor(now);
      } else if (cmd.type === 'free-action') {
        engine.triggerFreeAction(cmd.action, now);
      } else if (cmd.type === 'costume') {
        engine.setCostume(cmd.costumeId);
      } else if (cmd.type === 'roam-edge') {
        engine.stateMachine.strollDir = cmd.side === 'left' ? 1 : -1;
      } else if (cmd.type === 'reload-characters' && Array.isArray(cmd.customCharacters)) {
        engine.loadAssets(cmd.customCharacters);
      } else if (cmd.type === 'update-features' && cmd.features) {
        engine.setFeatures(cmd.features);
      }
    });

    if (window.petAPI.onCustomCharacters) {
      window.petAPI.onCustomCharacters(async (payload) => {
        const chars = Array.isArray(payload) ? payload : (payload?.characters || []);
        const activateId = !Array.isArray(payload) ? payload?.activateId : null;
        await engine.loadAssets(chars);
        if (activateId) {
          engine.startHandover(activateId);
        }
      });
    }

    if (window.petAPI.onDockState) {
      window.petAPI.onDockState((dockState) => {
        engine.setDockSide(dockState?.side || null, performance.now());
      });
    }

    window.petAPI.onSettings((nextSettings) => {
      if (typeof nextSettings.scale === 'number') {
        currentScale = nextSettings.scale;
      }
      if (typeof nextSettings.clickThrough === 'boolean') {
        globalClickThrough = nextSettings.clickThrough;
      }
      if (nextSettings.features) {
        engine.setFeatures(nextSettings.features);
      }
    });
  }

  const geminiUi = document.getElementById('gemini-micro-ui');
  const geminiOrbBtn = document.getElementById('gemini-orb-btn');
  const geminiPopover = document.getElementById('gemini-popover');
  const COSTUME_CYCLE = ['none', 'headphones', 'sunglasses', 'crown', 'beret', 'nightcap'];
  let hoveringGeminiUi = false;

  function syncGeminiUiVisibility() {
    if (!geminiUi) return;
    const isGemini = engine.characterId === 'gemini';
    geminiUi.classList.toggle('hidden', !isGemini);
    if (!isGemini && geminiPopover) {
      geminiPopover.classList.add('hidden');
      hoveringGeminiUi = false;
    }
  }
  syncGeminiUiVisibility();

  if (geminiUi && geminiOrbBtn && geminiPopover) {
    geminiUi.addEventListener('pointerenter', () => {
      hoveringGeminiUi = true;
      scheduleMouseIgnore(false);
    });
    geminiUi.addEventListener('pointerleave', () => {
      hoveringGeminiUi = false;
    });
    geminiOrbBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      geminiPopover.classList.toggle('hidden');
    });
    geminiPopover.querySelectorAll('[data-gm-action]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const act = btn.dataset.gmAction;
        const now = performance.now();
        if (act === 'pat') {
          engine.triggerPat(now);
        } else if (act === 'feed') {
          engine.triggerFeed(now);
        } else if (act === 'costume') {
          const cur = engine.stateMachine.activeCostume || 'none';
          const next = COSTUME_CYCLE[(COSTUME_CYCLE.indexOf(cur) + 1) % COSTUME_CYCLE.length];
          engine.setCostume(next);
        } else if (act === 'switch') {
          if (window.petAPI) window.petAPI.requestSwitchCharacter();
          else engine.startHandover();
        }
      });
    });
  }

  // 像素级透明穿透 & 实体区自由拖拽 / 拎起 / 摸摸头 / 边缘探头
  let dragging = false;
  let dragMoved = false;
  let dragStartScreenX = 0;
  let dragStartScreenY = 0;
  let dragWinStartX = 0;
  let dragWinStartY = 0;
  let prevDragScreenX = 0;
  let prevDragTime = 0;
  let lastPointerMoveAt = 0;
  let ignoreLeaveTimer = null;

  function scheduleMouseIgnore(shouldIgnore) {
    if (!window.petAPI) return;
    if (!shouldIgnore) {
      if (ignoreLeaveTimer) {
        clearTimeout(ignoreLeaveTimer);
        ignoreLeaveTimer = null;
      }
      window.petAPI.setIgnoreMouse(false);
      return;
    }
    if (dragging || hoveringGeminiUi || ignoreLeaveTimer) return;
    ignoreLeaveTimer = setTimeout(() => {
      ignoreLeaveTimer = null;
      if (!dragging && !hoveringGeminiUi && !globalClickThrough) {
        window.petAPI.setIgnoreMouse(true);
      }
    }, 80);
  }

  function toLogicalCoords(e) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * LOGICAL_WIDTH,
      y: ((e.clientY - rect.top) / rect.height) * LOGICAL_HEIGHT
    };
  }

  canvas.addEventListener('pointermove', (e) => {
    if (dragging) {
      const now = performance.now();
      const dx = e.screenX - dragStartScreenX;
      const dy = e.screenY - dragStartScreenY;
      if (!dragMoved && Math.hypot(dx, dy) > 4) {
        dragMoved = true;
        engine.setDragMotion(true, 0, now);
      }
      if (dragMoved && window.petAPI) {
        const dtSec = Math.max(0.008, (now - prevDragTime) / 1000);
        const vx = (e.screenX - prevDragScreenX) / dtSec;
        engine.setDragMotion(true, vx, now);
        window.petAPI.moveWindow(dragWinStartX + dx, dragWinStartY + dy);
      }
      prevDragScreenX = e.screenX;
      prevDragTime = now;
      return;
    }

    if (globalClickThrough || !window.petAPI) return;
    const now = performance.now();
    if (now - lastPointerMoveAt < 16) return;
    lastPointerMoveAt = now;

    const pt = toLogicalCoords(e);
    const opaque = engine.isOpaqueAt(pt.x, pt.y);
    scheduleMouseIgnore(!opaque);
    if (opaque && engine.stateMachine.dockSide) {
      engine.triggerWallPeek();
    }
  });

  canvas.addEventListener('pointerleave', () => {
    if (!dragging && !globalClickThrough && window.petAPI) {
      scheduleMouseIgnore(true);
    }
  });

  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || globalClickThrough) return;
    const pt = toLogicalCoords(e);
    if (!engine.isOpaqueAt(pt.x, pt.y)) return;
    scheduleMouseIgnore(false);

    dragging = true;
    dragMoved = false;
    dragStartScreenX = e.screenX;
    dragStartScreenY = e.screenY;
    dragWinStartX = window.screenX;
    dragWinStartY = window.screenY;
    prevDragScreenX = e.screenX;
    prevDragTime = performance.now();
    canvas.classList.add('dragging');
    canvas.setPointerCapture(e.pointerId);
  });

  function finishDrag(e) {
    if (!dragging) return;
    dragging = false;
    canvas.classList.remove('dragging');
    if (e && canvas.hasPointerCapture(e.pointerId)) {
      canvas.releasePointerCapture(e.pointerId);
    }
    const now = performance.now();
    if (dragMoved) {
      engine.setDragMotion(false, 0, now);
      if (window.petAPI) {
        window.petAPI.endDrag();
      }
    } else if (e && e.type === 'pointerup') {
      const pt = toLogicalCoords(e);
      if (engine.stateMachine.mode === 'REMIND') {
        engine.dismissReminder(now);
      } else if (pt.y >= 165 && pt.y <= 235) {
        engine.triggerPoke(now);
      } else {
        engine.triggerPat(now);
      }
    }
  }

  canvas.addEventListener('pointerup', finishDrag);
  canvas.addEventListener('pointercancel', finishDrag);

  canvas.addEventListener('dblclick', (e) => {
    if (globalClickThrough) return;
    const pt = toLogicalCoords(e);
    if (!engine.isOpaqueAt(pt.x, pt.y)) return;
    if (window.petAPI) {
      window.petAPI.requestSwitchCharacter();
    } else {
      engine.startHandover();
    }
  });

  canvas.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    if (globalClickThrough) return;
    const pt = toLogicalCoords(e);
    if (!engine.isOpaqueAt(pt.x, pt.y)) return;
    if (window.petAPI) {
      window.petAPI.showContextMenu();
    }
  });

  // 60fps 渲染主循环（先续订下一帧并捕获单帧异常，彻底杜绝异常导致整窗卡死）
  let lastTime = performance.now();
  let roamAccum = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = (now - lastTime) / 1000;
    lastTime = now;
    try {
      engine.update(dt, now);
      engine.render();
      syncGeminiUiVisibility();

      // 可选：沿屏幕底部自由散步（仅自由全身态且开启 freeRoamBottom 时缓慢踱步）
      const sm = engine.stateMachine;
      if (
        window.petAPI?.roamStep
        && !dragging
        && sm.features?.freeRoamBottom
        && sm.lifePhase === 'FREE_IDLE'
        && sm.freeAction === 'STROLL'
        && !sm.dockSide
      ) {
        roamAccum += sm.strollDir * 32 * Math.min(dt, 0.05);
        if (Math.abs(roamAccum) >= 1.5) {
          const step = Math.round(roamAccum);
          roamAccum -= step;
          window.petAPI.roamStep(step);
        }
      } else {
        roamAccum = 0;
      }
    } catch (err) {
      console.error('[TapMate] render loop error:', err);
    }
  }
  requestAnimationFrame(frame);
}

async function runPreviewCapture(engine, canvas) {
  const stepFrames = (count, dt = 0.016, startNow = 1000) => {
    let now = startNow;
    for (let i = 0; i < count; i++) {
      now += dt * 1000;
      engine.update(dt, now);
    }
    engine.render();
    return now;
  };

  // 1. 鲸鱼娘待机态（右侧键盘收回，左侧正面握 180° 翻转鼠标）
  engine.characterId = 'whale';
  let now = stepFrames(30, 0.016, 1000);
  await window.petAPI.savePreviewFrame('preview-whale-idle', canvas.toDataURL('image/png'));

  // 2. 鲸鱼娘四阶段伸懒腰（推进到 stretch_3 舒展峰值）
  engine.triggerIdleAction('STRETCH', now + 20);
  now = stepFrames(110, 0.016, now + 20);
  await window.petAPI.savePreviewFrame('preview-whale-stretch', canvas.toDataURL('image/png'));
  engine.handleInput({ t: 'mm', x: 0.5, y: 0.5 }, now + 16);
  now = stepFrames(10, 0.016, now + 16);

  // 3. 鲸鱼娘打字+握鼠态（方案 B+C 跨桌沿无缝连接 + AO 投影）
  engine.handleInput({ t: 'mm', x: 0.62, y: 0.58 }, now + 16);
  engine.handleInput({ t: 'md', b: 'l' }, now + 16);
  engine.handleInput({ t: 'kd', k: 0x41 }, now + 16); // A -> left
  now = stepFrames(14, 0.016, now + 16);
  await window.petAPI.savePreviewFrame('preview-whale-typing', canvas.toDataURL('image/png'));
  engine.handleInput({ t: 'ku', k: 0x41 }, now);
  engine.handleInput({ t: 'mu', b: 'l' }, now);

  // 4. 拖拽拎起动画
  engine.setDragMotion(true, 180, now + 20);
  now = stepFrames(18, 0.016, now + 20);
  await window.petAPI.savePreviewFrame('preview-whale-lifted', canvas.toDataURL('image/png'));
  engine.setDragMotion(false, 0, now + 16);
  now = stepFrames(12, 0.016, now + 16);

  // 5. 点击摸摸头动画
  engine.triggerPat(now + 16);
  now = stepFrames(16, 0.016, now + 16);
  await window.petAPI.savePreviewFrame('preview-whale-pat', canvas.toDataURL('image/png'));
  engine.handleInput({ t: 'mm', x: 0.5, y: 0.5 }, now + 16);
  now = stepFrames(10, 0.016, now + 16);

  // 6. 原画级右侧桌面边缘挂壁探头动画
  engine.setDockSide('right', now + 20);
  now = stepFrames(10, 0.016, now + 20);
  engine.triggerWallPeek();
  now = stepFrames(36, 0.016, now + 16);
  await window.petAPI.savePreviewFrame('preview-whale-wall-peek', canvas.toDataURL('image/png'));
  engine.setDockSide(null, now + 16);
  now = stepFrames(10, 0.016, now + 16);

  // 7. 投喂小鱼干零食
  engine.triggerFeed(now + 16);
  now = stepFrames(28, 0.016, now + 16);
  await window.petAPI.savePreviewFrame('preview-whale-feed', canvas.toDataURL('image/png'));
  engine.handleInput({ t: 'mm', x: 0.5, y: 0.5 }, now + 16);
  now = stepFrames(8, 0.016, now + 16);

  // 8. 喝水护眼木牌提醒
  engine.bubbleMessage = null;
  engine.bubbleTimer = 0;
  engine.triggerReminder(now + 16);
  now = stepFrames(20, 0.016, now + 16);
  await window.petAPI.savePreviewFrame('preview-whale-remind', canvas.toDataURL('image/png'));
  engine.dismissReminder(now + 16);
  now = stepFrames(8, 0.016, now + 16);

  // 9. 搭档串门探头
  engine.triggerVisitor(now + 16);
  now = stepFrames(42, 0.016, now + 16);
  await window.petAPI.savePreviewFrame('preview-whale-visitor', canvas.toDataURL('image/png'));
  engine.handleInput({ t: 'mm', x: 0.5, y: 0.5 }, now + 16);
  now = stepFrames(8, 0.016, now + 16);

  // 10. HYPER 狂暴打字态
  for (let k = 0; k < 14; k++) {
    engine.handleInput({ t: 'kd', k: 0x41 + (k % 5) }, now + k * 45);
  }
  now = stepFrames(10, 0.016, now + 650);
  await window.petAPI.savePreviewFrame('preview-whale-hyper', canvas.toDataURL('image/png'));
  engine.handleInput({ t: 'ku', k: 0x41 }, now + 200);
  now = stepFrames(16, 0.016, now + 220);

  // 11. 鲸鱼娘 -> 星光娘换班空中击掌瞬间 (t ≈ 0.86s)
  engine.startHandover('starlight');
  now = stepFrames(54, 0.016, now + 300);
  await window.petAPI.savePreviewFrame('preview-handover-clap', canvas.toDataURL('image/png'));

  // 12. 完成换班后，星光娘四阶段伸懒腰（舒展峰值）
  now = stepFrames(80, 0.016, now);
  engine.triggerIdleAction('STRETCH', now);
  now = stepFrames(110, 0.016, now);
  await window.petAPI.savePreviewFrame('preview-starlight-stretch', canvas.toDataURL('image/png'));

  window.petAPI.finishPreviewCapture();
}

bootstrap().catch((err) => {
  console.error('[Renderer Init Error]', err);
});
