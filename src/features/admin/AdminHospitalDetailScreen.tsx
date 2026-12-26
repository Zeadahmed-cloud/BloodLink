import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Badge, ConfirmDialog, EmptyState, Field, Panel, Row, SectionTitle } from '@/components/BloodLinkUI';
import { Button } from '@/components/Button';
import { ScreenTitleBar } from '@/components/AppChrome';
import { Screen } from '@/components/Screen';
import { AdminNavigation } from '@/features/admin/AdminNavigation';
import { listAdminHospitals, listHospitalAccessEvents, setHospitalAccessState, type AdminHospital, type HospitalAccessEvent } from '@/services/bloodlinkApi';
import { colors, fontFamily } from '@/constants/theme';

export function AdminHospitalDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [hospital, setHospital] = useState<AdminHospital | null>(null);
  const [events, setEvents] = useState<HospitalAccessEvent[]>([]);
  const [loading, setLoading] = useState(false);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');
  const [reason, setReason] = useState('');
  const [confirmVisible, setConfirmVisible] = useState(false);
  const [action, setAction] = useState<'suspend' | 'reactivate'>('suspend');

  const refresh = useCallback(async () => {
    if (!id) return;
    setLoading(true); setError('');
    try {
      const [hospitals, history] = await Promise.all([listAdminHospitals(), listHospitalAccessEvents(id)]);
      const found = hospitals.find(item => item.id === id);
      if (!found) throw new Error('This facility was not found or is unavailable.');
      setHospital(found); setEvents(history);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to load facility details.'); }
    finally { setLoading(false); }
  }, [id]);
  useFocusEffect(useCallback(() => { void refresh(); }, [refresh]));

  const approved = hospital?.verification_status === 'approved';
  const suspended = hospital?.access_state === 'suspended';
  const statusText = useMemo(() => !hospital ? '' : suspended ? 'Suspended' : hospital.verification_status, [hospital, suspended]);

  async function commit() {
    if (!hospital) return;
    setWorking(true); setError('');
    try {
      await setHospitalAccessState(hospital.id, action, reason);
      setConfirmVisible(false); setReason('');
      await refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'The hospital access change could not be saved.'); }
    finally { setWorking(false); }
  }

  return <Screen refreshing={loading} onRefresh={() => { void refresh(); }}>
    <ScreenTitleBar title="Facility details" eyebrow="Hospital management" onBack={() => router.back()} />
    <AdminNavigation />
    {loading && !hospital ? <Panel><View style={{ minHeight: 100, alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator color={colors.primary} /></View></Panel> : null}
    {error ? <Panel><Text accessibilityRole="alert" style={{ color: colors.emergency, lineHeight: 20 }}>{error}</Text><Button label="Retry" variant="secondary" onPress={() => { void refresh(); }} /></Panel> : null}
    {!loading && !hospital && !error ? <EmptyState title="Facility not found" message="Return to Hospital Management and refresh the list." /> : null}
    {hospital ? <>
      <Panel>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <Text style={{ flex: 1, color: colors.text, fontSize: 19, fontWeight: '700' }}>{hospital.name}</Text>
          <Badge tone={suspended ? 'red' : approved ? 'teal' : hospital.verification_status === 'pending' ? 'amber' : 'gray'}>{statusText}</Badge>
        </View>
        <SectionTitle title="Facility information" />
        <Row icon="document-text-outline" title="License number" subtitle={hospital.license_number} />
        <Row icon="location-outline" title="Address" subtitle={hospital.address} />
        <Row icon="mail-outline" title="Email" subtitle={hospital.email} />
        <Row icon="call-outline" title="Phone" subtitle={hospital.phone} />
        <Row icon="time-outline" title="Registered" subtitle={new Date(hospital.created_at).toLocaleString()} />
      </Panel>
      <Panel>
        <SectionTitle title="Operational impact" />
        <Text style={{ color: colors.muted, fontFamily: fontFamily.regular, lineHeight: 20, fontSize: 12 }}>
          {hospital.accepted_request_count} accepted request(s) and {hospital.active_reserved_units} reserved unit(s) are currently recorded. These are aggregate counts only; patient request details and inventory quantities are not shown.
        </Text>
        <Text style={{ color: colors.muted, fontFamily: fontFamily.regular, lineHeight: 20, fontSize: 12 }}>
          Suspending access will leave requests, reservations, and inventory unchanged. Hospital staff will lose protected database access until an administrator reactivates this previously approved facility.
        </Text>
      </Panel>
      {approved ? <Panel>
        <SectionTitle title="Hospital access" />
        <Field label="Reason (optional)" value={reason} onChangeText={setReason} placeholder="Record why this change is being made" multiline />
        <Button label={suspended ? 'Reactivate hospital' : 'Suspend hospital'} variant={suspended ? 'primary' : 'quiet'} disabled={working}
          onPress={() => { setAction(suspended ? 'reactivate' : 'suspend'); setConfirmVisible(true); }} />
      </Panel> : <Panel>
        <Text style={{ color: colors.muted, lineHeight: 20 }}>Only approved hospitals can be suspended or reactivated. Pending and rejected applications remain under their original verification decision.</Text>
      </Panel>}
      <Panel>
        <SectionTitle title="Access change history" />
        {events.length === 0 ? <Text style={{ color: colors.muted }}>No suspension or reactivation events recorded.</Text> : events.map(event =>
          <Row key={event.id} icon={event.action === 'suspended' ? 'ban-outline' : 'checkmark-circle-outline'}
            title={event.action === 'suspended' ? 'Access suspended' : 'Access reactivated'}
            subtitle={`${event.actor_name} · ${new Date(event.created_at).toLocaleString()}${event.reason ? `\\nReason: ${event.reason}` : ''}`} />
        )}
      </Panel>
    </> : null}
    <ConfirmDialog visible={confirmVisible} title={action === 'suspend' ? 'Suspend this hospital?' : 'Reactivate this hospital?'}
      message={action === 'suspend'
        ? 'Hospital staff will lose access to protected hospital features. Accepted requests and existing reservations will remain unchanged, and no inventory will be altered.'
        : 'This restores protected access to a hospital that is still marked approved. Its verification history will remain unchanged.'}
      confirmLabel={working ? 'Saving…' : action === 'suspend' ? 'Suspend hospital' : 'Reactivate'}
      destructive={action === 'suspend'} onCancel={() => setConfirmVisible(false)} onConfirm={() => { void commit(); }} />
  </Screen>;
}
