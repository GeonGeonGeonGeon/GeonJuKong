import { local } from './storage.js';
import { validateRecord } from './core.js';
import { validateBucketItem } from './bucket-list.js';
import { validateProfile } from './profiles.js';
import { native, isAuthCallback, NATIVE_CALLBACK } from './platform.js';
const config = window.APP_CONFIG;
const SESSION_KEY = 'geonjukong-auth';
export const configured = Boolean(config.supabaseUrl && config.supabaseAnonKey);
let session;
try { session = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null'); } catch { session = null; }
let refreshPending;
let providerToken;
let googleWarning = '';
let sessionGeneration = 0;
let sessionController = new AbortController();
function checkAborted(signal) {
  if (signal?.aborted) throw signal.reason || Object.assign(new Error('요청이 취소되었습니다.'), { name: 'AbortError' });
}
async function limitedRequest(run, { signal } = {}) {
  const controller = new AbortController();
  const signals = [signal, sessionController.signal].filter(Boolean);
  let timer, stop;
  const cancelled = new Promise((_, reject) => {
    stop = reason => { controller.abort(reason); reject(reason); };
    timer = setTimeout(() => stop(Object.assign(new Error('서버 응답 시간이 초과됐어요. 다시 시도해 주세요.'), { name: 'TimeoutError', code: 'timeout', retryable: true })), 15000);
  });
  const abort = () => stop(Object.assign(new Error('로그인 세션이 종료되었거나 요청이 취소되었습니다.'), { name: 'AbortError', code: 'cancelled' }));
  for (const source of signals) source.addEventListener('abort', abort, { once: true });
  try {
    if (signals.some(source => source.aborted)) abort();
    // 본문 수신과 AbortSignal을 무시하는 전송도 유한하게 기다립니다.
    return await Promise.race([Promise.resolve().then(() => { checkAborted(controller.signal); return run(controller.signal); }), cancelled]);
  } finally {
    clearTimeout(timer);
    for (const source of signals) source.removeEventListener('abort', abort);
  }
}
function setSession(value) { session = value; if (value) localStorage.setItem(SESSION_KEY, JSON.stringify(value)); else localStorage.removeItem(SESSION_KEY); }
async function authRequest(path, body, generation = sessionGeneration) {
  const data = await limitedRequest(async signal => {
    const response = await fetch(`${config.supabaseUrl}/auth/v1/${path}`, { signal, method: 'POST', headers: { apikey: config.supabaseAnonKey, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const data = await response.json(); if (!response.ok) { const error = new Error(data.msg || data.error_description || '로그인에 실패했습니다.'); error.status = response.status; throw error; }
    return data;
  });
  if (generation !== sessionGeneration) throw new Error('로그인 세션이 종료되었습니다.');
  if (data.provider_token) providerToken = data.provider_token;
  const { provider_token, provider_refresh_token, ...appSession } = data;
  setSession({ ...appSession, expires_at: Date.now() + data.expires_in * 1000 });
  if (provider_refresh_token) {
    try { await googleRequest({ action: 'store', refresh_token: provider_refresh_token }, {}, data.access_token); if (generation === sessionGeneration) googleWarning = ''; }
    catch { if (generation === sessionGeneration) googleWarning = 'Google 지속 연결을 저장하지 못했습니다. google-auth 서버 배포와 네트워크를 확인한 뒤 다시 연결해 주세요.'; }
  }
  if (generation !== sessionGeneration) throw new Error('로그인 세션이 종료되었습니다.');
  return data;
}
async function accessToken(force = false) {
  if (!session) throw new Error('로그인이 필요합니다.');
  if (force || session.expires_at < Date.now() + 60000) {
    if (!refreshPending) {
      const generation = sessionGeneration;
      const pending = authRequest('token?grant_type=refresh_token', { refresh_token: session.refresh_token }, generation).catch(error => { if (generation === sessionGeneration && (error.status === 400 || error.status === 401)) setSession(null); throw error; }).finally(() => { if (refreshPending === pending) refreshPending = null; });
      refreshPending = pending;
    }
    await refreshPending;
  }
  if (!session) throw new Error('로그인 세션이 종료되었습니다.');
  return session.access_token;
}
export const auth = {
  get googleWarning() { return googleWarning; },
  async googleToken(_force, options = {}) { return googleRequest({ action: 'token' }, options); },
  get user() { return session?.user || null; },
  takeProviderToken() { const value = providerToken; providerToken = undefined; return value; },
  async callback(callbackUrl) {
    if (callbackUrl && !isAuthCallback(callbackUrl)) throw new Error('허용되지 않은 앱 로그인 주소입니다.');
    const url = new URL(callbackUrl || location.href); const error = url.searchParams.get('error_description');
    if (error) { history.replaceState(null, '', location.pathname); throw new Error(error); }
    const code = url.searchParams.get('code'); if (!code) return;
    const storage = native.active ? localStorage : sessionStorage;
    const verifier = storage.getItem('geonjukong-pkce');
    history.replaceState(null, '', location.pathname);
    if (!verifier) throw new Error('로그인을 시작한 브라우저에서 다시 시도해 주세요.');
    await authRequest('token?grant_type=pkce', { auth_code: code, code_verifier: verifier });
    storage.removeItem('geonjukong-pkce');
    await native.closeBrowser();
  },
  async login() {
    if (!configured) throw new Error('먼저 config.js에 Supabase 공개 설정을 입력해 주세요.');
    const bytes = crypto.getRandomValues(new Uint8Array(32));
    const verifier = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
    (native.active ? localStorage : sessionStorage).setItem('geonjukong-pkce', verifier);
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
    const challenge = btoa(String.fromCharCode(...digest)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const url = new URL(`${config.supabaseUrl}/auth/v1/authorize`);
    url.search = new URLSearchParams({ provider: 'google', redirect_to: native.active ? NATIVE_CALLBACK : `${location.origin}${location.pathname}`, code_challenge: challenge, code_challenge_method: 's256' });
    url.searchParams.set('access_type', 'offline');
    url.searchParams.set('scopes', 'openid email profile https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/drive.readonly https://www.googleapis.com/auth/user.birthday.read');
    url.searchParams.set('prompt', 'consent');
    if (native.active) {
      await native.open(url.toString());
    } else location.assign(url);
  },
  async logout() {
    const access = session?.access_token;
    sessionGeneration++;
    sessionController.abort();
    sessionController = new AbortController();
    refreshPending = null;
    providerToken = undefined;
    googleWarning = '';
    setSession(null);
    if (!access) return { remote: true };
    try {
      const response = await limitedRequest(signal => fetch(`${config.supabaseUrl}/auth/v1/logout`, { signal, method: 'POST', headers: { apikey: config.supabaseAnonKey, Authorization: `Bearer ${access}` } }));
      return { remote: response.ok };
    } catch { return { remote: false }; }
  }
};
async function authorizedRequest(url, options, signal, suppliedToken) {
  const generation = sessionGeneration;
  const access = suppliedToken || await accessToken();
  checkAborted(signal);
  if (generation !== sessionGeneration) throw new Error('로그인 세션이 종료되었습니다.');
  const send = value => fetch(url, { ...options, signal, headers: { ...options.headers, Authorization: `Bearer ${value}` } });
  let response = await send(access);
  checkAborted(signal);
  if (response.status === 401 && !suppliedToken) {
    const value = await accessToken(session?.access_token === access);
    checkAborted(signal);
    response = await send(value);
  }
  return response;
}
async function googleRequest(body, options = {}, suppliedToken) {
  return limitedRequest(async signal => {
    const response = await authorizedRequest(`${config.supabaseUrl}/functions/v1/google-auth`, { method: 'POST', headers: { apikey: config.supabaseAnonKey, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }, signal, suppliedToken);
    const data = await response.json().catch(() => ({}));
    checkAborted(signal);
    if (!response.ok) throw Object.assign(new Error(data.error || 'Google 지속 연결 서버를 확인한 뒤 다시 연결해 주세요.'), { status: response.status, ...(data.code === 'timeout' ? { name: 'TimeoutError', code: 'timeout', retryable: true } : {}) });
    return data;
  }, options);
}
async function rest(path, options = {}) {
  return limitedRequest(async signal => {
    const response = await authorizedRequest(`${config.supabaseUrl}/rest/v1/${path}`, { ...options, headers: { apikey: config.supabaseAnonKey, 'Content-Type': 'application/json', Prefer: 'return=representation', ...options.headers } }, signal);
    if (!response.ok) { const error = await response.json().catch(() => ({})); throw new Error(error.message || '공유 서버에 연결하지 못했습니다.'); }
    return response.status === 204 ? null : response.json();
  }, options);
}
const postEditConflict = '다른 곳에서 게시글이 수정되었거나 삭제되었어요. 작성한 내용을 복사한 뒤 게시글을 다시 열어 확인해 주세요.';
const postVersion = row => row.updated_at || row.created_at;
const nextPostVersion = row => new Date(Math.max(Date.now(), Date.parse(postVersion(row)) + 1)).toISOString();
const postEditorSlot = userId => userId === 'demo-me' ? 1 : 2;
const postEditFields = ({ title, text, date, files }) => ({ title, text: text || '', date, files: Array.isArray(files) ? files : [] });
const postTextChanged = (before, after) => ['title', 'text', 'date'].some(key => before[key] !== after[key]);
const postMediaChanged = (before, after) => JSON.stringify(before.files) !== JSON.stringify(after.files);

export const repository = {
  async bucketItems(options = {}) { return rest('bucket_items?select=*&order=created_at.asc,id.asc', options); },
  async saveBucketItem(userId, data, id, expectedVersion) {
    data = validateBucketItem(data);
    const filter = id ? `bucket_items?id=eq.${encodeURIComponent(id)}${expectedVersion ? `&updated_at=eq.${encodeURIComponent(expectedVersion)}` : ''}` : 'bucket_items';
    const rows = await rest(filter, { method: id ? 'PATCH' : 'POST', body: JSON.stringify(id ? data : { ...data, author_id: userId }) });
    if (!rows?.length) throw new Error('목표가 변경되었거나 삭제되었어요. 목록을 새로고침하고 다시 시도해 주세요.');
    return rows[0];
  },
  async removeBucketItem(id, expectedVersion) {
    const rows = await rest(`bucket_items?id=eq.${encodeURIComponent(id)}${expectedVersion ? `&updated_at=eq.${encodeURIComponent(expectedVersion)}` : ''}`, { method: 'DELETE' });
    if (!rows?.length) throw new Error('목표가 변경되었거나 삭제되었어요. 목록을 새로고침하고 다시 시도해 주세요.');
  },
  async profiles(options = {}) { return rest('member_profiles', options); },
  async saveProfile(userId, data) {
    data = validateProfile(data);
    const rows = await rest('member_profiles?on_conflict=user_id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=representation' }, body: JSON.stringify({ user_id: userId, data }) });
    if (!rows?.length) throw new Error('프로필을 저장하지 못했어요. 다시 시도해 주세요.');
    return rows[0];
  },
  async updateHomePhoto(selection) {
    try { return await rest('rpc/update_home_photo', { method: 'POST', body: JSON.stringify({ selection }) }); }
    catch (error) {
      const validPhotos = Array.isArray(selection) && selection.every(item => item.file?.id && item.file.name && item.file.source === 'drive' && item.file.type?.startsWith('image/'));
      if (error.message === '올바른 사진을 선택해 주세요.' && validPhotos) {
        throw new Error('홈 사진 저장 형식이 서버와 맞지 않아요. 서버의 홈 사진 업데이트를 적용한 뒤 다시 저장해 주세요.', { cause: error });
      }
      throw error;
    }
  },
  async coupleSettings(options = {}) { const rows = await rest('couple_settings?id=eq.1&select=data', options); return rows[0]?.data || {}; },
  async createCoupleSettings(data) { return rest('couple_settings?on_conflict=id', { method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates,return=representation' }, body: JSON.stringify({ id: 1, data }) }); },
  async updateCoupleDate(field, date) { return rest('rpc/update_couple_date', { method: 'POST', body: JSON.stringify({ field, date_value: date }) }); },
  async saveCoupleSettings(data) { return rest('couple_settings?on_conflict=id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=representation' }, body: JSON.stringify({ id: 1, data }) }); },
  async notificationReads(options = {}) { return rest('notification_reads?select=record_id,read_at', options); },
  async markNotificationRead(userId, recordId) { return rest('notification_reads?on_conflict=user_id,record_id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=representation' }, body: JSON.stringify({ user_id: userId, record_id: recordId, read_at: new Date().toISOString() }) }); },
  async markNotificationsRead(userId, recordIds) { return rest('notification_reads?on_conflict=user_id,record_id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(recordIds.map(record_id => ({ user_id: userId, record_id, read_at: new Date().toISOString() }))) }); },
  async saveCalendarNotice(userId, notice) {
    return rest('records?on_conflict=id', { method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates,return=representation' }, body: JSON.stringify({ id: notice.id, author_id: userId, kind: 'event_notice', data: { text: notice.title, title: notice.title, date: notice.date, eventId: notice.eventId } }) });
  },
  async members(options = {}) { return rest('members?select=slot,email,display_name', options); },
  async list(options = {}) {
    // 페이지를 끝까지 읽어 오래된 기록을 조용히 누락하지 않습니다.
    const all = []; let offset = 0;
    while (true) { const page = await rest(`records?select=*&order=created_at.asc,id.asc&limit=500&offset=${offset}`, options); all.push(...page); if (page.length < 500) return all; offset += 500; }
  },
  async save(mode, userId, kind, data, existingId, expectedVersion) {
    validateRecord(kind, data);
    const guardedUpdate = Boolean(existingId && kind === 'post');
    if (guardedUpdate && !expectedVersion) throw new Error(postEditConflict);
    if (mode === 'demo') {
      const records = await local.list();
      const old = existingId ? records.find(r => r.id === existingId) : null;
      if (old && (old.kind !== kind || old.data.space !== data.space)) throw new Error('기록의 종류나 공간은 바꿀 수 없습니다.');
      if (kind === 'comment') {
        if (!records.some(row => row.id === data.postId && row.kind === 'post')) throw new Error('댓글을 작성할 기록이 없습니다.');
        if (old && (old.data.postId !== data.postId || old.data.replyTo !== data.replyTo)) throw new Error('답글 대상을 바꿀 수 없습니다.');
        if (!old && data.replyTo && !records.some(row => row.id === data.replyTo && row.kind === 'comment' && row.data.postId === data.postId && !row.data.replyTo)) throw new Error('같은 기록의 댓글에만 답글을 작성할 수 있습니다.');
      }
      if (guardedUpdate && !old) throw new Error(postEditConflict);
      if (existingId && (!old || old.author_id !== userId && !['post', 'event'].includes(kind))) throw new Error('작성자만 수정할 수 있습니다.');
      const updated = guardedUpdate ? nextPostVersion(old) : new Date().toISOString();
      const row = { id: existingId || crypto.randomUUID(), kind, author_id: old?.author_id || userId, data, created_at: old?.created_at || new Date().toISOString(), updated_at: updated };
      if (guardedUpdate) {
        const before = postEditFields(old.data), after = postEditFields(data);
        const textChanged = postTextChanged(before, after), mediaChanged = postMediaChanged(before, after);
        const editorSlot = postEditorSlot(userId);
        row.post_text_editor = textChanged ? editorSlot : old.post_text_editor;
        row.post_media_editor = mediaChanged ? editorSlot : old.post_media_editor;
        row.pending_post_edits = old.pending_post_edits;
        if (textChanged || mediaChanged) {
          const pending = old.pending_post_edits?.[userId];
          const changed = ['title', 'text', 'date'].filter(key => before[key] !== after[key]);
          if (mediaChanged) changed.push('files');
          const values = fields => Object.fromEntries(changed.map(key => [key, fields[key]]));
          row.pending_post_edits = { ...old.pending_post_edits, [userId]: {
            before: { ...values(before), ...pending?.before }, after: { ...pending?.after, ...values(after) }
          } };
        }
        if (!await local.putIfVersion(row, expectedVersion)) throw new Error(postEditConflict);
      }
      else await local.put(row);
      return row;
    }
    const row = existingId ? { data } : { kind, data, author_id: userId, parent_id: kind === 'comment' ? data.postId : null };
    const filter = existingId ? `records?id=eq.${encodeURIComponent(existingId)}${guardedUpdate ? `&updated_at=eq.${encodeURIComponent(expectedVersion)}` : ''}` : 'records';
    const rows = await rest(filter, { method: existingId ? 'PATCH' : 'POST', body: JSON.stringify(row) });
    if (!rows?.length) {
      if (guardedUpdate) {
        const visible = await rest(`records?id=eq.${encodeURIComponent(existingId)}&select=updated_at&limit=1`);
        if (visible[0]?.updated_at === expectedVersion) throw new Error('이 게시글을 수정할 권한이 없어요. 공유 공간 설정을 확인해 주세요.');
        throw new Error(postEditConflict);
      }
      throw new Error('작성자만 수정할 수 있습니다.');
    }
    return rows[0];
  },
  async finishPostEdit(mode, userId, id, expectedVersion) {
    if (mode === 'live') {
      await rest('rpc/finish_post_edit', { method: 'POST', body: JSON.stringify({ post_id: id, expected_version: expectedVersion }) });
      return;
    }
    const post = (await local.list()).find(row => row.id === id && row.kind === 'post');
    if (!post) throw new Error(postEditConflict);
    const pending = post.pending_post_edits?.[userId];
    if (!pending) return post;
    if (postVersion(post) !== expectedVersion) throw new Error(postEditConflict);

    const { before, after } = pending;
    const textChanged = postTextChanged(before, after), mediaChanged = postMediaChanged(before, after);
    const mediaAdded = mediaChanged && after.files.some(file => !before.files.some(previous => previous.id === file.id));
    const pendingEdits = { ...post.pending_post_edits };
    delete pendingEdits[userId];
    const saved = { ...post, updated_at: nextPostVersion(post), pending_post_edits: pendingEdits };
    const notice = textChanged || mediaChanged ? {
      id: crypto.randomUUID(), kind: 'post_edit_notice', author_id: userId, parent_id: id, created_at: saved.updated_at,
      data: { text: 'Post updated', textChanged, mediaChanged, mediaAdded, editorSlot: postEditorSlot(userId) }
    } : undefined;
    if (!await local.putIfVersion(saved, expectedVersion, notice)) throw new Error(postEditConflict);
    return saved;
  },
  async remove(mode, userId, row) {
    if (row.author_id !== userId && row.kind !== 'event') throw new Error('작성자만 삭제할 수 있습니다.');
    if (mode === 'demo') { await local.remove(row.id); for (const r of await local.list()) if (r.kind === 'comment' && r.data.postId === row.id || r.kind === 'post_edit_notice' && r.parent_id === row.id) await local.remove(r.id); }
    else { const rows = await rest(`records?id=eq.${encodeURIComponent(row.id)}`, { method: 'DELETE' }); if (!rows?.length) throw new Error('삭제할 수 없는 기록입니다.'); }
  },
  async readAt() { return rest('message_reads?select=*'); },
  async markRead(userId) { return rest('message_reads?on_conflict=user_id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=representation' }, body: JSON.stringify({ user_id: userId, last_read_at: new Date().toISOString() }) }); },
  async subscribe(userId, subscription) { return rest('push_subscriptions?on_conflict=endpoint', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=representation' }, body: JSON.stringify({ user_id: userId, endpoint: subscription.endpoint, subscription }) }); },
  async unsubscribe(endpoint) { return rest(`push_subscriptions?endpoint=eq.${encodeURIComponent(endpoint)}`, { method: 'DELETE' }); },
  async notify(recordId) {
    if (!config.vapidPublicKey) return;
    const response = await fetch(`${config.supabaseUrl}/functions/v1/notify`, {method:'POST',headers:{apikey:config.supabaseAnonKey,Authorization:`Bearer ${await accessToken()}`,'Content-Type':'application/json'},body:JSON.stringify({recordId})});
    if (!response.ok) throw new Error('알림 서버에서 전송을 완료하지 못했습니다.');
  }
};
