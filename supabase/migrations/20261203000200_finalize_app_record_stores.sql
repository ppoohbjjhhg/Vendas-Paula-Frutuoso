alter table public.app_records
  drop constraint if exists app_records_store_name_check;

alter table public.app_records
  add constraint app_records_store_name_check
  check (store_name in (
    'clients',
    'products',
    'sales',
    'payments',
    'activities',
    'notes',
    'expense_sheets',
    'service_records',
    'profiles',
    'cash_entries',
    'investments'
  ));
