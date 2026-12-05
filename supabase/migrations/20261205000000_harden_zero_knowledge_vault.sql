alter table public.app_vaults
  add column if not exists format text,
  add column if not exists algorithm text,
  add column if not exists kdf text,
  add column if not exists kdf_iterations integer,
  add column if not exists password_salt text,
  add column if not exists recovery_salt text,
  add column if not exists wrapped_by_password jsonb,
  add column if not exists wrapped_by_recovery jsonb,
  add column if not exists key_check_v2 jsonb,
  add column if not exists recovery_rotated_at timestamptz,
  add column if not exists revision bigint not null default 1;

alter table public.app_vaults
  alter column salt drop not null,
  alter column key_check drop not null;

alter table public.app_vaults
  drop constraint if exists app_vaults_format_check,
  add constraint app_vaults_format_check check (
    coalesce(
      (format is null and salt is not null and length(salt) between 20 and 64
        and key_check is not null and jsonb_typeof(key_check) = 'object')
      or
      (format = 'frutuoso-envelope-v2'
      and algorithm is not null
      and algorithm = 'AES-256-GCM'
      and kdf is not null
      and kdf = 'PBKDF2-SHA-256'
      and kdf_iterations is not null
      and kdf_iterations = 600000
      and password_salt is not null
      and password_salt ~ '^[A-Za-z0-9+/]{22}==$'
      and recovery_salt is not null
      and recovery_salt ~ '^[A-Za-z0-9+/]{22}==$'
      and wrapped_by_password is not null
      and coalesce(case when jsonb_typeof(wrapped_by_password) = 'object' then
        wrapped_by_password - array['iv', 'ciphertext'] = '{}'::jsonb
        and jsonb_typeof(wrapped_by_password->'iv') = 'string'
        and wrapped_by_password->>'iv' ~ '^[A-Za-z0-9+/]{16}$'
        and jsonb_typeof(wrapped_by_password->'ciphertext') = 'string'
        and wrapped_by_password->>'ciphertext' ~ '^[A-Za-z0-9+/]{64}$'
      else false end, false)
      and wrapped_by_recovery is not null
      and coalesce(case when jsonb_typeof(wrapped_by_recovery) = 'object' then
        wrapped_by_recovery - array['iv', 'ciphertext'] = '{}'::jsonb
        and jsonb_typeof(wrapped_by_recovery->'iv') = 'string'
        and wrapped_by_recovery->>'iv' ~ '^[A-Za-z0-9+/]{16}$'
        and jsonb_typeof(wrapped_by_recovery->'ciphertext') = 'string'
        and wrapped_by_recovery->>'ciphertext' ~ '^[A-Za-z0-9+/]{64}$'
      else false end, false)
      and key_check_v2 is not null
      and coalesce(case when jsonb_typeof(key_check_v2) = 'object' then
        key_check_v2 - array['__frutuoso_crypto', 'format', 'iv', 'ciphertext'] = '{}'::jsonb
        and jsonb_typeof(key_check_v2->'__frutuoso_crypto') = 'number'
        and key_check_v2->'__frutuoso_crypto' = '2'::jsonb
        and jsonb_typeof(key_check_v2->'format') = 'string'
        and key_check_v2->>'format' = 'frutuoso-envelope-v2'
        and jsonb_typeof(key_check_v2->'iv') = 'string'
        and key_check_v2->>'iv' ~ '^[A-Za-z0-9+/]{16}$'
        and jsonb_typeof(key_check_v2->'ciphertext') = 'string'
        and key_check_v2->>'ciphertext' ~ '^[A-Za-z0-9+/]{47}=$'
      else false end, false)
      and revision is not null
      and revision > 0),
      false
    )
  );

alter table public.app_vaults
  drop constraint if exists app_vaults_kdf_check,
  add constraint app_vaults_kdf_check
    check (kdf is null or kdf = 'PBKDF2-SHA-256');

revoke delete on public.app_vaults from authenticated;

revoke update on public.app_vaults from authenticated;
grant update (
  format, algorithm, kdf, kdf_iterations, password_salt, recovery_salt,
  wrapped_by_password, wrapped_by_recovery, key_check_v2,
  recovery_rotated_at, revision
) on public.app_vaults to authenticated;
drop policy if exists "Users can update their own vault" on public.app_vaults;
create policy "Users can update their own vault"
  on public.app_vaults for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
