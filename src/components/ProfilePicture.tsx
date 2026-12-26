import { useState } from 'react';
import { ActivityIndicator, Alert, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { Button } from '@/components/Button';
import { Icon } from '@/components/Icon';
import { colors, fontFamily, spacing } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { useProfileMedia } from '@/context/ProfileMediaContext';

type Props = { name?: string; size?: number; onPress?: () => void; hospital?: boolean };

export function ProfileAvatar({ name = '', size = 36, onPress, hospital = false }: Props) {
  const { imageUrl, loading } = useProfileMedia();
  const initials = name.trim().split(/\s+/).map(part => part[0]).join('').slice(0, 2).toUpperCase();
  const avatar = imageUrl
    ? <Image source={{ uri: imageUrl }} style={{ width: size, height: size, borderRadius: size / 2 }} accessibilityLabel={hospital ? 'Hospital logo' : 'Profile photo'} />
    : <View style={[styles.fallback, { width: size, height: size, borderRadius: size / 2 }]}>
      {loading ? <ActivityIndicator size="small" color={colors.primary} /> : initials ? <Text style={[styles.initials, { fontSize: Math.max(11, size * 0.34) }]}>{initials}</Text> : <Icon name={hospital ? 'business' : 'person'} size={size * 0.48} color={colors.primary} />}
    </View>;
  return onPress
    ? <Pressable accessibilityRole="button" accessibilityLabel={hospital ? 'Open hospital profile' : 'Open profile'} onPress={onPress} style={styles.avatarButton}>{avatar}</Pressable>
    : avatar;
}

export function ProfilePictureEditor({ name, hospital = false }: { name: string; hospital?: boolean }) {
  const { role } = useAuth();
  const { imageUrl, loading, ready, error, upload, remove, refresh } = useProfileMedia();
  const [working, setWorking] = useState(false);
  const allowed = role === 'patient' || role === 'hospital_staff' || role === 'admin';

  async function choosePhoto() {
    if (!allowed || !ready || working || loading) return;
    setWorking(true);
    try {
      const result = await DocumentPicker.getDocumentAsync({ type: 'image/*', multiple: false, copyToCacheDirectory: true });
      if (result.canceled || !result.assets[0]?.uri) return;
      const cleanupWarning = await upload(result.assets[0].uri);
      if (cleanupWarning) Alert.alert('Photo updated', cleanupWarning);
    } catch (cause) {
      Alert.alert('Photo upload failed', cause instanceof Error ? cause.message : 'Try again.');
    } finally { setWorking(false); }
  }

  function confirmRemove() {
    if (!imageUrl || !allowed || !ready || working || loading) return;
    Alert.alert('Remove profile photo?', 'The private photo will be removed from your profile and storage.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => {
        setWorking(true);
        void remove().catch(cause => Alert.alert('Could not remove photo', cause instanceof Error ? cause.message : 'Try again.')).finally(() => setWorking(false));
      } },
    ]);
  }

  return <View style={styles.editor}>
    {working || loading ? <View style={styles.largeAvatar}><ActivityIndicator color={colors.primary} /></View> : <ProfileAvatar name={name} size={88} hospital={hospital} />}
    <Text style={styles.helper}>{hospital ? 'Hospital logo · private to approved staff' : 'Profile photo · visible only to your account'}</Text>
    {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
    <View style={styles.actions}>
      <Button label={imageUrl ? 'Change photo' : hospital ? 'Add hospital logo' : 'Add photo'} variant="secondary" onPress={() => void choosePhoto()} loading={working} disabled={!allowed || !ready || loading} />
      {imageUrl ? <Button label="Remove photo" variant="quiet" onPress={confirmRemove} disabled={working || !ready || loading} /> : null}
      {error ? <Pressable accessibilityRole="button" onPress={() => void refresh()}><Text style={styles.retry}>Retry photo load</Text></Pressable> : null}
    </View>
  </View>;
}

const styles = StyleSheet.create({
  avatarButton: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 999 },
  fallback: { backgroundColor: colors.softTeal, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  initials: { color: colors.primary, fontFamily: fontFamily.bold },
  editor: { alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.sm },
  largeAvatar: { width: 88, height: 88, borderRadius: 44, backgroundColor: colors.softTeal, alignItems: 'center', justifyContent: 'center' },
  helper: { color: colors.muted, fontFamily: fontFamily.regular, fontSize: 11, textAlign: 'center' },
  actions: { alignSelf: 'stretch', gap: spacing.sm },
  error: { color: colors.emergency, fontFamily: fontFamily.medium, fontSize: 12, textAlign: 'center' },
  retry: { color: colors.primary, fontFamily: fontFamily.semibold, fontSize: 12, textAlign: 'center', padding: 6 },
});
