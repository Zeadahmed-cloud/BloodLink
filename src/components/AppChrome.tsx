import { ReactNode } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Icon, AppIconName } from '@/components/Icon';
import { colors, fontFamily, radius, spacing } from '@/constants/theme';
import { useAppData } from '@/context/AppDataContext';
import { ProfileAvatar } from '@/components/ProfilePicture';

export function BrandHeader({ role = 'patient', location, showNotifications = true, showProfile = true }: { role?: 'patient' | 'hospital'; location?: string; showNotifications?: boolean; showProfile?: boolean }) {
  const router = useRouter();
  const { notifications, isLive, patientProfile, hospitalProfile } = useAppData();
  const hospital = role === 'hospital';
  const unreadCount = isLive ? notifications.filter(item => item.unread).length : 0;
  const openProfile = () => router.push(hospital ? '/(hospital)/(tabs)/profile' : '/(patient)/(tabs)/profile');
  return (
    <View style={styles.brandHeader}>
      <View style={styles.brandLeft}>
        <Image source={require('../../assets/bloodlink-logo.png')} style={styles.brandIcon} accessibilityLabel="BloodLink logo" />
        <View>
          <Text style={styles.brandName}>BLOODLINK</Text>
          <Text numberOfLines={1} ellipsizeMode="tail" style={styles.brandSub}>{hospital ? `Hospital · ${hospitalProfile.name || 'Approved facility'}` : location ?? (patientProfile.location || 'Patient account')}</Text>
        </View>
      </View>
      <View style={styles.brandActions}>
        {showNotifications ? <Pressable accessibilityRole="button" accessibilityLabel={unreadCount ? `Notifications, ${unreadCount} unread` : 'Notifications'} onPress={() => router.push(hospital ? '/(hospital)/notifications' : '/(patient)/notifications')} style={styles.iconButton}>
          <Icon name="notifications-outline" size={20} color={colors.text} />{unreadCount > 0 ? <View style={styles.notificationBadge}><Text style={styles.notificationBadgeText}>{unreadCount > 99 ? '99+' : unreadCount}</Text></View> : null}
        </Pressable> : null}
        {showProfile ? <ProfileAvatar name={hospital ? hospitalProfile.name : patientProfile.name} size={34} hospital={hospital} onPress={openProfile} /> : null}
      </View>
    </View>
  );
}

export function ScreenTitleBar({ title, subtitle, onBack, right, eyebrow, role = 'patient' }: { title: string; subtitle?: string; eyebrow?: string; onBack?: () => void; right?: ReactNode; role?: 'patient' | 'hospital' | 'admin' }) {
  const router = useRouter();
  return (
    <View style={styles.titleBar}>
      {onBack !== undefined ? <Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={onBack} style={styles.backButton}><Icon name="arrow-back" color={colors.text} /></Pressable> : null}
      <View style={styles.titleCopy}>
        {eyebrow ? <Text style={styles.eyebrow}>{eyebrow}</Text> : null}
        <Text style={styles.title}>{title}</Text>
        {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
      </View>
      {right ?? (onBack !== undefined ? <ProfileAvatar name={role === 'hospital' ? 'Hospital' : role === 'admin' ? 'Admin' : 'Patient'} size={30} hospital={role === 'hospital'} onPress={() => router.push(role === 'hospital' ? '/(hospital)/(tabs)/profile' : role === 'admin' ? '/admin/profile' : '/(patient)/(tabs)/profile')} /> : null)}
    </View>
  );
}

export function IconAction({ icon, label, onPress, tint = colors.primary }: { icon: AppIconName; label: string; onPress: () => void; tint?: string }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={styles.iconButton}><Icon name={icon} color={tint} /></Pressable>;
}

const styles = StyleSheet.create({
  brandHeader: { minHeight: 56, backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border, paddingHorizontal: spacing.md, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  brandLeft: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 },
  brandIcon: { width: 34, height: 34, backgroundColor: colors.softTeal, borderRadius: 9 },
  brandName: { color: colors.primary, fontFamily: fontFamily.bold, fontSize: 10, letterSpacing: 0.8 },
  brandSub: { color: colors.text, fontFamily: fontFamily.semibold, fontSize: 11, marginTop: 1, maxWidth: 225 },
  brandActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  iconButton: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background },
  notificationBadge: { position: 'absolute', right: 1, top: 1, minWidth: 16, height: 16, paddingHorizontal: 3, borderRadius: 8, backgroundColor: colors.emergency, borderWidth: 1, borderColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  notificationBadgeText: { color: '#FFFFFF', fontFamily: fontFamily.bold, fontSize: 8, lineHeight: 10 },
  titleBar: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 10 },
  backButton: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  titleCopy: { flex: 1, gap: 2 },
  eyebrow: { color: colors.primary, fontFamily: fontFamily.bold, fontSize: 10, letterSpacing: 0.6, textTransform: 'uppercase' },
  title: { color: colors.text, fontFamily: fontFamily.bold, fontSize: 19 },
  subtitle: { color: colors.muted, fontFamily: fontFamily.regular, fontSize: 12, lineHeight: 17 },
});
