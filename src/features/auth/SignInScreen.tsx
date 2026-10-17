import { useState } from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet, Text } from 'react-native';
import { useRouter } from 'expo-router';
import { useRole } from '@/context/RoleContext';
import type { AppRole } from '@/types/roles';
import { Button } from '@/components/Button';
import { Notice } from '@/components/Notice';
import { PageHeader } from '@/components/PageHeader';
import { Screen } from '@/components/Screen';
import { TextField } from '@/components/TextField';
import { colors, fontFamily, spacing, typography } from '@/constants/theme';

export function SignInScreen({ role }: { role: AppRole }) {
  const router = useRouter();
  const { enterPreview } = useRole();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const title = role === 'patient' ? 'Welcome back' : 'Hospital sign in';
  const subtitle = role === 'patient'
    ? 'Sign in to manage your blood requests.'
    : 'Sign in to review requests and manage your hospital.';

  function submit() {
    if (!email.trim() || !password) {
      setMessage('Enter your email and password to continue.');
      return;
    }
    setMessage('Sign in is unavailable until Supabase Auth is configured. No account was authenticated.');
  }

  return (
    <Screen>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.form}>
        <Text onPress={() => router.back()} accessibilityRole="button" style={styles.back}>‹  Back</Text>
        <PageHeader eyebrow={role === 'patient' ? 'Patient portal' : 'Hospital portal'} title={title} subtitle={subtitle} />
        <TextField label="Email address" placeholder="you@example.com" keyboardType="email-address" autoCapitalize="none" value={email} onChangeText={setEmail} />
        <TextField label="Password" placeholder="Enter your password" secureTextEntry value={password} onChangeText={setPassword} />
        {message ? <Notice tone={message.startsWith('Enter') ? 'error' : 'info'}>{message}</Notice> : null}
        <Button label="Sign in" onPress={submit} />
        {role === 'hospital' ? (
          <Button label="Hospital registration" variant="quiet" onPress={() => router.push('/hospital/registration')} />
        ) : null}
        <Button label="Explore this interface without signing in" variant="secondary" onPress={() => {
          enterPreview(role);
          router.push(role === 'patient' ? '/(patient)/(tabs)/home' : '/(hospital)/(tabs)/dashboard');
        }} />
        <Text style={styles.note}>Authentication is not connected in Phase 1. Preview access does not create a session.</Text>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  form: { flex: 1, gap: spacing.lg },
  back: { alignSelf: 'flex-start', paddingVertical: spacing.sm, color: colors.primary, fontFamily: fontFamily.semibold, fontSize: typography.body },
  note: { color: colors.muted, fontFamily: fontFamily.regular, fontSize: typography.caption, lineHeight: 18, textAlign: 'center' },
});
