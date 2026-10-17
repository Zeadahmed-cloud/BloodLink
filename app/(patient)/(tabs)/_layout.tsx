import { Tabs } from 'expo-router';
import { colors, fontFamily } from '@/constants/theme';

export default function PatientTabs() {
  return (
    <Tabs screenOptions={{
      headerShown: false,
      tabBarActiveTintColor: colors.primary,
      tabBarInactiveTintColor: colors.muted,
      tabBarLabelStyle: { fontFamily: fontFamily.medium, fontSize: 11 },
      tabBarStyle: { height: 64, paddingTop: 7, borderTopColor: colors.border, backgroundColor: colors.surface },
    }}>
      <Tabs.Screen name="home" options={{ title: 'Home' }} />
      <Tabs.Screen name="requests" options={{ title: 'My Requests' }} />
      <Tabs.Screen name="map" options={{ title: 'Nearby' }} />
      <Tabs.Screen name="profile" options={{ title: 'Profile' }} />
    </Tabs>
  );
}
