create table if not exists public.app_vaults (
  user_id uuid primary key references auth.users (id) on delete cascade,
  salt text not null,
  key_check jsonb not null,
  created_at timestamptz not null default now()
);

alter table public.app_vaults enable row level security;

grant usage on schema public to authenticated;
revoke all on public.app_vaults from anon, public;
grant select, insert on public.app_vaults to authenticated;

drop policy if exists "Users can read their own vault" on public.app_vaults;
create policy "Users can read their own vault"
  on public.app_vaults for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "Users can create their own vault" on public.app_vaults;
create policy "Users can create their own vault"
  on public.app_vaults for insert to authenticated
  with check (user_id = (select auth.uid()));
