import { useRouter } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { PageHeader } from '@/components/PageHeader';
import { Screen } from '@/components/Screen';
import { colors, fontFamily, spacing, typography } from '@/constants/theme';

export default function PatientHomeScreen() {
  const router = useRouter();
  return (
    <Screen>
      <PageHeader eyebrow="Patient home" title="Find blood support" subtitle="Create a request or find a nearby hospital." />
      <Card>
        <View style={styles.urgentTag}><Text style={styles.urgentTagText}>BLOOD REQUESTS</Text></View>
        <Text style={styles.cardTitle}>Need blood support?</Text>
        <Text style={styles.body}>Start a blood request to share the information hospitals need to review it.</Text>
        <Button label="Create a blood request" onPress={() => router.push('/(patient)/create-request')} />
      </Card>
      <Card>
        <Text style={styles.sectionTitle}>Your care</Text>
        <Text style={styles.body}>Check your request activity or look for hospitals near you.</Text>
        <Button label="View my requests" variant="secondary" onPress={() => router.push('/(patient)/(tabs)/requests')} />
        <Button label="Find nearby hospitals" variant="secondary" onPress={() => router.push('/(patient)/(tabs)/map')} />
      </Card>
      <Card>
        <Text style={styles.sectionTitle}>Medical report assistant</Text>
        <Text style={styles.body}>Review information from a report before using it in a request.</Text>
        <Button label="Open assistant" variant="quiet" onPress={() => router.push('/(patient)/assistant')} />
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  urgentTag: { alignSelf: 'flex-start', paddingHorizontal: spacing.sm, paddingVertical: spacing.xs, borderRadius: 999, backgroundColor: colors.softTeal },
  urgentTagText: { color: colors.primary, fontFamily: fontFamily.bold, fontSize: 10, letterSpacing: 0.7 },
  cardTitle: { color: colors.text, fontFamily: fontFamily.bold, fontSize: typography.heading },
  sectionTitle: { color: colors.text, fontFamily: fontFamily.semibold, fontSize: 17 },
  body: { color: colors.muted, fontFamily: fontFamily.regular, fontSize: typography.body, lineHeight: 22 },
});
