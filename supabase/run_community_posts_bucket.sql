-- The community-posts bucket: the cover of each approved carousel, uploaded by
-- the carousel agent (with the project's public key) for the WhatsApp community.
-- Public to read (the link goes to the community). Uploading is allowed only
-- here, only a JPG of up to 5MB named YYYY-MM-DD-name.jpg, and only adding:
-- no one can replace or delete a file with the public key.

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('community-posts', 'community-posts', true, 5242880, ARRAY['image/jpeg'])
ON CONFLICT (id) DO UPDATE
  SET public = true, file_size_limit = 5242880, allowed_mime_types = ARRAY['image/jpeg'];

DROP POLICY IF EXISTS "Community posts: upload a cover" ON storage.objects;
CREATE POLICY "Community posts: upload a cover"
  ON storage.objects FOR INSERT
  TO anon, authenticated
  WITH CHECK (
    bucket_id = 'community-posts'
    AND name ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}-[^/]+\.jpe?g$'
  );

-- Check: return this.
SELECT
  (SELECT public FROM storage.buckets WHERE id = 'community-posts') AS bucket_public,                 -- true
  (SELECT allowed_mime_types FROM storage.buckets WHERE id = 'community-posts') AS allowed_types,     -- {image/jpeg}
  EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects'
          AND policyname = 'Community posts: upload a cover') AS upload_policy;                     -- true
