-- BloodLink Phase 3: least-privilege administrator review for hospital applications.
-- Apply only after the core and core-workflow migrations have been reviewed and approved.

-- A hospital applicant remains a hospital applicant even after rejection. Do not
-- rely on client-editable auth metadata alone to decide Patient account eligibility.
create or replace function public.activate_patient_account(p_display_name text default '')
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if exists (select 1 from public.hospital_verification_requests r where r.submitted_by = auth.uid())
    or exists (select 1 from public.hospital_staff_memberships m where m.user_id = auth.uid()) then
    raise exception 'An account with a hospital registration cannot be activated as a patient';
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

revoke all on function public.activate_patient_account(text) from public, anon;
grant execute on function public.activate_patient_account(text) to authenticated;
alter function public.activate_patient_account(text) owner to postgres;

-- One account submits one initial facility application. A rejected request is
-- retained for audit and must be resolved by an administrator before a new
-- registration is accepted, avoiding duplicate memberships for the same user.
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
  if not exists (select 1 from auth.users u
    where u.id = auth.uid() and lower(u.email) = lower(trim(coalesce(p_email, '')))) then
    raise exception 'Facility contact email must match the authenticated account';
  end if;
  if not exists (select 1 from public.user_profiles p where p.id = auth.uid() and p.role = 'pending') then
    raise exception 'Account is not eligible to submit hospital registration';
  end if;
  if exists (select 1 from public.hospital_verification_requests r where r.submitted_by = auth.uid())
    or exists (select 1 from public.hospital_staff_memberships m where m.user_id = auth.uid()) then
    raise exception 'A hospital application already exists for this account; contact the administrator';
  end if;

  insert into public.hospitals (name, license_number, address, email, phone)
  values (trim(p_name), trim(p_license_number), trim(p_address), lower(trim(p_email)), trim(p_phone))
  returning id into v_hospital_id;
  insert into public.hospital_staff_memberships (hospital_id, user_id)
    values (v_hospital_id, auth.uid());
  insert into public.hospital_verification_requests (hospital_id, submitted_by)
    values (v_hospital_id, auth.uid()) returning id into v_request_id;
  return v_request_id;
end;
$$;

revoke all on function public.submit_hospital_verification(text, text, text, text, text) from public, anon;
grant execute on function public.submit_hospital_verification(text, text, text, text, text) to authenticated;
alter function public.submit_hospital_verification(text, text, text, text, text) owner to postgres;

create or replace function public.list_pending_hospital_verifications()
returns table (
  request_id uuid,
  hospital_id uuid,
  hospital_name text,
  license_number text,
  address text,
  contact_email text,
  phone text,
  submitted_by uuid,
  applicant_name text,
  submitted_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not private.is_admin() then
    raise exception 'Administrator permission required';
  end if;

  return query
  select r.id, h.id, h.name, h.license_number, h.address, h.email, h.phone,
    r.submitted_by, p.display_name, r.created_at
  from public.hospital_verification_requests r
  join public.hospitals h on h.id = r.hospital_id
  join public.user_profiles p on p.id = r.submitted_by
  where r.status = 'pending' and r.submitted_by <> auth.uid()
  order by r.created_at asc;
end;
$$;

revoke all on function public.list_pending_hospital_verifications() from public, anon;
grant execute on function public.list_pending_hospital_verifications() to authenticated;
alter function public.list_pending_hospital_verifications() owner to postgres;

-- Keep the existing approval workflow and its transactional role/inventory updates,
-- while explicitly preventing an administrator from reviewing their own application.
create or replace function public.approve_hospital_verification(p_request_id uuid, p_approve boolean, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_hospital_id uuid; v_user_id uuid; v_note text;
begin
  if auth.uid() is null or not private.is_admin() then raise exception 'Administrator permission required'; end if;
  if p_approve is null then raise exception 'Approval decision is required'; end if;
  select r.hospital_id, r.submitted_by into v_hospital_id, v_user_id
  from public.hospital_verification_requests r where r.id = p_request_id and r.status = 'pending' for update;
  if v_hospital_id is null then raise exception 'Pending verification request not found'; end if;
  if v_user_id = auth.uid() then raise exception 'Administrators cannot review their own hospital application'; end if;
  if not exists (select 1 from public.user_profiles p where p.id = v_user_id and p.role = 'pending')
    or not exists (select 1 from public.hospital_staff_memberships m
      where m.hospital_id = v_hospital_id and m.user_id = v_user_id and m.membership_status = 'pending')
    or not exists (select 1 from public.hospitals h
      where h.id = v_hospital_id and h.verification_status = 'pending' and not h.is_listed) then
    raise exception 'Pending applicant profile or membership is inconsistent';
  end if;

  v_note := nullif(left(trim(coalesce(p_note, '')), 1000), '');
  update public.hospital_verification_requests
    set status = case when p_approve then 'approved'::public.verification_status else 'rejected'::public.verification_status end,
      reviewer_id = auth.uid(), review_note = v_note, reviewed_at = now()
    where id = p_request_id;
  update public.hospitals
    set verification_status = case when p_approve then 'approved'::public.verification_status else 'rejected'::public.verification_status end,
      is_listed = p_approve
    where id = v_hospital_id;
  update public.hospital_staff_memberships
    set membership_status = case when p_approve then 'approved'::public.verification_status else 'rejected'::public.verification_status end,
      approved_at = case when p_approve then now() else null end
    where hospital_id = v_hospital_id and user_id = v_user_id;

  if p_approve then
    update public.user_profiles set role = 'hospital_staff' where id = v_user_id and role = 'pending';
    if not found then raise exception 'Applicant role changed during review'; end if;
    insert into public.blood_inventory (hospital_id, blood_group, units)
      select v_hospital_id, group_value, 0
      from unnest(enum_range(null::public.blood_group)) as groups(group_value)
      on conflict (hospital_id, blood_group) do nothing;
  end if;

  insert into public.notifications (user_id, title, body)
  values (v_user_id,
    case when p_approve then 'Hospital application approved' else 'Hospital application rejected' end,
    case when p_approve then 'Your facility is approved. Sign in again or refresh verification to access the Hospital Dashboard.'
      else coalesce(v_note, 'Your facility application was not approved. Contact the BloodLink administrator for next steps.') end);
end;
$$;

revoke all on function public.approve_hospital_verification(uuid, boolean, text) from public, anon;
grant execute on function public.approve_hospital_verification(uuid, boolean, text) to authenticated;
alter function public.approve_hospital_verification(uuid, boolean, text) owner to postgres;
