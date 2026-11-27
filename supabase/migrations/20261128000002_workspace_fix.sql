-- =====================================================================
-- AF STUDIO Phase 3 — FIX 1 (28.11.2026)
-- Ошибка: создание проектов, папок и задач отклонялось базой («Что-то пошло не так»).
-- Причина: триггер ws_check_refs обращался к полю folder_id в общем условии, а в таблицах
-- ws_projects / ws_folders / ws_tasks такого поля нет (PostgreSQL проверяет поля всего выражения).
-- Исправление: функция пересоздаётся (данные и таблицы не меняются). Безопасно запускать повторно.
-- В конце — самопроверка: создаёт и сразу откатывает тестовый проект, папку, документ и задачу.
-- Если что-то не так, SQL Editor покажет ошибку; если всё хорошо — строку workspace_ok = true.
-- =====================================================================

create or replace function public.ws_check_refs()
returns trigger language plpgsql security definer set search_path = public as $$
declare j jsonb := to_jsonb(new); fp uuid; fws uuid;
begin
  if not exists (select 1 from public.ws_workspaces w where w.id = new.workspace_id) then return new; end if;
  -- only references that are set or changed by this statement are checked (cascades of a deletion pass through)
  if (j->>'project_id') is not null and (tg_op = 'INSERT' or (j->>'project_id') is distinct from (to_jsonb(old)->>'project_id')) and not exists (
       select 1 from public.ws_projects p where p.id = (j->>'project_id')::uuid and p.workspace_id = new.workspace_id) then
    raise exception 'bad_project' using errcode = '42501';
  end if;

  if tg_table_name = 'ws_folders' then
    if new.parent_id is not null and (tg_op = 'INSERT' or new.parent_id is distinct from old.parent_id or new.project_id is distinct from old.project_id) then
      select f.project_id, f.workspace_id into fp, fws from public.ws_folders f where f.id = new.parent_id;
      if fws is distinct from new.workspace_id then raise exception 'bad_folder' using errcode = '42501'; end if;
      new.project_id := fp; -- a subfolder lives in the project of its parent
      if tg_op = 'UPDATE' then -- no cycles
        if exists (with recursive up as (
              select f.id, f.parent_id from public.ws_folders f where f.id = new.parent_id
              union all select f.id, f.parent_id from public.ws_folders f join up on f.id = up.parent_id)
            select 1 from up where up.id = new.id) then
          raise exception 'folder_cycle' using errcode = 'P0001';
        end if;
      end if;
    end if;
    return new;
  end if;

  -- NB: PL/pgSQL resolves every NEW.<field> of an expression when it is prepared, so fields that only some
  -- tables have are read only inside a branch of their own table (never in the same condition as tg_table_name).
  if tg_table_name in ('ws_documents','ws_files') then
    if new.folder_id is not null
       and (tg_op = 'INSERT' or new.folder_id is distinct from old.folder_id or new.project_id is distinct from old.project_id) then
      select f.project_id, f.workspace_id into fp, fws from public.ws_folders f where f.id = new.folder_id;
      if fws is distinct from new.workspace_id then raise exception 'bad_folder' using errcode = '42501'; end if;
      if fp is distinct from new.project_id then
        if tg_op = 'UPDATE' and new.project_id is distinct from old.project_id and new.folder_id is not distinct from old.folder_id then
          new.folder_id := null;     -- moved to another project without choosing a folder
        else
          new.project_id := fp;      -- placed into a folder → takes the folder's project
        end if;
      end if;
    end if;
  end if;

  if tg_table_name = 'ws_tasks' then
    if new.document_id is not null and (tg_op = 'INSERT' or new.document_id is distinct from old.document_id) and not exists (
         select 1 from public.ws_documents d where d.id = new.document_id and d.workspace_id = new.workspace_id) then
      raise exception 'bad_document' using errcode = '42501';
    end if;
    if new.status = 'done' and (tg_op = 'INSERT' or old.status <> 'done') then new.completed_at := now(); end if;
    if new.status <> 'done' then new.completed_at := null; end if;
  end if;

  if tg_table_name = 'ws_projects' then
    if new.status = 'archived' and (tg_op = 'INSERT' or old.status <> 'archived') then new.archived_at := now(); end if;
    if new.status = 'active' then new.archived_at := null; end if;
    if new.cover_path is not null and split_part(new.cover_path, '/', 1) <> new.workspace_id::text then
      raise exception 'bad_path' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;


-- Self-test (everything inside is rolled back)
do $$
declare w uuid; p uuid; f uuid; d uuid;
begin
  select id into w from public.ws_workspaces limit 1;
  if w is null then raise notice 'no workspace yet — open AF STUDIO once, then the test can run'; return; end if;
  begin
    insert into public.ws_projects (workspace_id, title) values (w, '__af_selftest') returning id into p;
    insert into public.ws_folders (workspace_id, project_id, name) values (w, p, 'folder') returning id into f;
    insert into public.ws_folders (workspace_id, parent_id, name) values (w, f, 'subfolder');
    insert into public.ws_documents (workspace_id, project_id, folder_id, title, content_html) values (w, p, f, 'doc', '<p>x</p>') returning id into d;
    insert into public.ws_tasks (workspace_id, project_id, document_id, title, status, priority) values (w, p, d, 'task', 'todo', 'high');
    update public.ws_tasks set status = 'done' where project_id = p;
    update public.ws_documents set title = 'doc 2', folder_id = null where id = d;
    update public.ws_projects set status = 'archived' where id = p;
    update public.ws_projects set deleted_at = now() where id = p;
    raise exception 'af_selftest_ok';
  exception when others then
    if sqlerrm <> 'af_selftest_ok' then raise; end if;
  end;
end $$;

select true as workspace_ok;
