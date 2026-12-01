(() => {
  'use strict';

  const LANG = localStorage.getItem('life.lang') === 'ru' ? 'ru' : 'en';
  document.documentElement.lang = LANG;
  const T = LANG === 'ru' ? {
    notes: 'Заметки', search: 'Поиск заметок', newNote: 'Новая', folders: 'Папки',
    all: 'Все заметки', unfiled: 'Без папки', noNotes: 'Заметок нет',
    empty: 'Выберите заметку или создайте новую', title: 'Заголовок',
    save: 'Сохранить', del: 'Удалить', folder: 'Папка', tags: 'Теги',
    created: 'Создана', edited: 'Изменена', history: 'История изменений',
    restore: 'Вернуть в редактор', saved: 'Сохранено', dirty: 'Есть несохранённые изменения',
    more: 'Показать ещё', confirmDelete: 'Удалить заметку?', confirmDiscard: 'Есть несохранённые изменения. Продолжить?',
    noTitle: 'Без названия', folderPlaceholder: 'Папка', tagsPlaceholder: 'тег1, тег2', textPlaceholder: 'Начните писать…',
  } : {
    notes: 'Notes', search: 'Search notes', newNote: 'New', folders: 'Folders',
    all: 'All Notes', unfiled: 'Unfiled', noNotes: 'No notes',
    empty: 'Select a note or create a new one', title: 'Title',
    save: 'Save', del: 'Delete', folder: 'Folder', tags: 'Tags',
    created: 'Created', edited: 'Edited', history: 'Edit history',
    restore: 'Restore into editor', saved: 'Saved', dirty: 'Unsaved changes',
    more: 'Show more', confirmDelete: 'Delete this note?', confirmDiscard: 'Unsaved changes. Continue?',
    noTitle: 'Untitled', folderPlaceholder: 'Folder', tagsPlaceholder: 'tag1, tag2', textPlaceholder: 'Start writing…',
  };

  const $ = (s) => document.querySelector(s);
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const els = {
    search: $('#noteSearch'), newNote: $('#newNote'), brand: $('#notesBrand'),
    foldersHead: $('#foldersHead'), folderList: $('#folderList'), folderSelect: $('#folderSelect'),
    listTitle: $('#listTitle'), listCount: $('#listCount'), list: $('#noteList'),
    empty: $('#editorEmpty'), pane: $('#editorPane'), title: $('#noteTitle'), text: $('#noteText'),
    folder: $('#noteFolder'), tags: $('#noteTags'), folderOptions: $('#folderOptions'),
    save: $('#saveNote'), del: $('#deleteNote'), created: $('#noteCreated'), updated: $('#noteUpdated'),
    historyBox: $('#historyBox'), historyCount: $('#historyCount'), historyList: $('#historyList'),
    status: $('#editorStatus'), editor: document.querySelector('.note-editor'),
  };

  const state = {
    notes: [], folders: [], total: 0, offset: 0, hasMore: false,
    q: '', folder: '', current: null, dirty: false, loading: false,
  };
  let listObs = null;

  function observeSentinel() {
    if (listObs) listObs.disconnect();
    const sentinel = document.getElementById('listSentinel');
    if (!sentinel) return;
    listObs = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting) && state.hasMore && !state.loading) {
        loadNotes(false);
      }
    }, { root: els.list, rootMargin: '300px' });
    listObs.observe(sentinel);
  }

  const dateFmt = new Intl.DateTimeFormat(LANG === 'ru' ? 'ru-RU' : 'en-US', {
    day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
  });

  function t(key) { return T[key] || key; }

  function setLabels() {
    document.title = LANG === 'ru' ? 'life — заметки' : 'life — notes';
    els.brand.textContent = t('notes');
    els.search.placeholder = t('search');
    els.newNote.innerHTML = `＋ <span>${t('newNote')}</span>`;
    els.foldersHead.textContent = t('folders');
    els.empty.textContent = t('empty');
    els.title.placeholder = t('title');
    els.text.placeholder = t('textPlaceholder');
    els.save.textContent = t('save');
    els.del.textContent = t('del');
    els.folder.placeholder = t('folderPlaceholder');
    els.tags.placeholder = t('tagsPlaceholder');
    els.folder.parentElement.firstChild.textContent = t('folder');
    els.tags.parentElement.firstChild.textContent = t('tags');
    els.historyBox.querySelector('summary').firstChild.textContent = t('history') + ' ';
  }

  async function api(url, options = {}) {
    const res = await fetch(url, {
      headers: { accept: 'application/json', ...(options.body ? { 'content-type': 'application/json' } : {}) },
      ...options,
    });
    if (res.status === 401) { location.href = '/login'; throw new Error('unauthorized'); }
    return res;
  }

  function touchDirty(value = true) {
    state.dirty = value;
    els.status.textContent = value ? t('dirty') : '';
    els.status.classList.toggle('dirty', value);
  }

  function folderLabel(f) {
    if (f === '__none__') return t('unfiled');
    return f || t('unfiled');
  }

  async function loadFolders() {
    const res = await api('/api/notes/folders');
    if (!res.ok) return;
    const data = await res.json();
    state.folders = data.folders || [];
    const items = [
      { name: '', label: t('all'), count: state.folders.reduce((a, f) => a + f.count, 0) },
      ...state.folders.filter((f) => f.name !== 'Разное' && f.name !== t('unfiled')),
    ];
    const unfiled = state.folders.find((f) => f.name === 'Разное');
    if (unfiled) items.push({ name: 'Разное', label: t('unfiled'), count: unfiled.count });
    els.folderList.innerHTML = items.map((f) => {
      const active = (f.name === state.folder) || (!f.name && !state.folder) ? ' active' : '';
      return `<button type="button" class="folder-item${active}" data-folder="${esc(f.name)}"><span>${esc(f.label || f.name)}</span><b>${f.count || 0}</b></button>`;
    }).join('');
    els.folderOptions.innerHTML = state.folders.map((f) => `<option value="${esc(f.name)}"></option>`).join('');
    els.folderSelect.innerHTML = items.map((f) => `<option value="${esc(f.name)}">${esc(f.label || f.name)}</option>`).join('');
    els.folderSelect.value = state.folder;
  }

  function noteRow(n) {
    const active = state.current && state.current.id === n.id ? ' active' : '';
    const title = n.title || t('noTitle');
    const when = n.updated || n.created;
    const date = when ? new Date(when).toLocaleDateString(LANG === 'ru' ? 'ru-RU' : 'en-US', { day: 'numeric', month: 'short' }) : '';
    return `<button type="button" class="note-row${active}" data-id="${esc(n.id)}">` +
      `<div class="note-row-title"><span>${esc(title)}</span><small>${esc(date)}</small></div>` +
      `<div class="note-row-snippet">${esc(n.snippet || '')}</div>` +
      (n.folder ? `<div class="note-row-folder">${esc(n.folder)}</div>` : '') +
      `</button>`;
  }

  function renderList() {
    els.list.innerHTML = state.notes.length
      ? state.notes.map(noteRow).join('') + (state.hasMore ? '<div id="listSentinel" class="list-sentinel"></div>' : '')
      : `<div class="editor-empty">${t('noNotes')}</div>`;
    els.listCount.textContent = state.notes.length;
    observeSentinel();
    const folderName = state.folder === '__none__' ? t('unfiled') : (state.folder || t('all'));
    els.listTitle.textContent = state.q ? `“${state.q}”` : folderName;
  }

  async function loadNotes(reset) {
    if (state.loading) return;
    state.loading = true;
    if (reset) { state.notes = []; state.offset = 0; state.hasMore = false; }
    try {
      const url = `/api/notes?limit=600&offset=${state.offset}` +
        (state.q ? `&q=${encodeURIComponent(state.q)}` : '') +
        (state.folder ? `&folder=${encodeURIComponent(state.folder)}` : '');
      const res = await api(url);
      if (!res.ok) throw new Error('notes ' + res.status);
      const data = await res.json();
      state.notes = state.notes.concat(data.notes || []);
      state.offset += (data.notes || []).length;
      state.hasMore = !!data.hasMore;
      renderList();
    } catch (e) {
      els.list.innerHTML = `<div class="editor-empty">${LANG === 'ru' ? 'Не удалось загрузить заметки' : 'Could not load notes'}</div>`;
    } finally {
      state.loading = false;
    }
  }

  function showEditor(note) {
    state.current = note;
    els.empty.hidden = true;
    els.pane.hidden = false;
    els.title.value = note.title || '';
    els.text.value = note.text || '';
    els.folder.value = note.folder || '';
    els.tags.value = (note.tags || []).join(', ');
    const created = note.created ? new Date(note.created) : null;
    const updated = note.updated ? new Date(note.updated) : created;
    els.created.textContent = `${t('created')}: ${created ? dateFmt.format(created) : '—'}`;
    els.updated.textContent = `${t('edited')}: ${updated ? dateFmt.format(updated) : '—'}`;
    els.historyBox.hidden = !(note.history && note.history.length);
    els.historyCount.textContent = note.history ? `(${note.history.length})` : '';
    els.historyList.innerHTML = (note.history || []).map((rev, i) =>
      `<div class="history-item"><header><b>${esc(rev.title || t('noTitle'))}</b><span>${rev.edited ? dateFmt.format(new Date(rev.edited)) : ''}</span></header>` +
      `<p>${esc((rev.text || '').slice(0, 500))}</p>` +
      `<button type="button" class="history-restore" data-history="${i}">${t('restore')}</button></div>`).join('');
    touchDirty(false);
    if (innerWidth <= 760) els.editor.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function clearEditor() {
    state.current = null;
    els.empty.hidden = true;
    els.pane.hidden = false;
    els.title.value = '';
    els.text.value = '';
    els.folder.value = state.folder && state.folder !== '__none__' ? state.folder : '';
    els.tags.value = '';
    const now = new Date();
    els.created.textContent = `${t('created')}: ${dateFmt.format(now)}`;
    els.updated.textContent = `${t('edited')}: —`;
    els.historyBox.hidden = true;
    els.historyList.innerHTML = '';
    touchDirty(true);
    els.title.focus();
  }

  async function selectNote(id) {
    if (state.dirty && !confirm(t('confirmDiscard'))) return;
    const res = await api('/api/notes/' + encodeURIComponent(id));
    if (!res.ok) return;
    const note = await res.json();
    showEditor(note);
    renderList();
  }

  async function saveNote() {
    const folder = els.folder.value.trim();
    const tags = els.tags.value.split(',').map((x) => x.trim()).filter(Boolean);
    const title = els.title.value.trim() || t('noTitle');
    const body = els.text.value;
    let url = '/api/notes';
    let method = 'POST';
    let createdDate = new Date().toISOString().slice(0, 10);
    let createdTime = new Date().toTimeString().slice(0, 5);
    if (state.current) {
      method = 'PATCH';
      url += '/' + encodeURIComponent(state.current.id);
      createdDate = (state.current.created || '').slice(0, 10);
      createdTime = state.current.time || (state.current.created || '').slice(11, 16) || '12:00';
    }
    const res = await api(url, {
      method,
      body: JSON.stringify({ date: createdDate, time: createdTime, title, text: body, folder, tags }),
    });
    if (!res.ok) { els.status.textContent = LANG === 'ru' ? 'Ошибка сохранения' : 'Save failed'; return; }
    const note = await res.json();
    if (window.LifeCache) window.LifeCache.clear();
    state.dirty = false;
    await loadFolders();
    await loadNotes(true);
    await selectNote(note.id);
    els.status.textContent = t('saved');
  }

  async function deleteNote() {
    if (!state.current || !confirm(t('confirmDelete'))) return;
    const id = state.current.id;
    const res = await api('/api/notes/' + encodeURIComponent(id), { method: 'DELETE' });
    if (!res.ok) return;
    if (window.LifeCache) window.LifeCache.clear();
    state.current = null;
    state.dirty = false;
    els.pane.hidden = true;
    els.empty.hidden = false;
    await loadFolders();
    await loadNotes(true);
  }

  async function newNote() {
    if (state.dirty && !confirm(t('confirmDiscard'))) return;
    state.current = null;
    await loadNotes(true);
    renderList();
    clearEditor();
  }

  function wire() {
    setLabels();
    els.folderList.addEventListener('click', (e) => {
      const b = e.target.closest('[data-folder]');
      if (!b) return;
      state.folder = b.dataset.folder;
      loadFolders();
      loadNotes(true);
    });
    els.folderSelect.addEventListener('change', () => {
      state.folder = els.folderSelect.value;
      loadFolders();
      loadNotes(true);
    });
    els.list.addEventListener('click', (e) => {
      const b = e.target.closest('[data-id]');
      if (b) selectNote(b.dataset.id);
    });
    let searchTimer = 0;
    els.search.addEventListener('input', () => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        state.q = els.search.value.trim();
        loadNotes(true);
      }, 220);
    });
    els.newNote.addEventListener('click', newNote);
    els.save.addEventListener('click', saveNote);
    els.del.addEventListener('click', deleteNote);
    els.historyList.addEventListener('click', (e) => {
      const b = e.target.closest('[data-history]');
      if (!b || !state.current) return;
      const rev = (state.current.history || [])[+b.dataset.history];
      if (!rev) return;
      els.title.value = rev.title || '';
      els.text.value = rev.text || '';
      els.folder.value = rev.folder || '';
      els.tags.value = (rev.tags || []).join(', ');
      touchDirty(true);
    });
    ['title', 'text', 'folder', 'tags'].forEach((key) => {
      els[key].addEventListener('input', () => touchDirty(true));
    });
    document.addEventListener('keydown', (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        saveNote();
      }
    });
  }

  wire();
  loadFolders().then(() => loadNotes(true));
})();
