alter table public.app_records
  add column if not exists revision bigint not null default 1,
  add column if not exists operation_id text,
  add column if not exists confirmed_at timestamptz;

create index if not exists app_records_owner_cursor_idx
  on public.app_records (owner_id, updated_at, record_id);

alter table public.app_records
  drop constraint if exists app_records_operation_id_check,
  add constraint app_records_operation_id_check
    check (operation_id is null or char_length(operation_id) between 16 and 128);

create table if not exists public.app_record_operations (
  owner_id uuid not null references auth.users (id) on delete cascade,
  operation_id text not null,
  store_name text not null,
  record_id text not null,
  result_revision bigint,
  created_at timestamptz not null default now(),
  primary key (owner_id, operation_id),
  check (char_length(operation_id) between 16 and 128),
  check (store_name in (
    'clients', 'products', 'sales', 'payments', 'activities', 'notes',
    'expense_sheets', 'service_records', 'profiles', 'cash_entries', 'investments'
  ))
);

alter table public.app_record_operations enable row level security;
revoke all on public.app_record_operations from anon, authenticated, public;

create table if not exists public.app_auth_policy (
  singleton boolean primary key default true check (singleton),
  require_aal2 boolean not null default false
);
insert into public.app_auth_policy (singleton, require_aal2)
values (true, false)
on conflict (singleton) do nothing;
alter table public.app_auth_policy enable row level security;
revoke all on public.app_auth_policy from anon, authenticated, public;

create or replace function public.app_security_requires_aal2()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select policy.require_aal2
    from public.app_auth_policy as policy
    where policy.singleton = true
  ), false);
$$;
revoke all on function public.app_security_requires_aal2() from public, anon;
grant execute on function public.app_security_requires_aal2() to authenticated;

drop policy if exists "Users can read their own app records" on public.app_records;
create policy "Users can read their own app records"
  on public.app_records for select to authenticated
  using (
    owner_id = (select auth.uid())
    and (not (select public.app_security_requires_aal2()) or (select auth.jwt()->>'aal') = 'aal2')
  );
drop policy if exists "Users can insert their own app records" on public.app_records;
create policy "Users can insert their own app records"
  on public.app_records for insert to authenticated
  with check (
    owner_id = (select auth.uid())
    and (not (select public.app_security_requires_aal2()) or (select auth.jwt()->>'aal') = 'aal2')
  );
drop policy if exists "Users can update their own app records" on public.app_records;
create policy "Users can update their own app records"
  on public.app_records for update to authenticated
  using (
    owner_id = (select auth.uid())
    and (not (select public.app_security_requires_aal2()) or (select auth.jwt()->>'aal') = 'aal2')
  )
  with check (
    owner_id = (select auth.uid())
    and (not (select public.app_security_requires_aal2()) or (select auth.jwt()->>'aal') = 'aal2')
  );

drop policy if exists "Users can read their own vault" on public.app_vaults;
create policy "Users can read their own vault"
  on public.app_vaults for select to authenticated
  using (
    user_id = (select auth.uid())
    and (not (select public.app_security_requires_aal2()) or (select auth.jwt()->>'aal') = 'aal2')
  );
drop policy if exists "Users can create their own vault" on public.app_vaults;
create policy "Users can create their own vault"
  on public.app_vaults for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and (not (select public.app_security_requires_aal2()) or (select auth.jwt()->>'aal') = 'aal2')
  );
drop policy if exists "Users can update their own vault" on public.app_vaults;
create policy "Users can update their own vault"
  on public.app_vaults for update to authenticated
  using (
    user_id = (select auth.uid())
    and (not (select public.app_security_requires_aal2()) or (select auth.jwt()->>'aal') = 'aal2')
  )
  with check (
    user_id = (select auth.uid())
    and (not (select public.app_security_requires_aal2()) or (select auth.jwt()->>'aal') = 'aal2')
  );

create or replace function public.apply_app_record_operation(
  p_owner_id uuid,
  p_store_name text,
  p_record_id text,
  p_expected_revision bigint,
  p_operation_id text,
  p_payload jsonb,
  p_deleted boolean,
  p_updated_at timestamptz
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_revision bigint;
  v_reserved text;
  v_existing_store text;
  v_existing_record text;
  v_existing_revision bigint;
begin
  if auth.uid() is null or auth.uid() <> p_owner_id then
    raise insufficient_privilege using message = 'owner mismatch';
  end if;
  if public.app_security_requires_aal2() and auth.jwt()->>'aal' <> 'aal2' then
    raise insufficient_privilege using message = 'aal2 required';
  end if;
  if p_store_name not in (
    'clients', 'products', 'sales', 'payments', 'activities', 'notes',
    'expense_sheets', 'service_records', 'profiles', 'cash_entries', 'investments'
  ) or p_record_id is null or char_length(p_record_id) not between 1 and 200
    or p_operation_id is null or char_length(p_operation_id) not between 16 and 128
    or p_expected_revision is null or p_expected_revision < 0
    or jsonb_typeof(p_payload) <> 'object' or p_updated_at is null then
    raise invalid_parameter_value using message = 'invalid record operation';
  end if;

  insert into public.app_record_operations (owner_id, operation_id, store_name, record_id)
  values (p_owner_id, p_operation_id, p_store_name, p_record_id)
  on conflict (owner_id, operation_id) do nothing
  returning operation_id into v_reserved;

  if v_reserved is null then
    select op.store_name, op.record_id, op.result_revision
      into v_existing_store, v_existing_record, v_revision
      from public.app_record_operations as op
      where op.owner_id = p_owner_id and op.operation_id = p_operation_id;
    if v_existing_store <> p_store_name or v_existing_record <> p_record_id then
      raise invalid_parameter_value using message = 'operation id reused for a different record';
    end if;
    return jsonb_build_object('status', 'applied', 'revision', v_revision, 'replayed', true);
  end if;

  if p_expected_revision = 0 then
    insert into public.app_records (
      owner_id, store_name, record_id, payload, updated_at, deleted, revision, operation_id
    ) values (
      p_owner_id, p_store_name, p_record_id, p_payload, p_updated_at, p_deleted, 1, p_operation_id
    )
    on conflict (owner_id, store_name, record_id) do nothing
    returning revision into v_revision;
  else
    update public.app_records as record
       set payload = p_payload,
           updated_at = p_updated_at,
           deleted = p_deleted,
           revision = record.revision + 1,
           operation_id = p_operation_id
     where record.owner_id = p_owner_id
       and record.store_name = p_store_name
       and record.record_id = p_record_id
       and record.revision = p_expected_revision
    returning record.revision into v_revision;
  end if;

  if v_revision is null then
    delete from public.app_record_operations as op
      where op.owner_id = p_owner_id and op.operation_id = p_operation_id;
    select record.revision into v_existing_revision
      from public.app_records as record
      where record.owner_id = p_owner_id
        and record.store_name = p_store_name
        and record.record_id = p_record_id;
    return jsonb_build_object('status', 'conflict', 'revision', v_existing_revision);
  end if;

  update public.app_record_operations as op
     set result_revision = v_revision
   where op.owner_id = p_owner_id and op.operation_id = p_operation_id;
  return jsonb_build_object('status', 'applied', 'revision', v_revision, 'replayed', false);
end;
$$;

revoke all on function public.apply_app_record_operation(uuid, text, text, bigint, text, jsonb, boolean, timestamptz) from public, anon;
grant execute on function public.apply_app_record_operation(uuid, text, text, bigint, text, jsonb, boolean, timestamptz) to authenticated;
revoke insert, update on public.app_records from anon, authenticated, public;
grant select on public.app_records to authenticated;
