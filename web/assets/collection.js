(() => {
  'use strict';

  const LANG = window.LifeI18n ? window.LifeI18n.lang : 'en';
  const t = (key) => (window.LifeI18n ? window.LifeI18n.t(key) : key);
  const ico = (name) => (window.LifeIcons ? window.LifeIcons.svg(name) : '');
  const esc = (value) => String(value == null ? '' : value).replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[ch]));

  function date(value) {
    if (!value || String(value).length < 10) return '';
    const d = new Date(String(value).slice(0, 10) + 'T12:00:00');
    if (isNaN(d)) return value;
    return new Intl.DateTimeFormat(LANG === 'ru' ? 'ru-RU' : 'en-GB', {
      day: 'numeric', month: 'short', year: 'numeric',
    }).format(d);
  }

  function year(value) {
    return String(value || '').slice(0, 4);
  }

  function norm(value) {
    return String(value || '').toLowerCase().replace(/ё/g, 'е').replace(/[^a-zа-я0-9]+/g, ' ').trim();
  }

  function matches(query, values) {
    const q = norm(query);
    if (!q) return true;
    return values.some((v) => norm(v).includes(q));
  }

  function debounce(fn, wait) {
    let timer = 0;
    return function debounced(...args) {
      clearTimeout(timer);
      timer = setTimeout(() => fn.apply(this, args), wait || 180);
    };
  }

  async function setFavorite(kind, id, favorite) {
    const res = await fetch('/api/favorite/' + encodeURIComponent(kind) + '/' + encodeURIComponent(id), {
      method: 'POST',
      headers: { accept: 'application/json', 'content-type': 'application/json' },
      body: JSON.stringify({ favorite: !!favorite }),
    });
    if (res.status === 401) {
      location.href = '/login';
      throw new Error('unauthorized');
    }
    if (!res.ok) throw new Error('favorite failed: ' + res.status);
    return res.json();
  }

  async function api(url) {
    const res = await fetch(url, { headers: { accept: 'application/json' } });
    if (res.status === 401) {
      location.href = '/login';
      throw new Error('unauthorized');
    }
    if (!res.ok) throw new Error('request failed: ' + res.status);
    return res.json();
  }

  function query(name) {
    return new URLSearchParams(location.search).get(name) || '';
  }

  function setQuery(name, value) {
    const url = new URL(location.href);
    if (value == null || value === '') url.searchParams.delete(name);
    else url.searchParams.set(name, value);
    try { history.replaceState(null, '', url); } catch (_) { /* noop */ }
  }

  function clearQuery(name) {
    setQuery(name, '');
  }

  function dialogController(dialog) {
    function close() {
      if (dialog && dialog.open) dialog.close();
    }
    function open() {
      if (dialog && !dialog.open) dialog.showModal();
    }
    if (dialog) {
      dialog.addEventListener('click', (event) => {
        if (event.target === dialog) close();
      });
    }
    return { open, close };
  }

  function avatar(title) {
    return esc((String(title || '?').trim().charAt(0) || '•').toUpperCase());
  }

  function photoURL(name, endpoint) {
    if (!name) return '';
    return (endpoint || '/api/event-photo') + '/' + encodeURIComponent(name);
  }

  function emptyMessage(node, text) {
    if (!node) return;
    node.hidden = !text;
    node.textContent = text || '';
  }

  window.LifeCollection = {
    LANG, t, ico, esc, date, year, norm, matches, debounce, api,
    query, setQuery, clearQuery, dialogController, avatar, photoURL, emptyMessage, setFavorite,
  };
})();
