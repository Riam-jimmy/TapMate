import { mapVkToZone } from '../config/keymap.js';

export const IDLE_ACTION_DURATIONS = {
  YAWN: 3.2,
  STRETCH: 3.6,
  DAZE: 4.5,
  STARTLED: 0.25
};

/**
 * 宠物行为与闲置动画状态机
 */
export class PetStateMachine {
  constructor({
    random = () => Math.random(),
    leftHandRetractDelayMs = 140,
    calmThresholdMs = 3000,
    actionThresholdMs = 10000,
    dozeThresholdMs = 45000
  } = {}) {
    this.random = random;
    this.leftHandRetractDelayMs = leftHandRetractDelayMs;
    this.calmThresholdMs = calmThresholdMs;
    this.actionThresholdMs = actionThresholdMs;
    this.dozeThresholdMs = dozeThresholdMs;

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
  }

  onKeyDown(vkCode, nowMs) {
    const zone = mapVkToZone(vkCode);
    this.pressedKeys.add(vkCode);
    this.activeKeyZone = zone;
    this.lastKeyDownTime = nowMs;
    this.keyStrikePulse = 1.0;
    this._registerInput(nowMs);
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
  }

  _registerInput(nowMs) {
    this.lastInputTime = nowMs;
    this.nextActionDelayMs = this.actionThresholdMs;

    if (this.mode === 'DOZE') {
      this.mode = 'STARTLED';
      this.modeElapsed = 0;
      this.modeDuration = IDLE_ACTION_DURATIONS.STARTLED;
      return;
    }

    if (this.mode !== 'STARTLED') {
      this.mode = 'ACTIVE';
      this.modeElapsed = 0;
      this.modeDuration = 0;
    }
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

  update(dtSec, nowMs) {
    this.keyStrikePulse = Math.max(0, this.keyStrikePulse - dtSec * 7.5);
    this.clickPulse = Math.max(0, this.clickPulse - dtSec * 6.5);
    this.wheelImpulse *= Math.max(0, 1 - dtSec * 8);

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
      case 'YAWN':
        return 'yawn';
      case 'STRETCH':
        return 'stretch';
      case 'DAZE':
        return 'daze';
      case 'DOZE':
        return 'blink';
      default:
        return this.isBlinking ? 'blink' : 'neutral';
    }
  }
}
