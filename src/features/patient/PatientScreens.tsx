import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import * as DocumentPicker from 'expo-document-picker';
import { BrandHeader, ScreenTitleBar } from '@/components/AppChrome';
import { Badge, BloodTypeMark, ChoiceChips, ConfirmDialog, EmptyState, Field, FloatingAssistant, HospitalCard, MapPreview, Metric, Panel, RequestCard, Row, SectionTitle, ToggleRow } from '@/components/BloodLinkUI';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { Icon } from '@/components/Icon';
import { ProfileAvatar, ProfilePictureEditor } from '@/components/ProfilePicture';
import { Screen } from '@/components/Screen';
import { useAppData } from '@/context/AppDataContext';
import { useAuth } from '@/context/AuthContext';
import { useStoredPreferences } from '@/hooks/useStoredPreferences';
import { RequestUrgency } from '@/data/models';
import { deleteMedicalReport, listMedicalReports, listRequestHistory, subscribeToPatientRequest, uploadMedicalReport, type MedicalReportRow } from '@/services/bloodlinkApi';
import { askMedicalAssistant, extractMedicalReport, type AssistantMessage, type MedicalReportExtraction } from '@/services/medicalAiAssistant';
import { isSupabaseConfigured } from '@/services/supabase';
import { colors, fontFamily, radius, spacing } from '@/constants/theme';

const patientPreferenceDefaults = { urgentAlerts: true, quietHours: false };

function PatientTabFrame({ children }: { children: React.ReactNode }) {
  return <View style={{ flex: 1 }}><Screen bottomSafeArea={false}>{children}</Screen><FloatingAssistant /></View>;
}

export function PatientHomeScreen() {
  const router = useRouter();
  const { requests, hospitals, patientProfile } = useAppData();
  const active = requests.find(item => ['Under review', 'Accepted'].includes(item.status));
  return <PatientTabFrame>
    <BrandHeader />
    <View style={styles.greetingRow}><View style={{ flex: 1 }}><Text style={styles.greeting}>Welcome, {patientProfile.name || 'Patient'}</Text><Text style={styles.subline}>Account: #{patientProfile.patientId || '—'} · <Text style={{ color: colors.primary, fontFamily: fontFamily.bold }}>Type {patientProfile.bloodGroup || 'not set'}</Text></Text></View><Badge tone="blue">Patient</Badge></View>
    <View style={styles.emergencyCard}>
      <Badge tone="red" dot>Emergency dispatch</Badge>
      <Text style={styles.emergencyTitle}>Need blood urgently?</Text>
      <Text style={styles.emergencyBody}>Requests are routed to the approved facility you select. BloodLink does not contact emergency services.</Text>
      <Button label="Create blood request" onPress={() => router.push('/(patient)/create-request')} variant="secondary" icon={<Icon name="add-circle-outline" color={colors.emergency} />} />
    </View>
    {active ? <Panel>
      <View style={styles.rowBetween}><Badge tone={active.urgency === 'Emergency' ? 'red' : 'blue'} dot>Active request · {active.urgency}</Badge><BloodTypeMark group={active.bloodGroup} size="small" /></View>
      <Text style={styles.tinyStrong}>Created {active.elapsed} · {active.id}</Text>
      <Pressable onPress={() => router.push({ pathname: '/(patient)/request/[id]', params: { id: active.requestKey ?? active.id } })} style={styles.hospitalRow}><View style={styles.softIcon}><Icon name="business" size={17} color={colors.primary} /></View><View style={{ flex: 1 }}><Text style={styles.bodyStrong}>{active.facility}</Text><Text style={styles.smallText}>Status: {active.status}</Text></View><Icon name="arrow-forward" size={17} color={colors.muted} /></Pressable>
      <View style={styles.localNotice}><Icon name="time-outline" color={colors.primary} /><Text style={styles.smallText}>Current request status: {active.status}. Live transport tracking is not available.</Text></View>
    </Panel> : <Panel><Text style={styles.bodyStrong}>No active requests</Text><Text style={styles.smallText}>Create a request routed to an approved facility.</Text><Button label="Create request" onPress={() => router.push('/(patient)/create-request')} /></Panel>}
    <View style={styles.quickRow}>
      <QuickAction icon="water" label="Request blood" onPress={() => router.push('/(patient)/create-request')} />
      <QuickAction icon="map" label="Live map & banks" onPress={() => router.push('/(patient)/(tabs)/map')} />
      <QuickAction icon="reader" label="My requests" onPress={() => router.push('/(patient)/(tabs)/requests')} />
    </View>
    <SectionTitle title="Approved facilities" action="View directory" onAction={() => router.push('/(patient)/(tabs)/map')} />
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
      {hospitals.slice(0, 2).map(hospital => <View key={hospital.id} style={[styles.stockPreview, { width: 270 }]}>
        <View style={styles.rowBetween}><Badge tone="teal" dot>Approved facility</Badge></View>
        <Text style={styles.cardTitle}>{hospital.name}</Text>
        <Button label="View details" variant="secondary" onPress={() => router.push('/(patient)/(tabs)/map')} />
      </View>)}
    </ScrollView>
    <Panel><SectionTitle title="Activity" /><Text style={styles.smallText}>{requests.length} request{requests.length === 1 ? '' : 's'} on your account. Donation history and eligibility are not tracked by BloodLink.</Text></Panel>
  </PatientTabFrame>;
}

function QuickAction({ icon, label, onPress }: { icon: 'water' | 'map' | 'reader'; label: string; onPress: () => void }) {
  return <Pressable onPress={onPress} style={styles.quickAction}><View style={styles.quickIcon}><Icon name={icon} size={21} /></View><Text style={styles.quickText}>{label}</Text></Pressable>;
}

export function PatientRequestsScreen() {
  const router = useRouter();
  const { requests, updateRequestStatus, refresh, loading, error } = useAppData();
  const [tab, setTab] = useState('Active');
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState('All');
  const [urgency, setUrgency] = useState('All');
  const [cancelRequestId, setCancelRequestId] = useState<string | null>(null);
  const visible = useMemo(() => requests.filter(item => {
    const statusMatch = tab === 'Active' ? ['Under review', 'Accepted'].includes(item.status) : tab === 'Fulfilled' ? item.status === 'Fulfilled' : tab === 'Declined' ? item.status === 'Declined' : item.status === 'Cancelled';
    return statusMatch && (!query || `${item.id} ${item.facility} ${item.patient}`.toLowerCase().includes(query.toLowerCase())) && (group === 'All' || item.bloodGroup === group) && (urgency === 'All' || item.urgency === urgency);
  }), [group, query, requests, tab, urgency]);
  return <PatientTabFrame><BrandHeader /><View style={styles.titleRow}><View><Text style={styles.overline}>Patient dispatch</Text><Text style={styles.pageTitle}>My blood requests</Text></View><Button label={loading ? 'Refreshing…' : 'Refresh'} variant="quiet" disabled={loading} onPress={() => { void refresh(); }} /></View>
    <ChoiceChips values={['Active', 'Fulfilled', 'Declined', 'Cancelled'] as const} selected={tab} onSelect={setTab} />
    <Field label="" value={query} onChangeText={setQuery} placeholder="Search by case ID or hospital..." right={<Icon name="search" size={17} color={colors.muted} />} />
    <View style={styles.filterRows}><ChoiceChips label="Blood group" values={['All', 'O−', 'O+', 'A+', 'AB−'] as const} selected={group} onSelect={setGroup} /><ChoiceChips label="Urgency" values={['All', 'Emergency', 'Urgent', 'Normal'] as const} selected={urgency} onSelect={setUrgency} /></View>
    {error ? <Panel><Text accessibilityRole="alert" style={styles.errorText}>{error}</Text><Button label="Retry loading requests" variant="secondary" onPress={() => { void refresh(); }} /></Panel> : null}
    {visible.length === 0 ? <EmptyState icon="water-outline" title={loading ? 'Loading your requests' : 'No requests match these filters'} message={loading ? 'Refreshing the requests visible to your account.' : error ? 'The request list could not be refreshed. Try again.' : 'Change the filters or create a request.'} action={loading ? undefined : <Button label={error ? 'Retry' : 'Create blood request'} onPress={() => error ? void refresh() : router.push('/(patient)/create-request')} />} /> : visible.map(item => <RequestCard key={item.id} urgency={item.urgency}>
      <View style={styles.rowBetween}><Badge tone={item.urgency === 'Emergency' ? 'red' : item.urgency === 'Urgent' ? 'blue' : 'gray'} dot>{item.urgency} request</Badge><Text style={styles.tinyStrong}>{item.id}</Text></View>
      <View style={styles.cardTop}><BloodTypeMark group={item.bloodGroup} /><View style={{ flex: 1 }}><Text style={styles.cardTitle}>{item.units} blood unit{item.units === 1 ? '' : 's'} requested</Text><Text style={styles.smallText}>{item.distance ? `${item.facility} · ${item.distance}` : item.facility}</Text><Badge tone={item.status === 'Fulfilled' ? 'teal' : 'blue'}>{item.status}</Badge></View></View>
      {item.status === 'Fulfilled' ? <View style={styles.fulfilled}><Icon name="checkmark-circle" color={colors.primary} /><Text style={styles.bodyStrong}>Marked fulfilled by the facility</Text></View> : null}
        <Button label={item.status === 'Fulfilled' ? 'View fulfilled details' : 'Track request'} variant="secondary" onPress={() => router.push({ pathname: '/(patient)/request/[id]', params: { id: item.requestKey ?? item.id } })} />
      {item.status === 'Under review' ? <Pressable style={styles.cancelAction} onPress={() => setCancelRequestId(item.id)}><Text style={styles.cancelText}>Cancel request</Text></Pressable> : null}
    </RequestCard>)}
    <Panel><Text style={styles.smallText}>Requests are visible only to the selected approved facility. No dispatch, clinical approval, or emergency service is implied.</Text></Panel>
    <ConfirmDialog visible={cancelRequestId !== null} title="Cancel request?" message="Only a request that has not yet been accepted can be cancelled." confirmLabel="Cancel request" destructive onCancel={() => setCancelRequestId(null)} onConfirm={() => { if (cancelRequestId) void updateRequestStatus(cancelRequestId, 'Cancelled').catch(reason => Alert.alert('Could not cancel', reason instanceof Error ? reason.message : 'Try again.')); setCancelRequestId(null); }} />
  </PatientTabFrame>;
}

export function PatientMapScreen() {
  const { hospitals } = useAppData();
  const [query, setQuery] = useState('');
  const filtered = hospitals.filter(h => (!query || `${h.name} ${h.address}`.toLowerCase().includes(query.toLowerCase())));
  return <PatientTabFrame><BrandHeader /><View style={styles.titleRow}><View><Text style={styles.overline}>Approved directory</Text><Text style={styles.pageTitle}>Hospitals & blood centers</Text></View><Badge tone="teal" dot>{hospitals.length} facilities</Badge></View>
    <Field label="" value={query} onChangeText={setQuery} placeholder="Search hospitals or districts..." right={<Icon name="search" size={16} />} />
    <MapPreview role="patient" />
    <Panel><View style={styles.rowBetween}><Text style={styles.cardTitle}>{filtered.length} approved facilities</Text><Badge tone="blue">Directory</Badge></View><Text style={styles.smallText}>The illustrated map is not live. Stock levels, distance, and directions are not available without location and map services.</Text></Panel>
    {filtered.length ? filtered.map(hospital => <HospitalCard key={hospital.id}><View style={styles.rowBetween}><View style={{ flex: 1 }}><Text style={styles.cardTitle}>{hospital.name}</Text><Text style={styles.smallText}>{hospital.address}</Text></View><Badge tone="teal">Approved</Badge></View><Button label="Directions unavailable" variant="secondary" onPress={() => Alert.alert('Maps not connected', 'Live directions need a maps integration.')} /></HospitalCard>) : <EmptyState title="No approved facilities found" message="Try another name or district." />}
  </PatientTabFrame>;
}

export function PatientProfileScreen() {
  const router = useRouter();
  const { signOut, resetPassword } = useAuth();
  const { requests, notifications, patientProfile: profile } = useAppData();
  const [signingOut, setSigningOut] = useState(false);
  const signOutLock = useRef(false);
  async function handleSignOut() {
    if (signOutLock.current) return;
    signOutLock.current = true;
    setSigningOut(true);
    try {
      await signOut();
      router.replace('/auth/patient');
    } catch (reason) {
      Alert.alert('Could not sign out', reason instanceof Error ? reason.message : 'Try again.');
    } finally {
      signOutLock.current = false;
      setSigningOut(false);
    }
  }
  return <PatientTabFrame><BrandHeader /><View style={styles.titleRow}><View><Text style={styles.overline}>Patient account</Text><Text style={styles.pageTitle}>User Profile</Text></View></View><Panel style={styles.profileHero}><ProfileAvatar name={profile.name || 'Patient'} size={59} /><View style={{ flex: 1 }}><Text style={styles.cardTitle}>{profile.name || 'Patient'}</Text><Text style={styles.smallText}>{profile.email}</Text><Text style={styles.smallText}><Icon name="call" size={12} color={colors.primary} /> {profile.phone || 'Phone not provided'}</Text></View><Badge tone="teal">Patient</Badge><View style={styles.divider} /><View style={styles.infoTile}><BloodTypeMark group={profile.bloodGroup || '—'} size="small" /><View><Text style={styles.tinyStrong}>Blood group</Text><Text style={styles.smallText}>{profile.bloodGroup ? 'User supplied profile value' : 'Not set'}</Text></View></View><View style={styles.infoTile}><Icon name="person-outline" color={colors.primary} /><View><Text style={styles.tinyStrong}>Account ID</Text><Text style={styles.smallText}>{profile.patientId || '—'}</Text></View></View><View style={styles.infoTile}><Icon name="navigate" color={colors.blue} /><View><Text style={styles.tinyStrong}>Dispatch location</Text><Text style={styles.smallText}>{profile.location || 'Not set'}</Text></View></View></Panel>
    <View style={styles.metricRow}><Metric value={requests.filter(x => ['Under review', 'Accepted'].includes(x.status)).length} label="Active requisitions" /><Metric value={requests.length} label="Total requests" tone="blue" /><Metric value={requests.filter(item => item.status === 'Fulfilled').reduce((total, item) => total + item.units, 0)} label="Fulfilled units" /></View>
    <Panel><SectionTitle title="Account credentials" /><Row icon="person-outline" title="Edit profile" subtitle="Name, phone, blood group & location" onPress={() => router.push('/(patient)/edit-profile')} /><Row icon="key-outline" title="Reset password" subtitle="Send a password reset email" onPress={() => { void resetPassword(profile.email).then(() => Alert.alert('Password reset', 'If an account exists for this address, a reset email has been sent.')).catch(reason => Alert.alert('Could not send reset email', reason instanceof Error ? reason.message : 'Try again.')); }} /></Panel>
    <Panel><SectionTitle title="Clinical activity" /><Row icon="reader-outline" title="My requests" subtitle="Your blood request history" right={<Badge tone="blue">{requests.length} listed</Badge>} onPress={() => router.push('/(patient)/(tabs)/requests')} /><Row icon="notifications-outline" title="Notifications" subtitle="Request updates" right={<Badge tone="red">{notifications.filter(item => item.unread).length} unread</Badge>} onPress={() => router.push('/(patient)/notifications')} /></Panel>
    <Panel><SectionTitle title="App preferences" /><Row icon="language-outline" title="Language" subtitle="Interface language" right={<View style={styles.locationText}><Text style={styles.tinyStrong}>English (US)</Text><Icon name="chevron-forward" size={14} color={colors.muted} /></View>} onPress={() => router.push('/(patient)/settings')} /><Row icon="options-outline" title="Notification settings" subtitle="Local preferences; device push is not configured" onPress={() => router.push('/(patient)/settings')} /></Panel>
    <Panel><SectionTitle title="Support" /><Row icon="help-circle-outline" title="Help center & FAQs" subtitle="Donation criteria and guidelines" onPress={() => router.push('/(patient)/settings')} /><Row icon="headset-outline" title="Contact clinical support" subtitle="Support details are not connected" onPress={() => Alert.alert('Support unavailable', 'Contact support will be configured for a future release.')} /></Panel>
    <Button label={signingOut ? 'Logging out…' : 'Log out'} variant="quiet" loading={signingOut} disabled={signingOut} onPress={() => { void handleSignOut(); }} />
  </PatientTabFrame>;
}

export function EditPatientProfileScreen() {
  const router = useRouter();
  const { patientProfile, updatePatientProfile } = useAppData();
  const [name, setName] = useState(patientProfile.name);
  const [phone, setPhone] = useState(patientProfile.phone);
  const [location, setLocation] = useState(patientProfile.location);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [bloodGroup, setBloodGroup] = useState(patientProfile.bloodGroup);
  useEffect(() => { setName(patientProfile.name); setPhone(patientProfile.phone); setLocation(patientProfile.location); setBloodGroup(patientProfile.bloodGroup); }, [patientProfile]);
  async function save() {
    if (!name.trim() || !phone.trim() || !location.trim()) { setError('Complete the required fields before saving.'); return; }
    setSaving(true); setError('');
    try { await updatePatientProfile({ ...patientProfile, name: name.trim(), phone: phone.trim(), location: location.trim(), bloodGroup }); router.back(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to save the profile.'); }
    finally { setSaving(false); }
  }
  return <Screen><ScreenTitleBar title="Edit Profile" onBack={() => router.back()} /><ProfilePictureEditor name={name || patientProfile.name || 'Patient'} />
    <Field label="Full name *" value={name} onChangeText={setName} placeholder="Full name" autoCapitalize="words" /><Field label="Phone number *" value={phone} onChangeText={setPhone} keyboardType="phone-pad" /><ChoiceChips label="Blood group · user supplied" values={['A+', 'A−', 'B+', 'B−', 'O+', 'O−', 'AB+', 'AB−'] as const} selected={bloodGroup} onSelect={setBloodGroup} />
    <Field label="Registered dispatch location *" value={location} onChangeText={setLocation} /><Panel><SectionTitle title="Privacy" /><Text style={styles.smallText}>Your profile details are restricted to your account. The hospital request queue does not expose your name, phone number, or notes.</Text></Panel>
    {error ? <Text style={styles.errorText}>{error}</Text> : null}<Button label="Save changes" onPress={() => void save()} loading={saving} icon={<Icon name="save-outline" color="#FFFFFF" />} /><Button label="Cancel" variant="quiet" onPress={() => router.back()} />
  </Screen>;
}

export function CreateBloodRequestScreen() {
  const router = useRouter();
  const { hospitalId: routedHospitalId, bloodGroup: routedBloodGroup, units: routedUnits, neededAt: routedNeededAt,
    reportId: routedReportId, reportName: routedReportName, reportMimeType: routedReportMimeType, reportSizeBytes: routedReportSize } =
    useLocalSearchParams<{ hospitalId?: string; bloodGroup?: string; units?: string; neededAt?: string; reportId?: string; reportName?: string; reportMimeType?: string; reportSizeBytes?: string }>();
  const { addRequest, hospitals, loading: dataLoading, refresh } = useAppData();
  const [step, setStep] = useState(1);
  const [group, setGroup] = useState(() => ['A+', 'A−', 'B+', 'B−', 'O+', 'O−', 'AB+', 'AB−'].includes((routedBloodGroup ?? '').replace(/-/g, '−')) ? (routedBloodGroup ?? '').replace(/-/g, '−') : '');
  const [units, setUnits] = useState(() => { const value = Number(routedUnits); return Number.isInteger(value) && value >= 1 && value <= 10 ? value : 0; });
  const [urgency, setUrgency] = useState<RequestUrgency | ''>('');
  const [facilityId, setFacilityId] = useState('');
  const [notes, setNotes] = useState('');
  const [date, setDate] = useState(routedNeededAt ?? '');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [report, setReport] = useState<MedicalReportRow | null>(() => routedReportId && routedReportName && routedReportMimeType
    ? { id: routedReportId, file_name: routedReportName, mime_type: routedReportMimeType, size_bytes: Number(routedReportSize) || 0, created_at: new Date().toISOString(), extraction_status: 'complete' }
    : null);
  const [uploadingReport, setUploadingReport] = useState(false);
  const submitLock = useRef(false);
  const facility = hospitals.find(item => item.id === facilityId)?.name ?? '';
  const hasAiDraft = Boolean(routedReportId || routedBloodGroup || routedUnits || routedNeededAt);
  useFocusEffect(useCallback(() => { void refresh(); }, [refresh]));
  useEffect(() => {
    if (routedHospitalId && hospitals.some(item => item.id === routedHospitalId)) setFacilityId(routedHospitalId);
  }, [hospitals, routedHospitalId]);
  useEffect(() => {
    const normalizedGroup = (routedBloodGroup ?? '').replace(/-/g, '−');
    if (['A+', 'A−', 'B+', 'B−', 'O+', 'O−', 'AB+', 'AB−'].includes(normalizedGroup)) setGroup(normalizedGroup);
    const routedCount = Number(routedUnits);
    if (Number.isInteger(routedCount) && routedCount >= 1 && routedCount <= 10) setUnits(routedCount);
    if (routedNeededAt) setDate(routedNeededAt);
  }, [routedBloodGroup, routedNeededAt, routedUnits]);
  function review() {
    if (!group || !urgency || !Number.isInteger(units) || units < 1 || units > 10 || !hospitals.some(item => item.id === facilityId)) { setError('Choose a blood group, urgency, 1–10 units, and an active approved facility.'); return; }
    if (date.trim() && (Number.isNaN(Date.parse(date)) || new Date(date).getTime() < Date.now())) { setError('Enter a valid future date and time, or leave it blank.'); return; }
    setError(''); setStep(2);
  }
  async function submit() {
    if (submitLock.current || !group || !urgency || units < 1 || units > 10 || !facilityId) return;
    submitLock.current = true;
    setSaving(true); setError('');
    try {
      const id = await addRequest({ id: 'pending', bloodGroup: group, units, urgency, status: 'Under review', patient: 'You', facility, hospitalId: facilityId, neededAt: date.trim() ? new Date(date).toISOString() : null, ward: '', distance: '', elapsed: '', notes: notes.trim(), reportId: report?.id ?? null });
      router.replace({ pathname: '/(patient)/request/[id]', params: { id } });
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to save the request. Try again.'); }
    finally { submitLock.current = false; setSaving(false); }
  }
  async function chooseReport() {
    try {
      const result = await DocumentPicker.getDocumentAsync({ type: ['application/pdf', 'image/jpeg', 'image/png'], copyToCacheDirectory: true, multiple: false });
      if (result.canceled) return;
      const asset = result.assets[0];
      const mimeType = asset.mimeType ?? (asset.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : /\.jpe?g$/i.test(asset.name) ? 'image/jpeg' : asset.name.toLowerCase().endsWith('.png') ? 'image/png' : '');
      setUploadingReport(true);
      setReport(await uploadMedicalReport({ uri: asset.uri, fileName: asset.name, mimeType, sizeBytes: asset.size }));
      setError('');
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'The report could not be uploaded.'); }
    finally { setUploadingReport(false); }
  }
  return <Screen><ScreenTitleBar title={step === 1 ? 'Create Blood Request' : 'Review request'} subtitle={step === 1 ? 'Step 1 of 2 · Request details' : 'Step 2 of 2 · Check the information'} onBack={() => step === 2 ? setStep(1) : router.back()} />
    <View style={styles.stepBar}><View style={[styles.stepProgress, { width: step === 1 ? '50%' : '100%' }]} /></View>
    {step === 1 ? <>
      <Panel style={styles.smartPanel}><View style={styles.rowBetween}><View style={styles.rowTitleWithIcon}><Icon name="sparkles" color={colors.primary} /><Text style={styles.bodyStrong}>Smart autofill preview</Text></View><Badge tone={hasAiDraft ? 'blue' : 'gray'}>{hasAiDraft ? 'AI draft · review' : 'Available on assistant'}</Badge></View><Text style={styles.smallText}>{hasAiDraft ? 'These fields came from your reviewed report extraction. Check and edit every value before continuing.' : 'Upload a report in the Medical AI Assistant to extract a draft. You can also enter all details manually.'}</Text></Panel>
      <ChoiceChips label="Patient blood type" values={['A+', 'A−', 'B+', 'B−', 'O+', 'O−', 'AB+', 'AB−'] as const} selected={group} onSelect={setGroup} />
      <Panel><View style={styles.rowBetween}><Text style={styles.fieldLabel}>Units needed</Text><Badge tone="teal">{units} selected</Badge></View><View style={styles.stepper}><Pressable accessibilityRole="button" accessibilityLabel="Remove one unit" disabled={units <= 0} onPress={() => setUnits(Math.max(0, units - 1))} style={styles.stepAdjust}><Icon name="remove" size={18} color={colors.primary} /></Pressable><Text style={styles.unitValue}>{units} {units === 1 ? 'unit' : 'units'}</Text><Pressable accessibilityRole="button" accessibilityLabel="Add one unit" disabled={units >= 10} onPress={() => setUnits(Math.min(10, units + 1))} style={styles.stepAdjust}><Icon name="add" size={18} color={colors.primary} /></Pressable></View><Text style={styles.smallText}>Choose 1–10 units. Confirm the quantity with your care team.</Text></Panel>
      <ChoiceChips label="Urgency level · choose one" values={['Normal', 'Urgent', 'Emergency'] as const} selected={urgency as RequestUrgency} onSelect={setUrgency} />
      {urgency ? <Panel style={urgency === 'Emergency' ? styles.emergencyPanel : undefined}><Badge tone={urgency === 'Emergency' ? 'red' : urgency === 'Urgent' ? 'blue' : 'gray'} dot>{urgency} · {urgency === 'Emergency' ? 'Immediate care' : urgency === 'Urgent' ? 'Within 12 hours' : 'Scheduled'}</Badge><Text style={styles.smallText}>{urgency === 'Emergency' ? 'Emergency is a request label; it does not contact a hospital or emergency service.' : 'Use the urgency identified by your care team.'}</Text></Panel> : null}
      {hospitals.length ? <ChoiceChips label="Approved target hospital / facility" values={hospitals.map(item => item.name)} selected={facility} onSelect={name => { const selected = hospitals.find(item => item.name === name); if (selected) setFacilityId(selected.id); }} /> : <Panel><Text style={styles.smallText}>{dataLoading ? 'Loading approved facilities…' : 'No approved facilities are currently available. A request cannot be sent until an approved facility is listed.'}</Text></Panel>}
      <Field label="Required schedule (optional)" value={date} onChangeText={setDate} placeholder="For example: 2026-10-21 14:30" right={<Icon name="calendar-outline" color={colors.primary} />} />
      <Panel><SectionTitle title="Attached medical document" action="Optional" />{report ? <View style={styles.notificationRow}><Icon name="lock-closed-outline" color={colors.primary} /><View style={{ flex: 1 }}><Text style={styles.bodyStrong}>{report.file_name}</Text><Text style={styles.smallText}>Stored privately · linked when the request is submitted</Text></View><Pressable accessibilityRole="button" accessibilityLabel="Remove attached report" onPress={() => setReport(null)}><Icon name="close-circle-outline" color={colors.muted} /></Pressable></View> : null}<Button label={uploadingReport ? 'Uploading securely…' : report ? 'Replace report' : 'Choose a report'} variant="secondary" disabled={uploadingReport || saving} onPress={() => { void chooseReport(); }} /><Text style={styles.smallText}>Optional · PDF, JPG, or PNG up to 10 MB. Private to your account; OCR is not enabled.</Text></Panel>
      <Field label="Private request notes" value={notes} onChangeText={setNotes} placeholder="For your own reference; these notes are not shared with the facility." multiline />
      {error ? <Text style={styles.errorText}>{error}</Text> : null}<Button label="Review request" onPress={review} icon={<Icon name="arrow-forward" color="#FFFFFF" />} />
    </> : <>
      <Panel><SectionTitle title="Request summary" /><View style={styles.cardTop}><BloodTypeMark group={group} /><View><Text style={styles.cardTitle}>{units} blood unit{units === 1 ? '' : 's'} requested</Text><Text style={styles.smallText}>{urgency} priority</Text></View></View><Row icon="business-outline" title="Target facility" subtitle={facility} right={<Badge tone="gray">User entered</Badge>} /><Row icon="calendar-outline" title="Required schedule" subtitle={date || 'Not specified'} /><Row icon="document-text-outline" title="Medical report" subtitle={report?.file_name ?? 'Not attached'} /><Row icon="reader-outline" title="Additional notes" subtitle={notes.trim() || 'None provided'} /></Panel>
      <Panel style={styles.localNotice}><Icon name="information-circle" color={colors.blue} /><Text style={styles.smallText}>The request will be routed only to the selected approved facility. This does not contact emergency services or arrange clinical care.</Text></Panel>
      {error ? <Text accessibilityRole="alert" style={styles.errorText}>{error}</Text> : null}<Button label="Submit request" onPress={() => void submit()} disabled={!group || !urgency || units < 1 || units > 10 || !facilityId || uploadingReport} loading={saving} icon={<Icon name="checkmark" color="#FFFFFF" />} /><Button label="Back to edit" variant="secondary" disabled={saving} onPress={() => setStep(1)} />
    </>}
  </Screen>;
}

export function PatientRequestDetailScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { requests, updateRequestStatus, loading } = useAppData();
  const request = requests.find(item => item.id === id || item.requestKey === id);
  const [history, setHistory] = useState<{ id: string; to_status: string; note: string | null; created_at: string }[]>([]);
  const [historyError, setHistoryError] = useState('');
  useEffect(() => {
    if (!request?.requestKey || !isSupabaseConfigured) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const loadHistory = () => { void listRequestHistory(request.requestKey!).then(rows => { if (alive) { setHistory(rows); setHistoryError(''); } }).catch(reason => { if (alive) setHistoryError(reason instanceof Error ? reason.message : 'Unable to load request history.'); }); };
    loadHistory();
    const unsubscribe = subscribeToPatientRequest(request.requestKey, () => { if (timer) clearTimeout(timer); timer = setTimeout(loadHistory, 250); });
    return () => { alive = false; if (timer) clearTimeout(timer); unsubscribe(); };
  }, [request?.requestKey]);
  if (!request) return <Screen><ScreenTitleBar title="Request unavailable" onBack={() => router.back()} /><EmptyState title={loading ? 'Loading request' : 'Request not found'} message={loading ? 'Checking records available to your account.' : 'This request may have been removed or is not available to this account.'} /></Screen>;
  const isFulfilled = request.status === 'Fulfilled';
  const canCancel = request.status === 'Under review';
  const cancel = () => Alert.alert('Cancel request?', 'Only a submitted request that has not been accepted can be cancelled.', [
    { text: 'Keep request', style: 'cancel' },
    { text: 'Cancel request', style: 'destructive', onPress: () => { void updateRequestStatus(request.id, 'Cancelled').catch(reason => Alert.alert('Could not cancel', reason instanceof Error ? reason.message : 'Try again.')); } },
  ]);
  const historyLabel = (status: string) => status === 'submitted' ? 'Submitted' : status === 'accepted' ? 'Accepted by facility' : status === 'declined' ? 'Declined by facility' : status === 'cancelled' ? 'Cancelled' : 'Marked fulfilled';
  return <Screen><ScreenTitleBar title="Request Details" subtitle={request.id} onBack={() => router.back()} />
    <Panel><View style={styles.rowBetween}><Badge tone={request.urgency === 'Emergency' ? 'red' : 'blue'} dot>{request.urgency} request</Badge><Badge tone={request.status === 'Fulfilled' ? 'teal' : 'blue'}>{request.status}</Badge></View><View style={styles.cardTop}><BloodTypeMark group={request.bloodGroup} /><View style={{ flex: 1 }}><Text style={styles.cardTitle}>{request.id}</Text><Text style={styles.smallText}>{request.units} unit{request.units > 1 ? 's' : ''}</Text></View></View></Panel>
    <Panel><SectionTitle title="Request history" />{historyError ? <Text style={styles.errorText}>{historyError}</Text> : null}{history.map(item => <TrackStep key={item.id} label={historyLabel(item.to_status)} note={`${new Date(item.created_at).toLocaleString()}${item.note ? ` · ${item.note}` : ''}`} complete />)}{history.length === 0 && !historyError ? <Text style={styles.smallText}>No status history is available yet.</Text> : null}</Panel>
    <Panel><SectionTitle title="Target facility" /><Text style={styles.cardTitle}>{request.facility}</Text><Text style={styles.smallText}>This request was routed to the selected approved facility.</Text><MapPreview compact /><Button label="Directions unavailable" variant="secondary" onPress={() => Alert.alert('Maps not connected', 'Directions require a maps integration.')} /></Panel>
    <Panel><SectionTitle title="Request summary" /><View style={styles.rowBetween}><View><Text style={styles.tinyStrong}>Blood type</Text><Text style={styles.cardTitle}>{request.bloodGroup}</Text></View><View><Text style={styles.tinyStrong}>Units</Text><Text style={styles.bodyStrong}>{request.units}</Text></View></View><Row icon="person-outline" title="Patient" subtitle="You" /><Row icon="medical-outline" title="Care location" subtitle={request.ward} /><Row icon="document-text-outline" title="Additional notes" subtitle={request.notes} /></Panel>
    {canCancel ? <Button label="Cancel request" variant="quiet" onPress={cancel} /> : null}
    <Panel style={styles.safetyNotice}><Text style={styles.bodyStrong}>Need emergency help?</Text><Text style={styles.smallText}>For an immediate medical emergency, contact local emergency services or your care team directly.</Text></Panel>
  </Screen>;
}

function TrackStep({ label, note, complete = false, current = false }: { label: string; note: string; complete?: boolean; current?: boolean }) {
  return <View style={styles.trackStep}><View style={[styles.trackIcon, complete && styles.trackComplete, current && styles.trackCurrent]}><Icon name={complete ? 'checkmark' : current ? 'time-outline' : 'ellipse-outline'} size={13} color={complete || current ? '#FFFFFF' : colors.muted} /></View><View style={styles.trackCopy}><Text style={[styles.bodyStrong, current && { color: colors.primary }]}>{label}</Text><Text style={styles.smallText}>{note}</Text></View></View>;
}

export function MedicalAssistantScreen() {
  const router = useRouter();
  const { session } = useAuth();
  const [reports, setReports] = useState<MedicalReportRow[]>([]);
  const [uploading, setUploading] = useState(false);
  const [deletingReportId, setDeletingReportId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [extractingReportId, setExtractingReportId] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [extractionError, setExtractionError] = useState<string | null>(null);
  const [extraction, setExtraction] = useState<MedicalReportExtraction | null>(null);
  const [extractionReport, setExtractionReport] = useState<MedicalReportRow | null>(null);
  const [messages, setMessages] = useState<Array<AssistantMessage & { id: string }>>([]);
  const [draft, setDraft] = useState('');
  const [chatLoading, setChatLoading] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [chatConsent, setChatConsent] = useState(false);
  const refreshReports = async () => {
    try { setReports(await listMedicalReports()); setLoadError(null); }
    catch (reason) { setLoadError(reason instanceof Error ? reason.message : 'Could not load private reports.'); }
  };
  useEffect(() => {
    setMessages([]); setExtraction(null); setExtractionReport(null); setChatConsent(false); setChatError(null); setExtractionError(null);
    if (session) void refreshReports();
    else { setReports([]); setLoadError(null); }
  }, [session?.user.id]);
  const chooseReport = async () => {
    if (!session) { Alert.alert('Sign in required', 'Sign in to upload a private medical report.'); return; }
    try {
      const result = await DocumentPicker.getDocumentAsync({ type: ['application/pdf', 'image/jpeg', 'image/png'], copyToCacheDirectory: true, multiple: false });
      if (result.canceled) return;
      const asset = result.assets[0];
      const mimeType = asset.mimeType ?? (asset.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : /\.jpe?g$/i.test(asset.name) ? 'image/jpeg' : asset.name.toLowerCase().endsWith('.png') ? 'image/png' : '');
      setUploading(true);
      await uploadMedicalReport({ uri: asset.uri, fileName: asset.name, mimeType, sizeBytes: asset.size });
      await refreshReports();
      Alert.alert('Report uploaded', 'The report is stored privately in your account. No OCR or medical interpretation was performed.');
    } catch (reason) { Alert.alert('Upload failed', reason instanceof Error ? reason.message : 'Try again when your connection is available.'); }
    finally { setUploading(false); }
  };
  async function processReport(report: MedicalReportRow) {
    setExtractingReportId(report.id); setExtractionError(null); setExtraction(null); setExtractionReport(null);
    try {
      const result = await extractMedicalReport(report.id);
      setExtraction(result); setExtractionReport(report);
      await refreshReports();
    } catch (reason) {
      setExtractionError(reason instanceof Error ? reason.message : 'The report could not be processed. Try again.');
    } finally { setExtractingReportId(null); }
  }
  function confirmReportProcessing(report: MedicalReportRow) {
    Alert.alert('Send report to Google Gemini?', 'If you continue, this private report will be sent to Google Gemini to extract only clearly stated blood group, requested units, and needed date/time. Do not continue unless you agree. The result is a draft for your review, not medical advice.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'I consent · extract fields', onPress: () => { void processReport(report); } },
    ]);
  }
  function confirmReportDeletion(report: MedicalReportRow) {
    Alert.alert('Delete private report?', `Delete “${report.file_name}” from your account? This cannot be undone.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => { void removeReport(report); } },
    ]);
  }
  async function removeReport(report: MedicalReportRow) {
    if (deletingReportId || extractingReportId === report.id) return;
    setDeletingReportId(report.id);
    setDeleteError(null);
    try {
      await deleteMedicalReport(report.id);
      setReports(current => current.filter(item => item.id !== report.id));
      if (extractionReport?.id === report.id) {
        setExtraction(null);
        setExtractionReport(null);
        setExtractionError(null);
      }
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : 'The report could not be deleted. Try again.';
      setDeleteError(message);
      await refreshReports();
    } finally { setDeletingReportId(null); }
  }
  async function runChat(history: Array<AssistantMessage & { id: string }>) {
    setChatLoading(true); setChatError(null);
    try {
      const answer = await askMedicalAssistant(history.map(({ role, content }) => ({ role, content })));
      setMessages([...history, { id: `${Date.now()}-assistant`, role: 'assistant', content: answer }]);
    } catch (reason) {
      setMessages(history);
      setChatError(reason instanceof Error ? reason.message : 'The assistant could not respond. Try again.');
    } finally { setChatLoading(false); }
  }
  function submitChat() {
    const content = draft.trim();
    if (!content || chatLoading || !session) return;
    const next = [...messages, { id: `${Date.now()}-user`, role: 'user' as const, content }];
    setMessages(next); setDraft('');
    void runChat(next);
  }
  function sendChat() {
    if (!draft.trim() || chatLoading) return;
    if (chatConsent) { submitChat(); return; }
    Alert.alert('Before chatting with Gemini', 'Your message and recent in-memory chat history will be processed by Google Gemini. Do not include unrelated sensitive medical details. This assistant cannot provide medical advice.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Continue', onPress: () => { setChatConsent(true); submitChat(); } },
    ]);
  }
  function useReviewedExtraction() {
    if (!extraction || !extractionReport) return;
    const params: Record<string, string> = {
      reportId: extractionReport.id,
      reportName: extractionReport.file_name,
      reportMimeType: extractionReport.mime_type,
      reportSizeBytes: String(extractionReport.size_bytes),
    };
    const bloodGroup = extraction.blood_group.value?.replace(/-/g, '−');
    if (bloodGroup && ['A+', 'A−', 'B+', 'B−', 'O+', 'O−', 'AB+', 'AB−'].includes(bloodGroup)) params.bloodGroup = bloodGroup;
    const units = extraction.units.value;
    if (units !== null && units >= 1 && units <= 10) params.units = String(units);
    if (extraction.needed_at.value) params.neededAt = extraction.needed_at.value;
    router.push({ pathname: '/(patient)/create-request', params });
  }
  const extractionRows = extraction ? [
    { label: 'Blood group', field: extraction.blood_group, value: extraction.blood_group.value },
    { label: 'Requested units', field: extraction.units, value: extraction.units.value },
    { label: 'Needed date / time', field: extraction.needed_at, value: extraction.needed_at.value },
  ] : [];
  return <Screen><ScreenTitleBar title="Medical AI Assistant" onBack={() => router.back()} />
    <View style={styles.rowBetween}><Text style={styles.overline}>BloodLink patient assistant</Text><Badge tone="blue" dot>Gemini · draft only</Badge></View>
    <Panel style={styles.safetyNotice}><View style={styles.rowTitleWithIcon}><Icon name="shield-checkmark" color={colors.primary} /><Text style={styles.bodyStrong}>Medical safety & privacy</Text></View><Text style={styles.smallText}>This assistant can help with BloodLink and blood request information. It does not diagnose, interpret results, or recommend treatment or medicine. Chat messages and reports are processed by Google Gemini only after you choose to continue.</Text></Panel>
    <Panel><View style={styles.assistantSectionHeader}><Text style={styles.assistantSectionTitle} numberOfLines={2}>Chat with the assistant</Text><View style={styles.assistantSectionBadge}><Text style={styles.assistantSectionBadgeText} numberOfLines={1}>In-memory history</Text></View></View>
      {messages.length === 0 ? <View style={styles.chatEmpty}><Icon name="chatbubble-ellipses-outline" size={22} color={colors.primary} /><Text style={styles.bodyStrong}>How can I help with BloodLink?</Text><Text style={styles.smallText}>Ask how to create a request, select an approved hospital, or track request status.</Text></View> : null}
      <ScrollView style={styles.chatMessages} contentContainerStyle={styles.chatMessagesContent} nestedScrollEnabled keyboardShouldPersistTaps="handled">
        {messages.map(message => <View key={message.id} style={[styles.chatBubble, message.role === 'user' ? styles.chatUserBubble : styles.chatAssistantBubble]}><Text style={[styles.chatBubbleText, message.role === 'user' && styles.chatUserText]}>{message.content}</Text></View>)}
        {chatLoading ? <View style={[styles.chatBubble, styles.chatAssistantBubble]}><Text style={styles.smallText}>Thinking…</Text></View> : null}
      </ScrollView>
      {chatError ? <View><Text accessibilityRole="alert" style={styles.errorText}>{chatError}</Text><Pressable accessibilityRole="button" disabled={chatLoading} onPress={() => { if (messages.length) void runChat(messages); }}><Text style={styles.sectionAction}>Retry response</Text></Pressable></View> : null}
      <View style={styles.chatComposer}><TextInput accessibilityLabel="Message the BloodLink assistant" value={draft} onChangeText={setDraft} placeholder="Ask about BloodLink…" placeholderTextColor={colors.muted} multiline maxLength={2000} editable={!chatLoading} style={styles.chatInput} />
        <Pressable accessibilityRole="button" accessibilityLabel="Send message" accessibilityState={{ disabled: !draft.trim() || chatLoading }} disabled={!draft.trim() || chatLoading} onPress={sendChat} style={[styles.chatSend, (!draft.trim() || chatLoading) && styles.chatSendDisabled]}><Icon name="arrow-up" color="#FFFFFF" size={18} /></Pressable></View>
      <Text style={styles.tinyStrong}>Chat history is kept in memory on this screen and is not saved to BloodLink.</Text>
    </Panel>
    <Panel><View style={styles.assistantSectionHeader}><Text style={styles.assistantSectionTitle} numberOfLines={2}>Private medical reports</Text><View style={styles.assistantSectionBadge}><Text style={styles.assistantSectionBadgeText} numberOfLines={1}>{reports.length ? `${reports.length} stored` : 'No document'}</Text></View></View>
      <View style={styles.uploadBox}><Icon name="document-text-outline" size={25} color={colors.primary} /><Text style={styles.bodyStrong}>{reports.length ? 'Reports in your account' : 'Upload a report to begin'}</Text><Text style={styles.smallText}>PDF, JPG, or PNG · up to 10 MB · private storage</Text></View>
      {loadError ? <View><Text accessibilityRole="alert" style={styles.errorText}>Could not load reports: {loadError}</Text><Button label="Retry" variant="secondary" onPress={() => { void refreshReports(); }} /></View> : null}
      {reports.map(report => <View key={report.id} style={styles.reportRow}><View style={styles.reportHeader}><View style={styles.reportFile}><Icon name="lock-closed-outline" color={colors.primary} /><View style={styles.reportCopy}><Text style={styles.bodyStrong} numberOfLines={2} ellipsizeMode="middle">{report.file_name}</Text><Text style={styles.smallText}>{(report.size_bytes / 1024 / 1024).toFixed(2)} MB · {report.extraction_status === 'complete' ? 'processed · review result' : report.extraction_status === 'pending' ? 'processing' : report.extraction_status === 'failed' ? 'last extraction failed' : 'not processed'}</Text></View></View><Pressable accessibilityRole="button" accessibilityLabel={`Delete ${report.file_name}`} accessibilityState={{ disabled: deletingReportId !== null || extractingReportId === report.id }} disabled={deletingReportId !== null || extractingReportId === report.id} onPress={() => confirmReportDeletion(report)} style={[styles.reportDelete, (deletingReportId === report.id) && styles.reportDeleteLoading]}><Icon name={deletingReportId === report.id ? 'hourglass-outline' : 'trash-outline'} size={18} color={colors.emergency} /></Pressable></View><Button label={extractingReportId === report.id ? 'Processing securely…' : 'Extract request fields'} variant="secondary" disabled={extractingReportId !== null || uploading || deletingReportId !== null} loading={extractingReportId === report.id} onPress={() => confirmReportProcessing(report)} /></View>)}
      {deleteError ? <Text accessibilityRole="alert" style={styles.errorText}>{deleteError}</Text> : null}
      <Button label={uploading ? 'Uploading securely…' : 'Choose a file'} variant="secondary" disabled={uploading || extractingReportId !== null} loading={uploading} onPress={() => { void chooseReport(); }} />
      <Text style={styles.smallText}>A report is sent to Google Gemini only after you confirm the extraction action. It is stored privately in your account before then.</Text>
    </Panel>
    {extractionError ? <Panel><Text accessibilityRole="alert" style={styles.errorText}>{extractionError}</Text>{extractionReport ? <Button label="Retry extraction" variant="secondary" onPress={() => confirmReportProcessing(extractionReport)} /> : null}</Panel> : null}
    {extraction ? <Panel><View style={styles.rowBetween}><SectionTitle title="Review extracted information" /><Badge tone={Object.values(extraction).some(field => field.value !== null) ? 'blue' : 'gray'}>{Object.values(extraction).some(field => field.value !== null) ? 'Draft · verify' : 'No supported fields found'}</Badge></View>
      <Text style={styles.smallText}>{Object.values(extraction).some(field => field.value !== null) ? 'Only explicitly supported fields are shown. Missing or unclear values remain blank. Check the report and confirm each value with your care team.' : 'The report was processed, but Gemini could not verify any supported fields. Check image clarity and enter the details manually if needed.'}</Text>
      {extractionRows.map(row => <View key={row.label} style={styles.extractionField}><View style={styles.rowBetween}><Text style={styles.bodyStrong}>{row.label}</Text><Text style={styles.bodyStrong}>{row.value === null ? 'Not found / unclear' : String(row.value)}</Text></View><Text style={styles.tinyStrong}>{row.field.evidence ? `Report text: “${row.field.evidence}”` : 'No supporting text was found.'}</Text></View>)}
      <Text style={styles.smallText}>Urgency and destination hospital are never filled by AI. No request has been created or sent.</Text>
      <Button label="Review in blood request form" onPress={useReviewedExtraction} icon={<Icon name="arrow-forward" color="#FFFFFF" />} />
    </Panel> : null}
    <Panel><SectionTitle title="Need clinical advice?" /><Text style={styles.smallText}>The assistant is not a medical professional. Contact your care team for medical questions or local emergency services for an immediate emergency.</Text><Button label="Create request manually" variant="secondary" onPress={() => router.push('/(patient)/create-request')} /></Panel>
  </Screen>;
}

export function PatientNotificationsScreen() {
  const router = useRouter();
  const { notifications, markAllNotificationsRead, markNotificationRead } = useAppData();
  const { loading, error, refresh } = useAppData();
  async function openNotification(item: (typeof notifications)[number]) {
    try { await markNotificationRead(item.id); }
    catch (reason) { Alert.alert('Could not update notification', reason instanceof Error ? reason.message : 'Try again.'); return; }
    if (item.relatedRequestId) router.push({ pathname: '/(patient)/request/[id]', params: { id: item.relatedRequestId } });
  }
  return <Screen><ScreenTitleBar title="Notifications" eyebrow="Patient" onBack={() => router.back()} right={<Pressable onPress={() => { void markAllNotificationsRead().catch(reason => Alert.alert('Could not update notifications', reason instanceof Error ? reason.message : 'Try again.')); }}><Text style={styles.sectionAction}>Mark all read</Text></Pressable>} />{error ? <Panel><Text accessibilityRole="alert" style={styles.errorText}>{error}</Text><Button label="Refresh" variant="secondary" onPress={() => { void refresh(); }} /></Panel> : null}<Panel>{loading && !notifications.length ? <Text style={styles.smallText}>Loading notifications…</Text> : notifications.length ? notifications.map(item => <Pressable key={item.id} onPress={() => { void openNotification(item); }} style={styles.notificationRow}><View style={[styles.notificationIcon, item.unread && styles.notificationUnread]}><Icon name="notifications-outline" color={item.unread ? colors.primary : colors.muted} /></View><View style={{ flex: 1 }}><View style={styles.rowBetween}><Text style={styles.bodyStrong}>{item.title}</Text>{item.unread ? <View style={styles.unreadDot} /> : null}</View><Text style={styles.smallText}>{item.body}</Text><Text style={styles.tinyStrong}>{item.time}{item.relatedRequestId ? ' · Open request' : ''}</Text></View></Pressable>) : <Text style={styles.smallText}>No notifications yet.</Text>}</Panel><Panel><Text style={styles.smallText}>Push alerts may be delayed by device permissions or connectivity. This inbox keeps the notification history available in the app.</Text></Panel></Screen>;
}

export function PatientSettingsScreen() {
  const router = useRouter();
  const { resetPassword, session } = useAuth();
  const { patientProfile } = useAppData();
  const preferences = useStoredPreferences(`bloodlink:patient-preferences:${session?.user.id ?? 'signed-out'}`, patientPreferenceDefaults);
  return <Screen><ScreenTitleBar title="Settings" eyebrow="Patient preferences" onBack={() => router.back()} />{preferences.error ? <Text accessibilityRole="alert" style={styles.errorText}>Preferences: {preferences.error}</Text> : null}<Panel><SectionTitle title="Notifications" /><Row icon="notifications-outline" title="Push notifications" subtitle="Unavailable until device permission and push delivery are configured" right={<Badge tone="gray">Unavailable</Badge>} /><ToggleRow icon="alert-circle-outline" title="Urgent request alerts" subtitle="Saved on this device; delivery is not filtered by this preference yet" value={preferences.values.urgentAlerts} disabled={preferences.loading} onValueChange={value => { void preferences.setPreference('urgentAlerts', value); }} /><ToggleRow icon="moon-outline" title="Quiet hours" subtitle="Saved on this device; no notification schedule is currently applied" value={preferences.values.quietHours} disabled={preferences.loading} onValueChange={value => { void preferences.setPreference('quietHours', value); }} /></Panel><Panel><SectionTitle title="Privacy & account" /><Row icon="lock-closed-outline" title="Reset password" subtitle="Send a password reset email" onPress={() => { void resetPassword(patientProfile.email).then(() => Alert.alert('Password reset', 'If an account exists for this address, a reset email has been sent.')).catch(reason => Alert.alert('Could not send reset email', reason instanceof Error ? reason.message : 'Try again.')); }} /></Panel><Panel><SectionTitle title="Preferences" /><Row icon="language-outline" title="Language" subtitle="English (US)" onPress={() => Alert.alert('Language', 'English is the only configured language.')} /><Row icon="document-text-outline" title="Medical data" subtitle="Private upload and OCR are not enabled" onPress={() => router.push('/(patient)/assistant')} /></Panel></Screen>;
}

const styles = StyleSheet.create({
  greetingRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 5 }, greeting: { color: colors.text, fontFamily: fontFamily.bold, fontSize: 20 }, subline: { color: colors.muted, fontFamily: fontFamily.regular, fontSize: 11, marginTop: 4 },
  fieldLabel: { color: colors.text, fontFamily: fontFamily.semibold, fontSize: 12 }, sectionAction: { color: colors.primary, fontFamily: fontFamily.bold, fontSize: 12 },
  emergencyCard: { backgroundColor: '#D91922', borderRadius: 17, padding: 16, gap: 10, shadowColor: colors.emergency, shadowOpacity: 0.16, shadowRadius: 8, elevation: 2 }, emergencyTitle: { color: '#FFFFFF', fontFamily: fontFamily.bold, fontSize: 20 }, emergencyBody: { color: '#FFF5F5', fontFamily: fontFamily.regular, fontSize: 12, lineHeight: 18 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }, tinyStrong: { color: colors.muted, fontFamily: fontFamily.semibold, fontSize: 10 }, bodyStrong: { color: colors.text, fontFamily: fontFamily.semibold, fontSize: 12 }, smallText: { color: colors.muted, fontFamily: fontFamily.regular, fontSize: 11, lineHeight: 16 },
  hospitalRow: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 9, borderRadius: 10, backgroundColor: colors.softBlue }, softIcon: { width: 30, height: 30, borderRadius: 8, backgroundColor: colors.softTeal, alignItems: 'center', justifyContent: 'center' },
  progress: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, marginTop: 3 }, progressDone: { width: 19, height: 19, borderRadius: 10, backgroundColor: colors.primary }, progressCurrent: { width: 24, height: 24, borderRadius: 12, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', borderWidth: 4, borderColor: colors.softTeal }, progressEnd: { width: 19, height: 19, borderRadius: 10, backgroundColor: '#DDE2F4' }, progressLine: { height: 3, flex: 1, backgroundColor: colors.primary }, progressLabels: { flexDirection: 'row', justifyContent: 'space-between' }, activeStep: { color: colors.primary, fontFamily: fontFamily.semibold, fontSize: 9 },
  quickRow: { flexDirection: 'row', gap: 8 }, quickAction: { flex: 1, minHeight: 83, borderRadius: 14, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center', gap: 6, padding: 7 }, quickIcon: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.softTeal, alignItems: 'center', justifyContent: 'center' }, quickText: { color: colors.text, fontFamily: fontFamily.semibold, fontSize: 10, textAlign: 'center' },
  stockPreview: { backgroundColor: colors.surface, padding: 12, borderRadius: 15, gap: 9, borderWidth: 1, borderColor: colors.border }, cardTitle: { color: colors.text, fontFamily: fontFamily.bold, fontSize: 14 }, chipWrap: { flexDirection: 'row', gap: 5, flexWrap: 'wrap' }, impactCard: { backgroundColor: '#086E69', borderRadius: 17, padding: 15, gap: 10 }, impactText: { color: '#FFFFFF', fontFamily: fontFamily.semibold, fontSize: 14, lineHeight: 20 }, impactMetrics: { flexDirection: 'row', gap: 6, backgroundColor: 'rgba(255,255,255,0.1)', borderRadius: 12 }, overline: { color: colors.primary, textTransform: 'uppercase', letterSpacing: 0.6, fontFamily: fontFamily.bold, fontSize: 9 }, pageTitle: { color: colors.text, fontFamily: fontFamily.bold, fontSize: 20 }, titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, filterRows: { gap: 10 },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 10 }, fulfilled: { flexDirection: 'row', gap: 6, alignItems: 'center', minHeight: 35, backgroundColor: colors.softTeal, borderRadius: 10, paddingHorizontal: 10 }, profileHero: { gap: 12 }, divider: { height: 1, backgroundColor: colors.border, width: '100%', marginVertical: 2 }, infoTile: { minHeight: 47, flexDirection: 'row', alignItems: 'center', gap: 9, padding: 8, borderRadius: 10, backgroundColor: colors.softBlue }, metricRow: { flexDirection: 'row', gap: 7 }, errorText: { color: colors.emergency, fontFamily: fontFamily.medium, fontSize: 12 },
  stepBar: { height: 5, backgroundColor: colors.paleLavender, borderRadius: 3, overflow: 'hidden' }, stepProgress: { height: 5, backgroundColor: colors.primary, borderRadius: 3 }, smartPanel: { backgroundColor: '#E7FBF8' }, rowTitleWithIcon: { flexDirection: 'row', alignItems: 'center', gap: 7 }, stepper: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 16 }, unitValue: { color: colors.text, fontFamily: fontFamily.bold, fontSize: 20, minWidth: 70, textAlign: 'center' }, emergencyPanel: { borderColor: '#FCA5A5', borderWidth: 1 }, localNotice: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.softBlue },
  trackStep: { flexDirection: 'row', gap: 10, minHeight: 59 }, trackIcon: { width: 23, height: 23, borderRadius: 12, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' }, trackComplete: { backgroundColor: colors.primary, borderColor: colors.primary }, trackCurrent: { backgroundColor: colors.blue, borderColor: colors.blue }, trackCopy: { flex: 1, gap: 3, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border, paddingBottom: 10 }, safetyNotice: { backgroundColor: '#F0F2FF' }, uploadBox: { minHeight: 125, borderRadius: 13, borderWidth: 1, borderStyle: 'dashed', borderColor: '#C8CBE0', backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center', gap: 7 }, emptyExtract: { minHeight: 145, borderRadius: 13, backgroundColor: colors.softBlue, padding: 15, alignItems: 'center', justifyContent: 'center', gap: 8 },
  assistantSectionHeader: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8, minWidth: 0 }, assistantSectionTitle: { flex: 1, flexShrink: 1, minWidth: 120, color: colors.text, fontFamily: fontFamily.bold, fontSize: 15, lineHeight: 21 }, assistantSectionBadge: { maxWidth: '100%', minHeight: 21, borderRadius: 999, paddingHorizontal: 9, backgroundColor: '#F1F2F5', alignItems: 'center', justifyContent: 'center' }, assistantSectionBadgeText: { color: colors.muted, fontFamily: fontFamily.bold, fontSize: 10 },
  chatEmpty: { minHeight: 108, alignItems: 'center', justifyContent: 'center', gap: 7, paddingHorizontal: 10 }, chatMessages: { maxHeight: 290, minHeight: 80 }, chatMessagesContent: { gap: 8, paddingVertical: 6 }, chatBubble: { maxWidth: '88%', borderRadius: 14, padding: 10 }, chatUserBubble: { alignSelf: 'flex-end', backgroundColor: colors.primary }, chatAssistantBubble: { alignSelf: 'flex-start', backgroundColor: colors.softBlue }, chatBubbleText: { color: colors.text, fontFamily: fontFamily.regular, fontSize: 12, lineHeight: 18 }, chatUserText: { color: '#FFFFFF' }, chatComposer: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, borderWidth: 1, borderColor: colors.border, borderRadius: 14, padding: 7, backgroundColor: colors.background }, chatInput: { flex: 1, minHeight: 40, maxHeight: 100, color: colors.text, fontFamily: fontFamily.regular, fontSize: 13, paddingHorizontal: 8, paddingVertical: 8 }, chatSend: { width: 38, height: 38, borderRadius: 12, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' }, chatSendDisabled: { opacity: 0.45 }, reportRow: { gap: 5, paddingVertical: 7, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border }, reportHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 }, reportFile: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 8 }, reportCopy: { flex: 1, minWidth: 0 }, reportDelete: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFF1F1' }, reportDeleteLoading: { opacity: 0.55 }, extractionField: { gap: 5, paddingVertical: 9, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  notificationRow: { flexDirection: 'row', gap: 10, paddingVertical: 11, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border }, notificationIcon: { width: 36, height: 36, borderRadius: 10, backgroundColor: '#F1F2F5', alignItems: 'center', justifyContent: 'center' }, notificationUnread: { backgroundColor: colors.softTeal }, unreadDot: { width: 7, height: 7, backgroundColor: colors.emergency, borderRadius: 4 },
  cancelAction: { alignItems: 'center', padding: 8 }, cancelText: { color: colors.emergency, fontFamily: fontFamily.semibold, fontSize: 12 },
  locationText: { flexDirection: 'row', alignItems: 'center', gap: 4 }, stepAdjust: { width: 42, height: 40, borderRadius: 11, backgroundColor: colors.softBlue, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border },
});
