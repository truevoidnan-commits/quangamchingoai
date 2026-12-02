-- Run only after the permanent guard is installed and the compatible client is deployed.
begin;
set local lock_timeout = '5s';
set local search_path = pg_catalog;

do $check$
declare
  freeze_function oid := 'novel_content_transition.reject_content_write()'::regprocedure;
begin
  if (select count(*) from pg_trigger t where
        (t.tgrelid = 'public.novels'::regclass and t.tgenabled = 'A'
          and t.tgname in ('guard_novel_content_direct_write','guard_novel_content_truncate'))
        or (t.tgrelid in ('storage.objects'::regclass,'storage.buckets'::regclass)
          and t.tgenabled = 'O' and t.tgname = 'guard_novel_content_storage_truncate')
        or (t.tgrelid = 'storage.objects'::regclass and t.tgenabled = 'O'
          and t.tgname = 'guard_novel_existing_object')) <> 5
    or (select count(*) from pg_policies where schemaname = 'storage' and permissive = 'RESTRICTIVE'
      and policyname in ('novel_content_immutable_insert','novel_content_immutable_update',
        'novel_content_immutable_delete','novel_content_bucket_immutable_update',
        'novel_content_bucket_immutable_delete')) <> 5
    or not coalesce(has_function_privilege('authenticated',
      to_regprocedure('public.publish_novel_content(text,text,bigint,integer,text,bigint,integer,jsonb)'),
      'EXECUTE'),false) then
    raise exception 'Permanent novel guard and publication must be enabled before thaw';
  end if;

  -- Storage owns its tables. Dropping our function delegates cleanup via trigger dependencies.
  -- Refuse CASCADE if any dependency is not one of the six temporary triggers.
  if (select count(*) from pg_depend d where d.refclassid = 'pg_proc'::regclass
        and d.refobjid = freeze_function) <> 6
    or (select count(*) from pg_depend d join pg_trigger t on t.oid = d.objid
        where d.refclassid = 'pg_proc'::regclass and d.refobjid = freeze_function
          and d.classid = 'pg_trigger'::regclass and t.tgfoid = freeze_function
          and t.tgrelid in ('public.novels'::regclass,'storage.objects'::regclass,'storage.buckets'::regclass)
          and t.tgname in ('novel_content_transition_write','novel_content_transition_truncate')) <> 6 then
    raise exception 'Unexpected dependencies of temporary freeze';
  end if;
end
$check$;
drop function novel_content_transition.reject_content_write() cascade;
drop schema novel_content_transition;
commit;
