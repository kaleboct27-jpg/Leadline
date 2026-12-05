-- LeadLine database. Run this once in Supabase: SQL Editor -> New query -> paste -> Run.

-- 1) Subscription status (written only by the server via the service-role key; drivers can read their own).
create table if not exists public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  stripe_customer_id text unique,
  stripe_subscription_id text,
  status text not null default 'none',
  current_period_end timestamptz,
  updated_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
drop policy if exists "read own profile" on public.profiles;
create policy "read own profile" on public.profiles for select using (auth.uid() = user_id);

-- 2) What Holo remembers about each driver, including her personality for that driver.
create table if not exists public.holo_memory (
  user_id uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.holo_memory enable row level security;
drop policy if exists "own memory read" on public.holo_memory;
drop policy if exists "own memory insert" on public.holo_memory;
drop policy if exists "own memory update" on public.holo_memory;
drop policy if exists "own memory delete" on public.holo_memory;
create policy "own memory read" on public.holo_memory for select using (auth.uid() = user_id);
create policy "own memory insert" on public.holo_memory for insert with check (auth.uid() = user_id);
create policy "own memory update" on public.holo_memory for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "own memory delete" on public.holo_memory for delete using (auth.uid() = user_id);

-- 3) Daily usage counters that cap what each driver can cost you. Server only (no policies = no direct access).
create table if not exists public.usage (
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null default (now() at time zone 'utc')::date,
  ai_calls int not null default 0,
  tts_chars int not null default 0,
  primary key (user_id, day)
);
alter table public.usage enable row level security;

-- Atomically add to today's counters. Returns true if the driver is still within their limits.
create or replace function public.bump_usage(p_user uuid, p_ai int, p_tts int, p_ai_limit int, p_tts_limit int)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  d date := (now() at time zone 'utc')::date;
  a int;
  t int;
begin
  insert into public.usage(user_id, day) values (p_user, d) on conflict do nothing;
  select ai_calls, tts_chars into a, t from public.usage where user_id = p_user and day = d for update;
  if a + p_ai > p_ai_limit or t + p_tts > p_tts_limit then
    return false;
  end if;
  update public.usage set ai_calls = a + p_ai, tts_chars = t + p_tts where user_id = p_user and day = d;
  return true;
end;
$$;
revoke all on function public.bump_usage(uuid, int, int, int, int) from public, anon, authenticated;
grant execute on function public.bump_usage(uuid, int, int, int, int) to service_role;
