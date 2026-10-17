import { Tabs } from 'expo-router';
import { colors, fontFamily } from '@/constants/theme';

export default function HospitalTabs() {
  return (
    <Tabs screenOptions={{
      headerShown: false,
      tabBarActiveTintColor: colors.primary,
      tabBarInactiveTintColor: colors.muted,
      tabBarLabelStyle: { fontFamily: fontFamily.medium, fontSize: 10 },
      tabBarStyle: { height: 64, paddingTop: 7, borderTopColor: colors.border, backgroundColor: colors.surface },
    }}>
      <Tabs.Screen name="dashboard" options={{ title: 'Dashboard' }} />
      <Tabs.Screen name="incoming" options={{ title: 'Requests' }} />
      <Tabs.Screen name="inventory" options={{ title: 'Inventory' }} />
      <Tabs.Screen name="map" options={{ title: 'Map' }} />
      <Tabs.Screen name="profile" options={{ title: 'Profile' }} />
    </Tabs>
  );
}
