/**
 * 阻尼弹簧物理积分器，用于手臂、身体呼吸与 Q 弹回弹动画
 */
export class Spring {
  constructor(initial = 0, { stiffness = 260, damping = 22 } = {}) {
    this.value = initial;
    this.target = initial;
    this.velocity = 0;
    this.stiffness = stiffness;
    this.damping = damping;
  }

  setTarget(t) {
    this.target = t;
  }

  snap(v) {
    this.value = v;
    this.target = v;
    this.velocity = 0;
  }

  step(dt) {
    const clampedDt = Math.min(dt, 0.05);
    const force = (this.target - this.value) * this.stiffness;
    const accel = force - this.velocity * this.damping;
    this.velocity += accel * clampedDt;
    this.value += this.velocity * clampedDt;
    return this.value;
  }
}

export function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function easeInOutCubic(t) {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

export function easeOutBack(t) {
  const x = clamp(t, 0, 1);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

export function easeOutCubic(t) {
  const x = clamp(t, 0, 1);
  return 1 - Math.pow(1 - x, 3);
}

export function hexToRgb(hex) {
  const safe = typeof hex === 'string' && hex.trim() ? hex.trim() : '#38BDF8';
  const clean = safe.replace('#', '');
  const full = clean.length === 3
    ? clean.split('').map((c) => c + c).join('')
    : clean.padEnd(6, '0').slice(0, 6);
  const num = parseInt(full, 16);
  if (!Number.isFinite(num)) {
    return { r: 56, g: 189, b: 248 };
  }
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255
  };
}

export function lerpColor(hexA, hexB, t) {
  const k = clamp(t, 0, 1);
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  const r = Math.round(lerp(a.r, b.r, k));
  const g = Math.round(lerp(a.g, b.g, k));
  const bl = Math.round(lerp(a.b, b.b, k));
  return `rgb(${r}, ${g}, ${bl})`;
}
