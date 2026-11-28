-- ОТКАТ Phase 4.2. Удаляет только объекты этой миграции; данные чатов (ai_conversations / ai_messages) остаются.
-- Файлы, созданные задачами, остаются в «Файлах» рабочего пространства.
drop function if exists public.ai_admin_security();
drop function if exists public.ai_admin_overview();
drop function if exists public.ai_task_cancel(uuid);
drop function if exists public.ai_task_attach(uuid, uuid[]);
alter table public.ai_messages drop column if exists task_id;
drop table if exists public.ai_tasks;
drop table if exists public.ai_specialists;
drop table if exists public.ai_search_engines;
drop table if exists public.ai_user_models;
drop table if exists public.ai_models;
delete from public.ai_providers where id in ('anthropic','pollinations');
alter table public.ai_providers drop constraint if exists ai_providers_kind_check;
alter table public.ai_providers add constraint ai_providers_kind_check check (kind in ('gemini','openai'));
-- Новые колонки (ai_messages.attachments/reasoning, ai_conversations.model_pref/reasoning, ai_user_settings.reasoning,
-- ai_routing.*, ai_plans.unlimited, ai_usage_log.*) безопасно оставить: старый код их не читает.
