import test from 'node:test';
import assert from 'node:assert/strict';
import { dateKey, googleEvent, validateRecord } from '../src/core.js';

test('일정 대상은 프로필 이름으로 선택하고 저장·수정·계정 전환 후에도 유지한다', async () => {
  const values = new Map([['geonjukong-seeded', '1'], ['geonjukong-demo-profiles', JSON.stringify([
    { user_id: 'demo-me', data: { name: '건우' } },
    { user_id: 'demo-partner', data: { name: '주희 <♡>' } }
  ])]]);
  const rows = new Map(), listeners = new Map();
  const app = { innerHTML: '' }, toast = { textContent: '', classList: { add() {}, remove() {} } };
  const editor = { innerHTML: '', open: false, showModal() { this.open = true; }, close() { this.open = false; }, addEventListener() {} };
  globalThis.window = { APP_CONFIG: {}, addEventListener() {}, scrollTo() {} };
  Object.defineProperty(globalThis, 'navigator', { value: {}, configurable: true });
  globalThis.document = { querySelector: selector => ({ '#app': app, '#editor': editor, '#toast': toast })[selector] || null, querySelectorAll: () => [], addEventListener: (type, fn) => listeners.set(type, fn), activeElement: { matches: () => false } };
  globalThis.localStorage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key) };
  globalThis.sessionStorage = globalThis.localStorage;
  globalThis.location = { href: 'http://localhost:4173/', origin: 'http://localhost:4173', pathname: '/', hash: '#calendar' };
  globalThis.history = { replaceState() {} };
  const originalInterval = globalThis.setInterval, originalFormData = globalThis.FormData;
  globalThis.setInterval = () => 0;
  globalThis.FormData = class { constructor(form) { this.values = Object.entries(form.values); } [Symbol.iterator]() { return this.values[Symbol.iterator](); } };
  const { local } = await import('../src/storage.js');
  local.list = async () => [...rows.values()];
  local.put = async row => rows.set(row.id, row);
  const click = dataset => listeners.get('click')({ target: { closest: () => ({ dataset }) } });
  const submit = async (target, id = '', fields = {}) => {
    const error = { textContent: '' }, button = { textContent: '저장', isConnected: true };
    await listeners.get('submit')({ preventDefault() {}, target: { id: 'record-form', dataset: { kind: 'event', id }, values: { title: '병원 예약', date: dateKey(), target, ...fields }, querySelector: selector => selector === '[type="submit"]' ? button : error } });
    assert.equal(error.textContent, '');
  };
  try {
    rows.set('legacy', { id: 'legacy', kind: 'event', author_id: 'demo-me', data: { title: '기존 일정', date: dateKey(), location: '서울숲', time: '15:00', text: '기존 메모' } });
    await import('../src/app.js?calendar-targets');
    for (let i = 0; i < 30 && !app.innerHTML.includes('calendar-grid'); i++) await new Promise(resolve => setTimeout(resolve, 5));
    assert.match(app.innerHTML, /event-tone-shared/);
    assert.match(app.innerHTML, /건우 일정/);
    assert.match(app.innerHTML, /주희 &lt;♡&gt; 일정/);
    await click({ action: 'new', kind: 'event' });
    assert.match(editor.innerHTML, /name="target" value="shared" checked/);
    assert.match(editor.innerHTML, /name="target" value="member-1"/);
    assert.match(editor.innerHTML, /name="target" value="member-2"/);
    assert.match(editor.innerHTML, /name="location" value=""/);
    assert.match(editor.innerHTML, /네이버지도에서 검색/);
    assert.match(editor.innerHTML, /카카오맵에서 검색/);
    assert.equal((editor.innerHTML.match(/class="form-error"/g) || []).length, 1);
    assert.match(editor.innerHTML, /data-place-value="서울숲"/);
    assert.match(editor.innerHTML, /약속 추가/);
    assert.doesNotMatch(editor.innerHTML, /name="(?:time|endDate|endTime|text)"/);
    const place = '서울숲 & 카페';
    await submit('member-2', '', { location: place });
    const saved = [...rows.values()].find(row => row.data.target === 'member-2');
    assert.ok(saved);
    assert.equal(saved.data.location, place);
    assert.equal(saved.data.time, undefined);
    assert.match(app.innerHTML, /data-action="event-open-map"[^>]*href="https:\/\/www\.google\.com\/maps\/search\/\?api=1&amp;query=/);
    assert.match(app.innerHTML, /event-marker event-tone-female/);
    await click({ action: 'edit-event', id: saved.id });
    assert.match(editor.innerHTML, /name="target" value="member-2" checked/);
    assert.match(editor.innerHTML, /name="location" value="서울숲 &amp; 카페"/);
    for (const [location, label] of [['https://naver.me/example', '네이버지도'], ['https://kko.to/example', '카카오맵']]) {
      await submit('member-1', saved.id, { location });
      assert.equal(rows.get(saved.id).data.location, location);
      assert.ok(app.innerHTML.includes(`href="${location}"`));
      await click({ action: 'edit-event', id: saved.id });
      assert.ok(editor.innerHTML.includes(`name="location" value="${location}"`));
      assert.ok(editor.innerHTML.includes(`${label} 열기`));
    }
    await submit('member-1', saved.id, { location: '' });
    assert.equal(rows.get(saved.id).data.target, 'member-1');
    assert.equal(rows.get(saved.id).data.location, '');
    assert.match(app.innerHTML, /event-marker event-tone-male/);
    await listeners.get('change')({ target: { id: 'demo-person', value: 'demo-partner' } });
    await click({ action: 'edit-event', id: saved.id });
    assert.match(editor.innerHTML, /name="target" value="member-1" checked/);
    await submit('shared', saved.id);
    assert.equal(rows.get(saved.id).data.target, 'shared');
    await click({ action: 'edit-event', id: 'legacy' });
    assert.match(editor.innerHTML, /name="target" value="shared" checked/);
    assert.match(editor.innerHTML, /name="time" type="time" value="15:00"/);
    assert.match(editor.innerHTML, /기존 메모/);
    values.set('geonjukong-demo-profiles', JSON.stringify([{ user_id: 'demo-me', data: { name: '새 이름' } }]));
    await click({ action: 'refresh' });
    assert.match(app.innerHTML, /새 이름 일정/);
    assert.throws(() => validateRecord('event', { title: '잘못된 대상', date: dateKey(), target: 'invalid' }), /일정 대상/);
  } finally { globalThis.setInterval = originalInterval; globalThis.FormData = originalFormData; }
});

test('Google 일정 대상은 공유 속성으로 왕복하며 기존 일정은 공용으로 읽는다', async () => {
  globalThis.window = { APP_CONFIG: { calendarId: 'shared-calendar' } };
  const { google } = await import('../src/google.js?calendar-targets');
  google.setTokenProvider(async () => ({ access_token: 'test-token', expires_in: 3600 }));
  const originalFetch = globalThis.fetch;
  const start = { date: '2026-11-07' }, end = { date: '2026-11-08' };
  try {
    for (const target of ['shared', 'member-1', 'member-2']) {
      const location = { shared: 'https://naver.me/example', 'member-1': 'https://kko.to/example', 'member-2': '' }[target];
      globalThis.fetch = async (url, options) => {
        const body = JSON.parse(options.body);
        assert.equal(body.extendedProperties.shared.geonjukongTarget, target);
        assert.equal(body.location, location);
        assert.equal(options.method, target === 'shared' ? 'POST' : 'PATCH');
        assert.deepEqual(body.start, start);
        assert.deepEqual(body.end, end);
        return Response.json({ id: 'event', ...body });
      };
      const result = await google.saveEvent({ title: '약속', date: start.date, target, location }, target === 'shared' ? undefined : 'event');
      assert.equal(googleEvent(result).data.target, target);
      assert.equal(googleEvent(result).data.location, location);
    }
    assert.equal(googleEvent({ start, end }).data.target, 'shared');
    assert.equal(googleEvent({ start, end, extendedProperties: { shared: { geonjukongTarget: 'unknown' } } }).data.target, 'shared');
  } finally { google.disconnect(); globalThis.fetch = originalFetch; }
});

test('지도 서비스별 공유 링크를 보존하고 Google 지도만 임베드한다', async () => {
  const { eventPlaceEmbed, eventPlaceName, eventPlaceUrl } = await import('../src/event-place.js');
  const search = new URL(eventPlaceUrl('서울숲 & 카페'));
  assert.equal(search.origin, 'https://www.google.com');
  assert.equal(search.searchParams.get('api'), '1');
  assert.equal(search.searchParams.get('query'), '서울숲 & 카페');
  const share = 'https://maps.app.goo.gl/example';
  assert.equal(eventPlaceUrl(share), share);
  assert.equal(eventPlaceEmbed(share, 'test-key'), '');
  assert.equal(eventPlaceName('https://www.google.com/maps/place/Seoul+Forest'), 'Seoul Forest');
  assert.equal(new URL(eventPlaceUrl('https://maps.app.goo.gl.example.com/')).hostname, 'www.google.com');
  assert.equal(eventPlaceEmbed('서울숲', ''), '');
  const embed = new URL(eventPlaceEmbed('서울숲', 'test-key'));
  assert.equal(embed.pathname, '/maps/embed/v1/place');
  assert.equal(embed.searchParams.get('q'), '서울숲');
  const sharedEmbed = 'https://www.google.com/maps/embed?pb=example';
  assert.equal(eventPlaceEmbed(sharedEmbed, ''), sharedEmbed);
  for (const [link, label] of [
    ['https://naver.me/example', '네이버지도'],
    ['https://map.naver.com/p/entry/place/123', '네이버지도'],
    ['https://m.place.naver.com/restaurant/123/home', '네이버지도'],
    ['https://kko.to/example', '카카오맵'],
    ['https://map.kakao.com/link/map/123', '카카오맵'],
    ['https://place.map.kakao.com/123', '카카오맵'],
    ['https://applink.map.kakao.com/place?id=123', '카카오맵']
  ]) {
    assert.equal(eventPlaceUrl(link), link);
    assert.equal(eventPlaceName(link), `${label}에 연결된 장소`);
    assert.equal(eventPlaceEmbed(link, 'test-key'), '');
  }
  for (const link of ['https://naver.me.example.com/example', 'https://kko.to@other.example/example', 'http://map.kakao.com/link/map/123']) {
    assert.equal(new URL(eventPlaceUrl(link)).hostname, 'www.google.com');
  }
});

test('장소 카드의 입력 중에는 저장하지 않고 장소 선택·지우기만 반영한다', async () => {
  const { bindEventPlacePicker } = await import('../src/event-place.js');
  const control = (children = {}) => ({
    handlers: {}, hidden: false, value: '',
    querySelector: selector => children[selector],
    addEventListener(type, handler) { this.handlers[type] = handler; },
    setAttribute(name, value) { this[name] = value; },
    removeAttribute(name) { delete this[name]; },
    focus() {}
  });
  const selected = control(), toggle = control(), panel = control(), input = control();
  const error = control(), summary = control(), mapLink = control(), frame = control();
  const preview = control({ iframe: frame });
  const field = control({
    '[name="location"]': selected, '[data-place-action="toggle"]': toggle,
    '#event-place-panel': panel, '#event-place-query': input, '#event-place-value': summary,
    '[data-place-error]': error, '[data-place-action="clear"]': control(),
    '[data-place-selected]': control({ a: mapLink }), details: preview
  });
  const searchLinks = ['naver', 'kakao', 'google'].map(placeSearch => ({ dataset: { placeSearch } }));
  field.querySelectorAll = selector => selector === '[data-place-search]' ? searchLinks : [];
  const form = control({ '.event-place-field': field });
  panel.hidden = true;
  let changes = 0;
  bindEventPlacePicker(form, 'test-key', () => changes++);
  const click = (placeAction, placeValue) => field.handlers.click({ target: { closest: () => ({ dataset: { placeAction, placeValue } }) } });

  click('toggle');
  input.value = '서울숲 & 카페';
  input.handlers.input();
  assert.equal(searchLinks[0].href, `https://map.naver.com/p/search/${encodeURIComponent(input.value)}`);
  assert.equal(searchLinks[1].href, `https://map.kakao.com/link/search/${encodeURIComponent(input.value)}`);
  assert.equal(new URL(searchLinks[2].href).searchParams.get('query'), input.value);
  input.value = 'https://example.com/place';
  input.handlers.input();
  click('apply');
  assert.equal(error.hidden, false);
  assert.equal(changes, 0);
  assert.equal(panel.hidden, false);
  click('choose', '서울숲');
  assert.equal(selected.value, '서울숲');
  assert.equal(summary.textContent, '서울숲');
  assert.equal(panel.hidden, true);
  assert.equal(changes, 1);
  assert.equal(frame.src, undefined);
  preview.open = true;
  preview.handlers.toggle();
  assert.equal(new URL(frame.src).searchParams.get('q'), '서울숲');
  assert.equal(new URL(mapLink.href).searchParams.get('query'), '서울숲');

  click('toggle');
  click('clear');
  assert.equal(selected.value, '');
  assert.equal(frame.src, undefined);
  assert.equal(changes, 2);
  click('toggle');
  input.value = '  서울숲  ';
  form.handlers.submit({ preventDefault: assert.fail, stopPropagation: assert.fail });
  assert.equal(selected.value, '서울숲');
  assert.equal(changes, 3);
  click('toggle');
  let pastedLink = false;
  input.handlers.paste({ clipboardData: { getData: () => '서울숲\n서울특별시 성동구\nhttps://kko.to/example' }, preventDefault() { pastedLink = true; } });
  assert.equal(pastedLink, true);
  assert.equal(input.value, 'https://kko.to/example');
  assert.equal(changes, 3);
  click('apply');
  assert.equal(selected.value, 'https://kko.to/example');
  assert.equal(mapLink.href, selected.value);
  assert.equal(mapLink.textContent, '카카오맵 열기');
  assert.equal(preview.hidden, true);
  assert.equal(changes, 4);
});
