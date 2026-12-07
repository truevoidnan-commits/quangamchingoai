-- Draft only. Review before applying to Production.
BEGIN;

ALTER TABLE public.novels
  ADD COLUMN IF NOT EXISTS source_url text,
  ADD COLUMN IF NOT EXISTS source_url_updated_at bigint NOT NULL DEFAULT 0;

COMMENT ON COLUMN public.novels.source_url IS
  'Optional original story URL; NULL with a positive source revision is an explicit clear.';
COMMENT ON COLUMN public.novels.source_url_updated_at IS
  'Independent source URL revision in epoch milliseconds; zero means no source URL edit.';

COMMIT;
