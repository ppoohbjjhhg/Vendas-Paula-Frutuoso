create table if not exists public.app_records (
  owner_id uuid not null references auth.users (id) on delete cascade,
  store_name text not null check (store_name in ('clients', 'products', 'sales', 'payments', 'activities', 'notes')),
  record_id text not null,
  payload jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  deleted boolean not null default false,
  primary key (owner_id, store_name, record_id)
);

alter table public.app_records enable row level security;
grant usage on schema public to authenticated;
grant select, insert, update on public.app_records to authenticated;

drop policy if exists "Users can read their own app records" on public.app_records;
create policy "Users can read their own app records"
  on public.app_records for select to authenticated
  using (owner_id = (select auth.uid()));

drop policy if exists "Users can insert their own app records" on public.app_records;
create policy "Users can insert their own app records"
  on public.app_records for insert to authenticated
  with check (owner_id = (select auth.uid()));

drop policy if exists "Users can update their own app records" on public.app_records;
create policy "Users can update their own app records"
  on public.app_records for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

insert into storage.buckets (id, name, public)
values ('note-images', 'note-images', false)
on conflict (id) do update set public = false;

drop policy if exists "Paula can read own note images" on storage.objects;
create policy "Paula can read own note images"
  on storage.objects for select to authenticated
  using (bucket_id = 'note-images' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "Paula can upload own note images" on storage.objects;
create policy "Paula can upload own note images"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'note-images' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "Paula can update own note images" on storage.objects;
create policy "Paula can update own note images"
  on storage.objects for update to authenticated
  using (bucket_id = 'note-images' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'note-images' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "Paula can delete own note images" on storage.objects;
create policy "Paula can delete own note images"
  on storage.objects for delete to authenticated
  using (bucket_id = 'note-images' and (storage.foldername(name))[1] = (select auth.uid())::text);
