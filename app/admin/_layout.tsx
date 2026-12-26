import { ActivityIndicator, View } from 'react-native';
import { Redirect, Stack } from 'expo-router';
import { Screen } from '@/components/Screen';
import { useAuth } from '@/context/AuthContext';
import { colors } from '@/constants/theme';
import { useReducedMotion } from '@/hooks/useReducedMotion';

export default function AdminLayout() {
  const reduceMotion = useReducedMotion();
  const { role, loading } = useAuth();
  if (loading) return <Screen><View style={{ flex: 1, minHeight: 260, alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator color={colors.primary} /></View></Screen>;
  if (role !== 'admin') return <Redirect href="/" />;
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background }, animation: reduceMotion ? 'none' : 'slide_from_right' }}>
    <Stack.Screen name="index" />
    <Stack.Screen name="hospitals" />
    <Stack.Screen name="approvals" />
    <Stack.Screen name="hospital/[id]" />
    <Stack.Screen name="profile" />
  </Stack>;
}
