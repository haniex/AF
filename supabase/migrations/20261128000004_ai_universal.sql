-- =====================================================================
-- AF STUDIO Phase 4.2 — Universal AI: model registry, favorites / recent models, reasoning levels,
-- web search engines, specialists, background tasks with files, attachments in chat history.
-- Extends Phase 4.1 (ai_providers, ai_routing, ai_plans, ai_usage_log …). Nothing is dropped.
-- Safe to run several times. Requires 20261128000003_ai_infra.sql. Rollback: supabase/rollback/20261128000004_ai_universal_down.sql
-- Zero-budget defaults: only keyless free search (Wikipedia, DuckDuckGo) and Gemini grounding are on;
-- every paid engine / model is OFF; no prices are invented.
-- =====================================================================

-- ---------------------------------------------------------------- new providers (disabled until a key exists)
alter table public.ai_providers drop constraint if exists ai_providers_kind_check;
alter table public.ai_providers add constraint ai_providers_kind_check check (kind in ('gemini','openai','anthropic','pollinations'));
insert into public.ai_providers (id, label, kind, base_url, key_env, enabled, priority, models, note) values
  ('anthropic', 'Anthropic Claude', 'anthropic', 'https://api.anthropic.com/v1', 'ANTHROPIC_API_KEY', false, 70, '[]'::jsonb, 'Paid API. Intended for BYOK; enable for the platform only with a budget.'),
  ('pollinations', 'Pollinations (images)', 'pollinations', 'https://image.pollinations.ai', null, false, 90, '[]'::jsonb,
   'Free public image generation, no key. Prompts are sent to pollinations.ai. Enable only if that is acceptable.')
on conflict (id) do nothing;

-- ---------------------------------------------------------------- model registry
create table if not exists public.ai_models (
  provider          text not null references public.ai_providers(id) on delete cascade,
  model_id          text not null check (char_length(model_id) between 1 and 160),
  display_name      text not null default '',
  description       text not null default '' check (char_length(description) <= 2000),
  input_modalities  text[] not null default '{text}',
  output_modalities text[] not null default '{text}',
  context_length    int,
  max_output        int,
  tools             boolean not null default false,
  vision            boolean not null default false,
  image_gen         boolean not null default false,
  files             boolean not null default false,
  reasoning         boolean not null default false,
  reasoning_params  text[] not null default '{}',     -- e.g. {effort}, {budget}, {level}, {toggle}
  streaming         boolean not null default true,
  price_in          numeric,                         -- USD per 1M input tokens (null = unknown)
  price_out         numeric,
  price_image       numeric,                         -- USD per generated image (null = unknown)
  cost_class        text not null default 'unknown' check (cost_class in ('free','free_tier','paid','unknown')),
  status            text not null default 'listed' check (status in ('listed','ok','error','missing')),
  last_error        text,
  tested_at         timestamptz,
  listed_at         timestamptz not null default now(),
  enabled           boolean not null default false,   -- available to users through the platform (admin decision)
  recommended       boolean not null default false,
  tiers             text[] not null default '{simple,medium,complex}',
  limitations       text not null default '',
  meta              jsonb not null default '{}'::jsonb,
  updated_at        timestamptz not null default now(),
  primary key (provider, model_id)
);
create index if not exists ai_models_enabled_idx on public.ai_models(enabled) where enabled;

-- the models configured in 4.1 become enabled registry rows (nothing the admin chose is lost)
insert into public.ai_models (provider, model_id, display_name, vision, tools, enabled, tiers, price_in, price_out, cost_class, status, meta)
select p.id, m->>'id', m->>'id', coalesce((m->>'vision')::boolean, p.kind = 'gemini'), true, coalesce((m->>'enabled')::boolean, true),
       coalesce((select array_agg(x) from jsonb_array_elements_text(m->'tiers') x), '{simple,medium,complex}'),
       nullif(m->>'price_in','')::numeric, nullif(m->>'price_out','')::numeric,
       case when p.paid then 'paid' when p.id in ('gemini','groq') then 'free_tier' else 'unknown' end, 'listed',
       jsonb_build_object('web', coalesce((m->>'web')::boolean, false))
from public.ai_providers p, jsonb_array_elements(p.models) m
where coalesce(m->>'id','') <> ''
on conflict (provider, model_id) do nothing;

-- ---------------------------------------------------------------- user favorites / recent models, BYOK model lists
create table if not exists public.ai_user_models (
  user_id   uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  source    text not null check (source in ('platform','byok','local')),
  provider  text not null check (provider ~ '^[a-z0-9_]{2,32}$'),
  model_id  text not null check (char_length(model_id) between 1 and 160),
  favorite  boolean not null default false,
  used_at   timestamptz,
  primary key (user_id, source, provider, model_id)
);
alter table public.ai_user_keys add column if not exists models jsonb not null default '[]'::jsonb;  -- ids confirmed by the provider for this key

-- ---------------------------------------------------------------- settings: reasoning, default model, search policy
alter table public.ai_user_settings add column if not exists reasoning text not null default 'normal';
alter table public.ai_user_settings drop constraint if exists ai_user_settings_reasoning_check;
alter table public.ai_user_settings add constraint ai_user_settings_reasoning_check check (reasoning in ('low','normal','medium','high','max'));
alter table public.ai_routing add column if not exists default_reasoning text not null default 'normal';
alter table public.ai_routing add column if not exists default_provider text;
alter table public.ai_routing add column if not exists default_model text;
alter table public.ai_routing add column if not exists search_results int not null default 6;
alter table public.ai_routing add column if not exists search_fetch_pages int not null default 3;
alter table public.ai_routing add column if not exists search_allow_paid boolean not null default false;
alter table public.ai_routing drop constraint if exists ai_routing_reasoning_check;
alter table public.ai_routing add constraint ai_routing_reasoning_check check (default_reasoning in ('low','normal','medium','high','max'));
alter table public.ai_plans add column if not exists unlimited boolean not null default false;

-- ---------------------------------------------------------------- web search engines
create table if not exists public.ai_search_engines (
  id          text primary key check (id ~ '^[a-z0-9_]{2,32}$'),
  label       text not null,
  enabled     boolean not null default false,
  paid        boolean not null default false,
  cost_class  text not null default 'free' check (cost_class in ('free','free_tier','paid')),
  key_env     text check (key_env is null or key_env ~ '^[A-Z0-9_]{3,64}$'),
  priority    int not null default 100,
  note        text not null default '',
  last_ok_at  timestamptz,
  last_error  text,
  last_error_at timestamptz,
  updated_at  timestamptz not null default now()
);
insert into public.ai_search_engines (id, label, enabled, paid, cost_class, key_env, priority, note) values
  ('gemini_native', 'Google Search (Gemini grounding)', true, false, 'free_tier', null, 5, 'Built into Gemini models. Google bills grounding beyond the free quota of the key''s project.'),
  ('searxng', 'SearXNG (self-hosted)', false, false, 'free', null, 10, 'Your own SearXNG instance. Secret SEARXNG_URL (https://…), JSON format must be enabled.'),
  ('tavily', 'Tavily', false, false, 'free_tier', 'TAVILY_API_KEY', 20, 'Free monthly credits with a key. Beyond them Tavily stops (no automatic billing on the free plan).'),
  ('brave', 'Brave Search API', false, false, 'free_tier', 'BRAVE_API_KEY', 25, 'Free plan with a key and monthly limits.'),
  ('google_cse', 'Google Programmable Search', false, false, 'free_tier', 'GOOGLE_CSE_KEY', 30, '100 free queries per day. Needs GOOGLE_CSE_KEY and GOOGLE_CSE_CX.'),
  ('duckduckgo', 'DuckDuckGo (HTML)', true, false, 'free', null, 40, 'No key, unofficial HTML endpoint. May be rate-limited from server IPs.'),
  ('wikipedia', 'Wikipedia', true, false, 'free', null, 50, 'No key. Encyclopedic facts only, not news.'),
  ('openrouter_web', 'OpenRouter web plugin', false, true, 'paid', 'OPENROUTER_API_KEY', 60, 'Paid per request by OpenRouter. Used only for OpenRouter models and only when enabled AND paid search is allowed in Routing.')
on conflict (id) do nothing;

-- ---------------------------------------------------------------- specialists
create table if not exists public.ai_specialists (
  id               text primary key check (id in ('general','presentation','website','image','document','spreadsheet','research','coding')),
  enabled          boolean not null default true,
  provider         text, model text,          -- preferred platform model (null = automatic routing)
  backup_provider  text, backup_model text,
  reasoning        text not null default 'normal' check (reasoning in ('low','normal','medium','high','max')),
  web              text not null default 'user' check (web in ('user','always','never')),
  instructions     text not null default '' check (char_length(instructions) <= 4000),
  updated_at       timestamptz not null default now()
);
insert into public.ai_specialists (id, reasoning, web) values
  ('general','normal','user'), ('presentation','medium','user'), ('website','high','never'), ('image','low','never'),
  ('document','medium','user'), ('spreadsheet','medium','never'), ('research','high','always'), ('coding','high','user')
on conflict (id) do nothing;

-- ---------------------------------------------------------------- background tasks
create table if not exists public.ai_tasks (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references public.profiles(id) on delete cascade,
  conversation_id uuid references public.ai_conversations(id) on delete set null,
  specialist      text not null,
  title           text not null default '' check (char_length(title) <= 200),
  status          text not null default 'queued' check (status in ('queued','running','ready','done','error','cancelled')),
  stage           text not null default 'queued',
  stages          jsonb not null default '[]'::jsonb,
  provider        text, model text, source text, reasoning text,
  request         jsonb not null default '{}'::jsonb,
  result          jsonb,
  files           uuid[] not null default '{}',
  error_code      text, error_detail text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  finished_at     timestamptz
);
create index if not exists ai_tasks_user_idx on public.ai_tasks(user_id, created_at desc);

-- the browser attaches the files it exported (they must be the user's own workspace files) → status done
create or replace function public.ai_task_attach(p_task uuid, p_files uuid[])
returns void language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.ai_tasks where id = p_task and user_id = auth.uid() and status in ('ready','done')) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if exists (select 1 from unnest(coalesce(p_files, '{}')) f where not exists (
      select 1 from public.ws_files w where w.id = f and public.ws_can_write(w.workspace_id))) then
    raise exception 'forbidden_file' using errcode = '42501';
  end if;
  update public.ai_tasks set files = (select array_agg(distinct x) from unnest(files || coalesce(p_files, '{}')) x),
         status = 'done', stage = 'done', finished_at = coalesce(finished_at, now()), updated_at = now()
   where id = p_task;
end $$;
create or replace function public.ai_task_cancel(p_task uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.ai_tasks set status = 'cancelled', stage = 'cancelled', updated_at = now(), finished_at = now()
   where id = p_task and user_id = auth.uid() and status in ('queued','running');
end $$;

-- ---------------------------------------------------------------- chat history: attachments, task, model per conversation
alter table public.ai_messages add column if not exists attachments jsonb;
alter table public.ai_messages add column if not exists task_id uuid references public.ai_tasks(id) on delete set null;
alter table public.ai_messages add column if not exists reasoning text;
alter table public.ai_conversations add column if not exists model_pref jsonb;
alter table public.ai_conversations add column if not exists reasoning text;
alter table public.ai_usage_log add column if not exists specialist text;
alter table public.ai_usage_log add column if not exists search_engine text;
alter table public.ai_usage_log add column if not exists search_queries int;
alter table public.ai_usage_log add column if not exists reasoning text;

-- ---------------------------------------------------------------- admin RPC
create or replace function public.ai_admin_overview()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r jsonb;
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  select jsonb_build_object(
    'models_listed', (select count(*) from public.ai_models),
    'models_enabled', (select count(*) from public.ai_models where enabled),
    'models_free', (select count(*) from public.ai_models where cost_class = 'free'),
    'models_paid', (select count(*) from public.ai_models where cost_class = 'paid'),
    'specialists_enabled', (select count(*) from public.ai_specialists where enabled),
    'today', (select jsonb_build_object('requests', count(*), 'errors', count(*) filter (where status = 'error'), 'users', count(distinct user_id),
              'platform', count(*) filter (where source in ('platform','hosted')), 'byok', count(*) filter (where source = 'byok'), 'local', count(*) filter (where source = 'local'),
              'cost', coalesce(sum(cost_usd), 0)) from public.ai_usage_log where created_at >= date_trunc('day', now() at time zone 'utc')),
    'month', (select jsonb_build_object('requests', count(*), 'errors', count(*) filter (where status = 'error'), 'cost', coalesce(sum(cost_usd), 0),
              'unknown_cost', count(*) filter (where cost_usd is null and status = 'ok' and source in ('platform','hosted')))
              from public.ai_usage_log where created_at >= date_trunc('month', now() at time zone 'utc')),
    'by_specialist', (select coalesce(jsonb_agg(x), '[]'::jsonb) from (select coalesce(specialist, 'general') as specialist, count(*) as requests, count(*) filter (where status = 'error') as errors
              from public.ai_usage_log where created_at > now() - interval '30 days' group by 1 order by 2 desc) x),
    'tasks', (select jsonb_build_object('running', count(*) filter (where status in ('queued','running')), 'done', count(*) filter (where status in ('ready','done')), 'error', count(*) filter (where status = 'error'))
              from public.ai_tasks where created_at > now() - interval '30 days'),
    'errors', (select coalesce(jsonb_agg(x), '[]'::jsonb) from (select created_at, provider, model, error_code, specialist from public.ai_usage_log
              where status = 'error' order by created_at desc limit 15) x)
  ) into r;
  return r;
end $$;

create or replace function public.ai_admin_security()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  return jsonb_build_object(
    'keys_hidden', not has_table_privilege('authenticated', 'public.ai_user_keys', 'select'),
    'keys_no_policy', not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'ai_user_keys'),
    'anon_blocked', not has_table_privilege('anon', 'public.ai_messages', 'select') and not has_table_privilege('anon', 'public.ai_models', 'select'),
    'ledger_read_only', not has_table_privilege('authenticated', 'public.ai_credit_ledger', 'insert'),
    'usage_read_only', not has_table_privilege('authenticated', 'public.ai_usage_log', 'insert'),
    'tasks_read_only', not has_table_privilege('authenticated', 'public.ai_tasks', 'insert') and not has_table_privilege('authenticated', 'public.ai_tasks', 'update'),
    'rls_all', (select bool_and(rowsecurity) from pg_tables where schemaname = 'public' and tablename like 'ai\_%'),
    'paid_providers', (select coalesce(jsonb_agg(id), '[]'::jsonb) from public.ai_providers where paid and enabled),
    'paid_search', (select coalesce(jsonb_agg(id), '[]'::jsonb) from public.ai_search_engines where paid and enabled),
    'paid_search_allowed', (select search_allow_paid from public.ai_routing where id = 1)
  );
end $$;

-- ---------------------------------------------------------------- RLS & privileges
do $$
declare t text; r record;
begin
  foreach t in array array['ai_models','ai_user_models','ai_search_engines','ai_specialists','ai_tasks'] loop
    execute format('alter table public.%I enable row level security;', t);
    for r in select policyname from pg_policies where schemaname = 'public' and tablename = t loop
      execute format('drop policy if exists %I on public.%I;', r.policyname, t);
    end loop;
  end loop;
end $$;
create policy ai_models_read on public.ai_models for select to authenticated using (true);
create policy ai_models_admin on public.ai_models for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy ai_user_models_own on public.ai_user_models for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy ai_search_read on public.ai_search_engines for select to authenticated using (true);
create policy ai_search_admin on public.ai_search_engines for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy ai_specialists_read on public.ai_specialists for select to authenticated using (true);
create policy ai_specialists_admin on public.ai_specialists for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy ai_tasks_own on public.ai_tasks for select to authenticated using (user_id = auth.uid() or public.is_admin());

revoke all on public.ai_models, public.ai_user_models, public.ai_search_engines, public.ai_specialists, public.ai_tasks from anon, authenticated;
grant all on public.ai_models, public.ai_user_models, public.ai_search_engines, public.ai_specialists, public.ai_tasks to service_role;
grant select on public.ai_models, public.ai_search_engines, public.ai_specialists, public.ai_tasks to authenticated;
grant insert, update, delete on public.ai_models to authenticated;                 -- RLS: admins only
grant update on public.ai_search_engines, public.ai_specialists to authenticated;  -- RLS: admins only
grant select, insert, update, delete on public.ai_user_models to authenticated;    -- RLS: own rows
grant insert on public.ai_providers to authenticated;                              -- RLS (4.1): admins only — custom OpenAI-compatible providers
grant update (reasoning) on public.ai_user_settings to authenticated;
revoke execute on function public.ai_task_attach(uuid, uuid[]), public.ai_task_cancel(uuid), public.ai_admin_overview(), public.ai_admin_security() from public, anon;
grant execute on function public.ai_task_attach(uuid, uuid[]), public.ai_task_cancel(uuid), public.ai_admin_overview(), public.ai_admin_security() to authenticated;

drop trigger if exists trg_touch_ai_models on public.ai_models;
create trigger trg_touch_ai_models before update on public.ai_models for each row execute function public.touch_updated_at();
drop trigger if exists trg_touch_ai_specialists on public.ai_specialists;
create trigger trg_touch_ai_specialists before update on public.ai_specialists for each row execute function public.touch_updated_at();
drop trigger if exists trg_touch_ai_search on public.ai_search_engines;
create trigger trg_touch_ai_search before update on public.ai_search_engines for each row execute function public.touch_updated_at();

-- Check (expected: every column = true)
select
  (select count(*) from public.ai_specialists) = 8 as specialists_seeded,
  (select count(*) from public.ai_search_engines) >= 8 as search_engines_seeded,
  not exists (select 1 from public.ai_search_engines where paid and enabled) as no_paid_search,
  not has_table_privilege('authenticated', 'public.ai_tasks', 'insert') as tasks_written_by_server_only,
  (select bool_and(rowsecurity) from pg_tables where schemaname = 'public' and tablename in ('ai_models','ai_user_models','ai_search_engines','ai_specialists','ai_tasks')) as rls_everywhere;
