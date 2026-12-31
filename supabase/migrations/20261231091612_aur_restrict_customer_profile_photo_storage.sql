DO $migration$
DECLARE
  v_updated integer;
BEGIN
  UPDATE storage.buckets
  SET file_size_limit = 5242880,
      allowed_mime_types = ARRAY['image/jpeg','image/png','image/webp']::text[],
      updated_at = now()
  WHERE id = 'aur-customer-private';

  GET DIAGNOSTICS v_updated = ROW_COUNT;
  IF v_updated <> 1 THEN
    RAISE EXCEPTION 'customer_private_bucket_not_found_or_not_updated';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM storage.buckets
    WHERE id = 'aur-customer-private'
      AND file_size_limit = 5242880
      AND allowed_mime_types @> ARRAY['image/jpeg','image/png','image/webp']::text[]
      AND cardinality(allowed_mime_types) = 3
  ) THEN
    RAISE EXCEPTION 'customer_private_bucket_restrictions_not_applied';
  END IF;
END
$migration$;
