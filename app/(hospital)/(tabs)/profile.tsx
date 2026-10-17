import { useRouter } from 'expo-router';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { PageHeader } from '@/components/PageHeader';
import { Screen } from '@/components/Screen';
import { useRole } from '@/context/RoleContext';

export default function HospitalProfileScreen() {
  const router = useRouter();
  const { signOut } = useRole();
  return (
    <Screen>
      <PageHeader eyebrow="Hospital portal" title="Hospital profile" subtitle="Manage hospital details and account preferences." />
      <Card>
        <Button label="Edit hospital profile" variant="secondary" onPress={() => router.push('/(hospital)/edit-profile')} />
        <Button label="Notifications" variant="secondary" onPress={() => router.push('/(hospital)/notifications')} />
        <Button label="Settings" variant="secondary" onPress={() => router.push('/(hospital)/settings')} />
      </Card>
      <Button label="Sign out" variant="quiet" onPress={() => { signOut(); router.replace('/auth/hospital'); }} />
    </Screen>
  );
}
