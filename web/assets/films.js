(() => {
  'use strict';

  const LC = window.LifeCollection;
  const LANG = LC.LANG;
  const t = (k) => LC.t(k);
  const ico = LC.ico;
  const $ = (s) => document.querySelector(s);
  const esc = LC.esc;

  const els = {
    list: $('#fmList'), empty: $('#fmEmpty'), more: $('#fmMore'), count: $('#fmCount'),
    search: $('#fmSearch'), tabs: $('#fmTabs'), dialog: $('#fmDialog'), detail: $('#fmDetail'),
    close: $('#fmClose'),
  };

  const state = { items: [], tab: 'all', q: '', limit: 160 };

  function fmtDate(value) {
    return LC.date(value);
  }

  function typeLabel(type) {
    if (type === 'series') return LANG === 'ru' ? 'сериал' : 'series';
    return LANG === 'ru' ? 'фильм' : 'movie';
  }

  function dateLabel(item) {
    if (item.date_source === 'watched' && item.last_watched) return `${t('films.watched')} ${fmtDate(item.last_watched)}`;
    if (item.date_source === 'release') return `${t('films.released')} ${item.year || fmtDate(item.release_date)}`;
    return `${t('films.approx')} ${fmtDate(item.date)}`;
  }

  function rating(item) {
    const n = Number(item.user_rating || item.rating || 0);
    return n > 0 ? n.toFixed(1) : '';
  }

  function sortItems(items) {
    return items.slice().sort((a, b) => {
      if (!!b.favorite !== !!a.favorite) return b.favorite ? 1 : -1;
      const da = a.date || '', db = b.date || '';
      if (da !== db) return db.localeCompare(da);
      return String(a.title || '').localeCompare(String(b.title || ''));
    });
  }

  function watchYear(item) {
    const dates = (item.watched || []).filter((d) => /^\d{4}-/.test(d));
    if (dates.length) return dates[dates.length - 1].slice(0, 4);
    if (item.last_watched) return item.last_watched.slice(0, 4);
    return '';
  }

  function matches(item) {
    if (state.tab === 'movie' && item.type !== 'movie') return false;
    if (state.tab === 'series' && item.type !== 'series') return false;
    if (state.tab === 'favorite' && !item.favorite) return false;
    if (state.tab === 'years' && !watchYear(item)) return false;
    if (!state.q) return true;
    const q = state.q.toLowerCase();
    return [item.title, item.original_title, item.year, item.type, item.summary]
      .some((x) => String(x || '').toLowerCase().includes(q));
  }

  function card(item) {
    const initial = (item.title || '?').trim().charAt(0).toUpperCase();
    const ratingText = rating(item);
    const cover = item.cover_file
      ? `<img src="/api/media/cover/${encodeURIComponent(item.id)}" alt="" loading="lazy">`
      : '';
    return `<button type="button" class="fm-card" data-id="${esc(item.id)}">` +
      `<span class="fm-poster ${item.type === 'series' ? 'series' : ''}">${esc(initial || '•')}${cover}</span>` +
      `<span class="fm-card-main"><b class="fm-card-title">${esc(item.title)}</b>` +
      `<small class="fm-card-meta">${esc([item.year || '', typeLabel(item.type), dateLabel(item)].filter(Boolean).join(' · '))}</small></span>` +
      `<span class="fm-card-side">${item.favorite ? '<span class="fm-star">★</span>' : ''}` +
      `${ratingText ? `<span class="fm-rating">${esc(ratingText)}</span>` : ''}` +
      `${item.vk && item.vk.length ? '<span class="fm-tag">VK</span>' : ''}` +
      `${item.notes && item.notes.length ? '<span class="fm-tag">N</span>' : ''}</span>` +
      `</button>`;
  }

  function groupHTML(year, items) {
    return `<section class="fm-group"><div class="fm-group-head">` +
      `<h2>${esc(year)}</h2><span>${items.length}</span></div>` +
      `<div class="fm-list">${items.map(card).join('')}</div></section>`;
  }

  function render() {
    const items = sortItems(state.items.filter(matches));
    els.empty.hidden = items.length > 0;
    els.empty.textContent = t('films.empty');
    if (state.tab === 'years') {
      const groups = new Map();
      for (const item of items) {
        const year = watchYear(item);
        if (!groups.has(year)) groups.set(year, []);
        groups.get(year).push(item);
      }
      els.list.innerHTML = [...groups.entries()]
        .sort((a, b) => b[0].localeCompare(a[0]))
        .map(([year, list]) => groupHTML(year, list)).join('');
      els.more.hidden = true;
    } else {
      const shown = items.slice(0, state.limit);
      els.list.innerHTML = shown.map(card).join('');
      els.more.hidden = items.length <= state.limit;
      els.more.textContent = t('films.more');
    }
    els.count.textContent = items.length;
  }

  function mentionHTML(m, kind) {
    if (!m) return '';
    const text = m.text || '';
    return `<div class="fm-mention"><time>${esc(m.date || '')}</time><p>${esc(text)}</p></div>`;
  }

  function favoriteButton(item) {
    const on = !!item.favorite;
    return `<button type="button" class="lc-fav${on ? ' active' : ''}" data-fav-kind="media" data-fav-id="${esc(item.id)}" aria-pressed="${on}">★ ${esc(LC.t('common.favorite'))}</button>`;
  }

  async function toggleFavorite(btn) {
    const id = btn.dataset.favId;
    const item = state.items.find((x) => x.id === id);
    if (!item) return;
    const next = !item.favorite;
    btn.disabled = true;
    try {
      const data = await LC.setFavorite('media', id, next);
      item.favorite = !!data.favorite;
      btn.classList.toggle('active', item.favorite);
      btn.setAttribute('aria-pressed', String(item.favorite));
      render();
    } catch (_) { /* keep the old state */ }
    finally { btn.disabled = false; }
  }

  function openDetail(id) {
    const item = state.items.find((x) => x.id === id);
    if (!item) return;
    const watched = (item.watched || []).slice(-12).reverse();
    const ratingText = rating(item);
    const bits = [
      item.year || '',
      typeLabel(item.type),
      item.favorite ? '★' : '',
      ratingText ? `★ ${ratingText}` : '',
    ].filter(Boolean);
    const detailCover = item.cover_file
      ? `<img src="/api/media/cover/${encodeURIComponent(item.id)}" alt="" loading="lazy">`
      : '';
    els.detail.innerHTML =
      `<div class="fm-detail-head"><div class="fm-detail-cover ${item.type === 'series' ? 'series' : ''}">${esc((item.title || '?').charAt(0).toUpperCase())}${detailCover}</div>` +
      `<div><h2>${esc(item.title)}</h2>` +
      (item.original_title ? `<p class="fm-detail-original">${esc(item.original_title)}</p>` : '') +
      `<div class="fm-detail-meta">${bits.map((x) => `<span>${esc(x)}</span>`).join('')}${favoriteButton(item)}</div></div></div>` +
      (item.summary ? `<div class="fm-section"><h3>${esc(t('films.about'))}</h3><p class="fm-detail-summary">${esc(item.summary)}</p></div>` : '') +
      (watched.length ? `<div class="fm-section"><h3>${esc(t('films.watched'))}</h3><div class="fm-watched">${watched.map((d) => `<span>${esc(fmtDate(d))}</span>`).join('')}</div></div>` : '') +
      (item.notes && item.notes.length ? `<div class="fm-section"><h3>${esc(t('films.notes'))}</h3>${item.notes.map((m) => mentionHTML(m, 'notes')).join('')}</div>` : '') +
      (item.vk && item.vk.length ? `<div class="fm-section"><h3>${esc(t('films.vk'))}</h3>${item.vk.map((m) => mentionHTML(m, 'vk')).join('')}</div>` : '');
    els.dialog.showModal();
    LC.setQuery('item', id);
  }

  function closeDetail() {
    els.dialog.close();
    LC.clearQuery('item');
  }

  function setTab(tab) {
    state.tab = tab;
    state.limit = 160;
    els.tabs.querySelectorAll('[data-tab]').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
    render();
  }

  function wire() {
    els.list.addEventListener('click', (e) => {
      const b = e.target.closest('.fm-card');
      if (b) openDetail(b.dataset.id);
    });
    els.list.addEventListener('error', (e) => {
      if (e.target && e.target.tagName === 'IMG') e.target.remove();
    }, true);
    els.detail.addEventListener('error', (e) => {
      if (e.target && e.target.tagName === 'IMG') e.target.remove();
    }, true);
    els.tabs.addEventListener('click', (e) => {
      const b = e.target.closest('[data-tab]');
      if (b) setTab(b.dataset.tab);
    });
    let timer = 0;
    els.search.addEventListener('input', () => {
      clearTimeout(timer);
      timer = setTimeout(() => { state.q = els.search.value.trim(); state.limit = 160; render(); }, 160);
    });
    els.more.addEventListener('click', () => { state.limit += 160; render(); });
    els.close.addEventListener('click', closeDetail);
    els.dialog.addEventListener('click', (e) => {
      const fav = e.target.closest('[data-fav-kind]');
      if (fav) { toggleFavorite(fav); return; }
      if (e.target === els.dialog) closeDetail();
    });
    els.dialog.addEventListener('close', () => LC.clearQuery('item'));
  }

  async function load() {
    try {
      const data = await LC.api('/api/media');
      state.items = data.items || [];
      render();
      const id = LC.query('item');
      if (id) openDetail(id);
    } catch (e) {
      els.list.innerHTML = '';
      els.empty.hidden = false;
      els.empty.textContent = LANG === 'ru' ? 'Не удалось загрузить фильмы' : 'Could not load films';
    }
  }

  wire();
  load();
})();
