-- =====================================================================
-- ОТКАТ Phase 3 (Universal Workspace). Удаляет ТОЛЬКО объекты ws_* и бакет workspace-files.
-- Старые таблицы AF STUDIO и их данные не затрагиваются.
--
-- ВНИМАНИЕ: удаляет все проекты, документы, задачи и записи о файлах рабочего пространства.
-- Перед запуском сделайте резервную копию (Database → Backups) или выгрузку таблиц ws_*.
--
-- Файлы в Storage SQL-ом удалить нельзя (Supabase запрещает прямой DELETE из storage.objects):
--   1) Storage → workspace-files → выделите все папки → Delete;
--   2) затем выполните этот скрипт; бакет удаляется в последней строке.
-- =====================================================================

drop policy if exists "wsf_read" on storage.objects;
drop policy if exists "wsf_insert" on storage.objects;
drop policy if exists "wsf_delete" on storage.objects;

drop function if exists public.ws_search(text, text[], int);
drop function if exists public.ws_delete_folder(uuid);
drop function if exists public.ws_touch(text, uuid);

drop table if exists public.ws_activity cascade;
drop table if exists public.ws_recent cascade;
drop table if exists public.ws_favorites cascade;
drop table if exists public.ws_tasks cascade;
drop table if exists public.ws_files cascade;
drop table if exists public.ws_document_versions cascade;
drop table if exists public.ws_documents cascade;
drop table if exists public.ws_folders cascade;
drop table if exists public.ws_projects cascade;
drop table if exists public.ws_members cascade;
drop table if exists public.ws_workspaces cascade;

drop function if exists public.ws_log();
drop function if exists public.ws_forget_entity();
drop function if exists public.ws_favorites_bi();
drop function if exists public.ws_entity_workspace(text, uuid);
drop function if exists public.ws_versions_ai();
drop function if exists public.ws_versions_bi();
drop function if exists public.ws_files_validate();
drop function if exists public.ws_folder_cascade();
drop function if exists public.ws_check_refs();
drop function if exists public.ws_stamp();
drop function if exists public.ws_ensure_personal();
drop function if exists public.ws_can_write_path(text);
drop function if exists public.ws_can_read_path(text);
drop function if exists public.ws_can_write(uuid);
drop function if exists public.ws_can_read(uuid);

-- Только если бакет уже пуст (см. шаг 1):
delete from storage.buckets where id = 'workspace-files' and not exists (select 1 from storage.objects where bucket_id = 'workspace-files');
