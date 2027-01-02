# Clutch Arena — Past-Exam Calibration, `/kit` Viral Loop & `/vault` SEO Roadmap

> **Status:** Specification Locked (Post-`/grill-me`, `2026-12-31`) — **Paused for Review Before Coding**  
> **Scope:** Stages 1–3 converting Clutch Arena from a slide-only cram tool into a **Past-Exam Cross-Calibrated Exam Predictor**, **Zero-Upload Viral Course Kit Network (`/kit/[slug]`)**, and **Searchable Public Course Vault (`/vault/[school]/[course]`)**.  
> **Prerequisite:** Commit/land the active working-tree platform-limits optimization ([`docs/PLATFORM_LIMITS_OPTIMIZATION_SPEC.md`](./PLATFORM_LIMITS_OPTIMIZATION_SPEC.md)) before starting Stage 1 so `survival-night-upload.tsx`, `multi-handler.ts`, and `app/api/notes/generate/route.ts` stay conflict-free.

---

## 1. Executive Overview & Strategic Flywheel

External 2025–2026 university EdTech research surfaces three clear realities about why students pay and share:

1. **Slides ≠ the exam:** Free ChatGPT and NotebookLM already summarize lecture slides well. Students pay for **exam-specific certainty** — combining **past exams / problem sets + lecture slides** to pinpoint what actually gets tested, flag common traps, and drill **fresh-number parametric clones** of real exam questions.
2. **Zero-upload cold starts beat "bring 12 PDFs":** Asking a mobile or stressed student to locate a full semester of slides kills activation. Platforms that convert at scale let visitors pick a school/course or open a classmate's link and start practicing in seconds.
3. **Community, printable artifacts, and search beat paid ads:** Fast-growing student apps expand through **raw student UGC short-form clips**, **shareable class links with social proof**, and **searchable `[School] + [Course]` public pages** — never storing raw copyrighted source PDFs.

### End-to-End PLG & Revenue Flywheel

```mermaid
flowchart LR
    A["TikTok/Reels UGC<br/>Google SEO (/vault)<br/>Class Chat (/kit/[slug])"] --> B["1-Tap Zero-Upload Study<br/>(Nights 1–3 Static Reading = $0 AI Cost)"]
    B --> C["2 Unique Classmates Try Kit<br/>-> Unlock 1 QR-Watermarked PDF<br/>(Campus Flyer Loop)"]
    B --> D["Active AI Triggers<br/>• Upload Own Slides + Past Exams<br/>• Fresh-Number Mock Remixes<br/>• Inline Coach Math Steps<br/>• Clean Unwatermarked PDF"]
    C --> A
    D --> E["One-Time Pass Purchase<br/>(7-Day / 3-Seat Squad / Semester)<br/>Keep Generated Kits Forever"]
    E --> F["Opt-In 'Publish to School Vault'<br/>(+Capped Bonus AI Quota)"]
    F --> A
```

---

## 2. Locked Design Decisions (`11 / 11` Resolved)

| # | Decision Area | Locked Choice | Why It Drives Value, Growth, or Revenue |
| :---: | :--- | :--- | :--- |
| **D1** | **Core Value Upgrade** | **Past-Exam + Slide Cross-Calibration** (*"Exam Predictor & Parametric Mock Final"*) first, feeding directly into Pre-Built University Course Vaults. | Separates Clutch Arena from generic slide summarizers and solves what students actually pay for (`slides + past exams -> exam traps & clones`). |
| **D2** | **Dual-Slot Upload & No-Past-Paper Fallback** | Separate **"Lecture Slides"** slot + optional **"Past Exams / Problem Sets"** slot. Badges Survival Sheet formulas (`[Past-Exam Hit · Nx]` / `[High-Yield Trap]`) and generates fresh-number clones. Fallback **Course Exam-Style Presets** (`Calculation-Heavy`, `Conceptual & Trick Traps`, `Balanced Midterm/Final`) when no past paper exists. | Preserves effortless onboarding when past exams aren't available while giving massive accuracy/relevance upside when they are. |
| **D3** | **Quiz & Math Explanation Format** | Keep fast **4-option MCQs** (`questionSchema` strict 4-tuple) and concise **2-sentence explanations**; route intermediate math steps on-demand through the inline **Socratic AI Coach** (`"Explain Math Steps"`, metered AI quota). | Preserves solo run pacing, schema stability, and creates a high-intent active-AI monetization trigger when a student truly gets stuck. |
| **D4** | **Short `/kit/[slug]` Shareable Course Kits** | Server-persisted short `/kit/[slug]` links (**unlisted by default** + opt-in **"Publish to School Vault"** for a capped bonus AI quota reward) with OpenGraph social cards and instant zero-upload start. Stores **only** sanitized `PublishedHandout` + `StudyPack` JSON (zero raw copyrighted PDFs). | Replaces fragile `>8,000`-char `#pack=` links for full 3-Night Kits, renders clean Zalo/Discord link previews, and keeps legal risk minimal. |
| **D5** | **In-Product Viral Loop** | Anonymous course score percentile (`"Top 18% of 34 classmates on this kit"`) on `RunSummary` + sharing `/kit/[slug]` until **2 unique classmates** complete a drill unlocks **1 Free QR-Watermarked PDF Export** (`$0` OpenRouter cost; printed sheets embed a scannable QR back to `/kit/[slug]`). | Zero-COGS viral incentive that turns every printed cheat sheet in a library or exam hall into a physical acquisition flyer. |
| **D6** | **Top-of-Funnel Acquisition** | Pair **1-Tap Mobile Sample Kits** right on `/` with **(a) Student UGC TikTok/Reels** (*"POV: I fed last year's exam + lecture slides into this"*) and **(b) Searchable Public Course SEO Pages** (`/vault/[school]/[course]`). | Solves cold mobile discovery for students who don't have 12 PDFs on their phone while capturing both social virality and midnight Google intent. |
| **D7** | **SEO Supply & Governance** | Pre-build a **curated seed batch of 30–50 high-enrollment university quant courses** for Day-1 Google indexing and mobile demo depth, then expand via auto-verified student opt-in kits (minimum verified formula/question thresholds, PII stripping, zero raw file hosting). | Eliminates empty-directory syndrome on launch day while scaling safely through community contributions. |
| **D8** | **Self-Upload Paywall** | **Metered AI Credit Trial** — remove the structural Night 2–3 feature lock on self-uploads; let new users experience **every feature** (Nights 1–3 + Past-Exam Calibration + Mock Final) on a small upload until their free rolling AI quota (`Contender`) runs out. | Lets students hit the full "aha" moment on their own material instead of staring at a locked door. |
| **D9** | **Shared `/kit` & `/vault` Monetization** | **100% Free Static Reading & Base Drills (Nights 1–3)** on shared `/kit/[slug]` and public `/vault` pages (`$0` marginal AI cost). Monetize **Active AI & Clean Exports**: (1) new full-semester/past-exam generations beyond free quota, (2) `"Remix Exam Numbers"` fresh parametric Mock Finals, (3) `"Explain Math Steps"` Socratic AI Coach breakdowns, and (4) clean (unwatermarked) PDF exports. | Maximizes SEO/viral distribution at zero AI burn while monetizing high-value personalized compute and clean deliverables. |
| **D10** | **Pass Framing & Permanent Ownership** | Keep one-time **`7-Day Cram Pass`**, **`3-Seat Exam Squad Pack`**, and **`4-Month Semester Pass`** (zero auto-renew). **Guarantee every generated kit stays readable in the student's library forever** — the pass buys the high AI Credit Tank + clean PDF exports. | Eliminates "disappearing notes after 7 days" anxiety and makes Clutch Arena beat static copy-shop packets cleanly. |
| **D11** | **Build Sequence** | **Stage 1:** Dual-Slot Past-Exam Calibration + Metered Credit Trial → **Stage 2:** `/kit/[slug]` Sharing + QR-PDF Viral Unlock + 1-Tap Mobile Samples → **Stage 3:** Public `/vault` SEO Directory + 30–50 Seed Pipeline. | Locks core product differentiation first, adds the viral container next, then scales SEO discovery on top of proven kit rendering. |

---

## 3. Staged Engineering Roadmap

### Stage 1 — Dual-Slot Past-Exam Calibration, Exam-Style Presets & Metered Credit Trial

**Goal:** Make Clutch Arena measurably stronger than slide-only AI summarizers while letting free users experience all 3 nights inside their rolling AI quota (never losing read access to kits they already generated).

- [x] **1.1 Extend Ingestion, Notes & Question-Metadata Schemas**
  - **Authorized files:** `lib/schemas/ingestion.ts`, `lib/schemas/notes.ts`, `lib/schemas/question.ts`, `tests/unit/question-schema.test.ts`
  - Add optional `pastExamSources?: SourceBlock[]` and `examStylePreset?: "calculation_heavy" | "conceptual_traps" | "balanced_mixed"` to ingestion schemas (bounded by strict Zod `.strict()` rules and existing character/page limits; return HTTP `413` on oversized inputs, never truncate silently).
  - Add optional High-Yield calibration fields to notes schemas (`pastExamHitCount?: number`, `examYieldTier?: "high" | "medium" | "standard"`, `examTrapNote?: string`) without weakening `formulaLedgerEntrySchema` or `PublishedHandout` cleanliness.
  - Add optional calibration metadata **outside** `QuestionItem` inside `StudyPack.metadata[questionId]` (`isPastExamClone?: boolean`, `sourceExamPattern?: string`) — keeping `questionSchema` strict 4-tuple `options`, required `conceptVariant`, and `isPrototypePollutionKey` checks untouched.

- [x] **1.2 Slide-Primary Cross-Calibration & Parametric Clone Pipeline**
  - **Authorized files:** `lib/notes/formula-inventory.ts`, `lib/ai/prompts-notes.ts`, `lib/ai/generate-notes.ts`, `lib/ai/prompts.ts`, `lib/ai/generate-questions.ts`, `lib/math/finance-solver.ts`
  - Extract pattern signals (tested formula families, recurring question archetypes, trap distractors) from `pastExamSources` without allowing past-exam typos to override lecture-slide formulas.
  - **Hallucination Shield v3 rule:** Uploaded **lecture slides remain the single source of truth for lecturer formulas**; past exams strictly calibrate **topic weighting (`pastExamHitCount`), trap notes, and parametric question structure**.
  - When `pastExamSources` are absent, steer generation weight using `examStylePreset` (`calculation_heavy` favors numeric solver-backed items; `conceptual_traps` favors misconception distractors; `balanced_mixed` matches default midterm/final mix).
  - Route generated fresh-number numeric clones through `lib/math/finance-solver.ts` (when applicable) and the existing cross-family verifier under `RequestDeadlineBudget`, `HAIKU_TOKEN_CLIFF_THRESHOLD` (`90_000`), and `SONNET_MAX_INPUT_TOKENS` (`8_000`). Keep explanations capped at 2 concise sentences (`capExplanationToTwoSentences`).

- [x] **1.3 Remove Structural Night 2–3 Paywall & Enforce Metered AI Credit Trial**
  - **Authorized files:** `app/api/notes/generate/route.ts`, `lib/ingestion/multi-handler.ts`, `components/quiz/exam-cram-flow.tsx`, `components/workspace/survival-night-upload.tsx`, `tests/unit/night-paywall.test.ts`
  - Remove the hard structural lock blocking `contender` accounts from generating Nights 2–3; govern self-upload generations strictly through the unified rolling `%` quota lifecycle (**Cache Check → Reserve → Settle / Rollback**, exposing only `toClientQuota()`).
  - Preserve `maxAutoOcrBudgetUsd: 0` on unpaid requests (preventing unbudgeted Vision OCR spend) and keep clean upgrade messaging when rolling `%` quota reaches exhaustion.
  - Ensure all previously generated kits remain **permanently readable** in the student's library regardless of whether a 7-day pass later expires (`D10`).

- [x] **1.4 Dual-Slot Upload UI, High-Yield Badges & Inline `"Explain Math Steps"` Coach CTA**
  - **Authorized files:** `components/workspace/survival-night-upload.tsx`, `components/notes/note-renderer.tsx`, `components/quiz/solo-engine.tsx`, `components/workspace/coach-panel.tsx`, `lib/i18n/translations.ts`, `tests/unit/i18n.test.ts`
  - Upgrade upload UI with a clear primary **"Lecture Slides"** dropzone + optional collapsible **"Past Exams / Problem Sets"** slot, plus 3 pill-button **Exam-Style Presets** when no past paper is added.
  - Render crisp `[Past-Exam Hit · Nx]` / `[High-Yield Trap]` badges in `NoteRenderer` and `<MathText />` cards (never rendering raw debug/ledger sections inside student handouts).
  - Add a prominent inline **"Explain Math Steps"** button on quantitative questions/feedback inside `SoloEngine` that opens `CoachPanel` pre-seeded with the active question + source blocks (metered under `actionKind: "coach"`).
  - Maintain strict 1:1 `en` / `vi` parity in `lib/i18n/translations.ts` (zero hardcoded UI strings; `language` decoupled from `BillingRegion`).

- [x] **1.5 Stage 1 Verification Gate**
  - Run `npm run typecheck`
  - Run `npx vitest run tests/unit/question-schema.test.ts tests/unit/i18n.test.ts tests/unit/night-paywall.test.ts tests/unit/quota-api.test.ts tests/unit/rate-limit.test.ts tests/unit/verification-gate.test.ts tests/unit/deterministic-verifiers.test.ts`
  - Run full `npm test` and confirm `0` regressions; add Playwright smoke coverage verifying Dual-Slot preset upload, Night 1–3 credit-metered access, and `"Explain Math Steps"` drawer trigger.

---

### Stage 2 — Short `/kit/[slug]` Sharing, QR-Watermarked PDF Viral Loop & 1-Tap Mobile Home Samples

**Goal:** Eliminate `>8,000`-char `#pack=` link breakage, deliver instant 2-second zero-upload playback from Zalo/Discord/TikTok, and turn printed cheat sheets into campus flyers at `$0` AI cost.

- [x] **2.1 Database Migration & Strict RLS (`course_kits` & Referral Unlocks)**
  - **Authorized files:** `supabase/migrations/20270102_course_kits_and_referrals.sql`
  - `public.course_kits`: `id`, `slug` (unique URL-safe slug), `owner_user_id`, `title`, `school_slug`, `course_code`, `language` (`'en' | 'vi'`), `exam_style_preset`, `visibility` (`'unlisted' | 'vault_pending' | 'vault_public'`), `handout_nights` (JSONB of sanitized `PublishedHandout` objects only — **zero raw PDFs/DOCX/PPTX blobs**), `study_pack` (JSONB of validated `StudyPack`), `has_past_exam_calibration`, `verified_formula_count`, `attempt_count`, `score_histogram` (fixed 10-bucket integer array `0–9` for `O(1)` percentile computation), `is_featured_sample`, `created_at`, `updated_at`.
  - `public.kit_referral_events`: `id`, `kit_id`, `sharer_user_id`, `visitor_hash` (salted SHA-256 of auth ID or rate-limited anon cookie/session fingerprint), `completed_at`, unique constraint `(kit_id, visitor_hash)` preventing self-clicks and duplicate inflation.
  - `public.kit_referral_unlocks`: `id`, `kit_id`, `user_id`, `unlock_type` (`'qr_pdf_export'`), `unlocked_at` (server-checked once `COUNT(DISTINCT visitor_hash) >= 2` excluding `sharer_user_id`).
  - Enable RLS enforcing owner write/delete, public `SELECT` strictly on `unlisted` (by slug lookup through server API) or `vault_public`, and service-role-only mutations on `score_histogram` / `kit_referral_unlocks` using `public.is_service_role()`.

- [x] **2.2 Kit Sharing, Attempt Percentile & Referral API Routes**
  - **Authorized files:** `app/api/kits/route.ts`, `app/api/kits/[slug]/route.ts`, `app/api/kits/[slug]/attempt/route.ts`, `app/api/kits/[slug]/publish-vault/route.ts`, `lib/kits/kit-service.ts`, `tests/unit/course-kits.test.ts`
  - `POST /api/kits`: Authenticated creator persists a sanitized 3-Night kit (re-validating with `studyPackSchema`, stripping internal `formulaLedger`/`verification`/`omitted` via `toPublishedHandout()`, rejecting oversized payloads with `413`, enforcing `isAllowedOrigin` + Upstash rate limits).
  - `GET /api/kits/[slug]`: Returns kit payload with CDN-friendly caching for static `vault_public` kits; never exposes owner email or internal quota metadata.
  - `POST /api/kits/[slug]/attempt`: Records anonymous drill completion (`0–100%`), increments `score_histogram` atomically, returns `{ attemptCount, percentileRank }` (shown on `RunSummary` as `"Top X% of N classmates"`), and optionally attributes a referral click (`ref` param) when `visitor_hash !== sharer_user_id`.
  - Keep legacy `#pack=` decoding functional as a backwards-compatible fallback for single-deck links.

- [x] **2.3 Public `/kit/[slug]` Route, Dynamic OpenGraph & Active-AI Triggers**
  - **Authorized files:** `app/kit/[slug]/page.tsx`, `app/kit/[slug]/opengraph-image.tsx`, `components/kits/shared-kit-view.tsx`, `components/quiz/run-summary.tsx`, `components/workspace/pack-share-dialog.tsx`, `lib/i18n/translations.ts`
  - Render **all static Nights 1–3 Survival Sheets & base Quick-Checks 100% FREE** (`$0` LLM spend).
  - Add crisp OpenGraph social cards showing course title, number of verified formulas, and past-exam hit count for Zalo / Messenger / Discord previews.
  - Add percentile badge + **2-Classmate Share Progress Card** (`0/2 -> 1/2 -> 2/2 unlocked`) unlocking **1 Free QR-Watermarked PDF Export** (`D5`).
  - Place clear metered Active-AI CTAs on `/kit/[slug]` (`D9`):
    - **`"Remix Exam Numbers"`** (generates fresh parametric clone pack inside user's quota/pass)
    - **`"Explain Math Steps"`** (opens inline Coach AI)
    - **`"Export Clean PDF"`** (Paid Pass) vs. **`"Export Free QR PDF (Share with 2)"`** (Viral Unlock)
    - **`"Upload My Professor's Slides"`** (links back to `/`).
  - Update `PackShareDialog` to promote short `/kit/[slug]` links as primary when a 3-Night kit is saved, keeping CSV/Anki/Quizlet/JSON/#pack= exports cleanly below.

- [x] **2.4 QR-Watermarked PDF Export vs. Clean Paid PDF**
  - **Authorized files:** `lib/notes/export-pdf.ts`, `lib/notes/qr-svg.ts`, `tests/unit/export-pdf-qr.test.ts`
  - Add a zero-dependency lightweight QR SVG generator (or vetted small MIT package) returning clean print-safe inline SVG pointing to `https://<host>/kit/[slug]?ref=pdf`.
  - When exported via referral unlock (`watermarkMode: "referral_qr"`), print a tasteful footer bar with the scannable QR code + `"Free interactive drills & fresh exam numbers"` label.
  - When exported by a paid user (`isPaidTier(tier)`), emit a **clean, unwatermarked PDF** (keeping `Tutor` custom watermark option intact). Verify `@media print` KaTeX wrapping in `app/globals.css` stays untouched.

- [x] **2.5 1-Tap Mobile Sample Course Kits on `/` (Zero-Upload Cold Start)**
  - **Authorized files:** `components/workspace/featured-sample-kits.tsx`, `components/quiz/solo-engine.tsx`, `lib/i18n/translations.ts`
  - Surface 3–4 compact, mobile-friendly **1-Tap Sample Course Kit** chips directly below the hero upload card on `/` (e.g., *Corporate Finance*, *Microeconomics*, *Financial Accounting*, *Applied Statistics* — powered by `is_featured_sample = true` `/kit/[slug]` kits so cold TikTok/Reels mobile visitors experience a full verified Survival Sheet + Quick-Check in `<3` seconds with zero PDF upload).

- [x] **2.6 Stage 2 Verification Gate**
  - Run `npm run typecheck`
  - Run `npx vitest run tests/unit/course-kits.test.ts tests/unit/export-pdf-qr.test.ts tests/unit/i18n.test.ts tests/unit/quota-api.test.ts`
  - Run `npm test` and Playwright E2E verifying `/kit/[slug]` zero-upload load, anonymous percentile update, 2-visitor referral unlock gating, and print/PDF QR rendering.

---

### Stage 3 — Public `/vault` SEO Directory, 30–50 Course Seed Pipeline & Opt-In Governance

**Goal:** Capture high-intent midnight Google search traffic (`[School] [Course] mock exam / formula sheet`) and turn top student-built kits into a self-compounding, PII-safe public library.

- [x] **3.1 Automated Vault Quality, Safety & PII Gate**
  - **Authorized files:** `lib/vault/moderation-gate.ts`, `app/api/kits/[slug]/publish-vault/route.ts`, `tests/unit/vault-moderation.test.ts`
  - Reject auto-publishing kits failing minimum quality thresholds (e.g., `< 3` verified formulas or `< 10` validated questions, malformed LaTeX, or non-empty internal review errors).
  - Deterministically scan & scrub personal emails, phone numbers, student ID patterns, and verify **zero** raw source file blobs exist in payload.
  - On first acceptance to `vault_public`, grant a **capped one-time AI quota bonus** (server-enforced cap, e.g., max `2` rewarded vault submissions per user per rolling `30` days to block credit farming). Add `"Report Issue / Takedown"` endpoint (`POST /api/kits/[slug]/report`) so lecturers or students can flag copyright/accuracy concerns immediately.

- [x] **3.2 Public Searchable `/vault` SEO Routes & Structured Data**
  - **Authorized files:** `app/vault/page.tsx`, `app/vault/[school]/[course]/page.tsx`, `app/sitemap.ts`, `app/robots.ts`, `components/vault/vault-directory.tsx`, `lib/i18n/translations.ts`
  - `app/vault/page.tsx`: Fast, bilingual searchable index filtered by University, Course Category, Language (`EN`/`VI`), and `Past-Exam Calibrated` badge.
  - `app/vault/[school]/[course]/page.tsx`: Server-rendered canonical SEO landing page with KaTeX formula preview (using `<MathText />` / `renderKatexSafe()`), syllabus night breakdown, `LearningResource` + `Quiz` JSON-LD structured data, dynamic `generateMetadata`, and 1-tap launch into the kit (`100%` free static reading + Active-AI upgrade hooks).
  - `app/sitemap.ts` & `app/robots.ts`: Auto-emit all `vault_public` URLs while keeping `unlisted` `/kit/[slug]` pages marked `noindex` unless explicitly opted in and approved.

- [x] **3.3 Curated 30–50 Course Seed Pipeline (Day-1 SEO & Mobile Depth)**
  - **Authorized files:** `scripts/seed-vault-courses.ts`, `data/vault-seed-manifest.example.json`
  - Offline CLI script (`--dry-run` supported, reusing centralized `lib/ai/provider.ts` & Hallucination Shield v3 pipeline) to compile, verify, and publish the initial **30–50 high-enrollment quantitative courses** (Corporate Finance, Microeconomics, Macroeconomics, Financial Accounting, Econometrics, Statistics, Calculus) using clean, licensed/public/original syllabus inputs — **never scraping or hosting copyrighted university PDFs**.
  - Flag top 4–6 seeded kits as `is_featured_sample = true` for the `/` mobile home strip.

- [x] **3.4 UGC & Growth Funnel Telemetry (Privacy-Safe)**
  - **Authorized files:** `lib/schemas/telemetry.ts`, `app/api/telemetry/route.ts`
  - Track aggregate funnel events (no PII, no raw prompts/answers) across the loop:
    - `sample_kit_opened`
    - `vault_page_viewed`
    - `kit_drill_completed`
    - `kit_share_copied`
    - `kit_referral_pdf_unlocked`
    - `kit_vault_opt_in_submitted`
    - `active_ai_credit_wall_hit` (`source: "remix" | "coach_steps" | "self_upload"`)
    - `clean_pdf_upgrade_clicked`

- [x] **3.5 Stage 3 Verification Gate**
  - Run `npm run typecheck`
  - Run `npx vitest run tests/unit/vault-moderation.test.ts tests/unit/i18n.test.ts`
  - Run `npm test`, `npm run test:e2e`, and `npm run build` (confirming dynamic sitemap generation, SSR KaTeX rendering with zero hydration errors, and clean bundle build).

---

## 4. Non-Negotiable Engineering Guardrails (`AGENTS.md` Compliance)

Every stage above must preserve these hard rules:

1. **KaTeX & Math Safety:** Keep `katex/dist/katex.min.css` in `app/layout.tsx` and print rules in `app/globals.css`. Render math exclusively via `<MathText />` or `renderKatexSafe()`. Never run Vietnamese diacritic regexes across LaTeX commands.
2. **Hallucination Shield v3:** Uploaded **slides stay the single source of truth for formulas**. Past exams calibrate topic weight, traps, and parametric clones — never silently rewriting lecturer notation or fabricating academic content in code. Never re-introduce `SAMPLE_CLUTCH_NOTE` fallbacks inside `generateClutchNote`.
3. **AI Provider, Cost & Privacy:** Keep all AI SDK clients centralized in `lib/ai/provider.ts`. Pinned slugs only, `data_collection: "deny"`, `HAIKU_TOKEN_CLIFF_THRESHOLD = 90_000`, `SONNET_MAX_INPUT_TOKENS = 8_000`, cross-family verifier checks, and `getSafeOpenRouterReasoningEffort`.
4. **Quota & Financial Privacy:** Never expose raw USD spend or integer deck counts to clients — always format via `toClientQuota()`. Enforce **Cache Hit → Reserve → Settle / Rollback** on every uncached LLM/OCR call and cap referral rewards to zero-COGS QR PDFs (or strictly bounded vault opt-in bonuses).
5. **Bilingual Parity & Region Separation:** Zero hardcoded UI copy; maintain 1:1 `translations.en` / `translations.vi` parity (`tests/unit/i18n.test.ts`). Keep `language` strictly decoupled from `currency` / `BillingRegion`.
6. **Security, Copyright & Dual-Runtime Integrity:** Store **zero** raw uploaded copyrighted PDFs/PPTX/DOCX inside `course_kits`. Enforce Zod `.strict()`, `isPrototypePollutionKey`, `isAllowedOrigin`, RLS via `public.is_service_role()`, sanitized HTTP error codes, and Supabase singleton helpers (`getSupabaseBrowserClient`, `getSupabaseServerClient`, `getSupabaseAdminClient`). Keep `party/arena.ts` / `lib/multiplayer/room-manager.ts` parity untouched.
