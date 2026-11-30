-- להדבקה ב-Supabase: פרויקט "חטוב בלי תפריט" ← SQL Editor ← New query ← Run.
-- מוסיף מקום לתמונות של הליכות (לא מוחק ולא משנה שום נתון קיים). בטוח להריץ פעמיים.

ALTER TABLE public.activities ADD COLUMN IF NOT EXISTS photo_path TEXT;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('activity-photos', 'activity-photos', false, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/heic'])
ON CONFLICT (id) DO UPDATE SET public = false;

DROP POLICY IF EXISTS "Activity photos: owner upload" ON storage.objects;
CREATE POLICY "Activity photos: owner upload"
  ON storage.objects FOR INSERT
  WITH CHECK (bucket_id = 'activity-photos' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS "Activity photos: owner or admin read" ON storage.objects;
CREATE POLICY "Activity photos: owner or admin read"
  ON storage.objects FOR SELECT
  USING (
    bucket_id = 'activity-photos'
    AND ((storage.foldername(name))[1] = auth.uid()::text OR public.has_role(auth.uid(), 'admin'))
  );

DROP POLICY IF EXISTS "Activity photos: owner delete" ON storage.objects;
CREATE POLICY "Activity photos: owner delete"
  ON storage.objects FOR DELETE
  USING (bucket_id = 'activity-photos' AND (storage.foldername(name))[1] = auth.uid()::text);

-- בדיקה: צריך לצאת col = 1, bucket_public = false, policies = 3
select
 (select count(*) from information_schema.columns where table_schema='public' and table_name='activities' and column_name='photo_path') as col,
 (select public from storage.buckets where id='activity-photos') as bucket_public,
 (select count(*) from pg_policies where schemaname='storage' and tablename='objects' and policyname like 'Activity photos:%') as policies;
