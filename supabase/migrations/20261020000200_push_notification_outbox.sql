-- Durable, private queue for push delivery. Notification creation remains the
-- source of truth; this trigger only records an outbox job in the same txn.

create schema if not exists private;

create table if not exists private.push_notification_outbox (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  notification_id uuid not null unique
    references public.notifications(id) on delete cascade,
  state text not null default 'pending'
    check (state in ('pending', 'processing', 'retry_scheduled', 'completed', 'permanent_failure')),
  attempt_count integer not null default 0 check (attempt_count >= 0),
  max_attempts integer not null default 8 check (max_attempts between 1 and 20),
  available_at timestamptz not null default pg_catalog.now(),
  lease_token uuid,
  lease_expires_at timestamptz,
  last_error_code text check (
    last_error_code is null or last_error_code ~ '^[A-Za-z0-9_.-]{1,80}$'
  ),
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now(),
  completed_at timestamptz,
  failed_at timestamptz,
  constraint push_notification_outbox_lease_state_check check (
    (state = 'processing' and lease_token is not null and lease_expires_at is not null)
    or (state <> 'processing' and lease_token is null and lease_expires_at is null)
  ),
  constraint push_notification_outbox_terminal_state_check check (
    (state = 'completed') = (completed_at is not null)
    and (state = 'permanent_failure') = (failed_at is not null)
  )
);

create index if not exists push_notification_outbox_ready_idx
  on private.push_notification_outbox (available_at, created_at, id)
  where state in ('pending', 'retry_scheduled');
create index if not exists push_notification_outbox_expired_lease_idx
  on private.push_notification_outbox (lease_expires_at, created_at, id)
  where state = 'processing';

alter table private.push_notification_outbox enable row level security;
revoke all on private.push_notification_outbox from public, anon, authenticated, service_role;

create or replace function private.enqueue_push_notification_outbox()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into private.push_notification_outbox (notification_id)
  values (new.id)
  on conflict (notification_id) do nothing;
  return new;
end;
$$;

alter function private.enqueue_push_notification_outbox() owner to postgres;
revoke all on function private.enqueue_push_notification_outbox() from public, anon, authenticated, service_role;

drop trigger if exists notifications_enqueue_push_outbox on public.notifications;
create trigger notifications_enqueue_push_outbox
after insert on public.notifications
for each row execute function private.enqueue_push_notification_outbox();

-- A lease token fences off stale workers after a lease expires and another
-- worker reclaims the job. Claiming uses SKIP LOCKED for concurrent workers.
create or replace function public.claim_push_notification_jobs(
  p_batch_size integer default 25,
  p_lease_seconds integer default 120
)
returns table (
  job_id uuid,
  notification_id uuid,
  recipient_user_id uuid,
  notification_title text,
  notification_body text,
  related_request_id uuid,
  attempt_number integer,
  lease_token uuid,
  lease_expires_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := pg_catalog.clock_timestamp();
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Service role access required' using errcode = '42501';
  end if;
  if p_batch_size is null or p_batch_size not between 1 and 100 then
    raise exception 'Batch size must be between 1 and 100';
  end if;
  if p_lease_seconds is null or p_lease_seconds not between 30 and 900 then
    raise exception 'Lease duration must be between 30 and 900 seconds';
  end if;

  -- Jobs that exhausted their attempts while a worker crashed are terminal.
  update private.push_notification_outbox o
  set state = 'permanent_failure',
      lease_token = null,
      lease_expires_at = null,
      failed_at = v_now,
      updated_at = v_now,
      last_error_code = coalesce(o.last_error_code, 'lease_expired_max_attempts')
  where o.attempt_count >= o.max_attempts
    and (
      (o.state in ('pending', 'retry_scheduled') and o.available_at <= v_now)
      or (o.state = 'processing' and o.lease_expires_at <= v_now)
    );

  return query
  with candidates as (
    select o.id
    from private.push_notification_outbox o
    where o.attempt_count < o.max_attempts
      and (
        (o.state in ('pending', 'retry_scheduled') and o.available_at <= v_now)
        or (o.state = 'processing' and o.lease_expires_at <= v_now)
      )
    order by
      case when o.state = 'processing' then o.lease_expires_at else o.available_at end,
      o.created_at,
      o.id
    for update of o skip locked
    limit p_batch_size
  ), claimed as (
    update private.push_notification_outbox o
    set state = 'processing',
        attempt_count = o.attempt_count + 1,
        lease_token = pg_catalog.gen_random_uuid(),
        lease_expires_at = v_now + p_lease_seconds * interval '1 second',
        updated_at = v_now,
        completed_at = null,
        failed_at = null
    from candidates c
    where o.id = c.id
    returning o.id as claimed_job_id, o.notification_id as claimed_notification_id,
      o.attempt_count as claimed_attempt_count, o.lease_token as claimed_lease_token,
      o.lease_expires_at as claimed_lease_expires_at
  )
  select c.claimed_job_id, n.id, n.user_id, n.title, n.body, n.related_request_id,
    c.claimed_attempt_count, c.claimed_lease_token, c.claimed_lease_expires_at
  from claimed c
  join public.notifications n on n.id = c.claimed_notification_id;
end;
$$;

create or replace function public.complete_push_notification_job(
  p_job_id uuid,
  p_lease_token uuid
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_updated integer;
  v_now timestamptz := pg_catalog.clock_timestamp();
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Service role access required' using errcode = '42501';
  end if;
  if p_job_id is null or p_lease_token is null then
    raise exception 'Job and lease identifiers are required';
  end if;

  update private.push_notification_outbox
  set state = 'completed', lease_token = null, lease_expires_at = null,
      completed_at = v_now, failed_at = null, updated_at = v_now
  where id = p_job_id and state = 'processing' and lease_token = p_lease_token;
  get diagnostics v_updated = row_count;
  return v_updated = 1;
end;
$$;

create or replace function public.retry_push_notification_job(
  p_job_id uuid,
  p_lease_token uuid,
  p_retry_after_seconds integer,
  p_error_code text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_state text;
  v_now timestamptz := pg_catalog.clock_timestamp();
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Service role access required' using errcode = '42501';
  end if;
  if p_job_id is null or p_lease_token is null then
    raise exception 'Job and lease identifiers are required';
  end if;
  if p_retry_after_seconds is null or p_retry_after_seconds not between 1 and 86400 then
    raise exception 'Retry delay must be between 1 and 86400 seconds';
  end if;
  if p_error_code is null or p_error_code !~ '^[A-Za-z0-9_.-]{1,80}$' then
    raise exception 'A short, non-sensitive error code is required';
  end if;

  update private.push_notification_outbox o
  set state = case when o.attempt_count >= o.max_attempts
                   then 'permanent_failure' else 'retry_scheduled' end,
      available_at = case when o.attempt_count >= o.max_attempts
                          then o.available_at
                          else v_now + p_retry_after_seconds * interval '1 second' end,
      lease_token = null,
      lease_expires_at = null,
      last_error_code = p_error_code,
      failed_at = case when o.attempt_count >= o.max_attempts then v_now else null end,
      completed_at = null,
      updated_at = v_now
  where o.id = p_job_id and o.state = 'processing' and o.lease_token = p_lease_token
  returning o.state into v_state;
  return v_state;
end;
$$;

create or replace function public.fail_push_notification_job(
  p_job_id uuid,
  p_lease_token uuid,
  p_error_code text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_updated integer;
  v_now timestamptz := pg_catalog.clock_timestamp();
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Service role access required' using errcode = '42501';
  end if;
  if p_job_id is null or p_lease_token is null then
    raise exception 'Job and lease identifiers are required';
  end if;
  if p_error_code is null or p_error_code !~ '^[A-Za-z0-9_.-]{1,80}$' then
    raise exception 'A short, non-sensitive error code is required';
  end if;

  update private.push_notification_outbox
  set state = 'permanent_failure', lease_token = null, lease_expires_at = null,
      last_error_code = p_error_code, completed_at = null,
      failed_at = v_now, updated_at = v_now
  where id = p_job_id and state = 'processing' and lease_token = p_lease_token;
  get diagnostics v_updated = row_count;
  return v_updated = 1;
end;
$$;

alter function public.claim_push_notification_jobs(integer, integer) owner to postgres;
alter function public.complete_push_notification_job(uuid, uuid) owner to postgres;
alter function public.retry_push_notification_job(uuid, uuid, integer, text) owner to postgres;
alter function public.fail_push_notification_job(uuid, uuid, text) owner to postgres;

revoke all on function public.claim_push_notification_jobs(integer, integer) from public, anon, authenticated, service_role;
revoke all on function public.complete_push_notification_job(uuid, uuid) from public, anon, authenticated, service_role;
revoke all on function public.retry_push_notification_job(uuid, uuid, integer, text) from public, anon, authenticated, service_role;
revoke all on function public.fail_push_notification_job(uuid, uuid, text) from public, anon, authenticated, service_role;

grant usage on schema public to service_role;
grant execute on function public.claim_push_notification_jobs(integer, integer) to service_role;
grant execute on function public.complete_push_notification_job(uuid, uuid) to service_role;
grant execute on function public.retry_push_notification_job(uuid, uuid, integer, text) to service_role;
grant execute on function public.fail_push_notification_job(uuid, uuid, text) to service_role;
