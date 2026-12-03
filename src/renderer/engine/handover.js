import { clamp, easeInOutCubic, easeOutBack, lerp } from './spring.js';

export const HANDOVER_DURATION = 1.9;

/**
 * 双角色换班小剧场编排器（约 1.9s）：
 * 1. 0.00s - 0.45s: farewell  — 当前角色眯眼微笑、挥手告别、下蹲蓄力
 * 2. 0.45s - 1.20s: exchange  — 抛物线离场/对侧跃入，中点触发空中击掌爆闪
 * 3. 1.20s - 1.90s: settle    — 新角色 Q 弹落座回弹、桌面主题色过渡完成
 */
export class HandoverDirector {
  constructor() {
    this.active = false;
    this.elapsed = 0;
    this.duration = HANDOVER_DURATION;
    this.fromId = 'whale';
    this.toId = 'starlight';
    this.clappedFired = false;
    this.landedFired = false;
  }

  start(fromId, toId) {
    if (this.active || fromId === toId) return false;
    this.active = true;
    this.elapsed = 0;
    this.fromId = fromId;
    this.toId = toId;
    this.clappedFired = false;
    this.landedFired = false;
    return true;
  }

  step(dt) {
    if (!this.active) {
      return {
        active: false,
        completed: false,
        justClapped: false,
        justLanded: false
      };
    }

    const prev = this.elapsed;
    this.elapsed = Math.min(this.duration, this.elapsed + dt);

    let justClapped = false;
    if (!this.clappedFired && prev < 0.82 && this.elapsed >= 0.82) {
      this.clappedFired = true;
      justClapped = true;
    }

    let justLanded = false;
    if (!this.landedFired && prev < 1.28 && this.elapsed >= 1.28) {
      this.landedFired = true;
      justLanded = true;
    }

    const completed = this.elapsed >= this.duration;
    if (completed) {
      this.active = false;
    }

    return {
      active: this.active,
      completed,
      justClapped,
      justLanded,
      frame: this.getFrameState()
    };
  }

  getFrameState() {
    const t = clamp(this.elapsed, 0, this.duration);

    let phase = 'farewell';
    if (t >= 1.2) phase = 'settle';
    else if (t >= 0.45) phase = 'exchange';

    const themeBlend = t < 0.55 ? 0 : easeInOutCubic((t - 0.55) / 0.85);

    // 告别角色变换（在画布安全界内跃起不裁边）
    let outgoing = null;
    if (t < 1.22) {
      if (t < 0.45) {
        const p = t / 0.45;
        const squash = p > 0.6 ? Math.sin(((p - 0.6) / 0.4) * Math.PI) : 0;
        outgoing = {
          id: this.fromId,
          offsetX: 0,
          offsetY: squash * 8,
          scaleX: 1 + squash * 0.07,
          scaleY: 1 - squash * 0.07,
          rotation: Math.sin(p * Math.PI * 3) * 0.04,
          alpha: 1,
          expression: 'wave',
          waving: true
        };
      } else {
        const p = clamp((t - 0.45) / 0.77, 0, 1);
        const arc = Math.sin(p * Math.PI);
        outgoing = {
          id: this.fromId,
          offsetX: lerp(0, -118, easeInOutCubic(p)),
          offsetY: -arc * 42 + p * 12,
          scaleX: 0.88 - p * 0.12,
          scaleY: 0.88 + arc * 0.06 - p * 0.1,
          rotation: -p * 0.2,
          alpha: clamp(1 - Math.max(0, p - 0.48) / 0.52, 0, 1),
          expression: 'blink',
          waving: false
        };
      }
    }

    // 接班角色变换
    let incoming = null;
    if (t >= 0.45) {
      if (t < 1.2) {
        const p = clamp((t - 0.45) / 0.75, 0, 1);
        const arc = Math.sin(p * Math.PI);
        incoming = {
          id: this.toId,
          offsetX: lerp(118, 0, easeInOutCubic(p)),
          offsetY: -arc * 46 + (1 - p) * 10,
          scaleX: 0.78 + p * 0.22,
          scaleY: 0.78 + p * 0.22 + arc * 0.05,
          rotation: (1 - p) * 0.18,
          alpha: clamp(p / 0.35, 0, 1),
          expression: p < 0.7 ? 'blink' : 'neutral',
          waving: false
        };
      } else {
        const p = clamp((t - 1.2) / 0.7, 0, 1);
        const bounce = Math.sin(p * Math.PI * 2) * Math.exp(-p * 3.8);
        const settleScale = easeOutBack(Math.min(1, p * 1.4));
        incoming = {
          id: this.toId,
          offsetX: 0,
          offsetY: Math.max(0, bounce) * 9 - (1 - settleScale) * 8,
          scaleX: 1 + bounce * 0.09,
          scaleY: 1 - bounce * 0.09,
          rotation: bounce * 0.03,
          alpha: 1,
          expression: p < 0.55 ? 'wave' : 'neutral',
          waving: p < 0.55
        };
      }
    }

    return {
      active: this.active || t < this.duration,
      phase,
      t,
      themeBlend,
      outgoing,
      incoming,
      clapPoint: { x: 210, y: 152 }
    };
  }
}
