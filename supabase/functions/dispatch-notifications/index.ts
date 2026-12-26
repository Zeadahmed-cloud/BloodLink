import { createClient } from 'npm:@supabase/supabase-js@2';

const EXPO_SEND_URL = 'https://exp.host/--/api/v2/push/send';
const EXPO_RECEIPTS_URL = 'https://exp.host/--/api/v2/push/getReceipts';
const OUTBOX_BATCH_SIZE = 5;
const OUTBOX_LEASE_SECONDS = 120;
const DELIVERY_BATCH_SIZE = 100;
const RECEIPT_BATCH_SIZE = 1000;
const DELIVERY_LEASE_SECONDS = 120;
const RECEIPT_LEASE_SECONDS = 120;
const MAX_EXPO_MESSAGES = 100;
const MAX_RECEIPT_IDS = 1000;
const TOKEN_FRESHNESS_DAYS = 45;
const REQUEST_TIMEOUT_MS = 8_000;
const MAX_RUN_MS = 100_000;
const DB_WRITE_CONCURRENCY = 20;

type Supabase = ReturnType<typeof createClient>;

type ClaimedJob = {
  job_id: string;
  notification_id: string;
  recipient_user_id: string;
  notification_title: string;
  notification_body: string;
  related_request_id: string | null;
  attempt_number: number;
  lease_token: string;
  lease_expires_at: string;
};

type ClaimedDelivery = {
  delivery_id: string;
  job_id: string;
  notification_id: string;
  recipient_user_id: string;
  push_token_id: string;
  installation_id: string;
  expo_push_token: string;
  notification_title: string;
  notification_body: string;
  related_request_id: string | null;
  attempt_number: number;
  lease_token: string;
  lease_expires_at: string;
};

type ClaimedReceipt = {
  delivery_id: string;
  expo_ticket_id: string;
  receipt_attempt_number: number;
  receipt_lease_token: string;
  receipt_lease_expires_at: string;
};

type ExpoTicket = {
  status?: unknown;
  id?: unknown;
  message?: unknown;
  details?: { error?: unknown } | null;
};

type ExpoReceipt = {
  status?: unknown;
  message?: unknown;
  details?: { error?: unknown } | null;
};

type ExpoResponse = { data?: unknown; errors?: unknown };
type ExpoMessage = {
  to: string;
  title: string;
  body: string;
  sound: 'default';
  channelId: string;
  priority: 'high';
  ttl: number;
  collapseId: string;
  data: { notificationId: string; relatedRequestId?: string };
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

function constantTimeEquals(actual: string, expected: string) {
  const encoder = new TextEncoder();
  const actualBytes = encoder.encode(actual);
  const expectedBytes = encoder.encode(expected);
  if (actualBytes.length !== expectedBytes.length) return false;
  let difference = 0;
  for (let i = 0; i < actualBytes.length; i += 1) difference |= actualBytes[i] ^ expectedBytes[i];
  return difference === 0;
}

function safeLog(event: string, fields: Record<string, string | number | boolean | null> = {}) {
  console.log(JSON.stringify({ event: 'push_dispatch', outcome: event, ...fields }));
}

function safeErrorCode(value: unknown, fallback: string) {
  if (typeof value !== 'string') return fallback;
  return value.replace(/[^A-Za-z0-9_.-]/g, '_').slice(0, 80) || fallback;
}

function timedFetch(input: RequestInfo | URL, init: RequestInit = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  const sourceSignal = init.signal;
  const abortFromSource = () => controller.abort(sourceSignal?.reason);
  if (sourceSignal?.aborted) abortFromSource();
  else sourceSignal?.addEventListener('abort', abortFromSource, { once: true });
  return fetch(input, { ...init, signal: controller.signal }).finally(() => {
    clearTimeout(timeout);
    sourceSignal?.removeEventListener('abort', abortFromSource);
  });
}

function retryDelaySeconds(attempt: number) {
  const exponential = Math.min(3_600, 15 * (2 ** Math.max(0, attempt - 1)));
  return Math.min(86_400, exponential + Math.floor(Math.random() * 10));
}

function receiptRetryDelaySeconds(attempt: number) {
  // The SQL receipt budget is 12 attempts over a 24-hour ticket retention
  // window. Longer spacing for absent receipts avoids exhausting it in an hour.
  const exponential = Math.min(7_200, 1_800 * (2 ** Math.max(0, attempt - 1)));
  return Math.min(86_400, exponential + Math.floor(Math.random() * 60));
}

function retryAfterSeconds(response: Response, fallback = 30) {
  const value = response.headers.get('Retry-After');
  if (!value) return fallback;
  const seconds = Number(value);
  if (Number.isFinite(seconds)) return Math.min(86_400, Math.max(1, Math.ceil(seconds)));
  const date = Date.parse(value);
  return Number.isFinite(date)
    ? Math.min(86_400, Math.max(1, Math.ceil((date - Date.now()) / 1000)))
    : fallback;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function isJob(value: unknown): value is ClaimedJob {
  if (!isRecord(value)) return false;
  return typeof value.job_id === 'string'
    && typeof value.notification_id === 'string'
    && typeof value.recipient_user_id === 'string'
    && typeof value.notification_title === 'string'
    && typeof value.notification_body === 'string'
    && (typeof value.related_request_id === 'string' || value.related_request_id === null)
    && typeof value.attempt_number === 'number'
    && typeof value.lease_token === 'string'
    && typeof value.lease_expires_at === 'string';
}

function isDelivery(value: unknown): value is ClaimedDelivery {
  if (!isRecord(value)) return false;
  return typeof value.delivery_id === 'string'
    && typeof value.job_id === 'string'
    && typeof value.notification_id === 'string'
    && typeof value.recipient_user_id === 'string'
    && typeof value.push_token_id === 'string'
    && typeof value.installation_id === 'string'
    && typeof value.expo_push_token === 'string'
    && typeof value.notification_title === 'string'
    && typeof value.notification_body === 'string'
    && (typeof value.related_request_id === 'string' || value.related_request_id === null)
    && typeof value.attempt_number === 'number'
    && typeof value.lease_token === 'string'
    && typeof value.lease_expires_at === 'string';
}

function isReceipt(value: unknown): value is ClaimedReceipt {
  if (!isRecord(value)) return false;
  return typeof value.delivery_id === 'string'
    && typeof value.expo_ticket_id === 'string'
    && typeof value.receipt_attempt_number === 'number'
    && typeof value.receipt_lease_token === 'string'
    && typeof value.receipt_lease_expires_at === 'string';
}

async function rpc<T>(supabase: Supabase, name: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw new Error(`${name}_${safeErrorCode(error.code, 'failed')}`);
  return data as T;
}

async function sendExpoMessages(messages: ExpoMessage[], accessToken?: string) {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'Accept-Encoding': 'gzip, deflate',
    'Content-Type': 'application/json',
  };
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  const response = await timedFetch(EXPO_SEND_URL, {
    method: 'POST', headers, body: JSON.stringify(messages),
  });
  if (response.status === 429 || response.status === 408 || response.status >= 500) {
    return { kind: 'transient' as const, retryAfter: retryAfterSeconds(response) };
  }
  if (!response.ok) return { kind: 'permanent' as const, code: `expo_http_${response.status}` };
  let payload: ExpoResponse;
  try { payload = await response.json() as ExpoResponse; }
  catch { return { kind: 'transient' as const, retryAfter: 30 }; }
  if (!Array.isArray(payload.data) || payload.data.length !== messages.length
    || !payload.data.every(isRecord)) {
    return { kind: 'transient' as const, retryAfter: 30 };
  }
  return { kind: 'tickets' as const, tickets: payload.data as ExpoTicket[] };
}

function makeMessage(delivery: ClaimedDelivery): ExpoMessage {
  return {
    to: delivery.expo_push_token,
    title: delivery.notification_title,
    body: delivery.notification_body,
    sound: 'default',
    channelId: 'bloodlink-updates',
    priority: 'high',
    ttl: 3_600,
    collapseId: delivery.notification_id,
    data: {
      notificationId: delivery.notification_id,
      ...(delivery.related_request_id ? { relatedRequestId: delivery.related_request_id } : {}),
    },
  };
}

function ticketKind(ticket: ExpoTicket): 'accepted' | 'invalid' | 'transient' | 'permanent' {
  if (ticket.status === 'ok' && typeof ticket.id === 'string' && ticket.id.length > 0) return 'accepted';
  const code = typeof ticket.details?.error === 'string' ? ticket.details.error : '';
  if (code === 'DeviceNotRegistered') return 'invalid';
  if (['MessageTooBig', 'MessageInvalid', 'InvalidCredentials', 'MismatchSenderId', 'InvalidPushToken'].includes(code)) {
    return 'permanent';
  }
  return 'transient';
}

function receiptKind(receipt: ExpoReceipt): 'ok' | 'invalid' | 'transient' | 'permanent' {
  if (receipt.status === 'ok') return 'ok';
  const code = typeof receipt.details?.error === 'string' ? receipt.details.error : '';
  if (code === 'DeviceNotRegistered') return 'invalid';
  if (code === 'MessageRateExceeded') return 'transient';
  if (['MessageTooBig', 'InvalidCredentials', 'MismatchSenderId', 'InvalidPushToken'].includes(code)) {
    return 'permanent';
  }
  return 'transient';
}

async function activeTokenIdsForDeliveries(
  supabase: Supabase,
  deliveries: ClaimedDelivery[],
  cutoff: string,
) {
  const ids = [...new Set(deliveries.map((delivery) => delivery.push_token_id))];
  if (ids.length === 0) return new Set<string>();
  const { data, error } = await supabase
    .from('user_push_tokens')
    .select('id,user_id,installation_id,expo_push_token,is_active,last_registered_at')
    .in('id', ids)
    .eq('is_active', true)
    .gte('last_registered_at', cutoff);
  if (error) throw new Error(`token_recheck_${safeErrorCode(error.code, 'failed')}`);
  const active = new Map<string, Record<string, unknown>>();
  for (const row of data ?? []) if (isRecord(row) && typeof row.id === 'string') active.set(row.id, row);
  return new Set(deliveries.filter((delivery) => {
    const row = active.get(delivery.push_token_id);
    return !!row
      && row.user_id === delivery.recipient_user_id
      && row.installation_id === delivery.installation_id
      && row.expo_push_token === delivery.expo_push_token
      && row.is_active === true;
  }).map((delivery) => delivery.delivery_id));
}

async function inChunks<T>(items: T[], size: number, run: (item: T) => Promise<void>) {
  for (let offset = 0; offset < items.length; offset += size) {
    await Promise.all(items.slice(offset, offset + size).map(run));
  }
}

async function processTicket(
  supabase: Supabase,
  delivery: ClaimedDelivery,
  ticket: ExpoTicket,
) {
  const kind = ticketKind(ticket);
  if (kind === 'accepted') {
    // A failed response after Expo accepted can still be ambiguous; one retry
    // helps persist the ticket without sending the message again in this run.
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const saved = await rpc<boolean>(supabase, 'record_push_delivery_ticket', {
          p_delivery_id: delivery.delivery_id,
          p_lease_token: delivery.lease_token,
          p_expo_ticket_id: ticket.id,
        });
        return saved ? 'ticket_saved' : 'stale';
      } catch {
        if (attempt === 1) return 'ticket_persist_failed';
      }
    }
  }

  if (kind === 'invalid' || kind === 'permanent') {
    const code = kind === 'invalid'
      ? 'DeviceNotRegistered'
      : safeErrorCode(ticket.details?.error, 'expo_ticket_permanent_failure');
    const failed = await rpc<boolean>(supabase, 'fail_push_notification_delivery', {
      p_delivery_id: delivery.delivery_id,
      p_lease_token: delivery.lease_token,
      p_error_code: code,
    });
    return failed ? (kind === 'invalid' ? 'invalid' : 'permanent') : 'stale';
  }

  const state = await rpc<string>(supabase, 'retry_push_notification_delivery', {
    p_delivery_id: delivery.delivery_id,
    p_lease_token: delivery.lease_token,
    p_retry_after_seconds: retryDelaySeconds(delivery.attempt_number),
    p_error_code: safeErrorCode(ticket.details?.error, 'expo_ticket_transient_failure'),
  });
  return state === 'retry_scheduled' ? 'retried' : state === 'permanent_failure' ? 'permanent' : 'stale';
}

async function processDeliveryBatch(
  supabase: Supabase,
  deliveries: ClaimedDelivery[],
  startedAt: number,
  expoAccessToken?: string,
) {
  const cutoff = new Date(Date.now() - TOKEN_FRESHNESS_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const eligibleIds = await activeTokenIdsForDeliveries(supabase, deliveries, cutoff);
  const eligible = deliveries.filter((delivery) => eligibleIds.has(delivery.delivery_id));
  const skipped = deliveries.length - eligible.length;
  let sent = 0;
  let retried = 0;
  let failed = 0;
  let stale = 0;

  // Ineligible rows remain fenced by their lease. On lease recovery, the SQL
  // claim RPC marks the inactive/rotated snapshot cancelled; no token is sent.
  for (let offset = 0; offset < eligible.length && Date.now() - startedAt < MAX_RUN_MS - REQUEST_TIMEOUT_MS * 3;
    offset += MAX_EXPO_MESSAGES) {
    const batch = eligible.slice(offset, offset + MAX_EXPO_MESSAGES);
    let result: Awaited<ReturnType<typeof sendExpoMessages>>;
    try { result = await sendExpoMessages(batch.map(makeMessage), expoAccessToken); }
    catch { result = { kind: 'transient', retryAfter: 30 }; }

    if (result.kind === 'transient' || result.kind === 'permanent') {
      await inChunks(batch, DB_WRITE_CONCURRENCY, async (delivery) => {
        try {
          if (result.kind === 'permanent') {
            const ok = await rpc<boolean>(supabase, 'fail_push_notification_delivery', {
              p_delivery_id: delivery.delivery_id,
              p_lease_token: delivery.lease_token,
              p_error_code: result.code,
            });
            if (ok) failed += 1; else stale += 1;
          } else {
            const state = await rpc<string>(supabase, 'retry_push_notification_delivery', {
              p_delivery_id: delivery.delivery_id,
              p_lease_token: delivery.lease_token,
              p_retry_after_seconds: Math.max(result.retryAfter, retryDelaySeconds(delivery.attempt_number)),
              p_error_code: 'expo_request_transient_failure',
            });
            if (state === 'retry_scheduled') retried += 1;
            else if (state === 'permanent_failure') failed += 1;
            else stale += 1;
          }
        } catch { stale += 1; }
      });
      continue;
    }

    await inChunks(batch.map((delivery, index) => ({ delivery, ticket: result.tickets[index] })),
      DB_WRITE_CONCURRENCY, async ({ delivery, ticket }) => {
        try {
          const outcome = await processTicket(supabase, delivery, ticket);
          if (outcome === 'ticket_saved' || outcome === 'invalid') sent += 1;
          else if (outcome === 'retried') retried += 1;
          else if (outcome === 'permanent') failed += 1;
          else stale += 1;
        } catch { stale += 1; }
      });
  }

  return { claimed: deliveries.length, eligible: eligible.length, skipped, sent, retried, failed, stale };
}

async function fetchExpoReceipts(ticketIds: string[], accessToken?: string) {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'Accept-Encoding': 'gzip, deflate',
    'Content-Type': 'application/json',
  };
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  const response = await timedFetch(EXPO_RECEIPTS_URL, {
    method: 'POST', headers, body: JSON.stringify({ ids: ticketIds }),
  });
  if (response.status === 429 || response.status === 408 || response.status >= 500) {
    return { kind: 'transient' as const, retryAfter: retryAfterSeconds(response, 300) };
  }
  if (!response.ok) return { kind: 'permanent' as const, code: `expo_receipt_http_${response.status}` };
  let payload: ExpoResponse;
  try { payload = await response.json() as ExpoResponse; }
  catch { return { kind: 'transient' as const, retryAfter: 300 }; }
  if (!isRecord(payload.data)) return { kind: 'transient' as const, retryAfter: 300 };
  return { kind: 'receipts' as const, receipts: payload.data as Record<string, ExpoReceipt> };
}

async function processReceiptBatch(supabase: Supabase, receipts: ClaimedReceipt[], expoAccessToken?: string) {
  let checked = 0;
  let retried = 0;
  let failed = 0;
  let unavailable = 0;
  let stale = 0;
  const ids = receipts.map((receipt) => receipt.expo_ticket_id);
  let result: Awaited<ReturnType<typeof fetchExpoReceipts>>;
  try { result = await fetchExpoReceipts(ids, expoAccessToken); }
  catch { result = { kind: 'transient', retryAfter: 300 }; }

  await inChunks(receipts, DB_WRITE_CONCURRENCY, async (item) => {
    try {
      if (result.kind === 'transient' || result.kind === 'permanent') {
        if (result.kind === 'permanent') {
          const state = await rpc<string>(supabase, 'record_push_notification_receipt', {
            p_delivery_id: item.delivery_id,
            p_receipt_lease_token: item.receipt_lease_token,
            p_outcome: 'permanent_failure',
            p_error_code: result.code,
          });
          if (state === 'permanent_failure') failed += 1; else stale += 1;
        } else {
          const state = await rpc<string>(supabase, 'retry_push_notification_receipt', {
            p_delivery_id: item.delivery_id,
            p_receipt_lease_token: item.receipt_lease_token,
            p_retry_after_seconds: Math.max(result.retryAfter, receiptRetryDelaySeconds(item.receipt_attempt_number)),
            p_error_code: 'expo_receipt_request_transient_failure',
          });
          if (state === 'receipt_pending') retried += 1;
          else if (state === 'receipt_unavailable') unavailable += 1;
          else stale += 1;
        }
        return;
      }

      const receipt = result.receipts[item.expo_ticket_id];
      if (!isRecord(receipt)) {
        const state = await rpc<string>(supabase, 'retry_push_notification_receipt', {
          p_delivery_id: item.delivery_id,
          p_receipt_lease_token: item.receipt_lease_token,
          p_retry_after_seconds: receiptRetryDelaySeconds(item.receipt_attempt_number),
          p_error_code: 'expo_receipt_missing',
        });
        if (state === 'receipt_pending') retried += 1;
        else if (state === 'receipt_unavailable') unavailable += 1;
        else stale += 1;
        return;
      }

      const kind = receiptKind(receipt);
      if (kind === 'ok') {
        const state = await rpc<string>(supabase, 'record_push_notification_receipt', {
          p_delivery_id: item.delivery_id,
          p_receipt_lease_token: item.receipt_lease_token,
          p_outcome: 'ok',
          p_error_code: null,
        });
        if (state === 'provider_accepted') checked += 1; else stale += 1;
      } else if (kind === 'invalid' || kind === 'permanent') {
        const errorCode = safeErrorCode(receipt.details?.error, 'expo_receipt_permanent_failure');
        const state = await rpc<string>(supabase, 'record_push_notification_receipt', {
          p_delivery_id: item.delivery_id,
          p_receipt_lease_token: item.receipt_lease_token,
          p_outcome: kind === 'invalid' ? 'device_not_registered' : 'permanent_failure',
          p_error_code: errorCode,
        });
        if (state === 'permanent_failure') failed += 1; else stale += 1;
      } else {
        const state = await rpc<string>(supabase, 'retry_push_notification_receipt', {
          p_delivery_id: item.delivery_id,
          p_receipt_lease_token: item.receipt_lease_token,
          p_retry_after_seconds: receiptRetryDelaySeconds(item.receipt_attempt_number),
          p_error_code: safeErrorCode(receipt.details?.error, 'expo_receipt_transient_failure'),
        });
        if (state === 'receipt_pending') retried += 1;
        else if (state === 'receipt_unavailable') unavailable += 1;
        else stale += 1;
      }
    } catch { stale += 1; }
  });
  return { claimed: receipts.length, checked, retried, failed, unavailable, stale };
}

async function processOutboxJobs(supabase: Supabase, startedAt: number) {
  const jobs = await rpc<unknown>(supabase, 'claim_push_notification_jobs', {
    p_batch_size: OUTBOX_BATCH_SIZE,
    p_lease_seconds: OUTBOX_LEASE_SECONDS,
  });
  if (!Array.isArray(jobs) || !jobs.every(isJob)) throw new Error('outbox_claim_invalid_response');

  let finalized = 0;
  let retried = 0;
  let failed = 0;
  let stale = 0;
  for (const job of jobs) {
    if (Date.now() - startedAt > MAX_RUN_MS - REQUEST_TIMEOUT_MS * 3) break;
    try {
      await rpc<number>(supabase, 'materialize_push_notification_deliveries', {
        p_job_id: job.job_id,
        p_job_lease_token: job.lease_token,
        p_token_freshness_days: TOKEN_FRESHNESS_DAYS,
      });
      const ok = await rpc<boolean>(supabase, 'finalize_push_notification_dispatch', {
        p_job_id: job.job_id,
        p_job_lease_token: job.lease_token,
      });
      if (ok) finalized += 1; else stale += 1;
    } catch (error) {
      const code = error instanceof Error ? safeErrorCode(error.message, 'outbox_materialization_failed') : 'outbox_materialization_failed';
      try {
        const state = await rpc<string>(supabase, 'retry_push_notification_job', {
          p_job_id: job.job_id,
          p_lease_token: job.lease_token,
          p_retry_after_seconds: retryDelaySeconds(job.attempt_number),
          p_error_code: code,
        });
        if (state === 'retry_scheduled') retried += 1;
        else if (state === 'permanent_failure') failed += 1;
        else stale += 1;
      } catch { stale += 1; }
    }
  }
  return { claimed: jobs.length, finalized, retried, failed, stale };
}

Deno.serve(async (request) => {
  const requestId = crypto.randomUUID();
  if (request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const internalSecret = Deno.env.get('DISPATCH_NOTIFICATIONS_SECRET');
  const providedSecret = request.headers.get('x-bloodlink-dispatch-secret') ?? '';
  if (!supabaseUrl || !serviceRoleKey || !internalSecret
    || new TextEncoder().encode(internalSecret).length < 32) {
    safeLog('configuration_missing', { requestId });
    return json({ error: 'Dispatcher is not configured.' }, 500);
  }
  const internalSecretMatch = constantTimeEquals(providedSecret, internalSecret);
  if (!internalSecretMatch) {
    safeLog('request_rejected', {
      requestId,
      internal_secret_match: internalSecretMatch,
    });
    return json({ error: 'Unauthorized.' }, 401);
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: timedFetch },
  });
  const expoAccessToken = Deno.env.get('EXPO_ACCESS_TOKEN') ?? undefined;
  const startedAt = Date.now();

  try {
    const outbox = await processOutboxJobs(supabase, startedAt);

    let deliverySummary = { claimed: 0, eligible: 0, skipped: 0, sent: 0, retried: 0, failed: 0, stale: 0 };
    if (Date.now() - startedAt < MAX_RUN_MS - REQUEST_TIMEOUT_MS * 3) {
      const data = await rpc<unknown>(supabase, 'claim_push_notification_deliveries', {
        p_batch_size: DELIVERY_BATCH_SIZE,
        p_lease_seconds: DELIVERY_LEASE_SECONDS,
        p_token_freshness_days: TOKEN_FRESHNESS_DAYS,
      });
      if (!Array.isArray(data) || !data.every(isDelivery)) throw new Error('delivery_claim_invalid_response');
      deliverySummary = await processDeliveryBatch(supabase, data, startedAt, expoAccessToken);
    }

    let receiptSummary = { claimed: 0, checked: 0, retried: 0, failed: 0, unavailable: 0, stale: 0 };
    if (Date.now() - startedAt < MAX_RUN_MS - REQUEST_TIMEOUT_MS * 3) {
      const data = await rpc<unknown>(supabase, 'claim_push_notification_receipts', {
        p_batch_size: RECEIPT_BATCH_SIZE,
        p_lease_seconds: RECEIPT_LEASE_SECONDS,
      });
      if (!Array.isArray(data) || !data.every(isReceipt)) throw new Error('receipt_claim_invalid_response');
      receiptSummary = await processReceiptBatch(supabase, data, expoAccessToken);
    }

    safeLog('run_completed', {
      requestId,
      jobs: outbox.claimed,
      fanouts: outbox.finalized,
      devices: deliverySummary.claimed,
      tokensEligible: deliverySummary.eligible,
      receipts: receiptSummary.claimed,
      durationMs: Date.now() - startedAt,
    });
    return json({ outbox, deliveries: deliverySummary, receipts: receiptSummary });
  } catch (error) {
    const code = error instanceof Error ? safeErrorCode(error.message, 'worker_failed') : 'worker_failed';
    safeLog('run_failed', { requestId, code, durationMs: Date.now() - startedAt });
    return json({ error: 'Notification processing could not be completed.' }, 503);
  }
});
