-- BloodLink core schema. Review and apply only to the intended Supabase project.
-- Hospital access is granted only through an operator-approved membership.

create extension if not exists pgcrypto with schema extensions;
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated;

create type public.account_role as enum ('pending', 'patient', 'hospital_staff', 'admin');
create type public.verification_status as enum ('pending', 'approved', 'rejected');
create type public.request_status as enum ('submitted', 'accepted', 'declined', 'fulfilled', 'cancelled');
create type public.request_urgency as enum ('normal', 'urgent', 'emergency');
create type public.blood_group as enum ('A+', 'A-', 'B+', 'B-', 'O+', 'O-', 'AB+', 'AB-');
create type public.inventory_action as enum ('add', 'remove', 'adjust', 'reserve', 'release');

create table public.user_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role public.account_role not null default 'pending',
  display_name text not null default '',
  phone text,
  blood_group public.blood_group,
  location text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.hospitals (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  license_number text not null unique,
  address text not null,
  email text not null,
  phone text not null,
  verification_status public.verification_status not null default 'pending',
  is_listed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.hospital_staff_memberships (
  id uuid primary key default gen_random_uuid(),
  hospital_id uuid not null references public.hospitals(id) on delete cascade,
  user_id uuid not null references public.user_profiles(id) on delete cascade,
  membership_status public.verification_status not null default 'pending',
  created_at timestamptz not null default now(),
  approved_at timestamptz,
  unique (hospital_id, user_id)
);

create table public.hospital_verification_requests (
  id uuid primary key default gen_random_uuid(),
  hospital_id uuid not null unique references public.hospitals(id) on delete cascade,
  submitted_by uuid not null references public.user_profiles(id),
  status public.verification_status not null default 'pending',
  reviewer_id uuid references public.user_profiles(id),
  review_note text,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);
create unique index hospital_verification_one_pending_per_submitter_idx
  on public.hospital_verification_requests (submitted_by) where status = 'pending';

create table public.blood_requests (
  id uuid primary key default gen_random_uuid(),
  reference_code text not null unique default ('BL-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10))),
  hospital_id uuid not null references public.hospitals(id),
  blood_group public.blood_group not null,
  units integer not null check (units between 1 and 10),
  urgency public.request_urgency not null,
  needed_at timestamptz,
  status public.request_status not null default 'submitted',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index blood_requests_hospital_status_created_idx on public.blood_requests (hospital_id, status, created_at desc);

-- Ownership and patient-entered details are isolated from the hospital-facing queue.
create table private.blood_request_owners (
  request_id uuid primary key references public.blood_requests(id) on delete cascade,
  patient_id uuid not null references public.user_profiles(id) on delete cascade
);
create index blood_request_owners_patient_idx on private.blood_request_owners (patient_id, request_id);

create table public.blood_request_details (
  request_id uuid primary key references public.blood_requests(id) on delete cascade,
  owner_id uuid not null references public.user_profiles(id) on delete cascade,
  ward text,
  notes text,
  created_at timestamptz not null default now()
);

create table public.request_status_history (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.blood_requests(id) on delete cascade,
  from_status public.request_status,
  to_status public.request_status not null,
  actor_id uuid references public.user_profiles(id),
  note text,
  created_at timestamptz not null default now()
);
create index request_status_history_request_idx on public.request_status_history (request_id, created_at);

create table public.blood_inventory (
  id uuid primary key default gen_random_uuid(),
  hospital_id uuid not null references public.hospitals(id) on delete cascade,
  blood_group public.blood_group not null,
  units integer not null default 0 check (units >= 0),
  low_stock_threshold integer not null default 4 check (low_stock_threshold >= 0),
  updated_at timestamptz not null default now(),
  unique (hospital_id, blood_group)
);

create table public.inventory_reservations (
  id uuid primary key default gen_random_uuid(),
  inventory_id uuid not null references public.blood_inventory(id),
  request_id uuid not null references public.blood_requests(id),
  units integer not null check (units > 0),
  status text not null default 'reserved' check (status in ('reserved', 'released', 'fulfilled')),
  created_by uuid not null references public.user_profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index inventory_reservations_one_active_per_request
  on public.inventory_reservations (request_id) where status = 'reserved';

create table public.inventory_transactions (
  id uuid primary key default gen_random_uuid(),
  inventory_id uuid not null references public.blood_inventory(id),
  actor_id uuid not null references public.user_profiles(id),
  action public.inventory_action not null,
  unit_delta integer not null check (unit_delta <> 0),
  reservation_id uuid references public.inventory_reservations(id),
  note text,
  created_at timestamptz not null default now()
);
create index inventory_transactions_inventory_created_idx on public.inventory_transactions (inventory_id, created_at desc);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.user_profiles(id) on delete cascade,
  title text not null,
  body text not null,
  related_request_id uuid references public.blood_requests(id) on delete cascade,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user_created_idx on public.notifications (user_id, created_at desc);

create table public.medical_report_metadata (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.user_profiles(id) on delete cascade,
  storage_path text not null unique,
  request_id uuid references public.blood_requests(id) on delete set null,
  file_name text not null,
  mime_type text not null check (mime_type in ('application/pdf', 'image/jpeg', 'image/png')),
  size_bytes bigint not null check (size_bytes between 1 and 10485760),
  extraction_status text not null default 'unavailable' check (extraction_status in ('unavailable', 'pending', 'complete', 'failed')),
  created_at timestamptz not null default now()
);

create or replace function private.set_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger user_profiles_updated_at before update on public.user_profiles for each row execute function private.set_updated_at();
create trigger hospitals_updated_at before update on public.hospitals for each row execute function private.set_updated_at();
create trigger blood_requests_updated_at before update on public.blood_requests for each row execute function private.set_updated_at();
create trigger blood_inventory_updated_at before update on public.blood_inventory for each row execute function private.set_updated_at();
create trigger inventory_reservations_updated_at before update on public.inventory_reservations for each row execute function private.set_updated_at();

-- Auth metadata is intentionally ignored: every new account starts unprivileged.
create or replace function private.create_pending_profile()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.user_profiles (id, role, display_name)
  values (new.id, 'pending', coalesce(new.raw_user_meta_data ->> 'display_name', ''));
  return new;
end;
$$;
create trigger on_auth_user_created after insert on auth.users for each row execute function private.create_pending_profile();

create or replace function private.has_active_hospital(p_hospital_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.hospital_staff_memberships m
    join public.hospitals h on h.id = m.hospital_id
    join public.user_profiles p on p.id = m.user_id
    where m.hospital_id = p_hospital_id and m.user_id = (select auth.uid())
      and m.membership_status = 'approved' and h.verification_status = 'approved'
      and p.role = 'hospital_staff'
  );
$$;

create or replace function private.owns_request(p_request_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.blood_request_owners o
    where o.request_id = p_request_id and o.patient_id = (select auth.uid()));
$$;

create or replace function private.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.user_profiles p
    where p.id = (select auth.uid()) and p.role = 'admin');
$$;

revoke all on function private.set_updated_at() from public, anon, authenticated;
revoke all on function private.create_pending_profile() from public, anon, authenticated;
revoke all on function private.has_active_hospital(uuid) from public, anon;
revoke all on function private.owns_request(uuid) from public, anon;
revoke all on function private.is_admin() from public, anon;
grant execute on function private.has_active_hospital(uuid), private.owns_request(uuid), private.is_admin() to authenticated;

create or replace function public.activate_patient_account(p_display_name text default '')
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if exists (select 1 from public.hospital_verification_requests r where r.submitted_by = auth.uid() and r.status = 'pending') then
    raise exception 'An account with a hospital verification request cannot be activated as a patient';
  end if;
  if exists (select 1 from auth.users u where u.id = auth.uid() and u.raw_user_meta_data ? 'bloodlink_registration') then
    raise exception 'Complete hospital registration through the hospital portal';
  end if;
  update public.user_profiles set role = 'patient', display_name = left(coalesce(nullif(trim(p_display_name), ''),
    (select u.raw_user_meta_data ->> 'display_name' from auth.users u where u.id = auth.uid()), ''), 120)
  where id = auth.uid() and role = 'pending';
  if not found then raise exception 'Account cannot be activated as a patient'; end if;
end;
$$;

create or replace function public.submit_hospital_verification(
  p_name text, p_license_number text, p_address text, p_email text, p_phone text
) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_hospital_id uuid; v_request_id uuid;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if length(trim(coalesce(p_name, ''))) not between 3 and 200
    or length(trim(coalesce(p_license_number, ''))) not between 3 and 100
    or length(trim(coalesce(p_address, ''))) not between 5 and 500
    or length(trim(coalesce(p_phone, ''))) not between 7 and 50 then
    raise exception 'Facility name, license, address, or phone is invalid';
  end if;
  if not exists (select 1 from auth.users u where u.id = auth.uid() and lower(u.email) = lower(trim(coalesce(p_email, '')))) then
    raise exception 'Facility contact email must match the authenticated account';
  end if;
  if not exists (select 1 from public.user_profiles p where p.id = auth.uid() and p.role = 'pending') then
    raise exception 'Account is not eligible to submit hospital registration';
  end if;
  if exists (select 1 from public.hospital_verification_requests r where r.submitted_by = auth.uid() and r.status = 'pending') then
    raise exception 'A facility verification request is already pending for this account';
  end if;
  insert into public.hospitals (name, license_number, address, email, phone)
  values (trim(p_name), trim(p_license_number), trim(p_address), lower(trim(p_email)), trim(p_phone))
  returning id into v_hospital_id;
  insert into public.hospital_staff_memberships (hospital_id, user_id) values (v_hospital_id, auth.uid());
  insert into public.hospital_verification_requests (hospital_id, submitted_by)
  values (v_hospital_id, auth.uid()) returning id into v_request_id;
  return v_request_id;
end;
$$;

create or replace function public.approve_hospital_verification(p_request_id uuid, p_approve boolean, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_hospital_id uuid; v_user_id uuid;
begin
  if not private.is_admin() then raise exception 'Administrator permission required'; end if;
  if p_approve is null then raise exception 'Approval decision is required'; end if;
  select r.hospital_id, r.submitted_by into v_hospital_id, v_user_id
  from public.hospital_verification_requests r where r.id = p_request_id and r.status = 'pending' for update;
  if v_hospital_id is null then raise exception 'Pending verification request not found'; end if;
  if not exists (select 1 from public.user_profiles p where p.id = v_user_id and p.role = 'pending')
    or not exists (select 1 from public.hospital_staff_memberships m
      where m.hospital_id = v_hospital_id and m.user_id = v_user_id and m.membership_status = 'pending') then
    raise exception 'Pending applicant profile or membership is inconsistent';
  end if;
  update public.hospital_verification_requests set status = case when p_approve then 'approved'::public.verification_status else 'rejected'::public.verification_status end,
    reviewer_id = auth.uid(), review_note = left(p_note, 1000), reviewed_at = now() where id = p_request_id;
  update public.hospitals set verification_status = case when p_approve then 'approved'::public.verification_status else 'rejected'::public.verification_status end,
    is_listed = p_approve where id = v_hospital_id;
  update public.hospital_staff_memberships set membership_status = case when p_approve then 'approved'::public.verification_status else 'rejected'::public.verification_status end,
    approved_at = case when p_approve then now() else null end where hospital_id = v_hospital_id and user_id = v_user_id;
  if p_approve then
    update public.user_profiles set role = 'hospital_staff' where id = v_user_id and role = 'pending';
    insert into public.blood_inventory (hospital_id, blood_group, units)
    select v_hospital_id, group_value, 0
      from unnest(enum_range(null::public.blood_group)) as groups(group_value)
      on conflict (hospital_id, blood_group) do nothing;
  end if;
end;
$$;

create or replace function public.update_hospital_profile(
  p_hospital_id uuid, p_name text, p_address text, p_email text, p_phone text
) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.has_active_hospital(p_hospital_id) then raise exception 'Approved hospital staff access required'; end if;
  update public.hospitals set name = left(trim(p_name), 200), address = left(trim(p_address), 500),
    email = lower(left(trim(p_email), 320)), phone = left(trim(p_phone), 50)
    where id = p_hospital_id and verification_status = 'approved';
  if not found then raise exception 'Approved facility not found'; end if;
end;
$$;

create or replace function public.create_blood_request(
  p_hospital_id uuid, p_blood_group public.blood_group, p_units integer,
  p_urgency public.request_urgency, p_needed_at timestamptz default null,
  p_ward text default null, p_notes text default null, p_report_id uuid default null
) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_request_id uuid;
begin
  if auth.uid() is null or not exists (select 1 from public.user_profiles p where p.id = auth.uid() and p.role = 'patient') then
    raise exception 'Patient account required';
  end if;
  if p_units not between 1 and 10 then raise exception 'Units must be between 1 and 10'; end if;
  if p_needed_at is not null and p_needed_at < now() then raise exception 'Required time cannot be in the past'; end if;
  if not exists (select 1 from public.hospitals h where h.id = p_hospital_id and h.verification_status = 'approved' and h.is_listed) then
    raise exception 'Choose an approved facility';
  end if;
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

create or replace function public.cancel_blood_request(p_request_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_status public.request_status;
begin
  if not private.owns_request(p_request_id) then raise exception 'Request not found'; end if;
  select r.status into v_status from public.blood_requests r where r.id = p_request_id for update;
  if v_status <> 'submitted' then raise exception 'Only submitted requests can be cancelled'; end if;
  update public.blood_requests set status = 'cancelled' where id = p_request_id;
  insert into public.request_status_history (request_id, from_status, to_status, actor_id, note)
  values (p_request_id, v_status, 'cancelled', auth.uid(), 'Cancelled by patient');
  insert into public.notifications (user_id, title, body, related_request_id)
  select m.user_id, 'Request cancelled', 'A request routed to your facility was cancelled by its owner.', p_request_id
    from public.hospital_staff_memberships m
    join public.hospitals h on h.id = m.hospital_id
    join public.user_profiles p on p.id = m.user_id
    join public.blood_requests r on r.hospital_id = h.id
    where r.id = p_request_id and m.membership_status = 'approved'
      and h.verification_status = 'approved' and p.role = 'hospital_staff';
end;
$$;

create or replace function public.respond_to_blood_request(p_request_id uuid, p_accept boolean, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_status public.request_status; v_hospital_id uuid;
begin
  if p_accept is null then raise exception 'Request decision is required'; end if;
  select r.status, r.hospital_id into v_status, v_hospital_id from public.blood_requests r where r.id = p_request_id for update;
  if v_hospital_id is null or not private.has_active_hospital(v_hospital_id) then raise exception 'Authorized hospital request access required'; end if;
  if v_status <> 'submitted' then raise exception 'Request has already been handled'; end if;
  update public.blood_requests set status = case when p_accept then 'accepted'::public.request_status else 'declined'::public.request_status end where id = p_request_id;
  insert into public.request_status_history (request_id, from_status, to_status, actor_id, note)
  values (p_request_id, v_status, case when p_accept then 'accepted'::public.request_status else 'declined'::public.request_status end,
    auth.uid(), left(p_note, 1000));
  insert into public.notifications (user_id, title, body, related_request_id)
  select o.patient_id, case when p_accept then 'Request accepted' else 'Request declined' end,
    case when p_accept then 'The routed facility accepted your request.' else 'The routed facility declined your request.' end, p_request_id
    from private.blood_request_owners o where o.request_id = p_request_id;
end;
$$;

create or replace function public.change_blood_inventory(p_inventory_id uuid, p_action public.inventory_action, p_units integer, p_note text default null)
returns public.blood_inventory language plpgsql security definer set search_path = '' as $$
declare v_item public.blood_inventory; v_delta integer;
begin
  if p_action is null then raise exception 'Inventory operation is required'; end if;
  if p_units is null then raise exception 'Inventory quantity is required'; end if;
  if p_action not in ('add', 'remove', 'adjust') then raise exception 'Unsupported inventory operation'; end if;
  if (p_action = 'adjust' and p_units < 0) or (p_action <> 'adjust' and p_units <= 0) then
    raise exception 'Inventory quantity must be non-negative for adjustments and positive for unit changes';
  end if;
  select i.* into v_item from public.blood_inventory i where i.id = p_inventory_id for update;
  if v_item.id is null or not private.has_active_hospital(v_item.hospital_id) then raise exception 'Authorized hospital inventory access required'; end if;
  if p_action = 'add' then v_delta := p_units;
  elsif p_action = 'remove' then v_delta := -p_units;
  else v_delta := p_units - v_item.units;
  end if;
  if v_delta = 0 then return v_item; end if;
  if v_item.units + v_delta < 0 then raise exception 'Inventory cannot become negative'; end if;
  update public.blood_inventory set units = units + v_delta where id = p_inventory_id returning * into v_item;
  insert into public.inventory_transactions (inventory_id, actor_id, action, unit_delta, note)
  values (p_inventory_id, auth.uid(), p_action, v_delta, left(p_note, 1000));
  return v_item;
end;
$$;

create or replace function public.reserve_inventory_for_request(p_request_id uuid, p_units integer)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_request public.blood_requests; v_inventory public.blood_inventory; v_reservation_id uuid;
begin
  if p_units is null or p_units <= 0 then raise exception 'Units must be positive'; end if;
  select r.* into v_request from public.blood_requests r where r.id = p_request_id for update;
  if v_request.id is null or v_request.status <> 'accepted' or not private.has_active_hospital(v_request.hospital_id) then
    raise exception 'An authorized hospital must first accept this request';
  end if;
  if exists (select 1 from public.inventory_reservations r where r.request_id = p_request_id and r.status = 'reserved') then
    raise exception 'Request already has an active reservation';
  end if;
  if p_units <> v_request.units then raise exception 'Reserve the full requested quantity for this request'; end if;
  select i.* into v_inventory from public.blood_inventory i
    where i.hospital_id = v_request.hospital_id and i.blood_group = v_request.blood_group for update;
  if v_inventory.id is null or v_inventory.units < p_units then raise exception 'Insufficient inventory'; end if;
  update public.blood_inventory set units = units - p_units where id = v_inventory.id;
  insert into public.inventory_reservations (inventory_id, request_id, units, created_by)
  values (v_inventory.id, p_request_id, p_units, auth.uid()) returning id into v_reservation_id;
  insert into public.inventory_transactions (inventory_id, actor_id, action, unit_delta, reservation_id, note)
  values (v_inventory.id, auth.uid(), 'reserve', -p_units, v_reservation_id, 'Reserved for accepted request');
  return v_reservation_id;
end;
$$;

create or replace function public.release_inventory_reservation(p_reservation_id uuid, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_reservation public.inventory_reservations; v_inventory public.blood_inventory;
begin
  select r.* into v_reservation from public.inventory_reservations r where r.id = p_reservation_id for update;
  if v_reservation.id is null or v_reservation.status <> 'reserved' then raise exception 'Active reservation not found'; end if;
  select i.* into v_inventory from public.blood_inventory i where i.id = v_reservation.inventory_id for update;
  if not private.has_active_hospital(v_inventory.hospital_id) then raise exception 'Authorized hospital inventory access required'; end if;
  update public.blood_inventory set units = units + v_reservation.units where id = v_inventory.id;
  update public.inventory_reservations set status = 'released' where id = v_reservation.id;
  insert into public.inventory_transactions (inventory_id, actor_id, action, unit_delta, reservation_id, note)
  values (v_inventory.id, auth.uid(), 'release', v_reservation.units, v_reservation.id, left(p_note, 1000));
end;
$$;

create or replace function public.complete_blood_request(p_request_id uuid, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_request public.blood_requests;
begin
  select r.* into v_request from public.blood_requests r where r.id = p_request_id for update;
  if v_request.id is null or not private.has_active_hospital(v_request.hospital_id) then raise exception 'Authorized hospital request access required'; end if;
  if v_request.status <> 'accepted' then raise exception 'Only accepted requests can be completed'; end if;
  if not exists (select 1 from public.inventory_reservations r where r.request_id = p_request_id
    and r.status = 'reserved' and r.units = v_request.units) then
    raise exception 'Reserve the requested inventory before marking the request fulfilled';
  end if;
  update public.blood_requests set status = 'fulfilled' where id = p_request_id;
  update public.inventory_reservations set status = 'fulfilled' where request_id = p_request_id and status = 'reserved';
  insert into public.request_status_history (request_id, from_status, to_status, actor_id, note)
  values (p_request_id, v_request.status, 'fulfilled', auth.uid(), left(p_note, 1000));
  insert into public.notifications (user_id, title, body, related_request_id)
  select o.patient_id, 'Request marked fulfilled', 'The routed facility updated your request status.', p_request_id
    from private.blood_request_owners o where o.request_id = p_request_id;
end;
$$;

-- RLS is enabled on every exposed application table; direct writes are narrowly granted.
alter table public.user_profiles enable row level security;
alter table public.hospitals enable row level security;
alter table public.hospital_staff_memberships enable row level security;
alter table public.hospital_verification_requests enable row level security;
alter table public.blood_requests enable row level security;
alter table private.blood_request_owners enable row level security;
alter table public.blood_request_details enable row level security;
alter table public.request_status_history enable row level security;
alter table public.blood_inventory enable row level security;
alter table public.inventory_reservations enable row level security;
alter table public.inventory_transactions enable row level security;
alter table public.notifications enable row level security;
alter table public.medical_report_metadata enable row level security;

grant usage on schema public to authenticated;
revoke all on public.user_profiles, public.hospitals, public.hospital_staff_memberships,
  public.hospital_verification_requests, public.blood_requests, public.blood_request_details, public.request_status_history,
  public.blood_inventory, public.inventory_reservations, public.inventory_transactions,
  public.notifications, public.medical_report_metadata from public, anon, authenticated;
grant select on public.user_profiles, public.hospital_staff_memberships,
  public.hospital_verification_requests, public.blood_requests, public.blood_request_details, public.request_status_history,
  public.blood_inventory, public.inventory_reservations, public.inventory_transactions,
  public.notifications, public.medical_report_metadata to authenticated;
grant select (id, name, address, email, phone, verification_status, is_listed, created_at, updated_at)
  on public.hospitals to authenticated;
grant insert on public.medical_report_metadata to authenticated;
grant update (display_name, phone, blood_group, location) on public.user_profiles to authenticated;
grant update (read_at) on public.notifications to authenticated;

create policy profile_read_self on public.user_profiles for select to authenticated using (id = (select auth.uid()));
create policy profile_update_self_safe_columns on public.user_profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
create policy hospitals_list_verified on public.hospitals for select to authenticated
  using ((is_listed and verification_status = 'approved') or private.has_active_hospital(id));
create policy membership_read_self_or_admin on public.hospital_staff_memberships for select to authenticated
  using (user_id = (select auth.uid()) or private.is_admin());
create policy verification_read_submitter_or_admin on public.hospital_verification_requests for select to authenticated
  using (submitted_by = (select auth.uid()) or private.is_admin());
create policy requests_read_owner_or_routed_staff on public.blood_requests for select to authenticated
  using (private.owns_request(id) or private.has_active_hospital(hospital_id));
create policy request_owners_read_self on private.blood_request_owners for select to authenticated using (patient_id = (select auth.uid()));
create policy request_details_read_self on public.blood_request_details for select to authenticated using (owner_id = (select auth.uid()));
create policy request_history_read_owner_or_routed_staff on public.request_status_history for select to authenticated
  using (private.owns_request(request_id) or exists (select 1 from public.blood_requests r where r.id = request_id and private.has_active_hospital(r.hospital_id)));
create policy inventory_read_authorized_hospital on public.blood_inventory for select to authenticated using (private.has_active_hospital(hospital_id));
create policy reservations_read_authorized_hospital_or_owner on public.inventory_reservations for select to authenticated
  using (private.owns_request(request_id) or exists (select 1 from public.blood_inventory i where i.id = inventory_id and private.has_active_hospital(i.hospital_id)));
create policy inventory_transactions_read_authorized_hospital on public.inventory_transactions for select to authenticated
  using (exists (select 1 from public.blood_inventory i where i.id = inventory_id and private.has_active_hospital(i.hospital_id)));
create policy notifications_read_self on public.notifications for select to authenticated using (user_id = (select auth.uid()));
create policy notifications_update_self on public.notifications for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy reports_read_self on public.medical_report_metadata for select to authenticated using (owner_id = (select auth.uid()));
create policy reports_insert_self on public.medical_report_metadata for insert to authenticated
  with check (owner_id = (select auth.uid()) and storage_path like ((select auth.uid())::text || '/%')
    and (request_id is null or private.owns_request(request_id)));
create policy reports_delete_self on public.medical_report_metadata for delete to authenticated using (owner_id = (select auth.uid()));

revoke all on public.user_profiles, public.hospitals, public.hospital_staff_memberships,
  public.hospital_verification_requests, public.blood_requests, public.blood_request_details, public.request_status_history,
  public.blood_inventory, public.inventory_reservations, public.inventory_transactions,
  public.notifications, public.medical_report_metadata from public, anon;
revoke insert, delete on public.user_profiles from authenticated;
revoke insert, update, delete on public.hospitals, public.hospital_staff_memberships,
  public.hospital_verification_requests, public.blood_requests, public.request_status_history,
  public.blood_inventory, public.inventory_reservations, public.inventory_transactions from authenticated;
revoke delete on public.notifications from authenticated;
revoke all on private.blood_request_owners from public, anon, authenticated;

revoke execute on function public.activate_patient_account(text), public.submit_hospital_verification(text,text,text,text,text),
  public.create_blood_request(uuid,public.blood_group,integer,public.request_urgency,timestamptz,text,text,uuid),
  public.cancel_blood_request(uuid), public.respond_to_blood_request(uuid,boolean,text),
  public.change_blood_inventory(uuid,public.inventory_action,integer,text),
  public.reserve_inventory_for_request(uuid,integer), public.release_inventory_reservation(uuid,text),
  public.complete_blood_request(uuid,text), public.update_hospital_profile(uuid,text,text,text,text),
  public.approve_hospital_verification(uuid,boolean,text) from public, anon;
grant execute on function public.activate_patient_account(text), public.submit_hospital_verification(text,text,text,text,text),
  public.create_blood_request(uuid,public.blood_group,integer,public.request_urgency,timestamptz,text,text,uuid),
  public.cancel_blood_request(uuid), public.respond_to_blood_request(uuid,boolean,text),
  public.change_blood_inventory(uuid,public.inventory_action,integer,text),
  public.reserve_inventory_for_request(uuid,integer), public.release_inventory_reservation(uuid,text),
  public.complete_blood_request(uuid,text), public.update_hospital_profile(uuid,text,text,text,text) to authenticated;
grant execute on function public.approve_hospital_verification(uuid,boolean,text) to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('medical-reports', 'medical-reports', false, 10485760, array['application/pdf','image/jpeg','image/png'])
on conflict (id) do update set public = false, file_size_limit = 10485760,
  allowed_mime_types = array['application/pdf','image/jpeg','image/png'];

create policy medical_reports_object_read_self on storage.objects for select to authenticated
  using (bucket_id = 'medical-reports' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy medical_reports_object_insert_self on storage.objects for insert to authenticated
  with check (bucket_id = 'medical-reports' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy medical_reports_object_delete_self on storage.objects for delete to authenticated
  using (bucket_id = 'medical-reports' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- Add broadcasts only when the standard Supabase publication is available.
do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['blood_requests','request_status_history','blood_inventory','notifications'] loop
      if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end;
$$;
