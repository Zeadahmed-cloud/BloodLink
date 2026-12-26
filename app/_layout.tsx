import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { useFonts } from 'expo-font';
import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular';
import { Inter_500Medium } from '@expo-google-fonts/inter/500Medium';
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold';
import { Inter_700Bold } from '@expo-google-fonts/inter/700Bold';
import { Stack, useRouter } from 'expo-router';
import * as Notifications from 'expo-notifications';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { colors } from '@/constants/theme';
import { AppDataProvider } from '@/context/AppDataContext';
import { AuthProvider } from '@/context/AuthContext';
import { ProfileMediaProvider } from '@/context/ProfileMediaContext';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { StartupIntro } from '@/components/StartupIntro';
import { useAuth } from '@/context/AuthContext';
import { useAppData } from '@/context/AppDataContext';
import { getNotificationNavigationTarget } from '@/services/bloodlinkApi';

void SplashScreen.preventAutoHideAsync().catch(() => undefined);

function AppNavigator({ reduceMotion }: { reduceMotion: boolean }) {
  const router = useRouter();
  const { loading: authLoading, session, role } = useAuth();
  const { markNotificationRead } = useAppData();
  const [introVisible, setIntroVisible] = useState(false);
  const hasStartedIntro = useRef(false);
  const handledPushResponses = useRef(new Set<string>());
  const beginIntro = useCallback(() => {
    if (hasStartedIntro.current) return;
    hasStartedIntro.current = true;
    setIntroVisible(true);
    requestAnimationFrame(() => { void SplashScreen.hideAsync().catch(() => undefined); });
  }, []);

  useEffect(() => {
    if (!authLoading) {
      beginIntro();
      return;
    }
    // Keep the native splash during normal session restoration, but never hold
    // app startup indefinitely if local auth initialization stalls.
    const timeout = setTimeout(beginIntro, 12000);
    return () => clearTimeout(timeout);
  }, [authLoading, beginIntro]);

  const openRequestFromPush = useCallback(async (response: Notifications.NotificationResponse | null) => {
    if (!response || authLoading || !session || !role) return;
    if (role !== 'patient' && role !== 'hospital_staff') {
      void Notifications.clearLastNotificationResponseAsync().catch(() => undefined);
      return;
    }

    const data = response.notification.request.content.data;
    const notificationId = data?.notificationId;
    const responseId = typeof notificationId === 'string' ? notificationId : response.notification.request.identifier;
    if (handledPushResponses.current.has(responseId)) return;
    handledPushResponses.current.add(responseId);
    if (handledPushResponses.current.size > 40) {
      const oldest = handledPushResponses.current.values().next().value;
      if (oldest) handledPushResponses.current.delete(oldest);
    }

    try {
      // Payloads are hints only. Resolve the target through the authenticated
      // user's RLS-protected row so an old push cannot route a different account.
      const isUuid = (value: unknown): value is string => typeof value === 'string'
        && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
      const notification = isUuid(notificationId) ? await getNotificationNavigationTarget(notificationId) : null;
      if (notification) {
        await markNotificationRead(notification.id).catch(() => undefined);
      }
      const relatedRequestId = notification?.related_request_id;
      if (isUuid(relatedRequestId)) {
        if (role === 'patient') {
          router.push({ pathname: '/(patient)/request/[id]', params: { id: relatedRequestId } });
        } else {
          router.push({ pathname: '/(hospital)/request/[id]', params: { id: relatedRequestId } });
        }
      } else {
        router.push(role === 'patient' ? '/(patient)/notifications' : '/(hospital)/notifications');
      }
    } catch {
      // If the lookup fails, the inbox remains the safe fallback. It will fetch
      // the user's current notification state through the normal RLS path.
      router.push(role === 'patient' ? '/(patient)/notifications' : '/(hospital)/notifications');
    } finally {
      void Notifications.clearLastNotificationResponseAsync().catch(() => undefined);
    }
  }, [authLoading, role, session, router, markNotificationRead]);

  useEffect(() => {
    const subscription = Notifications.addNotificationResponseReceivedListener(openRequestFromPush);
    void Notifications.getLastNotificationResponseAsync().then(openRequestFromPush).catch(() => undefined);
    return () => subscription.remove();
  }, [openRequestFromPush]);

  const finishIntro = useCallback(() => setIntroVisible(false), []);
  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <StatusBar style="dark" />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background }, animation: reduceMotion ? 'none' : 'slide_from_right' }}>
        <Stack.Screen name="index" />
        <Stack.Screen name="role-select" />
        <Stack.Screen name="auth/patient" />
        <Stack.Screen name="auth/hospital" />
        <Stack.Screen name="auth/reset" />
        <Stack.Screen name="auth/confirm" />
        <Stack.Screen name="auth/callback" />
        <Stack.Screen name="hospital/registration" />
        <Stack.Screen name="hospital/verification-pending" />
        <Stack.Screen name="admin" />
        <Stack.Screen name="(patient)" />
        <Stack.Screen name="(hospital)" />
      </Stack>
      {introVisible ? <StartupIntro reduceMotion={reduceMotion} onComplete={finishIntro} /> : null}
    </View>
  );
}

export default function RootLayout() {
  const reduceMotion = useReducedMotion();
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
  });
  if (!fontsLoaded && !fontError) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background }}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  return (
    <View style={{ flex: 1 }}>
      <AuthProvider>
        <ProfileMediaProvider>
        <AppDataProvider>
          <AppNavigator reduceMotion={reduceMotion} />
        </AppDataProvider>
        </ProfileMediaProvider>
      </AuthProvider>
    </View>
  );
}
