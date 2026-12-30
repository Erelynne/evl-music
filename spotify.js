// Official Spotify OAuth 2.0 PKCE + Web API helper for evl (100% browser-side, no backend needed)
// Note: Spotify requires explicit loopback IP http://127.0.0.1:4173/ (not localhost)

const CLIENT_ID_KEY = 'evl_spotify_client_id';
const TOKEN_KEY = 'evl_spotify_tokens_v1';
const VERIFIER_KEY = 'evl_spotify_pkce_verifier';

const SCOPES = [
  'streaming',
  'user-read-email',
  'user-read-private',
  'user-read-playback-state',
  'user-modify-playback-state',
  'user-library-read',
].join(' ');

export function getSpotifyRedirectUri() {
  // Always use 127.0.0.1 loopback if running locally so Spotify accepts it
  const port = window.location.port ? `:${window.location.port}` : '';
  const host = window.location.hostname === 'localhost' ? '127.0.0.1' : window.location.hostname;
  return `${window.location.protocol}//${host}${port}/`;
}

export function getSavedSpotifyClientId() {
  try { return localStorage.getItem(CLIENT_ID_KEY) || ''; }
  catch { return ''; }
}

export function saveSpotifyClientId(id) {
  const clean = (id || '').trim();
  try {
    if (clean) localStorage.setItem(CLIENT_ID_KEY, clean);
    else localStorage.removeItem(CLIENT_ID_KEY);
  } catch { /* ignore */ }
  return clean;
}

export function getStoredSpotifyTokens() {
  try { return JSON.parse(localStorage.getItem(TOKEN_KEY) || 'null'); }
  catch { return null; }
}

export function clearSpotifySession() {
  try {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(VERIFIER_KEY);
  } catch { /* ignore */ }
}

export function isSpotifyConnected() {
  const t = getStoredSpotifyTokens();
  return Boolean(t && t.access_token);
}

function randomString(len = 64) {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  const arr = new Uint8Array(len);
  crypto.getRandomValues(arr);
  return [...arr].map((x) => chars[x % chars.length]).join('');
}

async function sha256Base64Url(input) {
  const data = new TextEncoder().encode(input);
  const hash = await crypto.subtle.digest('SHA-256', data);
  return btoa(String.fromCharCode(...new Uint8Array(hash)))
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

export async function startSpotifyLogin(clientId) {
  const cid = saveSpotifyClientId(clientId || getSavedSpotifyClientId());
  if (!cid) throw new Error('Vui lòng nhập Spotify Client ID trước!');

  const redirectUri = getSpotifyRedirectUri();
  // If user opened via localhost, redirect to 127.0.0.1 first so localStorage matches on callback!
  if (window.location.hostname === 'localhost') {
    window.location.href = `${redirectUri}?sp_start=${encodeURIComponent(cid)}`;
    return;
  }

  const verifier = randomString(64);
  const challenge = await sha256Base64Url(verifier);
  localStorage.setItem(VERIFIER_KEY, verifier);

  const params = new URLSearchParams({
    client_id: cid,
    response_type: 'code',
    redirect_uri: redirectUri,
    code_challenge_method: 'S256',
    code_challenge: challenge,
    scope: SCOPES,
  });

  window.location.href = `https://accounts.spotify.com/authorize?${params.toString()}`;
}

export async function handleSpotifyCallback() {
  const params = new URLSearchParams(window.location.search);

  // Handle localhost -> 127.0.0.1 hop
  const spStart = params.get('sp_start');
  if (spStart) {
    window.history.replaceState({}, '', '/');
    await startSpotifyLogin(spStart);
    return { status: 'redirecting' };
  }

  const code = params.get('code');
  const error = params.get('error');
  if (error) {
    window.history.replaceState({}, '', '/');
    return { status: 'error', message: `Spotify từ chối đăng nhập: ${error}` };
  }
  if (!code) return { status: 'none' };

  const cid = getSavedSpotifyClientId();
  const verifier = localStorage.getItem(VERIFIER_KEY);
  window.history.replaceState({}, '', '/');

  if (!cid || !verifier) {
    return { status: 'error', message: 'Thiếu thông tin PKCE, cậu thử bấm Đăng nhập Spotify lại nhé!' };
  }

  const body = new URLSearchParams({
    client_id: cid,
    grant_type: 'authorization_code',
    code,
    redirect_uri: getSpotifyRedirectUri(),
    code_verifier: verifier,
  });

  const res = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });

  const data = await res.json();
  if (!res.ok || !data.access_token) {
    return { status: 'error', message: data.error_description || 'Không đổi được token Spotify.' };
  }

  localStorage.setItem(TOKEN_KEY, JSON.stringify({
    access_token: data.access_token,
    refresh_token: data.refresh_token || '',
    expires_at: Date.now() + (Number(data.expires_in || 3600) - 60) * 1000,
  }));
  localStorage.removeItem(VERIFIER_KEY);
  return { status: 'connected' };
}

export async function getValidSpotifyToken() {
  const stored = getStoredSpotifyTokens();
  if (!stored || !stored.access_token) return null;
  if (Date.now() < (stored.expires_at || 0)) return stored.access_token;

  // Refresh token
  const cid = getSavedSpotifyClientId();
  if (!stored.refresh_token || !cid) return null;

  try {
    const res = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: cid,
        grant_type: 'refresh_token',
        refresh_token: stored.refresh_token,
      }),
    });
    const data = await res.json();
    if (!res.ok || !data.access_token) return null;
    const updated = {
      access_token: data.access_token,
      refresh_token: data.refresh_token || stored.refresh_token,
      expires_at: Date.now() + (Number(data.expires_in || 3600) - 60) * 1000,
    };
    localStorage.setItem(TOKEN_KEY, JSON.stringify(updated));
    return updated.access_token;
  } catch {
    return null;
  }
}

const SP_PALETTES = [
  ['#7b93ff', '#56e0c8', '#c48bff'],
  ['#1db954', '#56e0c8', '#7b93ff'],
  ['#ff7eb3', '#7b93ff', '#56e0c8'],
];

function mapSpotifyTrack(t, idx = 0) {
  const img = t.album?.images?.[0]?.url || t.album?.images?.[1]?.url || '';
  return {
    id: `sp-${t.id}`,
    spotifyUri: t.uri,
    artistId: t.artists?.[0]?.id || '',
    title: t.name || 'Spotify Track',
    artist: (t.artists || []).map((a) => a.name).join(', ') || 'Artist',
    cover: img,
    duration: t.duration_ms ? Math.round(t.duration_ms / 1000) : 0,
    sourceType: 'spotify',
    sourceLabel: 'Spotify Premium',
    palette: SP_PALETTES[idx % SP_PALETTES.length],
  };
}

export async function fetchSpotifyArtistGenres(artistId) {
  if (!artistId) return [];
  const token = await getValidSpotifyToken();
  if (!token) return [];
  const cacheKey = `evl_sp_artist_genres_${artistId}`;
  try {
    const cached = localStorage.getItem(cacheKey);
    if (cached) return JSON.parse(cached);
  } catch { /* ignore */ }
  try {
    const res = await fetch(`https://api.spotify.com/v1/artists/${encodeURIComponent(artistId)}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return [];
    const data = await res.json();
    const genres = Array.isArray(data.genres) ? data.genres.slice(0, 4) : [];
    try { localStorage.setItem(cacheKey, JSON.stringify(genres)); } catch { /* ignore */ }
    return genres;
  } catch {
    return [];
  }
}

export async function searchSpotifyByGenre(genre) {
  const token = await getValidSpotifyToken();
  if (!token || !genre) return [];
  try {
    const q = `genre:"${genre}"`;
    const res = await fetch(
      `https://api.spotify.com/v1/search?type=track&limit=10&q=${encodeURIComponent(q)}`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    if (!res.ok) return [];
    const data = await res.json();
    return (data.tracks?.items || []).map(mapSpotifyTrack);
  } catch {
    return [];
  }
}

export async function resolveTrackOnSpotify(title, artist) {
  const token = await getValidSpotifyToken();
  if (!token) return { track: null, error: 'NOT_LOGGED_IN' };

  const cacheKey = `evl_sp_match_v2_${title.toLowerCase()}_${artist.toLowerCase()}`.slice(0, 120);
  try {
    const cached = localStorage.getItem(cacheKey);
    if (cached) return { track: JSON.parse(cached), error: null };
  } catch { /* ignore */ }

  try {
    const q = `${title} ${artist}`.trim();
    const res = await fetch(
      `https://api.spotify.com/v1/search?type=track&limit=3&q=${encodeURIComponent(q)}`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      return { track: null, error: `Spotify API ${res.status}: ${errData?.error?.message || 'Lỗi tìm bài'}` };
    }
    const data = await res.json();
    const hit = (data.tracks?.items || [])[0];
    if (!hit) return { track: null, error: 'Không tìm thấy trên Spotify' };
    const mapped = mapSpotifyTrack(hit, 0);
    try { localStorage.setItem(cacheKey, JSON.stringify(mapped)); } catch { /* ignore */ }
    return { track: mapped, error: null };
  } catch (e) {
    return { track: null, error: e.message };
  }
}

export async function searchSpotifyTracks(query) {
  const token = await getValidSpotifyToken();
  if (!token) throw new Error('MISSING_SPOTIFY_AUTH');

  const res = await fetch(
    `https://api.spotify.com/v1/search?type=track&limit=15&q=${encodeURIComponent(query)}`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error?.message || `Spotify lỗi (${res.status})`);
  return (data.tracks?.items || []).map(mapSpotifyTrack);
}

export async function fetchSpotifyLikedTracks() {
  const token = await getValidSpotifyToken();
  if (!token) throw new Error('MISSING_SPOTIFY_AUTH');

  const res = await fetch('https://api.spotify.com/v1/me/tracks?limit=25', {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error?.message || `Spotify lỗi (${res.status})`);
  return (data.items || []).map((item, idx) => mapSpotifyTrack(item.track, idx));
}

export async function playSpotifyUriOnDevice(deviceId, uri) {
  const token = await getValidSpotifyToken();
  if (!token) throw new Error('Chưa đăng nhập Spotify Premium.');
  if (!deviceId) throw new Error('Spotify Player đang khởi động, thử lại sau 2 giây nhé!');

  const res = await fetch(`https://api.spotify.com/v1/me/player/play?device_id=${encodeURIComponent(deviceId)}`, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ uris: [uri] }),
  });

  if (!res.ok && res.status !== 204) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.error?.message || `Không phát được trên Spotify (${res.status})`);
  }
}
