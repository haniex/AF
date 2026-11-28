-- =====================================================================
-- AF STUDIO Phase 4.1 — Zero-budget AI infrastructure
-- Providers (platform / BYOK), routing rules, plans (FREE / PRO / BUSINESS), credits with an atomic
-- ledger, monthly platform budgets, provider health, usage log, encrypted user API keys.
--
-- • Only NEW objects with the prefix ai_ + two nullable columns on ai_messages (provider, model).
--   Old tables, data and policies are not changed. Safe to run several times.
-- • Platform API keys live ONLY in Edge Function secrets (GEMINI_API_KEY, GROQ_API_KEY, OPENROUTER_API_KEY,
--   OLLAMA_HOSTED_URL / OLLAMA_HOSTED_KEY). The database stores the NAME of the secret, never the value.
-- • User keys (BYOK) are encrypted in the Edge Function (AES-GCM, secret AF_BYOK_SECRET) before they reach
--   the database; the table has RLS without any policy → not readable from the browser at all.
-- • Defaults: every provider except Gemini is DISABLED, nothing is marked paid, budgets are 0.
--   No prices are invented: model prices stay empty (= unknown) until the owner enters them.
-- Rollback: supabase/rollback/20261128000003_ai_infra_down.sql
-- =====================================================================

-- ---------------------------------------------------------------- providers (non-secret configuration)
create table if not exists public.ai_providers (
  id                 text primary key check (id ~ '^[a-z0-9_]{2,32}$'),
  label              text not null check (char_length(label) <= 60),
  kind               text not null check (kind in ('gemini','openai')),           -- API dialect
  base_url           text check (base_url is null or base_url ~ '^https://[a-z0-9.\-]+(/[\w.\-/]*)?$'),
  key_env            text check (key_env is null or key_env ~ '^[A-Z0-9_]{3,64}$'), -- NAME of the Edge secret
  enabled            boolean not null default false,
  paid               boolean not null default false,  -- the platform pays per request (needs credits + budget)
  priority           int not null default 100 check (priority between 0 and 1000),
  models             jsonb not null default '[]'::jsonb check (jsonb_typeof(models) = 'array'),
  monthly_budget_usd numeric not null default 0 check (monthly_budget_usd >= 0),
  allow_byok         boolean not null default true,
  note               text not null default '' check (char_length(note) <= 500),
  updated_at         timestamptz not null default now()
);
-- models: [{ "id": "…", "enabled": true, "tiers": ["simple","medium","complex"], "vision": false, "web": false,
--            "ctx": 32000, "price_in": null, "price_out": null }]   (prices: USD per 1M tokens, null = unknown)

insert into public.ai_providers (id, label, kind, base_url, key_env, enabled, priority, models, note) values
  ('gemini', 'Google Gemini', 'gemini', null, 'GEMINI_API_KEY',
    coalesce((select enabled from public.ai_settings where id = 1), true), 20,
    jsonb_build_array(jsonb_build_object('id', coalesce((select model from public.ai_settings where id = 1), 'gemini-3.5-flash-lite'),
      'enabled', true, 'tiers', jsonb_build_array('simple','medium','complex'), 'vision', true, 'web', true, 'ctx', 1000000, 'price_in', null, 'price_out', null)),
    'Free tier depends on the Google project of the key. Check limits in Google AI Studio.'),
  ('groq', 'Groq', 'openai', 'https://api.groq.com/openai/v1', 'GROQ_API_KEY', false, 10, '[]'::jsonb,
    'Add GROQ_API_KEY, press «Discover models», mark which models to use.'),
  ('openrouter', 'OpenRouter', 'openai', 'https://openrouter.ai/api/v1', 'OPENROUTER_API_KEY', false, 30, '[]'::jsonb,
    'Only models you enable are used. Free models have the suffix :free.'),
  ('openai', 'OpenAI', 'openai', 'https://api.openai.com/v1', 'OPENAI_API_KEY', false, 60, '[]'::jsonb,
    'Paid API. Intended for BYOK; enable for the platform only with a budget.'),
  ('ollama_hosted', 'AF STUDIO Ollama (server)', 'openai', null, 'OLLAMA_HOSTED_KEY', false, 5, '[]'::jsonb,
    'Future self-hosted Ollama. URL comes from the secret OLLAMA_HOSTED_URL. Stays off until a real server exists.')
on conflict (id) do nothing;

-- ---------------------------------------------------------------- routing rules (one row)
create table if not exists public.ai_routing (
  id                int primary key default 1 check (id = 1),
  rules             jsonb not null default '{"simple":["local","groq","gemini","openrouter"],"medium":["groq","gemini","openrouter"],"complex":["gemini","groq","openrouter"]}'::jsonb,
  allow_fallback    boolean not null default true,
  simple_max_chars  int not null default 280 check (simple_max_chars between 20 and 4000),
  complex_min_chars int not null default 1800 check (complex_min_chars between 200 and 40000),
  updated_at        timestamptz not null default now()
);
insert into public.ai_routing (id) values (1) on conflict (id) do nothing;

-- ---------------------------------------------------------------- plans and user plans
create table if not exists public.ai_plans (
  id              text primary key check (id in ('free','pro','business')),
  label           text not null,
  daily_requests  int not null check (daily_requests between 0 and 100000),   -- platform-funded requests per day
  per_minute      int not null default 6 check (per_minute between 1 and 600),
  max_tier        text not null default 'complex' check (max_tier in ('simple','medium','complex')),
  allow_paid      boolean not null default false,  -- may use paid platform providers (with credits)
  allow_byok      boolean not null default true,
  monthly_credits numeric not null default 0 check (monthly_credits >= 0),  -- informational grant size for admins
  shared_daily    int not null default 0 check (shared_daily between 0 and 1000000), -- BUSINESS: requests per day for the whole team
  updated_at      timestamptz not null default now()
);
insert into public.ai_plans (id, label, daily_requests, per_minute, allow_paid) values
  ('free', 'Free', coalesce((select daily_limit from public.ai_settings where id = 1), 40), coalesce((select per_minute_limit from public.ai_settings where id = 1), 6), false),
  ('pro', 'Pro', coalesce((select daily_limit from public.ai_settings where id = 1), 40), coalesce((select per_minute_limit from public.ai_settings where id = 1), 6), true),
  ('business', 'Business', coalesce((select daily_limit from public.ai_settings where id = 1), 40), coalesce((select per_minute_limit from public.ai_settings where id = 1), 6), true)
on conflict (id) do nothing;

create table if not exists public.ai_user_plans (
  user_id      uuid primary key references public.profiles(id) on delete cascade,
  plan_id      text not null default 'free' references public.ai_plans(id),
  credits      numeric not null default 0 check (credits >= 0),   -- USD-equivalent balance for paid platform models
  team_id      uuid,                                              -- BUSINESS: ws_workspaces.id whose members share shared_daily
  updated_by   uuid references auth.users(id) on delete set null,
  updated_at   timestamptz not null default now()
);

-- ---------------------------------------------------------------- user AI settings (routing preference)
create table if not exists public.ai_user_settings (
  user_id            uuid primary key default auth.uid() references public.profiles(id) on delete cascade,
  routing            text not null default 'auto' check (routing in ('auto','local','platform','byok')),
  preferred_provider text check (preferred_provider is null or preferred_provider ~ '^[a-z0-9_]{2,32}$'),
  preferred_model    text check (preferred_model is null or char_length(preferred_model) <= 120),
  allow_fallback     boolean not null default true,
  byok_in_auto       boolean not null default false,  -- auto mode may spend the user's own keys
  updated_at         timestamptz not null default now()
);

-- ---------------------------------------------------------------- encrypted user keys (server only)
create table if not exists public.ai_user_keys (
  user_id     uuid not null references public.profiles(id) on delete cascade,
  provider    text not null check (provider ~ '^[a-z0-9_]{2,32}$'),
  ciphertext  text not null,
  iv          text not null,
  last4       text not null check (char_length(last4) <= 4),
  model       text check (model is null or char_length(model) <= 120),
  status      text not null default 'ok' check (status in ('ok','invalid','error')),
  last_error  text,
  verified_at timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  primary key (user_id, provider)
);

-- ---------------------------------------------------------------- credits ledger, budgets, health, usage
create table if not exists public.ai_credit_ledger (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  request_id uuid,
  kind       text not null check (kind in ('spend','refund','grant','adjust')),
  amount     numeric not null,                -- negative = spent
  provider   text, model text, note text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index if not exists ai_credit_ledger_req_uq on public.ai_credit_ledger(request_id, kind) where request_id is not null;
create index if not exists ai_credit_ledger_user_idx on public.ai_credit_ledger(user_id, created_at desc);

create table if not exists public.ai_budget (
  provider  text not null,
  month     date not null,
  spent_usd numeric not null default 0 check (spent_usd >= 0),
  primary key (provider, month)
);

create table if not exists public.ai_provider_status (
  provider           text primary key,
  last_ok_at         timestamptz,
  last_error_at      timestamptz,
  last_error         text,
  consecutive_errors int not null default 0,
  cooldown_until     timestamptz,
  remaining_requests int,
  remaining_tokens   int,
  updated_at         timestamptz not null default now()
);

create table if not exists public.ai_usage_log (
  id            bigint generated always as identity primary key,
  user_id       uuid not null references public.profiles(id) on delete cascade,
  request_id    uuid,
  source        text not null check (source in ('platform','byok','local','hosted')),
  provider      text not null,
  model         text not null default '',
  mode          text, tier text,
  tokens_in     int, tokens_out int,
  cost_usd      numeric,                 -- estimate from the configured price; null = unknown / free
  status        text not null check (status in ('ok','error')),
  error_code    text,
  fallback_from text,
  latency_ms    int,
  created_at    timestamptz not null default now()
);
create index if not exists ai_usage_log_user_idx on public.ai_usage_log(user_id, created_at desc);
create index if not exists ai_usage_log_time_idx on public.ai_usage_log(created_at desc);

alter table public.ai_messages add column if not exists provider text;
alter table public.ai_messages add column if not exists model text;

-- ---------------------------------------------------------------- RPC (server only)
create or replace function public.ai_credit_spend(p_user uuid, p_request uuid, p_amount numeric, p_provider text, p_model text)
returns numeric language plpgsql security definer set search_path = public as $$
declare v numeric;
begin
  if p_amount is null or p_amount <= 0 then return null; end if;
  insert into public.ai_credit_ledger (user_id, request_id, kind, amount, provider, model)
  values (p_user, p_request, 'spend', -p_amount, p_provider, p_model)
  on conflict (request_id, kind) where request_id is not null do nothing;
  if not found then return -1; end if;              -- the same request was already charged
  update public.ai_user_plans set credits = credits - p_amount, updated_at = now()
   where user_id = p_user and credits >= p_amount returning credits into v;
  if v is null then
    delete from public.ai_credit_ledger where request_id = p_request and kind = 'spend';
    return null;                                      -- not enough credits: nothing is charged
  end if;
  return v;
end $$;

create or replace function public.ai_credit_refund(p_request uuid)
returns boolean language plpgsql security definer set search_path = public as $$
declare s record;
begin
  select * into s from public.ai_credit_ledger where request_id = p_request and kind = 'spend';
  if not found then return false; end if;
  insert into public.ai_credit_ledger (user_id, request_id, kind, amount, provider, model)
  values (s.user_id, p_request, 'refund', -s.amount, s.provider, s.model)
  on conflict (request_id, kind) where request_id is not null do nothing;
  if not found then return false; end if;
  update public.ai_user_plans set credits = credits + (-s.amount), updated_at = now() where user_id = s.user_id;
  return true;
end $$;

-- Atomic reservation inside the monthly platform budget of a provider.
create or replace function public.ai_budget_reserve(p_provider text, p_amount numeric, p_limit numeric)
returns boolean language plpgsql security definer set search_path = public as $$
declare m date := date_trunc('month', now() at time zone 'utc')::date; ok boolean;
begin
  if p_amount is null or p_amount <= 0 then return true; end if;
  if p_limit is null or p_limit <= 0 then return false; end if;
  insert into public.ai_budget (provider, month, spent_usd) values (p_provider, m, 0) on conflict do nothing;
  update public.ai_budget set spent_usd = spent_usd + p_amount
   where provider = p_provider and month = m and spent_usd + p_amount <= p_limit
  returning true into ok;
  return coalesce(ok, false);
end $$;

create or replace function public.ai_budget_adjust(p_provider text, p_delta numeric)
returns void language plpgsql security definer set search_path = public as $$
declare m date := date_trunc('month', now() at time zone 'utc')::date;
begin
  insert into public.ai_budget (provider, month, spent_usd) values (p_provider, m, greatest(p_delta, 0))
  on conflict (provider, month) do update set spent_usd = greatest(public.ai_budget.spent_usd + p_delta, 0);
end $$;

-- Admin: aggregate usage (no keys, no message content).
create or replace function public.ai_admin_usage(p_days int default 30)
returns table (provider text, model text, source text, requests bigint, errors bigint, users bigint, tokens_in bigint, tokens_out bigint, cost_usd numeric)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  return query
  select l.provider, l.model, l.source, count(*), count(*) filter (where l.status = 'error'), count(distinct l.user_id),
         coalesce(sum(l.tokens_in), 0)::bigint, coalesce(sum(l.tokens_out), 0)::bigint, sum(l.cost_usd)
    from public.ai_usage_log l
   where l.created_at > now() - make_interval(days => least(greatest(coalesce(p_days, 30), 1), 365))
   group by 1, 2, 3 order by 4 desc;
end $$;

-- Admin: plan / credits / team of a user by e-mail.
create or replace function public.ai_admin_set_plan(p_email text, p_plan text, p_credits_delta numeric default 0, p_team uuid default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare uid uuid; r record;
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  select id into uid from public.profiles where lower(email) = lower(trim(p_email)) limit 1;
  if uid is null then raise exception 'user_not_found' using errcode = 'P0002'; end if;
  if p_plan not in ('free','pro','business') then raise exception 'bad_plan' using errcode = '22023'; end if;
  insert into public.ai_user_plans (user_id, plan_id, team_id, updated_by) values (uid, p_plan, p_team, auth.uid())
  on conflict (user_id) do update set plan_id = excluded.plan_id, team_id = coalesce(excluded.team_id, public.ai_user_plans.team_id), updated_by = auth.uid(), updated_at = now();
  if coalesce(p_credits_delta, 0) <> 0 then
    update public.ai_user_plans set credits = greatest(credits + p_credits_delta, 0) where user_id = uid;
    insert into public.ai_credit_ledger (user_id, kind, amount, note, created_by) values (uid, case when p_credits_delta > 0 then 'grant' else 'adjust' end, p_credits_delta, 'admin', auth.uid());
  end if;
  select * into r from public.ai_user_plans where user_id = uid;
  perform public.audit('ai_set_plan', 'ai_user_plans', uid::text, jsonb_build_object('plan', p_plan, 'credits_delta', p_credits_delta));
  return jsonb_build_object('user_id', uid, 'plan', r.plan_id, 'credits', r.credits, 'team_id', r.team_id);
end $$;

-- ---------------------------------------------------------------- RLS
do $$
declare t text; r record;
begin
  foreach t in array array['ai_providers','ai_routing','ai_plans','ai_user_plans','ai_user_settings','ai_user_keys',
                           'ai_credit_ledger','ai_budget','ai_provider_status','ai_usage_log'] loop
    execute format('alter table public.%I enable row level security;', t);
    for r in select policyname from pg_policies where schemaname = 'public' and tablename = t loop
      execute format('drop policy if exists %I on public.%I;', r.policyname, t);
    end loop;
  end loop;
end $$;

create policy ai_providers_read on public.ai_providers for select to authenticated using (true);
create policy ai_providers_admin on public.ai_providers for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy ai_routing_read on public.ai_routing for select to authenticated using (true);
create policy ai_routing_admin on public.ai_routing for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy ai_plans_read on public.ai_plans for select to authenticated using (true);
create policy ai_plans_admin on public.ai_plans for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy ai_user_plans_read on public.ai_user_plans for select to authenticated using (user_id = auth.uid() or public.is_admin());
create policy ai_user_settings_own on public.ai_user_settings for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
-- ai_user_keys: RLS on, NO policy → never readable or writable from the browser (only the Edge Function).
create policy ai_ledger_read on public.ai_credit_ledger for select to authenticated using (user_id = auth.uid() or public.is_admin());
create policy ai_budget_read on public.ai_budget for select to authenticated using (public.is_admin());
create policy ai_status_read on public.ai_provider_status for select to authenticated using (public.is_admin());
create policy ai_usage_log_read on public.ai_usage_log for select to authenticated using (user_id = auth.uid() or public.is_admin());

revoke all on public.ai_providers, public.ai_routing, public.ai_plans, public.ai_user_plans, public.ai_user_settings, public.ai_user_keys,
  public.ai_credit_ledger, public.ai_budget, public.ai_provider_status, public.ai_usage_log from anon, authenticated;
grant all on public.ai_providers, public.ai_routing, public.ai_plans, public.ai_user_plans, public.ai_user_settings, public.ai_user_keys,
  public.ai_credit_ledger, public.ai_budget, public.ai_provider_status, public.ai_usage_log to service_role;
grant select on public.ai_providers, public.ai_routing, public.ai_plans, public.ai_user_plans, public.ai_credit_ledger,
  public.ai_budget, public.ai_provider_status, public.ai_usage_log to authenticated;
grant insert, update, delete on public.ai_providers to authenticated;          -- RLS: admins only
grant update on public.ai_routing, public.ai_plans to authenticated;            -- RLS: admins only
grant select, insert, update, delete on public.ai_user_settings to authenticated; -- RLS: own row only
grant usage, select on all sequences in schema public to service_role;

revoke execute on function public.ai_credit_spend(uuid, uuid, numeric, text, text), public.ai_credit_refund(uuid),
  public.ai_budget_reserve(text, numeric, numeric), public.ai_budget_adjust(text, numeric) from public, anon, authenticated;
grant execute on function public.ai_credit_spend(uuid, uuid, numeric, text, text), public.ai_credit_refund(uuid),
  public.ai_budget_reserve(text, numeric, numeric), public.ai_budget_adjust(text, numeric) to service_role;
revoke execute on function public.ai_admin_usage(int), public.ai_admin_set_plan(text, text, numeric, uuid) from public, anon;
grant execute on function public.ai_admin_usage(int), public.ai_admin_set_plan(text, text, numeric, uuid) to authenticated;

drop trigger if exists trg_touch_ai_providers on public.ai_providers;
create trigger trg_touch_ai_providers before update on public.ai_providers for each row execute function public.touch_updated_at();
drop trigger if exists trg_touch_ai_routing on public.ai_routing;
create trigger trg_touch_ai_routing before update on public.ai_routing for each row execute function public.touch_updated_at();
drop trigger if exists trg_touch_ai_plans on public.ai_plans;
create trigger trg_touch_ai_plans before update on public.ai_plans for each row execute function public.touch_updated_at();
drop trigger if exists trg_touch_ai_user_settings on public.ai_user_settings;
create trigger trg_touch_ai_user_settings before update on public.ai_user_settings for each row execute function public.touch_updated_at();

-- Check (expected: every column = true)
select
  (select count(*) from public.ai_providers) >= 5 as providers_seeded,
  (select bool_and(rowsecurity) from pg_tables where schemaname = 'public' and tablename in
    ('ai_providers','ai_routing','ai_plans','ai_user_plans','ai_user_settings','ai_user_keys','ai_credit_ledger','ai_budget','ai_provider_status','ai_usage_log')) as rls_everywhere,
  not has_table_privilege('authenticated', 'public.ai_user_keys', 'select') as keys_hidden_from_browser,
  not exists (select 1 from public.ai_providers where paid) as nothing_paid_by_default;
