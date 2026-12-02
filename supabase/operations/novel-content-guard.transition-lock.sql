-- Temporary freeze before the final Production snapshot. Run as deployment operator.
begin;
set local lock_timeout = '5s';
set local search_path = pg_catalog;

do $check$
begin
  if current_setting('session_replication_role') <> 'origin' or exists (
    select 1 from pg_roles
    where rolname in ('anon','authenticated','authenticator','service_role','supabase_storage_admin')
      and has_parameter_privilege(oid, 'session_replication_role', 'SET')
  ) then
    raise exception 'Storage freeze requires origin sessions for application and Storage roles';
  end if;
  if not exists (select 1 from storage.buckets b where b.id = 'novels' and not b.public
      and coalesce(to_jsonb(b)->>'versioning_status', 'DISABLED') = 'DISABLED') then
    raise exception 'Expected a private novels bucket without native versioning';
  end if;
end
$check$;

create schema novel_content_transition;
revoke all on schema novel_content_transition from public, anon, authenticated, service_role;

create function novel_content_transition.reject_content_write()
returns trigger language plpgsql security invoker set search_path = ''
as $freeze$
begin
  if tg_op = 'TRUNCATE' then
    raise exception 'Novel content is temporarily frozen' using errcode = '42501';
  end if;

  if tg_table_schema = 'public' then
    if tg_op <> 'UPDATE' or
       (new.user_id, new.id, new.content_path, new.chapter_count, new.content_updated_at, new.deleted_at)
       is distinct from
       (old.user_id, old.id, old.content_path, old.chapter_count, old.content_updated_at, old.deleted_at) then
      raise exception 'Novel content is temporarily frozen' using errcode = '42501';
    end if;
  elsif tg_table_name = 'objects' then
    if (tg_op <> 'INSERT' and old.bucket_id = 'novels')
       or (tg_op <> 'DELETE' and new.bucket_id = 'novels') then
      if tg_op <> 'UPDATE' or
        (to_jsonb(new) - 'last_accessed_at' - 'updated_at') is distinct from
        (to_jsonb(old) - 'last_accessed_at' - 'updated_at') then
        raise exception 'Novel content is temporarily frozen' using errcode = '42501';
      end if;
    end if;
  elsif (tg_op <> 'INSERT' and old.id = 'novels')
     or (tg_op <> 'DELETE' and new.id = 'novels') then
    raise exception 'Novel content is temporarily frozen' using errcode = '42501';
  end if;

  if tg_op = 'DELETE' then return old; end if;
  return new;
end
$freeze$;
revoke all on function novel_content_transition.reject_content_write()
  from public, anon, authenticated, service_role;

create trigger novel_content_transition_write after insert or update or delete on public.novels
for each row execute function novel_content_transition.reject_content_write();
create trigger novel_content_transition_truncate before truncate on public.novels
for each statement execute function novel_content_transition.reject_content_write();
alter table public.novels enable always trigger novel_content_transition_write;
alter table public.novels enable always trigger novel_content_transition_truncate;

-- Managed Storage allows TRIGGER but reserves ALTER TABLE for the managed owner.
create trigger novel_content_transition_write after insert or update or delete on storage.objects
for each row execute function novel_content_transition.reject_content_write();
create trigger novel_content_transition_write after insert or update or delete on storage.buckets
for each row execute function novel_content_transition.reject_content_write();
create trigger novel_content_transition_truncate before truncate on storage.objects
for each statement execute function novel_content_transition.reject_content_write();
create trigger novel_content_transition_truncate before truncate on storage.buckets
for each statement execute function novel_content_transition.reject_content_write();

do $check$
begin
  if (select count(*) from pg_trigger t
      where t.tgfoid = 'novel_content_transition.reject_content_write()'::regprocedure
        and ((t.tgrelid = 'public.novels'::regclass and t.tgenabled = 'A')
          or (t.tgrelid in ('storage.objects'::regclass,'storage.buckets'::regclass)
            and t.tgenabled = 'O'))) <> 6 then
    raise exception 'Incomplete novel content freeze';
  end if;
end
$check$;
commit;
