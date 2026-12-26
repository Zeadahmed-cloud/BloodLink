import { Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Button } from '@/components/Button';
import { Screen } from '@/components/Screen';
import { ScreenTitleBar } from '@/components/AppChrome';
import { useAuth } from '@/context/AuthContext';
import { fontFamily, colors } from '@/constants/theme';

export default function EmailConfirmationScreen() {
  const router = useRouter();
  const { authLink, clearAuthLink } = useAuth();
  const title = authLink.status === 'processing' ? 'Verifying email' : authLink.status === 'success' && authLink.kind === 'confirmation' ? 'Email confirmed' : authLink.status === 'error' ? 'Confirmation failed' : 'Confirm your email';
  const message = authLink.kind === 'confirmation' && authLink.message
    ? authLink.message
    : 'Open the confirmation link from your email on this device to verify your account.';
  return <Screen><ScreenTitleBar title={title} /><Text accessibilityRole={authLink.status === 'error' ? 'alert' : undefined} style={{ color: authLink.status === 'error' ? colors.emergency : colors.muted, fontFamily: fontFamily.regular, fontSize: 13, lineHeight: 20 }}>{message}</Text><View><Button label="Continue to sign in" onPress={() => { clearAuthLink(); router.replace('/role-select'); }} /></View></Screen>;
}
