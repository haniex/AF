-- ОТКАТ Phase 4.1 (AI-инфраструктура). Удаляет только новые объекты ai_* этой миграции.
-- Старые таблицы AF AI (ai_settings, ai_usage, ai_conversations, ai_messages, ai_request_events) остаются.
-- Колонки ai_messages.provider / model не удаляются (в них нет секретов, старый код их не читает).
drop function if exists public.ai_admin_set_plan(text, text, numeric, uuid);
drop function if exists public.ai_admin_usage(int);
drop function if exists public.ai_budget_adjust(text, numeric);
drop function if exists public.ai_budget_reserve(text, numeric, numeric);
drop function if exists public.ai_credit_refund(uuid);
drop function if exists public.ai_credit_spend(uuid, uuid, numeric, text, text);
drop table if exists public.ai_usage_log;
drop table if exists public.ai_provider_status;
drop table if exists public.ai_budget;
drop table if exists public.ai_credit_ledger;
drop table if exists public.ai_user_keys;
drop table if exists public.ai_user_settings;
drop table if exists public.ai_user_plans;
drop table if exists public.ai_plans;
drop table if exists public.ai_routing;
drop table if exists public.ai_providers;
