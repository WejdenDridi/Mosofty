-- Run in Supabase SQL Editor to fix task creation, project visibility, and add calendar notes.

----------------------------------------------------
-- TASKS POLICIES (SAFE VERSION)
----------------------------------------------------

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'tasks'
  ) THEN

    EXECUTE 'DROP POLICY IF EXISTS tasks_insert_self ON public.tasks';

    EXECUTE '
      CREATE POLICY tasks_insert_self
      ON public.tasks
      FOR INSERT
      TO authenticated
      WITH CHECK (
        assigned_to = auth.uid()
        AND created_by = auth.uid()
      )
    ';

  END IF;
END $$;

----------------------------------------------------
-- PROJECTS POLICY
----------------------------------------------------

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'projects'
  ) THEN

    EXECUTE 'DROP POLICY IF EXISTS projects_select_all_authenticated ON public.projects';

    EXECUTE '
      CREATE POLICY projects_select_all_authenticated
      ON public.projects
      FOR SELECT
      TO authenticated
      USING (true)
    ';

  END IF;
END $$;

----------------------------------------------------
-- CALENDAR NOTES TABLE
----------------------------------------------------

-- Drop and recreate to ensure schema is correct
DROP TABLE IF EXISTS public.calendar_notes CASCADE;

CREATE TABLE public.calendar_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  note_date date NOT NULL,
  title text NOT NULL,
  content text DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX calendar_notes_user_date_idx
ON public.calendar_notes (user_id, note_date);

ALTER TABLE public.calendar_notes ENABLE ROW LEVEL SECURITY;

----------------------------------------------------
-- CALENDAR NOTES POLICIES
----------------------------------------------------

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'calendar_notes'
  ) THEN

    EXECUTE 'DROP POLICY IF EXISTS calendar_notes_select_own ON public.calendar_notes';
    EXECUTE 'DROP POLICY IF EXISTS calendar_notes_insert_own ON public.calendar_notes';
    EXECUTE 'DROP POLICY IF EXISTS calendar_notes_update_own ON public.calendar_notes';
    EXECUTE 'DROP POLICY IF EXISTS calendar_notes_delete_own ON public.calendar_notes';

    EXECUTE 'CREATE POLICY calendar_notes_select_own ON public.calendar_notes FOR SELECT TO authenticated USING (user_id = auth.uid())';
    EXECUTE 'CREATE POLICY calendar_notes_insert_own ON public.calendar_notes FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid())';
    EXECUTE 'CREATE POLICY calendar_notes_update_own ON public.calendar_notes FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid())';
    EXECUTE 'CREATE POLICY calendar_notes_delete_own ON public.calendar_notes FOR DELETE TO authenticated USING (user_id = auth.uid())';

  END IF;
END $$;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.calendar_notes TO authenticated;
GRANT ALL ON public.calendar_notes TO service_role;