-- REVIEW ONLY. Safe rollback is a write freeze. Contents, pointers, history and guards stay intact.
\set ON_ERROR_STOP on
\if :{?guard_approved}
\else
  \set guard_approved off
\endif
begin;
select set_config('novel_content_guard.approved', :'guard_approved', true);
do $$
begin
  if current_setting('novel_content_guard.approved', true) is distinct from 'on' then
    raise exception 'Write freeze requires explicit approval';
  end if;
  if current_user <> session_user then
    raise exception 'Connect as the deployment operator before freezing publication';
  end if;
end;
$$;
-- The RPC owner is the grantor. Borrow its role only within this transaction.
grant novel_content_rpc_owner to current_user;
set local role novel_content_rpc_owner;
revoke execute on function public.publish_novel_content(text, text, bigint, integer, text, bigint, integer, jsonb)
from authenticated;
reset role;
revoke novel_content_rpc_owner from current_user;
do $$
begin
  if has_function_privilege('authenticated',
    'public.publish_novel_content(text,text,bigint,integer,text,bigint,integer,jsonb)', 'execute')
  then raise exception 'Publication remains executable through another grant'; end if;
end;
$$;
notify pgrst, 'reload schema';
commit;
