-- ClutchArena: Course Exam & 3-Night Study Chunks (2026-12-29)

CREATE TABLE IF NOT EXISTS public.user_courses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL,
  exam_date date,
  nights jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.user_courses ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can select own courses" ON public.user_courses;
CREATE POLICY "Users can select own courses"
  ON public.user_courses
  FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own courses" ON public.user_courses;
CREATE POLICY "Users can insert own courses"
  ON public.user_courses
  FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own courses" ON public.user_courses;
CREATE POLICY "Users can update own courses"
  ON public.user_courses
  FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own courses" ON public.user_courses;
CREATE POLICY "Users can delete own courses"
  ON public.user_courses
  FOR DELETE
  USING (auth.uid() = user_id);

ALTER TABLE public.user_study_packs
  ADD COLUMN IF NOT EXISTS course_id uuid REFERENCES public.user_courses(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS week_number integer,
  ADD COLUMN IF NOT EXISTS night_index smallint CHECK (night_index IN (1, 2, 3));

CREATE INDEX IF NOT EXISTS idx_user_study_packs_course_id
  ON public.user_study_packs(course_id);
