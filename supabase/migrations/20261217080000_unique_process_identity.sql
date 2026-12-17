-- Prevent an ambiguous "exact process" match during administrator identity correction.
-- The real exported data has no collisions on (client, case_id, createdAt).
create unique index if not exists recruitment_cases_unique_source_process_idx
on public.recruitment_cases(client,case_id,(data->>'createdAt'));