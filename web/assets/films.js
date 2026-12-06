(() => {
  'use strict';

  const LANG = window.LifeI18n ? window.LifeI18n.lang : 'en';
  const t = (k) => (window.LifeI18n ? window.LifeI18n.t(k) : k);
  const ico = (name) => (window.LifeIcons ? window.LifeIcons.svg(name) : '');
  const $ = (s) => document.querySelector(s);
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const els = {
    list: $('#fmList'), empty: $('#fmEmpty'), more: $('#fmMore'), count: $('#fmCount'),
    search: $('#fmSearch'), tabs: $('#fmTabs'), dialog: $('#fmDialog'), detail: $('#fmDetail'),
    close: $('#fmClose'),
  };

  const state = { items: [], tab: 'all', q: '', limit: 160 };

  const dateFmt = new Intl.DateTimeFormat(LANG === 'ru' ? 'ru-RU' : 'en-GB', {
    day: 'numeric', month: 'short', year: 'numeric',
  });

  function fmtDate(value) {
    if (!value) return '';
    const d = new Date(value + 'T12:00:00');
    return isNaN(d) ? value : dateFmt.format(d);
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

  function matches(item) {
    if (state.tab === 'movie' && item.type !== 'movie') return false;
    if (state.tab === 'series' && item.type !== 'series') return false;
    if (state.tab === 'favorite' && !item.favorite) return false;
    if (!state.q) return true;
    const q = state.q.toLowerCase();
    return [item.title, item.original_title, item.year, item.type, item.summary]
      .some((x) => String(x || '').toLowerCase().includes(q));
  }

  function card(item) {
    const initial = (item.title || '?').trim().charAt(0).toUpperCase();
    const ratingText = rating(item);
    return `<button type="button" class="fm-card" data-id="${esc(item.id)}">` +
      `<span class="fm-poster ${item.type === 'series' ? 'series' : ''}">${esc(initial || '•')}</span>` +
      `<span class="fm-card-main"><b class="fm-card-title">${esc(item.title)}</b>` +
      `<small class="fm-card-meta">${esc([item.year || '', typeLabel(item.type), dateLabel(item)].filter(Boolean).join(' · '))}</small></span>` +
      `<span class="fm-card-side">${item.favorite ? '<span class="fm-star">★</span>' : ''}` +
      `${ratingText ? `<span class="fm-rating">${esc(ratingText)}</span>` : ''}` +
      `${item.vk && item.vk.length ? '<span class="fm-tag">VK</span>' : ''}` +
      `${item.notes && item.notes.length ? '<span class="fm-tag">N</span>' : ''}</span>` +
      `</button>`;
  }

  function render() {
    const items = sortItems(state.items.filter(matches));
    const shown = items.slice(0, state.limit);
    els.empty.hidden = items.length > 0;
    els.empty.textContent = t('films.empty');
    els.list.innerHTML = shown.map(card).join('');
    els.more.hidden = items.length <= state.limit;
    els.more.textContent = t('films.more');
    els.count.textContent = items.length;
  }

  function mentionHTML(m, kind) {
    if (!m) return '';
    const text = m.text || '';
    return `<div class="fm-mention"><time>${esc(m.date || '')}</time><p>${esc(text)}</p></div>`;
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
    els.detail.innerHTML =
      `<div class="fm-detail-head"><div class="fm-detail-cover ${item.type === 'series' ? 'series' : ''}">${esc((item.title || '?').charAt(0).toUpperCase())}</div>` +
      `<div><h2>${esc(item.title)}</h2>` +
      (item.original_title ? `<p class="fm-detail-original">${esc(item.original_title)}</p>` : '') +
      `<div class="fm-detail-meta">${bits.map((x) => `<span>${esc(x)}</span>`).join('')}</div></div></div>` +
      (item.summary ? `<div class="fm-section"><h3>${esc(t('films.about'))}</h3><p class="fm-detail-summary">${esc(item.summary)}</p></div>` : '') +
      (watched.length ? `<div class="fm-section"><h3>${esc(t('films.watched'))}</h3><div class="fm-watched">${watched.map((d) => `<span>${esc(fmtDate(d))}</span>`).join('')}</div></div>` : '') +
      (item.notes && item.notes.length ? `<div class="fm-section"><h3>${esc(t('films.notes'))}</h3>${item.notes.map((m) => mentionHTML(m, 'notes')).join('')}</div>` : '') +
      (item.vk && item.vk.length ? `<div class="fm-section"><h3>${esc(t('films.vk'))}</h3>${item.vk.map((m) => mentionHTML(m, 'vk')).join('')}</div>` : '');
    els.dialog.showModal();
    const url = new URL(location.href);
    url.searchParams.set('item', id);
    history.replaceState(null, '', url);
  }

  function closeDetail() {
    els.dialog.close();
    const url = new URL(location.href);
    url.searchParams.delete('item');
    history.replaceState(null, '', url);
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
    els.dialog.addEventListener('click', (e) => { if (e.target === els.dialog) closeDetail(); });
    els.dialog.addEventListener('close', () => {
      const url = new URL(location.href);
      if (url.searchParams.has('item')) { url.searchParams.delete('item'); history.replaceState(null, '', url); }
    });
  }

  async function load() {
    try {
      const res = await fetch('/api/media', { headers: { accept: 'application/json' } });
      if (!res.ok) throw new Error('media');
      const data = await res.json();
      state.items = data.items || [];
      render();
      const id = new URLSearchParams(location.search).get('item');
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
