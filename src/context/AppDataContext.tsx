import { AppState } from 'react-native';
import * as Notifications from 'expo-notifications';
import { createContext, PropsWithChildren, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { BloodRequest, hospitalProfile as emptyHospitalProfile, InventoryItem, LocalNotification, patientProfile as emptyPatientProfile } from '@/data/models';
import { useAuth } from '@/context/AuthContext';
import {
  addBloodInventory, changeInventory, createPatientRequest, declineAcceptedRequest as declineAcceptedRequestApi, getHospitalProfile, getPatientProfile, listApprovedHospitals,
  listHospitalInventory, listHospitalRequests, listNotifications, listPatientRequests, markAllNotificationsRead as markDbAllNotificationsRead, markNotificationRead as markDbNotificationRead,
  saveHospitalProfile, savePatientProfile, cancelPatientRequest, respondToRequest as respondToRequestApi,
  reserveRequestInventory, completeRequest, subscribeToHospitalChanges, subscribeToPatientChanges,
  subscribeToUserNotifications, type HospitalDirectoryEntry, type RealtimeSubscriptionStatus, type RequestRow,
} from '@/services/bloodlinkApi';
import { isSupabaseConfigured } from '@/services/supabase';

type AppData = {
  requests: BloodRequest[];
  inventory: InventoryItem[];
  notifications: LocalNotification[];
  hospitals: HospitalDirectoryEntry[];
  patientProfile: typeof emptyPatientProfile;
  hospitalProfile: typeof emptyHospitalProfile;
  hospitalId: string | null;
  isLive: boolean;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  refreshNotifications: () => Promise<void>;
  addRequest: (request: BloodRequest) => Promise<string>;
  updateRequestStatus: (id: string, status: BloodRequest['status']) => Promise<void>;
  adjustInventory: (group: string, delta: number) => Promise<void>;
  setInventoryUnits: (group: string, units: number) => Promise<void>;
  addInventoryUnits: (group: string, units: number) => Promise<void>;
  respondToRequest: (id: string, accept: boolean) => Promise<void>;
  reserveRequest: (id: string, units: number) => Promise<void>;
  completeRequest: (id: string) => Promise<void>;
  declineAcceptedRequest: (id: string) => Promise<void>;
  markNotificationRead: (id: string) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
  updatePatientProfile: (profile: typeof emptyPatientProfile) => Promise<void>;
  updateHospitalProfile: (profile: typeof emptyHospitalProfile) => Promise<void>;
};
const Context = createContext<AppData | null>(null);

const dash = (value: string) => value.replace(/−/g, '-');
const prettyBloodGroup = (value: string) => value.replace(/-/g, '−');
const prettyUrgency = (value: string) => value === 'emergency' ? 'Emergency' : value === 'urgent' ? 'Urgent' : 'Normal';
function relativeTime(value: string) {
  const minutes = Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 60000));
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `${hours}h ago` : `${Math.floor(hours / 24)}d ago`;
}
function toLocalNotifications(rows: Awaited<ReturnType<typeof listNotifications>>) {
  return rows.map(item => ({ id: item.id, title: item.title, body: item.body, time: relativeTime(item.created_at), unread: !item.read_at, relatedRequestId: item.related_request_id }));
}
function toBloodRequest(row: RequestRow, patientLabel: string): BloodRequest {
  const detail = Array.isArray(row.blood_request_details) ? row.blood_request_details[0] : row.blood_request_details;
  const hospital = Array.isArray(row.hospitals) ? row.hospitals[0] : row.hospitals;
  const status: BloodRequest['status'] = row.status === 'submitted' ? 'Under review'
    : row.status === 'accepted' ? 'Accepted' : row.status === 'declined' ? 'Declined'
      : row.status === 'fulfilled' ? 'Fulfilled' : 'Cancelled';
  return {
    id: row.reference_code,
    requestKey: row.id,
    hospitalId: row.hospital_id,
    bloodGroup: prettyBloodGroup(row.blood_group),
    units: row.units,
    urgency: prettyUrgency(row.urgency),
    status,
    inventoryReserved: Boolean(row.inventory_reservations?.some(reservation => reservation.status === 'reserved' && reservation.units === row.units)),
    patient: patientLabel,
    facility: hospital?.name ?? 'Approved facility',
    ward: detail?.ward || 'Not shared with this facility',
    distance: '',
    elapsed: relativeTime(row.created_at),
    notes: detail?.notes || 'No additional notes',
    neededAt: row.needed_at,
  };
}

export function AppDataProvider({ children }: PropsWithChildren) {
  const { session, role } = useAuth();
  const [requests, setRequests] = useState<BloodRequest[]>([]);
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [notifications, setNotifications] = useState<LocalNotification[]>([]);
  const [hospitals, setHospitals] = useState<HospitalDirectoryEntry[]>([]);
  const [patientProfile, setPatientProfile] = useState({ ...emptyPatientProfile, name: '', email: '', phone: '', bloodGroup: '', location: '', patientId: '' });
  const [hospitalProfile, setHospitalProfile] = useState({ ...emptyHospitalProfile, name: '', subtitle: '', address: '', email: '', phone: '' });
  const [hospitalId, setHospitalId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notificationError, setNotificationError] = useState<string | null>(null);
  const [realtimeErrors, setRealtimeErrors] = useState<Record<string, string>>({});
  const refreshVersion = useRef(0);
  const notificationRefreshVersion = useRef(0);
  const refreshRef = useRef<() => Promise<void>>(() => Promise.resolve());
  const refreshNotificationsRef = useRef<() => Promise<void>>(() => Promise.resolve());
  const isLive = Boolean(isSupabaseConfigured && session && (role === 'patient' || role === 'hospital_staff'));

  const refreshNotifications = useCallback(async () => {
    const version = ++notificationRefreshVersion.current;
    if (!isLive || !session) {
      setNotifications([]);
      setNotificationError(null);
      return;
    }
    try {
      const rows = await listNotifications();
      if (version === notificationRefreshVersion.current) {
        setNotifications(toLocalNotifications(rows));
        setNotificationError(null);
      }
    } catch (reason) {
      if (version === notificationRefreshVersion.current) {
        setNotificationError(reason instanceof Error ? reason.message : 'Notifications could not be refreshed.');
      }
      throw reason;
    }
  }, [isLive, session]);
  refreshNotificationsRef.current = refreshNotifications;

  const refresh = useCallback(async () => {
    const version = ++refreshVersion.current;
    if (!isLive || !session) {
      setRequests([]); setInventory([]); setNotifications([]); setHospitals([]);
      setRealtimeErrors({});
      setNotificationError(null);
      setPatientProfile({ ...emptyPatientProfile, name: '', email: '', phone: '', bloodGroup: '', location: '', patientId: '' });
      setHospitalProfile({ ...emptyHospitalProfile, name: '', subtitle: '', address: '', email: '', phone: '' }); setHospitalId(null);
      setError(null); setLoading(false);
      return;
    }
    setLoading(true); setError(null); setNotificationError(null);
    setRequests([]); setInventory([]); setNotifications([]); setHospitals([]);
    setPatientProfile({ ...emptyPatientProfile, name: '', email: session.user.email ?? '', phone: '', bloodGroup: '', location: '', patientId: session.user.id.slice(0, 8).toUpperCase() });
    setHospitalProfile({ ...emptyHospitalProfile, name: '', subtitle: '', address: '', email: '', phone: '' }); setHospitalId(null);
    const failures: string[] = [];
    const load = async <T,>(task: () => Promise<T>, apply: (value: T) => void) => {
      try {
        const result = await task();
        if (version === refreshVersion.current) apply(result);
      } catch (reason) {
        if (version === refreshVersion.current) failures.push(reason instanceof Error ? reason.message : 'A data request failed.');
      }
    };
    const requestLoader = role === 'patient' ? listPatientRequests : listHospitalRequests;
    const jobs: Promise<void>[] = [
      load(requestLoader, rows => setRequests(rows.map(row => toBloodRequest(row, role === 'patient' ? session.user.email || 'You' : 'Patient')))),
      (async () => {
        const notificationVersion = ++notificationRefreshVersion.current;
        try {
          const rows = await listNotifications();
          if (version === refreshVersion.current && notificationVersion === notificationRefreshVersion.current) {
            setNotifications(toLocalNotifications(rows));
            setNotificationError(null);
          }
        } catch (reason) {
          if (version === refreshVersion.current) setNotificationError(reason instanceof Error ? reason.message : 'Notifications could not be loaded.');
        }
      })(),
    ];
    if (role === 'patient') {
      jobs.push(load(listApprovedHospitals, setHospitals));
      jobs.push(load(() => getPatientProfile(session.user.id), profile => setPatientProfile({
        name: profile.display_name, email: session.user.email ?? '', phone: profile.phone ?? '',
        bloodGroup: profile.blood_group ? prettyBloodGroup(profile.blood_group) : '', location: profile.location ?? '', patientId: profile.id.slice(0, 8).toUpperCase(),
      })));
    } else if (role === 'hospital_staff') {
      jobs.push(load(listHospitalInventory, rows => setInventory(rows.map(item => ({
        id: item.id, group: prettyBloodGroup(item.blood_group), units: item.units,
        status: item.units <= 1 ? 'Critical' : item.units <= item.low_stock_threshold ? 'Low' : 'Adequate',
      })))));
      jobs.push(load(() => getHospitalProfile(session.user.id), result => {
        const hospital = result?.hospitals;
        if (hospital) { setHospitalId(result.hospital_id); setHospitalProfile({ name: hospital.name, subtitle: 'Approved BloodLink facility', address: hospital.address, email: hospital.email, phone: hospital.phone }); }
      }));
    }
    await Promise.all(jobs);
    if (version !== refreshVersion.current) return;
    if (failures.length) setError([...new Set(failures)].join('\n'));
    setLoading(false);
  }, [isLive, session, role]);

  refreshRef.current = refresh;

  useEffect(() => { void refresh(); }, [refresh]);

  useEffect(() => {
    if (!isLive || !session) return;
    let previousState = AppState.currentState;
    const subscription = AppState.addEventListener('change', nextState => {
      const returnedToForeground = previousState !== 'active' && nextState === 'active';
      previousState = nextState;
      if (returnedToForeground) void refreshRef.current();
    });
    return () => subscription.remove();
  }, [isLive, session?.user.id]);

  useEffect(() => {
    if (!isLive || !session) return;
    const subscription = Notifications.addNotificationReceivedListener(() => {
      void refreshNotificationsRef.current().catch(() => undefined);
    });
    return () => subscription.remove();
  }, [isLive, session?.user.id]);

  useEffect(() => {
    if (!isLive || !session || !role) return;
    let alive = true;
    let appDataTimer: ReturnType<typeof setTimeout> | undefined;
    let notificationTimer: ReturnType<typeof setTimeout> | undefined;
    const unsubscribers: Array<() => void> = [];
    const onAppDataChange = () => {
      if (appDataTimer) clearTimeout(appDataTimer);
      appDataTimer = setTimeout(() => { if (alive) void refreshRef.current(); }, 300);
    };
    const onNotificationChange = () => {
      if (notificationTimer) clearTimeout(notificationTimer);
      notificationTimer = setTimeout(() => { if (alive) void refreshNotificationsRef.current().catch(() => undefined); }, 200);
    };
    const onStatus = (key: string) => (status: RealtimeSubscriptionStatus, subscriptionError?: Error) => {
      if (!alive) return;
      if (status === 'SUBSCRIBED') {
        setRealtimeErrors(previous => {
          if (!(key in previous)) return previous;
          const next = { ...previous };
          delete next[key];
          return next;
        });
        // Re-read after initial subscription and every reconnect. Realtime is
        // only a hint; the database query recovers any events missed offline.
        if (key === 'notifications') {
          void refreshNotificationsRef.current().catch(() => undefined);
        } else {
          onAppDataChange();
        }
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        setRealtimeErrors(previous => ({
          ...previous,
          [key]: subscriptionError?.message || `Live updates disconnected (${status.toLowerCase().replace('_', ' ')}). Pull to refresh.`,
        }));
      }
    };
    try { unsubscribers.push(subscribeToUserNotifications(session.user.id, onNotificationChange, onStatus('notifications'))); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to subscribe to notifications.'); }
    if (role === 'patient') {
      try { unsubscribers.push(subscribeToPatientChanges(session.user.id, onAppDataChange, onStatus('patient-requests'))); }
      catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to subscribe to requests.'); }
    } else {
      void getHospitalProfile(session.user.id).then(result => {
        if (!alive || !result?.hospital_id) return;
        unsubscribers.push(subscribeToHospitalChanges(result.hospital_id, onAppDataChange, onStatus('hospital-data')));
      }).catch(reason => { if (alive) setError(reason instanceof Error ? reason.message : 'Unable to load the approved facility subscription.'); });
    }
    return () => {
      alive = false;
      if (appDataTimer) clearTimeout(appDataTimer);
      if (notificationTimer) clearTimeout(notificationTimer);
      unsubscribers.forEach(unsubscribe => unsubscribe());
    };
  }, [isLive, session?.user.id, role]);

  const addRequest = useCallback(async (request: BloodRequest) => {
    if (!request.hospitalId) throw new Error('Select an approved facility before submitting the request.');
    const uuid = await createPatientRequest({
      hospitalId: request.hospitalId, bloodGroup: dash(request.bloodGroup) as Parameters<typeof createPatientRequest>[0]['bloodGroup'],
      units: request.units, urgency: request.urgency.toLowerCase() as Parameters<typeof createPatientRequest>[0]['urgency'],
      neededAt: request.neededAt ?? null, ward: request.ward, notes: request.notes, reportId: request.reportId ?? null,
    });
    await refresh();
    return uuid;
  }, [refresh]);

  const updateRequestStatus = useCallback(async (id: string, status: BloodRequest['status']) => {
    if (status !== 'Cancelled') throw new Error('Request status changes are controlled by the authorized hospital workflow.');
    const request = requests.find(item => item.id === id || item.requestKey === id);
    if (!request?.requestKey) throw new Error('Request not found. Refresh and try again.');
    await cancelPatientRequest(request.requestKey);
    await refresh();
  }, [requests, refresh]);

  const adjustInventory = useCallback(async (group: string, delta: number) => {
    const item = inventory.find(entry => entry.group === group);
    if (!item?.id) throw new Error('Inventory record not found.');
    if (delta === 0) return;
    await changeInventory(item.id, delta > 0 ? 'add' : 'remove', Math.abs(delta));
    await refresh();
  }, [inventory, refresh]);
  const setInventoryUnits = useCallback(async (group: string, units: number) => {
    const item = inventory.find(entry => entry.group === group);
    if (!item?.id) throw new Error('Inventory record not found.');
    if (!Number.isInteger(units) || units < 0) throw new Error('Enter a whole number of units, zero or greater.');
    await changeInventory(item.id, 'adjust', units);
    await refresh();
  }, [inventory, refresh]);
  const addInventoryUnits = useCallback(async (group: string, units: number) => {
    if (!hospitalId) throw new Error('No approved facility is linked to this account.');
    if (!Number.isInteger(units) || units <= 0) throw new Error('Enter a whole number greater than zero.');
    const bloodGroup = dash(group) as Parameters<typeof addBloodInventory>[1];
    await addBloodInventory(hospitalId, bloodGroup, units);
    await refresh();
  }, [hospitalId, refresh]);

  const respondToRequest = useCallback(async (id: string, accept: boolean) => {
    const request = requests.find(item => item.id === id || item.requestKey === id);
    if (!request?.requestKey) throw new Error('Request not found. Refresh and try again.');
    await respondToRequestApi(request.requestKey, accept);
    await refresh();
  }, [requests, refresh]);
  const reserveRequest = useCallback(async (id: string, units: number) => {
    const request = requests.find(item => item.id === id || item.requestKey === id);
    if (!request?.requestKey) throw new Error('Request not found. Refresh and try again.');
    await reserveRequestInventory(request.requestKey, units);
    await refresh();
  }, [requests, refresh]);
  const completeRequestAction = useCallback(async (id: string) => {
    const request = requests.find(item => item.id === id || item.requestKey === id);
    if (!request?.requestKey) throw new Error('Request not found. Refresh and try again.');
    await completeRequest(request.requestKey);
    await refresh();
  }, [requests, refresh]);
  const declineAcceptedRequest = useCallback(async (id: string) => {
    const request = requests.find(item => item.id === id || item.requestKey === id);
    if (!request?.requestKey) throw new Error('Request not found. Refresh and try again.');
    await declineAcceptedRequestApi(request.requestKey);
    await refresh();
  }, [requests, refresh]);

  const markNotificationRead = useCallback(async (id: string) => {
    await markDbNotificationRead(id);
    setNotifications(previous => previous.map(item => item.id === id ? { ...item, unread: false } : item));
  }, []);
  const markAllNotificationsRead = useCallback(async () => {
    let updateError: unknown;
    try {
      await markDbAllNotificationsRead();
    } catch (reason) {
      updateError = reason;
    }

    try {
      await refreshNotifications();
    } catch (refreshError) {
      if (!updateError) {
        const previouslyUnreadIds = new Set(notifications.filter(item => item.unread).map(item => item.id));
        setNotifications(previous => previous.map(item => previouslyUnreadIds.has(item.id) ? { ...item, unread: false } : item));
        throw new Error(`Notifications were marked as read, but the list could not be refreshed: ${refreshError instanceof Error ? refreshError.message : 'Please refresh and try again.'}`);
      }
      throw new Error(`The read update failed (${updateError instanceof Error ? updateError.message : 'unknown error'}) and the notification list could not be refreshed (${refreshError instanceof Error ? refreshError.message : 'unknown error'}).`);
    }
    if (updateError) throw updateError;
  }, [notifications, refreshNotifications]);
  const updatePatient = useCallback(async (profile: typeof emptyPatientProfile) => {
    const userId = session?.user.id;
    if (!userId) throw new Error('Sign in to update your profile.');
    await savePatientProfile({ userId, displayName: profile.name.trim(), phone: profile.phone.trim() || null,
      bloodGroup: profile.bloodGroup ? dash(profile.bloodGroup) as Parameters<typeof savePatientProfile>[0]['bloodGroup'] : null,
      location: profile.location.trim() || null });
    setPatientProfile(profile);
  }, [session]);
  const updateHospital = useCallback(async (profile: typeof emptyHospitalProfile) => {
    const result = session ? await getHospitalProfile(session.user.id) : null;
    if (!result?.hospitals) throw new Error('No approved facility membership is linked to this account.');
    await saveHospitalProfile({ ...result.hospitals, name: profile.name, address: profile.address, email: profile.email, phone: profile.phone });
    setHospitalProfile(profile);
  }, [session]);

  const value = useMemo<AppData>(() => ({
    requests, inventory, notifications, hospitals, patientProfile, hospitalProfile, hospitalId, isLive, loading,
    error: [error, notificationError, ...Object.values(realtimeErrors)].filter(Boolean).join('\n') || null, refresh, refreshNotifications,
    addRequest, updateRequestStatus, adjustInventory, setInventoryUnits, addInventoryUnits, respondToRequest, reserveRequest, completeRequest: completeRequestAction, declineAcceptedRequest, markNotificationRead, markAllNotificationsRead,
    updatePatientProfile: updatePatient, updateHospitalProfile: updateHospital,
  }), [requests, inventory, notifications, hospitals, patientProfile, hospitalProfile, hospitalId, isLive, loading, error, notificationError, realtimeErrors, refresh,
    addRequest, updateRequestStatus, adjustInventory, setInventoryUnits, addInventoryUnits, respondToRequest, reserveRequest, completeRequestAction, declineAcceptedRequest, markNotificationRead, markAllNotificationsRead, updatePatient, updateHospital, refreshNotifications]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useAppData() {
  const value = useContext(Context);
  if (!value) throw new Error('useAppData must be used inside AppDataProvider.');
  return value;
}
