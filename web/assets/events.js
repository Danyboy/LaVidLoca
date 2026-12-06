(() => {
  'use strict';

  const LC = window.LifeCollection;
  const t = (key) => LC.t('events.' + key);
  const esc = LC.esc;
  const ico = LC.ico;
  const $ = (s) => document.querySelector(s);

  const els = {
    count: $('#evCount'), search: $('#evSearch'), tabs: $('#evTabs'),
    shelves: $('#evShelves'), empty: $('#evEmpty'),
    dialog: $('#evDialog'), detail: $('#evDetail'), close: $('#evClose'),
  };
  const state = { items: [], tab: 'all', q: '' };
  const dlg = LC.dialogController(els.dialog);

  const CATEGORY = {
    childhood: 'events.catChildhood',
    home: 'events.catHome',
    travel: 'events.catTravel',
    places: 'events.catPlaces',
    people: 'events.catPeople',
    creativity: 'events.catCreativity',
    tech: 'events.catTech',
  };

  function decade(item) {
    const y = Number(LC.year(item.date));
    return Number.isFinite(y) ? Math.floor(y / 10) * 10 : 0;
  }

  function decadeLabel(value) {
    if (!value) return t('unknownDecade');
    return LC.LANG === 'ru' ? value + '-е' : value + 's';
  }

  function catLabel(value) {
    const key = CATEGORY[value];
    return key ? LC.t(key) : (value || '');
  }

  function dateLabel(item) {
    return (item.approx ? '≈ ' : '') + LC.date(item.date);
  }

  function filtered() {
    return state.items.filter((item) => {
      if (state.tab === 'featured' && !item.favorite) return false;
      if (/^[0-9]{4}$/.test(state.tab) && decade(item) !== Number(state.tab)) return false;
      return LC.matches(state.q, [item.title, item.summary, item.description, catLabel(item.category), item.date]);
    });
  }

  function card(item, index) {
    const photo = item.photos && item.photos[0];
    const tilt = ((index % 5) - 2) * 0.35;
    return `<button type="button" class="ev-card" data-id="${esc(item.id)}" style="--tilt:${tilt}deg">` +
      `<span class="ev-frame">` +
      (photo ? `<img src="${esc(LC.photoURL(photo))}" alt="" loading="lazy">` : `<span class="ev-initial">${LC.avatar(item.title)}</span>`) +
      `<span class="ev-year">${esc(LC.year(item.date))}</span>` +
      (item.favorite ? '<span class="ev-star">★</span>' : '') +
      `</span>` +
      `<span class="ev-caption"><b>${esc(item.title)}</b><small>${esc(dateLabel(item))}</small></span>` +
      `</button>`;
  }

  function render() {
    const items = filtered();
    const groups = new Map();
    for (const item of items) {
      const key = decade(item);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(item);
    }
    els.shelves.innerHTML = [...groups.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([key, list]) => `<section class="ev-decade">` +
        `<div class="ev-decade-head"><h2>${esc(decadeLabel(key))}</h2><span>${list.length}</span></div>` +
        `<div class="ev-shelf">${list.map(card).join('')}</div></section>`).join('');
    els.empty.hidden = items.length > 0;
    els.empty.textContent = t('empty');
    els.count.textContent = items.length;
  }

  function favoriteButton(item) {
    const on = !!item.favorite;
    return `<button type="button" class="lc-fav${on ? ' active' : ''}" data-fav-kind="event" data-fav-id="${esc(item.id)}" aria-pressed="${on}">★ ${esc(LC.t('common.favorite'))}</button>`;
  }

  async function toggleFavorite(btn) {
    const id = btn.dataset.favId;
    const item = state.items.find((x) => x.id === id);
    if (!item) return;
    const next = !item.favorite;
    btn.disabled = true;
    try {
      const data = await LC.setFavorite('event', id, next);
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
    const photo = item.photos && item.photos[0];
    const chips = [
      `<span class="lc-chip">${esc(dateLabel(item))}</span>`,
      item.category ? `<span class="lc-chip">${esc(catLabel(item.category))}</span>` : '',
      favoriteButton(item),
    ].filter(Boolean).join('');
    const description = esc(item.description || '');
    const timeline = '/?date=' + encodeURIComponent(item.date) + '&view=day';
    els.detail.innerHTML =
      `<div class="ev-hero">` +
      (photo ? `<img src="${esc(LC.photoURL(photo))}" alt="">` : `<span class="ev-initial">${LC.avatar(item.title)}</span>`) +
      `</div>` +
      `<h2>${esc(item.title)}</h2>` +
      `<div class="ev-meta">${chips}</div>` +
      (item.summary ? `<p class="ev-summary">${esc(item.summary)}</p>` : '') +
      (item.description && item.description !== item.summary ? `<p class="ev-description">${description}</p>` : '') +
      `<div class="lc-actions">` +
      `<a class="lc-link primary" href="${esc(timeline)}">${ico('calendar')} ${esc(t('timeline'))}</a>` +
      (item.url ? `<a class="lc-link" href="${esc(item.url)}" target="_blank" rel="noopener">${ico('external')} ${esc(t('source'))}</a>` : '') +
      `</div>`;
    dlg.open();
    LC.setQuery('event', id);
  }

  function closeDetail() {
    dlg.close();
    LC.clearQuery('event');
  }

  function setTab(tab) {
    state.tab = tab;
    els.tabs.querySelectorAll('[data-tab]').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
    render();
  }

  function wire() {
    els.shelves.addEventListener('click', (e) => {
      const cardEl = e.target.closest('.ev-card');
      if (cardEl) openDetail(cardEl.dataset.id);
    });
    els.tabs.addEventListener('click', (e) => {
      const b = e.target.closest('[data-tab]');
      if (b) setTab(b.dataset.tab);
    });
    els.search.addEventListener('input', LC.debounce(() => {
      state.q = els.search.value.trim();
      render();
    }, 160));
    els.detail.addEventListener('click', (e) => {
      const fav = e.target.closest('[data-fav-kind]');
      if (fav) toggleFavorite(fav);
    });
    els.close.addEventListener('click', closeDetail);
    els.dialog.addEventListener('close', () => LC.clearQuery('event'));
  }

  async function load() {
    try {
      const data = await LC.api('/api/events');
      state.items = data.items || [];
      const labels = {
        all: t('all'), featured: t('featured'), y1990: t('y1990'),
        y2000: t('y2000'), y2010: t('y2010'), y2020: t('y2020'),
      };
      els.tabs.querySelectorAll('[data-tab]').forEach((b) => {
        if (labels[b.dataset.tab]) b.textContent = labels[b.dataset.tab];
      });
      render();
      const id = LC.query('event');
      if (id) openDetail(id);
    } catch (_) {
      els.shelves.innerHTML = '';
      els.empty.hidden = false;
      els.empty.textContent = t('loadError');
    }
  }

  wire();
  load();
})();
