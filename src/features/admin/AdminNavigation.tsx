import { Pressable, StyleSheet, Text, View } from 'react-native';
import { usePathname, useRouter } from 'expo-router';
import { colors, fontFamily } from '@/constants/theme';
import { ProfileAvatar } from '@/components/ProfilePicture';

const destinations = [
  { label: 'Dashboard', path: '/admin' },
  { label: 'Hospitals', path: '/admin/hospitals' },
  { label: 'Approvals', path: '/admin/approvals' },
] as const;

export function AdminNavigation() {
  const pathname = usePathname();
  const router = useRouter();
  return <View style={styles.wrap}>
    <View accessibilityRole="tablist" style={styles.tabs}>
    {destinations.map(item => {
      const selected = item.path === '/admin' ? pathname === '/admin' : pathname.startsWith(item.path);
      return <Pressable key={item.path} accessibilityRole="tab" accessibilityState={{ selected }}
        onPress={() => router.push(item.path)} style={[styles.item, selected && styles.selected]}>
        <Text style={[styles.text, selected && styles.selectedText]}>{item.label}</Text>
      </Pressable>;
    })}
    </View>
    <Pressable accessibilityRole="button" accessibilityLabel="Administrator profile" onPress={() => router.push('/admin/profile')} style={styles.profileButton}>
      <ProfileAvatar name="Admin" size={34} />
    </Pressable>
  </View>;
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  tabs: { flex: 1, flexDirection: 'row', gap: 7, padding: 5, borderRadius: 14, backgroundColor: '#EEF2F4' },
  profileButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  item: { minHeight: 38, flex: 1, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center', borderRadius: 10 },
  selected: { backgroundColor: colors.surface, shadowColor: '#102A2A', shadowOpacity: 0.07, shadowRadius: 4, elevation: 1 },
  text: { color: colors.muted, fontFamily: fontFamily.semibold, fontSize: 12 },
  selectedText: { color: colors.primary },
});
