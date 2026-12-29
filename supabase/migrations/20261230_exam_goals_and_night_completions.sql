-- ClutchArena: Server-verified Exam Goals & 3-Night Completion Log (2026-12-29)

CREATE TABLE IF NOT EXISTS public.user_exam_goals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  course_id uuid REFERENCES public.user_courses(id) ON DELETE SET NULL,
  course_name text NOT NULL DEFAULT '',
  exam_date date NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.user_exam_goals ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can select own exam goals" ON public.user_exam_goals;
CREATE POLICY "Users can select own exam goals"
  ON public.user_exam_goals
  FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own exam goals" ON public.user_exam_goals;
CREATE POLICY "Users can insert own exam goals"
  ON public.user_exam_goals
  FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own exam goals" ON public.user_exam_goals;
CREATE POLICY "Users can update own exam goals"
  ON public.user_exam_goals
  FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own exam goals" ON public.user_exam_goals;
CREATE POLICY "Users can delete own exam goals"
  ON public.user_exam_goals
  FOR DELETE
  USING (auth.uid() = user_id);

CREATE INDEX IF NOT EXISTS idx_user_exam_goals_user_id
  ON public.user_exam_goals(user_id);

CREATE TABLE IF NOT EXISTS public.night_completions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  goal_id uuid NOT NULL REFERENCES public.user_exam_goals(id) ON DELETE CASCADE,
  night_index smallint NOT NULL CHECK (night_index IN (1, 2, 3)),
  sheet_viewed_at timestamptz,
  quick_check_score smallint CHECK (quick_check_score >= 0 AND quick_check_score <= 100),
  quick_check_passed_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, goal_id, night_index)
);

ALTER TABLE public.night_completions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can select own night completions" ON public.night_completions;
CREATE POLICY "Users can select own night completions"
  ON public.night_completions
  FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own night completions" ON public.night_completions;
CREATE POLICY "Users can insert own night completions"
  ON public.night_completions
  FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own night completions" ON public.night_completions;
CREATE POLICY "Users can update own night completions"
  ON public.night_completions
  FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE INDEX IF NOT EXISTS idx_night_completions_user_goal
  ON public.night_completions(user_id, goal_id);
