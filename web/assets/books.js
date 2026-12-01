(() => {
  'use strict';

  const LANG = localStorage.getItem('life.lang') === 'ru' ? 'ru' : 'en';
  document.documentElement.lang = LANG;
  const T = LANG === 'ru' ? {
    books: 'Книги', search: 'Поиск книг и заметок', all: 'Все', reading: 'Читаю', read: 'Прочитано', unread: 'Не прочитано',
    total: 'всего', highlights: 'заметок', approx: 'дата ~', finished: 'Дочитана', opened: 'Открыта', purchased: 'Куплена',
    more: 'Показать ещё', empty: 'Книги не найдены', untitled: 'Без названия', unknownAuthor: 'Автор неизвестен',
    progress: 'Прогресс', noAnnotations: 'Заметок к книге нет', dateApprox: 'дата приблизительная',
  } : {
    books: 'Books', search: 'Search books and highlights', all: 'All', reading: 'Reading', read: 'Read', unread: 'Unread',
    total: 'total', highlights: 'highlights', approx: 'date ~', finished: 'Finished', opened: 'Opened', purchased: 'Purchased',
    more: 'Show more', empty: 'No books found', untitled: 'Untitled', unknownAuthor: 'Unknown author',
    progress: 'Progress', noAnnotations: 'No highlights for this book', dateApprox: 'approximate date',
  };
  const t = (k) => T[k] || k;
  const $ = (s) => document.querySelector(s);
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const els = {
    brand: $('#booksBrand'), search: $('#bookSearch'), stats: $('#bookStats'),
    filters: $('#bookFilters'), grid: $('#booksGrid'), more: $('#booksMore'),
    loadMore: $('#loadMore'), empty: $('#booksEmpty'),
    dialog: $('#bookDialog'), sheetTitle: $('#sheetTitle'), sheetAuthor: $('#sheetAuthor'),
    sheetClose: $('#sheetClose'), sheetMeta: $('#sheetMeta'), sheetProgress: $('#sheetProgress'),
    progressBar: $('#progressBar'), progressLabel: $('#progressLabel'),
    sheetNote: $('#sheetNote'), sheetAnnotations: $('#sheetAnnotations'),
  };

  const state = { q: '', status: 'all', books: [], meta: {}, shown: 60, all: [] };
  const PAGE = 60;

  const dateFmt = new Intl.DateTimeFormat(LANG === 'ru' ? 'ru-RU' : 'en-US', { day: 'numeric', month: 'short', year: 'numeric' });

  function setLabels() {
    document.title = LANG === 'ru' ? 'life — книги' : 'life — books';
    els.brand.textContent = t('books');
    els.search.placeholder = t('search');
    els.empty.textContent = t('empty');
    els.loadMore.textContent = t('more');
    els.filters.querySelectorAll('.filter').forEach((b) => {
      b.textContent = t(b.dataset.status === 'all' ? 'all' : b.dataset.status);
    });
  }

  async function api(url) {
    const res = await fetch(url, { headers: { accept: 'application/json' } });
    if (res.status === 401) { location.href = '/login'; throw new Error('unauthorized'); }
    return res;
  }

  function renderStats() {
    const m = state.meta || {};
    const cells = [
      [m.total || 0, t('total')], [m.read || 0, t('read')],
      [m.reading || 0, t('reading')], [m.unread || 0, t('unread')],
      [m.annotations || 0, t('highlights')],
    ];
    els.stats.innerHTML = cells.map(([n, label]) => `<div class="stat"><b>${n}</b><span>${esc(label)}</span></div>`).join('');
  }

  function bookYear(b) {
    return (b.dates && b.dates[0] ? b.dates[0].slice(0, 4) : '');
  }

  function card(b) {
    const cover = b.cover_url
      ? `<img src="${esc(b.cover_url)}" alt="" loading="lazy" referrerpolicy="no-referrer">`
      : `<span class="cover-title">${esc(b.title || t('untitled'))}</span>`;
    const badge = b.approx
      ? `<span class="book-badge approx" title="${t('dateApprox')}">~${esc(bookYear(b))}</span>`
      : (bookYear(b) ? `<span class="book-badge">${esc(bookYear(b))}</span>` : '');
    const progress = b.progress ? `<div class="book-progress"><span style="width:${Math.min(100, Math.round(b.progress * 100))}%"></span></div>` : '';
    const notes = b.annotations && b.annotations.length ? `<div class="book-notes">${b.annotations.length} ${t('highlights')}</div>` : '';
    return `<button type="button" class="book-card" data-id="${esc(b.id)}">` +
      `<div class="book-cover">${cover}${badge}</div>` +
      `<div class="book-info"><div class="book-title">${esc(b.title || t('untitled'))}</div>` +
      `<div class="book-author">${esc(b.author || t('unknownAuthor'))}</div>${progress}${notes}</div></button>`;
  }

  function render() {
    renderStats();
    const list = state.all.slice(0, state.shown);
    els.grid.innerHTML = list.map(card).join('');
    els.empty.hidden = state.all.length > 0;
    els.more.hidden = state.all.length <= state.shown;
  }

  async function load() {
    const url = '/api/books' + (state.q ? `?q=${encodeURIComponent(state.q)}` : '') +
      (state.status !== 'all' ? `${state.q ? '&' : '?'}status=${encodeURIComponent(state.status)}` : '');
    const res = await api(url);
    if (!res.ok) return;
    const data = await res.json();
    state.all = data.books || [];
    state.meta = data.meta || {};
    state.shown = PAGE;
    render();
  }

  function fmtDate(d) {
    if (!d || d.length < 10) return '';
    const dt = new Date(d + 'T12:00:00');
    return isNaN(dt) ? d : dateFmt.format(dt);
  }

  function openBook(id) {
    const b = state.all.find((x) => x.id === id);
    if (!b) return;
    els.sheetTitle.textContent = b.title || t('untitled');
    els.sheetAuthor.textContent = b.author || t('unknownAuthor');
    const meta = [];
    if (b.status) meta.push(`<span><b>${esc(t(b.status) || b.status)}</b></span>`);
    if (b.genre) meta.push(`<span>${esc(b.genre)}</span>`);
    const when = (b.dates || [])[0];
    if (when) meta.push(`<span>${b.approx ? '~' : ''}${esc(fmtDate(when))}${b.approx ? ` · ${esc(t('dateApprox'))}` : ''}</span>`);
    if (b.date_finished) meta.push(`<span>${t('finished')}: ${esc(fmtDate(b.date_finished))}</span>`);
    if (b.purchased) meta.push(`<span>${t('purchased')}: ${esc(fmtDate(b.purchased))}</span>`);
    if (b.last_opened) meta.push(`<span>${t('opened')}: ${esc(fmtDate(b.last_opened))}</span>`);
    els.sheetMeta.innerHTML = meta.join('');
    const pct = Math.round((b.progress || 0) * 100);
    els.sheetProgress.hidden = !pct;
    els.progressBar.style.width = Math.min(100, pct) + '%';
    els.progressLabel.textContent = `${t('progress')}: ${pct}%`;
    els.sheetNote.hidden = !b.note;
    els.sheetNote.textContent = b.note || '';
    const anns = b.annotations || [];
    els.sheetAnnotations.innerHTML = `<h3>${t('highlights')} (${anns.length})</h3>` + (anns.length
      ? anns.map((a) => `<div class="annotation"><time>${esc([fmtDate(a.date), a.time].filter(Boolean).join(' · '))}</time><p>${esc(a.text)}</p>${a.note ? `<p>${esc(a.note)}</p>` : ''}</div>`).join('')
      : `<div class="sheet-empty">${t('noAnnotations')}</div>`);
    els.dialog.showModal();
  }

  function wire() {
    setLabels();
    let timer = 0;
    els.search.addEventListener('input', () => {
      clearTimeout(timer);
      timer = setTimeout(() => { state.q = els.search.value.trim(); load(); }, 220);
    });
    els.filters.addEventListener('click', (e) => {
      const b = e.target.closest('[data-status]');
      if (!b) return;
      state.status = b.dataset.status;
      els.filters.querySelectorAll('.filter').forEach((x) => x.classList.toggle('active', x === b));
      load();
    });
    els.grid.addEventListener('click', (e) => {
      const b = e.target.closest('[data-id]');
      if (b) openBook(b.dataset.id);
    });
    els.loadMore.addEventListener('click', () => { state.shown += PAGE; render(); });
    els.sheetClose.addEventListener('click', () => els.dialog.close());
    els.dialog.addEventListener('click', (e) => { if (e.target === els.dialog) els.dialog.close(); });
  }

  wire();
  load();
})();
