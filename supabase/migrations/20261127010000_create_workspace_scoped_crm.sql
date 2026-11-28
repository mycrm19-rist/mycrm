BEGIN;

DO $$
DECLARE
  workspace_id_oid oid;
  workspace_id_type text;
  member_workspace_id_oid oid;
  member_user_id_oid oid;
  auth_user_id_oid oid;
  active_flag_type text;
  auth_user_id_type text;
  workspaces_id_attnum smallint;
  member_workspace_id_attnum smallint;
  member_user_id_attnum smallint;
  auth_user_id_attnum smallint;
  workspace_id_is_unique boolean;
  has_workspace_foreign_key boolean;
  has_user_foreign_key boolean;
  has_existing_rls boolean;
  has_workspace_read_policy boolean;
BEGIN
  IF to_regclass('public.workspaces') IS NULL
     OR to_regclass('public.workspace_members') IS NULL
     OR to_regclass('auth.users') IS NULL THEN
    RAISE EXCEPTION 'Expected public.workspaces, public.workspace_members, and auth.users tables.';
  END IF;

  SELECT a.atttypid, pg_catalog.format_type(a.atttypid, a.atttypmod), a.attnum
    INTO workspace_id_oid, workspace_id_type, workspaces_id_attnum
    FROM pg_catalog.pg_attribute a
   WHERE a.attrelid = 'public.workspaces'::regclass
     AND a.attname = 'id'
     AND a.attnum > 0
     AND NOT a.attisdropped;

  SELECT a.atttypid, a.attnum
    INTO member_workspace_id_oid, member_workspace_id_attnum
    FROM pg_catalog.pg_attribute a
   WHERE a.attrelid = 'public.workspace_members'::regclass
     AND a.attname = 'workspace_id'
     AND a.attnum > 0
     AND NOT a.attisdropped;

  SELECT a.atttypid, pg_catalog.format_type(a.atttypid, a.atttypmod), a.attnum
    INTO auth_user_id_oid, auth_user_id_type, auth_user_id_attnum
    FROM pg_catalog.pg_attribute a
   WHERE a.attrelid = 'auth.users'::regclass
     AND a.attname = 'id'
     AND a.attnum > 0
     AND NOT a.attisdropped;

  SELECT a.atttypid, a.attnum
    INTO member_user_id_oid, member_user_id_attnum
    FROM pg_catalog.pg_attribute a
   WHERE a.attrelid = 'public.workspace_members'::regclass
     AND a.attname = 'user_id'
     AND a.attnum > 0
     AND NOT a.attisdropped;

  SELECT pg_catalog.format_type(a.atttypid, a.atttypmod)
    INTO active_flag_type
    FROM pg_catalog.pg_attribute a
   WHERE a.attrelid = 'public.workspace_members'::regclass
     AND a.attname = 'is_active'
     AND a.attnum > 0
     AND NOT a.attisdropped;

  IF workspace_id_oid IS NULL
     OR member_workspace_id_oid IS DISTINCT FROM workspace_id_oid
     OR auth_user_id_oid IS NULL
     OR member_user_id_oid IS DISTINCT FROM auth_user_id_oid
     OR active_flag_type IS DISTINCT FROM 'boolean' THEN
    RAISE EXCEPTION 'Workspace schema mismatch: expected matching workspace_id/user_id types and boolean workspace_members.is_active.';
  END IF;

  SELECT EXISTS (
    SELECT 1
      FROM pg_catalog.pg_constraint c
     WHERE c.conrelid = 'public.workspaces'::regclass
       AND c.contype IN ('p', 'u')
       AND c.conkey = ARRAY[workspaces_id_attnum]::smallint[]
  ) INTO workspace_id_is_unique;

  IF NOT workspace_id_is_unique THEN
    RAISE EXCEPTION 'public.workspaces.id must have a primary-key or unique constraint.';
  END IF;

  SELECT EXISTS (
    SELECT 1
      FROM pg_catalog.pg_constraint c
     WHERE c.conrelid = 'public.workspace_members'::regclass
       AND c.confrelid = 'public.workspaces'::regclass
       AND c.contype = 'f'
       AND c.conkey = ARRAY[member_workspace_id_attnum]::smallint[]
       AND c.confkey = ARRAY[workspaces_id_attnum]::smallint[]
  ) INTO has_workspace_foreign_key;

  SELECT EXISTS (
    SELECT 1
      FROM pg_catalog.pg_constraint c
     WHERE c.conrelid = 'public.workspace_members'::regclass
       AND c.confrelid = 'auth.users'::regclass
       AND c.contype = 'f'
       AND c.conkey = ARRAY[member_user_id_attnum]::smallint[]
       AND c.confkey = ARRAY[auth_user_id_attnum]::smallint[]
  ) INTO has_user_foreign_key;

  IF NOT has_workspace_foreign_key OR NOT has_user_foreign_key THEN
    RAISE EXCEPTION 'Expected workspace_members foreign keys to workspaces.id and auth.users.id; this migration will not modify existing relations.';
  END IF;

  SELECT count(*) = 2
    INTO has_existing_rls
    FROM pg_catalog.pg_class c
   WHERE c.oid IN ('public.workspaces'::regclass, 'public.workspace_members'::regclass)
     AND c.relrowsecurity;

  IF NOT has_existing_rls THEN
    RAISE EXCEPTION 'RLS must already be enabled on public.workspaces and public.workspace_members; this migration will not weaken or replace their security.';
  END IF;

  SELECT count(DISTINCT p.polrelid) = 2
    INTO has_workspace_read_policy
    FROM pg_catalog.pg_policy p
   WHERE p.polrelid IN ('public.workspaces'::regclass, 'public.workspace_members'::regclass)
     AND p.polcmd IN ('r', '*')
     AND (
       p.polroles @> ARRAY[0::oid]
       OR p.polroles @> ARRAY[(SELECT r.oid FROM pg_catalog.pg_roles r WHERE r.rolname = 'authenticated')]
     );

  IF NOT has_workspace_read_policy THEN
    RAISE EXCEPTION 'Expected SELECT/ALL policies for the authenticated role on public.workspaces and public.workspace_members.';
  END IF;

  IF to_regclass('public.crm_records') IS NOT NULL
     OR to_regclass('public.crm_record_activity') IS NOT NULL THEN
    RAISE EXCEPTION 'CRM target table already exists; inspect its schema before applying this migration.';
  END IF;

  IF to_regprocedure('public.log_crm_record_activity()') IS NOT NULL THEN
    RAISE EXCEPTION 'CRM activity trigger function already exists; this migration will not replace it.';
  END IF;

  EXECUTE pg_catalog.format($ddl$
    CREATE TABLE public.crm_records (
      id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
      workspace_id %s NOT NULL REFERENCES public.workspaces(id) ON DELETE RESTRICT,
      module text NOT NULL CHECK (module IN (
        'leads', 'contacts', 'companies', 'customers', 'tasks', 'calendar',
        'activities', 'followups', 'pipeline', 'settings', 'profile', 'users'
      )),
      name text NOT NULL,
      fields jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(fields) = 'object'),
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now(),
      deleted_at timestamptz,
      created_by %s REFERENCES auth.users(id) ON DELETE SET NULL,
      legacy_local_id text,
      CONSTRAINT crm_records_workspace_legacy_id_key UNIQUE (workspace_id, legacy_local_id)
    )
  $ddl$, workspace_id_type, auth_user_id_type);

  EXECUTE pg_catalog.format($ddl$
    CREATE TABLE public.crm_record_activity (
      id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
      workspace_id %s NOT NULL REFERENCES public.workspaces(id) ON DELETE RESTRICT,
      record_id uuid NOT NULL,
      module text NOT NULL,
      action text NOT NULL CHECK (action IN (
        'create', 'update', 'soft_delete', 'restore', 'permanent_delete'
      )),
      actor_id %s REFERENCES auth.users(id) ON DELETE SET NULL,
      occurred_at timestamptz NOT NULL DEFAULT now()
    )
  $ddl$, workspace_id_type, auth_user_id_type);
END
$$;

CREATE INDEX crm_records_workspace_module_updated_idx
  ON public.crm_records (workspace_id, module, updated_at DESC);
CREATE INDEX crm_records_workspace_deleted_idx
  ON public.crm_records (workspace_id, deleted_at)
  WHERE deleted_at IS NOT NULL;
CREATE INDEX crm_record_activity_workspace_time_idx
  ON public.crm_record_activity (workspace_id, occurred_at DESC);

ALTER TABLE public.crm_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_record_activity ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.crm_records, public.crm_record_activity FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.crm_records TO authenticated;
GRANT SELECT ON public.crm_record_activity TO authenticated;

CREATE POLICY crm_records_read_workspace_members
  ON public.crm_records FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1
      FROM public.workspace_members wm
     WHERE wm.workspace_id = crm_records.workspace_id
       AND wm.user_id = auth.uid()
       AND wm.is_active = true
  ));

CREATE POLICY crm_records_insert_workspace_members
  ON public.crm_records FOR INSERT TO authenticated
  WITH CHECK (EXISTS (
    SELECT 1
      FROM public.workspace_members wm
     WHERE wm.workspace_id = crm_records.workspace_id
       AND wm.user_id = auth.uid()
       AND wm.is_active = true
  ));

CREATE POLICY crm_records_update_workspace_members
  ON public.crm_records FOR UPDATE TO authenticated
  USING (EXISTS (
    SELECT 1
      FROM public.workspace_members wm
     WHERE wm.workspace_id = crm_records.workspace_id
       AND wm.user_id = auth.uid()
       AND wm.is_active = true
  ))
  WITH CHECK (EXISTS (
    SELECT 1
      FROM public.workspace_members wm
     WHERE wm.workspace_id = crm_records.workspace_id
       AND wm.user_id = auth.uid()
       AND wm.is_active = true
  ));

CREATE POLICY crm_records_delete_workspace_members
  ON public.crm_records FOR DELETE TO authenticated
  USING (EXISTS (
    SELECT 1
      FROM public.workspace_members wm
     WHERE wm.workspace_id = crm_records.workspace_id
       AND wm.user_id = auth.uid()
       AND wm.is_active = true
  ));

CREATE POLICY crm_record_activity_read_workspace_members
  ON public.crm_record_activity FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1
      FROM public.workspace_members wm
     WHERE wm.workspace_id = crm_record_activity.workspace_id
       AND wm.user_id = auth.uid()
       AND wm.is_active = true
  ));

CREATE FUNCTION public.log_crm_record_activity()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  event_action text;
  event_workspace_id public.crm_records.workspace_id%TYPE;
  event_record_id uuid;
  event_module text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    event_action := 'create';
    event_workspace_id := NEW.workspace_id;
    event_record_id := NEW.id;
    event_module := NEW.module;
  ELSIF TG_OP = 'DELETE' THEN
    event_action := 'permanent_delete';
    event_workspace_id := OLD.workspace_id;
    event_record_id := OLD.id;
    event_module := OLD.module;
  ELSE
    event_workspace_id := NEW.workspace_id;
    event_record_id := NEW.id;
    event_module := NEW.module;
    IF OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL THEN
      event_action := 'soft_delete';
    ELSIF OLD.deleted_at IS NOT NULL AND NEW.deleted_at IS NULL THEN
      event_action := 'restore';
    ELSE
      event_action := 'update';
    END IF;
  END IF;

  INSERT INTO public.crm_record_activity (workspace_id, record_id, module, action, actor_id)
  VALUES (event_workspace_id, event_record_id, event_module, event_action, auth.uid());

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.log_crm_record_activity() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.log_crm_record_activity() TO authenticated;

CREATE TRIGGER crm_records_activity_after_change
  AFTER INSERT OR UPDATE OR DELETE ON public.crm_records
  FOR EACH ROW EXECUTE FUNCTION public.log_crm_record_activity();

COMMIT;
