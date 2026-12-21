-- Ensure service_role can manage per-project API keys (fixes "permission denied for table project_api_keys").
-- Run this migration in your Supabase SQL Editor or via Supabase CLI.

revoke all on table public.project_api_keys from public, anon, authenticated;
grant select, insert, update, delete on table public.project_api_keys to service_role;
