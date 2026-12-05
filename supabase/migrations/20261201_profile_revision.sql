begin;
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
commit;
