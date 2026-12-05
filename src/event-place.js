import { escapeHtml as e, EVENT_LOCATION_LIMIT } from './core.js';

const mapProviders = {
  naver: { name: '네이버지도', home: 'https://map.naver.com/p/' },
  kakao: { name: '카카오맵', home: 'https://map.kakao.com/' },
  google: { name: 'Google 지도', home: 'https://www.google.com/maps' }
};

function sharedMapLink(value) {
  let url;
  try { url = new URL(value); } catch { return null; }
  if (url.protocol !== 'https:' || url.port || url.username || url.password) return null;
  const { hostname, pathname } = url;
  const shortPath = /^\/[\w-]+\/?$/.test(pathname);
  if ((hostname === 'naver.me' && shortPath) || ['map.naver.com', 'm.map.naver.com', 'place.naver.com', 'm.place.naver.com', 'pcmap.place.naver.com'].includes(hostname)) return { url, provider: 'naver' };
  if ((hostname === 'kko.to' && shortPath) || ['map.kakao.com', 'm.map.kakao.com', 'place.map.kakao.com', 'applink.map.kakao.com'].includes(hostname)) return { url, provider: 'kakao' };
  if ((hostname === 'maps.app.goo.gl' && shortPath) || (hostname === 'goo.gl' && /^\/maps\/[\w-]+\/?$/.test(pathname))) return { url, provider: 'google' };
  if (['www.google.com', 'google.com', 'maps.google.com'].includes(hostname) && /^\/maps(?:\/|$)/.test(pathname)) return { url, provider: 'google' };
  if (hostname === 'maps.google.com' && pathname === '/' && url.searchParams.has('q')) return { url, provider: 'google' };
  return null;
}

function mapsQuery(url) {
  const query = url.searchParams.get('query') || url.searchParams.get('q');
  if (query) return query;
  const name = url.pathname.match(/^\/(?:maps\/place|p\/search|link\/search)\/([^/]+)/)?.[1];
  if (!name) return '';
  try { return decodeURIComponent(name.replace(/\+/g, ' ')); } catch { return name; }
}

export function eventPlaceName(value) {
  if (typeof value !== 'string' || !value.trim()) return '';
  const link = sharedMapLink(value);
  return link ? mapsQuery(link.url) || `${mapProviders[link.provider].name}에 연결된 장소` : value;
}

function mapSearchUrl(provider, value) {
  const { home } = mapProviders[provider];
  const query = value.slice(0, 180);
  if (!query) return home;
  if (provider === 'google') return `${home}/search/?${new URLSearchParams({ api: '1', query })}`;
  const path = encodeURIComponent(query.replace(/[\uD800-\uDFFF]/gu, '\uFFFD'));
  return provider === 'naver' ? `${home}search/${path}` : `${home}link/search/${path}`;
}

function eventPlaceMapName(value) {
  return mapProviders[sharedMapLink(value)?.provider || 'google'].name;
}

export function eventPlaceUrl(value) {
  const location = typeof value === 'string' ? value.trim() : '';
  if (!location) return '';
  return sharedMapLink(location)?.url.href || mapSearchUrl('google', location);
}

export function eventPlaceEmbed(value, key) {
  const link = sharedMapLink(value);
  if (link && link.provider !== 'google') return '';
  const url = link?.url;
  if (url?.hostname === 'www.google.com' && url.pathname === '/maps/embed' && url.searchParams.has('pb')) return url.href;
  if (!value || !key) return '';
  const placeId = url?.searchParams.get('query_place_id');
  const query = placeId ? `place_id:${placeId}` : url ? mapsQuery(url) : value;
  return query ? `${mapProviders.google.home}/embed/v1/place?${new URLSearchParams({ key, q: query.slice(0, 180), language: 'ko' })}` : '';
}

export function eventPlacePicker(value, recent, pin) {
  const choices = recent.map(place => `<button class="secondary" type="button" data-place-action="choose" data-place-value="${e(place)}">${e(eventPlaceName(place))}</button>`).join('');
  const searchLinks = Object.entries(mapProviders).map(([provider, { name, home }]) => `<a class="secondary" data-action="event-open-map" data-place-search="${provider}" href="${home}" target="_blank" rel="noopener noreferrer">${name}에서 검색</a>`).join('');
  return `<div class="event-place-field">
    <span id="event-place-label" class="event-place-caption">장소</span>
    <input type="hidden" name="location" value="${e(value)}">
    <button type="button" class="event-place-card" data-place-action="toggle" aria-labelledby="event-place-label event-place-value" aria-expanded="false" aria-controls="event-place-panel">
      <span class="event-place-graphic" aria-hidden="true">${pin}</span>
      <span class="event-place-card-body"><strong id="event-place-value">${e(eventPlaceName(value) || '장소 선택')}</strong><span>선택·변경</span></span>
    </button>
    <div id="event-place-panel" class="event-place-panel" hidden>
      <input id="event-place-query" type="search" maxlength="${EVENT_LOCATION_LIMIT}" aria-label="장소 이름, 주소 또는 지도 공유 링크" placeholder="장소 이름·주소 또는 지도 링크" autocomplete="off" spellcheck="false">
      <div class="event-place-actions" role="group" aria-label="지도에서 검색">${searchLinks}</div>
      <p class="event-place-hint">지도에서 고른 장소의 공유 링크를 붙여 넣으세요.</p>
      <div class="event-place-actions">
        <button class="primary" type="button" data-place-action="apply">이 장소 선택</button>
      </div>
      ${choices ? `<div class="event-place-options" aria-label="최근 장소" role="group"><span>최근 장소</span>${choices}</div>` : ''}
      <button class="text-button danger" type="button" data-place-action="clear" ${value ? '' : 'hidden'}>장소 지우기</button>
      <p class="event-place-error" role="alert" data-place-error hidden></p>
    </div>
    <div class="event-place-actions" data-place-selected ${value ? '' : 'hidden'}>
      <a class="text-button event-place-link" data-action="event-open-map" href="${e(eventPlaceUrl(value))}" target="_blank" rel="noopener noreferrer">${eventPlaceMapName(value)} 열기</a>
    </div>
    <details class="event-place-preview" hidden><summary>지도 미리보기</summary><iframe title="약속 장소 지도" referrerpolicy="strict-origin-when-cross-origin"></iframe></details>
  </div>`;
}

export function bindEventPlacePicker(form, embedKey, onChange) {
  const field = form?.querySelector('.event-place-field');
  if (!field) return;
  const selected = field.querySelector('[name="location"]');
  const toggle = field.querySelector('[data-place-action="toggle"]');
  const panel = field.querySelector('#event-place-panel');
  const input = field.querySelector('#event-place-query');
  const summary = field.querySelector('#event-place-value');
  const error = field.querySelector('[data-place-error]');
  const clear = field.querySelector('[data-place-action="clear"]');
  const searchLinks = field.querySelectorAll('[data-place-search]');
  const actions = field.querySelector('[data-place-selected]');
  const mapLink = actions.querySelector('a');
  const preview = field.querySelector('details');
  const frame = preview.querySelector('iframe');

  function updateCard() {
    summary.textContent = eventPlaceName(selected.value) || '장소 선택';
    actions.hidden = clear.hidden = !selected.value;
    mapLink.href = eventPlaceUrl(selected.value);
    mapLink.textContent = `${eventPlaceMapName(selected.value)} 열기`;
    preview.hidden = !eventPlaceEmbed(selected.value, embedKey);
    preview.open = false;
    frame.removeAttribute('src');
  }

  function updateSearchLinks() {
    const value = input.value.trim();
    const query = resemblesMapLink(value) ? '' : value;
    for (const link of searchLinks) link.href = mapSearchUrl(link.dataset.placeSearch, query);
    error.hidden = true;
  }

  function setPanel(open) {
    panel.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
    if (open) {
      input.value = selected.value;
      updateSearchLinks();
      input.focus();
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
    let message = '';
    if (!value) message = '장소 이름이나 주소를 입력해 주세요.';
    else if (resemblesMapLink(value) && !sharedMapLink(value)) message = 'https로 시작하는 네이버지도, 카카오맵 또는 Google 지도 공유 링크를 붙여 넣어 주세요.';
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
  input.addEventListener('input', updateSearchLinks);
  input.addEventListener('paste', event => {
    const text = event.clipboardData?.getData('text/plain').trim() || '';
    const urls = /\s/.test(text) ? text.match(/https:\/\/[^\s<>"\])]+/gi) || [] : [text];
    const url = urls.find(value => value.length <= EVENT_LOCATION_LIMIT && sharedMapLink(value));
    if (!url) return;
    event.preventDefault();
    input.value = url;
    updateSearchLinks();
  });
  input.addEventListener('keydown', event => {
    if (event.isComposing || event.key !== 'Enter') return;
    event.preventDefault();
    apply();
  });
  form.addEventListener('submit', event => {
    if (!panel.hidden && input.value.trim() && input.value.trim() !== selected.value && !apply()) {
      event.preventDefault();
      event.stopPropagation();
    }
  });
  preview.addEventListener('toggle', () => {
    if (preview.open) frame.src = eventPlaceEmbed(selected.value, embedKey);
  });
  updateCard();
}

function resemblesMapLink(value) {
  return /^(?:[a-z][a-z\d+.-]*:\/\/|www\.|(?:[\w-]+\.)+[a-z]{2,}\/)/i.test(value);
}
