-- Humanize Workspace — Initial Schema, RLS Policies, Storage Bucket, and Usage RPCs
-- Version: 20261230000001
-- Notes:
--   - Every user-owned table has RLS enabled and scoped strictly to auth.uid() = user_id.
--   - Clients cannot directly mutate usage_balances or usage_transactions.
--   - Usage reservations/settlements/releases run atomically inside SECURITY DEFINER RPCs
--     locked with SELECT ... FOR UPDATE and guarded by idempotency keys.

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------------------
-- Helper trigger function for updated_at
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 1. profiles
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  display_name text,
  plan_tier text not null default 'free' check (plan_tier in ('free', 'starter', 'pro')),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 2. user_preferences
-- ---------------------------------------------------------------------------
create table if not exists public.user_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  default_rewrite_level text not null default 'balanced'
    check (default_rewrite_level in ('quality', 'balanced', 'max')),
  default_writing_level text not null default 'default'
    check (default_writing_level in ('default', 'easy', 'fairly_easy', 'fairly_difficult', 'very_difficult')),
  default_tone text not null default 'natural'
    check (default_tone in ('natural', 'academic', 'professional', 'conversational', 'formal', 'simple', 'persuasive')),
  default_language text not null default 'en'
    check (default_language in ('en', 'es', 'fr', 'pt', 'de', 'it', 'pl', 'uk')),
  custom_style_enabled boolean not null default false,
  custom_style_sample text not null default '' check (char_length(custom_style_sample) <= 12000),
  auto_save_history boolean not null default true,
  retention_days integer not null default 90 check (retention_days in (7, 30, 90, 365)),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create trigger user_preferences_set_updated_at
  before update on public.user_preferences
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 3. writing_projects
-- ---------------------------------------------------------------------------
create table if not exists public.writing_projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  tool text not null check (tool in ('humanizer', 'paraphraser')),
  mode text not null,
  title text not null check (char_length(title) between 1 and 160),
  source_text text not null check (char_length(source_text) between 1 and 25000),
  output_text text not null check (char_length(output_text) between 1 and 40000),
  source_word_count integer not null check (source_word_count >= 0),
  output_word_count integer not null check (output_word_count >= 0),
  settings jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists writing_projects_user_created_idx
  on public.writing_projects (user_id, created_at desc);

create trigger writing_projects_set_updated_at
  before update on public.writing_projects
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 4. processing_jobs
-- ---------------------------------------------------------------------------
create table if not exists public.processing_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  idempotency_key text not null,
  tool text not null check (tool in ('humanizer', 'paraphraser')),
  mode text not null,
  status text not null default 'reserved'
    check (status in ('reserved', 'processing', 'succeeded', 'failed', 'released')),
  reserved_words integer not null check (reserved_words > 0),
  settled_words integer not null default 0 check (settled_words >= 0),
  provider text,
  model text,
  error_code text,
  latency_ms integer check (latency_ms is null or latency_ms >= 0),
  settings jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc', now()),
  completed_at timestamptz,
  unique (user_id, idempotency_key)
);

create index if not exists processing_jobs_user_created_idx
  on public.processing_jobs (user_id, created_at desc);

-- ---------------------------------------------------------------------------
-- 5. processing_results
--    Note: stored only when user opts in to saving history or requests persistence.
-- ---------------------------------------------------------------------------
create table if not exists public.processing_results (
  id uuid primary key default gen_random_uuid(),
  job_id uuid references public.processing_jobs(id) on delete set null,
  project_id uuid references public.writing_projects(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  tool text not null check (tool in ('humanizer', 'paraphraser')),
  mode text not null,
  output_text text not null check (char_length(output_text) <= 40000),
  output_word_count integer not null check (output_word_count >= 0),
  settings jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists processing_results_user_created_idx
  on public.processing_results (user_id, created_at desc);

-- ---------------------------------------------------------------------------
-- 6. usage_balances (monthly allowance per user; server-managed only)
-- ---------------------------------------------------------------------------
create table if not exists public.usage_balances (
  user_id uuid primary key references auth.users(id) on delete cascade,
  period_start timestamptz not null default date_trunc('month', timezone('utc', now())),
  period_end timestamptz not null default (date_trunc('month', timezone('utc', now())) + interval '1 month'),
  monthly_allowance integer not null default 10000 check (monthly_allowance >= 0),
  used_words integer not null default 0 check (used_words >= 0),
  reserved_words integer not null default 0 check (reserved_words >= 0),
  updated_at timestamptz not null default timezone('utc', now())
);

create trigger usage_balances_set_updated_at
  before update on public.usage_balances
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 7. usage_transactions (immutable audit ledger; server-managed only)
-- ---------------------------------------------------------------------------
create table if not exists public.usage_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  job_id uuid references public.processing_jobs(id) on delete set null,
  tx_type text not null check (tx_type in ('grant', 'reserve', 'settle', 'release', 'reset')),
  words_delta integer not null,
  tool text check (tool is null or tool in ('humanizer', 'paraphraser')),
  mode text,
  note text,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists usage_transactions_user_created_idx
  on public.usage_transactions (user_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Bootstrap new users with profile, preferences, and monthly usage balance
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, display_name)
  values (
    new.id,
    new.email,
    coalesce(nullif(new.raw_user_meta_data ->> 'display_name', ''), split_part(coalesce(new.email, 'user'), '@', 1))
  )
  on conflict (id) do nothing;

  insert into public.user_preferences (user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  insert into public.usage_balances (user_id, monthly_allowance)
  values (new.id, 10000)
  on conflict (user_id) do nothing;

  insert into public.usage_transactions (user_id, tx_type, words_delta, note)
  values (new.id, 'grant', 10000, 'Initial monthly free allowance');

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Atomic, concurrency-safe usage RPCs (service_role only)
-- ---------------------------------------------------------------------------
create or replace function public.reserve_usage_words(
  p_user_id uuid,
  p_idempotency_key text,
  p_tool text,
  p_mode text,
  p_words integer,
  p_settings jsonb default '{}'::jsonb,
  p_default_allowance integer default 10000
)
returns table (
  job_id uuid,
  status text,
  already_existed boolean,
  remaining_words integer,
  monthly_allowance integer,
  used_words integer,
  reserved_words integer
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_balance public.usage_balances%rowtype;
  v_existing public.processing_jobs%rowtype;
  v_now timestamptz := timezone('utc', now());
  v_new_job_id uuid;
  v_available integer;
begin
  if p_words is null or p_words <= 0 then
    raise exception 'INVALID_WORD_COUNT';
  end if;

  -- Check idempotency first
  select * into v_existing
  from public.processing_jobs
  where user_id = p_user_id and idempotency_key = p_idempotency_key;

  if found then
    select * into v_balance from public.usage_balances where user_id = p_user_id;
    return query select
      v_existing.id,
      v_existing.status,
      true,
      greatest(0, coalesce(v_balance.monthly_allowance, 0) - coalesce(v_balance.used_words, 0) - coalesce(v_balance.reserved_words, 0)),
      coalesce(v_balance.monthly_allowance, 0),
      coalesce(v_balance.used_words, 0),
      coalesce(v_balance.reserved_words, 0);
    return;
  end if;

  -- Ensure balance row exists and lock it
  insert into public.usage_balances (user_id, monthly_allowance)
  values (p_user_id, p_default_allowance)
  on conflict (user_id) do nothing;

  select * into v_balance
  from public.usage_balances
  where user_id = p_user_id
  for update;

  -- Roll over monthly period if expired
  if v_now >= v_balance.period_end then
    update public.usage_balances
    set
      period_start = date_trunc('month', v_now),
      period_end = date_trunc('month', v_now) + interval '1 month',
      used_words = 0,
      reserved_words = 0
    where user_id = p_user_id
    returning * into v_balance;

    insert into public.usage_transactions (user_id, tx_type, words_delta, note)
    values (p_user_id, 'reset', v_balance.monthly_allowance, 'Monthly allowance reset');
  end if;

  v_available := v_balance.monthly_allowance - v_balance.used_words - v_balance.reserved_words;
  if v_available < p_words then
    raise exception 'INSUFFICIENT_ALLOWANCE';
  end if;

  insert into public.processing_jobs (
    user_id, idempotency_key, tool, mode, status, reserved_words, settings
  ) values (
    p_user_id, p_idempotency_key, p_tool, p_mode, 'reserved', p_words, coalesce(p_settings, '{}'::jsonb)
  )
  returning id into v_new_job_id;

  update public.usage_balances
  set reserved_words = reserved_words + p_words
  where user_id = p_user_id
  returning * into v_balance;

  insert into public.usage_transactions (user_id, job_id, tx_type, words_delta, tool, mode, note)
  values (p_user_id, v_new_job_id, 'reserve', -p_words, p_tool, p_mode, 'Reserved words prior to AI processing');

  return query select
    v_new_job_id,
    'reserved'::text,
    false,
    greatest(0, v_balance.monthly_allowance - v_balance.used_words - v_balance.reserved_words),
    v_balance.monthly_allowance,
    v_balance.used_words,
    v_balance.reserved_words;
end;
$$;

create or replace function public.settle_usage_words(
  p_job_id uuid,
  p_user_id uuid,
  p_actual_words integer,
  p_provider text,
  p_model text,
  p_latency_ms integer
)
returns table (
  remaining_words integer,
  monthly_allowance integer,
  used_words integer,
  reserved_words integer
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_job public.processing_jobs%rowtype;
  v_balance public.usage_balances%rowtype;
  v_settle integer;
begin
  select * into v_job
  from public.processing_jobs
  where id = p_job_id and user_id = p_user_id
  for update;

  if not found then
    raise exception 'JOB_NOT_FOUND';
  end if;

  if v_job.status in ('succeeded', 'released') then
    select * into v_balance from public.usage_balances where user_id = p_user_id;
    return query select
      greatest(0, v_balance.monthly_allowance - v_balance.used_words - v_balance.reserved_words),
      v_balance.monthly_allowance,
      v_balance.used_words,
      v_balance.reserved_words;
    return;
  end if;

  v_settle := least(v_job.reserved_words, greatest(0, coalesce(p_actual_words, v_job.reserved_words)));

  select * into v_balance
  from public.usage_balances
  where user_id = p_user_id
  for update;

  update public.usage_balances
  set
    reserved_words = greatest(0, reserved_words - v_job.reserved_words),
    used_words = used_words + v_settle
  where user_id = p_user_id
  returning * into v_balance;

  update public.processing_jobs
  set
    status = 'succeeded',
    settled_words = v_settle,
    provider = p_provider,
    model = p_model,
    latency_ms = p_latency_ms,
    completed_at = timezone('utc', now())
  where id = p_job_id;

  insert into public.usage_transactions (user_id, job_id, tx_type, words_delta, tool, mode, note)
  values (p_user_id, p_job_id, 'settle', (v_job.reserved_words - v_settle), v_job.tool, v_job.mode, 'Settled after successful AI processing');

  return query select
    greatest(0, v_balance.monthly_allowance - v_balance.used_words - v_balance.reserved_words),
    v_balance.monthly_allowance,
    v_balance.used_words,
    v_balance.reserved_words;
end;
$$;

create or replace function public.release_usage_words(
  p_job_id uuid,
  p_user_id uuid,
  p_error_code text,
  p_latency_ms integer default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_job public.processing_jobs%rowtype;
begin
  select * into v_job
  from public.processing_jobs
  where id = p_job_id and user_id = p_user_id
  for update;

  if not found or v_job.status in ('succeeded', 'released') then
    return;
  end if;

  update public.usage_balances
  set reserved_words = greatest(0, reserved_words - v_job.reserved_words)
  where user_id = p_user_id;

  update public.processing_jobs
  set
    status = 'released',
    error_code = p_error_code,
    latency_ms = p_latency_ms,
    completed_at = timezone('utc', now())
  where id = p_job_id;

  insert into public.usage_transactions (user_id, job_id, tx_type, words_delta, tool, mode, note)
  values (p_user_id, p_job_id, 'release', v_job.reserved_words, v_job.tool, v_job.mode, coalesce(p_error_code, 'Released after processing failure'));
end;
$$;

-- Restrict RPC execution strictly to service_role
revoke all on function public.reserve_usage_words(uuid, text, text, text, integer, jsonb, integer) from public, anon, authenticated;
grant execute on function public.reserve_usage_words(uuid, text, text, text, integer, jsonb, integer) to service_role;

revoke all on function public.settle_usage_words(uuid, uuid, integer, text, text, integer) from public, anon, authenticated;
grant execute on function public.settle_usage_words(uuid, uuid, integer, text, text, integer) to service_role;

revoke all on function public.release_usage_words(uuid, uuid, text, integer) from public, anon, authenticated;
grant execute on function public.release_usage_words(uuid, uuid, text, integer) to service_role;

-- ---------------------------------------------------------------------------
-- Row Level Security (ALL user-owned tables)
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.user_preferences enable row level security;
alter table public.writing_projects enable row level security;
alter table public.processing_jobs enable row level security;
alter table public.processing_results enable row level security;
alter table public.usage_balances enable row level security;
alter table public.usage_transactions enable row level security;

-- profiles
create policy "profiles_select_own" on public.profiles
  for select using (auth.uid() = id);
create policy "profiles_update_own" on public.profiles
  for update using (auth.uid() = id) with check (auth.uid() = id);

-- user_preferences
create policy "prefs_select_own" on public.user_preferences
  for select using (auth.uid() = user_id);
create policy "prefs_insert_own" on public.user_preferences
  for insert with check (auth.uid() = user_id);
create policy "prefs_update_own" on public.user_preferences
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- writing_projects
create policy "projects_select_own" on public.writing_projects
  for select using (auth.uid() = user_id);
create policy "projects_insert_own" on public.writing_projects
  for insert with check (auth.uid() = user_id);
create policy "projects_update_own" on public.writing_projects
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "projects_delete_own" on public.writing_projects
  for delete using (auth.uid() = user_id);

-- processing_jobs (read-only for owner; mutated only via Edge Functions/service_role)
create policy "jobs_select_own" on public.processing_jobs
  for select using (auth.uid() = user_id);

-- processing_results (owner can read/delete)
create policy "results_select_own" on public.processing_results
  for select using (auth.uid() = user_id);
create policy "results_delete_own" on public.processing_results
  for delete using (auth.uid() = user_id);

-- usage_balances (read-only for owner; NO client insert/update/delete!)
create policy "balances_select_own" on public.usage_balances
  for select using (auth.uid() = user_id);

-- usage_transactions (read-only audit ledger for owner; NO client mutations!)
create policy "transactions_select_own" on public.usage_transactions
  for select using (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- Private Storage Bucket for future document uploads (.txt, .docx, .pdf)
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'documents',
  'documents',
  false,
  10485760,
  array[
    'text/plain',
    'text/markdown',
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ]
)
on conflict (id) do nothing;

create policy "documents_select_own" on storage.objects
  for select using (bucket_id = 'documents' and auth.uid()::text = (storage.foldername(name))[1]);
create policy "documents_insert_own" on storage.objects
  for insert with check (bucket_id = 'documents' and auth.uid()::text = (storage.foldername(name))[1]);
create policy "documents_delete_own" on storage.objects
  for delete using (bucket_id = 'documents' and auth.uid()::text = (storage.foldername(name))[1]);
