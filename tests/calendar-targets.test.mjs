import test from 'node:test';
import assert from 'node:assert/strict';
import { dateKey, googleEvent, nextDay, validateRecord } from '../src/core.js';

const naverLink = 'https://naver.me/example';
const naverShare = `[네이버지도]\n숲길 카페\n서울 성동구 예시로 12\n${naverLink}`;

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
    await click({ action: 'day', date: dateKey() });
    await click({ action: 'day', date: dateKey() });
    assert.match(editor.innerHTML, /<h2 id="dialog-title">약속 수정<\/h2>/);
    assert.match(editor.innerHTML, /class="event-form"/);
    assert.doesNotMatch(editor.innerHTML, /name="(?:time|endDate|endTime|text)"/);
    await click({ action: 'close' });
    await click({ action: 'new', kind: 'event' });
    assert.match(editor.innerHTML, /class="event-form"[^>]*>[\s\S]*name="date"[\s\S]*name="title"[\s\S]*name="target"[\s\S]*class="event-place-card"[\s\S]*class="modal-actions"/);
    assert.match(editor.innerHTML, /name="target" value="shared" checked/);
    assert.match(editor.innerHTML, /name="target" value="member-1"/);
    assert.match(editor.innerHTML, /name="target" value="member-2"/);
    assert.match(editor.innerHTML, /name="location" value=""/);
    assert.match(editor.innerHTML, /id="event-place-input" type="text" value=""/);
    assert.match(editor.innerHTML, /href="https:\/\/map\.naver\.com\/p\/" target="_blank" rel="noopener noreferrer">네이버 지도 열기/);
    assert.doesNotMatch(editor.innerHTML, /카카오맵|Google 지도|<iframe/);
    assert.equal((editor.innerHTML.match(/class="form-error"/g) || []).length, 1);
    assert.doesNotMatch(editor.innerHTML, /event-place-panel|data-place-action/);
    assert.match(editor.innerHTML, /약속 추가/);
    assert.doesNotMatch(editor.innerHTML, /name="(?:time|endDate|endTime|text)"/);
    const place = '서울숲 & 카페';
    await submit('member-2', '', { location: place, time: '09:00', endDate: dateKey(), endTime: '10:00', text: '이전 양식 값' });
    const saved = [...rows.values()].find(row => row.data.target === 'member-2');
    assert.ok(saved);
    assert.equal(saved.data.location, place);
    assert.deepEqual(Object.keys(saved.data).sort(), ['date', 'location', 'target', 'title']);
    assert.match(app.innerHTML, /data-action="event-open-map"[^>]*href="https:\/\/map\.naver\.com\/p\/search\//);
    assert.match(app.innerHTML, /event-marker event-tone-female/);
    await click({ action: 'day', date: dateKey() });
    assert.match(editor.innerHTML, /<h2 id="dialog-title">수정할 일정 선택<\/h2>/);
    await click({ action: 'edit-event', id: saved.id });
    assert.match(editor.innerHTML, /name="target" value="member-2" checked/);
    assert.match(editor.innerHTML, /name="location" value="서울숲 &amp; 카페"/);
    await submit('member-1', saved.id, { location: naverShare });
    assert.equal(rows.get(saved.id).data.location, naverShare);
    assert.match(app.innerHTML, /class="event-place-info"><strong>숲길 카페<\/strong><span class="event-place-address">서울 성동구 예시로 12<\/span>/);
    assert.ok(app.innerHTML.includes(`href="${naverLink}"`));
    await click({ action: 'edit-event', id: saved.id });
    assert.match(editor.innerHTML, /id="event-place-input" type="text" value="숲길 카페"/);
    assert.match(editor.innerHTML, /data-place-address>서울 성동구 예시로 12/);
    assert.match(editor.innerHTML, /네이버 지도 열기/);
    let opened;
    globalThis.window.GEONJUKONG_NATIVE = { active: true };
    globalThis.location.assign = href => { opened = href; };
    await listeners.get('click')({ preventDefault() {}, target: { closest: () => ({ dataset: { action: 'event-open-map' }, href: naverLink }) } });
    assert.equal(opened, naverLink);
    delete globalThis.window.GEONJUKONG_NATIVE;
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
    assert.match(editor.innerHTML, /<h2 id="dialog-title">약속 수정<\/h2>/);
    assert.match(editor.innerHTML, /name="target" value="shared" checked/);
    assert.doesNotMatch(editor.innerHTML, /name="(?:time|endDate|endTime|text)"|기존 메모/);
    await submit('shared', 'legacy', { date: nextDay(dateKey()), time: '00:00', text: '' });
    assert.equal(rows.get('legacy').data.time, '15:00');
    assert.equal(rows.get('legacy').data.text, '기존 메모');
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
      const location = { shared: naverShare, 'member-1': naverLink, 'member-2': '' }[target];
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
    let payload;
    globalThis.fetch = async (url, options) => {
      assert.equal(options.method, 'PATCH');
      payload = JSON.parse(options.body);
      return Response.json({ id: 'event', ...payload });
    };
    const timedStart = { dateTime: new Date(2026, 10, 7, 9, 15, 45).toISOString() };
    const timedEnd = { dateTime: new Date(2026, 10, 8, 10, 15, 45).toISOString() };
    const previous = googleEvent({ start: timedStart, end: timedEnd, description: '기존 메모' }).data;
    await google.saveEvent({ title: '제목 수정', date: previous.date, location: naverLink }, 'event', previous);
    assert.equal(payload.location, naverLink);
    for (const key of ['start', 'end', 'description']) assert.ok(!(key in payload));
    await google.saveEvent({ title: '날짜 수정', date: '2026-11-09' }, 'event', previous);
    assert.deepEqual(payload.start, { dateTime: new Date(2026, 10, 9, 9, 15, 45).toISOString() });
    assert.deepEqual(payload.end, { dateTime: new Date(2026, 10, 10, 10, 15, 45).toISOString() });
    assert.ok(!('description' in payload));
    await google.saveEvent({ title: '종일 일정 수정', date: '2026-11-09' }, 'event', googleEvent({ start, end: { date: '2026-11-10' } }).data);
    assert.deepEqual(payload.start, { date: '2026-11-09' });
    assert.deepEqual(payload.end, { date: '2026-11-12' });
  } finally { google.disconnect(); globalThis.fetch = originalFetch; }
});

test('네이버지도 공유 문구에서 이름과 주소를 보존하고 안전한 링크만 사용한다', async () => {
  const { eventPlaceDetails } = await import('../src/event-place.js');
  const shared = { name: '숲길 카페', address: '서울 성동구 예시로 12', href: naverLink };
  assert.deepEqual(eventPlaceDetails(naverShare), shared);
  assert.deepEqual(eventPlaceDetails(naverShare.replaceAll('\n', '\r\n')), shared);
  assert.deepEqual(eventPlaceDetails(naverLink), { name: '네이버지도 장소', address: '', href: naverLink });
  assert.equal(eventPlaceDetails('https://m.place.naver.com/restaurant/123/home').href, 'https://m.place.naver.com/restaurant/123/home');
  assert.equal(eventPlaceDetails('https://map.naver.com/p/search/Seoul%20Forest').name, 'Seoul Forest');
  assert.equal(eventPlaceDetails('서울숲 & 카페').href, `https://map.naver.com/p/search/${encodeURIComponent('서울숲 & 카페')}`);
  for (const link of ['https://kko.to/example', 'https://maps.app.goo.gl/example', 'https://naver.me.example.com/example', 'https://naver.me@other.example/example', 'http://map.naver.com/p/']) {
    assert.equal(eventPlaceDetails(link).href, '');
  }
});

test('같은 장소 입력칸에서 이름과 붙여넣은 네이버 지도 공유 문구를 저장한다', async () => {
  const { bindEventPlaceField } = await import('../src/event-place.js');
  const control = (children = {}) => ({
    handlers: {}, hidden: false, value: '', validity: { valid: true },
    querySelector: selector => children[selector],
    addEventListener(type, handler) { this.handlers[type] = handler; },
    setCustomValidity(message) { this.validity.valid = !message; },
    reportValidity() { assert.equal(this.validity.valid, false); }
  });
  const selected = control(), input = control(), address = control(), open = control();
  const field = control({
    '[name="location"]': selected, '#event-place-input': input,
    '[data-place-address]': address, '.event-place-open': open
  });
  const form = control({ '.event-place-field': field });
  const changes = [];
  bindEventPlaceField(form, () => changes.push(selected.value));
  const paste = value => {
    let prevented = false;
    input.handlers.paste({ clipboardData: { getData: () => value }, preventDefault: () => { prevented = true; } });
    return prevented;
  };

  input.value = '서';
  input.handlers.input({ isComposing: true });
  assert.deepEqual(changes, []);
  input.value = '서울숲 & 카페';
  input.handlers.compositionend();
  assert.equal(selected.value, input.value);
  assert.equal(open.href, `https://map.naver.com/p/search/${encodeURIComponent(input.value)}`);

  assert.equal(paste('https://example.com/place'), true);
  assert.equal(input.validity.valid, false);
  assert.equal(selected.value, '서울숲 & 카페');
  assert.deepEqual(changes, ['서울숲 & 카페']);

  assert.equal(paste(naverShare), true);
  assert.equal(input.validity.valid, true);
  assert.equal(selected.value, naverShare);
  assert.equal(input.value, '숲길 카페');
  assert.equal(address.textContent, '서울 성동구 예시로 12');
  assert.equal(address.hidden, false);
  assert.equal(open.href, naverLink);
  input.handlers.blur();
  assert.equal(selected.value, naverShare);
  assert.deepEqual(changes, ['서울숲 & 카페', naverShare]);

  assert.equal(paste(naverLink), true);
  assert.equal(input.value, '네이버지도 장소');
  assert.equal(selected.value, naverLink);
  assert.equal(open.href, naverLink);
  assert.equal(address.hidden, true);

  assert.equal(paste('  서울숲  '), false);
  input.value = '  서울숲  ';
  input.handlers.input({});
  input.handlers.blur();
  assert.equal(selected.value, '서울숲');
  assert.equal(input.value, '서울숲');

  input.value = '';
  input.handlers.input({});
  assert.equal(selected.value, '');
  assert.equal(address.hidden, true);
  assert.equal(open.href, 'https://map.naver.com/p/');
  assert.deepEqual(changes, ['서울숲 & 카페', naverShare, naverLink, '서울숲', '']);
});
