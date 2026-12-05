import { dateKey, daysBetween, shiftDate, monthGrid, escapeHtml as e, validateRecord, safeFileType, eventOnDate, googleEvent, sortRecords, coupleEvents, coupleDaySummary, koreaHolidays, HOLIDAY_YEARS } from './core.js';
import { createThumbnail, previewFile, recordPreviewDownload, recordPreviewCacheHit, previewMeasurements } from './media.js';
import { local } from './storage.js';
import { auth, configured, repository } from './backend.js';
import { google } from './google.js';
import { native, isAuthCallback } from './platform.js';
import { createBucketList } from './bucket-list.js';
import { createProfiles } from './profiles.js';
import { createMediaDraft, selectedMediaFile } from './editor-media.js';
import { createPostDraft, readPostDraft } from './post-drafts.js';
import { createRecordAutosave } from './record-autosave.js';
import { renderPostText, updatePostTextEdit } from './post-text-edits.js';
import { lockPage, unlockPage, installDialogDismissal, focusReplyInput } from './dialog-behavior.js';
import { installGalleryDrag } from './gallery.js';
import { installCalendarSwipe } from './calendar-swipe.js';
import { createDriveVideoPlayer } from './drive-video.js';
import { bindEventPlaceField, eventPlaceField, eventPlaceSummary } from './event-place.js';
installGalleryDrag();
installCalendarSwipe(offset => {
  if (!startupPending && state.view === 'calendar' && !state.busy && !$('#editor').open) {
    changeCalendarMonth(new Date(state.year, state.month + offset, 1)).catch(report);
  }
});

const $ = selector => document.querySelector(selector);
let today = dateKey();
const now = new Date();
const state = { mode: 'demo', user: 'demo-me', view: 'home', year: now.getFullYear(), month: now.getMonth(), day: today, records: [], events: [], upcomingEvents: [], upcomingError: '', bucketItems: [], profiles: [], members: [], busy: false, filter: '', error: '', noticeError: '', calendarError: '', notificationReads: [], couple: {}, activePost: null, postScroll: 0, replyTo: '' };
state.loading = {}; state.loadErrors = {};
let sessionSequence = 0, coupleSetupPending = false, pendingProfile = null;
const sessionCurrent = () => {
  const sequence = sessionSequence, mode = state.mode, user = state.user;
  return () => sequence === sessionSequence && state.mode === mode && state.user === user && (mode !== 'live' || auth.user?.id === user);
};
const paths = {
  heart: '<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z"/>',
  home: '<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1Z"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M16 3v4M8 3v4M3 11h18m-12 4h.01M12 15h.01M16 15h.01"/>',
  pin: '<path d="M19 10c0 5-7 10-7 10s-7-5-7-10a7 7 0 1 1 14 0Z"/><circle cx="12" cy="10" r="2.5"/>',
  photo: '<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8" cy="8" r="1.5"/><path d="m21 15-5-5L5 21"/>',
  book: '<path d="M12 5v16M3 3c4-1 7 0 9 2 2-2 5-3 9-2v16c-4-1-7 0-9 2-2-2-5-3-9-2Z"/>',
  chat: '<path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5H4l-3 2 2-7a8.5 8.5 0 1 1 18-3.5Z"/><path d="M7 11h.01M12 11h.01M17 11h.01"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="m9 3-1 3-3 1-2 3 2 3v4l4 1 3 3 3-3 4-1v-4l2-3-2-3-3-1-1-3Z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', arrow: '<path d="M5 12h14m-6-6 6 6-6 6"/>',
  left: '<path d="m15 6-6 6 6 6"/>', right: '<path d="m9 6 6 6-6 6"/>', down: '<path d="m6 9 6 6 6-6"/>',
  cloud: '<path d="M7 18a5 5 0 1 1 1-10 6 6 0 0 1 12 2 4 4 0 0 1-1 8Z"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>', send: '<path d="m22 2-7 20-4-9L2 9Zm0 0L11 13"/>',
  check: '<path d="m5 12 4 4L19 6"/>', download: '<path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/>',
  logout: '<path d="M9 3H4v18h5M9 12h13m-5-5 5 5-5 5"/>', search: '<circle cx="10" cy="10" r="6"/><path d="m15 15 6 6"/>'
};
const icon = (name, extra = '') => `<svg class="icon ${extra}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] || paths.heart}</svg>`;
const labels = { home: '우리의 오늘', calendar: '캘린더', memories: '일기', settings: '설정' };
const navigation = { home: 'home', calendar: 'calendar', memories: 'photo', bucket: 'check', settings: 'settings' };
labels.home = '홈'; labels.bucket = '버킷리스트'; labels.memories = '일기';
paths.bell = '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/>';
const formatDate = (key, options = { month: 'long', day: 'numeric', weekday: 'short' }) => new Date(`${key}T12:00:00`).toLocaleDateString('ko-KR', options);
const timeOf = iso => new Date(iso).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' });
const records = kind => state.records.filter(r => r.kind === kind);
const events = () => [...(state.mode === 'demo' ? records('event') : state.events), ...coupleEvents(state.year, state.couple)];
const memoriesRows = () => records('post');
const postTitle = row => row.data.title || '제목 없음';
let postCommentsOnly = false;
let replyFocusCleanup = null;
const canEdit = row => row.kind === 'post' || row.author_id === state.user;
const noticePostId = row => row.kind === 'post_edit_notice' ? row.parent_id : row.kind === 'comment' ? row.data.postId : null;
function notices() {
  const postIds = new Set(memoriesRows().map(post => post.id));
  return sortRecords(state.records.filter(r => r.author_id !== state.user && (
    ['post', 'event_notice'].includes(r.kind) || postIds.has(noticePostId(r)) || state.mode === 'demo' && r.kind === 'event'
  )));
}
const noticeRead = id => state.notificationReads.some(r => r.record_id === id && r.user_id === state.user);
let badgeUpdate = Promise.resolve();
function syncNotificationBadge() {
  const hasUnread = state.mode === 'live' && notices().some(r => !noticeRead(r.id));
  // Keep native permission requests and badge writes in order as reads change.
  badgeUpdate = badgeUpdate.then(() => native.setBadge(hasUnread)).catch(() => {});
}
const pendingNotices = new Map();
const pendingKey = user => `geonjukong-pending-calendar-notices:${user}`;
function queueCalendarNotice(user, event, data) {
  const key = pendingKey(user), pending = JSON.parse(localStorage.getItem(key) || '[]');
  pending.push({ id: crypto.randomUUID(), eventId: event.id, title: data.title, date: data.date });
  localStorage.setItem(key, JSON.stringify(pending));
}
async function flushCalendarNotices(user) {
  if (pendingNotices.has(user)) return pendingNotices.get(user);
  const job = (async () => {
    const key = pendingKey(user);
    for (const notice of JSON.parse(localStorage.getItem(key) || '[]')) {
      await repository.saveCalendarNotice(user, notice);
      const remaining = JSON.parse(localStorage.getItem(key) || '[]').filter(item => item.id !== notice.id);
      if (remaining.length) localStorage.setItem(key, JSON.stringify(remaining)); else localStorage.removeItem(key);
    }
  })().finally(() => pendingNotices.delete(user));
  pendingNotices.set(user, job);
  return job;
}
async function updatePendingNotices(user) {
  const current = sessionCurrent();
  try { await flushCalendarNotices(user); if (current()) state.noticeError = ''; }
  catch { if (current()) state.noticeError = '일정은 저장됐지만 상대방에게 알림을 전달하지 못했어요. 연결을 확인하면 다시 시도해요.'; }
}
let profiles, bucket;
function resetFeatures() {
  const sequence = sessionSequence;
  const current = () => sequence === sessionSequence && (state.mode !== 'live' || auth.user?.id === state.user);
  // Feature loaders also write state internally, so guard those writes across sessions.
  const scopedState = new Proxy(state, { set(target, key, value) { if (current()) target[key] = value; return true; } });
  const options = { state: scopedState, repository, local, dialog: (...args) => { if (current()) dialog(...args); }, closeDialog: () => { if (current()) closeDialog(); }, render: () => { if (current()) render(); }, toast: message => { if (current()) toast(message); } };
  profiles = createProfiles({ ...options, currentEmail: () => auth.user?.email, onViewed: () => {
    if (!current()) return;
    for (const dot of $('#app').querySelectorAll?.('.profile-update-dot') || []) {
      dot.parentElement.removeAttribute('aria-description');
      dot.remove();
    }
  } });
  bucket = createBucketList(options);
}
resetFeatures();
const nameOf = id => profiles.nameOf(id);
const avatar = (id, small = false) => profiles.avatar(id, small);
function memberName(slot) {
  const member = state.members.find(item => Number(item.slot) === slot);
  const profile = state.profiles.find(item => item.email === member?.email);
  const id = state.mode === 'demo' ? (slot === 1 ? 'demo-me' : 'demo-partner') : profile?.user_id;
  return id ? nameOf(id) : member?.display_name || (slot === 1 ? '남자쪽' : '여자쪽');
}
function postEditBadge(slot, label) {
  if (slot !== 1 && slot !== 2) return '';
  return `<span class="post-edit-badge post-edit-slot-${slot}">${e(label)} · ${e(memberName(slot))}</span>`;
}
function eventTargets() {
  return [{ value: 'shared', label: '공용 일정', tone: 'shared' }, ...[1, 2].map(slot => ({
    value: `member-${slot}`, label: `${memberName(slot)} 일정`, tone: slot === 1 ? 'male' : 'female'
  }))];
}
const eventTarget = data => eventTargets().find(item => item.value === data.target) || eventTargets()[0];
function eventTargetPicker(data) {
  const selected = eventTarget(data).value;
  return `<fieldset class="event-target-picker"><legend>누구의 일정인가요?</legend>${eventTargets().map(item => `<label class="event-target-option"><input type="radio" name="target" value="${item.value}" ${selected === item.value ? 'checked' : ''} required><span class="event-target-label event-tone-${item.tone}"><i aria-hidden="true"></i>${e(item.label)}</span></label>`).join('')}</fieldset>`;
}
let editorDraft = null;
let postDraftSession = null;
let recordAutosave = null;
let recordSaveSequence = 0;
function beginRecordAutosave(row) {
  const form = $('#record-form');
  if (!row || !form || !['post', 'event'].includes(row.kind)) return;
  const session = { form, row, original: row, current: sessionCurrent() };
  session.queue = createRecordAutosave({
    save: () => {
      if (!session.current() || recordAutosave !== session) throw new Error('계정이나 수정 화면이 바뀌어 저장을 중단했어요.');
      recordSaveSequence++;
      return submitForm({ target: form, preventDefault() {} }, true);
    },
    status: (status, error) => {
      if (recordAutosave !== session || !session.current()) return;
      const message = $('#record-save-status'), errorBox = form.querySelector('.form-error');
      if (message) message.textContent = { pending: '변경 내용을 저장할게요…', saving: '저장 중…', saved: '변경 내용을 저장했어요.', error: '저장하지 못했어요. 내용을 확인하고 다시 시도해 주세요.' }[status];
      if (errorBox) errorBox.textContent = error?.message || '';
      const retry = $('[data-action="retry-record-save"]');
      if (retry) retry.hidden = status !== 'error';
      if (status === 'saved' && postDraftSession?.form === form) postDraftSession.dirty = false;
    }
  });
  recordAutosave = session;
}
function scheduleRecordSave() {
  if (recordAutosave?.current() && !recordAutosave.form.hidden && !postDraftSession?.waiting) recordAutosave.queue.schedule();
}
async function finishRecordEdit(completePost = false) {
  const session = recordAutosave;
  if (!session || !completePost && !session.queue.dirty) return true;
  state.busy = true; session.form.inert = true;
  const errorBox = session.form.querySelector('.form-error');
  if (errorBox) errorBox.textContent = '';
  try {
    if (!await session.queue.flush() || !session.current() || recordAutosave !== session) return false;
    if (completePost) {
      recordSaveSequence++;
      const { id } = session.row;
      const saved = await repository.finishPostEdit(state.mode, state.user, id, session.form.dataset.version);
      if (!session.current() || recordAutosave !== session) return false;
      if (saved) state.records = state.records.filter(row => row.id !== id).concat(saved);
    }
    return true;
  } catch (error) {
    if (errorBox) errorBox.textContent = error.message;
    return false;
  }
  finally { state.busy = false; session.form.inert = false; }
}
function stopRecordAutosave() { const job = recordAutosave?.queue.stop(); recordAutosave = null; return job; }
const postDraftScope = target => ({ mode: state.mode, user: state.user, target: target || '' });
function postDraftPanel() {
  const diary = state.view === 'memories';
  return `<aside class="post-draft-notice" aria-label="${diary ? '일기 기기 초안' : '기기 초안'}"><p id="post-draft-status" role="status" aria-live="polite">${diary ? '일기 내용' : '작성 내용'}은 이 계정의 기기 초안으로 자동 저장돼요. 브라우저 데이터를 지우면 삭제돼요.</p><div class="post-draft-actions"><button type="button" class="secondary" data-action="draft-restore" hidden>${diary ? '일기 이어 쓰기' : '이어서 쓰기'}</button><button type="button" class="text-button danger" data-action="draft-discard">${diary ? '일기 초안 삭제' : '초안 삭제'}</button></div></aside>`;
}
function capturePostDraft() {
  const session = postDraftSession;
  if (!session || session.waiting || session.scope.user !== state.user || session.scope.mode !== state.mode) return;
  const form = session.form;
  const values = Object.fromEntries(new FormData(form));
  session.dirty = true;
  return session.store.capture({ date: values.date, title: values.title, text: values.text }, editorDraft?.entries() || [], form.dataset.version, form.uploadedFiles);
}
function leavePostDraft() {
  if (!postDraftSession) return;
  if (postDraftSession.dirty) {
    const message = capturePostDraft();
    if (message && /못했|저장 중/.test(message)) toast(message);
  }
  else if (postDraftSession.autosaved) void postDraftSession.store.discard(true).catch(report);
  postDraftSession = null;
}
function beginPostDraft(row) {
  const form = $('#record-form');
  if (!form) return;
  const scope = postDraftScope(row?.id);
  try {
    const session = { form, row, scope, dirty: false, waiting: false };
    session.store = createPostDraft(scope, { onStatus: message => { if (postDraftSession === session && $('#post-draft-status')) $('#post-draft-status').textContent = message; } });
    postDraftSession = session;
    if (session.store.saved) {
      session.waiting = true; form.hidden = true;
      $('#post-draft-status').textContent = '이 기기에 저장한 일기 초안이 있어요. 이어 쓰거나 삭제할 수 있어요.';
      $('[data-action="draft-restore"]').hidden = false;
    }
  } catch {
    $('#post-draft-status').textContent = '기기 초안을 읽거나 저장할 수 없어요. 닫기 전에 내용을 복사해 주세요.';
  }
}
async function restorePostDraft() {
  const session = postDraftSession;
  if (!session?.waiting) return;
  const restored = await session.store.restore();
  if (postDraftSession !== session || state.user !== session.scope.user || state.mode !== session.scope.mode) return;
  for (const name of ['date', 'title', 'text']) session.form.elements[name].value = restored.fields[name] || '';
  session.form.dataset.version = restored.version || '';
  editorDraft?.dispose(); editorDraft = createMediaDraft();
  editorDraft.restore(restored.entries);
  session.waiting = false; session.dirty = true; session.form.hidden = false;
  $('[data-action="draft-restore"]').hidden = true;
  updateMediaDraft();
  $('#post-draft-status').textContent = restored.missing.length ? `텍스트와 보관된 첨부를 복원했어요. 저장되지 않은 파일을 다시 선택해 주세요: ${restored.missing.join(', ')}` : '날짜·제목·본문과 첨부를 복원했어요. 이어서 작성해 주세요.';
}
async function discardPostDraft() {
  const session = postDraftSession;
  if (!session) return;
  try { await session.store.discard(); }
  finally {
    if (!session.store.saved && postDraftSession === session) { postDraftSession = null; openEditor('post', session.row); }
  }
  render(); toast('기기 초안을 삭제했어요.');
}
function postDraftReminder() {
  try {
    const drafts = [{ id: '', title: '새 일기' }, ...memoriesRows().filter(canEdit).map(row => ({ id: row.id, title: postTitle(row) }))].filter(item => readPostDraft(postDraftScope(item.id)));
    return drafts.length ? `<aside class="post-draft-notice" aria-label="저장한 기기 초안"><p>이 계정으로 이 기기에 저장한 일기 초안이 있어요.</p>${drafts.map(item => `<button type="button" class="text-button" data-action="draft-open" data-id="${e(item.id)}">${e(item.title)} 이어 쓰기</button>`).join('')}</aside>` : '';
  } catch { return ''; }
}
let startupPending = true;
const areaSequences = new Map(), featureJobs = new Map();
function refreshScreen() {
  pendingRender = true;
  if (!startupPending && !state.busy && !$('#editor').open && !document.activeElement.matches('input,textarea,select')) {
    render(); pendingRender = false;
  }
}
function areaStatus(key, label) {
  if (state.loading[key] === 'loading') return `<p role="status" data-loading="${key}">${label} 불러오는 중…</p>`;
  if (state.loading[key] === 'error') return `<div class="error-banner" role="alert" data-load-error="${key}">${label} 읽기 실패: ${e(state.loadErrors[key])} <button data-action="${['calendar', 'upcoming'].includes(key) ? 'calendar-retry' : 'refresh'}">다시 시도</button></div>`;
  return '';
}
async function loadArea(key, request, apply) {
  const current = sessionCurrent(), sequence = (areaSequences.get(key) || 0) + 1;
  areaSequences.set(key, sequence);
  state.loading[key] = 'loading';
  try {
    const result = await request();
    if (!current() || areaSequences.get(key) !== sequence) return;
    apply(result); state.loading[key] = 'ready'; delete state.loadErrors[key];
  } catch (error) {
    if (!current() || areaSequences.get(key) !== sequence) return;
    state.loading[key] = 'error'; state.loadErrors[key] = error.message || '연결 상태를 확인해 주세요.';
  } finally {
    if (current() && areaSequences.get(key) === sequence) {
      if (key === 'profiles' && pendingProfile && $('#editor').open) {
        const pending = pendingProfile;
        if (state.loading.profiles === 'ready') { pendingProfile = null; void profiles.action(pending.action, { dataset: { id: pending.id } }); }
        else { dialog('프로필', areaStatus('profiles', '프로필')); pendingProfile = pending; }
      }
      refreshScreen();
    }
  }
}
async function loadFeatures() {
  await Promise.all([['bucket', bucket], ['profiles', profiles]].map(([key, feature]) => {
    if (featureJobs.has(key)) return featureJobs.get(key);
    const job = loadArea(key, () => feature.load(), () => {}).finally(() => { if (featureJobs.get(key) === job) featureJobs.delete(key); });
    featureJobs.set(key, job); return job;
  }));
}

function toast(message) { $('#toast').textContent = message; $('#toast').classList.add('visible'); clearTimeout(toast.timer); toast.timer = setTimeout(() => $('#toast').classList.remove('visible'), 4200); }
function report(error) { console.error(error.message); toast(error.message || '작업을 완료하지 못했습니다.'); }
function empty(title, text, action = '') { return `<div class="empty">${icon('heart')}<h3>${title}</h3><p>${text}</p>${action}</div>`; }
const addButton = (kind, label, cls = 'primary') => `<button class="${cls}" data-action="new" data-kind="${kind}">${icon('plus')}${label}</button>`;
function scene() { return `<svg class="together-art" viewBox="0 0 440 250" fill="none" aria-hidden="true"><circle cx="310" cy="62" r="39" fill="#efcf95"/><path d="M1 190c87-80 143-13 229-40 83-26 120-10 211 40v60H1Z" fill="#ccd2b5"/><path d="M0 221c89-21 112-53 196-26 82 26 171-41 244-1v56H0Z" fill="#93aa8b"/><path d="M327 189v-76m-17 30 17 13 18-24" stroke="#526c4f" stroke-width="3"/><ellipse cx="327" cy="106" rx="30" ry="45" fill="#6f8b66"/><path d="M106 206c-3-37 7-77 37-77s40 40 37 77" fill="#faf2dc"/><path d="M168 210c-3-30 4-64 30-64s36 34 34 64" fill="#d9a385"/><path d="M111 173c11-8 21-8 31-2m42 10c8-6 17-6 24-1" stroke="#536044" stroke-width="2" stroke-linecap="round"/><path d="m137 184 8 4-8 4m68-1 7 4-7 4" fill="#dba758"/><path d="M87 217c33-6 91 2 146-2" stroke="#647c54" stroke-width="3" stroke-linecap="round"/><path d="m242 109 5 6 5-6c12-14-17-20-10 0Z" fill="#bc715d"/><path d="M41 66c17-17 34-17 51 0m269-35c12-12 24-12 36 0" stroke="#a3ad91" stroke-width="2" stroke-linecap="round"/></svg>`; }
const demoBanner = () => `<div class="demo-banner">${icon('cloud')}<span>체험 기록은 이 브라우저에만 저장돼요. 두 기기에서 함께 쓰려면 계정을 연결해 주세요.</span><button data-view="settings">연결 설정 ${icon('right')}</button></div>`;
function render() {
  today = dateKey();
  syncNotificationBadge();
  const profileUpdated = profiles.hasUpdate('other');
  const navItems = Object.entries(navigation).map(([view, glyph]) => {
    const updated = view === 'settings' && profileUpdated;
    return `<button class="nav-item ${state.view === view ? 'active' : ''}" data-view="${view}" ${state.view === view ? 'aria-current="page"' : ''}${updated ? ' aria-description="확인하지 않은 프로필 변경"' : ''}>${icon(glyph)}<span>${labels[view]}</span>${updated ? '<span class="profile-update-dot" aria-hidden="true"></span>' : ''}</button>`;
  }).join('');
  $('#app').innerHTML = `<aside class="sidebar"><a class="brand" href="#home" data-view="home" aria-label="GeonJuKong 홈">${icon('heart')}<span>GeonJuKong<small>JUST THE TWO OF US</small></span></a><div class="sidebar-caption">우리의 작은 공간</div><nav aria-label="주 메뉴">${navItems}</nav><div class="sidebar-bottom"><div class="pair-avatars">${avatar(state.user)}${avatar('other')}</div><strong>우리 둘이면 충분해</strong><span>작은 순간도 오래도록.</span><div class="tiny-flower">✳</div></div></aside>
  <main><header class="topbar home-topbar"><div class="topbar-right"><button class="icon-button notification-button" data-action="notice-list" aria-label="알림${notices().some(r => !noticeRead(r.id)) ? ", 읽지 않은 알림 있음" : ", 모두 읽음"}">${icon('bell')}${notices().some(r => !noticeRead(r.id)) ? '<i class="notification-dot"></i>' : ''}</button></div></header><div class="page ${state.view === 'home' ? 'home-page' : state.view === 'calendar' ? 'calendar-page' : ''}">${state.mode === 'demo' && ['bucket', 'settings'].includes(state.view) ? demoBanner() : ''}${state.error ? `<div class="error-banner" role="alert">${e(state.error)} <button data-action="refresh">다시 시도</button></div>` : ''}${state.noticeError ? `<div class="error-banner" role="alert">${e(state.noticeError)} <button data-action="refresh">다시 시도</button></div>` : ''}${state.mode === 'live' && auth.googleWarning ? `<div class="error-banner" role="alert">${e(auth.googleWarning)} <button data-view="settings">연결 설정</button></div>` : ''}${areaStatus('notifications', '알림 확인')}${views[state.view]()}</div><footer class="footer">GeonJuKong <span>소중한 건, 함께한 시간.</span><span class="footer-heart">♡</span></footer></main>`;
  hydrateMedia();
  if (coupleSetupPending && state.loading.couple === 'ready' && !Object.keys(state.couple).length && !$('#editor').open && !state.busy && !document.activeElement.matches('input,textarea,select')) { coupleSetupPending = false; openCoupleSetup(); }
}
function pageTitle(eyebrow, title, description, action = '') { return `<div class="page-heading"><div><p class="eyebrow">${eyebrow}</p><h1>${title}</h1><p class="subtitle">${description}</p></div>${action}</div>`; }
function eventRows(list) { return list.map(row => `<div class="event-row event-tone-${eventTarget(row.data).tone}"><span class="event-time">${e(row.data.time || '하루 종일')}</span><span class="event-line"></span><div><strong>${e(postTitle(row))}</strong><p class="event-target-name">${e(eventTarget(row.data).label)}</p>${eventPlaceSummary(row.data.location)}${row.data.text ? `<p>${e(row.data.text)}</p>` : ''}</div>${row.data.automatic ? '<span class="tag">자동 기념일</span>' : `<button class="icon-button" data-action="edit-event" data-id="${e(row.id)}" aria-label="${e(postTitle(row))} 일정 보기">${icon('right')}</button>`}</div>`).join(''); }
let homePhotoIndex = null, homePhotoDraft = [], homePhotoShowPosts = false;
function disposeHomePhotoDraft() {
  for (const item of homePhotoDraft) if (item.url) URL.revokeObjectURL(item.url);
  homePhotoDraft = [];
}
const homePhotoLibrary = () => Array.isArray(state.couple.homePhoto) ? state.couple.homePhoto : state.couple.homePhoto ? [state.couple.homePhoto] : [];
const homePhotoSelections = () => homePhotoLibrary().filter(item => item.selected !== false);
function resolveHomePhotos(selections, recentPosts = sortRecords(memoriesRows())) {
  return selections.map(selection => {
    if (selection.file?.type?.startsWith('image/')) return { file: selection.file, selection };
    const row = recentPosts.find(item => item.id === selection.recordId);
    const file = row?.data.files?.find(item => item.id === selection.fileId && item.type.startsWith('image/'));
    return file ? { row, file, selection } : null;
  }).filter(Boolean);
}
const selectedHomePhotos = recentPosts => resolveHomePhotos(homePhotoSelections(), recentPosts);
function home() {
  const anniversary = coupleDaySummary(state.couple, today);
  const year = Number(today.slice(0, 4));
  const upcoming = [...(state.mode === 'demo' ? records('event') : state.upcomingEvents), ...coupleEvents(year, state.couple), ...coupleEvents(year + 1, state.couple)].filter(r => r.data.date >= today).sort((a,b) => `${a.data.date}${a.data.time || ''}`.localeCompare(`${b.data.date}${b.data.time || ''}`)).slice(0, 1);
  const recentPosts = sortRecords(memoriesRows());
  const selectedPhotos = selectedHomePhotos(recentPosts);
  if (selectedPhotos.length && homePhotoIndex === null) homePhotoIndex = Math.floor(Math.random() * selectedPhotos.length);
  if (selectedPhotos.length) homePhotoIndex %= selectedPhotos.length;
  const selected = selectedPhotos[homePhotoIndex];
  const heroPhoto = selected ? homePhotoPreview(selected.file, true) : `<div class="museum-photo-empty">${areaStatus('couple', '홈 사진 설정') || areaStatus('records', '홈 사진 목록') || '<span>선택한 홈 사진이 없어요.</span>'}</div>`;
  const next = upcoming[0];
  const daysUntil = next ? Math.round((Date.parse(`${next.data.date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000) : 0;
  return `<div class="museum-masthead"><div><h1>GeonJuKong<span>♡</span></h1><p>오늘도, 우리라는 하루</p></div></div>
  ${state.mode === 'demo' ? demoBanner() : ''}
  <section class="museum-photo" aria-label="우리의 사진">${heroPhoto}<div class="home-hero-copy"><p>Together for</p><strong>${anniversary.elapsed === null ? '—' : e(anniversary.label)}</strong><span>지금처럼,<br>늘 함께</span></div><button type="button" class="home-photo-button" data-action="choose-home-photo">홈 사진 선택</button>${selectedPhotos.length > 1 ? `<div class="home-photo-navigation"><button type="button" class="memory-arrow" data-action="home-photo-prev" aria-label="이전 사진">${icon('left')}</button><span aria-live="polite">${homePhotoIndex + 1} / ${selectedPhotos.length}</span><button type="button" class="memory-arrow" data-action="home-photo-next" aria-label="다음 사진">${icon('right')}</button></div>` : ''}</section>
  <section class="home-section schedule-card"><div class="section-heading"><h2>NEXT EVENT</h2><button class="text-button" data-view="calendar">더보기 ${icon('right')}</button></div>${state.mode === 'live' && areaStatus('upcoming', '다가오는 일정') ? areaStatus('upcoming', '다가오는 일정') : state.mode === 'live' && !google.connected && !next ? empty('일정을 연결해 볼까요?', '설정에서 Google을 연결하면 공유 일정이 보여요.') : next ? `<div class="home-event event-tone-${eventTarget(next.data).tone}"><div class="home-event-date"><strong>${daysUntil === 0 ? 'D-DAY' : `D-${daysUntil}`}</strong><span>${formatDate(next.data.date)}</span></div><span class="home-event-icon">${icon('calendar')}</span><div class="home-event-detail"><div><strong>${e(postTitle(next))}</strong><span class="event-target-name">${e(eventTarget(next.data).label)}</span><p>${e(next.data.text || next.data.time || '함께하는 날')}</p></div>${next.data.automatic ? '' : `<button class="icon-button" data-action="edit-event" data-id="${e(next.id)}" aria-label="${e(postTitle(next))} 일정 보기">${icon('right')}</button>`}</div></div>` : empty('아직 정해진 약속이 없어요', '함께하고 싶은 하루를 남겨 보세요.', addButton('event', '약속 추가', 'secondary'))}</section>
  <section class="home-section memories-section museum-memories"><div class="section-heading"><h2>RECENT MEMORY</h2><button class="text-button" data-view="memories">모두 보기 ${icon('right')}</button></div><div class="memory-grid">${recentPosts.length ? postCard(recentPosts[0]) : areaStatus('records', '추억') || empty('첫 번째 추억을 기다려요', '사진과 짧은 이야기로 시작해 보세요.', addButton('post', '추억 남기기'))}</div></section>`;
}
function showCalendarYearPicker(start = Math.floor(state.year / 10) * 10) {
  const years = Array.from({ length: 10 }, (_, index) => start + index);
  dialog('연도 선택', `<div class="calendar-picker-heading"><button type="button" class="icon-button" data-action="calendar-year-page" data-year="${start - 10}" aria-label="이전 10년">${icon('left')}</button><strong>${start}–${start + 9}년</strong><button type="button" class="icon-button" data-action="calendar-year-page" data-year="${start + 10}" aria-label="다음 10년">${icon('right')}</button></div><div class="calendar-picker-grid calendar-picker-years">${years.map(year => `<button type="button" data-action="calendar-select-year" data-year="${year}" aria-pressed="${year === state.year}">${year}년</button>`).join('')}</div>`);
  ($('.calendar-picker-grid [aria-pressed="true"]') || $('.calendar-picker-grid button'))?.focus();
}

function showCalendarMonthPicker(year) {
  const months = Array.from({ length: 12 }, (_, month) => month);
  dialog(`${year}년 월 선택`, `<button type="button" class="text-button calendar-picker-back" data-action="calendar-year-page" data-year="${Math.floor(year / 10) * 10}">${icon('left')}연도 다시 선택</button><div class="calendar-picker-grid">${months.map(month => `<button type="button" data-action="calendar-select-month" data-year="${year}" data-month="${month}" aria-pressed="${year === state.year && month === state.month}">${month + 1}월</button>`).join('')}</div>`);
  ($('.calendar-picker-grid [aria-pressed="true"]') || $('.calendar-picker-grid button'))?.focus();
}

function calendar() {
  const grid = monthGrid(state.year, state.month); const items = events(); const holidays = [...new Set(grid.map(d=>Number(d.key.slice(0,4))))].flatMap(koreaHolidays);
  const dayEvents = items.filter(r => eventOnDate(r, state.day)).sort((a,b) => (a.data.time || '').localeCompare(b.data.time || ''));
  const dayPosts = records('post').filter(r => r.data.date === state.day);
  const syncStatus = state.mode === 'live' ? areaStatus('calendar', 'Google 캘린더 동기화') : '';
  return `${syncStatus}${pageTitle('OUR SHARED DAYS', '함께 채우는 달력', '약속도, 마음도. 같은 날짜에 나란히.', addButton('event', '약속 추가'))}<div class="calendar-layout"><section class="card calendar-card"><div class="month-heading"><h2><button type="button" class="calendar-month-title" data-action="calendar-open-picker" aria-haspopup="dialog">${state.year}년 <strong>${state.month + 1}월</strong>${icon('down')}</button></h2><div><button class="text-button" data-action="today">오늘</button><button class="icon-button" data-action="month" data-offset="-1" aria-label="이전 달">${icon('left')}</button><button class="icon-button" data-action="month" data-offset="1" aria-label="다음 달">${icon('right')}</button></div></div><div class="calendar-week">${['일','월','화','수','목','금','토'].map(d => `<span>${d}</span>`).join('')}</div><div class="calendar-grid">${grid.map(d => { const ev = items.filter(r => eventOnDate(r, d.key)); const holiday = holidays.filter(h=>h.date===d.key).map(h=>h.title).join(', '); const red = new Date(`${d.key}T12:00:00`).getDay()===0 || holiday; const photo = sortRecords(memoriesRows().filter(r => r.data.date === d.key)).flatMap(r => r.data.files || []).find(f => f.type.startsWith('image/') || f.thumbnail?.type.startsWith('image/')); const thumb = photo && previewFile(photo); return `<button class="calendar-day ${red ? 'holiday' : ''} ${d.current ? '' : 'outside'} ${d.key === state.day ? 'selected' : ''} ${d.key === today ? 'today' : ''}" data-action="day" data-date="${d.key}" title="${e(holiday)}" aria-label="${formatDate(d.key)} ${e(holiday)} 일정 ${ev.length}개" aria-pressed="${d.key === state.day}"><span>${d.day}</span><div class="day-markers">${holiday ? `<small class="holiday-name">${e(holiday)}</small>` : ''}${ev.slice(0, 2).map(r => `<small class="event-marker event-tone-${eventTarget(r.data).tone}" title="${e(eventTarget(r.data).label)}">${e(r.data.title)}</small>`).join('')}${ev.length > 2 ? `<small>+${ev.length - 2}</small>` : ''}</div>${thumb ? `<div class="calendar-preview" aria-hidden="true">${thumb.source === 'local' ? `<img data-file="${e(thumb.id)}" alt="">` : drivePhoto(thumb, '')}</div>` : ''}</button>`; }).join('')}</div><p class="setting-hint">${state.year === 2028 ? '2028년 공휴일은 사전 자료로 변경될 수 있어요.' : HOLIDAY_YEARS.includes(state.year) ? '대한민국 공휴일 · 임시공휴일 추가 지정은 자료 업데이트가 필요해요.' : '공휴일 자료는 2023~2028년 제공해요.'}</p><div class="calendar-legend">${eventTargets().map(item => `<span class="event-tone-${item.tone}"><i aria-hidden="true"></i>${e(item.label)}</span>`).join('')}${state.mode === 'live' ? '<span>Google Calendar</span>' : '<span>체험 캘린더</span>'}</div></section><aside class="card date-detail"><p class="eyebrow">ON THIS DAY</p><h2>${formatDate(state.day)}</h2><p class="holiday-name">${e(holidays.filter(h=>h.date===state.day).map(h=>h.title).join(', '))}</p><h3>우리의 약속 <span>${dayEvents.length}</span></h3>${dayEvents.length ? eventRows(dayEvents) : areaStatus('calendar', '일정') || '<p class="muted">아직 약속이 없는 날이에요.</p>'}<button class="full-width secondary" data-action="new" data-kind="event">${icon('plus')}이날 약속 추가</button>${dayPosts.length ? `<div class="divider"></div><h3>이날의 추억</h3>${dayPosts.map(r => `<button class="text-button" data-action="open-post" data-id="${r.id}">${e(r.data.title)} ${icon('right')}</button>`).join('')}` : ''}</aside></div>`;
}
function drivePhoto(file, alt, allowAccess = false, priority = false) {
  const original = file; file = previewFile(file);
  if (previewFailures.has(`drive:${file.id}`) || !cachedPhotoUrl(file) && cachedPhotoUrl(original)) file = original;
  const readyUrl = cachedPhotoUrl(file);
  return `<div class="photo-preview"><div class="file-cover"${readyUrl ? ' hidden' : ''}>${icon('photo')}<span data-preview-status>${google.connected ? '사진을 불러오는 중…' : 'Google 연결 후 사진을 볼 수 있어요.'}</span><small>${e(original.name)}</small>${allowAccess ? `<button class="secondary" data-action="photo-access" data-id="${e(original.id)}" data-photo-access hidden>사진 접근 허용</button>` : ''}</div><img ${priority ? 'data-priority="high" ' : ''}data-drive-file="${e(file.id)}"${file.id !== original.id ? ` data-drive-original="${e(original.id)}"` : ''} alt="${e(alt)}" decoding="async"${readyUrl ? ` src="${e(readyUrl)}"` : ' hidden'}></div>`;
}
function videoPreview(file) {
  return `<div class="video-preview"><video controls playsinline preload="metadata" ${file.source === 'local' ? 'data-file' : 'data-drive-video'}="${e(file.id)}" aria-label="${e(file.name)}"></video>${file.source === 'drive' ? `<button type="button" class="secondary video-load" data-action="video-load" data-id="${e(file.id)}">영상 불러와 재생</button>` : ''}<span class="video-status" role="status"></span></div>`;
}
function postCard(row, priority = false) {
  const files = row.data.files || [];
  const cover = files.length ? `<div class="memory-cover memory-gallery"><div class="memory-slides" aria-label="첨부 파일 미리보기" tabindex="0">${files.map((originalFile, index) => { let file = previewFile(originalFile); if (file && !cachedPhotoUrl(file) && cachedPhotoUrl(originalFile)) file = originalFile; return originalFile.type.startsWith('video/') ? `<div class="memory-slide">${videoPreview(originalFile)}</div>` : `<button class="memory-slide" data-action="open-post" data-id="${row.id}" aria-label="${e(postTitle(row))} ${state.view === 'memories' ? '일기' : '게시글'} 열기">${file.type.startsWith('image/') ? file.source === 'local' ? localPhoto(originalFile, file.name, priority && index === 0) : drivePhoto(originalFile,file.name,false,priority && index === 0) : `<div class="file-cover">${icon('cloud')}<span>Drive에 보관한 순간</span><small>${e(file.name)}</small></div>`}</button>`; }).join('')}</div>${files.length > 1 ? `<button type="button" class="memory-arrow memory-prev" data-action="attachment-prev" aria-label="이전 사진 또는 동영상" disabled>${icon('left')}</button><button type="button" class="memory-arrow memory-next" data-action="attachment-next" aria-label="다음 사진 또는 동영상">${icon('right')}</button><span class="file-count attachment-position" aria-live="polite">1 / ${files.length}</span>` : ''}</div>` : '';
  const commentCount = records('comment').filter(c => c.data.postId === row.id).length;
  const edits = postEditBadge(row.post_text_editor, '글 수정') + postEditBadge(row.post_media_editor, '첨부 수정');
  return `<article class="memory-card${files.length ? '' : ' memory-text-only'}">${cover}<div class="memory-info" data-action="open-post" data-id="${row.id}"><p class="memory-date">${formatDate(row.data.date, { year:'numeric',month:'2-digit',day:'2-digit' })}</p><button class="title-button" data-action="open-post" data-id="${row.id}"><h3>${e(postTitle(row))}</h3></button><button type="button" class="memory-excerpt" data-action="open-post" data-id="${row.id}" aria-haspopup="dialog">${e(row.data.text || '함께한 순간을 간직해요.')}</button>${edits ? `<div class="post-edit-badges">${edits}</div>` : ''}<div class="memory-meta"><span>${avatar(row.author_id, true)}${e(nameOf(row.author_id))}</span><button type="button" class="memory-comments" data-action="open-comments" data-id="${row.id}" aria-label="${e(postTitle(row))} 댓글 ${commentCount}개 보기" aria-haspopup="dialog">${icon('chat')}${commentCount}</button></div></div></article>`;
}
function memories() {
  const list = sortRecords(memoriesRows(), 'date').filter(row => `${row.data.title} ${row.data.text}`.toLowerCase().includes(state.filter.toLowerCase()));
  return `${pageTitle('COLLECTING LITTLE MOMENTS', '일기', '우리의 일기를 날짜별로 함께 보관해요.', addButton('post', '일기 쓰기'))}${postDraftReminder()}<div class="list-toolbar"><span>일기 <strong>${memoriesRows().length}</strong></span><form id="search-form" class="search">${icon('search')}<input name="search" aria-label="일기 검색" placeholder="어떤 일기를 찾고 있나요?" value="${e(state.filter)}"><button type="submit" class="text-button">검색</button></form></div><div class="memory-grid all-memories">${list.length ? list.map(row => postCard(row)).join('') : areaStatus('records', '일기') || empty(state.filter ? '찾는 일기가 없어요' : '첫 일기를 써 보세요', state.filter ? '다른 단어로 찾아보세요.' : '사진, 동영상과 함께 우리의 일기를 보관해요.', state.filter ? '' : addButton('post', '일기 쓰기'))}</div>`;
}
function coupleDateFields(name, label, value = '') {
  return `<label>${label}<input type="date" name="${name}" value="${e(value)}" required></label>`;
}
function coupleDateValue(values, name, label) {
  const value = values[name] || '';
  const parsed = new Date(`${value}T12:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value || value.startsWith('0000')) throw new Error(`${label}에 올바른 날짜를 선택해 주세요.`);
  return value;
}
function openCoupleSetup() {
  dialog('우리의 기념일을 알려 주세요', `<p class="setting-hint">연애 시작일을 달력에서 선택해 주세요. 생일은 각자 로그인한 뒤 설정에서 Google 계정으로 가져올 수 있어요.</p><form id="couple-setup-form">${coupleDateFields('startDate', '연애 시작일')}<p class="setting-hint">100일은 시작일을 포함해 계산해요.</p><p class="form-error" role="alert"></p><div class="modal-actions"><button type="button" class="secondary" data-action="close">나중에 설정</button><button type="submit" class="primary">저장하고 시작</button></div></form>`);
}
function settings() {
  const metrics = previewMeasurements(); const birthday = index => state.couple.birthdays?.[index] || {};
  const cfg = window.APP_CONFIG;
  return `${pageTitle('MAKE OURSELVES AT HOME', '우리의 공간 설정', '연결은 간단하게, 소중한 기록은 안전하게.')}<div class="settings-grid"><section class="card settings-card"><div class="section-heading"><h2>우리의 프로필</h2></div>${areaStatus('profiles', '프로필')}<div class="pair-avatars">${avatar(state.user)}${avatar(state.user === 'demo-me' ? 'demo-partner' : 'other')}</div><p>프로필 사진을 누르면 서로의 소개와 상태메시지를 볼 수 있어요.</p><button class="secondary" data-action="profile-edit">내 프로필 수정</button></section><section class="card settings-card"><h2>생일과 기념일</h2>${areaStatus('couple', '커플 설정')}<form id="couple-form">${coupleDateFields('startDate', '연애 시작일', state.couple.startDate)}<p class="setting-hint">100일은 시작일을 포함해 계산해요. 2월 29일 생일은 평년에 2월 28일로 표시해요.</p><p class="form-error" role="alert"></p><button class="primary" type="submit">연애 시작일 저장</button></form><div class="divider"></div>${[0,1].map(i => { const item = birthday(i); return `<p>${e(item.name || state.members.find(m => m.slot === i + 1)?.display_name || (i === 0 ? '나' : '짝꿍'))}: ${item.date ? e(item.date) : '아직 가져오지 않았어요'}</p>`; }).join('')}${state.mode === 'live' ? '<button class="secondary" data-action="sync-birthday">내 Google 생일 가져오기</button><p class="setting-hint">두 사람 각각 로그인해 자신의 생일을 가져와 주세요. 생일은 두 사람에게 공유돼요.</p>' : '<p class="setting-hint">Google 생일은 로그인 후 가져올 수 있어요.</p>'}</section><section class="card settings-card"><h2>사진 미리보기 사용량</h2><p>이번 실행: ${metrics.downloads}회 · ${(metrics.bytes/1024).toFixed(1)} KiB · ${(metrics.milliseconds/1000).toFixed(2)}초</p><p>메모리 캐시 재사용 ${metrics.cacheHits}회</p><p class="setting-hint">새 사진은 원본과 작은 미리보기를 함께 보관해요. 기존 사진은 원본을 사용해요. 전송량은 내려받은 이미지 본문 크기이며 통신 헤더는 제외해요.</p></section><section class="card settings-card"><div class="section-heading"><h2>${icon('heart')}우리의 계정</h2><span class="tag">${state.mode === 'demo' ? '체험 중' : '연결됨'}</span></div><p>${state.mode === 'demo' ? '지금은 이 브라우저에서 기능을 체험하고 있어요. 체험 기록과 실제 공유 기록은 따로 보관해요.' : `${e(auth.user?.email)} 계정으로 로그인했어요. 서버에서 허용한 두 계정만 기록을 볼 수 있어요.`}</p>${state.mode === 'demo' ? `<button class="primary" data-action="login">Google로 로그인</button><p class="setting-hint">${configured ? '설정된 Supabase에 로그인합니다.' : '먼저 README의 안내에 따라 config.js와 서버를 설정해 주세요.'}</p><div class="divider"></div><label for="demo-person">체험할 사람</label><select id="demo-person"><option value="demo-me" ${state.user === 'demo-me' ? 'selected' : ''}>나</option><option value="demo-partner" ${state.user === 'demo-partner' ? 'selected' : ''}>짝꿍</option></select><p class="setting-hint">상대방으로 바꿔 댓글과 메시지, 작성자 권한을 확인할 수 있어요.</p>` : `<button class="secondary" data-action="logout">${icon('logout')}로그아웃</button>`}</section>
  <section class="card settings-card"><div class="section-heading"><h2>${icon('calendar')}Google 연결</h2><span class="tag">${google.connected ? '연결됨' : '연결 전'}</span></div><p>Google 로그인 시 캘린더와 Drive도 함께 연결돼요.</p><button class="primary" data-action="${google.connected ? 'calendar-retry' : 'google-connect'}">${icon('cloud')}${google.connected ? '캘린더 새로고침' : 'Google 다시 연결'}</button><div class="status-list"><span>공유 캘린더 ID <b>${cfg.calendarId ? '설정됨' : '설정 필요'}</b></span><span>공유 Drive 폴더 <b>${cfg.driveFolderId ? '설정됨' : '설정 필요'}</b></span><span>폴더 접근 확인 <button class="text-button" data-action="pick-folder">폴더 선택</button></span></div><p class="setting-hint">사진을 자동으로 보려면 두 사람 모두 로그인할 때 Drive 읽기 권한을 허용하고, 공유 폴더를 두 계정에 공유해 주세요. Drive 읽기 권한은 각자 Drive 전체 파일에 적용돼요.</p></section>
  <section class="card settings-card"><div class="section-heading"><h2>${icon('home')}${native.active ? '설치형 GeonJuKong 앱' : '홈 화면에 설치'}</h2></div>${native.active ? '<p>휴대폰에 설치한 GeonJuKong 앱을 사용 중이에요. 앱 화면은 기기에 포함되어 있어 별도 웹페이지를 열지 않아도 돼요.</p><p class="setting-hint">공유 기록과 Google 연동에는 인터넷 연결이 필요해요. 새 버전은 새 설치 파일로 업데이트해 주세요.</p>' : '<p><strong>아이폰 14</strong><br>Safari에서 열기 → 공유 메뉴 → 홈 화면에 추가</p><p><strong>갤럭시 S23 울트라</strong><br>Chrome 메뉴 → 홈 화면에 추가 또는 앱 설치</p><p class="setting-hint">휴대폰 웹앱에서는 HTTPS 주소가 필요해요. 설치형 버전은 Android·iOS 빌드로 만들 수 있어요.</p><button class="secondary" data-action="install">설치 안내</button>'}</section>
  <section class="card settings-card wide"><div class="section-heading"><h2>${icon('download')}기록 보관과 백업</h2></div><p>글·일정·댓글·메시지와 파일 목록을 JSON으로 내려받아요. 사진·영상 원본은 포함되지 않으므로 ${state.mode === 'demo' ? '체험 파일을 원본 열기로 따로 저장해 주세요.' : 'Google Drive에서도 별도로 백업해 주세요.'}</p><div class="button-row"><button class="secondary" data-action="export">${icon('download')}기록 내보내기</button>${state.mode === 'demo' ? '<button class="text-button danger" data-action="reset">체험 데이터 초기화</button>' : '<button class="text-button" data-action="refresh">지금 동기화</button>'}</div><p class="setting-hint">원본은 게시글을 삭제해도 유지해요. Drive에서 파일을 직접 삭제하면 게시글에서도 열 수 없어요.</p></section></div>`;
}
const views = { home, calendar, memories, bucket: () => areaStatus('bucket', '버킷리스트') ? `${pageTitle('OUR BUCKET LIST', '버킷리스트', '함께 이루고 싶은 목표를 하나씩 채워 가요.')}${areaStatus('bucket', '버킷리스트')}` : bucket.render(), settings };
const urls = new Map();
const localLoads = new Map();
const driveUrls = new Map();
const driveLoads = new Map();
const decodedImages = new Set();
const previewFailures = new Set();
const driveVideoPlayer = createDriveVideoPlayer(google);
const loadDriveVideo = (video, autoplay) => driveVideoPlayer.load(video, autoplay);
const driveObserver = typeof IntersectionObserver === 'function' ? new IntersectionObserver(entries => {
  for (const entry of entries) if (entry.isIntersecting) { driveObserver.unobserve(entry.target); const img = entry.target.querySelector('img'); if (img?.dataset.driveFile) loadDriveImage(img); else if (img) loadLocalImage(img); }
}, { rootMargin: '200px' }) : null;
function clearDriveImages() {
  driveVideoPlayer.clear();
  driveObserver?.disconnect();
  for (const job of driveLoads.values()) job.controller.abort();
  driveLoads.clear();
  for (const url of driveUrls.values()) URL.revokeObjectURL(url);
  driveUrls.clear();
  decodedImages.clear();
  previewFailures.clear();
  localLoads.clear();
}
function cachedPhotoUrl(file) {
  const url = (file.source === 'local' ? urls : driveUrls).get(file.id);
  return decodedImages.has(url) ? url : '';
}
async function localImageUrl(id) {
  if (urls.has(id)) return urls.get(id);
  let job = localLoads.get(id);
  if (!job) {
    const current = sessionCurrent();
    job = (async () => {
      const file = await local.file(id);
      if (!current() || localLoads.get(id) !== job) return;
      if (file && !urls.has(id)) urls.set(id, URL.createObjectURL(file.blob));
      return urls.get(id);
    })().finally(() => { if (localLoads.get(id) === job) localLoads.delete(id); });
    localLoads.set(id, job);
  }
  return job;
}
async function driveImageUrl(id) {
  if (driveUrls.has(id)) { recordPreviewCacheHit(); return driveUrls.get(id); }
  let job = driveLoads.get(id);
  if (!job) {
    job = { controller: new AbortController() }; driveLoads.set(id, job);
    const started = performance.now();
    job.promise = google.image(id, job.controller.signal).then(blob => {
      if (driveLoads.get(id) !== job) throw new DOMException('사진 요청이 취소됐어요.', 'AbortError');
      recordPreviewDownload(blob.size, performance.now() - started);
      const url = URL.createObjectURL(blob); driveUrls.set(id, url); return url;
    }).finally(() => { if (driveLoads.get(id) === job) driveLoads.delete(id); });
  }
  return job.promise;
}
async function loadDriveImage(img) {
  const current = sessionCurrent();
  const fallback = img.parentElement.querySelector('.file-cover');
  const status = img.parentElement.querySelector('[data-preview-status]');
  const tryOriginal = () => { if (!current() || !img.isConnected || !img.dataset.driveOriginal) return false; previewFailures.add(`drive:${img.dataset.driveFile}`); img.dataset.driveFile = img.dataset.driveOriginal; delete img.dataset.driveOriginal; loadDriveImage(img); return true; };
  const accessButton = img.parentElement.querySelector('[data-photo-access]');
  img.onload = () => { if (current() && img.isConnected) { decodedImages.add(img.src); img.hidden = false; fallback.hidden = true; if (accessButton) accessButton.hidden = true; } };
  img.onerror = () => { if (!current()) return; img.hidden = true; fallback.hidden = false; if (!tryOriginal()) status.textContent = '이 사진은 원본 열기로 확인해 주세요.'; };
  try {
    const url = await driveImageUrl(img.dataset.driveFile);
    if (current() && img.isConnected && driveUrls.get(img.dataset.driveFile) === url) img.src = url;
  } catch (error) {
    if (current() && error.name !== 'AbortError' && img.isConnected && !tryOriginal()) {
      if (error.code === 'rate_limit' || error.status === 429) status.textContent = '사진 요청이 많아 잠시 후 다시 시도해 주세요.';
      else if (error.status === 403 || error.status === 404) {
        status.textContent = '사진을 찾지 못했거나 접근이 거부됐어요. 사진 접근을 허용하거나 Drive 공유 권한을 확인해 주세요.';
        if (accessButton) accessButton.hidden = false;
      } else if (error.status === 401 || !google.connected) status.textContent = '설정에서 Google을 다시 연결해 주세요.';
      else if (error.code === 'invalid_image') status.textContent = '미리볼 수 없는 사진이에요. 원본 열기를 이용해 주세요.';
      else status.textContent = '사진을 불러오지 못했어요. 네트워크를 확인한 뒤 다시 시도해 주세요.';
    }
  }
}
async function loadLocalImage(img) {
  const current = sessionCurrent(), fallback = img.parentElement.querySelector('.file-cover'), status = img.parentElement.querySelector('[data-preview-status]');
  const fail = () => {
    if (!current() || !img.isConnected) return;
    if (img.dataset.fileOriginal) { previewFailures.add(`local:${img.dataset.file}`); img.dataset.file = img.dataset.fileOriginal; delete img.dataset.fileOriginal; loadLocalImage(img); return; }
    img.hidden = true; if (fallback) fallback.hidden = false;
    if (status) status.textContent = '사진을 불러오지 못했어요. 원본 열기로 확인해 주세요.';
  };
  img.onload = () => { if (current() && img.isConnected) { decodedImages.add(img.src); img.hidden = false; if (fallback) fallback.hidden = true; } };
  img.onerror = fail;
  try { const url = await localImageUrl(img.dataset.file); if (current() && img.isConnected) { if (url) img.src = url; else fail(); } }
  catch { fail(); }
}
async function hydrateMedia() {
  if (startupPending) return;
  driveVideoPlayer.prune(document.querySelectorAll('video[data-drive-video]'));
  driveObserver?.disconnect();
  for (const img of document.querySelectorAll('img[data-file], video[data-file]')) if (!img.src) {
    if (driveObserver && img.dataset.priority !== 'high' && img.tagName !== 'VIDEO') driveObserver.observe(img.parentElement);
    else loadLocalImage(img);
  }
  const images = [...document.querySelectorAll('img[data-drive-file]')];
  const visible = new Set(images.map(img => img.dataset.driveFile));
  const homeIds = new Set(selectedHomePhotos().flatMap(({ file }) => [file.id, previewFile(file).id]));
  for (const [id, url] of driveUrls) if (driveUrls.size > 32 && !visible.has(id) && !homeIds.has(id)) { URL.revokeObjectURL(url); decodedImages.delete(url); driveUrls.delete(id); }
  for (const [id, job] of driveLoads) if (!visible.has(id)) { job.controller.abort(); driveLoads.delete(id); }
  for (const img of images) if (!img.src) {
    if (driveObserver && img.dataset.priority !== 'high' && !driveUrls.has(img.dataset.driveFile)) driveObserver.observe(img.parentElement);
    else loadDriveImage(img);
  }
}
function closeDialog() { stopRecordAutosave(); pendingProfile = null; const hadPostDraft = Boolean(postDraftSession); leavePostDraft(); replyFocusCleanup?.(); replyFocusCleanup = null; editorDraft?.dispose(); editorDraft = null; disposeHomePhotoDraft(); $('#editor').querySelectorAll?.('video').forEach(video => video.pause()); state.activePost = null; state.replyTo = ''; postCommentsOnly = false; $('#editor').close(); unlockPage(); $('#editor').innerHTML = ''; if (hadPostDraft) render(); hydrateMedia(); }
function dialog(title, content) { stopRecordAutosave(); pendingProfile = null; leavePostDraft(); replyFocusCleanup?.(); replyFocusCleanup = null; editorDraft?.dispose(); editorDraft = null; const el = $('#editor'); el.querySelectorAll?.('video').forEach(video => video.pause()); el.innerHTML = `<div class="modal-heading"><h2 id="dialog-title">${title}</h2><button class="icon-button" data-action="close" aria-label="닫기">${icon('close')}</button></div>${content}`; if (!el.open) { lockPage(); el.showModal(); } }
function chooseHomePhoto() {
  disposeHomePhotoDraft();
  homePhotoShowPosts = false;
  homePhotoDraft = resolveHomePhotos(homePhotoLibrary()).map(({ file, selection }) => ({ key: crypto.randomUUID(), metadata: file, reference: selection.recordId && selection.fileId ? { recordId: selection.recordId, fileId: selection.fileId } : undefined, used: true, selected: selection.selected !== false }));
  homePhotoDraft.sort((a, b) => Number(b.selected) - Number(a.selected));
  const included = new Set(homePhotoDraft.map(item => JSON.stringify([item.metadata.source, item.metadata.id])));
  for (const row of sortRecords(memoriesRows())) {
    for (const file of row.data.files || []) {
      const key = JSON.stringify([file.source, file.id]);
      if (!file.type.startsWith('image/')) continue;
      const reference = { recordId: row.id, fileId: file.id };
      if (included.has(key)) {
        const item = homePhotoDraft.find(item => item.metadata.source === file.source && item.metadata.id === file.id);
        item.reference ||= reference;
        continue;
      }
      included.add(key);
      homePhotoDraft.push({ key: crypto.randomUUID(), metadata: file, reference, selected: false });
    }
  }
  renderHomePhotoPicker();
}
function homePhotoPreview(original, priority = false) {
  let file = previewFile(original);
  if (!cachedPhotoUrl(file) && cachedPhotoUrl(original)) file = original;
  return file.source === 'local' ? localPhoto(original, original.name, priority) : drivePhoto(original, original.name, false, priority);
}
function localPhoto(original, alt, priority = false) {
  let file = previewFile(original);
  if (previewFailures.has(`local:${file.id}`) || !cachedPhotoUrl(file) && cachedPhotoUrl(original)) file = original;
  const readyUrl = cachedPhotoUrl(file);
  return `<div class="photo-preview"><div class="file-cover"${readyUrl ? ' hidden' : ''}>${icon('photo')}<span data-preview-status>사진을 불러오는 중…</span></div><img ${priority ? 'data-priority="high" ' : ''}data-file="${e(file.id)}"${file.id !== original.id ? ` data-file-original="${e(original.id)}"` : ''} alt="${e(alt)}" decoding="async"${readyUrl ? ` src="${e(readyUrl)}"` : ' hidden'}></div>`;
}
function renderHomePhotoPicker(focusKey) {
  const photos = homePhotoDraft.filter(item => homePhotoShowPosts || item.used || item.added || item.file);
  const listScroll = $('.home-photo-options')?.scrollTop || 0, dialogScroll = $('#editor').scrollTop || 0;
  dialog('홈 사진 선택', `<p class="setting-hint">홈에 사용했던 사진을 모아뒀어요. 선택을 해제해도 보관함에 남아요. 선택한 사진은 이 창을 열 때만 맨 위에 정렬돼요.</p><label class="secondary home-photo-add">갤러리에서 추가<input id="home-photo-files" type="file" accept="image/*" multiple></label><button type="button" class="secondary" data-action="show-home-post-photos" aria-pressed="${homePhotoShowPosts}">${homePhotoShowPosts ? '홈 사진 보관함만 보기' : '게시글 사진도 보기'}</button><p role="status">선택한 사진 ${homePhotoDraft.filter(item => item.selected).length}장</p><div class="home-photo-options">${photos.map(item => {
    const file = item.file || item.metadata;
    return `<button type="button" class="home-photo-option" data-action="toggle-home-photo" data-key="${e(item.key)}" aria-pressed="${item.selected}" aria-label="${e(file.name)} ${item.selected ? '선택 해제' : '선택'}">${item.url ? `<img src="${e(item.url)}" alt="">` : homePhotoPreview(file)}<span>${e(file.name)}</span><span>${item.selected ? '✓ 선택됨 · 선택 해제' : '선택하기'}</span></button>`;
  }).join('') || '<p>아직 홈에 사용한 사진이 없어요. 갤러리에서 추가하거나 게시글 사진을 골라 주세요.</p>'}</div><p class="form-error" role="alert"></p><div class="modal-actions"><button type="button" class="secondary" data-action="clear-home-photos">모두 선택 해제</button><button type="button" class="primary" data-action="set-home-photo">선택 저장</button></div>`);
  const list = $('.home-photo-options'); if (list) list.scrollTop = listScroll;
  $('#editor').scrollTop = dialogScroll;
  if (focusKey) $(`[data-key="${focusKey}"]`)?.focus?.({ preventScroll: true });
  hydrateMedia();
}
function addHomePhotos(files) {
  const selected = Array.from(files, selectedMediaFile);
  if (selected.some(file => !file.type.startsWith('image/'))) throw new Error('홈 사진에는 사진만 추가할 수 있어요.');
  for (const file of selected) {
    const existing = homePhotoDraft.find(item => item.file && item.file.name === file.name && item.file.size === file.size && item.file.lastModified === file.lastModified && item.file.type === file.type);
    if (existing) { existing.selected = true; continue; }
    homePhotoDraft.push({ key: crypto.randomUUID(), file, url: URL.createObjectURL(file), selected: true });
  }
  renderHomePhotoPicker();
}
async function saveHomePhotos(button) {
  const selected = homePhotoDraft.filter(item => item.selected);
  state.busy = true; button.disabled = true;
  const original = button.textContent;
  try {
    for (const [index, item] of selected.entries()) {
      if (!item.metadata) {
        const file = item.file;
        const progress = percent => { button.textContent = `${index + 1}/${selected.length} · ${percent}%`; };
        if (state.mode === 'demo') {
          const id = crypto.randomUUID(); await local.putFile(id, file);
          item.metadata = { id, name: file.name, type: file.type, size: file.size, source: 'local' };
        } else item.metadata = await google.upload(file, progress);
      }
      if (item.file && !item.thumbnailAttempted) {
        item.thumbnailAttempted = true;
        const thumbnail = await createThumbnail(item.file);
        if (thumbnail) {
          try {
            if (state.mode === 'demo') {
              const id = crypto.randomUUID(); await local.putFile(id, thumbnail);
              item.metadata.thumbnail = { id, name: thumbnail.name, type: thumbnail.type, size: thumbnail.size, source: 'local' };
            } else item.metadata.thumbnail = await google.upload(thumbnail, () => {});
          } catch { /* The original remains available when a preview upload fails. */ }
        }
      }
    }
    // Keep previously used photos even when they are no longer selected for the home screen.
    // Older servers also require the original post and file IDs for post photos.
    const photos = homePhotoDraft.filter(item => item.used || item.selected).map(item => ({ ...item.reference, file: item.metadata, selected: item.selected }));
    if (state.mode === 'demo') {
      const couple = { ...state.couple, homePhoto: photos };
      localStorage.setItem('geonjukong-demo-couple', JSON.stringify(couple)); state.couple = couple;
    } else state.couple = await repository.updateHomePhoto(photos);
    homePhotoIndex = null; closeDialog(); render(); toast('홈 사진을 저장했어요.');
  } catch (error) {
    const box = $('#editor .form-error');
    if (box) box.textContent = error.message;
    throw error;
  } finally { state.busy = false; button.disabled = false; button.textContent = original; }
}
function updateMediaDraft() {
  const container = $('#media-draft');
  if (container && editorDraft) { container.innerHTML = editorDraft.render(); hydrateMedia(); }
  if (postDraftSession && !postDraftSession.waiting) capturePostDraft();
  scheduleRecordSave();
}
function openEditor(kind, row) {
  if (!['event','post','comment'].includes(kind)) throw new Error('지원하지 않는 기록입니다.');
  if (kind === 'event' && state.mode === 'live' && !google.connected) { toast('설정에서 Google을 먼저 연결해 주세요.'); state.view = 'settings'; render(); return; }
  if (kind === 'comment') state.postScroll = $('#editor').scrollTop || 0;
  const autosave = Boolean(row && ['post', 'event'].includes(kind));
  const diary = kind === 'post' && state.view === 'memories';
  const data = row?.data || {}; const title = {event:'약속 수정',post:diary ? (row ? '일기 수정' : '일기 쓰기') : '추억 남기기',comment:'댓글 수정'}[kind];
  const event = kind === 'event';
  const dateField = kind === 'comment' ? `<input type="hidden" name="postId" value="${e(data.postId)}">` : `<label>날짜<input type="date" name="date" value="${e(data.date || (state.view === 'calendar' ? state.day : today))}" required></label>`;
  const titleField = event || kind === 'post' ? `<label>${diary ? '일기 제목' : '제목'}<input name="title" value="${e(data.title || '')}" maxlength="120" placeholder="${event ? '약속 이름' : diary ? '어떤 하루였나요?' : '어떤 순간인가요?'}" required></label>` : '';
  const eventFields = event ? `${eventTargetPicker(data)}${eventPlaceField(data.location, icon('pin'))}` : '';
  const formError = '<p id="form-error" class="form-error" role="alert"></p>';
  const saveStatus = autosave ? '<p id="record-save-status" class="setting-hint" role="status" aria-live="polite">수정하면 자동으로 저장돼요.</p><button type="button" class="secondary" data-action="retry-record-save" hidden>다시 시도</button>' : '';
  if (event) {
    const actions = row
      ? `<button class="text-button danger" type="button" data-action="delete-event" data-id="${e(row.id)}">일정 삭제</button><button type="button" class="primary" data-action="close">닫기</button>`
      : '<button type="button" class="secondary" data-action="close">취소</button><button type="submit" class="primary">약속 추가</button>';
    dialog(row ? title : '우리의 약속', `<form id="record-form" class="event-form" data-kind="event" data-id="${e(row?.id)}">
      ${dateField}${titleField}${eventFields}${saveStatus}${formError}
      <div class="modal-actions">${actions}</div>
    </form>`);
    bindEventPlaceField($('#record-form'), scheduleRecordSave);
    if (autosave) beginRecordAutosave(row);
    return;
  }
  const completeHint = autosave ? '<p class="setting-hint">수정 완료를 누르면 상대방에게 알림이 가요.</p>' : '';
  const saveButton = autosave ? '<button type="button" class="primary" data-action="complete-post-edit">수정 완료</button>' : `<button type="submit" class="primary">${diary ? '일기 저장' : row ? '수정 저장' : '기록하기'}</button>`;
  dialog(title, `${kind === 'post' ? postDraftPanel() : ''}<form id="record-form" data-kind="${kind}" data-id="${row?.id || ''}" data-version="${e(row?.updated_at || row?.created_at || '')}">${dateField}${titleField}<label>${diary ? '일기 내용' : '이야기'}<textarea name="text" rows="6" maxlength="10000" placeholder="${diary ? '오늘의 일기를 남겨 보세요…' : '오늘을 기억할 작은 이야기…'}" ${kind === 'comment' ? 'required' : ''}>${e(data.text || '')}</textarea></label>${kind === 'post' ? `<label class="file-input">${icon('photo')}사진·동영상 원본 추가<input type="file" name="files" accept="image/jpeg,image/png,image/webp,image/gif,image/heic,image/heif,image/avif,video/mp4,video/quicktime,video/webm,video/3gpp" multiple></label><div id="media-draft"></div><p id="file-summary" class="setting-hint">${data.files?.length ? `기존 파일 ${data.files.length}개 · 아래에서 순서와 첨부를 변경할 수 있어요. ` : ''}${state.mode === 'demo' ? '원본은 이 브라우저에 저장돼요. 브라우저 데이터를 지우면 삭제돼요.' : '원본을 공유 Drive 폴더에 보관해요. 전송 중 이 화면을 열어 두세요.'}</p>` : ''}${saveStatus}${completeHint}${formError}<div class="modal-actions"><button type="button" class="secondary" data-action="close">${autosave ? '닫기' : '취소'}</button>${saveButton}</div></form>`);
  if (kind === 'post') { editorDraft = createMediaDraft(data.files || []); updateMediaDraft(); beginPostDraft(row); }
  if (autosave) beginRecordAutosave(row);
}
function openPost(row, scroll = 0, commentsOnly = postCommentsOnly) {
  if (!row || row.kind !== 'post') return; state.activePost = row.id;
  if (!records('comment').some(c => c.id === state.replyTo && c.data.postId === row.id)) state.replyTo = '';
  postCommentsOnly = commentsOnly;
  if (commentsOnly) {
    dialog('댓글', `<article class="post-detail"><p class="comments-post-title">${e(postTitle(row))}</p>${commentSection(row)}</article>`);
    $('#editor').scrollTop = scroll; hydrateMedia(); return;
  }

  const textEdit = postEditBadge(row.post_text_editor, '글 수정');
  const mediaEdit = postEditBadge(row.post_media_editor, '첨부 수정');
  dialog(e(postTitle(row)), `<article class="post-detail"><div class="byline">${avatar(row.author_id,true)}<span>${e(nameOf(row.author_id))} · ${formatDate(row.data.date)}</span></div><p class="record-times">작성 ${e(new Date(row.created_at).toLocaleString('ko-KR'))}${row.updated_at && row.updated_at !== row.created_at ? ` · 수정 ${e(new Date(row.updated_at).toLocaleString('ko-KR'))}` : ''}</p>${textEdit ? `<div class="post-edit-badges">${textEdit}</div>` : ''}<p class="post-text">${renderPostText(row)}</p>${mediaEdit ? `<div class="post-edit-badges">${mediaEdit}</div>` : ''}${row.data.files?.length ? `<div class="attachment-gallery"><div class="attachments" aria-label="첨부 파일" tabindex="0">${(row.data.files || []).map((file, index) => `<div class="attachment" role="group" aria-label="${index + 1} / ${row.data.files.length}">${file.type.startsWith('video/') ? videoPreview(file) : file.source === 'local' ? localPhoto(file, file.name) : drivePhoto(file,file.name,true)}<button class="secondary" data-action="open-file" data-id="${e(file.id)}" data-source="${file.source}">${icon('download')}원본 열기</button></div>`).join('')}</div>${row.data.files?.length > 1 ? `<div class="attachment-navigation"><button type="button" class="icon-button" data-action="attachment-prev" aria-label="이전 사진 또는 동영상" disabled>${icon('left')}</button><span class="attachment-position" aria-live="polite">1 / ${row.data.files.length}</span><button type="button" class="icon-button" data-action="attachment-next" aria-label="다음 사진 또는 동영상">${icon('right')}</button></div>` : ''}</div>` : ''}${canEdit(row) ? `<div class="post-tools"><button class="text-button" data-action="edit" data-id="${row.id}">${state.view === 'memories' ? '일기 수정' : '게시글 수정'}</button>${row.author_id === state.user ? `<button class="text-button danger" data-action="delete" data-id="${row.id}">${state.view === 'memories' ? '일기 삭제' : '삭제'}</button>` : ''}</div>` : ''}<div class="divider"></div>${commentSection(row)}</article>`); $('#editor').scrollTop = scroll; hydrateMedia();
}
function commentSection(row) {
  return `<h3>둘이 나누는 이야기 <span class="muted">${records('comment').filter(c => c.data.postId === row.id).length}</span></h3><div class="comments">${commentList(row)}</div>${state.replyTo ? '' : commentForm(row)}`;
}
function commentForm(row, comment = null) {
  const reply = comment ? comment.data.replyTo || comment.id : '';
  return `<form id="comment-form" data-post="${row.id}" data-reply="${e(reply)}" class="comment-form${comment ? ' reply-form' : ''}"><label class="sr-only" for="comment-text">${comment ? '답글' : '댓글'}</label><textarea id="comment-text" name="text" rows="2" maxlength="10000" required placeholder="${comment ? '답글을 입력해 주세요…' : '이 순간에 마음 한 줄…'}"></textarea>${comment ? '<button type="button" class="text-button" data-action="cancel-reply">취소</button>' : ''}<button type="submit" class="primary">${comment ? '답글 남기기' : '댓글 남기기'}</button><p class="form-error" role="alert"></p></form>`;
}
function commentList(row) {
  const comments = sortRecords(records('comment').filter(c => c.data.postId === row.id), 'oldest');
  const renderComment = (c, reply = false) => `<div class="comment ${reply ? 'reply' : ''}" id="comment-${e(c.id)}">${avatar(c.author_id,true)}<div class="comment-body"><strong>${e(nameOf(c.author_id))}</strong><p>${e(c.data.text)}</p><small>${timeOf(c.created_at)}${c.updated_at && c.updated_at !== c.created_at ? ' · 수정됨' : ''}</small><button class="text-button" data-action="reply" data-id="${c.id}">답글</button>${c.author_id === state.user ? `<button class="text-button" data-action="edit" data-id="${c.id}">수정</button><button class="text-button danger" data-action="delete-comment" data-id="${c.id}" data-post="${row.id}">삭제</button>` : ''}${state.replyTo === c.id ? commentForm(row, c) : ''}</div></div>`;
  return comments.filter(c => !c.data.replyTo || !comments.some(p => p.id === c.data.replyTo)).map(c => renderComment(c) + comments.filter(r => r.data.replyTo === c.id).map(r => renderComment(r,true)).join('')).join('') || '<p class="muted">첫 댓글로 마음을 전해 보세요.</p>';
}
function openNotices(message = '', failed = false) {
  state.activePost = null;
  const items = notices();
  dialog('알림', (message ? `<p class="notification-feedback ${failed ? 'form-error' : 'setting-hint'}" role="${failed ? 'alert' : 'status'}">${e(message)}</p>` : '') + (items.some(r => !noticeRead(r.id)) ? `<div class="notification-actions"><button class="text-button" data-action="notice-read-all" ${state.busy ? 'disabled aria-busy="true"' : ''}>${state.busy ? '읽음 처리 중…' : '모두 읽음'}</button></div>` : '') + '<div class="notification-list">' + items.map(r => {
    const isEvent = r.kind === 'event' || r.kind === 'event_notice';
    const parentId = noticePostId(r);
    const parent = parentId ? state.records.find(item => item.id === parentId) : null;
    const title = isEvent ? r.data.title : postTitle(parent || r);
    let action = isEvent ? '일정을 등록했습니다.' : r.kind === 'comment' ? (r.data.replyTo ? '답글을 달았습니다.' : '댓글을 달았습니다.') : '게시글을 올렸습니다.';
    let slotClass = '', author = nameOf(r.author_id);
    if (r.kind === 'post_edit_notice') {
      const { textChanged, mediaChanged, mediaAdded, editorSlot } = r.data;
      if (editorSlot === 1 || editorSlot === 2) { slotClass = ` post-edit-slot-${editorSlot}`; author = memberName(editorSlot); }
      const mediaAction = mediaAdded ? '사진·동영상 첨부를 추가했습니다.' : '사진·동영상 첨부를 수정했습니다.';
      action = textChanged ? (mediaChanged ? `글을 수정하고 ${mediaAction}` : '글을 수정했습니다.') : mediaAction;
    }
    return `<button class="notification-item${noticeRead(r.id) ? '' : ' unread'}${slotClass}" data-action="notice-open" data-id="${e(r.id)}"><strong>${e(author)}님이 ${action}</strong><span>${e(title)} · ${e(new Date(r.created_at).toLocaleString('ko-KR'))}</span></button>`;
  }).join('') + (items.length ? '' : '<p class="muted">새 알림이 없어요.</p>') + '</div>');
}
let calendarSyncSequence = 0, upcomingSyncSequence = 0, upcomingDate = '';
async function changeCalendarMonth(target, focusTitle = false) {
  state.year = target.getFullYear(); state.month = target.getMonth(); state.day = dateKey(target);
  render();
  if (focusTitle) $('[data-action="calendar-open-picker"]')?.focus({ preventScroll: true });
  if (state.mode === 'live') await syncCalendar();
}

async function syncCalendar(shouldApply = () => true) {
  const sequence = ++calendarSyncSequence, current = sessionCurrent(), previousStatus = state.loading.calendar;
  const year = state.year, month = state.month;
  state.loading.calendar = 'loading';
  try {
    if (!google.connected) await google.restore();
    if (!current()) return;
    const rows = await google.events(year, month);
    if (current() && sequence === calendarSyncSequence && state.mode === 'live' && shouldApply()) {
      state.events = rows;
      state.calendarError = ''; state.loading.calendar = 'ready'; delete state.loadErrors.calendar;
    }
  } catch (error) {
    if (current() && sequence === calendarSyncSequence && state.mode === 'live' && shouldApply()) {
      state.calendarError = error.message || 'Google 캘린더를 동기화하지 못했어요.';
      state.loading.calendar = 'error'; state.loadErrors.calendar = state.calendarError;
    }
  } finally { if (current() && sequence === calendarSyncSequence) { if (state.loading.calendar === 'loading') state.loading.calendar = previousStatus || 'ready'; refreshScreen(); } }
}
async function syncUpcoming(shouldApply = () => true) {
  const sequence = ++upcomingSyncSequence, day = dateKey(), current = sessionCurrent(), previousStatus = state.loading.upcoming;
  state.loading.upcoming = 'loading';
  try {
    if (!google.connected) await google.restore();
    if (!current()) return;
    const rows = await google.upcomingEvents(day);
    if (current() && sequence === upcomingSyncSequence && state.mode === 'live' && day === dateKey() && shouldApply()) {
      state.upcomingEvents = rows; state.upcomingError = ''; upcomingDate = day;
      state.loading.upcoming = 'ready'; delete state.loadErrors.upcoming;
    }
  } catch (error) {
    if (current() && sequence === upcomingSyncSequence && state.mode === 'live' && shouldApply()) {
      state.upcomingError = error.message || '다가오는 일정을 불러오지 못했어요.'; upcomingDate = day;
      state.loading.upcoming = 'error'; state.loadErrors.upcoming = state.upcomingError;
    }
  } finally { if (current() && sequence === upcomingSyncSequence) { if (state.loading.upcoming === 'loading') state.loading.upcoming = previousStatus || 'ready'; refreshScreen(); } }
}
async function load(refreshGoogle = false) {
  const current = sessionCurrent();
  if (state.mode === 'demo') {
    await Promise.all([
      loadArea('records', () => local.list(), rows => { state.records = rows; state.error = ''; }),
      loadArea('notifications', async () => JSON.parse(localStorage.getItem('geonjukong-demo-notification-reads') || '[]'), rows => { state.notificationReads = rows; }),
      loadArea('couple', async () => JSON.parse(localStorage.getItem('geonjukong-demo-couple') || '{}'), couple => { state.couple = couple; }),
      loadFeatures()
    ]);
  }
  else {
    const user = state.user;
    await Promise.all([
      loadArea('records', () => repository.list(), rows => { state.records = rows; state.error = ''; }),
      loadArea('notifications', () => repository.notificationReads(), rows => { state.notificationReads = rows.map(r => ({ ...r, user_id: user })); }),
      loadArea('couple', () => repository.coupleSettings(), couple => { state.couple = couple; }),
      loadFeatures(),
      updatePendingNotices(user),
      ...(refreshGoogle ? [syncCalendar(current), syncUpcoming(current)] : [])
    ]);
  }
  if (current()) { refreshScreen(); if (state.loading.records === 'error') throw new Error(state.loadErrors.records); }
}
const viewHistory = [];
async function navigate(view, back = false) { if (startupPending || !views[view]) return; if (view === 'home' && state.view !== 'home') homePhotoIndex = null; if(!back && view !== state.view) viewHistory.push(state.view); state.view = view; history.replaceState({view},'',`#${view}`); render(); window.scrollTo({top:0,behavior:'instant'}); }
function requireLive() { if (state.mode !== 'live') throw new Error('실제 연동은 Google 로그인과 서버 설정 후 사용할 수 있어요. 체험 모드에서는 외부 데이터를 변경하지 않아요.'); }
let installPrompt;
window.addEventListener('beforeinstallprompt', event => { event.preventDefault(); installPrompt = event; });
document.addEventListener('click', async event => {
  if (startupPending) return;
  if (event.target.type === 'file' && event.target.name === 'files' && editorDraft && native.canPickMedia) {
    event.preventDefault();
    if (state.busy) return;
    const draft = editorDraft;
    state.busy = true;
    try {
      const selection = await native.pickMedia(draft.entries());
      if (editorDraft === draft && selection) { draft.applyPickerSelection(selection); updateMediaDraft(); }
    } catch (error) { report(error); }
    finally { state.busy = false; }
    return;
  }
  const button = event.target.closest('[data-action="profile-open"], button, a[data-action], a[data-view], .memory-info[data-action="open-post"]'); if (!button) return;
  try {
    if (button.dataset.view) { if (button.tagName === 'A') event.preventDefault(); await navigate(button.dataset.view); return; }
    const action = button.dataset.action; const row = state.records.find(r => r.id === button.dataset.id);
    if (action === 'event-open-map') {
      if (native.active) {
        event.preventDefault();
        // Capacitor hands off external main-frame links to the system URL handler.
        location.assign(button.href);
      }
      return;
    }
    if (state.busy) { toast('저장이 끝날 때까지 기다려 주세요.'); return; }
    if (action === 'draft-open') { if (!button.dataset.id || row?.kind === 'post' && canEdit(row)) openEditor('post', row); return; }
    if (action === 'retry-record-save') { await finishRecordEdit(); return; }
    if (action === 'complete-post-edit') {
      if (recordAutosave?.row.kind === 'post' && recordAutosave.form.reportValidity() && await finishRecordEdit(true)) closeDialog();
      return;
    }
    if (action === 'draft-restore') { await restorePostDraft(); return; }
    if (action === 'draft-discard') { await discardPostDraft(); return; }
    if (['profile-open', 'profile-edit'].includes(action) && areaStatus('profiles', '프로필')) { dialog('프로필', areaStatus('profiles', '프로필')); pendingProfile = { action, id: button.dataset.id }; return; }
    if (['choose-home-photo', 'sync-birthday'].includes(action) && state.mode === 'live' && state.loading.couple !== 'ready') { toast('커플 설정을 불러온 뒤 다시 시도해 주세요.'); return; }
    if (await profiles.action(action, button) || await bucket.action(action, button)) return;
    if (action?.startsWith('media-') && editorDraft) {
      const index = Number(button.dataset.index);
      if (action === 'media-remove') editorDraft.remove(index);
      else editorDraft.move(index, action === 'media-earlier' ? -1 : 1);
      updateMediaDraft(); return;
    }
    if (action === 'video-load') { await loadDriveVideo(button.parentElement.querySelector('video'), true); return; }
    if (action === 'choose-home-photo') chooseHomePhoto();
    if (action === 'show-home-post-photos') { homePhotoShowPosts = !homePhotoShowPosts; renderHomePhotoPicker(); }
    if (action === 'toggle-home-photo') {
      const item = homePhotoDraft.find(item => item.key === button.dataset.key);
      if (!item) throw new Error('선택한 사진을 찾을 수 없어요.');
      item.selected = !item.selected;
      if (item.selected) item.added = true;
      renderHomePhotoPicker(item.key);
    }
    if (action === 'clear-home-photos') { homePhotoDraft.forEach(item => { item.selected = false; }); renderHomePhotoPicker(); }
    if (action === 'home-photo-prev' || action === 'home-photo-next') {
      const count = selectedHomePhotos().length;
      if (count) { homePhotoIndex = ((homePhotoIndex || 0) + (action === 'home-photo-next' ? 1 : -1) + count) % count; render(); }
    }
    if (action === 'set-home-photo') await saveHomePhotos(button);
    if (action === 'new') openEditor(button.dataset.kind);
    if (action === 'close' && $('#record-form')?.dataset.kind === 'comment' && state.activePost) { openPost(state.records.find(r=>r.id===state.activePost),state.postScroll); return; }
    if (action === 'close') { if (state.busy) throw new Error('저장이 끝날 때까지 기다려 주세요.'); if (await finishRecordEdit()) closeDialog(); }
    if (action === 'reload') location.reload();
    if (action === 'edit') { if (!row || !canEdit(row)) throw new Error('작성자만 수정할 수 있어요.'); openEditor(row.kind,row); }
    if (action === 'day') {
      const repeat = state.day === button.dataset.date;
      state.day = button.dataset.date;
      render();
      if (repeat) {
        const list = events().filter(row => eventOnDate(row, state.day) && !row.data.automatic);
        if (list.length === 1) openEditor('event', list[0]);
        else if (list.length > 1) dialog('수정할 일정 선택', eventRows(list));
        else openEditor('event');
      }
    }
    if (action === 'month' || action === 'today') await changeCalendarMonth(action === 'today' ? new Date() : new Date(state.year, state.month + Number(button.dataset.offset), 1));
    if (action === 'calendar-open-picker') showCalendarYearPicker();
    if (action === 'calendar-year-page') showCalendarYearPicker(Number(button.dataset.year));
    if (action === 'calendar-select-year') showCalendarMonthPicker(Number(button.dataset.year));
    if (action === 'calendar-select-month') {
      const year = Number(button.dataset.year), month = Number(button.dataset.month);
      closeDialog();
      if (year !== state.year || month !== state.month) await changeCalendarMonth(new Date(year, month, 1), true);
    }
    if (action === 'edit-event') { const record = events().find(r => r.id === button.dataset.id); if (record && !record.data.automatic) openEditor('event',record); }
    if (action === 'delete-event') {
      const record = events().find(r => r.id === button.dataset.id); if (!record) return;
      if (!confirm('이 약속을 삭제할까요? Google 연동 중이면 공유 캘린더에서도 삭제돼요.')) return;
      state.busy = true;
      try {
        await stopRecordAutosave();
        if (state.mode === 'demo') await repository.remove('demo',state.user,record); else await google.deleteEvent(record.id);
        closeDialog(); await load(true); render(); toast('약속을 삭제했어요.');
      } catch (error) {
        if ($('#record-form')?.dataset.id === record.id) { beginRecordAutosave(record); scheduleRecordSave(); }
        throw error;
      } finally { state.busy = false; }
    }
    if (action === 'notice-list') openNotices();
    if (action === 'notice-read-all') {
      const current = sessionCurrent(), user = state.user, mode = state.mode, ids = notices().filter(r => !noticeRead(r.id)).map(r => r.id);
      if (!ids.length) return;
      state.busy = true;
      openNotices('알림을 읽음 처리하고 있어요.');
      try {
        if (mode === 'live') await repository.markNotificationsRead(user, ids);
        if (!current()) return;
        const reads = [...state.notificationReads, ...ids.filter(id => !noticeRead(id)).map(record_id => ({ user_id: user, record_id }))];
        if (mode === 'demo') localStorage.setItem('geonjukong-demo-notification-reads', JSON.stringify(reads));
        state.notificationReads = reads; render();
      } catch (error) {
        state.busy = false;
        if (current()) openNotices('읽음 처리하지 못했어요. 다시 시도해 주세요.', true);
        throw error;
      } finally { state.busy = false; }
      openNotices('모든 알림을 읽었어요.');
    }
    if (action === 'notice-open' && notices().some(notice => notice.id === row?.id)) {
      const parentId = noticePostId(row);
      const target = parentId ? state.records.find(r => r.id === parentId) : row;
      if (!target) throw new Error('해당 게시물을 찾을 수 없어요.');
      const isEvent = row.kind === 'event' || row.kind === 'event_notice';
      if (isEvent && !/^\d{4}-\d{2}-\d{2}$/.test(row.data.date || '')) throw new Error('일정 날짜를 확인할 수 없어요.');
      if (state.mode === 'live') await repository.markNotificationRead(state.user,row.id);
      state.notificationReads.push({user_id:state.user,record_id:row.id});
      if (state.mode === 'demo') localStorage.setItem('geonjukong-demo-notification-reads',JSON.stringify(state.notificationReads));
      if (isEvent) {
        let date = row.data.date;
        if (state.mode === 'live' && row.data.eventId) {
          try { date = (await google.event(row.data.eventId))?.data.date || date; }
          catch { toast('현재 일정을 확인하지 못해 처음 등록된 날짜로 이동해요.'); }
        }
        closeDialog(); state.day=date; state.year=Number(date.slice(0,4)); state.month=Number(date.slice(5,7))-1;
        await navigate('calendar'); if (state.mode === 'live') { await syncCalendar(); render(); }
      } else {
        render(); state.replyTo=''; openPost(target,0,false);
        if (row.kind === 'comment') document.getElementById?.(`comment-${row.id}`)?.scrollIntoView?.({ block: 'nearest' });
      }
    }
    if (action === 'reply' && row) { state.replyTo = row.id; openPost(state.records.find(r => r.id === row.data.postId),$('#editor').scrollTop); replyFocusCleanup = focusReplyInput($('#editor'), $('#comment-text')); }
    if (action === 'cancel-reply') { state.replyTo=''; openPost(state.records.find(r => r.id === state.activePost),$('#editor').scrollTop); }
    if (action === 'attachment-prev' || action === 'attachment-next') {
      const gallery = button.closest('.attachment-gallery, .memory-gallery'); const track = gallery.querySelector('.attachments, .memory-slides');
      const index = Math.round(track.scrollLeft / track.clientWidth);
      track.scrollTo({left: (index + (action === 'attachment-next' ? 1 : -1)) * track.clientWidth, behavior: 'smooth'});
    }
    if (action === 'open-post' || action === 'open-comments') { if (row) { state.replyTo=''; openPost(row,0,action === 'open-comments'); } }
    if (action === 'delete' || action === 'delete-comment') {
      if (!row || !confirm(row.kind === 'post' ? `${state.view === 'memories' ? '일기와' : '게시글과'} 댓글을 삭제할까요? 사진·영상 원본은 유지돼요.` : '이 기록을 삭제할까요?')) return;
      const scroll = $('#editor').scrollTop || 0; await repository.remove(state.mode,state.user,row); await load(); if(action !== 'delete-comment')closeDialog(); render();
      if (action === 'delete-comment') { const post = state.records.find(r => r.id === button.dataset.post); if (post) openPost(post,scroll); } toast('기록을 삭제했어요.');
    }
    if (action === 'open-file') {
      if (button.dataset.source === 'drive') await google.openFile(button.dataset.id);
      else { const stored = await local.file(button.dataset.id); if (!stored) throw new Error('이 기기에서 원본을 찾을 수 없어요.'); if(native.active){await native.saveFile(stored.blob,stored.blob.name||'original');return;} const link = document.createElement('a'); link.href = URL.createObjectURL(stored.blob); link.download = stored.blob.name || 'original'; link.click(); setTimeout(() => URL.revokeObjectURL(link.href),10000); }
    }
    if (action === 'photo-access') {
      requireLive();
      const postId = state.activePost, user = state.user;
      const post = state.records.find(record => record.id === postId);
      if (!post?.data.files?.some(file => file.source === 'drive' && file.id === button.dataset.id && file.type.startsWith('image/'))) throw new Error('해당 사진을 찾을 수 없어요.');
      const editor = $('#editor'), scroll = editor.scrollTop || 0;
      button.disabled = true;
      editor.close();
      try {
        await google.pickPhoto(button.dataset.id);
        if (state.mode !== 'live' || state.user !== user || state.activePost !== postId) return;
        openPost(state.records.find(record => record.id === postId), scroll);
        toast('사진을 다시 불러오고 있어요.');
      } finally {
        if (state.mode === 'live' && state.user === user && state.activePost === postId && !editor.open) { lockPage(); editor.showModal(); }
        button.disabled = false;
      }
    }
    if (action === 'login') { button.disabled = true; try { await auth.login(); } finally { button.disabled = false; } }
    if (action === 'logout') {
      startupPending = true;
      polling = false;
      const sequence = ++sessionSequence;
      featureJobs.clear(); resetFeatures(); coupleSetupPending = false; pendingProfile = null;
      calendarSyncSequence++; upcomingSyncSequence++;
      clearDriveImages(); for (const url of urls.values()) URL.revokeObjectURL(url); urls.clear();
      let pushCleanupFailed = false;
      if(state.mode==='live'&&'serviceWorker'in navigator){
        try {
          const registration=await navigator.serviceWorker.getRegistration(); const subscription=await registration?.pushManager?.getSubscription();
          if(subscription){
            try { await repository.unsubscribe(subscription.endpoint); } catch { pushCleanupFailed=true; }
            try { if (!await subscription.unsubscribe()) pushCleanupFailed=true; } catch { pushCleanupFailed=true; }
          }
        } catch { pushCleanupFailed=true; }
      }
      if (sequence !== sessionSequence) return;
      const remoteLogout = auth.logout();
      badgeUpdate = badgeUpdate.then(() => native.setBadge(false)).catch(() => {});
      google.disconnect(); clearDriveImages(); state.records=[]; state.events=[]; state.upcomingEvents=[]; state.upcomingError=''; upcomingDate=''; state.calendarError=''; state.noticeError=''; state.members=[]; state.bucketItems=[]; state.profiles=[]; state.couple={}; state.loading={}; state.loadErrors={}; if($('#editor').open)closeDialog(); state.mode='demo'; state.user='demo-me';
      try { await seed(); if (sequence !== sessionSequence) return; await load(); }
      finally { if (sequence === sessionSequence) { startupPending=false; render(); } }
      if (sequence !== sessionSequence) return;
      const current = sessionCurrent(), result = await remoteLogout;
      if (current() && (pushCleanupFailed || result?.remote === false)) toast('이 기기에서는 로그아웃했지만 서버 로그아웃 또는 알림 해제를 완료하지 못했어요. 연결을 확인해 주세요.');
    }
    if (action === 'google-connect') { requireLive(); await auth.login(); }
    if (action === 'sync-birthday') {
      requireLive(); button.disabled = true;
      try {
        const user = state.user, birthday = await google.birthday();
        if (state.mode !== 'live' || state.user !== user) return;
        state.couple = await repository.updateCoupleDate('birthday', birthday);
        render(); toast('내 Google 생일을 가져왔어요.');
      } finally { button.disabled = false; }
    }
    if (action === 'pick-folder') { requireLive(); const folder = await google.pickFolder(); if (folder.id !== window.APP_CONFIG.driveFolderId) throw new Error(`선택한 폴더 ID: ${folder.id}. 공용 폴더가 맞다면 config.js의 driveFolderId를 이 값으로 설정해 주세요.`); await google.checkFolder(); toast('공유 Drive 폴더 접근을 확인했어요.'); }
    if (action === 'calendar-retry') { const current=sessionCurrent(); button.disabled=true; try { await Promise.all([syncCalendar(), syncUpcoming()]); if (!current()) return; render(); if (!state.calendarError && !state.upcomingError) toast('캘린더를 동기화했어요.'); } finally { button.disabled=false; } }
    if (action === 'refresh') { const current=sessionCurrent(); button.disabled=true; try { await load(true); if (!current()) return; render(); toast(state.calendarError || state.upcomingError ? '공유 기록을 불러왔지만 캘린더 동기화에 실패했어요.' : '최신 기록을 불러왔어요.'); } finally { button.disabled=false; } }
    if (action === 'export') { const payload = { app:'GeonJuKong',version:1,exportedAt:new Date().toISOString(),mode:state.mode,records:state.records,bucketItems:state.bucketItems,profiles:state.profiles,calendar:events(),notice:'파일 목록만 포함됩니다. 원본 파일은 별도로 백업해 주세요.' }; if(native.active){await native.saveFile(new Blob([JSON.stringify(payload,null,2)],{type:'application/json'}),`GeonJuKong-${today}.json`);return;} const url=URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)],{type:'application/json'})); const link=document.createElement('a');link.href=url;link.download=`GeonJuKong-기록-${today}.json`;link.click();setTimeout(()=>URL.revokeObjectURL(url),10000); }
    if (action === 'reset') { if (!confirm('이 브라우저의 체험 기록과 원본 파일을 모두 지우고 예시 기록으로 초기화할까요? 실제 공유 데이터에는 영향이 없어요.')) return; await local.clear(); localStorage.removeItem('geonjukong-seeded'); localStorage.removeItem('geonjukong-demo-profiles'); for (const url of urls.values()) URL.revokeObjectURL(url); urls.clear(); await seed(); await load(); render(); toast('체험 데이터를 초기화했어요.'); }
    if (action === 'install') { if(native.active){toast('설치형 GeonJuKong 앱을 사용하고 있어요.');return;} if (installPrompt) { await installPrompt.prompt(); installPrompt = null; } else toast('아이폰: Safari 공유 → 홈 화면에 추가 / 갤럭시: Chrome 메뉴 → 앱 설치'); }
  } catch (error) { report(error); }
});
document.addEventListener('scroll', event => {
  const track = event.target; if (!(track.classList?.contains('attachments') || track.classList?.contains('memory-slides')) || !track.clientWidth) return;
  const gallery = track.closest('.attachment-gallery, .memory-gallery'); const count = track.children.length;
  const index = Math.max(0, Math.min(count - 1, Math.round(track.scrollLeft / track.clientWidth)));
  const position = gallery.querySelector('.attachment-position'); if (!position) return;
  position.textContent = `${index + 1} / ${count}`;
  gallery.querySelector('[data-action="attachment-prev"]').disabled = index === 0;
  gallery.querySelector('[data-action="attachment-next"]').disabled = index === count - 1;
}, true);
$('#editor').addEventListener('cancel', event => { if(state.busy)event.preventDefault(); });
document.addEventListener('change', async event => {
  if (recordAutosave && event.target.form === recordAutosave.form && event.target.name !== 'files' && event.target.id !== 'event-place-input') scheduleRecordSave();
  if (event.target.id === 'home-photo-files' && !state.busy) {
    try { addHomePhotos(event.target.files); }
    catch (error) { report(error); }
    finally { event.target.value = ''; }
    return;
  }
  if (event.target.id === 'demo-person' && state.mode === 'demo') { if (state.busy) { event.target.value = state.user; return; } if ($('#editor').open) closeDialog(); sessionSequence++; featureJobs.clear(); resetFeatures(); clearDriveImages(); for (const url of urls.values()) URL.revokeObjectURL(url); urls.clear(); state.user=event.target.value; localStorage.setItem('geonjukong-demo-person',state.user); await loadFeatures(); render(); }
  if (event.target.id === 'profile-photo') { profiles.change(event); return; }
  if (event.target.name === 'files' && editorDraft && !state.busy) {
    try { editorDraft.addFiles(event.target.files); event.target.value = ''; updateMediaDraft(); }
    catch (error) { report(error); }
  }
});
document.addEventListener('input', event => {
  if (postDraftSession && event.target.form === postDraftSession.form && ['date', 'title', 'text'].includes(event.target.name)) capturePostDraft();
  if (event.target.id !== 'event-place-input' && event.target.form === recordAutosave?.form) scheduleRecordSave();
});
window.addEventListener('pagehide', () => { if (postDraftSession?.dirty) capturePostDraft(); });
window.addEventListener('beforeunload', () => { if (postDraftSession?.dirty) capturePostDraft(); });
document.addEventListener('visibilitychange', () => {
  if (document.hidden && postDraftSession?.dirty) capturePostDraft();
  if (document.hidden && recordAutosave?.queue.dirty) void recordAutosave.queue.flush();
});
async function submitForm(event, autosave = false) {
  const form=event.target; if(!['record-form','comment-form','search-form','couple-form','couple-setup-form','bucket-form','profile-form'].includes(form.id))return;
  event.preventDefault();
  if(state.busy && !autosave)return;
  if (!autosave && recordAutosave?.form === form) { await finishRecordEdit(); return; }
  if(form.id==='search-form'){state.filter=new FormData(form).get('search').trim();render();return;}
  const submit = autosave ? $('#record-save-status') : form.querySelector('[type="submit"]');
  const original = submit?.textContent;
  if (!autosave) { state.busy=true; submit.disabled=true; }
  const errorBox=form.querySelector('.form-error'); if(errorBox)errorBox.textContent='';
  try {
    if (form.id === 'profile-form') { await profiles.submit(form); return; }
    if (form.id === 'bucket-form') { await bucket.submit(form); return; }
    if(form.id==='couple-form' || form.id==='couple-setup-form') {
      if (state.mode === 'live' && state.loading.couple !== 'ready') throw new Error('커플 설정을 불러온 뒤 다시 시도해 주세요.');
      const values=Object.fromEntries(new FormData(form)); const startDate=coupleDateValue(values, 'startDate', '연애 시작일');
      if (form.id==='couple-setup-form') {
        const data = { startDate, birthdays: [] };
        const created = await repository.createCoupleSettings(data);
        if (!created.length) { state.couple = await repository.coupleSettings(); render(); throw new Error('이미 공유 설정이 있어요. 설정 화면에서 확인해 주세요.'); }
        state.couple = data;
        closeDialog();
      } else if(state.mode==='demo') { state.couple={...state.couple,startDate}; localStorage.setItem('geonjukong-demo-couple',JSON.stringify(state.couple)); }
      else {
        const created = await repository.createCoupleSettings({ startDate, birthdays: [] });
        state.couple = created.length ? created[0].data : await repository.updateCoupleDate('startDate', startDate);
      }
      render();toast(form.id === 'couple-setup-form' ? '시작일을 저장했어요. 설정에서 각자 Google 생일을 가져와 주세요.' : '연애 시작일을 저장했어요.');
    }
    if(form.id==='record-form') {
      const draftSession = postDraftSession?.form === form ? postDraftSession : null;
      const mode = state.mode, user = state.user;
      const current = sessionCurrent();
      const checkPostAccount = () => { if ((autosave || form.dataset.kind === 'post') && !current()) throw new Error('계정이 바뀌어 저장을 중단했어요. 이전 계정에서 기기 초안을 이어 써 주세요.'); };
      const checkEditor = () => { checkPostAccount(); if (autosave && recordAutosave?.form !== form) throw new Error('수정 화면이 바뀌어 저장을 중단했어요.'); };
      if (postDraftSession?.form === form) {
        if (postDraftSession.waiting || postDraftSession.scope.user !== state.user || postDraftSession.scope.mode !== state.mode) throw new Error('초안을 이어 쓰거나 삭제한 뒤 저장해 주세요.');
        capturePostDraft(); if (!autosave) form.inert = true;
      }
      const kind = form.dataset.kind;
      const data = Object.fromEntries(new FormData(form));
      delete data.files;
      if (kind === 'event') {
        delete data.time;
        delete data.endDate;
        delete data.endTime;
        delete data.text;
      }
      validateRecord(kind, data);
      let noticeQueueError = '';
      const old = autosave && kind === 'post' ? recordAutosave.row : state.records.find(record => record.id === form.dataset.id && record.kind === kind);
      if (old) {
        const previous = old.data;
        Object.assign(data, { ...previous, ...data });
        if (kind === 'event' && previous.endDate && data.date !== previous.date) {
          data.endDate = shiftDate(previous.endDate, daysBetween(previous.date, data.date));
        }
      }
      if(kind === 'post') {
        updatePostTextEdit(data, old, autosave ? recordAutosave.original : undefined);
        data.files=[];
        const entries=editorDraft ? editorDraft.entries() : [...(old?.data.files||[]).map(metadata=>({metadata})), ...[...form.elements.files.files].map(file=>({file,key:`${file.name}:${file.size}:${file.lastModified}`}))];
        const files=entries.filter(entry=>entry.file).map(entry=>entry.file); files.forEach(safeFileType);
        // 성공한 파일을 폼에 유지해 게시글 저장 재시도에서 중복 업로드하지 않습니다.
        form.uploadedFiles ||= new Map();
        for(let i=0;i<entries.length;i++) {
          checkEditor();
          const entry=entries[i];
          if(entry.metadata) { data.files.push(entry.metadata); continue; }
          const file=entry.file; const key=entry.key; let metadata=form.uploadedFiles.get(key);
          if(!metadata) {
            if(state.mode==='demo'){ const id=crypto.randomUUID();await local.putFile(id,file); metadata={id,name:file.name,type:file.type,size:file.size,source:'local'}; }
            else metadata=await google.upload(file,p=>{submit.textContent=`${i+1}/${entries.length} · ${p}%`;});
            checkPostAccount();
            if (file.pickerUri) { metadata.pickerUri = file.pickerUri; metadata.pickerDevice = file.pickerDevice; }
            form.uploadedFiles.set(key,metadata);
            if (postDraftSession?.form === form) capturePostDraft();
            const thumbnail = await createThumbnail(file);
            checkEditor();
            if(thumbnail) {
              if(state.mode==='demo'){ const id=crypto.randomUUID();await local.putFile(id,thumbnail);metadata.thumbnail={id,name:thumbnail.name,type:thumbnail.type,size:thumbnail.size,source:'local'}; }
              else { try { metadata.thumbnail=await google.upload(thumbnail,()=>{}); } catch { toast('썸네일 업로드에 실패하여 원본 미리보기를 사용해요.'); } }
            }
            if (postDraftSession?.form === form) capturePostDraft();
          }
          data.files.push(metadata);
        }
      }
      let saved;
      checkEditor();
      if(kind==='event' && state.mode==='live') {
        const id = form.dataset.id || undefined;
        const previous = id ? (autosave ? recordAutosave.row : state.events.find(row => row.id === id))?.data : undefined;
        if (id && !previous) throw new Error('수정할 약속을 다시 불러와 주세요.');
        const event = await google.saveEvent(data, id, previous);
        if (autosave) saved = googleEvent(event);
        if (!form.dataset.id) {
          try {
            if (!event?.id) throw new Error('Missing event ID');
            queueCalendarNotice(state.user,event,data);
          } catch { noticeQueueError='일정은 저장됐지만 알림을 준비하지 못했어요. 저장 공간을 확인해 주세요.'; }
        }
      }
      else saved = await repository.save(mode,user,kind,data,form.dataset.id || undefined,form.dataset.version || undefined);
      if (autosave) {
        if (!current() || recordAutosave?.form !== form) throw new Error('수정 화면이 바뀌어 자동 저장을 중단했어요.');
        if (!saved) throw new Error('저장 결과를 확인하지 못했어요. 다시 시도해 주세요.');
        form.dataset.version = saved.updated_at || saved.created_at || '';
        recordAutosave.row = saved;
        if (kind === 'event' && mode === 'live') {
          state.events = state.events.filter(row => row.id !== saved.id).concat(saved);
          state.upcomingEvents = state.upcomingEvents.filter(row => row.id !== saved.id).concat(saved);
          nextCalendarRefresh = 0;
        } else state.records = state.records.filter(row => row.id !== saved.id).concat(saved);
        if (draftSession) { draftSession.autosaved = true; capturePostDraft(); }
        pendingRender = true; render();
        return;
      }
      if (saved && kind === 'post' && draftSession) {
        if (postDraftSession === draftSession) postDraftSession = null;
        try { await draftSession.store.discard(true); }
        catch (error) { noticeQueueError = error.message; }
      }
      if (kind === 'post' && !current()) return;
      if (saved) state.records = state.records.filter(r => r.id !== saved.id).concat(saved);
      if (kind !== 'comment') closeDialog();
      let refreshFailed = false;
      try { await load(kind==='event'); } catch { refreshFailed = true; state.error='기록은 저장됐지만 최신 기록을 불러오지 못했어요. 다시 동기화해 주세요.'; }
      if (kind === 'post' && !current()) return;
      if (!refreshFailed && kind === 'event' && state.mode === 'live' && (state.calendarError || state.upcomingError)) {
        refreshFailed = true; state.error='일정은 저장됐지만 캘린더를 갱신하지 못했어요. 다시 동기화해 주세요.';
      }
      if (noticeQueueError) state.noticeError=noticeQueueError;
      render();
      if (kind === 'comment') openPost(state.records.find(r=>r.id===data.postId),state.postScroll);
      toast(refreshFailed ? '기록은 저장됐어요. 최신 기록은 다시 동기화해 주세요.' : '우리의 기록을 저장했어요.');
    }
    if(form.id==='comment-form') {
      const scroll=$('#editor').scrollTop||0; const saved=await repository.save(state.mode,state.user,'comment',{text:form.elements.text.value.trim(),postId:form.dataset.post,...(form.dataset.reply ? {replyTo:form.dataset.reply} : {})});
      form.elements.text.value=''; state.replyTo=''; state.records = state.records.filter(r => r.id !== saved.id).concat(saved);
      try { await load(); } catch { state.error='댓글은 저장됐지만 최신 기록을 불러오지 못했어요. 다시 동기화해 주세요.'; }
      render();openPost(state.records.find(r=>r.id===form.dataset.post),scroll);toast('댓글을 남겼어요.');
    }
  } catch(error) { if (autosave) throw error; if(errorBox)errorBox.textContent=error.message;else report(error); }
  finally { if (!autosave) { state.busy=false; form.inert=false; if(submit.isConnected){submit.disabled=false;submit.textContent=original;} } }
}
document.addEventListener('submit', event => submitForm(event));
document.addEventListener('keydown', event => { if (['Enter',' '].includes(event.key) && event.target.matches('[data-action="profile-open"]')) { event.preventDefault(); event.target.click(); } });
async function seed(){
  if(localStorage.getItem('geonjukong-seeded'))return;
  const shifted=offset=>{const d=new Date();d.setDate(d.getDate()+offset);return dateKey(d);};
  const sample=[
    ['event','demo-me',{title:'같이 저녁 먹기',date:today,time:'19:00',text:'오늘은 서로 좋아하는 메뉴로.'}],
    ['event','demo-partner',{title:'느긋한 산책',date:shifted(2),time:'16:00',text:'커피 한 잔, 그리고 우리 둘.'}],
    ['post','demo-me',{title:'별일 없이도 좋은 하루',date:shifted(-1),text:'걷다가 나눈 시시한 이야기까지, 오래 기억하고 싶어서.',art:'walk',files:[]}],
    ['post','demo-partner',{title:'우리의 첫 번째 페이지',date:shifted(-3),text:'여기에 우리만의 순간들을 하나씩 모아 보자.',files:[]}]
  ];
  for(let i=0;i<sample.length;i++){const[kind,author_id,data]=sample[i];await local.put({id:crypto.randomUUID(),kind,author_id,data,created_at:new Date(Date.now()-(sample.length-i)*60000).toISOString()});}
  localStorage.setItem('geonjukong-seeded','1');
}
async function start(callbackUrl){
  startupPending = true;
  const sequence = ++sessionSequence;
  const current = () => sequence === sessionSequence;
  let ready = false;
  featureJobs.clear(); resetFeatures(); coupleSetupPending = false;
  polling = false; pendingRender = false; pendingCommentPost = ''; nextCalendarRefresh = Date.now() + 60000; upcomingDate = '';
  clearDriveImages(); for (const url of urls.values()) URL.revokeObjectURL(url); urls.clear();
  if ($('#editor').open) closeDialog();
  if ($('#app').innerHTML) $('#app').innerHTML = '<div class="boot" role="status">계정 확인 중…</div>';
  try {
    await auth.callback(callbackUrl);
    if (!current()) return;
    if(configured&&auth.user){
      const user = auth.user;
      const members=await repository.members();if(members.length!==2)throw new Error('허용된 두 계정의 서버 설정을 확인해 주세요.');
      if (!current() || auth.user?.id !== user.id) return;
      state.mode='live';state.user=auth.user.id;state.members=members;
      google.setTokenProvider(force => auth.googleToken(force));
      const providerToken = auth.takeProviderToken();
      if (providerToken) {
        try { await google.acceptNativeToken(providerToken, auth.user.email); }
        catch (error) { console.error(error.message); }
      }
    }else{await seed();state.user=localStorage.getItem('geonjukong-demo-person')==='demo-partner'?'demo-partner':'demo-me';}
    if (!current()) return;
    state.records=[]; state.events=[]; state.upcomingEvents=[]; state.notificationReads=[]; state.couple={}; state.profiles=[]; state.bucketItems=[];
    state.error=''; state.noticeError=''; state.calendarError=''; state.upcomingError=''; homePhotoIndex=null;
    state.loading={records:'loading',couple:'loading'}; state.loadErrors={}; coupleSetupPending=state.mode==='live';
    state.view=views[location.hash.slice(1)]?location.hash.slice(1):'home';
    const loading = load(state.mode === 'live');
    ready = true; render(); loading.catch(error => { if (current()) { console.error(error.message); refreshScreen(); } });
    google.prepare().catch(report);
    if(!native.active&&'serviceWorker'in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>toast('오프라인 설치 기능을 준비하지 못했어요. HTTPS 주소에서 다시 확인해 주세요.'));
  }catch(error){
    if (!current()) return;
    state.mode='demo';state.user='demo-me';state.members=[];state.records=[];state.events=[];
    syncNotificationBadge();
    $('#app').innerHTML=`<div class="access-error">${icon('heart')}<h1>우리 둘의 공간이에요</h1><p>${e(error.message)}</p><button class="primary" data-action="logout">로그아웃하고 다시 시작</button><button class="secondary" data-action="reload">다시 시도</button></div>`;
  } finally { if (current()) { startupPending = false; if (ready) refreshScreen(); } }
}
let polling=false, pendingRender=false, pendingCommentPost='', nextCalendarRefresh=Date.now()+60000;
setInterval(async()=>{
  if (startupPending) return;
  if (!document.hidden && dateKey() !== today && !$('#editor').open && !document.activeElement.matches('input,textarea,select')) render();
  if(state.mode!=='live'||document.hidden||state.busy||recordAutosave?.queue.saving||polling||state.loading.records==='loading')return;polling=true;
  const user=state.user, sessionUser=auth.user;
  const saveSequence = recordSaveSequence;
  const validSession=sessionCurrent();
  const current=()=>validSession() && state.mode==='live' && state.user===user && auth.user===sessionUser && !state.busy && !recordAutosave?.queue.saving && saveSequence === recordSaveSequence;
  try{
    const before=JSON.stringify([state.records,state.notificationReads,state.couple,state.bucketItems,state.profiles,state.loading,state.events,state.upcomingEvents,state.upcomingError,state.calendarError,state.error,state.noticeError]);
    const postId=state.activePost;
    const oldComments=JSON.stringify(records('comment').filter(c=>c.data.postId===postId));
    await updatePendingNotices(user);
    if(!current())return;
    if (state.loading.couple !== 'loading') void loadArea('couple', () => repository.coupleSettings(), couple => { if (current()) state.couple = couple; });
    void loadFeatures();
    let [rows, noticeReads]=await Promise.all([repository.list(),repository.notificationReads()]);
    if(!current())return;
    state.records=rows;state.notificationReads=noticeReads.map(r=>({...r,user_id:user}));
    state.loading.records='ready'; state.loading.notifications='ready'; delete state.loadErrors.records; delete state.loadErrors.notifications;
    syncNotificationBadge();
    state.error='';
    if(before!==JSON.stringify([state.records,state.notificationReads,state.couple,state.bucketItems,state.profiles,state.loading,state.events,state.upcomingEvents,state.upcomingError,state.calendarError,state.error,state.noticeError])) pendingRender=true;
    if (state.activePost===postId && oldComments!==JSON.stringify(records('comment').filter(c=>c.data.postId===postId))) pendingCommentPost=postId;
    if (state.mode === 'live' && (Date.now() >= nextCalendarRefresh || upcomingDate !== dateKey())) { nextCalendarRefresh=Date.now()+60000; await Promise.all([state.loading.calendar === 'loading' ? undefined : syncCalendar(current), state.loading.upcoming === 'loading' ? undefined : syncUpcoming(current)]); }
    if(!current()){if(validSession())nextCalendarRefresh=0;return;}
    if(before!==JSON.stringify([state.records,state.notificationReads,state.couple,state.bucketItems,state.profiles,state.loading,state.events,state.upcomingEvents,state.upcomingError,state.calendarError,state.error,state.noticeError])) pendingRender=true;
    const editor=$('#editor');
    if (editor.open && state.activePost && state.activePost===postId && $('#comment-form')) {
      if (oldComments!==JSON.stringify(records('comment').filter(c=>c.data.postId===postId))) pendingCommentPost=postId;
      const comments=editor.querySelector('.comments');
      const row=state.records.find(r=>r.id===postId);
      // Defer replacing an inline reply form so even an unfocused draft survives polling.
      if (pendingCommentPost===postId && row && comments && !state.replyTo && !comments.contains(document.activeElement)) {
        const scroll=editor.scrollTop;
        comments.innerHTML=commentList(row);
        const count=comments.previousElementSibling?.querySelector('span');
        if(count) count.textContent=String(records('comment').filter(c=>c.data.postId===postId).length);
        editor.scrollTop=scroll; pendingCommentPost='';
      }
      if (!row) {
        const error=$('#comment-form').querySelector('.form-error');
        if(error) error.textContent='상대방이 이 게시물을 삭제했어요. 작성 중인 내용은 복사할 수 있어요.';
      }
    } else pendingCommentPost='';
    if(pendingRender&&!editor.open&&!state.busy){
      const focused=document.activeElement;
      if(!focused.matches('input,textarea,select')){render();pendingRender=false;}
    }
  }
  catch(error){if(current()){state.error='공유 기록을 갱신하지 못했어요. 네트워크와 로그인을 확인해 주세요.';pendingRender=true;if(!$('#editor').open&&!document.activeElement.matches('input,textarea,select')){render();pendingRender=false;}}}finally{if(validSession())polling=false;}
},5000);
async function handleBack() {
  if(startupPending)return;
  if(state.busy) { toast('저장이 끝날 때까지 기다려 주세요.'); return; }
  if($('#editor').open) { if (!await finishRecordEdit()) return; if($('#record-form')?.dataset.kind === 'comment' && state.activePost) openPost(state.records.find(r=>r.id===state.activePost),state.postScroll); else closeDialog(); return; }
  if(viewHistory.length) { await navigate(viewHistory.pop(),true); return; }
  if(state.view !== 'home') { await navigate('home',true); return; }
  if(confirm('앱을 종료할까요?')) { if(native.active) await native.exit(); else { toast('브라우저 메뉴에서 창을 닫을 수 있어요.'); } }
}
window.addEventListener('popstate',()=>{
  if (!native.active && history.pushState) history.pushState({view:state.view},'',`#${state.view}`);
  handleBack().catch(report);
});
window.addEventListener('hashchange',()=>{const view=location.hash.slice(1);if(views[view] && view !== state.view)navigate(view,true).catch(report);});
let processingLink = false;
async function boot(){
  installDialogDismissal($('#editor'), () => handleBack().catch(report));
  await native.onBack(handleBack);
  const launchUrl = await native.listen(async url => {
    if(!isAuthCallback(url)||processingLink)return;
    processingLink=true;try{await start(url);}finally{processingLink=false;}
  });
  await start(isAuthCallback(launchUrl)?launchUrl:undefined);
  if (!native.active && history.pushState) history.pushState({view:state.view},'',`#${state.view}`);
}
boot().catch(report);
