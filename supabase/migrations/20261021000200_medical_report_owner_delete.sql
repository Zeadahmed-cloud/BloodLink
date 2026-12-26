-- Allow a signed-in patient to delete only their own report metadata.
-- The existing reports_delete_self RLS policy remains the row-level boundary.
-- Storage deletion is separately restricted by medical_reports_object_delete_self.
revoke delete on public.medical_report_metadata from public, anon, authenticated;
grant delete on public.medical_report_metadata to authenticated;
