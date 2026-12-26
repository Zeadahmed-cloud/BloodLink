import { Image } from 'react-native';
import { File as ExpoFile } from 'expo-file-system';
import * as Crypto from 'expo-crypto';
import * as ImageManipulator from 'expo-image-manipulator';
import { requireSupabase } from '@/services/supabase';

export type ProfileMediaRole = 'patient' | 'hospital_staff' | 'admin';
export type ProfileMediaTarget = { role: ProfileMediaRole; userId: string; hospitalId: string | null; path: string | null };

const bucket = 'profile-media';
const sourceLimitBytes = 15 * 1024 * 1024;
const storedLimitBytes = 2 * 1024 * 1024;
const maxDimension = 1024;

function getDimensions(uri: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => Image.getSize(uri, (width, height) => resolve({ width, height }), reject));
}

async function prepareJpeg(uri: string): Promise<string> {
  const input = new ExpoFile(uri);
  if (!Number.isFinite(input.size) || input.size <= 0 || input.size > sourceLimitBytes) {
    throw new Error('Choose an image smaller than 15 MB.');
  }

  const { width, height } = await getDimensions(uri);
  if (!width || !height) throw new Error('The selected image could not be read. Choose another image.');
  const longestSide = Math.max(width, height);
  const context = ImageManipulator.ImageManipulator.manipulate(uri);
  if (longestSide > maxDimension) {
    if (width >= height) context.resize({ width: maxDimension });
    else context.resize({ height: maxDimension });
  }
  let result: ImageManipulator.ImageResult;
  try {
    const image = await context.renderAsync();
    try { result = await image.saveAsync({ format: ImageManipulator.SaveFormat.JPEG, compress: 0.78 }); }
    finally { image.release(); }
  } finally { context.release(); }
  const output = new ExpoFile(result.uri);
  if (!Number.isFinite(output.size) || output.size <= 0 || output.size > storedLimitBytes) {
    throw new Error('The optimized image is still larger than 2 MB. Choose a smaller image.');
  }
  return result.uri;
}

export async function loadProfileMediaTarget(userId: string, role: ProfileMediaRole): Promise<ProfileMediaTarget> {
  const client = requireSupabase();
  if (role === 'hospital_staff') {
    const { data, error } = await client.from('hospital_staff_memberships')
      .select('hospital_id,hospitals!inner(id,logo_path)').eq('user_id', userId).eq('membership_status', 'approved')
      .order('created_at', { ascending: false }).limit(1).maybeSingle();
    if (error) throw error;
    if (!data?.hospital_id) throw new Error('No active approved hospital is linked to this account.');
    const hospital = Array.isArray(data?.hospitals) ? data.hospitals[0] : data?.hospitals;
    if (!hospital?.id) throw new Error('No active approved hospital is linked to this account.');
    return { role, userId, hospitalId: data?.hospital_id ?? null, path: hospital?.logo_path ?? null };
  }

  const { data, error } = await client.from('user_profiles').select('id,role,avatar_path').eq('id', userId).single();
  if (error) throw error;
  if (data.role !== role) throw new Error('The signed-in account role could not be verified for profile photo access.');
  return { role, userId, hospitalId: null, path: data.avatar_path ?? null };
}

async function assertCurrentUser(expectedUserId: string): Promise<void> {
  const { data, error } = await requireSupabase().auth.getUser();
  if (error) throw error;
  if (!data.user || data.user.id !== expectedUserId) throw new Error('Your signed-in account changed. Sign in again before updating this photo.');
}

async function savePath(target: ProfileMediaTarget, path: string | null): Promise<void> {
  const client = requireSupabase();
  if (target.role === 'hospital_staff') {
    if (!target.hospitalId) throw new Error('No active approved hospital is linked to this account.');
    const { error } = await client.rpc('update_hospital_logo', { p_hospital_id: target.hospitalId, p_logo_path: path });
    if (error) throw error;
    return;
  }
  const { error } = await client.from('user_profiles').update({ avatar_path: path }).eq('id', target.userId).select('id').single();
  if (error) throw error;
}

async function removeObject(path: string): Promise<void> {
  const { error } = await requireSupabase().storage.from(bucket).remove([path]);
  if (error) throw error;
}

export async function createProfileImageUrl(path: string | null): Promise<string | null> {
  if (!path) return null;
  const { data, error } = await requireSupabase().storage.from(bucket).createSignedUrl(path, 60 * 60);
  if (error) throw error;
  return data.signedUrl;
}

export async function uploadProfileImage(target: ProfileMediaTarget, sourceUri: string): Promise<{ path: string; cleanupWarning?: string }> {
  await assertCurrentUser(target.userId);
  const client = requireSupabase();
  const current = await loadProfileMediaTarget(target.userId, target.role);
  if (current.hospitalId !== target.hospitalId) throw new Error('The active hospital changed. Refresh and try again.');
  const uri = await prepareJpeg(sourceUri);
  const path = target.role === 'hospital_staff'
    ? `${target.hospitalId}/logo/${Crypto.randomUUID()}.jpg`
    : `${target.userId}/avatar/${Crypto.randomUUID()}.jpg`;
  const file = new ExpoFile(uri);
  const { error: uploadError } = await client.storage.from(bucket).upload(path, file, {
    contentType: 'image/jpeg', cacheControl: '3600', upsert: false,
  });
  if (uploadError) throw uploadError;

  try {
    await savePath(target, path);
  } catch (error) {
    try { await removeObject(path); } catch {
      throw new Error(`${error instanceof Error ? error.message : 'The profile could not be saved.'} The temporary private upload could not be removed; an administrator may need to clean it up.`);
    }
    throw error;
  }

  if (current.path && current.path !== path) {
    try {
      await removeObject(current.path);
    } catch {
      return { path, cleanupWarning: 'Your new photo is active, but the previous private image could not be removed. Contact an administrator if it remains in storage.' };
    }
  }
  return { path };
}

export async function removeProfileImage(target: ProfileMediaTarget): Promise<void> {
  await assertCurrentUser(target.userId);
  const current = await loadProfileMediaTarget(target.userId, target.role);
  if (current.hospitalId !== target.hospitalId) throw new Error('The active hospital changed. Refresh and try again.');
  if (!current.path) return;
  await savePath(current, null);
  try {
    await removeObject(current.path);
  } catch (storageError) {
    try {
      await savePath(current, current.path);
    } catch {
      throw new Error('The photo was detached from your profile, but its private storage object could not be deleted or restored. Contact an administrator.');
    }
    throw new Error(`The photo was kept because private storage deletion failed: ${storageError instanceof Error ? storageError.message : 'try again.'}`);
  }
}
