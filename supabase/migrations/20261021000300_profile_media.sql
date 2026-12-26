-- Private, user-controlled profile photos and hospital logos for BloodLink.
-- Review and apply only to the intended Supabase project.

alter table public.user_profiles
  add column if not exists avatar_path text;

alter table public.hospitals
  add column if not exists logo_path text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'user_profiles_avatar_path_owner_check'
    and conrelid = 'public.user_profiles'::regclass) then
    alter table public.user_profiles add constraint user_profiles_avatar_path_owner_check
      check (avatar_path is null or avatar_path ~ ('^' || id::text || '/avatar/[0-9a-fA-F-]{36}\.jpg$'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'hospitals_logo_path_owner_check'
    and conrelid = 'public.hospitals'::regclass) then
    alter table public.hospitals add constraint hospitals_logo_path_owner_check
      check (logo_path is null or logo_path ~ ('^' || id::text || '/logo/[0-9a-fA-F-]{36}\.jpg$'));
  end if;
end;
$$;

-- Users may update only their own avatar path through the existing self-row RLS policy.
grant update (avatar_path) on public.user_profiles to authenticated;

-- Hospital logo writes are deliberately routed through an authorization-checked RPC.
grant select (logo_path) on public.hospitals to authenticated;

create or replace function public.update_hospital_logo(
  p_hospital_id uuid,
  p_logo_path text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not private.has_active_hospital(p_hospital_id) then
    raise exception 'An active approved hospital membership is required';
  end if;

  if p_logo_path is not null and (
    length(p_logo_path) > 255
    or p_logo_path !~ ('^' || p_hospital_id::text || '/logo/[0-9a-fA-F-]{36}\.jpg$')
  ) then
    raise exception 'Invalid hospital logo path';
  end if;

  update public.hospitals
  set logo_path = p_logo_path
  where id = p_hospital_id;

  if not found then
    raise exception 'Hospital not found';
  end if;
end;
$$;

alter function public.update_hospital_logo(uuid, text) owner to postgres;
-- CREATE OR REPLACE preserves prior ACLs, so clear every API role explicitly.
revoke all on function public.update_hospital_logo(uuid, text)
  from public, anon, authenticated, service_role;
grant execute on function public.update_hospital_logo(uuid, text) to authenticated;

-- The private helper safely parses the first path segment before the hospital
-- authorization predicate calls has_active_hospital. Invalid user paths become NULL.
create or replace function private.uuid_or_null(p_value text)
returns uuid
language plpgsql
immutable
set search_path = ''
as $$
begin
  return p_value::uuid;
exception
  when invalid_text_representation then return null;
end;
$$;

revoke all on function private.uuid_or_null(text)
  from public, anon, authenticated, service_role;
grant execute on function private.uuid_or_null(text) to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('profile-media', 'profile-media', false, 2097152, array['image/jpeg'])
on conflict (id) do update set
  name = excluded.name,
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;


drop policy if exists profile_media_read_owner_or_active_hospital on storage.objects;
create policy profile_media_read_owner_or_active_hospital
  on storage.objects for select to authenticated
  using (
    bucket_id = 'profile-media'
    and (
      ((storage.foldername(name))[1] = (select auth.uid())::text
        and (storage.foldername(name))[2] = 'avatar')
      or
      ((storage.foldername(name))[2] = 'logo'
        and private.has_active_hospital(private.uuid_or_null((storage.foldername(name))[1])))
    )
  );

drop policy if exists profile_media_insert_owner_or_active_hospital on storage.objects;
create policy profile_media_insert_owner_or_active_hospital
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'profile-media'
    and (
      ((storage.foldername(name))[1] = (select auth.uid())::text
        and (storage.foldername(name))[2] = 'avatar')
      or
      ((storage.foldername(name))[2] = 'logo'
        and private.has_active_hospital(private.uuid_or_null((storage.foldername(name))[1])))
    )
  );

drop policy if exists profile_media_delete_owner_or_active_hospital on storage.objects;
create policy profile_media_delete_owner_or_active_hospital
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'profile-media'
    and (
      ((storage.foldername(name))[1] = (select auth.uid())::text
        and (storage.foldername(name))[2] = 'avatar')
      or
      ((storage.foldername(name))[2] = 'logo'
        and private.has_active_hospital(private.uuid_or_null((storage.foldername(name))[1])))
    )
  );
