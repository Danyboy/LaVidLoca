(() => {
  'use strict';

  const LC = window.LifeCollection;
  const LANG = LC.LANG;
  const t = (k) => LC.t('audio.' + k);
  const ico = LC.ico;
  const setIcon = (node, name) => { if (node) node.innerHTML = ico(name); };
  const $ = (s) => document.querySelector(s);
  const esc = LC.esc;
  const norm = LC.norm;

  const els = {
    main: $('#auMain'), title: $('#auTitle'), search: $('#auSearch'), stats: $('#auStats'),
    tabs: $('#auTabs'), player: $('#auPlayer'), play: $('#auPlay'), prev: $('#auPrev'), next: $('#auNext'),
    nowTitle: $('#auNowTitle'), nowArtist: $('#auNowArtist'), progress: $('#auProgress'),
    progressTrack: $('#auProgressTrack'), miniCover: $('#auMiniCover'), miniEmpty: $('#auMiniEmpty'),
    audio: $('#auAudio'),
  };

  const state = {
    view: 'albums', q: '', albums: [], albumOffset: 0, albumHasMore: true, albumLoading: false, albumSeq: 0,
    detail: null, library: [], libraryLoaded: false, trackLimit: 200,
    allAlbums: [], allLoaded: false, allLoading: false,
    events: [], eventsLoaded: false, listenedList: [],
    queue: [], index: -1, current: null, playing: false,
  };
  const coverCache = new Map();
  let observer = null;

  function fmtDuration(sec) {
    const n = Math.max(0, Math.round(sec || 0));
    const m = Math.floor(n / 60);
    const s = n % 60;
    return m + ':' + String(s).padStart(2, '0');
  }

  function albumName(name) {
    let n = String(name || '').replace(/^!\s*/, '').trim();
    if (!n || n === '?' || n === '[Unknown Album]') return t('unknownAlbum');
    return n.charAt(0).toUpperCase() + n.slice(1);
  }

  async function api(url) {
    const res = await fetch(url, { headers: { accept: 'application/json' } });
    if (res.status === 401) { location.href = '/login'; throw new Error('unauthorized'); }
    return res;
  }

  function setStats(text) { els.stats.textContent = text || ''; }

  // ---------- albums ----------

  async function loadAlbums(reset) {
    if (state.albumLoading && !reset) return;
    const seq = (state.albumSeq = (state.albumSeq || 0) + 1);
    state.albumLoading = true;
    if (reset) { state.albums = []; state.albumOffset = 0; state.albumHasMore = true; }
    try {
      const q = state.q;
      const res = await api('/api/music/albums?offset=' + state.albumOffset + '&size=60' + (q ? '&q=' + encodeURIComponent(q) : ''));
      if (!res.ok) throw new Error('albums ' + res.status);
      const data = await res.json();
      if (seq !== state.albumSeq || state.view !== 'albums' || state.detail) return;
      state.albums = reset ? (data.albums || []) : state.albums.concat(data.albums || []);
      state.albumOffset = data.nextOffset != null ? data.nextOffset : state.albumOffset + (data.albums || []).length;
      state.albumHasMore = !!data.hasMore;
      renderAlbums();
    } catch (e) {
      if (seq !== state.albumSeq) return;
      els.main.innerHTML = `<div class="au-empty">${esc(t('loadError'))}</div>`;
      setStats('');
    } finally {
      if (seq === state.albumSeq) state.albumLoading = false;
    }
  }

  function albumCard(a) {
    const cover = a.cover
      ? `<img class="au-img" src="/api/music/cover/${encodeURIComponent(a.cover)}?size=300" alt="" loading="lazy">`
      : `<span class="au-cover-empty">${ico('music')}</span>`;
    const sub = [a.artist, a.year].filter(Boolean).join(' · ');
    return `<button type="button" class="au-album" data-album="${esc(a.id)}">` +
      `<span class="au-cover">${cover}</span>` +
      `<span class="au-album-name">${esc(albumName(a.name))}</span>` +
      `<span class="au-album-sub">${esc(sub || t('album'))}</span></button>`;
  }

  function renderAlbums() {
    if (state.detail) { renderDetail(); return; }
    if (!state.albums.length) {
      els.main.innerHTML = `<div class="au-empty">${esc(state.q ? t('emptyAlbums') : t('emptyAlbums'))}</div>`;
      setStats('');
      return;
    }
    els.main.innerHTML = `<div class="au-albums">${state.albums.map(albumCard).join('')}</div>` +
      (state.albumHasMore ? '<div class="au-sentinel"></div>' : '');
    setStats(`${state.albums.length} ${t('albumsN')}`);
    observeSentinel('albums');
  }

  function albumURL(id) {
    try { history.replaceState(null, '', '/audio' + (id ? '?album=' + encodeURIComponent(id) : '')); } catch (_) { /* noop */ }
  }

  async function openAlbum(id) {
    albumURL(id);
    els.main.innerHTML = `<div class="au-empty">${esc(t('loading'))}</div>`;
    try {
      const res = await api('/api/music/album/' + encodeURIComponent(id));
      if (!res.ok) throw new Error('album ' + res.status);
      state.detail = await res.json();
      renderDetail();
      els.main.scrollTop = 0;
    } catch (e) {
      els.main.innerHTML = `<div class="au-empty">${esc(t('loadError'))}</div>`;
    }
  }

  function trackRow(track, i, opts = {}) {
    const playing = state.current && track.id && state.current.id === track.id;
    const glyph = opts.index ? `<span class="au-track-index">${i + 1}</span>` : `<span class="au-track-play">${playing ? ico('pause') : ico('play')}</span>`;
    return `<button type="button" class="au-track${playing ? ' playing' : ''}" data-track="${i}">` +
      glyph +
      `<span class="au-track-name"><b>${esc(track.title || '')}</b><small>${esc(track.artist || '')}</small></span>` +
      `<span class="au-track-dur">${track.duration ? fmtDuration(track.duration) : ''}</span></button>`;
  }

  function renderDetail() {
    const d = state.detail;
    if (!d || !d.album) { state.detail = null; renderCurrentList(); return; }
    const album = d.album;
    const tracks = d.tracks || [];
    const cover = album.cover
      ? `<img class="au-img" src="/api/music/cover/${encodeURIComponent(album.cover)}?size=400" alt="">`
      : `<span class="au-cover-empty">${ico('music')}</span>`;
    const bits = [album.artist, album.year, `${tracks.length} ${t('tracksN')}`].filter(Boolean);
    els.main.innerHTML = `<div class="au-detail-head">` +
      `<div class="au-detail-cover">${cover}</div>` +
      `<div class="au-detail-meta"><h2>${esc(albumName(album.name))}</h2><p>${esc(bits.join(' · '))}</p>` +
      `<div class="au-detail-actions"><button type="button" class="au-play-all" data-play-all>${ico('play')} ${esc(t('playAll'))}</button>` +
      `<button type="button" class="au-back-inline" data-back>${ico('left')} ${esc(t('back'))}</button></div></div></div>` +
      `<div class="au-tracks">${tracks.map((tr, i) => trackRow(tr, i, { index: true })).join('')}</div>`;
    setStats(`${tracks.length} ${t('tracksN')}`);
    els.main.querySelector('[data-play-all]').addEventListener('click', () => {
      if (tracks.length) playQueue(tracks, 0);
    });
    els.main.querySelector('[data-back]').addEventListener('click', () => {
      state.detail = null;
      albumURL('');
      renderCurrentList();
      els.main.scrollTop = 0;
    });
    els.main.querySelectorAll('.au-track[data-track]').forEach((b) => {
      b.addEventListener('click', () => {
        const i = +b.dataset.track;
        if (tracks[i]) playQueue(tracks, i);
      });
    });
  }

  // ---------- tracks ----------

  async function loadLibrary() {
    if (state.libraryLoaded) return;
    try {
      const res = await api('/api/music/library');
      if (!res.ok) throw new Error('library ' + res.status);
      const data = await res.json();
      state.library = data.tracks || [];
      state.libraryLoaded = true;
      if (state.view === 'tracks') renderTracks();
    } catch (e) {
      state.library = [];
      state.libraryLoaded = true;
      if (state.view === 'tracks') els.main.innerHTML = `<div class="au-empty">${esc(t('loadError'))}</div>`;
    }
  }

  function filteredTracks() {
    const q = norm(state.q);
    if (!q) return state.library;
    return state.library.filter((x) => norm((x.artist || '') + ' ' + (x.title || '') + ' ' + (x.album || '')).includes(q));
  }

  function renderTracks() {
    if (!state.libraryLoaded) {
      els.main.innerHTML = `<div class="au-empty">${esc(t('loading'))}</div>`;
      loadLibrary();
      return;
    }
    const all = filteredTracks();
    if (!all.length) {
      els.main.innerHTML = `<div class="au-empty">${esc(t('emptyTracks'))}</div>`;
      setStats('0');
      return;
    }
    const shown = all.slice(0, state.trackLimit);
    els.main.innerHTML = `<div class="au-tracks">${shown.map((tr, i) => trackRow(tr, i)).join('')}</div>` +
      (shown.length < all.length ? '<div class="au-sentinel"></div>' : '');
    setStats(`${all.length} ${t('tracksN')}`);
    els.main.querySelectorAll('.au-track[data-track]').forEach((b) => {
      b.addEventListener('click', () => {
        const i = +b.dataset.track;
        if (shown[i]) playQueue(shown, i);
      });
    });
    observeSentinel('tracks');
  }


  // ---------- artists / released / listened ----------

  async function loadAllAlbums() {
    if (state.allLoaded || state.allLoading) return;
    state.allLoading = true;
    els.main.innerHTML = `<div class="au-empty">${esc(t('loading'))}</div>`;
    setStats('');
    try {
      let offset = 0;
      let all = [];
      for (let page = 0; page < 30; page += 1) {
        const res = await api('/api/music/albums?offset=' + offset + '&size=100');
        if (!res.ok) throw new Error('albums ' + res.status);
        const data = await res.json();
        const list = data.albums || [];
        all = all.concat(list);
        offset = data.nextOffset != null ? data.nextOffset : offset + list.length;
        if (!data.hasMore || !list.length) break;
      }
      state.allAlbums = all;
      state.allLoaded = true;
      if (state.view === 'artists' || state.view === 'released') renderGroupedAlbums();
    } catch (e) {
      els.main.innerHTML = `<div class="au-empty">${esc(t('loadError'))}</div>`;
    } finally {
      state.allLoading = false;
    }
  }

  function filteredAlbums() {
    const q = norm(state.q);
    if (!q) return state.allAlbums.slice();
    return state.allAlbums.filter((a) => norm((a.name || '') + ' ' + (a.artist || '') + ' ' + (a.year || '')).includes(q));
  }

  function renderGroupedAlbums() {
    if (!state.allLoaded) { loadAllAlbums(); return; }
    const kind = state.view;
    const albums = filteredAlbums();
    if (!albums.length) {
      els.main.innerHTML = `<div class="au-empty">${esc(t('emptyAlbums'))}</div>`;
      setStats('0');
      return;
    }
    const groups = new Map();
    for (const a of albums) {
      const key = kind === 'artists'
        ? ((a.artist || '').trim() || t('noArtist'))
        : (a.year ? String(a.year) : t('unknownYear'));
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(a);
    }
    const entries = [...groups.entries()].sort((a, b) => {
      if (kind === 'released') {
        if (a[0] === t('unknownYear')) return 1;
        if (b[0] === t('unknownYear')) return -1;
        return b[0].localeCompare(a[0]);
      }
      return b[1].length - a[1].length || a[0].localeCompare(b[0], LANG === 'ru' ? 'ru' : 'en');
    });
    els.main.innerHTML = entries.map(([title, list]) => {
      const sorted = list.slice().sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), LANG === 'ru' ? 'ru' : 'en'));
      return `<section class="au-group"><h2>${esc(title)} <b>${list.length}</b></h2><div class="au-albums">${sorted.map(albumCard).join('')}</div></section>`;
    }).join('');
    setStats(`${albums.length} ${t('albumsN')}`);
  }

  async function loadEvents() {
    if (state.eventsLoaded) return;
    els.main.innerHTML = `<div class="au-empty">${esc(t('loading'))}</div>`;
    try {
      const res = await api('/api/music/events');
      if (!res.ok) throw new Error('events ' + res.status);
      const data = await res.json();
      state.events = data.events || [];
      state.eventsLoaded = true;
      if (state.view === 'listened') renderListened();
    } catch (e) {
      state.events = [];
      state.eventsLoaded = true;
      els.main.innerHTML = `<div class="au-empty">${esc(t('loadError'))}</div>`;
    }
  }

  function filteredEvents() {
    const q = norm(state.q);
    const list = q
      ? state.events.filter((ev) => norm((ev.title || '') + ' ' + (ev.artist || '') + ' ' + (ev.album || '') + ' ' + (ev.date || '')).includes(q))
      : state.events.slice();
    return list.slice().sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
  }

  function renderListened() {
    if (!state.eventsLoaded) { loadEvents(); return; }
    const list = filteredEvents();
    state.listenedList = list;
    if (!list.length) {
      els.main.innerHTML = `<div class="au-empty">${esc(t('noEvents'))}</div>`;
      setStats('0');
      return;
    }
    const groups = new Map();
    for (const ev of list) {
      const year = (ev.date || '').slice(0, 4) || t('unknownYear');
      if (!groups.has(year)) groups.set(year, []);
      groups.get(year).push(ev);
    }
    let idx = 0;
    const html = [...groups.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([year, events]) =>
      `<section class="au-group"><h2>${esc(year)} <b>${events.length}</b></h2><div class="au-events">` +
      events.map((ev) => {
        const i = idx++;
        const n = (ev.tracks || []).length;
        const trackWord = n === 1 ? t('track') : t('tracksN');
        const meta = [ev.artist, ev.date, n ? `${n} ${trackWord}` : ''].filter(Boolean).join(' · ');
        return `<button type="button" class="au-event${n ? '' : ' unavailable'}" data-event="${i}">` +
          `<span class="au-event-play">${n ? ico('play') : '—'}</span>` +
          `<span class="au-event-main"><b>${esc(ev.title || ev.album || (LANG === 'en' ? 'Music' : 'Музыка'))}</b>` +
          `<small>${esc(meta)}</small></span></button>`;
      }).join('') + `</div></section>`).join('');
    els.main.innerHTML = html;
    setStats(`${list.length} ${t('eventsN')}`);
    els.main.querySelectorAll('.au-event[data-event]').forEach((b) => {
      b.addEventListener('click', () => {
        const ev = state.listenedList[+b.dataset.event];
        if (ev && ev.tracks && ev.tracks.length) playQueue(ev.tracks, 0);
      });
    });
  }

  function renderCurrentList() {
    if (state.view === 'tracks') renderTracks();
    else if (state.view === 'artists' || state.view === 'released') renderGroupedAlbums();
    else if (state.view === 'listened') renderListened();
    else renderAlbums();
  }

  function observeSentinel(kind) {
    if (observer) observer.disconnect();
    const sentinel = els.main.querySelector('.au-sentinel');
    if (!sentinel) return;
    observer = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      if (kind === 'albums') {
        if (state.albumHasMore && !state.albumLoading) loadAlbums(false);
      } else if (kind === 'tracks') {
        const all = filteredTracks();
        if (state.trackLimit < all.length) {
          state.trackLimit = Math.min(state.trackLimit + 200, all.length);
          renderTracks();
        }
      }
    }, { root: els.main, rootMargin: '700px' });
    observer.observe(sentinel);
  }

  // ---------- player ----------

  function pickMatch(songs, artist, title) {
    const na = norm(artist);
    const nt = norm(title);
    let best = null;
    let bestScore = -1;
    for (const s of songs || []) {
      if (!s || !s.id) continue;
      const sa = norm(s.artist);
      const st = norm(s.title);
      let score = 0;
      if (nt && st === nt) score += 4;
      else if (nt && st.includes(nt)) score += 2;
      if (na && sa === na) score += 3;
      else if (na && sa.includes(na)) score += 1;
      if (score > bestScore) { bestScore = score; best = s; }
    }
    return best;
  }

  async function resolveTrack(track) {
    if (!track) return null;
    if (track.id) return track;
    const key = norm(track.artist) + '|' + norm(track.title);
    if (coverCache.has(key)) return coverCache.get(key);
    try {
      const res = await api('/api/music/search?q=' + encodeURIComponent(track.title || '') + '&artist=' + encodeURIComponent(track.artist || ''));
      const data = res.ok ? await res.json() : { songs: [] };
      const best = pickMatch(data.songs, track.artist, track.title);
      if (!best) { coverCache.set(key, null); return null; }
      track.id = best.id;
      track.album = track.album || best.album || '';
      track.duration = track.duration || best.duration || 0;
      track.cover = track.cover || best.cover || '';
      coverCache.set(key, track);
      return track;
    } catch (e) {
      coverCache.set(key, null);
      return null;
    }
  }

  const SILENT_WAV = 'data:audio/wav;base64,UklGRqQCAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YYACAACAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICA=';

  function unlockAudio() {
    if (state.unlocked) return;
    state.unlocked = true;
    try {
      els.audio.src = SILENT_WAV;
      els.audio.muted = true;
      const p = els.audio.play();
      if (p && p.then) {
        p.then(() => {
          els.audio.pause();
          els.audio.muted = false;
          if (!state.current) els.audio.removeAttribute('src');
        }).catch(() => { els.audio.muted = false; });
      }
    } catch (e) { /* ignore */ }
  }

  async function playQueue(queue, index) {
    unlockAudio();
    const raw = queue[index];
    if (!raw) return;
    const resolved = await resolveTrack(raw);
    if (!resolved || !resolved.id) {
      setStats(t('cannotPlay'));
      return;
    }
    state.queue = queue;
    state.index = index;
    state.current = resolved;
    els.player.hidden = false;
    els.audio.src = '/api/music/stream/' + encodeURIComponent(resolved.id);
    updatePlayer();
    try {
      await els.audio.play();
    } catch (e) {
      setStats(t('tapPlay'));
    }
  }

  function updatePlayer() {
    const cur = state.current;
    const playing = !!cur && !els.audio.paused;
    state.playing = playing;
    setIcon(els.play, playing ? 'pause' : 'play');
    els.play.setAttribute('aria-label', playing ? t('pause') : t('play'));
    els.nowTitle.textContent = cur ? (cur.title || '') : '—';
    els.nowArtist.textContent = cur ? [cur.artist, cur.album].filter(Boolean).join(' · ') : '';
    if (cur && cur.cover) {
      els.miniCover.hidden = false;
      els.miniEmpty.hidden = true;
      els.miniCover.src = '/api/music/cover/' + encodeURIComponent(cur.cover) + '?size=120';
    } else {
      els.miniCover.hidden = true;
      els.miniEmpty.hidden = false;
    }
    if ('mediaSession' in navigator && cur) {
      try {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: cur.title || '', artist: cur.artist || '', album: cur.album || '',
          artwork: cur.cover ? [{ src: '/api/music/cover/' + encodeURIComponent(cur.cover) + '?size=300', sizes: '300x300', type: 'image/jpeg' }] : [],
        });
      } catch (e) { /* older */ }
    }
  }

  function playAt(dir) {
    if (!state.queue.length) return;
    let i = state.index + dir;
    if (i < 0) i = state.queue.length - 1;
    if (i >= state.queue.length) i = 0;
    playQueue(state.queue, i);
  }

  function wirePlayer() {
    els.audio.addEventListener('play', updatePlayer);
    els.audio.addEventListener('pause', updatePlayer);
    els.audio.addEventListener('timeupdate', () => {
      const d = els.audio.duration || 0;
      const p = d ? Math.min(1, els.audio.currentTime / d) : 0;
      els.progress.style.width = (p * 100).toFixed(2) + '%';
    });
    els.audio.addEventListener('ended', () => playAt(1));
    els.audio.addEventListener('error', () => { if (state.current) setStats(t('cannotPlay')); });
    els.play.addEventListener('click', () => {
      if (!state.current) { if (state.queue.length) playQueue(state.queue, 0); return; }
      if (els.audio.paused) els.audio.play().catch(() => {}); else els.audio.pause();
    });
    els.prev.addEventListener('click', () => playAt(-1));
    els.next.addEventListener('click', () => playAt(1));
    els.progressTrack.addEventListener('click', (e) => {
      const d = els.audio.duration || 0;
      if (!d) return;
      const r = els.progressTrack.getBoundingClientRect();
      els.audio.currentTime = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * d;
    });
    if ('mediaSession' in navigator) {
      try {
        navigator.mediaSession.setActionHandler('play', () => els.audio.play());
        navigator.mediaSession.setActionHandler('pause', () => els.audio.pause());
        navigator.mediaSession.setActionHandler('nexttrack', () => playAt(1));
        navigator.mediaSession.setActionHandler('previoustrack', () => playAt(-1));
      } catch (e) { /* ignore */ }
    }
  }

  // ---------- views + wiring ----------

  function setView(view) {
    state.view = view;
    state.detail = null;
    albumURL('');
    state.trackLimit = 200;
    els.tabs.querySelectorAll('[data-view]').forEach((b) => b.classList.toggle('active', b.dataset.view === view));
    els.search.placeholder = view === 'tracks' ? t('searchTracks') : view === 'listened' ? t('searchMusic') : t('searchAlbums');
    if (view === 'albums') {
      loadAlbums(true);
    } else if (view === 'tracks') {
      if (state.libraryLoaded) renderTracks(); else { els.main.innerHTML = `<div class="au-empty">${esc(t('loading'))}</div>`; loadLibrary(); }
    } else if (view === 'listened') {
      if (state.eventsLoaded) renderListened(); else loadEvents();
    } else {
      if (state.allLoaded) renderGroupedAlbums(); else loadAllAlbums();
    }
    els.main.scrollTop = 0;
  }

  function setLabels() {
    document.title = LANG === 'ru' ? 'life — музыка' : 'life — music';
    els.title.textContent = t('title');
    els.search.placeholder = t('searchAlbums');
    els.tabs.querySelector('[data-view="albums"] .au-view-label').textContent = t('albums');
    els.tabs.querySelector('[data-view="artists"] .au-view-label').textContent = t('artists');
    els.tabs.querySelector('[data-view="listened"] .au-view-label').textContent = t('listened');
    els.tabs.querySelector('[data-view="released"] .au-view-label').textContent = t('released');
    els.tabs.querySelector('[data-view="tracks"] .au-view-label').textContent = t('tracks');
    els.gear = document.querySelector('.au-gear');
    if (els.gear) els.gear.setAttribute('title', t('settings'));
    els.prev.setAttribute('aria-label', t('prev'));
    els.next.setAttribute('aria-label', t('next'));
  }

  function wire() {
    setLabels();
    els.tabs.addEventListener('click', (e) => {
      const b = e.target.closest('[data-view]');
      if (b) setView(b.dataset.view);
    });
    let timer = 0;
    const searchToggle = document.getElementById('auSearchToggle');
    const setSearchOpen = (open) => {
      document.body.classList.toggle('search-open', open);
      if (searchToggle) searchToggle.setAttribute('aria-expanded', String(open));
      if (open) setTimeout(() => els.search.focus(), 30);
    };
    if (searchToggle) searchToggle.addEventListener('click', () => setSearchOpen(!document.body.classList.contains('search-open')));
    els.search.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !els.search.value) setSearchOpen(false);
    });
    els.search.addEventListener('input', () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        state.q = els.search.value.trim();
        state.trackLimit = 200;
        if (state.view === 'albums') loadAlbums(true);
        else if (state.view === 'tracks') renderTracks();
        else if (state.view === 'listened') renderListened();
        else if (state.allLoaded) renderGroupedAlbums();
        else loadAllAlbums();
      }, 250);
    });
    els.main.addEventListener('click', (e) => {
      const album = e.target.closest('[data-album]');
      if (album) openAlbum(album.dataset.album);
    });
    els.main.addEventListener('error', (e) => {
      const img = e.target;
      if (!img || img.tagName !== 'IMG' || !img.classList.contains('au-img')) return;
      const span = document.createElement('span');
      span.className = 'au-cover-empty';
      span.innerHTML = ico('music');
      img.replaceWith(span);
    }, true);
    els.miniCover.addEventListener('error', () => { els.miniCover.hidden = true; els.miniEmpty.hidden = false; });
    wirePlayer();
    const params = new URLSearchParams(location.search);
    const deepAlbum = params.get('album');
    const deepTrack = params.get('track');
    if (deepTrack) {
      state.view = 'tracks';
      els.tabs.querySelectorAll('[data-view]').forEach((b) => b.classList.toggle('active', b.dataset.view === 'tracks'));
      els.main.innerHTML = `<div class="au-empty">${esc(t('loading'))}</div>`;
      loadLibrary().then(() => {
        const fallback = {
          id: deepTrack,
          title: params.get('title') || '',
          artist: params.get('artist') || '',
          album: params.get('album') || '',
          duration: Number(params.get('duration')) || 0,
        };
        const track = state.library.find((x) => x.id === deepTrack) ||
          ((fallback.title || fallback.artist) ? fallback : null);
        if (track) playQueue([track], 0);
        else setView('tracks');
      });
    } else if (deepAlbum) {
      els.tabs.querySelectorAll('[data-view]').forEach((b) => b.classList.toggle('active', b.dataset.view === 'albums'));
      openAlbum(deepAlbum);
    } else {
      setView('albums');
    }
  }

  wire();
})();
