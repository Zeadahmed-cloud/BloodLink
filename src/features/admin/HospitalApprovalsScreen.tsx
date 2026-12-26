import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Text, View } from 'react-native';
import { Redirect, useFocusEffect } from 'expo-router';
import { Badge, EmptyState, Field, Panel, Row, SectionTitle } from '@/components/BloodLinkUI';
import { Button } from '@/components/Button';
import { Icon } from '@/components/Icon';
import { Screen } from '@/components/Screen';
import { ScreenTitleBar } from '@/components/AppChrome';
import { useAuth } from '@/context/AuthContext';
import { AdminNavigation } from '@/features/admin/AdminNavigation';
import { listPendingHospitalApplications, reviewHospitalApplication, type HospitalVerificationApplication } from '@/services/bloodlinkApi';
import { colors } from '@/constants/theme';

export function HospitalApprovalsScreen() {
  const { role, loading: authLoading, signOut } = useAuth();
  const [applications, setApplications] = useState<HospitalVerificationApplication[]>([]);
  const [loading, setLoading] = useState(false);
  const [workingId, setWorkingId] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    setLoading(true); setError('');
    try { setApplications(await listPendingHospitalApplications()); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to load hospital applications.'); }
    finally { setLoading(false); }
  }, []);

  useFocusEffect(useCallback(() => {
    if (role === 'admin') void refresh();
  }, [role, refresh]));

  async function decide(application: HospitalVerificationApplication, approve: boolean) {
    setWorkingId(application.request_id); setError('');
    try {
      await reviewHospitalApplication(application.request_id, approve, note);
      setNote('');
      await refresh();
      Alert.alert(approve ? 'Hospital approved' : 'Application rejected', approve
        ? 'The facility and its initial staff membership were approved.'
        : 'The facility remains blocked from hospital features.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The review decision could not be saved.');
    } finally { setWorkingId(null); }
  }

  if (authLoading) return <Screen><View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}><ActivityIndicator color={colors.primary} /></View></Screen>;
  if (role !== 'admin') return <Redirect href="/" />;

  return <Screen refreshing={loading} onRefresh={() => { void refresh(); }}>
    <ScreenTitleBar title="Hospital verification" eyebrow="Administrator" right={<Badge tone="red">Admin only</Badge>} />
    <AdminNavigation />
    <Panel><SectionTitle title="Pending facility applications" /><Text style={{ color: colors.muted, lineHeight: 20 }}>Review the submitted facility details. Approval activates the facility and its initial representative; rejection keeps hospital access disabled.</Text><Button label={loading ? 'Refreshing…' : 'Refresh applications'} variant="secondary" disabled={loading || Boolean(workingId)} onPress={() => { void refresh(); }} /></Panel>
    {error ? <Panel><Text accessibilityRole="alert" style={{ color: colors.emergency, lineHeight: 20 }}>{error}</Text><Text style={{ color: colors.muted, fontSize: 12, marginTop: 6 }}>The database checks administrator permission for every list and review request.</Text></Panel> : null}
    {!loading && !error && applications.length === 0 ? <EmptyState icon="checkmark-done-outline" title="No pending applications" message="New hospital registration requests will appear here after a representative submits them." /> : null}
    {applications.map(application => <Panel key={application.request_id}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}><Text style={{ color: colors.text, fontSize: 17, fontWeight: '700', flex: 1 }}>{application.hospital_name}</Text><Badge tone="amber">Pending</Badge></View>
      <Row icon="document-text-outline" title="Facility license" subtitle={application.license_number} />
      <Row icon="location-outline" title="Registered address" subtitle={application.address} />
      <Row icon="mail-outline" title="Contact email" subtitle={application.contact_email} />
      <Row icon="call-outline" title="Facility phone" subtitle={application.phone} />
      <Row icon="person-outline" title="Applicant" subtitle={`${application.applicant_name || 'Representative'} · ${application.submitted_by.slice(0, 8)}`} />
      <Row icon="time-outline" title="Submitted" subtitle={new Date(application.submitted_at).toLocaleString()} />
      <Field label="Decision note (optional)" value={note} onChangeText={setNote} placeholder="Reason or review details" multiline />
      <Button label={workingId === application.request_id ? 'Saving decision…' : 'Approve facility'} loading={workingId === application.request_id} disabled={Boolean(workingId)} icon={<Icon name="checkmark-circle" color="#FFFFFF" />} onPress={() => Alert.alert('Approve this facility?', 'This activates the facility membership and creates its initial inventory records.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Approve', onPress: () => { void decide(application, true); } }])} />
      <Button label="Reject application" variant="quiet" disabled={Boolean(workingId)} onPress={() => Alert.alert('Reject this application?', 'The facility and representative will remain blocked from hospital features.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Reject', style: 'destructive', onPress: () => { void decide(application, false); } }])} />
    </Panel>)}
    <Panel><Text style={{ color: colors.muted, lineHeight: 20 }}>Every decision is rechecked by a protected Supabase function and records the administrator and decision time. Patient and hospital accounts cannot access this review operation.</Text></Panel>
    <Button label="Sign out administrator" variant="quiet" onPress={() => { void signOut().catch(reason => setError(reason instanceof Error ? reason.message : 'Unable to sign out.')); }} />
  </Screen>;
}
