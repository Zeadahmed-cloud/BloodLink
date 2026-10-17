import { useRouter } from 'expo-router';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { PageHeader } from '@/components/PageHeader';
import { Screen } from '@/components/Screen';
import { useRole } from '@/context/RoleContext';

export default function PatientProfileScreen() {
  const router = useRouter();
  const { signOut } = useRole();
  return (
    <Screen>
      <PageHeader eyebrow="Patient" title="Profile" subtitle="Manage your personal details and app preferences." />
      <Card>
        <Button label="Edit profile" variant="secondary" onPress={() => router.push('/(patient)/edit-profile')} />
        <Button label="Notifications" variant="secondary" onPress={() => router.push('/(patient)/notifications')} />
        <Button label="Settings" variant="secondary" onPress={() => router.push('/(patient)/settings')} />
      </Card>
      <Button label="Sign out" variant="quiet" onPress={() => { signOut(); router.replace('/auth/patient'); }} />
    </Screen>
  );
}
