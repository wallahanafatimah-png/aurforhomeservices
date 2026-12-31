DO $migration$
DECLARE
  v_canonical_form jsonb;
  v_target_id uuid;
  v_updated integer;
BEGIN
  SELECT b.form_config
    INTO v_canonical_form
  FROM public.aur_service_branches AS b
  WHERE b.code = 'painting_wall_finishing_b03'
    AND b.name_ar = 'جبس بورد'
    AND b.is_active;

  IF NOT FOUND
     OR coalesce(v_canonical_form->>'mode', '') <> 'quantity'
     OR NOT coalesce(v_canonical_form->'fields' @> '[{"key":"area_sqm"}]'::jsonb, false) THEN
    RAISE EXCEPTION 'canonical_gypsum_board_form_not_found_or_invalid';
  END IF;

  SELECT b.id INTO v_target_id
  FROM public.aur_service_branches AS b
  WHERE b.code = 'decorations_b03'
    AND b.name_ar = 'جبس بورد'
    AND b.is_active;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'duplicate_decorations_gypsum_branch_not_found';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.aur_service_requests AS r
    WHERE r.branch_id = v_target_id
  ) THEN
    RAISE EXCEPTION 'duplicate_gypsum_branch_has_requests_refusing_deactivation';
  END IF;

  UPDATE public.aur_service_branches
  SET is_active = false,
      form_config = v_canonical_form,
      updated_at = now()
  WHERE id = v_target_id AND is_active = true;
  GET DIAGNOSTICS v_updated = ROW_COUNT;

  IF v_updated <> 1 THEN
    RAISE EXCEPTION 'duplicate_gypsum_branch_update_failed';
  END IF;

  UPDATE public.aur_service_branch_dispatch_settings
  SET is_enabled = false,
      expansion_enabled = false,
      updated_at = now()
  WHERE branch_id = v_target_id;

  IF (SELECT count(*) FROM public.aur_service_branches WHERE is_active) <> 107 THEN
    RAISE EXCEPTION 'active_branch_count_after_repair_is_not_107';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.aur_service_branches
    WHERE is_active = true
      AND (form_config IS NULL OR form_config = '{}'::jsonb)
  ) THEN
    RAISE EXCEPTION 'an_active_branch_has_an_empty_form_config';
  END IF;
END
$migration$;

CREATE OR REPLACE FUNCTION private.aur_close_offer_round(p_request_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_request_status text;
  v_pending_invites integer;
  v_final_offer_count integer;
  v_selection_minutes integer := 20;
BEGIN
  SELECT r.status
    INTO v_request_status
  FROM public.aur_service_requests AS r
  WHERE r.id = p_request_id
  FOR UPDATE;

  IF NOT FOUND
     OR v_request_status NOT IN ('submitted', 'matching', 'awaiting_offers') THEN
    RETURN false;
  END IF;

  -- Start the customer selection clock only after every invited technician
  -- has submitted a final price/inspection response or declined.
  SELECT count(*) INTO v_pending_invites
  FROM public.aur_request_technician_invites
  WHERE request_id = p_request_id
    AND invite_status = 'sent';

  IF v_pending_invites > 0 THEN
    RETURN false;
  END IF;

  SELECT count(*) INTO v_final_offer_count
  FROM public.aur_technician_offers
  WHERE request_id = p_request_id
    AND response_type IN ('price', 'inspection')
    AND status = 'pending';

  IF v_final_offer_count = 0 THEN
    RETURN false;
  END IF;

  SELECT coalesce(s.customer_selection_timeout_minutes, 20)
    INTO v_selection_minutes
  FROM public.aur_platform_dispatch_settings AS s
  WHERE s.id = 1;

  IF NOT FOUND OR v_selection_minutes IS NULL
     OR v_selection_minutes < 5 OR v_selection_minutes > 60 THEN
    v_selection_minutes := 20;
  END IF;

  UPDATE public.aur_service_requests
  SET status = 'awaiting_customer_selection',
      offer_round_closed_at = coalesce(offer_round_closed_at, now()),
      offer_selection_deadline = coalesce(
        offer_selection_deadline,
        now() + make_interval(mins => v_selection_minutes)
      )
  WHERE id = p_request_id;

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  PERFORM private.aur_add_request_event(
    p_request_id,
    NULL,
    'system',
    'offer_round_closed',
    v_request_status,
    'awaiting_customer_selection',
    jsonb_build_object(
      'final_offer_count', v_final_offer_count,
      'selection_minutes', v_selection_minutes,
      'all_invited_technicians_resolved', true
    )
  );

  RETURN true;
END
$function$;
