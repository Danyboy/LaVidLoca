(() => {
  'use strict';

  const LC = window.LifeCollection;
  const t = (key) => LC.t('blog.' + key);
  const esc = LC.esc;
  const ico = LC.ico;
  const $ = (s) => document.querySelector(s);

  const els = {
    count: $('#blCount'), search: $('#blSearch'), tabs: $('#blTabs'),
    list: $('#blList'), empty: $('#blEmpty'), more: $('#blMore'),
    chatSettings: $('#blChatSettings'), chatSummary: $('#blChatSummary'), chatList: $('#blChatList'),
    dialog: $('#blDialog'), detail: $('#blDetail'), close: $('#blClose'),
  };
  const CHAT_KEY = 'life.blog.telegramChats';
  const state = { items: [], tab: 'all', q: '', limit: 90, chats: new Set(), allChats: [], chatCounts: new Map() };
  const dlg = LC.dialogController(els.dialog);

  function platformLabel(value) {
    if (value === 'wordpress') return t('wordpress');
    if (value === 'telegram') return 'Telegram';
    if (value === 'vk') return 'VK';
    return value || 'blog';
  }

  function platformClass(value) {
    return ['wordpress', 'telegram', 'vk'].includes(value) ? value : '';
  }

  function titleOf(post) {
    const title = String(post.title || '').trim();
    if (title) return title;
    const text = String(post.text || '').replace(/\s+/g, ' ').trim();
    const first = (text.match(/^.*?[.!?](?:\s|$)/) || [text])[0];
    return first.slice(0, 80) || (post.photos && post.photos.length ? t('photoPost') : platformLabel(post.platform));
  }

  function textOf(post) {
    return String(post.text || '').replace(/\s+/g, ' ').trim();
  }

  function matches(post) {
    if (state.tab === 'wordpress' && post.platform !== 'wordpress') return false;
    if (state.tab === 'telegram' && post.platform !== 'telegram') return false;
    if (state.tab === 'vk' && post.platform !== 'vk') return false;
    if (post.platform === 'telegram') {
      const chat = post.chat || post.author || 'Telegram';
      if (!state.chats.has(chat)) return false;
    }
    return LC.matches(state.q, [post.title, post.text, post.author, post.chat, post.platform, post.date]);
  }

  function photoURL(file) {
    return '/api/post-photo/' + encodeURIComponent(file);
  }

  function card(post) {
    const first = (post.photos || [])[0];
    const words = String(post.text || '').trim().split(/\s+/).filter(Boolean).length;
    return `<button type="button" class="bl-card" data-id="${esc(post.id)}">` +
      `<span class="bl-thumb">` +
      (first ? `<img src="${esc(photoURL(first))}" alt="" loading="lazy">` : `<span class="bl-initial">${LC.avatar(platformLabel(post.platform))}</span>`) +
      `</span>` +
      `<span class="bl-main">` +
      `<span class="bl-head"><span class="bl-platform ${platformClass(post.platform)}">${esc(platformLabel(post.platform))}</span>` +
      `<span class="bl-date">${esc(LC.date(post.date))}${post.time ? ' · ' + esc(post.time) : ''}</span></span>` +
      `<b class="bl-title">${esc(titleOf(post))}</b>` +
      `<small class="bl-text">${esc(textOf(post).slice(0, 160))}</small></span>` +
      `<span class="bl-side">${post.photos && post.photos.length ? `<b>${post.photos.length} 📷</b>` : ''}${words ? `<span>${words} ${esc(t('words'))}</span>` : ''}</span>` +
      `</button>`;
  }

  function saveChats() {
    try {
      localStorage.setItem(CHAT_KEY, JSON.stringify([...state.chats]));
    } catch (_) { /* noop */ }
  }

  function renderChats() {
    if (state.allChats.length <= 1) {
      els.chatSettings.hidden = true;
      return;
    }
    els.chatSettings.hidden = false;
    const active = state.chats.size;
    els.chatSummary.textContent = active === state.allChats.length
      ? t('allChats')
      : `${active}/${state.allChats.length}`;
    els.chatList.innerHTML = state.allChats.map((title) => {
      const on = state.chats.has(title);
      return `<button type="button" class="bl-chat${on ? ' active' : ''}" data-chat="${esc(title)}" title="${esc(title)}" aria-pressed="${on}">` +
        `<span>${esc(title)}</span><b>${state.chatCounts.get(title) || 0}</b></button>`;
    }).join('');
  }

  function setChat(title, on) {
    if (on) state.chats.add(title);
    else state.chats.delete(title);
    saveChats();
    renderChats();
    state.limit = 90;
    render();
  }

  function initChats(meta) {
    const list = (meta && meta.telegram_chats) || [];
    state.allChats = list.map((x) => String(x.title || '')).filter(Boolean);
    state.chatCounts = new Map(list.map((x) => [String(x.title || ''), Number(x.count) || 0]));
    let saved = null;
    try {
      const raw = localStorage.getItem(CHAT_KEY);
      saved = raw ? JSON.parse(raw) : null;
    } catch (_) { saved = null; }
    const defaults = ((meta && meta.default_chats) || []).map(String).filter((x) => state.allChats.includes(x));
    const initial = Array.isArray(saved)
      ? saved.filter((x) => state.allChats.includes(x))
      : (defaults.length ? defaults : state.allChats);
    state.chats = new Set(initial);
    renderChats();
  }

  function render() {
    const items = state.items.filter(matches);
    els.list.innerHTML = items.slice(0, state.limit).map(card).join('');
    els.empty.hidden = items.length > 0;
    els.empty.textContent = t('empty');
    els.more.hidden = items.length <= state.limit;
    els.more.textContent = t('more');
    els.count.textContent = items.length;
  }

  function openDetail(id) {
    const post = state.items.find((x) => x.id === id);
    if (!post) return;
    const photos = (post.photos || []).map((file) =>
      `<img src="${esc(photoURL(file))}" alt="" loading="lazy">`).join('');
    const timeline = '/?date=' + encodeURIComponent(post.date) + '&view=day';
    els.detail.innerHTML =
      `<div class="bl-head"><span class="bl-platform ${platformClass(post.platform)}">${esc(platformLabel(post.platform))}</span>` +
      `<span class="bl-date">${esc(LC.date(post.date))}${post.time ? ' · ' + esc(post.time) : ''}</span></div>` +
      `<h2>${esc(titleOf(post))}</h2>` +
      `<div class="bl-meta-grid">` +
      (post.chat ? `<span class="lc-chip">${esc(post.chat)}</span>` : '') +
      (post.author && post.author !== post.chat ? `<span class="lc-chip">${esc(post.author)}</span>` : '') +
      (post.kind ? `<span class="lc-chip">${esc(post.kind)}</span>` : '') +
      `</div>` +
      (post.text ? `<p class="bl-body">${esc(post.text)}</p>` : '') +
      (photos ? `<div class="bl-gallery">${photos}</div>` : '') +
      `<div class="lc-actions">` +
      `<a class="lc-link primary" href="${esc(timeline)}">${ico('calendar')} ${esc(t('timeline'))}</a>` +
      (post.url ? `<a class="lc-link" href="${esc(post.url)}" target="_blank" rel="noopener">${ico('external')} ${esc(t('openSource'))}</a>` : '') +
      `</div>`;
    dlg.open();
    LC.setQuery('post', id);
  }

  function closeDetail() {
    dlg.close();
    LC.clearQuery('post');
  }

  function wire() {
    els.list.addEventListener('click', (e) => {
      const cardEl = e.target.closest('.bl-card');
      if (cardEl) openDetail(cardEl.dataset.id);
    });
    els.chatList.addEventListener('click', (e) => {
      const b = e.target.closest('[data-chat]');
      if (b) setChat(b.dataset.chat, !state.chats.has(b.dataset.chat));
    });
    els.tabs.addEventListener('click', (e) => {
      const b = e.target.closest('[data-tab]');
      if (!b) return;
      state.tab = b.dataset.tab;
      state.limit = 90;
      els.tabs.querySelectorAll('[data-tab]').forEach((x) => x.classList.toggle('active', x === b));
      render();
    });
    els.search.addEventListener('input', LC.debounce(() => {
      state.q = els.search.value.trim();
      state.limit = 90;
      render();
    }, 160));
    els.more.addEventListener('click', () => {
      state.limit += 90;
      render();
    });
    els.close.addEventListener('click', closeDetail);
    els.dialog.addEventListener('close', () => LC.clearQuery('post'));
  }

  async function load() {
    try {
      const data = await LC.api('/api/blog');
      state.items = data.posts || [];
      initChats(data.meta || {});
      render();
      const id = LC.query('post');
      if (id) openDetail(id);
    } catch (_) {
      els.list.innerHTML = '';
      els.empty.hidden = false;
      els.empty.textContent = t('loadError');
    }
  }

  wire();
  load();
})();
