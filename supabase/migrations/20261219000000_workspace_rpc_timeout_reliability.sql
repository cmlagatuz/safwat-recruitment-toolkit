-- Safwat R-05/R-01 DB timeout reliability, December 19, 2026.
-- Supabase authenticated has an 8-second statement limit; the full workspace
-- RPC occasionally reaches that limit on the Free project's shared compute.
-- Increase ONLY the two existing guarded workspace entrypoints, never the
-- authenticated role globally. Retain their SECURITY INVOKER mode,
-- authorization/RLS checks, and CAS enforcement unchanged.
-- Maximum 30 seconds (below the 60-second Data API limit). No data writes.
alter function public.safwat_workspace_load()
  set statement_timeout to '30s';
alter function public.safwat_workspace_save(bigint, jsonb)
  set statement_timeout to '30s';
