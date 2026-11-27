-- =====================================================================
-- AF STUDIO — Phase 3: Universal Workspace
-- Проекты, папки, документы (+ версии), файлы, задачи, избранное, недавние, активность, поиск.
--
-- • Только НОВЫЕ объекты с префиксом ws_. Старые таблицы (projects, files, favorites …),
--   их данные и политики не изменяются.
-- • Модель доступа рассчитана на команды: workspace → members (owner / editor / viewer).
--   Сейчас у каждого пользователя одно личное пространство (создаётся автоматически).
-- • RLS на каждой таблице, анонимным посетителям — ничего.
-- • Файлы — приватный бакет workspace-files, путь <workspace_id>/<uuid>/<имя>.
--   Тип и размер проверяет Storage (allowed_mime_types / file_size_limit) и триггер БД
--   (размер и MIME берутся из самого объекта Storage, а не из запроса клиента).
-- • Безопасно запускать повторно. Откат: supabase/rollback/20261128000001_workspace_down.sql
-- =====================================================================

create extension if not exists pg_trgm with schema extensions;

-- ---------------------------------------------------------------------
-- 1. Workspaces & members
-- ---------------------------------------------------------------------
create table if not exists public.ws_workspaces (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null references public.profiles(id) on delete cascade,
  name        text not null default 'Personal' check (char_length(name) between 1 and 120),
  personal    boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create unique index if not exists ws_workspaces_personal_uq on public.ws_workspaces(owner_id) where personal;

create table if not exists public.ws_members (
  workspace_id uuid not null references public.ws_workspaces(id) on delete cascade,
  user_id      uuid not null references public.profiles(id) on delete cascade,
  role         text not null default 'editor' check (role in ('owner','editor','viewer')),
  created_at   timestamptz not null default now(),
  primary key (workspace_id, user_id)
);
create index if not exists ws_members_user_idx on public.ws_members(user_id);

-- Access helpers. SECURITY DEFINER: they read ws_members without recursing into its own RLS.
create or replace function public.ws_can_read(p_ws uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.ws_members m where m.workspace_id = p_ws and m.user_id = auth.uid());
$$;
create or replace function public.ws_can_write(p_ws uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.ws_members m where m.workspace_id = p_ws and m.user_id = auth.uid() and m.role in ('owner','editor'));
$$;
-- Storage paths start with the workspace id: '<workspace_id>/...'
create or replace function public.ws_can_read_path(p_name text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.ws_members m where m.workspace_id::text = split_part(p_name, '/', 1) and m.user_id = auth.uid());
$$;
create or replace function public.ws_can_write_path(p_name text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.ws_members m where m.workspace_id::text = split_part(p_name, '/', 1) and m.user_id = auth.uid() and m.role in ('owner','editor'));
$$;

-- The caller's personal workspace (created on first use — existing accounts keep working).
create or replace function public.ws_ensure_personal()
returns uuid language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  if auth.uid() is null then raise exception 'unauthorized' using errcode = '42501'; end if;
  select id into v from public.ws_workspaces where owner_id = auth.uid() and personal limit 1;
  if v is null then
    insert into public.ws_workspaces (owner_id, name, personal) values (auth.uid(), 'Personal', true)
      on conflict (owner_id) where personal do nothing
      returning id into v;
    if v is null then select id into v from public.ws_workspaces where owner_id = auth.uid() and personal limit 1; end if;
  end if;
  insert into public.ws_members (workspace_id, user_id, role) values (v, auth.uid(), 'owner') on conflict do nothing;
  return v;
end $$;

-- ---------------------------------------------------------------------
-- 2. Content tables
-- ---------------------------------------------------------------------
create table if not exists public.ws_projects (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.ws_workspaces(id) on delete cascade,
  created_by   uuid references public.profiles(id) on delete set null,
  title        text not null check (char_length(title) between 1 and 160),
  description  text not null default '' check (char_length(description) <= 5000),
  icon         text not null default 'projects' check (icon ~ '^[a-zA-Z]{1,24}$'),
  color        text not null default 'gray' check (color in ('gray','blue','teal','green','amber','orange','red','violet')),
  cover_path   text check (cover_path is null or char_length(cover_path) <= 400),
  status       text not null default 'active' check (status in ('active','archived')),
  archived_at  timestamptz,
  deleted_at   timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index if not exists ws_projects_ws_idx on public.ws_projects(workspace_id, updated_at desc);

create table if not exists public.ws_folders (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.ws_workspaces(id) on delete cascade,
  project_id   uuid references public.ws_projects(id) on delete cascade,
  parent_id    uuid references public.ws_folders(id) on delete cascade,
  created_by   uuid references public.profiles(id) on delete set null,
  name         text not null check (char_length(name) between 1 and 120),
  color        text not null default 'gray' check (color in ('gray','blue','teal','green','amber','orange','red','violet')),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  check (parent_id is null or parent_id <> id)
);
create index if not exists ws_folders_scope_idx on public.ws_folders(workspace_id, project_id, parent_id);

create table if not exists public.ws_documents (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.ws_workspaces(id) on delete cascade,
  project_id   uuid references public.ws_projects(id) on delete cascade,
  folder_id    uuid references public.ws_folders(id) on delete set null,
  created_by   uuid references public.profiles(id) on delete set null,
  updated_by   uuid references public.profiles(id) on delete set null,
  title        text not null default '' check (char_length(title) <= 200),
  content_html text not null default '' check (char_length(content_html) <= 1000000),
  content_text text not null default '' check (char_length(content_text) <= 400000),
  word_count   int not null default 0 check (word_count >= 0),
  deleted_at   timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index if not exists ws_documents_ws_idx on public.ws_documents(workspace_id, updated_at desc);
create index if not exists ws_documents_scope_idx on public.ws_documents(project_id, folder_id);
create index if not exists ws_documents_title_trgm on public.ws_documents using gin (title extensions.gin_trgm_ops);
create index if not exists ws_documents_text_trgm on public.ws_documents using gin (content_text extensions.gin_trgm_ops);

create table if not exists public.ws_document_versions (
  id           bigint generated always as identity primary key,
  document_id  uuid not null references public.ws_documents(id) on delete cascade,
  workspace_id uuid not null references public.ws_workspaces(id) on delete cascade,
  created_by   uuid references public.profiles(id) on delete set null,
  title        text not null default '',
  content_html text not null default '' check (char_length(content_html) <= 1000000),
  word_count   int not null default 0,
  created_at   timestamptz not null default now()
);
create index if not exists ws_versions_doc_idx on public.ws_document_versions(document_id, created_at desc);

create table if not exists public.ws_files (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.ws_workspaces(id) on delete cascade,
  project_id   uuid references public.ws_projects(id) on delete cascade,
  folder_id    uuid references public.ws_folders(id) on delete set null,
  created_by   uuid references public.profiles(id) on delete set null,
  bucket       text not null default 'workspace-files' check (bucket = 'workspace-files'),
  path         text not null unique check (char_length(path) <= 400),
  name         text not null check (char_length(name) between 1 and 200),
  ext          text not null default '' check (ext ~ '^[a-z0-9]{0,10}$'),
  mime         text not null default 'application/octet-stream',
  size         bigint not null check (size > 0 and size <= 52428800),
  deleted_at   timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index if not exists ws_files_ws_idx on public.ws_files(workspace_id, created_at desc);
create index if not exists ws_files_scope_idx on public.ws_files(project_id, folder_id);
create index if not exists ws_files_name_trgm on public.ws_files using gin (name extensions.gin_trgm_ops);

create table if not exists public.ws_tasks (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.ws_workspaces(id) on delete cascade,
  project_id   uuid references public.ws_projects(id) on delete cascade,
  document_id  uuid references public.ws_documents(id) on delete set null,
  created_by   uuid references public.profiles(id) on delete set null,
  assignee_id  uuid references public.profiles(id) on delete set null,   -- reserved for teams
  title        text not null check (char_length(title) between 1 and 300),
  description  text not null default '' check (char_length(description) <= 10000),
  status       text not null default 'todo' check (status in ('todo','in_progress','in_review','done')),
  priority     text not null default 'medium' check (priority in ('low','medium','high','urgent')),
  due_date     date,
  sort         double precision not null default 0,
  completed_at timestamptz,
  deleted_at   timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index if not exists ws_tasks_ws_idx on public.ws_tasks(workspace_id, status, sort);
create index if not exists ws_tasks_project_idx on public.ws_tasks(project_id);
create index if not exists ws_tasks_due_idx on public.ws_tasks(workspace_id, due_date) where due_date is not null and deleted_at is null;
create index if not exists ws_tasks_title_trgm on public.ws_tasks using gin (title extensions.gin_trgm_ops);

-- Polymorphic per-user lists. entity_type ∈ project | document | folder | file | task
create table if not exists public.ws_favorites (
  user_id      uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  workspace_id uuid not null references public.ws_workspaces(id) on delete cascade,
  entity_type  text not null check (entity_type in ('project','document','folder','file','task')),
  entity_id    uuid not null,
  created_at   timestamptz not null default now(),
  primary key (user_id, entity_type, entity_id)
);
create index if not exists ws_favorites_ws_idx on public.ws_favorites(workspace_id);

create table if not exists public.ws_recent (
  user_id      uuid not null references public.profiles(id) on delete cascade,
  workspace_id uuid not null references public.ws_workspaces(id) on delete cascade,
  entity_type  text not null check (entity_type in ('project','document','folder','file','task')),
  entity_id    uuid not null,
  opened_at    timestamptz not null default now(),
  primary key (user_id, entity_type, entity_id)
);
create index if not exists ws_recent_user_idx on public.ws_recent(user_id, opened_at desc);

create table if not exists public.ws_activity (
  id           bigint generated always as identity primary key,
  workspace_id uuid not null references public.ws_workspaces(id) on delete cascade,
  actor_id     uuid references public.profiles(id) on delete set null,
  entity_type  text not null,
  entity_id    uuid not null,
  project_id   uuid,
  action       text not null,
  title        text not null default '',
  meta         jsonb not null default '{}'::jsonb,
  created_at   timestamptz not null default now()
);
create index if not exists ws_activity_ws_idx on public.ws_activity(workspace_id, created_at desc);
create index if not exists ws_activity_project_idx on public.ws_activity(project_id, created_at desc);
create index if not exists ws_activity_entity_idx on public.ws_activity(entity_id, created_at desc);

-- ---------------------------------------------------------------------
-- 3. Triggers: stamps, integrity of references, server-side file checks
-- ---------------------------------------------------------------------
-- created_by / timestamps are set by the server; workspace and author can never be changed.
create or replace function public.ws_stamp()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- the workspace is being deleted (account deletion cascade): nothing to stamp
  if not exists (select 1 from public.ws_workspaces w where w.id = new.workspace_id) then return new; end if;
  if tg_op = 'INSERT' then
    if auth.uid() is not null then new.created_by := auth.uid(); end if;
    new.created_at := now();
  else
    new.workspace_id := old.workspace_id;
    new.created_by := old.created_by;
    new.created_at := old.created_at;
  end if;
  new.updated_at := now();
  if tg_table_name = 'ws_documents' and auth.uid() is not null then new.updated_by := auth.uid(); end if;
  return new;
end $$;

-- project / folder / document references must stay inside the same workspace.
-- Folder is the source of truth for the project of a document or file inside it.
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

-- A folder moved to another project takes its subtree and materials with it (AFTER: children see the new value).
create or replace function public.ws_folder_cascade()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.project_id is distinct from old.project_id then
    update public.ws_folders set project_id = new.project_id where parent_id = new.id;
    update public.ws_documents set project_id = new.project_id where folder_id = new.id;
    update public.ws_files set project_id = new.project_id where folder_id = new.id;
  end if;
  return null;
end $$;

-- File rows describe real Storage objects of the same workspace; size and type come from Storage.
create or replace function public.ws_files_validate()
returns trigger language plpgsql security definer set search_path = public, storage as $$
declare o record; v_ext text; cnt int;
begin
  if tg_op = 'UPDATE' then
    new.path := old.path; new.bucket := old.bucket; new.size := old.size; new.mime := old.mime; new.ext := old.ext;
    return new;
  end if;
  if split_part(new.path, '/', 1) <> new.workspace_id::text then raise exception 'bad_path' using errcode = '42501'; end if;
  select so.metadata into o from storage.objects so where so.bucket_id = 'workspace-files' and so.name = new.path;
  if not found then raise exception 'file_missing' using errcode = 'P0001'; end if;
  new.size := coalesce(nullif(o.metadata->>'size', '')::bigint, new.size);
  new.mime := coalesce(nullif(o.metadata->>'mimetype', ''), new.mime);
  v_ext := lower(coalesce(substring(new.name from '\.([A-Za-z0-9]{1,10})$'), ''));
  new.ext := v_ext;
  if v_ext not in ('pdf','doc','docx','xls','xlsx','ppt','pptx','odt','ods','odp','rtf','txt','md','csv','json',
                   'png','jpg','jpeg','webp','gif','avif','svg','heic',
                   'zip','rar','7z','mp3','wav','m4a','mp4','mov','webm','glb','gltf','obj','fbx','blend','stl','psd','ai','fig','sketch') then
    raise exception 'file_type' using errcode = 'P0001';
  end if;
  if new.size <= 0 or new.size > 52428800 then raise exception 'file_too_big' using errcode = 'P0001'; end if;
  if auth.uid() is not null then
    select count(*) into cnt from public.ws_files where created_by = auth.uid() and created_at > now() - interval '1 hour';
    if cnt >= 300 then raise exception 'rate_limited' using errcode = 'P0001'; end if;
  end if;
  return new;
end $$;

-- Document versions: workspace and author from the document / session; keep the last 50.
create or replace function public.ws_versions_bi()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  select d.workspace_id into new.workspace_id from public.ws_documents d where d.id = new.document_id;
  if new.workspace_id is null or not public.ws_can_write(new.workspace_id) then raise exception 'forbidden' using errcode = '42501'; end if;
  new.created_by := auth.uid(); new.created_at := now();
  return new;
end $$;
create or replace function public.ws_versions_ai()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  delete from public.ws_document_versions where document_id = new.document_id and id not in (
    select id from public.ws_document_versions where document_id = new.document_id order by created_at desc, id desc limit 50);
  return null;
end $$;

-- Favorites: the entity must exist in a workspace the user can read.
create or replace function public.ws_entity_workspace(p_type text, p_id uuid)
returns uuid language plpgsql stable security definer set search_path = public as $$
declare v uuid;
begin
  case p_type
    when 'project'  then select workspace_id into v from public.ws_projects  where id = p_id;
    when 'document' then select workspace_id into v from public.ws_documents where id = p_id;
    when 'folder'   then select workspace_id into v from public.ws_folders   where id = p_id;
    when 'file'     then select workspace_id into v from public.ws_files     where id = p_id;
    when 'task'     then select workspace_id into v from public.ws_tasks     where id = p_id;
    else v := null;
  end case;
  return v;
end $$;
create or replace function public.ws_favorites_bi()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.user_id := auth.uid();
  new.workspace_id := public.ws_entity_workspace(new.entity_type, new.entity_id);
  if new.workspace_id is null or not public.ws_can_read(new.workspace_id) then raise exception 'forbidden' using errcode = '42501'; end if;
  return new;
end $$;

-- Hard delete of an entity removes it from favorites / recent of every user.
create or replace function public.ws_forget_entity()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  delete from public.ws_favorites where entity_id = old.id;
  delete from public.ws_recent where entity_id = old.id;
  return null;
end $$;

-- Activity log (useful events only; edits of the same object are merged for 30 minutes).
create or replace function public.ws_log()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  typ text := case tg_table_name when 'ws_projects' then 'project' when 'ws_documents' then 'document'
               when 'ws_files' then 'file' when 'ws_tasks' then 'task' else 'folder' end;
  j jsonb := to_jsonb(new); o jsonb; act text := null; meta jsonb := '{}'::jsonb;
  ttl text; pid uuid;
begin
  if not exists (select 1 from public.ws_workspaces w where w.id = new.workspace_id) then return null; end if;
  ttl := coalesce(j->>'title', j->>'name', '');
  pid := case when typ = 'project' then new.id else nullif(j->>'project_id', '')::uuid end;
  -- the project is being deleted forever: its materials go with it, nothing to log
  if typ <> 'project' and pid is not null and not exists (select 1 from public.ws_projects px where px.id = pid) then return null; end if;
  if tg_op = 'INSERT' then
    act := case when typ = 'file' then 'uploaded' else 'created' end;
  else
    o := to_jsonb(old);
    if (j - 'updated_at' - 'updated_by') = (o - 'updated_at' - 'updated_by') then return null; end if;
    if (o->>'deleted_at') is null and (j->>'deleted_at') is not null then act := 'trashed';
    elsif (o->>'deleted_at') is not null and (j->>'deleted_at') is null then act := 'restored';
    elsif typ = 'project' and (o->>'status') is distinct from (j->>'status') then
      act := case when j->>'status' = 'archived' then 'archived' else 'unarchived' end;
    elsif typ = 'task' and (o->>'status') is distinct from (j->>'status') then
      act := case when j->>'status' = 'done' then 'completed' else 'status' end;
      meta := jsonb_build_object('from', o->>'status', 'to', j->>'status');
    elsif coalesce(o->>'title', o->>'name') is distinct from ttl then
      act := 'renamed'; meta := jsonb_build_object('from', coalesce(o->>'title', o->>'name'));
    elsif (o->>'project_id') is distinct from (j->>'project_id') or (o->>'folder_id') is distinct from (j->>'folder_id')
       or (o->>'parent_id') is distinct from (j->>'parent_id') then
      act := 'moved';
    elsif typ = 'document' and (o->>'content_html') is distinct from (j->>'content_html') then act := 'edited';
    else act := 'updated';
    end if;
    if act in ('edited','updated') and exists (
        select 1 from public.ws_activity a where a.entity_id = new.id and a.action = act
          and a.actor_id is not distinct from auth.uid() and a.created_at > now() - interval '30 minutes') then
      return null;
    end if;
  end if;
  insert into public.ws_activity (workspace_id, actor_id, entity_type, entity_id, project_id, action, title, meta)
  values (new.workspace_id, auth.uid(), typ, new.id, pid, act, left(coalesce(nullif(ttl, ''), '—'), 200), meta);
  return null;
end $$;

do $$
declare t text;
begin
  foreach t in array array['ws_projects','ws_folders','ws_documents','ws_files','ws_tasks'] loop
    execute format('drop trigger if exists trg_%1$s_stamp on public.%1$I;', t);
    execute format('create trigger trg_%1$s_stamp before insert or update on public.%1$I for each row execute function public.ws_stamp();', t);
    execute format('drop trigger if exists trg_%1$s_refs on public.%1$I;', t);
    execute format('create trigger trg_%1$s_refs before insert or update on public.%1$I for each row execute function public.ws_check_refs();', t);
    execute format('drop trigger if exists trg_%1$s_log on public.%1$I;', t);
    execute format('create trigger trg_%1$s_log after insert or update on public.%1$I for each row execute function public.ws_log();', t);
    execute format('drop trigger if exists trg_%1$s_forget on public.%1$I;', t);
    execute format('create trigger trg_%1$s_forget after delete on public.%1$I for each row execute function public.ws_forget_entity();', t);
  end loop;
end $$;
drop trigger if exists trg_ws_folders_cascade on public.ws_folders;
create trigger trg_ws_folders_cascade after update of project_id on public.ws_folders for each row execute function public.ws_folder_cascade();
drop trigger if exists trg_ws_files_validate on public.ws_files;
create trigger trg_ws_files_validate before insert or update on public.ws_files for each row execute function public.ws_files_validate();
drop trigger if exists trg_ws_versions_bi on public.ws_document_versions;
create trigger trg_ws_versions_bi before insert on public.ws_document_versions for each row execute function public.ws_versions_bi();
drop trigger if exists trg_ws_versions_ai on public.ws_document_versions;
create trigger trg_ws_versions_ai after insert on public.ws_document_versions for each row execute function public.ws_versions_ai();
drop trigger if exists trg_ws_favorites_bi on public.ws_favorites;
create trigger trg_ws_favorites_bi before insert on public.ws_favorites for each row execute function public.ws_favorites_bi();
drop trigger if exists trg_ws_workspaces_touch on public.ws_workspaces;
create trigger trg_ws_workspaces_touch before update on public.ws_workspaces for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------
-- 4. RPC
-- ---------------------------------------------------------------------
-- Remember that the caller opened something (keeps the last 60 per user).
create or replace function public.ws_touch(p_type text, p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  v := public.ws_entity_workspace(p_type, p_id);
  if v is null or not public.ws_can_read(v) then return; end if;
  insert into public.ws_recent (user_id, workspace_id, entity_type, entity_id, opened_at)
  values (auth.uid(), v, p_type, p_id, now())
  on conflict (user_id, entity_type, entity_id) do update set opened_at = now();
  delete from public.ws_recent r where r.user_id = auth.uid() and (r.entity_type, r.entity_id) not in (
    select entity_type, entity_id from public.ws_recent where user_id = auth.uid() order by opened_at desc limit 60);
end $$;

-- Delete a folder: its subfolders, documents and files move up to the parent (nothing is lost).
create or replace function public.ws_delete_folder(p_id uuid)
returns void language plpgsql security invoker set search_path = public as $$
declare f record;
begin
  select * into f from public.ws_folders where id = p_id;
  if not found then return; end if;
  if not public.ws_can_write(f.workspace_id) then raise exception 'forbidden' using errcode = '42501'; end if;
  update public.ws_folders set parent_id = f.parent_id where parent_id = p_id;
  update public.ws_documents set folder_id = f.parent_id where folder_id = p_id;
  update public.ws_files set folder_id = f.parent_id where folder_id = p_id;
  delete from public.ws_folders where id = p_id;
end $$;

-- Global search. SECURITY INVOKER: RLS decides what the caller may see.
create or replace function public.ws_search(p_query text, p_types text[] default null, p_limit int default 40)
returns table (entity_type text, id uuid, title text, snippet text, project_id uuid, folder_id uuid, updated_at timestamptz)
language plpgsql stable security invoker set search_path = public as $$
declare q text := trim(coalesce(p_query, '')); pat text; lim int := least(greatest(coalesce(p_limit, 40), 1), 100);
begin
  if char_length(q) < 2 then return; end if;
  pat := '%' || replace(replace(replace(left(q, 100), '\', '\\'), '%', '\%'), '_', '\_') || '%';
  return query
  select * from (
    select 'project'::text, p.id, p.title, left(p.description, 160), p.id, null::uuid, p.updated_at
      from public.ws_projects p
     where (p_types is null or 'project' = any(p_types)) and p.deleted_at is null and (p.title ilike pat or p.description ilike pat)
    union all
    select 'document', d.id, d.title,
           case when d.content_text ilike pat
                then substr(d.content_text, greatest(1, strpos(lower(d.content_text), lower(q)) - 50), 170) else left(d.content_text, 120) end,
           d.project_id, d.folder_id, d.updated_at
      from public.ws_documents d
     where (p_types is null or 'document' = any(p_types)) and d.deleted_at is null and (d.project_id is null or exists (select 1 from public.ws_projects px where px.id = d.project_id and px.deleted_at is null)) and (d.title ilike pat or d.content_text ilike pat)
    union all
    select 'folder', f.id, f.name, '', f.project_id, f.parent_id, f.updated_at
      from public.ws_folders f
     where (p_types is null or 'folder' = any(p_types)) and (f.project_id is null or exists (select 1 from public.ws_projects px where px.id = f.project_id and px.deleted_at is null)) and f.name ilike pat
    union all
    select 'file', fl.id, fl.name, upper(fl.ext), fl.project_id, fl.folder_id, fl.created_at
      from public.ws_files fl
     where (p_types is null or 'file' = any(p_types)) and fl.deleted_at is null and (fl.project_id is null or exists (select 1 from public.ws_projects px where px.id = fl.project_id and px.deleted_at is null)) and fl.name ilike pat
    union all
    select 'task', tk.id, tk.title, left(tk.description, 160), tk.project_id, null::uuid, tk.updated_at
      from public.ws_tasks tk
     where (p_types is null or 'task' = any(p_types)) and tk.deleted_at is null and (tk.project_id is null or exists (select 1 from public.ws_projects px where px.id = tk.project_id and px.deleted_at is null)) and (tk.title ilike pat or tk.description ilike pat)
  ) r (entity_type, id, title, snippet, project_id, folder_id, updated_at)
  order by (lower(r.title) like lower(q) || '%') desc, r.updated_at desc
  limit lim;
end $$;

-- ---------------------------------------------------------------------
-- 5. Row Level Security
-- ---------------------------------------------------------------------
do $$
declare t text; r record;
begin
  foreach t in array array['ws_workspaces','ws_members','ws_projects','ws_folders','ws_documents','ws_document_versions',
                           'ws_files','ws_tasks','ws_favorites','ws_recent','ws_activity'] loop
    execute format('alter table public.%I enable row level security;', t);
    for r in select policyname from pg_policies where schemaname = 'public' and tablename = t loop
      execute format('drop policy if exists %I on public.%I;', r.policyname, t);
    end loop;
  end loop;
end $$;

create policy ws_workspaces_select on public.ws_workspaces for select to authenticated using (public.ws_can_read(id));
create policy ws_workspaces_update on public.ws_workspaces for update to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());

create policy ws_members_select on public.ws_members for select to authenticated using (public.ws_can_read(workspace_id));

do $$
declare t text;
begin
  foreach t in array array['ws_projects','ws_folders','ws_documents','ws_files','ws_tasks'] loop
    execute format('create policy %1$s_select on public.%1$I for select to authenticated using (public.ws_can_read(workspace_id));', t);
    execute format('create policy %1$s_insert on public.%1$I for insert to authenticated with check (public.ws_can_write(workspace_id));', t);
    execute format('create policy %1$s_update on public.%1$I for update to authenticated using (public.ws_can_write(workspace_id)) with check (public.ws_can_write(workspace_id));', t);
    execute format('create policy %1$s_delete on public.%1$I for delete to authenticated using (public.ws_can_write(workspace_id));', t);
  end loop;
end $$;

create policy ws_versions_select on public.ws_document_versions for select to authenticated using (public.ws_can_read(workspace_id));
create policy ws_versions_insert on public.ws_document_versions for insert to authenticated with check (public.ws_can_write(workspace_id));

create policy ws_favorites_select on public.ws_favorites for select to authenticated using (user_id = auth.uid() and public.ws_can_read(workspace_id));
create policy ws_favorites_insert on public.ws_favorites for insert to authenticated with check (user_id = auth.uid() and public.ws_can_read(workspace_id));
create policy ws_favorites_delete on public.ws_favorites for delete to authenticated using (user_id = auth.uid());

create policy ws_recent_select on public.ws_recent for select to authenticated using (user_id = auth.uid() and public.ws_can_read(workspace_id));
create policy ws_recent_delete on public.ws_recent for delete to authenticated using (user_id = auth.uid());

create policy ws_activity_select on public.ws_activity for select to authenticated using (public.ws_can_read(workspace_id));

-- ---------------------------------------------------------------------
-- 6. Privileges (new tables are not covered by the 2.0 grants)
-- ---------------------------------------------------------------------
revoke all on public.ws_workspaces, public.ws_members, public.ws_projects, public.ws_folders, public.ws_documents,
  public.ws_document_versions, public.ws_files, public.ws_tasks, public.ws_favorites, public.ws_recent, public.ws_activity from anon;
grant all on public.ws_workspaces, public.ws_members, public.ws_projects, public.ws_folders, public.ws_documents,
  public.ws_document_versions, public.ws_files, public.ws_tasks, public.ws_favorites, public.ws_recent, public.ws_activity to service_role;
grant select, insert, update, delete on public.ws_projects, public.ws_folders, public.ws_documents, public.ws_files, public.ws_tasks to authenticated;
grant select on public.ws_workspaces, public.ws_members, public.ws_activity to authenticated;
grant update (name) on public.ws_workspaces to authenticated;
grant select, insert on public.ws_document_versions to authenticated;
grant select, insert, delete on public.ws_favorites to authenticated;
grant select, delete on public.ws_recent to authenticated;
grant usage, select on all sequences in schema public to authenticated;

revoke execute on function public.ws_stamp(), public.ws_check_refs(), public.ws_files_validate(), public.ws_versions_bi(),
  public.ws_versions_ai(), public.ws_favorites_bi(), public.ws_folder_cascade(), public.ws_forget_entity(), public.ws_log(),
  public.ws_entity_workspace(text, uuid) from public, anon, authenticated;
revoke execute on function public.ws_can_read(uuid), public.ws_can_write(uuid), public.ws_can_read_path(text), public.ws_can_write_path(text),
  public.ws_ensure_personal(), public.ws_touch(text, uuid), public.ws_delete_folder(uuid), public.ws_search(text, text[], int) from public, anon;
grant execute on function public.ws_can_read(uuid), public.ws_can_write(uuid), public.ws_can_read_path(text), public.ws_can_write_path(text),
  public.ws_ensure_personal(), public.ws_touch(text, uuid), public.ws_delete_folder(uuid), public.ws_search(text, text[], int) to authenticated;

-- ---------------------------------------------------------------------
-- 7. Storage: private bucket workspace-files
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('workspace-files', 'workspace-files', false, 52428800, array[
    'application/pdf','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-powerpoint','application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/vnd.oasis.opendocument.text','application/vnd.oasis.opendocument.spreadsheet','application/vnd.oasis.opendocument.presentation',
    'application/rtf','text/plain','text/markdown','text/csv','application/json',
    'image/jpeg','image/png','image/webp','image/gif','image/avif','image/svg+xml','image/heic',
    'application/zip','application/x-zip-compressed','application/vnd.rar','application/x-rar-compressed','application/x-7z-compressed',
    'audio/mpeg','audio/wav','audio/x-wav','audio/mp4','video/mp4','video/quicktime','video/webm',
    'model/gltf-binary','model/gltf+json','model/stl','image/vnd.adobe.photoshop','application/postscript','application/octet-stream'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "wsf_read" on storage.objects;
drop policy if exists "wsf_insert" on storage.objects;
drop policy if exists "wsf_delete" on storage.objects;
create policy "wsf_read" on storage.objects for select to authenticated
  using (bucket_id = 'workspace-files' and public.ws_can_read_path(name));
create policy "wsf_insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'workspace-files' and public.ws_can_write_path(name));
create policy "wsf_delete" on storage.objects for delete to authenticated
  using (bucket_id = 'workspace-files' and public.ws_can_write_path(name));
-- No UPDATE policy: an uploaded object can never be overwritten from the browser.

-- ---------------------------------------------------------------------
-- 8. Existing accounts: personal workspace for every profile
-- ---------------------------------------------------------------------
insert into public.ws_workspaces (owner_id, name, personal)
select p.id, 'Personal', true from public.profiles p
where not exists (select 1 from public.ws_workspaces w where w.owner_id = p.id and w.personal);
insert into public.ws_members (workspace_id, user_id, role)
select w.id, w.owner_id, 'owner' from public.ws_workspaces w
on conflict do nothing;

-- ---------------------------------------------------------------------
-- Check (expected: every column = true)
-- ---------------------------------------------------------------------
select
  (select count(*) from pg_tables where schemaname = 'public' and tablename like 'ws\_%') = 11 as tables_created,
  (select bool_and(rowsecurity) from pg_tables where schemaname = 'public' and tablename like 'ws\_%') as rls_everywhere,
  exists (select 1 from storage.buckets where id = 'workspace-files' and not public) as private_bucket,
  not has_table_privilege('anon', 'public.ws_documents', 'select') as anon_blocked,
  not has_table_privilege('authenticated', 'public.ws_activity', 'insert') as activity_read_only;
