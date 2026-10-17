import { useRouter } from 'expo-router';
import { Button } from '@/components/Button';
import { Notice } from '@/components/Notice';
import { PageHeader } from '@/components/PageHeader';
import { Screen } from '@/components/Screen';

export function FeaturePlaceholder({ title, description }: { title: string; description: string }) {
  const router = useRouter();
  return (
    <Screen>
      <PageHeader eyebrow="Phase 2" title={title} subtitle={description} />
      <Notice>This route is ready for navigation. Its screen and data behavior are scheduled for Phase 2.</Notice>
      <Button label="Go back" variant="secondary" onPress={() => router.back()} />
    </Screen>
  );
}
