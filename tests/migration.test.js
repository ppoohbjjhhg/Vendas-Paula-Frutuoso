import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

const migrationUrl = new URL(
  '../supabase/migrations/20261204000000_add_zero_knowledge_vault.sql',
  import.meta.url
);

test('vault migration adds owner-isolated metadata without changing existing app records', async () => {
  const sql = await readFile(migrationUrl, 'utf8');

  assert.match(sql, /create table if not exists public\.app_vaults/i);
  assert.match(sql, /enable row level security/i);
  assert.match(sql, /user_id = \(select auth\.uid\(\)\)/i);
  assert.match(sql, /grant select, insert on public\.app_vaults to authenticated/i);
  assert.doesNotMatch(sql, /\b(drop|truncate|delete from|update|insert into)\s+public\.app_records\b/i);
});

test('hardened vault and revision migrations are additive and owner-isolated', async () => {
  const [vaultSql, syncSql] = await Promise.all([
    readFile(new URL('../supabase/migrations/20261205000000_harden_zero_knowledge_vault.sql', import.meta.url), 'utf8'),
    readFile(new URL('../supabase/migrations/20261205010000_add_record_revision_sync.sql', import.meta.url), 'utf8'),
  ]);

  assert.match(vaultSql, /frutuoso-envelope-v2/);
  assert.match(vaultSql, /wrapped_by_recovery/);
  assert.match(vaultSql, /kdf_iterations = 600000/);
  assert.match(vaultSql, /password_salt ~/);
  assert.match(vaultSql, /grant update\s*\([\s\S]*?\)\s*on public\.app_vaults/i);
  assert.match(vaultSql, /user_id = \(select auth\.uid\(\)\)/i);
  assert.match(vaultSql, /coalesce\([\s\S]*?false\s*\)\s*\)/i);
  assert.match(vaultSql, /algorithm is not null[\s\S]*?kdf is not null[\s\S]*?password_salt is not null[\s\S]*?recovery_salt is not null/i);
  assert.match(vaultSql, /wrapped_by_password - array\['iv', 'ciphertext'\] = '\{\}'::jsonb/);
  assert.match(vaultSql, /jsonb_typeof\(wrapped_by_password->'iv'\) = 'string'/);
  assert.match(vaultSql, /jsonb_typeof\(wrapped_by_password->'ciphertext'\) = 'string'/);
  assert.match(vaultSql, /wrapped_by_recovery - array\['iv', 'ciphertext'\] = '\{\}'::jsonb/);
  assert.match(vaultSql, /key_check_v2 - array\['__frutuoso_crypto', 'format', 'iv', 'ciphertext'\] = '\{\}'::jsonb/);
  assert.match(vaultSql, /jsonb_typeof\(key_check_v2->'__frutuoso_crypto'\) = 'number'/);
  assert.match(vaultSql, /key_check_v2->>'format' = 'frutuoso-envelope-v2'/);
  assert.doesNotMatch(vaultSql, /\bjsonb_object_length\s*\(/i);
  assert.match(vaultSql, /format is null and salt is not null[\s\S]*?key_check is not null/);
  assert.match(syncSql, /add column if not exists revision/);
  assert.match(syncSql, /operation_id/);
  assert.match(syncSql, /record\.revision = p_expected_revision/);
  assert.match(syncSql, /on conflict \(owner_id, operation_id\) do nothing/);
  assert.doesNotMatch(syncSql, /\btruncate\s+public\.app_records\b/i);
});

test('record RPC validates required values, AAL2 and the client envelope before replay', async () => {
  const sql = await readFile(
    new URL('../supabase/migrations/20261205010000_add_record_revision_sync.sql', import.meta.url),
    'utf8'
  );

  assert.match(sql, /p_owner_id is null or p_store_name is null or p_record_id is null[\s\S]*?p_payload is null or p_deleted is null or p_updated_at is null/i);
  assert.match(sql, /auth\.jwt\(\)->>'aal'\) is distinct from 'aal2'/i);
  assert.match(sql, /p_payload - array\['__frutuoso_crypto', 'format', 'iv', 'ciphertext'\] <> '\{\}'::jsonb/);
  assert.doesNotMatch(sql, /\bjsonb_object_length\s*\(/i);
  assert.match(sql, /or \(case when jsonb_typeof\(p_payload\) = 'object' then[\s\S]*?else true end\) then/i);
  assert.match(sql, /p_payload->'__frutuoso_crypto' is distinct from '2'::jsonb/);
  assert.match(sql, /p_payload->>'format' is distinct from 'frutuoso-envelope-v2'/);
  assert.match(sql, /p_payload->>'iv' ~ '\^\[A-Za-z0-9\+\/\]\{16\}\$'/);
  assert.match(sql, /char_length\(p_payload->>'ciphertext'\) < 24/);
  assert.match(sql, /expected_revision is distinct from p_expected_revision[\s\S]*?v_existing_payload is distinct from p_payload[\s\S]*?v_existing_deleted is distinct from p_deleted[\s\S]*?v_existing_updated_at is distinct from p_updated_at/i);
  assert.match(sql, /result_status = 'conflict'/);
  assert.doesNotMatch(sql, /revoke insert, update on public\.app_records/i);
});

test('restrictive RLS also protects storage and direct deletes', async () => {
  const sql = await readFile(
    new URL('../supabase/migrations/20261205010000_add_record_revision_sync.sql', import.meta.url),
    'utf8'
  );

  assert.match(sql, /on public\.app_records as restrictive for all/i);
  assert.match(sql, /on public\.app_vaults as restrictive for all/i);
  assert.match(sql, /on storage\.objects as restrictive for all/i);
  assert.match(sql, /create policy "Paula can delete own note images"[\s\S]*?app_security_requires_aal2\(\)/i);
  assert.match(sql, /revoke delete on public\.app_records from anon, authenticated, public/i);
});

test('legacy direct-write privileges are revoked only in the deferred rollout migration', async () => {
  const sql = await readFile(
    new URL('../supabase/migrations/20261205020000_revoke_legacy_app_record_writes.sql', import.meta.url),
    'utf8'
  );

  assert.match(sql, /only after every production client has switched to the RPC/i);
  assert.match(sql, /revoke insert, update on public\.app_records/i);
  assert.match(sql, /revoke delete on public\.app_records/i);
});
