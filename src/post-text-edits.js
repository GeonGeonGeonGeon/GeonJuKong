import { escapeHtml } from './core.js';

const segmenter = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter() : null;
const characters = text => segmenter ? Array.from(segmenter.segment(text), part => part.segment) : Array.from(text);
const bodyText = data => String(data.text || '');

function matchLengths(before, after, first, last, start, end, direction) {
  const lengths = new Uint32Array(end - start + 1);
  const afterStart = direction === 1 ? start : end - 1;
  for (let i = direction === 1 ? first : last - 1; i >= first && i < last; i += direction) {
    let diagonal = 0;
    for (let j = 1; j < lengths.length; j++) {
      const above = lengths[j];
      lengths[j] = before[i] === after[afterStart + (j - 1) * direction]
        ? diagonal + 1
        : Math.max(above, lengths[j - 1]);
      diagonal = above;
    }
  }
  return lengths;
}

function textOffsets(characters) {
  const offsets = [0];
  for (const character of characters) offsets.push(offsets.at(-1) + character.length);
  return offsets;
}

function remapEdits(previous, current, previousEdits) {
  if (!current) return [];
  if (previous === current) return previousEdits;
  const before = characters(previous), after = characters(current);
  const beforeOffsets = textOffsets(before), afterOffsets = textOffsets(after);
  const beforeSlots = new Uint8Array(previous.length);
  for (const [start, end, slot] of previousEdits) beforeSlots.fill(slot, start, end);
  const currentEditor = 3;
  const afterSlots = new Uint8Array(current.length).fill(currentEditor);
  function keep(first, start, length) {
    if (length) afterSlots.set(beforeSlots.subarray(beforeOffsets[first], beforeOffsets[first + length]), afterOffsets[start]);
  }
  // Split the longest common subsequence without storing a full table for long posts.
  function compare(first, last, start, end) {
    const prefixFirst = first, prefixStart = start;
    while (first < last && start < end && before[first] === after[start]) { first++; start++; }
    keep(prefixFirst, prefixStart, first - prefixFirst);
    const suffixLast = last;
    while (first < last && start < end && before[last - 1] === after[end - 1]) { last--; end--; }
    keep(last, end, suffixLast - last);
    if (first === last || start === end) return;
    if (last - first === 1) {
      const match = after.indexOf(before[first], start);
      if (match >= start && match < end) keep(first, match, 1);
      return;
    }
    const middle = first + Math.floor((last - first) / 2);
    const forward = matchLengths(before, after, first, middle, start, end, 1);
    const backward = matchLengths(before, after, middle, last, start, end, -1);
    let split = start, best = 0;
    for (let i = 0; i < forward.length; i++) {
      const matches = forward[i] + backward[forward.length - 1 - i];
      if (matches > best) { split = start + i; best = matches; }
    }
    if (!best) return;
    compare(first, middle, start, split);
    compare(middle, last, split, end);
  }
  compare(0, before.length, 0, after.length);
  const edits = [];
  for (let start = 0; start < afterSlots.length;) {
    const slot = afterSlots[start];
    let end = start + 1;
    while (afterSlots[end] === slot) end++;
    // Omit the slot for new text so the saved post supplies its authenticated editor.
    if (slot === currentEditor) edits.push([start, end]);
    else if (slot) edits.push([start, end, slot]);
    start = end;
  }
  return edits;
}

// Older app versions can carry the metadata forward when replacing the post data.
function textVersion({ title, text, date }) {
  let hash = 2166136261;
  const fields = JSON.stringify([title, text || '', date]);
  for (let i = 0; i < fields.length; i++) hash = Math.imul(hash ^ fields.charCodeAt(i), 16777619);
  return hash >>> 0;
}

function storedEdits(row) {
  const edit = row.data.textEdit;
  const ranges = edit?.segments ?? edit?.ranges;
  if (!Array.isArray(ranges) || edit.version !== textVersion(row.data)) return [];
  const length = bodyText(row.data).length;
  const edits = [];
  let position = 0;
  for (const range of ranges) {
    if (!Array.isArray(range)) return [];
    const [start, end, slot = edit.slot ?? row.post_text_editor] = range;
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < position || end <= start || end > length) return [];
    if (slot === 1 || slot === 2) edits.push([start, end, slot]);
    position = end;
  }
  return edits;
}

export function updatePostTextEdit(data, previous, original = previous) {
  delete data.textEdit;
  if (!previous) return;
  const text = bodyText(data);
  const segments = text === bodyText(previous.data)
    ? storedEdits(previous)
    : remapEdits(bodyText(original.data), text, storedEdits(original));
  if (segments.length) data.textEdit = { version: textVersion(data), segments };
}

export function renderPostText(row) {
  const text = bodyText(row.data);
  let html = '', position = 0;
  for (const [start, end, slot] of storedEdits(row)) {
    html += `${escapeHtml(text.slice(position, start))}<span class="post-edit-text post-edit-slot-${slot}">${escapeHtml(text.slice(start, end))}</span>`;
    position = end;
  }
  return html + escapeHtml(text.slice(position));
}
