-- Run only after importing the matching CSV into public.osm_hospital_import_staging.
-- This applies only the dedicated OpenStreetMap hospital dataset.
select private.apply_osm_hospital_snapshot('dd258492-6a74-434f-8c63-49211720f00f'::uuid);
