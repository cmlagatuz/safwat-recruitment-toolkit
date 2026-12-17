-- Cover the candidate identity creator FK without adding a second table.
create index if not exists candidate_profiles_created_by_fk_idx
on public.candidate_profiles(created_by)
where created_by is not null;