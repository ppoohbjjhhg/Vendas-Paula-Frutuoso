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
  assert.match(syncSql, /add column if not exists revision/);
  assert.match(syncSql, /operation_id/);
  assert.match(syncSql, /record\.revision = p_expected_revision/);
  assert.match(syncSql, /on conflict \(owner_id, operation_id\) do nothing/);
  assert.doesNotMatch(syncSql, /\btruncate\s+public\.app_records\b/i);
});
