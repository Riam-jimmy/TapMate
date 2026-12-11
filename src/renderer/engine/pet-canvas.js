import { CHARACTERS, getAllCharacters, getCharacter, getCharacterList, hasFullArmSprites, isRig2DCharacter, registerCustomCharacters } from '../config/characters.js';
import { KEY_ZONE_TARGETS } from '../config/keymap.js';
import { Spring, clamp, easeOutCubic, lerp } from './spring.js';
import { ParticleSystem } from './particles.js';
import { PetStateMachine, IDLE_ACTION_DURATIONS } from './state-machine.js';
import { HandoverDirector } from './handover.js';
import { mapMouseToPad, renderDeskAndPeripherals } from './desk-renderer.js';
import { renderArms } from './arm-renderer.js';

export const LOGICAL_WIDTH = 420;
export const LOGICAL_HEIGHT = 380;

export class PetCanvasEngine {
  constructor(canvas, initialCharacterId = 'whale') {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { willReadFrequently: true });
    this.characterId = initialCharacterId in CHARACTERS ? initialCharacterId : 'whale';
    this.images = {};
    this.loaded = false;
    this._loadedSrcMap = {}; // { [charId]: { [assetKey]: srcUrl } }

    this.stateMachine = new PetStateMachine();
    this.particles = new ParticleSystem();
    this.handover = new HandoverDirector();

    const initChar = getCharacter(this.characterId);
    const rest = initChar.anchors.leftRestHand;

    // 物理弹簧：左手敲击（高响应）、右手鼠标跟随（柔顺平滑）、身体打字微弹跳
    this.leftX = new Spring(rest.x, { stiffness: 680, damping: 30 });
    this.leftY = new Spring(rest.y, { stiffness: 680, damping: 30 });
    this.leftExtSpring = new Spring(0, { stiffness: 520, damping: 28 });

    const initMouse = mapMouseToPad(0.5, 0.5);
    this.mouseX = new Spring(initMouse.x, { stiffness: 320, damping: 26 });
    this.mouseY = new Spring(initMouse.y, { stiffness: 320, damping: 26 });
    this.mouseTilt = new Spring(0, { stiffness: 260, damping: 22 });

    this.typeBounce = new Spring(0, { stiffness: 460, damping: 22 });
    this.idleTilt = new Spring(0, { stiffness: 140, damping: 16 });
    this.dragSwing = new Spring(0, { stiffness: 180, damping: 14 });
    this.patBounce = new Spring(0, { stiffness: 420, damping: 16 });
    this.pokeBounce = new Spring(0, { stiffness: 420, damping: 14 });
    this.wallPeek = new Spring(0, { stiffness: 220, damping: 22 });
    this.lookTilt = new Spring(0, { stiffness: 110, damping: 18 });

    this.time = 0;
    this.idleParticleTimer = 0;
    this.handoverTrailTimer = 0;
    this.dragParticleTimer = 0;
    this.hyperParticleTimer = 0;
    this.feedParticleTimer = 0;
    this.bubbleMessage = null;
    this.bubbleTimer = 0;
    this.prevMode = 'ACTIVE';
    this.forceNightCap = false;
    this.visitorId = null;
  }

  async loadAssets(customCharacters = null) {
    if (Array.isArray(customCharacters)) {
      registerCustomCharacters(customCharacters);
    }
    const loadImg = (src) => new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = src;
    });

    const allChars = getAllCharacters();
    // 清理已删除角色的图像和 URL 缓存
    for (const existingId of Object.keys(this.images)) {
      if (!(existingId in allChars)) {
        delete this.images[existingId];
        delete this._loadedSrcMap[existingId];
      }
    }

    const tasks = [];
    for (const [charId, cfg] of Object.entries(allChars)) {
      this.images[charId] = this.images[charId] || {};
      this._loadedSrcMap[charId] = this._loadedSrcMap[charId] || {};
      const nextAssets = cfg.assets || {};

      // 移除已失效或被清空的旧资源键
      for (const prevKey of Object.keys(this.images[charId])) {
        if (!nextAssets[prevKey]) {
          delete this.images[charId][prevKey];
          delete this._loadedSrcMap[charId][prevKey];
        }
      }

      for (const [key, srcPath] of Object.entries(nextAssets)) {
        if (!srcPath) continue;
        // 增量缓存命中：相同 URL 且图像已就绪时直接跳过重新解码，大幅消除保存/切换卡顿
        if (this._loadedSrcMap[charId][key] === srcPath && this.images[charId][key]) {
          continue;
        }
        tasks.push(
          loadImg(srcPath).then((img) => {
            if (img) {
              this.images[charId][key] = img;
              this._loadedSrcMap[charId][key] = srcPath;
            }
          })
        );
      }
    }

    await Promise.all(tasks);
    if (!(this.characterId in getAllCharacters())) {
      this.characterId = 'whale';
    }
    this.loaded = true;
  }

  setFeatures(features) {
    this.stateMachine.setFeatures(features);
    if (features && typeof features.forceNightCap === 'boolean') {
      this.forceNightCap = features.forceNightCap;
    }
  }

  handleInput(evt, nowMs) {
    switch (evt.t) {
      case 'kd':
        this.stateMachine.onKeyDown(evt.k, nowMs);
        this.typeBounce.velocity -= 55;
        break;
      case 'ku':
        this.stateMachine.onKeyUp(evt.k, nowMs);
        break;
      case 'mm':
        this.stateMachine.onMouseMove(evt.x, evt.y, nowMs);
        break;
      case 'md': {
        this.stateMachine.onMouseDown(evt.b, nowMs);
        const char = getCharacter(this.characterId);
        const pad = mapMouseToPad(this.stateMachine.mouseX, this.stateMachine.mouseY);
        this.particles.emit({
          type: 'ring',
          x: pad.x,
          y: pad.y - 6,
          size: 4,
          color: evt.b === 'r' ? (char.theme.rightClickColor || '#F472B6') : char.theme.mouseAccent,
          life: 0.28
        });
        break;
      }
      case 'mu':
        this.stateMachine.onMouseUp(evt.b);
        break;
      case 'mw':
        this.stateMachine.onMouseWheel(evt.d, nowMs);
        break;
    }
  }

  startHandover(targetId) {
    const allChars = getAllCharacters();
    let nextId = targetId && targetId in allChars ? targetId : null;
    if (!nextId) {
      const list = getCharacterList();
      const idx = list.findIndex((c) => c.id === this.characterId);
      nextId = list[(idx + 1) % list.length]?.id || 'whale';
    }

    if (this.handover.start(this.characterId, nextId)) {
      if (this.stateMachine.mode === 'PAT' || this.stateMachine.mode === 'DRAGGED' || this.stateMachine.mode === 'POKE') {
        this.stateMachine.mode = 'ACTIVE';
      }
      const outgoingChar = getCharacter(this.characterId);
      this.bubbleMessage = outgoingChar.farewell;
      this.bubbleTimer = 0.7;
    }
  }

  triggerIdleAction(actionName, nowMs) {
    this.stateMachine.triggerIdleAction(actionName, nowMs);
  }

  setDragMotion(isDragged, vx = 0, nowMs = performance.now()) {
    const wasDragged = this.stateMachine.mode === 'DRAGGED';
    this.stateMachine.setDragged(isDragged, nowMs);
    if (isDragged) {
      this.dragSwing.setTarget(clamp(-vx * 0.00045, -0.34, 0.34));
      if (!wasDragged) {
        const char = getCharacter(this.characterId);
        this.particles.emit({
          type: 'tear',
          x: 244,
          y: 118,
          vx: 16,
          vy: -18,
          size: 6,
          color: '#93C5FD',
          life: 0.65,
          gravity: 40
        });
        this.bubbleMessage = char.id === 'whale' ? '呀！被拎起来啦~' : '呜哇…飘起来了！';
        this.bubbleTimer = 1.4;
      }
    } else if (wasDragged) {
      this.dragSwing.setTarget(0);
      if (!this.stateMachine.dockSide) {
        this.typeBounce.velocity += 90;
      }
    }
  }

  triggerPat(nowMs = performance.now()) {
    const char = getCharacter(this.characterId);
    if (this.stateMachine.dockSide) {
      if (this.stateMachine.triggerWallPeek()) {
        this.particles.burstTheme(
          this.stateMachine.dockSide === 'right' ? 350 : 70,
          175,
          'heart',
          ['#F472B6', '#FDE68A', char.theme.bowColor],
          5
        );
        this.bubbleMessage = char.id === 'whale' ? '偷偷看看你在忙啥~' : '星光也在陪你哦 ♪';
        this.bubbleTimer = 1.6;
      }
      return;
    }

    if (this.stateMachine.triggerPat(nowMs)) {
      this.patBounce.velocity += 240;
      const combo = this.stateMachine.patCombo;
      this.particles.burstTheme(
        210,
        102,
        combo % 2 === 0 ? 'heart' : 'star',
        ['#F472B6', '#FDE68A', char.theme.bowColor],
        5 + Math.min(4, combo)
      );
      const msgs = char.id === 'whale'
        ? ['好舒服呀~ ♡', '咕噜咕噜 ♪', '再摸摸头嘛~']
        : ['软乎乎的…好开心 ♪', '星光也要贴贴 ✨', '谢谢主人~ ♡'];
      this.bubbleMessage = msgs[(combo - 1) % msgs.length];
      this.bubbleTimer = 1.4;
    }
  }

  setDockSide(side, nowMs = performance.now()) {
    this.stateMachine.setDockSide(side, nowMs);
    if (side) {
      this.dragSwing.setTarget(0);
      this.wallPeek.value = 0;
      this.wallPeek.setTarget(0);
    }
  }

  triggerWallPeek() {
    if (this.stateMachine.mode === 'WALL_HANG' && this.stateMachine.triggerWallPeek()) {
      const char = getCharacter(this.characterId);
      this.bubbleMessage = char.id === 'whale' ? '探头~ 咕噜噜' : '悄悄出现 ✨';
      this.bubbleTimer = 1.5;
    }
  }

  triggerPoke(nowMs = performance.now()) {
    if (this.stateMachine.triggerPoke(nowMs)) {
      this.pokeBounce.velocity += 210;
      const char = getCharacter(this.characterId);
      this.particles.burstTheme(210, 185, char.theme.particleType, char.theme.particleColors, 5);
      this.bubbleMessage = char.id === 'whale' ? '呀！不要乱戳脸蛋啦~' : '呜…脸颊会鼓起来的！';
      this.bubbleTimer = 1.35;
    }
  }

  triggerFeed(nowMs = performance.now()) {
    if (this.stateMachine.triggerFeed(nowMs)) {
      const char = getCharacter(this.characterId);
      this.bubbleMessage = char.id === 'whale' ? '啊呜~ 小鱼干最棒了！' : '星星糖甜滋滋的 ✨';
      this.bubbleTimer = 1.6;
    }
  }

  triggerReminder(nowMs = performance.now()) {
    this.stateMachine.triggerReminder(nowMs);
  }

  dismissReminder(nowMs = performance.now()) {
    this.stateMachine.dismissReminder(nowMs);
  }

  triggerVisitor(nowMs = performance.now()) {
    if (this.stateMachine.triggerVisitor(nowMs)) {
      const list = getCharacterList().filter((c) => c.id !== this.characterId);
      this.visitorId = (list[0] && list[0].id) || (this.characterId === 'whale' ? 'starlight' : 'whale');
      const vChar = getCharacter(this.visitorId);
      this.bubbleMessage = `${vChar.name}来串门啦！`;
      this.bubbleTimer = 1.8;
    }
  }

  update(dtSec, nowMs) {
    const dt = Math.min(dtSec, 0.05);
    this.time += dt;
    this.stateMachine.update(dt, nowMs);

    const char = getCharacter(this.characterId);
    const events = this.stateMachine.consumeEvents();

    if (events.justCooledDown) {
      this.particles.emit({ type: 'sweat', x: 248, y: 120, vx: 18, vy: -18, size: 6, life: 0.7, gravity: 35 });
      this.bubbleMessage = '呼——打字好畅快！🔥';
      this.bubbleTimer = 1.4;
    }
    if (events.backspaceGrumble) {
      this.particles.emit({ type: 'sweat', x: 248, y: 122, vx: 15, vy: -16, size: 6, life: 0.65, gravity: 35 });
      this.bubbleMessage = '呜…又写错了嘛 💦';
      this.bubbleTimer = 1.25;
    }
    if (events.enterCelebrate) {
      this.typeBounce.velocity -= 65;
      this.particles.burstTheme(210, 110, 'star', char.theme.particleColors, 5);
      this.bubbleMessage = '搞定！✨';
      this.bubbleTimer = 0.9;
    }
    if (events.justStartedDizzy) {
      this.bubbleMessage = '转得头好晕呀~ 💫';
      this.bubbleTimer = 1.2;
    }
    if (events.justTriggeredVisitor) {
      const list = getCharacterList().filter((c) => c.id !== this.characterId);
      this.visitorId = (list[0] && list[0].id) || (this.characterId === 'whale' ? 'starlight' : 'whale');
      const vChar = getCharacter(this.visitorId);
      this.bubbleMessage = `${vChar.name}路过偷偷看一眼~`;
      this.bubbleTimer = 1.8;
    }

    // 1. 惊醒瞬间生成 "!" 粒子与回弹
    if (this.prevMode === 'DOZE' && this.stateMachine.mode === 'STARTLED') {
      this.typeBounce.velocity -= 110;
      this.particles.emit({
        type: 'shock',
        x: 286,
        y: 112,
        vx: 8,
        vy: -26,
        size: 22,
        life: 0.55
      });
    }
    if (this.prevMode === 'WALL_HANG' && this.stateMachine.mode === 'WALL_PEEK' && !this.bubbleMessage) {
      this.bubbleMessage = char.id === 'whale' ? '在认真工作吗~？' : '星光偷偷盯—— ✨';
      this.bubbleTimer = 1.6;
    }
    this.prevMode = this.stateMachine.mode;

    // 2. 拎起 / 摸摸头 / 戳脸 / 视线跟随 / 挂壁探头弹簧更新
    this.dragSwing.step(dt);
    this.patBounce.setTarget(0);
    this.patBounce.step(dt);
    this.pokeBounce.setTarget(0);
    this.pokeBounce.step(dt);
    this.wallPeek.setTarget(this.stateMachine.mode === 'WALL_PEEK' ? 1 : 0);
    this.wallPeek.step(dt);
    const targetLook = this.stateMachine.features.pokeAndLook ? (this.stateMachine.mouseX - 0.5) * 0.045 : 0;
    this.lookTilt.setTarget(targetLook);
    this.lookTilt.step(dt);

    // 3. 疯狂打字 & 投喂粒子
    if (this.stateMachine.isHyper && !this.stateMachine.dockSide && this.stateMachine.mode === 'ACTIVE') {
      this.hyperParticleTimer += dt;
      if (this.hyperParticleTimer >= 0.16) {
        this.hyperParticleTimer = 0;
        const sideX = 210 + (Math.random() - 0.5) * 120;
        this.particles.emit({
          type: Math.random() > 0.38 ? 'flame' : 'note',
          x: sideX,
          y: 118 + Math.random() * 42,
          vx: (Math.random() - 0.5) * 26,
          vy: -42 - Math.random() * 20,
          size: 7 + Math.random() * 3,
          color: Math.random() > 0.5 ? '#FB7185' : '#F59E0B',
          life: 0.6
        });
      }
    }

    if (this.stateMachine.mode === 'FEED') {
      this.feedParticleTimer += dt;
      if (this.feedParticleTimer >= 0.35) {
        this.feedParticleTimer = 0;
        this.particles.emit({
          type: Math.random() > 0.45 ? 'crumb' : 'heart',
          x: 210 + (Math.random() - 0.5) * 32,
          y: 230,
          vx: (Math.random() - 0.5) * 36,
          vy: -24,
          size: 5 + Math.random() * 3,
          color: Math.random() > 0.5 ? '#FDE68A' : '#F472B6',
          life: 0.65,
          gravity: 80
        });
      }
    }

    if (this.stateMachine.mode === 'DRAGGED') {
      this.dragParticleTimer += dt;
      if (this.dragParticleTimer >= 0.45) {
        this.dragParticleTimer = 0;
        this.particles.emit({
          type: 'tear',
          x: 210 + (Math.random() > 0.5 ? 36 : -36),
          y: 118,
          vx: (Math.random() - 0.5) * 30,
          vy: -12,
          size: 5,
          color: '#93C5FD',
          life: 0.55,
          gravity: 50
        });
      }
    } else {
      this.dragParticleTimer = 0;
    }

    // 1. 左手敲键盘 vs 收回目标解算
    const extended = this.stateMachine.isLeftHandExtended(nowMs);
    const zoneTarget = KEY_ZONE_TARGETS[this.stateMachine.activeKeyZone] || KEY_ZONE_TARGETS.mid;
    const restPos = char.anchors.leftRestHand;

    this.leftX.setTarget(extended ? zoneTarget.x : restPos.x);
    this.leftY.setTarget(extended ? zoneTarget.y : restPos.y);
    this.leftExtSpring.setTarget(extended ? 1 : 0);

    this.leftX.step(dt);
    this.leftY.step(dt);
    this.leftExtSpring.step(dt);

    // 2. 右手鼠标位置平滑解算
    const padTarget = mapMouseToPad(this.stateMachine.mouseX, this.stateMachine.mouseY);
    this.mouseX.setTarget(padTarget.x);
    this.mouseY.setTarget(padTarget.y);
    this.mouseTilt.setTarget(padTarget.tilt);
    this.mouseX.step(dt);
    this.mouseY.step(dt);
    this.mouseTilt.step(dt);

    // 3. 身体弹性与歪头
    this.typeBounce.step(dt);
    const targetTilt = this.stateMachine.mode === 'DAZE'
      ? Math.sin(this.time * 1.4) * 0.08 + 0.06
      : this.stateMachine.mode === 'DOZE'
        ? Math.sin(this.time * 1.1) * 0.04 + 0.05
        : 0;
    this.idleTilt.setTarget(targetTilt);
    this.idleTilt.step(dt);

    // 4. 闲置表演氛围粒子
    this._emitIdleParticles(dt, char);

    // 5. 换班动画更新
    if (this.handover.active) {
      const hoRes = this.handover.step(dt);
      const frame = hoRes.frame;

      this.handoverTrailTimer += dt;
      if (frame.phase === 'exchange' && this.handoverTrailTimer >= 0.055) {
        this.handoverTrailTimer = 0;
        if (frame.outgoing) {
          const cOut = getCharacter(frame.outgoing.id);
          this.particles.emit({
            type: cOut.theme.particleType,
            x: 210 + frame.outgoing.offsetX,
            y: 190 + frame.outgoing.offsetY,
            vx: 25 + (Math.random() - 0.5) * 30,
            vy: -20 + Math.random() * 20,
            size: 6 + Math.random() * 4,
            color: cOut.theme.particleColors[0],
            life: 0.55
          });
        }
        if (frame.incoming) {
          const cIn = getCharacter(frame.incoming.id);
          this.particles.emit({
            type: cIn.theme.particleType,
            x: 210 + frame.incoming.offsetX,
            y: 190 + frame.incoming.offsetY,
            vx: -25 + (Math.random() - 0.5) * 30,
            vy: -20 + Math.random() * 20,
            size: 6 + Math.random() * 4,
            color: cIn.theme.particleColors[1],
            life: 0.55
          });
        }
      }

      if (hoRes.justClapped) {
        this.particles.burstClap(frame.clapPoint.x, frame.clapPoint.y);
      }

      if (hoRes.justLanded) {
        const cIn = getCharacter(this.handover.toId);
        this.particles.burstTheme(210, 265, cIn.theme.particleType, cIn.theme.particleColors, 10);
        this.bubbleMessage = cIn.greeting;
        this.bubbleTimer = 1.6;
      }

      if (hoRes.completed) {
        this.characterId = this.handover.toId;
      }
    }

    if (this.bubbleTimer > 0) {
      this.bubbleTimer -= dt;
      if (this.bubbleTimer <= 0) {
        this.bubbleMessage = null;
      }
    }

    this.particles.update(dt);
  }

  _emitIdleParticles(dt, char) {
    if (this.handover.active) return;

    const mode = this.stateMachine.mode;
    if (mode !== 'YAWN' && mode !== 'STRETCH' && mode !== 'DAZE' && mode !== 'DOZE') {
      this.idleParticleTimer = 0;
      return;
    }

    this.idleParticleTimer += dt;
    if (mode === 'YAWN' && this.idleParticleTimer >= 0.65) {
      this.idleParticleTimer = 0;
      this.particles.emit({
        type: 'tear',
        x: 238,
        y: 158,
        vx: 14,
        vy: -14,
        size: 5,
        color: '#93C5FD',
        life: 0.75,
        gravity: 30
      });
      this.particles.emit({
        type: 'bubble',
        x: 218,
        y: 175,
        vx: 10,
        vy: -28,
        size: 6,
        color: char.theme.particleColors[0],
        life: 0.9
      });
    } else if (mode === 'STRETCH' && this.idleParticleTimer >= 0.35) {
      this.idleParticleTimer = 0;
      this.particles.emit({
        type: 'star',
        x: 210 + (Math.random() - 0.5) * 140,
        y: 90 + Math.random() * 70,
        vx: (Math.random() - 0.5) * 24,
        vy: -24 - Math.random() * 16,
        size: 6 + Math.random() * 4,
        color: char.theme.particleColors[Math.floor(Math.random() * char.theme.particleColors.length)],
        life: 0.7,
        vRot: 3
      });
    } else if (mode === 'DAZE' && this.idleParticleTimer >= 0.75) {
      this.idleParticleTimer = 0;
      this.particles.emit({
        type: 'bubble',
        x: 264,
        y: 108,
        vx: 10,
        vy: -26,
        size: 5 + Math.random() * 5,
        color: char.theme.particleColors[1],
        life: 1.1
      });
    } else if (mode === 'DOZE' && this.idleParticleTimer >= 0.9) {
      this.idleParticleTimer = 0;
      this.particles.emit({
        type: 'zzz',
        x: 262,
        y: 108,
        vx: 16,
        vy: -28,
        size: 13 + Math.random() * 4,
        color: char.theme.bowColor,
        life: 1.25,
        text: Math.random() > 0.4 ? 'Z' : 'z'
      });
    }
  }

  render() {
    const dpr = window.devicePixelRatio || 1;
    const targetW = Math.round(LOGICAL_WIDTH * dpr);
    const targetH = Math.round(LOGICAL_HEIGHT * dpr);
    if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
      this.canvas.width = targetW;
      this.canvas.height = targetH;
    }

    const ctx = this.ctx;
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    if (!this.loaded) {
      ctx.restore();
      return;
    }

    const hoState = this.handover.active ? this.handover.getFrameState() : null;
    const baseChar = getCharacter(hoState ? hoState.outgoing?.id || this.characterId : this.characterId);
    const nextChar = hoState ? getCharacter(this.handover.toId) : null;
    const mode = this.stateMachine.mode;
    const rig2DEngine = typeof window !== 'undefined' ? window.Rig2DEngine : null;
    const isBaseRig2D = Boolean(!hoState && isRig2DCharacter(baseChar) && rig2DEngine);

    // 拖拽拎起 & 边缘挂壁探头独占全画布演出（隐藏桌面与工作双臂）
    if (!hoState && mode === 'DRAGGED') {
      this._drawLiftedState(ctx, baseChar);
      this.particles.render(ctx);
      if (this.bubbleMessage) {
        this._drawSpeechBubble(ctx, this.bubbleMessage, baseChar);
      }
      ctx.restore();
      return;
    }

    if (!hoState && (mode === 'WALL_HANG' || mode === 'WALL_PEEK')) {
      this._drawWallDockState(ctx, baseChar);
      this.particles.render(ctx);
      if (this.bubbleMessage) {
        const bubbleX = this.stateMachine.dockSide === 'right' ? 185 : 22;
        this._drawSpeechBubble(ctx, this.bubbleMessage, baseChar, bubbleX, 72);
      }
      ctx.restore();
      return;
    }

    // 计算伸懒腰高举双臂进度 (0..1)
    let stretchProgress = 0;
    if (!hoState && mode === 'STRETCH') {
      const elapsed = this.stateMachine.modeElapsed;
      const dur = this.stateMachine.modeDuration || IDLE_ACTION_DURATIONS.STRETCH;
      if (elapsed < 0.45) {
        stretchProgress = easeOutCubic(elapsed / 0.45);
      } else if (elapsed > dur - 0.45) {
        stretchProgress = easeOutCubic(clamp((dur - elapsed) / 0.45, 0, 1));
      } else {
        stretchProgress = 1;
      }
    }

    // 1. 角色渲染（正常态优先采用无垂臂 *_armless 底图以实现方案 B+C 跨桌沿前景臂衔接）
    let bodyOffsetX = 0;
    let bodyOffsetY = 0;
    const mousePos = {
      x: this.mouseX.value,
      y: this.mouseY.value,
      tilt: this.mouseTilt.value
    };
    const activeRigPose = isBaseRig2D
      ? rig2DEngine.computeRigPose({
          mode,
          time: this.time,
          mousePos,
          keyStrikePulse: this.stateMachine.keyStrikePulse,
          isKeyDown: this.stateMachine.pressedKeys.size > 0,
          leftExtendedAmount: this.leftExtSpring.value,
          clickPulse: this.stateMachine.clickPulse,
          stretchProgress,
          isHyper: this.stateMachine.isHyper,
          expression: this.stateMachine.getExpression()
        })
      : null;

    if (hoState) {
      const clipSeat = hoState.phase !== 'exchange';
      if (hoState.outgoing) {
        this._drawCharacterInstance(ctx, hoState.outgoing, clipSeat);
      }
      if (hoState.incoming) {
        this._drawCharacterInstance(ctx, hoState.incoming, clipSeat);
      }
    } else if (isBaseRig2D) {
      bodyOffsetX = mode === 'POKE' ? (Math.sin(this.time * 20) * (this.pokeBounce.value * 0.03) * 55) : 0;
      bodyOffsetY = this.typeBounce.value * 0.14;
      rig2DEngine.renderRig2DBody(ctx, {
        character: baseChar,
        sprites: this.images[this.characterId],
        pose: activeRigPose,
        bodyOffsetX,
        bodyOffsetY,
        clipToDesk: true,
        mode,
        expression: this.stateMachine.getExpression(),
        time: this.time
      });

      if (mode === 'PAT') {
        this._drawPatOverlay(ctx, baseChar);
      } else if (mode === 'POKE') {
        this._drawPokeOverlay(ctx);
      } else if (mode === 'DIZZY') {
        this._drawDizzyOverlay(ctx, baseChar);
      }
    } else {
      const breathSpeed = mode === 'IDLE_CALM' || mode === 'DOZE' ? 1.8 : (this.stateMachine.isHyper ? 5.2 : 2.8);
      const breathAmp = mode === 'STRETCH' ? 2.6 : 2.0;
      const breathY = Math.sin(this.time * breathSpeed) * breathAmp;
      const dozeNod = mode === 'DOZE' ? Math.max(0, Math.sin(this.time * 1.2)) * 5 : 0;
      const patSquash = mode === 'PAT' ? (0.045 + clamp(this.patBounce.value * 0.012, -0.02, 0.06)) : 0;
      const pokeSway = mode === 'POKE' ? Math.sin(this.time * 18) * (this.pokeBounce.value * 0.03) : 0;
      const dizzySway = mode === 'DIZZY' ? Math.sin(this.time * 10) * 0.08 : 0;
      const stretchScaleY = 1 + stretchProgress * 0.045 - patSquash;
      const stretchScaleX = 1 - stretchProgress * 0.03 + patSquash * 0.9 + (mode === 'POKE' ? 0.045 : 0);
      const nightActive = this._isNightCapActive();
      bodyOffsetX = mode === 'POKE' ? pokeSway * 55 : 0;
      bodyOffsetY = this.typeBounce.value * 0.14 + breathY + dozeNod - stretchProgress * 6 + patSquash * 105;

      this._drawCharacterInstance(ctx, {
        id: this.characterId,
        offsetX: bodyOffsetX,
        offsetY: bodyOffsetY,
        scaleX: stretchScaleX - this.typeBounce.value * 0.0012,
        scaleY: stretchScaleY + this.typeBounce.value * 0.0014,
        rotation: this.idleTilt.value + this.lookTilt.value + dizzySway + (stretchProgress > 0 ? Math.sin(this.time * 3.2) * 0.035 * stretchProgress : 0),
        alpha: 1,
        expression: this.stateMachine.getExpression(),
        preferArmless: mode !== 'STRETCH' && mode !== 'DRAGGED',
        nightCap: nightActive,
        waving: false
      }, true);

      if (mode === 'PAT') {
        this._drawPatOverlay(ctx, baseChar);
      } else if (mode === 'POKE') {
        this._drawPokeOverlay(ctx);
      } else if (mode === 'DIZZY') {
        this._drawDizzyOverlay(ctx, baseChar);
      }
    }

    // 2. 前景斜透视桌面 + 键盘 + 鼠标垫 + （骨骼 / 兼容模式下独立鼠标）
    let hideMouse = false;
    if (!hoState) {
      hideMouse = hasFullArmSprites(baseChar, this.images[this.characterId]);
    } else if (hoState.phase === 'farewell' && hoState.outgoing) {
      const outChar = getCharacter(hoState.outgoing.id);
      hideMouse = hasFullArmSprites(outChar, this.images[outChar.id]);
    } else if (hoState.phase === 'settle' && hoState.incoming) {
      const inChar = getCharacter(hoState.incoming.id);
      hideMouse = hasFullArmSprites(inChar, this.images[inChar.id]);
    } else {
      hideMouse = hasFullArmSprites(baseChar, this.images[baseChar.id])
        || Boolean(nextChar && hasFullArmSprites(nextChar, this.images[nextChar.id]));
    }

    renderDeskAndPeripherals(ctx, {
      themeA: baseChar.theme,
      themeB: nextChar ? nextChar.theme : null,
      themeBlend: hoState ? hoState.themeBlend : 0,
      activeKeyZone: this.stateMachine.activeKeyZone,
      keyStrikePulse: this.stateMachine.keyStrikePulse,
      isKeyDown: this.stateMachine.pressedKeys.size > 0,
      mousePos,
      mouseButtons: this.stateMachine.mouseButtons,
      wheelImpulse: this.stateMachine.wheelImpulse,
      hideMouse
    });

    // 3. 方案 B+C / v2.1 前景手臂渲染（伸懒腰或投喂/举牌独占双手时不叠加）
    if (hoState) {
      if (hoState.phase === 'farewell' && hoState.outgoing) {
        renderArms(ctx, {
          character: getCharacter(hoState.outgoing.id),
          sprites: this.images[hoState.outgoing.id],
          leftHandPos: { x: this.leftX.value, y: this.leftY.value },
          leftExtendedAmount: 0,
          keyStrikePulse: 0,
          mousePos,
          mouseButtons: this.stateMachine.mouseButtons,
          hideWorkingArms: true,
          wavePhase: hoState.t / 0.45,
          time: this.time
        });
      } else if (hoState.phase === 'settle' && hoState.incoming) {
        const settleP = (hoState.t - 1.2) / 0.7;
        renderArms(ctx, {
          character: getCharacter(hoState.incoming.id),
          sprites: this.images[hoState.incoming.id],
          leftHandPos: { x: this.leftX.value, y: this.leftY.value },
          leftExtendedAmount: 0,
          keyStrikePulse: 0,
          mousePos,
          mouseButtons: this.stateMachine.mouseButtons,
          hideWorkingArms: settleP < 0.55,
          wavePhase: settleP < 0.55 ? settleP / 0.55 : null,
          time: this.time
        });
      }
    } else if (isBaseRig2D) {
      rig2DEngine.renderRig2DArms(ctx, {
        character: baseChar,
        sprites: this.images[this.characterId],
        pose: activeRigPose,
        leftHandPos: { x: this.leftX.value, y: this.leftY.value },
        leftExtendedAmount: this.leftExtSpring.value,
        keyStrikePulse: this.stateMachine.keyStrikePulse,
        mousePos,
        mouseButtons: this.stateMachine.mouseButtons,
        hideWorkingArms: stretchProgress > 0.01,
        bodyOffsetX,
        bodyOffsetY,
        clickPulse: this.stateMachine.clickPulse,
        time: this.time,
        mode
      });
    } else {
      renderArms(ctx, {
        character: getCharacter(this.characterId),
        sprites: this.images[this.characterId],
        leftHandPos: { x: this.leftX.value, y: this.leftY.value },
        leftExtendedAmount: this.leftExtSpring.value,
        keyStrikePulse: this.stateMachine.keyStrikePulse,
        mousePos,
        mouseButtons: this.stateMachine.mouseButtons,
        activeKeyZone: this.stateMachine.activeKeyZone,
        isKeyDown: this.stateMachine.pressedKeys.size > 0,
        wheelImpulse: this.stateMachine.wheelImpulse,
        hideWorkingArms: stretchProgress > 0.01,
        wavePhase: null,
        time: this.time,
        bodyOffsetX,
        bodyOffsetY,
        clickPulse: this.stateMachine.clickPulse,
        lastClickButton: this.stateMachine.lastClickButton,
        keyStrikeCount: this.stateMachine.keyStrikeCount,
        isHyper: this.stateMachine.isHyper,
        mode
      });
    }

    // 4. 创意道具叠加：投喂零食 / 喝水举牌 / 双人串门探班
    if (!hoState && mode === 'FEED') {
      this._drawSnackAndFeed(ctx, baseChar);
    } else if (!hoState && mode === 'REMIND') {
      this._drawReminderCard(ctx, baseChar);
    } else if (!hoState && mode === 'VISITOR') {
      this._drawVisitorCameo(ctx);
    }

    // 5. 粒子特效与小气泡
    this.particles.render(ctx);
    if (this.bubbleMessage) {
      this._drawSpeechBubble(ctx, this.bubbleMessage, hoState ? getCharacter(this.handover.toId) : baseChar);
    }

    ctx.restore();
  }

  _drawLiftedState(ctx, char) {
    const sprites = this.images[char.id];
    const liftedImg = sprites?.lifted || (isRig2DCharacter(char) ? (sprites?.rigSource || sprites?.rigTorso || sprites?.neutral) : sprites?.neutral);
    if (!liftedImg) return;

    const swing = this.dragSwing.value + Math.sin(this.time * 4.5) * 0.045;
    const kickScaleY = 1.02 + Math.sin(this.time * 15) * 0.015;
    const kickScaleX = 1.0 - (kickScaleY - 1.0) * 0.5;
    const drawSize = 264;

    ctx.save();
    // 以头后衣领 (210, 142) 为支点做钟摆晃动，全身上到呆毛、下到玛丽珍小鞋完整悬空呈现
    ctx.translate(210, 142);
    ctx.rotate(swing);
    ctx.scale(kickScaleX, kickScaleY);

    // 悬空投影提示与柔和拖尾光晕
    const grad = ctx.createRadialGradient(0, 62, 16, 0, 62, 108);
    grad.addColorStop(0, 'rgba(255, 255, 255, 0.55)');
    grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(0, 62, 108, 42, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.drawImage(liftedImg, -drawSize * 0.5, -88, drawSize, drawSize);
    ctx.restore();
  }

  _drawPatOverlay(ctx, char) {
    // 摸摸头时的头顶温柔粉光与漂浮爱心
    ctx.save();
    const pulse = 0.85 + Math.sin(this.time * 9) * 0.15;
    const headGrad = ctx.createRadialGradient(210, 98, 8, 210, 98, 64);
    headGrad.addColorStop(0, 'rgba(244, 114, 182, 0.28)');
    headGrad.addColorStop(1, 'rgba(244, 114, 182, 0)');
    ctx.fillStyle = headGrad;
    ctx.beginPath();
    ctx.arc(210, 98, 64 * pulse, 0, Math.PI * 2);
    ctx.fill();

    // 头顶 Q 弹爱抚波纹小爱心
    ctx.font = '700 15px "Segoe UI", sans-serif';
    ctx.fillStyle = char.theme.bowColor;
    ctx.globalAlpha = 0.88;
    ctx.textAlign = 'center';
    ctx.fillText('♡', 210 + Math.sin(this.time * 5) * 6, 82 - Math.abs(Math.sin(this.time * 6)) * 5);
    ctx.restore();
  }

  _isNightCapActive() {
    if (!this.stateMachine.features.visitorAndNightCap) return false;
    if (this.forceNightCap) return true;
    const hr = new Date().getHours();
    return hr >= 23 || hr < 5;
  }

  _drawWallDockState(ctx, char) {
    const sprites = this.images[char.id];
    if (!sprites) return;
    const isRight = this.stateMachine.dockSide !== 'left';
    const peek = clamp(this.wallPeek.value, 0, 1);
    const wallImg = sprites.wallPeek;

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
    ctx.clip();

    if (wallImg) {
      // 原画级侧身连贯扒墙（right_x=512，左墙水平镜像齐平 x=0）
      const drawSize = 254;
      const slideX = lerp(96, 0, peek); // 休息态露出一半好奇小脸与上下扶边小手，探头态滑出完整身姿
      const breathY = Math.sin(this.time * 2.4) * 1.8;

      ctx.save();
      if (isRight) {
        ctx.translate(LOGICAL_WIDTH + slideX, 190 + breathY);
        ctx.drawImage(wallImg, -drawSize, -drawSize * 0.5, drawSize, drawSize);
      } else {
        ctx.translate(-slideX, 190 + breathY);
        ctx.scale(-1, 1);
        ctx.drawImage(wallImg, -drawSize, -drawSize * 0.5, drawSize, drawSize);
      }
      ctx.restore();
    } else {
      // 自定义角色未提供 wallPeek 时的兜底探头
      const bodyImg = isRig2DCharacter(char)
        ? (sprites.rigSource || sprites.rigTorso || sprites.neutral)
        : sprites.neutral;
      if (bodyImg) {
        const wallX = isRight ? LOGICAL_WIDTH : 0;
        const dir = isRight ? -1 : 1;
        const bodyShift = dir * lerp(-48, 52, peek);
        ctx.save();
        ctx.translate(wallX + bodyShift, 226);
        ctx.rotate(dir * lerp(0.22, 0.14, peek));
        ctx.drawImage(bodyImg, -123, -128, 246, 246);
        ctx.restore();
      }
    }

    ctx.restore();
  }

  _drawPokeOverlay(ctx) {
    ctx.save();
    ctx.fillStyle = 'rgba(251, 113, 133, 0.32)';
    ctx.beginPath();
    ctx.ellipse(180, 196, 11, 7, 0, 0, Math.PI * 2);
    ctx.ellipse(240, 196, 11, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  _drawDizzyOverlay(ctx, char) {
    ctx.save();
    ctx.strokeStyle = char.theme.bowColor;
    ctx.lineWidth = 1.8;
    for (const cx of [190, 230]) {
      ctx.save();
      ctx.translate(cx, 174);
      ctx.rotate(this.time * 12);
      ctx.beginPath();
      for (let a = 0; a < Math.PI * 4.5; a += 0.35) {
        const r = a * 0.72;
        const px = Math.cos(a) * r;
        const py = Math.sin(a) * r;
        if (a === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }

  _drawSnackAndFeed(ctx, char) {
    const progress = clamp(this.stateMachine.modeElapsed / IDLE_ACTION_DURATIONS.FEED, 0, 1);
    const scale = clamp(1 - progress * 0.72, 0.28, 1);
    const bob = Math.abs(Math.sin(this.time * 10)) * 4;
    ctx.save();
    ctx.translate(210, 238 - bob);
    ctx.scale(scale, scale);

    if (char.id === 'whale') {
      // 可爱银蓝色小鱼干零食
      ctx.beginPath();
      ctx.ellipse(-2, 0, 15, 8.5, 0, 0, Math.PI * 2);
      ctx.moveTo(11, 0);
      ctx.lineTo(20, -7);
      ctx.lineTo(20, 7);
      ctx.closePath();
      ctx.fillStyle = '#93C5FD';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#1E3A8A';
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(-8, -2, 2, 0, Math.PI * 2);
      ctx.fillStyle = '#1E3A8A';
      ctx.fill();
    } else {
      // 发光金色星星糖 / 小点心
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const r = i % 2 === 0 ? 15 : 7;
        const a = (Math.PI * i) / 5 - Math.PI / 2;
        const px = Math.cos(a) * r;
        const py = Math.sin(a) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fillStyle = '#FDE68A';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = char.theme.outline;
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawReminderCard(ctx, char) {
    const bob = Math.sin(this.time * 3.5) * 2.5;
    ctx.save();
    ctx.translate(210, 268 + bob);
    // 木牌阴影与主体
    ctx.fillStyle = 'rgba(20, 28, 56, 0.22)';
    ctx.beginPath();
    ctx.roundRect(-84, -20, 168, 40, 10);
    ctx.fill();

    ctx.fillStyle = '#FFFDF5';
    ctx.strokeStyle = char.theme.bowColor;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.roundRect(-86, -22, 168, 40, 10);
    ctx.fill();
    ctx.stroke();

    ctx.font = '700 13px "Microsoft YaHei", "Segoe UI", sans-serif';
    ctx.fillStyle = char.theme.outline;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('💧 喝口水伸个懒腰吧！', -2, -1);
    ctx.restore();
  }

  _drawVisitorCameo(ctx) {
    const vId = this.visitorId || (this.characterId === 'whale' ? 'starlight' : 'whale');
    const vSprites = this.images[vId];
    if (!vSprites) return;
    const elapsed = this.stateMachine.modeElapsed;
    const dur = this.stateMachine.modeDuration || IDLE_ACTION_DURATIONS.VISITOR;
    let t = 1;
    if (elapsed < 0.55) t = easeOutCubic(elapsed / 0.55);
    else if (elapsed > dur - 0.55) t = easeOutCubic(clamp((dur - elapsed) / 0.55, 0, 1));

    const slideX = lerp(95, 2, t);
    const img = vSprites.wallPeek || vSprites.neutral;
    if (!img) return;
    const drawSize = 212;
    ctx.save();
    ctx.translate(-slideX, 178 + Math.sin(this.time * 3) * 2);
    ctx.scale(-1, 1);
    ctx.drawImage(img, -drawSize, -drawSize * 0.5, drawSize, drawSize);
    ctx.restore();
  }

  _drawNightCap(ctx, char) {
    ctx.save();
    ctx.translate(16, -226);
    ctx.rotate(0.28 + Math.sin(this.time * 2) * 0.03);
    // 睡帽三角主体
    ctx.beginPath();
    ctx.moveTo(-24, 14);
    ctx.quadraticCurveTo(-4, -22, 26, -12);
    ctx.quadraticCurveTo(14, 10, 22, 16);
    ctx.closePath();
    ctx.fillStyle = char.theme.mouseAccent;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = char.theme.outline;
    ctx.stroke();

    // 白绒边 & 尾端毛球
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.roundRect(-26, 10, 50, 10, 5);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(27, -12, 6.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  _drawCharacterInstance(ctx, inst, clipToDesk = false) {
    const cfg = getCharacter(inst.id);
    const sprites = this.images[inst.id];
    if (!sprites) return;

    const rig2DEngine = typeof window !== 'undefined' ? window.Rig2DEngine : null;
    if (isRig2DCharacter(cfg) && rig2DEngine) {
      ctx.save();
      ctx.globalAlpha = inst.alpha ?? 1;
      rig2DEngine.renderRig2DBody(ctx, {
        character: cfg,
        sprites,
        bodyOffsetX: inst.offsetX || 0,
        bodyOffsetY: inst.offsetY || 0,
        clipToDesk,
        expression: inst.expression || 'neutral',
        time: this.time
      });
      ctx.restore();
      return;
    }

    const armlessMap = {
      neutral: 'neutralArmless',
      blink: 'blinkArmless',
      yawn: 'yawnArmless',
      daze: 'dazeArmless'
    };
    const armlessKey = inst.preferArmless ? armlessMap[inst.expression] : null;
    const bodyImg = (armlessKey && sprites[armlessKey])
      || sprites[inst.expression]
      || sprites.stretch
      || sprites.neutral;
    if (!bodyImg) return;
    const accImg = sprites.accessory;
    const { bodyCenterX, bodyBottomY, bodyWidth, bodyHeight, accessory } = cfg.anchors;

    ctx.save();
    if (clipToDesk) {
      // 裁剪桌面下缘之外的躯干下摆与原画垂手，保证人物干净坐在桌后绝不穿帮
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(LOGICAL_WIDTH, 0);
      ctx.lineTo(LOGICAL_WIDTH, 314);
      ctx.quadraticCurveTo(210, 294, 0, 312);
      ctx.closePath();
      ctx.clip();
    }

    ctx.globalAlpha = inst.alpha;
    ctx.translate(bodyCenterX + inst.offsetX, bodyBottomY + inst.offsetY);
    ctx.rotate(inst.rotation);
    ctx.scale(inst.scaleX, inst.scaleY);

    // 绘制后景配件（鲸鱼娘动态尾巴 / 星光娘悬浮星环）
    if (accImg) {
      ctx.save();
      const relX = accessory.x - bodyCenterX;
      const relY = accessory.y - bodyBottomY;
      ctx.translate(relX, relY);

      if (cfg.accessoryType === 'tail') {
        const wag = Math.sin(this.time * (this.stateMachine.mode === 'ACTIVE' ? 4.4 : 2.1)) * 0.14;
        const px = (accessory.pivotX - 0.5) * accessory.width;
        const py = (accessory.pivotY - 0.5) * accessory.height;
        ctx.translate(px, py);
        ctx.rotate(wag);
        ctx.drawImage(accImg, -accessory.pivotX * accessory.width, -accessory.pivotY * accessory.height, accessory.width, accessory.height);
      } else {
        const floatY = Math.sin(this.time * 2.4) * 5;
        const tilt = Math.sin(this.time * 1.5) * 0.08;
        ctx.translate(0, floatY);
        ctx.rotate(tilt);
        ctx.drawImage(accImg, -accessory.width * 0.5, -accessory.height * 0.5, accessory.width, accessory.height);
      }
      ctx.restore();
    }

    // 绘制角色主体立绘（以身底部对齐桌面后缘）
    ctx.drawImage(bodyImg, -bodyWidth * 0.5, -bodyHeight, bodyWidth, bodyHeight);

    if (inst.nightCap) {
      this._drawNightCap(ctx, cfg);
    }

    // 空中跃起换班时，在半身底端加一朵萌系云朵光晕遮住切口
    if (!clipToDesk) {
      const grad = ctx.createRadialGradient(0, -14, 12, 0, -10, 74);
      grad.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
      grad.addColorStop(0.55, 'rgba(240, 246, 255, 0.85)');
      grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(0, -12, 74, 24, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  _drawSpeechBubble(ctx, text, char, customBx = null, customBy = null) {
    ctx.save();
    ctx.font = '600 12px "Microsoft YaHei", "Segoe UI", sans-serif';
    const paddingX = 12;
    const textW = ctx.measureText(text).width;
    const boxW = textW + paddingX * 2;
    const boxH = 26;
    const bx = customBx !== null
      ? clamp(customBx, 10, LOGICAL_WIDTH - boxW - 10)
      : Math.min(LOGICAL_WIDTH - boxW - 10, Math.max(10, 298 - boxW * 0.3));
    const by = customBy !== null ? customBy : 36;

    ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
    ctx.strokeStyle = char.theme.bowColor;
    ctx.lineWidth = 2;

    ctx.beginPath();
    ctx.roundRect(bx, by, boxW, boxH, 12);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = char.theme.outline;
    ctx.textBaseline = 'middle';
    ctx.fillText(text, bx + paddingX, by + boxH * 0.5 + 0.5);
    ctx.restore();
  }

  /**
   * 像素级 Alpha 检测：用于透明区域鼠标自动穿透
   */
  isOpaqueAt(logicalX, logicalY) {
    const dpr = window.devicePixelRatio || 1;
    const px = Math.round(logicalX * dpr);
    const py = Math.round(logicalY * dpr);
    if (px < 0 || py < 0 || px >= this.canvas.width || py >= this.canvas.height) {
      return false;
    }
    const pixel = this.ctx.getImageData(px, py, 1, 1).data;
    return pixel[3] > 12;
  }
}
