import type { PropsWithChildren } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, spacing } from '@/constants/theme';
import { useAppData } from '@/context/AppDataContext';
import { fontFamily } from '@/constants/theme';

type ScreenProps = PropsWithChildren<{ scroll?: boolean; bottomSafeArea?: boolean; refreshing?: boolean; onRefresh?: () => void }>;

export function Screen({ children, scroll = true, bottomSafeArea = true, refreshing = false, onRefresh }: ScreenProps) {
  const { isLive, loading, error, refresh } = useAppData();
  const backendNotice = isLive && (loading || error) ? <View accessibilityRole="alert" style={[styles.notice, error ? styles.errorNotice : undefined]}>
    {loading && !error ? <ActivityIndicator size="small" color={colors.primary} /> : null}
    <View style={styles.noticeCopy}><Text style={styles.noticeTitle}>{error ? 'Live data needs attention' : 'Syncing secure data'}</Text><Text style={styles.noticeBody}>{error ? error : 'Loading records authorized for your account.'}</Text>
      {error ? <Pressable accessibilityRole="button" onPress={() => void refresh()}><Text style={styles.retry}>Retry</Text></Pressable> : null}
    </View>
  </View> : null;
  return (
    <SafeAreaView style={styles.safeArea} edges={bottomSafeArea ? ['top', 'bottom', 'left', 'right'] : ['top', 'left', 'right']}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.flex}>
        {scroll ? (
          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}
            refreshControl={onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} colors={[colors.primary]} /> : undefined}>
            {backendNotice}{children}
          </ScrollView>
        ) : (
          <View style={styles.content}>{backendNotice}{children}</View>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  safeArea: { flex: 1, backgroundColor: colors.background },
  content: { flexGrow: 1, paddingHorizontal: spacing.md, paddingTop: 8, paddingBottom: 24, gap: 12 },
  notice: { flexDirection: 'row', alignItems: 'flex-start', gap: 9, padding: 11, borderRadius: 12, backgroundColor: colors.softBlue, borderWidth: 1, borderColor: colors.border },
  errorNotice: { backgroundColor: '#FFF7ED', borderColor: '#FED7AA' },
  noticeCopy: { flex: 1, gap: 3 },
  noticeTitle: { color: colors.text, fontFamily: fontFamily.semibold, fontSize: 12 },
  noticeBody: { color: colors.muted, fontFamily: fontFamily.regular, fontSize: 11, lineHeight: 16 },
  retry: { color: colors.primary, fontFamily: fontFamily.bold, fontSize: 12, marginTop: 4 },
});
