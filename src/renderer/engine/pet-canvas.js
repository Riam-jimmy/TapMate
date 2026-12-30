import { CHARACTERS, getAllCharacters, getCharacter, getCharacterList, hasFullArmSprites, isFramePetCharacter, isRig2DCharacter, isSmoothPetCharacter, isUnifiedCharacter, registerCustomCharacters } from '../config/characters.js';
import { KEY_ZONE_TARGETS, formatFloatingKeyText } from '../config/keymap.js';
import { Spring, clamp, easeOutCubic, lerp } from './spring.js';
import { ParticleSystem } from './particles.js';
import { PetStateMachine, IDLE_ACTION_DURATIONS } from './state-machine.js';
import { HandoverDirector } from './handover.js';
import { mapMouseToPad, renderDeskAndPeripherals } from './desk-renderer.js';
import { renderArms } from './arm-renderer.js';
import {
  computeUnifiedMouseOffset,
  renderUnifiedMouseArm,
  renderUnifiedTypingArm,
  renderUnifiedTypingGlow,
  resolveTypingHandSide,
  selectUnifiedLayeredKeys
} from './unified-selector.js';
import { drawCostumeAccessory, COSTUME_LABELS } from './costume-renderer.js';

export const LOGICAL_WIDTH = 420;
export const LOGICAL_HEIGHT = 380;

export class PetCanvasEngine {
  constructor(canvas, initialCharacterId = 'whale') {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { willReadFrequently: true });
    this.characterId = initialCharacterId in CHARACTERS ? initialCharacterId : 'whale';
    this.images = {};
    this.costumeSprites = {};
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

    const initUnifiedArm = computeUnifiedMouseOffset(0.5, 0.5, initChar.unifiedConfig?.mouseArmRig);
    this.unifiedArmDx = new Spring(initUnifiedArm.dx, { stiffness: 290, damping: 24 });
    this.unifiedArmDy = new Spring(initUnifiedArm.dy, { stiffness: 290, damping: 24 });

    // 阶段 A：左右独立敲键盘弹性前臂（每敲一键瞬时冲量砸下再弹性抬回，彻底告别卡手！）
    const restTypeDy = initChar.unifiedConfig?.typingArmRig?.restDy ?? -12;
    this.leftTypeDy = new Spring(restTypeDy, { stiffness: 760, damping: 28 });
    this.rightTypeDy = new Spring(restTypeDy, { stiffness: 760, damping: 28 });
    this.freeParticleTimer = 0;
    this.lastUpdateNowMs = 0;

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
      if (/^(?:tapmate-custom|https?):/i.test(src)) {
        img.crossOrigin = 'anonymous';
      }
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
          loadImg(srcPath).then(async (img) => {
            if (img) {
              // 预先异步解码至位图缓存，彻底杜绝从休息切回工作首帧纹理解压卡顿
              if (typeof img.decode === 'function') {
                try {
                  await img.decode();
                } catch {
                  // 忽略偶发 decode 拒绝，img 本身仍可正常绘制
                }
              }
              this.images[charId][key] = img;
              this._loadedSrcMap[charId][key] = srcPath;
            }
          })
        );
      }
    }

    // 预加载全套 5 款 × 3 角色 = 15 张高精原画变装贴图（Seedream 5.5 派生）
    const costumeTypes = ['nightcap', 'beret', 'crown', 'headphones', 'sunglasses'];
    const costumeThemes = ['whale', 'starlight', 'gemini'];
    for (const cType of costumeTypes) {
      for (const cTheme of costumeThemes) {
        const cKey = `${cType}_${cTheme}`;
        if (this.costumeSprites[cKey]) continue;
        const cPath = `../../assets/costumes/${cKey}.png`;
        tasks.push(
          loadImg(cPath).then(async (img) => {
            if (img) {
              if (typeof img.decode === 'function') {
                try {
                  await img.decode();
                } catch {
                  // 忽略偶发 decode 拒绝
                }
              }
              this.costumeSprites[cKey] = img;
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
      case 'kd': {
        this.stateMachine.onKeyDown(evt.k, nowMs);
        this.typeBounce.velocity -= 55;
        const tRig = getCharacter(this.characterId).unifiedConfig?.typingArmRig;
        const strikeDy = tRig?.strikeDy ?? 2.5;
        // 每键必动：连敲同一个键也瞬间注入抬升-下砸冲量，视觉节奏极度清脆！
        if (this.stateMachine.lastTypedSide === 'left') {
          this.leftTypeDy.value = Math.min(this.leftTypeDy.value, -11);
          this.leftTypeDy.velocity = 420;
          this.leftTypeDy.setTarget(strikeDy);
        } else {
          this.rightTypeDy.value = Math.min(this.rightTypeDy.value, -11);
          this.rightTypeDy.velocity = 420;
          this.rightTypeDy.setTarget(strikeDy);
        }
        this._emitFloatingKeyBadge(evt.k);
        break;
      }
      case 'ku':
        this.stateMachine.onKeyUp(evt.k, nowMs);
        break;
      case 'mm':
        this.stateMachine.onMouseMove(evt.x, evt.y, nowMs);
        break;
      case 'md': {
        this.stateMachine.onMouseDown(evt.b, nowMs);
        const char = getCharacter(this.characterId);
        let ringX;
        let ringY;
        if (isUnifiedCharacter(char) && char.unifiedConfig) {
          const uCfg = char.unifiedConfig;
          const drawScale = (uCfg.drawSize ?? 336) / 512;
          const pt = evt.b === 'r'
            ? (uCfg.mouseClickRight || { x: 109, y: 320 })
            : (uCfg.mouseClickLeft || { x: 123, y: 321 });
          ringX = pt.x + this.unifiedArmDx.value * drawScale;
          ringY = pt.y + this.unifiedArmDy.value * drawScale;
        } else {
          const pad = mapMouseToPad(this.stateMachine.mouseX, this.stateMachine.mouseY);
          ringX = pad.x;
          ringY = pad.y - 6;
        }
        this.particles.emit({
          type: 'ring',
          x: ringX,
          y: ringY,
          size: isUnifiedCharacter(char) ? 5 : 4,
          color: evt.b === 'r' ? (char.theme.rightClickColor || '#F472B6') : char.theme.mouseAccent,
          life: 0.30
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
        : (char.id === 'gemini'
          ? ['喵呼~ 星芒充电完毕 ✦', '异色瞳猫娘好开心 ♪', '再摸摸猫耳嘛~ ♡']
          : ['软乎乎的…好开心 ♪', '星光也要贴贴 ✨', '谢谢主人~ ♡']);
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
      this.bubbleMessage = char.id === 'whale'
        ? '呀！不要乱戳脸蛋啦~'
        : (char.id === 'gemini' ? '喵呜！不许戳本猫娘啦 ✦' : '呜…脸颊会鼓起来的！');
      this.bubbleTimer = 1.35;
    }
  }

  triggerFeed(nowMs = performance.now()) {
    if (this.stateMachine.triggerFeed(nowMs)) {
      const char = getCharacter(this.characterId);
      this.bubbleMessage = char.id === 'whale'
        ? '啊呜~ 小鱼干最棒了！'
        : (char.id === 'gemini' ? '喵~ 多模态星芒糖超美味 ✦' : '星星糖甜滋滋的 ✨');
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

  triggerFreeAction(actionName, nowMs = performance.now()) {
    if (this.stateMachine.triggerFreeAction(actionName, nowMs)) {
      const char = getCharacter(this.characterId);
      const msgs = {
        LOOK_AROUND: '左右看看，主人在忙啥呀？',
        STRETCH: '伸个大大懒腰~ 呼！',
        STROLL: '哒哒哒~ 散个小步♪',
        PLAY_BUBBLE: '咕噜咕噜吹泡泡~ ♫',
        SIP_TEA: '吸溜~ 珍珠奶茶真好喝！',
        DRESS_UP: '变装魔法时间 ✨'
      };
      this.bubbleMessage = msgs[actionName] || `${char.name}自由活动啦~`;
      this.bubbleTimer = 1.8;
      if (actionName === 'DRESS_UP') {
        const themeColors = Array.isArray(char.theme?.particleColors) && char.theme.particleColors.length
          ? [...char.theme.particleColors, '#FFFFFF']
          : ['#FDE68A', '#F472B6', '#7DD3FC', '#FFFFFF'];
        this.patBounce.velocity -= 52;
        this.particles.burstTheme(210, 148, 'star', themeColors, 12);
      }
    }
  }

  setCostume(costumeId) {
    this.stateMachine.setFeatures({ costumeMode: costumeId });
    const char = getCharacter(this.characterId);
    const themeColors = Array.isArray(char.theme?.particleColors) && char.theme.particleColors.length
      ? [...char.theme.particleColors, '#FFFFFF']
      : ['#FDE68A', '#7DD3FC', '#FFFFFF'];
    if (costumeId !== 'auto') {
      const next = this.stateMachine.applyCostume(costumeId);
      const label = COSTUME_LABELS[next] || '原版女仆';
      this.bubbleMessage = next === 'none' ? '换回原版女仆装啦~' : `戴上「${label}」✨`;
      this.bubbleTimer = 1.6;
      // 换装轻快 Q 弹反馈 + 角色专属主题星芒爆发
      this.patBounce.velocity -= 48;
      this.particles.burstTheme(210, 132, 'star', themeColors, 12);
    } else {
      this.bubbleMessage = '已开启自动随机变装 ✨';
      this.bubbleTimer = 1.4;
      this.particles.burstTheme(210, 132, 'star', themeColors, 8);
    }
  }

  _emitFloatingKeyBadge(vkCode) {
    const mode = this.stateMachine.mode;
    if (mode === 'DRAGGED' || mode === 'WALL_HANG' || mode === 'WALL_PEEK') return;
    const badgeMode = this.stateMachine.features?.floatingKeyBadge || 'key';
    const label = formatFloatingKeyText(vkCode, badgeMode, this.stateMachine.keyStrikeCount);
    if (!label) return;

    const char = getCharacter(this.characterId);
    const side = resolveTypingHandSide(this.stateMachine.activeKeyZone, this.stateMachine.keyStrikeCount);
    let baseX;
    let baseY;
    if (isUnifiedCharacter(char) && char.unifiedConfig) {
      const cfg = char.unifiedConfig;
      baseX = side === 'left' ? (cfg.keyBadgeLeftX ?? 168) : (cfg.keyBadgeRightX ?? 248);
      baseY = cfg.keyBadgeY ?? 274;
    } else {
      const zoneTarget = KEY_ZONE_TARGETS[this.stateMachine.activeKeyZone] || KEY_ZONE_TARGETS.mid;
      baseX = zoneTarget.x;
      baseY = zoneTarget.y - 26;
    }

    const jitterX = (Math.random() - 0.5) * 26;
    this.particles.emit({
      type: 'keybadge',
      x: clamp(baseX + jitterX, 34, LOGICAL_WIDTH - 34),
      y: baseY,
      vx: (Math.random() - 0.5) * 14,
      vy: -56 - Math.random() * 14,
      size: 11.5,
      color: 'rgba(255, 255, 255, 0.96)',
      borderColor: char.theme?.mouseAccent || char.theme?.bowColor || '#38BDF8',
      textColor: char.theme?.outline || '#1E293B',
      life: 0.72,
      gravity: 16,
      text: label
    });
  }

  update(dtSec, nowMs) {
    const dt = Math.min(dtSec, 0.05);
    this.time += dt;
    this.lastUpdateNowMs = nowMs;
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
    if (events.justEnteredFreeIdle) {
      this.particles.burstTheme(210, 290, 'bubble', char.theme.particleColors, 6);
    }
    if (events.justReturnedToWork) {
      this.particles.burstTheme(210, 295, 'star', ['#7DD3FC', '#FDE68A', '#FFFFFF'], 4);
    }
    if (events.justChangedCostume) {
      const cLabel = COSTUME_LABELS[this.stateMachine.activeCostume];
      if (this.stateMachine.activeCostume && this.stateMachine.activeCostume !== 'none' && cLabel) {
        this.particles.burstTheme(210, 132, 'star', ['#FDE68A', '#F472B6', '#7DD3FC', '#FFFFFF'], 12);
        this.bubbleMessage = `魔法变装：${cLabel} ✨`;
        this.bubbleTimer = 1.8;
      }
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

    // 2. 右手鼠标位置平滑解算（含无大桌 unified 角色 60fps 固定肘轴跟鼠弹簧）
    const padTarget = mapMouseToPad(this.stateMachine.mouseX, this.stateMachine.mouseY);
    this.mouseX.setTarget(padTarget.x);
    this.mouseY.setTarget(padTarget.y);
    this.mouseTilt.setTarget(padTarget.tilt);
    this.mouseX.step(dt);
    this.mouseY.step(dt);
    this.mouseTilt.step(dt);

    const uTarget = computeUnifiedMouseOffset(
      this.stateMachine.mouseX,
      this.stateMachine.mouseY,
      char.unifiedConfig?.mouseArmRig
    );
    this.unifiedArmDx.setTarget(uTarget.dx);
    this.unifiedArmDy.setTarget(uTarget.dy);
    this.unifiedArmDx.step(dt);
    this.unifiedArmDy.step(dt);

    // 2.5 独立双敲键盘臂 60fps 弹性回弹（砸下后快速回到悬停预备位，零卡手！）
    const tRig = char.unifiedConfig?.typingArmRig;
    const restTypeDy = tRig?.restDy ?? -12;
    const strikeTypeDy = tRig?.strikeDy ?? 2.5;
    this.leftTypeDy.setTarget(this.stateMachine.leftStrikePulse > 0.42 ? strikeTypeDy : restTypeDy);
    this.rightTypeDy.setTarget(this.stateMachine.rightStrikePulse > 0.42 ? strikeTypeDy : restTypeDy);
    this.leftTypeDy.step(dt);
    this.rightTypeDy.step(dt);

    // 自由全身态氛围粒子（吹彩虹泡泡 / 音符 / 奶茶爱心）
    if (this.stateMachine.lifePhase === 'FREE_IDLE' && !this.stateMachine.dockSide && this.stateMachine.mode !== 'DRAGGED') {
      this.freeParticleTimer += dt;
      const act = this.stateMachine.freeAction;
      if (act === 'PLAY_BUBBLE' && this.freeParticleTimer >= 0.34) {
        this.freeParticleTimer = 0;
        const sx = 210 + this.stateMachine.strollOffsetX;
        if (Math.random() > 0.4) {
          this.particles.emit({
            type: 'bubble',
            x: sx + (Math.random() - 0.5) * 44,
            y: 175 + (Math.random() - 0.5) * 20,
            vx: (Math.random() - 0.5) * 24,
            vy: -34 - Math.random() * 18,
            size: 6 + Math.random() * 5,
            color: char.theme.particleColors[Math.floor(Math.random() * char.theme.particleColors.length)],
            life: 1.05
          });
        } else {
          this.particles.emit({
            type: 'note',
            x: sx + (Math.random() > 0.5 ? 46 : -46),
            y: 128,
            vx: (Math.random() - 0.5) * 20,
            vy: -36,
            size: 10,
            color: char.theme.bowColor,
            text: Math.random() > 0.5 ? '♪' : '♫',
            life: 0.9
          });
        }
      } else if (act === 'SIP_TEA' && this.freeParticleTimer >= 0.55) {
        this.freeParticleTimer = 0;
        this.particles.emit({
          type: 'heart',
          x: 210 + this.stateMachine.strollOffsetX + (Math.random() - 0.5) * 32,
          y: 112,
          vx: (Math.random() - 0.5) * 16,
          vy: -28,
          size: 7,
          color: Math.random() > 0.5 ? '#F472B6' : '#7DD3FC',
          life: 0.85
        });
      }
    } else {
      this.freeParticleTimer = 0;
    }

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
          const outColors = Array.isArray(cOut.theme?.particleColors) && cOut.theme.particleColors.length
            ? cOut.theme.particleColors
            : ['#7DD3FC', '#38BDF8'];
          this.particles.emit({
            type: cOut.theme?.particleType || 'bubble',
            x: 210 + frame.outgoing.offsetX,
            y: 190 + frame.outgoing.offsetY,
            vx: 25 + (Math.random() - 0.5) * 30,
            vy: -20 + Math.random() * 20,
            size: 6 + Math.random() * 4,
            color: outColors[0] || '#7DD3FC',
            life: 0.55
          });
        }
        if (frame.incoming) {
          const cIn = getCharacter(frame.incoming.id);
          const inColors = Array.isArray(cIn.theme?.particleColors) && cIn.theme.particleColors.length
            ? cIn.theme.particleColors
            : ['#7DD3FC', '#38BDF8'];
          this.particles.emit({
            type: cIn.theme?.particleType || 'bubble',
            x: 210 + frame.incoming.offsetX,
            y: 190 + frame.incoming.offsetY,
            vx: -25 + (Math.random() - 0.5) * 30,
            vy: -20 + Math.random() * 20,
            size: 6 + Math.random() * 4,
            color: inColors[1] || inColors[0] || '#38BDF8',
            life: 0.55
          });
        }
      }

      if (hoRes.justClapped) {
        this.particles.burstClap(frame.clapPoint.x, frame.clapPoint.y);
      }

      if (hoRes.justLanded) {
        const cIn = getCharacter(this.handover.toId);
        const burstColors = Array.isArray(cIn.theme?.particleColors) && cIn.theme.particleColors.length
          ? cIn.theme.particleColors
          : ['#7DD3FC', '#38BDF8'];
        this.particles.burstTheme(210, 265, cIn.theme?.particleType || 'bubble', burstColors, 10);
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
    const frameAnimator = typeof window !== 'undefined' ? window.FrameAnimator : null;
    const sleeveRenderer = typeof window !== 'undefined' ? window.SleeveArmRenderer : null;
    const isBaseRig2D = Boolean(!hoState && isRig2DCharacter(baseChar) && rig2DEngine);
    const isBaseFrames = Boolean(!hoState && isFramePetCharacter(baseChar) && frameAnimator);
    const isBaseSmooth = Boolean(!hoState && isSmoothPetCharacter(baseChar) && sleeveRenderer);
    const isBaseUnified = Boolean(!hoState && isUnifiedCharacter(baseChar));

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
    } else if (isBaseUnified) {
      if (mode === 'STRETCH') {
        const stretchScaleY = 1 + stretchProgress * 0.045;
        const stretchScaleX = 1 - stretchProgress * 0.03;
        const breathY = Math.sin(this.time * 2.8) * 2.2;
        this._drawCharacterInstance(ctx, {
          id: this.characterId,
          offsetX: 0,
          offsetY: breathY - stretchProgress * 6,
          scaleX: stretchScaleX,
          scaleY: stretchScaleY,
          rotation: Math.sin(this.time * 3.2) * 0.032 * stretchProgress,
          alpha: 1,
          expression: this.stateMachine.getExpression(),
          preferArmless: false,
          nightCap: this._isNightCapActive(),
          waving: false,
          forceLegacyStretch: true
        }, false);
      } else {
        this._drawUnifiedPet(ctx, baseChar, mode);
      }

      if (mode === 'PAT') {
        this._drawPatOverlay(ctx, baseChar);
      } else if (mode === 'POKE') {
        this._drawPokeOverlay(ctx);
      } else if (mode === 'DIZZY') {
        this._drawDizzyOverlay(ctx, baseChar);
      }
    } else if (isBaseFrames) {
      const hasBuiltInDesk = baseChar.frameData?.showDesk === false;
      const breathSpeed = mode === 'IDLE_CALM' || mode === 'DOZE' ? 1.8 : (this.stateMachine.isHyper ? 5.2 : 2.8);
      const breathAmp = mode === 'STRETCH' ? 2.4 : 1.8;
      const breathY = hasBuiltInDesk ? 0 : Math.sin(this.time * breathSpeed) * breathAmp;
      const patSquash = mode === 'PAT' ? (0.045 + clamp(this.patBounce.value * 0.012, -0.02, 0.06)) : 0;
      const pokeSway = mode === 'POKE' ? Math.sin(this.time * 18) * (this.pokeBounce.value * 0.03) : 0;
      const dizzySway = mode === 'DIZZY' ? Math.sin(this.time * 10) * 0.08 : 0;
      bodyOffsetX = mode === 'POKE' ? pokeSway * 48 : 0;
      bodyOffsetY = hasBuiltInDesk
        ? (patSquash * 45)
        : (this.typeBounce.value * 0.14 + breathY - stretchProgress * 5 + patSquash * 60);

      const isTypingActive = Boolean(
        this.stateMachine.pressedKeys.size > 0
        || this.leftExtSpring.value > 0.18
        || this.stateMachine.keyStrikePulse > 0.08
      );

      frameAnimator.renderFramePet(ctx, {
        character: baseChar,
        sprites: this.images[this.characterId],
        mode,
        expression: this.stateMachine.getExpression(),
        isKeyDown: isTypingActive,
        keyStrikeCount: this.stateMachine.keyStrikeCount,
        isMouseClicking: Boolean(this.stateMachine.mouseButtons.l || this.stateMachine.mouseButtons.r || this.stateMachine.clickPulse > 0.1),
        keyStrikePulse: this.stateMachine.keyStrikePulse,
        clickPulse: this.stateMachine.clickPulse,
        isHyper: this.stateMachine.isHyper,
        time: this.time,
        bodyOffsetX,
        bodyOffsetY,
        rotation: hasBuiltInDesk ? dizzySway : (this.idleTilt.value + this.lookTilt.value + dizzySway),
        scaleX: hasBuiltInDesk ? (1 + patSquash * 0.7) : ((1 + patSquash * 0.85) - this.typeBounce.value * 0.001),
        scaleY: hasBuiltInDesk ? (1 - patSquash * 0.8) : ((1 - patSquash + stretchProgress * 0.04) + this.typeBounce.value * 0.0012),
        clipToDesk: baseChar.frameData?.showDesk !== false
      });

      if (mode === 'PAT') {
        this._drawPatOverlay(ctx, baseChar);
      } else if (mode === 'POKE') {
        this._drawPokeOverlay(ctx);
      } else if (mode === 'DIZZY') {
        this._drawDizzyOverlay(ctx, baseChar);
      }
    } else if (isBaseSmooth) {
      const breathSpeed = mode === 'IDLE_CALM' || mode === 'DOZE' ? 1.8 : (this.stateMachine.isHyper ? 5.2 : 2.8);
      const breathAmp = mode === 'STRETCH' ? 2.6 : 2.0;
      const breathY = Math.sin(this.time * breathSpeed) * breathAmp;
      const dozeNod = mode === 'DOZE' ? Math.max(0, Math.sin(this.time * 1.2)) * 5 : 0;
      const patSquash = mode === 'PAT' ? (0.045 + clamp(this.patBounce.value * 0.012, -0.02, 0.06)) : 0;
      const pokeSway = mode === 'POKE' ? Math.sin(this.time * 18) * (this.pokeBounce.value * 0.03) : 0;
      const dizzySway = mode === 'DIZZY' ? Math.sin(this.time * 10) * 0.08 : 0;
      const stretchScaleY = 1 + stretchProgress * 0.045 - patSquash;
      const stretchScaleX = 1 - stretchProgress * 0.03 + patSquash * 0.9 + (mode === 'POKE' ? 0.045 : 0);
      bodyOffsetX = mode === 'POKE' ? pokeSway * 55 : 0;
      bodyOffsetY = this.typeBounce.value * 0.14 + breathY + dozeNod - stretchProgress * 6 + patSquash * 105;

      sleeveRenderer.renderSmoothBody(ctx, {
        character: baseChar,
        sprites: this.images[this.characterId],
        expression: this.stateMachine.getExpression(),
        mode,
        time: this.time,
        bodyOffsetX,
        bodyOffsetY,
        scaleX: stretchScaleX - this.typeBounce.value * 0.0012,
        scaleY: stretchScaleY + this.typeBounce.value * 0.0014,
        rotation: this.idleTilt.value + this.lookTilt.value + dizzySway,
        clipToDesk: true
      });

      if (mode === 'PAT') {
        this._drawPatOverlay(ctx, baseChar);
      } else if (mode === 'POKE') {
        this._drawPokeOverlay(ctx);
      } else if (mode === 'DIZZY') {
        this._drawDizzyOverlay(ctx, baseChar);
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

    // 2. 前景斜透视桌面 + 键盘 + 鼠标垫（无大桌 unified 角色与无桌 frames 角色跳过旧弧形桌）
    let hideDesk = false;
    let deskAlpha = 1;
    if (!hoState) {
      hideDesk = isBaseUnified || (isBaseFrames && baseChar.frameData?.showDesk === false);
    } else {
      const outUnified = isUnifiedCharacter(baseChar);
      const inUnified = Boolean(nextChar && isUnifiedCharacter(nextChar));
      if (outUnified && inUnified) {
        hideDesk = true;
      } else if (outUnified && !inUnified) {
        deskAlpha = clamp(hoState.themeBlend, 0, 1);
        hideDesk = deskAlpha <= 0.02;
      } else if (!outUnified && inUnified) {
        deskAlpha = clamp(1 - hoState.themeBlend, 0, 1);
        hideDesk = deskAlpha <= 0.02;
      }
    }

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

    if (!hideDesk) {
      ctx.save();
      if (deskAlpha < 0.999) ctx.globalAlpha = deskAlpha;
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
      ctx.restore();
    }

    // 3. 方案 B+C / v2.1 前景手臂渲染（无大桌 unified / 一体帧动画 / 伸懒腰时不叠加断臂层）
    if (hoState) {
      if (hoState.phase === 'farewell' && hoState.outgoing) {
        const outChar = getCharacter(hoState.outgoing.id);
        if (isSmoothPetCharacter(outChar) && sleeveRenderer) {
          sleeveRenderer.renderSmoothArms(ctx, {
            character: outChar,
            hideWorkingArms: true,
            wavePhase: hoState.t / 0.45
          });
        } else if (!isUnifiedCharacter(outChar) && !isFramePetCharacter(outChar) && !isRig2DCharacter(outChar)) {
          renderArms(ctx, {
            character: outChar,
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
        }
      } else if (hoState.phase === 'settle' && hoState.incoming) {
        const inChar = getCharacter(hoState.incoming.id);
        const settleP = (hoState.t - 1.2) / 0.7;
        if (isSmoothPetCharacter(inChar) && sleeveRenderer) {
          sleeveRenderer.renderSmoothArms(ctx, {
            character: inChar,
            leftHandPos: { x: this.leftX.value, y: this.leftY.value },
            leftExtendedAmount: 0,
            keyStrikePulse: 0,
            mousePos,
            mouseButtons: this.stateMachine.mouseButtons,
            hideWorkingArms: settleP < 0.55,
            wavePhase: settleP < 0.55 ? settleP / 0.55 : null
          });
        } else if (!isUnifiedCharacter(inChar) && !isFramePetCharacter(inChar) && !isRig2DCharacter(inChar)) {
          renderArms(ctx, {
            character: inChar,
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
      }
    } else if (isBaseUnified || isBaseFrames) {
      // 无大桌同源连体整图与 2D 帧动画角色手臂已一体绘制，绝不叠加断臂层
    } else if (isBaseSmooth) {
      sleeveRenderer.renderSmoothArms(ctx, {
        character: baseChar,
        leftHandPos: { x: this.leftX.value, y: this.leftY.value },
        leftExtendedAmount: this.leftExtSpring.value,
        keyStrikePulse: this.stateMachine.keyStrikePulse,
        mousePos,
        mouseButtons: this.stateMachine.mouseButtons,
        clickPulse: this.stateMachine.clickPulse,
        bodyOffsetX,
        bodyOffsetY,
        hideWorkingArms: stretchProgress > 0.01 || mode === 'FEED' || mode === 'REMIND'
      });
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
    const liftedImg = sprites?.lifted
      || (isFramePetCharacter(char) ? (sprites?.frameLifted || sprites?.frameIdle || sprites?.idle_0 || sprites?.seq0 || sprites?.neutral) : null)
      || (isRig2DCharacter(char) ? (sprites?.rigSource || sprites?.rigTorso || sprites?.neutral) : null)
      || sprites?.neutral
      || sprites?.neutralArmless;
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
      const bodyImg = isFramePetCharacter(char)
        ? (sprites.frameIdle || sprites.idle_0 || sprites.seq0 || sprites.neutral)
        : isRig2DCharacter(char)
          ? (sprites.rigSource || sprites.rigTorso || sprites.neutral)
          : (sprites.neutral || sprites.neutralArmless);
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

  _getCostumeSprite(costumeId, charId) {
    if (!costumeId || costumeId === 'none') return null;
    return this.costumeSprites[`${costumeId}_${charId}`] || this.costumeSprites[`${costumeId}_whale`] || null;
  }

  _getNightCapSprite(charId) {
    return this._getCostumeSprite('nightcap', charId);
  }

  _drawNightCap(ctx, char) {
    const sprite = this._getNightCapSprite(char.id);
    if (sprite) {
      ctx.save();
      ctx.translate(8, -222 + Math.sin(this.time * 2.1) * 1.2);
      ctx.rotate(-0.04 + Math.sin(this.time * 2.0) * 0.024);
      ctx.drawImage(sprite, -56, -56, 112, 112);
      ctx.restore();
      return;
    }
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

  _drawUnifiedPet(ctx, char, mode) {
    const sprites = this.images[char.id];
    if (!sprites) return;
    const cfg = char.unifiedConfig || {};
    const blend = clamp(this.stateMachine.freeBlend || 0, 0, 1);

    // 自由整体人待机态（若角色具备 fullStand 全身素材且 blend 显著 > 0）
    const hasFullBody = Boolean(sprites.fullStand);
    if (hasFullBody && blend > 0.02) {
      if (blend < 0.98) {
        // 丝滑交叉淡入过渡（240ms 收起 / 180ms 弹出）：
        // 1) 使用 smoothstep 曲线杜绝突兀急切；
        // 2) 过渡期工作层跳过 96 次三角形 clip 网格变形，消除透明窗口 GPU 合成抖动；
        // 3) 仅在主显层绘制 1 次变装配件，杜绝半透明双倍重影眼镜/皇冠！
        const smooth = blend * blend * (3 - 2 * blend);
        const strollLerp = (this.stateMachine.strollOffsetX || 0) * smooth;
        const workScale = 0.94 + (1 - smooth) * 0.06;
        const freeScale = 0.94 + smooth * 0.06;
        const drawCostumeOnWork = smooth < 0.5;

        ctx.save();
        ctx.globalAlpha = 1 - smooth;
        this._drawUnifiedWorkLayer(ctx, char, sprites, cfg, mode, workScale, {
          fastTransition: true,
          drawCostume: drawCostumeOnWork,
          extraOffsetX: strollLerp * 0.35
        });
        ctx.restore();

        ctx.save();
        ctx.globalAlpha = smooth;
        this._drawUnifiedFreeBody(ctx, char, sprites, cfg, mode, freeScale, {
          drawCostume: !drawCostumeOnWork
        });
        ctx.restore();
      } else {
        this._drawUnifiedFreeBody(ctx, char, sprites, cfg, mode, 1);
      }
      return;
    }

    this._drawUnifiedWorkLayer(ctx, char, sprites, cfg, mode, 1);
  }

  _drawUnifiedWorkLayer(ctx, char, sprites, cfg, mode, extraScale = 1, opts = null) {
    const fastTransition = Boolean(opts?.fastTransition);
    const shouldDrawCostume = opts?.drawCostume !== false;
    const extraOffsetX = opts?.extraOffsetX || 0;
    const centerX = (cfg.centerX ?? 210) + extraOffsetX;
    const bottomY = cfg.bottomY ?? 364;
    const drawSize = cfg.drawSize ?? 336;
    const maxTilt = cfg.mouseTiltMaxRad ?? 0.032;

    const recentTypingMs = this.lastUpdateNowMs - (this.stateMachine.lastTypingActivityAt || -Infinity);
    const isTypingActive = Boolean(
      this.stateMachine.pressedKeys.size > 0
      || this.stateMachine.leftStrikePulse > 0.06
      || this.stateMachine.rightStrikePulse > 0.06
      || this.stateMachine.keyStrikePulse > 0.06
      || (recentTypingMs >= 0 && recentTypingMs < 240)
    );

    const { layerMode, bodyKey, armKey } = selectUnifiedLayeredKeys({
      mode,
      expression: this.stateMachine.getExpression(),
      isTypingActive,
      activeKeyZone: this.stateMachine.activeKeyZone,
      keyStrikeCount: this.stateMachine.keyStrikeCount,
      mouseButtons: this.stateMachine.mouseButtons,
      clickPulse: this.stateMachine.clickPulse,
      lastClickButton: this.stateMachine.lastClickButton,
      sprites
    });

    // 过渡期间使用 1 次干净整图绘制（无 96 次 clip 裁剪开销），落稳后立刻无缝接回 60fps 局部跟鼠与弹性双臂
    let fastImg = null;
    if (fastTransition) {
      if (layerMode === 'dualTyping') {
        fastImg = this.stateMachine.lastTypedSide === 'left'
          ? (sprites.unifiedTypeLeft || sprites.unifiedIdle)
          : (sprites.unifiedTypeRight || sprites.unifiedIdle);
      } else {
        fastImg = sprites.unifiedIdle || sprites[bodyKey] || sprites.neutral;
      }
    }
    const img = fastImg || sprites[bodyKey] || sprites.unifiedIdle || sprites.neutral;
    if (!img) return;
    const armImg = (!fastTransition && armKey) ? sprites[armKey] : null;

    // 底部锚定微弹性：打字/点击 60-80ms Q弹压扁回弹、摸摸头轻压、戳脸轻晃、鼠标柔和微倾
    const strikeEnergy = this.stateMachine.isHyper ? 1.25 : 1.0;
    const tapSquash = clamp(this.stateMachine.keyStrikePulse * 0.028 * strikeEnergy, 0, 0.042);
    const clickSquash = clamp(this.stateMachine.clickPulse * 0.020, 0, 0.028);
    const patSquash = mode === 'PAT' ? (0.04 + clamp(this.patBounce.value * 0.01, -0.015, 0.05)) : 0;
    const totalSquash = tapSquash + clickSquash + patSquash;

    const scaleX = (1 + totalSquash * 0.65 + (mode === 'POKE' ? 0.032 : 0)) * extraScale;
    const scaleY = (1 - totalSquash * 0.78) * extraScale;

    const mouseTilt = this.stateMachine.features.pokeAndLook
      ? clamp((this.stateMachine.mouseX - 0.5) * 2 * maxTilt, -maxTilt, maxTilt)
      : 0;
    const wheelTilt = clamp(this.stateMachine.wheelImpulse * 0.012, -0.016, 0.016);
    const pokeSway = mode === 'POKE' ? Math.sin(this.time * 18) * (this.pokeBounce.value * 0.022) : 0;
    const dizzySway = mode === 'DIZZY' ? Math.sin(this.time * 10) * 0.065 : 0;
    const dozeSway = mode === 'DOZE' ? Math.sin(this.time * 1.1) * 0.022 : 0;
    const rotation = mouseTilt + wheelTilt + pokeSway + dizzySway + dozeSway + this.idleTilt.value * 0.35;
    const offsetX = mode === 'POKE' ? pokeSway * 38 : 0;

    ctx.save();
    ctx.translate(centerX + offsetX, bottomY);
    ctx.rotate(rotation);
    ctx.scale(scaleX, scaleY);
    ctx.drawImage(img, -drawSize * 0.5, -drawSize, drawSize, drawSize);

    if (!fastTransition && layerMode === 'dualTyping' && sprites.unifiedTypeArmLeft && sprites.unifiedTypeArmRight) {
      // 实时动态键面发光涟漪
      const glowRgb = char.id === 'gemini'
        ? '138, 107, 255'
        : (char.id === 'starlight' ? '192, 132, 252' : '56, 189, 248');
      renderUnifiedTypingGlow(ctx, 'left', this.stateMachine.leftStrikePulse, cfg.typingArmRig, drawSize, glowRgb);
      renderUnifiedTypingGlow(ctx, 'right', this.stateMachine.rightStrikePulse, cfg.typingArmRig, drawSize, glowRgb);
      // 独立固定肘轴弹性双前臂（每键必动，彻底告别卡手！）
      renderUnifiedTypingArm(ctx, sprites.unifiedTypeArmLeft, this.leftTypeDy.value, cfg.typingArmRig, drawSize);
      renderUnifiedTypingArm(ctx, sprites.unifiedTypeArmRight, this.rightTypeDy.value, cfg.typingArmRig, drawSize);
    } else if (armImg) {
      const clickDrop = (this.stateMachine.mouseButtons.l || this.stateMachine.mouseButtons.r || this.stateMachine.clickPulse > 0.2) ? 1.8 : 0;
      const wheelShiftY = clamp(this.stateMachine.wheelImpulse * 2.4, -3.5, 3.5);
      renderUnifiedMouseArm(
        ctx,
        armImg,
        this.unifiedArmDx.value,
        this.unifiedArmDy.value + clickDrop + wheelShiftY,
        cfg.mouseArmRig,
        drawSize
      );
    }

    // 工作态同步佩戴魔法变装配件（切回工作态不掉落！墨镜使用独立眼部精确锚点）
    const activeCostume = shouldDrawCostume ? this._resolveEffectiveCostume() : 'none';
    if (activeCostume !== 'none') {
      const hAnchor = cfg.workHeadAnchor || { x: -2, y: -214, scale: 0.86 };
      const eAnchor = cfg.workEyeAnchor || { x: -2.6, y: -180.5, scale: 0.90 };
      const cSprite = this._getCostumeSprite(activeCostume, char.id);
      const cPlacement = cfg.costumePlacements?.[activeCostume]?.work
        || (activeCostume === 'nightcap' ? cfg.nightCapPlacement?.work : null)
        || null;
      drawCostumeAccessory(ctx, activeCostume, {
        anchorX: hAnchor.x,
        anchorY: hAnchor.y,
        scale: hAnchor.scale,
        eyeAnchor: eAnchor,
        time: this.time,
        theme: char.theme,
        sway: rotation * 6,
        costumeSprite: cSprite,
        costumePlacement: cPlacement
      });
    }
    ctx.restore();
  }

  _drawUnifiedFreeBody(ctx, char, sprites, cfg, mode, extraScale = 1, opts = null) {
    const shouldDrawCostume = opts?.drawCostume !== false;
    const act = this.stateMachine.freeAction || 'STAND';
    const actT = this.stateMachine.freeActionElapsed || 0;
    const centerX = (cfg.centerX ?? 210) + (this.stateMachine.strollOffsetX || 0);
    const bottomY = 362;
    const drawSize = 312;

    // 脚底柔和接地投影（优先完整全身 fullStretch 时照常保留接地投影；仅老旧半身 stretch 图隐藏）
    const isStretchHalf = act === 'STRETCH' && !sprites.fullStretch && Boolean(sprites.stretch);
    const hopHeight = act === 'STROLL'
      ? Math.abs(Math.sin(actT * 8.4)) * 9
      : (act === 'PLAY_BUBBLE' ? Math.abs(Math.sin(actT * 4.2)) * 5 : (act === 'DRESS_UP' ? Math.sin(clamp(actT / 1.4, 0, 1) * Math.PI) * 14 : 0));

    if (!isStretchHalf) {
      ctx.save();
      ctx.translate(centerX, bottomY - 12);
      const shadowScale = clamp(1 - hopHeight * 0.025, 0.72, 1);
      ctx.fillStyle = 'rgba(22, 34, 68, 0.16)';
      ctx.beginPath();
      ctx.ellipse(0, 0, 50 * shadowScale, 8 * shadowScale, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 选择当前全身表演帧
    let img = sprites.fullStand || sprites.unifiedIdle || sprites.neutral;
    let breathY = Math.sin(this.time * 2.5) * 1.8;
    let tilt = Math.sin(this.time * 1.6) * 0.015;
    let scaleX = extraScale;
    let scaleY = extraScale;

    if (mode === 'PAT') {
      img = sprites.fullBlink || img;
      scaleX *= 1.03; scaleY *= 0.97;
    } else if (mode === 'POKE' || mode === 'DIZZY') {
      img = sprites.fullDaze || img;
      tilt = Math.sin(this.time * 16) * 0.04;
    } else if (act === 'SIP_TEA' && sprites.fullSipTea) {
      img = sprites.fullSipTea;
      breathY = Math.sin(this.time * 3.4) * 2.0;
      tilt = Math.sin(actT * 2.6) * 0.035;
    } else if (act === 'STRETCH' && (sprites.fullStretch || sprites.stretch)) {
      if (sprites.fullStretch) {
        img = sprites.fullStretch;
        const p = clamp(actT / 3.8, 0, 1);
        const swell = Math.sin(p * Math.PI);
        scaleY *= 1 + swell * 0.045;
        scaleX *= 1 - swell * 0.025;
        tilt = Math.sin(actT * 2.8) * 0.032;
      } else {
        if (actT < 0.55 && sprites.stretch1) img = sprites.stretch1;
        else if (actT < 1.55) img = sprites.stretch;
        else if (actT < 3.15 && sprites.stretch3) img = sprites.stretch3;
        else img = sprites.stretch1 || sprites.stretch;
        scaleY *= 1.03;
        scaleX *= 0.98;
        tilt = Math.sin(actT * 2.8) * 0.03;
      }
    } else if (act === 'LOOK_AROUND') {
      img = this.stateMachine.isBlinking ? (sprites.fullBlink || img) : img;
      tilt = Math.sin(actT * 2.2) * 0.095;
    } else if (act === 'STROLL') {
      img = this.stateMachine.isBlinking ? (sprites.fullBlink || img) : img;
      const stepWave = Math.sin(actT * 8.4);
      tilt = stepWave * 0.065;
      scaleX *= this.stateMachine.strollDir < 0 ? -1 : 1;
      // 轻快踮脚弹性
      const bounce = Math.abs(stepWave);
      scaleX *= 1 + (1 - bounce) * 0.035;
      scaleY *= 1 - (1 - bounce) * 0.04;
    } else if (act === 'PLAY_BUBBLE') {
      img = (Math.sin(actT * 3.2) > 0.25 && sprites.fullBlink) ? sprites.fullBlink : img;
      tilt = Math.sin(actT * 3.8) * 0.055;
    } else if (act === 'DRESS_UP') {
      img = sprites.fullBlink || img;
      // 魔法变装原地小转圈 Q 弹挤压
      const spinP = clamp(actT / 1.1, 0, 1);
      const flipCos = Math.cos(spinP * Math.PI * 2);
      scaleX *= Math.sign(flipCos || 1) * Math.max(0.18, Math.abs(flipCos));
      scaleY *= 1 + Math.sin(spinP * Math.PI) * 0.06;
    } else if (this.stateMachine.isBlinking && sprites.fullBlink) {
      img = sprites.fullBlink;
    }

    ctx.save();
    ctx.translate(centerX, (isStretchHalf ? 378 : bottomY) - hopHeight + breathY);
    ctx.rotate(tilt);
    ctx.scale(scaleX, scaleY);
    ctx.drawImage(img, -drawSize * 0.5, -drawSize, drawSize, drawSize);

    // 自由全身态同步佩戴魔法变装配件（跟随歪头、踱步、转圈！墨镜精准对齐眼部锚点）
    const activeCostume = shouldDrawCostume ? this._resolveEffectiveCostume() : 'none';
    if (activeCostume !== 'none') {
      const fh = cfg.fullHeadAnchor || { x: -1, y: -222, scale: 0.78 };
      const fe = isStretchHalf
        ? (cfg.stretchEyeAnchor || { x: 0, y: -165.8, scale: 0.86 })
        : (cfg.fullEyeAnchor || { x: 0, y: -191.3, scale: 0.82 });
      const cSprite = this._getCostumeSprite(activeCostume, char.id);
      const poseKey = (act === 'STRETCH' && sprites.fullStretch) ? 'stretch' : 'full';
      const cPlacement = cfg.costumePlacements?.[activeCostume]?.[poseKey]
        || cfg.costumePlacements?.[activeCostume]?.full
        || (activeCostume === 'nightcap' ? (cfg.nightCapPlacement?.[poseKey] || cfg.nightCapPlacement?.full) : null)
        || null;
      drawCostumeAccessory(ctx, activeCostume, {
        anchorX: fh.x,
        anchorY: isStretchHalf ? -196 : fh.y,
        scale: fh.scale,
        eyeAnchor: fe,
        time: this.time,
        theme: char.theme,
        sway: tilt * 5,
        costumeSprite: cSprite,
        costumePlacement: cPlacement
      });
    }
    ctx.restore();
  }

  _resolveEffectiveCostume() {
    const active = this.stateMachine.activeCostume || 'none';
    if (active !== 'none') return active;
    if (this._isNightCapActive()) return 'nightcap';
    return 'none';
  }

  _drawCharacterInstance(ctx, inst, clipToDesk = false) {
    const cfg = getCharacter(inst.id);
    const sprites = this.images[inst.id];
    if (!sprites) return;

    if (isUnifiedCharacter(cfg) && !inst.forceLegacyStretch) {
      const uCfg = cfg.unifiedConfig || {};
      const drawSize = uCfg.drawSize ?? 336;
      const centerX = uCfg.centerX ?? 210;
      const bottomY = uCfg.bottomY ?? 364;
      const img = sprites.unifiedIdle || sprites.neutral;
      if (!img) return;
      ctx.save();
      ctx.globalAlpha = inst.alpha ?? 1;
      ctx.translate(centerX + (inst.offsetX || 0), bottomY + (inst.offsetY || 0));
      ctx.rotate(inst.rotation ?? 0);
      ctx.scale(inst.scaleX ?? 1, inst.scaleY ?? 1);
      ctx.drawImage(img, -drawSize * 0.5, -drawSize, drawSize, drawSize);
      if (inst.nightCap) {
        ctx.save();
        ctx.translate(0, -54);
        this._drawNightCap(ctx, cfg);
        ctx.restore();
      }
      ctx.restore();
      return;
    }

    const frameAnimator = typeof window !== 'undefined' ? window.FrameAnimator : null;
    if (isFramePetCharacter(cfg) && frameAnimator) {
      ctx.save();
      ctx.globalAlpha = inst.alpha ?? 1;
      frameAnimator.renderFramePet(ctx, {
        character: cfg,
        sprites,
        expression: inst.expression || 'neutral',
        time: this.time,
        bodyOffsetX: inst.offsetX || 0,
        bodyOffsetY: inst.offsetY || 0,
        scaleX: inst.scaleX ?? 1,
        scaleY: inst.scaleY ?? 1,
        rotation: inst.rotation ?? 0,
        clipToDesk
      });
      ctx.restore();
      return;
    }

    const sleeveRenderer = typeof window !== 'undefined' ? window.SleeveArmRenderer : null;
    if (isSmoothPetCharacter(cfg) && sleeveRenderer) {
      ctx.save();
      ctx.globalAlpha = inst.alpha ?? 1;
      sleeveRenderer.renderSmoothBody(ctx, {
        character: cfg,
        sprites,
        expression: inst.expression || 'neutral',
        time: this.time,
        bodyOffsetX: inst.offsetX || 0,
        bodyOffsetY: inst.offsetY || 0,
        scaleX: inst.scaleX ?? 1,
        scaleY: inst.scaleY ?? 1,
        rotation: inst.rotation ?? 0,
        clipToDesk
      });
      ctx.restore();
      return;
    }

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
   * 像素级 Alpha 检测（3x3 邻域最大 Alpha + 安全兜底，防止描边间隙误穿透与画布锁死）
   */
  isOpaqueAt(logicalX, logicalY) {
    const dpr = window.devicePixelRatio || 1;
    const px = Math.round(logicalX * dpr);
    const py = Math.round(logicalY * dpr);
    if (px < 0 || py < 0 || px >= this.canvas.width || py >= this.canvas.height) {
      return false;
    }
    try {
      const sx = Math.max(0, px - 1);
      const sy = Math.max(0, py - 1);
      const ex = Math.min(this.canvas.width - 1, px + 1);
      const ey = Math.min(this.canvas.height - 1, py + 1);
      const sw = ex - sx + 1;
      const sh = ey - sy + 1;
      const data = this.ctx.getImageData(sx, sy, sw, sh).data;
      for (let i = 3; i < data.length; i += 4) {
        if (data[i] > 12) return true;
      }
      return false;
    } catch {
      // 安全兜底：绝不因意外读取错误将宠物永久锁定在鼠标穿透状态
      return true;
    }
  }
}
