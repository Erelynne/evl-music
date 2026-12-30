// Unified Audio Engine for evl i
// Supports:
//  1) 'synth'   — Lush Web Audio Ambient / Lo-Fi Studio Synth (zero broken links, instant offline playback)
//  2) 'local'   — Local MP3/FLAC/WAV via HTML5 Audio + Web Audio AnalyserNode
//  3) 'youtube' — YouTube IFrame Player API for pasted YouTube links

export class UnifiedAudioEngine {
  constructor(callbacks = {}) {
    this.callbacks = callbacks;
    this.mode = 'synth';
    this.isPlaying = false;
    this.volume = 0.8;
    this.muted = false;
    this.currentTime = 0;
    this.duration = 160;
    this.currentTrack = null;

    // HTML5 Audio for local files & streams (no crossOrigin so external CDN streams never fail CORS)
    this.audioEl = new Audio();
    this.audioEl.volume = this.volume;

    // Web Audio API (5-band Hi-Fi EQ + Dynamics Limiter + Analyser)
    this.audioCtx = null;
    this.masterGain = null;
    this.eqBands = [];
    this.eqGains = [0, 0, 0, 0, 0]; // 60Hz, 230Hz, 910Hz, 3.6kHz, 12kHz
    this.compressor = null;
    this.limiterEnabled = true;
    this.eqPreset = 'balanced';
    this.analyser = null;
    this.freqData = null;
    this.mediaSource = null;

    // Synth loop state
    this.synthTimer = null;
    this.synthStep = 0;
    this.lastTickTs = 0;

    // YouTube IFrame state
    this.ytPlayer = null;
    this.ytReady = false;
    this.pendingYtId = null;

    // SoundCloud Official Widget API state
    this.scWidget = null;
    this.scReady = false;
    this.pendingScUrl = null;
    this.scPollCounter = 0;

    // Spotify Official Web Playback SDK state
    this.spPlayer = null;
    this.spDeviceId = null;
    this.spReady = false;
    this.spInitFailed = false;
    this.pendingSpotifyUri = null;
    this.spTokenProvider = null;
    this.spPlayUriFn = null;
    this.spLastPoll = 0;

    // Smooth Mix / Crossfade state (seconds: 0 = off, 3, 5, 8)
    this.crossfadeSec = 5;
    this.crossfadeTriggered = false;
    this.fadeInStartTs = 0;

    this.bindAudioEvents();
  }

  bindAudioEvents() {
    this.audioEl.addEventListener('loadedmetadata', () => {
      if (this.mode === 'local' || this.mode === 'stream') {
        this.duration = this.audioEl.duration || 0;
        this.callbacks.onDuration?.(this.duration);
      }
    });

    this.audioEl.addEventListener('ended', () => {
      if (this.mode === 'local' || this.mode === 'stream') {
        this.isPlaying = false;
        this.callbacks.onEnded?.();
      }
    });
  }

  ensureAudioContext() {
    if (!this.audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      this.audioCtx = new Ctx({ latencyHint: 'playback' });
      this.masterGain = this.audioCtx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : this.volume;

      // 5-band Hi-Fi Parametric EQ: Sub-Bass, Bass, Mid, Presence, Air/Brilliance
      const bandSpecs = [
        { type: 'lowshelf', freq: 60, q: 0.7 },
        { type: 'peaking', freq: 230, q: 1.0 },
        { type: 'peaking', freq: 910, q: 1.0 },
        { type: 'peaking', freq: 3600, q: 1.0 },
        { type: 'highshelf', freq: 12000, q: 0.7 },
      ];

      this.eqBands = bandSpecs.map((spec, idx) => {
        const f = this.audioCtx.createBiquadFilter();
        f.type = spec.type;
        f.frequency.value = spec.freq;
        f.Q.value = spec.q;
        f.gain.value = this.eqGains[idx] || 0;
        return f;
      });

      // Soft Mastering Limiter to prevent clipping when boosting bass/air
      this.compressor = this.audioCtx.createDynamicsCompressor();
      this.compressor.threshold.value = -10;
      this.compressor.knee.value = 18;
      this.compressor.ratio.value = 4;
      this.compressor.attack.value = 0.005;
      this.compressor.release.value = 0.14;

      this.analyser = this.audioCtx.createAnalyser();
      this.analyser.fftSize = 64;
      this.freqData = new Uint8Array(this.analyser.frequencyBinCount);

      // Wire DSP chain: masterGain -> eq[0..4] -> compressor -> analyser -> destination
      let node = this.masterGain;
      for (const band of this.eqBands) {
        node.connect(band);
        node = band;
      }
      node.connect(this.compressor);
      this.compressor.connect(this.analyser);
      this.analyser.connect(this.audioCtx.destination);
      this.applyEqPreset(this.eqPreset);
    }
    if (this.audioCtx.state === 'suspended') {
      this.audioCtx.resume();
    }
  }

  getSampleRateLabel() {
    const sr = this.audioCtx?.sampleRate || 48000;
    return `${(sr / 1000).toFixed(1).replace(/\.0$/, '')} kHz`;
  }

  setEqBand(index, gainDb) {
    const val = Math.max(-12, Math.min(12, Number(gainDb) || 0));
    this.eqGains[index] = val;
    this.eqPreset = 'custom';
    if (this.eqBands[index] && this.audioCtx) {
      this.eqBands[index].gain.setTargetAtTime(val, this.audioCtx.currentTime, 0.04);
    }
  }

  setLimiter(enabled) {
    this.limiterEnabled = Boolean(enabled);
    if (this.compressor && this.audioCtx) {
      const now = this.audioCtx.currentTime;
      this.compressor.ratio.setTargetAtTime(this.limiterEnabled ? 4 : 1, now, 0.05);
      this.compressor.threshold.setTargetAtTime(this.limiterEnabled ? -10 : 0, now, 0.05);
    }
  }

  applyEqPreset(preset) {
    this.eqPreset = preset;
    const map = {
      balanced: [0, 0, 0, 0, 0],
      hifi: [2.5, 1, 0, 2, 3.5],
      bass: [7.5, 4.5, -1, 1, 1.5],
      spatial: [2, -1, 1.5, 4.5, 6],
      warm: [4, 2.5, 0.5, -2.5, -4],
    };
    const gains = map[preset] || [0, 0, 0, 0, 0];
    this.eqGains = [...gains];
    if (this.eqBands.length && this.audioCtx) {
      const now = this.audioCtx.currentTime;
      this.eqBands.forEach((band, idx) => {
        band.gain.setTargetAtTime(gains[idx], now, 0.05);
      });
    }
    return this.eqGains;
  }

  initSpotifySDK(getTokenFn, playUriFn) {
    this.spTokenProvider = getTokenFn;
    this.spPlayUriFn = playUriFn;
    if (this.spPlayer) return;

    const createPlayer = () => {
      if (this.spPlayer || !window.Spotify) return;
      this.spPlayer = new window.Spotify.Player({
        name: 'evl Music Player',
        getOAuthToken: async (cb) => {
          const tok = await this.spTokenProvider?.();
          if (tok) cb(tok);
        },
        volume: this.muted ? 0 : this.volume,
      });

      this.spPlayer.addListener('ready', ({ device_id }) => {
        this.spDeviceId = device_id;
        this.spReady = true;
        this.spInitFailed = false;
        this.callbacks.onSpotifyReady?.(device_id);
        // Auto-play queued Spotify track if user clicked before SDK finished booting!
        if (this.pendingSpotifyUri && this.mode === 'spotify' && this.spPlayUriFn) {
          const uri = this.pendingSpotifyUri;
          this.pendingSpotifyUri = null;
          this.spPlayUriFn(device_id, uri)
            .then(() => {
              this.isPlaying = true;
              this.callbacks.onPlayState?.(true);
            })
            .catch((err) => this.callbacks.onError?.(err.message));
        }
      });

      this.spPlayer.addListener('not_ready', () => {
        this.spReady = false;
      });

      this.spPlayer.addListener('initialization_error', () => {
        this.spInitFailed = true;
        this.callbacks.onError?.('Trình duyệt này thiếu DRM của Spotify — hãy mở http://127.0.0.1:4173/ trên Chrome hoặc Edge nhé!');
      });

      this.spPlayer.addListener('authentication_error', () => {
        this.callbacks.onError?.('Phiên Spotify hết hạn — cậu vào Cài đặt → Nguồn nhạc bấm Kết nối lại nha!');
      });

      this.spPlayer.addListener('player_state_changed', (st) => {
        if (!st || this.mode !== 'spotify') return;
        const playing = !st.paused;
        this.isPlaying = playing;
        this.currentTime = (st.position || 0) / 1000;
        this.duration = (st.duration || 0) / 1000;
        this.callbacks.onPlayState?.(playing);
        this.callbacks.onDuration?.(this.duration);
        this.callbacks.onTime?.(this.currentTime, this.duration);
      });

      this.spPlayer.addListener('account_error', () => {
        this.callbacks.onError?.('Spotify Web Playback SDK yêu cầu tài khoản Spotify Premium.');
      });

      this.spPlayer.connect();
    };

    if (window.Spotify) {
      createPlayer();
      return;
    }
    window.onSpotifyWebPlaybackSDKReady = createPlayer;
    if (!document.getElementById('spotify-sdk-script')) {
      const s = document.createElement('script');
      s.id = 'spotify-sdk-script';
      s.src = 'https://sdk.scdn.co/spotify-player.js';
      document.head.appendChild(s);
    }
  }

  loadSoundCloudAPI(cb) {
    if (window.SC && window.SC.Widget) {
      cb?.();
      return;
    }
    const existing = document.getElementById('sc-widget-api');
    if (existing) {
      existing.addEventListener('load', () => cb?.(), { once: true });
      return;
    }
    const tag = document.createElement('script');
    tag.id = 'sc-widget-api';
    tag.src = 'https://w.soundcloud.com/player/api.js';
    tag.onload = () => cb?.();
    document.head.appendChild(tag);
  }

  initSCWidget(url, autoPlay = true) {
    const iframe = document.getElementById('sc-player-iframe');
    if (!iframe) return;

    const setup = () => {
      if (!this.scWidget) {
        iframe.src = `https://w.soundcloud.com/player/?url=${encodeURIComponent(url)}&auto_play=${autoPlay ? 'true' : 'false'}&show_artwork=false`;
        this.scWidget = window.SC.Widget(iframe);
        this.scWidget.bind(window.SC.Widget.Events.READY, () => {
          this.scReady = true;
          this.scWidget.setVolume(this.muted ? 0 : Math.round(this.volume * 100));
          this.scWidget.getDuration((ms) => {
            if (ms > 0) {
              this.duration = ms / 1000;
              this.callbacks.onDuration?.(this.duration);
            }
          });
          if (autoPlay) this.scWidget.play();
        });
        this.scWidget.bind(window.SC.Widget.Events.PLAY, () => {
          if (this.mode !== 'soundcloud') return;
          this.isPlaying = true;
          this.callbacks.onPlayState?.(true);
          this.scWidget.getDuration((ms) => {
            if (ms > 0) {
              this.duration = ms / 1000;
              this.callbacks.onDuration?.(this.duration);
            }
          });
        });
        this.scWidget.bind(window.SC.Widget.Events.PAUSE, () => {
          if (this.mode !== 'soundcloud') return;
          this.isPlaying = false;
          this.callbacks.onPlayState?.(false);
        });
        this.scWidget.bind(window.SC.Widget.Events.FINISH, () => {
          if (this.mode !== 'soundcloud') return;
          this.isPlaying = false;
          this.callbacks.onPlayState?.(false);
          this.callbacks.onEnded?.();
        });
        this.scWidget.bind(window.SC.Widget.Events.ERROR, () => {
          if (this.mode !== 'soundcloud') return;
          this.isPlaying = false;
          this.callbacks.onPlayState?.(false);
          this.callbacks.onError?.('Không phát được link SoundCloud này (có thể bị giới hạn khu vực hoặc ẩn).');
        });
      } else {
        this.scWidget.load(url, {
          auto_play: autoPlay,
          show_artwork: false,
          callback: () => {
            this.scWidget.setVolume(this.muted ? 0 : Math.round(this.volume * 100));
            this.scWidget.getDuration((ms) => {
              if (ms > 0) {
                this.duration = ms / 1000;
                this.callbacks.onDuration?.(this.duration);
              }
            });
            if (autoPlay) this.scWidget.play();
          },
        });
      }
    };

    this.loadSoundCloudAPI(setup);
  }

  loadYouTubeAPI() {
    if (window.YT && window.YT.Player) {
      this.initYTPlayer();
      return;
    }
    if (document.getElementById('yt-iframe-api')) return;
    const tag = document.createElement('script');
    tag.id = 'yt-iframe-api';
    tag.src = 'https://www.youtube.com/iframe_api';
    document.head.appendChild(tag);

    window.onYouTubeIframeAPIReady = () => {
      this.initYTPlayer();
    };
  }

  initYTPlayer() {
    if (this.ytPlayer) return;
    this.ytPlayer = new window.YT.Player('yt-player-host', {
      height: '112',
      width: '200',
      playerVars: {
        autoplay: 0,
        controls: 0,
        playsinline: 1,
        enablejsapi: 1,
        origin: window.location.origin,
      },
      events: {
        onReady: () => {
          this.ytReady = true;
          this.ytPlayer.unMute();
          this.ytPlayer.setVolume(this.muted ? 0 : Math.round(this.volume * 100));
          if (this.pendingYtId) {
            const id = this.pendingYtId;
            this.pendingYtId = null;
            this.ytPlayer.loadVideoById(id);
            if (this.isPlaying) {
              this.ytPlayer.unMute();
              this.ytPlayer.playVideo();
            }
          }
        },
        onStateChange: (e) => {
          if (this.mode !== 'youtube') return;
          if (e.data === window.YT.PlayerState.PLAYING) {
            this.isPlaying = true;
            this.callbacks.onPlayState?.(true);
            this.duration = this.ytPlayer.getDuration() || 0;
            this.callbacks.onDuration?.(this.duration);
          } else if (e.data === window.YT.PlayerState.PAUSED) {
            this.isPlaying = false;
            this.callbacks.onPlayState?.(false);
          } else if (e.data === window.YT.PlayerState.ENDED) {
            this.isPlaying = false;
            this.callbacks.onPlayState?.(false);
            this.callbacks.onEnded?.();
          }
        },
        onError: (e) => {
          this.isPlaying = false;
          this.callbacks.onPlayState?.(false);
          const code = e?.data;
          if (code === 101 || code === 150) {
            this.callbacks.onError?.('Video này chủ kênh tắt phát nhúng — cậu chọn bản Audio/Lyric khác của bài này nha!');
          } else {
            this.callbacks.onError?.(`Không phát được video YouTube này (mã lỗi ${code || 'unknown'}).`);
          }
        },
      },
    });
  }

  setCrossfade(seconds) {
    this.crossfadeSec = Math.max(0, Math.min(12, Number(seconds) || 0));
  }

  applyEffectiveVolume(vol01) {
    const v = this.muted ? 0 : Math.max(0, Math.min(1, vol01));
    if (this.masterGain && this.audioCtx) {
      this.masterGain.gain.setTargetAtTime(v, this.audioCtx.currentTime, 0.04);
    }
    this.audioEl.volume = v;
    if (this.ytReady && this.ytPlayer && typeof this.ytPlayer.setVolume === 'function') {
      this.ytPlayer.setVolume(Math.round(v * 100));
    }
    if (this.scReady && this.scWidget) {
      this.scWidget.setVolume(Math.round(v * 100));
    }
    if (this.spReady && this.spPlayer) {
      this.spPlayer.setVolume(v).catch(() => {});
    }
  }

  loadTrack(track, autoPlay = false, isCrossfadeTransition = false) {
    this.stopCurrent();
    this.currentTrack = track;
    this.mode = track.sourceType;
    this.currentTime = 0;
    this.crossfadeTriggered = false;
    this.fadeInStartTs = isCrossfadeTransition && this.crossfadeSec > 0 ? performance.now() : 0;
    if (this.fadeInStartTs) {
      this.applyEffectiveVolume(0.05);
    } else {
      this.applyEffectiveVolume(this.volume);
    }

    if (this.mode === 'synth') {
      this.duration = track.duration || 168;
      this.synthStep = 0;
      this.callbacks.onDuration?.(this.duration);
      if (autoPlay) this.play();
    } else if (this.mode === 'local' || this.mode === 'stream') {
      this.audioEl.src = track.url;
      this.audioEl.load();
      if (autoPlay) this.play();
    } else if (this.mode === 'youtube') {
      this.duration = track.duration || 0;
      this.callbacks.onDuration?.(this.duration);
      this.loadYouTubeAPI();
      if (this.ytReady && this.ytPlayer) {
        if (autoPlay) {
          this.ytPlayer.unMute();
          this.ytPlayer.setVolume(this.muted ? 0 : Math.round(this.volume * 100));
          this.ytPlayer.loadVideoById(track.youtubeId);
          this.ytPlayer.playVideo();
          this.isPlaying = true;
          this.callbacks.onPlayState?.(true);
        } else {
          this.ytPlayer.cueVideoById(track.youtubeId);
        }
      } else {
        this.pendingYtId = track.youtubeId;
        if (autoPlay) {
          this.isPlaying = true;
          this.callbacks.onPlayState?.(true);
        }
      }
    } else if (this.mode === 'soundcloud') {
      this.duration = track.duration || 0;
      this.callbacks.onDuration?.(this.duration);
      this.initSCWidget(track.soundcloudUrl, autoPlay);
      if (autoPlay) {
        this.isPlaying = true;
        this.callbacks.onPlayState?.(true);
      }
    } else if (this.mode === 'spotify') {
      this.duration = track.duration || 0;
      this.callbacks.onDuration?.(this.duration);
      if (autoPlay && this.spPlayUriFn) {
        if (this.spInitFailed) {
          this.callbacks.onError?.('Hãy mở http://127.0.0.1:4173/ trên Chrome hoặc Edge thật để phát Spotify Premium!');
          return;
        }
        if (!this.spReady || !this.spDeviceId) {
          // Queue silently and auto-play the instant Spotify SDK finishes connecting!
          this.pendingSpotifyUri = track.spotifyUri;
          this.isPlaying = true;
          this.callbacks.onPlayState?.(true);
          return;
        }
        this.spPlayer?.activateElement?.();
        this.spPlayUriFn(this.spDeviceId, track.spotifyUri)
          .then(() => {
            this.isPlaying = true;
            this.callbacks.onPlayState?.(true);
          })
          .catch((err) => {
            this.isPlaying = false;
            this.callbacks.onPlayState?.(false);
            this.callbacks.onError?.(err.message);
          });
      }
    }
  }

  stopCurrent() {
    this.isPlaying = false;
    this.stopSynthLoop();
    this.audioEl.pause();
    if (this.ytReady && this.ytPlayer && typeof this.ytPlayer.pauseVideo === 'function') {
      this.ytPlayer.pauseVideo();
    }
    if (this.scReady && this.scWidget) {
      this.scWidget.pause();
    }
    if (this.spReady && this.spPlayer) {
      this.spPlayer.pause().catch(() => {});
    }
  }

  play() {
    if (!this.currentTrack) return;
    this.isPlaying = true;
    this.callbacks.onPlayState?.(true);

    if (this.mode === 'synth') {
      this.ensureAudioContext();
      this.lastTickTs = performance.now();
      this.startSynthLoop();
    } else if (this.mode === 'local' || this.mode === 'stream') {
      if (this.mode === 'local') {
        this.ensureAudioContext();
        if (!this.mediaSource) {
          try {
            this.mediaSource = this.audioCtx.createMediaElementSource(this.audioEl);
            this.mediaSource.connect(this.masterGain);
          } catch {
            // Already connected or unsupported
          }
        }
      }
      this.audioEl.play().catch(() => {});
    } else if (this.mode === 'youtube') {
      if (this.ytReady && this.ytPlayer) {
        this.ytPlayer.unMute();
        this.ytPlayer.setVolume(this.muted ? 0 : Math.round(this.volume * 100));
        this.ytPlayer.playVideo();
      }
    } else if (this.mode === 'soundcloud') {
      if (this.scReady && this.scWidget) {
        this.scWidget.setVolume(this.muted ? 0 : Math.round(this.volume * 100));
        this.scWidget.play();
      }
    } else if (this.mode === 'spotify') {
      if (this.spReady && this.spPlayer) {
        this.spPlayer.resume().catch(() => {});
      }
    }
  }

  pause() {
    this.isPlaying = false;
    this.callbacks.onPlayState?.(false);

    if (this.mode === 'synth') {
      this.stopSynthLoop();
    } else if (this.mode === 'local' || this.mode === 'stream') {
      this.audioEl.pause();
    } else if (this.mode === 'youtube' && this.ytReady && this.ytPlayer) {
      this.ytPlayer.pauseVideo();
    } else if (this.mode === 'soundcloud' && this.scReady && this.scWidget) {
      this.scWidget.pause();
    } else if (this.mode === 'spotify' && this.spReady && this.spPlayer) {
      this.spPlayer.pause().catch(() => {});
    }
  }

  togglePlay() {
    if (this.isPlaying) this.pause();
    else this.play();
  }

  seek(seconds) {
    const clamped = Math.max(0, Math.min(seconds, this.duration || seconds));
    this.currentTime = clamped;

    if (this.mode === 'local' || this.mode === 'stream') {
      this.audioEl.currentTime = clamped;
    } else if (this.mode === 'youtube' && this.ytReady && this.ytPlayer) {
      this.ytPlayer.seekTo(clamped, true);
    } else if (this.mode === 'soundcloud' && this.scReady && this.scWidget) {
      this.scWidget.seekTo(clamped * 1000);
    } else if (this.mode === 'spotify' && this.spReady && this.spPlayer) {
      this.spPlayer.seek(Math.round(clamped * 1000)).catch(() => {});
    }
    this.callbacks.onTime?.(this.currentTime, this.duration);
  }

  setVolume(val) {
    this.volume = Math.max(0, Math.min(1, val));
    if (this.masterGain && this.audioCtx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.audioCtx.currentTime, 0.03);
    }
    this.audioEl.volume = this.muted ? 0 : this.volume;
    if (this.ytReady && this.ytPlayer) {
      this.ytPlayer.setVolume(this.muted ? 0 : Math.round(this.volume * 100));
    }
    if (this.scReady && this.scWidget) {
      this.scWidget.setVolume(this.muted ? 0 : Math.round(this.volume * 100));
    }
    if (this.spReady && this.spPlayer) {
      this.spPlayer.setVolume(this.muted ? 0 : this.volume).catch(() => {});
    }
  }

  setMuted(muted) {
    this.muted = muted;
    this.setVolume(this.volume);
  }

  // Called in requestAnimationFrame from app.js
  pollProgress() {
    if (!this.isPlaying) return;

    if (this.mode === 'synth') {
      const now = performance.now();
      const dt = (now - this.lastTickTs) / 1000;
      this.lastTickTs = now;
      this.currentTime += dt;
      if (this.currentTime >= this.duration) {
        this.currentTime = this.duration;
        this.stopSynthLoop();
        this.isPlaying = false;
        this.callbacks.onEnded?.();
        return;
      }
      this.callbacks.onTime?.(this.currentTime, this.duration);
    } else if (this.mode === 'local' || this.mode === 'stream') {
      this.currentTime = this.audioEl.currentTime || 0;
      this.duration = this.audioEl.duration || this.duration;
      this.callbacks.onTime?.(this.currentTime, this.duration);
    } else if (this.mode === 'youtube' && this.ytReady && this.ytPlayer) {
      this.currentTime = this.ytPlayer.getCurrentTime?.() || this.currentTime;
      const dur = this.ytPlayer.getDuration?.() || 0;
      if (dur > 0) this.duration = dur;
      this.callbacks.onTime?.(this.currentTime, this.duration);
    } else if (this.mode === 'soundcloud' && this.scReady && this.scWidget) {
      this.scPollCounter = (this.scPollCounter + 1) % 12;
      if (this.scPollCounter === 0) {
        this.scWidget.getPosition((ms) => {
          if (typeof ms === 'number') {
            this.currentTime = ms / 1000;
            this.callbacks.onTime?.(this.currentTime, this.duration);
          }
        });
      }
    } else if (this.mode === 'spotify' && this.spReady && this.spPlayer) {
      const now = performance.now();
      if (now - this.spLastPoll > 400) {
        this.spLastPoll = now;
        this.spPlayer.getCurrentState().then((st) => {
          if (!st || this.mode !== 'spotify') return;
          this.currentTime = (st.position || 0) / 1000;
          this.duration = (st.duration || 0) / 1000;
          this.callbacks.onTime?.(this.currentTime, this.duration);
        }).catch(() => {});
      }
    }

    // Smooth Mix / Crossfade Volume Envelope (Fade-In at start + Fade-Out at end)
    if (this.fadeInStartTs && this.crossfadeSec > 0) {
      const elapsed = (performance.now() - this.fadeInStartTs) / 1000;
      const ramp = Math.min(1, elapsed / Math.min(3.5, this.crossfadeSec));
      this.applyEffectiveVolume(this.volume * (0.08 + 0.92 * ramp));
      if (ramp >= 1) this.fadeInStartTs = 0;
    }

    if (
      this.crossfadeSec > 0 &&
      !this.crossfadeTriggered &&
      this.duration > this.crossfadeSec + 8 &&
      this.currentTime > 4
    ) {
      const remaining = this.duration - this.currentTime;
      if (remaining <= this.crossfadeSec && remaining > 0.35) {
        const factor = Math.max(0.05, remaining / this.crossfadeSec);
        this.applyEffectiveVolume(this.volume * factor);
      } else if (remaining <= 0.65) {
        this.crossfadeTriggered = true;
        this.callbacks.onEnded?.(true); // true = smooth crossfade transition!
      }
    }
  }

  getVisualizerBars(count = 24) {
    const bars = new Array(count).fill(4);
    if (!this.isPlaying) return bars;

    if (this.analyser && this.freqData && (this.mode === 'synth' || this.mode === 'local')) {
      this.analyser.getByteFrequencyData(this.freqData);
      for (let i = 0; i < count; i++) {
        const bin = Math.floor((i / count) * (this.freqData.length * 0.75));
        const val = this.freqData[bin] || 0;
        bars[i] = Math.max(4, Math.min(22, (val / 255) * 24));
      }
      return bars;
    }

    // Smooth harmonic fallback for YouTube
    const t = performance.now() / 220;
    for (let i = 0; i < count; i++) {
      const wave = Math.sin(t + i * 0.55) * 0.5 + 0.5;
      const wave2 = Math.cos(t * 0.7 - i * 0.3) * 0.5 + 0.5;
      bars[i] = 5 + (wave * 0.65 + wave2 * 0.35) * 15;
    }
    return bars;
  }

  // ---------- Dreamy Lo-Fi / Ambient Web Audio Synth ----------
  startSynthLoop() {
    this.stopSynthLoop();
    const cfg = this.currentTrack?.synth || {
      bpm: 78,
      chords: [
        [261.63, 329.63, 392.0, 493.88],
        [220.0, 261.63, 329.63, 392.0],
        [174.61, 220.0, 261.63, 329.63],
        [196.0, 246.94, 293.66, 392.0],
      ],
      melody: [523.25, 659.25, 587.33, 493.88, 523.25, 392.0, 440.0, 493.88],
    };

    const beatMs = (60 / cfg.bpm) * 1000;
    const playStep = () => {
      if (!this.isPlaying || this.mode !== 'synth' || !this.audioCtx) return;
      const now = this.audioCtx.currentTime;

      // Every 4 beats: warm Rhodes-like lush chord pad
      if (this.synthStep % 4 === 0) {
        const chordIdx = Math.floor(this.synthStep / 4) % cfg.chords.length;
        const chord = cfg.chords[chordIdx];
        chord.forEach((freq, i) => {
          this.triggerPadNote(freq, now + i * 0.04, (beatMs / 1000) * 3.8, 0.065);
        });
        // Deep warm sub-bass root
        this.triggerPadNote(chord[0] / 2, now, (beatMs / 1000) * 3.6, 0.11, 'sine');
      }

      // Gentle bell/plucked melody on off-beats
      if (this.synthStep % 2 === 1) {
        const note = cfg.melody[this.synthStep % cfg.melody.length];
        this.triggerPluck(note, now, 0.055);
      }

      // Soft lo-fi kick on 0 and 2
      if (this.synthStep % 4 === 0 || this.synthStep % 4 === 2) {
        this.triggerSoftKick(now);
      }

      this.synthStep++;
    };

    playStep();
    this.synthTimer = setInterval(playStep, beatMs);
  }

  stopSynthLoop() {
    if (this.synthTimer) {
      clearInterval(this.synthTimer);
      this.synthTimer = null;
    }
  }

  triggerPadNote(freq, startTime, duration, peakGain = 0.06, type = 'triangle') {
    const ctx = this.audioCtx;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, startTime);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(950, startTime);
    filter.frequency.exponentialRampToValueAtTime(420, startTime + duration);

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(peakGain, startTime + 0.18);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);

    osc.start(startTime);
    osc.stop(startTime + duration + 0.05);
  }

  triggerPluck(freq, startTime, peakGain = 0.05) {
    const ctx = this.audioCtx;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, startTime);

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(peakGain, startTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.9);

    osc.connect(gain);
    gain.connect(this.masterGain);

    osc.start(startTime);
    osc.stop(startTime + 0.95);
  }

  triggerSoftKick(startTime) {
    const ctx = this.audioCtx;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(115, startTime);
    osc.frequency.exponentialRampToValueAtTime(42, startTime + 0.14);

    gain.gain.setValueAtTime(0.14, startTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.22);

    osc.connect(gain);
    gain.connect(this.masterGain);

    osc.start(startTime);
    osc.stop(startTime + 0.24);
  }
}
