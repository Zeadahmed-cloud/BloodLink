import { useEffect, useRef, useState } from 'react';
import { Keyboard, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { ScrollViewInstance, TextInputFocusEvent } from 'react-native';
import { useRouter } from 'expo-router';
import { BrandHeader, ScreenTitleBar } from '@/components/AppChrome';
import { Badge, Field, Panel } from '@/components/BloodLinkUI';
import { Button } from '@/components/Button';
import { Icon } from '@/components/Icon';
import { Screen } from '@/components/Screen';
import { authErrorMessage, useAuth } from '@/context/AuthContext';
import type { AppRole } from '@/types/roles';
import { colors, fontFamily } from '@/constants/theme';

export function SignInScreen({ role }: { role: AppRole }) {
  const router = useRouter();
  const { configured, signIn, signInWithGoogle, registerPatient, resetPassword } = useAuth();
  const [activeRole, setActiveRole] = useState(role);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [message, setMessage] = useState('');
  const [authAction, setAuthAction] = useState<'email' | 'google' | 'reset' | null>(null);
  const authActionLock = useRef(false);
  const loginScrollRef = useRef<ScrollViewInstance | null>(null);
  const focusedFieldTarget = useRef<number | null>(null);
  const keyboardVisible = useRef(false);
  const [creatingAccount, setCreatingAccount] = useState(false);
  useEffect(() => {
    const showSubscription = Keyboard.addListener('keyboardDidShow', () => {
      keyboardVisible.current = true;
      const target = focusedFieldTarget.current;
      if (target !== null) loginScrollRef.current?.scrollResponderScrollNativeHandleToKeyboard(target, 96, true);
    });
    const hideSubscription = Keyboard.addListener('keyboardDidHide', () => { keyboardVisible.current = false; });
    return () => { showSubscription.remove(); hideSubscription.remove(); };
  }, []);
  function scrollFocusedFieldIntoView(event: TextInputFocusEvent) {
    if (Platform.OS !== 'android') return;
    const target = event.nativeEvent.target;
    focusedFieldTarget.current = target;
    if (keyboardVisible.current) requestAnimationFrame(() => loginScrollRef.current?.scrollResponderScrollNativeHandleToKeyboard(target, 96, true));
  }
  async function runAuthAction(action: 'email' | 'google' | 'reset', callback: () => Promise<void>) {
    if (authActionLock.current) return;
    authActionLock.current = true;
    setAuthAction(action);
    try { await callback(); }
    finally { authActionLock.current = false; setAuthAction(null); }
  }
  async function submit() {
    await runAuthAction('email', async () => {
    setMessage('');
    if (!email.trim() || !password) { setMessage('Enter your email address and password to continue.'); return; }
    if (!configured) { setMessage('Supabase is not configured. Add the public project URL and publishable key to .env.'); return; }
    try {
      if (creatingAccount && activeRole === 'patient') {
        if (!displayName.trim()) throw new Error('Enter your name to create an account.');
        if (password.length < 8) throw new Error('Use a password with at least 8 characters.');
        if (password !== confirmPassword) throw new Error('The passwords do not match.');
        const result = await registerPatient(displayName, email, password);
        if (result.confirmationRequired) {
          setCreatingAccount(false);
          setMessage('Account created. Confirm your email, then return here to sign in.');
          return;
        }
        router.replace('/(patient)/(tabs)/home');
      } else {
        const accountRole = await signIn(email, password, activeRole);
        router.replace(accountRole === 'admin' ? '/admin' : accountRole === 'pending' ? '/hospital/verification-pending' : accountRole === 'patient' ? '/(patient)/(tabs)/home' : '/(hospital)/(tabs)/dashboard');
      }
    } catch (reason) {
      setMessage(authErrorMessage(reason));
    }
    });
  }
  async function sendReset() {
    await runAuthAction('reset', async () => {
    setMessage('');
    if (!email.trim()) { setMessage('Enter your email address first.'); return; }
    try { await resetPassword(email); setMessage('If an account exists for this address, a password reset email has been sent.'); }
    catch (reason) { setMessage(authErrorMessage(reason, 'Password reset failed.')); }
    });
  }
  async function continueWithGoogle() {
    await runAuthAction('google', async () => {
    setMessage('');
    try {
      await signInWithGoogle();
      router.replace('/(patient)/(tabs)/home');
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : 'Google sign-in failed. Please try again.');
    }
    });
  }
  return <Screen scroll={false}><ScrollView ref={loginScrollRef} style={styles.loginScroll} contentContainerStyle={styles.loginScrollContent} keyboardShouldPersistTaps="handled" keyboardDismissMode="none" showsVerticalScrollIndicator={false}><BrandHeader role={activeRole} showNotifications={false} showProfile={false} /><View style={styles.form}>
    <ScreenTitleBar title={creatingAccount && activeRole === 'patient' ? 'Create account' : 'Sign in'} onBack={() => creatingAccount ? setCreatingAccount(false) : router.back()} right={<Icon name="help-circle-outline" color={colors.muted} />} />
    <View style={styles.hero}><View style={styles.heroIcon}><Icon name={activeRole === 'hospital' ? 'business' : 'water'} size={24} /></View><Text style={styles.heroTitle}>Welcome back to BloodLink</Text><Text style={styles.heroSub}>Connect. Donate. <Text style={{ color: colors.primary, fontFamily: fontFamily.bold }}>Save lives.</Text></Text></View>
    <View style={styles.roleSwitch}>{(['patient', 'hospital'] as const).map(item => <Pressable key={item} disabled={authAction !== null} accessibilityRole="button" accessibilityState={{ selected: item === activeRole, disabled: authAction !== null }} onPress={() => { if (item === activeRole) return; setActiveRole(item); setCreatingAccount(false); setMessage(''); }} style={[styles.roleOption, item === activeRole && styles.roleSelected]}><Icon name={item === 'patient' ? 'water' : 'business'} size={16} color={item === activeRole ? colors.primary : colors.muted} /><Text style={[styles.roleText, item === activeRole && styles.roleTextSelected]}>{item === 'patient' ? 'User / Patient' : 'Hospital Staff'}</Text></Pressable>)}</View>
    <Panel style={styles.formCard}>{creatingAccount && activeRole === 'patient' ? <Field label="Full name" value={displayName} onChangeText={setDisplayName} placeholder="Your name" autoCapitalize="words" onFocus={scrollFocusedFieldIntoView} /> : null}<View style={styles.rowBetween}><Text style={styles.fieldLabel}>Email address</Text><Badge tone="teal">Secure sign-in</Badge></View><Field label="" value={email} onChangeText={setEmail} placeholder="you@example.org" keyboardType="email-address" autoCapitalize="none" autoCorrect={false} onFocus={scrollFocusedFieldIntoView} /><Field label="Password" value={password} onChangeText={setPassword} placeholder="Enter password" secureTextEntry onFocus={scrollFocusedFieldIntoView} />
      {creatingAccount && activeRole === 'patient' ? <Field label="Confirm password" value={confirmPassword} onChangeText={setConfirmPassword} placeholder="Re-enter password" secureTextEntry onFocus={scrollFocusedFieldIntoView} /> : null}
      {!(creatingAccount && activeRole === 'patient') ? <View style={styles.rowBetween}><Text style={styles.smallText}>Secure session is saved on this device</Text><Pressable disabled={authAction !== null} onPress={() => void sendReset()}><Text style={styles.link}>Forgot password?</Text></Pressable></View> : null}
      {message ? <View style={styles.notice}><Icon name="information-circle" color={colors.blue} /><Text style={styles.smallText}>{message}</Text></View> : null}
      <Button label={creatingAccount && activeRole === 'patient' ? 'Create patient account' : 'Sign in to BloodLink'} disabled={authAction !== null} onPress={() => void submit()} loading={authAction === 'email'} icon={<Icon name={creatingAccount && activeRole === 'patient' ? 'person-add' : 'arrow-forward'} color="#FFFFFF" />} />
      {!(creatingAccount && activeRole === 'patient') && activeRole === 'patient' ? <><View style={styles.orLine}><View style={styles.line} /><Text style={styles.tiny}>or continue with</Text><View style={styles.line} /></View>
      <Button label="Continue with Google" variant="secondary" disabled={authAction !== null} onPress={() => void continueWithGoogle()} loading={authAction === 'google'} icon={<Icon name="logo-google" color={colors.blue} />} /></> : null}
    </Panel>
    {activeRole === 'hospital' ? <Button label="Create hospital account" variant="quiet" disabled={authAction !== null} onPress={() => router.push('/hospital/registration')} /> : <Text style={styles.registerText}>{creatingAccount ? 'Already have an account? ' : 'Don’t have an account? '}<Text onPress={() => { if (authActionLock.current) return; setMessage(''); setCreatingAccount(!creatingAccount); }} style={styles.link}>{creatingAccount ? 'Sign in' : 'Create account'}</Text></Text>}
    <View style={styles.securityNote}><Icon name="shield-checkmark" color={colors.primary} /><Text style={styles.tiny}>{configured ? 'Role access is loaded from your authenticated profile' : 'Supabase setup is required before accounts can sign in'}</Text></View>
  </View></ScrollView></Screen>;
}

const styles = StyleSheet.create({
  loginScroll: { flex: 1 }, loginScrollContent: { flexGrow: 1, gap: 12, paddingBottom: 24 }, form: { gap: 13, paddingBottom: 14 }, hero: { alignItems: 'center', gap: 7, paddingTop: 4, paddingBottom: 8 }, heroIcon: { width: 58, height: 58, borderRadius: 18, backgroundColor: colors.softBlue, alignItems: 'center', justifyContent: 'center' }, heroTitle: { color: colors.text, fontFamily: fontFamily.bold, fontSize: 20, textAlign: 'center' }, heroSub: { color: colors.muted, fontFamily: fontFamily.regular, fontSize: 13 },
  roleSwitch: { flexDirection: 'row', borderRadius: 14, backgroundColor: colors.paleLavender, padding: 5, gap: 4 }, roleOption: { flex: 1, minHeight: 40, borderRadius: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 }, roleSelected: { backgroundColor: colors.surface }, roleText: { color: colors.muted, fontFamily: fontFamily.semibold, fontSize: 12 }, roleTextSelected: { color: colors.primary }, formCard: { gap: 13 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }, fieldLabel: { color: colors.text, fontFamily: fontFamily.semibold, fontSize: 12 }, remember: { flexDirection: 'row', alignItems: 'center', gap: 6 }, smallText: { color: colors.muted, fontFamily: fontFamily.regular, fontSize: 11, lineHeight: 16 }, link: { color: colors.primary, fontFamily: fontFamily.bold, fontSize: 12 },
  orLine: { flexDirection: 'row', alignItems: 'center', gap: 10 }, line: { flex: 1, height: 1, backgroundColor: colors.border }, tiny: { color: colors.muted, fontFamily: fontFamily.semibold, fontSize: 9, textAlign: 'center' }, registerText: { color: colors.muted, fontFamily: fontFamily.regular, fontSize: 13, textAlign: 'center' }, securityNote: { minHeight: 42, borderRadius: 12, backgroundColor: colors.softBlue, alignItems: 'center', justifyContent: 'center', gap: 7, padding: 8 }, notice: { flexDirection: 'row', gap: 7, alignItems: 'flex-start', backgroundColor: colors.softBlue, borderRadius: 10, padding: 10 },
});
