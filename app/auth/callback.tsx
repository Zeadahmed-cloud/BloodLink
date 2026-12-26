import { useEffect } from 'react';
import { ActivityIndicator, Text } from 'react-native';
import { useRouter } from 'expo-router';
import { Button } from '@/components/Button';
import { Screen } from '@/components/Screen';
import { ScreenTitleBar } from '@/components/AppChrome';
import { useAuth } from '@/context/AuthContext';
import { colors, fontFamily } from '@/constants/theme';

export default function AuthCallbackScreen() {
  const router = useRouter();
  const { loading, session, role, authLink, error } = useAuth();
  useEffect(() => {
    if (!loading && session && role === 'patient') router.replace('/(patient)/(tabs)/home');
  }, [loading, role, router, session]);

  const message = authLink.message || error || (session && role && role !== 'patient'
    ? 'This Google account is not eligible for Patient access. Existing Hospital Staff and Administrator roles are not changed.'
    : 'Completing secure sign-in. Keep the app open.');
  const failed = authLink.status === 'error' || (!loading && session !== null && role !== 'patient');
  return <Screen><ScreenTitleBar title={failed ? 'Patient sign-in unavailable' : 'Completing sign-in'} />{!failed ? <ActivityIndicator color={colors.primary} /> : null}<Text accessibilityRole={failed ? 'alert' : undefined} style={{ color: failed ? colors.emergency : colors.muted, fontFamily: fontFamily.regular, fontSize: 13, lineHeight: 20 }}>{message}</Text>{failed ? <Button label="Return to Patient sign in" onPress={() => router.replace('/auth/patient')} /> : null}</Screen>;
}
