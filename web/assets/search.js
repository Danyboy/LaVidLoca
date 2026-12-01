(() => {
  'use strict';

  const A = window.LifeApp || {};
  const { state, el, t, esc, parseD, fmtRu } = A;

  let results = [];

  function kindLabel(kind) {
    return {
      person: t('app.person'),
      message: t('app.message'),
      note: t('app.note'),
      post: t('app.blog'),
      video: t('app.blog'),
      transaction: t('app.expenseWord'),
    }[kind] || kind;
  }

  function open() {
    if (typeof A.stopStory === 'function') A.stopStory();
    el.searchModal.hidden = false;
    setTimeout(() => el.searchInput.focus(), 30);
    if (el.searchInput.value.trim().length >= 2) run();
    if (typeof A.syncURL === 'function') A.syncURL();
  }

  function close() {
    el.searchModal.hidden = true;
    if (typeof A.syncURL === 'function') A.syncURL();
  }

  function render(data) {
    results = data.results || [];
    const q = el.searchInput.value.trim();
    el.searchMeta.textContent = q ? `${results.length} · ${q}` : t('app.searchMin');
    if (!results.length) {
      el.searchResults.innerHTML = q ? `<div class="search-empty">${t('app.nothingFound')}</div>` : '';
      return;
    }
    el.searchResults.innerHTML = results.map((r, i) => {
      const date = r.date ? fmtRu(parseD(r.date)) : '';
      return `<button type="button" class="search-hit" data-i="${i}">
        <span class="search-kind">${esc(kindLabel(r.kind))}</span>
        <span class="search-title">${esc(r.title || r.person || '—')}</span>
        <span class="search-date">${esc(date)}${r.time ? ' · ' + esc(r.time) : ''}</span>
        <span class="search-snippet">${esc(r.snippet || '')}</span>
      </button>`;
    }).join('');
  }

  async function run() {
    const q = el.searchInput.value.trim();
    if (q.length < 2) {
      el.searchResults.innerHTML = '';
      el.searchMeta.textContent = t('app.searchMin');
      return;
    }
    const kind = A.search ? A.search.getKind() : 'all';
    const params = new URLSearchParams({ q, kind, limit: '80' });
    try {
      const res = await fetch('/api/search?' + params.toString());
      if (!res.ok) throw new Error('HTTP ' + res.status);
      render(await res.json());
      if (typeof A.syncURL === 'function') A.syncURL();
    } catch (err) {
      el.searchMeta.textContent = t('app.searchError') + ' ' + err.message;
    }
  }

  function hit(index) {
    const r = results[index];
    if (!r) return;
    if (r.kind === 'person') {
      close();
      A.openPerson(r.id);
      return;
    }
    close();
    A.setSelected(parseD(r.date), { open: true });
    if (r.kind === 'message' && r.thread) {
      const key = (r.platform || 'vk') + '|' + r.thread;
      setTimeout(() => A.openThread(key, r.date), 50);
    } else if (r.kind === 'video' && r.url) {
      window.open(r.url, '_blank', 'noopener');
    } else if (r.kind === 'note') {
      const n = A.noteById(r.id);
      if (n) setTimeout(() => A.openNoteModal(n), 50);
    }
  }

  window.LifeSearch = { open, close, run, hit };
})();
