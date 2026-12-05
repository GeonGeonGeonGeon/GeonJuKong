begin;

create table if not exists public.pending_post_edits (
  post_id uuid not null references public.records(id) on delete cascade,
  editor_id uuid not null references auth.users(id) on delete cascade,
  original_fields jsonb not null,
  saved_fields jsonb not null,
  primary key (post_id, editor_id)
);
alter table public.pending_post_edits enable row level security;
revoke all on public.pending_post_edits from public, anon, authenticated;

create or replace function public.track_post_edit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  editor_slot smallint;
  previous_values jsonb;
  next_values jsonb;
begin
  if TG_OP = 'INSERT' then
    new.post_text_editor = null;
    new.post_media_editor = null;
    return new;
  end if;

  new.post_text_editor = old.post_text_editor;
  new.post_media_editor = old.post_media_editor;
  new.updated_at = greatest(clock_timestamp(), old.updated_at + interval '1 microsecond');

  if not public.is_member() then return new; end if;
  select jsonb_object_agg(field, original), jsonb_object_agg(field, saved)
    into previous_values, next_values
  from (values
    ('title', old.data->'title', new.data->'title'),
    ('text', to_jsonb(coalesce(old.data->>'text', '')), to_jsonb(coalesce(new.data->>'text', ''))),
    ('date', old.data->'date', new.data->'date'),
    ('files', case when jsonb_typeof(old.data->'files') = 'array' then old.data->'files' else '[]'::jsonb end,
              case when jsonb_typeof(new.data->'files') = 'array' then new.data->'files' else '[]'::jsonb end)
  ) as changes(field, original, saved)
  where original is distinct from saved;
  if next_values is null then return new; end if;

  select slot into editor_slot from public.members where email = lower(auth.jwt()->>'email');
  if next_values ?| array['title', 'text', 'date'] then new.post_text_editor = editor_slot; end if;
  if next_values ? 'files' then new.post_media_editor = editor_slot; end if;

  -- Keep the first and latest value of only the fields this editor changed.
  insert into public.pending_post_edits as pending (post_id, editor_id, original_fields, saved_fields)
  values (old.id, auth.uid(), previous_values, next_values)
  on conflict (post_id, editor_id) do update set
    original_fields = excluded.original_fields || pending.original_fields,
    saved_fields = pending.saved_fields || excluded.saved_fields;
  return new;
end;
$$;
revoke all on function public.track_post_edit() from public;

create or replace function public.finish_post_edit(post_id uuid, expected_version timestamptz) returns void
language plpgsql security definer set search_path = '' as $$
declare
  editor uuid := auth.uid();
  editor_slot smallint;
  saved_version timestamptz;
  pending public.pending_post_edits%rowtype;
  text_changed boolean;
  media_changed boolean;
  media_added boolean;
begin
  if not public.is_member() then raise exception '게시글을 수정할 권한이 없어요.' using errcode = '42501'; end if;

  -- Lock in the same order as autosave. Deleting the pending edit and inserting its notice are atomic.
  select updated_at into saved_version from public.records
    where id = finish_post_edit.post_id and kind = 'post' for update;
  if not found then raise exception '게시글이 삭제되었어요.'; end if;
  delete from public.pending_post_edits
    where pending_post_edits.post_id = finish_post_edit.post_id and editor_id = editor
    returning * into pending;
  if not found then return; end if;
  if saved_version is distinct from expected_version then
    raise exception '다른 곳에서 게시글이 수정되었어요. 게시글을 다시 열어 확인해 주세요.';
  end if;

  text_changed = (pending.original_fields - 'files') <> (pending.saved_fields - 'files');
  media_changed = pending.original_fields->'files' is distinct from pending.saved_fields->'files';
  if not (text_changed or media_changed) then return; end if;
  media_added = media_changed and exists (
    select 1 from jsonb_array_elements(pending.saved_fields->'files') as current_file
    where not exists (
      select 1 from jsonb_array_elements(pending.original_fields->'files') as previous_file
      where previous_file->>'id' = current_file->>'id'
    )
  );

  select slot into editor_slot from public.members where email = lower(auth.jwt()->>'email');
  insert into public.records (kind, author_id, parent_id, data, created_at)
  values ('post_edit_notice', editor, finish_post_edit.post_id, jsonb_build_object(
    'text', 'Post updated', 'textChanged', text_changed, 'mediaChanged', media_changed,
    'mediaAdded', media_added, 'editorSlot', editor_slot
  ), clock_timestamp());
end;
$$;
revoke all on function public.finish_post_edit(uuid, timestamptz) from public, anon;
grant execute on function public.finish_post_edit(uuid, timestamptz) to authenticated;

commit;
