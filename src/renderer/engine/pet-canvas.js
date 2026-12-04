import { CHARACTERS, getCharacter } from '../config/characters.js';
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
    this.wallPeek = new Spring(0, { stiffness: 220, damping: 22 });

    this.time = 0;
    this.idleParticleTimer = 0;
    this.handoverTrailTimer = 0;
    this.dragParticleTimer = 0;
    this.bubbleMessage = null;
    this.bubbleTimer = 0;
    this.prevMode = 'ACTIVE';
  }

  async loadAssets() {
    const loadImg = (src) => new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error(`加载图片失败: ${src}`));
      img.src = src;
    });

    const tasks = [];
    for (const [charId, cfg] of Object.entries(CHARACTERS)) {
      this.images[charId] = {};
      for (const [key, path] of Object.entries(cfg.assets)) {
        tasks.push(
          loadImg(path).then((img) => {
            this.images[charId][key] = img;
          })
        );
      }
    }

    await Promise.all(tasks);
    this.loaded = true;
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
          color: char.theme.mouseAccent,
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
    const nextId = targetId && targetId in CHARACTERS
      ? targetId
      : (this.characterId === 'whale' ? 'starlight' : 'whale');

    if (this.handover.start(this.characterId, nextId)) {
      if (this.stateMachine.mode === 'PAT' || this.stateMachine.mode === 'DRAGGED') {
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

  update(dtSec, nowMs) {
    const dt = Math.min(dtSec, 0.05);
    this.time += dt;
    this.stateMachine.update(dt, nowMs);

    const char = getCharacter(this.characterId);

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

    // 2. 拎起 / 摸摸头 / 挂壁探头弹簧更新
    this.dragSwing.step(dt);
    this.patBounce.setTarget(0);
    this.patBounce.step(dt);
    this.wallPeek.setTarget(this.stateMachine.mode === 'WALL_PEEK' ? 1 : 0);
    this.wallPeek.step(dt);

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

    // 1. 角色渲染（正常态或换班双人态；stretch.png 已直接由泡芙袖口自然高举双臂，无需额外叠加代码手臂）

    if (hoState) {
      const clipSeat = hoState.phase !== 'exchange';
      if (hoState.outgoing) {
        this._drawCharacterInstance(ctx, hoState.outgoing, clipSeat);
      }
      if (hoState.incoming) {
        this._drawCharacterInstance(ctx, hoState.incoming, clipSeat);
      }
    } else {
      const breathSpeed = mode === 'IDLE_CALM' || mode === 'DOZE' ? 1.8 : 2.8;
      const breathAmp = mode === 'STRETCH' ? 2.6 : 2.0;
      const breathY = Math.sin(this.time * breathSpeed) * breathAmp;
      const dozeNod = mode === 'DOZE' ? Math.max(0, Math.sin(this.time * 1.2)) * 5 : 0;
      const patSquash = mode === 'PAT' ? (0.045 + clamp(this.patBounce.value * 0.012, -0.02, 0.06)) : 0;
      const stretchScaleY = 1 + stretchProgress * 0.045 - patSquash;
      const stretchScaleX = 1 - stretchProgress * 0.03 + patSquash * 0.9;

      this._drawCharacterInstance(ctx, {
        id: this.characterId,
        offsetX: 0,
        offsetY: this.typeBounce.value * 0.14 + breathY + dozeNod - stretchProgress * 6 + patSquash * 105,
        scaleX: stretchScaleX - this.typeBounce.value * 0.0012,
        scaleY: stretchScaleY + this.typeBounce.value * 0.0014,
        rotation: this.idleTilt.value + (stretchProgress > 0 ? Math.sin(this.time * 3.2) * 0.035 * stretchProgress : 0),
        alpha: 1,
        expression: this.stateMachine.getExpression(),
        waving: false
      }, true);

      if (mode === 'PAT') {
        this._drawPatOverlay(ctx, baseChar);
      }
    }

    // 2. 前景斜透视桌面 + 键盘 + 鼠标垫 + 鼠标
    const mousePos = {
      x: this.mouseX.value,
      y: this.mouseY.value,
      tilt: this.mouseTilt.value
    };

    renderDeskAndPeripherals(ctx, {
      themeA: baseChar.theme,
      themeB: nextChar ? nextChar.theme : null,
      themeBlend: hoState ? hoState.themeBlend : 0,
      activeKeyZone: this.stateMachine.activeKeyZone,
      keyStrikePulse: this.stateMachine.keyStrikePulse,
      isKeyDown: this.stateMachine.pressedKeys.size > 0,
      mousePos,
      mouseButtons: this.stateMachine.mouseButtons,
      wheelImpulse: this.stateMachine.wheelImpulse
    });

    // 3. 柔性手臂渲染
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
    } else {
      renderArms(ctx, {
        character: getCharacter(this.characterId),
        sprites: this.images[this.characterId],
        leftHandPos: { x: this.leftX.value, y: this.leftY.value },
        leftExtendedAmount: this.leftExtSpring.value,
        keyStrikePulse: this.stateMachine.keyStrikePulse,
        mousePos,
        mouseButtons: this.stateMachine.mouseButtons,
        hideWorkingArms: stretchProgress > 0.01,
        wavePhase: null,
        time: this.time
      });
    }

    // 4. 粒子特效与换班提示小气泡
    this.particles.render(ctx);
    if (this.bubbleMessage) {
      this._drawSpeechBubble(ctx, this.bubbleMessage, hoState ? getCharacter(this.handover.toId) : baseChar);
    }

    ctx.restore();
  }

  _drawLiftedState(ctx, char) {
    const sprites = this.images[char.id];
    const liftedImg = sprites?.lifted || sprites?.neutral;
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

  _drawWallDockState(ctx, char) {
    const sprites = this.images[char.id];
    if (!sprites) return;
    const isRight = this.stateMachine.dockSide !== 'left';
    const peek = clamp(this.wallPeek.value, 0, 1);
    const expr = this.stateMachine.getExpression();
    const bodyImg = sprites[expr] || sprites.neutral;
    const wallX = isRight ? LOGICAL_WIDTH : 0;
    const dir = isRight ? -1 : 1; // 向屏幕内部探出的方向
    const sway = Math.sin(this.time * 2.2) * 0.025;

    // 贴边挂壁露出深度：休息态露出头顶与扒边小手，探头态滑出张望
    const bodyShift = dir * lerp(-48, 52, peek);
    const tilt = dir * (lerp(0.22, 0.14, peek) + sway);
    const drawSize = 246;

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
    ctx.clip();

    ctx.save();
    ctx.translate(wallX + bodyShift, 226);
    ctx.rotate(tilt);
    ctx.drawImage(bodyImg, -drawSize * 0.5, -drawSize * 0.52, drawSize, drawSize);

    // 底部柔雾托底，柔和过渡立绘下摆切口
    const mistGrad = ctx.createRadialGradient(0, drawSize * 0.44, 10, 0, drawSize * 0.44, 82);
    mistGrad.addColorStop(0, 'rgba(255, 255, 255, 0.94)');
    mistGrad.addColorStop(0.6, 'rgba(240, 246, 255, 0.78)');
    mistGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = mistGrad;
    ctx.beginPath();
    ctx.ellipse(0, drawSize * 0.44, 82, 26, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 位于胸侧/肩下高度的扒边小爪手，贴合窗口边沿且绝不遮挡脸颊
    const pawX = wallX + dir * lerp(9, 12, peek);
    for (const py of [232, 272]) {
      ctx.save();
      ctx.translate(pawX, py);
      ctx.beginPath();
      ctx.ellipse(-dir * 3, 0, 6, 8.5, 0, 0, Math.PI * 2);
      ctx.fillStyle = char.theme.laceColor;
      ctx.fill();
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = char.theme.outline;
      ctx.stroke();

      ctx.beginPath();
      ctx.ellipse(dir * 3, 0, 8, 6, 0, 0, Math.PI * 2);
      ctx.fillStyle = char.theme.skin;
      ctx.fill();
      ctx.lineWidth = 1.8;
      ctx.strokeStyle = char.theme.outline;
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
  }

  _drawCharacterInstance(ctx, inst, clipToDesk = false) {
    const cfg = getCharacter(inst.id);
    const sprites = this.images[inst.id];
    if (!sprites) return;

    const bodyImg = sprites[inst.expression] || sprites.neutral;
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
