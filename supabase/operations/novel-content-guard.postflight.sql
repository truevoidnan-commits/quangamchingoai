-- Read-only assertions. Also called inside the deployment transaction.
do $$
declare
  rpc regprocedure := 'public.publish_novel_content(text,text,bigint,integer,text,bigint,integer,jsonb)'::regprocedure;
  identity_lookup regprocedure := 'novel_content_guard.request_user_id()'::regprocedure;
  owner_oid oid := 'novel_content_rpc_owner'::regrole;
begin
  if not exists (
    select 1 from pg_proc where oid = rpc and proowner = owner_oid and prosecdef
      and (proconfig @> array['search_path=""'] or proconfig @> array['search_path='])
  ) then raise exception 'Unexpected RPC owner, security or search path'; end if;
  if exists (select 1 from pg_roles r where r.oid = owner_oid and
     (r.rolcanlogin or r.rolsuper or r.rolbypassrls or r.rolinherit or r.rolcreaterole))
     or exists (
       select 1 from pg_auth_members m
       where m.member = owner_oid or (m.roleid = owner_oid and (
         m.member = 'postgres'::regrole and m.grantor = to_regrole('supabase_admin') and m.admin_option
         and coalesce((to_jsonb(m)->>'inherit_option')::boolean, true) = false
         and coalesce((to_jsonb(m)->>'set_option')::boolean, true) = false
       ) is not true)
     )
     or has_schema_privilege(owner_oid, 'public', 'create')
     or has_table_privilege(owner_oid, 'public.novels', 'delete')
     or has_table_privilege(owner_oid, 'public.novels', 'update')
  then raise exception 'Overprivileged RPC owner'; end if;
  if not has_function_privilege('authenticated', rpc, 'execute') or exists (
    select 1 from pg_proc p, lateral aclexplode(p.proacl) a
    where p.oid = rpc and a.privilege_type = 'EXECUTE'
      and a.grantee not in (owner_oid, 'authenticated'::regrole)
  ) or has_function_privilege('anon', rpc, 'execute')
     or has_function_privilege('service_role', rpc, 'execute')
  then raise exception 'Unexpected RPC execution grant'; end if;
  if not has_function_privilege(owner_oid, identity_lookup, 'execute') or exists (
    select 1 from pg_proc p, lateral aclexplode(p.proacl) a
    where p.oid = identity_lookup and a.privilege_type = 'EXECUTE'
      and a.grantee not in (p.proowner, owner_oid)
  ) or not exists (
    select 1 from pg_proc where oid = identity_lookup and prosecdef
      and (proconfig @> array['search_path=""'] or proconfig @> array['search_path='])
  ) then raise exception 'Unexpected request identity helper privileges'; end if;
  if (select count(*) from pg_trigger where tgrelid = 'public.novels'::regclass and tgenabled = 'A'
      and tgname in ('guard_novel_content_direct_write', 'guard_novel_content_truncate')) <> 2
     or (select count(*) from pg_trigger where tgrelid in ('storage.objects'::regclass, 'storage.buckets'::regclass)
       and tgenabled in ('O','A') and tgname = 'guard_novel_content_storage_truncate') <> 2
     or not exists (select 1 from pg_trigger where tgrelid = 'storage.objects'::regclass
       and tgenabled in ('O','A') and tgname = 'guard_novel_existing_object')
     or exists (select 1 from pg_roles r
       where r.rolname in ('anon','authenticated','authenticator','service_role','supabase_storage_admin')
         and has_parameter_privilege(r.oid, 'session_replication_role', 'SET'))
     or (select count(*) from pg_policies where schemaname = 'storage' and tablename = 'objects'
         and permissive = 'RESTRICTIVE' and policyname in ('novel_content_immutable_insert',
           'novel_content_immutable_update','novel_content_immutable_delete')) <> 3
     or (select count(*) from pg_policies where schemaname = 'storage' and tablename = 'buckets'
         and permissive = 'RESTRICTIVE' and policyname in ('novel_content_bucket_immutable_update',
           'novel_content_bucket_immutable_delete')) <> 2
     or not (select relrowsecurity from pg_class where oid = 'storage.objects'::regclass)
     or not (select relrowsecurity from pg_class where oid = 'storage.buckets'::regclass)
     or not (select relrowsecurity from pg_class where oid = 'public.novels'::regclass)
     or not exists (select 1 from storage.buckets b where b.id = 'novels' and not b.public
       and coalesce(to_jsonb(b)->>'versioning_status', 'DISABLED') = 'DISABLED')
  then raise exception 'Expected content guards are not active'; end if;
  if has_schema_privilege('authenticated', 'novel_content_guard', 'usage') or
     has_schema_privilege('anon', 'novel_content_guard', 'usage')
  then raise exception 'Private guard schema exposed'; end if;
end;
$$;

select count(*) as versioned_objects,
       count(*) filter (where history.path is null) as versioned_objects_without_publication_claim,
       sum(case when o.metadata->>'size' ~ '^[0-9]+$' then (o.metadata->>'size')::numeric end) as bytes
from storage.objects o left join novel_content_guard.published_paths history on history.path = o.name
where o.bucket_id = 'novels' and o.name ~ '[.][0-9a-f-]{36}[.][0-9a-f]{64}[.](json[.]gz|zip)$';

select count(*) as missing_active_pointer_objects
from public.novels n left join storage.objects o on o.bucket_id = 'novels' and o.name = n.content_path
where n.deleted_at is null and n.content_path is not null and o.name is null;
