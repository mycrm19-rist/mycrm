BEGIN;

DO $$
DECLARE
  existing_public boolean;
  workspace_id_type text;
BEGIN
  IF to_regclass('public.crm_records') IS NULL
     OR to_regclass('public.workspace_members') IS NULL
     OR to_regclass('public.crm_record_activity') IS NULL THEN
    RAISE EXCEPTION 'Apply the existing workspace-scoped CRM migration before adding customer assets.';
  END IF;

  SELECT public INTO existing_public
    FROM storage.buckets
   WHERE id = 'crm-private';

  IF FOUND AND existing_public IS TRUE THEN
    RAISE EXCEPTION 'The crm-private bucket already exists as public; inspect its configuration before continuing.';
  ELSIF FOUND THEN
    RAISE EXCEPTION 'The private crm-private bucket already exists; inspect its contents and policies before reusing it.';
  END IF;

  IF EXISTS (
    SELECT 1
      FROM pg_catalog.pg_constraint constraint_row
     WHERE constraint_row.conrelid = 'public.crm_records'::regclass
       AND constraint_row.conname = 'crm_records_workspace_id_id_key'
  ) OR to_regclass('public.customer_documents') IS NOT NULL
    OR to_regclass('public.user_avatar_activity') IS NOT NULL
    OR to_regprocedure('public.set_customer_document_updated_at()') IS NOT NULL
    OR to_regprocedure('public.log_customer_document_activity()') IS NOT NULL THEN
    RAISE EXCEPTION 'Customer asset objects already exist; inspect the schema and Storage bucket before applying this migration.';
  END IF;

  IF EXISTS (
    SELECT 1
      FROM pg_catalog.pg_policy policy_row
     WHERE policy_row.polrelid = 'storage.objects'::regclass
       AND policy_row.polname IN (
         'crm_private_user_avatar_select', 'crm_private_user_avatar_insert',
         'crm_private_user_avatar_update', 'crm_private_user_avatar_delete',
         'crm_private_customer_assets_select', 'crm_private_customer_assets_insert',
         'crm_private_customer_assets_update', 'crm_private_customer_assets_delete',
         'crm_private_bucket_authenticated_access', 'crm_private_guard_select',
         'crm_private_guard_insert', 'crm_private_guard_update',
         'crm_private_guard_delete', 'crm_private_deny_anon'
       )
  ) THEN
    RAISE EXCEPTION 'Customer asset Storage policies already exist; inspect them before applying this migration.';
  END IF;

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

  EXECUTE 'ALTER TABLE public.crm_records ADD CONSTRAINT crm_records_workspace_id_id_key UNIQUE (workspace_id, id)';

  EXECUTE pg_catalog.format(
    'CREATE TABLE public.customer_documents (
      document_id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
      customer_id uuid NOT NULL,
      workspace_id %s NOT NULL REFERENCES public.workspaces(id) ON DELETE RESTRICT,
      file_name text NOT NULL CHECK (length(file_name) BETWEEN 1 AND 255),
      file_path text NOT NULL UNIQUE,
      mime_type text NOT NULL,
      file_size bigint NOT NULL CHECK (file_size > 0 AND file_size <= 26214400),
      category text NOT NULL CHECK (category IN (
        ''Agreement / Contract'', ''Quotation'', ''Purchase / Order'', ''Invoice'',
        ''Payment'', ''Identity'', ''Project Photos'', ''Other''
      )),
      uploaded_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now(),
      CONSTRAINT customer_documents_customer_workspace_fkey
        FOREIGN KEY (workspace_id, customer_id)
        REFERENCES public.crm_records(workspace_id, id)
        ON DELETE CASCADE
    )',
    workspace_id_type
  );
END
$$;

CREATE INDEX customer_documents_customer_created_idx
  ON public.customer_documents (workspace_id, customer_id, created_at DESC);

ALTER TABLE public.customer_documents ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.customer_documents FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, DELETE ON public.customer_documents TO authenticated;
GRANT UPDATE (file_name, category) ON public.customer_documents TO authenticated;

CREATE POLICY customer_documents_read_workspace_members
  ON public.customer_documents FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
        FROM public.workspace_members wm
       WHERE wm.workspace_id = customer_documents.workspace_id
         AND wm.user_id = auth.uid()
         AND wm.is_active = true
    )
    AND EXISTS (
      SELECT 1
        FROM public.crm_records person
       WHERE person.id = customer_documents.customer_id
         AND person.workspace_id = customer_documents.workspace_id
         AND person.module IN ('leads', 'contacts')
         AND (
           lower(btrim(person.fields->>'customerStatus')) = 'customer'
           OR lower(btrim(person.fields->>'status')) IN ('won / customer', 'won', 'customer', 'converted')
         )
    )
  );

CREATE POLICY customer_documents_insert_workspace_members
  ON public.customer_documents FOR INSERT TO authenticated
  WITH CHECK (
    uploaded_by = auth.uid()
    AND EXISTS (
      SELECT 1
        FROM public.workspace_members wm
       WHERE wm.workspace_id = customer_documents.workspace_id
         AND wm.user_id = auth.uid()
         AND wm.is_active = true
    )
    AND EXISTS (
      SELECT 1
        FROM public.crm_records person
       WHERE person.id = customer_documents.customer_id
         AND person.workspace_id = customer_documents.workspace_id
         AND person.module IN ('leads', 'contacts')
         AND person.deleted_at IS NULL
         AND (
           lower(btrim(person.fields->>'customerStatus')) = 'customer'
           OR lower(btrim(person.fields->>'status')) IN ('won / customer', 'won', 'customer', 'converted')
         )
    )
  );

CREATE POLICY customer_documents_update_workspace_members
  ON public.customer_documents FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1
        FROM public.workspace_members wm
       WHERE wm.workspace_id = customer_documents.workspace_id
         AND wm.user_id = auth.uid()
         AND wm.is_active = true
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
        FROM public.workspace_members wm
       WHERE wm.workspace_id = customer_documents.workspace_id
         AND wm.user_id = auth.uid()
         AND wm.is_active = true
    )
    AND EXISTS (
      SELECT 1
        FROM public.crm_records person
       WHERE person.id = customer_documents.customer_id
         AND person.workspace_id = customer_documents.workspace_id
         AND person.module IN ('leads', 'contacts')
         AND person.deleted_at IS NULL
         AND (
           lower(btrim(person.fields->>'customerStatus')) = 'customer'
           OR lower(btrim(person.fields->>'status')) IN ('won / customer', 'won', 'customer', 'converted')
         )
    )
  );

CREATE POLICY customer_documents_delete_workspace_members
  ON public.customer_documents FOR DELETE TO authenticated
  USING (
    EXISTS (
      SELECT 1
        FROM public.workspace_members wm
       WHERE wm.workspace_id = customer_documents.workspace_id
         AND wm.user_id = auth.uid()
         AND wm.is_active = true
    )
  );

CREATE FUNCTION public.set_customer_document_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.set_customer_document_updated_at() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER customer_documents_updated_at
  BEFORE UPDATE ON public.customer_documents
  FOR EACH ROW EXECUTE FUNCTION public.set_customer_document_updated_at();

CREATE FUNCTION public.log_customer_document_activity()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  event_workspace_id public.crm_records.workspace_id%TYPE;
  event_customer_id uuid;
  event_action text;
BEGIN
  IF TG_OP = 'DELETE' THEN
    event_workspace_id := OLD.workspace_id;
    event_customer_id := OLD.customer_id;
    event_action := 'permanent_delete';
  ELSIF TG_OP = 'INSERT' THEN
    event_workspace_id := NEW.workspace_id;
    event_customer_id := NEW.customer_id;
    event_action := 'create';
  ELSE
    event_workspace_id := NEW.workspace_id;
    event_customer_id := NEW.customer_id;
    event_action := 'update';
  END IF;

  INSERT INTO public.crm_record_activity (workspace_id, record_id, module, action, actor_id)
  VALUES (event_workspace_id, event_customer_id, 'customers', event_action, auth.uid());

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.log_customer_document_activity() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.log_customer_document_activity() TO authenticated;

CREATE TRIGGER customer_documents_activity_after_change
  AFTER INSERT OR UPDATE OR DELETE ON public.customer_documents
  FOR EACH ROW EXECUTE FUNCTION public.log_customer_document_activity();

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'crm-private',
  'crm-private',
  false,
  26214400,
  ARRAY[
    'image/jpeg', 'image/png', 'image/webp', 'application/pdf',
    'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-powerpoint', 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
  ]
);

CREATE POLICY crm_private_user_avatar_select
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'crm-private'
    AND (storage.foldername(name))[1] = 'users'
    AND (storage.foldername(name))[2] = auth.uid()::text
  );

CREATE POLICY crm_private_user_avatar_insert
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'crm-private'
    AND (storage.foldername(name))[1] = 'users'
    AND (storage.foldername(name))[2] = auth.uid()::text
    AND name ~ '^users/[0-9a-fA-F-]{36}/[0-9a-fA-F-]{36}\.(jpg|jpeg|png|webp)$'
  );

CREATE POLICY crm_private_user_avatar_update
  ON storage.objects FOR UPDATE TO authenticated
  USING (
    bucket_id = 'crm-private'
    AND (storage.foldername(name))[1] = 'users'
    AND (storage.foldername(name))[2] = auth.uid()::text
  )
  WITH CHECK (
    bucket_id = 'crm-private'
    AND (storage.foldername(name))[1] = 'users'
    AND (storage.foldername(name))[2] = auth.uid()::text
  );

CREATE POLICY crm_private_user_avatar_delete
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'crm-private'
    AND (storage.foldername(name))[1] = 'users'
    AND (storage.foldername(name))[2] = auth.uid()::text
  );

CREATE POLICY crm_private_customer_assets_select
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'crm-private'
    AND (storage.foldername(name))[1] = 'workspaces'
    AND EXISTS (
      SELECT 1
        FROM public.workspace_members wm
        JOIN public.crm_records person
          ON person.workspace_id = wm.workspace_id
       WHERE wm.workspace_id::text = (storage.foldername(name))[2]
         AND person.id::text = (storage.foldername(name))[3]
         AND wm.user_id = auth.uid()
         AND wm.is_active = true
         AND person.module IN ('leads', 'contacts')
         AND (
           lower(btrim(person.fields->>'customerStatus')) = 'customer'
           OR lower(btrim(person.fields->>'status')) IN ('won / customer', 'won', 'customer', 'converted')
         )
    )
  );

CREATE POLICY crm_private_customer_assets_insert
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'crm-private'
    AND (storage.foldername(name))[1] = 'workspaces'
    AND name ~ '^workspaces/[A-Za-z0-9_-]{1,120}/[0-9a-fA-F-]{36}/(avatars/[0-9a-fA-F-]{36}\.(jpg|jpeg|png|webp)|documents/[0-9a-fA-F-]{36}\.(pdf|jpg|jpeg|png|webp|doc|docx|xls|xlsx|ppt|pptx))$'
    AND EXISTS (
      SELECT 1
        FROM public.workspace_members wm
        JOIN public.crm_records person
          ON person.workspace_id = wm.workspace_id
       WHERE wm.workspace_id::text = (storage.foldername(name))[2]
         AND person.id::text = (storage.foldername(name))[3]
         AND wm.user_id = auth.uid()
         AND wm.is_active = true
         AND person.module IN ('leads', 'contacts')
         AND person.deleted_at IS NULL
         AND (
           lower(btrim(person.fields->>'customerStatus')) = 'customer'
           OR lower(btrim(person.fields->>'status')) IN ('won / customer', 'won', 'customer', 'converted')
         )
    )
  );

CREATE POLICY crm_private_customer_assets_update
  ON storage.objects FOR UPDATE TO authenticated
  USING (
    bucket_id = 'crm-private'
    AND (storage.foldername(name))[1] = 'workspaces'
    AND EXISTS (
      SELECT 1
        FROM public.workspace_members wm
        JOIN public.crm_records person
          ON person.workspace_id = wm.workspace_id
       WHERE wm.workspace_id::text = (storage.foldername(name))[2]
         AND person.id::text = (storage.foldername(name))[3]
         AND wm.user_id = auth.uid()
         AND wm.is_active = true
         AND person.module IN ('leads', 'contacts')
         AND person.deleted_at IS NULL
    )
  )
  WITH CHECK (
    bucket_id = 'crm-private'
    AND (storage.foldername(name))[1] = 'workspaces'
    AND EXISTS (
      SELECT 1
        FROM public.workspace_members wm
        JOIN public.crm_records person
          ON person.workspace_id = wm.workspace_id
       WHERE wm.workspace_id::text = (storage.foldername(name))[2]
         AND person.id::text = (storage.foldername(name))[3]
         AND wm.user_id = auth.uid()
         AND wm.is_active = true
         AND person.module IN ('leads', 'contacts')
         AND person.deleted_at IS NULL
    )
  );

CREATE POLICY crm_private_customer_assets_delete
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'crm-private'
    AND (storage.foldername(name))[1] = 'workspaces'
    AND name ~ '^workspaces/[A-Za-z0-9_-]{1,120}/[0-9a-fA-F-]{36}/(avatars/[0-9a-fA-F-]{36}\.(jpg|jpeg|png|webp)|documents/[0-9a-fA-F-]{36}\.(pdf|jpg|jpeg|png|webp|doc|docx|xls|xlsx|ppt|pptx))$'
    AND EXISTS (
      SELECT 1
        FROM public.workspace_members wm
       WHERE wm.workspace_id::text = (storage.foldername(name))[2]
         AND wm.user_id = auth.uid()
         AND wm.is_active = true
    )
  );

CREATE POLICY crm_private_bucket_authenticated_access
  ON storage.objects FOR ALL TO authenticated
  USING (bucket_id = 'crm-private')
  WITH CHECK (bucket_id = 'crm-private');

CREATE POLICY crm_private_guard_select
  ON storage.objects AS RESTRICTIVE FOR SELECT TO authenticated
  USING (
    bucket_id <> 'crm-private'
    OR (
      (
        (storage.foldername(name))[1] = 'users'
        AND (storage.foldername(name))[2] = auth.uid()::text
        AND name ~ '^users/[0-9a-fA-F-]{36}/[0-9a-fA-F-]{36}\.(jpg|jpeg|png|webp)$'
      )
      OR (
        (storage.foldername(name))[1] = 'workspaces'
        AND name ~ '^workspaces/[A-Za-z0-9_-]{1,120}/[0-9a-fA-F-]{36}/(avatars/[0-9a-fA-F-]{36}\.(jpg|jpeg|png|webp)|documents/[0-9a-fA-F-]{36}\.(pdf|jpg|jpeg|png|webp|doc|docx|xls|xlsx|ppt|pptx))$'
        AND EXISTS (
          SELECT 1
            FROM public.workspace_members wm
            JOIN public.crm_records person ON person.workspace_id = wm.workspace_id
           WHERE wm.workspace_id::text = (storage.foldername(name))[2]
             AND person.id::text = (storage.foldername(name))[3]
             AND wm.user_id = auth.uid()
             AND wm.is_active = true
             AND person.module IN ('leads', 'contacts')
              AND (
                lower(btrim(person.fields->>'customerStatus')) = 'customer'
                OR lower(btrim(person.fields->>'status')) IN ('won / customer', 'won', 'customer', 'converted')
              )
        )
      )
    )
  );

CREATE POLICY crm_private_guard_insert
  ON storage.objects AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id <> 'crm-private'
    OR (
      (
        (storage.foldername(name))[1] = 'users'
        AND (storage.foldername(name))[2] = auth.uid()::text
        AND name ~ '^users/[0-9a-fA-F-]{36}/[0-9a-fA-F-]{36}\.(jpg|jpeg|png|webp)$'
      )
      OR (
        (storage.foldername(name))[1] = 'workspaces'
        AND name ~ '^workspaces/[A-Za-z0-9_-]{1,120}/[0-9a-fA-F-]{36}/(avatars/[0-9a-fA-F-]{36}\.(jpg|jpeg|png|webp)|documents/[0-9a-fA-F-]{36}\.(pdf|jpg|jpeg|png|webp|doc|docx|xls|xlsx|ppt|pptx))$'
        AND EXISTS (
          SELECT 1
            FROM public.workspace_members wm
            JOIN public.crm_records person ON person.workspace_id = wm.workspace_id
           WHERE wm.workspace_id::text = (storage.foldername(name))[2]
             AND person.id::text = (storage.foldername(name))[3]
             AND wm.user_id = auth.uid()
             AND wm.is_active = true
             AND person.module IN ('leads', 'contacts')
             AND person.deleted_at IS NULL
             AND (
               lower(btrim(person.fields->>'customerStatus')) = 'customer'
               OR lower(btrim(person.fields->>'status')) IN ('won / customer', 'won', 'customer', 'converted')
             )
        )
      )
    )
  );

CREATE POLICY crm_private_guard_update
  ON storage.objects AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (
    bucket_id <> 'crm-private'
    OR (
      ((storage.foldername(name))[1] = 'users' AND (storage.foldername(name))[2] = auth.uid()::text
        AND name ~ '^users/[0-9a-fA-F-]{36}/[0-9a-fA-F-]{36}\.(jpg|jpeg|png|webp)$')
      OR (
        (storage.foldername(name))[1] = 'workspaces'
        AND name ~ '^workspaces/[A-Za-z0-9_-]{1,120}/[0-9a-fA-F-]{36}/(avatars/[0-9a-fA-F-]{36}\.(jpg|jpeg|png|webp)|documents/[0-9a-fA-F-]{36}\.(pdf|jpg|jpeg|png|webp|doc|docx|xls|xlsx|ppt|pptx))$'
        AND EXISTS (
          SELECT 1
            FROM public.workspace_members wm
            JOIN public.crm_records person ON person.workspace_id = wm.workspace_id
           WHERE wm.workspace_id::text = (storage.foldername(name))[2]
             AND person.id::text = (storage.foldername(name))[3]
             AND wm.user_id = auth.uid()
             AND wm.is_active = true
             AND person.module IN ('leads', 'contacts')
             AND person.deleted_at IS NULL
             AND (
               lower(btrim(person.fields->>'customerStatus')) = 'customer'
               OR lower(btrim(person.fields->>'status')) IN ('won / customer', 'won', 'customer', 'converted')
             )
        )
      )
    )
  )
  WITH CHECK (
    bucket_id <> 'crm-private'
    OR (
      ((storage.foldername(name))[1] = 'users' AND (storage.foldername(name))[2] = auth.uid()::text
        AND name ~ '^users/[0-9a-fA-F-]{36}/[0-9a-fA-F-]{36}\.(jpg|jpeg|png|webp)$')
      OR (
        (storage.foldername(name))[1] = 'workspaces'
        AND name ~ '^workspaces/[A-Za-z0-9_-]{1,120}/[0-9a-fA-F-]{36}/(avatars/[0-9a-fA-F-]{36}\.(jpg|jpeg|png|webp)|documents/[0-9a-fA-F-]{36}\.(pdf|jpg|jpeg|png|webp|doc|docx|xls|xlsx|ppt|pptx))$'
        AND EXISTS (
          SELECT 1
            FROM public.workspace_members wm
            JOIN public.crm_records person ON person.workspace_id = wm.workspace_id
           WHERE wm.workspace_id::text = (storage.foldername(name))[2]
             AND person.id::text = (storage.foldername(name))[3]
             AND wm.user_id = auth.uid()
             AND wm.is_active = true
             AND person.module IN ('leads', 'contacts')
             AND person.deleted_at IS NULL
             AND (
               lower(btrim(person.fields->>'customerStatus')) = 'customer'
               OR lower(btrim(person.fields->>'status')) IN ('won / customer', 'won', 'customer', 'converted')
             )
        )
      )
    )
  );

CREATE POLICY crm_private_guard_delete
  ON storage.objects AS RESTRICTIVE FOR DELETE TO authenticated
  USING (
    bucket_id <> 'crm-private'
    OR (
      ((storage.foldername(name))[1] = 'users' AND (storage.foldername(name))[2] = auth.uid()::text
        AND name ~ '^users/[0-9a-fA-F-]{36}/[0-9a-fA-F-]{36}\.(jpg|jpeg|png|webp)$')
      OR (
        (storage.foldername(name))[1] = 'workspaces'
        AND name ~ '^workspaces/[A-Za-z0-9_-]{1,120}/[0-9a-fA-F-]{36}/(avatars/[0-9a-fA-F-]{36}\.(jpg|jpeg|png|webp)|documents/[0-9a-fA-F-]{36}\.(pdf|jpg|jpeg|png|webp|doc|docx|xls|xlsx|ppt|pptx))$'
        AND EXISTS (
          SELECT 1
            FROM public.workspace_members wm
           WHERE wm.workspace_id::text = (storage.foldername(name))[2]
             AND wm.user_id = auth.uid()
             AND wm.is_active = true
        )
      )
    )
  );

CREATE POLICY crm_private_deny_anon
  ON storage.objects AS RESTRICTIVE FOR ALL TO anon
  USING (bucket_id <> 'crm-private')
  WITH CHECK (bucket_id <> 'crm-private');

CREATE TABLE public.user_avatar_activity (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  action text NOT NULL CHECK (action IN ('upload', 'change', 'remove')),
  occurred_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.user_avatar_activity ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.user_avatar_activity FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON public.user_avatar_activity TO authenticated;

CREATE POLICY user_avatar_activity_read_own
  ON public.user_avatar_activity FOR SELECT TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY user_avatar_activity_insert_own
  ON public.user_avatar_activity FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

COMMIT;
