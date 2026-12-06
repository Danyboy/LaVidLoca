(() => {
  'use strict';

  const LC = window.LifeCollection;
  const LANG = LC.LANG;
  const t = (k) => LC.t('books.' + k);
  const ico = LC.ico;
  const $ = (s) => document.querySelector(s);
  const esc = LC.esc;

  function cleanAuthor(value) {
    const s = String(value || '').replace(/[\uE000-\uF8FF]/g, '').trim();
    return /^(unknown( author)?|неизвестен|неизвестный|автор неизвестен|без автора|n\/a|—)$/i.test(s) ? '' : s;
  }

  function isJunkBook(title) {
    const t = String(title || '').trim();
    if (t.length < 2) return true;
    if (/^(unknown( author)?|без названия|untitled)$/i.test(t)) return true;
    if (/brz/i.test(t)) return false;
    if (/(boarding pass|посадочн|авиабилет|e-?ticket|electronic ticket|qr[- ]?code|штрихкод)/i.test(t)) return true;
    if (/^(youtube|thenewstack|cncf|your name|contract signed|boarding|ticket|invoice|receipt|scan|img_|dsc_|photo_)/i.test(t)) return true;
    if (/^\d{4}[_-][a-z0-9_]+$/i.test(t)) return true;
    if (/^[0-9a-f]{12,}$/i.test(t)) return true;
    if (/[0-9a-f]{16,}/i.test(t) && t.length > 20) return true;
    return false;
  }

  const CLOTHS = [
    ['#7b2434', '#4d101d'], ['#2f4d6e', '#1b2f47'], ['#5a3a22', '#3a2311'],
    ['#3f5a3a', '#263a24'], ['#5b3a6b', '#37224a'], ['#8a5a2b', '#5e3a15'],
    ['#2c3d4f', '#182531'], ['#6b2f2f', '#421818'], ['#3a4a2b', '#222d18'],
    ['#4a3b5a', '#2b2038'], ['#1f4a4a', '#123030'], ['#6e4a1f', '#4a2f10'],
  ];

  const els = {
    brand: $('#booksBrand'), search: $('#bookSearch'), stats: $('#bookStats'),
    tabs: $('#viewTabs'), grid: $('#booksGrid'), empty: $('#booksEmpty'), case: $('.ib-case'),
    dialog: $('#bookDialog'), sheetCover: $('#sheetCover'), sheetTitle: $('#sheetTitle'),
    sheetAuthor: $('#sheetAuthor'), sheetMeta: $('#sheetMeta'), sheetClose: $('#sheetClose'),
    sheetProgress: $('#sheetProgress'), progressBar: $('#progressBar'),
    progressLabel: $('#progressLabel'), sheetNote: $('#sheetNote'),
    sheetAnnotations: $('#sheetAnnotations'), sheetDone: $('#sheetDone'),
    favFilter: $('#bookFavFilter'), sheetFav: $('#sheetFav'),
  };

  const state = {
    view: localStorage.getItem('life.books.view') || 'shelves',
    q: '', books: [], meta: {}, listLimit: 80, listBooks: [], favOnly: false,
  };
  let listObs = null;
  let openedId = '';

  const dateFmt = new Intl.DateTimeFormat(LANG === 'ru' ? 'ru-RU' : 'en-US', {
    day: 'numeric', month: 'short', year: 'numeric',
  });

  function hash(value) {
    let h = 0;
    for (let i = 0; i < value.length; i += 1) h = (h * 31 + value.charCodeAt(i)) | 0;
    return Math.abs(h);
  }

  function cloth(b) {
    return CLOTHS[hash((b.title || '') + '|' + (b.author || '')) % CLOTHS.length];
  }

  function coverInner(b) {
    const title = b.title || '—';
    const author = (b.author || '').trim();
    const cls = title.length <= 22 ? 's' : title.length <= 42 ? 'm' : 'l';
    const img = b.cover_file
      ? `<img src="/api/books/cover/${encodeURIComponent(b.id)}" alt="" loading="lazy">`
      : '';
    const pct = Math.round((b.progress || 0) * 100);
    const progress = pct ? `<span class="ib-progress"><i style="width:${Math.min(100, pct)}%"></i></span>` : '';
    const fav = b.favorite ? '<span class="ib-fav-mark">★</span>' : '';
    return `<span class="ib-cover-fallback">` +
      `<span class="ib-rule"></span><b class="${cls}">${esc(title)}</b><span class="ib-rule"></span>` +
      (author ? `<em>${esc(author)}</em>` : '') + `</span>${fav}${img}${progress}`;
  }

  function bookHTML(b) {
    const [c1, c2] = cloth(b);
    const label = [b.title || '', b.author || ''].filter(Boolean).join(' — ');
    return `<button type="button" class="ib-book" data-id="${esc(b.id)}" title="${esc(label)}" aria-label="${esc(label)}">` +
      `<span class="ib-cover" style="--cloth:${c1};--cloth2:${c2}">${coverInner(b)}</span></button>`;
  }

  function columns() {
    const page = document.querySelector('.ibooks-page');
    const inner = document.querySelector('.ib-case-inner');
    if (!page || !inner) return 4;
    const pageStyle = getComputedStyle(page);
    const innerStyle = getComputedStyle(inner);
    const bw = parseFloat(pageStyle.getPropertyValue('--ib-book-w')) || 104;
    const gap = parseFloat(pageStyle.getPropertyValue('--ib-book-gap')) || 18;
    const pad = parseFloat(pageStyle.getPropertyValue('--ib-shelf-pad')) || 20;
    const avail = inner.clientWidth
      - (parseFloat(innerStyle.paddingLeft) || 0)
      - (parseFloat(innerStyle.paddingRight) || 0)
      - pad * 2;
    return Math.max(2, Math.floor((avail + gap) / (bw + gap)));
  }

  function shelves(books, cols) {
    let out = '';
    for (let i = 0; i < books.length; i += cols) {
      const row = books.slice(i, i + cols);
      out += `<div class="ib-shelf"><div class="ib-shelf-books">${row.map(bookHTML).join('')}</div><div class="ib-shelf-board"></div></div>`;
    }
    return out;
  }

  function groupHTML(title, books, cols) {
    const head = title
      ? `<div class="ib-group-head"><h2>${esc(title)}</h2><span class="ib-count">${books.length}</span></div>`
      : '';
    return `<section class="ib-group">${head}${shelves(books, cols)}</section>`;
  }

  const CYR = /[А-Яа-яЁё]/;

  function langOf(value) {
    return CYR.test(value || '') ? 'ru' : 'en';
  }

  function textCmp(a, b) {
    const la = langOf(a);
    const lb = langOf(b);
    if (la !== lb) return la === 'ru' ? -1 : 1;
    return String(a || '').localeCompare(String(b || ''), la);
  }

  function byDate(a, b) {
    const da = (a.dates || [])[0] || '';
    const db = (b.dates || [])[0] || '';
    if (da !== db) return db.localeCompare(da);
    return textCmp(a.title, b.title);
  }

  function byTitle(a, b) {
    return textCmp(a.title, b.title);
  }

  function readYear(b) {
    if (b.status !== 'read' && b.status !== 'reading') return '';
    if (b.date_finished) return b.date_finished.slice(0, 4);
    if (b.status === 'reading' && b.last_opened) return b.last_opened.slice(0, 4);
    const d = (b.dates || [])[0] || '';
    return d.slice(0, 4);
  }

  function groupsFor(books) {
    if (state.view === 'authors') {
      const map = new Map();
      books.forEach((b) => {
        const key = (b.author || '').trim() || t('noAuthor');
        if (!map.has(key)) map.set(key, []);
        map.get(key).push(b);
      });
      return [...map.entries()]
        .sort((a, b) => (b[1].length - a[1].length) || textCmp(a[0], b[0]))
        .map(([title, list]) => ({ title, books: list.slice().sort(byTitle) }));
    }
    if (state.view === 'read') {
      const map = new Map();
      books.filter((b) => b.status === 'read' || b.status === 'reading').forEach((b) => {
        const key = readYear(b) || t('unknownRead');
        if (!map.has(key)) map.set(key, []);
        map.get(key).push(b);
      });
      return [...map.entries()]
        .sort((a, b) => {
          if (a[0] === t('unknownRead')) return 1;
          if (b[0] === t('unknownRead')) return -1;
          return b[0].localeCompare(a[0]);
        })
        .map(([title, list]) => ({ title, books: list.slice().sort(byDate) }));
    }
    if (state.view === 'published') {
      const map = new Map();
      books.forEach((b) => {
        const key = b.year ? String(b.year) : t('unknownYear');
        if (!map.has(key)) map.set(key, []);
        map.get(key).push(b);
      });
      return [...map.entries()]
        .sort((a, b) => {
          if (a[0] === t('unknownYear')) return 1;
          if (b[0] === t('unknownYear')) return -1;
          return b[0].localeCompare(a[0]);
        })
        .map(([title, list]) => ({ title, books: list.slice().sort(byTitle) }));
    }
    return [{ title: '', books: books.slice().sort(byDate) }];
  }

  function matches(b) {
    if (state.favOnly && !b.favorite) return false;
    if (!state.q) return true;
    const q = state.q.toLowerCase();
    const hay = [b.title, b.author, b.genre, b.note].join(' ').toLowerCase();
    if (hay.includes(q)) return true;
    return (b.annotations || []).some((a) => ((a.text || '') + ' ' + (a.note || '')).toLowerCase().includes(q));
  }

  function renderStats() {
    const all = state.books;
    const read = all.filter((b) => b.status === 'read').length;
    const reading = all.filter((b) => b.status === 'reading').length;
    const unread = all.filter((b) => b.status === 'unread').length;
    const ann = all.reduce((n, b) => n + (b.annotations || []).length, 0);
    const fav = all.filter((b) => b.favorite).length;
    els.stats.textContent = `${all.length} ${t('books')} · ${read} ${t('readN')} · ${reading} ${t('readingN')} · ${unread} ${t('unreadN')} · ${ann} ${t('notesN')} · ★ ${fav}`;
  }

  function initial(value) {
    const text = (value || '').trim();
    return text ? text[0] : '—';
  }

  function bookRowHTML(b) {
    const [c1, c2] = cloth(b);
    const status = b.status === 'read' ? t('readLabel') : b.status === 'reading' ? t('readingLabel') : t('unreadLabel');
    const when = readYear(b);
    const sub = [b.author || '', b.year ? String(b.year) : '', when].filter(Boolean).join(' · ');
    const pct = Math.round((b.progress || 0) * 100);
    const ann = (b.annotations || []).length;
    const img = b.cover_file
      ? `<img src="/api/books/cover/${encodeURIComponent(b.id)}" alt="" loading="lazy">`
      : '';
    return `<button type="button" class="ib-row" data-id="${esc(b.id)}">` +
      `<span class="ib-row-cover" style="--cloth:${c1};--cloth2:${c2}"><span class="ib-row-cloth">${esc(initial(b.title))}</span>${img}</span>` +
      `<span class="ib-row-main"><span class="ib-row-title">${esc(b.title || '—')}</span><span class="ib-row-sub">${esc(sub)}</span></span>` +
      `<span class="ib-row-side"><span class="ib-row-status ${esc(b.status || '')}">${esc(status)}</span>` +
      (b.favorite ? `<span class="ib-row-fav">★</span>` : '') +
      (ann ? `<span class="ib-row-notes">${ico('edit')} ${ann}</span>` : '') +
      (pct ? `<span class="ib-row-progress"><i style="width:${Math.min(100, pct)}%"></i></span>` : '') +
      `</span></button>`;
  }

  function observeList() {
    if (listObs) listObs.disconnect();
    const sentinel = els.grid.querySelector('.ib-sentinel');
    if (!sentinel) return;
    listObs = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      if (state.listLimit >= state.listBooks.length) return;
      state.listLimit = Math.min(state.listLimit + 80, state.listBooks.length);
      renderList();
    }, { root: els.case, rootMargin: '800px' });
    listObs.observe(sentinel);
  }

  function renderList() {
    const total = state.listBooks.length;
    const shown = state.listBooks.slice(0, state.listLimit);
    els.grid.innerHTML = `<div class="ib-list">${shown.map(bookRowHTML).join('')}` +
      (state.listLimit < total ? '<div class="ib-sentinel"></div>' : '') + '</div>';
    if (state.listLimit < total) observeList();
  }

  function render() {
    const books = state.books.filter(matches);
    if (state.view === 'list') {
      state.listBooks = books.slice().sort(byTitle);
      if (state.listLimit < 80) state.listLimit = 80;
      renderList();
      els.empty.hidden = books.length > 0;
      renderStats();
      return;
    }
    if (listObs) { listObs.disconnect(); listObs = null; }
    const cols = columns();
    els.grid.innerHTML = groupsFor(books).map((g) => groupHTML(g.title, g.books, cols)).join('');
    els.empty.hidden = books.length > 0;
    renderStats();
  }

  async function load() {
    const res = await fetch('/api/books', { headers: { accept: 'application/json' } });
    if (res.status === 401) { location.href = '/login'; return; }
    if (!res.ok) return;
    const data = await res.json();
    state.books = (data.books || []).filter((b) => !isJunkBook(b.title)).map((b) => ({ ...b, author: cleanAuthor(b.author) }));
    state.meta = data.meta || {};
    if (!['shelves', 'authors', 'read', 'published', 'list'].includes(state.view)) state.view = 'shelves';
    els.tabs.querySelectorAll('[data-view]').forEach((b) => {
      b.classList.toggle('active', b.dataset.view === state.view);
    });
    render();
    const deep = new URLSearchParams(location.search).get('book');
    if (deep) openBook(deep);
  }

  function fmtDate(value) {
    if (!value || value.length < 10) return '';
    const d = new Date(value + 'T12:00:00');
    return isNaN(d) ? value : dateFmt.format(d);
  }

  function openBook(id) {
    const b = state.books.find((x) => x.id === id);
    if (!b) return;
    openedId = id;
    try { history.replaceState(null, '', '/books?book=' + encodeURIComponent(id)); } catch (_) { /* noop */ }
    const [c1, c2] = cloth(b);
    els.sheetCover.innerHTML = coverInner(b);
    els.sheetCover.style.background = `linear-gradient(160deg, ${c1}, ${c2})`;
    els.sheetTitle.textContent = b.title || '—';
    els.sheetAuthor.textContent = b.author || '';
    els.sheetAuthor.hidden = !b.author;

    const meta = [];
    const status = b.status === 'read' ? t('readLabel') : b.status === 'reading' ? t('readingLabel') : t('unreadLabel');
    meta.push(`<span><b>${esc(status)}</b></span>`);
    if (b.genre) meta.push(`<span>${esc(b.genre)}</span>`);
    if (b.year) meta.push(`<span>${t('publishedLabel')}: <b>${b.year}</b></span>`);
    const when = (b.dates || [])[0];
    if (when) {
      const label = b.status === 'read' ? t('finished') : t('opened');
      meta.push(`<span>${label}: <b>${b.approx ? '~' : ''}${esc(fmtDate(when))}</b></span>`);
    }
    if (b.purchased) meta.push(`<span>${t('purchased')}: ${esc(fmtDate(b.purchased))}</span>`);
    els.sheetMeta.innerHTML = meta.join('');

    const pct = Math.round((b.progress || 0) * 100);
    els.sheetProgress.hidden = !pct;
    els.progressBar.style.width = Math.min(100, pct) + '%';
    els.progressLabel.textContent = `${t('progress')}: ${pct}%` + (b.approx ? ` · ${t('approx')}` : '');
    els.sheetNote.hidden = !b.note;
    els.sheetNote.textContent = b.note || '';

    const anns = b.annotations || [];
    els.sheetFav.classList.toggle('active', !!b.favorite);
    els.sheetFav.setAttribute('aria-pressed', String(!!b.favorite));
    els.sheetAnnotations.innerHTML = `<h3>${t('highlights')} (${anns.length})</h3>` + (anns.length
      ? anns.map((a) => `<div class="ib-annotation"><time>${esc([fmtDate(a.date), a.time].filter(Boolean).join(' · '))}</time>` +
        `<p>${esc(a.text)}</p>${a.note ? `<p>${esc(a.note)}</p>` : ''}</div>`).join('')
      : `<div class="ib-sheet-empty">${t('noHighlights')}</div>`);

    els.dialog.showModal();
  }

  function setLabels() {
    document.title = LANG === 'ru' ? 'life — библиотека' : 'life — library';
    els.brand.textContent = t('title');
    els.search.placeholder = t('search');
    els.empty.textContent = t('empty');
    els.sheetClose.setAttribute('aria-label', t('close'));
    if (els.sheetDone) els.sheetDone.textContent = t('close');
    els.tabs.querySelector('[data-view="shelves"] .ib-view-label').textContent = t('shelves');
    els.tabs.querySelector('[data-view="authors"] .ib-view-label').textContent = t('authors');
    els.tabs.querySelector('[data-view="read"] .ib-view-label').textContent = t('read');
    els.tabs.querySelector('[data-view="published"] .ib-view-label').textContent = t('published');
    els.tabs.querySelector('[data-view="list"] .ib-view-label').textContent = t('list');
  }

  async function toggleFavorite(book) {
    try {
      const data = await LC.setFavorite('book', book.id, !book.favorite);
      book.favorite = !!data.favorite;
      els.sheetFav.classList.toggle('active', book.favorite);
      els.sheetFav.setAttribute('aria-pressed', String(book.favorite));
      render();
    } catch (_) { /* keep the old state */ }
  }

  function wire() {
    setLabels();
    let timer = 0;
    const searchToggle = document.getElementById('bookSearchToggle');
    const setSearchOpen = (open) => {
      document.body.classList.toggle('search-open', open);
      if (searchToggle) {
        searchToggle.setAttribute('aria-expanded', String(open));
        searchToggle.classList.toggle('active', open);
      }
      if (open) {
        setTimeout(() => { els.search.focus(); els.search.select(); }, 30);
      } else {
        els.search.blur();
        if (state.q) {
          els.search.value = '';
          state.q = '';
          state.listLimit = 80;
          render();
        }
      }
    };
    if (searchToggle) searchToggle.addEventListener('click', () => setSearchOpen(!document.body.classList.contains('search-open')));
    els.search.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !els.search.value) setSearchOpen(false);
    });
    els.search.addEventListener('input', () => {
      clearTimeout(timer);
      timer = setTimeout(() => { state.q = els.search.value.trim(); state.listLimit = 80; render(); }, 200);
    });
    els.tabs.addEventListener('click', (e) => {
      const b = e.target.closest('[data-view]');
      if (!b) return;
      state.view = b.dataset.view;
      state.listLimit = 80;
      localStorage.setItem('life.books.view', state.view);
      els.tabs.querySelectorAll('[data-view]').forEach((x) => x.classList.toggle('active', x === b));
      if (document.body.classList.contains('search-open')) setSearchOpen(false);
      render();
      els.case.scrollTop = 0;
    });
    els.grid.addEventListener('click', (e) => {
      const b = e.target.closest('.ib-book');
      if (b) openBook(b.dataset.id);
    });
    els.grid.addEventListener('error', (e) => {
      if (e.target && e.target.tagName === 'IMG') e.target.remove();
    }, true);
    els.sheetCover.addEventListener('error', (e) => {
      if (e.target && e.target.tagName === 'IMG') e.target.remove();
    }, true);
    const closeBook = () => {
      els.dialog.close();
      try { history.replaceState(null, '', '/books'); } catch (_) { /* noop */ }
    };
    els.favFilter.addEventListener('click', () => {
      state.favOnly = !state.favOnly;
      els.favFilter.classList.toggle('active', state.favOnly);
      els.favFilter.setAttribute('aria-pressed', String(state.favOnly));
      render();
      els.case.scrollTop = 0;
    });
    els.sheetFav.addEventListener('click', () => {
      const b = state.books.find((x) => x.id === openedId);
      if (b) toggleFavorite(b);
    });
    els.sheetClose.addEventListener('click', closeBook);
    if (els.sheetDone) els.sheetDone.addEventListener('click', closeBook);
    els.dialog.addEventListener('click', (e) => { if (e.target === els.dialog) closeBook(); });
    els.dialog.addEventListener('close', () => {
      try { history.replaceState(null, '', '/books'); } catch (_) { /* noop */ }
    });
    let resizeTimer = 0;
    window.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(render, 180);
    });
  }

  wire();
  load();
})();
