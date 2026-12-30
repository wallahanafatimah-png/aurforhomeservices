CREATE OR REPLACE FUNCTION public.aur_my_technician_payment_instructions()
RETURNS TABLE (
  admin_whatsapp_local text, admin_whatsapp_e164 text, payment_card_number text,
  payment_card_holder_name text, payment_provider_label text, payment_instructions_ar text
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
  SELECT c.admin_whatsapp_local, c.admin_whatsapp_e164, c.payment_card_number,
         c.payment_card_holder_name, c.payment_provider_label, c.payment_instructions_ar
  FROM public.aur_platform_contact_settings AS c
  WHERE c.id = 1 AND EXISTS (
    SELECT 1 FROM public.aur_technician_profiles AS t
    JOIN public.aur_technician_applications AS a ON a.id = t.application_id
    WHERE t.auth_user_id = (SELECT auth.uid()) AND t.admin_suspended = false
      AND a.status IN ('active', 'activated')
  );
$function$;
REVOKE ALL ON FUNCTION public.aur_my_technician_payment_instructions() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.aur_my_technician_payment_instructions() TO authenticated;
