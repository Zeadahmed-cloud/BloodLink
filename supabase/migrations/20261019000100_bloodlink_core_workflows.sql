-- Additional atomic operations required by the mobile inventory and request flows.
-- Apply only after reviewing the migration against the deployed core schema.

create or replace function public.add_blood_inventory(
  p_hospital_id uuid,
  p_blood_group public.blood_group,
  p_units integer,
  p_note text default null
) returns public.blood_inventory
language plpgsql security definer set search_path = '' as $$
declare
  v_item public.blood_inventory;
begin
  if auth.uid() is null or not private.has_active_hospital(p_hospital_id) then
    raise exception 'Authorized hospital inventory access required';
  end if;
  if p_blood_group is null or p_units is null or p_units <= 0 then
    raise exception 'Choose a blood group and enter a positive unit quantity';
  end if;

  insert into public.blood_inventory (hospital_id, blood_group, units)
  values (p_hospital_id, p_blood_group, 0)
  on conflict (hospital_id, blood_group) do nothing;

  select i.* into v_item
  from public.blood_inventory i
  where i.hospital_id = p_hospital_id and i.blood_group = p_blood_group
  for update;
  if v_item.id is null then
    raise exception 'Inventory record could not be created';
  end if;
  if p_units > 2147483647 - v_item.units then
    raise exception 'Inventory quantity exceeds the supported range';
  end if;

  update public.blood_inventory
  set units = units + p_units
  where id = v_item.id
  returning * into v_item;

  insert into public.inventory_transactions (inventory_id, actor_id, action, unit_delta, note)
  values (v_item.id, auth.uid(), 'add', p_units, left(p_note, 1000));
  return v_item;
end;
$$;

create or replace function public.decline_accepted_blood_request(
  p_request_id uuid,
  p_note text default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_request public.blood_requests;
  v_reservation public.inventory_reservations;
  v_inventory public.blood_inventory;
begin
  select r.* into v_request
  from public.blood_requests r
  where r.id = p_request_id
  for update;
  if v_request.id is null or not private.has_active_hospital(v_request.hospital_id) then
    raise exception 'Authorized hospital request access required';
  end if;
  if v_request.status <> 'accepted' then
    raise exception 'Only accepted requests that are not fulfilled can be declined';
  end if;

  -- The core schema's partial unique index permits at most one active reservation
  -- per request; this row lock serializes release against the existing release RPC.
  select r.* into v_reservation
  from public.inventory_reservations r
  where r.request_id = p_request_id and r.status = 'reserved'
  for update;
  if v_reservation.id is not null then
    select i.* into v_inventory
    from public.blood_inventory i
    where i.id = v_reservation.inventory_id
    for update;
    if v_inventory.id is null
      or v_inventory.hospital_id is distinct from v_request.hospital_id
      or v_inventory.blood_group is distinct from v_request.blood_group
      or v_reservation.units is distinct from v_request.units then
      raise exception 'Reserved inventory record is inconsistent with the accepted request';
    end if;
    if v_reservation.units > 2147483647 - v_inventory.units then
      raise exception 'Released inventory quantity exceeds the supported range';
    end if;

    update public.blood_inventory
    set units = units + v_reservation.units
    where id = v_inventory.id;
    update public.inventory_reservations set status = 'released' where id = v_reservation.id;
    insert into public.inventory_transactions (inventory_id, actor_id, action, unit_delta, reservation_id, note)
    values (v_inventory.id, auth.uid(), 'release', v_reservation.units, v_reservation.id,
      left(coalesce(nullif(trim(p_note), ''), 'Reservation released because the facility declined the accepted request'), 1000));
  end if;

  update public.blood_requests set status = 'declined' where id = p_request_id;
  insert into public.request_status_history (request_id, from_status, to_status, actor_id, note)
  values (p_request_id, 'accepted', 'declined', auth.uid(), left(p_note, 1000));
  insert into public.notifications (user_id, title, body, related_request_id)
  select o.patient_id, 'Request declined', 'The facility could not complete the accepted request.', p_request_id
  from private.blood_request_owners o
  where o.request_id = p_request_id;
end;
$$;

revoke all on function public.add_blood_inventory(uuid, public.blood_group, integer, text) from public, anon;
revoke all on function public.decline_accepted_blood_request(uuid, text) from public, anon;
grant execute on function public.add_blood_inventory(uuid, public.blood_group, integer, text) to authenticated;
grant execute on function public.decline_accepted_blood_request(uuid, text) to authenticated;
