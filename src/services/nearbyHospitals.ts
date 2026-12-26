import { requireSupabase } from '@/services/supabase';

export type NearbyHospital = {
  externalId: string;
  name: string | null;
  nameArabic: string | null;
  nameEnglish: string | null;
  address: string;
  latitude: number;
  longitude: number;
  phone: string | null;
  distanceMeters: number;
};

export type NearbyHospitalSearchResult = {
  hospitals: NearbyHospital[];
  snapshotAt: string;
  importedAt: string;
  attribution: string;
  licenseUrl: string;
};

export async function findNearbyHospitals(input: {
  latitude: number;
  longitude: number;
  radiusMeters: number;
}): Promise<NearbyHospitalSearchResult> {
  const { data, error } = await requireSupabase().functions.invoke('nearby-hospitals', {
    body: input,
  });
  if (error) {
    const response = (error as typeof error & { context?: Response }).context;
    if (response && typeof response.clone === 'function') {
      const responseBody = await response.clone().json().catch(() => null) as { error?: unknown } | null;
      if (typeof responseBody?.error === 'string') {
        const retryAfter = response.status === 429 ? response.headers.get('Retry-After') : null;
        throw new Error(retryAfter ? `${responseBody.error} Retry after ${retryAfter} seconds.` : responseBody.error);
      }
    }
    throw new Error(error.message || 'Nearby hospitals could not be loaded.');
  }
  if (!data || typeof data !== 'object') throw new Error('Nearby hospitals returned an invalid response.');
  const result = data as Partial<NearbyHospitalSearchResult>;
  if (typeof result.snapshotAt !== 'string' || typeof result.importedAt !== 'string'
    || typeof result.attribution !== 'string' || typeof result.licenseUrl !== 'string'
    || !Array.isArray(result.hospitals)) {
    throw new Error('Nearby hospitals returned an invalid response.');
  }
  const hospitals = result.hospitals.filter((item): item is NearbyHospital => Boolean(item)
    && typeof item.externalId === 'string'
    && (item.name === null || typeof item.name === 'string')
    && (item.nameArabic === null || typeof item.nameArabic === 'string')
    && (item.nameEnglish === null || typeof item.nameEnglish === 'string')
    && (item.address === null || typeof item.address === 'string')
    && (item.phone === null || typeof item.phone === 'string')
    && typeof item.latitude === 'number' && Number.isFinite(item.latitude)
    && typeof item.longitude === 'number' && Number.isFinite(item.longitude)
    && typeof item.distanceMeters === 'number' && Number.isFinite(item.distanceMeters))
    .map(item => ({ ...item, address: item.address ?? '' }));
  if (hospitals.length !== result.hospitals.length) throw new Error('Nearby hospitals returned invalid facility data.');
  return {
    hospitals,
    snapshotAt: result.snapshotAt,
    importedAt: result.importedAt,
    attribution: result.attribution,
    licenseUrl: result.licenseUrl,
  };
}
