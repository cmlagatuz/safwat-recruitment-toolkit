-- Safwat Recruitment Toolkit / Supabase foundation
-- Applied to project vmpgfvudnkuxqqwgyorh on 2026-12-17.
-- Intentionally no permissive client RLS policies: the application must switch
-- to Supabase Auth and approved user/client authorization before enabling writes.
-- The existing Firebase RTDB JSON envelope can be imported without dropping
-- unknown legacy case/visa fields. Never seed this table with synthetic data.
create table if not exists public.workspace_snapshots (
  workspace_key text primary key,
  revision bigint not null default 0 check (revision >= 0),
  payload jsonb not null default '{"recruitmentCases":[],"visaRecords":[],"customStages":[]}'::jsonb,
  saved_at timestamptz not null default now(),
  updated_by uuid references auth.users(id),
  constraint workspace_key_valid check (workspace_key ~ '^[a-z0-9_-]{1,64}$'),
  constraint payload_arrays check (
    jsonb_typeof(payload->'recruitmentCases') = 'array'
    and jsonb_typeof(payload->'visaRecords') = 'array'
  )
);
alter table public.workspace_snapshots enable row level security;
create table if not exists public.staff_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  display_name text,
  role text not null default 'viewer' check (role in ('viewer','editor','admin')),
  approval_status text not null default 'pending'
    check (approval_status in ('pending','approved','rejected')),
  disabled boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.staff_profiles enable row level security;
insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('visa-pdfs','visa-pdfs',false,15728640,array['application/pdf'])
on conflict (id) do update set
  public=false,
  file_size_limit=excluded.file_size_limit,
  allowed_mime_types=excluded.allowed_mime_types;
-- Storage has no upload/read grants until authenticated staff policy is verified.
