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
  return `<a class="${className}" data-action="event-open-map" href="${e(href)}" target="_blank" rel="noopener noreferrer">네이버 지도 열기</a>`;
}

export function eventPlaceSummary(value) {
  const place = eventPlaceDetails(value);
  if (!place.name) return '';
  return `<div class="event-place-info"><strong>${e(place.name)}</strong>${place.address ? `<span class="event-place-address">${e(place.address)}</span>` : ''}${place.href ? mapLink(place.href, 'event-place-link') : ''}</div>`;
}

export function eventPlaceField(value, pin) {
  const place = eventPlaceDetails(value);
  return `<div class="event-place-field">
    <label for="event-place-input" class="event-place-caption">장소</label>
    <input type="hidden" name="location" value="${e(value)}">
    <div class="event-place-card">
      <span class="event-place-graphic" aria-hidden="true">${pin}</span>
      <div class="event-place-card-body">
        <div class="event-place-info">
          <input id="event-place-input" type="text" value="${e(place.name)}" maxlength="${EVENT_LOCATION_LIMIT}" placeholder="장소 이름 또는 링크" autocomplete="off" spellcheck="false">
          <span class="event-place-address" data-place-address${place.address ? '' : ' hidden'}>${e(place.address)}</span>
        </div>
        ${mapLink(place.href || naverMap, 'event-place-link event-place-open')}
      </div>
    </div>
  </div>`;
}

export function bindEventPlaceField(form, onChange) {
  const field = form?.querySelector('.event-place-field');
  if (!field) return;
  const selected = field.querySelector('[name="location"]');
  const input = field.querySelector('#event-place-input');
  const address = field.querySelector('[data-place-address]');
  const openMap = field.querySelector('.event-place-open');

  function updateLocation(text, pasted = false) {
    const value = text.trim();
    const place = eventPlaceDetails(value);
    const message = value.length > EVENT_LOCATION_LIMIT ? '장소 이름이나 지도 링크가 너무 길어요.'
      : value && !place.href ? '장소 이름이나 네이버 지도 공유 링크 하나를 입력해 주세요.' : '';
    input.setCustomValidity(message);
    if (message) return false;

    if (pasted) input.value = place.name;
    address.textContent = place.address;
    address.hidden = !place.address;
    openMap.href = place.href || naverMap;
    if (selected.value !== value) {
      selected.value = value;
      onChange();
    }
    return true;
  }

  input.addEventListener('input', event => {
    if (!event.isComposing) updateLocation(input.value);
  });
  input.addEventListener('compositionend', () => updateLocation(input.value));
  input.addEventListener('blur', () => {
    if (input.validity.valid) input.value = eventPlaceDetails(selected.value).name;
  });
  input.addEventListener('paste', event => {
    const value = event.clipboardData?.getData('text/plain').trim();
    // A single-line input strips the line breaks that separate the shared name and address.
    if (!value || (!/[\r\n]/.test(value) && value.search(linkPattern) === -1)) return;
    event.preventDefault();
    if (!updateLocation(value, true)) {
      input.value = value.replace(/[\r\n]+/g, ' ');
      input.reportValidity();
    }
  });
}
