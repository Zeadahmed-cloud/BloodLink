import { useRouter } from 'expo-router';
import { Image, StyleSheet, Text, View } from 'react-native';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { PageHeader } from '@/components/PageHeader';
import { Screen } from '@/components/Screen';
import { colors, fontFamily, spacing, typography } from '@/constants/theme';

export default function RoleSelectionScreen() {
  const router = useRouter();
  return (
    <Screen>
      <Image source={require('../assets/bloodlink-logo.png')} accessibilityLabel="BloodLink logo" style={styles.brandMark} />
      <PageHeader eyebrow="BloodLink" title="Care starts with connection" subtitle="Choose the portal you want to sign in to." />

      <Card>
        <Text style={styles.cardTitle}>Patient portal</Text>
        <Text style={styles.cardBody}>Create and follow blood requests, and find nearby hospitals.</Text>
        <Button label="Patient sign in" onPress={() => router.push('/auth/patient')} />
      </Card>

      <Card>
        <Text style={styles.cardTitle}>Hospital portal</Text>
        <Text style={styles.cardBody}>Review incoming requests and manage blood inventory.</Text>
        <Button label="Hospital sign in" onPress={() => router.push('/auth/hospital')} />
      </Card>

      <Text style={styles.footer}>Your verified account profile determines which portal you can access.</Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  brandMark: { width: 52, height: 52, borderRadius: 18, backgroundColor: colors.softTeal },
  cardTitle: { color: colors.text, fontFamily: fontFamily.semibold, fontSize: typography.heading },
  cardBody: { color: colors.muted, fontFamily: fontFamily.regular, fontSize: typography.body, lineHeight: 22 },
  footer: { marginTop: spacing.xs, color: colors.muted, fontFamily: fontFamily.regular, fontSize: typography.caption, textAlign: 'center' },
});
