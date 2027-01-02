-- ClutchArena: Course Kits & Referral Unlocks (2027-01-02)

-- ============================================================================
-- 1. public.course_kits
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.course_kits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text UNIQUE NOT NULL,
  owner_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  title text NOT NULL,
  school_slug text,
  course_code text,
  language text NOT NULL DEFAULT 'en' CHECK (language IN ('en', 'vi')),
  exam_style_preset text CHECK (exam_style_preset IN ('calculation_heavy', 'conceptual_traps', 'balanced_mixed')),
  visibility text NOT NULL DEFAULT 'unlisted' CHECK (visibility IN ('unlisted', 'vault_pending', 'vault_public')),
  handout_nights jsonb NOT NULL DEFAULT '[]'::jsonb,
  study_pack jsonb NOT NULL,
  has_past_exam_calibration boolean NOT NULL DEFAULT false,
  verified_formula_count integer NOT NULL DEFAULT 0 CHECK (verified_formula_count >= 0),
  attempt_count integer NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
  score_histogram integer[] NOT NULL DEFAULT array[0,0,0,0,0,0,0,0,0,0] CHECK (array_length(score_histogram, 1) = 10),
  is_featured_sample boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ============================================================================
-- 2. public.kit_referral_events
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.kit_referral_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kit_id uuid NOT NULL REFERENCES public.course_kits(id) ON DELETE CASCADE,
  sharer_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  visitor_hash text NOT NULL,
  completed_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (kit_id, visitor_hash)
);

-- ============================================================================
-- 3. public.kit_referral_unlocks
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.kit_referral_unlocks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kit_id uuid NOT NULL REFERENCES public.course_kits(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  unlock_type text NOT NULL DEFAULT 'qr_pdf_export' CHECK (unlock_type IN ('qr_pdf_export')),
  unlocked_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (kit_id, user_id, unlock_type)
);

-- ============================================================================
-- 4. Indexes
-- ============================================================================
CREATE INDEX IF NOT EXISTS idx_course_kits_slug
  ON public.course_kits(slug);

CREATE INDEX IF NOT EXISTS idx_course_kits_visibility_featured
  ON public.course_kits(visibility, is_featured_sample);

CREATE INDEX IF NOT EXISTS idx_course_kits_owner_user_id
  ON public.course_kits(owner_user_id);

CREATE INDEX IF NOT EXISTS idx_kit_referral_events_kit_sharer
  ON public.kit_referral_events(kit_id, sharer_user_id);

CREATE INDEX IF NOT EXISTS idx_kit_referral_unlocks_user_kit
  ON public.kit_referral_unlocks(user_id, kit_id);

-- ============================================================================
-- 5. Row Level Security
-- ============================================================================
ALTER TABLE public.course_kits ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Owners can select own course kits" ON public.course_kits;
CREATE POLICY "Owners can select own course kits"
  ON public.course_kits
  FOR SELECT
  USING (auth.uid() = owner_user_id);

DROP POLICY IF EXISTS "Owners can insert own course kits" ON public.course_kits;
CREATE POLICY "Owners can insert own course kits"
  ON public.course_kits
  FOR INSERT
  WITH CHECK (auth.uid() = owner_user_id);

DROP POLICY IF EXISTS "Owners can update own course kits" ON public.course_kits;
CREATE POLICY "Owners can update own course kits"
  ON public.course_kits
  FOR UPDATE
  USING (auth.uid() = owner_user_id)
  WITH CHECK (auth.uid() = owner_user_id);

DROP POLICY IF EXISTS "Owners can delete own course kits" ON public.course_kits;
CREATE POLICY "Owners can delete own course kits"
  ON public.course_kits
  FOR DELETE
  USING (auth.uid() = owner_user_id);

DROP POLICY IF EXISTS "Public can select vault_public or featured course kits" ON public.course_kits;
CREATE POLICY "Public can select vault_public or featured course kits"
  ON public.course_kits
  FOR SELECT
  USING (visibility = 'vault_public' OR is_featured_sample = true);

DROP POLICY IF EXISTS "Service role can manage course kits" ON public.course_kits;
CREATE POLICY "Service role can manage course kits"
  ON public.course_kits
  FOR ALL
  USING (public.is_service_role())
  WITH CHECK (public.is_service_role());

ALTER TABLE public.kit_referral_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Sharers can select own kit referral events" ON public.kit_referral_events;
CREATE POLICY "Sharers can select own kit referral events"
  ON public.kit_referral_events
  FOR SELECT
  USING (auth.uid() = sharer_user_id);

DROP POLICY IF EXISTS "Service role can manage kit referral events" ON public.kit_referral_events;
CREATE POLICY "Service role can manage kit referral events"
  ON public.kit_referral_events
  FOR ALL
  USING (public.is_service_role())
  WITH CHECK (public.is_service_role());

ALTER TABLE public.kit_referral_unlocks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can select own kit referral unlocks" ON public.kit_referral_unlocks;
CREATE POLICY "Users can select own kit referral unlocks"
  ON public.kit_referral_unlocks
  FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Service role can manage kit referral unlocks" ON public.kit_referral_unlocks;
CREATE POLICY "Service role can manage kit referral unlocks"
  ON public.kit_referral_unlocks
  FOR ALL
  USING (public.is_service_role())
  WITH CHECK (public.is_service_role());

-- ============================================================================
-- 6. Atomic RPC: record_kit_attempt_and_referral
-- ============================================================================
CREATE OR REPLACE FUNCTION public.record_kit_attempt_and_referral(
  p_kit_id uuid,
  p_score_pct integer,
  p_visitor_hash text,
  p_sharer_user_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_score integer;
  v_bucket integer;
  v_attempt_count integer;
  v_score_histogram integer[];
  v_unique_referrals integer := 0;
  v_unlocked boolean := false;
BEGIN
  IF NOT public.is_service_role() THEN
    RAISE EXCEPTION 'service role required';
  END IF;

  v_score := LEAST(100, GREATEST(0, COALESCE(p_score_pct, 0)));
  v_bucket := LEAST(10, GREATEST(1, FLOOR(v_score / 10.0)::int + 1));

  UPDATE public.course_kits
  SET
    attempt_count = attempt_count + 1,
    score_histogram[v_bucket] = COALESCE(score_histogram[v_bucket], 0) + 1,
    updated_at = now()
  WHERE id = p_kit_id
  RETURNING attempt_count, score_histogram
  INTO v_attempt_count, v_score_histogram;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'course kit not found: %', p_kit_id;
  END IF;

  IF p_sharer_user_id IS NOT NULL
     AND p_visitor_hash IS NOT NULL
     AND length(trim(p_visitor_hash)) > 0 THEN
    INSERT INTO public.kit_referral_events (kit_id, sharer_user_id, visitor_hash)
    VALUES (p_kit_id, p_sharer_user_id, trim(p_visitor_hash))
    ON CONFLICT (kit_id, visitor_hash) DO NOTHING;

    SELECT COUNT(DISTINCT visitor_hash)::int
    INTO v_unique_referrals
    FROM public.kit_referral_events
    WHERE kit_id = p_kit_id
      AND sharer_user_id = p_sharer_user_id;

    IF v_unique_referrals >= 2 THEN
      INSERT INTO public.kit_referral_unlocks (kit_id, user_id, unlock_type)
      VALUES (p_kit_id, p_sharer_user_id, 'qr_pdf_export')
      ON CONFLICT (kit_id, user_id, unlock_type) DO NOTHING;

      v_unlocked := true;
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'attempt_count', v_attempt_count,
    'score_histogram', to_jsonb(v_score_histogram),
    'unique_referrals', v_unique_referrals,
    'unlocked', v_unlocked
  );
END;
$$;

REVOKE ALL ON FUNCTION public.record_kit_attempt_and_referral(uuid, integer, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_kit_attempt_and_referral(uuid, integer, text, uuid) TO service_role;
