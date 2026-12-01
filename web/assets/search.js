(() => {
  'use strict';

  const A = window.LifeApp || {};
  const { state, el, t, esc, parseD, fmtRu } = A;

  let results = [];

  function kindLabel(kind) {
    return {
      year: t('common.year'),
      person: t('app.person'),
      book: t('app.book'),
      music: t('common.music'),
      note: t('app.note'),
      message: t('app.message'),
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

  const GROUP_ORDER = ['year', 'person', 'book', 'music', 'note', 'message', 'post', 'video', 'transaction'];
  const GROUP_LABEL = {
    year: () => t('common.year'),
    person: () => t('app.searchPeople'),
    book: () => t('common.books'),
    music: () => t('common.music'),
    note: () => t('app.searchNotes'),
    message: () => t('app.searchMessages'),
    post: () => t('app.searchBlogs'),
    video: () => t('app.searchBlogs'),
    transaction: () => t('app.searchSpending'),
  };

  function hitHTML(r, i) {
    const date = r.date ? fmtRu(parseD(r.date)) : '';
    return `<button type="button" class="search-hit" data-i="${i}">
      <span class="search-kind">${esc(kindLabel(r.kind))}</span>
      <span class="search-title">${esc(r.title || r.person || '—')}</span>
      <span class="search-date">${esc(date)}${r.time ? ' · ' + esc(r.time) : ''}</span>
      <span class="search-snippet">${esc(r.snippet || '')}</span>
    </button>`;
  }

  function render(data) {
    results = data.results || [];
    const q = el.searchInput.value.trim();
    el.searchMeta.textContent = q ? `${results.length} · ${q}` : t('app.searchMin');
    if (!results.length) {
      el.searchResults.innerHTML = q ? `<div class="search-empty">${t('app.nothingFound')}</div>` : '';
      return;
    }
    const groups = new Map();
    results.forEach((r, i) => {
      if (!groups.has(r.kind)) groups.set(r.kind, []);
      groups.get(r.kind).push({ r, i });
    });
    el.searchResults.innerHTML = GROUP_ORDER
      .filter((kind) => groups.has(kind))
      .map((kind) => {
        const items = groups.get(kind);
        const label = GROUP_LABEL[kind] ? GROUP_LABEL[kind]() : kindLabel(kind);
        return `<section class="search-group search-group-${esc(kind)}">` +
          `<h3 class="search-group-head">${esc(label)}<small>${items.length}</small></h3>` +
          items.map(({ r, i }) => hitHTML(r, i)).join('') +
          `</section>`;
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
    const params = new URLSearchParams({ q, kind, limit: '200' });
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
    if (r.kind === 'year') {
      close();
      location.href = '/?year=' + encodeURIComponent(r.title || r.id);
      return;
    }
    if (r.kind === 'book') {
      close();
      location.href = r.url || ('/books?book=' + encodeURIComponent(r.id));
      return;
    }
    if (r.kind === 'music') {
      close();
      if (r.date) A.setSelected(parseD(r.date), { open: true });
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
