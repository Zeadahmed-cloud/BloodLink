import { AppState } from 'react-native';
import { createContext, PropsWithChildren, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import {
  createProfileImageUrl, loadProfileMediaTarget, ProfileMediaRole, ProfileMediaTarget,
  removeProfileImage as removeProfileImageApi, uploadProfileImage as uploadProfileImageApi,
} from '@/services/profileMedia';

type ProfileMediaState = {
  imageUrl: string | null;
  loading: boolean;
  ready: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  upload: (uri: string) => Promise<string | undefined>;
  remove: () => Promise<void>;
};

const Context = createContext<ProfileMediaState | null>(null);

export function ProfileMediaProvider({ children }: PropsWithChildren) {
  const { session, role } = useAuth();
  const [target, setTarget] = useState<ProfileMediaTarget | null>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const userId = session?.user.id ?? null;
  const currentTarget = target?.userId === userId && target?.role === role ? target : null;

  const refresh = useCallback(async () => {
    if (!userId || (role !== 'patient' && role !== 'hospital_staff' && role !== 'admin')) {
      setTarget(null); setImageUrl(null); setError(null); setLoading(false);
      return;
    }
    setLoading(true); setError(null);
    try {
      const nextTarget = await loadProfileMediaTarget(userId, role as ProfileMediaRole);
      const nextUrl = await createProfileImageUrl(nextTarget.path);
      setTarget(nextTarget); setImageUrl(nextUrl);
    } catch (cause) {
      setTarget(null); setImageUrl(null);
      setError(cause instanceof Error ? cause.message : 'Profile photo could not be loaded.');
    } finally { setLoading(false); }
  }, [role, userId]);

  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => {
    if (!userId || (role !== 'patient' && role !== 'hospital_staff' && role !== 'admin')) return;
    const subscription = AppState.addEventListener('change', state => { if (state === 'active') void refresh(); });
    const refreshTimer = setInterval(() => void refresh(), 55 * 60 * 1000);
    return () => { subscription.remove(); clearInterval(refreshTimer); };
  }, [refresh, role, userId]);

  const upload = useCallback(async (uri: string) => {
    if (!target || !userId || target.userId !== userId || target.role !== role) throw new Error('Profile access is still loading. Try again in a moment.');
    setLoading(true); setError(null);
    try {
      const result = await uploadProfileImageApi(target, uri);
      const nextTarget = { ...target, path: result.path };
      const nextUrl = await createProfileImageUrl(result.path);
      if (userId === session?.user.id) { setTarget(nextTarget); setImageUrl(nextUrl); }
      return result.cleanupWarning;
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'Profile photo could not be uploaded.';
      setError(message); throw cause;
    } finally { setLoading(false); }
  }, [session?.user.id, target, userId, role]);

  const remove = useCallback(async () => {
    if (!target || !userId || target.userId !== userId || target.role !== role) throw new Error('Profile access is still loading. Try again in a moment.');
    setLoading(true); setError(null);
    try {
      await removeProfileImageApi(target);
      setTarget({ ...target, path: null }); setImageUrl(null);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'Profile photo could not be removed.';
      setError(message); throw cause;
    } finally { setLoading(false); }
  }, [target, userId, role]);

  const value = useMemo(() => ({ imageUrl: currentTarget ? imageUrl : null, loading, ready: currentTarget !== null, error: currentTarget ? error : null, refresh, upload, remove }), [currentTarget, imageUrl, loading, error, refresh, upload, remove]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useProfileMedia() {
  const value = useContext(Context);
  if (!value) throw new Error('useProfileMedia must be used inside ProfileMediaProvider.');
  return value;
}
