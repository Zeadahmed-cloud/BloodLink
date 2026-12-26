import { Alert, Text } from 'react-native';
import { useRouter } from 'expo-router';
import { Button } from '@/components/Button';
import { Badge, Panel } from '@/components/BloodLinkUI';
import { ProfilePictureEditor } from '@/components/ProfilePicture';
import { ScreenTitleBar } from '@/components/AppChrome';
import { Screen } from '@/components/Screen';
import { useAuth } from '@/context/AuthContext';
import { colors, fontFamily } from '@/constants/theme';

export function AdminProfileScreen() {
  const router = useRouter();
  const { session, signOut } = useAuth();
  const email = session?.user.email ?? 'Administrator';
  return <Screen>
    <ScreenTitleBar title="Administrator profile" eyebrow="Account security" onBack={() => router.back()} role="admin" right={<Badge tone="red">Admin</Badge>} />
    <Panel>
      <ProfilePictureEditor name={email} />
      <Text style={{ color: colors.text, fontFamily: fontFamily.semibold, textAlign: 'center' }}>{email}</Text>
      <Text style={{ color: colors.muted, fontFamily: fontFamily.regular, fontSize: 12, textAlign: 'center', lineHeight: 18 }}>
        This photo is stored privately and can be changed only by the signed-in administrator.
      </Text>
    </Panel>
    <Button label="Sign out administrator" variant="quiet" onPress={() => {
      void signOut().then(() => router.replace('/auth/patient')).catch(reason => Alert.alert('Could not sign out', reason instanceof Error ? reason.message : 'Try again.'));
    }} />
  </Screen>;
}
