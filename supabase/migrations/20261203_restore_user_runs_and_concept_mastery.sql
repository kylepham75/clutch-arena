-- Restore missing public.user_runs & public.user_concept_mastery tables,
-- add updated_at column + trigger on public.user_subscriptions,
-- harden cleanup_deleted_auth_user_data(), and reload PostgREST schema cache.

-- ============================================================================
-- 1. Restore public.user_runs table, index, and RLS policies
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.user_runs (
  id text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  date timestamptz NOT NULL DEFAULT now(),
  score int NOT NULL DEFAULT 0,
  correct int NOT NULL DEFAULT 0,
  total int NOT NULL DEFAULT 0,
  best_streak int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_user_runs_user_id_date
  ON public.user_runs (user_id, date DESC);

ALTER TABLE public.user_runs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view their own runs" ON public.user_runs;
CREATE POLICY "Users can view their own runs"
  ON public.user_runs FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert their own runs" ON public.user_runs;
CREATE POLICY "Users can insert their own runs"
  ON public.user_runs FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update their own runs" ON public.user_runs;
CREATE POLICY "Users can update their own runs"
  ON public.user_runs FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete their own runs" ON public.user_runs;
CREATE POLICY "Users can delete their own runs"
  ON public.user_runs FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

-- ============================================================================
-- 2. Restore public.user_concept_mastery table and RLS policies
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.user_concept_mastery (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  topic text NOT NULL,
  total_attempts int NOT NULL DEFAULT 0,
  correct_attempts int NOT NULL DEFAULT 0,
  consecutive_correct int NOT NULL DEFAULT 0,
  last_attempted_at timestamptz NOT NULL DEFAULT now(),
  history jsonb NOT NULL DEFAULT '[]'::jsonb,
  PRIMARY KEY (user_id, topic)
);

ALTER TABLE public.user_concept_mastery ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view their own mastery stats" ON public.user_concept_mastery;
CREATE POLICY "Users can view their own mastery stats"
  ON public.user_concept_mastery FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert their own mastery stats" ON public.user_concept_mastery;
CREATE POLICY "Users can insert their own mastery stats"
  ON public.user_concept_mastery FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update their own mastery stats" ON public.user_concept_mastery;
CREATE POLICY "Users can update their own mastery stats"
  ON public.user_concept_mastery FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete their own mastery stats" ON public.user_concept_mastery;
CREATE POLICY "Users can delete their own mastery stats"
  ON public.user_concept_mastery FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

-- ============================================================================
-- 3. Add updated_at column & BEFORE UPDATE trigger on public.user_subscriptions
-- ============================================================================
ALTER TABLE public.user_subscriptions
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

CREATE OR REPLACE FUNCTION public.touch_user_subscriptions_updated_at()
RETURNS trigger AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public, pg_temp;

DROP TRIGGER IF EXISTS tr_user_subscriptions_updated_at ON public.user_subscriptions;
CREATE TRIGGER tr_user_subscriptions_updated_at
  BEFORE UPDATE ON public.user_subscriptions
  FOR EACH ROW
  EXECUTE FUNCTION public.touch_user_subscriptions_updated_at();

-- ============================================================================
-- 4. Guard cleanup_deleted_auth_user_data() against missing relations
-- ============================================================================
CREATE OR REPLACE FUNCTION public.cleanup_deleted_auth_user_data()
RETURNS trigger AS $$
BEGIN
  IF to_regclass('public.user_quota_ledgers') IS NOT NULL THEN
    DELETE FROM public.user_quota_ledgers
    WHERE user_id IN ('user:' || OLD.id::text, OLD.id::text);
  END IF;

  IF to_regclass('public.pilot_telemetry') IS NOT NULL THEN
    DELETE FROM public.pilot_telemetry
    WHERE user_id = OLD.id;
  END IF;

  IF to_regclass('public.user_concept_mastery') IS NOT NULL THEN
    DELETE FROM public.user_concept_mastery
    WHERE user_id = OLD.id;
  END IF;

  IF to_regclass('public.user_runs') IS NOT NULL THEN
    DELETE FROM public.user_runs
    WHERE user_id = OLD.id;
  END IF;

  RETURN OLD;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

-- ============================================================================
-- 5. Refresh PostgREST schema cache
-- ============================================================================
NOTIFY pgrst, 'reload schema';
