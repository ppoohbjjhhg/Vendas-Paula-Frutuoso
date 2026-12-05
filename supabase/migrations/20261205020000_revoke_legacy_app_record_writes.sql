-- Apply only after every production client has switched to the RPC and queued writes have drained.
revoke insert, update on public.app_records from anon, authenticated, public;
revoke delete on public.app_records from anon, authenticated, public;
