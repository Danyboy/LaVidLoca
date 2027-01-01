import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const script = fs.readFileSync(path.join(root, 'scripts', 'static_demo.js'), 'utf8');
const pushkin = JSON.parse(fs.readFileSync(path.join(root, 'examples', 'pushkin', 'pushkin.en.json'), 'utf8'));

function syntheticDataset() {
  const days = [];
  for (let d = 1; d <= 8; d++) {
    const date = `2020-01-0${d}`;
    days.push({
      date,
      photos: d === 1
        ? [{ id: 'p1', url: 'assets/demo-photos/p1.jpg' }, { id: 'video', video: true }]
        : [{ id: `p${d}`, favorite: d === 2, url: `assets/demo-photos/p${d}.jpg` }],
      photo_count: d === 1 ? 2 : 1,
      messages: d === 1 ? 1 : 0,
      telegram: d === 1 ? 1 : 0,
      notes: d === 1 ? 1 : 0,
      spend: d === 1 ? 10 : 0,
      city: d === 1 ? 'Moscow' : 'Kazan',
      note_items: d === 1 ? [{
        id: 'n1', time: '10:00', title: 'Note One', text: 'Alpha text', tags: ['tag'], folder: 'Work', source: 'user',
      }] : [],
      transactions: d === 1 ? [{
        t: '10:00', payee: 'Cafe', category: 'Food', comment: 'Lunch', amount: 100, currency: 'RUB',
      }] : [],
      music: d === 1 ? [{ id: 'm1', artist: 'Band', title: 'Song', album: 'Album', source: 'vk' }] : [],
      message_items: d === 1 ? [{ id: 'msg1', thread: 't1', platform: 'vk', person: 'Stas', text: 'hello' }] : [],
      post_items: d === 1 ? [{ id: 'post1', platform: 'telegram', kind: 'post', author: 'Stas', chat: 'News', title: 'Post', text: 'Hello archive friends', time: '11:00' }] : [],
    });
  }
  days.push({ date: '2020-02-03', photos: [], photo_count: 0, note_items: [] });
  return {
    meta: { min_date: '2020-01-01', max_date: '2020-03-31' },
    days,
    books: [
      { id: 'b1', title: 'Alpha Book', author: 'Author', status: 'read', year: 2020, genre: 'Sci-Fi', note: 'great', annotations: [{ text: 'quote' }] },
      { id: 'b2', title: 'Beta Book', author: 'Two', status: 'unread' },
    ],
    people: [{
      id: 'per1', name: 'Stas', aliases: ['Стас'], from: '2000-01-01', to: '2020-01-01',
      identities: [{ platform: 'vk', thread: 't1' }],
    }],
    events: [{ id: 'e1', date: '2020-01-01', title: 'Event' }],
    media: [{ id: 'film1', title: 'Film' }],
    music: [{ id: 'me1', date: '2020-01-01', artist: 'Band', title: 'Song' }],
    music_library: [{ id: 't1', title: 'Track' }],
  };
}

function createHarness({ lang = 'en', cookie = '', pathname = '/', search = '', data = syntheticDataset(), dataStatus = 200 } = {}) {
  const requests = [];
  const i18n = { lang };
  const origFetch = async (input) => {
    const url = typeof input === 'string' ? input : input.url;
    requests.push(url);
    if (url.endsWith('demo/pushkin.en.json') || url.endsWith('demo/pushkin.ru.json')) {
      const body = url.endsWith('pushkin.ru.json') ? { ...data, meta: { ...data.meta, lang: 'ru' } } : data;
      return new Response(JSON.stringify(body), {
        status: dataStatus,
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
      });
    }
    return new Response('upstream:' + url, { status: 200 });
  };
  const window = { fetch: origFetch, LifeI18n: i18n };
  const doc = { cookie };
  const location = {
    origin: 'https://demo.test',
    pathname,
    search,
    get href() { return this.origin + this.pathname + this.search; },
  };
  const history = {
    calls: [],
    replaceState(...args) { this.calls.push(args); },
  };
  const sandbox = {
    window,
    document: doc,
    location,
    history,
    URL,
    Response,
    encodeURIComponent,
    decodeURIComponent,
  };
  vm.createContext(sandbox);
  vm.runInContext(script, sandbox);
  const fetch = window.fetch;
  const url = (p) => 'https://demo.test' + p;
  return {
    fetch,
    doc,
    i18n,
    requests,
    history,
    async getJSON(p, init) {
      const res = await fetch(url(p), init);
      return { res, body: await res.json() };
    },
  };
}

test('static demo sets cookie, opens the Pushkin date and loads EN data', async () => {
  const h = createHarness({ data: pushkin });
  assert.match(h.doc.cookie, /life_demo=pushkin/);
  assert.equal(h.history.calls.length, 1);
  assert.equal(h.history.calls[0][2], '/?date=1799-06-06&zoom=life&play=1');

  const { res, body } = await h.getJSON('/api/bootstrap');
  assert.equal(res.status, 200);
  assert.equal(body.meta.title, pushkin.meta.title);
  assert.ok(h.requests[0].endsWith('/demo/pushkin.en.json'));
});

test('static demo root rewrite also works for index.html and skips when query exists', () => {
  const index = createHarness({ pathname: '/index.html' });
  assert.equal(index.history.calls.length, 1);
  const withQuery = createHarness({ search: '?date=1800-01-01' });
  assert.equal(withQuery.history.calls.length, 0);
});

test('static demo switches dataset language with LifeI18n', async () => {
  const h = createHarness({ lang: 'ru' });
  let out = await h.getJSON('/api/bootstrap');
  assert.equal(out.body.meta.lang, 'ru');
  assert.ok(h.requests.at(-1).endsWith('/demo/pushkin.ru.json'));
  h.i18n.lang = 'en';
  out = await h.getJSON('/api/bootstrap');
  assert.equal(out.body.meta.lang, undefined);
  assert.ok(h.requests.at(-1).endsWith('/demo/pushkin.en.json'));
});

test('static demo exposes read-only app endpoints', async () => {
  const h = createHarness();

  let out = await h.getJSON('/api/me');
  assert.equal(out.body.user, 'demo');

  out = await h.getJSON('/api/day/2020-01-01');
  assert.equal(out.body.date, '2020-01-01');
  out = await h.getJSON('/api/day/1999-01-01');
  assert.equal(out.res.status, 404);

  out = await h.getJSON('/api/period?from=2020-01-01&to=2020-01-03');
  assert.deepEqual(out.body.days.map((d) => d.date), ['2020-01-01', '2020-01-02']);

  out = await h.getJSON('/api/thread?date=2020-01-01&thread=t1');
  assert.equal(out.body.messages.length, 1);
  out = await h.getJSON('/api/thread?date=2020-01-01&thread=t1&platform=telegram');
  assert.equal(out.body.messages.length, 0);

  out = await h.getJSON('/api/person/per1');
  assert.equal(out.body.person.name, 'Stas');
  assert.equal(out.body.messages.length, 1);
  out = await h.getJSON('/api/person/missing');
  assert.equal(out.res.status, 404);

  out = await h.getJSON('/api/photo/p1/people');
  assert.deepEqual(out.body.names, []);

  // Photo ids map back to the demo dataset's public image URL.
  const photoRes = await h.fetch('https://demo.test/api/photo/p1?size=preview');
  assert.equal(photoRes.status, 200);
  assert.equal(await photoRes.text(), 'upstream:https://demo.test/assets/demo-photos/p1.jpg');
  const missingPhoto = await h.getJSON('/api/photo/missing');
  assert.equal(missingPhoto.res.status, 404);

  out = await h.getJSON('/api/notes/folders');
  assert.deepEqual(out.body.folders, [{ name: 'Work', count: 1 }]);
  out = await h.getJSON('/api/notes?q=alpha');
  assert.equal(out.body.notes.length, 1);
  assert.equal(out.body.notes[0].date, '2020-01-01');
  out = await h.getJSON('/api/notes?folder=Missing');
  assert.equal(out.body.notes.length, 0);
  out = await h.getJSON('/api/notes?limit=0');
  assert.equal(out.body.notes.length, 1);
  out = await h.getJSON('/api/notes/n1');
  assert.equal(out.body.title, 'Note One');
  out = await h.getJSON('/api/notes/missing');
  assert.equal(out.res.status, 404);

  out = await h.getJSON('/api/books');
  assert.equal(out.body.meta.total, 2);
  assert.equal(out.body.meta.read, 1);
  assert.equal(out.body.meta.unread, 1);
  assert.equal(out.body.meta.annotations, 1);
  out = await h.getJSON('/api/books?q=alpha&status=read');
  assert.equal(out.body.books.length, 1);
  out = await h.getJSON('/api/books?status=unread');
  assert.equal(out.body.books[0].id, 'b2');

  out = await h.getJSON('/api/events');
  assert.equal(out.body.items[0].id, 'e1');
  out = await h.getJSON('/api/media');
  assert.equal(out.body.items[0].id, 'film1');
  out = await h.getJSON('/api/blog');
  assert.equal(out.body.posts.length, 1);
  assert.equal(out.body.posts[0].date, '2020-01-01');
  assert.equal(out.body.meta.by_platform.telegram, 1);
  out = await h.getJSON('/api/music/events');
  assert.equal(out.body.events[0].id, 'me1');
  out = await h.getJSON('/api/music/library');
  assert.equal(out.body.tracks[0].id, 't1');
  out = await h.getJSON('/api/music/albums');
  assert.deepEqual(out.body, { albums: [], hasMore: false });
  out = await h.getJSON('/api/music/search');
  assert.deepEqual(out.body, { songs: [], configured: false });
});

test('static demo search covers people, books, notes, transactions and music', async () => {
  const h = createHarness();
  let out = await h.getJSON('/api/search?q=a');
  assert.deepEqual(out.body.results, []);

  out = await h.getJSON('/api/search?q=alpha');
  assert.deepEqual(out.body.results.map((r) => r.kind).sort(), ['book', 'note']);
  assert.equal(out.body.count, out.body.results.length);

  out = await h.getJSON('/api/search?q=stas&kind=people');
  assert.equal(out.body.results.length, 1);
  assert.equal(out.body.results[0].kind, 'person');
  assert.match(out.body.results[0].snippet, /2000–2020/);

  out = await h.getJSON('/api/search?q=lunch&kind=transactions');
  assert.equal(out.body.results[0].kind, 'transaction');
  out = await h.getJSON('/api/search?q=band&kind=music');
  assert.equal(out.body.results[0].kind, 'music');
  out = await h.getJSON('/api/search?q=alpha&kind=books&limit=1');
  assert.equal(out.body.results.length, 1);
});

test('static demo calendar paginates days and groups with sampled photos', async () => {
  const h = createHarness();
  let out = await h.getJSON('/api/calendar?from=2020-01-01&to=2020-12-31&limit=3&offset=0');
  assert.equal(out.body.total, 8);
  assert.equal(out.body.hasMore, true);
  assert.equal(out.body.days.length, 3);
  assert.equal(out.body.days[0].date, '2020-01-08');
  assert.equal(out.body.days[2].date, '2020-01-06');

  out = await h.getJSON('/api/calendar?from=2020-01-01&to=2020-12-31&limit=3&offset=6');
  assert.equal(out.body.days.length, 2);
  assert.equal(out.body.hasMore, false);
  assert.equal(out.body.days[1].date, '2020-01-01');
  assert.equal(out.body.days[1].photo.id, 'p1');
  assert.equal(out.body.days[1].messages, 2);
  assert.equal(out.body.days[1].spend, 10);

  out = await h.getJSON('/api/calendar?from=2099-01-01&to=2100-01-01');
  assert.equal(out.body.from, '2020-01-01');
  assert.equal(out.body.to, '2020-03-31');
  assert.equal(out.body.total, 8);

  out = await h.getJSON('/api/calendar/groups?by=month&from=2020-01-01&to=2020-12-31');
  assert.equal(out.body.total, 1);
  assert.equal(out.body.by, 'month');
  const group = out.body.groups[0];
  assert.equal(group.key, '2020-01');
  assert.equal(group.from, '2020-01-01');
  assert.equal(group.to, '2020-01-31');
  assert.equal(group.days, 8);
  assert.equal(group.photos.length, 6);
  assert.equal(group.photos[0].date, '2020-01-08');
  assert.equal(group.photos[5].date, '2020-01-01');
  assert.equal(group.messages, 2);
  assert.equal(group.notes, 1);
  assert.equal(group.spend, 10);

  out = await h.getJSON('/api/calendar/groups?by=year&from=2020-01-01&to=2020-12-31');
  assert.equal(out.body.groups[0].key, '2020');
  assert.equal(out.body.groups[0].from, '2020-01-01');
  assert.equal(out.body.groups[0].to, '2020-12-31');
});

test('static demo intercepts favorites and passes non-API requests through', async () => {
  const h = createHarness();
  let res = await h.fetch('https://demo.test/api/favorite/book/b1', { method: 'POST', body: JSON.stringify({ favorite: false }) });
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { kind: 'book', id: 'b1', favorite: false });
  res = await h.fetch('https://demo.test/api/notes', { method: 'POST', body: '{}' });
  assert.equal(res.status, 503);
  assert.deepEqual(await res.json(), { error: 'static demo' });

  res = await h.fetch('https://demo.test/logout', { method: 'POST' });
  assert.equal(res.status, 204);
  assert.equal(h.requests.length, 0);

  res = await h.fetch('https://demo.test/assets/app.js');
  assert.equal(await res.text(), 'upstream:https://demo.test/assets/app.js');
  res = await h.fetch('https://other.test/api/bootstrap');
  assert.equal(await res.text(), 'upstream:https://other.test/api/bootstrap');

  res = await h.fetch('https://demo.test/api/unknown');
  assert.equal(res.status, 404);
  assert.deepEqual(await res.json(), { error: 'not found' });
});

test('static demo reports dataset loading failure', async () => {
  const h = createHarness({ dataStatus: 500 });
  await assert.rejects(() => h.fetch('https://demo.test/api/bootstrap'), /demo data 500/);
});
