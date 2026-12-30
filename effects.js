// Live Ambient Effects Engine for evl i
// Themes: aurora, sakura, snow, rain, starry

export class LiveEffectsEngine {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.theme = 'aurora';
    this.palette = ['#5b8cff', '#d96bff', '#28d7b5'];
    this.isPlaying = false;
    this.particles = [];
    this.shootingStars = [];
    this.rafId = null;
    this.time = 0;
    this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    this.resize = this.resize.bind(this);
    this.loop = this.loop.bind(this);

    window.addEventListener('resize', this.resize);
    this.resize();
    this.initParticles();
    this.start();
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.canvas.width = Math.floor(this.width * dpr);
    this.canvas.height = Math.floor(this.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  setTheme(theme) {
    this.theme = theme;
    this.initParticles();
  }

  setPalette(palette) {
    if (Array.isArray(palette) && palette.length >= 3) {
      this.palette = palette;
    }
  }

  setPlaying(playing) {
    this.isPlaying = playing;
  }

  initParticles() {
    this.particles = [];
    this.shootingStars = [];
    const w = this.width || 1280;
    const h = this.height || 720;

    if (this.theme === 'aurora') {
      for (let i = 0; i < 6; i++) {
        this.particles.push({
          x: Math.random() * w,
          y: Math.random() * h,
          r: 180 + Math.random() * 240,
          vx: (Math.random() - 0.5) * 0.45,
          vy: (Math.random() - 0.5) * 0.35,
          colorIdx: i % 3,
          phase: Math.random() * Math.PI * 2,
        });
      }
    } else if (this.theme === 'sakura') {
      for (let i = 0; i < 42; i++) {
        this.particles.push({
          x: Math.random() * w,
          y: Math.random() * h,
          size: 5 + Math.random() * 8,
          vx: -0.4 - Math.random() * 0.7,
          vy: 0.7 + Math.random() * 1.1,
          rot: Math.random() * Math.PI * 2,
          vrot: (Math.random() - 0.5) * 0.04,
          sway: Math.random() * Math.PI * 2,
          alpha: 0.35 + Math.random() * 0.5,
        });
      }
    } else if (this.theme === 'snow') {
      for (let i = 0; i < 75; i++) {
        this.particles.push({
          x: Math.random() * w,
          y: Math.random() * h,
          r: 1.2 + Math.random() * 3.8,
          vy: 0.45 + Math.random() * 1.2,
          vx: (Math.random() - 0.5) * 0.4,
          sway: Math.random() * Math.PI * 2,
          alpha: 0.25 + Math.random() * 0.65,
        });
      }
    } else if (this.theme === 'rain') {
      for (let i = 0; i < 95; i++) {
        this.particles.push({
          x: Math.random() * w,
          y: Math.random() * h,
          len: 14 + Math.random() * 24,
          vy: 9 + Math.random() * 8,
          vx: -1.6,
          alpha: 0.14 + Math.random() * 0.28,
        });
      }
    } else if (this.theme === 'starry') {
      for (let i = 0; i < 110; i++) {
        this.particles.push({
          x: Math.random() * w,
          y: Math.random() * h,
          r: 0.6 + Math.random() * 1.8,
          phase: Math.random() * Math.PI * 2,
          speed: 0.015 + Math.random() * 0.035,
        });
      }
    }
  }

  start() {
    if (this.rafId) return;
    this.rafId = requestAnimationFrame(this.loop);
  }

  loop() {
    this.rafId = requestAnimationFrame(this.loop);
    if (document.hidden || this.reducedMotion) return;

    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;
    const energy = this.isPlaying ? 1.35 : 0.72;
    this.time += 0.012 * energy;

    ctx.clearRect(0, 0, w, h);

    if (this.theme === 'aurora') {
      this.drawAurora(ctx, w, h, energy);
    } else if (this.theme === 'sakura') {
      this.drawSakura(ctx, w, h, energy);
    } else if (this.theme === 'snow') {
      this.drawSnow(ctx, w, h, energy);
    } else if (this.theme === 'rain') {
      this.drawRain(ctx, w, h, energy);
    } else if (this.theme === 'starry') {
      this.drawStarry(ctx, w, h, energy);
    }
  }

  drawAurora(ctx, w, h, energy) {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    for (const p of this.particles) {
      p.x += p.vx * energy + Math.sin(this.time + p.phase) * 0.45;
      p.y += p.vy * energy + Math.cos(this.time * 0.8 + p.phase) * 0.35;

      if (p.x < -p.r) p.x = w + p.r;
      if (p.x > w + p.r) p.x = -p.r;
      if (p.y < -p.r) p.y = h + p.r;
      if (p.y > h + p.r) p.y = -p.r;

      const color = this.palette[p.colorIdx] || '#5b8cff';
      const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r);
      grad.addColorStop(0, this.hexWithAlpha(color, 0.24));
      grad.addColorStop(0.55, this.hexWithAlpha(color, 0.09));
      grad.addColorStop(1, 'rgba(0,0,0,0)');

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  drawSakura(ctx, w, h, energy) {
    for (const p of this.particles) {
      p.sway += 0.02 * energy;
      p.x += (p.vx + Math.sin(p.sway) * 0.55) * energy;
      p.y += p.vy * energy;
      p.rot += p.vrot * energy;

      if (p.y > h + 20) {
        p.y = -20;
        p.x = Math.random() * w;
      }
      if (p.x < -20) p.x = w + 20;

      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.globalAlpha = p.alpha;

      const grad = ctx.createRadialGradient(0, 0, 1, 0, 0, p.size);
      grad.addColorStop(0, '#ffe3f1');
      grad.addColorStop(1, '#ff9ec7');
      ctx.fillStyle = grad;

      ctx.beginPath();
      ctx.ellipse(0, 0, p.size, p.size * 0.55, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  drawSnow(ctx, w, h, energy) {
    for (const p of this.particles) {
      p.sway += 0.015;
      p.x += (p.vx + Math.sin(p.sway) * 0.35) * energy;
      p.y += p.vy * energy;

      if (p.y > h + 10) {
        p.y = -10;
        p.x = Math.random() * w;
      }
      if (p.x < -10) p.x = w + 10;
      if (p.x > w + 10) p.x = -10;

      ctx.beginPath();
      ctx.fillStyle = `rgba(235, 246, 255, ${p.alpha})`;
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  drawRain(ctx, w, h, energy) {
    ctx.save();
    ctx.lineWidth = 1.25;
    ctx.lineCap = 'round';
    for (const p of this.particles) {
      p.x += p.vx * energy;
      p.y += p.vy * energy;

      if (p.y > h + p.len) {
        p.y = -p.len;
        p.x = Math.random() * (w + 120);
      }

      ctx.strokeStyle = `rgba(205, 232, 255, ${p.alpha})`;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x - 3, p.y + p.len);
      ctx.stroke();
    }
    ctx.restore();
  }

  drawStarry(ctx, w, h, energy) {
    for (const s of this.particles) {
      s.phase += s.speed * energy;
      const alpha = 0.25 + 0.7 * (0.5 + 0.5 * Math.sin(s.phase));
      ctx.fillStyle = `rgba(255, 255, 255, ${alpha})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }

    if (Math.random() < 0.009 * energy && this.shootingStars.length < 2) {
      this.shootingStars.push({
        x: Math.random() * w * 0.8 + w * 0.1,
        y: Math.random() * h * 0.35,
        vx: -11 - Math.random() * 5,
        vy: 5 + Math.random() * 3,
        life: 1,
      });
    }

    for (let i = this.shootingStars.length - 1; i >= 0; i--) {
      const st = this.shootingStars[i];
      st.x += st.vx;
      st.y += st.vy;
      st.life -= 0.025;
      if (st.life <= 0) {
        this.shootingStars.splice(i, 1);
        continue;
      }

      const grad = ctx.createLinearGradient(st.x, st.y, st.x - st.vx * 6, st.y - st.vy * 6);
      grad.addColorStop(0, `rgba(255, 255, 255, ${st.life})`);
      grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.strokeStyle = grad;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(st.x, st.y);
      ctx.lineTo(st.x - st.vx * 6, st.y - st.vy * 6);
      ctx.stroke();
    }
  }

  hexWithAlpha(hex, alpha) {
    const clean = hex.replace('#', '');
    if (clean.length !== 6) return `rgba(91, 140, 255, ${alpha})`;
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }
}
