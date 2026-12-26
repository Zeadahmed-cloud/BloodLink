-- Per-device push delivery state. The existing notifications table and its
-- transactional outbox trigger remain unchanged. This table tracks Expo's
-- ticket and receipt lifecycle independently for each token snapshot.

create schema if not exists private;

-- The marker distinguishes a successfully materialized zero-device job from
-- a job that has not yet been fanned out. It is added here rather than editing
-- the already-applied outbox migration.
alter table private.push_notification_outbox
  add column if not exists deliveries_materialized_at timestamptz;

create table if not exists private.push_notification_deliveries (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  outbox_job_id uuid not null
    references private.push_notification_outbox(id) on delete cascade,
  notification_id uuid not null
    references public.notifications(id) on delete cascade,
  recipient_user_id uuid not null
    references public.user_profiles(id) on delete cascade,
  push_token_id uuid
    references public.user_push_tokens(id) on delete set null,
  installation_id uuid not null,
  -- The raw token is retained only while send/receipt work may need it.
  -- The SHA-256 fingerprint remains for deduplication and audit correlation.
  expo_push_token_snapshot text,
  token_fingerprint text not null,
  status text not null default 'pending'
    check (status in (
      'pending', 'processing', 'retry_scheduled', 'receipt_pending',
      'provider_accepted', 'permanent_failure', 'cancelled', 'receipt_unavailable'
    )),
  attempt_count integer not null default 0 check (attempt_count >= 0),
  max_attempts integer not null default 8 check (max_attempts between 1 and 20),
  available_at timestamptz not null default pg_catalog.now(),
  lease_token uuid,
  lease_expires_at timestamptz,
  expo_ticket_id text,
  ticket_accepted_at timestamptz,
  receipt_status text check (
    receipt_status is null or receipt_status in ('ok', 'error', 'missing', 'expired')
  ),
  receipt_available_at timestamptz,
  receipt_deadline_at timestamptz,
  receipt_attempt_count integer not null default 0 check (receipt_attempt_count >= 0),
  max_receipt_attempts integer not null default 12
    check (max_receipt_attempts between 1 and 48),
  receipt_lease_token uuid,
  receipt_lease_expires_at timestamptz,
  receipt_checked_at timestamptz,
  last_error_code text check (
    last_error_code is null or last_error_code ~ '^[A-Za-z0-9_.-]{1,80}$'
  ),
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now(),
  completed_at timestamptz,
  constraint push_delivery_job_token_unique
    unique (outbox_job_id, token_fingerprint),
  constraint push_delivery_token_snapshot_format check (
    (expo_push_token_snapshot is not null
      and pg_catalog.length(expo_push_token_snapshot) between 1 and 512
      and expo_push_token_snapshot ~ '^(Expo|Exponent)PushToken\[.+\]$')
    or (expo_push_token_snapshot is null and status in (
      'provider_accepted', 'permanent_failure', 'cancelled', 'receipt_unavailable'
    ))
  ),
  constraint push_delivery_fingerprint_format check (
    token_fingerprint ~ '^[a-f0-9]{64}$'
  ),
  constraint push_delivery_send_lease_state check (
    (status = 'processing' and lease_token is not null and lease_expires_at is not null)
    or (status <> 'processing' and lease_token is null and lease_expires_at is null)
  ),
  constraint push_delivery_receipt_lease_pair check (
    (receipt_lease_token is null) = (receipt_lease_expires_at is null)
  ),
  constraint push_delivery_ticket_state check (
    (status in ('receipt_pending', 'provider_accepted', 'receipt_unavailable')
      and expo_ticket_id is not null and ticket_accepted_at is not null)
    or status not in ('receipt_pending', 'provider_accepted', 'receipt_unavailable')
  ),
  constraint push_delivery_terminal_timestamp check (
    (status in ('provider_accepted', 'permanent_failure', 'cancelled', 'receipt_unavailable'))
      = (completed_at is not null)
  )
);

create index if not exists push_delivery_ready_idx
  on private.push_notification_deliveries (available_at, created_at, id)
  where status in ('pending', 'retry_scheduled');
create index if not exists push_delivery_expired_lease_idx
  on private.push_notification_deliveries (lease_expires_at, created_at, id)
  where status = 'processing';
create index if not exists push_delivery_receipt_ready_idx
  on private.push_notification_deliveries (receipt_available_at, created_at, id)
  where status = 'receipt_pending';
create index if not exists push_delivery_expired_receipt_lease_idx
  on private.push_notification_deliveries (receipt_lease_expires_at, created_at, id)
  where status = 'receipt_pending' and receipt_lease_token is not null;
create index if not exists push_delivery_notification_idx
  on private.push_notification_deliveries (notification_id, created_at);

alter table private.push_notification_deliveries enable row level security;
revoke all on private.push_notification_deliveries from public, anon, authenticated, service_role;

-- Internal helper: all public RPC entry points check the JWT role themselves.
-- SECURITY DEFINER functions are owned by postgres and use an empty search_path.

create or replace function public.materialize_push_notification_deliveries(
  p_job_id uuid,
  p_job_lease_token uuid,
  p_token_freshness_days integer default 45
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := pg_catalog.clock_timestamp();
  v_job_state text;
  v_job_lease uuid;
  v_job_lease_expires_at timestamptz;
  v_materialized_at timestamptz;
  v_count integer;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Service role access required' using errcode = '42501';
  end if;
  if p_job_id is null or p_job_lease_token is null then
    raise exception 'Job and lease identifiers are required';
  end if;
  if p_token_freshness_days is null or p_token_freshness_days not between 1 and 365 then
    raise exception 'Token freshness must be between 1 and 365 days';
  end if;
  -- Lock the parent first. This serializes materialization against finalizing
  -- the outbox job and prevents a zero-row race from completing it too early.
  select o.state, o.lease_token, o.lease_expires_at, o.deliveries_materialized_at
  into v_job_state, v_job_lease, v_job_lease_expires_at, v_materialized_at
  from private.push_notification_outbox o where o.id = p_job_id for update;
  if not found or v_job_state <> 'processing' or v_job_lease <> p_job_lease_token
    or v_job_lease_expires_at <= v_now then
    raise exception 'Outbox lease is stale' using errcode = '40001';
  end if;
  if v_materialized_at is not null then return 0; end if;

  insert into private.push_notification_deliveries (
    outbox_job_id, notification_id, recipient_user_id, push_token_id,
    installation_id, expo_push_token_snapshot, token_fingerprint
  )
  select p_job_id, n.id, n.user_id, t.id, t.installation_id, t.expo_push_token,
    pg_catalog.encode(extensions.digest(pg_catalog.convert_to(t.expo_push_token, 'UTF8'), 'sha256'), 'hex')
  from private.push_notification_outbox o
  join public.notifications n on n.id = o.notification_id
  join public.user_push_tokens t on t.user_id = n.user_id
  where o.id = p_job_id
    and t.is_active = true
    and t.last_registered_at >= v_now - p_token_freshness_days * interval '1 day'
  on conflict (outbox_job_id, token_fingerprint) do nothing;

  get diagnostics v_count = row_count;
  update private.push_notification_outbox o
  set deliveries_materialized_at = v_now, updated_at = v_now
  where o.id = p_job_id and o.state = 'processing'
    and o.lease_token = p_job_lease_token;
  return v_count;
end;
$$;

create or replace function public.claim_push_notification_deliveries(
  p_batch_size integer default 100,
  p_lease_seconds integer default 120,
  p_token_freshness_days integer default 45
)
returns table (
  delivery_id uuid,
  job_id uuid,
  notification_id uuid,
  recipient_user_id uuid,
  push_token_id uuid,
  installation_id uuid,
  expo_push_token text,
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
  if p_batch_size is null or p_batch_size not between 1 and 500 then
    raise exception 'Batch size must be between 1 and 500';
  end if;
  if p_lease_seconds is null or p_lease_seconds not between 30 and 900 then
    raise exception 'Lease duration must be between 30 and 900 seconds';
  end if;
  if p_token_freshness_days is null or p_token_freshness_days not between 1 and 365 then
    raise exception 'Token freshness must be between 1 and 365 days';
  end if;

  -- Suppress queued deliveries whose exact token snapshot is no longer the
  -- active token for this same user. A claimed/in-flight send cannot be recalled.
  update private.push_notification_deliveries d
  set status = 'cancelled', completed_at = v_now, updated_at = v_now,
      lease_token = null, lease_expires_at = null,
      expo_push_token_snapshot = null,
      last_error_code = 'token_inactive_or_rotated'
  where (d.status in ('pending', 'retry_scheduled')
      or (d.status = 'processing' and d.lease_expires_at <= v_now))
    and not exists (
      select 1 from public.user_push_tokens t
      where t.id = d.push_token_id and t.user_id = d.recipient_user_id
        and t.installation_id = d.installation_id
        and t.expo_push_token = d.expo_push_token_snapshot
        and t.is_active = true
        and t.last_registered_at >= v_now - p_token_freshness_days * interval '1 day'
    );

  update private.push_notification_deliveries d
  set status = 'permanent_failure', lease_token = null, lease_expires_at = null,
      completed_at = v_now, updated_at = v_now,
      expo_push_token_snapshot = null,
      last_error_code = coalesce(d.last_error_code, 'delivery_lease_expired_max_attempts')
  where d.attempt_count >= d.max_attempts
    and d.status = 'processing' and d.lease_expires_at <= v_now;

  return query
  with candidates as (
    select d.id
    from private.push_notification_deliveries d
    join public.user_push_tokens t on t.id = d.push_token_id
      and t.user_id = d.recipient_user_id
      and t.installation_id = d.installation_id
      and t.expo_push_token = d.expo_push_token_snapshot
      and t.is_active = true
      and t.last_registered_at >= v_now - p_token_freshness_days * interval '1 day'
    where d.attempt_count < d.max_attempts
      and ((d.status in ('pending', 'retry_scheduled') and d.available_at <= v_now)
        or (d.status = 'processing' and d.lease_expires_at <= v_now))
    order by case when d.status = 'processing' then d.lease_expires_at else d.available_at end,
      d.created_at, d.id
    for update of d skip locked
    limit p_batch_size
  ), claimed as (
    update private.push_notification_deliveries d
    set status = 'processing', attempt_count = d.attempt_count + 1,
        lease_token = pg_catalog.gen_random_uuid(),
        lease_expires_at = v_now + p_lease_seconds * interval '1 second',
        updated_at = v_now, completed_at = null
    from candidates c
    where d.id = c.id
    returning d.id, d.outbox_job_id, d.notification_id, d.recipient_user_id,
      d.push_token_id, d.installation_id, d.expo_push_token_snapshot,
      d.attempt_count, d.lease_token, d.lease_expires_at
  )
  select c.id, c.outbox_job_id, c.notification_id, c.recipient_user_id,
    c.push_token_id, c.installation_id, c.expo_push_token_snapshot,
    n.title, n.body, n.related_request_id, c.attempt_count,
    c.lease_token, c.lease_expires_at
  from claimed c
  join public.notifications n on n.id = c.notification_id;
end;
$$;

create or replace function public.record_push_delivery_ticket(
  p_delivery_id uuid,
  p_lease_token uuid,
  p_expo_ticket_id text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := pg_catalog.clock_timestamp();
  v_updated integer;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Service role access required' using errcode = '42501';
  end if;
  if p_delivery_id is null or p_lease_token is null
    or p_expo_ticket_id is null or pg_catalog.length(p_expo_ticket_id) not between 1 and 200 then
    raise exception 'Delivery lease and Expo ticket ID are required';
  end if;

  update private.push_notification_deliveries
  set status = 'receipt_pending', expo_ticket_id = p_expo_ticket_id,
      ticket_accepted_at = v_now, receipt_available_at = v_now + interval '15 minutes',
      receipt_deadline_at = v_now + interval '24 hours', receipt_status = null,
      lease_token = null, lease_expires_at = null, updated_at = v_now,
      completed_at = null, last_error_code = null
  where id = p_delivery_id and status = 'processing' and lease_token = p_lease_token
    and lease_expires_at > v_now;
  get diagnostics v_updated = row_count;
  return v_updated = 1;
end;
$$;

create or replace function public.retry_push_notification_delivery(
  p_delivery_id uuid,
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
  v_now timestamptz := pg_catalog.clock_timestamp();
  v_state text;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Service role access required' using errcode = '42501';
  end if;
  if p_delivery_id is null or p_lease_token is null then
    raise exception 'Delivery and lease identifiers are required';
  end if;
  if p_retry_after_seconds is null or p_retry_after_seconds not between 1 and 86400 then
    raise exception 'Retry delay must be between 1 and 86400 seconds';
  end if;
  if p_error_code is null or p_error_code !~ '^[A-Za-z0-9_.-]{1,80}$' then
    raise exception 'A short, non-sensitive error code is required';
  end if;

  update private.push_notification_deliveries d
  set status = case when d.attempt_count >= d.max_attempts
                    then 'permanent_failure' else 'retry_scheduled' end,
      available_at = case when d.attempt_count >= d.max_attempts then d.available_at
                    else v_now + p_retry_after_seconds * interval '1 second' end,
      lease_token = null, lease_expires_at = null,
      expo_push_token_snapshot = case when d.attempt_count >= d.max_attempts
                                      then null else d.expo_push_token_snapshot end,
      completed_at = case when d.attempt_count >= d.max_attempts then v_now else null end,
      last_error_code = p_error_code, updated_at = v_now
  where d.id = p_delivery_id and d.status = 'processing' and d.lease_token = p_lease_token
    and d.lease_expires_at > v_now
  returning d.status into v_state;
  return v_state;
end;
$$;

create or replace function public.fail_push_notification_delivery(
  p_delivery_id uuid,
  p_lease_token uuid,
  p_error_code text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := pg_catalog.clock_timestamp();
  v_delivery private.push_notification_deliveries%rowtype;
  v_updated integer;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Service role access required' using errcode = '42501';
  end if;
  if p_delivery_id is null or p_lease_token is null then
    raise exception 'Delivery and lease identifiers are required';
  end if;
  if p_error_code is null or p_error_code !~ '^[A-Za-z0-9_.-]{1,80}$' then
    raise exception 'A short, non-sensitive error code is required';
  end if;

  select d.* into v_delivery
  from private.push_notification_deliveries d
  where d.id = p_delivery_id and d.status = 'processing'
    and d.lease_token = p_lease_token and d.lease_expires_at > v_now
  for update;
  if not found then return false; end if;

  if p_error_code = 'DeviceNotRegistered' then
    update public.user_push_tokens t
    set is_active = false, updated_at = v_now
    where t.id = v_delivery.push_token_id
      and t.user_id = v_delivery.recipient_user_id
      and t.expo_push_token = v_delivery.expo_push_token_snapshot and t.is_active = true;
  end if;

  update private.push_notification_deliveries d
  set status = 'permanent_failure', lease_token = null, lease_expires_at = null,
      completed_at = v_now, last_error_code = p_error_code, updated_at = v_now,
      expo_push_token_snapshot = null
  where d.id = p_delivery_id and d.status = 'processing'
    and d.lease_token = p_lease_token and d.lease_expires_at > v_now;
  get diagnostics v_updated = row_count;
  return v_updated = 1;
end;
$$;

create or replace function public.claim_push_notification_receipts(
  p_batch_size integer default 500,
  p_lease_seconds integer default 120
)
returns table (
  delivery_id uuid,
  expo_ticket_id text,
  receipt_attempt_number integer,
  receipt_lease_token uuid,
  receipt_lease_expires_at timestamptz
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
  if p_batch_size is null or p_batch_size not between 1 and 1000 then
    raise exception 'Batch size must be between 1 and 1000';
  end if;
  if p_lease_seconds is null or p_lease_seconds not between 30 and 900 then
    raise exception 'Lease duration must be between 30 and 900 seconds';
  end if;

  update private.push_notification_deliveries d
  set status = 'receipt_unavailable', receipt_status = 'expired',
      receipt_lease_token = null, receipt_lease_expires_at = null,
      receipt_checked_at = v_now, completed_at = v_now, updated_at = v_now,
      expo_push_token_snapshot = null,
      last_error_code = coalesce(d.last_error_code, 'receipt_window_expired')
  where d.status = 'receipt_pending' and d.receipt_deadline_at <= v_now
    and (d.receipt_lease_token is null or d.receipt_lease_expires_at <= v_now);

  update private.push_notification_deliveries d
  set status = 'receipt_unavailable', receipt_status = 'expired',
      receipt_lease_token = null, receipt_lease_expires_at = null,
      receipt_checked_at = v_now, completed_at = v_now, updated_at = v_now,
      expo_push_token_snapshot = null,
      last_error_code = coalesce(d.last_error_code, 'receipt_attempts_exhausted')
  where d.status = 'receipt_pending' and d.receipt_attempt_count >= d.max_receipt_attempts
    and (d.receipt_lease_token is null or d.receipt_lease_expires_at <= v_now);

  return query
  with candidates as (
    select d.id
    from private.push_notification_deliveries d
    where d.status = 'receipt_pending' and d.receipt_available_at <= v_now
      and d.receipt_deadline_at > v_now
      and d.receipt_attempt_count < d.max_receipt_attempts
      and (d.receipt_lease_token is null or d.receipt_lease_expires_at <= v_now)
    order by d.receipt_available_at, d.created_at, d.id
    for update of d skip locked
    limit p_batch_size
  ), claimed as (
    update private.push_notification_deliveries d
    set receipt_attempt_count = d.receipt_attempt_count + 1,
        receipt_lease_token = pg_catalog.gen_random_uuid(),
        receipt_lease_expires_at = v_now + p_lease_seconds * interval '1 second',
        updated_at = v_now
    from candidates c where d.id = c.id
    returning d.id, d.expo_ticket_id, d.receipt_attempt_count,
      d.receipt_lease_token, d.receipt_lease_expires_at
  )
  select c.id, c.expo_ticket_id, c.receipt_attempt_count,
    c.receipt_lease_token, c.receipt_lease_expires_at from claimed c;
end;
$$;

create or replace function public.record_push_notification_receipt(
  p_delivery_id uuid,
  p_receipt_lease_token uuid,
  p_outcome text,
  p_error_code text default null
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := pg_catalog.clock_timestamp();
  v_delivery private.push_notification_deliveries%rowtype;
  v_state text;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Service role access required' using errcode = '42501';
  end if;
  if p_delivery_id is null or p_receipt_lease_token is null then
    raise exception 'Delivery and receipt lease identifiers are required';
  end if;
  if p_outcome is null or p_outcome not in ('ok', 'device_not_registered', 'permanent_failure') then
    raise exception 'Unsupported receipt outcome';
  end if;
  if p_error_code is not null and p_error_code !~ '^[A-Za-z0-9_.-]{1,80}$' then
    raise exception 'A short, non-sensitive error code is required';
  end if;

  select d.* into v_delivery from private.push_notification_deliveries d
  where d.id = p_delivery_id and d.status = 'receipt_pending'
    and d.receipt_lease_token = p_receipt_lease_token
    and d.receipt_lease_expires_at > v_now
  for update;
  if not found then return null; end if;

  if p_outcome = 'ok' then
    update private.push_notification_deliveries d
    set status = 'provider_accepted', receipt_status = 'ok', receipt_checked_at = v_now,
        receipt_lease_token = null, receipt_lease_expires_at = null,
        completed_at = v_now, updated_at = v_now, last_error_code = null,
        expo_push_token_snapshot = null
    where d.id = p_delivery_id returning d.status into v_state;
  else
    update private.push_notification_deliveries d
    set status = 'permanent_failure', receipt_status = 'error', receipt_checked_at = v_now,
        receipt_lease_token = null, receipt_lease_expires_at = null,
        completed_at = v_now, updated_at = v_now,
        last_error_code = coalesce(p_error_code,
          case when p_outcome = 'device_not_registered' then 'DeviceNotRegistered'
            else 'expo_receipt_permanent_failure' end),
        expo_push_token_snapshot = null
    where d.id = p_delivery_id returning d.status into v_state;

    if p_outcome = 'device_not_registered' then
      update public.user_push_tokens t
      set is_active = false, updated_at = v_now
      where t.id = v_delivery.push_token_id
        and t.user_id = v_delivery.recipient_user_id
        and t.expo_push_token = v_delivery.expo_push_token_snapshot
        and t.is_active = true;
    end if;
  end if;
  return v_state;
end;
$$;

create or replace function public.retry_push_notification_receipt(
  p_delivery_id uuid,
  p_receipt_lease_token uuid,
  p_retry_after_seconds integer,
  p_error_code text default 'receipt_not_available'
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := pg_catalog.clock_timestamp();
  v_state text;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Service role access required' using errcode = '42501';
  end if;
  if p_delivery_id is null or p_receipt_lease_token is null then
    raise exception 'Delivery and receipt lease identifiers are required';
  end if;
  if p_retry_after_seconds is null or p_retry_after_seconds not between 1 and 86400 then
    raise exception 'Receipt retry delay must be between 1 and 86400 seconds';
  end if;
  if p_error_code is null or p_error_code !~ '^[A-Za-z0-9_.-]{1,80}$' then
    raise exception 'A short, non-sensitive error code is required';
  end if;

  update private.push_notification_deliveries d
  set status = case
        when d.receipt_deadline_at <= v_now
          or d.receipt_attempt_count >= d.max_receipt_attempts then 'receipt_unavailable'
        else 'receipt_pending' end,
      receipt_status = case
        when d.receipt_deadline_at <= v_now
          or d.receipt_attempt_count >= d.max_receipt_attempts then 'expired'
        else 'missing' end,
      receipt_available_at = case
        when d.receipt_deadline_at <= v_now
          or d.receipt_attempt_count >= d.max_receipt_attempts then d.receipt_available_at
        else v_now + p_retry_after_seconds * interval '1 second' end,
      receipt_lease_token = null, receipt_lease_expires_at = null,
      receipt_checked_at = v_now,
      completed_at = case
        when d.receipt_deadline_at <= v_now
          or d.receipt_attempt_count >= d.max_receipt_attempts then v_now
        else null end,
      expo_push_token_snapshot = case
        when d.receipt_deadline_at <= v_now
          or d.receipt_attempt_count >= d.max_receipt_attempts then null
        else d.expo_push_token_snapshot end,
      last_error_code = p_error_code, updated_at = v_now
  where d.id = p_delivery_id and d.status = 'receipt_pending'
    and d.receipt_lease_token = p_receipt_lease_token
    and d.receipt_lease_expires_at > v_now
  returning d.status into v_state;
  return v_state;
end;
$$;

create or replace function public.finalize_push_notification_dispatch(
  p_job_id uuid,
  p_job_lease_token uuid
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := pg_catalog.clock_timestamp();
  v_materialized_at timestamptz;
  v_updated integer;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Service role access required' using errcode = '42501';
  end if;
  if p_job_id is null or p_job_lease_token is null then
    raise exception 'Job and lease identifiers are required';
  end if;
  -- Lock the parent before checking the marker. Materialization takes the
  -- same lock, so an empty fan-out cannot be finalized before it is recorded.
  select o.deliveries_materialized_at into v_materialized_at
  from private.push_notification_outbox o
  where o.id = p_job_id and o.state = 'processing'
    and o.lease_token = p_job_lease_token and o.lease_expires_at > v_now
  for update;
  if not found or v_materialized_at is null then return false; end if;

  -- The outbox is the durable fan-out queue. Once its per-device rows have
  -- been materialized, independent delivery workers own send/receipt retries.
  update private.push_notification_outbox o
  set state = 'completed', lease_token = null, lease_expires_at = null,
      completed_at = v_now, failed_at = null, updated_at = v_now,
      last_error_code = null
  where o.id = p_job_id and o.state = 'processing'
    and o.lease_token = p_job_lease_token and o.lease_expires_at > v_now;
  get diagnostics v_updated = row_count;
  return v_updated = 1;
end;
$$;

alter function public.materialize_push_notification_deliveries(uuid, uuid, integer) owner to postgres;
alter function public.claim_push_notification_deliveries(integer, integer, integer) owner to postgres;
alter function public.record_push_delivery_ticket(uuid, uuid, text) owner to postgres;
alter function public.retry_push_notification_delivery(uuid, uuid, integer, text) owner to postgres;
alter function public.fail_push_notification_delivery(uuid, uuid, text) owner to postgres;
alter function public.claim_push_notification_receipts(integer, integer) owner to postgres;
alter function public.record_push_notification_receipt(uuid, uuid, text, text) owner to postgres;
alter function public.retry_push_notification_receipt(uuid, uuid, integer, text) owner to postgres;
alter function public.finalize_push_notification_dispatch(uuid, uuid) owner to postgres;

revoke all on function public.materialize_push_notification_deliveries(uuid, uuid, integer) from public, anon, authenticated, service_role;
revoke all on function public.claim_push_notification_deliveries(integer, integer, integer) from public, anon, authenticated, service_role;
revoke all on function public.record_push_delivery_ticket(uuid, uuid, text) from public, anon, authenticated, service_role;
revoke all on function public.retry_push_notification_delivery(uuid, uuid, integer, text) from public, anon, authenticated, service_role;
revoke all on function public.fail_push_notification_delivery(uuid, uuid, text) from public, anon, authenticated, service_role;
revoke all on function public.claim_push_notification_receipts(integer, integer) from public, anon, authenticated, service_role;
revoke all on function public.record_push_notification_receipt(uuid, uuid, text, text) from public, anon, authenticated, service_role;
revoke all on function public.retry_push_notification_receipt(uuid, uuid, integer, text) from public, anon, authenticated, service_role;
revoke all on function public.finalize_push_notification_dispatch(uuid, uuid) from public, anon, authenticated, service_role;

grant usage on schema public to service_role;
grant execute on function public.materialize_push_notification_deliveries(uuid, uuid, integer) to service_role;
grant execute on function public.claim_push_notification_deliveries(integer, integer, integer) to service_role;
grant execute on function public.record_push_delivery_ticket(uuid, uuid, text) to service_role;
grant execute on function public.retry_push_notification_delivery(uuid, uuid, integer, text) to service_role;
grant execute on function public.fail_push_notification_delivery(uuid, uuid, text) to service_role;
grant execute on function public.claim_push_notification_receipts(integer, integer) to service_role;
grant execute on function public.record_push_notification_receipt(uuid, uuid, text, text) to service_role;
grant execute on function public.retry_push_notification_receipt(uuid, uuid, integer, text) to service_role;
grant execute on function public.finalize_push_notification_dispatch(uuid, uuid) to service_role;
