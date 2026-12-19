-- Supabase's PostgREST authenticated role still enforces 8 seconds at
-- the outer request even when a function defines 30 seconds. Live browser
-- logs confirmed error 57014 after the function-only change.
-- Bound authenticated API requests to 30s, below the provider's 60s cap.
-- This changes neither RLS, approvals, privilege grants nor data.
-- The 30s ceiling is intentional; follow up by profiling/optimizing RLS.
alter role authenticated set statement_timeout = '30s';
notify pgrst, 'reload config';
