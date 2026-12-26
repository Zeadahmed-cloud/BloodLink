-- The AI Edge Function updates extraction_status using its server-side
-- service_role client. Keep its table access limited to the filter columns
-- and the one status column it changes. Metadata reads use the patient's JWT
-- and the existing reports_read_self RLS policy.
grant usage on schema public to service_role;
grant select (id, owner_id) on public.medical_report_metadata to service_role;
grant update (extraction_status) on public.medical_report_metadata to service_role;
