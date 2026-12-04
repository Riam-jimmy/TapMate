import { PetCanvasEngine, LOGICAL_WIDTH, LOGICAL_HEIGHT } from './engine/pet-canvas.js';

async function bootstrap() {
  const canvas = document.getElementById('pet-canvas');
  const initialSettings = window.petAPI
    ? await window.petAPI.getInitialSettings()
    : { characterId: 'whale', clickThrough: false, scale: 1.0 };

  let currentScale = initialSettings.scale || 1.0;
  let globalClickThrough = Boolean(initialSettings.clickThrough);

  const engine = new PetCanvasEngine(canvas, initialSettings.characterId || 'whale');
  await engine.loadAssets();

  if (window.petAPI && window.petAPI.isPreviewCaptureMode && window.petAPI.isPreviewCaptureMode()) {
    await runPreviewCapture(engine, canvas);
    return;
  }

  if (window.petAPI) {
    window.petAPI.onInput((evt) => {
      engine.handleInput(evt, performance.now());
    });

    window.petAPI.onCommand((cmd) => {
      if (cmd.type === 'switch-character') {
        engine.startHandover(cmd.targetId);
      } else if (cmd.type === 'idle-action') {
        engine.triggerIdleAction(cmd.action, performance.now());
      } else if (cmd.type === 'pat') {
        engine.triggerPat(performance.now());
      }
    });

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
    if (now - lastPointerMoveAt < 32) return;
    lastPointerMoveAt = now;

    const pt = toLogicalCoords(e);
    const opaque = engine.isOpaqueAt(pt.x, pt.y);
    window.petAPI.setIgnoreMouse(!opaque);
    if (opaque && engine.stateMachine.dockSide) {
      engine.triggerWallPeek();
    }
  });

  canvas.addEventListener('pointerleave', () => {
    if (!dragging && !globalClickThrough && window.petAPI) {
      window.petAPI.setIgnoreMouse(true);
    }
  });

  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || globalClickThrough) return;
    const pt = toLogicalCoords(e);
    if (!engine.isOpaqueAt(pt.x, pt.y)) return;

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
      engine.triggerPat(now);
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

  // 60fps 渲染主循环
  let lastTime = performance.now();
  function frame(now) {
    const dt = (now - lastTime) / 1000;
    lastTime = now;
    engine.update(dt, now);
    engine.render();
    requestAnimationFrame(frame);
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

  // 2. 鲸鱼娘伸懒腰（无垂臂，只高举一双可爱手臂）
  engine.triggerIdleAction('STRETCH', now + 20);
  now = stepFrames(50, 0.016, now + 20);
  await window.petAPI.savePreviewFrame('preview-whale-stretch', canvas.toDataURL('image/png'));
  engine.handleInput({ t: 'mm', x: 0.5, y: 0.5 }, now + 16);
  now = stepFrames(10, 0.016, now + 16);

  // 3. 鲸鱼娘打字+握鼠态（右侧敲左区键盘，左侧正面握 180° 翻转鼠标点左键）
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

  // 6. 右侧桌面边缘挂壁探头动画
  engine.setDockSide('right', now + 20);
  now = stepFrames(10, 0.016, now + 20);
  engine.triggerWallPeek();
  now = stepFrames(36, 0.016, now + 16);
  await window.petAPI.savePreviewFrame('preview-whale-wall-peek', canvas.toDataURL('image/png'));
  engine.setDockSide(null, now + 16);
  now = stepFrames(10, 0.016, now + 16);

  // 7. 鲸鱼娘 -> 星光娘换班空中击掌瞬间 (t ≈ 0.86s)
  engine.startHandover('starlight');
  now = stepFrames(54, 0.016, now + 300);
  await window.petAPI.savePreviewFrame('preview-handover-clap', canvas.toDataURL('image/png'));

  // 8. 完成换班后，星光娘伸懒腰（闭眼微笑 + 双臂高举伸懒腰 + 星光粒子）
  now = stepFrames(80, 0.016, now);
  engine.triggerIdleAction('STRETCH', now);
  now = stepFrames(50, 0.016, now);
  await window.petAPI.savePreviewFrame('preview-starlight-stretch', canvas.toDataURL('image/png'));

  window.petAPI.finishPreviewCapture();
}

bootstrap().catch((err) => {
  console.error('[Renderer Init Error]', err);
});
