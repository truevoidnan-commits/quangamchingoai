-- Disposable Supabase only. Use two existing disposable auth.users UUIDs.
-- psql -v guard_test=on -v guard_test_user_a=UUID -v guard_test_user_b=UUID -f this-file
-- Inserts Storage metadata in a rolled-back SQL fixture. Use the API suite for real bytes and concurrency.
\set ON_ERROR_STOP on
\if :{?guard_test}
\else
  \set guard_test off
\endif
begin;
select set_config('novel_guard.test', :'guard_test', true),
       set_config('novel_guard.actor_a', :'guard_test_user_a', true),
       set_config('novel_guard.actor_b', :'guard_test_user_b', true);
do $$
declare
  a uuid := current_setting('novel_guard.actor_a')::uuid;
  b uuid := current_setting('novel_guard.actor_b')::uuid;
begin
  if current_setting('novel_guard.test') <> 'on' or a = b or
     (select count(*) from auth.users where id in (a, b)) <> 2
  then raise exception 'Two separate disposable test users required'; end if;
end;
$$;
select set_config('novel_guard.novel_id', 'p0-sql-' || gen_random_uuid()::text, true);
select set_config('novel_guard.path_1', current_setting('novel_guard.actor_a') || '/' ||
  current_setting('novel_guard.novel_id') || '.' || gen_random_uuid() || '.' || repeat('a', 64) || '.json.gz', true);
select set_config('novel_guard.path_2', current_setting('novel_guard.actor_a') || '/' ||
  current_setting('novel_guard.novel_id') || '.' || gen_random_uuid() || '.' || repeat('b', 64) || '.json.gz', true);
select set_config('novel_guard.path_b', current_setting('novel_guard.actor_b') || '/' ||
  current_setting('novel_guard.novel_id') || '.' || gen_random_uuid() || '.' || repeat('c', 64) || '.json.gz', true);
select set_config('novel_guard.path_missing', current_setting('novel_guard.actor_a') || '/' ||
  current_setting('novel_guard.novel_id') || '.' || gen_random_uuid() || '.' || repeat('d', 64) || '.json.gz', true);

insert into storage.objects (bucket_id, name, owner_id) values
  ('novels', current_setting('novel_guard.path_1'), current_setting('novel_guard.actor_a')),
  ('novels', current_setting('novel_guard.path_2'), current_setting('novel_guard.actor_a')),
  ('novels', current_setting('novel_guard.path_b'), current_setting('novel_guard.actor_b'));

set local role authenticated;
select set_config('request.jwt.claim.sub', current_setting('novel_guard.actor_a'), true),
       set_config('request.jwt.claims', jsonb_build_object('sub', current_setting('novel_guard.actor_a'), 'role', 'authenticated')::text, true);
do $$
declare
  novel text := current_setting('novel_guard.novel_id');
  p1 text := current_setting('novel_guard.path_1');
  p2 text := current_setting('novel_guard.path_2');
  pb text := current_setting('novel_guard.path_b');
  gone text := current_setting('novel_guard.path_missing');
  field text;
  changed integer;
begin
  if (select count(*) from public.publish_novel_content(novel, null, null, null, p1, 1000, 1,
    '{"title":"SQL smoke test","is_hidden":true}'::jsonb)) <> 1 then
    raise exception 'Creation must publish exactly one row';
  end if;
  if (select count(*) from public.publish_novel_content(novel, null, null, null, p2, 1001, 2, '{}'::jsonb)) <> 0
    or (select count(*) from public.publish_novel_content(novel, p1, 999, 1, p2, 1002, 2, null)) <> 0
  then raise exception 'Duplicate creation or stale CAS must return no rows'; end if;
  if (select count(*) from public.publish_novel_content(novel, p1, 1000, 1, p2, 1002, 2, null)
    where content_path = p2 and chapter_count = 2 and content_updated_at = 1002) <> 1
  then raise exception 'Correct CAS must publish one matching tuple'; end if;
  begin
    perform public.publish_novel_content(novel, p2, 1002, 2, p1, 1003, 1, null);
    raise exception 'Historical version reuse unexpectedly succeeded';
  exception when unique_violation then null;
  end;
  begin
    perform public.publish_novel_content(novel, p2, 1002, 2, gone, 1003, 2, null);
    raise exception 'Missing object unexpectedly published';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.publish_novel_content(novel, p2, 1002, 2, pb, 1003, 2, null);
    raise exception 'Other-account object unexpectedly published';
  exception when invalid_parameter_value then null;
  end;
  foreach field in array array['content_path = null', 'chapter_count = 9', 'content_updated_at = 99999'] loop
    begin
      execute 'update public.novels set ' || field || ' where id = $1 and user_id = auth.uid()' using novel;
      raise exception 'Direct content update unexpectedly succeeded: %', field;
    exception when insufficient_privilege then null;
    end;
  end loop;
  update public.novels set title = 'Renamed', description = 'Description', cover = 'cover',
    is_hidden = false, updated_at = 1100 where id = novel and user_id = auth.uid()
    and content_path = p2 and chapter_count = 2 and content_updated_at = 1002;
  get diagnostics changed = row_count;
  if changed <> 1 then raise exception 'Ordinary metadata update failed or content changed'; end if;
  update public.novels set deleted_at = 1200 where id = novel and user_id = auth.uid();
  get diagnostics changed = row_count;
  if changed <> 1 then raise exception 'Soft delete failed'; end if;
  begin
    delete from public.novels where id = novel and user_id = auth.uid();
    if not exists (select 1 from public.novels where id = novel and user_id = auth.uid()) then
      raise exception 'Client hard delete unexpectedly removed the row';
    end if;
  exception when insufficient_privilege then null;
  end;
end;
$$;

select set_config('request.jwt.claim.sub', current_setting('novel_guard.actor_b'), true),
       set_config('request.jwt.claims', jsonb_build_object('sub', current_setting('novel_guard.actor_b'), 'role', 'authenticated')::text, true);
do $$
begin
  if (select count(*) from public.publish_novel_content(current_setting('novel_guard.novel_id'),
    current_setting('novel_guard.path_2'), 1002, 2, current_setting('novel_guard.path_b'), 1003, 3, null)) <> 0
  then raise exception 'Other-account CAS unexpectedly published'; end if;
end;
$$;
reset role;
do $$
declare
  path text := current_setting('novel_guard.path_2');
begin
  if not exists (select 1 from public.novels where user_id = current_setting('novel_guard.actor_a')::uuid
    and id = current_setting('novel_guard.novel_id') and content_path = current_setting('novel_guard.path_2')
    and chapter_count = 2 and content_updated_at = 1002 and deleted_at = 1200)
  then raise exception 'Final pointer, metadata or tombstone differs'; end if;
  begin
    update storage.objects set metadata = '{"mutation":true}'::jsonb where bucket_id = 'novels' and name = path;
    raise exception 'Privileged content metadata update unexpectedly succeeded';
  exception when insufficient_privilege then null;
  end;
  begin
    delete from storage.objects where bucket_id = 'novels' and name = path;
    raise exception 'Privileged object deletion unexpectedly succeeded';
  exception when insufficient_privilege then null;
  end;
  if not exists (select 1 from storage.objects where bucket_id = 'novels' and name = path)
  then raise exception 'Stored object pointer was removed'; end if;
end;
$$;
rollback;
