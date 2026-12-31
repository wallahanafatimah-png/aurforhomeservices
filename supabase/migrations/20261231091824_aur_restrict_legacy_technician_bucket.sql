DO $migration$
DECLARE
  v_match_updated integer;
  v_bucket_updated integer;
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM public.aur_profession_service_matches
    WHERE profession_id = '886a0993-b723-42fc-a2b9-8ae13980a217'
      AND service_id = 'e7623b74-6a12-418a-b901-c40ac1771eb8'
      AND branch_id IS NULL
      AND is_active = true
  ) THEN
    RAISE EXCEPTION 'service_level_decoration_profession_match_missing';
  END IF;

  UPDATE public.aur_profession_service_matches
  SET is_active = false
  WHERE id = '523a5687-3310-4f62-a020-bfc39e55afd8'
    AND branch_id = '032434e8-eb32-4951-a105-c6b65111c210'
    AND is_active = true;
  GET DIAGNOSTICS v_match_updated = ROW_COUNT;
  IF v_match_updated <> 1 THEN
    RAISE EXCEPTION 'duplicate_branch_profession_match_not_updated';
  END IF;

  UPDATE storage.buckets
  SET file_size_limit = 5242880,
      allowed_mime_types = ARRAY['image/jpeg','image/png','image/webp']::text[],
      updated_at = now()
  WHERE id = 'aur-technician-private';
  GET DIAGNOSTICS v_bucket_updated = ROW_COUNT;
  IF v_bucket_updated <> 1 THEN
    RAISE EXCEPTION 'technician_private_bucket_not_found_or_not_updated';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM storage.buckets
    WHERE id = 'aur-technician-private'
      AND public = false
      AND file_size_limit = 5242880
      AND allowed_mime_types @> ARRAY['image/jpeg','image/png','image/webp']::text[]
      AND cardinality(allowed_mime_types) = 3
  ) THEN
    RAISE EXCEPTION 'technician_private_bucket_restrictions_not_applied';
  END IF;
END
$migration$;
