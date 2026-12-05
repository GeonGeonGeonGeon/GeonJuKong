import { escapeHtml as e, EVENT_LOCATION_LIMIT } from './core.js';

const naverMap = 'https://map.naver.com/p/';
const naverHosts = ['map.naver.com', 'm.map.naver.com', 'place.naver.com', 'm.place.naver.com', 'pcmap.place.naver.com'];
const linkPattern = /(?:[a-z][a-z\d+.-]*:\/\/|www\.)[^\s<>"]+/gi;

function naverPlaceLink(value) {
  let url;
  try { url = new URL(value); } catch { return null; }
  if (url.protocol !== 'https:' || url.port || url.username || url.password) return null;
  if (naverHosts.includes(url.hostname) || (url.hostname === 'naver.me' && /^\/[\w-]+\/?$/.test(url.pathname))) return url;
  return null;
}

function parseLocation(value) {
  const text = typeof value === 'string' ? value.trim() : '';
  const links = text.match(linkPattern) || [];
  const url = links.length === 1 ? naverPlaceLink(links[0]) : null;
  const [name = '', ...address] = text.replace(linkPattern, '').replace(/^\[네이버\s*지도\]\s*/, '')
    .split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  return { name, address: address.join(' '), url, invalidLink: links.length > 0 && !url };
}

function searchUrl(query) {
  const path = encodeURIComponent(query.slice(0, 180).replace(/[\uD800-\uDFFF]/gu, '\uFFFD'));
  return path ? `${naverMap}search/${path}` : naverMap;
}

function nameFromLink(url) {
  const query = url.searchParams.get('query');
  if (query) return query;
  const search = url.pathname.match(/^\/p\/search\/([^/]+)\/?$/)?.[1];
  if (!search) return '';
  try { return decodeURIComponent(search); } catch { return search; }
}

export function eventPlaceDetails(value) {
  const { name, address, url, invalidLink } = parseLocation(value);
  if (url) return { name: name || nameFromLink(url) || '네이버지도 장소', address, href: url.href };
  if (invalidLink) return { name: name || '저장된 장소', address, href: '' };
  return { name, address, href: name ? searchUrl([name, address].filter(Boolean).join(' ')) : '' };
}

function mapLink(href, className) {
  return `<a class="${className}" data-action="event-open-map" href="${e(href)}" target="_blank" rel="noopener noreferrer"${href ? '' : ' hidden'}>네이버지도 열기</a>`;
}

export function eventPlaceSummary(value) {
  const place = eventPlaceDetails(value);
  if (!place.name) return '';
  return `<div class="event-place-info"><strong>${e(place.name)}</strong>${place.address ? `<span class="event-place-address">${e(place.address)}</span>` : ''}${place.href ? mapLink(place.href, 'event-place-link') : ''}</div>`;
}

export function eventPlacePicker(value, recent, pin) {
  const place = eventPlaceDetails(value);
  const choices = recent.map(location => {
    const info = eventPlaceDetails(location);
    return `<button class="secondary" type="button" data-place-action="choose" data-place-value="${e(location)}">${e(info.name)}${info.address ? `<span class="event-place-address">${e(info.address)}</span>` : ''}</button>`;
  }).join('');
  return `<div class="event-place-field">
    <span id="event-place-label" class="event-place-caption">장소</span>
    <input type="hidden" name="location" value="${e(value)}">
    <div class="event-place-card"${place.href ? ' data-has-map' : ''}>
      <button type="button" class="event-place-toggle" data-place-action="toggle" aria-labelledby="event-place-label event-place-value" aria-expanded="false" aria-controls="event-place-panel">
        <span class="event-place-graphic" aria-hidden="true">${pin}</span>
        <span class="event-place-card-body">
          <span class="event-place-info"><strong id="event-place-value">${e(place.name || '장소 선택')}</strong><span class="event-place-address" data-place-address${place.address ? '' : ' hidden'}>${e(place.address)}</span></span>
          <span class="event-place-toggle-label" aria-hidden="true">선택</span>
        </span>
      </button>
      ${mapLink(place.href, 'event-place-link event-place-open')}
    </div>
    <div id="event-place-panel" class="event-place-panel" hidden>
      <div class="event-place-actions"><a class="secondary" data-action="event-open-map" data-place-search href="${naverMap}" target="_blank" rel="noopener noreferrer">네이버지도에서 검색</a></div>
      <textarea id="event-place-query" rows="3" maxlength="${EVENT_LOCATION_LIMIT}" aria-label="네이버지도 공유 문구 또는 장소 이름" placeholder="네이버지도 공유 문구 또는 장소 이름" spellcheck="false"></textarea>
      <div class="event-place-actions">
        <button class="primary" type="button" data-place-action="apply">이 장소 선택</button>
        <button class="text-button danger" type="button" data-place-action="clear"${value ? '' : ' hidden'}>장소 지우기</button>
      </div>
      ${choices ? `<div class="event-place-options" aria-label="최근 장소" role="group"><span>최근 장소</span>${choices}</div>` : ''}
      <p class="event-place-error" role="alert" data-place-error hidden></p>
    </div>
  </div>`;
}

export function bindEventPlacePicker(form, onChange) {
  const field = form?.querySelector('.event-place-field');
  if (!field) return;
  const selected = field.querySelector('[name="location"]');
  const card = field.querySelector('.event-place-card');
  const toggle = field.querySelector('[data-place-action="toggle"]');
  const panel = field.querySelector('#event-place-panel');
  const input = field.querySelector('#event-place-query');
  const name = field.querySelector('#event-place-value');
  const address = field.querySelector('[data-place-address]');
  const error = field.querySelector('[data-place-error]');
  const clear = field.querySelector('[data-place-action="clear"]');
  const search = field.querySelector('[data-place-search]');
  const openMap = field.querySelector('.event-place-open');

  function updateCard() {
    const place = eventPlaceDetails(selected.value);
    name.textContent = place.name || '장소 선택';
    address.textContent = place.address;
    address.hidden = !place.address;
    clear.hidden = !selected.value;
    openMap.href = place.href;
    openMap.hidden = !place.href;
    card.toggleAttribute('data-has-map', Boolean(place.href));
  }

  function updateSearch() {
    const place = eventPlaceDetails(input.value);
    search.href = place.href || naverMap;
    error.hidden = true;
  }

  function setPanel(open) {
    panel.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
    if (open) {
      input.value = selected.value;
      updateSearch();
    } else toggle.focus();
  }

  function choose(value) {
    if (selected.value !== value) {
      selected.value = value;
      updateCard();
      onChange();
    }
    setPanel(false);
  }

  function apply() {
    const value = input.value.trim();
    const place = parseLocation(value);
    let message = '';
    if (!place.name && !place.url && !place.invalidLink) message = '장소 이름이나 네이버지도 공유 문구를 입력해 주세요.';
    else if (place.invalidLink) message = '네이버지도 공유 링크 하나를 붙여 넣어 주세요.';
    error.textContent = message;
    error.hidden = !message;
    if (message) { input.focus(); return false; }
    choose(value);
    return true;
  }

  field.addEventListener('click', event => {
    const button = event.target.closest('[data-place-action]');
    if (!button) return;
    const { placeAction, placeValue } = button.dataset;
    if (placeAction === 'toggle') setPanel(panel.hidden);
    if (placeAction === 'apply') apply();
    if (placeAction === 'choose') choose(placeValue);
    if (placeAction === 'clear') choose('');
  });
  input.addEventListener('input', updateSearch);
  form.addEventListener('submit', event => {
    if (!panel.hidden && input.value.trim() && input.value.trim() !== selected.value && !apply()) {
      event.preventDefault();
      event.stopPropagation();
    }
  });
}
