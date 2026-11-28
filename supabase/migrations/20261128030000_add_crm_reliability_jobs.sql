BEGIN;

CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA pg_catalog;

DO $$
BEGIN
  IF to_regclass('public.crm_records') IS NULL
     OR to_regclass('public.customer_documents') IS NULL
     OR to_regclass('public.crm_notifications') IS NULL
     OR to_regclass('public.workspace_members') IS NULL
     OR to_regclass('auth.users') IS NULL THEN
    RAISE EXCEPTION 'Apply the existing CRM, customer asset, and notification migrations first.';
  END IF;

  IF to_regclass('public.crm_asset_cleanup_jobs') IS NOT NULL
     OR to_regprocedure('public.crm_user_timezone(uuid)') IS NOT NULL
     OR to_regprocedure('public.queue_crm_asset_cleanup_for_record(text,uuid)') IS NOT NULL
     OR to_regprocedure('public.record_crm_asset_cleanup_attempt(uuid,boolean,text)') IS NOT NULL
     OR to_regprocedure('public.refresh_crm_daily_notifications_for_current_user(text)') IS NOT NULL
     OR to_regprocedure('public.get_crm_ticker_summary_for_current_user(text)') IS NOT NULL
     OR to_regprocedure('public.run_crm_daily_reminder_scheduler()') IS NOT NULL
     OR to_regprocedure('public.validate_customer_document_customer()') IS NOT NULL
     OR to_regprocedure('public.queue_crm_asset_cleanup_before_delete()') IS NOT NULL THEN
    RAISE EXCEPTION 'CRM reliability objects already exist; inspect them before applying this migration.';
  END IF;
END
$$;

DO $$
DECLARE
  workspace_id_type text;
BEGIN
  SELECT pg_catalog.format_type(attribute.atttypid, attribute.atttypmod)
    INTO workspace_id_type
    FROM pg_catalog.pg_attribute attribute
   WHERE attribute.attrelid = 'public.crm_records'::regclass
     AND attribute.attname = 'workspace_id'
     AND attribute.attnum > 0
     AND NOT attribute.attisdropped;

  IF workspace_id_type IS NULL THEN
    RAISE EXCEPTION 'public.crm_records.workspace_id is missing.';
  END IF;

  EXECUTE pg_catalog.format(
    'CREATE TABLE public.crm_asset_cleanup_jobs (
      job_id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
      workspace_id %s NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
      record_id uuid NOT NULL,
      file_path text NOT NULL,
      requested_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
      attempt_count integer NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
      last_error text CHECK (last_error IS NULL OR length(last_error) <= 500),
      completed_at timestamptz,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now(),
      CONSTRAINT crm_asset_cleanup_path_matches_record CHECK (
        file_path ~ (
          ''^workspaces/'' || workspace_id::text || ''/'' || record_id::text ||
          ''/(avatars/[0-9a-fA-F-]{36}\.(jpg|jpeg|png|webp)|documents/[0-9a-fA-F-]{36}\.(pdf|jpg|jpeg|png|webp|doc|docx|xls|xlsx|ppt|pptx))$''
        )
      ),
      CONSTRAINT crm_asset_cleanup_record_path_key UNIQUE (workspace_id, record_id, file_path)
    )',
    workspace_id_type
  );
END
$$;

CREATE INDEX crm_asset_cleanup_pending_idx
  ON public.crm_asset_cleanup_jobs (workspace_id, created_at)
  WHERE completed_at IS NULL;

ALTER TABLE public.crm_asset_cleanup_jobs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.crm_asset_cleanup_jobs FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.crm_asset_cleanup_jobs TO authenticated;
REVOKE INSERT ON public.user_avatar_activity FROM authenticated;

CREATE POLICY crm_asset_cleanup_read_workspace_members
  ON public.crm_asset_cleanup_jobs FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1
      FROM public.workspace_members wm
     WHERE wm.workspace_id = crm_asset_cleanup_jobs.workspace_id
       AND wm.user_id = auth.uid()
       AND wm.is_active = true
  ));

CREATE FUNCTION public.validate_customer_document_customer()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
      FROM public.crm_records person
     WHERE person.id = NEW.customer_id
       AND person.workspace_id = NEW.workspace_id
       AND person.module IN ('leads', 'contacts')
       AND person.deleted_at IS NULL
       AND (
         lower(btrim(person.fields->>'customerStatus')) = 'customer'
         OR lower(btrim(person.fields->>'status')) IN ('won / customer', 'won', 'customer', 'converted')
       )
  ) THEN
    RAISE EXCEPTION 'Customer documents must reference an active Customer in the same workspace.';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.validate_customer_document_customer() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER customer_documents_validate_customer
  BEFORE INSERT OR UPDATE OF customer_id, workspace_id ON public.customer_documents
  FOR EACH ROW EXECUTE FUNCTION public.validate_customer_document_customer();

CREATE FUNCTION public.crm_user_timezone(p_user_id uuid)
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, auth
AS $$
DECLARE
  timezone_name text;
BEGIN
  SELECT user_row.raw_user_meta_data #>> '{mycrm_preferences,timezone}'
    INTO timezone_name
    FROM auth.users user_row
   WHERE user_row.id = p_user_id;

  IF timezone_name IS NULL
     OR NOT EXISTS (
       SELECT 1
         FROM pg_catalog.pg_timezone_names timezone_row
        WHERE timezone_row.name = timezone_name
     ) THEN
    RETURN 'Asia/Makassar';
  END IF;
  RETURN timezone_name;
END;
$$;

REVOKE ALL ON FUNCTION public.crm_user_timezone(uuid) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.queue_crm_asset_cleanup_paths(
  p_workspace_id text,
  p_record_id uuid,
  p_avatar_path text,
  p_requested_by uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  asset_path text;
  expected_path_prefix text;
  valid_path_pattern text;
BEGIN
  IF p_workspace_id !~ '^[A-Za-z0-9_-]{1,120}$' THEN
    RETURN;
  END IF;

  expected_path_prefix := 'workspaces/' || p_workspace_id || '/' || p_record_id::text || '/';
  valid_path_pattern := '^workspaces/' || p_workspace_id || '/' || p_record_id::text
    || '/(avatars/[0-9a-fA-F-]{36}\.(jpg|jpeg|png|webp)|documents/[0-9a-fA-F-]{36}\.(pdf|jpg|jpeg|png|webp|doc|docx|xls|xlsx|ppt|pptx))$';

  IF p_avatar_path IS NOT NULL
     AND left(p_avatar_path, length(expected_path_prefix)) = expected_path_prefix
     AND p_avatar_path ~ valid_path_pattern THEN
    INSERT INTO public.crm_asset_cleanup_jobs (workspace_id, record_id, file_path, requested_by)
    VALUES (p_workspace_id, p_record_id, p_avatar_path, p_requested_by)
    ON CONFLICT (workspace_id, record_id, file_path) DO NOTHING;
  END IF;

  FOR asset_path IN
    SELECT document.file_path
      FROM public.customer_documents document
     WHERE document.workspace_id::text = p_workspace_id
       AND document.customer_id = p_record_id
  LOOP
    IF left(asset_path, length(expected_path_prefix)) = expected_path_prefix
       AND asset_path ~ valid_path_pattern THEN
      INSERT INTO public.crm_asset_cleanup_jobs (workspace_id, record_id, file_path, requested_by)
      VALUES (p_workspace_id, p_record_id, asset_path, p_requested_by)
      ON CONFLICT (workspace_id, record_id, file_path) DO NOTHING;
    END IF;
  END LOOP;
END;
$$;

REVOKE ALL ON FUNCTION public.queue_crm_asset_cleanup_paths(text,uuid,text,uuid) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.queue_crm_asset_cleanup_for_record(p_workspace_id text, p_record_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  caller_id uuid := auth.uid();
  person record;
BEGIN
  IF caller_id IS NULL OR NOT EXISTS (
    SELECT 1
      FROM public.workspace_members wm
     WHERE wm.workspace_id::text = p_workspace_id
       AND wm.user_id = caller_id
       AND wm.is_active = true
  ) THEN
    RAISE EXCEPTION 'Active workspace membership is required to queue customer file cleanup.';
  END IF;

  SELECT record_row.workspace_id, record_row.module, record_row.fields, record_row.deleted_at
    INTO person
    FROM public.crm_records record_row
   WHERE record_row.workspace_id::text = p_workspace_id
     AND record_row.id = p_record_id;

  IF NOT FOUND OR person.deleted_at IS NULL OR person.module NOT IN ('leads', 'contacts') THEN
    RAISE EXCEPTION 'Only a deleted Lead or Contact can be permanently removed through customer cleanup.';
  END IF;

  PERFORM public.queue_crm_asset_cleanup_paths(
    person.workspace_id::text,
    p_record_id,
    person.fields->>'avatarPath',
    caller_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.queue_crm_asset_cleanup_for_record(text,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.queue_crm_asset_cleanup_for_record(text,uuid) TO authenticated;

CREATE FUNCTION public.record_crm_asset_cleanup_attempt(
  p_job_id uuid,
  p_completed boolean,
  p_error text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  caller_id uuid := auth.uid();
  job_workspace_id public.crm_asset_cleanup_jobs.workspace_id%TYPE;
  job_record_id uuid;
  job_file_path text;
BEGIN
  IF caller_id IS NULL THEN
    RAISE EXCEPTION 'Sign in before updating file cleanup status.';
  END IF;

  SELECT job.workspace_id, job.record_id, job.file_path
    INTO job_workspace_id, job_record_id, job_file_path
    FROM public.crm_asset_cleanup_jobs job
   WHERE job.job_id = p_job_id;

  IF NOT FOUND OR NOT EXISTS (
    SELECT 1
      FROM public.workspace_members wm
     WHERE wm.workspace_id = job_workspace_id
       AND wm.user_id = caller_id
       AND wm.is_active = true
  ) THEN
    RAISE EXCEPTION 'This file cleanup job is not available in the active workspace.';
  END IF;

  IF p_completed AND EXISTS (
    SELECT 1
      FROM public.crm_records record_row
     WHERE record_row.workspace_id = job_workspace_id
        AND record_row.id = job_record_id
  ) THEN
    RAISE EXCEPTION 'A customer file cleanup job cannot be completed before its CRM record is deleted.';
  END IF;

  IF p_completed AND EXISTS (
    SELECT 1
      FROM storage.objects storage_object
     WHERE storage_object.bucket_id = 'crm-private'
       AND storage_object.name = job_file_path
  ) THEN
    RAISE EXCEPTION 'A customer file cleanup job cannot be completed while its Storage object still exists.';
  END IF;

  UPDATE public.crm_asset_cleanup_jobs
     SET attempt_count = attempt_count + 1,
         last_error = CASE WHEN p_completed THEN NULL ELSE left(coalesce(p_error, 'Storage cleanup failed.'), 500) END,
         completed_at = CASE WHEN p_completed THEN now() ELSE NULL END,
         updated_at = now()
   WHERE job_id = p_job_id
     AND workspace_id = job_workspace_id;
END;
$$;

REVOKE ALL ON FUNCTION public.record_crm_asset_cleanup_attempt(uuid,boolean,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_crm_asset_cleanup_attempt(uuid,boolean,text) TO authenticated;

CREATE FUNCTION public.queue_crm_asset_cleanup_before_delete()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF OLD.module IN ('leads', 'contacts') THEN
    PERFORM public.queue_crm_asset_cleanup_paths(
      OLD.workspace_id::text,
      OLD.id,
      OLD.fields->>'avatarPath',
      auth.uid()
    );
  END IF;

  UPDATE public.crm_notifications
     SET related_record_id = NULL,
         related_module = NULL
   WHERE workspace_id = OLD.workspace_id
     AND related_record_id = OLD.id;

  RETURN OLD;
END;
$$;

REVOKE ALL ON FUNCTION public.queue_crm_asset_cleanup_before_delete() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER crm_records_before_delete_cleanup
  BEFORE DELETE ON public.crm_records
  FOR EACH ROW EXECUTE FUNCTION public.queue_crm_asset_cleanup_before_delete();

CREATE FUNCTION public.refresh_crm_daily_notifications_for_current_user(p_workspace_id text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Sign in before refreshing CRM reminders.';
  END IF;
  PERFORM pg_catalog.set_config('TimeZone', public.crm_user_timezone(auth.uid()), true);
  PERFORM public.refresh_crm_daily_notifications(p_workspace_id);
END;
$$;

CREATE FUNCTION public.get_crm_ticker_summary_for_current_user(p_workspace_id text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Sign in before viewing CRM ticker data.';
  END IF;
  PERFORM pg_catalog.set_config('TimeZone', public.crm_user_timezone(auth.uid()), true);
  RETURN public.get_crm_ticker_summary(p_workspace_id);
END;
$$;

REVOKE ALL ON FUNCTION public.refresh_crm_daily_notifications(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_crm_ticker_summary(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.refresh_crm_daily_notifications_for_current_user(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_crm_ticker_summary_for_current_user(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.refresh_crm_daily_notifications_for_current_user(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_crm_ticker_summary_for_current_user(text) TO authenticated;

CREATE FUNCTION public.run_crm_daily_reminder_scheduler()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  member record;
BEGIN
  FOR member IN
    SELECT DISTINCT wm.workspace_id, wm.user_id
      FROM public.workspace_members wm
     WHERE wm.is_active = true
     ORDER BY wm.workspace_id, wm.user_id
  LOOP
    PERFORM pg_catalog.set_config('request.jwt.claim.sub', member.user_id::text, true);
    PERFORM pg_catalog.set_config(
      'request.jwt.claims',
      pg_catalog.jsonb_build_object(
        'sub', member.user_id::text,
        'role', 'authenticated'
      )::text,
      true
    );
    PERFORM pg_catalog.set_config('TimeZone', public.crm_user_timezone(member.user_id), true);
    PERFORM public.refresh_crm_daily_notifications(member.workspace_id::text);
  END LOOP;
END;
$$;

REVOKE ALL ON FUNCTION public.run_crm_daily_reminder_scheduler() FROM PUBLIC, anon, authenticated;

DO $$
DECLARE
  existing_job record;
BEGIN
  SELECT job.schedule, job.command
    INTO existing_job
    FROM cron.job job
   WHERE job.jobname = 'mycrm-daily-reminders';

  IF FOUND THEN
    IF existing_job.schedule <> '*/15 * * * *'
       OR existing_job.command <> 'SELECT public.run_crm_daily_reminder_scheduler();' THEN
      RAISE EXCEPTION 'A different pg_cron job already uses the name mycrm-daily-reminders.';
    END IF;
  ELSE
    PERFORM cron.schedule(
      'mycrm-daily-reminders',
      '*/15 * * * *',
      'SELECT public.run_crm_daily_reminder_scheduler();'
    );
  END IF;
END
$$;

COMMIT;
