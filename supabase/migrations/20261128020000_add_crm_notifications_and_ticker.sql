BEGIN;

DO $$
DECLARE
  workspace_id_type text;
BEGIN
  IF to_regclass('public.crm_records') IS NULL
     OR to_regclass('public.workspace_members') IS NULL
     OR to_regclass('public.workspaces') IS NULL THEN
    RAISE EXCEPTION 'Apply the existing workspace-scoped CRM migration before adding notifications.';
  END IF;

  IF to_regclass('public.crm_notifications') IS NOT NULL
     OR to_regclass('public.crm_notification_preferences') IS NOT NULL
     OR EXISTS (
       SELECT 1 FROM pg_catalog.pg_trigger trigger_row
        WHERE trigger_row.tgrelid = 'public.crm_records'::regclass
          AND trigger_row.tgname = 'crm_records_notification_after_change'
          AND NOT trigger_row.tgisinternal
     )
     OR to_regprocedure('public.create_crm_workspace_notification(text,text,text,text,text,text,uuid,text)') IS NOT NULL
     OR to_regprocedure('public.refresh_crm_daily_notifications(text)') IS NOT NULL
     OR to_regprocedure('public.get_crm_ticker_summary(text)') IS NOT NULL
     OR to_regprocedure('public.crm_try_iso_date(text)') IS NOT NULL THEN
    RAISE EXCEPTION 'CRM notification objects already exist; inspect them before applying this migration.';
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

  EXECUTE pg_catalog.format(
    'CREATE TABLE public.crm_notifications (
      notification_id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
      event_key text NOT NULL CHECK (length(event_key) BETWEEN 1 AND 300),
      user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
      workspace_id %s NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
      notification_type text NOT NULL CHECK (notification_type IN (
        ''lead_new'', ''lead_status'', ''customer_new'', ''deal_success'',
        ''followup_completed'', ''followup_due'', ''followup_overdue'',
        ''followup_upcoming'', ''birthday_today'', ''birthday_tomorrow'',
        ''task_due'', ''task_overdue'', ''task_upcoming''
      )),
      category text NOT NULL CHECK (category IN (''lead'', ''followup'', ''sales'', ''birthday'', ''system'')),
      related_record_id uuid,
      related_module text CHECK (related_module IS NULL OR related_module IN (
        ''leads'', ''contacts'', ''customers'', ''activities'', ''followups'', ''tasks'', ''calendar''
      )),
      title text NOT NULL CHECK (length(title) BETWEEN 1 AND 180),
      message text NOT NULL CHECK (length(message) BETWEEN 1 AND 500),
      read_at timestamptz,
      created_at timestamptz NOT NULL DEFAULT now(),
      CONSTRAINT crm_notifications_event_user_workspace_key UNIQUE (user_id, workspace_id, event_key)
    )',
    workspace_id_type
  );

  EXECUTE pg_catalog.format(
    'CREATE TABLE public.crm_notification_preferences (
      user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
      workspace_id %s NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
      ticker_enabled boolean NOT NULL DEFAULT true,
      followup_reminders boolean NOT NULL DEFAULT true,
      birthday_reminders boolean NOT NULL DEFAULT true,
      sales_notifications boolean NOT NULL DEFAULT true,
      reduced_motion boolean NOT NULL DEFAULT false,
      ticker_speed integer NOT NULL DEFAULT 48 CHECK (ticker_speed BETWEEN 24 AND 90),
      updated_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (user_id, workspace_id)
    )',
    workspace_id_type
  );
END
$$;

CREATE INDEX crm_notifications_user_workspace_recent_idx
  ON public.crm_notifications (user_id, workspace_id, created_at DESC);
CREATE INDEX crm_notifications_user_workspace_unread_idx
  ON public.crm_notifications (user_id, workspace_id, created_at DESC)
  WHERE read_at IS NULL;

ALTER TABLE public.crm_notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_notification_preferences ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.crm_notifications, public.crm_notification_preferences FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.crm_notifications TO authenticated;
GRANT UPDATE (read_at) ON public.crm_notifications TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.crm_notification_preferences TO authenticated;

CREATE POLICY crm_notifications_read_own_workspace
  ON public.crm_notifications FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.workspace_members wm
       WHERE wm.workspace_id = crm_notifications.workspace_id
         AND wm.user_id = auth.uid()
         AND wm.is_active = true
    )
  );

CREATE POLICY crm_notifications_mark_read_own_workspace
  ON public.crm_notifications FOR UPDATE TO authenticated
  USING (
    user_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.workspace_members wm
       WHERE wm.workspace_id = crm_notifications.workspace_id
         AND wm.user_id = auth.uid()
         AND wm.is_active = true
    )
  )
  WITH CHECK (
    user_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.workspace_members wm
       WHERE wm.workspace_id = crm_notifications.workspace_id
         AND wm.user_id = auth.uid()
         AND wm.is_active = true
    )
  );

CREATE POLICY crm_notification_preferences_read_own_workspace
  ON public.crm_notification_preferences FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.workspace_members wm
       WHERE wm.workspace_id = crm_notification_preferences.workspace_id
         AND wm.user_id = auth.uid()
         AND wm.is_active = true
    )
  );

CREATE POLICY crm_notification_preferences_insert_own_workspace
  ON public.crm_notification_preferences FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.workspace_members wm
       WHERE wm.workspace_id = crm_notification_preferences.workspace_id
         AND wm.user_id = auth.uid()
         AND wm.is_active = true
    )
  );

CREATE POLICY crm_notification_preferences_update_own_workspace
  ON public.crm_notification_preferences FOR UPDATE TO authenticated
  USING (
    user_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.workspace_members wm
       WHERE wm.workspace_id = crm_notification_preferences.workspace_id
         AND wm.user_id = auth.uid()
         AND wm.is_active = true
    )
  )
  WITH CHECK (
    user_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.workspace_members wm
       WHERE wm.workspace_id = crm_notification_preferences.workspace_id
         AND wm.user_id = auth.uid()
         AND wm.is_active = true
    )
  );

CREATE FUNCTION public.create_crm_workspace_notification(
  p_workspace_id text,
  p_event_key text,
  p_notification_type text,
  p_category text,
  p_title text,
  p_message text,
  p_related_record_id uuid,
  p_related_module text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  INSERT INTO public.crm_notifications (
    event_key, user_id, workspace_id, notification_type, category,
    related_record_id, related_module, title, message
  )
  SELECT
    p_event_key, wm.user_id, wm.workspace_id, p_notification_type, p_category,
    p_related_record_id, p_related_module, p_title, p_message
    FROM public.workspace_members wm
    LEFT JOIN public.crm_notification_preferences preferences
      ON preferences.user_id = wm.user_id
     AND preferences.workspace_id = wm.workspace_id
   WHERE wm.workspace_id::text = p_workspace_id
     AND wm.is_active = true
     AND (p_category <> 'sales' OR coalesce(preferences.sales_notifications, true))
     AND (p_category <> 'followup' OR coalesce(preferences.followup_reminders, true))
     AND (p_category <> 'birthday' OR coalesce(preferences.birthday_reminders, true))
  ON CONFLICT (user_id, workspace_id, event_key) DO NOTHING;
END;
$$;

CREATE FUNCTION public.notify_crm_record_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  old_status text := '';
  new_status text := '';
  previous_state text := '';
  was_customer boolean := false;
  is_customer boolean := false;
  current_kind text := '';
  current_state text := '';
  event_stamp text;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    old_status := lower(btrim(coalesce(nullif(OLD.fields->>'status', ''), OLD.fields->>'customerStatus', '')));
    previous_state := lower(btrim(coalesce(OLD.fields->>'status', '')));
    was_customer := lower(btrim(coalesce(OLD.fields->>'customerStatus', ''))) = 'customer'
      OR lower(btrim(coalesce(OLD.fields->>'status', ''))) IN ('won / customer', 'won', 'customer', 'converted');
  END IF;
  new_status := lower(btrim(coalesce(nullif(NEW.fields->>'status', ''), NEW.fields->>'customerStatus', '')));
  is_customer := lower(btrim(coalesce(NEW.fields->>'customerStatus', ''))) = 'customer'
    OR lower(btrim(coalesce(NEW.fields->>'status', ''))) IN ('won / customer', 'won', 'customer', 'converted');
  current_kind := lower(btrim(coalesce(NEW.fields->>'kind', '')));
  current_state := lower(btrim(coalesce(NEW.fields->>'status', '')));
  event_stamp := coalesce(NEW.updated_at, now())::text;

  IF TG_OP = 'INSERT' AND NEW.module IN ('leads', 'contacts') THEN
    IF is_customer THEN
      PERFORM public.create_crm_workspace_notification(
        NEW.workspace_id::text, 'customer-new:' || NEW.id::text, 'customer_new', 'sales',
        'New customer', left(NEW.name, 400) || ' was added as a Customer.', NEW.id, NEW.module
      );
    ELSE
      PERFORM public.create_crm_workspace_notification(
        NEW.workspace_id::text, 'lead-new:' || NEW.id::text, 'lead_new', 'lead',
        'New Lead', left(NEW.name, 400) || ' was added to the workspace.', NEW.id, NEW.module
      );
    END IF;
  ELSIF TG_OP = 'UPDATE' AND NEW.module IN ('leads', 'contacts')
        AND (old_status IS DISTINCT FROM new_status OR (is_customer AND NOT was_customer)) THEN
    IF old_status IS DISTINCT FROM new_status THEN
      PERFORM public.create_crm_workspace_notification(
        NEW.workspace_id::text,
        'lead-status:' || NEW.id::text || ':' || md5(old_status || '>' || new_status || ':' || event_stamp),
        'lead_status', CASE WHEN is_customer AND NOT was_customer THEN 'sales' ELSE 'lead' END,
        'Lead status changed', left(NEW.name, 260) || ': '
          || left(coalesce(nullif(OLD.fields->>'status', ''), 'Unknown'), 70)
          || ' → ' || left(coalesce(nullif(NEW.fields->>'status', ''), nullif(NEW.fields->>'customerStatus', ''), 'Unknown'), 70),
        NEW.id, NEW.module
      );
    END IF;
    IF is_customer AND NOT was_customer THEN
      PERFORM public.create_crm_workspace_notification(
        NEW.workspace_id::text, 'customer-new:' || NEW.id::text, 'customer_new', 'sales',
        'New customer', left(NEW.name, 400) || ' became a Customer.', NEW.id, NEW.module
      );
    END IF;
  END IF;

  IF NEW.module = 'activities' AND current_kind = 'transaction'
     AND current_state IN ('successful', 'won', 'completed')
     AND (TG_OP = 'INSERT' OR previous_state NOT IN ('successful', 'won', 'completed')) THEN
    PERFORM public.create_crm_workspace_notification(
      NEW.workspace_id::text, 'deal-success:' || NEW.id::text, 'deal_success', 'sales',
      'Deal successful', left(NEW.name, 400) || ' was recorded as a successful transaction.',
      CASE
        WHEN NEW.fields->>'customerId' ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
          THEN NEW.fields->>'customerId'
        ELSE NULL
      END::uuid,
      'leads'
    );
  END IF;

  IF NEW.module IN ('followups', 'tasks', 'calendar')
     AND current_state IN ('completed', 'complete', 'done')
     AND (TG_OP = 'INSERT' OR previous_state NOT IN ('completed', 'complete', 'done')) THEN
    PERFORM public.create_crm_workspace_notification(
      NEW.workspace_id::text,
      'item-completed:' || NEW.id::text || ':' || md5(event_stamp),
      'followup_completed', 'followup', 'Follow-up completed',
      left(NEW.name, 400) || ' was marked complete.', NEW.id, NEW.module
    );
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER crm_records_notification_after_change
  AFTER INSERT OR UPDATE ON public.crm_records
  FOR EACH ROW EXECUTE FUNCTION public.notify_crm_record_change();

CREATE FUNCTION public.crm_try_iso_date(p_value text)
RETURNS date
LANGUAGE plpgsql
IMMUTABLE
SET search_path = pg_catalog
AS $$
BEGIN
  IF p_value IS NULL OR p_value !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN
    RETURN NULL;
  END IF;
  RETURN p_value::date;
EXCEPTION
  WHEN invalid_datetime_format OR datetime_field_overflow THEN
    RETURN NULL;
END;
$$;

CREATE FUNCTION public.refresh_crm_daily_notifications(p_workspace_id text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  caller_id uuid := auth.uid();
  item record;
  due_date date;
  birthday_month_day text;
  reminder_type text;
  reminder_category text;
  reminder_key text;
  reminder_title text;
  reminder_message text;
BEGIN
  IF caller_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.workspace_members wm
     WHERE wm.workspace_id::text = p_workspace_id
       AND wm.user_id = caller_id
       AND wm.is_active = true
  ) THEN
    RAISE EXCEPTION 'Active workspace membership is required to refresh notifications.';
  END IF;

  FOR item IN
    SELECT record_row.id, record_row.workspace_id, record_row.module, record_row.name,
           record_row.fields
      FROM public.crm_records record_row
     WHERE record_row.workspace_id::text = p_workspace_id
       AND record_row.deleted_at IS NULL
       AND record_row.module IN ('followups', 'tasks', 'calendar')
     ORDER BY record_row.updated_at DESC
     LIMIT 2000
  LOOP
    due_date := public.crm_try_iso_date(coalesce(item.fields->>'dueDate', item.fields->>'date'));
    IF due_date IS NULL OR lower(btrim(coalesce(item.fields->>'status', ''))) IN ('completed', 'complete', 'done', 'cancelled')
       OR due_date < current_date - 30 OR due_date > current_date + 7 THEN
      CONTINUE;
    END IF;

    IF due_date < current_date THEN
      reminder_type := CASE WHEN item.module = 'tasks' THEN 'task_overdue' ELSE 'followup_overdue' END;
      reminder_category := CASE WHEN item.module = 'tasks' THEN 'system' ELSE 'followup' END;
      reminder_key := reminder_type || ':' || item.id::text || ':' || due_date::text;
      reminder_title := CASE WHEN item.module = 'tasks' THEN 'Overdue task' ELSE 'Overdue follow-up' END;
      reminder_message := left(item.name, 380) || ' was due on ' || due_date::text || '.';
    ELSIF due_date = current_date THEN
      reminder_type := CASE WHEN item.module = 'tasks' THEN 'task_due' ELSE 'followup_due' END;
      reminder_category := CASE WHEN item.module = 'tasks' THEN 'system' ELSE 'followup' END;
      reminder_key := reminder_type || ':' || item.id::text || ':' || due_date::text;
      reminder_title := CASE WHEN item.module = 'tasks' THEN 'Task due today' ELSE 'Follow-up today' END;
      reminder_message := left(item.name, 400) || ' is due today.';
    ELSE
      reminder_type := CASE WHEN item.module = 'tasks' THEN 'task_upcoming' ELSE 'followup_upcoming' END;
      reminder_category := CASE WHEN item.module = 'tasks' THEN 'system' ELSE 'followup' END;
      reminder_key := reminder_type || ':' || item.id::text || ':' || due_date::text;
      reminder_title := 'Upcoming follow-up';
      reminder_message := left(item.name, 380) || ' is due on ' || due_date::text || '.';
    END IF;

    INSERT INTO public.crm_notifications (
      event_key, user_id, workspace_id, notification_type, category,
      related_record_id, related_module, title, message
    )
    SELECT reminder_key, caller_id, item.workspace_id, reminder_type, reminder_category,
           item.id, item.module, reminder_title, reminder_message
     WHERE reminder_category = 'system'
        OR coalesce((
          SELECT preferences.followup_reminders
            FROM public.crm_notification_preferences preferences
           WHERE preferences.user_id = caller_id
             AND preferences.workspace_id = item.workspace_id
        ), true)
    ON CONFLICT (user_id, workspace_id, event_key) DO NOTHING;
  END LOOP;

  IF coalesce((
    SELECT preferences.birthday_reminders
      FROM public.crm_notification_preferences preferences
     WHERE preferences.user_id = caller_id
       AND preferences.workspace_id::text = p_workspace_id
  ), true) THEN
    FOR item IN
      SELECT record_row.id, record_row.workspace_id, record_row.module, record_row.name,
             record_row.fields
        FROM public.crm_records record_row
       WHERE record_row.workspace_id::text = p_workspace_id
         AND record_row.deleted_at IS NULL
         AND record_row.module IN ('leads', 'contacts')
         AND (
           lower(btrim(coalesce(record_row.fields->>'customerStatus', ''))) = 'customer'
           OR lower(btrim(coalesce(record_row.fields->>'status', ''))) IN ('won / customer', 'won', 'customer', 'converted')
         )
       ORDER BY record_row.name
       LIMIT 2000
    LOOP
      due_date := public.crm_try_iso_date(item.fields->>'dateOfBirth');
      IF due_date IS NULL THEN
        CONTINUE;
      END IF;
      birthday_month_day := to_char(due_date, 'MM-DD');
      IF birthday_month_day = to_char(current_date, 'MM-DD') THEN
        reminder_type := 'birthday_today';
        reminder_title := 'Customer birthday today';
        reminder_message := 'Today is ' || left(item.name, 380) || '''s birthday.';
      ELSIF birthday_month_day = to_char(current_date + 1, 'MM-DD') THEN
        reminder_type := 'birthday_tomorrow';
        reminder_title := 'Customer birthday tomorrow';
        reminder_message := left(item.name, 380) || '''s birthday is tomorrow.';
      ELSE
        CONTINUE;
      END IF;
      reminder_key := reminder_type || ':' || item.id::text || ':' || current_date::text;
      INSERT INTO public.crm_notifications (
        event_key, user_id, workspace_id, notification_type, category,
        related_record_id, related_module, title, message
      ) VALUES (
        reminder_key, caller_id, item.workspace_id, reminder_type, 'birthday',
        item.id, item.module, reminder_title, reminder_message
      )
      ON CONFLICT (user_id, workspace_id, event_key) DO NOTHING;
    END LOOP;
  END IF;
END;
$$;

CREATE FUNCTION public.get_crm_ticker_summary(p_workspace_id text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  result jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.workspace_members wm
     WHERE wm.workspace_id::text = p_workspace_id
       AND wm.user_id = auth.uid()
       AND wm.is_active = true
  ) THEN
    RAISE EXCEPTION 'Active workspace membership is required to view CRM ticker data.';
  END IF;

  SELECT jsonb_build_object(
    'newLeadsToday', (
      SELECT count(*) FROM public.crm_records r
       WHERE r.workspace_id::text = p_workspace_id AND r.deleted_at IS NULL
         AND r.module IN ('leads', 'contacts')
         AND r.created_at >= current_date::timestamptz
         AND lower(btrim(coalesce(r.fields->>'customerStatus', ''))) <> 'customer'
         AND lower(btrim(coalesce(r.fields->>'status', ''))) NOT IN ('won / customer', 'won', 'customer', 'converted')
    ),
    'followupsToday', (
      SELECT count(*) FROM public.crm_records r
       WHERE r.workspace_id::text = p_workspace_id AND r.deleted_at IS NULL
         AND r.module IN ('followups', 'tasks', 'calendar')
         AND coalesce(r.fields->>'dueDate', r.fields->>'date') = current_date::text
         AND lower(btrim(coalesce(r.fields->>'status', ''))) NOT IN ('completed', 'complete', 'done', 'cancelled')
    ),
    'customersTotal', (
      SELECT count(*) FROM public.crm_records r
       WHERE r.workspace_id::text = p_workspace_id AND r.deleted_at IS NULL
         AND r.module IN ('leads', 'contacts')
         AND (
           lower(btrim(coalesce(r.fields->>'customerStatus', ''))) = 'customer'
           OR lower(btrim(coalesce(r.fields->>'status', ''))) IN ('won / customer', 'won', 'customer', 'converted')
         )
    ),
    'dealsThisMonth', (
      SELECT count(*) FROM public.crm_records r
       WHERE r.workspace_id::text = p_workspace_id AND r.deleted_at IS NULL
         AND r.module = 'activities'
         AND lower(btrim(coalesce(r.fields->>'kind', ''))) = 'transaction'
         AND lower(btrim(coalesce(r.fields->>'status', ''))) IN ('successful', 'won', 'completed')
         AND public.crm_try_iso_date(r.fields->>'transactionDate') >= date_trunc('month', current_date)::date
         AND public.crm_try_iso_date(r.fields->>'transactionDate') < (date_trunc('month', current_date) + interval '1 month')::date
    ),
    'birthdaysToday', (
      SELECT count(*) FROM public.crm_records r
       WHERE r.workspace_id::text = p_workspace_id AND r.deleted_at IS NULL
         AND r.module IN ('leads', 'contacts')
         AND (
           lower(btrim(coalesce(r.fields->>'customerStatus', ''))) = 'customer'
           OR lower(btrim(coalesce(r.fields->>'status', ''))) IN ('won / customer', 'won', 'customer', 'converted')
         )
         AND public.crm_try_iso_date(r.fields->>'dateOfBirth') IS NOT NULL
         AND to_char(public.crm_try_iso_date(r.fields->>'dateOfBirth'), 'MM-DD') = to_char(current_date, 'MM-DD')
    ),
    'birthdaysThisMonth', (
      SELECT count(*) FROM public.crm_records r
       WHERE r.workspace_id::text = p_workspace_id AND r.deleted_at IS NULL
         AND r.module IN ('leads', 'contacts')
         AND (
           lower(btrim(coalesce(r.fields->>'customerStatus', ''))) = 'customer'
           OR lower(btrim(coalesce(r.fields->>'status', ''))) IN ('won / customer', 'won', 'customer', 'converted')
         )
         AND r.fields->>'dateOfBirth' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
         AND public.crm_try_iso_date(r.fields->>'dateOfBirth') IS NOT NULL
         AND substring(r.fields->>'dateOfBirth' from 6 for 2) = to_char(current_date, 'MM')
    )
  ) INTO result;

  RETURN result;
END;
$$;

REVOKE ALL ON FUNCTION public.create_crm_workspace_notification(text,text,text,text,text,text,uuid,text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.notify_crm_record_change() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.crm_try_iso_date(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.refresh_crm_daily_notifications(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_crm_ticker_summary(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.refresh_crm_daily_notifications(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_crm_ticker_summary(text) TO authenticated;

COMMIT;
