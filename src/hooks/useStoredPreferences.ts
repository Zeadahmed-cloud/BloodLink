import { useCallback, useEffect, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

export function useStoredPreferences<T extends Record<string, boolean>>(
  storageKey: string,
  defaults: T,
) {
  const [values, setValues] = useState<T>(defaults);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const valuesRef = useRef(values);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError(null);
    void AsyncStorage.getItem(storageKey).then(raw => {
      if (!alive) return;
      const parsed: unknown = raw ? JSON.parse(raw) : null;
      const next = { ...defaults };
      if (parsed && typeof parsed === 'object') {
        const stored = parsed as Partial<Record<keyof T, unknown>>;
        (Object.keys(defaults) as (keyof T)[]).forEach(key => {
          if (typeof stored[key] === 'boolean') next[key] = stored[key] as T[typeof key];
        });
      }
      valuesRef.current = next;
      setValues(next);
    }).catch(reason => {
      if (alive) setError(reason instanceof Error ? reason.message : 'Preferences could not be loaded.');
    }).finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [storageKey]);

  const setPreference = useCallback(async (key: keyof T, value: boolean) => {
    const next = { ...valuesRef.current, [key]: value };
    try {
      await AsyncStorage.setItem(storageKey, JSON.stringify(next));
      valuesRef.current = next;
      setValues(next);
      setError(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Preference could not be saved.');
    }
  }, [storageKey]);

  return { values, setPreference, loading, error };
}
