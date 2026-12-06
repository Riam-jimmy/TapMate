import { mapVkToZone } from '../config/keymap.js';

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

export const DEFAULT_FEATURES = {
  hyperTyping: true,
  keyEasterEggs: true,
  pokeAndLook: true,
  feeding: true,
  breakReminder: true,
  visitorAndNightCap: true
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
    this.features = { ...DEFAULT_FEATURES, ...features };

    this.mode = 'ACTIVE';
    this.modeElapsed = 0;
    this.modeDuration = 0;
    this.lastAction = null;
    this.nextActionDelayMs = actionThresholdMs;

    this.lastInputTime = 0;
    this.pressedKeys = new Set();
    this.lastKeyDownTime = -Infinity;
    this.lastKeyUpTime = -Infinity;
    this.activeKeyZone = 'mid';
    this.keyStrikePulse = 0;
    this.keyStrikeCount = 0;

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
      justTriggeredVisitor: false
    };
  }

  setFeatures(nextFeatures = {}) {
    this.features = { ...this.features, ...nextFeatures };
    if (!this.features.hyperTyping) {
      this.isHyper = false;
    }
  }

  consumeEvents() {
    const out = { ...this._pendingEvents };
    this._pendingEvents.justCooledDown = false;
    this._pendingEvents.backspaceGrumble = false;
    this._pendingEvents.enterCelebrate = false;
    this._pendingEvents.justStartedDizzy = false;
    this._pendingEvents.justTriggeredVisitor = false;
    return out;
  }

  onKeyDown(vkCode, nowMs) {
    const zone = mapVkToZone(vkCode);
    this.pressedKeys.add(vkCode);
    this.activeKeyZone = zone;
    this.lastKeyDownTime = nowMs;
    this.keyStrikePulse = 1.0;
    this.keyStrikeCount += 1;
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
    if (this.pressedKeys.size === 0) {
      this.lastKeyUpTime = nowMs;
    }
  }

  onMouseMove(nx, ny, nowMs) {
    const dx = nx - this.mouseX;
    const dy = ny - this.mouseY;
    this.mouseX = Math.max(0, Math.min(1, nx));
    this.mouseY = Math.max(0, Math.min(1, ny));
    if (Math.hypot(dx, dy) > 0.008) {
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
    this.nextActionDelayMs = this.actionThresholdMs;
    this.visitorTriggeredInIdle = false;

    if (this.mode === 'DRAGGED' || this.mode === 'WALL_HANG' || this.mode === 'WALL_PEEK') {
      return;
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
    this.clickPulse = Math.max(0, this.clickPulse - dtSec * 6.5);
    this.wheelImpulse *= Math.max(0, 1 - dtSec * 8);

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
