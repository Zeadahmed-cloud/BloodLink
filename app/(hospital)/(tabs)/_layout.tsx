import { Tabs } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon } from '@/components/Icon';
import { colors, fontFamily } from '@/constants/theme';

export default function HospitalTabs() {
  const insets = useSafeAreaInsets();
  return (
    <Tabs screenOptions={{
      headerShown: false,
      tabBarActiveTintColor: colors.primary,
      tabBarInactiveTintColor: colors.muted,
      tabBarLabelStyle: { fontFamily: fontFamily.semibold, fontSize: 9, marginTop: 1 },
      tabBarIconStyle: { marginTop: 2 },
      tabBarHideOnKeyboard: true,
      tabBarStyle: { height: 58 + insets.bottom, paddingTop: 4, paddingBottom: Math.max(insets.bottom, 5), borderTopColor: colors.border, backgroundColor: colors.surface, elevation: 12 },
    }}>
      <Tabs.Screen name="dashboard" options={{ title: 'Dashboard', tabBarIcon: ({ color, focused }) => <Icon name={focused ? 'grid' : 'grid-outline'} size={18} color={color ?? colors.muted} /> }} />
      <Tabs.Screen name="incoming" options={{ title: 'Requests', tabBarIcon: ({ color, focused }) => <Icon name={focused ? 'list' : 'list-outline'} size={19} color={color ?? colors.muted} /> }} />
      <Tabs.Screen name="inventory" options={{ title: 'Inventory', tabBarIcon: ({ color, focused }) => <Icon name={focused ? 'medkit' : 'medkit-outline'} size={19} color={color ?? colors.muted} /> }} />
      <Tabs.Screen name="map" options={{ title: 'Map', tabBarIcon: ({ color, focused }) => <Icon name={focused ? 'map' : 'map-outline'} size={18} color={color ?? colors.muted} /> }} />
      <Tabs.Screen name="profile" options={{ title: 'Profile', tabBarIcon: ({ color, focused }) => <Icon name={focused ? 'person-circle' : 'person-circle-outline'} size={19} color={color ?? colors.muted} /> }} />
    </Tabs>
  );
}
