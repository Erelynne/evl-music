// evl — Original Music & Memory Sanctuary Controller
// Signature Features: Interactive Mood Orb + 3D Flippable Polaroid Song Memory Diary
import { LiveEffectsEngine } from './effects.js';
import { UnifiedAudioEngine } from './audio-engine.js';
import { LyricsView, parseLRC, fetchLRCLibLyrics } from './lyrics.js';
import {
  getSavedYouTubeKey,
  saveYouTubeKey,
  searchYouTubeOfficial,
  searchAudiusOfficial,
  fetchCuratedGenZ,
  resolveFullTrackOnYouTube,
  fetchAudiusTrending,
} from './search.js';
import {
  getSavedSpotifyClientId,
  isSpotifyConnected,
  startSpotifyLogin,
  handleSpotifyCallback,
  getValidSpotifyToken,
  clearSpotifySession,
  searchSpotifyTracks,
  fetchSpotifyLikedTracks,
  playSpotifyUriOnDevice,
  resolveTrackOnSpotify,
  fetchSpotifyArtistGenres,
  searchSpotifyByGenre,
} from './spotify.js';
import {
  loadPlaylists,
  savePlaylists,
  exportLyricsCardPNG,
} from './features.js';

const MEMORIES_STORAGE = 'evl_song_memories_v1';

function loadMemories() {
  try { return JSON.parse(localStorage.getItem(MEMORIES_STORAGE) || '{}'); }
  catch { return {}; }
}

function saveMemories(map) {
  try { localStorage.setItem(MEMORIES_STORAGE, JSON.stringify(map)); }
  catch { /* ignore */ }
}

function makeArtDataUri(c1, c2, label) {
  const svg = `
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600">
    <defs>
      <radialGradient id="g1" cx="25%" cy="22%" r="74%"><stop offset="0%" stop-color="${c1}" /><stop offset="100%" stop-color="#090b14" stop-opacity="0" /></radialGradient>
      <radialGradient id="g2" cx="80%" cy="76%" r="76%"><stop offset="0%" stop-color="${c2}" /><stop offset="100%" stop-color="#090b14" stop-opacity="0" /></radialGradient>
    </defs>
    <rect width="600" height="600" fill="#0d0f1a" />
    <rect width="600" height="600" fill="url(#g1)" />
    <rect width="600" height="600" fill="url(#g2)" />
    <text x="300" y="320" text-anchor="middle" fill="rgba(255,255,255,0.8)" font-family="Georgia,serif" font-style="italic" font-size="52">${label}</text>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

// 4 Mood Orb Quadrants
const MOOD_PROFILES = {
  lofi: {
    id: 'lofi',
    pill: '✦ 2AM Chill',
    titleHtml: 'Bài hát nghe gần đây',
    sub: 'Chạm để nghe tiếp',
    theme: 'starry',
    palette: ['#7b93ff', '#56e0c8', '#c48bff'],
    pos: { x: 24, y: 26 },
    c1: 'lofi',
    c2: 'vpop',
  },
  ballad: {
    id: 'ballad',
    pill: '✦ Suy nhẹ',
    titleHtml: 'Mưa đêm <em>suy nhẹ</em>',
    sub: 'Vũ. • Dương Domic • GREY D • MCK',
    theme: 'rain',
    palette: ['#a78bfa', '#38bdf8', '#f472b6'],
    pos: { x: 76, y: 26 },
    c1: 'ballad',
    c2: 'lofi',
  },
  vpop: {
    id: 'vpop',
    pill: '✦ Yêu đời',
    titleHtml: 'Trong veo <em>yêu đời</em>',
    sub: 'Sơn Tùng • HIEUTHUHAI • Wren Evans • tlinh',
    theme: 'sakura',
    palette: ['#ff7eb3', '#ffd1a9', '#c084fc'],
    pos: { x: 24, y: 74 },
    c1: 'vpop',
    c2: 'kpop',
  },
  usuk: {
    id: 'usuk',
    pill: '✦ Cháy phố',
    titleHtml: 'Năng lượng <em>cháy phố</em>',
    sub: 'Billie Eilish • The Weeknd • ROSÉ • aespa',
    theme: 'aurora',
    palette: ['#34d399', '#6366f1', '#ec4899'],
    pos: { x: 76, y: 74 },
    c1: 'usuk',
    c2: 'kpop',
  },
};

const FALLBACK_TRACKS = [
  {
    id: 'midnight-glass',
    title: 'Midnight Glass',
    artist: 'evl Studio',
    sourceType: 'synth',
    sourceLabel: 'Lossless',
    duration: 144,
    palette: ['#7b93ff', '#56e0c8', '#c48bff'],
    cover: makeArtDataUri('#7b93ff', '#56e0c8', 'evl'),
    lrc: `[00:00.00] Chạm vào tấm Polaroid để lật mặt sau viết kỷ niệm của cậu\n[00:07.00] Kéo Quả cầu Tâm trạng để đổi màu không gian & nhạc phát`,
  },
];

// ---------- State ----------
const state = {
  tracks: [...FALLBACK_TRACKS],
  currentIndex: 0,
  shuffle: false,
  repeat: false,
  likedIds: new Set(),
  memories: loadMemories(), // { [trackId]: { text, stamp, updatedAt } }
  currentMood: 'lofi',
  activeTab: 'home',
  libraryFilter: 'all',
  searchProvider: getSavedYouTubeKey() ? 'youtube' : 'audius',
  preferOfficialAudio: true,
  autoplayInfinite: true,
  playlists: loadPlaylists(),
  activePlaylistId: null,
  sleepEndTime: 0, // ms timestamp
  sleepEndOfTrack: false,
  isSeeking: false,
  sheetOpen: false,
  swipePage: 1, // 0 = Lyrics, 1 = Apple Player, 2 = Up Next Queue
};

let homeTopTracks = [];
let homeGlobalTracks = [];

// ---------- DOM ----------
const dom = {
  canvas: document.getElementById('effects-canvas'),
  bgCover1: document.getElementById('bg-cover-1'),
  views: {
    home: document.getElementById('view-home'),
    library: document.getElementById('view-library'),
    settings: document.getElementById('view-settings'),
  },
  dockItems: [...document.querySelectorAll('.dock-item')],
  dockIndicator: document.getElementById('dock-indicator'),
  // Home Genre Pills (2AM Chill permanent palette)
  homeGenreBtns: [...document.querySelectorAll('[data-home-genre]')],
  searchForm: document.getElementById('search-form'),
  searchInput: document.getElementById('search-input'),
  btnClearSearch: document.getElementById('btn-clear-search'),
  searchResultsSection: document.getElementById('search-results-section'),
  searchResultsTitle: document.getElementById('search-results-title'),
  homeProviderBadge: document.getElementById('home-provider-badge'),
  searchResults: document.getElementById('search-results'),
  homeFeed: document.getElementById('home-feed'),
  recentSection: document.getElementById('recent-section'),
  recentGrid: document.getElementById('recent-grid'),
  tasteSection: document.getElementById('taste-section'),
  tasteSubtitle: document.getElementById('taste-subtitle'),
  tasteCards: document.getElementById('taste-cards'),
  crossfadeBtns: [...document.querySelectorAll('[data-crossfade]')],
  homeRail1Title: document.getElementById('home-rail-1-title'),
  homeRail1Sub: document.getElementById('home-rail-1-sub'),
  homeRail2Title: document.getElementById('home-rail-2-title'),
  homeListTitle: document.getElementById('home-list-title'),
  featuredCards: document.getElementById('featured-cards'),
  globalCards: document.getElementById('global-cards'),
  homeTrackList: document.getElementById('home-track-list'),
  btnHomeShuffle: document.getElementById('btn-home-shuffle'),
  btnQuickAdd: document.getElementById('btn-quick-add'),
  // Library
  btnLibAdd: document.getElementById('btn-lib-add'),
  fileInput: document.getElementById('file-input'),
  folderInput: document.getElementById('folder-input'),
  btnModalFolder: document.getElementById('btn-modal-folder'),
  filterBtns: [...document.querySelectorAll('[data-filter]')],
  libraryTrackList: document.getElementById('library-track-list'),
  // Settings Drill-Down Pages
  settingsMenuPage: document.getElementById('settings-menu-page'),
  settingsPages: {
    audio: document.getElementById('settings-page-audio'),
    effects: document.getElementById('settings-page-effects'),
    sources: document.getElementById('settings-page-sources'),
    sleep: document.getElementById('settings-page-sleep'),
    wrapped: document.getElementById('settings-page-wrapped'),
  },
  settingsOpenBtns: [...document.querySelectorAll('[data-settings-open]')],
  settingsBackBtns: [...document.querySelectorAll('[data-settings-back]')],
  summaryAudio: document.getElementById('summary-audio'),
  summaryEffects: document.getElementById('summary-effects'),
  summarySources: document.getElementById('summary-sources'),
  summarySleep: document.getElementById('summary-sleep'),
  summaryWrapped: document.getElementById('summary-wrapped'),
  chkAutoplay: document.getElementById('chk-autoplay'),
  // Playlists
  playlistsRail: document.getElementById('playlists-rail'),
  btnNewPlaylist: document.getElementById('btn-new-playlist'),
  btnAddToPlaylist: document.getElementById('btn-add-to-playlist'),
  playlistModal: document.getElementById('playlist-modal'),
  btnClosePlModal: document.getElementById('btn-close-pl-modal'),
  plPickerList: document.getElementById('pl-picker-list'),
  plCreateForm: document.getElementById('pl-create-form'),
  plNewName: document.getElementById('pl-new-name'),
  // Sleep Timer (now on Now Playing!) & Wrapped & Share Lyrics
  btnSleepNowPlaying: document.getElementById('btn-sleep-nowplaying'),
  sleepPillLabel: document.getElementById('sleep-pill-label'),
  sleepPopover: document.getElementById('sleep-popover'),
  btnCloseSleep: document.getElementById('btn-close-sleep'),
  sleepCountdownDisplay: document.getElementById('sleep-countdown-display'),
  sleepBtns: [...document.querySelectorAll('[data-sleep-min]')],
  miniProgressFill: document.getElementById('mini-progress-fill'),
  wrappedTopGenre: document.getElementById('wrapped-top-genre'),
  wrappedTotalPlays: document.getElementById('wrapped-total-plays'),
  wrappedTopArtist: document.getElementById('wrapped-top-artist'),
  wrappedTopTracks: document.getElementById('wrapped-top-tracks'),
  btnShareLyrics: document.getElementById('btn-share-lyrics'),
  // Settings Controls
  radiusSlider: document.getElementById('radius-slider'),
  radiusValue: document.getElementById('radius-value'),
  themeCards: [...document.querySelectorAll('[data-theme]')],
  labSrBadge: document.getElementById('lab-sr-badge'),
  eqReadout: document.getElementById('eq-active-readout'),
  eqCurvePath: document.getElementById('eq-curve-path'),
  eqCurveArea: document.getElementById('eq-curve-area'),
  eqCurveDots: document.getElementById('eq-curve-dots'),
  labBtns: [...document.querySelectorAll('[data-eq]')],
  eqSliders: [...document.querySelectorAll('.eq-slider')],
  eqVals: [...document.querySelectorAll('[data-eq-val]')],
  chkLimiter: document.getElementById('chk-limiter'),
  searchProviderBtns: [...document.querySelectorAll('[data-search-provider]')],
  searchProviderHint: document.getElementById('search-provider-hint'),
  ytKeyBox: document.getElementById('yt-key-box'),
  ytKeyDot: document.getElementById('yt-key-dot'),
  ytKeyInput: document.getElementById('yt-key-input'),
  btnSaveYtKey: document.getElementById('btn-save-yt-key'),
  chkOfficialAudio: document.getElementById('chk-official-audio'),
  spKeyDot: document.getElementById('sp-key-dot'),
  spStatusLabel: document.getElementById('sp-status-label'),
  spClientIdInput: document.getElementById('sp-client-id-input'),
  btnSpLogin: document.getElementById('btn-sp-login'),
  spConnectedActions: document.getElementById('sp-connected-actions'),
  btnSpImportLiked: document.getElementById('btn-sp-import-liked'),
  btnSpLogout: document.getElementById('btn-sp-logout'),
  // Mini-Player
  miniOpenBtn: document.getElementById('mini-open-btn'),
  miniCover: document.getElementById('mini-cover'),
  miniTitle: document.getElementById('mini-title'),
  miniArtist: document.getElementById('mini-artist'),
  miniPlayBtn: document.getElementById('mini-play-btn'),
  miniIconPlay: document.getElementById('mini-icon-play'),
  miniIconPause: document.getElementById('mini-icon-pause'),
  miniNextBtn: document.getElementById('mini-next-btn'),
  // Sheet & 3-Way Horizontal Swipe
  sheet: document.getElementById('now-playing-sheet'),
  sheetArtBg1: document.getElementById('sheet-art-bg-1'),
  sheetArtBg2: document.getElementById('sheet-art-bg-2'),
  wavyCanvas: document.getElementById('wavy-scrubber-canvas'),
  btnCloseSheet: document.getElementById('btn-close-sheet'),
  swipeViewport: document.getElementById('swipe-viewport'),
  swipeTrack: document.getElementById('swipe-track'),
  swipeDots: [...document.querySelectorAll('[data-page-dot]')],
  swipeNavBtns: [...document.querySelectorAll('[data-swipe-page]')],
  polaroidCoverImg: document.getElementById('polaroid-cover-img'),
  lyricsCoverMini: document.getElementById('lyrics-cover-mini'),
  lyricsTitleMini: document.getElementById('lyrics-title-mini'),
  lyricsStatus: document.getElementById('lyrics-status'),
  lyricsScroll: document.getElementById('lyrics-scroll'),
  btnRefreshLyrics: document.getElementById('btn-refresh-lyrics'),
  queueCoverMini: document.getElementById('queue-cover-mini'),
  queueCountLabel: document.getElementById('queue-count-label'),
  upNextList: document.getElementById('up-next-list'),
  btnQueueShuffle: document.getElementById('btn-queue-shuffle'),
  btnQualitySheet: document.getElementById('btn-quality-sheet'),
  qualityBtnLabel: document.getElementById('quality-btn-label'),
  btnQualityBadge: document.getElementById('btn-quality-badge'),
  qualityPopover: document.getElementById('quality-popover'),
  qualityPopSr: document.getElementById('quality-pop-sr'),
  honestDot: document.getElementById('honest-dot'),
  honestStatusText: document.getElementById('honest-status-text'),
  qualityOptionsList: document.getElementById('quality-options-list'),
  btnCloseQuality: document.getElementById('btn-close-quality'),
  quickEqBtns: [...document.querySelectorAll('[data-quick-eq]')],
  trackTitle: document.getElementById('track-title'),
  trackArtist: document.getElementById('track-artist'),
  qualityText: document.getElementById('quality-text'),
  seekSlider: document.getElementById('seek-slider'),
  seekFill: document.getElementById('seek-fill'),
  timeCurrent: document.getElementById('time-current'),
  timeTotal: document.getElementById('time-total'),
  volumeSlider: document.getElementById('volume-slider'),
  volumeFill: document.getElementById('volume-fill'),
  btnShuffle: document.getElementById('btn-shuffle'),
  btnPrev: document.getElementById('btn-prev'),
  btnPlay: document.getElementById('btn-play'),
  iconPlay: document.getElementById('icon-play'),
  iconPause: document.getElementById('icon-pause'),
  btnNext: document.getElementById('btn-next'),
  btnLike: document.getElementById('btn-like'),
  btnRepeat: document.getElementById('btn-repeat'),
  btnMute: document.getElementById('btn-mute'),
  // Modal & Misc
  addModal: document.getElementById('add-modal'),
  btnCloseModal: document.getElementById('btn-close-modal'),
  ytModalForm: document.getElementById('yt-modal-form'),
  ytModalInput: document.getElementById('yt-modal-input'),
  btnModalUpload: document.getElementById('btn-modal-upload'),
  dropOverlay: document.getElementById('drop-overlay'),
  toast: document.getElementById('toast'),
};

// ---------- Helpers ----------
function formatTime(sec) {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

let toastTimer = null;
function showToast(msg) {
  dom.toast.textContent = msg;
  dom.toast.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => dom.toast.classList.remove('visible'), 2500);
}

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function extractYouTubeId(url) {
  try {
    const u = new URL(url.trim());
    if (u.hostname.includes('youtu.be')) return u.pathname.slice(1).split('/')[0];
    if (u.searchParams.get('v')) return u.searchParams.get('v');
    const match = u.pathname.match(/\/(shorts|embed)\/([a-zA-Z0-9_-]{11})/);
    if (match) return match[2];
  } catch {
    const m = url.match(/([a-zA-Z0-9_-]{11})/);
    if (m) return m[1];
  }
  return null;
}

function isSoundCloudUrl(url) {
  return /^https?:\/\/(www\.|m\.|on\.)?soundcloud\.com\/.+/i.test((url || '').trim());
}

function applyPalette(palette) {
  const [c1, c2, c3] = palette || ['#7b93ff', '#56e0c8', '#c48bff'];
  document.documentElement.style.setProperty('--accent-1', c1);
  document.documentElement.style.setProperty('--accent-2', c2);
  document.documentElement.style.setProperty('--accent-3', c3);
  effects.setPalette([c1, c2, c3]);
}

function getTodayStamp() {
  const d = new Date();
  return `${String(d.getDate()).padStart(2, '0')} · ${String(d.getMonth() + 1).padStart(2, '0')} · ${String(d.getFullYear()).slice(-2)}`;
}

// ---------- Subsystems ----------
const effects = new LiveEffectsEngine(dom.canvas);

const audio = new UnifiedAudioEngine({
  onPlayState: (playing) => {
    document.body.classList.toggle('is-playing', playing);
    dom.iconPlay.classList.toggle('hidden', playing);
    dom.iconPause.classList.toggle('hidden', !playing);
    dom.miniIconPlay.classList.toggle('hidden', playing);
    dom.miniIconPause.classList.toggle('hidden', !playing);
    effects.setPlaying(playing);
  },
  onDuration: (dur) => {
    dom.timeTotal.textContent = formatTime(dur);
    dom.seekSlider.max = String(dur || 100);
  },
  onTime: (cur, dur) => {
    if (!state.isSeeking) {
      const pct = dur > 0 ? Math.min(100, (cur / dur) * 100) : 0;
      dom.seekSlider.value = String(cur);
      state.progressPct = pct / 100;
      if (dom.miniProgressFill) dom.miniProgressFill.style.width = `${pct}%`;
      dom.timeCurrent.textContent = formatTime(cur);
    }
    lyricsView.updateTime(cur);
  },
  onEnded: (isCrossfade = false) => {
    if (state.sleepEndOfTrack) {
      state.sleepEndOfTrack = false;
      updateSleepUI();
      audio.pause();
      showToast('Hẹn giờ tắt nhạc: Đã dừng sau khi hết bài 🌙');
      return;
    }
    if (state.repeat) { audio.seek(0); audio.play(); }
    else playNext(Boolean(isCrossfade));
  },
  onError: (msg) => showToast(msg),
  onSpotifyReady: () => {
    if (dom.spStatusLabel) dom.spStatusLabel.textContent = 'Spotify Premium sẵn sàng (320k)';
  },
});

const lyricsView = new LyricsView(dom.lyricsScroll, dom.lyricsStatus, (t) => {
  audio.seek(t);
  if (!audio.isPlaying) audio.play();
});

// ---------- 2AM Chill Permanent Palette + Home Genre Switcher ----------
const GENRE_HEADINGS = {
  lofi: { title: 'Bài hát nghe gần đây', sub: 'Chạm để nghe tiếp', c1: 'lofi', c2: 'vpop' },
  vpop: { title: 'V-Pop & Indie Việt', sub: 'Sơn Tùng • HIEUTHUHAI • MCK • tlinh', c1: 'vpop', c2: 'ballad' },
  usuk: { title: 'US-UK Chọn Lọc', sub: 'Billie Eilish • SZA • The Weeknd', c1: 'usuk', c2: 'lofi' },
  kpop: { title: 'K-Pop Hot Hits', sub: 'ROSÉ • JENNIE • aespa • NewJeans', c1: 'kpop', c2: 'usuk' },
  ballad: { title: 'Ballad Việt Suy Nhẹ', sub: 'Vũ. • Dương Domic • GREY D', c1: 'ballad', c2: 'lofi' },
};

function setMoodProfile(genreKey = 'lofi') {
  const cfg = GENRE_HEADINGS[genreKey] || GENRE_HEADINGS.lofi;
  state.currentMood = genreKey;
  dom.homeRail1Title.textContent = cfg.title;
  dom.homeRail1Sub.textContent = cfg.sub;

  // Always keep the beloved 2AM Chill palette (#7b93ff, #56e0c8, #c48bff)
  applyPalette(['#7b93ff', '#56e0c8', '#c48bff']);
  loadMoodFeed(genreKey);
}

dom.homeGenreBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    dom.homeGenreBtns.forEach((b) => {
      b.classList.toggle('active', b === btn);
      b.setAttribute('aria-selected', String(b === btn));
    });
    setMoodProfile(btn.dataset.homeGenre);
  });
});

// ---------- Memory Diary removed (kept clean) ----------
function setPolaroidFlipped() {}
function syncMemoryForCurrentTrack() {}

// ---------- EQ Curve Graph ----------
const DOT_COLORS = ['#ff7eb3', '#fbbf24', '#56e0c8', '#7b93ff', '#c48bff'];

function drawEqCurve(gains) {
  const xs = [20, 85, 150, 215, 280];
  const pts = gains.map((g, i) => ({ x: xs[i], y: 48 - (g / 12) * 36 }));
  let d = `M ${pts[0].x} ${pts[0].y}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const midX = (pts[i].x + pts[i + 1].x) / 2;
    d += ` C ${midX} ${pts[i].y}, ${midX} ${pts[i + 1].y}, ${pts[i + 1].x} ${pts[i + 1].y}`;
  }
  dom.eqCurvePath.setAttribute('d', d);
  dom.eqCurveArea.setAttribute('d', `${d} L 280 92 L 20 92 Z`);
  dom.eqCurveDots.innerHTML = pts.map((p, i) => `<circle cx="${p.x}" cy="${p.y}" r="5" fill="${DOT_COLORS[i]}" stroke="#070811" stroke-width="2" />`).join('');
}

function syncEqSliders(gains, label = 'Custom EQ') {
  gains.forEach((g, idx) => {
    if (dom.eqSliders[idx]) dom.eqSliders[idx].value = String(g);
    if (dom.eqVals[idx]) dom.eqVals[idx].textContent = `${g > 0 ? '+' : ''}${Number(g).toFixed(1)}`;
  });
  dom.eqReadout.textContent = label;
  drawEqCurve(gains);
}

// ---------- 3-Page Horizontal Swipe (0: Lyrics, 1: Apple Player, 2: Up Next Queue) ----------
function setSwipePage(pageIdx) {
  state.swipePage = Math.max(0, Math.min(2, Number(pageIdx)));
  dom.swipeTrack.style.transform = `translateX(-${state.swipePage * 33.3333}%)`;
  dom.swipeDots.forEach((d, i) => d.classList.toggle('active', i === state.swipePage));
  dom.swipeNavBtns.forEach((b) => {
    const active = Number(b.dataset.swipePage) === state.swipePage;
    b.classList.toggle('active', active);
    b.setAttribute('aria-selected', String(active));
  });
}

function renderUpNextQueue() {
  const queueItems = [];
  for (let i = 1; i < state.tracks.length; i++) {
    queueItems.push(state.tracks[(state.currentIndex + i) % state.tracks.length]);
  }
  const extra = homeTopTracks.filter((h) => !state.tracks.some((t) => t.id === h.id));
  const combined = [...queueItems, ...extra];

  dom.queueCountLabel.textContent = `${combined.length} bài chuẩn bị phát`;
  dom.upNextList.innerHTML = '';
  if (!combined.length) {
    dom.upNextList.innerHTML = `<li class="empty-state">Chưa có bài nào tiếp theo.</li>`;
    return;
  }

  combined.forEach((track) => {
    const fallbackCover = makeArtDataUri(track.palette?.[0] || '#7b93ff', track.palette?.[1] || '#56e0c8', 'evl');
    const coverSrc = track.cover || fallbackCover;
    const li = document.createElement('li');
    li.className = 'track-item';
    li.innerHTML = `
      <img class="track-thumb" src="${coverSrc}" alt="" />
      <div class="track-item-info">
        <div class="track-item-title">${escapeHtml(track.title)}</div>
        <div class="track-item-sub">${escapeHtml(track.artist)}</div>
      </div>
      <div class="queue-row-actions">
        <button type="button" class="queue-act-btn" data-q-top title="Đưa lên phát kế tiếp">↑</button>
        <button type="button" class="queue-act-btn" data-q-del title="Bỏ khỏi hàng đợi">✕</button>
      </div>
    `;
    li.addEventListener('click', (e) => {
      if (e.target.closest('button')) return;
      playOrAddTrack(track, true);
    });
    li.querySelector('[data-q-top]').addEventListener('click', (e) => {
      e.stopPropagation();
      const idx = state.tracks.findIndex((t) => t.id === track.id);
      if (idx >= 0) {
        const [moved] = state.tracks.splice(idx, 1);
        const insertAt = Math.min(state.tracks.length, state.currentIndex + 1);
        state.tracks.splice(insertAt, 0, moved);
      } else {
        state.tracks.splice(state.currentIndex + 1, 0, { ...track, cover: coverSrc });
      }
      renderUpNextQueue();
      showToast(`Đã đưa "${track.title}" lên phát kế tiếp!`);
    });
    li.querySelector('[data-q-del]').addEventListener('click', (e) => {
      e.stopPropagation();
      const idx = state.tracks.findIndex((t) => t.id === track.id);
      if (idx >= 0 && idx !== state.currentIndex) {
        state.tracks.splice(idx, 1);
        if (idx < state.currentIndex) state.currentIndex--;
        renderUpNextQueue();
        renderLibraryOnly();
      } else {
        li.remove();
      }
    });
    dom.upNextList.appendChild(li);
  });
}

// ---------- Recently Played (Spotify 2-Column Home Grid) ----------
const RECENT_STORAGE = 'evl_recently_played_v1';
let recentTracks = (() => {
  try { return JSON.parse(localStorage.getItem(RECENT_STORAGE) || '[]'); }
  catch { return []; }
})();

function addToRecentlyPlayed(track) {
  if (!track || track.sourceType === 'synth') return;
  recentTracks = [
    { id: track.id, title: track.title, artist: track.artist, cover: track.cover, sourceType: track.sourceType, sourceLabel: track.sourceLabel, spotifyUri: track.spotifyUri, youtubeId: track.youtubeId, soundcloudUrl: track.soundcloudUrl, url: track.url, duration: track.duration, palette: track.palette },
    ...recentTracks.filter((r) => r.id !== track.id),
  ].slice(0, 6);
  try { localStorage.setItem(RECENT_STORAGE, JSON.stringify(recentTracks)); } catch { /* ignore */ }
  renderRecentlyPlayed();
}

function renderRecentlyPlayed() {
  if (state.currentMood === 'lofi' && recentTracks.length) {
    const combined = [...recentTracks, ...homeTopTracks.filter((h) => !recentTracks.some((r) => r.id === h.id))];
    renderCardRail(dom.featuredCards, combined.slice(0, 10), false);
  }
}

// ---------- OS Media Session API (Windows Lock Screen & Headphone Keys!) ----------
function updateOSMediaSession(track) {
  if (!('mediaSession' in navigator) || !track) return;
  try {
    navigator.mediaSession.metadata = new MediaMetadata({
      title: track.title || 'evl',
      artist: track.artist || 'evl',
      album: 'evl',
      artwork: track.cover ? [{ src: track.cover, sizes: '512x512', type: 'image/jpeg' }] : [],
    });
    navigator.mediaSession.setActionHandler('play', () => audio.play());
    navigator.mediaSession.setActionHandler('pause', () => audio.pause());
    navigator.mediaSession.setActionHandler('previoustrack', () => playPrev());
    navigator.mediaSession.setActionHandler('nexttrack', () => playNext(false));
  } catch { /* ignore */ }
}

function updateHonestAudioStatus() {
  const track = state.tracks[state.currentIndex];
  const src = track?.sourceType || 'synth';
  const eqSupported = src === 'local' || src === 'synth';

  dom.honestDot?.classList.toggle('active', eqSupported);
  dom.qualityOptionsList?.classList.toggle('hidden', !eqSupported);

  if (src === 'local') {
    const label = track.sourceLabel || 'Local Audio';
    dom.qualityPopSr.textContent = `${label} • ${audio.getSampleRateLabel()} DSP`;
    dom.honestStatusText.textContent = `EQ 5 dải tần & Limiter đang hoạt động trực tiếp trên file ${label} gốc của cậu.`;
    dom.qualityBtnLabel.textContent = 'EQ On';
  } else if (src === 'spotify') {
    dom.qualityPopSr.textContent = 'Spotify Premium (AAC 256 kbps • Web SDK)';
    dom.honestStatusText.textContent = 'Đang phát trực tiếp từ tài khoản Spotify Premium của cậu (chất lượng Web Player 256 kbps AAC, trình duyệt khóa EQ ngoài do DRM).';
    dom.qualityBtnLabel.textContent = 'Spotify';
  } else if (src === 'youtube') {
    dom.qualityPopSr.textContent = 'YouTube Stream (~128–160 kbps)';
    dom.honestStatusText.textContent = 'Nhạc YouTube chạy trong iframe chính thức nên trình duyệt khóa không cho EQ can thiệp. Muốn Lossless + EQ thật, cậu kéo thả file FLAC/WAV/MP3 vào nha.';
    dom.qualityBtnLabel.textContent = 'YT Audio';
  } else if (src === 'soundcloud') {
    dom.qualityPopSr.textContent = 'SoundCloud Widget Stream';
    dom.honestStatusText.textContent = 'Nhạc SoundCloud chạy trong widget chính thức nên trình duyệt khóa không cho EQ can thiệp.';
    dom.qualityBtnLabel.textContent = 'SC Audio';
  } else if (src === 'stream') {
    const isAudius = track?.sourceLabel === 'Audius';
    dom.qualityPopSr.textContent = isAudius ? 'Audius Stream (320 kbps MP3)' : 'Preview Stream';
    dom.honestStatusText.textContent = isAudius
      ? 'Audius phát luồng MP3 320 kbps (nét hơn YouTube tiêu chuẩn). EQ hiện chỉ áp dụng cho file nhạc trong máy.'
      : 'Đang phát luồng nghe thử. Dán YouTube Key hoặc thả file máy để nghe trọn bài.';
    dom.qualityBtnLabel.textContent = isAudius ? '320k' : 'Stream';
  } else {
    dom.qualityPopSr.textContent = `Web Audio Synth • ${audio.getSampleRateLabel()}`;
    dom.honestStatusText.textContent = 'EQ 5 dải tần & Limiter đang hoạt động trực tiếp.';
    dom.qualityBtnLabel.textContent = 'EQ On';
  }
}

function syncQualityPreset(preset, label) {
  const gains = audio.applyEqPreset(preset);
  syncEqSliders(gains, label);
  dom.labBtns.forEach((b) => { b.classList.toggle('active', b.dataset.eq === preset); b.setAttribute('aria-checked', String(b.dataset.eq === preset)); });
  dom.quickEqBtns.forEach((b) => { b.classList.toggle('active', b.dataset.quickEq === preset); b.setAttribute('aria-checked', String(b.dataset.quickEq === preset)); });
  updateHonestAudioStatus();
}

function openSheet() {
  state.sheetOpen = true;
  document.body.classList.add('sheet-is-open');
  dom.sheet.classList.add('open');
  dom.sheet.setAttribute('aria-hidden', 'false');
  setSwipePage(1);
  renderUpNextQueue();
}

function closeSheet() {
  state.sheetOpen = false;
  document.body.classList.remove('sheet-is-open');
  dom.sheet.classList.remove('open');
  dom.sheet.setAttribute('aria-hidden', 'true');
  dom.qualityPopover.classList.add('hidden');
  dom.sleepPopover?.classList.add('hidden');
}

function updateDockIndicator() {
  const activeBtn = dom.dockItems.find((b) => b.classList.contains('active'));
  if (!activeBtn || activeBtn.offsetWidth === 0) return;
  dom.dockIndicator.style.width = `${activeBtn.offsetWidth}px`;
  dom.dockIndicator.style.transform = `translateX(${activeBtn.offsetLeft}px)`;
}

function switchTab(tabName) {
  state.activeTab = tabName;
  if (tabName === 'settings') backToSettingsMenu();
  Object.entries(dom.views).forEach(([k, el]) => el.classList.toggle('active', k === tabName));
  dom.dockItems.forEach((btn) => {
    const active = btn.dataset.view === tabName;
    btn.classList.toggle('active', active);
    if (active) btn.setAttribute('aria-current', 'page');
    else btn.removeAttribute('aria-current');
  });
  updateDockIndicator();
}

// ---------- evl Smart Taste Learning Engine (Repeat-Listen + Similar Genre & Artist Discovery) ----------
const TASTE_STORAGE = 'evl_taste_profile_v2';

// Curated similar-vibe artist & genre clusters for instant discovery even without genre tags
const SIMILAR_CLUSTERS = [
  {
    genre: 'V-Pop / Rap Việt',
    artists: ['Dương Domic', 'HIEUTHUHAI', 'RPT MCK', 'tlinh', 'Wren Evans', 'RHYDER', 'GREY D', 'Low G', 'Obito', 'Sơn Tùng M-TP'],
  },
  {
    genre: 'Bedroom Pop / Late Night',
    artists: ['yung kai', 'd4vd', 'Joji', 'beabadoobee', 'keshi', 'dhruv', 'Daniel Caesar', 'Frank Ocean', 'Cigarettes After Sex', 'wave to earth'],
  },
  {
    genre: 'US-UK Pop / R&B',
    artists: ['Billie Eilish', 'SZA', 'The Weeknd', 'Sabrina Carpenter', 'Ariana Grande', 'Lana Del Rey', 'Kendrick Lamar', 'Kali Uchis', 'Tyler, The Creator'],
  },
  {
    genre: 'K-Pop',
    artists: ['ROSÉ', 'JENNIE', 'NewJeans', 'aespa', 'ILLIT', 'LE SSERAFIM', 'Jung Kook', 'KISS OF LIFE', 'BABYMONSTER'],
  },
  {
    genre: 'Indie / Ballad Việt',
    artists: ['Vũ.', 'Hoàng Dũng', 'Ngọt', 'Cá Hồi Hoang', 'Thịnh Suy', 'Đen', 'Hà Anh Tuấn', 'Hòa Minzy', 'Madihu'],
  },
];

function loadTasteProfile() {
  try {
    const raw = JSON.parse(localStorage.getItem(TASTE_STORAGE) || '{}');
    return {
      artists: raw.artists || {},
      genres: raw.genres || {},
      playCounts: raw.playCounts || {},
      playedIds: raw.playedIds || [],
    };
  } catch {
    return { artists: {}, genres: {}, playCounts: {}, playedIds: [] };
  }
}

function saveTasteProfile(p) {
  try { localStorage.setItem(TASTE_STORAGE, JSON.stringify(p)); } catch { /* ignore */ }
}

const tasteProfile = loadTasteProfile();

function findClusterForArtist(artistName) {
  const lower = artistName.toLowerCase();
  return SIMILAR_CLUSTERS.find((c) => c.artists.some((a) => lower.includes(a.toLowerCase()) || a.toLowerCase().includes(lower)));
}

async function recordTaste(track, weight = 1, isRepeatPlay = false) {
  if (!track || track.sourceType === 'synth') return;
  const primaryArtist = String(track.artist || '').split(/[,&•]|feat\.|ft\./i)[0].trim();
  if (!primaryArtist || primaryArtist === 'Artist' || primaryArtist === 'Nhạc của cậu') return;

  // Track repeat play count per track — playing a song repeatedly auto-learns strong preference!
  let bonusWeight = weight;
  if (isRepeatPlay && track.id) {
    const count = (tasteProfile.playCounts[track.id] || 0) + 1;
    tasteProfile.playCounts[track.id] = count;
    if (count >= 2) bonusWeight += 2; // Repeat listen boost!
    if (count >= 3 && !state.likedIds.has(track.id)) {
      bonusWeight += 3; // Played 3+ times -> treated as a strong favorite!
    }
  }

  tasteProfile.artists[primaryArtist] = Math.max(0, (tasteProfile.artists[primaryArtist] || 0) + bonusWeight);

  // Learn genre from our cluster map immediately
  const cluster = findClusterForArtist(primaryArtist);
  if (cluster && bonusWeight > 0) {
    tasteProfile.genres[cluster.genre] = (tasteProfile.genres[cluster.genre] || 0) + bonusWeight;
  }

  // Also learn real Spotify genres asynchronously when connected
  if (track.artistId && bonusWeight > 0 && isSpotifyConnected()) {
    fetchSpotifyArtistGenres(track.artistId).then((spGenres) => {
      spGenres.forEach((g) => {
        tasteProfile.genres[g] = (tasteProfile.genres[g] || 0) + Math.max(1, bonusWeight);
      });
      saveTasteProfile(tasteProfile);
    });
  }

  if (bonusWeight > 0 && track.id && !tasteProfile.playedIds.includes(track.id)) {
    tasteProfile.playedIds.push(track.id);
    if (tasteProfile.playedIds.length > 100) tasteProfile.playedIds.shift();
  }
  saveTasteProfile(tasteProfile);
}

function getTopEntries(obj, limit = 3) {
  return Object.entries(obj || {})
    .filter(([, score]) => score > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([name]) => name);
}

async function refreshPersonalizedShelf() {
  const topArtists = getTopEntries(tasteProfile.artists, 3);
  const topGenres = getTopEntries(tasteProfile.genres, 2);
  if (!topArtists.length || !dom.tasteSection) return;

  dom.tasteSection.classList.remove('hidden');
  dom.tasteSubtitle.textContent = topGenres.length
    ? `Hợp gu ${topGenres.join(' • ')}`
    : `Học từ: ${topArtists.join(', ')}`;

  // Build discovery queries: mix of similar artists (NOT just the same artist!) + learned genres
  const discoveryArtists = new Set();
  topArtists.forEach((a) => {
    const cluster = findClusterForArtist(a);
    if (cluster) {
      // Pick 2 OTHER artists from the same vibe/genre cluster so user discovers similar songs!
      const others = cluster.artists.filter((x) => !a.toLowerCase().includes(x.toLowerCase()));
      others.sort(() => Math.random() - 0.5).slice(0, 2).forEach((o) => discoveryArtists.add(o));
    } else {
      discoveryArtists.add(a);
    }
  });

  const queryList = [...discoveryArtists].slice(0, 3);
  const spGenreToSearch = topGenres.find((g) => !g.includes('/')); // native Spotify genre tag if available

  try {
    const tasks = queryList.map((artist) => {
      if (isSpotifyConnected()) return searchSpotifyTracks(artist).catch(() => []);
      if (getSavedYouTubeKey()) return searchYouTubeOfficial(artist, getSavedYouTubeKey(), true).catch(() => []);
      return Promise.resolve([]);
    });
    if (spGenreToSearch && isSpotifyConnected()) {
      tasks.push(searchSpotifyByGenre(spGenreToSearch).catch(() => []));
    }

    const batches = await Promise.all(tasks);
    const playedSet = new Set(tasteProfile.playedIds || []);
    const recs = [];
    const seen = new Set();

    // Prioritize fresh songs the user hasn't heard yet!
    for (let round = 0; round < 5; round++) {
      for (const list of batches) {
        const item = list[round];
        if (item && !seen.has(item.id) && !playedSet.has(item.id)) {
          seen.add(item.id);
          recs.push(item);
        }
      }
    }

    if (recs.length) {
      renderCardRail(dom.tasteCards, recs.slice(0, 10), false);
    }
  } catch { /* ignore */ }
}

// ---------- Track Selection ----------
async function selectTrack(index, autoPlay = true, shouldOpenSheet = false, isCrossfade = false) {
  if (index < 0 || index >= state.tracks.length) return;
  const prevTrack = state.tracks[state.currentIndex];
  if (prevTrack && audio.isPlaying) {
    if (audio.currentTime > 35) recordTaste(prevTrack, 3, false);
    else if (audio.currentTime > 1 && audio.currentTime < 10) recordTaste(prevTrack, -1, false);
  }

  state.currentIndex = index;
  const track = state.tracks[index];
  if (autoPlay) {
    recordTaste(track, 1, true);
    addToRecentlyPlayed(track);
    refreshPersonalizedShelf();
  }
  updateOSMediaSession(track);

  dom.polaroidCoverImg.src = track.cover;
  dom.miniCover.src = track.cover;
  dom.lyricsCoverMini.src = track.cover;
  if (dom.queueCoverMini) dom.queueCoverMini.src = track.cover;
  dom.bgCover1.src = track.cover;
  if (dom.sheetArtBg1) dom.sheetArtBg1.src = track.cover;
  if (dom.sheetArtBg2) dom.sheetArtBg2.src = track.cover;

  dom.trackTitle.textContent = track.title;
  dom.trackArtist.textContent = track.artist;
  dom.miniTitle.textContent = track.title;
  dom.miniArtist.textContent = track.artist;
  dom.lyricsTitleMini.textContent = track.title;
  dom.qualityText.textContent = track.sourceLabel;

  dom.timeCurrent.textContent = '0:00';
  dom.timeTotal.textContent = formatTime(track.duration);
  dom.seekSlider.value = '0';
  state.progressPct = 0;

  const liked = state.likedIds.has(track.id);
  dom.btnLike.classList.toggle('liked', liked);

  renderLibraryOnly();
  renderUpNextQueue();
  updateHonestAudioStatus();
  audio.loadTrack(track, autoPlay, isCrossfade);
  if (shouldOpenSheet) openSheet();
  await loadLyricsForTrack(track);
}

async function loadLyricsForTrack(track, forceFetch = false) {
  if (track.lrc && !forceFetch) {
    lyricsView.renderLines(parseLRC(track.lrc), 'evl Synced');
    return;
  }
  lyricsView.setStatus('Đang tìm lời...');
  lyricsView.renderLines([], 'Đang tìm lời...');
  try {
    const res = await fetchLRCLibLyrics(track.title, track.sourceType === 'local' ? track.artist : '');
    if (res && res.lines.length) lyricsView.renderLines(res.lines, res.source);
    else lyricsView.renderLines([], 'Chưa có lời');
  } catch {
    lyricsView.renderLines([], 'Không tìm thấy');
  }
}

async function playOrAddTrack(item, openPlayerSheet = true) {
  const fallbackCover = makeArtDataUri(item.palette[0], item.palette[1], 'evl');
  const coverSrc = item.cover || fallbackCover;

  const existingIdx = state.tracks.findIndex((t) => t.id === item.id);
  if (existingIdx >= 0 && state.tracks[existingIdx].sourceType !== 'apple-chart') {
    selectTrack(existingIdx, true, openPlayerSheet);
    return;
  }

  let playable = { ...item, cover: coverSrc };
  if (item.sourceType === 'apple-chart') {
    showToast(`Đang mở "${item.title}"...`);
    let spErr = null;
    // Prioritize Spotify Premium whenever connected!
    if (isSpotifyConnected()) {
      const spRes = await resolveTrackOnSpotify(item.title, item.artist);
      if (spRes?.track) {
        playable = { ...spRes.track, cover: spRes.track.cover || coverSrc };
      } else {
        spErr = spRes?.error;
      }
    }
    if (playable.sourceType === 'apple-chart') {
      const ytId = await resolveFullTrackOnYouTube(item.title, item.artist);
      if (ytId) {
        playable = { ...playable, sourceType: 'youtube', youtubeId: ytId, sourceLabel: 'YouTube Audio' };
      } else if (item.previewUrl) {
        playable = { ...playable, sourceType: 'stream', url: item.previewUrl, sourceLabel: 'Preview 30s' };
        if (spErr) showToast(`${spErr} — đang phát thử 30s`);
        else showToast('Chưa đăng nhập Spotify/YouTube ở địa chỉ 127.0.0.1 — đang phát thử 30s!');
      }
    }
  }

  if (existingIdx >= 0) {
    state.tracks[existingIdx] = playable;
    selectTrack(existingIdx, true, openPlayerSheet);
  } else {
    state.tracks.push(playable);
    selectTrack(state.tracks.length - 1, true, openPlayerSheet);
  }
}

async function playNext(isCrossfade = false) {
  if (state.tracks.length === 0) return;

  // Infinite Autoplay: when reaching the end of the queue (and not shuffling/repeating), auto-fetch a similar track!
  const atEnd = !state.shuffle && state.currentIndex >= state.tracks.length - 1;
  if (atEnd && state.autoplayInfinite) {
    const cur = state.tracks[state.currentIndex];
    const primaryArtist = String(cur?.artist || '').split(/[,&•]|feat\.|ft\./i)[0].trim();
    const cluster = findClusterForArtist(primaryArtist);
    const seedArtist = cluster
      ? cluster.artists[Math.floor(Math.random() * cluster.artists.length)]
      : (primaryArtist || 'lofi');

    try {
      let candidates = [];
      if (isSpotifyConnected()) candidates = await searchSpotifyTracks(seedArtist);
      else if (getSavedYouTubeKey()) candidates = await searchYouTubeOfficial(seedArtist, getSavedYouTubeKey(), true);

      const playedSet = new Set(state.tracks.map((t) => t.id));
      const fresh = candidates.find((c) => !playedSet.has(c.id)) || candidates[0];
      if (fresh) {
        state.tracks.push(fresh);
        renderLibraryOnly();
        selectTrack(state.tracks.length - 1, true, false, isCrossfade);
        showToast(`Autoplay: ${fresh.title}`);
        return;
      }
    } catch { /* fallback to normal wrap */ }
  }

  if (state.tracks.length <= 1) return;
  const nextIdx = state.shuffle ? Math.floor(Math.random() * state.tracks.length) : (state.currentIndex + 1) % state.tracks.length;
  selectTrack(nextIdx, true, false, isCrossfade);
}

function playPrev() {
  if (audio.currentTime > 3) { audio.seek(0); return; }
  selectTrack((state.currentIndex - 1 + state.tracks.length) % state.tracks.length, true);
}

// ---------- Home Feed & Library Rendering ----------
function renderCardRail(container, items, showRank = false) {
  container.innerHTML = '';
  items.forEach((track, idx) => {
    const fallbackCover = makeArtDataUri(track.palette[0], track.palette[1], 'evl');
    const coverSrc = track.cover || fallbackCover;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'featured-card';
    btn.innerHTML = `
      ${showRank ? `<span class="featured-card-rank">#${idx + 1}</span>` : ''}
      <img src="${coverSrc}" alt="" />
      <strong>${escapeHtml(track.title)}</strong>
      <span>${escapeHtml(track.artist)}</span>
    `;
    btn.addEventListener('click', () => playOrAddTrack(track, true));
    container.appendChild(btn);
  });
}

function renderTrackListInto(container, items, onPick) {
  container.innerHTML = '';
  items.forEach((track, idx) => {
    const fallbackCover = makeArtDataUri(track.palette[0], track.palette[1], 'evl');
    const coverSrc = track.cover || fallbackCover;
    const li = document.createElement('li');
    li.className = `track-item${state.tracks[state.currentIndex]?.id === track.id ? ' active' : ''}`;
    li.tabIndex = 0;
    li.setAttribute('role', 'button');
    li.innerHTML = `
      <img class="track-thumb" src="${coverSrc}" alt="" />
      <div class="track-item-info">
        <div class="track-item-title">${escapeHtml(track.title)}</div>
        <div class="track-item-sub">${escapeHtml(track.artist)}</div>
      </div>
      <span class="track-tag">${track.duration ? formatTime(track.duration) : escapeHtml(track.sourceLabel)}</span>
    `;
    const activate = () => onPick(track, idx);
    li.addEventListener('click', activate);
    li.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); activate(); } });
    container.appendChild(li);
  });
}

function renderLibraryOnly() {
  renderPlaylistsRail();

  let filtered = state.tracks;
  if (state.activePlaylistId) {
    const pl = state.playlists.find((p) => p.id === state.activePlaylistId);
    const ids = new Set(pl?.trackIds || []);
    filtered = state.tracks.filter((t) => ids.has(t.id));
  } else {
    filtered = state.tracks.filter((track) => {
      if (state.libraryFilter === 'liked') return state.likedIds.has(track.id);
      if (state.libraryFilter === 'spotify') return track.sourceType === 'spotify';
      if (state.libraryFilter === 'soundcloud') return track.sourceType === 'soundcloud';
      if (state.libraryFilter === 'youtube') return track.sourceType === 'youtube';
      if (state.libraryFilter === 'local') return track.sourceType === 'local';
      return true;
    });
  }

  if (!filtered.length) {
    dom.libraryTrackList.innerHTML = state.activePlaylistId
      ? `<li class="empty-state">Playlist này chưa có bài nào.<br />Mở 1 bài hát rồi bấm dấu <strong>+</strong> cạnh nút tim để thêm vào đây nha!</li>`
      : `<li class="empty-state">Chưa có bài nào trong mục này.<br />Bấm <strong>+ Thêm nhạc</strong> hoặc tìm bài ở Trang chủ nha!</li>`;
    return;
  }

  renderTrackListInto(dom.libraryTrackList, filtered, (t) => {
    const realIdx = state.tracks.findIndex((x) => x.id === t.id);
    if (realIdx >= 0) selectTrack(realIdx, true, true);
  });
}

// ---------- Custom Playlists ----------
function renderPlaylistsRail() {
  if (!dom.playlistsRail) return;
  dom.playlistsRail.innerHTML = '';

  const allCard = document.createElement('button');
  allCard.type = 'button';
  allCard.className = `pl-card${!state.activePlaylistId ? ' active' : ''}`;
  allCard.innerHTML = `<strong>Tất cả nhạc</strong><span>${state.tracks.length} bài</span>`;
  allCard.addEventListener('click', () => { state.activePlaylistId = null; renderLibraryOnly(); });
  dom.playlistsRail.appendChild(allCard);

  state.playlists.forEach((pl) => {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = `pl-card${state.activePlaylistId === pl.id ? ' active' : ''}`;
    card.innerHTML = `<strong>${escapeHtml(pl.name)}</strong><span>${pl.trackIds.length} bài</span>`;
    card.addEventListener('click', () => {
      state.activePlaylistId = state.activePlaylistId === pl.id ? null : pl.id;
      renderLibraryOnly();
    });
    dom.playlistsRail.appendChild(card);
  });
}

function openPlaylistPicker(createOnly = false) {
  dom.playlistModal.classList.remove('hidden');
  renderPlaylistPickerList(createOnly);
  if (createOnly) setTimeout(() => dom.plNewName.focus(), 60);
}

function closePlaylistPicker() {
  dom.playlistModal.classList.add('hidden');
}

function renderPlaylistPickerList(createOnly = false) {
  const curTrack = state.tracks[state.currentIndex];
  dom.plPickerList.innerHTML = '';
  if (createOnly || !state.playlists.length) {
    dom.plPickerList.innerHTML = `<p class="card-sub" style="padding:0.25rem 0;">Tạo playlist đầu tiên của cậu bên dưới nhé!</p>`;
    return;
  }
  state.playlists.forEach((pl) => {
    const has = curTrack && pl.trackIds.includes(curTrack.id);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `quality-opt${has ? ' active' : ''}`;
    btn.innerHTML = `<strong>${escapeHtml(pl.name)}</strong><span>${has ? 'Đã có trong playlist (bấm để bỏ)' : `${pl.trackIds.length} bài • bấm để thêm`}</span>`;
    btn.addEventListener('click', () => {
      if (!curTrack) return;
      if (has) pl.trackIds = pl.trackIds.filter((id) => id !== curTrack.id);
      else pl.trackIds.push(curTrack.id);
      savePlaylists(state.playlists);
      renderLibraryOnly();
      showToast(has ? `Đã bỏ khỏi "${pl.name}"` : `Đã thêm vào "${pl.name}"`);
      closePlaylistPicker();
    });
    dom.plPickerList.appendChild(btn);
  });
}

// ---------- Sleep Timer ----------
let sleepInterval = null;

function updateSleepUI() {
  if (state.sleepEndOfTrack) {
    if (dom.sleepCountdownDisplay) dom.sleepCountdownDisplay.textContent = 'Tắt sau bài này';
    if (dom.sleepPillLabel) { dom.sleepPillLabel.textContent = '1 bài'; dom.sleepPillLabel.classList.remove('hidden'); }
    dom.btnSleepNowPlaying?.classList.add('active');
    return;
  }
  if (!state.sleepEndTime) {
    if (dom.sleepCountdownDisplay) dom.sleepCountdownDisplay.textContent = 'Đang tắt';
    if (dom.sleepPillLabel) dom.sleepPillLabel.classList.add('hidden');
    dom.btnSleepNowPlaying?.classList.remove('active');
    return;
  }
  const remSec = Math.max(0, Math.ceil((state.sleepEndTime - Date.now()) / 1000));
  const short = formatTime(remSec);
  if (dom.sleepCountdownDisplay) dom.sleepCountdownDisplay.textContent = `Còn ${short}`;
  if (dom.sleepPillLabel) { dom.sleepPillLabel.textContent = short; dom.sleepPillLabel.classList.remove('hidden'); }
  dom.btnSleepNowPlaying?.classList.add('active');
}

function setSleepTimer(minutes) {
  clearInterval(sleepInterval);
  sleepInterval = null;
  state.sleepEndTime = 0;
  state.sleepEndOfTrack = false;

  if (minutes === -1) {
    state.sleepEndOfTrack = true;
    showToast('Hẹn giờ tắt: sẽ dừng khi hết bài này 🌙');
  } else if (minutes > 0) {
    state.sleepEndTime = Date.now() + minutes * 60 * 1000;
    showToast(`Hẹn giờ tắt nhạc sau ${minutes} phút 🌙`);
    sleepInterval = setInterval(() => {
      const rem = state.sleepEndTime - Date.now();
      if (rem <= 0) {
        clearInterval(sleepInterval);
        sleepInterval = null;
        state.sleepEndTime = 0;
        audio.pause();
        updateSleepUI();
        showToast('Hết giờ hẹn — chúc cậu ngủ ngon 🌙');
      } else {
        if (rem < 5000) audio.applyEffectiveVolume(audio.volume * (rem / 5000));
        updateSleepUI();
      }
    }, 1000);
  } else {
    showToast('Đã tắt hẹn giờ');
  }
  updateSleepUI();
}

// ---------- evl Wrapped Stats ----------
function renderWrappedStats() {
  const totalPlays = Object.values(tasteProfile.playCounts || {}).reduce((a, b) => a + b, 0);
  const topArtists = getTopEntries(tasteProfile.artists, 3);
  const topGenres = getTopEntries(tasteProfile.genres, 2);

  if (dom.wrappedTotalPlays) dom.wrappedTotalPlays.textContent = String(totalPlays);
  if (dom.wrappedTopArtist) dom.wrappedTopArtist.textContent = topArtists[0] || 'Chưa có';
  if (dom.wrappedTopGenre) dom.wrappedTopGenre.textContent = topGenres[0] || 'Đêm muộn 2AM';
  if (dom.summaryWrapped) dom.summaryWrapped.textContent = totalPlays > 0 ? `${totalPlays} lượt nghe • ${topArtists[0] || 'evl'}` : 'Thống kê gu nghe của cậu';

  const topTrackEntries = Object.entries(tasteProfile.playCounts || {})
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([id, count]) => {
      const found = state.tracks.find((t) => t.id === id);
      return found ? { ...found, sourceLabel: `${count} lượt` } : null;
    })
    .filter(Boolean);

  if (!dom.wrappedTopTracks) return;
  if (!topTrackEntries.length) {
    dom.wrappedTopTracks.innerHTML = `<li class="empty-state">Nghe vài bài để evl bắt đầu thống kê gu nhạc của cậu nhé!</li>`;
    return;
  }
  renderTrackListInto(dom.wrappedTopTracks, topTrackEntries, (t) => {
    const idx = state.tracks.findIndex((x) => x.id === t.id);
    if (idx >= 0) selectTrack(idx, true, true);
  });
}

async function loadMoodFeed(moodKey = 'lofi') {
  const profile = GENRE_HEADINGS[moodKey] || GENRE_HEADINGS.lofi;
  const skel = '<div class="skeleton-card"></div>'.repeat(4);
  dom.featuredCards.innerHTML = skel;
  dom.globalCards.innerHTML = skel;

  try {
    const [rail1, rail2] = await Promise.all([
      fetchCuratedGenZ(profile.c1),
      fetchCuratedGenZ(profile.c2),
    ]);
    homeTopTracks = rail1;
    homeGlobalTracks = rail2;
    const firstRail = moodKey === 'lofi' && recentTracks.length
      ? [...recentTracks, ...rail1.filter((h) => !recentTracks.some((r) => r.id === h.id))]
      : rail1;
    renderCardRail(dom.featuredCards, firstRail.slice(0, 10), moodKey !== 'lofi');
    renderCardRail(dom.globalCards, rail2.slice(0, 10), false);
    renderTrackListInto(dom.homeTrackList, [...rail1.slice(0, 5), ...rail2.slice(0, 5)], (t) => playOrAddTrack(t, true));

    if (state.tracks[0]?.id === 'midnight-glass' && !audio.isPlaying && rail1[0]) {
      dom.miniCover.src = rail1[0].cover;
      dom.miniTitle.textContent = rail1[0].title;
      dom.miniArtist.textContent = rail1[0].artist;
      dom.bgCover1.src = rail1[0].cover;
    }
  } catch {
    renderCardRail(dom.featuredCards, state.tracks, false);
    renderCardRail(dom.globalCards, state.tracks, false);
  }
}

// ---------- Search & Importers ----------
function syncSearchSettingsUI() {
  const hasKey = Boolean(getSavedYouTubeKey());
  const spConn = isSpotifyConnected();
  const spCid = getSavedSpotifyClientId();

  dom.ytKeyDot.classList.toggle('connected', hasKey);
  if (hasKey && !dom.ytKeyInput.value) dom.ytKeyInput.value = getSavedYouTubeKey();

  if (dom.spKeyDot) dom.spKeyDot.classList.toggle('connected', spConn);
  if (spCid && dom.spClientIdInput && !dom.spClientIdInput.value) dom.spClientIdInput.value = spCid;
  if (dom.spStatusLabel) dom.spStatusLabel.textContent = spConn ? 'Đã kết nối Spotify Premium' : 'Chưa kết nối';
  if (dom.spConnectedActions) dom.spConnectedActions.classList.toggle('hidden', !spConn);
  if (dom.btnSpLogin) dom.btnSpLogin.textContent = spConn ? 'Kết nối lại' : 'Đăng nhập';

  dom.searchProviderBtns.forEach((b) => b.classList.toggle('active', b.dataset.searchProvider === state.searchProvider));
  dom.homeProviderBadge.textContent =
    state.searchProvider === 'spotify' ? 'Spotify' : state.searchProvider === 'youtube' ? 'YouTube' : 'Audius';

  dom.searchProviderHint.textContent =
    state.searchProvider === 'spotify'
      ? (spConn ? 'Spotify Premium (320 kbps) đã sẵn sàng' : 'Đăng nhập Spotify Premium bên dưới')
      : state.searchProvider === 'youtube'
        ? (hasKey ? 'YouTube API đã kết nối' : 'Chưa lưu YouTube API Key')
        : 'Audius miễn phí (320 kbps, không cần key)';

  if (dom.summarySources) {
    dom.summarySources.textContent = spConn ? 'Spotify 320k • YouTube • SoundCloud' : 'YouTube • SoundCloud • Audius';
  }
}

function clearSearch() {
  dom.searchInput.value = '';
  dom.btnClearSearch.classList.add('hidden');
  dom.searchResultsSection.classList.add('hidden');
  dom.homeFeed.classList.remove('hidden');
}

async function handleSoundCloudUrl(url) {
  const cleanUrl = url.trim();
  showToast('Đang tải bài từ SoundCloud...');
  let title = 'SoundCloud Track';
  let artist = 'SoundCloud';
  let cover = '';
  try {
    const res = await fetch(`https://soundcloud.com/oembed?format=json&url=${encodeURIComponent(cleanUrl)}`);
    if (res.ok) { const data = await res.json(); title = data.title || title; artist = data.author_name || artist; cover = data.thumbnail_url || ''; }
  } catch { /* fallback */ }
  state.tracks.push({
    id: `sc-${Date.now()}`, title, artist, sourceType: 'soundcloud', sourceLabel: 'SoundCloud',
    soundcloudUrl: cleanUrl, duration: 0, palette: ['#ff5500', '#ff8800', '#ff3366'],
    cover: cover || makeArtDataUri('#ff5500', '#ff8800', 'SC'),
  });
  selectTrack(state.tracks.length - 1, true, true);
  closeModal();
}

async function handleYouTubeUrl(url) {
  const videoId = extractYouTubeId(url);
  if (!videoId) { showToast('Link YouTube chưa đúng!'); return; }
  let title = 'YouTube Track';
  let artist = 'YouTube';
  let cover = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
  try {
    const res = await fetch(`https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${videoId}&format=json`);
    if (res.ok) { const data = await res.json(); title = data.title || title; artist = data.author_name || artist; if (data.thumbnail_url) cover = data.thumbnail_url; }
  } catch { /* fallback */ }
  state.tracks.push({
    id: `yt-${videoId}-${Date.now()}`, title, artist, sourceType: 'youtube', sourceLabel: 'YouTube',
    youtubeId: videoId, duration: 0, palette: ['#7b93ff', '#56e0c8', '#c48bff'], cover,
  });
  selectTrack(state.tracks.length - 1, true, true);
  closeModal();
}

async function handleAnyLink(url) {
  const clean = (url || '').trim();
  if (isSoundCloudUrl(clean)) { await handleSoundCloudUrl(clean); return true; }
  if (/youtu\.be|youtube\.com/i.test(clean)) { await handleYouTubeUrl(clean); return true; }
  return false;
}

function handleLocalFiles(fileList) {
  const files = [...fileList].filter((f) => f.type.startsWith('audio/') || /\.(mp3|flac|wav|m4a|ogg|aac)$/i.test(f.name));
  if (!files.length) { showToast('Chọn file MP3, FLAC, WAV...'); return; }
  const firstIdx = state.tracks.length;
  files.forEach((file, i) => {
    const clean = file.name.replace(/\.[^/.]+$/, '');
    const parts = clean.split(' - ');
    const artist = parts.length > 1 ? parts[0].trim() : 'Nhạc của cậu';
    const title = parts.length > 1 ? parts.slice(1).join(' - ').trim() : clean;
    const ext = (file.name.split('.').pop() || 'AUDIO').toUpperCase();
    state.tracks.push({
      id: `local-${Date.now()}-${i}`, title, artist, sourceType: 'local',
      sourceLabel: ext === 'FLAC' || ext === 'WAV' ? `${ext} Lossless` : ext,
      url: URL.createObjectURL(file), duration: 0, palette: ['#7b93ff', '#56e0c8', '#c48bff'],
      cover: makeArtDataUri('#7b93ff', '#56e0c8', ext),
    });
  });
  selectTrack(firstIdx, true, true);
  closeModal();
  showToast(`Đã thêm ${files.length} bài hát!`);
}

function openModal() { dom.addModal.classList.remove('hidden'); }
function closeModal() { dom.addModal.classList.add('hidden'); }

// ---------- Events ----------
dom.dockItems.forEach((btn) => btn.addEventListener('click', () => switchTab(btn.dataset.view)));
window.addEventListener('resize', () => requestAnimationFrame(updateDockIndicator));
const dockEl = document.querySelector('.floating-dock');
if (dockEl && typeof ResizeObserver !== 'undefined') new ResizeObserver(() => requestAnimationFrame(updateDockIndicator)).observe(dockEl);
if (document.fonts?.ready) document.fonts.ready.then(() => requestAnimationFrame(updateDockIndicator));

dom.searchInput.addEventListener('input', () => {
  const hasVal = dom.searchInput.value.trim().length > 0;
  dom.btnClearSearch.classList.toggle('hidden', !hasVal);
  if (!hasVal) clearSearch();
});
dom.btnClearSearch.addEventListener('click', clearSearch);

dom.searchForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const q = dom.searchInput.value.trim();
  if (!q) return;
  if (await handleAnyLink(q)) { clearSearch(); return; }
  dom.homeFeed.classList.add('hidden');
  dom.searchResultsSection.classList.remove('hidden');
  dom.searchResultsTitle.textContent = `Kết quả cho "${q}"`;
  dom.searchResults.innerHTML = `<li class="empty-state">Đang tìm "${escapeHtml(q)}"...</li>`;
  try {
    let items = [];
    if (state.searchProvider === 'spotify') {
      items = await searchSpotifyTracks(q);
    } else if (state.searchProvider === 'youtube') {
      items = await searchYouTubeOfficial(q, getSavedYouTubeKey(), state.preferOfficialAudio);
    } else {
      items = await searchAudiusOfficial(q);
    }
    if (!items.length) { dom.searchResults.innerHTML = `<li class="empty-state">Không tìm thấy bài nào.</li>`; return; }
    renderTrackListInto(dom.searchResults, items, (t) => playOrAddTrack(t, true));
  } catch (err) {
    const msg = err.message === 'MISSING_SPOTIFY_AUTH'
      ? 'Chưa đăng nhập Spotify! Vào Cài đặt → Nguồn nhạc & API để đăng nhập Spotify Premium nhé.'
      : err.message === 'MISSING_YT_KEY'
        ? 'Vào Cài đặt để dán YouTube API Key hoặc chọn Spotify / Audius nhé!'
        : err.message;
    dom.searchResults.innerHTML = `<li class="empty-state">${escapeHtml(msg)}</li>`;
  }
});

// Settings Drill-Down Navigation
function openSettingsSubpage(name) {
  if (name === 'wrapped') renderWrappedStats();
  if (name === 'sleep') updateSleepUI();
  dom.settingsMenuPage?.classList.remove('active');
  Object.entries(dom.settingsPages).forEach(([k, el]) => el?.classList.toggle('active', k === name));
}

function backToSettingsMenu() {
  Object.values(dom.settingsPages).forEach((el) => el?.classList.remove('active'));
  dom.settingsMenuPage?.classList.add('active');
}

dom.settingsOpenBtns.forEach((btn) => btn.addEventListener('click', () => openSettingsSubpage(btn.dataset.settingsOpen)));
dom.settingsBackBtns.forEach((btn) => btn.addEventListener('click', backToSettingsMenu));

// Settings Controls
dom.radiusSlider.addEventListener('input', () => {
  const px = `${dom.radiusSlider.value}px`;
  document.documentElement.style.setProperty('--cover-radius', px);
  dom.radiusValue.textContent = px;
  const activeTheme = document.querySelector('.theme-pill.active span:last-child')?.textContent || 'Starry';
  if (dom.summaryEffects) dom.summaryEffects.textContent = `${activeTheme} • Bo góc ${px}`;
});
dom.themeCards.forEach((card) => card.addEventListener('click', () => {
  effects.setTheme(card.dataset.theme);
  dom.themeCards.forEach((c) => { c.classList.toggle('active', c === card); c.setAttribute('aria-checked', String(c === card)); });
  const label = card.querySelector('span:last-child')?.textContent || card.dataset.theme;
  if (dom.summaryEffects) dom.summaryEffects.textContent = `${label} • Bo góc ${dom.radiusSlider.value}px`;
}));
dom.labBtns.forEach((btn) => btn.addEventListener('click', () => {
  const gains = audio.applyEqPreset(btn.dataset.eq);
  syncEqSliders(gains, btn.textContent.trim());
  dom.labBtns.forEach((b) => { b.classList.toggle('active', b === btn); b.setAttribute('aria-checked', String(b === btn)); });
  if (dom.summaryAudio) dom.summaryAudio.textContent = `${btn.textContent.trim()} • ${audio.getSampleRateLabel()} DSP`;
}));
dom.eqSliders.forEach((slider) => slider.addEventListener('input', () => {
  audio.setEqBand(Number(slider.dataset.eqBand), parseFloat(slider.value));
  syncEqSliders(audio.eqGains, 'Custom EQ');
  dom.labBtns.forEach((b) => b.classList.remove('active'));
}));
dom.chkLimiter.addEventListener('change', () => audio.setLimiter(dom.chkLimiter.checked));
dom.searchProviderBtns.forEach((btn) => btn.addEventListener('click', () => { state.searchProvider = btn.dataset.searchProvider; syncSearchSettingsUI(); }));
dom.btnSaveYtKey.addEventListener('click', () => { saveYouTubeKey(dom.ytKeyInput.value); syncSearchSettingsUI(); showToast('Đã lưu YouTube API Key!'); });
dom.chkOfficialAudio.addEventListener('change', () => { state.preferOfficialAudio = dom.chkOfficialAudio.checked; });

// Spotify Premium Auth & Liked Songs Importer
dom.btnSpLogin?.addEventListener('click', async () => {
  try {
    await startSpotifyLogin(dom.spClientIdInput?.value);
  } catch (err) {
    showToast(err.message);
  }
});

dom.btnSpLogout?.addEventListener('click', () => {
  clearSpotifySession();
  syncSearchSettingsUI();
  showToast('Đã đăng xuất Spotify.');
});

dom.btnSpImportLiked?.addEventListener('click', async () => {
  try {
    showToast('Đang nạp nhạc đã thích từ Spotify...');
    const liked = await fetchSpotifyLikedTracks();
    let added = 0;
    liked.forEach((t) => {
      if (!state.tracks.some((x) => x.id === t.id)) {
        state.tracks.push(t);
        added++;
      }
    });
    renderLibraryOnly();
    showToast(`Đã nạp ${added} bài yêu thích từ Spotify vào Thư viện!`);
  } catch (err) {
    showToast(err.message);
  }
});

// Sheet, Drag-to-Dismiss & Player Controls
dom.miniOpenBtn.addEventListener('click', () => {
  if (homeTopTracks.length && state.tracks[state.currentIndex]?.id === 'midnight-glass' && !audio.isPlaying) playOrAddTrack(homeTopTracks[0], true);
  else openSheet();
});
dom.miniPlayBtn.addEventListener('click', () => {
  if (homeTopTracks.length && state.tracks[state.currentIndex]?.id === 'midnight-glass' && !audio.isPlaying) playOrAddTrack(homeTopTracks[0], false);
  else audio.togglePlay();
});
dom.btnCloseSheet.addEventListener('click', closeSheet);

// Horizontal 3-Way Swipe Gesture + Vertical Swipe-Down-to-Close
let gestureMode = null; // 'h' | 'v' | null
let gStartX = 0;
let gStartY = 0;
let gDeltaX = 0;
let gDeltaY = 0;

dom.sheet.addEventListener('pointerdown', (e) => {
  if (!state.sheetOpen || e.target.closest('button, input, .quality-popover')) return;
  gestureMode = null;
  gStartX = e.clientX;
  gStartY = e.clientY;
  gDeltaX = 0;
  gDeltaY = 0;
});

window.addEventListener('pointermove', (e) => {
  if (!state.sheetOpen || gStartX === 0 && gStartY === 0) return;
  const dx = e.clientX - gStartX;
  const dy = e.clientY - gStartY;

  if (!gestureMode && (Math.abs(dx) > 10 || Math.abs(dy) > 10)) {
    gestureMode = Math.abs(dx) > Math.abs(dy) ? 'h' : 'v';
    if (gestureMode === 'h') dom.swipeTrack.classList.add('dragging');
    if (gestureMode === 'v' && dy > 0 && !e.target.closest('.lyrics-scroll, .queue-scroll')) {
      dom.sheet.classList.add('dragging');
    } else if (gestureMode === 'v') {
      gestureMode = 'scroll';
    }
  }

  if (gestureMode === 'h') {
    gDeltaX = dx;
    const width = dom.swipeViewport.clientWidth || 390;
    const basePx = -state.swipePage * width;
    const clamped = Math.max(-2 * width - 40, Math.min(40, basePx + dx));
    dom.swipeTrack.style.transform = `translateX(${clamped}px)`;
  } else if (gestureMode === 'v') {
    gDeltaY = Math.max(0, dy);
    const p = Math.min(1, gDeltaY / 380);
    dom.sheet.style.transform = `translateY(${gDeltaY}px) scale(${1 - p * 0.04})`;
  }
});

window.addEventListener('pointerup', () => {
  if (gestureMode === 'h') {
    dom.swipeTrack.classList.remove('dragging');
    if (gDeltaX > 65 && state.swipePage > 0) setSwipePage(state.swipePage - 1); // Swipe right -> Lyrics
    else if (gDeltaX < -65 && state.swipePage < 2) setSwipePage(state.swipePage + 1); // Swipe left -> Up Next
    else setSwipePage(state.swipePage);
  } else if (gestureMode === 'v') {
    dom.sheet.classList.remove('dragging');
    dom.sheet.style.transform = '';
    if (gDeltaY > 110) closeSheet();
  }
  gestureMode = null;
  gStartX = 0;
  gStartY = 0;
});

dom.swipeNavBtns.forEach((btn) => btn.addEventListener('click', () => setSwipePage(Number(btn.dataset.swipePage))));

// Quick Quality Popover inside Now Playing
const toggleQualityPop = (e) => {
  e?.stopPropagation();
  dom.qualityPopover.classList.toggle('hidden');
};
dom.btnQualitySheet.addEventListener('click', toggleQualityPop);
dom.btnQualityBadge.addEventListener('click', toggleQualityPop);
dom.btnCloseQuality.addEventListener('click', () => dom.qualityPopover.classList.add('hidden'));

dom.quickEqBtns.forEach((btn) => btn.addEventListener('click', () => {
  const preset = btn.dataset.quickEq;
  const label = btn.querySelector('strong').textContent;
  syncQualityPreset(preset, label);
  showToast(`Chất lượng âm thanh: ${label}`);
  dom.qualityPopover.classList.add('hidden');
}));

dom.btnQueueShuffle.addEventListener('click', () => {
  state.shuffle = !state.shuffle;
  dom.btnShuffle.classList.toggle('active', state.shuffle);
  showToast(state.shuffle ? 'Đã bật trộn danh sách phát' : 'Đã tắt trộn bài');
});

dom.volumeSlider.addEventListener('input', () => {
  const v = parseFloat(dom.volumeSlider.value);
  audio.setMuted(false);
  audio.setVolume(v);
  dom.volumeFill.style.width = `${v * 100}%`;
});

dom.btnRefreshLyrics.addEventListener('click', () => { const t = state.tracks[state.currentIndex]; if (t) loadLyricsForTrack(t, true); });
dom.btnPlay.addEventListener('click', () => audio.togglePlay());
dom.btnNext.addEventListener('click', playNext);
dom.miniNextBtn.addEventListener('click', playNext);
dom.btnPrev.addEventListener('click', playPrev);
dom.btnHomeShuffle.addEventListener('click', () => { if (homeTopTracks.length) playOrAddTrack(homeTopTracks[Math.floor(Math.random() * homeTopTracks.length)], true); });
dom.btnShuffle.addEventListener('click', () => { state.shuffle = !state.shuffle; dom.btnShuffle.classList.toggle('active', state.shuffle); });
dom.btnRepeat.addEventListener('click', () => { state.repeat = !state.repeat; dom.btnRepeat.classList.toggle('active', state.repeat); });
dom.btnMute.addEventListener('click', () => { audio.setMuted(!audio.muted); dom.btnMute.classList.toggle('active', audio.muted); });
dom.btnLike.addEventListener('click', () => {
  const track = state.tracks[state.currentIndex];
  if (!track) return;
  if (state.likedIds.has(track.id)) state.likedIds.delete(track.id);
  else {
    state.likedIds.add(track.id);
    recordTaste(track, 5);
    refreshPersonalizedShelf();
  }
  dom.btnLike.classList.toggle('liked', state.likedIds.has(track.id));
  renderLibraryOnly();
});

// Smooth Mix / Crossfade & Autoplay & Sleep Timer & Playlists & Share Lyrics
dom.crossfadeBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    const sec = Number(btn.dataset.crossfade);
    audio.setCrossfade(sec);
    dom.crossfadeBtns.forEach((b) => b.classList.toggle('active', b === btn));
    showToast(sec > 0 ? `Mix chuyển bài mượt: ${sec} giây` : 'Đã tắt Mix chuyển bài');
  });
});

dom.chkAutoplay?.addEventListener('change', () => {
  state.autoplayInfinite = dom.chkAutoplay.checked;
  showToast(state.autoplayInfinite ? 'Đã bật Autoplay phát vô tận ♾️' : 'Đã tắt Autoplay');
});

dom.btnSleepNowPlaying?.addEventListener('click', (e) => {
  e.stopPropagation();
  dom.qualityPopover.classList.add('hidden');
  dom.sleepPopover?.classList.toggle('hidden');
});
dom.btnCloseSleep?.addEventListener('click', () => dom.sleepPopover?.classList.add('hidden'));

dom.sleepBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    const min = Number(btn.dataset.sleepMin);
    dom.sleepBtns.forEach((b) => b.classList.toggle('active', b === btn));
    setSleepTimer(min);
    dom.sleepPopover?.classList.add('hidden');
  });
});

dom.btnNewPlaylist?.addEventListener('click', () => openPlaylistPicker(true));
dom.btnAddToPlaylist?.addEventListener('click', () => openPlaylistPicker(false));
dom.btnClosePlModal?.addEventListener('click', closePlaylistPicker);
dom.playlistModal?.addEventListener('click', (e) => { if (e.target === dom.playlistModal) closePlaylistPicker(); });

dom.plCreateForm?.addEventListener('submit', (e) => {
  e.preventDefault();
  const name = dom.plNewName.value.trim();
  if (!name) return;
  const curTrack = state.tracks[state.currentIndex];
  const pl = {
    id: `pl-${Date.now()}`,
    name,
    trackIds: curTrack && state.sheetOpen ? [curTrack.id] : [],
  };
  state.playlists.unshift(pl);
  savePlaylists(state.playlists);
  dom.plNewName.value = '';
  renderLibraryOnly();
  showToast(`Đã tạo playlist "${name}"!`);
  closePlaylistPicker();
});

dom.btnShareLyrics?.addEventListener('click', async () => {
  const track = state.tracks[state.currentIndex];
  if (!track) return;
  const idx = Math.max(0, lyricsView.activeIndex);
  const chosen = (lyricsView.lines || []).slice(idx, idx + 3).map((l) => l.text);
  showToast('Đang xuất ảnh thẻ Lời bài hát...');
  await exportLyricsCardPNG({
    title: track.title,
    artist: track.artist,
    cover: track.cover,
    lines: chosen,
    palette: track.palette,
  });
  showToast('Đã tải ảnh thẻ evl-lyrics.png về máy!');
});

dom.filterBtns.forEach((btn) => btn.addEventListener('click', () => {
  state.libraryFilter = btn.dataset.filter;
  dom.filterBtns.forEach((b) => { b.classList.toggle('active', b === btn); b.setAttribute('aria-selected', String(b === btn)); });
  renderLibraryOnly();
}));

dom.seekSlider.addEventListener('input', () => {
  state.isSeeking = true;
  const val = parseFloat(dom.seekSlider.value);
  const max = parseFloat(dom.seekSlider.max) || 100;
  state.progressPct = max > 0 ? Math.max(0, Math.min(1, val / max)) : 0;
  dom.timeCurrent.textContent = formatTime(val);
});
dom.seekSlider.addEventListener('change', () => { audio.seek(parseFloat(dom.seekSlider.value)); state.isSeeking = false; });

dom.btnQuickAdd.addEventListener('click', openModal);
dom.btnLibAdd.addEventListener('click', openModal);
dom.btnCloseModal.addEventListener('click', closeModal);
dom.addModal.addEventListener('click', (e) => { if (e.target === dom.addModal) closeModal(); });
dom.btnModalUpload.addEventListener('click', () => dom.fileInput.click());
dom.btnModalFolder?.addEventListener('click', () => dom.folderInput.click());
dom.fileInput.addEventListener('change', (e) => { if (e.target.files?.length) handleLocalFiles(e.target.files); e.target.value = ''; });
dom.folderInput?.addEventListener('change', (e) => { if (e.target.files?.length) handleLocalFiles(e.target.files); e.target.value = ''; });
dom.ytModalForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const val = dom.ytModalInput.value.trim();
  if (!val) return;
  if (!(await handleAnyLink(val))) showToast('Dán link SoundCloud hoặc YouTube hợp lệ nhé!');
  else dom.ytModalInput.value = '';
});

let dragDepth = 0;
window.addEventListener('dragenter', (e) => { e.preventDefault(); dragDepth++; dom.dropOverlay.classList.add('visible'); });
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('dragleave', () => { dragDepth = Math.max(0, dragDepth - 1); if (dragDepth === 0) dom.dropOverlay.classList.remove('visible'); });
window.addEventListener('drop', (e) => { e.preventDefault(); dragDepth = 0; dom.dropOverlay.classList.remove('visible'); if (e.dataTransfer?.files?.length) handleLocalFiles(e.dataTransfer.files); });

window.addEventListener('keydown', (e) => {
  if (['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) return;
  if (e.key === 'Escape') { closeModal(); closeSheet(); }
  if (e.code === 'Space') { e.preventDefault(); audio.togglePlay(); }
});

// Animated Wavy Scrubber Renderer (smoothly ripples while playing, flattens when paused!)
let wavePhase = 0;
let waveAmp = 0;
state.progressPct = 0;

function drawWavyScrubber() {
  const canvas = dom.wavyCanvas;
  if (!canvas || !state.sheetOpen) return;
  const rect = canvas.getBoundingClientRect();
  if (rect.width < 10 || rect.height < 6) return;

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.round(rect.width);
  const h = Math.round(rect.height);
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }

  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);

  const targetAmp = audio.isPlaying ? 3.4 : 0;
  waveAmp += (targetAmp - waveAmp) * 0.1;
  if (audio.isPlaying) wavePhase += 0.11;

  const pad = 7;
  const usableW = Math.max(1, w - pad * 2);
  const cy = h / 2;
  const pct = Math.max(0, Math.min(1, state.progressPct || 0));
  const thumbX = pad + usableW * pct;

  // Unplayed straight track (right of thumb)
  ctx.beginPath();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.24)';
  ctx.lineWidth = 3.2;
  ctx.lineCap = 'round';
  ctx.moveTo(thumbX, cy);
  ctx.lineTo(w - pad, cy);
  ctx.stroke();

  // Played wavy line (left of thumb)
  if (thumbX > pad + 1) {
    ctx.beginPath();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3.4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const wavelength = 22;
    for (let x = pad; x <= thumbX; x += 2) {
      // Taper wave smoothly right near the thumb so it meets cleanly
      const distToThumb = Math.max(0, thumbX - x);
      const taper = Math.min(1, distToThumb / 14);
      const y = cy + Math.sin((x / wavelength) * Math.PI * 2 - wavePhase) * waveAmp * taper;
      if (x === pad) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.lineTo(thumbX, cy);
    ctx.stroke();
  }

  // Glowing vertical pill thumb (Material You / Apple sleek hybrid)
  ctx.save();
  ctx.shadowColor = 'rgba(255, 255, 255, 0.85)';
  ctx.shadowBlur = 10;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(thumbX, cy, 5.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function tick() {
  audio.pollProgress();
  drawWavyScrubber();
  requestAnimationFrame(tick);
}

function initWelcomeSplash() {
  const splash = document.getElementById('evl-welcome-splash');
  if (!splash) return;

  let dismissed = false;
  let autoTimer = null;

  const dismiss = () => {
    if (dismissed) return;
    dismissed = true;
    if (autoTimer) clearTimeout(autoTimer);
    splash.classList.add('is-leaving');
    setTimeout(() => {
      document.body.classList.remove('is-splashing');
    }, 220);
    setTimeout(() => splash.remove(), 760);
  };

  splash.addEventListener('click', dismiss, { once: true });

  const startAnimation = () => {
    if (dismissed) return;
    requestAnimationFrame(() => {
      splash.classList.add('is-ready');
    });
    autoTimer = setTimeout(dismiss, 2550);
  };

  if (document.fonts && document.fonts.ready) {
    Promise.race([
      document.fonts.ready,
      new Promise((resolve) => setTimeout(resolve, 450)),
    ]).then(startAnimation);
  } else {
    startAnimation();
  }
}

// Boot
async function bootApp() {
  initWelcomeSplash();
  audio.loadYouTubeAPI();
  effects.setTheme('starry');
  syncEqSliders(audio.applyEqPreset('hifi'), 'Hi-Fi');
  selectTrack(0, false, false);

  const spCb = await handleSpotifyCallback();
  if (spCb.status === 'redirecting') return;
  if (spCb.status === 'connected') {
    state.searchProvider = 'spotify';
    showToast('Đã kết nối Spotify Premium (320 kbps)!');
  } else if (spCb.status === 'error') {
    showToast(spCb.message);
  }

  if (isSpotifyConnected()) {
    state.searchProvider = 'spotify';
    audio.initSpotifySDK(getValidSpotifyToken, playSpotifyUriOnDevice);
    // Quietly populate user's Spotify Liked Songs into Library
    fetchSpotifyLikedTracks().then((liked) => {
      liked.forEach((t) => {
        if (!state.tracks.some((x) => x.id === t.id)) state.tracks.push(t);
      });
      renderLibraryOnly();
    }).catch(() => {});
  }

  syncSearchSettingsUI();
  setMoodProfile('lofi');
  renderRecentlyPlayed();
  refreshPersonalizedShelf();
  requestAnimationFrame(() => {
    updateDockIndicator();
    tick();
  });
}

bootApp();
