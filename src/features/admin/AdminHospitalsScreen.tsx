import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Badge, EmptyState, Field, Panel, Row } from '@/components/BloodLinkUI';
import { ScreenTitleBar } from '@/components/AppChrome';
import { Screen } from '@/components/Screen';
import { AdminNavigation } from '@/features/admin/AdminNavigation';
import { listAdminHospitals, type AdminHospital } from '@/services/bloodlinkApi';
import { colors } from '@/constants/theme';

const filters = ['All', 'Approved', 'Pending', 'Rejected', 'Suspended'] as const;
type Filter = typeof filters[number];

function statusTone(status: AdminHospital['verification_status'], access: AdminHospital['access_state']): 'teal' | 'amber' | 'red' | 'gray' {
  if (access === 'suspended') return 'red';
  if (status === 'approved') return 'teal';
  if (status === 'pending') return 'amber';
  return 'gray';
}

export function AdminHospitalsScreen() {
  const router = useRouter()
  const [hospitals, setHospitals] = useState<AdminHospital[]>([]);
  const [filter, setFilter] = useState<Filter>('All');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const refresh = useCallback(async () => {
    setLoading(true); setError('');
    try { setHospitals(await listAdminHospitals()); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to load hospitals.'); }
    finally { setLoading(false); }
  }, []);
  useFocusEffect(useCallback(() => { void refresh(); }, [refresh]));

  const visible = useMemo(() => hospitals.filter(hospital => {
    const matchesFilter = filter === 'All'
      || (filter === 'Suspended' ? hospital.access_state === 'suspended' : hospital.verification_status === filter.toLowerCase());
    const term = query.trim().toLowerCase();
    return matchesFilter && (!term || hospital.name.toLowerCase().includes(term) || hospital.license_number.toLowerCase().includes(term));
  }), [hospitals, filter, query]);

  return <Screen refreshing={loading} onRefresh={() => { void refresh(); }}>
    <ScreenTitleBar title="Hospital management" eyebrow="Facilities" />
    <AdminNavigation />
    <Panel><Field label="Search facilities" value={query} onChangeText={setQuery} placeholder="Hospital name or license number" autoCapitalize="none" autoCorrect={false} /></Panel>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 7 }}>
      {filters.map(item => <Pressable key={item} accessibilityRole="button" accessibilityState={{ selected: filter === item }} onPress={() => setFilter(item)}
        style={{ minHeight: 37, paddingHorizontal: 12, borderRadius: 12, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: filter === item ? colors.primary : colors.border, backgroundColor: filter === item ? colors.primary : colors.surface }}>
        <Text style={{ color: filter === item ? '#FFFFFF' : colors.text, fontSize: 12, fontWeight: '600' }}>{item}</Text>
      </Pressable>)}
    </View>
    {error ? <Panel><Text accessibilityRole="alert" style={{ color: colors.emergency }}>{error}</Text><Text onPress={() => { void refresh(); }} style={{ color: colors.primary, paddingTop: 6 }}>Retry</Text></Panel> : null}
    {loading && hospitals.length === 0 ? <Panel><View style={{ minHeight: 80, alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator color={colors.primary} /></View></Panel> : null}
    {!loading && !error && visible.length === 0 ? <EmptyState icon="business-outline" title={hospitals.length ? 'No matching hospitals' : 'No registered hospitals'} message={hospitals.length ? 'Change the search or status filter.' : 'Submitted facility applications will appear here.'} /> : null}
    {visible.map(hospital => <Panel key={hospital.id}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <Text style={{ color: colors.text, fontSize: 16, fontWeight: '700', flex: 1 }}>{hospital.name}</Text>
        <Badge tone={statusTone(hospital.verification_status, hospital.access_state)}>{hospital.access_state === 'suspended' ? 'Suspended' : hospital.verification_status}</Badge>
      </View>
      <Row icon="document-text-outline" title="License number" subtitle={hospital.license_number} />
      <Row icon="time-outline" title="Registered" subtitle={new Date(hospital.created_at).toLocaleDateString()} />
      <Row icon="mail-outline" title="Contact" subtitle={hospital.email} />
      <Row icon="location-outline" title="Address" subtitle={hospital.address} />
      <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: '/admin/hospital/[id]', params: { id: hospital.id } })}
        style={{ minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: '#DDF8F5' }}>
        <Text style={{ color: colors.primary, fontWeight: '700' }}>View facility details</Text>
      </Pressable>
    </Panel>)}
  </Screen>;
}
