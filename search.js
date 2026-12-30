// Official Music Search & Real Trending Feeds for evl
// 1. YouTube Data API v3 (Official, uses user's free API key; videos.list costs only 1 unit!)
// 2. Audius Public API (Official open music catalog, zero-key)

const YT_KEY_STORAGE = 'evl_i_youtube_api_key';
const FEED_CACHE_PREFIX = 'evl_feed_cache_v1_';
const CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
let cachedAudiusHost = null;

export function getSavedYouTubeKey() {
  try {
    return localStorage.getItem(YT_KEY_STORAGE) || '';
  } catch {
    return '';
  }
}

export function saveYouTubeKey(key) {
  try {
    const clean = (key || '').trim();
    if (clean) localStorage.setItem(YT_KEY_STORAGE, clean);
    else localStorage.removeItem(YT_KEY_STORAGE);
    clearFeedCache();
    return clean;
  } catch {
    return '';
  }
}

export function clearFeedCache() {
  try {
    Object.keys(localStorage).forEach((k) => {
      if (k.startsWith(FEED_CACHE_PREFIX)) localStorage.removeItem(k);
    });
  } catch { /* ignore */ }
}

function readCache(key) {
  try {
    const raw = localStorage.getItem(FEED_CACHE_PREFIX + key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (Date.now() - parsed.ts > CACHE_TTL_MS) return null;
    return parsed.data;
  } catch {
    return null;
  }
}

function writeCache(key, data) {
  try {
    localStorage.setItem(FEED_CACHE_PREFIX + key, JSON.stringify({ ts: Date.now(), data }));
  } catch { /* ignore */ }
}

function decodeHtmlEntities(str) {
  const txt = document.createElement('textarea');
  txt.innerHTML = str || '';
  return txt.value;
}

function parseISODuration(iso) {
  if (!iso) return 0;
  const m = iso.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!m) return 0;
  return (parseInt(m[1] || '0', 10) * 3600) + (parseInt(m[2] || '0', 10) * 60) + parseInt(m[3] || '0', 10);
}

const PALETTES = [
  ['#ff5e7e', '#8b5cf6', '#38bdf8'],
  ['#5b8cff', '#d96bff', '#28d7b5'],
  ['#fb923c', '#f43f5e', '#a855f7'],
  ['#22d3ee', '#3b82f6', '#34d399'],
  ['#f472b6', '#c084fc', '#60a5fa'],
];

function cleanYouTubeTitle(rawTitle, channel) {
  let t = decodeHtmlEntities(rawTitle || 'Track');
  t = t.replace(/\s*[\(\[]\s*(official\s*(music\s*)?video|official\s*mv|official\s*audio|official\s*lyric\s*video|lyrics?|mv|audio|visualizer|4k|hd)\s*[\)\]]/gi, '').trim();
  return t || decodeHtmlEntities(rawTitle || channel || 'Track');
}

export async function searchYouTubeOfficial(query, apiKey, preferOfficialAudio = true) {
  const key = (apiKey || getSavedYouTubeKey()).trim();
  if (!key) throw new Error('MISSING_YT_KEY');

  const q = preferOfficialAudio && !/audio|topic|lyric/i.test(query)
    ? `${query} official audio`
    : query;

  const url =
    `https://www.googleapis.com/youtube/v3/search` +
    `?part=snippet&type=video&videoCategoryId=10&videoEmbeddable=true&maxResults=12` +
    `&q=${encodeURIComponent(q)}&key=${encodeURIComponent(key)}`;

  const res = await fetch(url);
  const data = await res.json();

  if (!res.ok) {
    const reason = data?.error?.message || `HTTP ${res.status}`;
    throw new Error(`YouTube API lỗi: ${reason}`);
  }

  return (data.items || []).map((item, idx) => {
    const id = item.id?.videoId;
    const sn = item.snippet || {};
    const thumb =
      sn.thumbnails?.high?.url ||
      sn.thumbnails?.medium?.url ||
      `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;

    return {
      id: `yt-${id}`,
      youtubeId: id,
      title: cleanYouTubeTitle(sn.title, sn.channelTitle),
      artist: decodeHtmlEntities(sn.channelTitle || 'YouTube').replace(/\s*-\s*Topic$/i, ''),
      cover: thumb,
      duration: 0,
      sourceType: 'youtube',
      sourceLabel: 'YouTube',
      palette: PALETTES[idx % PALETTES.length],
    };
  });
}

// Curated Gen-Z Music Catalog (V-Pop, US-UK, K-Pop, Late Night 2AM, Ballad Suy)
// Enriched with real 600x600 official Apple Music artwork via iTunes Search API (cached!)
export const GENZ_CATALOG = {
  vpop: [
    { title: 'Mất Kết Nối', artist: 'Dương Domic' },
    { title: 'Đừng Làm Trái Tim Anh Đau', artist: 'Sơn Tùng M-TP' },
    { title: 'Exit Sign', artist: 'HIEUTHUHAI' },
    { title: 'từng quen', artist: 'Wren Evans' },
    { title: 'Chìm Sâu', artist: 'RPT MCK' },
    { title: 'nếu lúc đó', artist: 'tlinh' },
    { title: 'Tràn Bộ Nhớ', artist: 'Dương Domic' },
    { title: 'Chịu Cách Mình Nói Thua', artist: 'RHYDER' },
    { title: 'vaicaunoicokhiennguoithaydoi', artist: 'GREY D' },
    { title: 'Chúng Ta Của Tương Lai', artist: 'Sơn Tùng M-TP' },
    { title: 'Ngủ Một Mình', artist: 'HIEUTHUHAI' },
    { title: 'Tại Vì Sao', artist: 'RPT MCK' },
  ],
  usuk: [
    { title: 'BIRDS OF A FEATHER', artist: 'Billie Eilish' },
    { title: 'Die With A Smile', artist: 'Lady Gaga' },
    { title: 'Timeless', artist: 'The Weeknd' },
    { title: 'luther', artist: 'Kendrick Lamar' },
    { title: 'Espresso', artist: 'Sabrina Carpenter' },
    { title: 'WILDFLOWER', artist: 'Billie Eilish' },
    { title: 'Snooze', artist: 'SZA' },
    { title: 'we can\'t be friends', artist: 'Ariana Grande' },
    { title: 'Say Yes To Heaven', artist: 'Lana Del Rey' },
    { title: 'Pink + White', artist: 'Frank Ocean' },
    { title: 'Apocalypse', artist: 'Cigarettes After Sex' },
    { title: 'See You Again', artist: 'Tyler, The Creator' },
  ],
  kpop: [
    { title: 'APT.', artist: 'ROSÉ' },
    { title: 'like JENNIE', artist: 'JENNIE' },
    { title: 'Whiplash', artist: 'aespa' },
    { title: 'Ditto', artist: 'NewJeans' },
    { title: 'Magnetic', artist: 'ILLIT' },
    { title: 'toxic till the end', artist: 'ROSÉ' },
    { title: 'Supernova', artist: 'aespa' },
    { title: 'Super Shy', artist: 'NewJeans' },
    { title: 'Mantra', artist: 'JENNIE' },
    { title: 'Seven', artist: 'Jung Kook' },
  ],
  lofi: [
    { title: 'blue', artist: 'yung kai' },
    { title: 'Here With Me', artist: 'd4vd' },
    { title: 'Glue Song', artist: 'beabadoobee' },
    { title: 'Best Part', artist: 'Daniel Caesar' },
    { title: 'SLOW DANCING IN THE DARK', artist: 'Joji' },
    { title: 'double take', artist: 'dhruv' },
    { title: 'Romantic Homicide', artist: 'd4vd' },
    { title: 'Glimpse of Us', artist: 'Joji' },
    { title: 'Get You', artist: 'Daniel Caesar' },
    { title: 'Cinnamon Girl', artist: 'Lana Del Rey' },
  ],
  ballad: [
    { title: 'Lạ Lùng', artist: 'Vũ.' },
    { title: 'Bước Qua Nhau', artist: 'Vũ.' },
    { title: 'Mất Kết Nối', artist: 'Dương Domic' },
    { title: 'Nàng Thơ', artist: 'Hoàng Dũng' },
    { title: 'Những Lời Hứa Bỏ Quên', artist: 'Vũ.' },
    { title: 'Anh Đã Ổn Hơn', artist: 'RPT MCK' },
    { title: 'Dự Báo Thời Tiết Hôm Nay Mưa', artist: 'GREY D' },
    { title: 'nếu lúc đó', artist: 'tlinh' },
    { title: 'Có Hẹn Với Thanh Xuân', artist: 'MONSTAR' },
    { title: 'Tháng Tư Là Lời Nói Dối Của Em', artist: 'Hà Anh Tuấn' },
  ],
};

async function fetchITunesMeta(title, artist, idx) {
  const cacheKey = `itunes_meta_${title.toLowerCase()}_${artist.toLowerCase()}`.slice(0, 110);
  const cached = readCache(cacheKey);
  if (cached) return cached;

  try {
    const url = `https://itunes.apple.com/search?term=${encodeURIComponent(`${title} ${artist}`)}&entity=song&limit=1`;
    const res = await fetch(url);
    if (res.ok) {
      const json = await res.json();
      const hit = json?.results?.[0];
      if (hit) {
        const cover = (hit.artworkUrl100 || '').replace(/\d+x\d+bb\.\w+$/, '600x600bb.jpg');
        const track = {
          id: `curated-${hit.trackId || `${title}-${idx}`}`,
          title: hit.trackName || title,
          artist: hit.artistName || artist,
          cover,
          previewUrl: hit.previewUrl || '',
          duration: hit.trackTimeMillis ? Math.round(hit.trackTimeMillis / 1000) : 0,
          sourceType: 'apple-chart',
          sourceLabel: 'Hot Pick',
          palette: PALETTES[idx % PALETTES.length],
        };
        writeCache(cacheKey, track);
        return track;
      }
    }
  } catch { /* fallback below */ }

  return {
    id: `curated-${title.toLowerCase().replace(/\s+/g, '-')}-${idx}`,
    title,
    artist,
    cover: '',
    previewUrl: '',
    duration: 0,
    sourceType: 'apple-chart',
    sourceLabel: 'Hot Pick',
    palette: PALETTES[idx % PALETTES.length],
  };
}

export async function fetchCuratedGenZ(category = 'vpop') {
  const cacheKey = `genz_list_v1_${category}`;
  const cached = readCache(cacheKey);
  if (cached && cached.length) return cached;

  const seed = GENZ_CATALOG[category] || GENZ_CATALOG.vpop;
  const tracks = await Promise.all(seed.map((s, idx) => fetchITunesMeta(s.title, s.artist, idx)));
  writeCache(cacheKey, tracks);
  return tracks;
}

// Official Apple Music / iTunes Top Songs RSS (100% real charts, crisp 600x600 square covers, zero clickbait!)
export async function fetchAppleMusicChart(country = 'vn', genreId = '') {
  const cacheKey = `apple_chart_${country}_${genreId || 'all'}`;
  const cached = readCache(cacheKey);
  if (cached) return cached;

  const genrePart = genreId ? `/genre=${genreId}` : '';
  const url = `https://itunes.apple.com/${country}/rss/topsongs/limit=15${genrePart}/json`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Apple Music Chart lỗi (${res.status})`);
  const json = await res.json();
  const entries = json?.feed?.entry || [];

  const tracks = entries.map((e, idx) => {
    const id = e.id?.attributes?.['im:id'] || `${country}-${idx}`;
    const title = e['im:name']?.label || 'Untitled';
    const artist = e['im:artist']?.label || 'Artist';
    const imgs = e['im:image'] || [];
    const rawThumb = imgs[imgs.length - 1]?.label || '';
    const cover = rawThumb.replace(/\d+x\d+bb\.\w+$/, '600x600bb.jpg') || rawThumb;

    const links = Array.isArray(e.link) ? e.link : e.link ? [e.link] : [];
    const previewLink = links.find((l) => l.attributes?.rel === 'enclosure')?.attributes?.href || '';

    return {
      id: `apple-${id}`,
      title,
      artist,
      cover,
      previewUrl: previewLink,
      duration: 0,
      sourceType: 'apple-chart',
      sourceLabel: 'Apple Chart',
      palette: PALETTES[idx % PALETTES.length],
    };
  });

  writeCache(cacheKey, tracks);
  return tracks;
}

// Resolve a full-length Official Audio YouTube videoId for an Apple Music Chart track (cached!)
export async function resolveFullTrackOnYouTube(title, artist) {
  const cacheKey = `yt_match_${title.toLowerCase()}_${artist.toLowerCase()}`.slice(0, 120);
  const cached = readCache(cacheKey);
  if (cached) return cached;

  const key = getSavedYouTubeKey().trim();
  if (!key) return null;

  const q = `${title} ${artist} official audio`;
  const url =
    `https://www.googleapis.com/youtube/v3/search` +
    `?part=snippet&type=video&videoCategoryId=10&videoEmbeddable=true&maxResults=1` +
    `&q=${encodeURIComponent(q)}&key=${encodeURIComponent(key)}`;

  const res = await fetch(url);
  if (!res.ok) return null;
  const data = await res.json();
  const videoId = data?.items?.[0]?.id?.videoId || null;
  if (videoId) writeCache(cacheKey, videoId);
  return videoId;
}

// Official YouTube Trending Music Chart (costs only 1 quota unit per region!)
export async function fetchYouTubeTrending(regionCode = 'VN', apiKey) {
  const key = (apiKey || getSavedYouTubeKey()).trim();
  if (!key) throw new Error('MISSING_YT_KEY');

  const cacheKey = `yt_trending_${regionCode}`;
  const cached = readCache(cacheKey);
  if (cached) return cached;

  const url =
    `https://www.googleapis.com/youtube/v3/videos` +
    `?part=snippet,contentDetails&chart=mostPopular&videoCategoryId=10&regionCode=${encodeURIComponent(regionCode)}&maxResults=12` +
    `&key=${encodeURIComponent(key)}`;

  const res = await fetch(url);
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error?.message || `YouTube Trending lỗi (${res.status})`);
  }

  const tracks = (data.items || []).map((item, idx) => {
    const id = item.id;
    const sn = item.snippet || {};
    const thumb =
      sn.thumbnails?.maxres?.url ||
      sn.thumbnails?.high?.url ||
      sn.thumbnails?.medium?.url ||
      `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;

    return {
      id: `yt-${id}`,
      youtubeId: id,
      title: cleanYouTubeTitle(sn.title, sn.channelTitle),
      artist: decodeHtmlEntities(sn.channelTitle || 'YouTube').replace(/\s*-\s*Topic$/i, ''),
      cover: thumb,
      duration: parseISODuration(item.contentDetails?.duration),
      sourceType: 'youtube',
      sourceLabel: 'YouTube',
      palette: PALETTES[idx % PALETTES.length],
    };
  });

  writeCache(cacheKey, tracks);
  return tracks;
}

async function getAudiusHost() {
  if (cachedAudiusHost) return cachedAudiusHost;
  try {
    const res = await fetch('https://api.audius.co');
    if (res.ok) {
      const json = await res.json();
      if (Array.isArray(json.data) && json.data.length) {
        cachedAudiusHost = json.data[0];
        return cachedAudiusHost;
      }
    }
  } catch { /* fallback */ }
  cachedAudiusHost = 'https://discoveryprovider.audius.co';
  return cachedAudiusHost;
}

function mapAudiusTracks(list, host) {
  return (list || []).slice(0, 12).map((t, idx) => ({
    id: `audius-${t.id}`,
    title: t.title || 'Untitled',
    artist: t.user?.name || 'Audius Artist',
    cover: t.artwork?.['480x480'] || t.artwork?.['150x150'] || '',
    duration: Number(t.duration) || 0,
    sourceType: 'stream',
    sourceLabel: 'Audius',
    url: `${host}/v1/tracks/${t.id}/stream?app_name=evl`,
    palette: PALETTES[idx % PALETTES.length],
  }));
}

export async function searchAudiusOfficial(query) {
  const host = await getAudiusHost();
  const url = `${host}/v1/tracks/search?query=${encodeURIComponent(query)}&app_name=evl`;
  const res = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`Audius API lỗi (${res.status})`);
  const json = await res.json();
  return mapAudiusTracks(json.data, host);
}

export async function fetchAudiusTrending(genre = '') {
  const cacheKey = `audius_trending_${genre || 'all'}`;
  const cached = readCache(cacheKey);
  if (cached) return cached;

  const host = await getAudiusHost();
  const genreParam = genre ? `&genre=${encodeURIComponent(genre)}` : '';
  const url = `${host}/v1/tracks/trending?app_name=evl${genreParam}`;
  const res = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`Audius Trending lỗi (${res.status})`);
  const json = await res.json();
  const tracks = mapAudiusTracks(json.data, host);
  writeCache(cacheKey, tracks);
  return tracks;
}
