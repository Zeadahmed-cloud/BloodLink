import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { BrandHeader } from '@/components/AppChrome';
import { Badge, Panel } from '@/components/BloodLinkUI';
import { Button } from '@/components/Button';
import { Icon } from '@/components/Icon';
import { Screen } from '@/components/Screen';
import { colors, fontFamily } from '@/constants/theme';

export function OnboardingScreen() {
  const router = useRouter();
  const continueToRoles = () => router.replace('/role-select');
  return <Screen><BrandHeader location="Welcome to BloodLink" showNotifications={false} showProfile={false} /><View style={styles.stepHeader}><Badge tone="blue" dot>Step 3 of 3</Badge><Pressable onPress={continueToRoles}><Text style={styles.skip}>Skip</Text></Pressable></View>
    <Panel style={styles.engineCard}><View style={styles.engineHeader}><View style={styles.engineIcon}><Icon name="document-text" size={19} /></View><View style={{ flex: 1 }}><Text style={styles.bodyStrong}>Medical report assistant</Text><Text style={styles.smallText}>Review extracted details before using them</Text></View><Badge tone="teal">AI assistant</Badge></View>
      <View style={styles.documentPreview}><View style={styles.paperIcon}><Icon name="document-text-outline" size={23} color={colors.primary} /></View><View style={{ flex: 1 }}><View style={styles.rowBetween}><Text style={styles.tinyStrong}>Sample report preview</Text><Badge tone="gray">Not processed</Badge></View><Text style={styles.bodyStrong}>No medical data loaded</Text><Text style={styles.smallText}>Upload and OCR are disabled in this build.</Text></View><View style={styles.metricCells}><View style={styles.metricCell}><Text style={styles.tinyStrong}>Blood group</Text><Text style={styles.metricValue}>Not read</Text></View><View style={styles.metricCell}><Text style={styles.tinyStrong}>Required units</Text><Text style={styles.metricValue}>Not read</Text></View></View></View>
      <View style={styles.engineFooter}><Feature icon="camera-outline" label="Photo scan" /><View style={styles.dotDivider} /><Feature icon="scan-outline" label="OCR service" unavailable /><View style={styles.dotDivider} /><Feature icon="shield-checkmark-outline" label="Safety review" /></View>
    </Panel>
    <View style={styles.dots}><View style={styles.dot} /><View style={styles.dot} /><View style={styles.dotActive} /></View>
    <View style={styles.titleBlock}><Badge tone="blue"><Icon name="sparkles" size={12} color={colors.primary} />  Intelligent intake</Badge><Text style={styles.title}>Smart Medical Report Assistant</Text><Text style={styles.description}>The assistant can help organize details from medical reports for your review. It does not diagnose, prescribe, or recommend treatment.</Text></View>
    <View style={styles.safety}><Icon name="shield-checkmark" color={colors.primary} /><Text style={styles.safetyText}>Review every extracted value · No diagnosis or treatment advice</Text></View>
    <Button label="Get started" onPress={continueToRoles} icon={<Icon name="arrow-forward" color="#FFFFFF" />} />
    <Pressable onPress={continueToRoles} style={styles.signIn}><Text style={styles.signInText}>Already have an account? <Text style={styles.signInStrong}>Sign in</Text></Text></Pressable>
    <View style={styles.featureRow}><MiniFeature icon="location" number="1." title="Find nearby" note="Hospital listings" /><MiniFeature icon="flame" number="2." title="Request blood" note="Request tracking" /><MiniFeature icon="hardware-chip" number="3." title="AI assistant" note="Chat & report review" active /></View>
  </Screen>;
}

function Feature({ icon, label, unavailable = false }: { icon: 'camera-outline' | 'scan-outline' | 'shield-checkmark-outline'; label: string; unavailable?: boolean }) {
  return <View style={styles.feature}><Icon name={icon} size={15} color={unavailable ? colors.muted : colors.primary} /><Text style={styles.featureText}>{label}</Text></View>;
}

function MiniFeature({ icon, number, title, note, active = false }: { icon: 'location' | 'flame' | 'hardware-chip'; number: string; title: string; note: string; active?: boolean }) {
  return <View style={[styles.miniFeature, active && styles.miniFeatureActive]}><Icon name={icon} size={16} color={active ? colors.primary : colors.deepTeal} /><Text style={styles.miniTitle}>{number} {title}</Text><Text style={styles.miniNote}>{note}</Text></View>;
}

const styles = StyleSheet.create({
  stepHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 4 }, skip: { color: colors.primary, fontFamily: fontFamily.bold, fontSize: 13 },
  engineCard: { minHeight: 252, backgroundColor: '#F1F1FF', borderColor: '#EAEBFB', padding: 13 }, engineHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 }, engineIcon: { width: 35, height: 35, borderRadius: 18, backgroundColor: '#A9F0E5', alignItems: 'center', justifyContent: 'center' },
  bodyStrong: { color: colors.text, fontFamily: fontFamily.semibold, fontSize: 12 }, smallText: { color: colors.muted, fontFamily: fontFamily.regular, fontSize: 10, lineHeight: 15 }, tinyStrong: { color: colors.muted, fontFamily: fontFamily.bold, fontSize: 9, textTransform: 'uppercase', letterSpacing: 0.4 }, rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 7 },
  documentPreview: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#FFFFFF', borderRadius: 12, padding: 10, minHeight: 135, flexWrap: 'wrap' }, paperIcon: { width: 42, height: 48, borderRadius: 9, backgroundColor: colors.softBlue, alignItems: 'center', justifyContent: 'center' }, metricCells: { flexDirection: 'row', width: '100%', gap: 6 }, metricCell: { flex: 1, minHeight: 51, backgroundColor: colors.softBlue, borderRadius: 9, padding: 8, justifyContent: 'center', gap: 4 }, metricValue: { color: colors.primary, fontFamily: fontFamily.bold, fontSize: 14 }, engineFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around' }, feature: { flexDirection: 'row', alignItems: 'center', gap: 4 }, featureText: { color: colors.text, fontFamily: fontFamily.medium, fontSize: 9 }, dotDivider: { width: 4, height: 4, borderRadius: 3, backgroundColor: '#D5D9F5' },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 7 }, dot: { width: 16, height: 8, borderRadius: 4, backgroundColor: '#D9DEFF' }, dotActive: { width: 31, height: 8, borderRadius: 4, backgroundColor: colors.deepTeal }, titleBlock: { alignItems: 'center', gap: 9, paddingTop: 2 }, title: { color: colors.text, fontFamily: fontFamily.bold, fontSize: 21, textAlign: 'center' }, description: { color: '#4B5563', fontFamily: fontFamily.regular, fontSize: 13, lineHeight: 19, textAlign: 'center', maxWidth: 340 }, safety: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, borderRadius: 12, padding: 10, backgroundColor: colors.softBlue }, safetyText: { color: colors.muted, fontFamily: fontFamily.semibold, fontSize: 10, textAlign: 'center', flex: 1 }, signIn: { alignItems: 'center', padding: 4 }, signInText: { color: colors.muted, fontFamily: fontFamily.regular, fontSize: 12 }, signInStrong: { color: colors.primary, fontFamily: fontFamily.bold },
  featureRow: { flexDirection: 'row', gap: 7 }, miniFeature: { flex: 1, minHeight: 68, borderRadius: 13, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center', gap: 3, padding: 5 }, miniFeatureActive: { backgroundColor: '#D9F6F3' }, miniTitle: { color: colors.text, fontFamily: fontFamily.semibold, fontSize: 9, textAlign: 'center' }, miniNote: { color: colors.muted, fontFamily: fontFamily.regular, fontSize: 9, textAlign: 'center' },
});
