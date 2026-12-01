(() => {
  'use strict';

  const DAY = 86400000;
  const HOUR = 3600000;
  let LANG = 'en';
  try { LANG = localStorage.getItem('life.lang') || 'en'; } catch (_) { /* noop */ }
  const MONTHS = LANG === 'en'
    ? ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
    : ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
  const MONTHS_NOM = LANG === 'en'
    ? ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
    : ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
  const SHORT_MONTHS = LANG === 'en'
    ? ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
    : ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
  const WEEKDAYS = LANG === 'en'
    ? ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
    : ['воскресенье', 'понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота'];
  const WEEKDAYS_SHORT = LANG === 'en'
    ? ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
    : ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
  const ZOOMS = ['life', 'year10', 'year3', 'year', 'quarter', 'month', 'week', 'day'];

  const $ = (sel) => document.querySelector(sel);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const EN_TEXT = {
    'Жизнь': 'Life', 'жизнь': 'life', 'Таймлайн': 'Timeline', 'Рождение': 'Birth', 'дом': 'home', 'архив': 'archive', '10 лет': '10 years', '3 года': '3 years', 'Год': 'Year',
    'Квартал': 'Quarter', 'Месяц': 'Month', 'Неделя': 'Week', 'День': 'Day',
    'таймлайн': 'timeline', 'дома': 'home', 'поездка': 'trip', 'другое': 'other',
    'Дом': 'Home', 'Другое': 'Other', 'Фото': 'Photos', 'Траты': 'Spending',
    'Сообщения': 'Messages', 'Заметки': 'Notes', 'Блоги': 'Blogs',
    'Книги': 'Books', 'КМ': 'KM', 'Тренировки': 'Workouts', 'Показано': 'Shown',
    'Движение': 'Movement', 'фото': 'photos', 'траты': 'spending',
    'сообщения': 'messages', 'сообщений': 'messages', 'заметки': 'notes', 'заметок': 'notes', 'блоги': 'blogs', 'блогов': 'blogs',
    'книга': 'book', 'книги': 'books', 'книг': 'books', 'километры': 'distance', 'поездка': 'trip',
    'тренировка': 'workout', 'тренировки': 'workouts', 'тренировок': 'workouts',
    'музыка': 'music', 'Музыка': 'Music', '♫ Музыка': '♫ Music', '♫ Вся музыка': '♫ All music', 'Вся музыка': 'All music', 'Из музыки VK': 'From VK music',
    '♫ Аудио': '♫ Audio', 'Аудио': 'Audio', '▦ Календарь': '▦ Calendar', '▤ Заметки': '▤ Notes', 'Альбомы': 'Albums', 'Треки': 'Tracks', 'Слушать': 'Play',
    'день': 'day', 'дня': 'days', 'дней': 'days', 'месяц': 'month', 'месяца': 'months', 'месяцев': 'months', 'год': 'year', 'года': 'years', 'лет': 'years',
    'Приблизить': 'Zoom in', 'Закрыть': 'Close', 'Выйти': 'Log out',
    'Настройки': 'Settings', '▥ Статистика': '▥ Statistics', 'Язык': 'Language', 'Language': 'Language',
    'Массово указать место': 'Bulk set place', '⌖ Массово указать место': '⌖ Bulk set place', 'Всё': 'All', 'Люди': 'People',
    'Поиск': 'Search', 'Поиск: текст, человек, тема, источник…': 'Search: text, person, topic, source…', 'Библиотека': 'Library', 'Найти книгу или автора': 'Search books or authors',
    'Добавить книгу': 'Add book', 'Название': 'Title', 'Автор': 'Author',
    'Дата прочтения': 'Date read', 'Статус': 'Status', 'Заметка': 'Note',
    'Добавить': 'Add', 'Отмена': 'Cancel', 'Сохранить': 'Save',
    'Заголовок': 'Title', 'Текст': 'Text', 'Теги': 'Tags',
    'через запятую': 'comma separated', 'О чём это': 'What is it about',
    'Текст заметки': 'Note text', 'Новая заметка': 'New note',
    'Куда поставить?': 'Set place', 'С': 'From', 'По': 'To',
    'только где нет места': 'only empty places', 'Применить': 'Apply',
    'прочитано': 'read', 'читаю': 'reading', 'хочу прочитать': 'want to read',
    'ПРОЧИТАНО': 'READ', 'ЧИТАЮ': 'READING', 'ХОЧУ ПРОЧИТАТЬ': 'WANT TO READ',
    'Смотреть жизнь': 'Watch life', 'Пауза': 'Pause', 'Продолжить': 'Resume',
    'Предыдущий день': 'Previous day', 'Следующий день': 'Next day',
    'ЖИЗНЬ': 'LIFE', 'ДОМ': 'HOME', 'ПОЕЗДКА': 'TRIP', 'ДВИЖЕНИЕ': 'MOVEMENT',
    'на фото:': 'in photo:', 'Итого за день': 'Day total', 'итого за день': 'day total',
    'поступление': 'income', 'расход': 'expense', 'ходьба': 'walking',
    'хайкинг': 'hiking', 'бег': 'running', 'велосипед': 'cycling',
    'плавание': 'swimming', 'мин': 'min', 'ккал': 'kcal', 'км': 'km',
    'весь архив': 'whole archive', 'сейчас': 'now', 'Работа': 'Work',
    'Школа': 'School', 'Университет': 'University', 'Детство': 'Childhood',
    'место — предположение': 'place — guess', 'Источник:': 'Source:',
    'Нет фото за этот день.': 'No photos this day.',
    'Нет фото и данных о месте.': 'No photos or place data.',
    'Нет сообщений за этот день': 'No messages this day',
    'Нет транзакций за день.': 'No transactions this day.',
    'Время в старых VK-выгрузках не сохранилось — только дата и порядок.':
      'Time in old VK exports is unavailable — only the date and order.',
    'Переписок нет': 'No conversations', 'Сообщений нет': 'No messages',
    'Загрузка…': 'Loading…', 'Ошибка': 'Error', 'Ошибка поиска:': 'Search error:',
    'Ничего не найдено': 'Nothing found', 'Введите минимум 2 символа': 'Type at least 2 characters',
    'человек': 'person', 'сообщение': 'message', 'заметка': 'note',
    'блог': 'blog', 'трата': 'expense',
    'в городе': 'in the city', 'в поездке': 'traveling',
    'в школе': 'at school', 'в университете': 'at university',
    'на даче': 'at the dacha', 'в аренде': 'renting', 'нет данных': '',
    'Язык интерфейса': 'Interface language', 'English': 'English', 'Русский': 'Russian',
    'Тема': 'Theme', 'Тёмная': 'Dark', 'Светлая': 'Light', 'Кофе с молоком': 'Coffee with milk', 'Скевоморфизм': 'Skeuomorphism',
    'Размер': 'Size', 'Обычный': 'Regular', 'Средний': 'Medium', 'Большой': 'Large',
    'Нижняя панель': 'Bottom panel', 'Показывать': 'Show', 'Скрыть': 'Hide',
    'Кэш главной': 'Main cache', 'Включён': 'On', 'Выключен': 'Off', 'Сбросить кэш': 'Clear cache',
    'Фото': 'Photos', 'Переписки': 'Conversations', 'Последние сообщения': 'Latest messages',
    'р.': 'b.', 'Всё': 'All', 'Посты': 'Posts', 'Instagram': 'Instagram',
    'дальше ↓': 'more ↓', 'раньше ↑': 'earlier ↑', 'без даты': 'no date', 'пост': 'post',
    'комментарий': 'comment', 'ПОСТ': 'POST', 'КОММЕНТАРИЙ': 'COMMENT',
    'Таймлайн': 'Timeline', 'Перейти к дате': 'Jump to date',
    'Прокрутка времени': 'Time scrubber', 'День': 'Day', 'Телефон эпохи': 'Phone of the era',
    'Развернуть таймлайн': 'Expand timeline', 'Свернуть таймлайн': 'Collapse timeline',
    'Свернуть/развернуть таймлайн': 'Collapse/expand timeline', 'Назад': 'Back',
    'Вперёд': 'Forward', 'Показать': 'Show', 'Скрыть': 'Hide',
    'Всего': 'Total', 'за день/период': 'for day/period', 'за день': 'for the day',
    'Добавить книгу': 'Add book', 'Новая заметка': 'New note',
    'Ошибка:': 'Error:', 'Ошибка поиска:': 'Search error:',
    'Данные банка:': 'Bank data:', 'Нет транзакций за день.': 'No transactions this day.',
    'Приблизить к точке': 'Zoom to point', 'Закрыть': 'Close',
    'Предыдущий день': 'Previous day', 'Следующий день': 'Next day',
    'Книга добавлена': 'Book added', 'Не удалось добавить книгу': 'Could not add book',
    'У книги нет даты — можно добавить дату в библиотеке': 'This book has no date — add one in the library',
    'Дом 121': 'Home 121', 'Питер': 'Piter', 'Школа 623': 'School 623', 'ИТМО': 'ITMO', 'Дача Полосы': 'Dacha Polosy', 'Приморский': 'Primorsky', 'Сиджес': 'Sitges', 'Бугры': 'Bugry',
    'читал': 'read', 'ЧИТАЛ': 'READ', 'движение': 'movement',
    'Книга добавлена': 'Book added', 'Не удалось добавить книгу': 'Could not add book',
    'У книги нет даты — можно добавить дату в библиотеке': 'This book has no date — add one in the library',
    'Дальше нет дней с событиями': 'No more days with events',
    'Это был весь архив': 'That was the whole archive',
    'в Immich': 'in Immich',
  };

  const I18N_SKIP = [
    '.bubble', '.note-text', '.post-text', '.msg-text', '.story-msg',
    '.book-title', '.book-author', '.person-msg', '.search-title', '.search-snippet',
    '.story-place', '.scrub-info span', '.book-mini', '.msg-preview',
    '#daySub', '#hudPlace', '.photo figcaption', '.video-card .vt', '.video-card .vd',
    '.tx .what', '.tx .amt', '.story-notes', '.person-name', '#personName',
  ].join(',');

  function tr(s) {
    const key = String(s || '').trim();
    return EN_TEXT[key] != null ? EN_TEXT[key] : s;
  }

  function translateText(value) {
    if (LANG !== 'en' || !value || !value.trim()) return value;
    const leading = value.match(/^\s*/)[0];
    const trailing = value.match(/\s*$/)[0];
    let s = value.trim();
    if (EN_TEXT[s] != null) return leading + EN_TEXT[s] + trailing;
    const num = (x) => Number(String(x).replace(/\s/g, '')) || 0;
    s = s.replace(/(\d[\d\s]*)\s+сообщени(?:е|я|й)/gi, (m, n) => `${n} message${num(n) === 1 ? '' : 's'}`);
    s = s.replace(/(\d[\d\s]*)\s+замет(?:ка|ки|ок)/gi, (m, n) => `${n} note${num(n) === 1 ? '' : 's'}`);
    s = s.replace(/(\d[\d\s]*)\s+трениров(?:ка|ки|ок)/gi, (m, n) => `${n} workout${num(n) === 1 ? '' : 's'}`);
    s = s.replace(/(\d[\d\s]*)\s+книг(?:а|и|)/gi, (m, n) => `${n} book${num(n) === 1 ? '' : 's'}`);
    s = s.replace(/(\d[\d\s]*)\s+пост(?:а|ов|)/gi, (m, n) => `${n} post${num(n) === 1 ? '' : 's'}`);
    s = s.replace(/(\d[\d\s]*)\s+блог(?:а|ов|)/gi, (m, n) => `${n} blog${num(n) === 1 ? '' : 's'}`);
    s = s.replace(/(\d[\d\s]*)\s+фото/gi, (m, n) => `${n} photo${num(n) === 1 ? '' : 's'}`);
    s = s.replace(/(\d[\d\s]*)\s+видео/gi, (m, n) => `${n} video${num(n) === 1 ? '' : 's'}`);
    s = s.replace(/(\d[\d\s]*)\s+д(?:ень|ня|ней)/gi, (m, n) => `${n} day${num(n) === 1 ? '' : 's'}`);
    s = s.replace(/(\d[\d\s]*)\s+месяц(?:а|ев|)/gi, (m, n) => `${n} month${num(n) === 1 ? '' : 's'}`);
    s = s.replace(/(\d[\d\s]*)\s+(?:год|года|лет)/gi, (m, n) => `${n} year${num(n) === 1 ? '' : 's'}`);
    s = s.replace(/(\d[\d\s]*)\s+км/gi, '$1 km');
    s = s.replace(/(\d[\d\s]*)\s+мин/gi, '$1 min');
    s = s.replace(/(\d[\d\s]*)\s+ккал/gi, '$1 kcal');
    s = s.replace(/(\d[\d\s]*)\s+из\s+(\d+)/gi, '$1 of $2');
    s = s.replace(/^из\s+(\d+)$/i, 'of $1');
    s = s.replace(/(\d[\d\s]*)\s+результатов/gi, (m, n) => `${n} result${num(n) === 1 ? '' : 's'}`);
    s = s.replace(/р\.\s*([0-9])/g, 'b. $1');
    s = s.replace(/—\s*сейчас\b/gi, '— now');
    s = s.replace(/·\s*10 лет/gi, '· 10 years');
    s = s.replace(/·\s*3 года/gi, '· 3 years');
    s = s.replace(/^весь архив$/i, 'whole archive');
    s = s.replace(/^Плейлист из (\d+) песен$/i, (m, n) => `Playlist of ${n} songs`);
    s = s.replace(/^Список песен из сообщения VK/i, 'Songs from a VK message');
    s = s.replace(/^Условная дата: треки из VK распределены по 2010–2020\.$/i, 'Approximate date: VK tracks spread across 2010–2020.');
    s = s.replace(/(\d[\d\s]*) км всего/gi, '$1 km total');
    s = s.replace(/ходьба/gi, 'walking');
    s = s.replace(/хайкинг/gi, 'hiking');
    s = s.replace(/велосипед/gi, 'cycling');
    s = s.replace(/плавание/gi, 'swimming');
    s = s.replace(/бег/gi, 'running');
    s = s.replace(/на фото:/gi, 'in photo:');
    s = s.replace(/\sвсего/gi, ' total');
    s = s.replace(/^Ошибка:/i, 'Error:');
    s = s.replace(/^Ошибка поиска:/i, 'Search error:');
    s = s.replace(/^Нет транзакций за день\./i, 'No transactions this day.');
    s = s.replace(/^Данные банка:/i, 'Bank data:');
    s = s.replace(/GPS из фото/gi, 'GPS from photos');
    s = s.replace(/город из EXIF/gi, 'city from EXIF');
    s = s.replace(/город по координатам/gi, 'city from coordinates');
    s = s.replace(/место по соседнему дню \(предположение\)/gi, 'place from neighboring day (guess)');
    s = s.replace(/банковская выписка/gi, 'bank statement');
    s = s.replace(/VK \(старые выгрузки\)/gi, 'VK (old exports)');
    s = s.replace(/устройство:/gi, 'device:');
    return leading + s + trailing;
  }

  function localizeUI() {
    if (LANG !== 'en') return;
    if (document.title) document.title = 'life — life map';
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (w.nextNode()) nodes.push(w.currentNode);
    for (const n of nodes) {
      const p = n.parentElement;
      if (!p || p.closest(I18N_SKIP) || /^(SCRIPT|STYLE)$/.test(p.tagName)) continue;
      const v = translateText(n.nodeValue);
      if (v !== n.nodeValue) n.nodeValue = v;
    }
    document.querySelectorAll('[placeholder],[title],[aria-label]').forEach((e) => {
      for (const a of ['placeholder', 'title', 'aria-label']) {
        const v = e.getAttribute(a);
        if (v) {
          const t = translateText(v);
          if (t !== v) e.setAttribute(a, t);
        }
      }
    });
  }


  const state = {
    ds: null,
    days: [],
    byDate: new Map(),
    selected: 0,
    minTs: 0,
    maxTs: 0,
    range: { from: 0, to: 0, zoom: 'life' },
    buckets: [],
    stats: [],
    hover: -1,
    map: null,
    mapReady: false,
    geom: null,
    scrollMobile: false,
    collapsed: false,
    suppressClick: false,
    activePlace: '',
    bootParams: null,
    scrubExpanded: false,
    quickPlacesExpanded: false,
    mobileScrollTop: 0,
    legendExpanded: false,
    panelMode: 'day',
    periodData: null,
    periodLimits: null,
    musicByDay: new Map(),
    musicLibrary: [],
    dayMusic: [],
    music: {
      queue: [], index: -1, current: null, playing: false,
      cache: new Map(), resolveSeq: 0, libraryLoaded: false, libraryResults: [], highlightId: '', unlocked: false,
      tab: 'albums', albums: [], albumOffset: 0, albumHasMore: true, albumLoading: false, albumDetail: null,
      albumSeq: 0, libraryLimit: 400, dayPlaylist: [],
    },
  };

  const el = {
    hudDate: $('#hudDate'),
    hudPlace: $('#hudPlace'),
    hudDoing: $('#hudDoing'),
    moneyTotal: $('#moneyTotal'),
    moneySpent: $('#moneySpent'),
    quickPlaces: $('#quickPlaces'),
    openPlaces: $('#openPlaces'),
    placeModal: $('#placeModal'),
    placeForm: $('#placeForm'),
    placeChips: $('#placeChips'),
    placeFrom: $('#placeFrom'),
    placeTo: $('#placeTo'),
    placeOnlyEmpty: $('#placeOnlyEmpty'),
    threadModal: $('#threadModal'),
    threadPerson: $('#threadPerson'),
    threadDate: $('#threadDate'),
    threadMessages: $('#threadMessages'),
    threadPrev: $('#threadPrev'),
    threadNext: $('#threadNext'),
    postsBlock: $('#postsBlock'),
    postsList: $('#postsList'),
    videosBlock: $('#videosBlock'),
    videosList: $('#videosList'),
    personModal: $('#personModal'),
    personAvatar: $('#personAvatar'),
    personName: $('#personName'),
    personMeta: $('#personMeta'),
    personStats: $('#personStats'),
    personPhotosBlock: $('#personPhotosBlock'),
    personPhotos: $('#personPhotos'),
    personThreads: $('#personThreads'),
    personMessages: $('#personMessages'),
    openSearch: $('#openSearch'),
    searchModal: $('#searchModal'),
    searchInput: $('#searchInput'),
    searchFilters: $('#searchFilters'),
    searchMeta: $('#searchMeta'),
    searchResults: $('#searchResults'),
    phoneModel: $('#phoneModel'),
    phone: $('#phone'),
    app: $('#app'),
    dayPanel: $('#dayPanel'),
    dayDate: $('#dayDate'),
    daySub: $('#daySub'),
    dayBadge: $('#dayBadge'),
    stats: $('#stats'),
    photos: $('#photos'),
    notesBlock: $('#notesBlock'),
    notesList: $('#notesList'),
    messagesBlock: $('#messagesBlock'),
    messagesList: $('#messagesList'),
    noteModal: $('#noteModal'),
    noteForm: $('#noteForm'),
    noteModalTitle: $('#noteModalTitle'),
    noteTitle: $('#noteTitle'),
    noteText: $('#noteText'),
    noteTags: $('#noteTags'),
    txList: $('#txList'),
    txBlock: $('#txBlock'),
    prov: $('#prov'),
    bars: $('#bars'),
    canvasWrap: $('#canvasWrap'),
    tooltip: $('#tooltip'),
    mobileTimeline: $('#mobileTimeline'),
    rangeLabel: $('#rangeLabel'),
    legend: $('.legend'),
    legendMore: $('#legendMore'),
    periodSummary: $('#periodSummary'),
    collapsedRange: $('#collapsedRange'),
    timelineToggle: $('#timelineToggle'),
    jumpDate: $('#jumpDate'),
    playBtn: $('#playBtn'),
    settingsBtn: $('#settingsBtn'),
    settingsMenu: $('#settingsMenu'),
    panelModes: $('#panelModes'),
    yearBody: $('#yearBody'),
    statsModal: $('#statsModal'),
    statsGrid: $('#statsGrid'),
    statsYears: $('#statsYears'),
    langSelect: $('#langSelect'),
    langLabel: $('#langLabel'),
    themeSelect: $('#themeSelect'),
    themeLabel: $('#themeLabel'),
    sizeSelect: $('#sizeSelect'),
    sizeLabel: $('#sizeLabel'),
    bottomSelect: $('#bottomSelect'),
    bottomLabel: $('#bottomLabel'),
    cacheSelect: $('#cacheSelect'),
    cacheLabel: $('#cacheLabel'),
    cacheReset: $('#cacheReset'),
    libraryBtn: $('#libraryBtn'),
    audioBtn: $('#audioBtn'),
    libraryModal: $('#libraryModal'),
    librarySearch: $('#librarySearch'),
    libraryStats: $('#libraryStats'),
    libraryGrid: $('#libraryGrid'),
    bookForm: $('#bookForm'),
    bookTitle: $('#bookTitle'),
    bookAuthor: $('#bookAuthor'),
    bookDate: $('#bookDate'),
    bookStatus: $('#bookStatus'),
    bookNote: $('#bookNote'),
    dayBooksBlock: $('#dayBooksBlock'),
    dayBooksList: $('#dayBooksList'),
    dayWorkoutBlock: $('#dayWorkoutBlock'),
    dayWorkoutSummary: $('#dayWorkoutSummary'),
    dayWorkoutsList: $('#dayWorkoutsList'),
    scrub: $('#scrub'),
    scrubToggle: $('#scrubToggle'),
    scrubPreview: $('#scrubPreview'),
    scrubPhotos: $('#scrubPhotos'),
    scrubDate: $('#scrubDate'),
    scrubText: $('#scrubText'),
    scrubTrack: $('#scrubTrack'),
    scrubLabel: $('#scrubLabel'),
    story: $('#story'),
    storyCard: $('#storyCard'),
    storyProgress: $('#storyProgress'),
    storyToggle: $('#storyToggle'),
    storyMusic: $('#storyMusic'),
    storyDate: $('#storyDate'),
    storyEyebrow: $('#storyEyebrow'),
    storyPlace: $('#storyPlace'),
    storyPeople: $('#storyPeople'),
    storyCollage: $('#storyCollage'),
    storyMessages: $('#storyMessages'),
    storyWorkout: $('#storyWorkout'),
    storyNotes: $('#storyNotes'),
    storyBooks: $('#storyBooks'),
    dayMusicBlock: $('#dayMusicBlock'),
    dayMusicList: $('#dayMusicList'),
    musicAllBtn: $('#musicAllBtn'),
    musicBar: $('#musicBar'),
    musicPrev: $('#musicPrev'),
    musicPlay: $('#musicPlay'),
    musicNext: $('#musicNext'),
    musicClose: $('#musicClose'),
    musicTitle: $('#musicTitle'),
    musicArtist: $('#musicArtist'),
    musicProgress: $('#musicProgress'),
    musicAudio: $('#musicAudio'),
    phonePlay: $('#phonePlay'),
    musicModal: $('#musicModal'),
    musicSearch: $('#musicSearch'),
    musicResults: $('#musicResults'),
    musicHint: $('#musicHint'),
    musicModalClose: $('#musicModalClose'),
    musicTabs: $('#musicTabs'),
    musicAlbumView: $('#musicAlbumView'),
    musicAlbumDetail: $('#musicAlbumDetail'),
    openMusic: $('#openMusic'),
    calendarBtn: $('#calendarBtn'),
    notesBtn: $('#notesBtn'),
    storyReceipt: $('#storyReceipt'),
    toast: $('#toast'),
    lightbox: $('#lightbox'),
    lightboxImg: $('#lightboxImg'),
    lightboxCap: $('#lightboxCap'),
  };

  // ---------- dates ----------

  function parseD(s) {
    const p = String(s).split('-').map(Number);
    return Date.UTC(p[0], p[1] - 1, p[2]);
  }
  function fmtD(ts) {
    return new Date(ts).toISOString().slice(0, 10);
  }
  function dateParts(ts) {
    const d = new Date(ts);
    return { y: d.getUTCFullYear(), m: d.getUTCMonth(), d: d.getUTCDate(), wd: d.getUTCDay() };
  }
  function fmtRu(ts) {
    const p = dateParts(ts);
    return `${p.d} ${MONTHS[p.m]} ${p.y}`;
  }
  function fmtLong(ts) {
    const p = dateParts(ts);
    return `${p.d} ${MONTHS[p.m]} ${p.y}, ${WEEKDAYS[p.wd]}`;
  }
  function fmtDayMonth(ts) {
    const p = dateParts(ts);
    return `${p.d} ${SHORT_MONTHS[p.m]}`;
  }
  function todayTs() {
    const d = new Date();
    return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  }

  function addMonths(ts, n) {
    const p = dateParts(ts);
    return Date.UTC(p.y, p.m + n, 1);
  }
  function addYears(ts, n) {
    return Date.UTC(dateParts(ts).y + n, 0, 1);
  }
  function clamp(ts) {
    return Math.max(state.minTs, Math.min(state.maxTs, ts));
  }
  function money(v) {
    return new Intl.NumberFormat(LANG === 'en' ? 'en-GB' : 'ru-RU', { maximumFractionDigits: 0 }).format(Math.round(v || 0)) + ' ₽';
  }
  function txAmount(t) {
    const v = Math.abs(t.amount || 0);
    const cur = (t.currency || 'RUB').toUpperCase();
    let s;
    if (cur === 'RUB') s = money(v);
    else if (cur === 'EUR') s = new Intl.NumberFormat(LANG === 'en' ? 'en-GB' : 'ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v) + ' €';
    else if (cur === 'USD') s = '$' + new Intl.NumberFormat(LANG === 'en' ? 'en-GB' : 'ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v);
    else s = new Intl.NumberFormat(LANG === 'en' ? 'en-GB' : 'ru-RU', { maximumFractionDigits: 2 }).format(v) + ' ' + cur;
    return (t.amount < 0 ? '+' : '−') + s;
  }
  function plural(n, one, few, many) {
    if (LANG === 'en') return n === 1 ? tr(one) : tr(many);
    const a = Math.abs(n) % 100;
    const b = a % 10;
    if (a > 10 && a < 20) return many;
    if (b === 1) return one;
    if (b >= 2 && b <= 4) return few;
    return many;
  }

  function moneyGTA(v) {
    const a = Math.abs(v || 0);
    let s;
    if (a >= 1e6) s = (a / 1e6).toFixed(1).replace('.', LANG === 'en' ? '.' : ',') + (LANG === 'en' ? 'M' : ' млн');
    else if (a >= 1e3) s = Math.round(a / 1e3) + (LANG === 'en' ? 'k' : ' тыс');
    else s = Math.round(a).toString();
    return (v < 0 ? '−' : '') + s + ' ₽';
  }

  function moneyShort(v) {
    const a = Math.abs(v);
    const sign = v < 0 ? '−' : '';
    if (a >= 1e6) return sign + (a / 1e6).toFixed(1).replace('.', LANG === 'en' ? '.' : ',') + (LANG === 'en' ? 'M' : ' млн');
    if (a >= 1e3) return sign + Math.round(a / 1e3) + (LANG === 'en' ? 'k' : ' тыс');
    return sign + Math.round(a) + '';
  }

  // ---------- boot ----------

  function setAppHeight() {
    if (window.LifeHeight && window.LifeHeight.fit) window.LifeHeight.fit();
  }

  async function boot() {
    document.documentElement.lang = LANG;
    setAppHeight();
    state.bootParams = new URLSearchParams(location.search);
    let cacheEnabled = true;
    try { cacheEnabled = localStorage.getItem('life.cache') !== '0'; } catch (_) { /* noop */ }
    let cached = null;
    if (cacheEnabled && window.LifeCache) {
      try { cached = await window.LifeCache.get(); } catch (_) { cached = null; }
    }
    let bust = '';
    try { bust = localStorage.getItem('life.cacheBust') || ''; } catch (_) { /* noop */ }
    let ds = !bust && cached && Date.now() - cached.savedAt < (window.LifeCache ? window.LifeCache.ttl : 0) ? cached.ds : null;
    if (!ds) {
      const url = '/api/bootstrap' + (bust ? '?v=' + encodeURIComponent(bust) : '');
      let res = null;
      try {
        res = await fetch(url, {
          headers: { accept: 'application/json' },
          cache: cacheEnabled ? 'default' : 'no-store',
        });
      } catch (e) {
        if (cached && cached.ds) ds = cached.ds;
        else { fail('Не удалось загрузить данные.'); return; }
      }
      if (res) {
        if (res.status === 401) { location.href = '/login'; return; }
        if (!res.ok) {
          if (cached && cached.ds) ds = cached.ds;
          else { fail('Сервер вернул ошибку ' + res.status + '.'); return; }
        } else {
          ds = await res.json();
          if (cacheEnabled && window.LifeCache) window.LifeCache.set(ds).catch(() => {});
        }
      }
      if (bust) { try { localStorage.removeItem('life.cacheBust'); } catch (_) { /* noop */ } }
    }
    if (!ds) { fail('Не удалось загрузить данные.'); return; }
    state.ds = ds;
    buildMusicIndex();
    state.days = (ds.days || []).slice().sort((a, b) => a.date.localeCompare(b.date));
    for (const d of state.days) {
      state.byDate.set(d.date, d);
      if (!d.photos) d.photos = [];
    }
    if (!state.days.length) {
      fail('В данных пока нет дней.');
      return;
    }
    state.minTs = parseD(ds.meta.min_date || state.days[0].date);
    const dataMax = parseD(ds.meta.max_date || state.days[state.days.length - 1].date);
    state.nowTs = todayTs();
    state.maxTs = Math.max(dataMax, state.nowTs);
    state.selected = dataMax;
    state.range = { from: state.minTs, to: state.maxTs + DAY, zoom: 'life' };
    const bootDate = state.bootParams.get('date') || '';
    const bootZoom = state.bootParams.get('zoom') || '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(bootDate)) {
      const ts = parseD(bootDate);
      if (Number.isFinite(ts)) state.selected = clamp(ts);
    }
    if (ZOOMS.includes(bootZoom)) {
      state.range = rangeFor(bootZoom, state.selected);
    } else if (bootDate) {
      state.range = rangeFor('month', state.selected);
    }

    el.jumpDate.min = ds.meta.min_date;
    el.jumpDate.max = fmtD(state.nowTs);
    el.jumpDate.value = fmtD(state.selected);

    wire();
    let collapsed = false;
    try { collapsed = localStorage.getItem('life.timelineCollapsed') === '1'; } catch (_) { /* noop */ }
    applyCollapsed(collapsed, false);
    try {
      initMap();
    } catch (e) {
      console.warn('map init failed', e);
    }
    state.scrollMobile = true;
    rebuild(true);
    renderDay();
    renderHUD();
    applyBootParams();
    const bootView = state.bootParams.get('view');
    if (bootView === 'year' || bootView === 'month') setPanelMode(bootView);
    if (el.langSelect) el.langSelect.value = LANG;
    if (LANG === 'ru' && el.langLabel) el.langLabel.textContent = 'Язык';
    if (el.themeSelect && window.LifeTheme) el.themeSelect.value = window.LifeTheme.theme();
    if (el.sizeSelect && window.LifeTheme) el.sizeSelect.value = window.LifeTheme.size();
    if (el.bottomSelect) el.bottomSelect.value = state.collapsed ? '0' : '1';
    if (el.cacheSelect) {
      try { el.cacheSelect.value = localStorage.getItem('life.cache') === '0' ? '0' : '1'; } catch (_) { /* noop */ }
    }
    localizeUI();
    layoutLegend();
    if (LANG === 'en' && window.MutationObserver) {
      let t = 0;
      new MutationObserver(() => {
        clearTimeout(t);
        t = setTimeout(localizeUI, 25);
      }).observe(document.body, { childList: true, subtree: true });
    }
  }

  function fail(msg) {
    el.dayDate.textContent = 'Ошибка';
    el.daySub.textContent = msg;
    el.dayBadge.innerHTML = '';
    el.stats.innerHTML = '';
    el.photos.innerHTML = `<div class="empty">${esc(msg)}</div>`;
    el.txList.innerHTML = '';
  }

  // ---------- ranges ----------

  function rangeFor(zoom, anchor) {
    const p = dateParts(anchor);
    if (zoom === 'life') {
      return { from: state.minTs, to: state.maxTs + DAY, zoom };
    }
    if (zoom === 'year10') {
      return { from: Date.UTC(p.y - 9, 0, 1), to: Date.UTC(p.y + 1, 0, 1), zoom };
    }
    if (zoom === 'year3') {
      return { from: Date.UTC(p.y - 2, 0, 1), to: Date.UTC(p.y + 1, 0, 1), zoom };
    }
    if (zoom === 'year') {
      return { from: Date.UTC(p.y, 0, 1), to: Date.UTC(p.y + 1, 0, 1), zoom };
    }
    if (zoom === 'quarter') {
      const q = Math.floor(p.m / 3) * 3;
      return { from: Date.UTC(p.y, q, 1), to: Date.UTC(p.y, q + 3, 1), zoom };
    }
    if (zoom === 'month') {
      return { from: Date.UTC(p.y, p.m, 1), to: Date.UTC(p.y, p.m + 1, 1), zoom };
    }
    if (zoom === 'week') {
      const dow = (p.wd + 6) % 7;
      const from = Date.UTC(p.y, p.m, p.d - dow);
      return { from, to: from + 7 * DAY, zoom };
    }
    // day
    const from = Date.UTC(p.y, p.m, p.d);
    return { from, to: from + DAY, zoom };
  }

  function setRange(from, to, zoom) {
    state.range = { from, to, zoom };
    state.scrollMobile = true;
    rebuild(true);
    if (state.selected < from || state.selected >= to) {
      state.selected = pickDateInRange(from, to);
      renderDay();
      if (state.panelMode !== 'day') renderPeriodOverview();
      renderHUD();
    }
    updateChrome();
    syncURL();
  }

  function setZoom(zoom, anchor = state.selected) {
    const r = rangeFor(zoom, anchor);
    state.range = r;
    state.scrollMobile = true;
    rebuild(true);
    if (state.selected < r.from || state.selected >= r.to) {
      state.selected = pickDateInRange(r.from, r.to);
      renderDay();
      if (state.panelMode !== 'day') renderPeriodOverview();
      renderHUD();
    }
    if (state.panelMode !== 'day') setPanelMode('day');
    updateChrome();
    syncURL();
  }

  function adjacentRange(range, dir) {
    if (!range || range.zoom === 'life') return null;
    const { from, zoom } = range;
    if (zoom === 'year10' || zoom === 'year3') {
      const years = zoom === 'year10' ? 10 : 3;
      const from2 = Date.UTC(dateParts(from).y + dir * years, 0, 1);
      const r = { from: from2, to: Date.UTC(dateParts(from2).y + years, 0, 1), zoom };
      if (r.to <= state.minTs || r.from > state.maxTs + DAY) return null;
      return r;
    }
    let next;
    if (zoom === 'year') next = addYears(from, dir);
    else if (zoom === 'quarter') next = addMonths(from, dir * 3);
    else if (zoom === 'month') next = addMonths(from, dir);
    else if (zoom === 'week') next = from + dir * 7 * DAY;
    else next = from + dir * DAY;
    const r = rangeFor(zoom, next);
    if (r.to <= state.minTs || r.from > state.maxTs + DAY) return null;
    return r;
  }

  function shiftRange(dir) {
    if (state.range.zoom === 'life') return;
    const r = adjacentRange(state.range, dir);
    if (!r) return;
    setRange(r.from, r.to, r.zoom);
    setSelected(pickDateInRange(r.from, r.to), { focus: true });
  }

  function pickDateInRange(from, to) {
    let best = null;
    let score = -1;
    for (const d of state.days) {
      const t = parseD(d.date);
      if (t < from || t >= to) continue;
      const s = (d.photo_count || 0) * 2 + (d.tx_count || 0) + (d.photos ? d.photos.length : 0);
      if (s > score) {
        score = s;
        best = d;
      }
    }
    if (best) return parseD(best.date);
    return Math.floor((from + to) / 2 / DAY) * DAY;
  }

  function pickDateInBucket(b) {
    return pickDateInRange(b.from, b.to);
  }

  // ---------- buckets ----------

  function buildBuckets(range = state.range) {
    const { from, to, zoom } = range;
    const out = [];
    if (zoom === 'life') {
      const y0 = dateParts(from).y;
      const y1 = dateParts(to - 1).y;
      for (let y = y0; y <= y1; y++) {
        out.push({ from: Date.UTC(y, 0, 1), to: Date.UTC(y + 1, 0, 1), label: String(y) });
      }
    } else if (zoom === 'year10') {
      const y0 = dateParts(from).y;
      const y1 = dateParts(to - 1).y;
      for (let y = y0; y <= y1; y++) {
        out.push({ from: Date.UTC(y, 0, 1), to: Date.UTC(y + 1, 0, 1), label: String(y) });
      }
    } else if (zoom === 'year3') {
      let cur = from;
      while (cur < to) {
        const p = dateParts(cur);
        const q = Math.floor(p.m / 3);
        const qend = Date.UTC(p.y, q * 3 + 3, 1);
        out.push({ from: cur, to: Math.min(qend, to), label: `Q${q + 1} ${String(p.y).slice(2)}` });
        cur = qend;
      }
    } else if (zoom === 'year') {
      const y = dateParts(from).y;
      for (let m = 0; m < 12; m++) {
        out.push({ from: Date.UTC(y, m, 1), to: Date.UTC(y, m + 1, 1), label: SHORT_MONTHS[m] });
      }
    } else if (zoom === 'quarter') {
      let cur = from;
      while (cur < to) {
        const end = Math.min(cur + 7 * DAY, to);
        out.push({ from: cur, to: end, label: fmtDayMonth(cur) });
        cur = end;
      }
    } else if (zoom === 'month') {
      let cur = from;
      while (cur < to) {
        out.push({ from: cur, to: Math.min(cur + DAY, to), label: String(dateParts(cur).d) });
        cur += DAY;
      }
    } else if (zoom === 'week') {
      let cur = from;
      while (cur < to) {
        const p = dateParts(cur);
        out.push({
          from: cur,
          to: Math.min(cur + DAY, to),
          label: `${WEEKDAYS_SHORT[p.wd]} ${p.d}`,
        });
        cur += DAY;
      }
    } else {
      for (let h = 0; h < 24; h++) {
        out.push({
          from: from + h * HOUR,
          to: from + (h + 1) * HOUR,
          label: String(h).padStart(2, '0'),
        });
      }
    }
    return out;
  }

  function aggregate(b) {
    let photos = 0;
    let spend = 0;
    let messages = 0;
    let telegram = 0;
    let notes = 0;
    let posts = 0;
    let videos = 0;
    let books = 0;
    let music = 0;
    let km = 0;
    let workoutCount = 0;
    let tx = 0;
    let picks = 0;
    let dayCount = 0;
    let trip = null;
    let rep = b.from;
    let best = -1;
    const cities = new Set();
    for (const d of state.days) {
      const t = parseD(d.date);
      if (t < b.from || t >= b.to) continue;
      dayCount++;
      photos += d.photo_count || 0;
      spend += d.spend || 0;
      messages += d.messages || 0;
      telegram += d.telegram || 0;
      notes += d.notes || 0;
      posts += d.posts || 0;
      videos += d.videos || 0;
      books += d.books || 0;
      music += (state.musicByDay.get(d.date) || []).length;
      km += d.distance_km || 0;
      workoutCount += d.workout_count || 0;
      tx += d.tx_count || 0;
      picks += d.photos ? d.photos.length : 0;
      if (d.trip_id) trip = d.trip_title || 'поездка';
      if (d.city) cities.add(d.city);
      const score = (d.photo_count || 0) * 2 + (d.tx_count || 0) + (d.photos ? d.photos.length : 0);
      if (score > best) {
        best = score;
        rep = t;
      }
    }
    return {
      photos, spend, messages: messages + telegram, telegram, notes,
      blogs: posts + videos, posts, videos, books, music, km, workoutCount, tx, picks, dayCount, trip,
      cities: [...cities], rep,
    };
  }

  function buildMusicIndex() {
    state.musicByDay = new Map();
    for (const ev of (state.ds && state.ds.music) || []) {
      const day = ev && (ev.day || ev.date);
      if (!day) continue;
      if (!state.musicByDay.has(day)) state.musicByDay.set(day, []);
      state.musicByDay.get(day).push(ev);
    }
    state.musicLibrary = (state.ds && state.ds.music_library) || [];
    const musicEvents = ((state.ds && state.ds.music) || []).slice().sort((a, b) =>
      String(a.day || a.date || '').localeCompare(String(b.day || b.date || '')));
    const dayPlaylist = [];
    for (const ev of musicEvents) {
      const day = ev.day || ev.date || '';
      for (const track of ev.tracks || []) {
        if (!track) continue;
        track._day = day;
        dayPlaylist.push(track);
      }
    }
    state.music.dayPlaylist = dayPlaylist;
    state.music.cache = new Map();
  }

  function rebuild(fitMap) {
    state.buckets = buildBuckets();
    state.stats = state.buckets.map(aggregate);
    state.mobileRows = mobileRowsFor(state.range);
    state.periodSpend = state.stats.reduce((a, s) => a + (s.spend || 0), 0);
    drawTimeline();
    renderMobile();
    updateChrome();
    updateMap(!!fitMap, false);
  }

  // ---------- timeline canvas ----------

  function shareSegments(weights, minShare = 0.04) {
    const n = weights.length;
    if (!n) return [];
    const min = Math.min(minShare, 0.9 / n);
    const total = weights.reduce((a, b) => a + b, 0) || 1;
    const rest = 1 - min * n;
    return weights.map((w) => min + (w / total) * rest);
  }

  function drawTimeline() {
    const canvas = el.bars;
    const wrap = el.canvasWrap;
    const rect = wrap.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(rect.width * dpr);
    canvas.height = Math.floor(rect.height * dpr);
    canvas.style.width = rect.width + 'px';
    canvas.style.height = rect.height + 'px';
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, rect.width, rect.height);

    const pad = { l: 9, r: 9, t: 24, b: 24 };
    const W = rect.width;
    const H = rect.height;
    const iw = W - pad.l - pad.r;
    const ih = H - pad.t - pad.b;
    const { from, to } = state.range;
    const span = Math.max(1, to - from);
    const xFor = (ts) => pad.l + ((ts - from) / span) * iw;
    const n = state.buckets.length;
    if (!n) return;
    const bw = iw / n;
    state.geom = { pad, iw, ih, bw, W, H };

    const themeCss = getComputedStyle(document.documentElement);
    const themeColor = (name, fallback) => (themeCss.getPropertyValue(name).trim() || fallback);
    const uiScale = parseFloat(themeCss.getPropertyValue('--ui-scale')) || 1;
    const gridColor = themeColor('--grid', 'rgba(255,255,255,0.045)');
    const gridStrong = themeColor('--grid-strong', 'rgba(255,255,255,0.1)');
    const hoverBg = themeColor('--hover-bg', 'rgba(255,255,255,0.035)');
    const axisColor = themeColor('--axis', '#66718a');
    const axisStrong = themeColor('--axis-strong', 'rgba(255,255,255,0.55)');
    const nowColor = themeColor('--now', '#8bb9ff');
    const emptyColor = themeColor('--empty', 'rgba(255,255,255,0.35)');

    // period bands
    for (const p of state.ds.periods || []) {
      const a = parseD(p.from);
      const b = parseD(p.to);
      const x0 = Math.max(pad.l, xFor(Math.max(a, from)));
      const x1 = Math.min(pad.l + iw, xFor(Math.min(b, to)));
      if (x1 <= x0) continue;
      ctx.globalAlpha = 0.1;
      ctx.fillStyle = p.color || '#6ea8fe';
      ctx.fillRect(x0, pad.t - 18, x1 - x0, ih + 18);
      ctx.globalAlpha = 1;
      if (x1 - x0 > 46) {
        ctx.fillStyle = p.color || '#6ea8fe';
        ctx.font = `600 ${10 * uiScale}px ` + getComputedStyle(document.body).fontFamily;
        ctx.textAlign = 'left';
        ctx.fillText(p.id === 'university' ? (LANG === 'en' ? 'University' : 'Универ') : tr(p.title), x0 + 4, 12);
      }
    }

    // vertical grid
    ctx.strokeStyle = gridColor;
    ctx.lineWidth = 1;
    for (let i = 0; i <= n; i++) {
      const x = Math.round(pad.l + i * bw) + 0.5;
      ctx.beginPath();
      ctx.moveTo(x, pad.t);
      ctx.lineTo(x, pad.t + ih);
      ctx.stroke();
    }

    // baseline
    ctx.strokeStyle = gridStrong;
    ctx.beginPath();
    ctx.moveTo(pad.l, pad.t + ih + 0.5);
    ctx.lineTo(pad.l + iw, pad.t + ih + 0.5);
    ctx.stroke();

    const maxP = Math.max(1, ...state.stats.map((s) => s.photos));
    const maxS = Math.max(1, ...state.stats.map((s) => s.spend));
    const maxM = Math.max(1, ...state.stats.map((s) => s.messages));
    const maxN = Math.max(1, ...state.stats.map((s) => s.notes));
    const maxBl = Math.max(1, ...state.stats.map((s) => s.blogs));
    const maxB = Math.max(1, ...state.stats.map((s) => s.books));
    const maxMu = Math.max(1, ...state.stats.map((s) => s.music));
    const maxKm = Math.max(1, ...state.stats.map((s) => s.km));
    const metrics = [
      { key: 'photos', color: themeColor('--photo', '#8bb8f8'), max: maxP, log: true },
      { key: 'spend', color: themeColor('--spend', '#f29e6b'), max: maxS, log: true },
      { key: 'messages', color: themeColor('--msg', '#7dd3c7'), max: maxM, log: false },
      { key: 'notes', color: themeColor('--notes', '#c4b5fd'), max: maxN, log: false },
      { key: 'blogs', color: themeColor('--blogs', '#f0a6c8'), max: maxBl, log: false },
      { key: 'books', color: themeColor('--book', '#f5d76e'), max: maxB, log: false },
      { key: 'music', color: themeColor('--music', '#cfd6e2'), max: maxMu, log: false },
      { key: 'km', color: themeColor('--km', '#f48f8f'), max: maxKm, log: true },
    ];

    const groupW = Math.max(3, Math.min(bw * 0.62, 24));

    for (let i = 0; i < n; i++) {
      const s = state.stats[i];
      const bx = pad.l + i * bw;
      if (state.hover === i) {
        ctx.fillStyle = hoverBg;
        ctx.fillRect(bx, pad.t - 18, bw, ih + 18);
      }
      const gx = bx + (bw - groupW) / 2;
      const present = metrics.filter((m) => (s[m.key] || 0) > 0);
      if (present.length) {
        const weights = present.map((m) => Math.log1p(s[m.key] || 0));
        const shares = shareSegments(weights);
        let y = pad.t + ih;
        present.forEach((m, k) => {
          const h = shares[k] * ih;
          y -= h;
          ctx.fillStyle = m.color;
          ctx.globalAlpha = 0.92;
          ctx.fillRect(gx, y, groupW, h);
          ctx.globalAlpha = 1;
        });
      }
      if (s.music) {
        ctx.fillStyle = themeColor('--music', '#cfd6e2');
        ctx.beginPath();
        ctx.arc(bx + bw / 2, pad.t + 5, 2.4, 0, Math.PI * 2);
        ctx.fill();
      }
      if (s.trip) {
        ctx.fillStyle = '#c4a7f5';
        ctx.fillRect(bx + 2, pad.t + ih + 4, Math.max(2, bw - 4), 3);
      }
    }

    // selected line
    if (state.selected >= from && state.selected < to) {
      const x = Math.round(xFor(state.selected + DAY / 2)) + 0.5;
      ctx.strokeStyle = axisStrong;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, pad.t - 8);
      ctx.lineTo(x, pad.t + ih);
      ctx.stroke();
      ctx.fillStyle = axisStrong;
      ctx.beginPath();
      ctx.moveTo(x - 4, pad.t - 12);
      ctx.lineTo(x + 4, pad.t - 12);
      ctx.lineTo(x, pad.t - 6);
      ctx.closePath();
      ctx.fill();
    }

    // "now" line: life is still going
    if (state.nowTs && state.nowTs >= from && state.nowTs <= to) {
      const xn = Math.min(pad.l + iw - 0.5, xFor(state.nowTs + DAY / 2));
      ctx.save();
      ctx.strokeStyle = nowColor;
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 5]);
      ctx.beginPath();
      ctx.moveTo(xn, pad.t - 8);
      ctx.lineTo(xn, pad.t + ih);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = nowColor;
      ctx.font = `600 ${9 * uiScale}px ` + getComputedStyle(document.body).fontFamily;
      ctx.textAlign = 'right';
      ctx.fillText(LANG === 'en' ? 'now' : 'сейчас', xn - 4, 12);
      ctx.restore();
    }

    // axis labels
    ctx.fillStyle = axisColor;
    ctx.font = `${10 * uiScale}px ` + getComputedStyle(document.body).fontFamily;
    ctx.textAlign = 'center';
    const step = Math.max(1, Math.ceil(30 / bw));
    for (let i = 0; i < n; i++) {
      if (i % step !== 0) continue;
      const label = state.buckets[i].label;
      ctx.fillText(label, pad.l + i * bw + bw / 2, H - 6);
    }

    const total = state.stats.reduce((a, s) => a + s.photos + s.spend + s.messages + s.notes + s.blogs + s.books + s.music + s.km, 0);
    if (total === 0) {
      ctx.fillStyle = emptyColor;
      ctx.font = `${12 * uiScale}px ` + getComputedStyle(document.body).fontFamily;
      ctx.textAlign = 'center';
      ctx.fillText(LANG === 'en' ? 'No data for this period' : 'Нет данных за этот период', pad.l + iw / 2, pad.t + ih / 2);
    }
  }

  function bucketTitle(b) {
    const { from, to, zoom } = state.range;
    if (zoom === 'life') return b.label;
    if (zoom === 'year10') return b.label;
    if (zoom === 'year3') return `${b.label} · ${dateParts(from).y}`;
    if (zoom === 'year') return `${b.label} ${dateParts(from).y}`;
    if (zoom === 'quarter') return `${b.label} — ${fmtDayMonth(to - DAY)}`;
    if (zoom === 'month') return `${b.label} ${MONTHS[dateParts(from).m]}`;
    if (zoom === 'week') return `${b.label} · ${fmtDayMonth(from)}`;
    return `${b.label}:00 · ${fmtRu(from)}`;
  }

  function onCanvasMove(e) {
    const g = state.geom;
    if (!g) return;
    const rect = el.bars.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const i = Math.floor((x - g.pad.l) / g.bw);
    if (i < 0 || i >= state.buckets.length) {
      onCanvasLeave();
      return;
    }
    if (state.hover !== i) {
      state.hover = i;
      drawTimeline();
    }
    const s = state.stats[i];
    const wrapRect = el.canvasWrap.getBoundingClientRect();
    const tipBits = [];
    if (s.photos) tipBits.push(`фото ${s.photos}`);
    if (s.spend) tipBits.push(`траты ${money(s.spend)}`);
    if (s.messages) tipBits.push(`сообщений ${s.messages}`);
    if (s.notes) tipBits.push(`заметок ${s.notes}`);
    if (s.blogs) tipBits.push(`блогов ${s.blogs}`);
    if (s.books) tipBits.push(`книг ${s.books}`);
    if (s.music) tipBits.push(`♪ ${s.music}`);
    if (s.km) tipBits.push(`${Number(s.km).toFixed(1)} км`);
    if (!tipBits.length && !s.trip) tipBits.push('нет данных');
    el.tooltip.innerHTML =
      `<b>${esc(bucketTitle(state.buckets[i]))}</b><br>` +
      tipBits.join(' · ') +
      (s.trip ? ` · <span style="color:#a9c8ff">${esc(s.trip)}</span>` : '');
    el.tooltip.hidden = false;
    const tw = el.tooltip.offsetWidth;
    let left = e.clientX - wrapRect.left;
    left = Math.max(tw / 2 + 4, Math.min(wrapRect.width - tw / 2 - 4, left));
    el.tooltip.style.left = left + 'px';
    el.tooltip.style.top = Math.max(24, e.clientY - wrapRect.top - 8) + 'px';
    renderHUD(s.rep || state.selected);
  }

  function onCanvasLeave() {
    if (state.hover !== -1) {
      state.hover = -1;
      drawTimeline();
    }
    el.tooltip.hidden = true;
    renderHUD();
  }

  function onCanvasClick(e) {
    const g = state.geom;
    if (!g) return;
    const rect = el.bars.getBoundingClientRect();
    const i = Math.floor((e.clientX - rect.left - g.pad.l) / g.bw);
    if (i >= 0 && i < state.buckets.length) selectBucket(i);
  }

  function selectBucket(i) {
    const b = state.buckets[i];
    if (!b) return;
    const d = pickDateInBucket(b);
    const zoom = state.range.zoom;
    if (zoom === 'life' || zoom === 'year10' || zoom === 'year3') {
      setSelected(d, { focus: false, open: true });
      setPanelMode('year');
    } else if (zoom === 'year' || zoom === 'quarter') {
      setSelected(d, { focus: false, open: true });
      setPanelMode('month');
    } else {
      setSelected(d, { focus: true, open: true });
    }
  }

  // ---------- mobile list ----------

  function mobileRowsFor(range) {
    return buildBuckets(range).map((b) => ({ b, s: aggregate(b), range }));
  }

  function renderMobile() {
    if (!state.mobileRows.length) {
      el.mobileTimeline.innerHTML = '';
      return;
    }
    const rows = [];
    if (state.range.zoom !== 'life' && adjacentRange(state.mobileRows[0].range, -1)) {
      rows.push('<div class="mt-more">раньше ↑</div>');
    }
    let lastPeriod = '';
    let lastYear = null;
    let lastMonth = null;
    const byMonth = state.range.zoom === 'year';
    state.mobileRows.forEach((row, i) => {
      const b = row.b;
      const s = row.s;
      const active = state.selected >= b.from && state.selected < b.to &&
        state.range.from === row.range.from && state.range.to === row.range.to;
      const p = periodFor(b.from);
      if (p && p.id !== lastPeriod) {
        lastPeriod = p.id;
        rows.push(`<div class="mt-period-head"><i style="background:${esc(p.color)}"></i>${esc(p.title)}</div>`);
      }
      if (byMonth) {
        const year = dateParts(b.from).y;
        if (year !== lastYear) {
          rows.push(`<div class="mt-year-head">${year}</div>`);
          lastYear = year;
        }
      }
      const label = state.range.zoom === 'month' || state.range.zoom === 'week'
        ? `${dateParts(b.from).d} ${SHORT_MONTHS[dateParts(b.from).m]}`
        : b.label;
      const vals = [
        ['photos', Math.log1p(s.photos)],
        ['spend', Math.log1p(s.spend)],
        ['msg', Math.log1p(s.messages)],
        ['notes', Math.log1p(s.notes)],
        ['blogs', Math.log1p(s.blogs)],
        ['books', Math.log1p(s.books)],
        ['music', Math.log1p(s.music)],
        ['km', Math.log1p(s.km)],
      ].filter((x) => x[1] > 0);
      const shares = shareSegments(vals.map((x) => x[1]));
      const segs = vals.map((x, i) =>
        `<i class="mt-${x[0]}" style="width:${(shares[i] * 100).toFixed(2)}%"></i>`).join('');
      const tip = `фото ${s.photos} · сообщения ${s.messages}` +
        ` · заметки ${s.notes} · блоги ${s.blogs} · книги ${s.books} · ♪ ${s.music} · ${Number(s.km).toFixed(1)} км`;
      const bp = dateParts(b.from);
      let boundary = '';
      if (i > 0) {
        if (bp.m === 0) boundary = ' mt-yline';
        else if (bp.m % 3 === 0 && (state.range.zoom === 'year' || state.range.zoom === 'quarter')) boundary = ' mt-qline';
        else if (bp.m !== lastMonth && (state.range.zoom === 'quarter' || state.range.zoom === 'month')) boundary = ' mt-mline';
      }
      lastMonth = bp.m;
      rows.push(`<div class="mt-row${active ? ' selected' : ''}${s.trip ? ' trip' : ''}${boundary}" data-i="${i}">
        <div class="mt-label">${esc(label)}${s.music ? ' <span class="mt-note">♪</span>' : ''}</div>
        <div class="mt-burger" title="${esc(tip)}">${segs}</div>
        <div class="mt-count">${s.photos ? `<b>${s.photos}</b> ${LANG === 'en' ? 'ph' : 'ф'}` : ''}${s.photos && s.spend ? '<br>' : ''}${s.spend ? moneyShort(s.spend) : ''}</div>
      </div>`);
    });
    if (state.range.zoom !== 'life' && adjacentRange(state.mobileRows[state.mobileRows.length - 1].range, 1)) {
      rows.push('<div class="mt-more">дальше ↓</div>');
    }
    el.mobileTimeline.innerHTML = rows.join('');
    if (state.scrollMobile) {
      const active = el.mobileTimeline.querySelector('.mt-row.selected');
      if (active) active.scrollIntoView({ block: 'nearest' });
      state.scrollMobile = false;
      state.mobileScrollTop = el.mobileTimeline.scrollTop;
    }
  }

  function appendNextMobile() {
    if (!state.mobileRows.length || state.range.zoom === 'life') return false;
    const last = state.mobileRows[state.mobileRows.length - 1];
    const next = adjacentRange(last.range, 1);
    if (!next) return false;
    const extra = mobileRowsFor(next);
    if (!extra.length) return false;
    const top = el.mobileTimeline.scrollTop;
    state.mobileRows = state.mobileRows.concat(extra);
    renderMobile();
    el.mobileTimeline.scrollTop = top;
    state.mobileScrollTop = el.mobileTimeline.scrollTop;
    return true;
  }

  function appendPrevMobile() {
    if (!state.mobileRows.length || state.range.zoom === 'life') return false;
    const first = state.mobileRows[0];
    const prev = adjacentRange(first.range, -1);
    if (!prev) return false;
    const extra = mobileRowsFor(prev);
    if (!extra.length) return false;
    const box = el.mobileTimeline;
    const top = box.scrollTop;
    const height = box.scrollHeight;
    state.mobileRows = extra.concat(state.mobileRows);
    renderMobile();
    box.scrollTop = top + (box.scrollHeight - height);
    state.mobileScrollTop = box.scrollTop;
    return true;
  }

  function maybeAppendMobile() {
    const box = el.mobileTimeline;
    if (!box || !box.clientHeight) return;
    const before = box.scrollTop;
    const last = state.mobileScrollTop || 0;
    const dir = before < last ? -1 : 1;
    state.mobileScrollTop = before;
    if (dir < 0 && before <= 80) {
      if (appendPrevMobile()) return;
    }
    if (before + box.clientHeight >= box.scrollHeight - 140) {
      if (appendNextMobile()) setTimeout(maybeAppendMobile, 80);
    }
  }

  function topVisibleYear() {
    const box = el.mobileTimeline;
    if (!box || !box.clientHeight || state.range.zoom !== 'year') return null;
    const heads = [...box.querySelectorAll('.mt-year-head')];
    if (!heads.length) return null;
    const top = box.getBoundingClientRect().top;
    let year = parseInt(heads[0].textContent, 10) || null;
    for (const h of heads) {
      if (h.getBoundingClientRect().top - top > 1) break;
      year = parseInt(h.textContent, 10) || year;
    }
    return year;
  }

  // Keep the range label, period summary and arrows on the year that is
  // currently under the sticky year header while the list is scrolled.
  function syncMobileYear() {
    if (state.range.zoom !== 'year' || document.body.classList.contains('story-mode')) return;
    const year = topVisibleYear();
    if (!year) return;
    if (year === dateParts(state.range.from).y) return;
    state.range = { from: Date.UTC(year, 0, 1), to: Date.UTC(year + 1, 0, 1), zoom: 'year' };
    state.buckets = buildBuckets();
    state.stats = state.buckets.map(aggregate);
    state.periodSpend = state.stats.reduce((a, s) => a + (s.spend || 0), 0);
    updateChrome();
    updateMap(false, false);
    renderHUD();
  }

  // ---------- selection / HUD / day ----------

  function setSelected(ts, opts = {}) {
    ts = clamp(ts);
    const { from, to } = state.range;
    if (ts < from || ts >= to) {
      const span = to - from;
      let nf = from;
      while (ts < nf) nf -= span;
      while (ts >= nf + span) nf += span;
      state.range.from = nf;
      state.range.to = nf + span;
      rebuild(false);
    }
    state.selected = ts;
    el.jumpDate.value = fmtD(ts);
    drawTimeline();
    if (opts.focus || opts.open) state.scrollMobile = true;
    renderMobile();
    renderDay();
    if (state.panelMode !== 'day') renderPeriodOverview();
    renderHUD();
    updateChrome();
    updateMap(false, !!opts.focus);
    if (opts.open) {
      el.dayPanel.classList.add('open');
      if (el.app && el.app.classList.contains('panel-closed')) {
        el.app.classList.remove('panel-closed');
        setTimeout(() => { if (state.map) state.map.resize(); }, 40);
      }
    }
    syncURL();
  }

  function stepDay(dir) {
    const ts = clamp(state.selected + dir * DAY);
    setSelected(ts, { focus: true });
    state.scrollMobile = true;
    renderMobile();
  }

  function deviceFor(ts) {
    let best = null;
    for (const d of state.ds.devices || []) {
      const a = parseD(d.from);
      const b = parseD(d.to);
      if (ts >= a && ts <= b && (!best || a >= parseD(best.from))) best = d;
    }
    return best;
  }

  function periodsFor(ts) {
    const out = [];
    for (const p of state.ds.periods || []) {
      if (ts >= parseD(p.from) && ts < parseD(p.to)) out.push(p);
    }
    return out;
  }

  function periodFor(ts) {
    const ps = periodsFor(ts);
    return ps.length ? ps[ps.length - 1] : null;
  }

  function dayFor(ts) {
    return state.byDate.get(fmtD(ts)) || null;
  }

  function doingFor(day) {
    if (!day) return '';
    if (day.trip_id) return 'в поездке' + (day.trip_title ? ' · ' + day.trip_title : '');
    const k = day.place_kind;
    if (k === 'home') return 'дома';
    if (k === 'rent') return 'в аренде';
    if (k === 'dacha') return 'на даче';
    if (k === 'school') return 'в школе';
    if (k === 'university') return 'в университете';
    if (k === 'city') return 'в городе';
    return '';
  }

  function renderHUD(ts = state.selected) {
    const day = dayFor(ts);
    const dev = deviceFor(ts) || (day && day.device ? { model: day.device } : null);
    const form = (dev && dev.form) || 'brick';
    const legacy = ['brick', 'pda', 'slim', 'slider', 'touch'].includes(form);
    el.phone.className = 'phone ' + form + (legacy ? ' legacy' : '') + (state.music.current ? ' music-active' : '');
    renderDayPhoneModel = dev ? dev.model : '—';
    el.phoneModel.textContent = state.music.current ? (state.music.playing ? '♪' : 'Ⅱ') : renderDayPhoneModel;
    el.phone.title = state.music.current
      ? (state.music.playing ? 'Музыка: пауза' : 'Музыка: играть')
      : (dev ? 'Телефон: ' + dev.model : 'Музыка');
    el.hudDate.textContent = fmtRu(ts);
    const total = day && day.balance != null ? day.balance : 0;
    el.moneyTotal.textContent = moneyHidden.total ? '•••' : moneyGTA(total);
    el.moneySpent.textContent = moneyHidden.spent ? '•••' : moneyGTA(state.periodSpend || 0);
    el.moneyTotal.classList.toggle('hidden-money', moneyHidden.total);
    el.moneySpent.classList.toggle('hidden-money', moneyHidden.spent);
    el.moneyTotal.title = (moneyHidden.total ? 'Показать' : 'Скрыть') + ' всего';
    el.moneySpent.title = (moneyHidden.spent ? 'Показать' : 'Скрыть') + ' за день/период';
    if (!day) {
      el.hudPlace.textContent = '';
      el.hudDoing.textContent = '';
      return;
    }
    const parts = [];
    if (day.place) parts.push((day.place_method === 'neighbour' ? '≈ ' : '') + day.place);
    if (day.city && day.city !== day.place) parts.push(day.city);
    if (day.country) parts.push(day.country);
    el.hudPlace.textContent = parts.join(' · ');
    el.hudDoing.textContent = doingFor(day);
  }

  let placeSelected = null;

  function placeShort(p) {
    const m = {
      home_engelsa: 'Дом 121',
      dacha_polosy: 'Дача Полосы',
      school_623: 'Школа 623',
      itmo: 'ИТМО',
      rent_primorsky: 'Приморский',
      sitges: 'Сиджес',
      spb_city: 'Питер',
      bugry: 'Бугры',
    };
    return m[p.id] || p.name;
  }

  function renderPlaceChips() {
    if (!el.placeChips) return;
    el.placeChips.innerHTML = (state.ds.places || []).map((p) =>
      `<button type="button" data-id="${esc(p.id)}" class="${placeSelected === p.id ? 'selected' : ''}">${esc(placeShort(p))}</button>`
    ).join('');
  }

  function renderQuickPlaces() {
    if (!el.quickPlaces) return;
    const day = dayFor(state.selected);
    const all = state.ds.places || [];
    const primary = all.filter((p) => p.id === 'home_engelsa' || p.id === 'dacha_polosy');
    const base = primary.length === 2 ? primary : all.slice(0, 2);
    const shown = state.quickPlacesExpanded ? all : base;
    let html = shown.map((p) =>
      `<button type="button" data-id="${esc(p.id)}" class="${day && day.place_id === p.id ? 'selected' : ''}">${esc(placeShort(p))}</button>`
    ).join('');
    if (all.length > base.length || state.quickPlacesExpanded) {
      html += `<button type="button" class="quick-more" data-more="1" title="${state.quickPlacesExpanded ? 'Hide places' : 'More places'}">${state.quickPlacesExpanded ? '×' : '…'}</button>`;
    }
    el.quickPlaces.innerHTML = html;
  }

  async function applyPlaceRange(from, to, placeId, onlyEmpty) {
    const place = (state.ds.places || []).find((p) => p.id === placeId);
    if (!place) return;
    try {
      const res = await fetch('/api/places/apply', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ from, to, place_id: placeId, only_empty: onlyEmpty }),
      });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      for (const d of state.days) {
        if (d.date < from || d.date > to) continue;
        if (onlyEmpty && d.place) continue;
        d.place = place.name;
        d.place_kind = place.kind;
        d.place_id = place.id;
        d.city = place.city;
        d.country = place.country;
        d.country_key = place.country === 'Испания' ? 'ES' : 'RU';
        d.lat = place.lat;
        d.lon = place.lon;
        d.place_method = 'manual';
        d.place_confidence = 1;
        d.prov = d.prov || [];
        if (!d.prov.includes('manual')) d.prov.push('manual');
      }
      rebuild(false);
      renderDay();
      invalidatePeriodOverview();
      if (window.LifeCache) window.LifeCache.clear();
      renderHUD();
    } catch (err) {
      alert('Не удалось применить место: ' + err.message);
    }
  }

  function openPlaceModal() {
    placeSelected = null;
    el.placeFrom.value = fmtD(state.selected);
    el.placeTo.value = fmtD(state.selected);
    el.placeOnlyEmpty.checked = true;
    renderPlaceChips();
    el.placeModal.hidden = false;
  }

  function closePlaceModal() {
    el.placeModal.hidden = true;
  }

  // ---------- music ----------

  const SILENT_WAV = 'data:audio/wav;base64,UklGRqQCAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YYACAACAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICA=';

  function musicNorm(s) {
    return String(s || '').toLowerCase().replace(/ё/g, 'е').replace(/[^a-zа-я0-9]+/g, ' ').trim();
  }

  function musicKindLabel(kind) {
    const ru = { album: 'релиз альбома', playlist: 'плейлист', release: 'релиз', mention: 'упоминание', post: 'пост' };
    const en = { album: 'album release', playlist: 'playlist', release: 'release', mention: 'mention', post: 'post' };
    return (LANG === 'en' ? en : ru)[kind] || kind || '';
  }

  function musicTracksLabel(n) {
    if (LANG === 'en') return `${n} track${n === 1 ? '' : 's'}`;
    return `${n} ${plural(n, 'трек', 'трека', 'треков')}`;
  }

  function musicAlbumsLabel(n) {
    if (LANG === 'en') return `${n} album${n === 1 ? '' : 's'}`;
    return `${n} ${plural(n, 'альбом', 'альбома', 'альбомов')}`;
  }

  function fmtDuration(sec) {
    const s = Math.max(0, Math.round(Number(sec) || 0));
    const m = Math.floor(s / 60);
    return `${m}:${String(s % 60).padStart(2, '0')}`;
  }

  function musicTrackHTML(t, evIndex, trIndex) {
    const playable = !!t.id;
    return `<button type="button" class="music-track${playable ? '' : ' unresolved'}" data-me="${evIndex}" data-mt="${trIndex}" title="${esc(t.artist || '')} — ${esc(t.title || '')}">` +
      `<span class="music-track-play">${playable ? '▶' : '…'}</span>` +
      `<span class="music-track-name"><b>${esc(t.title || 'Трек')}</b><small>${esc(t.artist || '')}${t.album ? ' · ' + esc(t.album) : ''}</small></span>` +
      `<span class="music-track-dur">${t.duration ? fmtDuration(t.duration) : ''}</span>` +
      `</button>`;
  }

  function musicEventHTML(ev, index) {
    const tracks = ev.tracks || [];
    const shown = tracks.length > 6 ? tracks.slice(0, 5) : tracks;
    const rest = tracks.length - shown.length;
    const cover = ev.cover
      ? `<img class="music-cover" src="/api/music/cover/${encodeURIComponent(ev.cover)}?size=120" alt="" loading="lazy">`
      : `<span class="music-cover music-cover-empty">♪</span>`;
    const sub = [ev.artist, ev.year].filter(Boolean).join(' · ');
    const source = [ev.pre_birth
      ? (LANG === 'en' ? 'before birth' : 'до рождения')
      : ev.approx
        ? (LANG === 'en' ? '≈ approximate date' : '≈ условная дата')
        : musicKindLabel(ev.kind), ev.source].filter(Boolean).join(' · ');
    const pre = ev.pre_birth && /^\d{4}-\d{2}-\d{2}$/.test(ev.date || '')
      ? `<div class="music-event-pre">${LANG === 'en' ? 'Released' : 'Вышел'} ${esc(fmtLong(parseD(ev.date)))}</div>`
      : '';
    return `<article class="music-event${ev.approx ? ' approx' : ''}">` +
      `<div class="music-event-head">${cover}<div class="music-event-meta">` +
      `<div class="music-event-title">${esc(ev.title || ev.album || 'Музыка')}</div>` +
      (sub ? `<div class="music-event-sub">${esc(sub)}</div>` : '') +
      (source ? `<div class="music-event-kind">${esc(source)}</div>` : '') +
      pre +
      `</div></div>` +
      (ev.text ? `<div class="music-event-text">${esc(ev.text)}</div>` : '') +
      `<div class="music-tracks">${shown.map((t, i) => musicTrackHTML(t, index, i)).join('')}</div>` +
      (rest > 0 ? `<details class="music-more"><summary>${LANG === 'en' ? 'More' : 'Ещё'} ${rest}</summary><div class="music-tracks">` +
        tracks.slice(shown.length).map((t, i) => musicTrackHTML(t, index, shown.length + i)).join('') +
        `</div></details>` : '') +
      `</article>`;
  }

  function pickMusicMatch(songs, artist, title) {
    const nt = musicNorm(title);
    const na = musicNorm(artist);
    let best = null;
    let bestScore = -99;
    for (const song of songs || []) {
      const st = musicNorm(song.title);
      const sa = musicNorm(song.artist);
      if (!st) continue;
      let score = 0;
      if (st === nt) score = 8;
      else if (nt && (st.includes(nt) || nt.includes(st))) score = 3;
      else continue;
      if (na) {
        if (sa.includes(na) || na.includes(sa)) score += 5;
        else score -= 3;
      }
      if (score > bestScore) { bestScore = score; best = song; }
    }
    return bestScore >= 8 ? best : null;
  }

  async function resolveMusicTrack(track) {
    if (!track) return null;
    if (track.id) return track;
    const key = musicNorm(track.artist) + '|' + musicNorm(track.title);
    if (state.music.cache.has(key)) return state.music.cache.get(key);
    let songs = [];
    try {
      const res = await fetch('/api/music/search?q=' + encodeURIComponent(track.title || '') + '&artist=' + encodeURIComponent(track.artist || ''), {
        headers: { accept: 'application/json' },
      });
      if (res.ok) songs = (await res.json()).songs || [];
    } catch (e) {
      songs = [];
    }
    const best = pickMusicMatch(songs, track.artist, track.title);
    if (!best) {
      state.music.cache.set(key, null);
      return null;
    }
    track.id = best.id;
    track.album = track.album || best.album || '';
    track.duration = track.duration || best.duration || 0;
    track.cover = track.cover || best.cover || '';
    state.music.cache.set(key, track);
    return track;
  }

  function unlockMusicAudio() {
    if (state.music.unlocked || state.music.current) return;
    state.music.unlocked = true;
    const a = el.musicAudio;
    try {
      a.src = SILENT_WAV;
      a.muted = true;
      const p = a.play();
      if (p && p.then) {
        p.then(() => {
          a.pause();
          a.muted = false;
          if (state.music.current) a.setAttribute('src', '/api/music/stream/' + encodeURIComponent(state.music.current.id));
          else a.removeAttribute('src');
        }).catch(() => { a.muted = false; });
      }
    } catch (e) { a.muted = false; }
  }

  function musicQueueIndex(track) {
    const q = state.music.queue;
    if (!q.length) return -1;
    const byObject = q.indexOf(track);
    if (byObject >= 0) return byObject;
    if (track.id) {
      const byId = q.findIndex((x) => x && x.id === track.id);
      if (byId >= 0) return byId;
    }
    return 0;
  }

  async function musicPlayAt(index, auto = false) {
    const q = state.music.queue;
    for (let i = index; i < q.length; i++) {
      if (auto && (!q[i] || !q[i].id)) continue;
      const track = auto ? q[i] : await resolveMusicTrack(q[i]);
      if (!track || !track.id) continue;
      state.music.index = i;
      state.music.current = track;
      const a = el.musicAudio;
      a.src = '/api/music/stream/' + encodeURIComponent(track.id);
      updateMusicUI();
      updateMediaSession();
      try {
        await a.play();
        return true;
      } catch (e) {
        if (auto) continue;
        showToast('Нажмите ▶ ещё раз, чтобы включить');
        return false;
      }
    }
    return false;
  }

  async function playMusicTrack(track, queue) {
    unlockMusicAudio();
    const list = Array.isArray(queue) && queue.length ? queue : [track];
    state.music.queue = list;
    state.music.index = musicQueueIndex(track);
    const resolved = await resolveMusicTrack(track);
    if (!resolved || !resolved.id) {
      showToast('Не нашёл этот трек в Navidrome');
      updateMusicUI();
      return;
    }
    state.music.current = resolved;
    const a = el.musicAudio;
    a.src = '/api/music/stream/' + encodeURIComponent(resolved.id);
    updateMusicUI();
    updateMediaSession();
    try {
      await a.play();
    } catch (e) {
      showToast('Нажмите ▶ ещё раз, чтобы включить');
    }
  }

  function updateMusicUI() {
    const a = el.musicAudio;
    const t = state.music.current;
    const playing = !!t && !a.paused;
    state.music.playing = playing;
    if (el.musicBar) el.musicBar.hidden = !t;
    if (el.app) el.app.classList.toggle('music-open', !!t);
    if (el.musicTitle) el.musicTitle.textContent = t ? t.title || 'Трек' : '—';
    if (el.musicArtist) {
      const bits = t ? [t.artist, t.album].filter(Boolean) : [];
      if (t && t._day && /^\d{4}-\d{2}-\d{2}$/.test(t._day)) {
        const d = parseD(t._day);
        bits.push(fmtDayMonth(d) + ' ' + dateParts(d).y);
      }
      el.musicArtist.textContent = bits.join(' · ');
    }
    if (el.musicPlay) {
      el.musicPlay.textContent = playing ? '⏸' : '▶';
      el.musicPlay.title = playing ? 'Пауза' : 'Играть';
      el.musicPlay.setAttribute('aria-label', playing ? 'Пауза' : 'Играть');
    }
    if (el.phonePlay) {
      el.phonePlay.hidden = !t;
      el.phonePlay.textContent = playing ? '⏸' : '▶';
      el.phonePlay.title = playing ? 'Пауза' : 'Играть';
    }
    if (el.storyMusic) {
      el.storyMusic.hidden = !t;
      el.storyMusic.textContent = playing ? '⏸' : '▶';
      el.storyMusic.title = playing ? 'Пауза' : 'Играть';
    }
    if (el.phone) {
      el.phone.classList.toggle('music-active', !!t);
      el.phone.title = t ? (playing ? 'Музыка: пауза' : 'Музыка: играть') : 'Музыка';
    }
    if (el.phoneModel) {
      if (t) el.phoneModel.textContent = playing ? '♪' : 'Ⅱ';
      else if (renderDayPhoneModel) el.phoneModel.textContent = renderDayPhoneModel;
    }
    if (el.musicProgress) {
      const dur = Number(a.duration) || 0;
      el.musicProgress.style.width = t && dur > 0 ? Math.min(100, (a.currentTime / dur) * 100) + '%' : '0%';
    }
    const highlightId = t ? (t.id || '') : '';
    if (state.music.highlightId !== highlightId) {
      state.music.highlightId = highlightId;
      document.querySelectorAll('#dayMusicList .music-track').forEach((x) => {
        const ev = state.dayMusic[+x.dataset.me];
        const tr = ev && ev.tracks && ev.tracks[+x.dataset.mt];
        x.classList.toggle('playing', !!(tr && tr.id && tr.id === highlightId));
      });
      if (state.music.albumDetail) {
        el.musicAlbumDetail.querySelectorAll('.album-track').forEach((x) => {
          const tr = state.music.albumDetail.tracks[+x.dataset.at];
          x.classList.toggle('playing', !!(tr && tr.id && tr.id === highlightId));
        });
      }
    }
  }

  function toggleMusic() {
    unlockMusicAudio();
    const a = el.musicAudio;
    if (!state.music.current) { openMusicModal(); return; }
    if (a.paused) {
      if (!a.src) { musicPlayAt(Math.max(0, state.music.index)); return; }
      a.play().catch(() => showToast('Не удалось включить'));
    } else {
      a.pause();
    }
  }

  function closeMusic() {
    const a = el.musicAudio;
    a.pause();
    a.removeAttribute('src');
    a.load();
    state.music.current = null;
    state.music.queue = [];
    state.music.index = -1;
    updateMusicUI();
    updateMediaSession();
  }

  function musicStep(dir) {
    if (!state.music.current) return;
    unlockMusicAudio();
    musicPlayAt(state.music.index + dir, true).then((ok) => {
      if (!ok) showToast(dir > 0 ? 'Это был последний трек' : 'Это был первый трек');
    });
  }

  function updateMediaSession() {
    if (!('mediaSession' in navigator)) return;
    const t = state.music.current;
    if (!t) { navigator.mediaSession.metadata = null; return; }
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: t.title || '',
        artist: t.artist || '',
        album: t.album || '',
        artwork: t.cover ? [{ src: '/api/music/cover/' + encodeURIComponent(t.cover) + '?size=300', sizes: '300x300', type: 'image/jpeg' }] : [],
      });
    } catch (e) { /* older browsers */ }
  }

  function initMusicPlayer() {
    const a = el.musicAudio;
    if (!a) return;
    a.addEventListener('play', updateMusicUI);
    a.addEventListener('pause', updateMusicUI);
    a.addEventListener('timeupdate', updateMusicUI);
    a.addEventListener('ended', () => {
      musicPlayAt(state.music.index + 1, true).then((ok) => { if (!ok) closeMusic(); });
    });
    a.addEventListener('error', () => {
      if (state.music.current) showToast('Не удалось воспроизвести трек');
    });
    if ('mediaSession' in navigator) {
      try {
        navigator.mediaSession.setActionHandler('play', () => a.play());
        navigator.mediaSession.setActionHandler('pause', () => a.pause());
        navigator.mediaSession.setActionHandler('nexttrack', () => musicStep(1));
        navigator.mediaSession.setActionHandler('previoustrack', () => musicStep(-1));
      } catch (e) { /* ignore */ }
    }
  }

  function openMusicModal(tab = 'albums') {
    if (story.active) stopStory();
    el.musicModal.hidden = false;
    el.musicSearch.value = '';
    setMusicTab(tab);
    setTimeout(() => el.musicSearch.focus(), 30);
  }

  function closeMusicModal() {
    el.musicModal.hidden = true;
  }

  function setMusicTab(tab) {
    state.music.tab = tab;
    state.music.albumDetail = null;
    [...el.musicTabs.querySelectorAll('button')].forEach((b) => {
      b.classList.toggle('active', b.dataset.mtab === tab);
    });
    const albums = tab === 'albums';
    el.musicAlbumView.hidden = !albums;
    el.musicAlbumDetail.hidden = true;
    el.musicResults.hidden = albums;
    el.musicSearch.placeholder = albums
      ? (LANG === 'en' ? 'Search albums or artists…' : 'Найти альбом или исполнителя…')
      : (LANG === 'en' ? 'Search tracks or artists…' : 'Найти песню или исполнителя…');
    if (albums) {
      if (state.music.albums.length) renderMusicAlbums();
      else loadMusicAlbums(true);
    } else {
      state.music.libraryLoaded = true;
      renderMusicLibrary(el.musicSearch.value);
    }
  }

  async function loadMusicAlbums(reset) {
    if (!el.musicAlbumView) return;
    const seq = (state.music.albumSeq = (state.music.albumSeq || 0) + 1);
    state.music.albumLoading = true;
    if (reset) {
      state.music.albums = [];
      state.music.albumOffset = 0;
      state.music.albumHasMore = true;
    }
    const q = (el.musicSearch.value || '').trim();
    if (el.musicHint) el.musicHint.textContent = LANG === 'en' ? 'Loading albums…' : 'Загружаю альбомы…';
    try {
      const res = await fetch('/api/music/albums?offset=' + state.music.albumOffset + '&size=60' +
        (q ? '&q=' + encodeURIComponent(q) : ''), { headers: { accept: 'application/json' } });
      if (!res.ok) throw new Error('albums ' + res.status);
      const data = await res.json();
      if (seq !== state.music.albumSeq || state.music.tab !== 'albums') return;
      state.music.albums = reset ? (data.albums || []) : state.music.albums.concat(data.albums || []);
      state.music.albumOffset = data.nextOffset != null
        ? data.nextOffset
        : state.music.albumOffset + (data.albums || []).length;
      state.music.albumHasMore = !!data.hasMore;
      renderMusicAlbums();
    } catch (e) {
      if (seq !== state.music.albumSeq) return;
      if (el.musicAlbumView) el.musicAlbumView.innerHTML = `<div class="music-empty">${LANG === 'en' ? 'Could not load albums' : 'Не удалось загрузить альбомы'}</div>`;
      if (el.musicHint) el.musicHint.textContent = '';
    } finally {
      if (seq === state.music.albumSeq) state.music.albumLoading = false;
    }
  }

  function albumDisplayName(name) {
    let n = String(name || '').replace(/^!\s*/, '').trim();
    if (!n || n === '?' || n === '[Unknown Album]') return LANG === 'en' ? 'Untitled album' : 'Без названия';
    return n.charAt(0).toUpperCase() + n.slice(1);
  }

  function albumCardHTML(a) {
    const cover = a.cover
      ? `<img class="ma-cover" src="/api/music/cover/${encodeURIComponent(a.cover)}?size=180" alt="" loading="lazy">`
      : `<span class="ma-cover ma-cover-empty">♪</span>`;
    const bits = [a.artist, a.year, a.songCount ? musicTracksLabel(a.songCount) : ''].filter(Boolean);
    return `<button type="button" class="music-album-card" data-mid="${esc(a.id)}">${cover}` +
      `<span class="ma-meta"><b>${esc(albumDisplayName(a.name))}</b><small>${esc(bits.join(' · '))}</small></span></button>`;
  }

  function renderMusicAlbums() {
    if (!el.musicAlbumView) return;
    if (state.music.albumDetail) { renderMusicAlbumDetail(); return; }
    el.musicAlbumView.hidden = false;
    el.musicResults.hidden = true;
    el.musicAlbumDetail.hidden = true;
    const albums = state.music.albums;
    if (!albums.length) {
      el.musicAlbumView.innerHTML = `<div class="music-empty">${LANG === 'en' ? 'No albums found' : 'Альбомы не найдены'}</div>` +
        (state.music.albumHasMore
          ? `<button type="button" class="music-load-more" data-more-albums>${LANG === 'en' ? 'Load more' : 'Показать ещё'}</button>`
          : '');
      if (el.musicHint) el.musicHint.textContent = '';
      return;
    }
    el.musicAlbumView.innerHTML = `<div class="music-album-grid">${albums.map(albumCardHTML).join('')}</div>` +
      (state.music.albumHasMore
        ? `<button type="button" class="music-load-more" data-more-albums>${LANG === 'en' ? 'Load more' : 'Показать ещё'}</button>`
        : '');
    if (el.musicHint) {
      el.musicHint.textContent = musicAlbumsLabel(albums.length);
    }
  }

  async function openMusicAlbum(id) {
    el.musicAlbumView.hidden = true;
    el.musicResults.hidden = true;
    el.musicAlbumDetail.hidden = false;
    el.musicAlbumDetail.innerHTML = `<div class="music-empty">${LANG === 'en' ? 'Loading…' : 'Загружаю…'}</div>`;
    try {
      const res = await fetch('/api/music/album/' + encodeURIComponent(id), { headers: { accept: 'application/json' } });
      if (!res.ok) throw new Error('album ' + res.status);
      const data = await res.json();
      if (state.music.tab !== 'albums') return;
      state.music.albumDetail = data;
      renderMusicAlbumDetail();
    } catch (e) {
      el.musicAlbumDetail.innerHTML = `<button type="button" class="music-back" data-album-back>←</button>` +
        `<div class="music-empty">${LANG === 'en' ? 'Album unavailable' : 'Альбом недоступен'}</div>`;
    }
  }

  function renderMusicAlbumDetail() {
    const d = state.music.albumDetail;
    if (!d || !d.album) return;
    const album = d.album;
    const tracks = d.tracks || [];
    const cover = album.cover
      ? `<img class="ma-cover" src="/api/music/cover/${encodeURIComponent(album.cover)}?size=180" alt="">`
      : `<span class="ma-cover ma-cover-empty">♪</span>`;
    const bits = [album.artist, album.year, musicTracksLabel(tracks.length)].filter(Boolean);
    el.musicAlbumDetail.innerHTML = `<div class="music-album-head">` +
      `<button type="button" class="music-back" data-album-back title="${LANG === 'en' ? 'Back' : 'Назад'}">←</button>` +
      cover +
      `<div class="music-album-meta"><b>${esc(albumDisplayName(album.name))}</b><small>${esc(bits.join(' · '))}</small></div>` +
      `<button type="button" class="music-album-play" data-album-play>▶ ${LANG === 'en' ? 'Play' : 'Слушать'}</button>` +
      `</div><div class="music-tracks">` +
      tracks.map((t, i) => `<button type="button" class="music-track album-track" data-at="${i}">` +
        `<span class="music-track-play">▶</span>` +
        `<span class="music-track-name"><b>${esc(t.title || '')}</b><small>${esc(t.artist || '')}</small></span>` +
        `<span class="music-track-dur">${t.duration ? fmtDuration(t.duration) : ''}</span></button>`).join('') +
      `</div>`;
    if (el.musicHint) el.musicHint.textContent = musicTracksLabel(tracks.length);
    const current = state.music.current;
    if (current && current.id) {
      el.musicAlbumDetail.querySelectorAll('.album-track').forEach((x) => {
        const tr = tracks[+x.dataset.at];
        x.classList.toggle('playing', !!(tr && tr.id === current.id));
      });
    }
  }

  function renderMusicLibrary(query) {
    if (!el.musicResults) return;
    el.musicAlbumView.hidden = true;
    el.musicAlbumDetail.hidden = true;
    el.musicResults.hidden = false;
    const q = musicNorm(query);
    const items = q
      ? state.musicLibrary.filter((x) => musicNorm((x.artist || '') + ' ' + (x.title || '')).includes(q))
      : state.musicLibrary.slice();
    state.music.libraryResults = items;
    const playable = items.filter((x) => x.id).length;
    if (el.musicHint) {
      el.musicHint.textContent = q
        ? `${items.length} ${LANG === 'en' ? 'matches' : 'совпадений'} · ${playable} ${LANG === 'en' ? 'playable' : 'играет'}`
        : `${items.length} ${LANG === 'en' ? 'tracks' : 'треков'} · ${playable} ${LANG === 'en' ? 'playable' : 'играет'}`;
    }
    if (!items.length) {
      el.musicResults.innerHTML = `<div class="music-empty">${LANG === 'en' ? 'Nothing found' : 'Ничего не найдено'}</div>`;
      return;
    }
    const limit = state.music.libraryLimit || 400;
    const list = items.slice(0, limit);
    el.musicResults.innerHTML = list.map((x, i) =>
      `<button type="button" class="music-row${x.id ? '' : ' unresolved'}" data-mi="${i}">` +
      `<span class="music-row-play">${x.id ? '▶' : '…'}</span>` +
      `<span class="music-row-name"><b>${esc(x.title || '')}</b><small>${esc(x.artist || '')}</small></span>` +
      `</button>`).join('') +
      (items.length > list.length
        ? `<button type="button" class="music-load-more" data-more-tracks>${LANG === 'en' ? 'Show more' : 'Показать ещё'}</button>`
        : '');
  }

  function initMusicModal() {
    if (!el.musicModal) return;
    el.openMusic.addEventListener('click', () => {
      el.settingsMenu.classList.remove('open');
      el.settingsBtn.setAttribute('aria-expanded', 'false');
      location.href = '/audio';
    });
    if (el.musicAllBtn) el.musicAllBtn.addEventListener('click', () => { location.href = '/audio'; });
    if (el.audioBtn) el.audioBtn.addEventListener('click', () => { location.href = '/audio'; });
    el.musicModalClose.addEventListener('click', closeMusicModal);
    el.musicModal.addEventListener('click', (e) => { if (e.target === el.musicModal) closeMusicModal(); });
    el.musicTabs.addEventListener('click', (e) => {
      const b = e.target.closest('[data-mtab]');
      if (b) setMusicTab(b.dataset.mtab);
    });
    const coverFallback = (e) => {
      const img = e.target;
      if (!img || img.tagName !== 'IMG' || !img.classList.contains('ma-cover')) return;
      const span = document.createElement('span');
      span.className = 'ma-cover ma-cover-empty';
      span.textContent = '♪';
      img.replaceWith(span);
    };
    el.musicAlbumView.addEventListener('error', coverFallback, true);
    el.musicAlbumDetail.addEventListener('error', coverFallback, true);
    let musicSearchTimer = 0;
    el.musicSearch.addEventListener('input', () => {
      clearTimeout(musicSearchTimer);
      musicSearchTimer = setTimeout(() => {
        state.music.libraryLimit = 400;
        if (state.music.tab === 'albums') {
          state.music.albumDetail = null;
          loadMusicAlbums(true);
        } else {
          renderMusicLibrary(el.musicSearch.value);
        }
      }, 280);
    });
    el.musicAlbumView.addEventListener('click', (e) => {
      const more = e.target.closest('[data-more-albums]');
      if (more) { loadMusicAlbums(false); return; }
      const card = e.target.closest('[data-mid]');
      if (card) openMusicAlbum(card.dataset.mid);
    });
    el.musicAlbumDetail.addEventListener('click', (e) => {
      if (e.target.closest('[data-album-back]')) {
        state.music.albumDetail = null;
        el.musicAlbumDetail.hidden = true;
        renderMusicAlbums();
        return;
      }
      const play = e.target.closest('[data-album-play]');
      if (play) {
        const d = state.music.albumDetail;
        if (d && d.tracks && d.tracks.length) playMusicTrack(d.tracks[0], d.tracks);
        return;
      }
      const b = e.target.closest('.album-track[data-at]');
      if (b) {
        const d = state.music.albumDetail;
        const tr = d && d.tracks && d.tracks[+b.dataset.at];
        if (tr) playMusicTrack(tr, d.tracks);
      }
    });
    el.musicResults.addEventListener('click', (e) => {
      const more = e.target.closest('[data-more-tracks]');
      if (more) {
        state.music.libraryLimit = (state.music.libraryLimit || 400) + 400;
        renderMusicLibrary(el.musicSearch.value);
        return;
      }
      const b = e.target.closest('.music-row');
      if (!b) return;
      const item = state.music.libraryResults[+b.dataset.mi];
      if (!item) return;
      b.classList.add('loading');
      playMusicTrack(item, state.music.libraryResults).finally(() => {
        b.classList.remove('loading');
        const glyph = b.querySelector('.music-row-play');
        if (!item.id) {
          b.classList.add('unavailable');
          if (glyph) glyph.textContent = '—';
        } else {
          b.classList.remove('unavailable', 'unresolved');
          if (glyph) glyph.textContent = '▶';
        }
      });
    });
    if (el.dayMusicList) {
      el.dayMusicList.addEventListener('click', (e) => {
        const b = e.target.closest('.music-track');
        if (!b) return;
        const ev = state.dayMusic[+b.dataset.me];
        const tr = ev && ev.tracks && ev.tracks[+b.dataset.mt];
        if (!tr) return;
        b.classList.add('loading');
        playMusicTrack(tr, state.music.dayPlaylist.length ? state.music.dayPlaylist : ev.tracks).finally(() => {
          b.classList.remove('loading');
          const glyph = b.querySelector('.music-track-play');
          if (!tr.id) {
            b.classList.add('unavailable');
            if (glyph) glyph.textContent = '—';
          } else {
            b.classList.remove('unresolved', 'unavailable');
            if (glyph) glyph.textContent = '▶';
            const small = b.querySelector('.music-track-name small');
            if (small) small.textContent = [tr.artist, tr.album].filter(Boolean).join(' · ');
            const dur = b.querySelector('.music-track-dur');
            if (dur && tr.duration) dur.textContent = fmtDuration(tr.duration);
          }
        });
      });
    }
    el.musicPlay.addEventListener('click', toggleMusic);
    el.musicPrev.addEventListener('click', () => musicStep(-1));
    el.musicNext.addEventListener('click', () => musicStep(1));
    el.musicClose.addEventListener('click', closeMusic);
    if (el.storyMusic) el.storyMusic.addEventListener('click', toggleMusic);
    if (el.phonePlay) {
      el.phonePlay.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleMusic();
      });
    }
    if (el.phone) {
      el.phone.setAttribute('role', 'button');
      el.phone.setAttribute('tabindex', '0');
      el.phone.addEventListener('click', () => toggleMusic());
      el.phone.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleMusic(); }
      });
    }
    initMusicPlayer();
  }

  let renderDayPhoneModel = '';

  function renderDay() {
    const date = fmtD(state.selected);
    const day = dayFor(state.selected);
    const dev = deviceFor(state.selected) || (day && day.device ? { model: day.device } : null);
    const periods = periodsFor(state.selected);
    const musicEvents = state.musicByDay.get(date) || [];
    state.dayMusic = musicEvents;

    el.dayDate.textContent = fmtLong(state.selected);

    const sub = [];
    if (day) {
      if (day.place) sub.push((day.place_method === 'neighbour' ? '≈ ' : '') + day.place);
      if (day.city && day.city !== day.place) sub.push(day.city);
      if (day.country) sub.push(day.country);
      if (day.trip_title) sub.push(day.trip_title);
    }
    el.daySub.textContent = sub.join(' · ');
    renderQuickPlaces();

    const badges = [];
    for (const p of periods) badges.push(`<span class="badge period">${esc(p.title)}</span>`);
    if (day && day.trip_id) badges.push(`<span class="badge trip">поездка</span>`);
    if (day && (day.prov || []).includes('birth')) badges.push(`<span class="badge">Рождение</span>`);
    if (day && day.place_method === 'neighbour') badges.push(`<span class="badge">место — предположение</span>`);
    if (day && day.photo_count) badges.push(`<span class="badge">${day.photo_count} фото</span>`);
    if (day && day.video_count) badges.push(`<span class="badge">${day.video_count} видео</span>`);
    if (day && day.messages) badges.push(`<span class="badge">VK ${day.messages}</span>`);
    if (day && day.telegram) badges.push(`<span class="badge">Telegram ${day.telegram}</span>`);
    if (day && day.videos) badges.push(`<span class="badge">${day.videos} YouTube</span>`);
    if (day && day.notes) badges.push(`<span class="badge">${day.notes} ${plural(day.notes, 'заметка', 'заметки', 'заметок')}</span>`);
    if (day && day.posts) badges.push(`<span class="badge">${day.posts} ${plural(day.posts, 'пост', 'поста', 'постов')}</span>`);
    if (day && day.books) badges.push(`<span class="badge">${day.books} ${plural(day.books, 'книга', 'книги', 'книг')}</span>`);
    if (musicEvents.length) badges.push(`<span class="badge music">♪ ${musicEvents.length}</span>`);
    if (day && day.distance_km) badges.push(`<span class="badge">${Number(day.distance_km).toFixed(1)} км</span>`);
    if (day && day.workout_count) badges.push(`<span class="badge">${day.workout_count} ${plural(day.workout_count, 'тренировка', 'тренировки', 'тренировок')}</span>`);
    if (day && day.spend) badges.push(`<span class="badge">${money(day.spend)}</span>`);
    el.dayBadge.innerHTML = badges.join('');

    const photos = (day && day.photos) || [];
    const spend = day ? day.spend || 0 : 0;
    const dayMessages = day ? (day.messages || 0) + (day.telegram || 0) : 0;
    const statCards = [];
    if (day && day.photo_count) {
      statCards.push(`<div class="stat"><div class="k">Фото</div><div class="v">${day.photo_count}<small>в Immich</small></div></div>`);
    }
    if (spend) {
      statCards.push(`<div class="stat"><div class="k">Траты</div><div class="v">${money(spend)}</div></div>`);
    }
    if (dayMessages) {
      statCards.push(`<div class="stat"><div class="k">Сообщения</div><div class="v">${dayMessages}</div></div>`);
    }
    if (photos.length) {
      statCards.push(`<div class="stat"><div class="k">Показано</div><div class="v">${photos.length}<small>из ${day ? day.photo_count || 0 : 0}</small></div></div>`);
    }
    if (day && day.distance_km) {
      statCards.push(`<div class="stat"><div class="k">КМ</div><div class="v">${Number(day.distance_km).toFixed(1)}<small>за день</small></div></div>`);
    }
    if (day && day.workout_count) {
      statCards.push(`<div class="stat"><div class="k">Тренировки</div><div class="v">${day.workout_count}<small>${day.workout_minutes ? day.workout_minutes + ' мин' : ''}</small></div></div>`);
    }
    el.stats.innerHTML = statCards.join('');
    el.stats.style.display = statCards.length ? '' : 'none';

    el.photos.innerHTML = '';
    if (photos.length) {
      for (const p of photos) {
        const fig = document.createElement('figure');
        fig.className = 'photo';
        const img = document.createElement('img');
        img.loading = 'lazy';
        img.decoding = 'async';
        img.alt = `${date} ${p.t || ''}`.trim();
        img.src = `/api/photo/${encodeURIComponent(p.id)}?size=thumb`;
        img.addEventListener('error', () => { fig.style.display = 'none'; });
        const cap = document.createElement('figcaption');
        cap.textContent = `${p.t || ''}${p.city ? ' · ' + p.city : ''}`;
        fig.appendChild(img);
        fig.appendChild(cap);
        fig.addEventListener('click', () => openLightbox(p, day));
        el.photos.appendChild(fig);
      }
    } else {
      const empty = document.createElement('div');
      empty.className = 'empty';
      empty.textContent = day && (day.city || day.notes) ? 'Нет фото за этот день.' : 'Нет фото и данных о месте.';
      el.photos.appendChild(empty);
    }

    const dayWorkouts = (day && day.workout_items) || [];
    const hasMovement = day && (day.distance_km || day.workout_count || day.workout_km);
    el.dayWorkoutBlock.style.display = hasMovement ? '' : 'none';
    if (hasMovement) {
      const chips = [];
      if (day.distance_km) chips.push(`${Number(day.distance_km).toFixed(1)} км всего`);
      if (day.walk_km) chips.push(`ходьба ${Number(day.walk_km).toFixed(1)} км`);
      if (day.hike_km) chips.push(`хайкинг ${Number(day.hike_km).toFixed(1)} км`);
      if (day.run_km) chips.push(`бег ${Number(day.run_km).toFixed(1)} км`);
      if (day.bike_km) chips.push(`велосипед ${Number(day.bike_km).toFixed(1)} км`);
      if (day.swim_km) chips.push(`плавание ${Number(day.swim_km).toFixed(1)} км`);
      if (day.workout_minutes) chips.push(`${day.workout_minutes} мин`);
      if (day.workout_count) chips.push(`${day.workout_count} ${plural(day.workout_count, 'тренировка', 'тренировки', 'тренировок')}`);
      el.dayWorkoutSummary.innerHTML = chips.map((x) => `<span class="workout-chip">${esc(x)}</span>`).join('');
      el.dayWorkoutsList.innerHTML = dayWorkouts.slice(0, 10).map((w) => {
        const meta = [w.time, w.duration_min ? w.duration_min + ' мин' : '', w.energy_kcal ? Math.round(w.energy_kcal) + ' ккал' : ''].filter(Boolean).join(' · ');
        return `<div class="workout-item"><span class="wi-name">${esc(w.name || w.type || 'Тренировка')}</span>` +
          `<span class="wi-meta">${esc(meta)}</span>` +
          `<span class="wi-km">${w.distance_km ? Number(w.distance_km).toFixed(1) + ' км' : ''}</span></div>`;
      }).join('');
    }

    const dayBooks = (day && day.book_items) || [];
    el.dayBooksBlock.style.display = dayBooks.length ? '' : 'none';
    el.dayBooksList.innerHTML = dayBooks.map((b) =>
      `<button type="button" class="book-mini">${esc(b.title || 'Книга')}${b.author ? ' · ' + esc(b.author) : ''}</button>`).join('');

    el.dayMusicBlock.style.display = musicEvents.length ? '' : 'none';
    el.dayMusicList.innerHTML = musicEvents.map(musicEventHTML).join('');

    const noteItems = (day && day.note_items) || [];
    el.notesBlock.style.display = '';
    el.notesList.innerHTML = noteItems.map((n) => {
      const tags = (n.tags && n.tags.length)
        ? `<div class="tags">${n.tags.map(esc).join(' · ')}</div>` : '';
      return `<details class="note" data-id="${esc(n.id)}" data-full="${n.text ? '1' : ''}"><summary><span>${esc(n.title || 'Заметка')}</span><small>${esc(n.time || '')}</small></summary>` +
        `<div class="note-text">${esc(n.snippet || n.text || '')}</div>${tags}` +
        `<div class="note-actions"><button type="button" class="note-edit" data-id="${esc(n.id)}">✎</button><button type="button" class="note-del" data-id="${esc(n.id)}">×</button></div></details>`;
    }).join('');

    const msgs = (day && day.message_items) || [];
    el.messagesBlock.style.display = msgs.length ? '' : 'none';
    const groups = new Map();
    for (const m of msgs) {
      const key = (m.platform || 'vk') + '|' + (m.thread || m.person || '—');
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(m);
    }
    el.messagesList.innerHTML = [...groups.entries()].map(([key, arr]) => {
      const last = arr[arr.length - 1];
      const count = (day && day.thread_counts && day.thread_counts[key]) || arr.length;
      return `<button type="button" class="msg-group" data-thread="${esc(key)}">` +
        `<span class="msg-person">${esc(threadName(key))}</span>` +
        `<span class="msg-count">${count} ${plural(count, 'сообщение', 'сообщения', 'сообщений')}</span>` +
        `<span class="msg-preview">${esc((last.text || '').slice(0, 90))}</span></button>`;
    }).join('');

    const posts = (day && day.post_items) || [];
    const vids = (day && day.video_items) || [];
    el.postsBlock.style.display = (posts.length || vids.length) ? '' : 'none';
    el.postsList.innerHTML = posts.map((p) => {
      const kind = p.kind === 'comment' ? 'комментарий' : 'пост';
      const link = p.url ? `<a class="post-link" href="${esc(p.url)}" target="_blank" rel="noopener">открыть</a>` : '';
      return `<article class="post"><div class="post-head"><span class="post-kind">${esc(kind)}</span>` +
        `<b>${esc(p.author || p.platform || 'VK')}</b><small>${esc(p.time || '')}</small></div>` +
        `<div class="post-text">${esc(p.text || '')}</div>${link}</article>`;
    }).join('') + vids.map((v) => {
      const img = v.thumbnail ? `<img src="${esc(v.thumbnail)}" alt="" loading="lazy">` : '';
      const date = v.date ? fmtD(parseD(v.date)) : '';
      return `<a class="video-card" href="${esc(v.url)}" target="_blank" rel="noopener">${img}` +
        `<div><div class="vt">${esc(v.title || 'YouTube')}</div><div class="vd">${esc(date)}${v.time ? ' · ' + esc(v.time) : ''}</div></div></a>`;
    }).join('');
    el.videosBlock.style.display = 'none';

    const txs = (day && day.transactions) || [];
    el.txBlock.style.display = txs.length ? '' : 'none';
    if (txs.length) {
      el.txList.innerHTML = txs.map((t) => {
        const neg = t.amount < 0;
        const amt = txAmount(t);
        return `<div class="tx">
          <div class="time">${esc(t.t || '')}</div>
          <div class="what">${esc(t.payee || t.category || '—')}<small>${esc(t.category || '')}${t.comment ? ' · ' + esc(t.comment) : ''}</small></div>
          <div class="amt${neg ? ' income' : ''}">${amt}</div>
        </div>`;
      }).join('');
    } else {
      el.txList.innerHTML = '';
    }

    const prov = [];
    const map = { birth: 'Рождение', gps: 'GPS из фото', exif: 'город из EXIF', geocode: 'город по координатам', neighbour: 'место по соседнему дню (предположение)', bank: 'банковская выписка', notes: 'Evernote', vk: 'VK (старые выгрузки)', telegram: 'Telegram', youtube: 'YouTube', site: 'example.com' };
    for (const p of (day && day.prov) || []) if (map[p]) prov.push(map[p]);
    if (photos.length && !prov.includes('Immich')) prov.push('Immich');
    if (dev) prov.push('устройство: ' + dev.model);
    el.prov.innerHTML = '<span>Источник:</span> ' + (prov.length ? esc(prov.join(' · ')) : 'нет данных');
  }

  let noteEditing = null;

  function nowHM() {
    const d = new Date();
    return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  }

  function noteById(id) {
    for (const d of state.days) {
      const n = (d.note_items || []).find((x) => x.id === id);
      if (n) return n;
    }
    return null;
  }

  async function openNoteModal(note) {
    let full = note;
    if (note && note.id) {
      try {
        const res = await fetch('/api/notes/' + encodeURIComponent(note.id), { headers: { accept: 'application/json' } });
        if (res.ok) full = await res.json();
      } catch (_) { /* keep the snippet */ }
    }
    noteEditing = full || null;
    el.noteModalTitle.textContent = full ? 'Редактировать заметку' : 'Новая заметка';
    el.noteTitle.value = full ? (full.title || '') : '';
    el.noteText.value = full ? (full.text || '') : '';
    el.noteTags.value = full && full.tags ? full.tags.join(', ') : '';
    el.noteModal.hidden = false;
    setTimeout(() => el.noteTitle.focus(), 30);
  }

  function closeNoteModal() {
    el.noteModal.hidden = true;
    noteEditing = null;
  }

  function applyNoteLocal(note) {
    const date = (note.created || '').slice(0, 10);
    let day = state.byDate.get(date);
    if (!day) {
      day = {
        date, photo_count: 0, video_count: 0, photos: [], city: null, country: null,
        country_key: null, place: null, place_kind: null, place_id: null,
        place_method: null, place_confidence: null, lat: null, lon: null,
        device: null, spend: 0, income: 0, tx_count: 0, transactions: [],
        messages: 0, notes: 0, note_items: [], prov: ['notes'],
      };
      state.days.push(day);
      state.days.sort((a, b) => a.date.localeCompare(b.date));
      state.byDate = new Map(state.days.map((d) => [d.date, d]));
      day = state.byDate.get(date);
    }
    day.note_items = day.note_items || [];
    const i = day.note_items.findIndex((n) => n.id === note.id);
    if (i >= 0) day.note_items[i] = note;
    else day.note_items.push(note);
    day.note_items.sort((a, b) => (a.created || '').localeCompare(b.created || ''));
    day.notes = day.note_items.length;
    if (!day.prov) day.prov = [];
    if (!day.prov.includes('notes')) day.prov.push('notes');
    rebuild(false);
    renderDay();
    invalidatePeriodOverview();
    if (window.LifeCache) window.LifeCache.clear();
    renderHUD();
  }

  async function saveNote(e) {
    e.preventDefault();
    const text = el.noteText.value.trim();
    if (!text) return;
    const tags = el.noteTags.value.split(',').map((x) => x.trim()).filter(Boolean);
    const payload = {
      date: noteEditing ? noteEditing.created.slice(0, 10) : fmtD(state.selected),
      time: noteEditing ? (noteEditing.time || '12:00') : nowHM(),
      title: el.noteTitle.value.trim(),
      text,
      tags,
    };
    const url = noteEditing ? '/api/notes/' + encodeURIComponent(noteEditing.id) : '/api/notes';
    try {
      const res = await fetch(url, {
        method: noteEditing ? 'PATCH' : 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const note = await res.json();
      applyNoteLocal(note);
      closeNoteModal();
    } catch (err) {
      alert('Не удалось сохранить заметку: ' + err.message);
    }
  }

  async function deleteNote(id) {
    if (!confirm('Удалить заметку?')) return;
    try {
      const res = await fetch('/api/notes/' + encodeURIComponent(id), { method: 'DELETE' });
      if (!res.ok && res.status !== 204) throw new Error('HTTP ' + res.status);
      for (const d of state.days) {
        const before = (d.note_items || []).length;
        d.note_items = (d.note_items || []).filter((n) => n.id !== id);
        if (d.note_items.length !== before) {
          d.notes = d.note_items.length;
          break;
        }
      }
      rebuild(false);
      renderDay();
      invalidatePeriodOverview();
      if (window.LifeCache) window.LifeCache.clear();
      renderHUD();
    } catch (err) {
      alert('Не удалось удалить: ' + err.message);
    }
  }

  let threadKey = null;
  let threadDate = null;
  let threadPlatform = 'vk';
  let threadRaw = '';
  let threadLoaded = [];
  let threadNameMap = null;

  function buildThreadNames() {
    const names = {};
    for (const d of state.days) {
      for (const m of (d.message_items || [])) {
        const t = m.thread || m.person || '—';
        if (m.direction === 'in' && m.person) {
          names[t] = names[t] || {};
          names[t][m.person] = (names[t][m.person] || 0) + 1;
        }
      }
    }
    return names;
  }

  function threadName(key) {
    const i = key.indexOf('|');
    return i >= 0 ? key.slice(i + 1) : key;
  }

  function threadMsgsOn(dateStr) {
    const d = state.byDate.get(dateStr);
    return ((d && d.message_items) || []).filter((m) =>
      (m.platform || 'vk') === threadPlatform && (m.thread || m.person) === threadRaw);
  }

  async function loadThreadMessages() {
    if (!threadRaw || !threadDate) return;
    try {
      const params = new URLSearchParams({ date: threadDate, thread: threadRaw, platform: threadPlatform });
      const res = await fetch('/api/thread?' + params.toString());
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = await res.json();
      threadLoaded = data.messages || [];
    } catch (_) {
      threadLoaded = threadMsgsOn(threadDate);
    }
    renderThread();
  }

  function findThreadDay(dir) {
    if (!threadKey) return null;
    const days = state.days;
    const start = days.findIndex((d) => d.date === threadDate);
    if (start < 0) return null;
    for (let i = start + dir; i >= 0 && i < days.length; i += dir) {
      if (threadMsgsOn(days[i].date).length) return days[i].date;
    }
    return null;
  }

  function renderThread() {
    if (!threadKey || !threadDate) return;
    const msgs = threadLoaded || [];
    el.threadPerson.textContent = threadName(threadKey);
    el.threadDate.textContent = fmtLong(parseD(threadDate)) + ' · ' + msgs.length + ' ' + plural(msgs.length, 'сообщение', 'сообщения', 'сообщений');
    const hasTime = msgs.some((m) => m.time);
    el.threadMessages.innerHTML = msgs.length ? msgs.map((m) => {
      const out = m.direction === 'out';
      const ds = (m.date || threadDate).split('-');
      const dateText = ds.length === 3 ? `${ds[2]}.${ds[1]}.${ds[0]}` : '';
      return `<div class="bubble ${out ? 'out' : 'in'}"><div class="meta">${esc(dateText)} · ${esc(m.time || '—')} · ${esc(m.person || '')}</div>${esc(m.text || '')}</div>`;
    }).join('') : '<div class="thread-empty">Нет сообщений за этот день</div>';
    if (msgs.length && !hasTime) {
      el.threadMessages.insertAdjacentHTML('afterbegin', '<div class="thread-hint">Время в старых VK-выгрузках не сохранилось — только дата и порядок.</div>');
    }
    el.threadPrev.disabled = !findThreadDay(-1);
    el.threadNext.disabled = !findThreadDay(1);
  }

  function openThread(key, dateStr) {
    threadKey = key;
    const i = key.indexOf('|');
    threadPlatform = i >= 0 ? key.slice(0, i) : 'vk';
    threadRaw = i >= 0 ? key.slice(i + 1) : key;
    threadDate = dateStr;
    threadLoaded = threadMsgsOn(dateStr);
    el.threadModal.hidden = false;
    renderThread();
    loadThreadMessages();
  }

  function closeThread() {
    el.threadModal.hidden = true;
    threadKey = null;
    threadDate = null;
    threadLoaded = [];
  }

  // ---------- person profile ----------

  let personData = null;
  let personThreadRefs = [];

  function personIdentityMatches(m, id) {
    const platform = m.platform || 'vk';
    if (platform !== id.platform) return false;
    if (id.platform === 'vk') {
      if (id.thread) return m.thread === id.thread;
      return !id.person || m.person === id.person;
    }
    if (id.thread && m.thread !== id.thread) return false;
    return !id.person || m.person === id.person;
  }

  function renderPerson(data) {
    const p = data.person || {};
    const msgs = data.messages || [];
    personData = data;
    const counts = p.counts || {};
    const firstPhoto = (p.photo_items || [])[0];
    el.personAvatar.innerHTML = firstPhoto
      ? `<img src="/api/photo/${encodeURIComponent(firstPhoto.id)}?size=thumbnail" alt="">`
      : esc((p.name || '?').slice(0, 1).toUpperCase());
    el.personName.textContent = p.name || '—';
    const meta = [];
    if (p.birth_date) meta.push('р. ' + fmtRu(parseD(p.birth_date)));
    if (p.from && p.to) meta.push(fmtRu(parseD(p.from)) + ' — ' + fmtRu(parseD(p.to)));
    if ((p.immich || []).length) meta.push('Immich');
    el.personMeta.textContent = meta.join(' · ');
    const stats = [];
    if (counts.vk) stats.push(`<span class="person-stat"><b>VK</b> ${counts.vk}</span>`);
    if (counts.telegram) stats.push(`<span class="person-stat"><b>Telegram</b> ${counts.telegram}</span>`);
    if (counts.photos) stats.push(`<span class="person-stat"><b>Фото</b> ${counts.photos}</span>`);
    if (!stats.length) stats.push('<span class="person-stat">нет данных</span>');
    el.personStats.innerHTML = stats.join('');

    const photos = p.photo_items || [];
    el.personPhotosBlock.style.display = photos.length ? '' : 'none';
    el.personPhotos.innerHTML = photos.map((ph, i) =>
      `<button type="button" class="person-photo" data-i="${i}" title="${esc(fmtRu(parseD(ph.date)))}">` +
      `<img src="/api/photo/${encodeURIComponent(ph.id)}?size=thumbnail" alt="" loading="lazy"></button>`).join('');

    personThreadRefs = [];
    const seen = new Set();
    const threads = [];
    for (const id of p.identities || []) {
      if (!id.thread) continue;
      const key = `${id.platform}|${id.thread}|${id.person || ''}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const n = personThreadRefs.length;
      personThreadRefs.push(id);
      const label = id.platform === 'vk'
        ? `VK · ${id.thread}`
        : `Telegram · ${id.thread} · ${id.person || ''}`;
      threads.push(`<button type="button" class="person-thread" data-i="${n}">` +
        `<b>${esc(label)}</b><span>${id.count ? id.count + ' ' + plural(id.count, 'сообщение', 'сообщения', 'сообщений') : 'открыть переписку'}</span></button>`);
    }
    el.personThreads.innerHTML = threads.length ? threads.join('') : '<div class="person-loading">Переписок нет</div>';

    el.personMessages.innerHTML = msgs.length ? msgs.slice(0, 40).map((m, i) =>
      `<button type="button" class="person-msg" data-i="${i}">` +
      `<span class="pm-meta">${esc((m.platform || 'vk') === 'telegram' ? 'Telegram' : 'VK')} · ${esc(fmtD(parseD(m.date)))}` +
      `${m.time ? ' · ' + esc(m.time) : ''} · ${esc(m.thread || '')}</span>${esc((m.text || '').slice(0, 180))}</button>`).join('')
      : '<div class="person-loading">Сообщений нет</div>';
  }

  async function openPerson(id) {
    if (story.active) stopStory();
    el.personModal.hidden = false;
    el.personName.textContent = '…';
    el.personMeta.textContent = '';
    el.personStats.innerHTML = '';
    el.personPhotos.innerHTML = '';
    el.personThreads.innerHTML = '<div class="person-loading">Загрузка…</div>';
    el.personMessages.innerHTML = '';
    try {
      const res = await fetch('/api/person/' + encodeURIComponent(id));
      if (!res.ok) throw new Error('HTTP ' + res.status);
      renderPerson(await res.json());
      syncURL();
    } catch (err) {
      el.personThreads.innerHTML = `<div class="person-loading">Ошибка: ${esc(err.message)}</div>`;
    }
  }

  function closePerson() {
    el.personModal.hidden = true;
    personData = null;
    personThreadRefs = [];
    syncURL();
  }

  function openPersonThread(i) {
    const id = personThreadRefs[i];
    if (!id || !personData) return;
    const msgs = personData.messages || [];
    const m = msgs.find((x) => personIdentityMatches(x, id));
    closePerson();
    if (!m) return;
    setSelected(parseD(m.date), { open: true });
    setTimeout(() => openThread((m.platform || 'vk') + '|' + m.thread, m.date), 50);
  }

  function openPersonMessage(i) {
    if (!personData) return;
    const m = (personData.messages || [])[i];
    if (!m) return;
    closePerson();
    setSelected(parseD(m.date), { open: true });
    if (m.thread) setTimeout(() => openThread((m.platform || 'vk') + '|' + m.thread, m.date), 50);
  }

  function openPersonPhoto(i) {
    if (!personData) return;
    const ph = (personData.person.photo_items || [])[i];
    if (!ph) return;
    closePerson();
    setSelected(parseD(ph.date), { open: true });
    const day = state.byDate.get(ph.date);
    setTimeout(() => openLightbox({ id: ph.id, t: '' }, day), 80);
  }

  const moneyHidden = { total: false, spent: false };
  try {
    moneyHidden.total = localStorage.getItem('life.money.total') === '1';
    moneyHidden.spent = localStorage.getItem('life.money.spent') === '1';
  } catch (_) { /* noop */ }

  function toggleMoney(which) {
    moneyHidden[which] = !moneyHidden[which];
    try { localStorage.setItem('life.money.' + which, moneyHidden[which] ? '1' : '0'); } catch (_) { /* noop */ }
    renderHUD();
  }

  // ---------- library ----------

  function bookStatusLabel(s) {
    return { read: 'прочитано', reading: 'читаю', want: 'хочу прочитать' }[s] || 'книга';
  }

  function latestBookDate(b) {
    const dates = (b.dates || []).slice().sort();
    return dates.length ? dates[dates.length - 1] : '';
  }

  function renderLibrary() {
    if (!el.libraryGrid) return;
    const all = (state.ds && state.ds.books) || [];
    const q = (el.librarySearch.value || '').trim().toLowerCase();
    const books = all.filter((b) => !q ||
      (b.title || '').toLowerCase().includes(q) ||
      (b.author || '').toLowerCase().includes(q))
      .slice().sort((a, b) => (latestBookDate(b) || '').localeCompare(latestBookDate(a) || ''));
    el.libraryStats.textContent = `${books.length} из ${all.length}`;
    if (!books.length) {
      el.libraryGrid.innerHTML = '<div class="search-empty">Книг пока нет — добавь первую.</div>';
      return;
    }
    el.libraryGrid.innerHTML = books.map((b) => {
      const dates = (b.dates || []).slice().sort();
      const cover = b.cover
        ? `<img src="/api/photo/${encodeURIComponent(b.cover)}?size=thumbnail" alt="" loading="lazy">`
        : esc((b.title || '?').slice(0, 1).toUpperCase());
      return `<div class="book-card" data-book="${esc(b.id)}">` +
        `<div class="book-cover">${cover}</div>` +
        `<div class="book-body"><div class="book-title">${esc(b.title || 'Без названия')}</div>` +
        `<div class="book-author">${esc(b.author || '')}</div>` +
        `<div class="book-dates">${dates.length ? dates.map((d) =>
          `<button type="button" class="book-date" data-book="${esc(b.id)}" data-date="${esc(d)}">${esc(fmtD(parseD(d)))}</button>`).join('')
          : '<span class="book-date">без даты</span>'}</div>` +
        `<div class="book-status">${esc(bookStatusLabel(b.status))}</div></div></div>`;
    }).join('');
  }

  function openLibrary() {
    location.href = '/books';
  }

  function closeLibrary() {
    el.libraryModal.hidden = true;
    syncURL();
  }

  function openBook(id, date) {
    const b = ((state.ds && state.ds.books) || []).find((x) => x.id === id);
    if (!b) return;
    const d = date || latestBookDate(b);
    if (!d) {
      showToast('У книги нет даты — можно добавить дату в библиотеке');
      return;
    }
    closeLibrary();
    setZoom('month', parseD(d));
    setSelected(parseD(d), { open: true, focus: true });
  }

  async function addBook(e) {
    e.preventDefault();
    const title = el.bookTitle.value.trim();
    if (!title) return;
    const date = el.bookDate.value || '';
    const day = date ? state.byDate.get(date) : null;
    const cover = day && day.photos && day.photos[0] ? day.photos[0].id : '';
    const body = {
      title,
      author: el.bookAuthor.value.trim(),
      date,
      status: el.bookStatus.value,
      note: el.bookNote.value.trim(),
      cover,
    };
    try {
      const res = await fetch('/api/books', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const book = await res.json();
      if (!state.ds.books) state.ds.books = [];
      state.ds.books.push(book);
      for (const d of book.dates || []) {
        const x = state.byDate.get(d);
        if (x) {
          x.books = (x.books || 0) + 1;
          if (!x.book_items) x.book_items = [];
          x.book_items.push({ id: book.id, title: book.title, author: book.author });
        }
      }
      rebuild(false);
      el.bookForm.reset();
      el.bookForm.hidden = true;
      renderLibrary();
      invalidatePeriodOverview();
      if (window.LifeCache) window.LifeCache.clear();
      showToast('Книга добавлена');
    } catch (err) {
      showToast('Не удалось добавить книгу');
    }
  }

  // ---------- statistics ----------

  function statsLabels() {
    const en = LANG === 'en';
    return {
      days: en ? 'Days' : 'Дней', photos: en ? 'Photos' : 'Фото',
      distance: en ? 'Distance' : 'Дистанция', workouts: en ? 'Workouts' : 'Тренировки',
      messages: en ? 'Messages' : 'Сообщения', notes: en ? 'Notes' : 'Заметки',
      blogs: en ? 'Blogs' : 'Блоги', videos: en ? 'Videos' : 'Видео',
      books: en ? 'Books' : 'Книги', people: en ? 'People' : 'Люди',
      trips: en ? 'Trips' : 'Поездки', spend: en ? 'Spent' : 'Потрачено',
      balance: en ? 'Balance' : 'Баланс', cities: en ? 'Cities' : 'Города',
      countries: en ? 'Countries' : 'Страны', period: en ? 'Period' : 'Период',
      selected: en ? 'selected' : 'выбрано', total: en ? 'total' : 'всего',
      year: en ? 'Year' : 'Год', km: en ? 'Km' : 'Км',
      title: en ? 'Statistics' : 'Статистика',
      sub: en ? 'All data and kilometres in one place' : 'Все данные и километры в одном месте',
      byYear: en ? 'By year' : 'По годам',
    };
  }

  function renderStats() {
    const L = statsLabels();
    const days = state.days || [];
    const meta = (state.ds && state.ds.meta) || {};
    const nf = new Intl.NumberFormat(LANG === 'en' ? 'en-GB' : 'ru-RU');
    const sum = days.reduce((a, d) => {
      a.photos += d.photo_count || 0;
      a.selected += (d.photos || []).length;
      a.km += d.distance_km || 0;
      a.workouts += d.workout_count || 0;
      a.messages += (d.messages || 0) + (d.telegram || 0);
      a.notes += d.notes || 0;
      a.blogs += (d.posts || 0) + (d.videos || 0);
      a.videos += d.videos || 0;
      a.books += d.books || 0;
      a.spend += d.spend || 0;
      return a;
    }, { photos: 0, selected: 0, km: 0, workouts: 0, messages: 0, notes: 0, blogs: 0, videos: 0, books: 0, spend: 0 });
    const countries = new Set(days.map((d) => d.country).filter(Boolean));
    const cities = new Set(days.map((d) => d.city).filter(Boolean));
    const last = days[days.length - 1];
    const first = days[0];
    const tile = (k, v, s = '') => `<div class="stats-tile"><div class="k">${esc(k)}</div><div class="v">${esc(v)}</div>${s ? `<div class="s">${esc(s)}</div>` : ''}</div>`;
    const distance = meta.distance_km || sum.km;
    const workouts = meta.workouts_total || sum.workouts;
    const books = (state.ds.books || []).length || sum.books;
    const people = (state.ds.people || []).length;
    const trips = (state.ds.trips || []).length;
    const money = (v) => new Intl.NumberFormat(LANG === 'en' ? 'en-GB' : 'ru-RU', { maximumFractionDigits: 0 }).format(Math.round(v || 0)) + ' ₽';
    const tiles = [
      tile(L.days, nf.format(days.length), first && last ? `${first.date} — ${last.date}` : ''),
      tile(L.photos, nf.format(sum.photos), `${nf.format(sum.selected)} ${L.selected}`),
      tile(L.distance, `${nf.format(Math.round(distance))} km`, `${nf.format(Math.round(meta.workout_km || 0))} km ${L.workouts.toLowerCase()}`),
      tile(L.workouts, nf.format(workouts), `${nf.format(sum.messages)} ${L.messages.toLowerCase()}`),
      tile(L.messages, nf.format(sum.messages)),
      tile(L.notes, nf.format(sum.notes)),
      tile(L.blogs, nf.format(sum.blogs), `${nf.format(sum.videos)} ${L.videos.toLowerCase()}`),
      tile(L.books, nf.format(books)),
      tile(L.people, nf.format(people)),
      tile(L.trips, nf.format(trips)),
      tile(L.spend, money(sum.spend), meta.bank && meta.bank.transactions ? `${nf.format(meta.bank.transactions)} tx` : ''),
      tile(L.balance, last && last.balance != null ? money(last.balance) : '—'),
      tile(L.cities, nf.format(cities.size)),
      tile(L.countries, nf.format(countries.size)),
    ];
    el.statsGrid.innerHTML = tiles.join('');
    el.statsModal.querySelector('h2').textContent = L.title;
    el.statsModal.querySelector('h3').textContent = L.byYear;
    const sub = el.statsModal.querySelector('#statsSub');
    if (sub) sub.textContent = L.sub;
    const byYear = new Map();
    for (const d of days) {
      const y = (d.date || '').slice(0, 4);
      if (!y) continue;
      const a = byYear.get(y) || { photos: 0, km: 0, workouts: 0, messages: 0, blogs: 0, notes: 0, books: 0, spend: 0 };
      a.photos += d.photo_count || 0;
      a.km += d.distance_km || 0;
      a.workouts += d.workout_count || 0;
      a.messages += (d.messages || 0) + (d.telegram || 0);
      a.blogs += (d.posts || 0) + (d.videos || 0);
      a.notes += d.notes || 0;
      a.books += d.books || 0;
      a.spend += d.spend || 0;
      byYear.set(y, a);
    }
    const rows = [...byYear.entries()].sort((a, b) => b[0].localeCompare(a[0]));
    el.statsYears.innerHTML = `<table class="stats-table"><thead><tr><th>${esc(L.year)}</th><th>${esc(L.photos)}</th><th>${esc(L.km)}</th><th>${esc(L.workouts)}</th><th>${esc(L.messages)}</th><th>${esc(L.blogs)}</th><th>${esc(L.notes)}</th><th>${esc(L.books)}</th><th>${esc(L.spend)}</th></tr></thead><tbody>` +
      rows.map(([y, a]) => `<tr><td>${esc(y)}</td><td>${nf.format(a.photos)}</td><td>${nf.format(Math.round(a.km))}</td><td>${nf.format(a.workouts)}</td><td>${nf.format(a.messages)}</td><td>${nf.format(a.blogs)}</td><td>${nf.format(a.notes)}</td><td>${nf.format(a.books)}</td><td>${money(a.spend)}</td></tr>`).join('') +
      '</tbody></table>';
  }

  function openStats() {
    if (story.active) stopStory();
    el.statsModal.hidden = false;
    renderStats();
    el.settingsMenu.classList.remove('open');
    el.settingsBtn.setAttribute('aria-expanded', 'false');
    syncURL();
  }

  function closeStats() {
    el.statsModal.hidden = true;
    syncURL();
  }

  // ---------- story / play mode ----------

  const story = {
    active: false, queue: [], i: 0, paused: false,
    started: 0, elapsed: 0, duration: 5600, raf: 0, token: 0,
  };
  const storyCache = new Map();
  const storyPeopleCache = new Map();
  const storyPrefetched = new Set();

  function hasStory(day) {
    if (!day) return false;
    return !!(day.photo_count || (day.photos && day.photos.length) ||
      (day.message_items && day.message_items.length) || day.messages || day.telegram ||
      (day.note_items && day.note_items.length) || day.notes ||
      (day.transactions && day.transactions.length) || (day.post_items && day.post_items.length) ||
      (day.video_items && day.video_items.length) || day.books || day.workout_count);
  }

  function storyQueue(start) {
    const out = [];
    for (const day of state.days) {
      if (parseD(day.date) < start) continue;
      if (hasStory(day)) out.push(day);
    }
    return out;
  }

  function flyStory(day) {
    if (!state.map) return;
    if (!state.mapReady) {
      clearTimeout(flyStory._t);
      flyStory._t = setTimeout(() => flyStory(day), 400);
      return;
    }
    if (day && typeof day.lon === 'number' && typeof day.lat === 'number') {
      state.map.flyTo({
        center: [day.lon, day.lat],
        zoom: day.city ? 8.2 : 6.2,
        duration: 2400,
        curve: 1.5,
        speed: 0.55,
        easing: (t) => t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2,
      });
    } else {
      state.map.easeTo({ zoom: 2.8, duration: 1400 });
    }
  }

  function storyPhotos(day) {
    return (day.photos || []).slice(0, 7);
  }

  function storyMessageHTML(m) {
    const out = m.direction === 'out';
    return `<button type="button" class="story-msg${out ? ' out' : ''}"` +
      ` data-date="${esc(m.date || '')}" data-thread="${esc(m.thread || '')}" data-platform="${esc(m.platform || 'vk')}">` +
      `<b>${esc(m.person || (out ? 'я' : 'сообщение'))}` +
      ` · ${esc((m.platform || 'vk') === 'telegram' ? 'Telegram' : 'VK')}</b>${esc((m.text || '').slice(0, 240))}</button>`;
  }

  function openStoryMessage(btn) {
    if (!btn) return;
    const date = btn.dataset.date;
    const thread = btn.dataset.thread;
    const platform = btn.dataset.platform || 'vk';
    if (!date) return;
    stopStory();
    setZoom('month', parseD(date));
    setSelected(parseD(date), { open: true, focus: true });
    if (thread) setTimeout(() => openThread(platform + '|' + thread, date), 80);
  }

  async function enrichStoryMessages(day, token) {
    const preview = (day.message_items || []).slice(0, 3);
    if (!preview.length) return;
    const picked = [];
    const seenPeople = new Set();
    for (const m of preview) {
      const key = `${day.date}|${m.platform || 'vk'}|${m.thread || ''}`;
      let arr = storyCache.get(key);
      if (!arr) {
        try {
          const params = new URLSearchParams({
            date: day.date, thread: m.thread || '', platform: m.platform || 'vk',
          });
          const res = await fetch('/api/thread?' + params.toString());
          if (res.ok) {
            const data = await res.json();
            arr = data.messages || [];
            storyCache.set(key, arr);
          }
        } catch (_) { /* keep preview */ }
      }
      const source = (arr && arr.length) ? arr.slice().reverse() : [m];
      for (const x of source) {
        const person = x.person || x.direction || '—';
        if (seenPeople.has(person)) continue;
        seenPeople.add(person);
        picked.push(x);
        if (picked.length >= 4) break;
      }
      if (picked.length >= 4) break;
    }
    if (token !== story.token || !story.active) return;
    const msgs = picked.length ? picked : preview;
    el.storyMessages.innerHTML = msgs.map(storyMessageHTML).join('');
    el.storyMessages.style.display = '';
  }

  function prefetchStoryAhead(index) {
    if (!story.active) return;
    for (let k = 1; k <= 3; k++) {
      const day = story.queue[index + k];
      if (!day) break;
      for (const p of (day.photos || []).slice(0, 7)) {
        const key = 'ph:' + p.id;
        if (storyPrefetched.has(key)) continue;
        if (storyPrefetched.size > 400) storyPrefetched.clear();
        storyPrefetched.add(key);
        const img = new Image();
        img.src = `/api/photo/${encodeURIComponent(p.id)}?size=preview`;
      }
      for (const m of (day.message_items || []).slice(0, 2)) {
        const key = `${day.date}|${m.platform || 'vk'}|${m.thread || ''}`;
        if (storyCache.has(key)) continue;
        const params = new URLSearchParams({ date: day.date, thread: m.thread || '', platform: m.platform || 'vk' });
        fetch('/api/thread?' + params.toString())
          .then((r) => r.ok ? r.json() : null)
          .then((data) => { if (data) storyCache.set(key, data.messages || []); })
          .catch(() => {});
      }
    }
  }

  async function loadStoryPeople(day, token) {
    const photos = storyPhotos(day).slice(0, 7);
    if (!photos.length) { el.storyPeople.textContent = ''; return; }
    const names = [];
    const seen = new Set();
    await Promise.all(photos.map(async (p) => {
      let list = storyPeopleCache.get(p.id);
      if (!list) {
        try {
          const res = await fetch('/api/photo/' + encodeURIComponent(p.id) + '/people');
          if (res.ok) {
            const data = await res.json();
            list = data.names || [];
          }
        } catch (_) { list = []; }
        if (!list) list = [];
        storyPeopleCache.set(p.id, list);
      }
      for (const raw of list) {
        const n = String(raw || '').trim();
        if (n && !seen.has(n)) { seen.add(n); names.push(n); }
      }
    }));
    if (token !== story.token) return;
    el.storyPeople.textContent = names.length ? 'на фото: ' + names.join(', ') : '';
  }

  function renderStory(i) {
    const day = story.queue[i];
    if (!day) { stopStory(); return; }
    const ts = parseD(day.date);
    setSelected(ts, { focus: false, open: false });
    setTimeout(() => { if (story.active && story.queue[story.i] === day) flyStory(day); }, 110);

    const photos = storyPhotos(day);
    const n = Math.min(7, photos.length);
    el.storyCollage.className = 'story-collage' + (n ? ' n' + n : '');
    el.storyCollage.innerHTML = n
      ? photos.map((p, k) =>
          `<img src="/api/photo/${encodeURIComponent(p.id)}?size=preview" alt="" loading="eager"` +
          ` style="animation-delay:${k * 55}ms">`).join('')
      : '<div class="story-no-photo"></div>';

    el.storyEyebrow.textContent = day.trip_title ? 'поездка' : (day.place_kind === 'home' ? 'дом' : 'жизнь');
    el.storyDate.textContent = fmtRu(ts);
    const place = [];
    if (day.place) place.push(day.place);
    if (day.city && day.city !== day.place) place.push(day.city);
    if (day.country) place.push(day.country);
    el.storyPlace.textContent = place.join(' · ');

    const msgs = (day.message_items || []).slice(0, 4);
    el.storyMessages.innerHTML = msgs.map(storyMessageHTML).join('');
    el.storyMessages.style.display = msgs.length ? '' : 'none';

    const ws = (day.workout_items || []).slice(0, 4);
    const hasMove = day.distance_km || ws.length;
    el.storyWorkout.style.display = hasMove ? '' : 'none';
    if (hasMove) {
      const parts = [];
      if (day.distance_km) parts.push(`${Number(day.distance_km).toFixed(1)} км`);
      if (day.workout_minutes) parts.push(`${day.workout_minutes} мин`);
      if (day.workout_count) parts.push(`${day.workout_count} ${plural(day.workout_count, 'тренировка', 'тренировки', 'тренировок')}`);
      const names = ws.map((w) => esc(w.name || w.type)).join(' · ');
      el.storyWorkout.innerHTML = '<b>движение</b>' + esc(parts.join(' · ')) + (names ? '<br>' + names : '');
    }

    const note = (day.note_items || [])[0];
    el.storyNotes.style.display = note ? '' : 'none';
    if (note) {
      el.storyNotes.innerHTML = `<b>${esc(note.title || 'Заметка')}</b>${esc((note.snippet || note.text || '').slice(0, 220))}`;
    }

    const dayBooks = (day.book_items || []).slice(0, 3);
    el.storyBooks.style.display = dayBooks.length ? '' : 'none';
    if (dayBooks.length) {
      el.storyBooks.innerHTML = '<b>читал</b>' + dayBooks.map((b) =>
        esc(b.title || 'Книга') + (b.author ? ' · ' + esc(b.author) : '')).join('<br>');
    }

    const txs = (day.transactions || []).slice(0, 4);
    el.storyReceipt.style.display = txs.length ? '' : 'none';
    if (txs.length) {
      const rub = (t) => typeof t.amount_rub === 'number' ? t.amount_rub : (t.currency === 'RUB' ? (t.amount || 0) : 0);
      const net = txs.reduce((a, t) => a - rub(t), 0);
      el.storyReceipt.innerHTML = txs.map((t) =>
        `<div class="rline"><span>${esc(t.payee || t.category || (t.amount < 0 ? 'поступление' : 'расход'))}</span><span>${esc(txAmount(t))}</span></div>`).join('') +
        `<div class="rline"><span>итого за день</span><span>${net > 0 ? '+' : ''}${esc(money(net))}</span></div>`;
    }

    el.storyProgress.style.transform = 'scaleX(0)';
    el.storyCard.classList.remove('enter');
    void el.storyCard.offsetWidth;
    el.storyCard.classList.add('enter');
    story.token++;
    const token = story.token;
    story.duration = 5200 + Math.min(1800, msgs.length * 260 + (note ? 500 : 0) + txs.length * 120);
    el.storyPeople.textContent = '';
    syncURL();
    if (msgs.length) enrichStoryMessages(day, token);
    loadStoryPeople(day, token);
    prefetchStoryAhead(i);
  }

  function storyTick(now) {
    if (!story.active || story.paused) return;
    story.elapsed = now - story.started;
    const p = Math.min(1, story.elapsed / story.duration);
    el.storyProgress.style.transform = `scaleX(${p})`;
    if (p >= 1) { storyNext(); return; }
    story.raf = requestAnimationFrame(storyTick);
  }

  function startStoryTicker() {
    cancelAnimationFrame(story.raf);
    story.started = performance.now() - story.elapsed;
    story.raf = requestAnimationFrame(storyTick);
  }

  function startStory() {
    if (story.active) { if (story.paused) toggleStory(); return; }
    const queue = storyQueue(state.selected);
    if (!queue.length) { showToast('Дальше нет дней с событиями'); return; }
    story.active = true;
    story.queue = queue;
    story.i = 0;
    story.paused = false;
    story.elapsed = 0;
    el.dayPanel.classList.remove('open');
    el.story.hidden = false;
    el.scrub.hidden = true;
    el.playBtn.textContent = '⏸';
    el.playBtn.title = LANG === 'en' ? 'Pause' : 'Пауза';
    el.storyToggle.textContent = '⏸';
    el.storyToggle.title = LANG === 'en' ? 'Pause' : 'Пауза';
    document.body.classList.add('story-mode');
    renderStory(0);
    startStoryTicker();
    setTimeout(() => { if (state.map) state.map.resize(); }, 80);
  }

  function stopStory() {
    if (!story.active) return;
    story.active = false;
    story.paused = false;
    cancelAnimationFrame(story.raf);
    el.story.hidden = true;
    updateScrub();
    el.playBtn.textContent = '▶';
    el.playBtn.title = LANG === 'en' ? 'Watch life' : 'Смотреть жизнь';
    el.storyToggle.textContent = '⏸';
    el.storyToggle.title = LANG === 'en' ? 'Pause' : 'Пауза';
    document.body.classList.remove('story-mode');
    setTimeout(() => { if (state.map) state.map.resize(); }, 80);
    syncURL();
  }

  function toggleStory() {
    if (!story.active) { startStory(); return; }
    story.paused = !story.paused;
    el.storyToggle.textContent = story.paused ? '▶' : '⏸';
    el.storyToggle.title = LANG === 'en' ? (story.paused ? 'Resume' : 'Pause') : (story.paused ? 'Продолжить' : 'Пауза');
    el.playBtn.textContent = story.paused ? '▶' : '⏸';
    if (story.paused) {
      cancelAnimationFrame(story.raf);
    } else {
      startStoryTicker();
    }
    syncURL();
  }

  function storyNext() {
    if (!story.active) return;
    if (story.i + 1 >= story.queue.length) {
      showToast('Это был весь архив');
      stopStory();
      return;
    }
    story.i++;
    story.elapsed = 0;
    renderStory(story.i);
    if (story.paused) {
      el.storyProgress.style.transform = 'scaleX(0)';
    } else {
      startStoryTicker();
    }
  }

  function storyPrev() {
    if (!story.active || story.i <= 0) return;
    story.i--;
    story.elapsed = 0;
    renderStory(story.i);
    if (story.paused) {
      el.storyProgress.style.transform = 'scaleX(0)';
    } else {
      startStoryTicker();
    }
  }

  let searchKind = 'all';
  let searchTimer = 0;
  let searchData = [];

  function openSearch() {
    if (story.active) stopStory();
    el.searchModal.hidden = false;
    setTimeout(() => el.searchInput.focus(), 30);
    if (el.searchInput.value.trim().length >= 2) runSearch();
    syncURL();
  }

  function closeSearch() {
    el.searchModal.hidden = true;
    syncURL();
  }

  function searchKindLabel(k) {
    return { person: 'человек', message: 'сообщение', note: 'заметка', post: 'блог', video: 'блог', transaction: 'трата' }[k] || k;
  }

  function renderSearchResults(data) {
    searchData = data.results || [];
    const q = el.searchInput.value.trim();
    el.searchMeta.textContent = q ? `${searchData.length} результатов · ${q}` : 'Введите минимум 2 символа';
    if (!searchData.length) {
      el.searchResults.innerHTML = q ? '<div class="search-empty">Ничего не найдено</div>' : '';
      return;
    }
    el.searchResults.innerHTML = searchData.map((r, i) => {
      const date = r.date ? fmtRu(parseD(r.date)) : '';
      return `<button type="button" class="search-hit" data-i="${i}">
        <span class="search-kind">${esc(searchKindLabel(r.kind))}</span>
        <span class="search-title">${esc(r.title || r.person || '—')}</span>
        <span class="search-date">${esc(date)}${r.time ? ' · ' + esc(r.time) : ''}</span>
        <span class="search-snippet">${esc(r.snippet || '')}</span>
      </button>`;
    }).join('');
  }

  async function runSearch() {
    const q = el.searchInput.value.trim();
    if (q.length < 2) {
      el.searchResults.innerHTML = '';
      el.searchMeta.textContent = 'Введите минимум 2 символа';
      return;
    }
    const params = new URLSearchParams({ q, kind: searchKind, limit: '80' });
    try {
      const res = await fetch('/api/search?' + params.toString());
      if (!res.ok) throw new Error('HTTP ' + res.status);
      renderSearchResults(await res.json());
      syncURL();
    } catch (err) {
      el.searchMeta.textContent = 'Ошибка поиска: ' + err.message;
    }
  }

  function onSearchHit(i) {
    const r = searchData[i];
    if (!r) return;
    if (r.kind === 'person') {
      closeSearch();
      openPerson(r.id);
      return;
    }
    closeSearch();
    setSelected(parseD(r.date), { open: true });
    if (r.kind === 'message' && r.thread) {
      const key = (r.platform || 'vk') + '|' + r.thread;
      setTimeout(() => openThread(key, r.date), 50);
    } else if (r.kind === 'video' && r.url) {
      window.open(r.url, '_blank', 'noopener');
    } else if (r.kind === 'note') {
      const n = noteById(r.id);
      if (n) setTimeout(() => openNoteModal(n), 50);
    }
  }

  function zoomToSelected() {
    const day = dayFor(state.selected);
    if (state.map && day && typeof day.lon === 'number' && typeof day.lat === 'number') {
      state.map.flyTo({ center: [day.lon, day.lat], zoom: 11, duration: 700 });
    }
  }

  function openLightbox(photo, day) {
    const dt = day && day.date ? parseD(day.date) : state.selected;
    const base = [fmtRu(dt), photo.t, day && day.city ? day.city : ''].filter(Boolean).join(' · ');
    el.lightboxImg.src = `/api/photo/${encodeURIComponent(photo.id)}?size=preview`;
    el.lightboxImg.alt = `${fmtD(dt)} ${photo.t || ''}`;
    el.lightboxCap.textContent = base;
    el.lightbox.hidden = false;
    (async () => {
      try {
        let names = storyPeopleCache.get(photo.id);
        if (!names) {
          const res = await fetch('/api/photo/' + encodeURIComponent(photo.id) + '/people');
          if (!res.ok) return;
          const data = await res.json();
          names = data.names || [];
          storyPeopleCache.set(photo.id, names);
        }
        if (!el.lightbox.hidden && el.lightboxImg.src.includes(photo.id) && names && names.length) {
          el.lightboxCap.textContent = base + ' · на фото: ' + names.join(', ');
        }
      } catch (_) { /* noop */ }
    })();
  }

  function closeLightbox() {
    el.lightbox.hidden = true;
    el.lightboxImg.src = '';
  }

  // ---------- chrome ----------

  function updateChrome() {
    document.querySelectorAll('#zooms button').forEach((b) => {
      b.classList.toggle('active', b.dataset.zoom === state.range.zoom);
    });
    const { from, to, zoom } = state.range;
    let label = '';
    if (zoom === 'life') {
      label = `${dateParts(from).y} — ${LANG === 'en' ? 'now' : 'сейчас'}`;
    } else if (zoom === 'year10') {
      label = `${dateParts(from).y} — ${dateParts(to - 1).y} · 10 лет`;
    } else if (zoom === 'year3') {
      label = `${dateParts(from).y} — ${dateParts(to - 1).y} · 3 года`;
    } else if (zoom === 'year') {
      label = String(dateParts(from).y);
    } else if (zoom === 'quarter') {
      label = `${'I II III IV'.split(' ')[Math.floor(dateParts(from).m / 3)]} кв. ${dateParts(from).y}`;
    } else if (zoom === 'month') {
      label = `${MONTHS[dateParts(from).m]} ${dateParts(from).y}`;
    } else if (zoom === 'week') {
      label = `${fmtDayMonth(from)} — ${fmtDayMonth(to - DAY)}`;
    } else {
      label = fmtRu(from);
    }
    el.rangeLabel.textContent = label;
    if (el.collapsedRange) el.collapsedRange.textContent = label;
    if (el.periodSummary) {
      if (zoom === 'day') {
        el.periodSummary.innerHTML = '';
      } else {
        const sum = state.stats.reduce((a, s) => {
          a.photos += s.photos || 0;
          a.spend += s.spend || 0;
          a.messages += s.messages || 0;
          a.notes += s.notes || 0;
          a.blogs += s.blogs || 0;
          a.books += s.books || 0;
          a.km += s.km || 0;
          return a;
        }, { photos: 0, spend: 0, messages: 0, notes: 0, blogs: 0, books: 0, km: 0 });
        const nf = new Intl.NumberFormat('ru-RU');
        const bits = [];
        if (zoom === 'year') bits.push('<b>12 месяцев</b>');
        else if (zoom === 'quarter') bits.push('<b>квартал</b>');
        else if (zoom === 'month') {
          const days = Math.round((to - from) / DAY);
          bits.push('<b>' + days + ' ' + plural(days, 'день', 'дня', 'дней') + '</b>');
        }
        else if (zoom === 'week') bits.push('<b>7 дней</b>');
        else if (zoom === 'year3') bits.push('<b>3 года</b>');
        else if (zoom === 'year10') bits.push('<b>10 лет</b>');
        else bits.push('<b>весь архив</b>');
        bits.push(`<span><b>${nf.format(sum.photos)}</b> фото</span>`);
        if (sum.spend) bits.push(`<span><b>${moneyShort(sum.spend)}</b> ₽</span>`);
        if (sum.messages) bits.push(`<span><b>${nf.format(sum.messages)}</b> ${plural(sum.messages, 'сообщение', 'сообщения', 'сообщений')}</span>`);
        if (sum.notes) bits.push(`<span><b>${nf.format(sum.notes)}</b> ${plural(sum.notes, 'заметка', 'заметки', 'заметок')}</span>`);
        if (sum.blogs) bits.push(`<span><b>${nf.format(sum.blogs)}</b> ${plural(sum.blogs, 'блог', 'блога', 'блогов')}</span>`);
        if (sum.books) bits.push(`<span><b>${nf.format(sum.books)}</b> ${plural(sum.books, 'книга', 'книги', 'книг')}</span>`);
        if (sum.km) bits.push(`<span><b>${sum.km.toFixed(1)}</b> км</span>`);
        el.periodSummary.innerHTML = bits.join('');
      }
    }
    updateScrub();
  }

  function layoutLegend() {
    if (!el.legend || !el.legendMore) return;
    el.legend.classList.toggle('expanded', state.legendExpanded);
    el.legendMore.textContent = state.legendExpanded ? '×' : '…';
    if (state.legendExpanded) {
      el.legendMore.hidden = false;
      el.legend.classList.remove('has-more');
      return;
    }
    el.legend.classList.remove('has-more');
    el.legendMore.hidden = true;
    setTimeout(() => {
      const over = el.legend.scrollWidth > el.legend.clientWidth + 1;
      el.legend.classList.toggle('has-more', over);
      el.legendMore.hidden = !over;
    }, 0);
  }

  function syncURL(force = false) {
    if (!force) {
      clearTimeout(syncURL._t);
      syncURL._t = setTimeout(() => syncURL(true), 80);
      return;
    }
    if (!state.ds) return;
    const p = new URLSearchParams();
    p.set('date', fmtD(state.selected));
    if (state.range.zoom !== 'life') p.set('zoom', state.range.zoom);
    if (state.panelMode !== 'day') p.set('view', state.panelMode);
    const q = el.searchInput ? el.searchInput.value.trim() : '';
    if (el.searchModal && !el.searchModal.hidden && q.length >= 2) {
      p.set('q', q);
      if (searchKind !== 'all') p.set('kind', searchKind);
    }
    if (personData && personData.person && personData.person.id && el.personModal && !el.personModal.hidden) {
      p.set('person', personData.person.id);
    }
    if (state.activePlace) p.set('place', state.activePlace);
    if (story.active) p.set('play', '1');
    if (el.libraryModal && !el.libraryModal.hidden) p.set('library', '1');
    if (el.statsModal && !el.statsModal.hidden) p.set('stats', '1');
    const qs = p.toString();
    try { history.replaceState(null, '', location.pathname + (qs ? '?' + qs : '')); } catch (_) { /* noop */ }
  }

  function showToast(text) {
    if (!el.toast) return;
    el.toast.textContent = text;
    el.toast.hidden = false;
    requestAnimationFrame(() => el.toast.classList.add('show'));
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => {
      el.toast.classList.remove('show');
      setTimeout(() => { el.toast.hidden = true; }, 220);
    }, 1800);
  }

  function applyBootParams() {
    const p = state.bootParams || new URLSearchParams();
    const date = p.get('date') || '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      const ts = parseD(date);
      if (Number.isFinite(ts)) setSelected(clamp(ts), { open: true, focus: true });
    }
    const q = p.get('q') || '';
    if (q.length >= 2) {
      el.searchInput.value = q;
      const kind = p.get('kind') || 'all';
      if (['all', 'people', 'messages', 'telegram', 'notes', 'posts', 'youtube', 'blogs', 'transactions'].includes(kind)) {
        searchKind = kind;
        [...el.searchFilters.querySelectorAll('button')].forEach((x) => x.classList.toggle('active', x.dataset.kind === kind));
      }
      openSearch();
      runSearch();
    }
    const person = p.get('person') || '';
    if (person) openPerson(person);
    const place = p.get('place') || '';
    if (place) selectPlace(place, { date });
    if (p.get('play') === '1') startStory();
    if (p.get('library') === '1') { location.replace('/books'); return; }
    if (p.get('stats') === '1') openStats();
    syncURL(true);
  }

  // ---------- bottom scrubber ----------

  function scrubProgress() {
    const { from, to } = state.range;
    return Math.max(0, Math.min(1, (state.selected - from) / Math.max(1, to - from)));
  }

  function updateScrub() {
    if (!el.scrub) return;
    el.scrub.style.setProperty('--p', scrubProgress().toFixed(5));
    if (el.scrubLabel) {
      const p = scrubProgress();
      el.scrubLabel.textContent = p > 0.995 ? fmtRu(state.selected) : fmtDayMonth(state.selected) + ' ' + dateParts(state.selected).y;
    }
    const show = !!state.scrubExpanded && !story.active;
    el.scrub.hidden = !show;
    if (el.scrubToggle) {
      el.scrubToggle.classList.toggle('active', show);
      el.scrubToggle.setAttribute('aria-expanded', String(show));
    }
  }

  function scrubPreview(day) {
    if (!el.scrubPreview) return;
    if (!day) { el.scrubPreview.hidden = true; return; }
    el.scrubPhotos.innerHTML = ((day.photos || []).slice(0, 3)).map((p) =>
      `<img src="/api/photo/${encodeURIComponent(p.id)}?size=thumbnail" alt="" loading="lazy">`).join('');
    el.scrubDate.textContent = fmtLong(parseD(day.date));
    const m = (day.message_items || [])[0];
    const text = m ? `${m.person || 'сообщение'}: ${(m.text || '').slice(0, 90)}`
      : (day.place || day.city || day.country || 'день без текста');
    el.scrubText.textContent = text;
    el.scrubPreview.hidden = false;
    el.scrub.classList.add('has-preview');
    clearTimeout(scrubPreview._t);
    scrubPreview._t = setTimeout(() => { el.scrubPreview.hidden = true; el.scrub.classList.remove('has-preview'); }, 1600);
  }

  const prefetched = new Set();

  function prefetchAhead(ts) {
    let days = 0;
    for (const d of state.days) {
      if (parseD(d.date) <= ts) continue;
      if (!d.photos || !d.photos.length) continue;
      for (const p of d.photos.slice(0, 5)) {
        if (prefetched.has(p.id)) continue;
        if (prefetched.size > 600) prefetched.clear();
        prefetched.add(p.id);
        const img = new Image();
        img.src = `/api/photo/${encodeURIComponent(p.id)}?size=thumb`;
      }
      days++;
      if (days >= 4) break;
    }
  }

  function scrubTo(ts) {
    ts = Math.max(state.range.from, Math.min(state.range.to - DAY, ts));
    setSelected(ts, { focus: false, open: false });
    const day = dayFor(ts);
    scrubPreview(day);
    prefetchAhead(ts);
    if (state.map && state.mapReady && day && typeof day.lon === 'number' && typeof day.lat === 'number') {
      state.map.easeTo({
        center: [day.lon, day.lat],
        zoom: Math.max(5.4, Math.min(8.2, state.map.getZoom())),
        duration: 420,
        easing: (t) => 1 - Math.pow(1 - t, 3),
      });
    }
  }

  function bindScrub() {
    if (!el.scrubTrack) return;
    let dragging = false;
    const vertical = () => window.matchMedia('(max-width: 860px)').matches;
    const move = (e) => {
      const r = el.scrubTrack.getBoundingClientRect();
      const p = vertical()
        ? (e.clientY - r.top) / Math.max(1, r.height)
        : (e.clientX - r.left) / Math.max(1, r.width);
      const q = Math.max(0, Math.min(1, p));
      const { from, to } = state.range;
      scrubTo(from + q * (to - from));
    };
    el.scrubTrack.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      dragging = true;
      try { el.scrubTrack.setPointerCapture(e.pointerId); } catch (_) { /* noop */ }
      move(e);
    });
    el.scrubTrack.addEventListener('pointermove', (e) => { if (dragging) move(e); });
    const end = () => { dragging = false; };
    el.scrubTrack.addEventListener('pointerup', end);
    el.scrubTrack.addEventListener('pointercancel', end);
    el.scrubTrack.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight' && e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
      e.preventDefault();
      const dir = (e.key === 'ArrowRight' || e.key === 'ArrowDown') ? 1 : -1;
      const span = state.range.to - state.range.from;
      scrubTo(state.selected + dir * Math.max(DAY, span / 80));
    });
    updateScrub();
  }

  function setScrubExpanded(open) {
    state.scrubExpanded = !!open;
    updateScrub();
    if (state.scrubExpanded) { scrubPreview(dayFor(state.selected)); prefetchAhead(state.selected); }
  }

  function applyCollapsed(collapsed, save = true) {
    state.collapsed = !!collapsed;
    if (el.app) el.app.classList.toggle('timeline-collapsed', state.collapsed);
    const tl = document.getElementById('timeline');
    if (tl) tl.classList.toggle('collapsed', state.collapsed);
    if (el.timelineToggle) {
      el.timelineToggle.textContent = state.collapsed ? '⌃' : '⌄';
      el.timelineToggle.setAttribute('aria-expanded', String(!state.collapsed));
      el.timelineToggle.setAttribute('aria-label', state.collapsed ? 'Развернуть таймлайн' : 'Свернуть таймлайн');
    }
    if (el.bottomSelect) el.bottomSelect.value = state.collapsed ? '0' : '1';
    if (save) {
      try { localStorage.setItem('life.timelineCollapsed', state.collapsed ? '1' : '0'); } catch (_) { /* noop */ }
    }
    if (!state.collapsed) {
      requestAnimationFrame(() => {
        setAppHeight();
        drawTimeline();
        layoutLegend();
        positionSettingsMenu();
        if (state.map) state.map.resize();
      });
    } else if (state.map) {
      setTimeout(() => state.map.resize(), 40);
    }
  }

  // ---------- map ----------

  function emptyFC() {
    return { type: 'FeatureCollection', features: [] };
  }

  function placesFC() {
    return {
      type: 'FeatureCollection',
      features: (state.ds.places || []).map((p) => ({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [p.lon, p.lat] },
        properties: { id: p.id, name: p.name, kind: p.kind },
      })),
    };
  }

  function mapTheme() {
    return document.documentElement.dataset.theme || 'dark';
  }

  function mapStyleURL() {
    const t = mapTheme();
    return (t === 'light' || t === 'coffee')
      ? 'https://tiles.openfreemap.org/styles/positron'
      : 'https://tiles.openfreemap.org/styles/dark';
  }

  function mapColors() {
    const t = mapTheme();
    if (t === 'light' || t === 'coffee') {
      return { stroke: '#ffffff', place: '#1f2937', text: '#334155', halo: '#ffffff' };
    }
    return { stroke: '#0b0e14', place: '#f8fafc', text: '#c7d2e4', halo: '#0b0e14' };
  }

  let mapFitOnLoad = true;

  function initMap() {
    if (!window.maplibregl) return;
    let map;
    const mc = mapColors();
    const view = state.mapView || { center: [30.3, 55.0], zoom: 2.6 };
    try {
      map = new maplibregl.Map({
        container: 'map',
        style: mapStyleURL(),
        center: view.center,
        zoom: view.zoom,
        minZoom: 1,
        maxZoom: 16,
        attributionControl: false,
        dragRotate: false,
        pitchWithRotate: false,
      });
    } catch (e) {
      console.warn('map unavailable', e);
      return;
    }
    state.map = map;
    map.on('moveend', () => {
      const c = map.getCenter();
      state.mapView = { center: [c.lng, c.lat], zoom: map.getZoom() };
    });
    map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-right');
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-left');
    map.on('error', (e) => {
      if (e && e.error) console.warn('map error', e.error.message || e.error);
    });
    map.on('load', () => {
      state.mapReady = true;
      map.addSource('range', { type: 'geojson', data: emptyFC() });
      map.addLayer({
        id: 'range-dots',
        type: 'circle',
        source: 'range',
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 2, 2.2, 8, 5.5],
          'circle-color': ['match', ['get', 'kind'], 'trip', themeColorForMap('--trip', '#c4a7f5'), 'home', themeColorForMap('--photo', '#8bb8f8'), themeColorForMap('--spend', '#f29e6b')],
          'circle-opacity': 0.72,
          'circle-stroke-width': 1,
          'circle-stroke-color': mc.stroke,
        },
      });
      map.addSource('places', { type: 'geojson', data: placesFC() });
      map.addLayer({
        id: 'place-dots',
        type: 'circle',
        source: 'places',
        paint: {
          'circle-radius': 4,
          'circle-color': mc.place,
          'circle-opacity': 0.85,
          'circle-stroke-width': 1.5,
          'circle-stroke-color': mc.stroke,
        },
      });
      map.addLayer({
        id: 'place-labels',
        type: 'symbol',
        source: 'places',
        layout: {
          'text-field': ['get', 'name'],
          'text-font': ['Noto Sans Regular'],
          'text-size': 11,
          'text-offset': [0, 1.1],
          'text-anchor': 'top',
          'text-allow-overlap': false,
        },
        paint: {
          'text-color': mc.text,
          'text-halo-color': mc.halo,
          'text-halo-width': 1.4,
        },
      });
      map.addSource('selected', { type: 'geojson', data: emptyFC() });
      map.addLayer({
        id: 'selected-halo',
        type: 'circle',
        source: 'selected',
        paint: { 'circle-radius': 18, 'circle-color': '#c4b5fd', 'circle-opacity': 0.18 },
      });
      map.addLayer({
        id: 'selected-dot',
        type: 'circle',
        source: 'selected',
        paint: {
          'circle-radius': 6,
          'circle-color': '#ffffff',
          'circle-stroke-width': 2,
          'circle-stroke-color': '#c4b5fd',
        },
      });
      map.on('click', 'range-dots', (e) => {
        const f = e.features && e.features[0];
        if (!f) return;
        setSelected(parseD(f.properties.date), { focus: true, open: true });
      });
      map.on('click', 'place-dots', (e) => {
        const f = e.features && e.features[0];
        if (f && f.properties.id) selectPlace(f.properties.id);
      });
      map.on('click', 'place-labels', (e) => {
        const f = e.features && e.features[0];
        if (f && f.properties.id) selectPlace(f.properties.id);
      });
      map.on('mouseenter', 'range-dots', () => { map.getCanvas().style.cursor = 'pointer'; });
      map.on('mouseleave', 'range-dots', () => { map.getCanvas().style.cursor = ''; });
      map.on('mouseenter', 'place-dots', () => { map.getCanvas().style.cursor = 'pointer'; });
      map.on('mouseleave', 'place-dots', () => { map.getCanvas().style.cursor = ''; });
      updateMap(mapFitOnLoad, false);
      mapFitOnLoad = true;
      setTimeout(() => { map.resize(); map.triggerRepaint(); }, 120);
    });
  }

  function themeColorForMap(name, fallback) {
    const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    return value || fallback;
  }

  function reloadMapForTheme() {
    if (!state.map) return;
    const c = state.map.getCenter();
    state.mapView = { center: [c.lng, c.lat], zoom: state.map.getZoom() };
    mapFitOnLoad = false;
    state.mapReady = false;
    state.map.remove();
    state.map = null;
    initMap();
  }

  function updateMap(fit, focus) {
    const map = state.map;
    if (!map || !state.mapReady) return;
    const { from, to } = state.range;
    const all = [];
    for (const d of state.days) {
      if (typeof d.lat !== 'number' || typeof d.lon !== 'number') continue;
      const t = parseD(d.date);
      if (t < from || t >= to) continue;
      all.push({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [d.lon, d.lat] },
        properties: {
          date: d.date,
          trip: !!d.trip_id,
          kind: d.trip_id ? 'trip' : (['home', 'rent', 'dacha'].includes(d.place_kind) ? 'home' : 'other'),
          photos: d.photo_count || 0,
        },
      });
    }
    let features = all;
    if (all.length > 800) {
      const step = Math.ceil(all.length / 800);
      features = all.filter((f, i) => i % step === 0 || f.properties.trip);
      if (features.length > 1400) features = features.slice(0, 1400);
    }
    const src = map.getSource('range');
    if (src) src.setData({ type: 'FeatureCollection', features });

    const day = dayFor(state.selected);
    const sel = day && typeof day.lat === 'number' && typeof day.lon === 'number'
      ? {
          type: 'FeatureCollection',
          features: [{
            type: 'Feature',
            geometry: { type: 'Point', coordinates: [day.lon, day.lat] },
            properties: { date: day.date },
          }],
        }
      : emptyFC();
    const ssrc = map.getSource('selected');
    if (ssrc) ssrc.setData(sel);

    if (fit) {
      const pts = features.map((f) => f.geometry.coordinates);
      if (day && typeof day.lon === 'number') pts.push([day.lon, day.lat]);
      if (pts.length) {
        if (pts.length === 1) {
          map.flyTo({ center: pts[0], zoom: 3.5, duration: 500 });
        } else {
          let minLon = pts[0][0], maxLon = pts[0][0], minLat = pts[0][1], maxLat = pts[0][1];
          for (const [lon, lat] of pts) {
            minLon = Math.min(minLon, lon); maxLon = Math.max(maxLon, lon);
            minLat = Math.min(minLat, lat); maxLat = Math.max(maxLat, lat);
          }
          map.fitBounds([[minLon, minLat], [maxLon, maxLat]], {
            padding: { top: 120, bottom: 40, left: 50, right: 50 },
            maxZoom: 9,
            duration: 600,
          });
        }
      }
    }
    if (focus && day && typeof day.lon === 'number') {
      map.flyTo({ center: [day.lon, day.lat], zoom: 6.2, duration: 650 });
    }
  }

  function placeById(id) {
    return (state.ds.places || []).find((p) => p.id === id) || null;
  }

  function selectPlace(id, opts = {}) {
    const p = placeById(id);
    if (!p) return;
    if (story.active) stopStory();
    state.activePlace = id;
    let day = null;
    for (let i = state.days.length - 1; i >= 0; i--) {
      const d = state.days[i];
      if (d.place_id === id || d.place === p.name) { day = d; break; }
    }
    if (opts.date && /^\d{4}-\d{2}-\d{2}$/.test(opts.date)) {
      setSelected(parseD(opts.date), { focus: false, open: true });
    } else if (day) {
      setSelected(parseD(day.date), { focus: false, open: true });
    }
    if (state.map && state.mapReady) {
      state.map.flyTo({ center: [p.lon, p.lat], zoom: 11, duration: 900 });
    } else {
      setTimeout(() => {
        if (state.map && state.mapReady) state.map.flyTo({ center: [p.lon, p.lat], zoom: 11, duration: 700 });
      }, 900);
    }
    syncURL();
  }


  // ---------- year / month overview ----------

  function periodLimitsDefault() {
    return { photos: 18, notes: 10, messages: 10, books: 12, music: 4, posts: 5, txs: 8, workouts: 5, places: 12 };
  }

  function periodBounds(mode, ts) {
    const p = dateParts(ts);
    if (mode === 'month') {
      return {
        mode, from: Date.UTC(p.y, p.m, 1), to: Date.UTC(p.y, p.m + 1, 1),
        label: `${MONTHS_NOM[p.m]} ${p.y}`, key: `month:${p.y}-${p.m}`,
      };
    }
    return {
      mode: 'year', from: Date.UTC(p.y, 0, 1), to: Date.UTC(p.y + 1, 0, 1),
      label: String(p.y), key: `year:${p.y}`,
    };
  }

  function buildPeriodData(bounds) {
    const fromStr = fmtD(bounds.from);
    const toStr = fmtD(bounds.to);
    const data = {
      kind: bounds.mode, label: bounds.label, key: bounds.key,
      days: 0, photoTotal: 0, messageTotal: 0, noteTotal: 0,
      spend: 0, income: 0, km: 0, workoutCount: 0, workoutKm: 0, workoutMin: 0,
      photos: [], notes: [], books: new Map(), music: [], posts: [], videos: [],
      txs: [], workouts: [], messages: new Map(), cities: new Map(), countries: new Map(), trips: new Set(),
    };
    for (const d of state.days) {
      if (d.date < fromStr || d.date >= toStr) continue;
      data.days += 1;
      data.photoTotal += d.photo_count || 0;
      data.messageTotal += (d.messages || 0) + (d.telegram || 0);
      data.noteTotal += d.notes || (d.note_items || []).length;
      data.spend += d.spend || 0;
      data.income += d.income || 0;
      data.km += d.distance_km || 0;
      data.workoutCount += d.workout_count || 0;
      data.workoutKm += d.workout_km || 0;
      data.workoutMin += d.workout_minutes || 0;
      for (const p of d.photos || []) data.photos.push({ p, day: d });
      for (const n of d.note_items || []) data.notes.push(n);
      for (const b of d.book_items || []) data.books.set(b.id, b);
      for (const p of d.post_items || []) data.posts.push({ ...p, date: d.date });
      for (const v of d.video_items || []) data.videos.push({ ...v, date: d.date });
      for (const t of d.transactions || []) data.txs.push({ ...t, date: d.date });
      for (const w of d.workout_items || []) data.workouts.push({ ...w, date: w.date || d.date });
      if (d.city) data.cities.set(d.city, (data.cities.get(d.city) || 0) + 1);
      if (d.country) data.countries.set(d.country, (data.countries.get(d.country) || 0) + 1);
      if (d.trip_title) data.trips.add(d.trip_title);

      const counts = d.thread_counts || {};
      const byThread = new Map();
      for (const m of d.message_items || []) {
        const key = (m.platform || 'vk') + '|' + (m.thread || m.person || '—');
        if (!byThread.has(key)) byThread.set(key, []);
        byThread.get(key).push(m);
      }
      for (const [key, arr] of byThread) {
        let g = data.messages.get(key);
        if (!g) { g = { key, count: 0, last: null, date: '' }; data.messages.set(key, g); }
        g.count += counts[key] || arr.length;
        g.last = arr[arr.length - 1];
        if (!g.date || d.date > g.date) g.date = d.date;
      }
    }
    for (const ev of state.ds.music || []) {
      const ds = ev.date || ev.day || '';
      if (ds >= fromStr && ds < toStr) data.music.push(ev);
    }
    data.photos.reverse();
    data.notes.sort((a, b) => String(b.created || '').localeCompare(String(a.created || '')));
    data.books = [...data.books.values()].sort((a, b) => String(a.title || '').localeCompare(String(b.title || ''), LANG === 'ru' ? 'ru' : 'en'));
    data.music.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
    data.messages = [...data.messages.values()].sort((a, b) => b.count - a.count || String(b.date).localeCompare(String(a.date)));
    data.posts.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
    data.videos.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
    data.txs.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
    data.workouts.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
    data.trips = [...data.trips];
    return data;
  }

  function periodMoreButton(key, total, limit) {
    if (!total || total <= limit) return '';
    const label = LANG === 'en' ? 'Show more' : 'Показать ещё';
    return `<button type="button" class="year-more" data-year-more="${key}">${label}</button>`;
  }

  function periodSection(title, count, body, more) {
    if (!body) return '';
    const c = count == null ? '' : ` <b>${esc(String(count))}</b>`;
    return `<section class="year-section"><h3>${esc(title)}${c}</h3>${body}${more || ''}</section>`;
  }

  function paintPeriodOverview() {
    const data = state.periodData;
    if (!data) return;
    const lim = state.periodLimits || (state.periodLimits = periodLimitsDefault());
    const nf = new Intl.NumberFormat(LANG === 'en' ? 'en-GB' : 'ru-RU');
    const isMonth = data.kind === 'month';
    el.dayDate.textContent = data.label;
    el.daySub.textContent = isMonth
      ? `${LANG === 'en' ? 'Month' : 'Месяц'} · ${data.days} ${LANG === 'en' ? 'days' : 'дней'} · ${nf.format(data.photoTotal)} ${LANG === 'en' ? 'photos' : 'фото'}`
      : `${LANG === 'en' ? 'Year' : 'Год'} · ${data.days} ${LANG === 'en' ? 'days' : 'дней'} · ${nf.format(data.photoTotal)} ${LANG === 'en' ? 'photos' : 'фото'}`;

    const nav = `<div class="period-nav"><button type="button" data-period-shift="-1" aria-label="${LANG === 'en' ? 'Previous' : 'Предыдущий'}">‹</button>` +
      `<span>${esc(data.label)}</span>` +
      `<button type="button" data-period-shift="1" aria-label="${LANG === 'en' ? 'Next' : 'Следующий'}">›</button></div>`;

    const cards = [];
    const card = (k, v) => cards.push(`<div class="stat"><div class="k">${esc(k)}</div><div class="v">${v}</div></div>`);
    if (data.days) card(LANG === 'en' ? 'Days' : 'Дней', nf.format(data.days));
    if (data.photoTotal) card(LANG === 'en' ? 'Photos' : 'Фото', nf.format(data.photoTotal));
    if (data.messageTotal) card(LANG === 'en' ? 'Messages' : 'Сообщения', nf.format(data.messageTotal));
    if (data.noteTotal) card(LANG === 'en' ? 'Notes' : 'Заметки', nf.format(data.noteTotal));
    if (data.books.length) card(LANG === 'en' ? 'Books' : 'Книги', nf.format(data.books.length));
    if (data.music.length) card(LANG === 'en' ? 'Music' : 'Музыка', nf.format(data.music.length));
    if (data.posts.length + data.videos.length) card(LANG === 'en' ? 'Blogs' : 'Блоги', nf.format(data.posts.length + data.videos.length));
    if (data.km) card(LANG === 'en' ? 'Distance' : 'КМ', `${nf.format(Math.round(data.km))} km`);
    if (data.spend) card(LANG === 'en' ? 'Spending' : 'Траты', money(data.spend));
    if (data.workoutCount) card(LANG === 'en' ? 'Workouts' : 'Тренировки', nf.format(data.workoutCount));
    if (data.cities.size) card(LANG === 'en' ? 'Cities' : 'Города', nf.format(data.cities.size));
    if (data.countries.size) card(LANG === 'en' ? 'Countries' : 'Страны', nf.format(data.countries.size));

    const parts = [nav, `<div class="stats">${cards.join('')}</div>`];

    if (data.photos.length) {
      const shown = data.photos.slice(0, lim.photos);
      const body = `<div class="year-photos">${shown.map((item, i) =>
        `<figure class="photo" data-yphoto="${i}"><img loading="lazy" decoding="async" src="/api/photo/${encodeURIComponent(item.p.id)}?size=thumb" alt="">` +
        `<figcaption>${esc(item.p.t || item.day.date)}${item.p.city ? ' · ' + esc(item.p.city) : ''}</figcaption></figure>`).join('')}</div>`;
      parts.push(periodSection(LANG === 'en' ? 'Photos' : 'Фото', data.photos.length, body, periodMoreButton('photos', data.photos.length, lim.photos)));
    }

    if (data.books.length) {
      const shown = data.books.slice(0, lim.books);
      const body = `<div class="year-books">${shown.map((b) =>
        `<a class="year-book" href="/books?book=${encodeURIComponent(b.id)}">` +
        `<span class="year-book-title">${esc(b.title || '')}</span>` +
        `<span class="year-book-author">${esc(b.author || '')}</span></a>`).join('')}</div>`;
      parts.push(periodSection(LANG === 'en' ? 'Books' : 'Книги', data.books.length, body, periodMoreButton('books', data.books.length, lim.books)));
    }

    if (data.music.length) {
      const shown = data.music.slice(0, lim.music);
      const body = shown.map((ev, i) => {
        const meta = [ev.artist, ev.date, ev.tracks && ev.tracks.length ? `${ev.tracks.length} ${LANG === 'en' ? 'tracks' : 'треков'}` : ''].filter(Boolean).join(' · ');
        return `<button type="button" class="year-music-item" data-ymusic="${i}"><b>${esc(ev.title || ev.album || (LANG === 'en' ? 'Music' : 'Музыка'))}</b><small>${esc(meta)}</small></button>`;
      }).join('');
      parts.push(periodSection(LANG === 'en' ? 'Music' : 'Музыка', data.music.length, body, periodMoreButton('music', data.music.length, lim.music)));
    }

    if (data.notes.length) {
      const shown = data.notes.slice(0, lim.notes);
      const body = `<div class="notes-list">${shown.map((n) =>
        `<details class="note"><summary>${esc(n.title || (LANG === 'en' ? 'Note' : 'Заметка'))}<small>${esc(String(n.created || '').slice(0, 10))}</small></summary>` +
        `<div class="note-text">${esc(String(n.text || '').slice(0, 1400))}</div>` +
        (n.folder ? `<div class="tags">${esc(n.folder)}</div>` : '') + `</details>`).join('')}</div>`;
      parts.push(periodSection(LANG === 'en' ? 'Notes' : 'Заметки', data.notes.length, body, periodMoreButton('notes', data.notes.length, lim.notes)));
    }

    if (data.messages.length) {
      const shown = data.messages.slice(0, lim.messages);
      const body = `<div class="messages-list">${shown.map((g) => {
        const count = LANG === 'en' ? `${g.count} msgs` : `${g.count} ${plural(g.count, 'сообщение', 'сообщения', 'сообщений')}`;
        return `<button type="button" class="msg-group" data-ythread="${esc(g.key)}" data-ydate="${esc(g.date)}">` +
          `<span class="msg-person">${esc(threadName(g.key))}</span><span class="msg-count">${esc(count)}</span>` +
          `<span class="msg-preview">${esc(String(g.last && g.last.text || '').slice(0, 90))}</span></button>`;
      }).join('')}</div>`;
      parts.push(periodSection(LANG === 'en' ? 'Messages' : 'Сообщения', data.messages.length, body, periodMoreButton('messages', data.messages.length, lim.messages)));
    }

    const feed = [
      ...data.posts.map((p) => ({ ...p, _kind: 'post' })),
      ...data.videos.map((v) => ({ ...v, _kind: 'video' })),
    ];
    if (feed.length) {
      const shown = feed.slice(0, lim.posts);
      const body = shown.map((p) => {
        if (p._kind === 'video') {
          const img = p.thumbnail ? `<img src="${esc(p.thumbnail)}" alt="" loading="lazy">` : '';
          return `<a class="video-card" href="${esc(p.url)}" target="_blank" rel="noopener">${img}<div><div class="vt">${esc(p.title || 'YouTube')}</div><div class="vd">${esc(p.date || '')}</div></div></a>`;
        }
        const link = p.url ? `<a class="post-link" href="${esc(p.url)}" target="_blank" rel="noopener">${LANG === 'en' ? 'open' : 'открыть'}</a>` : '';
        return `<article class="post"><div class="post-head"><span class="post-kind">${esc(p.platform || 'VK')}</span><b>${esc(p.author || p.platform || 'VK')}</b><small>${esc(p.date || '')}</small></div>` +
          `<div class="post-text">${esc(String(p.text || '').slice(0, 700))}</div>${link}</article>`;
      }).join('');
      parts.push(periodSection(LANG === 'en' ? 'Blogs and video' : 'Блоги и видео', feed.length, body, periodMoreButton('posts', feed.length, lim.posts)));
    }

    if (data.txs.length) {
      const shown = data.txs.slice(0, lim.txs);
      const body = `<div class="tx-list">${shown.map((t) => {
        const neg = t.amount < 0;
        const dd = t.date ? `${t.date.slice(8, 10)}.${t.date.slice(5, 7)}` : '';
        return `<div class="tx"><div class="time">${esc(dd)}</div>` +
          `<div class="what">${esc(t.payee || t.category || '—')}<small>${t.t ? esc(t.t) + ' · ' : ''}${esc(t.category || '')}${t.comment ? ' · ' + esc(t.comment) : ''}</small></div>` +
          `<div class="amt${neg ? ' income' : ''}">${txAmount(t)}</div></div>`;
      }).join('')}</div>`;
      parts.push(periodSection(LANG === 'en' ? 'Spending' : 'Траты', data.txs.length, body, periodMoreButton('txs', data.txs.length, lim.txs)));
    }

    if (data.workouts.length) {
      const shown = data.workouts.slice(0, lim.workouts);
      const chips = [];
      if (data.workoutKm) chips.push(`${nf.format(Math.round(data.workoutKm))} km`);
      if (data.workoutMin) chips.push(`${nf.format(data.workoutMin)} ${LANG === 'en' ? 'min' : 'мин'}`);
      const body = `<div class="workout-summary">${chips.map((c) => `<span class="workout-chip">${esc(c)}</span>`).join('')}</div>` +
        `<div class="workout-list">${shown.map((w) =>
          `<div class="workout-item"><span class="wi-name">${esc(w.name || w.type || (LANG === 'en' ? 'Workout' : 'Тренировка'))}</span>` +
          `<span class="wi-meta">${esc(w.date || '')}</span><span class="wi-km">${w.distance_km ? Number(w.distance_km).toFixed(1) + ' km' : ''}</span></div>`).join('')}</div>`;
      parts.push(periodSection(LANG === 'en' ? 'Workouts' : 'Тренировки', data.workouts.length, body, periodMoreButton('workouts', data.workouts.length, lim.workouts)));
    }

    if (data.cities.size || data.countries.size || data.trips.length) {
      const cities = [...data.cities.entries()].sort((a, b) => b[1] - a[1]).slice(0, lim.places);
      const countries = [...data.countries.entries()].sort((a, b) => b[1] - a[1]).slice(0, lim.places);
      let body = '';
      if (countries.length) body += `<div>${countries.map(([name, n]) => `<span class="year-place">${esc(name)} <b>${n}</b></span>`).join('')}</div>`;
      if (cities.length) body += `<div>${cities.map(([name, n]) => `<span class="year-place">${esc(name)} <b>${n}</b></span>`).join('')}</div>`;
      if (data.trips.length) body += `<div>${data.trips.map((name) => `<span class="year-place">${esc(name)}</span>`).join('')}</div>`;
      parts.push(periodSection(LANG === 'en' ? 'Places and trips' : 'Места и поездки', null, body, ''));
    }

    el.yearBody.innerHTML = parts.join('') || `<div class="year-empty">${LANG === 'en' ? 'No data for this period.' : 'За этот период данных нет.'}</div>`;
  }

  function renderPeriodOverview(force) {
    if (state.panelMode === 'day') return;
    const bounds = periodBounds(state.panelMode, state.selected);
    if (force || !state.periodData || state.periodData.key !== bounds.key) {
      state.periodData = buildPeriodData(bounds);
      state.periodLimits = periodLimitsDefault();
    }
    paintPeriodOverview();
  }

  function invalidatePeriodOverview() {
    state.periodData = null;
    if (state.panelMode !== 'day') renderPeriodOverview(true);
  }

  function setPanelMode(mode) {
    state.panelMode = mode === 'month' ? 'month' : mode === 'year' ? 'year' : 'day';
    const period = state.panelMode !== 'day';
    el.dayPanel.classList.toggle('period-mode', period);
    el.yearBody.hidden = !period;
    if (el.panelModes) {
      el.panelModes.querySelectorAll('[data-panel-mode]').forEach((b) => {
        b.classList.toggle('active', b.dataset.panelMode === state.panelMode);
      });
    }
    if (period) {
      el.dayPanel.classList.add('open');
      renderPeriodOverview(true);
    } else {
      renderDay();
    }
    syncURL();
  }

  function shiftPeriod(dir) {
    if (state.panelMode === 'day') return;
    const p = dateParts(state.selected);
    const ts = state.panelMode === 'month' ? Date.UTC(p.y, p.m + dir, 1) : Date.UTC(p.y + dir, 0, 1);
    if (ts < state.range.from || ts >= state.range.to) {
      const r = rangeFor(state.panelMode === 'month' ? 'month' : 'year', ts);
      setRange(r.from, r.to, r.zoom);
    }
    setSelected(ts, { focus: false, open: true });
    renderPeriodOverview(true);
  }

  // ---------- wiring ----------

  function positionSettingsMenu() {
    if (!el.settingsMenu || !el.settingsMenu.classList.contains('open')) return;
    const b = el.settingsBtn.getBoundingClientRect();
    const w = el.settingsMenu.offsetWidth;
    const h = el.settingsMenu.offsetHeight;
    let left = Math.min(window.innerWidth - 10 - w, Math.max(10, b.right - w));
    let top = b.bottom + 8;
    if (top + h > window.innerHeight - 10) top = Math.max(10, b.top - h - 8);
    el.settingsMenu.style.left = left + 'px';
    el.settingsMenu.style.top = top + 'px';
  }

  function wire() {
    bindScrub();
    initMusicModal();
    el.playBtn.addEventListener('click', () => {
      if (story.active) toggleStory();
      else startStory();
    });
    const setSettings = (open) => {
      el.settingsMenu.classList.toggle('open', !!open);
      el.settingsBtn.setAttribute('aria-expanded', String(!!open));
      if (open) setTimeout(positionSettingsMenu, 0);
    };
    el.settingsBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      setSettings(!el.settingsMenu.classList.contains('open'));
    });
    if (location.hash === '#settings') {
      setSettings(true);
      history.replaceState(null, '', location.pathname + location.search);
    }
    if (el.notesBtn) el.notesBtn.addEventListener('click', () => {
      location.href = '/notes';
    });
    if (el.calendarBtn) el.calendarBtn.addEventListener('click', () => {
      const map = {
        life: 'life', year10: 'year10', year3: 'year3', year: 'year',
        quarter: 'quarter', month: 'month', week: 'day', day: 'day',
      };
      const zoom = map[state.range.zoom] || 'life';
      location.href = `/calendar?date=${fmtD(state.selected)}&zoom=${zoom}`;
    });
    $('#settingsClose').addEventListener('click', () => setSettings(false));
    el.legendMore.addEventListener('click', () => {
      state.legendExpanded = !state.legendExpanded;
      layoutLegend();
    });
    el.langSelect.addEventListener('change', () => {
      try { localStorage.setItem('life.lang', el.langSelect.value); } catch (_) { /* noop */ }
      location.reload();
    });
    if (el.themeSelect) {
      el.themeSelect.addEventListener('change', () => {
        if (window.LifeTheme) window.LifeTheme.setTheme(el.themeSelect.value);
      });
    }
    if (el.sizeSelect) {
      el.sizeSelect.addEventListener('change', () => {
        if (window.LifeTheme) window.LifeTheme.setSize(el.sizeSelect.value);
      });
    }
    if (el.bottomSelect) {
      el.bottomSelect.addEventListener('change', () => {
        applyCollapsed(el.bottomSelect.value === '0');
      });
    }
    if (el.cacheSelect) {
      el.cacheSelect.addEventListener('change', async () => {
        try { localStorage.setItem('life.cache', el.cacheSelect.value); } catch (_) { /* noop */ }
        if (el.cacheSelect.value === '0' && window.LifeCache) await window.LifeCache.clear();
        location.reload();
      });
    }
    if (el.cacheReset) {
      el.cacheReset.addEventListener('click', async () => {
        if (window.LifeCache) await window.LifeCache.clear();
        try { localStorage.setItem('life.cacheBust', String(Date.now())); } catch (_) { /* noop */ }
        location.reload();
      });
    }
    window.addEventListener('life-theme', () => {
      drawTimeline();
      reloadMapForTheme();
    });
    window.addEventListener('life-size', () => {
      setAppHeight();
      drawTimeline();
      layoutLegend();
      positionSettingsMenu();
      if (state.map) state.map.resize();
    });
    document.addEventListener('click', (e) => {
      if (el.settingsMenu.classList.contains('open') &&
          !el.settingsMenu.contains(e.target) && !el.settingsBtn.contains(e.target)) {
        setSettings(false);
      }
    });
    el.libraryBtn.addEventListener('click', openLibrary);
    $('#statsBtn').addEventListener('click', openStats);
    $('#statsClose').addEventListener('click', closeStats);
    el.statsModal.addEventListener('click', (e) => { if (e.target === el.statsModal) closeStats(); });
    el.scrubToggle.addEventListener('click', () => setScrubExpanded(!state.scrubExpanded));
    $('#libraryClose').addEventListener('click', closeLibrary);
    el.libraryModal.addEventListener('click', (e) => { if (e.target === el.libraryModal) closeLibrary(); });
    $('#libraryAdd').addEventListener('click', () => {
      el.bookForm.hidden = !el.bookForm.hidden;
      if (!el.bookForm.hidden) el.bookTitle.focus();
    });
    $('#bookCancel').addEventListener('click', () => { el.bookForm.hidden = true; });
    el.bookForm.addEventListener('submit', addBook);
    el.librarySearch.addEventListener('input', renderLibrary);
    el.libraryGrid.addEventListener('click', (e) => {
      const d = e.target.closest('.book-date[data-date]');
      if (d) { e.stopPropagation(); openBook(d.dataset.book, d.dataset.date); return; }
      const card = e.target.closest('.book-card');
      if (card) openBook(card.dataset.book);
    });
    el.dayBooksList.addEventListener('click', (e) => {
      const b = e.target.closest('.book-mini');
      if (b) { openLibrary(); }
    });
    $('#storyClose').addEventListener('click', stopStory);
    $('#storyToggle').addEventListener('click', toggleStory);
    $('#storyPrev').addEventListener('click', storyPrev);
    $('#storyNext').addEventListener('click', storyNext);
    el.storyMessages.addEventListener('click', (e) => {
      const b = e.target.closest('.story-msg');
      if (b) openStoryMessage(b);
    });
    document.querySelectorAll('#zooms button').forEach((b) => {
      b.addEventListener('click', () => setZoom(b.dataset.zoom, state.selected));
    });
    $('#prev').addEventListener('click', () => shiftRange(-1));
    $('#next').addEventListener('click', () => shiftRange(1));

    const toggle = el.timelineToggle;
    if (toggle) {
      toggle.addEventListener('click', () => {
        if (state.suppressClick) { state.suppressClick = false; return; }
        applyCollapsed(!state.collapsed);
      });
      let dragY = null;
      let moved = false;
      toggle.addEventListener('pointerdown', (e) => {
        dragY = e.clientY;
        moved = false;
        try { toggle.setPointerCapture(e.pointerId); } catch (_) { /* noop */ }
      });
      toggle.addEventListener('pointermove', (e) => {
        if (dragY == null) return;
        const dy = e.clientY - dragY;
        if (dy > 26 && !state.collapsed) {
          moved = true; applyCollapsed(true); dragY = e.clientY;
        } else if (dy < -26 && state.collapsed) {
          moved = true; applyCollapsed(false); dragY = e.clientY;
        }
      });
      const endDrag = () => {
        dragY = null;
        if (moved) {
          state.suppressClick = true;
          setTimeout(() => { state.suppressClick = false; }, 120);
        }
      };
      toggle.addEventListener('pointerup', endDrag);
      toggle.addEventListener('pointercancel', endDrag);
    }

    el.jumpDate.addEventListener('change', () => {
      if (!el.jumpDate.value) return;
      const ts = parseD(el.jumpDate.value);
      if (!Number.isFinite(ts)) return;
      setZoom('month', ts);
      setSelected(ts, { focus: true, open: true });
    });

    $('#btnLogout').addEventListener('click', async () => {
      try {
        await fetch('/logout', { method: 'POST' });
      } catch (_) { /* noop */ }
      location.href = '/login';
    });

    $('#dayClose').addEventListener('click', () => {
      el.dayPanel.classList.remove('open');
      if (window.matchMedia('(min-width: 861px)').matches) {
        el.app.classList.add('panel-closed');
        setTimeout(() => { if (state.map) state.map.resize(); }, 40);
      }
    });
    $('#timelineExpand').addEventListener('click', () => applyCollapsed(false));
    if (el.panelModes) {
      el.panelModes.addEventListener('click', (e) => {
        const b = e.target.closest('[data-panel-mode]');
        if (b) setPanelMode(b.dataset.panelMode);
      });
    }
    if (el.yearBody) {
      el.yearBody.addEventListener('click', (e) => {
        const shift = e.target.closest('[data-period-shift]');
        if (shift) { shiftPeriod(Number(shift.dataset.periodShift)); return; }
        const more = e.target.closest('[data-year-more]');
        if (more) {
          const key = more.dataset.yearMore;
          if (!state.periodLimits) state.periodLimits = periodLimitsDefault();
          const step = key === 'photos' ? 18 : key === 'music' ? 4 : key === 'posts' ? 5 : key === 'books' ? 12 : 8;
          state.periodLimits[key] = (state.periodLimits[key] || 0) + step;
          paintPeriodOverview();
          return;
        }
        const ph = e.target.closest('[data-yphoto]');
        if (ph && state.periodData) {
          const item = state.periodData.photos[+ph.dataset.yphoto];
          if (item) openLightbox(item.p, item.day);
          return;
        }
        const th = e.target.closest('[data-ythread]');
        if (th) { openThread(th.dataset.ythread, th.dataset.ydate); return; }
        const mu = e.target.closest('[data-ymusic]');
        if (mu && state.periodData) {
          const ev = state.periodData.music[+mu.dataset.ymusic];
          if (ev && ev.tracks && ev.tracks.length) playMusicTrack(ev.tracks[0], ev.tracks);
        }
      });
      el.yearBody.addEventListener('error', (e) => {
        const img = e.target;
        if (img && img.tagName === 'IMG') {
          const fig = img.closest('.photo');
          if (fig) fig.style.display = 'none';
        }
      }, true);
    }
    $('#placeClose').addEventListener('click', closePlaceModal);
    $('#noteClose').addEventListener('click', closeNoteModal);
    const moneyKey = (e, which) => {
      if (e.type === 'click' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        toggleMoney(which);
      }
    };
    el.moneyTotal.addEventListener('click', (e) => moneyKey(e, 'total'));
    el.moneyTotal.addEventListener('keydown', (e) => moneyKey(e, 'total'));
    el.moneySpent.addEventListener('click', (e) => moneyKey(e, 'spent'));
    el.moneySpent.addEventListener('keydown', (e) => moneyKey(e, 'spent'));
    $('#zoomDay').addEventListener('click', zoomToSelected);
    el.openSearch.addEventListener('click', openSearch);
    $('#searchClose').addEventListener('click', closeSearch);
    el.searchModal.addEventListener('click', (e) => { if (e.target === el.searchModal) closeSearch(); });
    el.searchInput.addEventListener('input', () => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(runSearch, 220);
    });
    el.searchFilters.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-kind]');
      if (!b) return;
      searchKind = b.dataset.kind;
      [...el.searchFilters.querySelectorAll('button')].forEach((x) => x.classList.toggle('active', x === b));
      runSearch();
    });
    el.searchResults.addEventListener('click', (e) => {
      const b = e.target.closest('.search-hit');
      if (b) onSearchHit(Number(b.dataset.i));
    });
    el.personModal.addEventListener('click', (e) => { if (e.target === el.personModal) closePerson(); });
    $('#personClose').addEventListener('click', closePerson);
    el.personThreads.addEventListener('click', (e) => {
      const b = e.target.closest('.person-thread');
      if (b) openPersonThread(Number(b.dataset.i));
    });
    el.personMessages.addEventListener('click', (e) => {
      const b = e.target.closest('.person-msg');
      if (b) openPersonMessage(Number(b.dataset.i));
    });
    el.personPhotos.addEventListener('click', (e) => {
      const b = e.target.closest('.person-photo');
      if (b) openPersonPhoto(Number(b.dataset.i));
    });
    el.openPlaces.addEventListener('click', openPlaceModal);
    $('#placeCancel').addEventListener('click', closePlaceModal);
    el.placeModal.addEventListener('click', (e) => { if (e.target === el.placeModal) closePlaceModal(); });
    el.placeChips.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-id]');
      if (!b) return;
      placeSelected = b.dataset.id;
      renderPlaceChips();
    });
    el.messagesList.addEventListener('click', (e) => {
      const b = e.target.closest('.msg-group');
      if (b) openThread(b.dataset.thread, fmtD(state.selected));
    });
    el.threadModal.addEventListener('click', (e) => { if (e.target === el.threadModal) closeThread(); });
    $('#threadClose').addEventListener('click', closeThread);
    el.threadPrev.addEventListener('click', () => {
      const d = findThreadDay(-1);
      if (!d) return;
      threadDate = d;
      setSelected(parseD(d), { open: true });
      threadLoaded = threadMsgsOn(d);
      renderThread();
      loadThreadMessages();
    });
    el.threadNext.addEventListener('click', () => {
      const d = findThreadDay(1);
      if (!d) return;
      threadDate = d;
      setSelected(parseD(d), { open: true });
      threadLoaded = threadMsgsOn(d);
      renderThread();
      loadThreadMessages();
    });
    el.quickPlaces.addEventListener('click', (e) => {
      const more = e.target.closest('button[data-more]');
      if (more) {
        state.quickPlacesExpanded = !state.quickPlacesExpanded;
        renderQuickPlaces();
        return;
      }
      const b = e.target.closest('button[data-id]');
      if (!b) return;
      applyPlaceRange(fmtD(state.selected), fmtD(state.selected), b.dataset.id, false);
    });
    el.placeForm.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!placeSelected) { alert('Выбери место'); return; }
      const from = el.placeFrom.value;
      const to = el.placeTo.value;
      if (!from || !to) return;
      applyPlaceRange(from, to, placeSelected, el.placeOnlyEmpty.checked).then(closePlaceModal);
    });
    $('#addNote').addEventListener('click', () => openNoteModal(null));
    el.noteForm.addEventListener('submit', saveNote);
    $('#noteCancel').addEventListener('click', closeNoteModal);
    el.noteModal.addEventListener('click', (e) => { if (e.target === el.noteModal) closeNoteModal(); });
    el.notesList.addEventListener('toggle', async (e) => {
      const box = e.target.closest('details.note');
      if (!box || !box.open || box.dataset.loaded || box.dataset.full === '1') return;
      box.dataset.loaded = '1';
      try {
        const res = await fetch('/api/notes/' + encodeURIComponent(box.dataset.id), { headers: { accept: 'application/json' } });
        if (!res.ok) return;
        const full = await res.json();
        const body = box.querySelector('.note-text');
        if (body && full.text) body.textContent = full.text;
        const day = state.days.find((d) => (d.note_items || []).some((n) => n.id === full.id));
        const item = day && day.note_items.find((n) => n.id === full.id);
        if (item) { item.text = full.text; box.dataset.full = '1'; }
      } catch (_) { /* keep the snippet */ }
    }, true);
    el.notesList.addEventListener('click', (e) => {
      const edit = e.target.closest('.note-edit');
      const del = e.target.closest('.note-del');
      if (edit) {
        e.preventDefault();
        const n = noteById(edit.dataset.id);
        if (n) openNoteModal(n);
      } else if (del) {
        e.preventDefault();
        deleteNote(del.dataset.id);
      }
    });
    $('#lightboxClose').addEventListener('click', closeLightbox);
    el.lightbox.addEventListener('click', (e) => {
      if (e.target === el.lightbox) closeLightbox();
    });

    el.bars.addEventListener('mousemove', onCanvasMove);
    el.bars.addEventListener('mouseleave', onCanvasLeave);
    el.bars.addEventListener('click', onCanvasClick);

    el.mobileTimeline.addEventListener('click', (e) => {
      const row = e.target.closest('.mt-row');
      if (!row) return;
      const item = state.mobileRows[Number(row.dataset.i)];
      if (!item) return;
      if (item.range.from !== state.range.from || item.range.to !== state.range.to) {
        state.range = item.range;
        state.scrollMobile = false;
        rebuild(true);
      }
      const idx = state.buckets.findIndex((b) => b.from === item.b.from);
      if (idx >= 0) selectBucket(idx);
    });
    let mobileScrollTimer = 0;
    el.mobileTimeline.addEventListener('scroll', () => {
      clearTimeout(mobileScrollTimer);
      mobileScrollTimer = setTimeout(() => {
        maybeAppendMobile();
        syncMobileYear();
      }, 70);
    }, { passive: true });

    document.addEventListener('keydown', (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        openSearch();
        return;
      }
      if (e.key === 'Escape' && story.active) {
        stopStory();
        return;
      }
      if (e.key === ' ' && story.active && !(document.activeElement && /INPUT|TEXTAREA|BUTTON/.test(document.activeElement.tagName))) {
        e.preventDefault();
        toggleStory();
        return;
      }
      if (e.key === 'Escape' && el.searchModal && !el.searchModal.hidden) {
        closeSearch();
        return;
      }
      const tag = (document.activeElement && document.activeElement.tagName) || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.key === 'ArrowLeft') { e.preventDefault(); stepDay(-1); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); stepDay(1); }
      else if (e.key === 'Escape') { closeLightbox(); closeSearch(); closePerson(); closeNoteModal(); closePlaceModal(); closeThread(); el.dayPanel.classList.remove('open'); el.settingsMenu.classList.remove('open'); el.settingsBtn.setAttribute('aria-expanded','false'); closeStats(); }
      else if (e.key === '+' || e.key === '=') { e.preventDefault(); zoomStep(1); }
      else if (e.key === '-' || e.key === '_') { e.preventDefault(); zoomStep(-1); }
    });

    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', () => {
        setAppHeight();
        if (state.map) state.map.resize();
      });
    }
    let resizeTimer = 0;
    const onViewportChange = () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        setAppHeight();
        drawTimeline();
        layoutLegend();
        positionSettingsMenu();
        if (state.map) state.map.resize();
      }, 120);
    };
    window.addEventListener('resize', onViewportChange);
    window.addEventListener('orientationchange', onViewportChange);
    window.addEventListener('pageshow', () => setAppHeight());
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) setAppHeight();
    });
  }

  function zoomStep(dir) {
    const order = ['life', 'year10', 'year3', 'year', 'quarter', 'month', 'week', 'day'];
    const i = order.indexOf(state.range.zoom);
    const next = order[Math.max(0, Math.min(order.length - 1, i + dir))];
    if (next !== state.range.zoom) setZoom(next, state.selected);
  }

  document.addEventListener('DOMContentLoaded', boot);
})();
