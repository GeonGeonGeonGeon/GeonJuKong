begin;

alter table public.records
  add column if not exists post_text_editor smallint check (post_text_editor in (1, 2)),
  add column if not exists post_media_editor smallint check (post_media_editor in (1, 2));

alter table public.records drop constraint records_kind_check;
alter table public.records add constraint records_kind_check
  check (kind in ('diary', 'post', 'comment', 'message', 'event_notice', 'post_edit_notice'));

alter table public.records drop constraint records_check;
alter table public.records add constraint records_check
  check ((kind in ('comment', 'post_edit_notice')) = (parent_id is not null));

drop policy if exists "Pair updates board" on public.records;
drop policy if exists "Pair updates posts" on public.records;
create policy "Pair updates posts" on public.records for update to authenticated
  using (public.is_member() and kind = 'post')
  with check (public.is_member() and kind = 'post');

alter policy "Members create own records" on public.records
  with check (public.is_member() and author_id = auth.uid() and kind <> 'post_edit_notice');
alter policy "Authors update own records" on public.records
  using (public.is_member() and author_id = auth.uid() and kind <> 'post_edit_notice')
  with check (public.is_member() and author_id = auth.uid() and kind <> 'post_edit_notice');
alter policy "Authors delete own records" on public.records
  using (public.is_member() and author_id = auth.uid() and kind <> 'post_edit_notice');

alter policy "Own notification reads" on public.notification_reads
  with check (public.is_member() and user_id = auth.uid() and exists (
    select 1 from public.records where id = record_id and kind in ('post', 'diary', 'comment', 'event_notice', 'post_edit_notice')
  ));

-- Record the edit and its notification in the same transaction.
create or replace function public.track_post_edit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  editor_slot smallint;
  text_changed boolean;
  media_changed boolean;
  media_added boolean;
  previous_files jsonb;
  current_files jsonb;
begin
  if TG_OP = 'INSERT' then
    new.post_text_editor = null;
    new.post_media_editor = null;
    return new;
  end if;

  new.post_text_editor = old.post_text_editor;
  new.post_media_editor = old.post_media_editor;
  new.updated_at = greatest(clock_timestamp(), old.updated_at + interval '1 microsecond');

  text_changed = new.data->>'title' is distinct from old.data->>'title'
    or coalesce(new.data->>'text', '') <> coalesce(old.data->>'text', '')
    or new.data->>'date' is distinct from old.data->>'date';
  previous_files = case when jsonb_typeof(old.data->'files') = 'array' then old.data->'files' else '[]'::jsonb end;
  current_files = case when jsonb_typeof(new.data->'files') = 'array' then new.data->'files' else '[]'::jsonb end;
  media_changed = current_files <> previous_files;
  if not (text_changed or media_changed) then return new; end if;

  if public.is_member() then
    select slot into editor_slot from public.members where email = lower(auth.jwt()->>'email');
  end if;
  if text_changed then new.post_text_editor = editor_slot; end if;
  if media_changed then new.post_media_editor = editor_slot; end if;
  if editor_slot is null then return new; end if;

  media_added = media_changed and exists (
    select 1 from jsonb_array_elements(current_files) as current_file
    where not exists (
      select 1 from jsonb_array_elements(previous_files) as previous_file
      where previous_file->>'id' = current_file->>'id'
    )
  );
  insert into public.records (kind, author_id, parent_id, data, created_at)
  values ('post_edit_notice', auth.uid(), old.id, jsonb_build_object(
    'text', 'Post updated', 'textChanged', text_changed, 'mediaChanged', media_changed,
    'mediaAdded', media_added, 'editorSlot', editor_slot
  ), new.updated_at);
  return new;
end;
$$;
revoke all on function public.track_post_edit() from public;

-- Runs after validate_record, which checks identity and sets the default edit time.
drop trigger if exists write_post_edit on public.records;
create trigger write_post_edit before insert or update on public.records
  for each row when (new.kind = 'post') execute function public.track_post_edit();

commit;
