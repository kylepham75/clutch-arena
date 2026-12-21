-- ClutchArena: Forward-Only RLS & Subscription Trigger Remediation (2026-12-21)
-- Fixes:
-- 1. is_service_role() JWT-first guard (closes SECURITY DEFINER current_user='postgres' bypass)
-- 2. handle_profile_tier_update() preserves Polar/LemonSqueezy/USD Card/Squad Invite active rows
-- 3. sync_profile_on_subscription_revocation() checks for remaining active subscriptions & guards optional tables
-- 4. cascade_squad_invites_on_subscription_revocation() guards user_quota_ledgers & matches both user:<uuid> and <uuid>
-- 5. public.users UPDATE RLS policy fixes column shadowing (u.id = auth.uid())
-- 6. public.user_quota_ledgers SELECT RLS policy matches both <uuid> and user:<uuid>; scopes on_auth_user_created trigger

-- ============================================================================
-- 1. Harden public.is_service_role() against SECURITY DEFINER privilege escalation
-- ============================================================================
CREATE OR REPLACE FUNCTION public.is_service_role()
RETURNS boolean AS $$
DECLARE
  v_jwt_role text;
BEGIN
  v_jwt_role := COALESCE(
    NULLIF(current_setting('request.jwt.claim.role', true), ''),
    NULLIF(auth.jwt() ->> 'role', ''),
    ''
  );

  -- Any PostgREST / HTTP request carries a JWT role; enforce it strictly even inside SECURITY DEFINER callers.
  IF v_jwt_role <> '' THEN
    RETURN v_jwt_role = 'service_role';
  END IF;

  -- Direct SQL Editor / migration session (no JWT claim present).
  RETURN session_user IN ('postgres', 'service_role', 'supabase_admin');
END;
$$ LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = public, pg_temp;

-- ============================================================================
-- 2. Preserve all non-manual active subscriptions in handle_profile_tier_update()
-- ============================================================================
CREATE OR REPLACE FUNCTION public.handle_profile_tier_update()
RETURNS trigger AS $$
DECLARE
  v_cycle text;
  v_has_active_managed_sub boolean := false;
BEGIN
  -- Security enforcement: reject client direct writes unless service_role
  IF NOT public.is_service_role() THEN
    IF TG_OP = 'INSERT' THEN
      IF NOT (NEW.tier IN ('contender', 'free') AND NEW.tier_expires_at IS NULL) THEN
        RAISE EXCEPTION 'Unauthorized: Non-service role callers may only set tier to contender or free with null expiration.';
      END IF;
    ELSE
      IF (OLD.tier IS DISTINCT FROM NEW.tier) OR (OLD.tier_expires_at IS DISTINCT FROM NEW.tier_expires_at) THEN
        IF NOT (NEW.tier IN ('contender', 'free') AND NEW.tier_expires_at IS NULL) THEN
          RAISE EXCEPTION 'Unauthorized: Non-service role callers may only set tier to contender or free with null expiration.';
        END IF;
      END IF;
    END IF;
  END IF;

  -- Fire only on tier change, or on INSERT of a paid tier, or when service_role clears expiration on an existing paid tier
  IF (TG_OP = 'INSERT' AND NEW.tier IN ('cram_pass', 'pro_monthly', 'pro', 'tutor'))
     OR (TG_OP = 'UPDATE' AND (
          (OLD.tier IS DISTINCT FROM NEW.tier)
          OR (NEW.tier IN ('cram_pass', 'pro_monthly', 'pro', 'tutor') AND NEW.tier_expires_at IS NULL AND OLD.tier_expires_at IS NOT NULL)
        )) THEN
    IF NEW.tier IN ('cram_pass', 'pro_monthly', 'pro', 'tutor') THEN
      IF NEW.tier = 'cram_pass' THEN
        v_cycle := 'Pass 7 Ngày';
        IF NEW.tier_expires_at IS NULL OR NEW.tier_expires_at <= now() THEN
          NEW.tier_expires_at := now() + interval '7 days';
        END IF;
      ELSIF NEW.tier = 'pro_monthly' THEN
        v_cycle := 'monthly';
        IF NEW.tier_expires_at IS NULL OR NEW.tier_expires_at <= now() THEN
          NEW.tier_expires_at := now() + interval '30 days';
        END IF;
      ELSIF NEW.tier = 'pro' THEN
        v_cycle := 'semester';
        IF NEW.tier_expires_at IS NULL OR NEW.tier_expires_at <= now() THEN
          NEW.tier_expires_at := now() + interval '4 months';
        END IF;
      ELSIF NEW.tier = 'tutor' THEN
        v_cycle := 'semester';
        IF NEW.tier_expires_at IS NULL OR NEW.tier_expires_at <= now() THEN
          NEW.tier_expires_at := now() + interval '4 months';
        END IF;
      END IF;

      NEW.updated_at := now();

      -- Preserve active payment/invite subscriptions (payos_vietqr, polar, lemonsqueezy, usd_card, squad_invite)
      SELECT EXISTS (
        SELECT 1 FROM public.user_subscriptions
        WHERE user_id = NEW.id
          AND status = 'active'
          AND payment_method <> 'manual_admin'
          AND tier = NEW.tier
          AND (
            expires_at = NEW.tier_expires_at
            OR expires_at > now()
          )
      ) INTO v_has_active_managed_sub;

      IF NOT v_has_active_managed_sub THEN
        UPDATE public.user_subscriptions
        SET status = 'expired'
        WHERE user_id = NEW.id AND status = 'active';

        INSERT INTO public.user_subscriptions (
          user_id,
          tier,
          cycle,
          amount,
          currency,
          payment_method,
          status,
          starts_at,
          expires_at,
          created_at
        ) VALUES (
          NEW.id,
          NEW.tier,
          v_cycle,
          0,
          'VND',
          'manual_admin',
          'active',
          now(),
          NEW.tier_expires_at,
          now()
        );
      END IF;

    ELSIF NEW.tier IN ('contender', 'free') THEN
      NEW.tier_expires_at := NULL;
      NEW.updated_at := now();

      UPDATE public.user_subscriptions
      SET status = 'expired'
      WHERE user_id = NEW.id AND status = 'active';
    END IF;

    IF to_regclass('public.user_profiles') IS NOT NULL THEN
      UPDATE public.user_profiles
      SET tier = NEW.tier,
          tier_expires_at = NEW.tier_expires_at,
          updated_at = NEW.updated_at
      WHERE id = NEW.id;
    END IF;

    IF to_regclass('public.users') IS NOT NULL THEN
      UPDATE public.users
      SET tier = NEW.tier,
          updated_at = NEW.updated_at
      WHERE id = NEW.id;
    END IF;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

DROP TRIGGER IF EXISTS tr_profile_tier_update ON public.profiles;
CREATE TRIGGER tr_profile_tier_update
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_profile_tier_update();

-- ============================================================================
-- 3. Harden public.sync_profile_on_subscription_revocation()
-- ============================================================================
CREATE OR REPLACE FUNCTION public.sync_profile_on_subscription_revocation()
RETURNS trigger AS $$
BEGIN
  IF NEW.status IN ('revoked', 'refunded', 'cancelled')
     AND (OLD.status IS NULL OR OLD.status IS DISTINCT FROM NEW.status) THEN
    IF NOT EXISTS (
      SELECT 1
      FROM public.user_subscriptions
      WHERE user_id = NEW.user_id
        AND status = 'active'
        AND (expires_at IS NULL OR expires_at > now())
    ) THEN
      UPDATE public.profiles
      SET tier = 'contender',
          tier_expires_at = NULL,
          updated_at = now()
      WHERE id = NEW.user_id;

      IF to_regclass('public.user_profiles') IS NOT NULL THEN
        UPDATE public.user_profiles
        SET tier = 'contender',
            tier_expires_at = NULL,
            updated_at = now()
        WHERE id = NEW.user_id;
      END IF;

      IF to_regclass('public.user_quota_ledgers') IS NOT NULL THEN
        UPDATE public.user_quota_ledgers
        SET tier = 'contender',
            cogs_ceiling_usd = 0.08,
            updated_at = now()
        WHERE user_id IN ('user:' || NEW.user_id::text, NEW.user_id::text);
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

DROP TRIGGER IF EXISTS on_subscription_revoked_sync_profile ON public.user_subscriptions;
CREATE TRIGGER on_subscription_revoked_sync_profile
  AFTER UPDATE OF status ON public.user_subscriptions
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_profile_on_subscription_revocation();

-- ============================================================================
-- 4. Guard user_quota_ledgers & dual user_id format in squad invite revocation
-- ============================================================================
CREATE OR REPLACE FUNCTION public.cascade_squad_invites_on_subscription_revocation()
RETURNS trigger AS $$
DECLARE
  v_affected_user_ids uuid[];
  v_uid uuid;
BEGIN
  IF NEW.status IN ('revoked', 'refunded', 'cancelled')
     AND OLD.status IS DISTINCT FROM NEW.status THEN
    SELECT COALESCE(ARRAY_AGG(DISTINCT redeemed_by_user_id), ARRAY[]::uuid[])
    INTO v_affected_user_ids
    FROM public.squad_invites
    WHERE subscription_id = NEW.id
      AND status = 'redeemed'
      AND redeemed_by_user_id IS NOT NULL;

    UPDATE public.squad_invites
    SET status = 'revoked'
    WHERE subscription_id = NEW.id;

    UPDATE public.user_subscriptions
    SET status = NEW.status,
        expires_at = now()
    WHERE id IN (
      SELECT 'squad_redeem_' || si.id
      FROM public.squad_invites si
      WHERE si.subscription_id = NEW.id
    )
    AND status = 'active';

    FOREACH v_uid IN ARRAY v_affected_user_ids LOOP
      IF NOT EXISTS (
        SELECT 1
        FROM public.user_subscriptions
        WHERE user_id = v_uid
          AND status = 'active'
          AND (expires_at IS NULL OR expires_at > now())
      ) THEN
        UPDATE public.profiles
        SET tier = 'contender',
            tier_expires_at = NULL,
            updated_at = now()
        WHERE id = v_uid;

        IF to_regclass('public.user_profiles') IS NOT NULL THEN
          UPDATE public.user_profiles
          SET tier = 'contender',
              tier_expires_at = NULL,
              updated_at = now()
          WHERE id = v_uid;
        END IF;

        IF to_regclass('public.user_quota_ledgers') IS NOT NULL THEN
          UPDATE public.user_quota_ledgers
          SET tier = 'contender',
              cogs_ceiling_usd = 0.08,
              updated_at = now()
          WHERE user_id IN ('user:' || v_uid::text, v_uid::text);
        END IF;
      END IF;
    END LOOP;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

DROP TRIGGER IF EXISTS on_subscription_revoked_cascade_squad_invites ON public.user_subscriptions;
CREATE TRIGGER on_subscription_revoked_cascade_squad_invites
  AFTER UPDATE OF status ON public.user_subscriptions
  FOR EACH ROW
  EXECUTE FUNCTION public.cascade_squad_invites_on_subscription_revocation();

-- ============================================================================
-- 5. Fix column shadowing in public.users UPDATE RLS policy
-- ============================================================================
DO $$ BEGIN
  IF to_regclass('public.users') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Users can update their own record" ON public.users;

    CREATE POLICY "Users can update their own record"
      ON public.users FOR UPDATE
      TO authenticated
      USING (auth.uid() = id)
      WITH CHECK (
        auth.uid() = id
        AND (
          public.is_service_role()
          OR COALESCE(tier, 'free') IN ('contender', 'free')
          OR tier = (SELECT u.tier FROM public.users u WHERE u.id = auth.uid())
        )
      );
  END IF;
END $$;

-- ============================================================================
-- 6. Match both <uuid> and user:<uuid> in user_quota_ledgers SELECT policy
--    and scope on_auth_user_created trigger to email/metadata updates
-- ============================================================================
DO $$ BEGIN
  IF to_regclass('public.user_quota_ledgers') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Users can view their own quota ledger" ON public.user_quota_ledgers;

    CREATE POLICY "Users can view their own quota ledger"
      ON public.user_quota_ledgers FOR SELECT
      USING (
        user_id IN (auth.uid()::text, 'user:' || auth.uid()::text)
        OR public.is_service_role()
      );
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'handle_new_user'
  ) THEN
    DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
    CREATE TRIGGER on_auth_user_created
      AFTER INSERT OR UPDATE OF email, raw_user_meta_data ON auth.users
      FOR EACH ROW
      EXECUTE FUNCTION public.handle_new_user();
  END IF;
END $$;

-- ============================================================================
-- 7. Refresh PostgREST schema cache
-- ============================================================================
NOTIFY pgrst, 'reload schema';
