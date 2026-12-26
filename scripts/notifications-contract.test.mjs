import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const read = path => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('notification rows are isolated and read-only state is narrowly writable', async () => {
  const sql = await read('supabase/migrations/20261017000100_bloodlink_core.sql');
  assert.match(sql, /create policy notifications_read_self[\s\S]*?user_id\s*=\s*\(select auth\.uid\(\)\)/i);
  assert.match(sql, /grant update\s*\(read_at\)\s*on public\.notifications to authenticated/i);
  assert.match(sql, /create policy notifications_update_self[\s\S]*?user_id\s*=\s*\(select auth\.uid\(\)\)/i);
  assert.match(sql, /revoke delete on public\.notifications from authenticated/i);
});

test('request and status notifications are written by the authorized transaction RPCs', async () => {
  const core = await read('supabase/migrations/20261017000100_bloodlink_core.sql');
  const workflows = await read('supabase/migrations/20261019000100_bloodlink_core_workflows.sql');
  const requestMigration = await read('supabase/migrations/20261019000300_admin_dashboard_hospital_management.sql');
  assert.match(core, /function public\.respond_to_blood_request[\s\S]*?update public\.blood_requests[\s\S]*?insert into public\.request_status_history[\s\S]*?insert into public\.notifications[\s\S]*?end;\s*\$\$/i);
  assert.match(core, /function public\.complete_blood_request[\s\S]*?update public\.blood_requests[\s\S]*?insert into public\.request_status_history[\s\S]*?insert into public\.notifications[\s\S]*?end;\s*\$\$/i);
  assert.match(core, /function public\.cancel_blood_request[\s\S]*?update public\.blood_requests[\s\S]*?insert into public\.request_status_history[\s\S]*?insert into public\.notifications[\s\S]*?end;\s*\$\$/i);
  assert.match(workflows, /function public\.decline_accepted_blood_request[\s\S]*?update public\.blood_requests[\s\S]*?insert into public\.notifications[\s\S]*?end;\s*\$\$/i);
  assert.match(requestMigration, /function public\.create_blood_request[\s\S]*?access_state\s*=\s*'active'[\s\S]*?for share[\s\S]*?insert into public\.notifications/i);
});

test('notification inserts enqueue one durable outbox job and workers claim safely', async () => {
  const sql = await read('supabase/migrations/20261020000200_push_notification_outbox.sql');
  assert.match(sql, /notification_id\s+uuid\s+not null unique/i);
  assert.match(sql, /after insert on public\.notifications/i);
  assert.match(sql, /for update(?: of [a-z]+)? skip locked/i);
  assert.match(sql, /claim_push_notification_jobs/i);
  assert.match(sql, /service_role/i);
  assert.match(sql, /from public, anon, authenticated, service_role/i);
});

test('per-device delivery tracks tickets and receipts without duplicate accepted sends', async () => {
  const sql = await read('supabase/migrations/20261020000300_push_notification_deliveries.sql');
  assert.match(sql, /for update(?: of [a-z]+)? skip locked/i);
  assert.match(sql, /lease_token/i);
  assert.match(sql, /expo_ticket_id/i);
  assert.match(sql, /receipt/i);
  assert.match(sql, /service_role/i);
  assert.match(sql, /authenticated/i);
});

test('dispatcher authenticates internally and uses receipt and invalid-token paths', async () => {
  const edge = await read('supabase/functions/dispatch-notifications/index.ts');
  assert.match(edge, /DISPATCH_NOTIFICATIONS_SECRET/);
  assert.match(edge, /x-bloodlink-dispatch-secret/i);
  assert.match(edge, /claim_push_notification_jobs/);
  assert.match(edge, /claim_push_notification_deliveries/);
  assert.match(edge, /receipt/i);
  assert.match(edge, /DeviceNotRegistered/);
  assert.doesNotMatch(edge, /console\.(?:log|error|warn)\([^\n]*(?:token|authorization|notification\.body)/i);
});

test('client notification channel is user-filtered and reconnects refetch durable state', async () => {
  const api = await read('src/services/bloodlinkApi.ts');
  const context = await read('src/context/AppDataContext.tsx');
  assert.match(api, /table:\s*'notifications',\s*filter:\s*`user_id=eq\.\$\{userId\}`/);
  assert.match(api, /channel\(`bloodlink-patient-requests-\$\{userId\}`\)/);
  assert.match(context, /status === 'SUBSCRIBED'[\s\S]*?refreshNotificationsRef\.current\(\)/);
  assert.match(context, /addNotificationReceivedListener/);
  assert.match(context, /setNotificationError\(null\)/);
  assert.match(context, /returnedToForeground[\s\S]*?refreshRef\.current\(\)/);
});

test('push tap uses the current user notification row and role-specific destinations', async () => {
  const layout = await read('app/_layout.tsx');
  const api = await read('src/services/bloodlinkApi.ts');
  assert.match(api, /getNotificationNavigationTarget[\s\S]*?\.eq\('id', notificationId\)[\s\S]*?\.maybeSingle\(\)/);
  assert.match(layout, /getNotificationNavigationTarget\(notificationId\)/);
  assert.match(layout, /role === 'patient' \? '\/\(patient\)\/notifications' : '\/\(hospital\)\/notifications'/);
  assert.match(layout, /role === 'patient'[\s\S]*?\(patient\)\/request\/\[id\][\s\S]*?\(hospital\)\/request\/\[id\]/);
  assert.doesNotMatch(layout, /const relatedRequestId = data\?\.relatedRequestId/);
});
