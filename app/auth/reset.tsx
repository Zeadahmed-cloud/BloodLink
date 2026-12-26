import { useState } from 'react';
import { Alert, Text } from 'react-native';
import { useRouter } from 'expo-router';
import { Button } from '@/components/Button';
import { Field } from '@/components/BloodLinkUI';
import { Screen } from '@/components/Screen';
import { ScreenTitleBar } from '@/components/AppChrome';
import { authErrorMessage, useAuth } from '@/context/AuthContext';
import { fontFamily, colors } from '@/constants/theme';

export default function PasswordResetScreen() {
  const router = useRouter();
  const { recoveryMode, authLink, updatePassword } = useAuth();
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  async function save() {
    setError('');
    if (!recoveryMode) { setError('Open the password reset link from your email first.'); return; }
    if (password.length < 8) { setError('Use a password with at least 8 characters.'); return; }
    if (password !== confirmPassword) { setError('The passwords do not match.'); return; }
    setLoading(true);
    try { await updatePassword(password); Alert.alert('Password updated', 'You can now sign in with your new password.'); router.replace('/role-select'); }
    catch (reason) { setError(authErrorMessage(reason, 'Unable to update the password.')); }
    finally { setLoading(false); }
  }
  const visibleError = error || (authLink.kind === 'recovery' && authLink.status === 'error' ? authLink.message || '' : '');
  return <Screen><ScreenTitleBar title="Reset password" onBack={() => router.replace('/role-select')} /><Text accessibilityRole={authLink.status === 'error' ? 'alert' : undefined} style={{ color: authLink.status === 'error' ? colors.emergency : colors.muted, fontFamily: fontFamily.regular, fontSize: 13, lineHeight: 20 }}>{authLink.kind === 'recovery' && authLink.message ? authLink.message : 'Use the secure link sent to your email to set a new password.'}</Text><Field label="New password" value={password} onChangeText={setPassword} secureTextEntry placeholder="At least 8 characters" /><Field label="Confirm new password" value={confirmPassword} onChangeText={setConfirmPassword} secureTextEntry placeholder="Re-enter password" />{visibleError ? <Text accessibilityRole="alert" style={{ color: colors.emergency, fontFamily: fontFamily.medium, fontSize: 12 }}>{visibleError}</Text> : null}<Button label="Save new password" onPress={() => void save()} loading={loading} /></Screen>;
}
