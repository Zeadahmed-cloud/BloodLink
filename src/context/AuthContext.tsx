import { createContext, PropsWithChildren, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { EmailOtpType, Session } from '@supabase/supabase-js';
import { Linking } from 'react-native';
import * as AuthSession from 'expo-auth-session';
import * as WebBrowser from 'expo-web-browser';
import { isSupabaseConfigured, supabase } from '@/services/supabase';
import { deactivatePushTokenForSignOut, resumePushTokenRegistration, startPushTokenRegistration } from '@/services/pushNotifications';

WebBrowser.maybeCompleteAuthSession();

export type AccountRole = 'pending' | 'patient' | 'hospital_staff' | 'admin';
export type AuthLinkState = { status: 'idle' | 'processing' | 'success' | 'error'; kind: 'confirmation' | 'recovery' | 'other'; message: string | null };
type AuthState = {
  configured: boolean;
  loading: boolean;
  session: Session | null;
  role: AccountRole | null;
  error: string | null;
  recoveryMode: boolean;
  authLink: AuthLinkState;
  clearAuthLink: () => void;
  signInWithGoogle: () => Promise<AccountRole>;
  signIn: (email: string, password: string, expectedRole: 'patient' | 'hospital') => Promise<AccountRole>;
  registerPatient: (displayName: string, email: string, password: string) => Promise<{ confirmationRequired: boolean }>;
  registerHospital: (details: { name: string; licenseNumber: string; address: string; email: string; phone: string; password?: string }) => Promise<{ confirmationRequired: boolean }>;
  resetPassword: (email: string) => Promise<void>;
  updatePassword: (password: string) => Promise<void>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<AccountRole | null>;
};
const AuthContext = createContext<AuthState | null>(null);

export function authErrorMessage(reason: unknown, fallback = 'Authentication failed. Please try again.') {
  const message = reason instanceof Error ? reason.message : typeof reason === 'string' ? reason : '';
  const normalized = message.toLowerCase();
  if (/invalid login credentials|invalid email or password/.test(normalized)) return 'Email or password is incorrect.';
  if (/already registered|user already exists|duplicate/.test(normalized)) return 'An account may already use this email. Try signing in or request a password reset.';
  if (/access_denied|user_cancelled|user canceled|user cancelled|cancel|dismiss/.test(normalized)) return 'Google sign-in was cancelled.';
  if (/invalid_grant|code verifier|authorization code|pkce|state mismatch/.test(normalized)) return 'This Google sign-in session expired or could not be verified. Start sign-in again.';
  if (/expired|invalid.*(token|otp|link)|token.*(expired|invalid)|otp.*(expired|invalid)/.test(normalized)) return 'This authentication link is invalid or has expired. Request a new email and try again.';
  if (/network|fetch failed|failed to fetch|timeout|offline/.test(normalized)) return 'A network error interrupted authentication. Check your connection and try again.';
  if (/password.*(weak|short)|weak password/.test(normalized)) return 'Choose a stronger password with at least 8 characters.';
  return message || fallback;
}

async function readRole(userId: string): Promise<AccountRole> {
  if (!supabase) throw new Error('Supabase is not configured.');
  const { data, error } = await supabase.from('user_profiles').select('role').eq('id', userId).single();
  if (error) throw new Error(`Could not load account permissions: ${error.message}`);
  if (!['pending', 'patient', 'hospital_staff', 'admin'].includes(data.role)) throw new Error('The account has an unsupported role.');
  return data.role as AccountRole;
}

async function activateGooglePatient(session?: Session | null) {
  if (!supabase) throw new Error('Supabase is not configured.');
  const activeSession = session ?? (await supabase.auth.getSession()).data.session;
  if (!activeSession) throw new Error('Google sign-in did not establish a session. Please try again.');
  let nextRole = await readRole(activeSession.user.id);
  if (nextRole === 'pending') {
    const metadata = activeSession.user.user_metadata ?? {};
    const displayName = [metadata.full_name, metadata.name, metadata.display_name].find(value => typeof value === 'string' && value.trim()) as string | undefined;
    const fallbackName = activeSession.user.email?.split('@')[0] ?? '';
    const { error: activationError } = await supabase.rpc('activate_patient_account', { p_display_name: displayName?.trim() ?? fallbackName });
    if (activationError) {
      const detail = activationError.message.toLowerCase();
      if (/hospital verification request|hospital registration/.test(detail)) {
        await signOutRejectedGoogleSession(activeSession.user.id);
        throw new Error('This Google account has a Hospital registration. Continue through the Hospital portal; its verification status is unchanged.');
      }
      throw new Error(`Could not initialize the Patient profile: ${activationError.message}`);
    }
    nextRole = await readRole(activeSession.user.id);
  }
  if (nextRole !== 'patient') {
    await signOutRejectedGoogleSession(activeSession.user.id);
    throw new Error('This Google account is not a Patient account. Use the appropriate Hospital portal or administrator access.');
  }
  return activeSession;
}

async function signOutRejectedGoogleSession(userId: string) {
  if (!supabase) return;
  await deactivatePushTokenForSignOut(userId);
  const { error } = await supabase.auth.signOut();
  if (error) {
    resumePushTokenRegistration(userId);
    throw error;
  }
}

type HospitalRegistration = { name: string; license_number: string; address: string; email: string; phone: string };
function hospitalRegistrationFromMetadata(metadata: Record<string, unknown> | undefined): HospitalRegistration | null {
  const value = metadata?.bloodlink_registration;
  if (!value || typeof value !== 'object') return null;
  const registration = value as Record<string, unknown>;
  if (!['name', 'license_number', 'address', 'email', 'phone'].every(key => typeof registration[key] === 'string')) return null;
  return registration as HospitalRegistration;
}

function hospitalApplicationError(error: { code?: string; message: string }) {
  if (error.code === '23505' || /duplicate key|unique constraint/i.test(error.message)) {
    return new Error('A facility application with this license number is already registered. Contact the BloodLink administrator for help.');
  }
  return new Error(error.message);
}

async function ensureHospitalApplication(userId: string, metadata: Record<string, unknown> | undefined) {
  if (!supabase) throw new Error('Supabase is not configured.');
  const { data: existing, error: lookupError } = await supabase.from('hospital_verification_requests')
    .select('id').eq('submitted_by', userId).limit(1).maybeSingle();
  if (lookupError) throw new Error(`Could not check hospital application status: ${lookupError.message}`);
  if (existing) return true;
  const registration = hospitalRegistrationFromMetadata(metadata);
  if (!registration) return false;
  const { error } = await supabase.rpc('submit_hospital_verification', {
    p_name: registration.name, p_license_number: registration.license_number, p_address: registration.address,
    p_email: registration.email, p_phone: registration.phone,
  });
  if (error) throw new Error(`Could not submit hospital registration: ${hospitalApplicationError(error).message}`);
  return true;
}

async function submitHospitalRegistration(userId: string, registration: HospitalRegistration) {
  if (!supabase) throw new Error('Supabase is not configured.');
  const { data: existing, error: lookupError } = await supabase.from('hospital_verification_requests')
    .select('id').eq('submitted_by', userId).limit(1).maybeSingle();
  if (lookupError) throw new Error(`Could not check hospital application status: ${lookupError.message}`);
  if (existing) throw new Error('A hospital application already exists for this account. Return to Verification status or contact the administrator.');
  const { error } = await supabase.rpc('submit_hospital_verification', {
    p_name: registration.name, p_license_number: registration.license_number, p_address: registration.address,
    p_email: registration.email, p_phone: registration.phone,
  });
  if (error) throw hospitalApplicationError(error);
  const { data: created, error: confirmationError } = await supabase.from('hospital_verification_requests')
    .select('id,status').eq('submitted_by', userId).order('created_at', { ascending: false }).limit(1).maybeSingle();
  if (confirmationError) throw new Error(`Registration was submitted, but its status could not be refreshed: ${confirmationError.message}`);
  if (!created || created.status !== 'pending') throw new Error('Registration was submitted, but no pending verification request could be confirmed. Refresh the status screen or contact the administrator.');
}

export function AuthProvider({ children }: PropsWithChildren) {
  const [session, setSession] = useState<Session | null>(null);
  const [role, setRole] = useState<AccountRole | null>(null);
  const [loading, setLoading] = useState(isSupabaseConfigured);
  const [error, setError] = useState<string | null>(null);
  const [recoveryMode, setRecoveryMode] = useState(false);
  const [authLink, setAuthLink] = useState<AuthLinkState>({ status: 'idle', kind: 'other', message: null });
  const authVersion = useRef(0);
  const signOutTask = useRef<Promise<void> | null>(null);
  const oauthInProgress = useRef(false);
  // Keep callback codes only in memory so Linking and the auth browser cannot
  // consume the same single-use PKCE code twice. Never log or persist these.
  const processedOAuthCodes = useRef(new Set<string>());
  const clearAuthLink = useCallback(() => setAuthLink({ status: 'idle', kind: 'other', message: null }), []);

  const refreshProfile = useCallback(async () => {
    const current = supabase?.auth.getSession ? (await supabase.auth.getSession()).data.session : null;
    const version = ++authVersion.current;
    setSession(current);
    if (!current) { setRole(null); return null; }
    const nextRole = await readRole(current.user.id);
    if (version === authVersion.current) setRole(nextRole);
    return nextRole;
  }, []);

  useEffect(() => {
    const client = supabase;
    if (!client) { setLoading(false); return; }
    let alive = true;
    void client.auth.getSession().then(async ({ data, error: sessionError }) => {
      if (!alive) return;
      if (sessionError) throw sessionError;
      const version = ++authVersion.current;
      setSession(data.session);
      if (data.session) {
        const nextRole = await readRole(data.session.user.id);
        if (alive && version === authVersion.current) setRole(nextRole);
      }
    }).catch(reason => { if (alive) setError(reason instanceof Error ? reason.message : 'Unable to restore the session.'); })
      .finally(() => { if (alive) setLoading(false); });
    const { data: listener } = client.auth.onAuthStateChange((event, nextSession) => {
      const version = ++authVersion.current;
      if (event === 'PASSWORD_RECOVERY') {
        setRecoveryMode(true);
        setAuthLink({ status: 'success', kind: 'recovery', message: 'Password reset link verified. Choose a new password below.' });
      }
      setSession(nextSession);
      if (!nextSession) { setRole(null); setLoading(false); return; }
      // Defer database access until after the auth callback returns to avoid lock contention.
      setRole(null);
      setLoading(true);
      setTimeout(() => {
        void readRole(nextSession.user.id).then(nextRole => {
          if (alive && version === authVersion.current) setRole(nextRole);
        }).catch(reason => {
          if (alive && version === authVersion.current) { setRole(null); setError(reason.message); }
        }).finally(() => { if (alive && version === authVersion.current) setLoading(false); });
      }, 0);
    });
    const handledUrls = new Set<string>();
    const handleAuthUrl = async (url: string | null | undefined) => {
      if (!url || handledUrls.has(url)) return;
      try {
        const parsed = new URL(url);
        if (parsed.protocol !== 'bloodlink:' || parsed.hostname !== 'auth') return;
        handledUrls.add(url);
        const query = new URLSearchParams(parsed.search);
        const fragment = new URLSearchParams(parsed.hash.replace(/^#/, ''));
        const params = new URLSearchParams([...query.entries(), ...fragment.entries()]);
        const callbackType = params.get('type');
        const kind: AuthLinkState['kind'] = callbackType === 'recovery' || parsed.pathname.endsWith('/reset') ? 'recovery' : parsed.pathname.endsWith('/confirm') || callbackType === 'signup' || callbackType === 'email' ? 'confirmation' : 'other';
        if (params.get('error')) throw new Error(params.get('error_description') || params.get('error') || 'Authentication callback failed.');
        const code = params.get('code');
        const tokenHash = params.get('token_hash');
        const isGoogleCallback = parsed.pathname.endsWith('/callback');
        if (isGoogleCallback && code && processedOAuthCodes.current.has(code)) return;
        if (isGoogleCallback && code) {
          processedOAuthCodes.current.add(code);
          if (processedOAuthCodes.current.size > 5) {
            const oldestCode = processedOAuthCodes.current.values().next().value;
            if (oldestCode) processedOAuthCodes.current.delete(oldestCode);
          }
        }
        setAuthLink({ status: 'processing', kind, message: 'Verifying your secure authentication link…' });
        let callbackSession: Session | null = null;
        if (code) {
          const { data, error: exchangeError } = await client.auth.exchangeCodeForSession(code);
          if (exchangeError) throw exchangeError;
          callbackSession = data.session;
        } else if (tokenHash && callbackType) {
          const { data, error: otpError } = await client.auth.verifyOtp({ token_hash: tokenHash, type: callbackType as EmailOtpType });
          if (otpError) throw otpError;
          callbackSession = data.session;
        } else if (params.get('access_token') && params.get('refresh_token')) {
          const { data, error: callbackError } = await client.auth.setSession({ access_token: params.get('access_token')!, refresh_token: params.get('refresh_token')! });
          if (callbackError) throw callbackError;
          callbackSession = data.session;
        } else {
          throw new Error('This link did not contain a supported verification code. Request a fresh link and open it on this device.');
        }
        if (callbackSession && kind === 'confirmation' && hospitalRegistrationFromMetadata(callbackSession.user.user_metadata)) {
          await ensureHospitalApplication(callbackSession.user.id, callbackSession.user.user_metadata);
          ++authVersion.current;
          setSession(callbackSession);
          setRole(await readRole(callbackSession.user.id));
          setLoading(false);
        }
        if (isGoogleCallback) {
          const activeSession = await activateGooglePatient(callbackSession);
          ++authVersion.current;
          setSession(activeSession);
          setRole('patient');
          setLoading(false);
        }
        if (kind === 'recovery') setRecoveryMode(true);
        setAuthLink({ status: 'success', kind, message: isGoogleCallback ? 'Google sign-in complete.' : kind === 'recovery' ? 'Password reset link verified. Choose a new password below.' : 'Email verification completed. You can now sign in.' });
        setError(null);
      } catch (reason) {
        if (alive) {
          const message = authErrorMessage(reason, 'Could not complete the authentication link.');
          setRecoveryMode(false);
          setAuthLink(previous => ({ status: 'error', kind: previous.status === 'processing' ? previous.kind : 'other', message }));
          setError(message);
        }
      }
    };
    void Linking.getInitialURL().then(handleAuthUrl).catch(reason => {
      if (alive) setAuthLink({ status: 'error', kind: 'other', message: authErrorMessage(reason, 'Could not read the authentication link.') });
    });
    const linkingListener = Linking.addEventListener('url', event => {
      if (oauthInProgress.current && event.url.includes('/auth/callback')) return;
      void handleAuthUrl(event.url);
    });
    return () => { alive = false; listener.subscription.unsubscribe(); linkingListener.remove(); };
  }, []);

  // Push registration is tied to the authenticated identity. The service also
  // checks the current Supabase session before every token RPC, so a delayed
  // permission prompt cannot register a token for a previous account.
  useEffect(() => {
    const userId = session?.user.id;
    if (!userId) return;
    return startPushTokenRegistration(userId);
  }, [session?.user.id]);

  const signIn = useCallback(async (email: string, password: string, expectedRole: 'patient' | 'hospital') => {
    if (!supabase) throw new Error('Supabase is not configured.');
    setError(null);
    const { data, error: authError } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
    if (authError) throw new Error(authErrorMessage(authError));
    if (!data.user) throw new Error('Sign-in did not return a user.');
    let nextRole = await readRole(data.user.id);
    if (nextRole === 'admin') {
      setSession(data.session); setRole(nextRole);
      return nextRole;
    }
    if (expectedRole === 'patient' && nextRole === 'pending') {
      const { error: activationError } = await supabase.rpc('activate_patient_account', { p_display_name: '' });
      if (activationError) throw new Error(activationError.message);
      nextRole = await readRole(data.user.id);
    }
    if (expectedRole === 'patient' && nextRole !== 'patient') throw new Error('This account is not a patient account.');
    if (expectedRole === 'hospital' && nextRole === 'pending') {
      await ensureHospitalApplication(data.user.id, data.user.user_metadata);
      setSession(data.session); setRole(nextRole);
      return nextRole;
    }
    if (expectedRole === 'hospital' && nextRole !== 'hospital_staff') throw new Error('This account is not an approved hospital staff account.');
    setSession(data.session);
    setRole(nextRole);
    return nextRole;
  }, []);

  const signInWithGoogle = useCallback(async () => {
    if (!supabase) throw new Error('Supabase is not configured.');
    setError(null);
    setAuthLink({ status: 'processing', kind: 'other', message: 'Opening secure Google sign-in…' });
    const redirectTo = AuthSession.makeRedirectUri({ scheme: 'bloodlink', path: 'auth/callback' });
    try {
      const { data, error: oauthError } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo, skipBrowserRedirect: true },
      });
      if (oauthError) throw oauthError;
      if (!data.url) throw new Error('Supabase did not return a Google sign-in URL.');

      oauthInProgress.current = true;
      const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
      if (result.type !== 'success') throw new Error(result.type === 'cancel' || result.type === 'dismiss' ? 'Google sign-in was cancelled.' : `Google sign-in ended with status: ${result.type}.`);

      const callback = new URL(result.url);
      if (callback.protocol !== 'bloodlink:' || callback.hostname !== 'auth' || !callback.pathname.endsWith('/callback')) {
        throw new Error('Google returned to an unexpected app link. Check the Supabase redirect URL configuration.');
      }
      const query = new URLSearchParams(callback.search);
      const fragment = new URLSearchParams(callback.hash.replace(/^#/, ''));
      const params = new URLSearchParams([...query.entries(), ...fragment.entries()]);
      if (params.get('error')) throw new Error(params.get('error_description') || params.get('error')!);
      const code = params.get('code');
      if (!code) throw new Error('Google sign-in returned no authorization code. The link may have expired; try again.');
      processedOAuthCodes.current.add(code);
      if (processedOAuthCodes.current.size > 5) {
        const oldestCode = processedOAuthCodes.current.values().next().value;
        if (oldestCode) processedOAuthCodes.current.delete(oldestCode);
      }
      const { data: exchangeData, error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
      if (exchangeError) throw exchangeError;
      const activeSession = await activateGooglePatient(exchangeData.session);
      ++authVersion.current;
      setSession(activeSession);
      setRole('patient');
      setLoading(false);
      setAuthLink({ status: 'success', kind: 'other', message: 'Google sign-in complete.' });
      return 'patient' as const;
    } catch (reason) {
      const message = authErrorMessage(reason, 'Google sign-in failed. Please try again.');
      setError(message);
      setAuthLink({ status: 'error', kind: 'other', message });
      throw new Error(message);
    } finally {
      oauthInProgress.current = false;
    }
  }, []);

  const registerPatient = useCallback(async (displayName: string, email: string, password: string) => {
    if (!supabase) throw new Error('Supabase is not configured.');
    setError(null);
    const { data, error: authError } = await supabase.auth.signUp({
      email: email.trim().toLowerCase(), password,
      options: { data: { display_name: displayName.trim() }, emailRedirectTo: 'bloodlink://auth/confirm' },
    });
    if (authError) throw new Error(authError.message);
    if (!data.user) throw new Error('Registration did not return a user.');
    if (!data.session) return { confirmationRequired: true };
    const { error: activationError } = await supabase.rpc('activate_patient_account', { p_display_name: displayName.trim() });
    if (activationError) throw new Error(activationError.message);
    await refreshProfile();
    return { confirmationRequired: false };
  }, [refreshProfile]);

  const registerHospital = useCallback(async (details: { name: string; licenseNumber: string; address: string; email: string; phone: string; password?: string }) => {
    if (!supabase) throw new Error('Supabase is not configured.');
    setError(null);
    const registration = {
      name: details.name.trim(), license_number: details.licenseNumber.trim(), address: details.address.trim(),
      email: details.email.trim().toLowerCase(), phone: details.phone.trim(),
    };
    const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
    if (sessionError) throw new Error(`Could not check the current sign-in: ${sessionError.message}`);
    if (sessionData.session) {
      const { data: userData, error: userError } = await supabase.auth.getUser();
      if (userError) throw new Error(`Could not verify the signed-in account: ${userError.message}`);
      const user = userData.user;
      if (!user || user.id !== sessionData.session.user.id) throw new Error('The signed-in account could not be verified. Sign in again and retry.');
      if (await readRole(user.id) !== 'pending') throw new Error('Only an account awaiting verification can submit a hospital application.');
      if (!user.email || user.email.toLowerCase() !== registration.email) throw new Error('Use the email address of the currently signed-in account.');
      await submitHospitalRegistration(user.id, registration);
      setSession(sessionData.session); setRole('pending');
      return { confirmationRequired: false };
    }

    if (!details.password || details.password.length < 8) throw new Error('Use an administrator password with at least 8 characters.');
    const { data, error: authError } = await supabase.auth.signUp({
      email: registration.email, password: details.password,
      options: { data: { display_name: `${registration.name} administrator`, bloodlink_registration: registration }, emailRedirectTo: 'bloodlink://auth/confirm' },
    });
    if (authError) throw new Error(authErrorMessage(authError));
    if (!data.user) throw new Error('Registration did not return a user.');
    if (!data.session) return { confirmationRequired: true };
    await submitHospitalRegistration(data.user.id, registration);
    setSession(data.session); setRole('pending');
    return { confirmationRequired: false };
  }, []);

  const resetPassword = useCallback(async (email: string) => {
    if (!supabase) throw new Error('Supabase is not configured.');
    if (!email.trim()) throw new Error('Enter your email address first.');
    clearAuthLink();
    const { error: resetError } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), { redirectTo: 'bloodlink://auth/reset' });
    if (resetError) throw new Error(resetError.message);
  }, [clearAuthLink]);

  const updatePassword = useCallback(async (password: string) => {
    if (!supabase) throw new Error('Supabase is not configured.');
    const { error: updateError } = await supabase.auth.updateUser({ password });
    if (updateError) throw new Error(updateError.message);
    setRecoveryMode(false);
    setAuthLink({ status: 'success', kind: 'recovery', message: 'Password updated. Sign in with your new password.' });
  }, []);

  const signOut = useCallback(() => {
    if (!supabase) return Promise.reject(new Error('Supabase is not configured.'));
    if (signOutTask.current) return signOutTask.current;
    const task = (async () => {
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      if (sessionError) throw new Error(`Could not verify the current session before sign-out: ${sessionError.message}`);
      if (sessionData.session) await deactivatePushTokenForSignOut(sessionData.session.user.id);
      const { error: signOutError } = await supabase.auth.signOut();
      if (signOutError) {
        if (sessionData.session) resumePushTokenRegistration(sessionData.session.user.id);
        throw new Error(signOutError.message);
      }
      setSession(null); setRole(null); setRecoveryMode(false); clearAuthLink();
    })();
    signOutTask.current = task;
    void task.finally(() => {
      if (signOutTask.current === task) signOutTask.current = null;
    }).catch(() => undefined);
    return task;
  }, [clearAuthLink]);

  const value = useMemo<AuthState>(() => ({ configured: isSupabaseConfigured, loading, session, role, error, recoveryMode, authLink, clearAuthLink, signIn, signInWithGoogle, registerPatient, registerHospital, resetPassword, updatePassword, signOut, refreshProfile }),
    [loading, session, role, error, recoveryMode, authLink, clearAuthLink, signIn, signInWithGoogle, registerPatient, registerHospital, resetPassword, updatePassword, signOut, refreshProfile]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside AuthProvider.');
  return value;
}
