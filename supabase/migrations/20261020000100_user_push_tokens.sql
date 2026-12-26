-- Store per-installation Expo push tokens without exposing them to app clients.
-- The client must generate and persist one random installation UUID per app
-- installation. Keep it across account switches; do not use it as an auth token.
-- Before sign-out, call deactivate_user_push_token(installation_id) while the
-- current session is still valid. If that call cannot reach Supabase, the client
-- should not silently report a completed safe sign-out; the future push sender
-- should also ignore registrations whose last_registered_at exceeds its chosen
-- freshness window. Push content should remain generic and require sign-in to
-- view request details, since remote sign-out cannot be guaranteed offline.

create table if not exists public.user_push_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.user_profiles(id) on delete cascade,
  installation_id uuid not null unique,
  expo_push_token text not null unique,
  platform text not null check (platform in ('android', 'ios')),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_registered_at timestamptz not null default now(),
  constraint user_push_tokens_expo_token_format check (
    length(expo_push_token) between 1 and 512
    and expo_push_token ~ '^(Expo|Exponent)PushToken\[.+\]$'
  )
);

create index if not exists user_push_tokens_user_active_idx
  on public.user_push_tokens (user_id, is_active);
create index if not exists user_push_tokens_active_freshness_idx
  on public.user_push_tokens (last_registered_at)
  where is_active;

alter table public.user_push_tokens enable row level security;

-- App roles cannot query or mutate token rows directly. The trusted push sender
-- can read them with its server-only service-role credential and must filter
-- both is_active and last_registered_at against its freshness window.
revoke all on public.user_push_tokens from public, anon, authenticated, service_role;
grant usage on schema public to service_role;
grant select on public.user_push_tokens to service_role;

create or replace function public.register_user_push_token(
  p_installation_id uuid,
  p_expo_push_token text,
  p_platform text
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_token text := nullif(btrim(p_expo_push_token), '');
  v_platform text := lower(btrim(p_platform));
  v_token_id uuid;
  v_existing_user_id uuid;
  v_existing_active boolean;
  v_token_lock bigint;
  v_installation_lock bigint;
begin
  if v_user_id is null then
    raise exception 'Authentication is required to register a push token';
  end if;
  if p_installation_id is null then
    raise exception 'An installation identifier is required';
  end if;
  if v_token is null or length(v_token) > 512
    or v_token !~ '^(Expo|Exponent)PushToken\[.+\]$' then
    raise exception 'A valid Expo push token is required';
  end if;
  if v_platform is null or v_platform not in ('android', 'ios') then
    raise exception 'Platform must be android or ios';
  end if;

  -- Serialize registrations sharing either key. Acquiring the two advisory
  -- locks in a stable order avoids deadlocks when requests overlap by token
  -- and installation in opposite orders. Hash collisions only serialize
  -- unrelated registrations; the unique constraints remain authoritative.
  v_token_lock := pg_catalog.hashtextextended('bloodlink:push-token:' || v_token, 0);
  v_installation_lock := pg_catalog.hashtextextended('bloodlink:push-installation:' || p_installation_id::text, 0);
  if v_token_lock < v_installation_lock then
    perform pg_catalog.pg_advisory_xact_lock(v_token_lock);
    perform pg_catalog.pg_advisory_xact_lock(v_installation_lock);
  else
    perform pg_catalog.pg_advisory_xact_lock(v_installation_lock);
    perform pg_catalog.pg_advisory_xact_lock(v_token_lock);
  end if;

  begin
    -- Lock any existing row for either unique key in a deterministic order.
    perform 1
    from public.user_push_tokens t
    where t.expo_push_token = v_token or t.installation_id = p_installation_id
    order by t.id
    for update;

    select t.id, t.user_id, t.is_active
    into v_token_id, v_existing_user_id, v_existing_active
    from public.user_push_tokens t
    where t.expo_push_token = v_token
    for update;

    if found then
      -- A token already owned by this account can follow the account's
      -- installation UUID after reinstall. Another account may reclaim it
      -- only after its prior owner explicitly deactivated it.
      if v_existing_user_id <> v_user_id and v_existing_active then
        raise exception 'This push token is active under another account';
      end if;

      -- Do not merge two distinct installation rows. That could silently
      -- replace another device's token or collapse a multi-device account.
      if exists (
        select 1 from public.user_push_tokens t
        where t.installation_id = p_installation_id and t.id <> v_token_id
      ) then
        raise exception 'This installation is already registered with another token';
      end if;

      update public.user_push_tokens
      set user_id = v_user_id,
          installation_id = p_installation_id,
          platform = v_platform,
          is_active = true,
          updated_at = now(),
          last_registered_at = now()
      where id = v_token_id
      returning id into v_token_id;
    else
      select t.id, t.user_id, t.is_active
      into v_token_id, v_existing_user_id, v_existing_active
      from public.user_push_tokens t
      where t.installation_id = p_installation_id
      for update;

      if found then
        if v_existing_user_id <> v_user_id and v_existing_active then
          raise exception 'This installation is active under another account';
        end if;
        if v_existing_user_id = v_user_id and v_existing_active then
          raise exception 'Use token replacement for an active installation';
        end if;

        update public.user_push_tokens
        set user_id = v_user_id,
            expo_push_token = nullif(btrim(p_expo_push_token), ''),
            platform = v_platform,
            is_active = true,
            updated_at = now(),
            last_registered_at = now()
        where id = v_token_id
        returning id into v_token_id;
      else
        insert into public.user_push_tokens (
          user_id, installation_id, expo_push_token, platform, is_active
        ) values (
          v_user_id, p_installation_id, v_token, v_platform, true
        ) returning id into v_token_id;
      end if;
    end if;
  exception when unique_violation then
    raise exception 'This push token or installation is already registered';
  end;

  return v_token_id;
end;
$$;

create or replace function public.refresh_user_push_token(
  p_installation_id uuid
) returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_updated integer;
begin
  if v_user_id is null then
    raise exception 'Authentication is required to refresh a push token';
  end if;
  if p_installation_id is null then
    raise exception 'An installation identifier is required';
  end if;

  update public.user_push_tokens
  set updated_at = now(), last_registered_at = now()
  where user_id = v_user_id and installation_id = p_installation_id and is_active = true;
  get diagnostics v_updated = row_count;
  return v_updated > 0;
end;
$$;

create or replace function public.deactivate_user_push_token(
  p_installation_id uuid
) returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_updated integer;
begin
  if v_user_id is null then
    raise exception 'Authentication is required to deactivate a push token';
  end if;
  if p_installation_id is null then
    raise exception 'An installation identifier is required';
  end if;

  update public.user_push_tokens
  set is_active = false, updated_at = now()
  where user_id = v_user_id and installation_id = p_installation_id;
  get diagnostics v_updated = row_count;
  return v_updated > 0;
end;
$$;

create or replace function public.replace_user_push_token(
  p_installation_id uuid,
  p_old_expo_push_token text,
  p_new_expo_push_token text,
  p_platform text
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_old_token text := nullif(btrim(p_old_expo_push_token), '');
  v_new_token text := nullif(btrim(p_new_expo_push_token), '');
  v_platform text := lower(btrim(p_platform));
  v_token_id uuid;
  v_lock bigint;
begin
  if v_user_id is null then
    raise exception 'Authentication is required to replace a push token';
  end if;
  if p_installation_id is null then
    raise exception 'An installation identifier is required';
  end if;
  if v_old_token is null or length(v_old_token) > 512
    or v_old_token !~ '^(Expo|Exponent)PushToken\[.+\]$'
    or v_new_token is null or length(v_new_token) > 512
    or v_new_token !~ '^(Expo|Exponent)PushToken\[.+\]$' then
    raise exception 'Valid old and new Expo push tokens are required';
  end if;
  if v_platform is null or v_platform not in ('android', 'ios') then
    raise exception 'Platform must be android or ios';
  end if;

  -- Compare-and-swap prevents delayed rotation callbacks from replacing a
  -- newer token. The unique token constraint prevents cross-install reuse.
  -- Use the same namespaced advisory locks as registration, in sorted order,
  -- so replacement and registration cannot deadlock while touching both rows.
  for v_lock in
    select distinct lock_key
    from pg_catalog.unnest(array[
      pg_catalog.hashtextextended('bloodlink:push-token:' || v_old_token, 0),
      pg_catalog.hashtextextended('bloodlink:push-token:' || v_new_token, 0),
      pg_catalog.hashtextextended('bloodlink:push-installation:' || p_installation_id::text, 0)
    ]) as lock_keys(lock_key)
    order by lock_key
  loop
    perform pg_catalog.pg_advisory_xact_lock(v_lock);
  end loop;

  begin
    update public.user_push_tokens
    set expo_push_token = v_new_token,
        platform = v_platform,
        updated_at = now(),
        last_registered_at = now()
    where user_id = v_user_id
      and installation_id = p_installation_id
      and is_active = true
      and expo_push_token = v_old_token
    returning id into v_token_id;
  exception when unique_violation then
    raise exception 'The new push token is already registered to another installation';
  end;

  if v_token_id is null then
    raise exception 'The current push token could not be verified for this installation';
  end if;
  return v_token_id;
end;
$$;

create or replace function public.deactivate_invalid_user_push_token(
  p_expo_push_token text
) returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_token text := nullif(btrim(p_expo_push_token), '');
  v_updated integer;
begin
  -- EXECUTE is granted only to service_role; repeat the check in the function
  -- body so a future grant mistake cannot expose token deactivation to clients.
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Service role access required' using errcode = '42501';
  end if;
  if v_token is null or length(v_token) > 512
    or v_token !~ '^(Expo|Exponent)PushToken\[.+\]$' then
    raise exception 'A valid Expo push token is required';
  end if;

  update public.user_push_tokens
  set is_active = false, updated_at = now()
  where expo_push_token = v_token and is_active = true;
  get diagnostics v_updated = row_count;
  return v_updated > 0;
end;
$$;

alter function public.register_user_push_token(uuid, text, text) owner to postgres;
alter function public.refresh_user_push_token(uuid) owner to postgres;
alter function public.deactivate_user_push_token(uuid) owner to postgres;
alter function public.replace_user_push_token(uuid, text, text, text) owner to postgres;
alter function public.deactivate_invalid_user_push_token(text) owner to postgres;

revoke all on function public.register_user_push_token(uuid, text, text) from public, anon, authenticated, service_role;
revoke all on function public.refresh_user_push_token(uuid) from public, anon, authenticated, service_role;
revoke all on function public.deactivate_user_push_token(uuid) from public, anon, authenticated, service_role;
revoke all on function public.replace_user_push_token(uuid, text, text, text) from public, anon, authenticated, service_role;
revoke all on function public.deactivate_invalid_user_push_token(text) from public, anon, authenticated, service_role;

grant execute on function public.register_user_push_token(uuid, text, text) to authenticated;
grant execute on function public.refresh_user_push_token(uuid) to authenticated;
grant execute on function public.deactivate_user_push_token(uuid) to authenticated;
grant execute on function public.replace_user_push_token(uuid, text, text, text) to authenticated;
grant execute on function public.deactivate_invalid_user_push_token(text) to service_role;
