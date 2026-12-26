import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

type RequestBody = { latitude?: unknown; longitude?: unknown; radiusMeters?: unknown };
type RateWindow = { startedAt: number; count: number };
type NearbyHospitalRow = {
  externalId: string;
  name: string | null;
  nameArabic: string | null;
  nameEnglish: string | null;
  address: string | null;
  phone: string | null;
  latitude: number;
  longitude: number;
  distanceMeters: number;
};
type DatasetResult = {
  snapshotAt: string;
  importedAt: string;
  attribution: string;
  licenseUrl: string;
  hospitals: NearbyHospitalRow[];
};

// Best-effort per-isolate limit/cache, matching the prior function's behavior.
// Edge isolates do not share memory; this is not a global abuse-control system.
const rateWindows = new Map<string, RateWindow>();
const WINDOW_MS = 5 * 60 * 1000;
const MAX_REQUESTS_PER_WINDOW = 8;
const MAX_RADIUS_METERS = 10_000;
const MIN_RADIUS_METERS = 500;
const hospitalCache = new Map<string, { expiresAt: number; result: DatasetResult }>();

function json(body: unknown, status = 200, extraHeaders: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, ...extraHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

function isCoordinate(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
}

function isDatasetResult(value: unknown): value is DatasetResult {
  if (!value || typeof value !== 'object') return false;
  const result = value as Partial<DatasetResult>;
  return typeof result.snapshotAt === 'string'
    && typeof result.importedAt === 'string'
    && typeof result.attribution === 'string'
    && typeof result.licenseUrl === 'string'
    && Array.isArray(result.hospitals)
    && result.hospitals.every((hospital) => Boolean(hospital)
      && typeof hospital.externalId === 'string'
      && (hospital.name === null || typeof hospital.name === 'string')
      && (hospital.nameArabic === null || typeof hospital.nameArabic === 'string')
      && (hospital.nameEnglish === null || typeof hospital.nameEnglish === 'string')
      && (hospital.address === null || typeof hospital.address === 'string')
      && (hospital.phone === null || typeof hospital.phone === 'string')
      && typeof hospital.latitude === 'number' && Number.isFinite(hospital.latitude)
      && typeof hospital.longitude === 'number' && Number.isFinite(hospital.longitude)
      && typeof hospital.distanceMeters === 'number' && Number.isFinite(hospital.distanceMeters));
}

Deno.serve(async (request) => {
  const requestId = crypto.randomUUID();
  const requestStartedAt = Date.now();
  let stage = 'request';
  const respond = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
    json(body, status, { ...headers, 'X-BloodLink-Request-Id': requestId });
  const log = (event: string, details: Record<string, string | number | boolean | null> = {}) => {
    console.log(JSON.stringify({ event: 'nearby_hospitals', requestId, stage, outcome: event, ...details }));
  };

  try {
    if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
    if (request.method !== 'POST') return respond({ error: 'Method not allowed.' }, 405);

    stage = 'configuration';
    const authorization = request.headers.get('Authorization');
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const supabaseKey = Deno.env.get('SUPABASE_ANON_KEY') ?? Deno.env.get('SUPABASE_PUBLISHABLE_KEY');
    if (!authorization?.startsWith('Bearer ') || !supabaseUrl || !supabaseKey) {
      log('missing_auth_or_configuration', { hasBearer: Boolean(authorization?.startsWith('Bearer ')), hasUrl: Boolean(supabaseUrl), hasPublicKey: Boolean(supabaseKey) });
      return respond({ error: 'Sign in to search nearby hospitals.' }, 401);
    }

    stage = 'auth_client_init';
    const supabase = createClient(supabaseUrl, supabaseKey, {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    stage = 'auth_get_user';
    const { data: authData, error: authError } = await supabase.auth.getUser();
    if (authError || !authData.user) {
      log('auth_verification_failed', { hasAuthError: Boolean(authError), status: authError?.status ?? null, code: authError?.code ?? null });
      return respond({ error: 'Your session could not be verified.' }, 401);
    }

    stage = 'profile_role_lookup';
    const { data: profile, error: profileError } = await supabase.from('user_profiles')
      .select('role').eq('id', authData.user.id).maybeSingle();
    if (profileError) {
      log('profile_lookup_failed', { code: profileError.code ?? null });
      return respond({ error: 'Your account could not be verified for nearby search.' }, 403);
    }
    if (profile?.role !== 'patient') return respond({ error: 'Nearby hospital search is available to Patient accounts.' }, 403);

    stage = 'request_validation';
    let body: RequestBody;
    try {
      const rawBody = await request.text();
      if (rawBody.length > 2048) return respond({ error: 'The search request is too large.' }, 413);
      body = JSON.parse(rawBody) as RequestBody;
    } catch {
      return respond({ error: 'The search request is invalid.' }, 400);
    }
    const latitude = body.latitude;
    const longitude = body.longitude;
    const radiusMeters = body.radiusMeters;
    if (!isCoordinate(latitude, -90, 90) || !isCoordinate(longitude, -180, 180)
      || typeof radiusMeters !== 'number' || !Number.isInteger(radiusMeters)
      || radiusMeters < MIN_RADIUS_METERS || radiusMeters > MAX_RADIUS_METERS) {
      return respond({ error: 'Choose a valid location and a search radius up to 10 km.' }, 400);
    }

    const cacheKey = `${latitude},${longitude},${radiusMeters}`;
    const cached = hospitalCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      log('search_cache_hit', { resultCount: cached.result.hospitals.length, durationMs: Date.now() - requestStartedAt });
      return respond(cached.result);
    }
    if (cached) hospitalCache.delete(cacheKey);

    stage = 'rate_limit';
    const now = Date.now();
    const window = rateWindows.get(authData.user.id);
    if (rateWindows.size > 1000) {
      for (const [userId, entry] of rateWindows) {
        if (now - entry.startedAt >= WINDOW_MS) rateWindows.delete(userId);
      }
    }
    if (rateWindows.size > 10_000 && !window) return respond({ error: 'Nearby search is temporarily busy. Try again later.' }, 503);
    if (window && now - window.startedAt < WINDOW_MS && window.count >= MAX_REQUESTS_PER_WINDOW) {
      return respond({ error: 'Nearby search limit reached. Wait a few minutes before trying again.' }, 429, { 'Retry-After': '300' });
    }
    if (!window || now - window.startedAt >= WINDOW_MS) rateWindows.set(authData.user.id, { startedAt: now, count: 1 });
    else rateWindows.set(authData.user.id, { ...window, count: window.count + 1 });

    stage = 'dataset_rpc';
    const rpcStartedAt = Date.now();
    const { data, error } = await supabase.rpc('search_osm_hospitals', {
      p_latitude: latitude,
      p_longitude: longitude,
      p_radius_meters: radiusMeters,
    });
    if (error) {
      log('dataset_search_failed', { code: error.code ?? null, durationMs: Date.now() - rpcStartedAt });
      if (error.code === 'P0002' && error.message === 'OSM_HOSPITAL_DATASET_NOT_IMPORTED') {
        return respond({ error: 'The Egypt hospital dataset has not been imported yet. Nearby BloodLink partners are still available.' }, 503);
      }
      if (['42P01', '42883', 'PGRST202', 'PGRST204'].includes(error.code ?? '')) {
        return respond({ error: 'Nearby hospital search is not configured yet. Nearby BloodLink partners are still available.' }, 503);
      }
      return respond({ error: 'Nearby hospital data could not be loaded. Please try again later.' }, 503);
    }
    if (!isDatasetResult(data)) {
      log('dataset_response_invalid', { durationMs: Date.now() - rpcStartedAt });
      return respond({ error: 'Nearby hospital data returned an invalid response. Please try again later.' }, 502);
    }

    hospitalCache.set(cacheKey, { expiresAt: Date.now() + 30_000, result: data });
    if (hospitalCache.size > 100) {
      for (const [key, entry] of hospitalCache) {
        if (entry.expiresAt <= Date.now()) hospitalCache.delete(key);
      }
      while (hospitalCache.size > 100) hospitalCache.delete(hospitalCache.keys().next().value!);
    }
    log('search_succeeded', { resultCount: data.hospitals.length, durationMs: Date.now() - requestStartedAt });
    return respond(data);
  } catch (error) {
    const errorType = error instanceof Error ? error.name : typeof error;
    console.error(JSON.stringify({ event: 'nearby_hospitals', requestId, stage, outcome: 'unhandled_failure', errorType, durationMs: Date.now() - requestStartedAt }));
    return respond({ error: 'Nearby search could not be completed. Try again later.' }, 500);
  }
});
