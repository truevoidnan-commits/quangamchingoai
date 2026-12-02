-- REVIEW ONLY. Read-only inventory. Run with the approved database owner.
begin read only;
select current_database(), current_user, version();

select c.oid::regclass as object_name, c.relowner::regrole as owner, c.relrowsecurity,
       c.relforcerowsecurity, c.relacl
from pg_class c
where c.oid in ('public.novels'::regclass, 'storage.objects'::regclass, 'storage.buckets'::regclass);

select a.attrelid::regclass as object_name, a.attname, format_type(a.atttypid, a.atttypmod) as type,
       a.attnotnull, a.attacl, pg_get_expr(d.adbin, d.adrelid) as default_value
from pg_attribute a left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
where a.attrelid in ('public.novels'::regclass, 'storage.objects'::regclass) and a.attnum > 0 and not a.attisdropped
order by a.attrelid, a.attnum;

select conname, conrelid::regclass as object_name, pg_get_constraintdef(oid)
from pg_constraint where conrelid in ('public.novels'::regclass, 'storage.objects'::regclass)
   or confrelid = 'public.novels'::regclass;
select indexrelid::regclass, pg_get_indexdef(indexrelid)
from pg_index where indrelid in ('public.novels'::regclass, 'storage.objects'::regclass);

select * from pg_policies where (schemaname, tablename) in
  (('public', 'novels'), ('storage', 'objects'), ('storage', 'buckets'));
select tgrelid::regclass, tgenabled, pg_get_triggerdef(oid) from pg_trigger
where not tgisinternal and tgrelid in ('public.novels'::regclass, 'storage.objects'::regclass);
select rolname, rolcanlogin, rolsuper, rolbypassrls, rolcreaterole from pg_roles;
select roleid::regrole as role, member::regrole as member, admin_option from pg_auth_members;
select defaclrole::regrole, defaclnamespace, defaclobjtype, defaclacl from pg_default_acl;

-- Review exposed definer routines (including wrappers and dynamic SQL), storage service grants,
-- view write-through, logical replication and any credential that can bypass RLS.
select p.oid::regprocedure, n.nspname, p.proowner::regrole, p.prosecdef, p.proconfig, p.proacl,
       has_function_privilege('anon', p.oid, 'execute') as anonymous_execute,
       has_function_privilege('authenticated', p.oid, 'execute') as authenticated_execute
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname not in ('pg_catalog', 'information_schema')
  and (p.prosecdef or p.proname in ('publish_novel_content','guard_novel_content_direct_write'));
select view_schema, view_name, table_schema, table_name from information_schema.view_table_usage
where (table_schema, table_name) in (('public','novels'), ('storage','objects'));
select * from pg_publication_tables where (schemaname, tablename) in (('public','novels'), ('storage','objects'));
select b.id, b.public, b.file_size_limit, b.allowed_mime_types, to_jsonb(b)->>'versioning_status' as native_versioning
from storage.buckets b where b.id = 'novels';

-- Aggregate reports preserve privacy. Save full pointer and byte backups separately under access control.
select count(*) as active_rows, count(*) filter (where n.content_path is not null and o.name is null) as missing_pointers
from public.novels n left join storage.objects o on o.bucket_id = 'novels' and o.name = n.content_path
where n.deleted_at is null;
select count(*) as objects, sum(case when metadata->>'size' ~ '^[0-9]+$' then (metadata->>'size')::numeric end) as bytes,
       count(*) filter (where created_at >= now() - interval '30 days') as created_30d
from storage.objects where bucket_id = 'novels';
rollback;
