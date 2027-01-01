(() => {
  'use strict';

  const LANG = (() => {
    const forced = new URLSearchParams(location.search).get('lang');
    if (forced === 'ru' || forced === 'en') return forced;
    const nav = String((navigator.languages && navigator.languages[0]) || navigator.language || '').toLowerCase();
    return nav.startsWith('ru') ? 'ru' : 'en';
  })();
  document.documentElement.lang = LANG;

  const I18N = LANG === 'ru' ? {
    years: 'лет жизни', events: 'событий', places: 'мест', books: 'книг', portraits: 'портретов',
    poems: 'стихи', bookBadge: 'книги', spendBadge: 'траты',
    noBooks: 'В этот день книги не отмечены.', noTx: 'Условных трат на этот день нет.',
    total: 'Итого', dayBooks: 'Книги', dayTx: 'Траты', dayPortraits: 'Портреты дня',
    listen: 'Слушать →', duelLink: 'К истории дуэли и песне →', days: 'дн.',
    sources: 'Источники',
    credits: 'Изображения: Wikimedia Commons. <a href="https://commons.wikimedia.org/wiki/File:Mikhailovskoye_(Pskov_oblast)._The_State_museum-reserve_of_Alexander_Pushkin_%C2%ABMikhailovskoye%C2%BB.JPG" target="_blank" rel="noopener">Михайловское — Александров, CC BY-SA 3.0</a>; <a href="https://commons.wikimedia.org/wiki/File:Boldino_Estate_03466.jpg" target="_blank" rel="noopener">Болдино — ShinePhantom, CC BY-SA 4.0</a>. Остальные — общественное достояние или CC0.',
    duelText: 'Дуэль с Жоржем Дантесом состоялась 27 января (8 февраля) 1837 года на Чёрной речке под Петербургом. Пушкин был смертельно ранен и через два дня умер в квартире на Мойке, 12.',
    loadError: 'Не удалось загрузить данные: ',
    lightTheme: 'Светлая тема', darkTheme: 'Тёмная тема', expense: 'трата',
  } : {
    years: 'years of life', events: 'events', places: 'places', books: 'books', portraits: 'portraits',
    poems: 'poems', bookBadge: 'books', spendBadge: 'spending',
    noBooks: 'No books are marked for this day.', noTx: 'No conventional expenses for this day.',
    total: 'Total', dayBooks: 'Books', dayTx: 'Spending', dayPortraits: 'Portraits of the day',
    listen: 'Listen →', duelLink: 'The duel and the song →', days: 'days',
    sources: 'Sources',
    credits: 'Images: Wikimedia Commons. <a href="https://commons.wikimedia.org/wiki/File:Mikhailovskoye_(Pskov_oblast)._The_State_museum-reserve_of_Alexander_Pushkin_%C2%ABMikhailovskoye%C2%BB.JPG" target="_blank" rel="noopener">Mikhailovskoye — Aleksandrov, CC BY-SA 3.0</a>; <a href="https://commons.wikimedia.org/wiki/File:Boldino_Estate_03466.jpg" target="_blank" rel="noopener">Boldino — ShinePhantom, CC BY-SA 4.0</a>. The rest are public domain or CC0.',
    duelText: 'The duel with Georges d’Anthès took place on 27 January (8 February) 1837 on the Black River near St Petersburg. Pushkin was mortally wounded and died two days later in his apartment at 12 Moika Embankment.',
    loadError: 'Failed to load data: ',
    lightTheme: 'Light theme', darkTheme: 'Dark theme', expense: 'expense',
  };

  const STATIC_EN = {
    'Хроника': 'Chronicle',
    'Путешествия': 'Travels',
    'Портреты': 'Portraits',
    'Книги': 'Books',
    'Чёрная речка': 'Black River',
    'Демо-архив · без базы данных': 'Demo archive · no database',
    'Пушкин.': 'Pushkin.',
    'Карта жизни': 'A Life in Maps',
    'Личный архив поэта:': "The poet's personal archive:",
    '27 событий': '27 events',
    ', стихи как заметки, книги, которые он написал и читал, траты, портреты и последняя поездка на': ', poems as notes, books he wrote and read, expenses, portraits, and his last journey to',
    'Чёрную речку': 'Black River',
    'Открыть 27 января 1837 →': 'Open 27 January 1837 →',
    'Нажми на точку или на день. Дата по умолчанию — дуэль на Чёрной речке.': 'Tap a dot or a day. The default date is the duel on the Black River.',
    'События': 'Events',
    'Юг, Кавказ, Болдино и последняя поездка на Чёрную речку.': 'The south, the Caucasus, Boldino and the last journey to the Black River.',
    'Места': 'Places',
    'Москва, лицей, юг, Михайловское, Болдино, Кавказ и Чёрная речка.': 'Moscow, the Lyceum, the south, Mikhailovskoye, Boldino, the Caucasus and the Black River.',
    'Прижизненные портреты и рисунки. Изображения — общественное достояние, Wikimedia Commons.': 'Portraits and drawings made during his lifetime. Images are in the public domain, Wikimedia Commons.',
    'То, что Пушкин написал, и круг его чтения.': 'What Pushkin wrote, and his reading circle.',
    'Написал': 'Written',
    'Читал и знал': 'Read and known',
    '27 января / 8 февраля 1837': '27 January / 8 February 1837',
    'Траты и часть бытовых деталей — условные, добавлены для демонстрации формата. Биографические даты и стихи — по открытым источникам.': 'Expenses and some everyday details are conventional, added to demonstrate the format. Biographical dates and poems come from open sources.',
    'Пушкин. Карта жизни': 'Pushkin. A Life in Maps',
    'Демо для проекта Life - La vida loca. Работает без сервера и базы данных.': 'A demo for the Life - La vida loca project. Runs without a server or database.',
    'Изображения: Wikimedia Commons.': 'Images: Wikimedia Commons.',
    'Стихи: общественное достояние.': 'Poems: public domain.',
  };

  function setMeta(attr, key, value) {
    const el = document.querySelector('meta[' + attr + '="' + key + '"]');
    if (el) el.setAttribute('content', value);
  }

  function applyStaticI18n() {
    if (LANG !== 'en') return;
    document.title = 'Pushkin. A Life in Maps';
    setMeta('name', 'description', 'Demo archive of Alexander Pushkin: chronicle, portraits, books, travels and the day of the duel on the Black River.');
    setMeta('property', 'og:title', 'Pushkin. A Life in Maps');
    setMeta('property', 'og:description', '27 events, portraits, poems, books and travels of Pushkin. A live demo of the Life - La vida loca archive.');
    setMeta('property', 'og:locale', 'en_US');
    setMeta('property', 'og:image:alt', 'Portrait of A. S. Pushkin by Orest Kiprensky');
    setMeta('name', 'twitter:title', 'Pushkin. A Life in Maps');
    setMeta('name', 'twitter:description', '27 events, portraits, poems, books and travels of Pushkin. A live demo of the Life - La vida loca archive.');
    setMeta('name', 'twitter:image:alt', 'Portrait of A. S. Pushkin by Orest Kiprensky');
    document.querySelector('nav.nav')?.setAttribute('aria-label', 'Sections');
    document.querySelector('.day-list')?.setAttribute('aria-label', 'Events');
    document.querySelector('#lightbox')?.setAttribute('aria-label', 'Portrait');
    document.querySelector('#lightboxClose')?.setAttribute('aria-label', 'Close');
    const hero = document.querySelector('#heroPortrait');
    if (hero) hero.alt = 'Portrait of A. S. Pushkin';
    const duel = document.querySelector('#duelImage');
    if (duel) duel.alt = 'The duel of Pushkin and d’Anthès';
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    for (const node of nodes) {
      const raw = node.nodeValue;
      const text = raw.trim();
      if (!text) continue;
      const norm = text.replace(/\s+/g, ' ');
      const tr = STATIC_EN[norm];
      if (tr) node.nodeValue = raw.replace(text, tr);
    }
  }


  const DAY = 86400000;
  const state = { data: null, selected: '', map: null, selectedLayer: null, tripLayer: null };
  const $ = (s) => document.querySelector(s);
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const dateFmt = new Intl.DateTimeFormat(LANG === 'en' ? 'en-GB' : 'ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
  const numFmt = new Intl.NumberFormat(LANG === 'en' ? 'en-GB' : 'ru-RU', { maximumFractionDigits: 0 });

  function parse(date) { return new Date(date + 'T12:00:00Z'); }
  function fmt(date) { return dateFmt.format(parse(date)).replace(' г.', ''); }
  function money(v) { return numFmt.format(Math.round(Math.abs(v || 0))) + ' ₽'; }
  function signedMoney(v) { return (v > 0 ? '−' : v < 0 ? '+' : '') + money(v); }
  function signedNet(v) { return (v > 0 ? '+' : v < 0 ? '−' : '') + money(v); }
  function netOf(day) {
    const sum = (day.transactions || []).reduce((total, t) => {
      if (typeof t.amount_rub === 'number') return total + t.amount_rub;
      return total + (t.currency === 'RUB' ? (t.amount || 0) : 0);
    }, 0);
    return -sum;
  }

  async function load() {
    const dataUrl = LANG === 'en' ? 'data/pushkin.en.json' : 'data/pushkin.json';
    const res = await fetch(dataUrl, { cache: 'no-cache' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    state.data = await res.json();
    applyStaticI18n();
    initTheme();
    renderHero();
    renderTimeline();
    renderDayList();
    renderTravels();
    renderPortraits();
    renderBooks();
    renderSources();
    renderDuelStatic();
    initMap();
    const fromURL = new URLSearchParams(location.search).get('date');
    const has = state.data.days.some((d) => d.date === fromURL);
    selectDate(has ? fromURL : '1837-02-08', !has);
  }

  function initTheme() {
    let theme = 'dark';
    try { theme = localStorage.getItem('pushkin.theme') || 'dark'; } catch (_) { /* noop */ }
    setTheme(theme);
    $('#themeToggle').addEventListener('click', () => {
      setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
    });
  }

  function setTheme(theme) {
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem('pushkin.theme', theme); } catch (_) { /* noop */ }
    $('#themeToggle').textContent = theme === 'dark' ? I18N.lightTheme : I18N.darkTheme;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'dark' ? '#0f1115' : '#f2eee5');
  }

  function renderHero() {
    const d = state.data;
    const portrait = (d.portraits || [])[0];
    if (portrait) $('#heroPortrait').src = portrait.url;
    const stats = [
      ['38', I18N.years],
      [String(d.days.length), I18N.events],
      [String(d.places.length), I18N.places],
      [String(d.books.length), I18N.books],
      [String((d.portraits || []).length), I18N.portraits],
    ];
    $('#heroStats').innerHTML = stats.map(([v, k]) => `<div class="stat"><b>${esc(v)}</b><span>${esc(k)}</span></div>`).join('');
  }

  function renderTimeline() {
    const d = state.data;
    const start = Date.UTC(1799, 0, 1);
    const end = Date.UTC(1838, 0, 1);
    const span = end - start;
    const width = 1100;
    const events = d.days.slice().sort((a, b) => a.date.localeCompare(b.date));
    let html = '';
    for (let y = 1799; y <= 1837; y += 5) {
      const left = ((Date.UTC(y, 0, 1) - start) / span) * width;
      html += `<span class="timeline-year" style="left:${left}px">${y}</span>`;
    }
    html += `<span class="timeline-year" style="left:${width}px">1837</span>`;
    html += events.map((day) => {
      const left = ((parse(day.date) - start) / span) * width;
      return `<button type="button" class="dot" data-date="${esc(day.date)}" style="left:${left}px" title="${esc(day.title)} · ${esc(fmt(day.date))}" aria-label="${esc(day.title)}"><span>${esc(day.date.slice(8, 10) + '.' + day.date.slice(5, 7))}</span></button>`;
    }).join('');
    $('#timeline').innerHTML = html;
    $('#timeline').addEventListener('click', (e) => {
      const dot = e.target.closest('[data-date]');
      if (dot) selectDate(dot.dataset.date);
    });
  }

  function renderDayList() {
    const d = state.data;
    $('#dayList').innerHTML = d.days.slice().sort((a, b) => a.date.localeCompare(b.date)).map((day) => {
      const sub = [fmt(day.date), day.place || day.city].filter(Boolean).join(' · ');
      return `<button type="button" class="day-item" data-date="${esc(day.date)}">` +
        `<b>${esc(day.title)}</b><span>${esc(sub)}</span>` +
        `<em>${esc(day.summary || (day.note_items[0] && day.note_items[0].text) || '')}</em></button>`;
    }).join('');
    $('#dayList').addEventListener('click', (e) => {
      const item = e.target.closest('[data-date]');
      if (item) selectDate(item.dataset.date);
    });
  }

  function periodFor(date) {
    return (state.data.periods || []).find((p) => date >= p.from && date <= p.to);
  }

  function selectDate(date, push = true) {
    const day = state.data.days.find((d) => d.date === date) || state.data.days.find((d) => d.date === '1837-02-08');
    if (!day) return;
    state.selected = day.date;
    document.querySelectorAll('.dot').forEach((el) => el.classList.toggle('active', el.dataset.date === day.date));
    document.querySelectorAll('.day-item').forEach((el) => el.classList.toggle('active', el.dataset.date === day.date));
    $('#currentDateLabel').textContent = fmt(day.date);
    renderDay(day);
    updateMap(day);
    if (push) {
      try { history.replaceState(null, '', '?date=' + encodeURIComponent(day.date)); } catch (_) { /* noop */ }
    }
    const active = document.querySelector(`.day-item[data-date="${CSS.escape(day.date)}"]`);
    if (active) active.scrollIntoView({ block: 'nearest' });
  }

  function renderDay(day) {
    const period = periodFor(day.date);
    const badges = [];
    if (period) badges.push(`<span class="badge gold">${esc(period.title)}</span>`);
    if (day.trip_title) badges.push(`<span class="badge">${esc(day.trip_title)}</span>`);
    if (day.note_items.length) badges.push(`<span class="badge">${I18N.poems} · ${day.note_items.length}</span>`);
    if (day.book_items.length) badges.push(`<span class="badge">${I18N.bookBadge} · ${day.book_items.length}</span>`);
    if (day.tx_count) badges.push(`<span class="badge">${I18N.spendBadge} · ${signedNet(netOf(day))}</span>`);

    const notes = day.note_items.map((n) => `<div class="note-card"><h4>${esc(n.title)}</h4><p>${esc(n.text)}</p><small>${esc((n.tags || []).join(' · '))}</small></div>`).join('');
    const books = day.book_items.length
      ? day.book_items.map((b) => `<button type="button" class="book-mini" data-book="${esc(b.id)}"><b>${esc(b.title)}</b><span>${esc(b.author || '')}</span></button>`).join('')
      : `<div class="empty">${I18N.noBooks}</div>`;
    const txs = day.transactions.length
      ? `<table class="tx-table">${day.transactions.map((t) => `<tr><td>${esc(t.category || I18N.expense)}<small>${esc(t.payee || '')}${t.t ? ' · ' + esc(t.t) : ''}</small></td><td>${esc(signedMoney(t.amount))}</td></tr>`).join('')}<tr><td><b>${I18N.total}</b></td><td><b>${esc(signedNet(netOf(day)))}</b></td></tr></table>`
      : `<div class="empty">${I18N.noTx}</div>`;
    const dayPortraits = (day.portraits || []).map((p) => `<button type="button" class="book-mini" data-portrait="${esc(p.url)}" data-cap="${esc(p.title + ' · ' + p.year)}"><b>${esc(p.title)}</b><span>${esc(p.author)} · ${esc(p.year)}</span></button>`).join('');

    $('#dayPanel').innerHTML = `<div class="day-kicker">${esc(day.date)}</div>` +
      `<h3>${esc(day.title)}</h3>` +
      `<div class="day-meta">${esc(fmt(day.date))}${day.place ? ' · ' + esc(day.place) : ''}${day.city && day.city !== day.place ? ' · ' + esc(day.city) : ''}</div>` +
      `<div class="badges">${badges.join('')}</div>` +
      `<p class="day-summary">${esc(day.summary || '')}</p>` +
      `<div class="notes">${notes}</div>` +
      `<div class="panel-grid">` +
        `<div class="sub-card"><h5>${I18N.dayBooks}</h5>${books}</div>` +
        `<div class="sub-card"><h5>${I18N.dayTx}</h5>${txs}</div>` +
      `</div>` +
      (dayPortraits ? `<div class="sub-card" style="margin-top:16px"><h5>${I18N.dayPortraits}</h5>${dayPortraits}</div>` : '') +
      (day.song ? `<div class="song" style="margin-top:16px"><span class="song-icon">♪</span><div><b>${esc(day.song.title)}</b><span>${esc(day.song.artist)} · ${esc(day.song.year)}</span></div><a href="${esc(day.song.url)}" target="_blank" rel="noopener" style="margin-left:auto">${I18N.listen}</a></div>` : '') +
      (day.date === '1837-02-08' ? `<p class="note-demo"><a href="#black-river">${I18N.duelLink}</a></p>` : '');
    bindDayPanel();
  }

  function bindDayPanel() {
    $('#dayPanel').querySelectorAll('[data-portrait]').forEach((b) => {
      b.addEventListener('click', () => openLightbox(b.dataset.portrait, b.dataset.cap));
    });
    $('#dayPanel').querySelectorAll('[data-book]').forEach((b) => {
      b.addEventListener('click', () => {
        const card = document.getElementById('book-' + b.dataset.book);
        if (card) {
          card.scrollIntoView({ behavior: 'smooth', block: 'center' });
          card.animate([{ outline: '2px solid var(--gold)' }, { outline: '2px solid transparent' }], { duration: 1400 });
        }
      });
    });
  }

  function renderTravels() {
    const d = state.data;
    $('#travelsGrid').innerHTML = d.trips.map((t) => `<button type="button" class="travel" data-date="${esc(t.from)}">` +
      `<span>${esc(t.from)} → ${esc(t.to)}</span><b>${esc(t.title)}</b>` +
      `<p>${esc(t.note || '')}</p><small>${esc((t.cities || []).join(' · '))} · ${t.days} ${I18N.days}</small></button>`).join('');
    $('#travelsGrid').addEventListener('click', (e) => {
      const t = e.target.closest('[data-date]');
      if (t) {
        selectDate(t.dataset.date);
        document.getElementById('chronicle').scrollIntoView({ behavior: 'smooth' });
      }
    });
  }

  function renderPortraits() {
    const d = state.data;
    $('#portraitsGrid').innerHTML = (d.portraits || []).map((p) => `<button type="button" class="portrait" data-portrait="${esc(p.url)}" data-cap="${esc(p.title + ' · ' + p.author + ', ' + p.year)}">` +
      `<img src="${esc(p.url)}" alt="${esc(p.title)}" loading="eager" referrerpolicy="no-referrer">` +
      `<div><b>${esc(p.title)}</b><span>${esc(p.author)} · ${esc(p.year)}</span></div></button>`).join('');
    $('#portraitsGrid').addEventListener('click', (e) => {
      const b = e.target.closest('[data-portrait]');
      if (b) openLightbox(b.dataset.portrait, b.dataset.cap);
    });
  }

  function renderBooks() {
    const d = state.data;
    const authored = d.books.filter((b) => b.kind === 'authored');
    const read = d.books.filter((b) => b.kind !== 'authored');
    const card = (b) => `<div class="book-card" id="book-${esc(b.id)}"><b>${esc(b.title)}</b><span>${esc(b.author)}${b.year ? ' · ' + esc(b.year) : ''}</span><p>${esc(b.note || '')}</p></div>`;
    $('#authoredBooks').innerHTML = authored.map(card).join('');
    $('#readBooks').innerHTML = read.map(card).join('');
  }

  function renderSources() {
    const d = state.data;
    $('#sources').innerHTML = `<b>${I18N.sources}</b><br>` + (d.sources || []).map((s) => `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.label)}</a>`).join('<br>') +
      `<br><small>${I18N.credits}</small>`;
  }

  function renderDuelStatic() {
    const detail = state.data.days.find((d) => d.date === '1837-02-08');
    if (!detail) return;
    $('#duelText').textContent = I18N.duelText;
    if (detail.duel_image) $('#duelImage').src = detail.duel_image;
    const song = detail.song || state.data.song;
    if (song) {
      $('#duelSong').innerHTML = `<div class="song"><span class="song-icon">♪</span><div><b>${esc(song.title)}</b><span>${esc(song.artist)} · ${esc(song.year)}</span></div><a href="${esc(song.url)}" target="_blank" rel="noopener" style="margin-left:auto">${I18N.listen}</a></div><p class="note-demo">${esc(song.note || '')}</p>`;
    }
  }

  function initMap() {
    if (!window.L) return;
    const d = state.data;
    const map = L.map('map', { scrollWheelZoom: false }).setView([56.5, 38], 3);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 12,
      attribution: '&copy; OpenStreetMap',
    }).addTo(map);
    state.map = map;
    state.selectedLayer = L.layerGroup().addTo(map);
    state.tripLayer = L.layerGroup().addTo(map);
    d.places.forEach((p) => {
      L.circleMarker([p.lat, p.lon], { radius: 4, color: '#c9a45c', weight: 1, fillColor: '#c9a45c', fillOpacity: .45 })
        .bindPopup(`<b>${esc(p.name)}</b><br><small>${esc(p.city || '')}</small>`).addTo(map);
    });
    setTimeout(() => map.invalidateSize(), 100);
  }

  function updateMap(day) {
    if (!state.map) return;
    state.selectedLayer.clearLayers();
    state.tripLayer.clearLayers();
    if (typeof day.lat === 'number' && typeof day.lon === 'number') {
      L.circleMarker([day.lat, day.lon], { radius: 9, color: '#fff', weight: 2, fillColor: '#b45a55', fillOpacity: .95 })
        .bindPopup(`<b>${esc(day.title)}</b><br>${esc(fmt(day.date))}<br>${esc(day.place || '')}`)
        .addTo(state.selectedLayer)
        .openPopup();
    }
    const trip = state.data.trips.find((t) => t.id === day.trip_id);
    if (trip) {
      const byName = new Map(state.data.places.map((p) => [p.name, p]));
      const pts = (trip.cities || []).map((c) => byName.get(c)).filter(Boolean).map((p) => [p.lat, p.lon]);
      if (pts.length > 1) {
        L.polyline(pts, { color: '#c9a45c', weight: 2, opacity: .7, dashArray: '5 7' }).addTo(state.tripLayer);
        state.map.fitBounds(pts, { padding: [35, 35], maxZoom: 6 });
      }
    }
  }

  function openLightbox(url, caption) {
    $('#lightboxImg').src = url;
    $('#lightboxImg').alt = caption || '';
    $('#lightboxCap').textContent = caption || '';
    $('#lightbox').classList.add('open');
  }

  function closeLightbox() {
    $('#lightbox').classList.remove('open');
    $('#lightboxImg').src = '';
  }

  $('#lightboxClose').addEventListener('click', closeLightbox);
  $('#lightbox').addEventListener('click', (e) => { if (e.target === $('#lightbox')) closeLightbox(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeLightbox(); });

  load().catch((err) => {
    $('#dayPanel').innerHTML = `<div class="empty">${I18N.loadError}${esc(err.message)}</div>`;
  });
})();
