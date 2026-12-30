// Synced Lyrics Engine (LRCLIB + Built-in LRC Parser)

export function parseLRC(lrcText) {
  if (!lrcText) return [];
  const lines = lrcText.split(/\r?\n/);
  const result = [];
  const timeRegex = /\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]/g;

  for (const raw of lines) {
    const matches = [...raw.matchAll(timeRegex)];
    if (!matches.length) continue;
    const text = raw.replace(timeRegex, '').trim();
    if (!text) continue;

    for (const m of matches) {
      const min = parseInt(m[1], 10);
      const sec = parseInt(m[2], 10);
      const msStr = (m[3] || '0').padEnd(3, '0').slice(0, 3);
      const time = min * 60 + sec + parseInt(msStr, 10) / 1000;
      result.push({ time, text });
    }
  }

  return result.sort((a, b) => a.time - b.time);
}

export async function fetchLRCLibLyrics(title, artist = '') {
  const cleanTitle = title.replace(/\(.*?\)|\[.*?\]|official\s*(music\s*)?video|mv|lyrics?/gi, '').trim();
  const query = encodeURIComponent(`${cleanTitle} ${artist}`.trim());
  const url = `https://lrclib.net/api/search?q=${query}`;

  const res = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`LRCLIB error ${res.status}`);
  const list = await res.json();

  if (!Array.isArray(list) || list.length === 0) return null;

  // Prefer entries with syncedLyrics
  const synced = list.find((item) => item.syncedLyrics);
  if (synced) {
    return {
      synced: true,
      lines: parseLRC(synced.syncedLyrics),
      source: 'LRCLIB Synced',
    };
  }

  const plain = list.find((item) => item.plainLyrics);
  if (plain) {
    const lines = plain.plainLyrics
      .split(/\r?\n/)
      .map((t) => t.trim())
      .filter(Boolean)
      .map((text, idx) => ({ time: idx * 4, text }));
    return {
      synced: false,
      lines,
      source: 'LRCLIB Plain',
    };
  }

  return null;
}

export class LyricsView {
  constructor(scrollEl, statusEl, onSeek) {
    this.scrollEl = scrollEl;
    this.statusEl = statusEl;
    this.onSeek = onSeek;
    this.lines = [];
    this.activeIndex = -1;
    this.lineButtons = [];
  }

  setStatus(text) {
    if (this.statusEl) this.statusEl.textContent = text;
  }

  renderLines(lines, statusLabel = 'Synced') {
    this.lines = lines || [];
    this.activeIndex = -1;
    this.lineButtons = [];
    this.scrollEl.innerHTML = '';
    this.setStatus(statusLabel);

    if (!this.lines.length) {
      this.scrollEl.innerHTML = `
        <div class="lyrics-empty">
          Chưa tìm thấy lời bài hát cho bản nhạc này.<br />
          Thử bấm <strong>Tìm lời</strong> hoặc thả bài hát có tên chuẩn hơn nhé!
        </div>`;
      return;
    }

    const frag = document.createDocumentFragment();
    this.lines.forEach((line, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'lyric-line';
      btn.textContent = line.text;
      btn.dataset.index = String(idx);
      btn.addEventListener('click', () => {
        if (typeof this.onSeek === 'function') {
          this.onSeek(line.time);
        }
      });
      this.lineButtons.push(btn);
      frag.appendChild(btn);
    });
    this.scrollEl.appendChild(frag);
  }

  updateTime(currentTime) {
    if (!this.lines.length) return;
    let idx = -1;
    for (let i = 0; i < this.lines.length; i++) {
      if (currentTime >= this.lines[i].time - 0.15) {
        idx = i;
      } else {
        break;
      }
    }

    if (idx === this.activeIndex) return;
    this.activeIndex = idx;

    this.lineButtons.forEach((btn, i) => {
      btn.classList.toggle('active', i === idx);
      btn.classList.toggle('past', i < idx);
    });

    if (idx >= 0 && this.lineButtons[idx]) {
      this.lineButtons[idx].scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }
  }
}
