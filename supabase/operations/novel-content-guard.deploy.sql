-- psql wrapper. REVIEW ONLY. Requires -v guard_approved=on after separate approval.
\set ON_ERROR_STOP on
\if :{?guard_approved}
\else
  \set guard_approved off
\endif
begin;
select set_config('novel_content_guard.approved', :'guard_approved', true);
\ir novel-content-guard.draft.sql
\ir novel-content-guard.postflight.sql
notify pgrst, 'reload schema';
commit;
