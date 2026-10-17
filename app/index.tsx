import { useRouter } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { useRole } from '@/context/RoleContext';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { PageHeader } from '@/components/PageHeader';
import { Screen } from '@/components/Screen';
import { colors, fontFamily, spacing, typography } from '@/constants/theme';

export default function RoleSelectionScreen() {
  const router = useRouter();
  const { enterPreview } = useRole();
  return (
    <Screen>
      <View style={styles.brandMark}><Text style={styles.brandGlyph}>B</Text></View>
      <PageHeader eyebrow="BloodLink" title="Care starts with connection" subtitle="Choose the portal you want to sign in to." />

      <Card>
        <Text style={styles.cardTitle}>Patient portal</Text>
        <Text style={styles.cardBody}>Create and follow blood requests, and find nearby hospitals.</Text>
        <Button label="Patient sign in" onPress={() => router.push('/auth/patient')} />
        <Button label="Preview patient interface" variant="secondary" onPress={() => { enterPreview('patient'); router.push('/(patient)/(tabs)/home'); }} />
      </Card>

      <Card>
        <Text style={styles.cardTitle}>Hospital portal</Text>
        <Text style={styles.cardBody}>Review incoming requests and manage blood inventory.</Text>
        <Button label="Hospital sign in" onPress={() => router.push('/auth/hospital')} />
        <Button label="Preview hospital interface" variant="secondary" onPress={() => { enterPreview('hospital'); router.push('/(hospital)/(tabs)/dashboard'); }} />
      </Card>

      <Text style={styles.footer}>Previews are local UI only. No account is authenticated in Phase 1.</Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  brandMark: { width: 52, height: 52, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.softTeal },
  brandGlyph: { color: colors.primary, fontFamily: fontFamily.bold, fontSize: 24 },
  cardTitle: { color: colors.text, fontFamily: fontFamily.semibold, fontSize: typography.heading },
  cardBody: { color: colors.muted, fontFamily: fontFamily.regular, fontSize: typography.body, lineHeight: 22 },
  footer: { marginTop: spacing.xs, color: colors.muted, fontFamily: fontFamily.regular, fontSize: typography.caption, textAlign: 'center' },
});
