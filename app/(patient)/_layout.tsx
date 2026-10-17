import { Redirect, Stack } from 'expo-router';
import { useRole } from '@/context/RoleContext';
import { colors } from '@/constants/theme';

export default function PatientLayout() {
  const { role } = useRole();
  if (role !== 'patient') return <Redirect href="/" />;

  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }}>
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="create-request" />
      <Stack.Screen name="assistant" />
      <Stack.Screen name="request/[id]" />
      <Stack.Screen name="edit-profile" />
      <Stack.Screen name="notifications" />
      <Stack.Screen name="settings" />
    </Stack>
  );
}
