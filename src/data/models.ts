// UI view models only. Authenticated data is loaded from Supabase; no sample records are used as fallback.
export type RequestUrgency = 'Normal' | 'Urgent' | 'Emergency';
export type RequestStatus = 'Under review' | 'Accepted' | 'Declined' | 'Fulfilled' | 'Cancelled';

export type BloodRequest = {
  id: string;
  requestKey?: string;
  hospitalId?: string;
  inventoryReserved?: boolean;
  reportId?: string | null;
  neededAt?: string | null;
  bloodGroup: string;
  units: number;
  urgency: RequestUrgency;
  status: RequestStatus;
  patient: string;
  facility: string;
  ward: string;
  distance: string;
  elapsed: string;
  notes: string;
};

export type InventoryItem = { id?: string; group: string; units: number; status: 'Adequate' | 'Low' | 'Critical' };
export type LocalNotification = { id: string; title: string; body: string; time: string; unread: boolean; relatedRequestId: string | null };

export const patientProfile = { name: '', email: '', phone: '', bloodGroup: '', location: '', patientId: '' };
export const hospitalProfile = { name: '', subtitle: '', address: '', email: '', phone: '' };
