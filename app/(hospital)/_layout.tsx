import { Redirect, Stack } from 'expo-router';
import { useRole } from '@/context/RoleContext';
import { colors } from '@/constants/theme';

export default function HospitalLayout() {
  const { role } = useRole();
  if (role !== 'hospital') return <Redirect href="/" />;

  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }}>
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="edit-profile" />
      <Stack.Screen name="notifications" />
      <Stack.Screen name="settings" />
    </Stack>
  );
}
