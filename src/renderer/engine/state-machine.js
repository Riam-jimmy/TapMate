import { mapVkToZone } from '../config/keymap.js';
import { COSTUME_IDS, RANDOM_COSTUME_POOL } from './costume-renderer.js';

export const IDLE_ACTION_DURATIONS = {
  YAWN: 3.2,
  STRETCH: 3.8,
  DAZE: 4.5,
  STARTLED: 0.25,
  PAT: 1.65,
  WALL_PEEK: 3.4,
  POKE: 1.35,
  FEED: 3.2,
  REMIND: 8.0,
  VISITOR: 4.5,
  DIZZY: 1.2
};

export const FREE_ACTIONS = ['LOOK_AROUND', 'STRETCH', 'STROLL', 'PLAY_BUBBLE', 'SIP_TEA', 'DRESS_UP'];

export const FREE_ACTION_DURATIONS = {
  STAND: 3.0,
  LOOK_AROUND: 4.2,
  STRETCH: 3.8,
  STROLL: 5.2,
  PLAY_BUBBLE: 4.6,
  SIP_TEA: 4.8,
  DRESS_UP: 2.2
};

export const FLOATING_KEY_BADGE_MODES = ['key', 'symbol', 'off'];
export const FREE_IDLE_DELAY_OPTIONS = [0, 3, 5, 10];
export const COSTUME_MODES = ['auto', ...COSTUME_IDS];

export function normalizeFloatingKeyBadgeMode(val) {
  return FLOATING_KEY_BADGE_MODES.includes(val) ? val : 'key';
}

export function normalizeFreeIdleDelaySec(val) {
  const n = Number(val);
  if (!Number.isFinite(n)) return 5;
  if (n <= 0) return 0;
  if (n <= 3) return 3;
  if (n <= 7) return 5;
  return 10;
}

export function normalizeCostumeMode(val) {
  return COSTUME_MODES.includes(val) ? val : 'auto';
}

export const DEFAULT_FEATURES = {
  hyperTyping: true,
  keyEasterEggs: true,
  pokeAndLook: true,
  feeding: true,
  breakReminder: true,
  visitorAndNightCap: true,
  floatingKeyBadge: 'key',
  freeIdleDelaySec: 5,
  freeRoamBottom: false,
  costumeMode: 'auto'
};

/**
 * TapMate 行为与创意互动状态机
 */
export class PetStateMachine {
  constructor({
    random = () => Math.random(),
    leftHandRetractDelayMs = 150,
    calmThresholdMs = 3000,
    actionThresholdMs = 10000,
    dozeThresholdMs = 45000,
    features = {},
    initialHour = new Date().getHours()
  } = {}) {
    this.random = random;
    this.leftHandRetractDelayMs = leftHandRetractDelayMs;
    this.calmThresholdMs = calmThresholdMs;
    this.actionThresholdMs = actionThresholdMs;
    this.dozeThresholdMs = dozeThresholdMs;
    this.features = {
      ...DEFAULT_FEATURES,
      ...features,
      floatingKeyBadge: normalizeFloatingKeyBadgeMode(features?.floatingKeyBadge),
      freeIdleDelaySec: normalizeFreeIdleDelaySec(features?.freeIdleDelaySec ?? DEFAULT_FEATURES.freeIdleDelaySec),
      freeRoamBottom: Boolean(features?.freeRoamBottom),
      costumeMode: normalizeCostumeMode(features?.costumeMode ?? DEFAULT_FEATURES.costumeMode)
    };

    this.mode = 'ACTIVE';
    this.modeElapsed = 0;
    this.modeDuration = 0;
    this.lastAction = null;
    this.nextActionDelayMs = actionThresholdMs;

    this.lastInputTime = 0;
    this.pressedKeys = new Set();
    this.keyDownAt = new Map();
    this.lastKeyDownTime = -Infinity;
    this.lastKeyUpTime = -Infinity;
    this.activeKeyZone = 'mid';
    this.keyStrikePulse = 0;
    this.keyStrikeCount = 0;

    // 阶段 A：独立双敲键盘前臂弹拍追踪（零卡手，同键连打每次必有起落！）
    this.leftStrikePulse = 0;
    this.rightStrikePulse = 0;
    this.lastTypedSide = 'right';
    this.lastTypingActivityAt = -Infinity;

    // 阶段 B/C：双形态活体桌宠（WORK 带键鼠 ↔ FREE_IDLE 完整全身自由态 & 魔法变装）
    this.lifePhase = 'WORK';
    this.freeBlend = 0; // 0 = 工作态，1 = 自由全身态
    this.freeAction = 'STAND';
    this.freeActionElapsed = 0;
    this.freeActionDuration = FREE_ACTION_DURATIONS.STAND;
    this.lastFreeAction = null;
    this.activeCostume = this.features.costumeMode !== 'auto' ? this.features.costumeMode : 'none';
    this.costumeChangedAt = -Infinity;
    this.strollOffsetX = 0;
    this.strollDir = 1;
    this.mouseMoveAccum = 0;
    this.dressUpSwapped = false;

    this.mouseX = 0.5;
    this.mouseY = 0.5;
    this.mouseButtons = { l: false, r: false, m: false };
    this.wheelImpulse = 0;
    this.lastClickButton = null;
    this.clickPulse = 0;

    this.isBlinking = false;
    this.blinkTimer = 0;
    this.nextBlinkAt = 3.2;
    this.doubleBlinkQueued = false;

    this.dockSide = null;
    this.patCombo = 0;
    this.nextPeekDelay = 7.5;

    // 5 组创意互动追踪器
    this.keyTimestamps = [];
    this.isHyper = false;
    this.hyperCooldownTimer = 0;
    this.backspaceStreak = 0;
    this.wheelTimestamps = [];
    this.activeAccumMs = 0;
    this.lastReminderHour = initialHour;
    this.visitorTriggeredInIdle = false;

    this._pendingEvents = {
      justCooledDown: false,
      backspaceGrumble: false,
      enterCelebrate: false,
      justStartedDizzy: false,
      justTriggeredVisitor: false,
      justEnteredFreeIdle: false,
      justReturnedToWork: false,
      justChangedCostume: false
    };
  }

  setFeatures(nextFeatures = {}) {
    const prevCostumeMode = this.features.costumeMode;
    this.features = {
      ...this.features,
      ...nextFeatures,
      floatingKeyBadge: normalizeFloatingKeyBadgeMode(
        nextFeatures.floatingKeyBadge !== undefined
          ? nextFeatures.floatingKeyBadge
          : this.features.floatingKeyBadge
      ),
      freeIdleDelaySec: normalizeFreeIdleDelaySec(
        nextFeatures.freeIdleDelaySec !== undefined
          ? nextFeatures.freeIdleDelaySec
          : this.features.freeIdleDelaySec
      ),
      freeRoamBottom: nextFeatures.freeRoamBottom !== undefined
        ? Boolean(nextFeatures.freeRoamBottom)
        : this.features.freeRoamBottom,
      costumeMode: normalizeCostumeMode(
        nextFeatures.costumeMode !== undefined
          ? nextFeatures.costumeMode
          : this.features.costumeMode
      )
    };
    if (!this.features.hyperTyping) {
      this.isHyper = false;
    }
    if (this.features.freeIdleDelaySec === 0 && this.lifePhase === 'FREE_IDLE') {
      this.lifePhase = 'WORK';
    }
    if (this.features.costumeMode !== prevCostumeMode && this.features.costumeMode !== 'auto') {
      this.activeCostume = this.features.costumeMode;
      this._pendingEvents.justChangedCostume = true;
    }
  }

  consumeEvents() {
    const out = { ...this._pendingEvents };
    this._pendingEvents.justCooledDown = false;
    this._pendingEvents.backspaceGrumble = false;
    this._pendingEvents.enterCelebrate = false;
    this._pendingEvents.justStartedDizzy = false;
    this._pendingEvents.justTriggeredVisitor = false;
    this._pendingEvents.justEnteredFreeIdle = false;
    this._pendingEvents.justReturnedToWork = false;
    this._pendingEvents.justChangedCostume = false;
    return out;
  }

  onKeyDown(vkCode, nowMs) {
    const zone = mapVkToZone(vkCode);
    this.pressedKeys.add(vkCode);
    this.keyDownAt.set(vkCode, nowMs);
    this.activeKeyZone = zone;
    this.lastKeyDownTime = nowMs;
    this.lastTypingActivityAt = nowMs;
    this.keyStrikePulse = 1.0;
    this.keyStrikeCount += 1;

    // 独立双敲键盘臂：左区->左臂砸下；右区->右臂砸下；中区/空格->严格左右交替！
    let strikeSide;
    if (zone === 'left') {
      strikeSide = 'left';
    } else if (zone === 'right') {
      strikeSide = 'right';
    } else {
      strikeSide = this.lastTypedSide === 'left' ? 'right' : 'left';
    }
    this.lastTypedSide = strikeSide;
    if (strikeSide === 'left') {
      this.leftStrikePulse = 1.0;
    } else {
      this.rightStrikePulse = 1.0;
    }

    this._registerInput(nowMs);

    if (this.features.keyEasterEggs) {
      if (vkCode === 0x08) {
        this.backspaceStreak += 1;
        if (this.backspaceStreak >= 4) {
          this._pendingEvents.backspaceGrumble = true;
          this.backspaceStreak = 0;
        }
      } else {
        this.backspaceStreak = 0;
      }

      if (vkCode === 0x0d) {
        this._pendingEvents.enterCelebrate = true;
      }
    }

    if (this.features.hyperTyping) {
      this.keyTimestamps.push(nowMs);
      const cutoff = nowMs - 2000;
      while (this.keyTimestamps.length > 0 && this.keyTimestamps[0] < cutoff) {
        this.keyTimestamps.shift();
      }
      if (this.keyTimestamps.length >= 12) {
        this.isHyper = true;
        this.hyperCooldownTimer = 1.25;
      } else if (this.isHyper) {
        this.hyperCooldownTimer = 1.25;
      }
    }
  }

  onKeyUp(vkCode, nowMs) {
    this.pressedKeys.delete(vkCode);
    this.keyDownAt.delete(vkCode);
    if (this.pressedKeys.size === 0) {
      this.lastKeyUpTime = nowMs;
    }
  }

  onMouseMove(nx, ny, nowMs) {
    const dx = nx - this.mouseX;
    const dy = ny - this.mouseY;
    this.mouseX = Math.max(0, Math.min(1, nx));
    this.mouseY = Math.max(0, Math.min(1, ny));
    const step = Math.hypot(dx, dy);
    // 防微抖：自由态下累计有效位移 > 0.015 才切回工作态
    if (this.lifePhase === 'FREE_IDLE') {
      this.mouseMoveAccum += step;
      if (this.mouseMoveAccum > 0.015) {
        this.mouseMoveAccum = 0;
        this._registerInput(nowMs);
      }
    } else if (step > 0.008) {
      this._registerInput(nowMs);
    }
  }

  onMouseDown(button, nowMs) {
    if (button in this.mouseButtons) {
      this.mouseButtons[button] = true;
    }
    this.lastClickButton = button;
    this.clickPulse = 1.0;
    this._registerInput(nowMs);
  }

  onMouseUp(button) {
    if (button in this.mouseButtons) {
      this.mouseButtons[button] = false;
    }
  }

  onMouseWheel(delta, nowMs) {
    this.wheelImpulse = delta >= 0 ? 1 : -1;
    this._registerInput(nowMs);

    if (this.features.keyEasterEggs && !this.dockSide && this.mode !== 'DRAGGED') {
      this.wheelTimestamps.push(nowMs);
      const cutoff = nowMs - 1200;
      while (this.wheelTimestamps.length > 0 && this.wheelTimestamps[0] < cutoff) {
        this.wheelTimestamps.shift();
      }
      if (this.wheelTimestamps.length >= 6) {
        this.wheelTimestamps.length = 0;
        this.mode = 'DIZZY';
        this.modeElapsed = 0;
        this.modeDuration = IDLE_ACTION_DURATIONS.DIZZY;
        this._pendingEvents.justStartedDizzy = true;
      }
    }
  }

  _registerInput(nowMs) {
    this.lastInputTime = nowMs;
    this.mouseMoveAccum = 0;
    this.nextActionDelayMs = this.actionThresholdMs;
    this.visitorTriggeredInIdle = false;

    if (this.mode === 'DRAGGED' || this.mode === 'WALL_HANG' || this.mode === 'WALL_PEEK') {
      return;
    }

    if (this.lifePhase === 'FREE_IDLE') {
      this.lifePhase = 'WORK';
      this.strollOffsetX = 0;
      this._pendingEvents.justReturnedToWork = true;
    }

    if (this.mode === 'DOZE') {
      this.mode = 'STARTLED';
      this.modeElapsed = 0;
      this.modeDuration = IDLE_ACTION_DURATIONS.STARTLED;
      return;
    }

    if (this.mode !== 'STARTLED' && this.mode !== 'FEED' && this.mode !== 'REMIND') {
      this.mode = 'ACTIVE';
      this.modeElapsed = 0;
      this.modeDuration = 0;
      this.patCombo = 0;
    }
  }

  triggerFreeAction(actionName, nowMs = performance.now()) {
    if (this.mode === 'DRAGGED' || this.dockSide) return false;
    const valid = FREE_ACTIONS.includes(actionName) ? actionName : 'STAND';
    if (this.lifePhase !== 'FREE_IDLE') {
      this.lifePhase = 'FREE_IDLE';
      this._pendingEvents.justEnteredFreeIdle = true;
    }
    this.freeAction = valid;
    this.freeActionElapsed = 0;
    this.freeActionDuration = FREE_ACTION_DURATIONS[valid] || 4.0;
    this.lastFreeAction = valid;
    this.dressUpSwapped = false;
    this.lastInputTime = Math.min(this.lastInputTime, nowMs - (this.features.freeIdleDelaySec || 5) * 1000 - 100);
    return true;
  }

  applyCostume(costumeId) {
    const normalized = COSTUME_IDS.includes(costumeId) ? costumeId : 'none';
    this.activeCostume = normalized;
    this._pendingEvents.justChangedCostume = true;
    return this.activeCostume;
  }

  pickNextRandomCostume() {
    const pool = RANDOM_COSTUME_POOL.filter((id) => id !== this.activeCostume);
    const next = pool[Math.floor(this.random() * pool.length) % pool.length] || 'headphones';
    return this.applyCostume(next);
  }

  setDragged(isDragged, nowMs) {
    if (isDragged) {
      this.mode = 'DRAGGED';
      this.modeElapsed = 0;
      this.modeDuration = 0;
      this.patCombo = 0;
      this.isHyper = false;
      return;
    }
    if (this.mode === 'DRAGGED') {
      if (this.dockSide) {
        this.mode = 'WALL_HANG';
        this.modeElapsed = 0;
        this.nextPeekDelay = 5.5 + this.random() * 5.5;
      } else {
        this.mode = 'ACTIVE';
        this.modeElapsed = 0;
        this.modeDuration = 0;
        this.lastInputTime = nowMs;
      }
    }
  }

  triggerPat(nowMs) {
    if (this.mode === 'DRAGGED') return false;
    if (this.dockSide) {
      return this.triggerWallPeek();
    }
    this.lastInputTime = nowMs;
    this.patCombo = this.mode === 'PAT' ? Math.min(5, this.patCombo + 1) : 1;
    this.mode = 'PAT';
    this.modeElapsed = 0;
    this.modeDuration = IDLE_ACTION_DURATIONS.PAT;
    return true;
  }

  triggerPoke(nowMs) {
    if (this.mode === 'DRAGGED' || !this.features.pokeAndLook) return false;
    if (this.dockSide) return this.triggerWallPeek();
    this.lastInputTime = nowMs;
    this.mode = 'POKE';
    this.modeElapsed = 0;
    this.modeDuration = IDLE_ACTION_DURATIONS.POKE;
    return true;
  }

  triggerFeed(nowMs) {
    if (this.mode === 'DRAGGED' || this.dockSide || !this.features.feeding) return false;
    this.lastInputTime = nowMs;
    this.mode = 'FEED';
    this.modeElapsed = 0;
    this.modeDuration = IDLE_ACTION_DURATIONS.FEED;
    return true;
  }

  triggerReminder(nowMs) {
    if (this.mode === 'DRAGGED' || this.dockSide || !this.features.breakReminder) return false;
    this.lastInputTime = nowMs;
    this.mode = 'REMIND';
    this.modeElapsed = 0;
    this.modeDuration = IDLE_ACTION_DURATIONS.REMIND;
    this.activeAccumMs = 0;
    return true;
  }

  dismissReminder(nowMs) {
    if (this.mode === 'REMIND') {
      this.mode = 'ACTIVE';
      this.modeElapsed = 0;
      this.lastInputTime = nowMs;
    }
  }

  triggerVisitor(nowMs) {
    if (this.mode === 'DRAGGED' || this.dockSide || !this.features.visitorAndNightCap) return false;
    this.mode = 'VISITOR';
    this.modeElapsed = 0;
    this.modeDuration = IDLE_ACTION_DURATIONS.VISITOR;
    this.visitorTriggeredInIdle = true;
    this._pendingEvents.justTriggeredVisitor = true;
    return true;
  }

  setDockSide(side, nowMs) {
    const normalized = side === 'left' || side === 'right' ? side : null;
    this.dockSide = normalized;
    if (normalized) {
      this.isHyper = false;
      if (this.mode !== 'DRAGGED') {
        this.mode = 'WALL_HANG';
        this.modeElapsed = 0;
        this.modeDuration = 0;
        this.nextPeekDelay = 6.0 + this.random() * 6.0;
      }
    } else if (this.mode === 'WALL_HANG' || this.mode === 'WALL_PEEK') {
      this.mode = 'ACTIVE';
      this.modeElapsed = 0;
      this.modeDuration = 0;
      this.lastInputTime = nowMs;
    }
  }

  triggerWallPeek() {
    if (!this.dockSide || this.mode === 'DRAGGED') return false;
    this.mode = 'WALL_PEEK';
    this.modeElapsed = 0;
    this.modeDuration = IDLE_ACTION_DURATIONS.WALL_PEEK;
    return true;
  }

  triggerIdleAction(actionName, nowMs) {
    if (actionName === 'DOZE') {
      this.mode = 'DOZE';
      this.modeElapsed = 0;
      this.modeDuration = 0;
      this.lastInputTime = nowMs - this.dozeThresholdMs;
      return;
    }

    if (actionName in IDLE_ACTION_DURATIONS) {
      this.mode = actionName;
      this.modeElapsed = 0;
      this.modeDuration = IDLE_ACTION_DURATIONS[actionName];
      this.lastAction = actionName;
      this.lastInputTime = Math.min(this.lastInputTime, nowMs - this.actionThresholdMs);
    }
  }

  /**
   * 键盘敲击左手是否应该伸出：按键按下期间或松开后防抖缓冲窗口内保持伸出，其余时间收回
   */
  isLeftHandExtended(nowMs) {
    if (this.pressedKeys.size > 0) return true;
    return nowMs - this.lastKeyUpTime < this.leftHandRetractDelayMs;
  }

  update(dtSec, nowMs, date = null) {
    this.keyStrikePulse = Math.max(0, this.keyStrikePulse - dtSec * 11.0);
    this.leftStrikePulse = Math.max(0, this.leftStrikePulse - dtSec * 9.5);
    this.rightStrikePulse = Math.max(0, this.rightStrikePulse - dtSec * 9.5);
    this.clickPulse = Math.max(0, this.clickPulse - dtSec * 6.5);
    this.wheelImpulse *= Math.max(0, 1 - dtSec * 8);

    // 防卡键自愈：清理超过 1800ms 未收到 keyup 的滞留键位（防切窗/输入法漏 ku 导致卡手）
    if (this.pressedKeys.size > 0) {
      for (const [vk, downTs] of this.keyDownAt.entries()) {
        if (nowMs - downTs > 1800) {
          this.pressedKeys.delete(vk);
          this.keyDownAt.delete(vk);
        }
      }
      if (this.pressedKeys.size === 0) {
        this.lastKeyUpTime = nowMs;
      }
    }

    // 双形态平滑过渡系数 freeBlend：切入自由态 240ms，切回工作态 180ms（柔和不急闪）
    const targetBlend = this.lifePhase === 'FREE_IDLE' ? 1 : 0;
    const blendRate = targetBlend > this.freeBlend ? (1 / 0.24) : (1 / 0.18);
    if (this.freeBlend < targetBlend) {
      this.freeBlend = Math.min(1, this.freeBlend + dtSec * blendRate);
    } else if (this.freeBlend > targetBlend) {
      this.freeBlend = Math.max(0, this.freeBlend - dtSec * blendRate);
    }
    // 切回工作态期间让散步偏移柔和归零，绝不突然“啪”地跳回中央
    if (this.lifePhase === 'WORK' && Math.abs(this.strollOffsetX) > 0.05) {
      this.strollOffsetX *= Math.max(0, 1 - dtSec * 11);
      if (Math.abs(this.strollOffsetX) <= 0.05) this.strollOffsetX = 0;
    }

    // 自由全身态演出调度
    if (this.lifePhase === 'FREE_IDLE' && !this.dockSide && this.mode !== 'DRAGGED') {
      this.freeActionElapsed += dtSec;
      if (this.freeAction === 'DRESS_UP' && !this.dressUpSwapped && this.freeActionElapsed >= 0.72) {
        this.dressUpSwapped = true;
        if (this.features.costumeMode === 'auto') {
          this.pickNextRandomCostume();
        }
      }
      if (this.freeAction === 'STROLL') {
        this.strollOffsetX += this.strollDir * 28 * dtSec;
        if (this.strollOffsetX > 42) {
          this.strollOffsetX = 42;
          this.strollDir = -1;
        } else if (this.strollOffsetX < -42) {
          this.strollOffsetX = -42;
          this.strollDir = 1;
        }
      } else {
        this.strollOffsetX *= Math.max(0, 1 - dtSec * 4.5);
      }

      if (this.freeActionElapsed >= this.freeActionDuration) {
        const allowDressUp = this.features.costumeMode === 'auto';
        const pool = FREE_ACTIONS.filter((a) => {
          if (a === 'DRESS_UP' && !allowDressUp) return false;
          return a !== this.lastFreeAction;
        });
        const nextAct = pool[Math.floor(this.random() * pool.length) % pool.length] || 'LOOK_AROUND';
        this.lastFreeAction = nextAct;
        this.freeAction = nextAct;
        this.freeActionElapsed = 0;
        this.freeActionDuration = FREE_ACTION_DURATIONS[nextAct] || 4.2;
        this.dressUpSwapped = false;
      }
    }

    // 疯狂打字回落冷却
    if (this.isHyper) {
      this.hyperCooldownTimer -= dtSec;
      if (this.hyperCooldownTimer <= 0) {
        this.isHyper = false;
        this.keyTimestamps.length = 0;
        this._pendingEvents.justCooledDown = true;
      }
    }

    // 自然眨眼调度
    this.blinkTimer += dtSec;
    if (!this.isBlinking && this.blinkTimer >= this.nextBlinkAt) {
      this.isBlinking = true;
      this.blinkTimer = 0;
      if (!this.doubleBlinkQueued && this.random() < 0.22) {
        this.doubleBlinkQueued = true;
      }
    } else if (this.isBlinking && this.blinkTimer >= 0.13) {
      this.isBlinking = false;
      this.blinkTimer = 0;
      if (this.doubleBlinkQueued) {
        this.doubleBlinkQueued = false;
        this.nextBlinkAt = 0.18;
      } else {
        this.nextBlinkAt = 2.8 + this.random() * 2.7;
      }
    }

    const idleMs = Math.max(0, nowMs - this.lastInputTime);
    this.modeElapsed += dtSec;

    // 自由整体人待机触发（默认停手 5s；可在设置页设为 3s/5s/10s/关闭）
    const freeDelaySec = this.features.freeIdleDelaySec;
    if (
      freeDelaySec > 0
      && this.lifePhase === 'WORK'
      && !this.dockSide
      && this.mode !== 'DRAGGED'
      && this.mode !== 'PAT'
      && this.mode !== 'POKE'
      && this.mode !== 'FEED'
      && this.mode !== 'REMIND'
      && this.mode !== 'DIZZY'
      && this.pressedKeys.size === 0
      && idleMs >= freeDelaySec * 1000
    ) {
      this.lifePhase = 'FREE_IDLE';
      this.freeAction = 'STAND';
      this.freeActionElapsed = 0;
      this.freeActionDuration = 2.6;
      this._pendingEvents.justEnteredFreeIdle = true;
    }

    // 久坐喝水 / 整点报时计时
    if (this.features.breakReminder && !this.dockSide && this.mode !== 'DRAGGED') {
      if (idleMs < 300000) {
        this.activeAccumMs += dtSec * 1000;
      } else {
        this.activeAccumMs = 0;
      }
      const nowDate = date || new Date();
      const onTheHour = nowDate.getMinutes() === 0 && nowDate.getSeconds() < 15 && this.lastReminderHour !== nowDate.getHours();
      if (this.mode === 'ACTIVE' && (this.activeAccumMs >= 45 * 60 * 1000 || onTheHour)) {
        this.lastReminderHour = nowDate.getHours();
        this.triggerReminder(nowMs);
        return;
      }
    }

    if (this.mode === 'DRAGGED') {
      return;
    }

    if (this.mode === 'PAT' || this.mode === 'POKE' || this.mode === 'FEED' || this.mode === 'REMIND' || this.mode === 'DIZZY') {
      if (this.modeElapsed >= this.modeDuration) {
        this.mode = 'ACTIVE';
        this.modeElapsed = 0;
        this.patCombo = 0;
      }
      return;
    }

    if (this.mode === 'VISITOR') {
      if (this.modeElapsed >= this.modeDuration) {
        this.mode = 'IDLE_CALM';
        this.modeElapsed = 0;
        this.nextActionDelayMs = idleMs + 10000;
      }
      return;
    }

    if (this.mode === 'WALL_HANG') {
      if (this.modeElapsed >= this.nextPeekDelay) {
        this.mode = 'WALL_PEEK';
        this.modeElapsed = 0;
        this.modeDuration = IDLE_ACTION_DURATIONS.WALL_PEEK;
      }
      return;
    }

    if (this.mode === 'WALL_PEEK') {
      if (this.modeElapsed >= this.modeDuration) {
        this.mode = 'WALL_HANG';
        this.modeElapsed = 0;
        this.modeDuration = 0;
        this.nextPeekDelay = 6.0 + this.random() * 6.0;
      }
      return;
    }

    if (this.mode === 'STARTLED') {
      if (this.modeElapsed >= this.modeDuration) {
        this.mode = 'ACTIVE';
        this.modeElapsed = 0;
      }
      return;
    }

    if (this.mode === 'YAWN' || this.mode === 'STRETCH' || this.mode === 'DAZE') {
      if (this.modeElapsed >= this.modeDuration) {
        this.mode = idleMs >= this.dozeThresholdMs ? 'DOZE' : 'IDLE_CALM';
        this.modeElapsed = 0;
        this.nextActionDelayMs = idleMs + (10000 + this.random() * 6000);
      }
      return;
    }

    if (this.mode === 'DOZE') {
      return;
    }

    if (idleMs >= this.dozeThresholdMs) {
      this.mode = 'DOZE';
      this.modeElapsed = 0;
      return;
    }

    if (idleMs >= this.nextActionDelayMs) {
      if (this.features.visitorAndNightCap && this.lastAction !== null && !this.visitorTriggeredInIdle && this.random() > 0.78) {
        this.triggerVisitor(nowMs);
        return;
      }
      const pool = ['YAWN', 'STRETCH', 'DAZE'].filter((a) => a !== this.lastAction);
      const picked = pool[Math.floor(this.random() * pool.length) % pool.length];
      this.lastAction = picked;
      this.mode = picked;
      this.modeElapsed = 0;
      this.modeDuration = IDLE_ACTION_DURATIONS[picked];
      return;
    }

    if (idleMs >= this.calmThresholdMs) {
      this.mode = 'IDLE_CALM';
    } else {
      this.mode = 'ACTIVE';
    }
  }

  getExpression() {
    switch (this.mode) {
      case 'DRAGGED':
        return 'lifted';
      case 'PAT':
        return 'blink';
      case 'POKE':
        return 'daze';
      case 'FEED':
        return Math.sin(this.modeElapsed * 10) > 0 ? 'yawn' : 'blink';
      case 'DIZZY':
        return 'daze';
      case 'REMIND':
      case 'VISITOR':
      case 'WALL_HANG':
      case 'WALL_PEEK':
        return this.isBlinking ? 'blink' : 'neutral';
      case 'YAWN':
        return 'yawn';
      case 'STRETCH': {
        // 对标《Q版伸懒腰.mp4》4段关键帧序列：起势张臂 -> 高举巅峰 -> 歪头微晃满足 -> 回落
        if (this.modeElapsed < 0.55) return 'stretch1';
        if (this.modeElapsed < 1.55) return 'stretch';
        if (this.modeElapsed < 3.15) return 'stretch3';
        return 'stretch1';
      }
      case 'DAZE':
        return 'daze';
      case 'DOZE':
        return 'blink';
      default:
        return this.isBlinking ? 'blink' : 'neutral';
    }
  }
}
