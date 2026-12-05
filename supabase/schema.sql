-- Supabase SQL Editor에서 실행합니다. 맨 아래 두 이메일을 먼저 바꾸세요.
begin;
create table public.members (
  slot smallint primary key check (slot in (1, 2)),
  email text unique not null check (email = lower(email)),
  display_name text not null check (length(display_name) between 1 and 30)
);
alter table public.members enable row level security;

-- 사용자 메타데이터 대신 서명된 토큰의 이메일과 Google 제공자를 확인합니다.
create function public.is_member() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.members
    where email = lower(auth.jwt()->>'email')
      and auth.jwt()->'app_metadata'->>'provider' = 'google'
      and auth.uid() is not null
  );
$$;
revoke all on function public.is_member() from public;
grant execute on function public.is_member() to authenticated;
create policy "Members see the pair" on public.members for select to authenticated using (public.is_member());
revoke all on public.members from anon, authenticated;
grant select on public.members to authenticated;

create table public.records (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('diary','post','comment','message','event_notice')),
  author_id uuid not null references auth.users(id),
  parent_id uuid references public.records(id) on delete cascade,
  data jsonb not null,
  created_at timestamptz not null default now(),
  check (jsonb_typeof(data) = 'object'),
  check (octet_length(data::text) <= 200000),
  check ((kind = 'comment' and parent_id is not null) or (kind <> 'comment' and parent_id is null)),
  check (case when kind = 'post' then length(trim(data->>'title')) between 1 and 120 and data ? 'title'
    else length(trim(data->>'text')) between 1 and 10000 and data ? 'text' end),
  check (case when kind in ('diary','post') then data ? 'date' and data->>'date' ~ '^\d{4}-\d{2}-\d{2}$' else true end)
);
create index records_created on public.records(created_at, id);
create index records_parent on public.records(parent_id);
create function public.check_record_update() returns trigger
language plpgsql set search_path = '' as $$
begin
  if TG_OP = 'UPDATE' and (new.id <> old.id or new.author_id <> old.author_id or new.kind <> old.kind or new.created_at <> old.created_at or new.parent_id is distinct from old.parent_id) then
    raise exception 'Record identity cannot be changed';
  end if;
  if new.kind = 'comment' and not exists (select 1 from public.records where id = new.parent_id and kind = 'post') then
    raise exception 'Comments require an accessible post';
  end if;
  if new.kind = 'comment' and new.data->>'postId' is distinct from new.parent_id::text then
    raise exception 'Comment parent mismatch';
  end if;
  return new;
end;
$$;
create trigger validate_record before insert or update on public.records for each row execute function public.check_record_update();
alter table public.records enable row level security;
create policy "Pair reads shared records" on public.records for select to authenticated using (public.is_member());
create policy "Members create own records" on public.records for insert to authenticated with check (public.is_member() and author_id = auth.uid());
create policy "Authors update own records" on public.records for update to authenticated using (public.is_member() and author_id = auth.uid()) with check (public.is_member() and author_id = auth.uid());
create policy "Authors delete own records" on public.records for delete to authenticated using (public.is_member() and author_id = auth.uid());
revoke all on public.records from anon, authenticated;
grant select, insert, update, delete on public.records to authenticated;

create table public.message_reads (
  user_id uuid primary key references auth.users(id) on delete cascade,
  last_read_at timestamptz not null default now()
);
alter table public.message_reads enable row level security;
create policy "Pair reads receipts" on public.message_reads for select to authenticated using (public.is_member());
create policy "Own receipt insert" on public.message_reads for insert to authenticated with check (public.is_member() and user_id = auth.uid());
create policy "Own receipt update" on public.message_reads for update to authenticated using (public.is_member() and user_id = auth.uid()) with check (public.is_member() and user_id = auth.uid());
revoke all on public.message_reads from anon, authenticated;
grant select, insert, update on public.message_reads to authenticated;

create table public.push_subscriptions (
  endpoint text primary key check (length(endpoint) < 2000),
  user_id uuid not null references auth.users(id) on delete cascade,
  subscription jsonb not null check (jsonb_typeof(subscription) = 'object' and subscription ? 'endpoint' and subscription->>'endpoint' = endpoint),
  created_at timestamptz not null default now()
);
alter table public.push_subscriptions enable row level security;
create policy "Own subscriptions" on public.push_subscriptions for all to authenticated using (public.is_member() and user_id = auth.uid()) with check (public.is_member() and user_id = auth.uid());
revoke all on public.push_subscriptions from anon, authenticated;
grant select, insert, update, delete on public.push_subscriptions to authenticated;

-- 서비스 역할만 접근할 수 있는 푸시 중복 방지 기록입니다.
create table public.push_deliveries (
  record_id uuid primary key references public.records(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.push_deliveries enable row level security;
revoke all on public.push_deliveries from anon, authenticated;

-- 본인의 실제 Google 이메일 두 개로 반드시 바꾸세요. 세 번째 계정은 slot 제약으로 추가할 수 없습니다.
insert into public.members(slot,email,display_name) values
  (1,'zpsqptmxjs1@gmail.com','건'),
  (2,'tjswnrofl@gmail.com','선주');
commit;

-- Additive migration: existing records, files and authors are preserved.
begin;
alter table public.records add column if not exists updated_at timestamptz;
update public.records set updated_at = created_at where updated_at is null;
alter table public.records alter column updated_at set default now();
alter table public.records alter column updated_at set not null;

create or replace function public.check_record_update() returns trigger
language plpgsql set search_path = '' as $$
begin
  if TG_OP = 'UPDATE' and (new.id <> old.id or new.author_id <> old.author_id or new.kind <> old.kind or new.created_at <> old.created_at or new.parent_id is distinct from old.parent_id) then
    raise exception 'Record identity cannot be changed';
  end if;
  if TG_OP = 'UPDATE' and new.data->>'space' is distinct from old.data->>'space' then
    raise exception 'Record space cannot be changed';
  end if;
  if new.kind = 'comment' and not exists (select 1 from public.records where id = new.parent_id and kind in ('post', 'diary')) then
    raise exception 'Comments require an accessible post or diary';
  end if;
  if new.kind = 'comment' and new.data->>'postId' is distinct from new.parent_id::text then
    raise exception 'Comment parent mismatch';
  end if;
  if new.kind = 'comment' and TG_OP = 'UPDATE' and new.data->>'replyTo' is distinct from old.data->>'replyTo' then
    raise exception 'Reply target cannot be changed';
  end if;
  if new.kind = 'comment' and TG_OP = 'INSERT' and new.data->>'replyTo' is not null and not exists (
    select 1 from public.records r where r.id::text = new.data->>'replyTo'
      and r.kind = 'comment' and r.parent_id = new.parent_id and r.data->>'replyTo' is null
  ) then
    raise exception 'Replies require a root comment on the same post';
  end if;
  new.updated_at = now();
  return new;
end;
$$;
drop policy if exists "Pair updates board" on public.records;
create policy "Pair updates board" on public.records for update to authenticated
  using (public.is_member() and kind = 'post' and data->>'space' = 'board')
  with check (public.is_member() and kind = 'post' and data->>'space' = 'board');

-- Notifications are derived from shared posts; only each recipient's read markers
-- need storage. This also includes posts created before this migration.
create table if not exists public.notification_reads (
  user_id uuid not null references auth.users(id) on delete cascade,
  record_id uuid not null references public.records(id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (user_id, record_id)
);
alter table public.notification_reads enable row level security;
drop policy if exists "Own notification reads" on public.notification_reads;
create policy "Own notification reads" on public.notification_reads for all to authenticated
  using (public.is_member() and user_id = auth.uid())
  with check (public.is_member() and user_id = auth.uid() and exists (
    select 1 from public.records where id = record_id and kind in ('post', 'diary', 'comment', 'event_notice')
  ));
revoke all on public.notification_reads from anon, authenticated;
grant select, insert, update on public.notification_reads to authenticated;

create table if not exists public.couple_settings (
  id smallint primary key default 1 check (id = 1),
  data jsonb not null default '{}'::jsonb check (jsonb_typeof(data) = 'object' and octet_length(data::text) <= 10000),
  updated_at timestamptz not null default now()
);
alter table public.couple_settings enable row level security;
drop policy if exists "Pair manages settings" on public.couple_settings;
create policy "Pair manages settings" on public.couple_settings for all to authenticated
  using (public.is_member()) with check (public.is_member());
revoke all on public.couple_settings from anon, authenticated;
grant select, insert, update on public.couple_settings to authenticated;
commit;

begin;

create table if not exists public.bucket_items (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references auth.users(id),
  title text not null check (length(trim(title)) between 1 and 120),
  notes text not null default '' check (length(notes) <= 2000),
  completed_on date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function public.check_bucket_item_update() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.id <> old.id or new.author_id <> old.author_id or new.created_at <> old.created_at then
    raise exception 'Bucket item identity cannot be changed';
  end if;
  new.updated_at = now();
  return new;
end;
$$;
revoke all on function public.check_bucket_item_update() from public;
drop trigger if exists validate_bucket_item on public.bucket_items;
create trigger validate_bucket_item before update on public.bucket_items
  for each row execute function public.check_bucket_item_update();

alter table public.bucket_items enable row level security;
drop policy if exists "Pair reads bucket list" on public.bucket_items;
create policy "Pair reads bucket list" on public.bucket_items for select to authenticated using (public.is_member());
drop policy if exists "Members add bucket goals" on public.bucket_items;
create policy "Members add bucket goals" on public.bucket_items for insert to authenticated with check (public.is_member() and author_id = auth.uid());
drop policy if exists "Pair updates bucket goals" on public.bucket_items;
create policy "Pair updates bucket goals" on public.bucket_items for update to authenticated using (public.is_member()) with check (public.is_member());
drop policy if exists "Pair deletes bucket goals" on public.bucket_items;
create policy "Pair deletes bucket goals" on public.bucket_items for delete to authenticated using (public.is_member());
revoke all on public.bucket_items from anon, authenticated;
grant select, insert, update, delete on public.bucket_items to authenticated;

commit;

begin;
create table if not exists public.member_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  check (jsonb_typeof(data) = 'object' and octet_length(data::text) <= 200000),
  check (not (data ? 'bio') or (jsonb_typeof(data->'bio') = 'string' and length(data->>'bio') <= 1000)),
  check (not (data ? 'status') or (jsonb_typeof(data->'status') = 'string' and length(data->>'status') <= 100)),
  check (not (data ? 'photo') or (jsonb_typeof(data->'photo') = 'string' and length(data->>'photo') <= 180000 and (data->>'photo' = '' or data->>'photo' ~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$')))
);

alter table public.member_profiles add column if not exists profile_revision uuid;

create or replace function public.check_member_profile() returns trigger
language plpgsql set search_path = '' as $$
declare
  profile_content text[] := array[coalesce(new.data->>'photo', ''), coalesce(new.data->>'status', ''), coalesce(new.data->>'bio', '')];
begin
  if TG_OP = 'UPDATE' then
    if new.user_id <> old.user_id then
      raise exception 'Profile owner cannot be changed';
    end if;
    if profile_content <> array[coalesce(old.data->>'photo', ''), coalesce(old.data->>'status', ''), coalesce(old.data->>'bio', '')] then
      new.profile_revision = gen_random_uuid();
    else
      new.profile_revision = old.profile_revision;
    end if;
  else
    new.profile_revision = case when profile_content <> array['', '', ''] then gen_random_uuid() end;
  end if;
  new.email = lower(auth.jwt()->>'email');
  new.updated_at = now();
  return new;
end;
$$;
drop trigger if exists validate_member_profile on public.member_profiles;
create trigger validate_member_profile before insert or update on public.member_profiles
  for each row execute function public.check_member_profile();

alter table public.member_profiles enable row level security;
drop policy if exists "Pair reads profiles" on public.member_profiles;
create policy "Pair reads profiles" on public.member_profiles for select to authenticated
  using (public.is_member() and exists (select 1 from public.members where members.email = member_profiles.email));
drop policy if exists "Own profile insert" on public.member_profiles;
create policy "Own profile insert" on public.member_profiles for insert to authenticated with check (public.is_member() and user_id = auth.uid());
drop policy if exists "Own profile update" on public.member_profiles;
create policy "Own profile update" on public.member_profiles for update to authenticated using (public.is_member() and user_id = auth.uid()) with check (public.is_member() and user_id = auth.uid());
revoke all on public.member_profiles from anon, authenticated;
grant select, insert, update on public.member_profiles to authenticated;
create or replace function public.update_home_photo(selection jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare settings jsonb;
begin
  if not public.is_member() then raise exception 'Forbidden'; end if;
  if selection is not null and selection <> 'null'::jsonb then
    if jsonb_typeof(selection) <> 'array' then raise exception '올바른 사진을 선택해 주세요.'; end if;
    if exists (select 1 from jsonb_array_elements(selection) item
      where jsonb_typeof(item) <> 'object' or not (
        (coalesce(item->>'recordId', '') <> '' and coalesce(item->>'fileId', '') <> '')
        or (coalesce(jsonb_typeof(item->'file'), '') = 'object'
          and coalesce(item->'file'->>'id', '') <> ''
          and coalesce(item->'file'->>'name', '') <> ''
          and coalesce(item->'file'->>'source', '') = 'drive'
          and coalesce(item->'file'->>'type', '') like 'image/%')
      )) then
      raise exception '올바른 사진을 선택해 주세요.';
    end if;
  end if;
  insert into public.couple_settings (id, data) values (1, jsonb_build_object('homePhoto', selection))
  on conflict (id) do update set data = jsonb_set(public.couple_settings.data, '{homePhoto}', coalesce(selection, 'null'::jsonb), true), updated_at = now()
  returning data into settings;
  return settings;
end;
$$;
revoke all on function public.update_home_photo(jsonb) from public;
grant execute on function public.update_home_photo(jsonb) to authenticated;
commit;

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

-- Runs after validate_record, which checks identity and sets the default edit time.
drop trigger if exists write_post_edit on public.records;
create trigger write_post_edit before insert or update on public.records
  for each row when (new.kind = 'post') execute function public.track_post_edit();

commit;
