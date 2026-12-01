(() => {
  'use strict';

  const LANG = window.LifeI18n ? window.LifeI18n.lang : 'en';
  const t = (k) => (window.LifeI18n ? window.LifeI18n.t(k) : k);
  const ico = (name) => (window.LifeIcons ? window.LifeIcons.svg(name) : '');
  const setIcon = (node, name) => { if (node) node.innerHTML = ico(name); };
  document.title = t('calendar.title');

  const $ = (s) => document.querySelector(s);
  const DAY = 86400000;
  const NF = new Intl.NumberFormat(LANG === 'ru' ? 'ru-RU' : 'en-US');
  const ZOOMS = ['life', 'year10', 'year3', 'year', 'quarter', 'month', 'day'];
  const MONTHS = LANG === 'ru'
    ? ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря']
    : ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const SHORT = LANG === 'ru'
    ? ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек']
    : ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  const els = {
    zooms: $('#calZooms'), prev: $('#calPrev'), next: $('#calNext'),
    label: $('#calLabel'), count: $('#calCount'), grid: $('#calGrid'),
    empty: $('#calEmpty'), sentinel: $('#calSentinel'), player: $('#calPlayer'),
    play: $('#calPlay'), close: $('#calClose'), title: $('#calTitle'),
    artist: $('#calArtist'), progress: $('#calProgress'), audio: $('#calAudio'),
  };

  const state = {
    anchor: todayUtc(),
    zoom: 'life',
    days: [],
    groups: [],
    by: '',
    offset: 0,
    total: 0,
    hasMore: true,
    loading: false,
    current: null,
    seq: 0,
  };

  const esc = (value) => String(value == null ? '' : value).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
  const photoSrc = (p, size) => (p && p.url ? p.url : `/api/photo/${encodeURIComponent(p && p.id || '')}?size=${size}`);

  function todayUtc() {
    const d = new Date();
    return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  }
  function parseD(s) {
    const p = String(s).split('-').map(Number);
    return Date.UTC(p[0], p[1] - 1, p[2]);
  }
  function fmtD(ts) {
    return new Date(ts).toISOString().slice(0, 10);
  }
  function parts(ts) {
    const d = new Date(ts);
    return { y: d.getUTCFullYear(), m: d.getUTCMonth(), d: d.getUTCDate() };
  }
  function shortDate(s) {
    const p = parts(parseD(s));
    return `${p.d} ${SHORT[p.m]} ${p.y}`;
  }
  function moneyShort(v) {
    const n = Number(v) || 0;
    if (n >= 10000) return Math.round(n / 1000) + 'k';
    if (n >= 1000) return (n / 1000).toFixed(1).replace('.0', '') + 'k';
    return String(Math.round(n));
  }
  function plural(n, one, few, many) {
    const m10 = n % 10;
    const m100 = n % 100;
    if (m10 === 1 && m100 !== 11) return one;
    if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
    return many;
  }
  function daysLabel(n) {
    const num = NF.format(n);
    return LANG === 'ru' ? `${num} ${plural(n, 'день', 'дня', 'дней')}` : `${num} ${n === 1 ? 'day' : 'days'}`;
  }
  function monthsLabel(n) {
    const num = NF.format(n);
    return LANG === 'ru' ? `${num} ${plural(n, 'месяц', 'месяца', 'месяцев')}` : `${num} ${n === 1 ? 'month' : 'months'}`;
  }
  function groupByFor(zoom) {
    return ['life', 'year10', 'year3', 'year'].includes(zoom) ? 'month' : '';
  }
  function groupLabel(key) {
    const k = String(key || '');
    if (k.length === 4) return k;
    const [y, m] = k.split('-').map(Number);
    const name = SHORT[m - 1] || '';
    return `${name.charAt(0).toUpperCase() + name.slice(1)} ${y}`;
  }

  const zoomLabels = {
    life: t('calendar.life'),
    year10: t('calendar.year10'),
    year3: t('calendar.year3'),
    year: t('calendar.year'),
    quarter: t('calendar.quarter'),
    month: t('calendar.month'),
    day: t('calendar.day'),
  };

  function rangeFor(zoom, anchor) {
    const p = parts(anchor);
    if (zoom === 'life') {
      return { from: '1990-01-01', to: '2100-12-31', label: zoomLabels.life };
    }
    if (zoom === 'year10') {
      const y = p.y;
      return { from: `${y - 9}-01-01`, to: `${y}-12-31`, label: `${y - 9} — ${y}` };
    }
    if (zoom === 'year3') {
      const y = p.y;
      return { from: `${y - 2}-01-01`, to: `${y}-12-31`, label: `${y - 2} — ${y}` };
    }
    if (zoom === 'year') {
      return { from: `${p.y}-01-01`, to: `${p.y}-12-31`, label: `${p.y}` };
    }
    if (zoom === 'quarter') {
      const q = Math.floor(p.m / 3);
      const from = Date.UTC(p.y, q * 3, 1);
      const to = Date.UTC(p.y, q * 3 + 3, 1) - DAY;
      const qn = q + 1;
      return {
        from: fmtD(from), to: fmtD(to),
        label: LANG === 'ru' ? `${qn} кв. ${p.y}` : `Q${qn} ${p.y}`,
      };
    }
    if (zoom === 'month') {
      return {
        from: fmtD(Date.UTC(p.y, p.m, 1)),
        to: fmtD(Date.UTC(p.y, p.m + 1, 1) - DAY),
        label: `${MONTHS[p.m]} ${p.y}`,
      };
    }
    return { from: fmtD(anchor), to: fmtD(anchor), label: `${p.d} ${MONTHS[p.m]} ${p.y}` };
  }

  function shiftAnchor(dir) {
    if (state.zoom === 'life') return;
    const p = parts(state.anchor);
    if (state.zoom === 'year10') state.anchor = Date.UTC(p.y + dir * 10, 0, 1);
    else if (state.zoom === 'year3') state.anchor = Date.UTC(p.y + dir * 3, 0, 1);
    else if (state.zoom === 'year') state.anchor = Date.UTC(p.y + dir, 0, 1);
    else if (state.zoom === 'quarter') state.anchor = Date.UTC(p.y, p.m + dir * 3, 1);
    else if (state.zoom === 'month') state.anchor = Date.UTC(p.y, p.m + dir, 1);
    else state.anchor += dir * DAY;
  }

  function syncURL() {
    const u = new URL(location.href);
    u.searchParams.set('date', fmtD(state.anchor));
    u.searchParams.set('zoom', state.zoom);
    history.replaceState(null, '', u);
  }

  function updateChrome() {
    const range = rangeFor(state.zoom, state.anchor);
    els.label.textContent = range.label;
    let count = '';
    if (!state.loading && state.total) {
      if (state.by === 'month') count = monthsLabel(state.total);
      else if (state.by === 'year') count = state.total + (LANG === 'ru' ? ' г.' : ' y.');
      else count = daysLabel(state.total);
    }
    els.count.textContent = state.loading ? '…' : count;
    els.prev.disabled = state.zoom === 'life';
    els.next.disabled = state.zoom === 'life';
    [...els.zooms.querySelectorAll('button')].forEach((b) => {
      b.classList.toggle('active', b.dataset.zoom === state.zoom);
    });
  }

  function musicBadge(d) {
    const tracks = d.music || [];
    if (!tracks.length) return '';
    const t = tracks[0];
    const title = [t.artist, t.title].filter(Boolean).join(' — ');
    const playing = state.current && state.current.id === t.id ? ' playing' : '';
    return `<button type="button" class="cal-badge cal-music${playing}" data-id="${esc(t.id)}" data-title="${esc(t.title || '')}" data-artist="${esc(t.artist || '')}" title="${esc(title)}" aria-label="${esc(title)}">${ico('play')}</button>`;
  }

  function tileHTML(d, index) {
    const p = d.photo || {};
    const big = state.zoom !== 'day' && index > 0 && index % 19 === 0;
    const badges = [];
    if (d.messages) badges.push(`<span class="cal-badge" title="${t('calendar.messages')}"><i>✉</i>${d.messages}</span>`);
    if (d.notes) badges.push(`<span class="cal-badge" title="${t('calendar.notes')}">${ico('edit')}${d.notes}</span>`);
    if (d.spend) badges.push(`<span class="cal-badge" title="${t('calendar.spending')}"><i>₽</i>${moneyShort(d.spend)}</span>`);
    const music = musicBadge(d);
    if (music) badges.push(music);
    const size = big ? 'preview' : 'thumb';
    return `<div class="cal-tile${big ? ' big' : ''}" data-date="${esc(d.date)}" role="link" tabindex="0" aria-label="${esc(d.date)}">` +
      `<img loading="lazy" decoding="async" src="${photoSrc(p, size)}" alt="${esc(d.date)}">` +
      `<div class="cal-shade"></div>` +
      `<div class="cal-date">${esc(shortDate(d.date))}</div>` +
      `<div class="cal-badges">${badges.join('')}</div>` +
      `</div>`;
  }

  function appendDays(days) {
    if (!days.length) return;
    const start = state.days.length;
    state.days.push(...days);
    els.grid.insertAdjacentHTML('beforeend', days.map((d, i) => tileHTML(d, start + i)).join(''));
  }

  function groupHTML(g) {
    const list = g.photos || [];
    const cls = list.length === 1 ? ' solo' : list.length === 2 ? ' duo' : '';
    const size = list.length <= 2 ? 'preview' : 'thumb';
    const photos = list.map((p) =>
      `<div class="cal-group-photo${cls}" data-date="${esc(p.date)}" role="link" tabindex="0">` +
      `<img loading="lazy" decoding="async" src="${photoSrc(p, size)}" alt="${esc(p.date)}">` +
      `</div>`).join('');
    const badges = [];
    if (g.messages) badges.push(`<span class="cal-badge" title="${LANG === 'ru' ? 'Сообщения' : 'Messages'}"><i>✉</i>${g.messages}</span>`);
    if (g.notes) badges.push(`<span class="cal-badge" title="${t('calendar.notes')}">${ico('edit')}${g.notes}</span>`);
    if (g.spend) badges.push(`<span class="cal-badge" title="${LANG === 'ru' ? 'Траты' : 'Spending'}"><i>₽</i>${moneyShort(g.spend)}</span>`);
    const music = musicBadge(g);
    if (music) badges.push(music);
    return `<section class="cal-group-card">` +
      `<div class="cal-group-head" data-key="${esc(g.key)}" data-from="${esc(g.from)}" role="button" tabindex="0">` +
      `<span class="cal-group-title">${esc(groupLabel(g.key))}</span>` +
      `<span class="cal-group-days">${esc(daysLabel(g.days))}</span>` +
      `<div class="cal-group-badges">${badges.join('')}</div>` +
      `</div>` +
      `<div class="cal-group-photos">${photos}</div>` +
      `</section>`;
  }

  function appendGroups(groups) {
    if (!groups.length) return;
    state.groups.push(...groups);
    els.grid.insertAdjacentHTML('beforeend', groups.map(groupHTML).join(''));
  }

  function openGroup(group) {
    const key = group.dataset.key || '';
    const from = group.dataset.from || '';
    if (!from) return;
    state.anchor = parseD(from);
    state.zoom = key.length === 4 ? 'year' : 'month';
    syncURL();
    window.scrollTo(0, 0);
    load(true);
  }

  function markPlaying() {
    const id = state.current ? state.current.id : '';
    els.grid.querySelectorAll('.cal-music').forEach((b) => {
      b.classList.toggle('playing', !!id && b.dataset.id === id);
    });
  }

  async function load(reset) {
    if (!reset && (state.loading || !state.hasMore)) return;
    const seq = ++state.seq;
    state.loading = true;
    const range = rangeFor(state.zoom, state.anchor);
    const by = groupByFor(state.zoom);
    state.by = by;
    els.grid.classList.toggle('groups', !!by);
    if (reset) {
      state.days = [];
      state.groups = [];
      state.offset = 0;
      state.total = 0;
      state.hasMore = true;
      state.range = range;
      els.grid.innerHTML = '';
      els.empty.hidden = true;
      els.sentinel.textContent = '';
    }
    updateChrome();
    els.sentinel.textContent = LANG === 'ru' ? 'Загружаю…' : 'Loading…';
    try {
      const url = by
        ? `/api/calendar/groups?from=${encodeURIComponent(range.from)}&to=${encodeURIComponent(range.to)}&by=${by}&offset=${state.offset}&limit=60`
        : `/api/calendar?from=${encodeURIComponent(range.from)}&to=${encodeURIComponent(range.to)}&offset=${state.offset}&limit=120`;
      const res = await fetch(url, { headers: { accept: 'application/json' } });
      if (res.status === 401) { location.href = '/login'; return; }
      if (!res.ok) throw new Error('calendar ' + res.status);
      const data = await res.json();
      if (seq !== state.seq) return;
      state.total = Number(data.total) || 0;
      state.hasMore = !!data.hasMore;
      const list = by ? (data.groups || []) : (data.days || []);
      state.offset += list.length;
      if (by) appendGroups(list);
      else appendDays(list);
      if (!list.length) state.hasMore = false;
      if (!state.total) {
        els.empty.textContent = LANG === 'ru' ? 'За этот период нет фото' : 'No photos in this period';
        els.empty.hidden = false;
      }
      els.sentinel.textContent = '';
      updateChrome();
    } catch (e) {
      if (seq !== state.seq) return;
      els.empty.textContent = LANG === 'ru' ? 'Не удалось загрузить календарь' : 'Could not load the calendar';
      els.empty.hidden = false;
      els.sentinel.textContent = '';
    } finally {
      if (seq === state.seq) {
        state.loading = false;
        updateChrome();
        maybeMore();
      }
    }
  }

  function maybeMore() {
    if (!state.hasMore || state.loading) return;
    if (els.sentinel.getBoundingClientRect().top < innerHeight + 900) {
      setTimeout(() => load(false), 40);
    }
  }

  function setZoom(zoom) {
    if (!ZOOMS.includes(zoom) || zoom === state.zoom) return;
    state.zoom = zoom;
    syncURL();
    load(true);
  }

  function markAudio() {
    const playing = !els.audio.paused && !!state.current;
    setIcon(els.play, playing ? 'pause' : 'play');
    els.play.setAttribute('aria-label', playing ? (LANG === 'ru' ? 'Пауза' : 'Pause') : (LANG === 'ru' ? 'Играть' : 'Play'));
  }

  function playTrack(btn) {
    const id = btn.dataset.id;
    if (!id) return;
    state.current = { id, title: btn.dataset.title || '', artist: btn.dataset.artist || '' };
    els.player.hidden = false;
    els.title.textContent = state.current.title || 'Трек';
    els.artist.textContent = state.current.artist || '';
    els.audio.src = '/api/music/stream/' + encodeURIComponent(id);
    els.audio.play().catch(() => {});
    markPlaying();
    markAudio();
    if ('mediaSession' in navigator) {
      try {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: state.current.title,
          artist: state.current.artist,
        });
        navigator.mediaSession.setActionHandler('play', () => els.audio.play());
        navigator.mediaSession.setActionHandler('pause', () => els.audio.pause());
      } catch (e) { /* ignore */ }
    }
  }

  function closePlayer() {
    els.audio.pause();
    els.audio.removeAttribute('src');
    els.audio.load();
    state.current = null;
    els.player.hidden = true;
    els.progress.style.width = '0';
    markPlaying();
    markAudio();
    if ('mediaSession' in navigator) navigator.mediaSession.metadata = null;
  }

  function initUI() {
    for (const zoom of ZOOMS) {
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.zoom = zoom;
      b.textContent = zoomLabels[zoom];
      if (zoom === state.zoom) b.classList.add('active');
      els.zooms.appendChild(b);
    }
    els.zooms.addEventListener('click', (e) => {
      const b = e.target.closest('[data-zoom]');
      if (b) setZoom(b.dataset.zoom);
    });
    els.prev.addEventListener('click', () => { shiftAnchor(-1); syncURL(); load(true); });
    els.next.addEventListener('click', () => { shiftAnchor(1); syncURL(); load(true); });

    els.grid.addEventListener('click', (e) => {
      const music = e.target.closest('.cal-music');
      if (music) {
        e.preventDefault();
        e.stopPropagation();
        playTrack(music);
        return;
      }
      const photo = e.target.closest('.cal-group-photo');
      if (photo) {
        location.href = '/?date=' + encodeURIComponent(photo.dataset.date) + '&zoom=day';
        return;
      }
      const head = e.target.closest('.cal-group-head');
      if (head) {
        e.preventDefault();
        openGroup(head);
        return;
      }
      const tile = e.target.closest('.cal-tile');
      if (tile) location.href = '/?date=' + encodeURIComponent(tile.dataset.date) + '&zoom=day';
    });
    els.grid.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      if (e.target.closest('.cal-music')) return;
      const photo = e.target.closest('.cal-group-photo');
      if (photo) {
        e.preventDefault();
        location.href = '/?date=' + encodeURIComponent(photo.dataset.date) + '&zoom=day';
        return;
      }
      const head = e.target.closest('.cal-group-head');
      if (head) {
        e.preventDefault();
        openGroup(head);
        return;
      }
      const tile = e.target.closest('.cal-tile');
      if (!tile) return;
      e.preventDefault();
      location.href = '/?date=' + encodeURIComponent(tile.dataset.date) + '&zoom=day';
    });
    els.grid.addEventListener('error', (e) => {
      if (e.target && e.target.tagName === 'IMG') e.target.style.opacity = '0';
    }, true);

    els.play.addEventListener('click', () => {
      if (!state.current) return;
      if (els.audio.paused) els.audio.play().catch(() => {});
      else els.audio.pause();
    });
    els.close.addEventListener('click', closePlayer);
    els.audio.addEventListener('play', markAudio);
    els.audio.addEventListener('pause', markAudio);
    els.audio.addEventListener('timeupdate', () => {
      const d = Number(els.audio.duration) || 0;
      els.progress.style.width = d > 0 ? Math.min(100, (els.audio.currentTime / d) * 100) + '%' : '0%';
    });
    els.audio.addEventListener('ended', () => {
      els.progress.style.width = '100%';
      markAudio();
    });

    const io = new IntersectionObserver((entries) => {
      if (entries.some((x) => x.isIntersecting)) load(false);
    }, { rootMargin: '900px 0px' });
    io.observe(els.sentinel);
  }

  const params = new URLSearchParams(location.search);
  const qDate = params.get('date') || '';
  const qZoom = params.get('zoom') || '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(qDate)) state.anchor = parseD(qDate);
  if (ZOOMS.includes(qZoom)) state.zoom = qZoom;

  initUI();
  updateChrome();
  load(true);
})();
