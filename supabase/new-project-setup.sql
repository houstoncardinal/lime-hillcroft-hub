-- =================================================================================================
-- TIC Wireless website: complete database setup for a NEW Supabase project
-- =================================================================================================
--
-- How to use: Supabase dashboard → SQL Editor → New query → paste this whole file → Run.
-- It is safe to run more than once (it skips or replaces what already exists).
--
-- This is the same schema the site ran on in Lovable Cloud (drizzle/migrations/0000–0003),
-- combined into one file, plus explicit "no access" rules for the browser keys.
-- The older supabase/migrations/20261009000000_admin.sql is an unused draft: do NOT run it.
--
-- What each table is for:
--   store_state      Admin dashboard data (inventory, staff, time clock, payroll, settings).
--                    One row, id = 'main'. Only the server (service role key) can read or write it.
--   site_events      Visitor statistics for /admin/analytics (page views, call/directions clicks).
--                    Written and read only by the server.
--   telemetry_quota  One-row counter capping visitor statistics at 600 events per minute, so bots
--                    can't flood the database. Used only through claim_telemetry_slot().
--   customer_carts   Saved carts for shoppers who sign in at /auth. Each shopper can only see and
--                    change their own row (row-level security).
--   user_roles       Which Supabase Auth users may sign in to /admin ("admin" role).
--
-- Roles in Supabase: "anon" = public browser key, "authenticated" = signed-in user,
-- "service_role" = server secret key (SUPABASE_SERVICE_ROLE_KEY), which bypasses row-level security.
-- =================================================================================================

begin;

-- -------------------------------------------------------------------------------------------------
-- 1. Admin dashboard data (private: server only)
-- -------------------------------------------------------------------------------------------------
create table if not exists public.store_state (
  id         text        primary key,
  data       jsonb       not null,
  revision   integer     not null default 1,   -- each save must name the revision it edited,
  updated_at timestamptz not null default now() -- so two devices never overwrite each other
);
alter table public.store_state enable row level security;
revoke all on public.store_state from anon, authenticated;
grant all on public.store_state to service_role;
comment on table public.store_state is
  'Private dashboard state. Only cookie-authorized server handlers access this table; browser roles have no privileges.';

-- -------------------------------------------------------------------------------------------------
-- 2. Visitor statistics (private: server only)
-- -------------------------------------------------------------------------------------------------
create table if not exists public.site_events (
  id   uuid        primary key,
  data jsonb       not null,
  at   timestamptz not null default now()
);
create index if not exists site_events_at_idx on public.site_events (at desc);
alter table public.site_events enable row level security;
revoke all on public.site_events from anon, authenticated;
grant all on public.site_events to service_role;
comment on table public.site_events is
  'Public telemetry is validated by server handlers; reads require the admin session.';

-- -------------------------------------------------------------------------------------------------
-- 3. Visitor statistics rate limit: at most 600 accepted events per minute, site-wide
-- -------------------------------------------------------------------------------------------------
create table if not exists public.telemetry_quota (
  id           boolean     primary key default true check (id), -- only one row can ever exist
  window_start timestamptz not null,
  requests     integer     not null check (requests between 1 and 600)
);
alter table public.telemetry_quota enable row level security;
revoke all on public.telemetry_quota from anon, authenticated;
grant all on public.telemetry_quota to service_role;
comment on table public.telemetry_quota is
  'Private fixed-size global telemetry quota; at most one row. Visitor tracking fails closed after 600 accepted requests per minute.';

-- Returns true when an event may be stored (and counts it), false when this minute is full.
create or replace function public.claim_telemetry_slot()
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  accepted integer;
begin
  insert into public.telemetry_quota (id, window_start, requests)
  values (true, date_trunc('minute', clock_timestamp()), 1)
  on conflict (id) do update
    set window_start = excluded.window_start,
        requests = case
          when telemetry_quota.window_start <> excluded.window_start then 1
          else telemetry_quota.requests + 1
        end
    where telemetry_quota.window_start <> excluded.window_start
       or telemetry_quota.requests < 600
  returning requests into accepted;
  return accepted is not null;
end;
$$;
revoke all on function public.claim_telemetry_slot() from public, anon, authenticated;
grant execute on function public.claim_telemetry_slot() to service_role;

-- -------------------------------------------------------------------------------------------------
-- 4. Signed-in shoppers' saved carts (each shopper sees only their own)
-- -------------------------------------------------------------------------------------------------
create table if not exists public.customer_carts (
  user_id      uuid        primary key, -- the shopper's Supabase Auth user id
  items        jsonb       not null default '[]'::jsonb,
  cart_id      text,                    -- their Shopify cart id
  checkout_url text,                    -- Shopify's checkout link for that cart
  updated_at   timestamptz not null default now()
);
alter table public.customer_carts enable row level security;
revoke all on public.customer_carts from anon;
grant select, insert, update, delete on public.customer_carts to authenticated;
grant all on public.customer_carts to service_role;

drop policy if exists "Users read their own cart" on public.customer_carts;
create policy "Users read their own cart"
  on public.customer_carts for select to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users insert their own cart" on public.customer_carts;
create policy "Users insert their own cart"
  on public.customer_carts for insert to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users update their own cart" on public.customer_carts;
create policy "Users update their own cart"
  on public.customer_carts for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users delete their own cart" on public.customer_carts;
create policy "Users delete their own cart"
  on public.customer_carts for delete to authenticated
  using (auth.uid() = user_id);

-- -------------------------------------------------------------------------------------------------
-- 5. Dashboard admins (Supabase Auth users allowed into /admin)
-- -------------------------------------------------------------------------------------------------
do $$
begin
  if not exists (
    select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace
    where t.typname = 'app_role' and n.nspname = 'public'
  ) then
    create type public.app_role as enum ('admin', 'moderator', 'user');
  end if;
end;
$$;

create table if not exists public.user_roles (
  id      uuid            primary key default gen_random_uuid(),
  user_id uuid            not null references auth.users (id) on delete cascade,
  role    public.app_role not null,
  unique (user_id, role)
);
alter table public.user_roles enable row level security;
revoke all on public.user_roles from anon, authenticated;
grant select on public.user_roles to authenticated; -- read-only: nobody can make themselves admin
grant all on public.user_roles to service_role;

drop policy if exists "Users read their own roles" on public.user_roles;
create policy "Users read their own roles"
  on public.user_roles for select to authenticated
  using (auth.uid() = user_id);

commit;

-- =================================================================================================
-- AFTER RUNNING: optional, only if you want to sign in to /admin with a Supabase account
-- =================================================================================================
-- The ADMIN_LOGIN_EMAIL / ADMIN_LOGIN_PASSWORD login (Netlify environment variables) works without
-- this. To also allow a Supabase account:
--   1. Supabase → Authentication → Users → Add user (email + password, "Auto confirm" on).
--   2. Run this, with that email:
--
-- insert into public.user_roles (user_id, role)
-- select id, 'admin' from auth.users where email = 'you@example.com'
-- on conflict (user_id, role) do nothing;
