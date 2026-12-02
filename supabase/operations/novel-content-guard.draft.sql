-- REVIEW ONLY. Outside migrations. Invoke through novel-content-guard.deploy.sql
-- after preflight, backup and cutover approval. Does not change existing contents.
do $$
begin
  if current_setting('novel_content_guard.approved', true) is distinct from 'on' then
    raise exception 'Use the reviewed deployment wrapper';
  end if;
  if not (select relrowsecurity from pg_class where oid = 'public.novels'::regclass)
     or not (select relrowsecurity from pg_class where oid = 'storage.objects'::regclass)
     or not (select relrowsecurity from pg_class where oid = 'storage.buckets'::regclass)
  then
    raise exception 'Expected novels and Storage RLS to be on';
  end if;
  if not exists (select 1 from storage.buckets b where b.id = 'novels' and not b.public
    and coalesce(to_jsonb(b)->>'versioning_status', 'DISABLED') = 'DISABLED') then
    raise exception 'Expected a private novels bucket without native S3 versioning';
  end if;
  if current_setting('session_replication_role') <> 'origin' or exists (
    select 1 from pg_roles r
    where r.rolname in ('anon','authenticated','authenticator','service_role','supabase_storage_admin')
      and has_parameter_privilege(r.oid, 'session_replication_role', 'SET')
  ) then
    raise exception 'Storage trigger protection requires origin sessions for client and Storage roles';
  end if;
  if not exists (
    select 1 from pg_index i
    where i.indrelid = 'public.novels'::regclass and i.indisunique and i.indisvalid
      and i.indimmediate and i.indpred is null and i.indexprs is null and i.indnkeyatts = 2
      and 2 = (select count(*)
        from unnest(i.indkey::smallint[]) with ordinality as k(attnum, key_order)
        join pg_attribute a on a.attrelid = i.indrelid and a.attnum = k.attnum
        where k.key_order <= i.indnkeyatts and a.attname in ('user_id', 'id'))
  ) then
    raise exception 'Expected immediate unique key on novels(user_id,id)';
  end if;
  if exists (
    select 1 from (values ('public.novels', 'user_id', 'uuid'), ('public.novels', 'id', 'text'),
      ('public.novels', 'chapter_count', 'integer'), ('public.novels', 'content_updated_at', 'bigint'),
      ('public.novels', 'content_path', 'text'), ('storage.objects', 'owner_id', 'text')) v(rel, col, typ)
    where not exists (
      select 1 from pg_attribute a where a.attrelid = v.rel::regclass and a.attname = v.col
        and not a.attisdropped and a.atttypid = v.typ::regtype
    )
  ) then
    raise exception 'Unexpected column type; review preflight before installing';
  end if;
end;
$$;

create role novel_content_rpc_owner nologin noinherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls;
grant novel_content_rpc_owner to current_user;
create schema novel_content_guard;
revoke all on schema novel_content_guard from public, anon, authenticated, service_role;
create table novel_content_guard.published_paths (path text primary key);
revoke all on novel_content_guard.published_paths from public, anon, authenticated, service_role;

-- Claim already published versioned paths. Legacy paths stay readable, but cannot be republished.
insert into novel_content_guard.published_paths(path)
select distinct content_path from public.novels
where content_path ~ '[.][0-9a-f-]{36}[.][0-9a-f]{64}[.](json[.]gz|zip)$';

grant usage on schema novel_content_guard, public, storage to novel_content_rpc_owner;
-- Hosted Supabase does not delegate auth schema grants to postgres.
-- Delegate only Supabase's request identity lookup, with no caller-supplied arguments.
create function novel_content_guard.request_user_id()
returns uuid language sql stable security definer set search_path = ''
as $$ select auth.uid() $$;
revoke all on function novel_content_guard.request_user_id() from public, anon, authenticated, service_role;
grant execute on function novel_content_guard.request_user_id() to novel_content_rpc_owner;
grant insert (path) on novel_content_guard.published_paths to novel_content_rpc_owner;
grant select (user_id, id, content_path, content_updated_at, chapter_count, deleted_at),
  update (content_path, content_updated_at, chapter_count),
  insert (user_id, id, title, description, cover, is_hidden, updated_at, deleted_at,
          content_path, content_updated_at, chapter_count)
on public.novels to novel_content_rpc_owner;
grant select (bucket_id, name, owner_id) on storage.objects to novel_content_rpc_owner;

create policy novel_content_rpc_read on public.novels for select to novel_content_rpc_owner
using (user_id = (select novel_content_guard.request_user_id()));
create policy novel_content_rpc_insert on public.novels for insert to novel_content_rpc_owner
with check (user_id = (select novel_content_guard.request_user_id()) and deleted_at is null);
create policy novel_content_rpc_update on public.novels for update to novel_content_rpc_owner
using (user_id = (select novel_content_guard.request_user_id()) and deleted_at is null)
with check (user_id = (select novel_content_guard.request_user_id()) and deleted_at is null);
create policy novel_content_rpc_storage_read on storage.objects for select to novel_content_rpc_owner
using (bucket_id = 'novels' and owner_id = (select novel_content_guard.request_user_id())::text);

-- Restrictive policies cannot be weakened by an overlapping permissive policy.
-- SELECT policies and every other bucket keep their existing rules.
create policy novel_content_immutable_insert on storage.objects
as restrictive for insert to public
with check (
  bucket_id <> 'novels' or (
    owner_id = (select auth.uid())::text
    and split_part(name, '/', 1) = (select auth.uid())::text
    and name ~ '^[^/]+/[^/]+[.][0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.][0-9a-f]{64}[.](json[.]gz|zip)$'
  )
);
create policy novel_content_immutable_update on storage.objects
as restrictive for update to public
using (bucket_id <> 'novels') with check (bucket_id <> 'novels');
create policy novel_content_immutable_delete on storage.objects
as restrictive for delete to public using (bucket_id <> 'novels');
create policy novel_content_bucket_immutable_update on storage.buckets
as restrictive for update to public using (id <> 'novels') with check (id <> 'novels');
create policy novel_content_bucket_immutable_delete on storage.buckets
as restrictive for delete to public using (id <> 'novels');
create policy novel_metadata_owner_update on public.novels
as restrictive for update to anon, authenticated
using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create function novel_content_guard.protect_novel_row()
returns trigger language plpgsql security invoker set search_path = ''
as $$
begin
  if tg_op in ('DELETE', 'TRUNCATE') then
    if auth.uid() is not null or current_user in ('anon', 'authenticated', 'novel_content_rpc_owner') then
      raise exception 'Use novel soft deletion' using errcode = '42501';
    end if;
    if tg_op = 'DELETE' then return old; end if;
    return null;
  end if;
  if current_user = 'novel_content_rpc_owner' then return new; end if;
  if tg_op = 'INSERT' then
    raise exception 'Novel creation requires publish_novel_content' using errcode = '42501';
  end if;
  if (new.user_id, new.id, new.content_path, new.chapter_count, new.content_updated_at)
     is distinct from (old.user_id, old.id, old.content_path, old.chapter_count, old.content_updated_at)
  then
    raise exception 'Novel publication requires publish_novel_content' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function novel_content_guard.protect_novel_row() from public, anon, authenticated;
create trigger guard_novel_content_direct_write after insert or update or delete on public.novels
for each row execute function novel_content_guard.protect_novel_row();
create trigger guard_novel_content_truncate before truncate on public.novels
for each statement execute function novel_content_guard.protect_novel_row();
alter table public.novels enable always trigger guard_novel_content_direct_write;
alter table public.novels enable always trigger guard_novel_content_truncate;

-- TRUNCATE ignores RLS. A full Storage truncate would delete the protected bucket or its objects.
create trigger guard_novel_content_storage_truncate before truncate on storage.objects
for each statement execute function novel_content_guard.protect_novel_row();
create trigger guard_novel_content_storage_truncate before truncate on storage.buckets
for each statement execute function novel_content_guard.protect_novel_row();
-- Hosted Supabase grants postgres TRIGGER, while the managed owner controls ALTER TABLE.
-- Keep the Storage triggers enabled in origin mode and verify the roles above.

-- Signed uploads can reach Storage's privileged file commit after an earlier policy check.
-- Also protect the metadata switch beneath that API. Insertion of a new path remains possible.
create function novel_content_guard.protect_existing_object()
returns trigger language plpgsql security invoker set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if old.bucket_id = 'novels' then
      raise exception 'Novel content objects are retained' using errcode = '42501';
    end if;
    return old;
  end if;
  if (old.bucket_id = 'novels' or new.bucket_id = 'novels')
     and (to_jsonb(new) - 'last_accessed_at' - 'updated_at') is distinct from
         (to_jsonb(old) - 'last_accessed_at' - 'updated_at')
  then
    raise exception 'Novel content objects are immutable' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function novel_content_guard.protect_existing_object() from public, anon, authenticated, service_role;
create trigger guard_novel_existing_object after update or delete on storage.objects
for each row execute function novel_content_guard.protect_existing_object();

create function public.publish_novel_content(
  p_novel_id text, p_expected_path text, p_expected_updated_at bigint, p_expected_count integer,
  p_new_path text, p_new_updated_at bigint, p_new_count integer, p_create jsonb
)
returns table (id text, content_path text, content_updated_at bigint, chapter_count integer)
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  actor uuid := novel_content_guard.request_user_id();
  prefix text := actor::text || '/' || p_novel_id || '.';
  result_id text;
  result_path text;
  result_time bigint;
  result_count integer;
begin
  if actor is null then
    raise exception 'Authenticated user required' using errcode = '42501';
  end if;
  if p_novel_id is null or p_novel_id = '' or strpos(p_novel_id, '/') > 0
     or p_new_path is null or left(p_new_path, length(prefix)) is distinct from prefix
     or substr(p_new_path, length(prefix) + 1) !~
       '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.][0-9a-f]{64}[.](json[.]gz|zip)$'
     or p_new_path is not distinct from p_expected_path
     or p_new_count is null or p_new_count < 0
     or p_new_updated_at is null or p_new_updated_at <= coalesce(p_expected_updated_at, 0)
     or (p_create is not null and (
       jsonb_typeof(p_create) <> 'object' or p_create ?| array['user_id', 'id', 'deleted_at']
       or p_expected_path is not null or p_expected_updated_at is not null or p_expected_count is not null
     ))
     or not exists (
       select 1 from storage.objects o where o.bucket_id = 'novels' and o.name = p_new_path
         and o.owner_id = actor::text
     )
  then
    raise exception 'Invalid or unowned staged novel version' using errcode = '22023';
  end if;

  if p_create is not null then
    insert into public.novels as n
      (user_id, id, title, description, cover, is_hidden, updated_at, deleted_at,
       content_path, content_updated_at, chapter_count)
    values (actor, p_novel_id, coalesce(p_create->>'title', ''),
      coalesce(p_create->>'description', ''), coalesce(p_create->>'cover', ''),
      coalesce((p_create->>'is_hidden')::boolean, false),
      coalesce((p_create->>'updated_at')::bigint, p_new_updated_at), null,
      p_new_path, p_new_updated_at, p_new_count)
    on conflict (user_id, id) do nothing
    returning n.id, n.content_path, n.content_updated_at, n.chapter_count
    into result_id, result_path, result_time, result_count;
  else
    update public.novels as n
    set content_path = p_new_path, content_updated_at = p_new_updated_at, chapter_count = p_new_count
    where n.user_id = actor and n.id = p_novel_id and n.deleted_at is null
      and n.content_path is not distinct from p_expected_path
      and n.content_updated_at is not distinct from p_expected_updated_at
      and n.chapter_count is not distinct from p_expected_count
    returning n.id, n.content_path, n.content_updated_at, n.chapter_count
    into result_id, result_path, result_time, result_count;
  end if;

  if found then
    -- A duplicate claim raises and rolls back the pointer write in the same transaction.
    insert into novel_content_guard.published_paths(path) values (result_path);
    return query select result_id, result_path, result_time, result_count;
  end if;
end;
$$;

grant create on schema public to novel_content_rpc_owner;
alter function public.publish_novel_content(text, text, bigint, integer, text, bigint, integer, jsonb)
  owner to novel_content_rpc_owner;
revoke create on schema public from novel_content_rpc_owner;
revoke all on function public.publish_novel_content(text, text, bigint, integer, text, bigint, integer, jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.publish_novel_content(text, text, bigint, integer, text, bigint, integer, jsonb)
  to authenticated;
revoke novel_content_rpc_owner from current_user;
