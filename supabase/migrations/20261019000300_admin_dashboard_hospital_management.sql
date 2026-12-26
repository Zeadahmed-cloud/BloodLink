-- Phase 3.5: admin-only aggregates and auditable hospital access suspension.
-- Apply only after confirming the core and hospital verification migrations are deployed.

create type public.hospital_access_state as enum ('active', 'suspended');
create type public.hospital_access_action as enum ('suspended', 'reactivated');

alter table public.hospitals
  add column access_state public.hospital_access_state not null default 'active';

create table public.hospital_access_events (
  id uuid primary key default gen_random_uuid(),
  hospital_id uuid not null references public.hospitals(id) on delete restrict,
  actor_id uuid not null references public.user_profiles(id) on delete restrict,
  action public.hospital_access_action not null,
  reason text,
  created_at timestamptz not null default now()
);
create index hospital_access_events_hospital_created_idx
  on public.hospital_access_events (hospital_id, created_at desc);
alter table public.hospital_access_events enable row level security;
revoke all on public.hospital_access_events from public, anon, authenticated;

-- Central authorization helper is used by hospital RLS policies and existing
-- request, inventory, reservation, profile, and fulfillment RPCs.
create or replace function private.has_active_hospital(p_hospital_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.hospital_staff_memberships m
    join public.hospitals h on h.id = m.hospital_id
    join public.user_profiles p on p.id = m.user_id
    where m.hospital_id = p_hospital_id and m.user_id = (select auth.uid())
      and m.membership_status = 'approved' and h.verification_status = 'approved'
      and h.access_state = 'active' and p.role = 'hospital_staff'
  );
$$;
revoke all on function private.has_active_hospital(uuid) from public, anon;
grant execute on function private.has_active_hospital(uuid) to authenticated;
alter function private.has_active_hospital(uuid) owner to postgres;

drop policy hospitals_list_verified on public.hospitals;
create policy hospitals_list_verified on public.hospitals for select to authenticated
  using ((is_listed and verification_status = 'approved' and access_state = 'active')
    or private.has_active_hospital(id));

-- Keep patient routing in sync with suspension. Lock the hospital row so a
-- concurrent suspension and request creation serialize at a clear boundary.
create or replace function public.create_blood_request(
  p_hospital_id uuid, p_blood_group public.blood_group, p_units integer,
  p_urgency public.request_urgency, p_needed_at timestamptz default null,
  p_ward text default null, p_notes text default null, p_report_id uuid default null
) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_request_id uuid;
begin
  if auth.uid() is null or not exists (
    select 1 from public.user_profiles p where p.id = auth.uid() and p.role = 'patient'
  ) then
    raise exception 'Patient account required';
  end if;
  if p_units not between 1 and 10 then raise exception 'Units must be between 1 and 10'; end if;
  if p_needed_at is not null and p_needed_at < now() then raise exception 'Required time cannot be in the past'; end if;

  perform 1 from public.hospitals h
    where h.id = p_hospital_id and h.verification_status = 'approved'
      and h.is_listed and h.access_state = 'active'
    for share;
  if not found then raise exception 'Choose an approved active facility'; end if;

  if p_report_id is not null and not exists (select 1 from public.medical_report_metadata m
    where m.id = p_report_id and m.owner_id = auth.uid() and m.request_id is null) then
    raise exception 'Attached report was not found in this account';
  end if;
  insert into public.blood_requests (hospital_id, blood_group, units, urgency, needed_at)
  values (p_hospital_id, p_blood_group, p_units, p_urgency, p_needed_at) returning id into v_request_id;
  insert into private.blood_request_owners (request_id, patient_id) values (v_request_id, auth.uid());
  insert into public.blood_request_details (request_id, owner_id, ward, notes)
  values (v_request_id, auth.uid(), left(p_ward, 250), left(p_notes, 2000));
  if p_report_id is not null then
    update public.medical_report_metadata set request_id = v_request_id
      where id = p_report_id and owner_id = auth.uid() and request_id is null;
    if not found then raise exception 'Attached report could not be linked to this request'; end if;
  end if;
  insert into public.request_status_history (request_id, to_status, actor_id, note)
  values (v_request_id, 'submitted', auth.uid(), 'Request created');
  insert into public.notifications (user_id, title, body, related_request_id)
  select m.user_id, 'New blood request', 'A request routed to your approved facility is available for review.', v_request_id
    from public.hospital_staff_memberships m
    join public.user_profiles p on p.id = m.user_id
    where m.hospital_id = p_hospital_id and m.membership_status = 'approved' and p.role = 'hospital_staff';
  return v_request_id;
end;
$$;
alter function public.create_blood_request(uuid, public.blood_group, integer, public.request_urgency, timestamptz, text, text, uuid) owner to postgres;
revoke all on function public.create_blood_request(uuid, public.blood_group, integer, public.request_urgency, timestamptz, text, text, uuid) from public, anon;
grant execute on function public.create_blood_request(uuid, public.blood_group, integer, public.request_urgency, timestamptz, text, text, uuid) to authenticated;

create function public.get_admin_dashboard_stats()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or not private.is_admin() then
    raise exception 'Administrator permission required';
  end if;
  return jsonb_build_object(
    'total_hospitals', (select count(*) from public.hospitals),
    'approved_hospitals', (select count(*) from public.hospitals where verification_status = 'approved'),
    'pending_hospitals', (select count(*) from public.hospitals where verification_status = 'pending'),
    'rejected_hospitals', (select count(*) from public.hospitals where verification_status = 'rejected'),
    'suspended_hospitals', (select count(*) from public.hospitals where access_state = 'suspended'),
    'total_patients', (select count(*) from public.user_profiles where role = 'patient'),
    'total_blood_requests', (select count(*) from public.blood_requests),
    'active_blood_requests', (select count(*) from public.blood_requests where status in ('submitted', 'accepted')),
    'fulfilled_blood_requests', (select count(*) from public.blood_requests where status = 'fulfilled')
  );
end;
$$;

-- Returns facility contact/verification data and operational counts only.
-- No request rows, patient details, or inventory quantities are exposed.
create function public.list_admin_hospitals()
returns table (
  id uuid, name text, license_number text, address text, email text, phone text,
  verification_status public.verification_status, access_state public.hospital_access_state,
  created_at timestamptz, accepted_request_count bigint, active_reserved_units bigint
) language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or not private.is_admin() then
    raise exception 'Administrator permission required';
  end if;
  return query
    select h.id, h.name, h.license_number, h.address, h.email, h.phone,
      h.verification_status, h.access_state, h.created_at,
      (select count(*) from public.blood_requests r where r.hospital_id = h.id and r.status = 'accepted'),
      (select coalesce(sum(ir.units), 0)::bigint
        from public.inventory_reservations ir
        join public.blood_inventory bi on bi.id = ir.inventory_id
        where bi.hospital_id = h.id and ir.status = 'reserved')
    from public.hospitals h order by h.created_at desc, h.name;
end;
$$;

create function public.list_hospital_access_events(p_hospital_id uuid)
returns table (id uuid, action public.hospital_access_action, reason text, created_at timestamptz, actor_name text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or not private.is_admin() then
    raise exception 'Administrator permission required';
  end if;
  return query
    select e.id, e.action, e.reason, e.created_at, coalesce(nullif(p.display_name, ''), 'Administrator')
    from public.hospital_access_events e
    join public.user_profiles p on p.id = e.actor_id
    where e.hospital_id = p_hospital_id order by e.created_at desc;
end;
$$;

create function public.set_hospital_access_state(
  p_hospital_id uuid, p_action text, p_reason text default null
) returns void language plpgsql security definer set search_path = '' as $$
declare v_state public.hospital_access_state; v_action public.hospital_access_action; v_reason text;
begin
  if auth.uid() is null or not private.is_admin() then
    raise exception 'Administrator permission required';
  end if;
  if p_action is null or p_action not in ('suspend', 'reactivate') then raise exception 'Unsupported access state action'; end if;
  if length(coalesce(p_reason, '')) > 1000 then raise exception 'Reason must be 1000 characters or fewer'; end if;
  v_reason := nullif(trim(coalesce(p_reason, '')), '');

  select h.access_state into v_state from public.hospitals h
    where h.id = p_hospital_id and h.verification_status = 'approved' for update;
  if not found then raise exception 'Only an approved hospital can be suspended or reactivated'; end if;

  if p_action = 'suspend' then
    if v_state <> 'active' then raise exception 'Hospital is not currently active'; end if;
    v_action := 'suspended';
    update public.hospitals set access_state = 'suspended' where id = p_hospital_id;
  else
    if v_state <> 'suspended' then raise exception 'Only a suspended, previously approved hospital can be reactivated'; end if;
    v_action := 'reactivated';
    update public.hospitals set access_state = 'active' where id = p_hospital_id;
  end if;

  insert into public.hospital_access_events (hospital_id, actor_id, action, reason)
  values (p_hospital_id, auth.uid(), v_action, v_reason);
  -- Accepted requests and active reservations are deliberately preserved.
  -- This transition never edits blood requests, reservations, or inventory.
end;
$$;

alter function public.get_admin_dashboard_stats() owner to postgres;
alter function public.list_admin_hospitals() owner to postgres;
alter function public.list_hospital_access_events(uuid) owner to postgres;
alter function public.set_hospital_access_state(uuid, text, text) owner to postgres;
revoke all on function public.get_admin_dashboard_stats() from public, anon;
revoke all on function public.list_admin_hospitals() from public, anon;
revoke all on function public.list_hospital_access_events(uuid) from public, anon;
revoke all on function public.set_hospital_access_state(uuid, text, text) from public, anon;
grant execute on function public.get_admin_dashboard_stats() to authenticated;
grant execute on function public.list_admin_hospitals() to authenticated;
grant execute on function public.list_hospital_access_events(uuid) to authenticated;
grant execute on function public.set_hospital_access_state(uuid, text, text) to authenticated;
