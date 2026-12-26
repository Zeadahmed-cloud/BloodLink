import { PropsWithChildren, ReactNode } from 'react';
import { ActivityIndicator, ImageBackground, Modal, Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import type { TextInputFocusEvent } from 'react-native';
import { useRouter } from 'expo-router';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { Icon, AppIconName } from '@/components/Icon';
import { colors, fontFamily, radius, spacing, typography } from '@/constants/theme';
import { useReducedMotion } from '@/hooks/useReducedMotion';

export function Panel({ children, style }: PropsWithChildren<{ style?: object }>) {
  return <View style={[styles.panel, style]}>{children}</View>;
}

export function RequestCard({ children, urgency = 'Normal' }: PropsWithChildren<{ urgency?: 'Normal' | 'Urgent' | 'Emergency' }>) {
  const accent = urgency === 'Emergency' ? colors.emergency : urgency === 'Urgent' ? colors.blue : colors.border;
  return <Panel style={[styles.requestCard, { borderLeftColor: accent, borderLeftWidth: urgency === 'Normal' ? 1 : 4 }]}>{children}</Panel>;
}

export function HospitalCard({ children }: PropsWithChildren) {
  return <Panel style={styles.hospitalCard}>{children}</Panel>;
}

export function InventoryCard({ children, critical = false }: PropsWithChildren<{ critical?: boolean }>) {
  return <Panel style={[styles.inventoryCard, critical && styles.criticalCard]}>{children}</Panel>;
}

export function EmptyState({ icon = 'file-tray-outline', title, message, action }: { icon?: AppIconName; title: string; message: string; action?: ReactNode }) {
  return <Panel style={styles.emptyState}><View style={styles.emptyIcon}><Icon name={icon} color={colors.primary} size={22} /></View><Text style={styles.emptyTitle}>{title}</Text><Text style={styles.emptyMessage}>{message}</Text>{action}</Panel>;
}

export function ConfirmDialog({ visible, title, message, confirmLabel = 'Confirm', destructive = false, onCancel, onConfirm }: {
  visible: boolean; title: string; message: string; confirmLabel?: string; destructive?: boolean; onCancel: () => void; onConfirm: () => void;
}) {
  const reduceMotion = useReducedMotion();
  return <Modal visible={visible} transparent animationType={reduceMotion ? 'none' : 'fade'} onRequestClose={onCancel}>
    <View style={styles.modalBackdrop}><View accessibilityViewIsModal accessibilityRole="alert" style={styles.confirmCard}><Text style={styles.confirmTitle}>{title}</Text><Text style={styles.confirmMessage}>{message}</Text><View style={styles.confirmActions}><Pressable accessibilityRole="button" onPress={onCancel} style={styles.confirmCancel}><Text style={styles.confirmCancelText}>Cancel</Text></Pressable><Pressable accessibilityRole="button" onPress={onConfirm} style={[styles.confirmPrimary, destructive && styles.confirmDestructive]}><Text style={styles.confirmPrimaryText}>{confirmLabel}</Text></Pressable></View></View></View>
  </Modal>;
}

export function SectionTitle({ title, action, onAction, icon }: { title: string; action?: string; onAction?: () => void; icon?: AppIconName }) {
  return <View style={styles.sectionTitle}><View style={styles.sectionLeft}>{icon ? <Icon name={icon} size={15} color={colors.primary} /> : null}<Text style={styles.sectionText}>{title}</Text></View>{action ? <Pressable onPress={onAction}><Text style={styles.sectionAction}>{action}</Text></Pressable> : null}</View>;
}

export function Badge({ children, tone = 'teal', dot = false }: PropsWithChildren<{ tone?: 'teal' | 'blue' | 'red' | 'amber' | 'gray'; dot?: boolean }>) {
  return <View style={[styles.badge, badgeTones[tone].background]}>{dot ? <View style={[styles.badgeDot, badgeTones[tone].dot]} /> : null}<Text style={[styles.badgeText, badgeTones[tone].text]}>{children}</Text></View>;
}

export function Metric({ value, label, tone = 'teal' }: { value: string | number; label: string; tone?: 'teal' | 'blue' | 'red' }) {
  return <View style={styles.metric}><Text style={[styles.metricValue, tone === 'red' && { color: colors.emergency }, tone === 'blue' && { color: colors.blue }]}>{value}</Text><Text style={styles.metricLabel}>{label}</Text></View>;
}

export function Field({ label, value, onChangeText, placeholder, keyboardType, multiline, secureTextEntry, right, editable = true, autoCapitalize, autoCorrect, onFocus }: {
  label: string; value: string; onChangeText?: (value: string) => void; placeholder?: string; keyboardType?: 'default' | 'email-address' | 'phone-pad' | 'numeric'; multiline?: boolean; secureTextEntry?: boolean; right?: ReactNode; editable?: boolean; autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters'; autoCorrect?: boolean; onFocus?: (event: TextInputFocusEvent) => void;
}) {
  return <View style={styles.fieldWrap}><Text style={styles.fieldLabel}>{label}</Text><View style={[styles.field, multiline && styles.multiline]}>
    <TextInput accessibilityLabel={label} value={value} onChangeText={onChangeText} placeholder={placeholder} placeholderTextColor={colors.muted} keyboardType={keyboardType} multiline={multiline} secureTextEntry={secureTextEntry} editable={editable} autoCapitalize={autoCapitalize} autoCorrect={autoCorrect} onFocus={onFocus} style={[styles.input, multiline && styles.multilineInput, !editable && styles.disabledText]} />{right}
  </View></View>;
}

export function ChoiceChips<T extends string>({ label, values, selected, onSelect, disabledValues = [] }: { label?: string; values: readonly T[]; selected: T; onSelect: (value: T) => void; disabledValues?: string[] }) {
  return <View style={styles.choiceWrap}>{label ? <Text style={styles.fieldLabel}>{label}</Text> : null}<View style={styles.choiceRow}>{values.map(value => {
    const active = selected === value;
    const disabled = disabledValues.includes(value);
    return <Pressable key={value} disabled={disabled} accessibilityRole="button" accessibilityState={{ selected: active, disabled }} onPress={() => onSelect(value)} style={[styles.choice, active && styles.choiceActive, disabled && styles.choiceDisabled]}><Text style={[styles.choiceText, active && styles.choiceTextActive]}>{value}</Text></Pressable>;
  })}</View></View>;
}

export function Row({ icon, title, subtitle, right, onPress, danger = false }: { icon: AppIconName; title: string; subtitle?: string; right?: ReactNode; onPress?: () => void; danger?: boolean }) {
  const content = <><View style={[styles.rowIcon, danger && { backgroundColor: colors.softRed }]}><Icon name={icon} color={danger ? colors.emergency : colors.primary} size={17} /></View><View style={styles.rowCopy}><Text style={[styles.rowTitle, danger && { color: colors.emergency }]}>{title}</Text>{subtitle ? <Text style={styles.rowSubtitle} numberOfLines={2}>{subtitle}</Text> : null}</View>{right ?? <Icon name="chevron-forward" size={16} color={colors.muted} />}</>;
  return onPress ? <Pressable onPress={onPress} style={styles.row}>{content}</Pressable> : <View style={styles.row}>{content}</View>;
}

export function ToggleRow({ icon, title, subtitle, value, onValueChange, disabled = false }: { icon: AppIconName; title: string; subtitle?: string; value: boolean; onValueChange: (value: boolean) => void; disabled?: boolean }) {
  return <View style={styles.row}><View style={styles.rowIcon}><Icon name={icon} color={colors.primary} size={17} /></View><View style={styles.rowCopy}><Text style={styles.rowTitle}>{title}</Text>{subtitle ? <Text style={styles.rowSubtitle}>{subtitle}</Text> : null}</View><Switch disabled={disabled} value={value} onValueChange={onValueChange} trackColor={{ false: colors.border, true: '#8AE4DA' }} thumbColor={value ? colors.primary : '#FFFFFF'} />
  </View>;
}

export function BloodTypeMark({ group, size = 'large' }: { group: string; size?: 'small' | 'large' }) {
  return <View style={[styles.bloodMark, size === 'small' && styles.bloodMarkSmall]}><Text style={[styles.bloodMarkText, size === 'small' && styles.bloodMarkTextSmall]}>{group}</Text></View>;
}

export function ListItem({ title, subtitle, leading, trailing, onPress }: { title: string; subtitle?: string; leading?: ReactNode; trailing?: ReactNode; onPress?: () => void }) {
  const body = <>{leading}<View style={styles.listCopy}><Text style={styles.listTitle}>{title}</Text>{subtitle ? <Text style={styles.rowSubtitle}>{subtitle}</Text> : null}</View>{trailing}</>;
  return onPress ? <Pressable onPress={onPress} style={styles.listItem}>{body}</Pressable> : <View style={styles.listItem}>{body}</View>;
}

export function MapPreview({ compact = false, role = 'patient' }: { compact?: boolean; role?: 'patient' | 'hospital' }) {
  return <ImageBackground source={require('../../assets/map-preview.png')} resizeMode="cover" imageStyle={styles.mapImage} style={[styles.mapPreview, compact && styles.mapCompact]}>
    <View style={styles.mapTint} />
    <Text style={styles.mapLabel}>RIYADH · CENTRAL DISTRICT</Text>
    <View style={[styles.mapPin, { left: '23%', top: compact ? '24%' : '34%' }]}><Icon name="medical" size={compact ? 12 : 16} color="#FFFFFF" /></View>
    <View style={[styles.mapPin, styles.mapPinAlt, { left: '67%', top: compact ? '57%' : '63%' }]}><Icon name={role === 'hospital' ? 'alert-circle' : 'water'} size={compact ? 11 : 14} color="#FFFFFF" /></View>
    {compact ? null : <View style={styles.mapLegend}><Icon name="locate" size={13} color={colors.primary} /><Text style={styles.mapLegendText}>{role === 'hospital' ? 'Emergency radius · 15 km' : 'Verified blood centers nearby'}</Text></View>}
    <View style={styles.mapDisclaimer}><Text style={styles.mapDisclaimerText}>Illustrative map preview · live maps not connected</Text></View>
  </ImageBackground>;
}

export function FloatingAssistant() {
  const router = useRouter();
  return <Pressable accessibilityRole="button" accessibilityLabel="Medical report assistant" onPress={() => router.push('/(patient)/assistant')} style={styles.fab}><Icon name="sparkles" size={23} color="#FFFFFF" /></Pressable>;
}

export function LoadingInline({ label = 'Loading' }: { label?: string }) {
  return <View style={styles.loading}><ActivityIndicator color={colors.primary} /><Text style={styles.rowSubtitle}>{label}</Text></View>;
}

export function ConfirmButton({ label, onPress, variant = 'primary', disabled = false }: { label: string; onPress: () => void; variant?: 'primary' | 'secondary' | 'quiet'; disabled?: boolean }) {
  return <Button label={label} onPress={onPress} variant={variant} disabled={disabled} />;
}

const badgeTones = {
  teal: { background: { backgroundColor: colors.softTeal }, dot: { backgroundColor: colors.primary }, text: { color: colors.primary } },
  blue: { background: { backgroundColor: colors.paleLavender }, dot: { backgroundColor: colors.blue }, text: { color: colors.blue } },
  red: { background: { backgroundColor: colors.softRed }, dot: { backgroundColor: colors.emergency }, text: { color: colors.emergency } },
  amber: { background: { backgroundColor: '#FEF3C7' }, dot: { backgroundColor: colors.amber }, text: { color: colors.amber } },
  gray: { background: { backgroundColor: '#F1F2F5' }, dot: { backgroundColor: colors.muted }, text: { color: colors.muted } },
} as const;

const styles = StyleSheet.create({
  panel: { backgroundColor: colors.surface, borderRadius: 18, padding: 15, gap: 12, borderWidth: 1, borderColor: '#F0EFF6', shadowColor: '#1C2440', shadowOpacity: 0.035, shadowRadius: 7, shadowOffset: { width: 0, height: 3 }, elevation: 1 },
  requestCard: { gap: 11 }, hospitalCard: { gap: 11 }, inventoryCard: { gap: 10 }, criticalCard: { borderColor: '#F2B6B6' },
  emptyState: { minHeight: 160, alignItems: 'center', justifyContent: 'center', padding: 20 }, emptyIcon: { width: 45, height: 45, borderRadius: 23, backgroundColor: colors.softTeal, alignItems: 'center', justifyContent: 'center' }, emptyTitle: { color: colors.text, fontFamily: fontFamily.bold, fontSize: 15, textAlign: 'center' }, emptyMessage: { color: colors.muted, fontFamily: fontFamily.regular, fontSize: 12, textAlign: 'center', lineHeight: 18 },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(19,27,46,0.45)', alignItems: 'center', justifyContent: 'center', padding: 24 }, confirmCard: { width: '100%', maxWidth: 380, borderRadius: 18, backgroundColor: colors.surface, padding: 20, gap: 12 }, confirmTitle: { color: colors.text, fontFamily: fontFamily.bold, fontSize: 17 }, confirmMessage: { color: colors.muted, fontFamily: fontFamily.regular, fontSize: 13, lineHeight: 19 }, confirmActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 9, marginTop: 4 }, confirmCancel: { minHeight: 42, paddingHorizontal: 16, borderRadius: 10, justifyContent: 'center' }, confirmCancelText: { color: colors.muted, fontFamily: fontFamily.semibold, fontSize: 13 }, confirmPrimary: { minHeight: 42, paddingHorizontal: 16, borderRadius: 10, justifyContent: 'center', backgroundColor: colors.primary }, confirmDestructive: { backgroundColor: colors.emergency }, confirmPrimaryText: { color: '#FFFFFF', fontFamily: fontFamily.bold, fontSize: 13 },
  sectionTitle: { minHeight: 24, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  sectionLeft: { flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 },
  sectionText: { color: colors.text, fontFamily: fontFamily.bold, fontSize: 15 },
  sectionAction: { color: colors.primary, fontFamily: fontFamily.bold, fontSize: 12 },
  badge: { alignSelf: 'flex-start', minHeight: 21, borderRadius: radius.pill, paddingHorizontal: 9, flexDirection: 'row', alignItems: 'center', gap: 5 },
  badgeText: { fontFamily: fontFamily.bold, fontSize: 10 },
  badgeDot: { width: 6, height: 6, borderRadius: 3 },
  metric: { flex: 1, minWidth: 80, alignItems: 'center', justifyContent: 'center', paddingVertical: 12, paddingHorizontal: 6, borderRadius: 12, backgroundColor: colors.surface },
  metricValue: { color: colors.primary, fontFamily: fontFamily.bold, fontSize: 19 },
  metricLabel: { color: colors.muted, fontFamily: fontFamily.medium, fontSize: 10, marginTop: 3, textAlign: 'center' },
  fieldWrap: { gap: 7 }, fieldLabel: { color: colors.text, fontFamily: fontFamily.semibold, fontSize: 12 },
  field: { minHeight: 48, paddingHorizontal: 12, borderRadius: 12, flexDirection: 'row', alignItems: 'center', backgroundColor: colors.softBlue, borderWidth: 1, borderColor: '#E9EAF6' },
  input: { flex: 1, minHeight: 46, padding: 0, color: colors.text, fontFamily: fontFamily.regular, fontSize: 13 },
  multiline: { minHeight: 96, alignItems: 'flex-start', paddingVertical: 10 }, multilineInput: { minHeight: 76, textAlignVertical: 'top' }, disabledText: { color: colors.muted },
  choiceWrap: { gap: 8 }, choiceRow: { flexDirection: 'row', gap: 7, flexWrap: 'wrap' },
  choice: { minHeight: 35, minWidth: 42, paddingHorizontal: 12, borderRadius: 11, borderWidth: 1, borderColor: '#E8E9F4', backgroundColor: colors.softBlue, alignItems: 'center', justifyContent: 'center' },
  choiceActive: { backgroundColor: colors.primary, borderColor: colors.primary }, choiceDisabled: { opacity: 0.45 },
  choiceText: { color: colors.text, fontFamily: fontFamily.semibold, fontSize: 12 }, choiceTextActive: { color: '#FFFFFF' },
  row: { minHeight: 58, flexDirection: 'row', alignItems: 'center', gap: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border, paddingVertical: 8 },
  rowIcon: { width: 34, height: 34, borderRadius: 9, backgroundColor: colors.softBlue, alignItems: 'center', justifyContent: 'center' },
  rowCopy: { flex: 1, gap: 3 }, rowTitle: { color: colors.text, fontFamily: fontFamily.semibold, fontSize: 13 }, rowSubtitle: { color: colors.muted, fontFamily: fontFamily.regular, fontSize: 11, lineHeight: 16 },
  bloodMark: { width: 49, height: 49, borderRadius: 12, backgroundColor: '#FFE1DF', alignItems: 'center', justifyContent: 'center' }, bloodMarkSmall: { width: 37, height: 37, borderRadius: 10 },
  bloodMarkText: { color: '#B20E21', fontFamily: fontFamily.bold, fontSize: 20 }, bloodMarkTextSmall: { fontSize: 15 },
  listItem: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 52 }, listCopy: { flex: 1, gap: 3 }, listTitle: { color: colors.text, fontFamily: fontFamily.semibold, fontSize: 12 },
  mapPreview: { height: 245, overflow: 'hidden', borderRadius: 16, backgroundColor: '#DDE8E9', position: 'relative' }, mapCompact: { height: 138 },
  mapImage: { borderRadius: 16, opacity: 0.93 }, mapTint: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: 'rgba(235,246,243,0.09)' },
  mapGridH1: { position: 'absolute', left: -20, right: -20, top: '34%', height: 2, backgroundColor: '#FFFFFF', transform: [{ rotate: '-12deg' }] },
  mapGridH2: { position: 'absolute', left: -20, right: -20, top: '68%', height: 3, backgroundColor: '#FFFFFF', transform: [{ rotate: '9deg' }] },
  mapGridV1: { position: 'absolute', top: -20, bottom: -20, left: '34%', width: 2, backgroundColor: '#FFFFFF', transform: [{ rotate: '17deg' }] },
  mapGridV2: { position: 'absolute', top: -20, bottom: -20, left: '70%', width: 3, backgroundColor: '#FFFFFF', transform: [{ rotate: '-12deg' }] },
  mapRoadDiagonal: { position: 'absolute', width: '140%', left: '-20%', top: '52%', height: 8, backgroundColor: '#C3D6D0', transform: [{ rotate: '-32deg' }] },
  mapLabel: { position: 'absolute', top: 12, left: 12, color: '#536472', fontFamily: fontFamily.bold, fontSize: 9, letterSpacing: 0.7 },
  mapPin: { position: 'absolute', width: 30, height: 30, borderRadius: 16, borderWidth: 3, borderColor: '#FFFFFF', backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', elevation: 2 },
  mapPinAlt: { backgroundColor: colors.emergency }, mapLegend: { position: 'absolute', bottom: 34, left: 12, backgroundColor: '#FFFFFF', borderRadius: 10, paddingHorizontal: 9, paddingVertical: 6, flexDirection: 'row', alignItems: 'center', gap: 5 }, mapLegendText: { color: colors.text, fontFamily: fontFamily.semibold, fontSize: 10 },
  mapDisclaimer: { position: 'absolute', bottom: 8, left: 10, right: 10, alignItems: 'center' }, mapDisclaimerText: { color: '#576676', fontFamily: fontFamily.medium, fontSize: 9, backgroundColor: 'rgba(255,255,255,0.78)', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6 },
  fab: { position: 'absolute', right: 18, bottom: 78, width: 54, height: 54, borderRadius: 27, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary, borderWidth: 3, borderColor: '#D9F6F1', shadowColor: colors.primary, shadowOpacity: 0.28, shadowRadius: 8, elevation: 5 },
  loading: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
});
