import { ActivityIndicator, Alert, Text, View } from 'react-native';
import { Redirect } from 'expo-router';
import { colors } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { Button } from '@/components/Button';
import { Panel } from '@/components/BloodLinkUI';
import { Screen } from '@/components/Screen';
import { ScreenTitleBar } from '@/components/AppChrome';
import { OnboardingScreen } from '@/features/auth/OnboardingScreen';

export default function RootScreen() {
  const { loading, session, role, error, refreshProfile, signOut } = useAuth();
  if (loading) return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background }}><ActivityIndicator color={colors.primary} /></View>;
  if (session && role === 'patient') return <Redirect href="/(patient)/(tabs)/home" />;
  if (session && role === 'hospital_staff') return <Redirect href="/(hospital)/(tabs)/dashboard" />;
  if (session && role === 'admin') return <Redirect href="/admin" />;
  if (session && role === 'pending') return <Redirect href={session.user.user_metadata?.bloodlink_registration ? '/hospital/verification-pending' : '/role-select'} />;
  if (session && role === null) return <Screen><ScreenTitleBar title="Could not verify account access" /><Panel><Text style={{ color: colors.muted, lineHeight: 21 }}>{error || 'BloodLink could not load your account permissions. Access to patient and hospital screens stays locked until the profile is verified.'}</Text></Panel><Button label="Retry account check" onPress={() => { void refreshProfile().catch(reason => Alert.alert('Account check failed', reason instanceof Error ? reason.message : 'Try again.')); }} /><Button label="Sign out" variant="quiet" onPress={() => { void signOut().catch(reason => Alert.alert('Could not sign out', reason instanceof Error ? reason.message : 'Try again.')); }} /></Screen>;
  return <OnboardingScreen />;
}
