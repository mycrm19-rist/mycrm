BEGIN;

DO $$
BEGIN
  IF to_regclass('public.crm_records') IS NULL THEN
    RAISE EXCEPTION 'public.crm_records is missing; apply the workspace-scoped CRM migration first.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
      FROM pg_catalog.pg_attribute
     WHERE attrelid = 'public.crm_records'::regclass
       AND attname = 'workspace_id'
       AND attnum > 0
       AND NOT attisdropped
  ) OR NOT EXISTS (
    SELECT 1
      FROM pg_catalog.pg_attribute
     WHERE attrelid = 'public.crm_records'::regclass
       AND attname = 'fields'
       AND attnum > 0
       AND NOT attisdropped
  ) THEN
    RAISE EXCEPTION 'public.crm_records does not have the expected workspace and JSONB fields.';
  END IF;
END
$$;

UPDATE public.crm_records
   SET fields = jsonb_set(
     fields,
     '{status}',
     to_jsonb(
       CASE lower(btrim(fields->>'status'))
         WHEN 'contacted' THEN 'First Contact'
         WHEN 'first contact' THEN 'First Contact'
         WHEN 'follow-up' THEN 'Follow Up'
         WHEN 'followup' THEN 'Follow Up'
         WHEN 'follow up' THEN 'Follow Up'
         WHEN 'interested' THEN 'Interested'
         WHEN 'negotiation' THEN 'Negotiation'
         WHEN 'qualified' THEN 'Negotiation'
         WHEN 'won' THEN 'Won / Customer'
         WHEN 'converted' THEN 'Won / Customer'
         WHEN 'customer' THEN 'Won / Customer'
         WHEN 'won / customer' THEN 'Won / Customer'
         WHEN 'lost' THEN 'Lost / No Deal'
         WHEN 'lost / no deal' THEN 'Lost / No Deal'
         WHEN 'new' THEN 'New'
       END
     ),
     true
   ),
       updated_at = now()
 WHERE module IN ('leads', 'contacts')
   AND fields->>'status' IS NOT NULL
   AND lower(btrim(fields->>'status')) IN (
     'contacted', 'first contact', 'follow-up', 'followup', 'follow up',
     'interested', 'negotiation', 'qualified', 'won', 'converted',
     'customer', 'won / customer', 'lost', 'lost / no deal', 'new'
   );

CREATE INDEX IF NOT EXISTS crm_records_workspace_people_page_idx
  ON public.crm_records (workspace_id, created_at DESC, id ASC)
  WHERE deleted_at IS NULL AND module IN ('leads', 'contacts');

CREATE INDEX IF NOT EXISTS crm_records_workspace_people_status_idx
  ON public.crm_records (workspace_id, (fields->>'status'), created_at DESC, id ASC)
  WHERE deleted_at IS NULL AND module IN ('leads', 'contacts');

COMMIT;
