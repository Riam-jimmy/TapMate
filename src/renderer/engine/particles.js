export class ParticleSystem {
  constructor() {
    this.items = [];
  }

  emit({
    type = 'star',
    x = 0,
    y = 0,
    vx = 0,
    vy = -30,
    size = 8,
    color = '#FFFFFF',
    borderColor = '#2B3A67',
    textColor = '#1E293B',
    life = 0.8,
    gravity = 0,
    rotation = 0,
    vRot = 0,
    text = ''
  }) {
    if (type === 'keybadge') {
      let badgeCount = 0;
      let firstBadgeIdx = -1;
      for (let i = 0; i < this.items.length; i++) {
        if (this.items[i].type === 'keybadge') {
          if (firstBadgeIdx === -1) firstBadgeIdx = i;
          badgeCount++;
        }
      }
      if (badgeCount >= 8 && firstBadgeIdx !== -1) {
        this.items.splice(firstBadgeIdx, 1);
      }
    }
    if (this.items.length > 140) {
      this.items.shift();
    }
    this.items.push({
      type,
      x,
      y,
      vx,
      vy,
      size,
      color,
      borderColor,
      textColor,
      life,
      maxLife: life,
      gravity,
      rotation,
      vRot,
      text
    });
  }

  burstClap(x, y, colors = ['#FDE68A', '#F472B6', '#38BDF8', '#C084FC']) {
    this.emit({
      type: 'ring',
      x,
      y,
      vx: 0,
      vy: 0,
      size: 16,
      color: '#FFFFFF',
      life: 0.45
    });

    for (let i = 0; i < 16; i++) {
      const angle = (Math.PI * 2 * i) / 16 + (Math.random() - 0.5) * 0.25;
      const speed = 75 + Math.random() * 85;
      this.emit({
        type: i % 3 === 0 ? 'heart' : 'star',
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 18,
        size: 7 + Math.random() * 6,
        color: colors[i % colors.length],
        life: 0.65 + Math.random() * 0.35,
        gravity: 95,
        vRot: (Math.random() - 0.5) * 6
      });
    }
  }

  burstTheme(x, y, type, colors, count = 8) {
    for (let i = 0; i < count; i++) {
      const angle = -Math.PI * 0.5 + (Math.random() - 0.5) * 2.2;
      const speed = 35 + Math.random() * 65;
      this.emit({
        type,
        x: x + (Math.random() - 0.5) * 24,
        y: y + (Math.random() - 0.5) * 14,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: 5 + Math.random() * 5,
        color: colors[i % colors.length],
        life: 0.55 + Math.random() * 0.35,
        gravity: type === 'bubble' ? -18 : 65,
        vRot: (Math.random() - 0.5) * 4
      });
    }
  }

  update(dt) {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const p = this.items[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.items.splice(i, 1);
        continue;
      }
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rotation += p.vRot * dt;
    }
  }

  render(ctx) {
    for (const p of this.items) {
      const progress = 1 - p.life / p.maxLife;
      const alpha = progress < 0.15 ? progress / 0.15 : Math.max(0, 1 - (progress - 0.15) / 0.85);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rotation);

      switch (p.type) {
        case 'bubble':
          drawBubble(ctx, p.size, p.color);
          break;
        case 'splash':
          drawSplash(ctx, p.size, p.color);
          break;
        case 'star':
          drawStar(ctx, p.size, p.color);
          break;
        case 'heart':
          drawHeart(ctx, p.size, p.color);
          break;
        case 'tear':
          drawTear(ctx, p.size, p.color);
          break;
        case 'flame':
          drawFlame(ctx, p.size, p.color);
          break;
        case 'note':
          ctx.font = `bold ${Math.round(p.size + 4)}px "Segoe UI", sans-serif`;
          ctx.fillStyle = p.color;
          ctx.fillText(p.text || '♪', 0, 0);
          break;
        case 'crumb':
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(0, 0, p.size * 0.48, 0, Math.PI * 2);
          ctx.fill();
          break;
        case 'sweat':
          drawTear(ctx, p.size, '#BAE6FD');
          break;
        case 'zzz':
          ctx.font = `bold ${Math.round(p.size)}px "Segoe UI", sans-serif`;
          ctx.fillStyle = p.color;
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = 2.5;
          ctx.strokeText(p.text || 'Z', 0, 0);
          ctx.fillText(p.text || 'Z', 0, 0);
          break;
        case 'shock':
          ctx.font = `900 ${Math.round(p.size)}px "Segoe UI", sans-serif`;
          ctx.fillStyle = '#FB7185';
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = 3;
          ctx.strokeText('!', 0, 0);
          ctx.fillText('!', 0, 0);
          break;
        case 'keybadge':
          drawKeyBadge(ctx, p.text || '✦', p.size, p.color, p.borderColor, p.textColor, progress);
          break;
        case 'ring':
          ctx.beginPath();
          ctx.arc(0, 0, p.size + progress * 58, 0, Math.PI * 2);
          ctx.strokeStyle = p.color;
          ctx.lineWidth = Math.max(1, 5 * (1 - progress));
          ctx.stroke();
          break;
        default:
          drawStar(ctx, p.size, p.color);
          break;
      }

      ctx.restore();
    }
  }
}

function drawBubble(ctx, size, color) {
  ctx.beginPath();
  ctx.arc(0, 0, size, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
  ctx.fill();
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = color;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(-size * 0.32, -size * 0.32, size * 0.24, 0, Math.PI * 2);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
}

function drawSplash(ctx, size, color) {
  ctx.beginPath();
  ctx.moveTo(0, -size);
  ctx.quadraticCurveTo(size * 0.85, size * 0.2, 0, size);
  ctx.quadraticCurveTo(-size * 0.85, size * 0.2, 0, -size);
  ctx.fillStyle = color;
  ctx.fill();
}

function drawStar(ctx, size, color) {
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const r = i % 2 === 0 ? size : size * 0.36;
    const angle = (Math.PI * i) / 4;
    const px = Math.cos(angle) * r;
    const py = Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}

function drawHeart(ctx, size, color) {
  const s = size * 0.6;
  ctx.beginPath();
  ctx.moveTo(0, s * 0.9);
  ctx.bezierCurveTo(-s * 1.4, -s * 0.1, -s * 0.8, -s * 1.2, 0, -s * 0.45);
  ctx.bezierCurveTo(s * 0.8, -s * 1.2, s * 1.4, -s * 0.1, 0, s * 0.9);
  ctx.fillStyle = color;
  ctx.fill();
}

function drawTear(ctx, size, color) {
  ctx.beginPath();
  ctx.moveTo(0, -size * 0.9);
  ctx.quadraticCurveTo(size * 0.7, size * 0.25, 0, size * 0.8);
  ctx.quadraticCurveTo(-size * 0.7, size * 0.25, 0, -size * 0.9);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 1;
  ctx.stroke();
}

function drawFlame(ctx, size, color) {
  ctx.beginPath();
  ctx.moveTo(0, -size);
  ctx.bezierCurveTo(size * 0.85, -size * 0.15, size * 0.8, size * 0.75, 0, size * 0.85);
  ctx.bezierCurveTo(-size * 0.8, size * 0.75, -size * 0.85, -size * 0.15, 0, -size);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, size * 0.25, size * 0.35, 0, Math.PI * 2);
  ctx.fillStyle = '#FEF08A';
  ctx.fill();
}

function drawKeyBadge(ctx, label, fontSize, bgColor, borderColor, textColor, progress) {
  // 弹起微缩放：前 16% 从 0.72 弹性跃至 1.06 再回稳 1.0
  let pop = 1;
  if (progress < 0.16) {
    pop = 0.72 + (progress / 0.16) * 0.34;
  } else if (progress < 0.30) {
    pop = 1.06 - ((progress - 0.16) / 0.14) * 0.06;
  }
  ctx.scale(pop, pop);

  const fs = Math.max(10, Math.round(fontSize || 11.5));
  ctx.font = `700 ${fs}px "Consolas", "Segoe UI", "Microsoft YaHei", monospace`;
  const textW = ctx.measureText(label).width;
  const boxW = Math.max(22, Math.ceil(textW + 11));
  const boxH = 21;
  const rx = -boxW * 0.5;
  const ry = -boxH * 0.5;

  // 轻微键帽厚度阴影
  ctx.fillStyle = 'rgba(20, 32, 68, 0.18)';
  ctx.beginPath();
  ctx.roundRect(rx, ry + 2.2, boxW, boxH, 6);
  ctx.fill();

  // 圆角白色键帽主体 + 主题色描边
  ctx.fillStyle = bgColor || 'rgba(255, 255, 255, 0.96)';
  ctx.strokeStyle = borderColor || '#38BDF8';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.roundRect(rx, ry, boxW, boxH, 6);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = textColor || '#1E293B';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 0, 0.6);
}
