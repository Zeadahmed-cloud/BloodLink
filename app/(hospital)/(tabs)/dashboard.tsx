import { useRouter } from 'expo-router';
import { StyleSheet, Text } from 'react-native';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { PageHeader } from '@/components/PageHeader';
import { Screen } from '@/components/Screen';
import { colors, fontFamily, typography } from '@/constants/theme';

export default function HospitalDashboardScreen() {
  const router = useRouter();
  return (
    <Screen>
      <PageHeader eyebrow="Hospital portal" title="Hospital dashboard" subtitle="Review incoming requests and manage your blood inventory." />
      <Card>
        <Text style={styles.cardTitle}>Incoming blood requests</Text>
        <Text style={styles.body}>Open the request queue to review submissions when hospital access is configured.</Text>
        <Button label="View incoming requests" onPress={() => router.push('/(hospital)/(tabs)/incoming')} />
      </Card>
      <Card>
        <Text style={styles.cardTitle}>Blood inventory</Text>
        <Text style={styles.body}>Manage the hospital’s blood groups and available units.</Text>
        <Button label="Open inventory" variant="secondary" onPress={() => router.push('/(hospital)/(tabs)/inventory')} />
      </Card>
      <Card>
        <Text style={styles.cardTitle}>Hospital locations</Text>
        <Text style={styles.body}>Map services and live availability are not connected in this phase.</Text>
        <Button label="Open hospital map" variant="quiet" onPress={() => router.push('/(hospital)/(tabs)/map')} />
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  cardTitle: { color: colors.text, fontFamily: fontFamily.semibold, fontSize: typography.heading },
  body: { color: colors.muted, fontFamily: fontFamily.regular, fontSize: typography.body, lineHeight: 22 },
});
