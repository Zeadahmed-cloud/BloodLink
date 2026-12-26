import { requireSupabase } from '@/services/supabase';
import { File as ExpoFile } from 'expo-file-system';

export type DbBloodGroup = 'A+' | 'A-' | 'B+' | 'B-' | 'O+' | 'O-' | 'AB+' | 'AB-';
export type DbUrgency = 'normal' | 'urgent' | 'emergency';
export type DbRequestStatus = 'submitted' | 'accepted' | 'declined' | 'fulfilled' | 'cancelled';
export type HospitalDirectoryEntry = { id: string; name: string; address: string; email: string; phone: string };
export type RequestRow = {
  id: string; reference_code: string; hospital_id: string; blood_group: DbBloodGroup; units: number;
  urgency: DbUrgency; needed_at: string | null; status: DbRequestStatus; created_at: string;
  hospitals?: { name: string } | null;
  blood_request_details?: { ward: string | null; notes: string | null } | null;
  inventory_reservations?: { units: number; status: 'reserved' | 'released' | 'fulfilled' }[] | null;
};
export type InventoryRow = { id: string; hospital_id: string; blood_group: DbBloodGroup; units: number; low_stock_threshold: number; updated_at: string };
export type InventoryTransactionRow = { id: string; action: string; unit_delta: number; note: string | null; created_at: string; blood_inventory: { blood_group: DbBloodGroup } | null };
export type MedicalReportRow = { id: string; file_name: string; mime_type: string; size_bytes: number; created_at: string; extraction_status: 'unavailable' | 'pending' | 'complete' | 'failed' };

const requestSelection = 'id,reference_code,hospital_id,blood_group,units,urgency,needed_at,status,created_at,hospitals(name),blood_request_details(ward,notes),inventory_reservations(units,status)';

export async function listApprovedHospitals(): Promise<HospitalDirectoryEntry[]> {
  const { data, error } = await requireSupabase().from('hospitals')
    .select('id,name,address,email,phone').eq('verification_status', 'approved').eq('is_listed', true).order('name');
  if (error) throw error;
  return data as HospitalDirectoryEntry[];
}

export async function listPatientRequests(): Promise<RequestRow[]> {
  const { data, error } = await requireSupabase().from('blood_requests').select(requestSelection).order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as unknown as RequestRow[];
}

export async function createPatientRequest(input: {
  hospitalId: string; bloodGroup: DbBloodGroup; units: number; urgency: DbUrgency;
  neededAt?: string | null; ward?: string | null; notes?: string | null; reportId?: string | null;
}): Promise<string> {
  const { data, error } = await requireSupabase().rpc('create_blood_request', {
    p_hospital_id: input.hospitalId, p_blood_group: input.bloodGroup, p_units: input.units,
    p_urgency: input.urgency, p_needed_at: input.neededAt ?? null,
    p_ward: input.ward ?? null, p_notes: input.notes ?? null,
    p_report_id: input.reportId ?? null,
  });
  if (error) throw error;
  return data as string;
}

export async function cancelPatientRequest(requestId: string): Promise<void> {
  const { error } = await requireSupabase().rpc('cancel_blood_request', { p_request_id: requestId });
  if (error) throw error;
}

export async function getPatientProfile(userId: string) {
  const { data, error } = await requireSupabase().from('user_profiles').select('id,display_name,phone,blood_group,location').eq('id', userId).single();
  if (error) throw error;
  return data;
}

export async function savePatientProfile(input: { userId: string; displayName: string; phone: string | null; bloodGroup: DbBloodGroup | null; location: string | null }) {
  const { error } = await requireSupabase().from('user_profiles').update({
    display_name: input.displayName, phone: input.phone, blood_group: input.bloodGroup, location: input.location,
  }).eq('id', input.userId);
  if (error) throw error;
}

export async function getHospitalProfile(userId: string) {
  const { data, error } = await requireSupabase().from('hospital_staff_memberships')
    .select('hospital_id,hospitals(id,name,address,email,phone)')
    .eq('user_id', userId).eq('membership_status', 'approved').maybeSingle();
  if (error) throw error;
  return data as { hospital_id: string; hospitals: HospitalDirectoryEntry | null } | null;
}

export async function saveHospitalProfile(input: HospitalDirectoryEntry) {
  const { error } = await requireSupabase().rpc('update_hospital_profile', {
    p_hospital_id: input.id, p_name: input.name, p_address: input.address,
    p_email: input.email, p_phone: input.phone,
  });
  if (error) throw error;
}

export async function listHospitalRequests(): Promise<RequestRow[]> {
  const { data, error } = await requireSupabase().from('blood_requests').select(requestSelection).order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as unknown as RequestRow[];
}

export async function respondToRequest(requestId: string, accept: boolean, note?: string): Promise<void> {
  const { error } = await requireSupabase().rpc('respond_to_blood_request', { p_request_id: requestId, p_accept: accept, p_note: note ?? null });
  if (error) throw error;
}

export async function declineAcceptedRequest(requestId: string, note?: string): Promise<void> {
  const { error } = await requireSupabase().rpc('decline_accepted_blood_request', { p_request_id: requestId, p_note: note ?? null });
  if (error) throw error;
}

export async function completeRequest(requestId: string, note?: string): Promise<void> {
  const { error } = await requireSupabase().rpc('complete_blood_request', { p_request_id: requestId, p_note: note ?? null });
  if (error) throw error;
}

export async function listHospitalInventory(): Promise<InventoryRow[]> {
  const { data, error } = await requireSupabase().from('blood_inventory').select('id,hospital_id,blood_group,units,low_stock_threshold,updated_at').order('blood_group');
  if (error) throw error;
  return (data ?? []) as InventoryRow[];
}

export async function listInventoryTransactions(): Promise<InventoryTransactionRow[]> {
  const { data, error } = await requireSupabase().from('inventory_transactions')
    .select('id,action,unit_delta,note,created_at,blood_inventory(blood_group)')
    .order('created_at', { ascending: false }).limit(30);
  if (error) throw error;
  return (data ?? []) as unknown as InventoryTransactionRow[];
}

export async function changeInventory(inventoryId: string, action: 'add' | 'remove' | 'adjust', units: number, note?: string): Promise<InventoryRow> {
  const { data, error } = await requireSupabase().rpc('change_blood_inventory', {
    p_inventory_id: inventoryId, p_action: action, p_units: units, p_note: note ?? null,
  });
  if (error) throw error;
  return data as InventoryRow;
}

export async function addBloodInventory(hospitalId: string, bloodGroup: DbBloodGroup, units: number, note?: string): Promise<InventoryRow> {
  const { data, error } = await requireSupabase().rpc('add_blood_inventory', {
    p_hospital_id: hospitalId, p_blood_group: bloodGroup, p_units: units, p_note: note ?? null,
  });
  if (error) throw error;
  return data as InventoryRow;
}

export async function reserveRequestInventory(requestId: string, units: number): Promise<string> {
  const { data, error } = await requireSupabase().rpc('reserve_inventory_for_request', { p_request_id: requestId, p_units: units });
  if (error) throw error;
  return data as string;
}

export async function releaseInventoryReservation(reservationId: string, note?: string): Promise<void> {
  const { error } = await requireSupabase().rpc('release_inventory_reservation', { p_reservation_id: reservationId, p_note: note ?? null });
  if (error) throw error;
}

export async function listNotifications() {
  const { data, error } = await requireSupabase().from('notifications').select('id,title,body,related_request_id,read_at,created_at').order('created_at', { ascending: false });
  if (error) throw error;
  return data ?? [];
}

/** Read a push target only from the signed-in user's RLS-filtered notification row. */
export async function getNotificationNavigationTarget(notificationId: string) {
  const { data, error } = await requireSupabase().from('notifications')
    .select('id,related_request_id')
    .eq('id', notificationId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

export async function markNotificationRead(notificationId: string): Promise<void> {
  const { error } = await requireSupabase().from('notifications').update({ read_at: new Date().toISOString() }).eq('id', notificationId);
  if (error) throw error;
}

export async function markAllNotificationsRead(): Promise<void> {
  const { error } = await requireSupabase().from('notifications')
    .update({ read_at: new Date().toISOString() })
    .is('read_at', null);
  if (error) throw error;
}

export async function listRequestHistory(requestId: string) {
  const { data, error } = await requireSupabase().from('request_status_history')
    .select('id,from_status,to_status,note,created_at').eq('request_id', requestId).order('created_at');
  if (error) throw error;
  return data ?? [];
}

export async function getHospitalVerification(userId: string) {
  const { data, error } = await requireSupabase().from('hospital_verification_requests')
    .select('id,status,review_note,created_at').eq('submitted_by', userId).order('created_at', { ascending: false }).limit(1).maybeSingle();
  if (error) throw error;
  return data;
}

export type HospitalVerificationApplication = {
  request_id: string;
  hospital_id: string;
  hospital_name: string;
  license_number: string;
  address: string;
  contact_email: string;
  phone: string;
  submitted_by: string;
  applicant_name: string;
  submitted_at: string;
};

export async function listPendingHospitalApplications(): Promise<HospitalVerificationApplication[]> {
  const { data, error } = await requireSupabase().rpc('list_pending_hospital_verifications');
  if (error) throw error;
  return (data ?? []) as HospitalVerificationApplication[];
}

export async function reviewHospitalApplication(requestId: string, approve: boolean, note?: string): Promise<void> {
  const { error } = await requireSupabase().rpc('approve_hospital_verification', {
    p_request_id: requestId, p_approve: approve, p_note: note?.trim() || null,
  });
  if (error) throw error;
}

export type AdminDashboardStats = {
  total_hospitals: number;
  approved_hospitals: number;
  pending_hospitals: number;
  rejected_hospitals: number;
  suspended_hospitals: number;
  total_patients: number;
  total_blood_requests: number;
  active_blood_requests: number;
  fulfilled_blood_requests: number;
};

export type AdminHospital = {
  id: string; name: string; license_number: string; address: string; email: string; phone: string;
  verification_status: 'pending' | 'approved' | 'rejected'; access_state: 'active' | 'suspended'; created_at: string;
  accepted_request_count: number; active_reserved_units: number;
};

export type HospitalAccessEvent = {
  id: string; action: 'suspended' | 'reactivated'; reason: string | null; created_at: string; actor_name: string;
};

export async function getAdminDashboardStats(): Promise<AdminDashboardStats> {
  const { data, error } = await requireSupabase().rpc('get_admin_dashboard_stats');
  if (error) throw error;
  return data as AdminDashboardStats;
}

export async function listAdminHospitals(): Promise<AdminHospital[]> {
  const { data, error } = await requireSupabase().rpc('list_admin_hospitals');
  if (error) throw error;
  return (data ?? []) as AdminHospital[];
}

export async function listHospitalAccessEvents(hospitalId: string): Promise<HospitalAccessEvent[]> {
  const { data, error } = await requireSupabase().rpc('list_hospital_access_events', { p_hospital_id: hospitalId });
  if (error) throw error;
  return (data ?? []) as HospitalAccessEvent[];
}

export async function setHospitalAccessState(hospitalId: string, action: 'suspend' | 'reactivate', reason?: string): Promise<void> {
  const { error } = await requireSupabase().rpc('set_hospital_access_state', {
    p_hospital_id: hospitalId, p_action: action, p_reason: reason?.trim() || null,
  });
  if (error) throw error;
}

const reportMimeTypes = ['application/pdf', 'image/jpeg', 'image/png'] as const;
const maxReportBytes = 10 * 1024 * 1024;

export async function listMedicalReports(): Promise<MedicalReportRow[]> {
  const { data, error } = await requireSupabase().from('medical_report_metadata')
    .select('id,file_name,mime_type,size_bytes,created_at,extraction_status').order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as MedicalReportRow[];
}

export async function uploadMedicalReport(input: { uri: string; fileName: string; mimeType: string; sizeBytes?: number }) {
  const client = requireSupabase();
  const { data: authData, error: authError } = await client.auth.getUser();
  if (authError) throw authError;
  const user = authData.user;
  if (!user) throw new Error('Sign in before uploading a report.');
  if (!(reportMimeTypes as readonly string[]).includes(input.mimeType)) throw new Error('Choose a PDF, JPG, or PNG report.');
  const file = new ExpoFile(input.uri);
  const sizeBytes = input.sizeBytes ?? file.size;
  if (!Number.isFinite(sizeBytes) || sizeBytes <= 0 || sizeBytes > maxReportBytes) throw new Error('Report files must be between 1 byte and 10 MB.');
  const safeName = input.fileName.trim().replace(/[^\w.-]+/g, '_').slice(-120) || 'report';
  const storagePath = `${user.id}/${Date.now()}-${safeName}`;
  const { error: uploadError } = await client.storage.from('medical-reports').upload(storagePath, file, {
    contentType: input.mimeType, upsert: false,
  });
  if (uploadError) throw uploadError;
  const { data, error: metadataError } = await client.from('medical_report_metadata').insert({
    owner_id: user.id, storage_path: storagePath, file_name: input.fileName.slice(0, 255),
    mime_type: input.mimeType, size_bytes: sizeBytes, extraction_status: 'unavailable',
  }).select('id,file_name,mime_type,size_bytes,created_at,extraction_status').single();
  if (metadataError) {
    const { error: cleanupError } = await client.storage.from('medical-reports').remove([storagePath]);
    if (cleanupError) throw new Error(`${metadataError.message}; the uploaded object could not be cleaned up: ${cleanupError.message}`);
    throw metadataError;
  }
  return data as MedicalReportRow;
}

export async function deleteMedicalReport(reportId: string): Promise<void> {
  const client = requireSupabase();
  const { data: authData, error: authError } = await client.auth.getUser();
  if (authError) throw authError;
  const user = authData.user;
  if (!user) throw new Error('Sign in before deleting a report.');

  const { data: report, error: lookupError } = await client.from('medical_report_metadata')
    .select('id,owner_id,storage_path,request_id,file_name,mime_type,size_bytes,extraction_status,created_at')
    .eq('id', reportId).eq('owner_id', user.id).maybeSingle();
  if (lookupError) throw lookupError;
  if (!report || report.owner_id !== user.id || !report.storage_path.startsWith(`${user.id}/`)) {
    throw new Error('That report is not available in your account.');
  }

  const { data: deleted, error: metadataDeleteError } = await client.from('medical_report_metadata')
    .delete().eq('id', report.id).eq('owner_id', user.id).select('id').maybeSingle();
  if (metadataDeleteError) throw metadataDeleteError;
  if (!deleted) throw new Error('The report could not be deleted from your account. Refresh and try again.');

  const { error: storageDeleteError } = await client.storage.from('medical-reports').remove([report.storage_path]);
  if (!storageDeleteError) return;

  // Restore the owner-visible metadata if Storage deletion fails, avoiding a silent orphan.
  const { error: restoreError } = await client.from('medical_report_metadata').insert({
    id: report.id,
    owner_id: report.owner_id,
    storage_path: report.storage_path,
    request_id: report.request_id,
    file_name: report.file_name,
    mime_type: report.mime_type,
    size_bytes: report.size_bytes,
    extraction_status: report.extraction_status,
    created_at: report.created_at,
  });
  if (restoreError) {
    throw new Error('The private file could not be deleted and its report record could not be restored. Contact support before retrying.');
  }
  throw new Error('The private file could not be deleted. Its report record was restored; please try again.');
}

export type RealtimeSubscriptionStatus = 'SUBSCRIBED' | 'TIMED_OUT' | 'CLOSED' | 'CHANNEL_ERROR';
export type RealtimeStatusHandler = (status: RealtimeSubscriptionStatus, error?: Error) => void;

export function subscribeToPatientRequest(requestId: string, onChange: () => void, onStatus?: RealtimeStatusHandler) {
  const client = requireSupabase();
  const channel = client.channel(`bloodlink-request-${requestId}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'blood_requests', filter: `id=eq.${requestId}` }, onChange)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'request_status_history', filter: `request_id=eq.${requestId}` }, onChange)
    .subscribe((status, error) => onStatus?.(status, error));
  return () => { void client.removeChannel(channel); };
}

export function subscribeToHospitalChanges(hospitalId: string, onChange: () => void, onStatus?: RealtimeStatusHandler) {
  const supabase = requireSupabase();
  const channel = supabase.channel(`bloodlink-hospital-${hospitalId}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'blood_requests', filter: `hospital_id=eq.${hospitalId}` }, onChange)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'blood_inventory', filter: `hospital_id=eq.${hospitalId}` }, onChange)
    .subscribe((status, error) => onStatus?.(status, error));
  return () => { void supabase.removeChannel(channel); };
}

export function subscribeToUserNotifications(userId: string, onChange: () => void, onStatus?: RealtimeStatusHandler) {
  const supabase = requireSupabase();
  const channel = supabase.channel(`bloodlink-notifications-${userId}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications', filter: `user_id=eq.${userId}` }, onChange)
    .subscribe((status, error) => onStatus?.(status, error));
  return () => { void supabase.removeChannel(channel); };
}

export function subscribeToPatientChanges(userId: string, onChange: () => void, onStatus?: RealtimeStatusHandler) {
  const client = requireSupabase();
  const channel = client.channel(`bloodlink-patient-requests-${userId}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'blood_requests' }, onChange)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'request_status_history' }, onChange)
    .subscribe((status, error) => onStatus?.(status, error));
  return () => { void client.removeChannel(channel); };
}
