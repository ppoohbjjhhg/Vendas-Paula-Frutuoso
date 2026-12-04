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
