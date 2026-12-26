import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as Crypto from 'expo-crypto';
import * as Notifications from 'expo-notifications';
import { AppState, Platform } from 'react-native';
import { supabase } from '@/services/supabase';

const INSTALLATION_ID_KEY = 'bloodlink.push.installation-id';
const LAST_PUSH_TOKEN_KEY = 'bloodlink.push.last-token';
const ANDROID_CHANNEL_ID = 'bloodlink-updates';
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const registrationTasks = new Map<string, Promise<void>>();
const registrationWriteTasks = new Map<string, Promise<void>>();
const registrationRequestedAgain = new Set<string>();
const signingOutUsers = new Set<string>();
let androidChannelReady: Promise<void> | null = null;

function getProjectId() {
  return Constants.easConfig?.projectId ?? Constants.expoConfig?.extra?.eas?.projectId ?? null;
}

async function ensureAndroidNotificationChannel() {
  if (Platform.OS !== 'android') return;
  if (!androidChannelReady) {
    androidChannelReady = Notifications.setNotificationChannelAsync(ANDROID_CHANNEL_ID, {
      name: 'BloodLink updates',
      importance: Notifications.AndroidImportance.DEFAULT,
      vibrationPattern: [0, 250, 150, 250],
      lightColor: '#C8102E',
    }).then(() => undefined).catch(reason => {
      androidChannelReady = null;
      throw reason;
    });
  }
  await androidChannelReady;
}

async function getInstallationId() {
  const existing = await AsyncStorage.getItem(INSTALLATION_ID_KEY);
  if (existing && UUID_PATTERN.test(existing)) return existing;

  const installationId = Crypto.randomUUID();
  await AsyncStorage.setItem(INSTALLATION_ID_KEY, installationId);
  return installationId;
}

async function getExistingInstallationId() {
  const existing = await AsyncStorage.getItem(INSTALLATION_ID_KEY);
  return existing && UUID_PATTERN.test(existing) ? existing : null;
}

async function sessionStillBelongsTo(userId: string) {
  if (!supabase) return false;
  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;
  return data.session?.user.id === userId;
}

async function runRegistrationWrite(userId: string, write: () => Promise<void>) {
  if (signingOutUsers.has(userId)) return false;
  let started = false;
  const task = Promise.resolve().then(async () => {
    // Sign-out can begin after token acquisition but before this write runs.
    if (signingOutUsers.has(userId)) return;
    started = true;
    await write();
  });
  const settledTask = task.then(() => undefined, () => undefined);
  registrationWriteTasks.set(userId, settledTask);
  try {
    await task;
    return started;
  } finally {
    if (registrationWriteTasks.get(userId) === settledTask) registrationWriteTasks.delete(userId);
  }
}

async function readApprovedExpoToken(allowPermissionPrompt: boolean) {
  if (Platform.OS !== 'android' && Platform.OS !== 'ios') return null;

  await ensureAndroidNotificationChannel();
  let permission = await Notifications.getPermissionsAsync();
  if (!permission.granted && allowPermissionPrompt) {
    permission = await Notifications.requestPermissionsAsync();
  }
  if (!permission.granted) return null;

  const projectId = getProjectId();
  if (!projectId) throw new Error('The existing EAS project ID is missing from the Expo configuration.');
  const result = await Notifications.getExpoPushTokenAsync({ projectId });
  return result.data;
}

async function callRegister(userId: string, installationId: string, token: string) {
  if (!supabase || signingOutUsers.has(userId) || !(await sessionStillBelongsTo(userId))) return false;
  return runRegistrationWrite(userId, async () => {
    const { error } = await supabase!.rpc('register_user_push_token', {
      p_installation_id: installationId,
      p_expo_push_token: token,
      p_platform: Platform.OS,
    });
    if (error) throw error;
  });
}

async function syncPushToken(userId: string, allowPermissionPrompt: boolean) {
  if (!supabase || signingOutUsers.has(userId) || (Platform.OS !== 'android' && Platform.OS !== 'ios')) return;
  if (!(await sessionStillBelongsTo(userId))) return;

  const token = await readApprovedExpoToken(allowPermissionPrompt);
  if (!token || signingOutUsers.has(userId) || !(await sessionStillBelongsTo(userId))) return;

  const installationId = await getInstallationId();
  const previousToken = await AsyncStorage.getItem(LAST_PUSH_TOKEN_KEY);
  if (previousToken && previousToken !== token) {
    if (signingOutUsers.has(userId) || !(await sessionStillBelongsTo(userId))) return;
    let replacementFailed = false;
    const replacementStarted = await runRegistrationWrite(userId, async () => {
      const { error } = await supabase!.rpc('replace_user_push_token', {
        p_installation_id: installationId,
        p_old_expo_push_token: previousToken,
        p_new_expo_push_token: token,
        p_platform: Platform.OS,
      });
      replacementFailed = Boolean(error);
    });
    if (!replacementStarted) return;

    // Registration is a safe fallback: the database RPC derives auth.uid(),
    // permits reassignment only from an inactive row, and keeps both unique
    // constraints. This also handles token-cache loss after a completed swap.
    if (replacementFailed) {
      if (!(await callRegister(userId, installationId, token))) return;
    }
  } else {
    if (signingOutUsers.has(userId) || !(await sessionStillBelongsTo(userId))) return;
    let refreshNeedsRegistration = false;
    const refreshStarted = await runRegistrationWrite(userId, async () => {
      const { data, error } = await supabase!.rpc('refresh_user_push_token', {
        p_installation_id: installationId,
      });
      refreshNeedsRegistration = Boolean(error || !data);
    });
    if (!refreshStarted) return;
    if (refreshNeedsRegistration) {
      if (!(await callRegister(userId, installationId, token))) return;
    }
  }

  // Cache failure is recoverable: registration is database-authorized and
  // idempotent for the same user/token, so the next foreground sync can retry.
  await AsyncStorage.setItem(LAST_PUSH_TOKEN_KEY, token).catch(() => undefined);
}

function runRegistration(userId: string, allowPermissionPrompt: boolean) {
  if (signingOutUsers.has(userId)) return Promise.resolve();
  const existing = registrationTasks.get(userId);
  if (existing) {
    registrationRequestedAgain.add(userId);
    return existing;
  }

  const task = syncPushToken(userId, allowPermissionPrompt)
    .catch(() => {
      // Keep push setup optional for login and avoid logging a token, user data,
      // or backend payload. Sign-out has a separate surfaced failure path.
      if (__DEV__) console.warn('[BloodLink push] Device token registration could not be completed.');
    })
    .finally(() => {
      registrationTasks.delete(userId);
      if (registrationRequestedAgain.delete(userId) && !signingOutUsers.has(userId)) {
        void runRegistration(userId, false);
      }
    });
  registrationTasks.set(userId, task);
  return task;
}

export function startPushTokenRegistration(userId: string) {
  if (!supabase || (Platform.OS !== 'android' && Platform.OS !== 'ios')) return () => undefined;

  signingOutUsers.delete(userId);
  let alive = true;
  let previousState = AppState.currentState;
  void runRegistration(userId, true);

  const appStateSubscription = AppState.addEventListener('change', nextState => {
    const returnedToForeground = previousState !== 'active' && nextState === 'active';
    previousState = nextState;
    if (alive && returnedToForeground) void runRegistration(userId, false);
  });
  const tokenSubscription = Notifications.addPushTokenListener(() => {
    if (alive) void runRegistration(userId, false);
  });

  return () => {
    alive = false;
    appStateSubscription.remove();
    tokenSubscription.remove();
  };
}

export async function deactivatePushTokenForSignOut(userId: string) {
  if (!supabase) throw new Error('Supabase is not configured.');
  signingOutUsers.add(userId);

  try {
    // Wait only for an RPC that may write/refresh the token. Token acquisition
    // can include an Android permission prompt and must not hold sign-out open;
    // signingOutUsers prevents that pending registration from starting later.
    const inFlightWrite = registrationWriteTasks.get(userId);
    if (inFlightWrite) await inFlightWrite;

    const installationId = await getExistingInstallationId();
    if (!installationId) return;
    if (!(await sessionStillBelongsTo(userId))) {
      throw new Error('The active account changed before the device token could be deactivated.');
    }
    const { error } = await supabase.rpc('deactivate_user_push_token', {
      p_installation_id: installationId,
    });
    if (error) throw error;
  } catch {
    signingOutUsers.delete(userId);
    throw new Error('Could not deactivate push notifications for this device. You are still signed in; check your connection and try signing out again.');
  }
}

export function resumePushTokenRegistration(userId: string) {
  signingOutUsers.delete(userId);
  void runRegistration(userId, false);
}
