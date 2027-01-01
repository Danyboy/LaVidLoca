(() => {
  'use strict';

  const origFetch = window.fetch.bind(window);
  const lang = () => (window.LifeI18n && window.LifeI18n.lang) || 'en';

  try {
    if (!/(?:^|;\s*)life_demo=pushkin(?:;|$)/.test(document.cookie)) {
      document.cookie = 'life_demo=pushkin; Path=/; Max-Age=315360000; SameSite=Lax';
    }
  } catch (_) { /* noop */ }

  // The hosted demo opens the same way as /pushkin/ on the live server.
  const isRoot = /\/(?:index\.html)?$/.test(location.pathname);
  if (isRoot && !location.search) {
    try {
      history.replaceState(null, '', location.pathname + '?date=1799-06-06&zoom=life&play=1');
    } catch (_) { /* noop */ }
  }

  let loadedLang = '';
  let dataPromise = null;

  function loadData() {
    const current = lang() === 'ru' ? 'ru' : 'en';
    if (!dataPromise || loadedLang !== current) {
      loadedLang = current;
      const url = new URL('demo/pushkin.' + current + '.json', location.href).href;
      dataPromise = origFetch(url).then((res) => {
        if (!res.ok) throw new Error('demo data ' + res.status);
        return res.json();
      });
    }
    return dataPromise;
  }

  function json(data, status = 200) {
    return new Response(JSON.stringify(data), {
      status,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });
  }

  function allNotes(ds) {
    const out = [];
    for (const day of ds.days || []) {
      for (const note of day.note_items || []) out.push({ ...note, date: day.date });
    }
    return out;
  }

  function pickDayPhoto(day) {
    let best = null;
    for (const photo of day.photos || []) {
      if (!photo || !photo.id) continue;
      if (!best || (photo.favorite && !best.favorite) || (!photo.video && best.video)) best = photo;
    }
    return best;
  }

  function searchIn(ds, query, kind, from, to, limit) {
    const tokens = String(query || '').toLowerCase().split(/\s+/).filter(Boolean);
    const match = (hay) => {
      const s = String(hay || '').toLowerCase();
      return tokens.every((token) => s.includes(token));
    };
    const inRange = (date) => (!from || date >= from) && (!to || date <= to);
    const results = [];
    if (!kind || kind === 'all' || kind === 'people') {
      for (const p of ds.people || []) {
        const hay = [p.name, ...(p.aliases || [])].join(' ');
        if (!match(hay)) continue;
        results.push({
          kind: 'person', id: p.id, date: p.to || '', title: p.name,
          snippet: [p.from ? p.from.slice(0, 4) : '', p.to ? p.to.slice(0, 4) : ''].filter(Boolean).join('–'),
          person: p.name, source: 'people',
        });
      }
    }
    if (!kind || kind === 'all' || kind === 'books') {
      for (const b of ds.books || []) {
        if (!match([b.title, b.author, b.genre, b.note].join(' '))) continue;
        results.push({
          kind: 'book', id: b.id, date: '', title: b.title,
          snippet: [b.author, b.year].filter(Boolean).join(' · '), source: 'books',
        });
      }
    }
    for (const day of ds.days || []) {
      if (!inRange(day.date)) continue;
      if (!kind || kind === 'all' || kind === 'notes') {
        for (const n of day.note_items || []) {
          if (!match([n.title, n.text, ...(n.tags || [])].join(' '))) continue;
          results.push({
            kind: 'note', id: n.id, date: day.date, time: n.time || '',
            title: n.title || '', snippet: String(n.text || '').slice(0, 180), source: n.source || 'notes',
          });
        }
      }
      if (!kind || kind === 'all' || kind === 'transactions') {
        for (const t of day.transactions || []) {
          if (!match([t.payee, t.category, t.comment].join(' '))) continue;
          results.push({
            kind: 'transaction', date: day.date, time: t.t || '', title: t.payee || '',
            snippet: [t.category, t.comment].filter(Boolean).join(' '), source: 'bank',
            amount: t.amount || 0, currency: t.currency || '',
          });
        }
      }
      if (!kind || kind === 'all' || kind === 'music') {
        for (const m of day.music || []) {
          if (!match([m.artist, m.title, m.album].join(' '))) continue;
          results.push({
            kind: 'music', id: m.id || '', date: day.date, title: m.artist ? m.artist + ' — ' + m.title : (m.title || ''),
            snippet: m.album || '', source: m.source || 'music',
          });
        }
      }
    }
    results.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
    return results.slice(0, limit);
  }

  function calendarDays(ds, from, to) {
    return (ds.days || [])
      .filter((d) => d.date >= from && d.date <= to)
      .map((d) => ({ d, photo: pickDayPhoto(d) }))
      .filter((x) => x.photo)
      .sort((a, b) => b.d.date.localeCompare(a.d.date));
  }

  window.fetch = async function patchedFetch(input, init) {
    const raw = typeof input === 'string' ? input : (input && input.url) || String(input);
    let url;
    try { url = new URL(raw, location.href); } catch (_) { return origFetch(input, init); }
    if (url.origin !== location.origin) return origFetch(input, init);
    const method = String((init && init.method) || (input && input.method) || 'GET').toUpperCase();
    const apiAt = url.pathname.indexOf('/api/');
    if (apiAt < 0) {
      if (url.pathname.endsWith('/logout')) return new Response(null, { status: 204 });
      return origFetch(input, init);
    }

    const ep = url.pathname.slice(apiAt + 5);
    const params = url.searchParams;

    if (ep.startsWith('favorite/') && method === 'POST') {
      const parts = ep.slice('favorite/'.length).split('/');
      let favorite = true;
      try { favorite = !!JSON.parse((init && init.body) || '{}').favorite; } catch (_) { /* noop */ }
      return json({
        kind: decodeURIComponent(parts[0] || ''),
        id: decodeURIComponent(parts.slice(1).join('/')),
        favorite,
      });
    }
    if (method !== 'GET') return json({ error: 'static demo' }, 503);

    const ds = await loadData();

    if (ep === 'bootstrap') return json(ds);
    if (ep === 'me') return json({ user: 'demo' });
    if (ep.startsWith('day/')) {
      const date = decodeURIComponent(ep.slice(4));
      const day = (ds.days || []).find((d) => d.date === date);
      return day ? json(day) : json({ error: 'no data' }, 404);
    }
    if (ep === 'period') {
      const from = params.get('from') || '';
      const to = params.get('to') || '';
      const days = (ds.days || []).filter((d) => d.date >= from && d.date < to);
      return json({ from, to, days });
    }
    if (ep === 'thread') {
      const day = (ds.days || []).find((d) => d.date === (params.get('date') || ''));
      const thread = params.get('thread') || '';
      const platform = params.get('platform') || 'vk';
      const messages = ((day && day.message_items) || []).filter((m) =>
        m.thread === thread && (m.platform === platform || (!m.platform && platform === 'vk')));
      return json({ messages });
    }
    if (ep.startsWith('person/')) {
      const id = decodeURIComponent(ep.slice(7));
      const person = (ds.people || []).find((p) => p.id === id);
      if (!person) return json({ error: 'no person' }, 404);
      const identities = person.identities || [];
      const personHas = (m) => identities.some((i) =>
        (i.platform === 'vk' && ((i.thread && m.thread === i.thread) || (!i.thread && i.person && m.person === i.person))) ||
        (i.platform === 'telegram' && m.thread === i.thread && (!i.person || m.person === i.person)));
      const messages = [];
      for (const d of ds.days || []) for (const m of d.message_items || []) if (personHas(m)) messages.push(m);
      return json({ person, messages });
    }
    if (ep.startsWith('photo/') && ep.endsWith('/people')) return json({ names: [] });
    if (ep.startsWith('photo/')) {
      const id = decodeURIComponent(ep.slice(6));
      const photo = (ds.days || []).flatMap((d) => d.photos || []).find((p) => p && p.id === id);
      if (photo && photo.url) return origFetch(new URL(photo.url, location.href).href, init);
      return json({ error: 'not found' }, 404);
    }
    if (ep === 'notes/folders') {
      const counts = {};
      for (const n of allNotes(ds)) if (n.folder) counts[n.folder] = (counts[n.folder] || 0) + 1;
      const folders = Object.entries(counts).map(([name, count]) => ({ name, count }))
        .sort((a, b) => a.name.localeCompare(b.name));
      return json({ folders });
    }
    if (ep === 'notes') {
      const q = (params.get('q') || '').toLowerCase();
      const folder = params.get('folder') || '';
      const limit = Math.max(1, Math.min(2000, parseInt(params.get('limit') || '600', 10) || 600));
      const offset = Math.max(0, parseInt(params.get('offset') || '0', 10) || 0);
      const all = allNotes(ds).filter((n) => (!folder || n.folder === folder) &&
        (!q || String([n.title, n.text, ...(n.tags || [])].join(' ')).toLowerCase().includes(q)));
      const out = all.slice(offset, offset + limit);
      return json({ notes: out, hasMore: offset + limit < all.length, offset });
    }
    if (ep.startsWith('notes/')) {
      const id = decodeURIComponent(ep.slice(6));
      const note = allNotes(ds).find((n) => n.id === id);
      return note ? json(note) : json({ error: 'note not found' }, 404);
    }
    if (ep === 'books') {
      const q = (params.get('q') || '').toLowerCase();
      const status = params.get('status') || '';
      const all = (ds.books || []).map((b) => ({ ...b, dates: b.dates || [], annotations: b.annotations || [] }));
      const books = all.filter((b) => {
        if (status && status !== 'all' && b.status !== status) return false;
        if (!q) return true;
        return String([b.title, b.author, b.genre, b.note].join(' ')).toLowerCase().includes(q);
      });
      const meta = { total: all.length, shown: books.length, annotations: all.reduce((n, b) => n + b.annotations.length, 0), read: 0, reading: 0, unread: 0 };
      for (const b of all) meta[b.status || 'unread'] = (meta[b.status || 'unread'] || 0) + 1;
      return json({ books, meta, years: [] });
    }
    if (ep === 'events') return json({ items: ds.events || [], meta: ds.meta || {} });
    if (ep === 'media') return json({ items: ds.media || [], meta: ds.meta || {} });
    if (ep === 'blog') {
      const posts = [];
      for (const day of ds.days || []) {
        for (const post of day.post_items || []) posts.push({ ...post, date: post.date || day.date });
      }
      posts.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
      const byPlatform = {};
      const authors = {};
      for (const post of posts) {
        const platform = post.platform || 'other';
        byPlatform[platform] = (byPlatform[platform] || 0) + 1;
        if (post.author) authors[post.author] = (authors[post.author] || 0) + 1;
      }
      return json({ posts, meta: { total: posts.length, by_platform: byPlatform, authors, telegram_chats: [], default_chats: [] } });
    }
    if (ep === 'music/events') return json({ events: ds.music || [] });
    if (ep === 'music/library') return json({ tracks: ds.music_library || [] });
    if (ep === 'music/albums') return json({ albums: [], hasMore: false });
    if (ep === 'music/search') return json({ songs: [], configured: false });
    if (ep === 'search') {
      const q = params.get('q') || '';
      const kind = params.get('kind') || 'all';
      const limit = Math.max(1, Math.min(200, parseInt(params.get('limit') || '200', 10) || 200));
      if (q.trim().length < 2) return json({ results: [], query: q, count: 0 });
      const results = searchIn(ds, q, kind, params.get('from') || '', params.get('to') || '', limit);
      return json({ results, query: q, count: results.length });
    }
    if (ep === 'calendar' || ep === 'calendar/groups') {
      let from = params.get('from') || '1990-01-01';
      let to = params.get('to') || '2100-12-31';
      const meta = ds.meta || {};
      if (from > (meta.max_date || '') && to > (meta.max_date || '')) {
        from = meta.min_date || from;
        to = meta.max_date || to;
      }
      const limit = Math.max(1, Math.min(300, parseInt(params.get('limit') || '120', 10) || 120));
      const offset = Math.max(0, parseInt(params.get('offset') || '0', 10) || 0);
      const entries = calendarDays(ds, from, to);
      if (ep === 'calendar') {
        const out = entries.slice(offset, offset + limit).map(({ d, photo }) => ({
          date: d.date, photo, photos: d.photo_count || 0,
          messages: (d.messages || 0) + (d.telegram || 0), notes: d.notes || 0,
          spend: d.spend || 0, city: d.city || '',
        }));
        return json({ days: out, total: entries.length, hasMore: offset + limit < entries.length, from, to });
      }
      const by = params.get('by') === 'year' ? 'year' : 'month';
      const groups = new Map();
      for (const { d, photo } of entries) {
        const key = by === 'year' ? d.date.slice(0, 4) : d.date.slice(0, 7);
        let g = groups.get(key);
        if (!g) {
          g = {
            key, from: by === 'year' ? key + '-01-01' : key + '-01',
            to: by === 'year' ? key + '-12-31' : key + '-31',
            days: 0, photos: [], messages: 0, notes: 0, spend: 0,
          };
          groups.set(key, g);
        }
        g.days++;
        g.photos.push({ id: photo.id, date: d.date, ...(photo.url ? { url: photo.url } : {}) });
        g.messages += (d.messages || 0) + (d.telegram || 0);
        g.notes += d.notes || 0;
        g.spend += d.spend || 0;
      }
      const keys = [...groups.keys()].sort().reverse();
      const slice = keys.slice(offset, offset + limit).map((key) => {
        const g = groups.get(key);
        if (g.photos.length > 6) {
          const sampled = [];
          for (let i = 0; i < 6; i++) sampled.push(g.photos[Math.round(i * (g.photos.length - 1) / 5)]);
          g.photos = sampled;
        }
        return g;
      });
      return json({ groups: slice, total: keys.length, hasMore: offset + limit < keys.length, from, to, by });
    }
    return json({ error: 'not found' }, 404);
  };
})();
