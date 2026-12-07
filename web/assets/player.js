(() => {
  'use strict';

  const A = window.LifeApp || {};
  const { state, el, t, esc, LANG, showToast, fmtLong, parseD, plural, dateParts, fmtDayMonth } = A;
  const T = t;
  const dayPhoneModel = () => (A.dayPhoneModel ? A.dayPhoneModel() : '');
  const ico = (name, cls) => (window.LifeIcons ? window.LifeIcons.svg(name, cls) : '');
  const setIcon = (node, name) => { if (node) node.innerHTML = ico(name); };

  // ---------- music ----------

  const SILENT_WAV = 'data:audio/wav;base64,UklGRqQCAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YYACAACAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICA=';

  function musicNorm(s) {
    return String(s || '').toLowerCase().replace(/ё/g, 'е').replace(/[^a-zа-я0-9]+/g, ' ').trim();
  }

  function musicKindLabel(kind) {
    const ru = { album: 'релиз альбома', playlist: 'плейлист', release: 'релиз', mention: 'упоминание', post: 'пост' };
    const en = { album: 'album release', playlist: 'playlist', release: 'release', mention: 'mention', post: 'post' };
    return (LANG === 'en' ? en : ru)[kind] || kind || '';
  }

  function musicTracksLabel(n) {
    if (LANG === 'en') return `${n} ${n === 1 ? t('audio.track') : t('audio.tracksN')}`;
    return `${n} ${plural(n, 'трек', 'трека', 'треков')}`;
  }

  function musicAlbumsLabel(n) {
    if (LANG === 'en') return `${n} ${n === 1 ? t('audio.album') : t('audio.albumsN')}`;
    return `${n} ${plural(n, 'альбом', 'альбома', 'альбомов')}`;
  }

  function fmtDuration(sec) {
    const s = Math.max(0, Math.round(Number(sec) || 0));
    const m = Math.floor(s / 60);
    return `${m}:${String(s % 60).padStart(2, '0')}`;
  }

  function musicTrackHTML(t, evIndex, trIndex) {
    const playable = !!t.id;
    return `<button type="button" class="music-track${playable ? '' : ' unresolved'}" data-me="${evIndex}" data-mt="${trIndex}" title="${esc(t.artist || '')} — ${esc(t.title || '')}">` +
      `<span class="music-track-play">${playable ? ico('play') : '…'}</span>` +
      `<span class="music-track-name"><b>${esc(t.title || T('app.trackFallback'))}</b><small>${esc(t.artist || '')}${t.album ? ' · ' + esc(t.album) : ''}</small></span>` +
      `<span class="music-track-dur">${t.duration ? fmtDuration(t.duration) : ''}</span>` +
      `</button>`;
  }

  function musicEventHTML(ev, index) {
    const tracks = ev.tracks || [];
    const shown = tracks.length > 6 ? tracks.slice(0, 5) : tracks;
    const rest = tracks.length - shown.length;
    const cover = ev.cover
      ? `<img class="music-cover" src="/api/music/cover/${encodeURIComponent(ev.cover)}?size=120" alt="" loading="lazy">`
      : `<span class="music-cover music-cover-empty">♪</span>`;
    const sub = [ev.artist, ev.year].filter(Boolean).join(' · ');
    const source = [ev.pre_birth
      ? t('common.beforeBirth')
      : ev.approx
        ? t('common.approx')
        : musicKindLabel(ev.kind), ev.source].filter(Boolean).join(' · ');
    const pre = ev.pre_birth && /^\d{4}-\d{2}-\d{2}$/.test(ev.date || '')
      ? `<div class="music-event-pre">${t('common.released')} ${esc(fmtLong(parseD(ev.date)))}</div>`
      : '';
    const text = ev.kind === 'spread' ? t('app.spreadNote') : ev.text;
    return `<article class="music-event${ev.approx ? ' approx' : ''}">` +
      `<div class="music-event-head">${cover}<div class="music-event-meta">` +
      `<div class="music-event-title">${esc(ev.title || ev.album || t('common.music'))}</div>` +
      (sub ? `<div class="music-event-sub">${esc(sub)}</div>` : '') +
      (source ? `<div class="music-event-kind">${esc(source)}</div>` : '') +
      pre +
      `</div></div>` +
      (text ? `<div class="music-event-text">${esc(text)}</div>` : '') +
      `<div class="music-tracks">${shown.map((t, i) => musicTrackHTML(t, index, i)).join('')}</div>` +
      (rest > 0 ? `<details class="music-more"><summary>${t('common.more')} ${rest}</summary><div class="music-tracks">` +
        tracks.slice(shown.length).map((t, i) => musicTrackHTML(t, index, shown.length + i)).join('') +
        `</div></details>` : '') +
      `</article>`;
  }

  function pickMusicMatch(songs, artist, title) {
    const nt = musicNorm(title);
    const na = musicNorm(artist);
    let best = null;
    let bestScore = -99;
    for (const song of songs || []) {
      const st = musicNorm(song.title);
      const sa = musicNorm(song.artist);
      if (!st) continue;
      let score = 0;
      if (st === nt) score = 8;
      else if (nt && (st.includes(nt) || nt.includes(st))) score = 3;
      else continue;
      if (na) {
        if (sa.includes(na) || na.includes(sa)) score += 5;
        else score -= 3;
      }
      if (score > bestScore) { bestScore = score; best = song; }
    }
    return bestScore >= 8 ? best : null;
  }

  async function resolveMusicTrack(track) {
    if (!track) return null;
    if (track.id) return track;
    const key = musicNorm(track.artist) + '|' + musicNorm(track.title);
    if (state.music.cache.has(key)) return state.music.cache.get(key);
    let songs = [];
    try {
      const res = await fetch('/api/music/search?q=' + encodeURIComponent(track.title || '') + '&artist=' + encodeURIComponent(track.artist || ''), {
        headers: { accept: 'application/json' },
      });
      if (res.ok) songs = (await res.json()).songs || [];
    } catch (e) {
      songs = [];
    }
    const best = pickMusicMatch(songs, track.artist, track.title);
    if (!best) {
      state.music.cache.set(key, null);
      return null;
    }
    track.id = best.id;
    track.album = track.album || best.album || '';
    track.duration = track.duration || best.duration || 0;
    track.cover = track.cover || best.cover || '';
    state.music.cache.set(key, track);
    return track;
  }

  function unlockMusicAudio() {
    if (state.music.unlocked || state.music.current) return;
    state.music.unlocked = true;
    const a = el.musicAudio;
    try {
      a.src = SILENT_WAV;
      a.muted = true;
      const p = a.play();
      if (p && p.then) {
        p.then(() => {
          a.pause();
          a.muted = false;
          if (state.music.current) a.setAttribute('src', '/api/music/stream/' + encodeURIComponent(state.music.current.id));
          else a.removeAttribute('src');
        }).catch(() => { a.muted = false; });
      }
    } catch (e) { a.muted = false; }
  }

  function musicQueueIndex(track) {
    const q = state.music.queue;
    if (!q.length) return -1;
    const byObject = q.indexOf(track);
    if (byObject >= 0) return byObject;
    if (track.id) {
      const byId = q.findIndex((x) => x && x.id === track.id);
      if (byId >= 0) return byId;
    }
    return 0;
  }

  async function musicPlayAt(index, auto = false) {
    const q = state.music.queue;
    for (let i = index; i < q.length; i++) {
      if (auto && (!q[i] || !q[i].id)) continue;
      const track = auto ? q[i] : await resolveMusicTrack(q[i]);
      if (!track || !track.id) continue;
      state.music.index = i;
      state.music.current = track;
      const a = el.musicAudio;
      a.src = '/api/music/stream/' + encodeURIComponent(track.id);
      updateMusicUI();
      updateMediaSession();
      try {
        await a.play();
        return true;
      } catch (e) {
        if (auto) continue;
        showToast(t('app.playAgain'));
        return false;
      }
    }
    return false;
  }

  async function playMusicTrack(track, queue) {
    unlockMusicAudio();
    const list = Array.isArray(queue) && queue.length ? queue : [track];
    state.music.queue = list;
    state.music.index = musicQueueIndex(track);
    const resolved = await resolveMusicTrack(track);
    if (!resolved || !resolved.id) {
      showToast(t('app.trackNotFound'));
      updateMusicUI();
      return;
    }
    state.music.current = resolved;
    const a = el.musicAudio;
    a.src = '/api/music/stream/' + encodeURIComponent(resolved.id);
    updateMusicUI();
    updateMediaSession();
    try {
      await a.play();
    } catch (e) {
      showToast(T('app.playAgain'));
    }
  }

  function updateMusicUI() {
    const a = el.musicAudio;
    const t = state.music.current;
    const playing = !!t && !a.paused;
    state.music.playing = playing;
    if (el.musicBar) el.musicBar.hidden = !t;
    if (el.app) el.app.classList.toggle('music-open', !!t);
    if (el.musicTitle) el.musicTitle.textContent = t ? t.title || T('app.trackFallback') : '—';
    if (el.musicArtist) {
      const bits = t ? [t.artist, t.album].filter(Boolean) : [];
      if (t && t._day && /^\d{4}-\d{2}-\d{2}$/.test(t._day)) {
        const d = parseD(t._day);
        bits.push(fmtDayMonth(d) + ' ' + dateParts(d).y);
      }
      el.musicArtist.textContent = bits.join(' · ');
    }
    if (el.musicPlay) {
      setIcon(el.musicPlay, playing ? 'pause' : 'play');
      el.musicPlay.title = playing ? T('app.pause') : T('app.play');
      el.musicPlay.setAttribute('aria-label', playing ? T('app.pause') : T('app.play'));
    }
    if (el.phonePlay) {
      el.phonePlay.hidden = !t;
      setIcon(el.phonePlay, playing ? 'pause' : 'play');
      el.phonePlay.title = playing ? T('app.pause') : T('app.play');
    }
    if (el.storyMusic) {
      el.storyMusic.hidden = !t;
      setIcon(el.storyMusic, playing ? 'pause' : 'play');
      el.storyMusic.title = playing ? T('app.pause') : T('app.play');
    }
    if (el.phone) {
      el.phone.classList.toggle('music-active', !!t);
      el.phone.title = t ? (playing ? T('app.eraMusic') + ': ' + T('app.pause') : T('app.eraMusic') + ': ' + T('app.play')) : T('app.eraMusic');
    }
    if (el.phoneModel) {
      if (t) el.phoneModel.textContent = playing ? '♪' : 'Ⅱ';
      else el.phoneModel.textContent = dayPhoneModel();
    }
    if (el.musicProgress) {
      const dur = Number(a.duration) || 0;
      el.musicProgress.style.width = t && dur > 0 ? Math.min(100, (a.currentTime / dur) * 100) + '%' : '0%';
    }
    const highlightId = t ? (t.id || '') : '';
    if (state.music.highlightId !== highlightId) {
      state.music.highlightId = highlightId;
      document.querySelectorAll('#dayMusicList .music-track').forEach((x) => {
        const ev = state.dayMusic[+x.dataset.me];
        const tr = ev && ev.tracks && ev.tracks[+x.dataset.mt];
        x.classList.toggle('playing', !!(tr && tr.id && tr.id === highlightId));
      });
    }
  }

  function toggleMusic() {
    unlockMusicAudio();
    const a = el.musicAudio;
    if (!state.music.current) { location.href = '/audio'; return; }
    if (a.paused) {
      if (!a.src) { musicPlayAt(Math.max(0, state.music.index)); return; }
      a.play().catch(() => showToast(T('app.playFailed')));
    } else {
      a.pause();
    }
  }

  function closeMusic() {
    const a = el.musicAudio;
    a.pause();
    a.removeAttribute('src');
    a.load();
    state.music.current = null;
    state.music.queue = [];
    state.music.index = -1;
    updateMusicUI();
    updateMediaSession();
  }

  function musicStep(dir) {
    if (!state.music.current) return;
    unlockMusicAudio();
    musicPlayAt(state.music.index + dir, true).then((ok) => {
      if (!ok) showToast(dir > 0 ? t('app.lastTrack') : t('app.firstTrack'));
    });
  }

  function updateMediaSession() {
    if (!('mediaSession' in navigator)) return;
    const t = state.music.current;
    if (!t) { navigator.mediaSession.metadata = null; return; }
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: t.title || '',
        artist: t.artist || '',
        album: t.album || '',
        artwork: t.cover ? [{ src: '/api/music/cover/' + encodeURIComponent(t.cover) + '?size=300', sizes: '300x300', type: 'image/jpeg' }] : [],
      });
    } catch (e) { /* older browsers */ }
  }

  function initMusicPlayer() {
    const a = el.musicAudio;
    if (!a) return;
    a.addEventListener('play', updateMusicUI);
    a.addEventListener('pause', updateMusicUI);
    a.addEventListener('timeupdate', updateMusicUI);
    a.addEventListener('ended', () => {
      musicPlayAt(state.music.index + 1, true).then((ok) => { if (!ok) closeMusic(); });
    });
    a.addEventListener('error', () => {
      if (state.music.current) showToast(t('app.playTrackFailed'));
    });
    if ('mediaSession' in navigator) {
      try {
        navigator.mediaSession.setActionHandler('play', () => a.play());
        navigator.mediaSession.setActionHandler('pause', () => a.pause());
        navigator.mediaSession.setActionHandler('nexttrack', () => musicStep(1));
        navigator.mediaSession.setActionHandler('previoustrack', () => musicStep(-1));
      } catch (e) { /* ignore */ }
    }
  }

  function initMusic() {
    if (el.openMusic) {
      el.openMusic.addEventListener('click', () => {
        el.settingsMenu.classList.remove('open');
        el.settingsBtn.setAttribute('aria-expanded', 'false');
        location.href = '/audio';
      });
    }
    if (el.musicAllBtn) el.musicAllBtn.addEventListener('click', () => { location.href = '/audio'; });
    if (el.audioBtn) el.audioBtn.addEventListener('click', () => { location.href = '/audio'; });
    if (el.dayMusicList) {
      el.dayMusicList.addEventListener('click', (e) => {
        const b = e.target.closest('.music-track');
        if (!b) return;
        const ev = state.dayMusic[+b.dataset.me];
        const tr = ev && ev.tracks && ev.tracks[+b.dataset.mt];
        if (!tr) return;
        b.classList.add('loading');
        playMusicTrack(tr, state.music.dayPlaylist.length ? state.music.dayPlaylist : ev.tracks).finally(() => {
          b.classList.remove('loading');
          const glyph = b.querySelector('.music-track-play');
          if (!tr.id) {
            b.classList.add('unavailable');
            if (glyph) glyph.textContent = '—';
          } else {
            b.classList.remove('unresolved', 'unavailable');
            if (glyph) glyph.innerHTML = ico('play');
            const small = b.querySelector('.music-track-name small');
            if (small) small.textContent = [tr.artist, tr.album].filter(Boolean).join(' · ');
            const dur = b.querySelector('.music-track-dur');
            if (dur && tr.duration) dur.textContent = fmtDuration(tr.duration);
          }
        });
      });
    }
    el.musicPlay.addEventListener('click', toggleMusic);
    el.musicPrev.addEventListener('click', () => musicStep(-1));
    el.musicNext.addEventListener('click', () => musicStep(1));
    el.musicClose.addEventListener('click', closeMusic);
    if (el.storyMusic) el.storyMusic.addEventListener('click', toggleMusic);
    if (el.phonePlay) {
      el.phonePlay.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleMusic();
      });
    }
    if (el.phone) {
      el.phone.setAttribute('role', 'button');
      el.phone.setAttribute('tabindex', '0');
      el.phone.addEventListener('click', () => toggleMusic());
      el.phone.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleMusic(); }
      });
    }
    initMusicPlayer();
  }


  window.LifePlayer = {
    trackHTML: musicTrackHTML,
    eventHTML: musicEventHTML,
    play: playMusicTrack,
    init: initMusic,
    toggle: toggleMusic,
    close: closeMusic,
    updateUI: updateMusicUI,
  };
})();
