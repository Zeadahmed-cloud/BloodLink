import { useCallback, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Badge, EmptyState, Metric, Panel, SectionTitle } from '@/components/BloodLinkUI';
import { Button } from '@/components/Button';
import { ScreenTitleBar } from '@/components/AppChrome';
import { Screen } from '@/components/Screen';
import { AdminNavigation } from '@/features/admin/AdminNavigation';
import { useAuth } from '@/context/AuthContext';
import { getAdminDashboardStats, type AdminDashboardStats } from '@/services/bloodlinkApi';
import { colors, fontFamily } from '@/constants/theme';

const rows: { key: keyof AdminDashboardStats; label: string; tone?: 'teal' | 'blue' | 'red' }[] = [
  { key: 'total_hospitals', label: 'Registered hospitals' },
  { key: 'approved_hospitals', label: 'Approved hospitals' },
  { key: 'pending_hospitals', label: 'Pending applications', tone: 'blue' },
  { key: 'rejected_hospitals', label: 'Rejected applications', tone: 'red' },
  { key: 'suspended_hospitals', label: 'Suspended hospitals', tone: 'red' },
  { key: 'total_patients', label: 'Registered patients' },
  { key: 'total_blood_requests', label: 'All blood requests' },
  { key: 'active_blood_requests', label: 'Active blood requests', tone: 'blue' },
  { key: 'fulfilled_blood_requests', label: 'Fulfilled requests' },
];

export function AdminDashboardScreen() {
  const { role } = useAuth();
  const router = useRouter();
  const [stats, setStats] = useState<AdminDashboardStats | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const refresh = useCallback(async () => {
    if (role !== 'admin') return;
    setLoading(true); setError('');
    try { setStats(await getAdminDashboardStats()); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to load dashboard statistics.'); }
    finally { setLoading(false); }
  }, [role]);
  useFocusEffect(useCallback(() => { void refresh(); }, [refresh]));

  return <Screen refreshing={loading} onRefresh={() => { void refresh(); }}>
    <ScreenTitleBar title="Admin dashboard" eyebrow="BloodLink operations" right={<Badge tone="red">Admin</Badge>} />
    <AdminNavigation />
    {error ? <Panel><Text accessibilityRole="alert" style={{ color: colors.emergency, lineHeight: 20 }}>{error}</Text><Button label="Retry" variant="secondary" onPress={() => { void refresh(); }} /></Panel> : null}
    {loading && !stats ? <Panel><View style={{ minHeight: 110, alignItems: 'center', justifyContent: 'center', gap: 10 }}><ActivityIndicator color={colors.primary} /><Text style={{ color: colors.muted }}>Loading verified database totals…</Text></View></Panel> : null}
    {!loading && !error && !stats ? <EmptyState title="Dashboard unavailable" message="No statistics were returned. Pull to refresh or try again." /> : null}
    {stats ? <Panel>
      <SectionTitle title="Platform overview" />
      <Text style={{ color: colors.muted, fontFamily: fontFamily.regular, fontSize: 12, lineHeight: 18 }}>Live totals from admin-authorized database aggregates. Patient identities and request details are not included.</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {rows.map(row => <View key={row.key} style={{ width: '48%', minHeight: 90 }}>
          <Metric value={stats[row.key]} label={row.label} tone={row.tone} />
        </View>)}
      </View>
    </Panel> : null}
    <Panel><SectionTitle title="Administration" /><Text style={{ color: colors.muted, lineHeight: 20 }}>Review new facility applications and manage access for already approved hospitals.</Text>
      <Button label="Manage hospitals" onPress={() => router.push('/admin/hospitals')} />
      <Button label="Review pending applications" variant="secondary" onPress={() => router.push('/admin/approvals')} />
    </Panel>
  </Screen>;
}
