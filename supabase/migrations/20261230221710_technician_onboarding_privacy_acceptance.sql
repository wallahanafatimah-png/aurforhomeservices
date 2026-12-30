CREATE OR REPLACE FUNCTION public.aur_technician_onboarding_submit_with_privacy(
  p_token_hash bytea, p_terms_version text, p_warranty_version text, p_privacy_version text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
DECLARE v_application_id uuid;
BEGIN
  IF coalesce(auth.role(), '') <> 'service_role' THEN RAISE EXCEPTION 'service_role_required'; END IF;
  IF length(trim(coalesce(p_privacy_version, ''))) = 0 THEN RAISE EXCEPTION 'privacy_version_required'; END IF;
  v_application_id := public.aur_technician_onboarding_submit(p_token_hash, p_terms_version, p_warranty_version);
  UPDATE public.aur_technician_applications
  SET privacy_accepted = true, privacy_accepted_at = now(), privacy_version = trim(p_privacy_version), updated_at = now()
  WHERE id = v_application_id AND status = 'submitted';
  IF NOT FOUND THEN RAISE EXCEPTION 'technician_application_not_submitted'; END IF;
  RETURN v_application_id;
END;
$function$;
REVOKE ALL ON FUNCTION public.aur_technician_onboarding_submit_with_privacy(bytea, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.aur_technician_onboarding_submit_with_privacy(bytea, text, text, text) TO service_role;
