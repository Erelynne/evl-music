// evl Extra Features: Custom Playlists, Sleep Timer, evl Wrapped stats, and Share Lyrics PNG Generator

const PLAYLISTS_STORAGE = 'evl_custom_playlists_v1';

export function loadPlaylists() {
  try { return JSON.parse(localStorage.getItem(PLAYLISTS_STORAGE) || '[]'); }
  catch { return []; }
}

export function savePlaylists(list) {
  try { localStorage.setItem(PLAYLISTS_STORAGE, JSON.stringify(list)); }
  catch { /* ignore */ }
}

// Generate & download a crisp 1080x1350 Frosted-Glass Lyrics Card PNG for Instagram Story / Threads
export async function exportLyricsCardPNG({ title, artist, cover, lines, palette }) {
  const W = 1080;
  const H = 1350;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  const [c1, c2, c3] = palette || ['#7b93ff', '#56e0c8', '#c48bff'];

  // 1. Deep 2AM Chill gradient backdrop
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#090b16');
  bg.addColorStop(0.5, '#121528');
  bg.addColorStop(1, '#070811');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Soft glowing color orbs
  const drawOrb = (x, y, r, color, alpha) => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, hexAlpha(color, alpha));
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  };
  drawOrb(220, 260, 520, c1, 0.55);
  drawOrb(860, 1020, 560, c2, 0.45);
  drawOrb(820, 300, 420, c3, 0.35);

  // 2. Frosted Quartz Card container
  const pad = 84;
  const cardX = pad;
  const cardY = 140;
  const cardW = W - pad * 2;
  const cardH = H - 280;

  roundRect(ctx, cardX, cardY, cardW, cardH, 48);
  const cardGrad = ctx.createLinearGradient(cardX, cardY, cardX + cardW, cardY + cardH);
  cardGrad.addColorStop(0, 'rgba(255,255,255,0.14)');
  cardGrad.addColorStop(1, 'rgba(255,255,255,0.04)');
  ctx.fillStyle = cardGrad;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.stroke();

  // 3. Album cover + Track Header inside card
  const artSize = 132;
  const artX = cardX + 64;
  const artY = cardY + 68;

  let imgLoaded = false;
  if (cover) {
    try {
      const img = await loadImageCORS(cover);
      ctx.save();
      roundRect(ctx, artX, artY, artSize, artSize, 26);
      ctx.clip();
      ctx.drawImage(img, artX, artY, artSize, artSize);
      ctx.restore();
      imgLoaded = true;
    } catch { /* fallback below */ }
  }
  if (!imgLoaded) {
    roundRect(ctx, artX, artY, artSize, artSize, 26);
    ctx.fillStyle = c1;
    ctx.fill();
  }

  ctx.fillStyle = '#ffffff';
  ctx.font = '800 40px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(truncateText(ctx, title || 'evl', cardW - 290), artX + artSize + 34, artY + 62);

  ctx.fillStyle = 'rgba(255,255,255,0.68)';
  ctx.font = '500 30px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(truncateText(ctx, artist || '', cardW - 290), artX + artSize + 34, artY + 108);

  // 4. Editorial Lyrics Lines
  const selectedLines = (lines && lines.length ? lines : ['Âm nhạc thay lời muốn nói...']).slice(0, 4);
  let textY = artY + artSize + 130;
  const maxTextW = cardW - 128;

  selectedLines.forEach((line, idx) => {
    ctx.fillStyle = idx === 0 ? '#ffffff' : 'rgba(255,255,255,0.82)';
    ctx.font = '800 54px "Plus Jakarta Sans", sans-serif';
    const wrapped = wrapLines(ctx, line, maxTextW);
    wrapped.forEach((wLine) => {
      if (textY < cardY + cardH - 160) {
        ctx.fillText(wLine, cardX + 64, textY);
        textY += 74;
      }
    });
    textY += 26;
  });

  // 5. Footer handwritten evl signature
  ctx.fillStyle = 'rgba(255,255,255,0.86)';
  ctx.font = '500 58px "Caveat", cursive, Georgia, serif';
  ctx.fillText('evl', cardX + 64, cardY + cardH - 64);

  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  ctx.font = '600 24px "Plus Jakarta Sans", sans-serif';
  const dateStr = new Date().toLocaleDateString('vi-VN');
  const dw = ctx.measureText(dateStr).width;
  ctx.fillText(dateStr, cardX + cardW - 64 - dw, cardY + cardH - 72);

  // Trigger PNG download
  const link = document.createElement('a');
  link.download = `evl-${(title || 'lyrics').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 28)}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}

function loadImageCORS(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function truncateText(ctx, text, maxW) {
  if (ctx.measureText(text).width <= maxW) return text;
  let out = text;
  while (out.length > 1 && ctx.measureText(`${out}…`).width > maxW) {
    out = out.slice(0, -1);
  }
  return `${out}…`;
}

function wrapLines(ctx, text, maxW) {
  const words = String(text).split(/\s+/);
  const lines = [];
  let cur = '';
  for (const w of words) {
    const test = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(test).width > maxW && cur) {
      lines.push(cur);
      cur = w;
    } else {
      cur = test;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

function hexAlpha(hex, alpha) {
  const c = (hex || '#7b93ff').replace('#', '');
  if (c.length !== 6) return `rgba(123, 147, 255, ${alpha})`;
  return `rgba(${parseInt(c.slice(0, 2), 16)}, ${parseInt(c.slice(2, 4), 16)}, ${parseInt(c.slice(4, 6), 16)}, ${alpha})`;
}
