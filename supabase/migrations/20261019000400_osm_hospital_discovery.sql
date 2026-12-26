-- Phase 4: offline-imported OpenStreetMap hospital index.
-- PostGIS must be enabled manually in Supabase in the `extensions` schema first.
-- This migration intentionally does not install/relocate extensions or touch
-- BloodLink partner, patient, request, inventory, or notification data.

do $$
declare v_schema text;
begin
  select n.nspname into v_schema
  from pg_catalog.pg_extension e
  join pg_catalog.pg_namespace n on n.oid = e.extnamespace
  where e.extname = 'postgis';

  if v_schema is null then
    raise exception 'PostGIS is not enabled. Enable PostGIS in Supabase Database > Extensions, using the extensions schema, then apply this migration.';
  end if;
  if v_schema <> 'extensions' then
    raise exception 'PostGIS is installed in schema %. This migration requires PostGIS in the extensions schema; review the live project before proceeding.', v_schema;
  end if;
end;
$$;

create table public.osm_hospitals (
  osm_type text not null check (osm_type in ('node', 'way', 'relation')),
  osm_id bigint not null check (osm_id > 0),
  name text,
  name_ar text,
  name_en text,
  address text,
  phone text,
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  location extensions.geography(Point, 4326) not null,
  tags jsonb not null default '{}'::jsonb check (jsonb_typeof(tags) = 'object'),
  source text not null default 'OpenStreetMap',
  source_snapshot_at timestamptz not null,
  imported_at timestamptz not null default now(),
  primary key (osm_type, osm_id)
);

create index osm_hospitals_location_gist_idx
  on public.osm_hospitals using gist (location);
create index osm_hospitals_snapshot_idx
  on public.osm_hospitals (source_snapshot_at desc);

alter table public.osm_hospitals enable row level security;
revoke all on public.osm_hospitals from public, anon, authenticated, service_role;

-- CSV staging is intentionally not exposed to application roles. Supabase
-- Dashboard/Table Editor imports run with administrative database access.
create table public.osm_hospital_import_staging (
  snapshot_id uuid not null,
  expected_record_count integer not null check (expected_record_count > 0),
  source_snapshot_at timestamptz not null,
  osm_type text not null check (osm_type in ('node', 'way', 'relation')),
  osm_id bigint not null check (osm_id > 0),
  name text,
  name_ar text,
  name_en text,
  address text,
  phone text,
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  tags jsonb not null default '{}'::jsonb check (jsonb_typeof(tags) = 'object'),
  primary key (snapshot_id, osm_type, osm_id)
);
alter table public.osm_hospital_import_staging enable row level security;
revoke all on public.osm_hospital_import_staging from public, anon, authenticated, service_role;

create table public.osm_hospital_dataset_state (
  singleton boolean primary key default true check (singleton),
  source text not null,
  source_snapshot_at timestamptz not null,
  imported_at timestamptz not null,
  record_count integer not null check (record_count > 0),
  attribution text not null,
  license_url text not null
);
alter table public.osm_hospital_dataset_state enable row level security;
revoke all on public.osm_hospital_dataset_state from public, anon, authenticated, service_role;

-- Called manually from the Supabase SQL Editor after the CSV is imported into
-- staging. Execution is reserved to the database owner; it atomically replaces
-- only the dedicated OSM table and retains no stale OSM rows between snapshots.
create function private.apply_osm_hospital_snapshot(p_snapshot_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
  v_expected integer;
  v_snapshot_at timestamptz;
begin
  if p_snapshot_id is null then
    raise exception 'An OSM import snapshot ID is required';
  end if;

  -- Serialize full-snapshot replacement if two administrators import at once.
  perform pg_catalog.pg_advisory_xact_lock(741029264702::bigint);

  select count(*)::integer, min(s.expected_record_count), min(s.source_snapshot_at)
    into v_count, v_expected, v_snapshot_at
  from public.osm_hospital_import_staging s
  where s.snapshot_id = p_snapshot_id;

  if v_count = 0 then
    raise exception 'No staged OSM hospital rows found for snapshot %', p_snapshot_id;
  end if;
  if v_count <> v_expected or exists (
    select 1 from public.osm_hospital_import_staging s
    where s.snapshot_id = p_snapshot_id
      and (s.expected_record_count <> v_expected or s.source_snapshot_at <> v_snapshot_at)
  ) then
    raise exception 'Staged OSM snapshot is incomplete or contains inconsistent metadata (loaded %, expected %)', v_count, v_expected;
  end if;

  delete from public.osm_hospitals;
  insert into public.osm_hospitals (
    osm_type, osm_id, name, name_ar, name_en, address, phone,
    latitude, longitude, location, tags, source, source_snapshot_at, imported_at
  )
  select s.osm_type, s.osm_id, s.name, s.name_ar, s.name_en, s.address, s.phone,
    s.latitude, s.longitude,
    extensions.st_setsrid(extensions.st_makepoint(s.longitude, s.latitude), 4326)::extensions.geography,
    s.tags, 'OpenStreetMap', s.source_snapshot_at, now()
  from public.osm_hospital_import_staging s
  where s.snapshot_id = p_snapshot_id
  on conflict (osm_type, osm_id) do update set
    name = excluded.name,
    name_ar = excluded.name_ar,
    name_en = excluded.name_en,
    address = excluded.address,
    phone = excluded.phone,
    latitude = excluded.latitude,
    longitude = excluded.longitude,
    location = excluded.location,
    tags = excluded.tags,
    source = excluded.source,
    source_snapshot_at = excluded.source_snapshot_at,
    imported_at = excluded.imported_at;

  insert into public.osm_hospital_dataset_state (
    singleton, source, source_snapshot_at, imported_at, record_count, attribution, license_url
  ) values (
    true, 'OpenStreetMap', v_snapshot_at, now(), v_count,
    '© OpenStreetMap contributors', 'https://www.openstreetmap.org/copyright'
  )
  on conflict (singleton) do update set
    source = excluded.source,
    source_snapshot_at = excluded.source_snapshot_at,
    imported_at = excluded.imported_at,
    record_count = excluded.record_count,
    attribution = excluded.attribution,
    license_url = excluded.license_url;

  delete from public.osm_hospital_import_staging s where s.snapshot_id = p_snapshot_id;
  return v_count;
end;
$$;
alter function private.apply_osm_hospital_snapshot(uuid) owner to postgres;
revoke all on function private.apply_osm_hospital_snapshot(uuid) from public, anon, authenticated, service_role;

-- Narrow, patient-only API: fixed result ceiling, bounded radius, indexed
-- ST_DWithin predicate, and no direct table access to application roles.
create function public.search_osm_hospitals(
  p_latitude double precision,
  p_longitude double precision,
  p_radius_meters integer
) returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_state public.osm_hospital_dataset_state;
  v_result jsonb;
begin
  if auth.uid() is null then
    raise exception using errcode = '42501', message = 'Authentication required';
  end if;
  if not exists (
    select 1 from public.user_profiles p
    where p.id = (select auth.uid()) and p.role = 'patient'
  ) then
    raise exception using errcode = '42501', message = 'Patient account required';
  end if;
  if p_latitude is null or p_latitude not between -90 and 90
    or p_longitude is null or p_longitude not between -180 and 180
    or p_radius_meters is null or p_radius_meters not between 500 and 10000 then
    raise exception using errcode = '22023', message = 'Invalid nearby hospital search parameters';
  end if;

  select s.* into v_state from public.osm_hospital_dataset_state s where s.singleton = true;
  if not found then
    raise exception using errcode = 'P0002', message = 'OSM_HOSPITAL_DATASET_NOT_IMPORTED';
  end if;

  select jsonb_build_object(
    'snapshotAt', v_state.source_snapshot_at,
    'importedAt', v_state.imported_at,
    'attribution', v_state.attribution,
    'licenseUrl', v_state.license_url,
    'hospitals', coalesce((
      select jsonb_agg(jsonb_build_object(
        'externalId', nearby.osm_type || '/' || nearby.osm_id::text,
        'name', nearby.name,
        'nameArabic', nearby.name_ar,
        'nameEnglish', nearby.name_en,
        'address', nearby.address,
        'phone', nearby.phone,
        'latitude', nearby.latitude,
        'longitude', nearby.longitude,
        'distanceMeters', nearby.distance_meters
      ) order by nearby.distance_meters)
      from (
        select h.osm_type, h.osm_id, h.name, h.name_ar, h.name_en,
          h.address, h.phone, h.latitude, h.longitude,
          extensions.st_distance(
            h.location,
            extensions.st_setsrid(extensions.st_makepoint(p_longitude, p_latitude), 4326)::extensions.geography
          ) as distance_meters
        from public.osm_hospitals h
        where extensions.st_dwithin(
          h.location,
          extensions.st_setsrid(extensions.st_makepoint(p_longitude, p_latitude), 4326)::extensions.geography,
          p_radius_meters
        )
        order by extensions.st_distance(
          h.location,
          extensions.st_setsrid(extensions.st_makepoint(p_longitude, p_latitude), 4326)::extensions.geography
        )
        limit 50
      ) nearby
    ), '[]'::jsonb)
  ) into v_result;

  return v_result;
end;
$$;
alter function public.search_osm_hospitals(double precision, double precision, integer) owner to postgres;
revoke all on function public.search_osm_hospitals(double precision, double precision, integer) from public, anon;
grant execute on function public.search_osm_hospitals(double precision, double precision, integer) to authenticated;
