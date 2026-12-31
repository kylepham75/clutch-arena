# Platform Limits & AI Harness Optimization Spec

> **Status:** Revised after `/egm-review` (All Blockers & Majors Resolved)  
> **Baseline:** Commit `f51db59` (`v0.2.2`), Vercel Hobby (`clutch-arena`), Supabase Free (`tier_free`), OpenRouter wallet balance `$8.80` (`$4.58` remaining on `$10.00` workspace spend cap; `$5.42` spent as of `f51db59`).  
> **Scope:** Tracks 1–4 — Vercel 4.5 MB request body cap & function timeout/invocations, OpenRouter token spend & unpaid OCR gating, Supabase Free storage/egress & 7-day auto-pause prevention, and Upstash Redis / Edge cache efficiency.

---

## 1. Problem Statement & Constraints

1. **Vercel 4.5 MB body cap & `300s` timeout ceiling:** `runQuizForNight` in `components/workspace/survival-night-upload.tsx` uploads raw `FormData` binaries to `/api/ingest` and `/api/ingest/multi`, failing with HTTP `413` above ~4.5 MB. `MULTIPART_FALLBACK_MAX_BYTES` is set to `4.5 * 1024 * 1024` (zero multipart framing headroom under Vercel's edge limit), and `lib/ingestion/multi-handler.ts` sets its internal timeout to `REQUEST_TIMEOUT_MS * 2.5` (`600s`), exceeding Vercel's `300s` Fluid Compute ceiling before `rollbackDeckQuotaReservation` can run.
2. **Multi-file cap mismatch (`10` vs `12`) & stale error text:** Paid tiers in `lib/pricing/tiers.ts` allow `maxFilesPerUpload: 12`, but `lib/ingestion/read-multi-upload.ts` and `lib/ingestion/parse-multi-documents.ts` reject `files.length > 10`. `lib/i18n/translations.ts` (`upload` namespace) still references `10 files`, and `read-upload.ts` / `read-multi-upload.ts` error text says `questionCount 1–30` while `ingestionOptionsSchema` allows `1–35`.
3. **Parallel LLM spend & unpaid OCR exposure:** `handleGenerateNight` fires Notes and Quiz unconditionally in parallel, spending OpenRouter credits on Quiz even when a student only reads the Cheat Sheet. Unpaid accounts with fresh quota windows still have `allowVisionOcr === true` until spend increases, and `runNotesForNight` omits `nightIndex` from its request body.
4. **Supabase Free egress, missing 3-Night columns & 7-day auto-pause:** `getSharedDeckCache` fetches all columns including unused large JSONB blobs (`clutch_note` on quiz lookups, `question_pool` on notes lookups). `fetchCloudLibrary` has no `.limit(MAX_LIBRARY_ITEMS)` and omits `course_id`, `week_number`, `night_index`; `migrateGuestLibraryToUser` also omits those 3 columns. `syncStudyItemToCloud` persists transient `pageVisionStatus` and `ocrEquations` maps. Supabase Free pauses projects after 7 days of inactivity.
5. **Upstash Redis calls & uncached static sample:** `refreshQuota` in `hooks/use-user-tier.ts` lacks cooldown and in-flight deduplication. `GET /api/notes/sample` serves static data with no `Cache-Control` header.

---

## 2. Goals & Non-Goals

### Goals
- Send pre-extracted JSON (up to `1 MiB`) to `/api/ingest` and `/api/ingest/multi` for browser-extracted `.pdf` and `.pptx` uploads so binary file size does not hit Vercel's 4.5 MB cap.
- Prevent cross-user cache poisoning by marking client-supplied `fileSha256` values as unverified (`fileSha256Verified: false`, null global `fileSha256`, scoped to `uploadedByUserId`).
- Align multi-file limits to `12` in `read-multi-upload.ts`, `parse-multi-documents.ts`, and `upload` i18n strings; update stale `questionCount 1–30` messages to `1–35`.
- Cap `multi-handler.ts` deadline strictly below Vercel's `300s` ceiling (`240_000 ms`) and align `rollbackQuota` argument order.
- Extract `.pdf`/`.pptx` once per Night and reuse across Notes and Quiz. Run Notes first for signed-in users; run Quick Check on demand (preserving guest access, Notes-failure recovery, and `.docx`/`.txt`-only direct Quiz runs).
- Enforce `maxAutoOcrBudgetUsd: 0` for all unpaid accounts before OCR quota reservation (never conditioned on spoofable client `nightIndex`).
- Cut real Supabase egress with caller-scoped `getSharedDeckCache` projections, `.limit(MAX_LIBRARY_ITEMS)` in `fetchCloudLibrary`, stripping transient vision maps (`pageVisionStatus`, `ocrEquations`), restoring 3-Night metadata in both `fetchCloudLibrary` and `migrateGuestLibraryToUser`, and keeping Supabase active with `GET /api/health` + scheduled GitHub Actions ping.
- Add user-scoped 15s cooldown and in-flight deduplication to `refreshQuota`, and edge caching to `GET /api/notes/sample`.

### Non-Goals
- No Supabase schema migrations or new tables.
- No browser `.docx` or `.txt` parser (`.txt` keeps `lib/ingestion/parse-txt.ts` `=== Slide N ===` chunking; `.docx` stays on binary `FormData` up to `4.2 MB`).
- No per-file SHA-256 lookup hook inside `parseMultiDocuments` (avoids up to 12 extra DB queries on the shrinking binary fallback path).
- No changes to `questionSchema`, OpenRouter model slugs, or `language`/`currency`/`BillingRegion` decoupling.

---

## 3. Acceptance Criteria

1. Pre-extracted JSON uploads to `/api/ingest` and `/api/ingest/multi` succeed for valid `.pdf`/`.pptx` payloads, reject `> 1 MiB` JSON with `413`, reject `> 120_000` (single) / `> 180_000` (multi) total chars (counting `id + label + text`) with `413`, reject `> 150` (single) / `> 600` (multi) blocks with `413`, enforce `fileCount <= 4` on unpaid Night 1 JSON requests, and never write a verified global `fileSha256`.
2. `read-multi-upload.ts` and `parse-multi-documents.ts` accept 12 files and reject 13.
3. Anonymous guests and users whose Notes generation fails still see and can click the **Generate Quick Check** button.
4. Unpaid binary uploads never reserve or spend Vision OCR budget (`maxAutoOcrBudgetUsd: 0` before OCR reservation).
5. `getSharedDeckCache` omits `clutch_note` when `projection: "quiz"` and omits `question_pool` when `projection: "notes"`; partial rows never poison the in-memory full cache.
6. `fetchCloudLibrary` applies `.limit(MAX_LIBRARY_ITEMS)` and round-trips `courseId`, `weekNumber`, `nightIndex` (omitting `null`); `migrateGuestLibraryToUser` preserves the same 3 columns.
7. `GET /api/health` queries `shared_deck_cache`, checks `{ error }`, returns HTTP `503` on DB failure, and caches/rate-limits DB probes.
8. `refreshQuota` deduplicates in-flight requests, enforces a 15s user-scoped cooldown, and always bypasses cooldown on `SIGNED_IN` / `SIGNED_OUT` (`force = true`).
9. `GET /api/notes/sample` returns `Cache-Control: public, max-age=300, s-maxage=86400, stale-while-revalidate=604800`.
10. `npm run typecheck`, `npm test`, and `npm run build` pass.

---

## Detailed Implementation Plan

### 1. Limits & Schemas (`lib/ingestion/limits.ts`, `lib/schemas/ingestion.ts`)
- Export `MAX_PRE_EXTRACTED_JSON_BYTES = 1 * 1024 * 1024` (1 MiB) and `MAX_MULTI_PDF_PAGES = MAX_PDF_PAGES * 4` (600) from `lib/ingestion/limits.ts`.
- Import `MAX_EXTRACTED_CHARACTERS`, `MAX_PDF_PAGES`, `MAX_MULTI_PDF_PAGES` from `@/lib/ingestion/limits` and `isPrototypePollutionKey` from `@/lib/schemas/question` in `lib/schemas/ingestion.ts`.
- Export `sourceBlockSchema` (strict object: `id` max 120 refined against `isPrototypePollutionKey`, `label` max 80, `text` max `MAX_EXTRACTED_CHARACTERS * 1.5`).
- Export `preExtractedIngestionSchema` (strict object: `fileName` trimmed 1..255, `format` enum `["pdf", "pptx", "txt", "mixed"]`, `fileCount` int 1..12 default 1, `sources` array 1..`MAX_MULTI_PDF_PAGES`, `pageCount` optional nullable int 1..`MAX_MULTI_PDF_PAGES`, `warnings` up to 20 strings max 300 chars default `[]`, `fileSha256` optional lowercase-transformed 64-hex string, `options` `ingestionOptionsSchema` with default `{ operation: "generate", mode: "variants", questionCount: 15, language: "en", focus: "" }`).

### 2. Shared JSON Reader & Document Builder (`lib/ingestion/read-pre-extracted.ts`)
- Export `isJsonContentType(request: Request): boolean` checking `contentType.toLowerCase().split(";")[0].trim() === "application/json"`.
- Export `readBoundedJson(request: Request, maxBytes: number, signal: AbortSignal): Promise<unknown>` with upfront `content-length` check, `!request.body` fallback via `arrayBuffer()`, streaming byte cap with reader cancellation and `finally` cleanup, UTF-8 `TextDecoder`, and `IngestionError("REQUEST_TOO_LARGE", ..., 413)` / `IngestionError("INVALID_JSON", ..., 400)`.
- Export `buildParsedDocumentFromPreExtracted(payload: unknown, opts: { isMulti: boolean }): { document: ParsedDocument; options: IngestionOptions; fileCount: number }`:
  - Parse with `preExtractedIngestionSchema` (throwing `IngestionError("INVALID_PAYLOAD", ..., 400)` on failure).
  - Sanitize `fileName` (strip paths and control chars `[\x00-\x1f\x7f]`, max 200 chars).
  - Drop empty/whitespace-only blocks, normalize text with `normalizePdfMathSymbols`.
  - Enforce `sources.length <= (isMulti ? MAX_MULTI_PDF_PAGES : MAX_PDF_PAGES)` and `pageCount <= (isMulti ? MAX_MULTI_PDF_PAGES : MAX_PDF_PAGES)` with `413 TOO_MANY_PAGES`.
  - Sum `totalChars = sum(id.length + label.length + text.length)` **before** deduplication; reject `< 40` (`422 INSUFFICIENT_TEXT`) and `> (isMulti ? MAX_EXTRACTED_CHARACTERS * 1.5 : MAX_EXTRACTED_CHARACTERS)` (`413 TOO_MUCH_TEXT`).
  - Run `deduplicateAnimationSlides(normalizedSources)` only for single-file decks (multi-file buckets deduplicate per file in the client before concatenation); read `.sources`, `droppedCount`, and append warning when `droppedCount > 0`.
  - Compute `contentHash` via `computeDocumentContentHash({ sources, pageCount })`.
  - Return `{ document, options: isMulti ? { ...parsed.options, multiFile: true } : parsed.options, fileCount: parsed.fileCount }`.

### 3. Multi-File Limit Alignment (`lib/ingestion/read-multi-upload.ts`, `lib/ingestion/parse-multi-documents.ts`, `lib/ingestion/read-upload.ts`, `lib/i18n/translations.ts`)
- Raise `files.length > 10` to `files.length > 12` in `read-multi-upload.ts` and `parse-multi-documents.ts` with message `"You can upload up to 12 files at once."`.
- Update `questionCount 1–30` error strings in `read-upload.ts` and `read-multi-upload.ts` to `questionCount 1–35`.
- Update `upload` namespace strings referencing `10` files to `12` files in both `en` and `vi` inside `lib/i18n/translations.ts`.
- Add `generateQuickCheckBtn` (`en`: `"Generate Quick Check"`, `vi`: `"Tạo bài kiểm tra nhanh"`) and `notesSkippedSizeLimit` to `TranslationDict["cramFlow"]`, `translations.en.cramFlow`, and `translations.vi.cramFlow`.

### 4. Ingestion & Notes Route Hardening (`lib/ingestion/handler.ts`, `lib/ingestion/multi-handler.ts`, `app/api/notes/generate/route.ts`)
- Branch on `isJsonContentType(request)` in `handler.ts` and `multi-handler.ts` using `readBoundedJson` + `buildParsedDocumentFromPreExtracted`.
- Track `const isFileSha256Verified = !isJsonRequest;` in both handlers:
  - Pass `fileSha256: isFileSha256Verified ? document.fileSha256 ?? null : null` into `cacheLookupKey`.
  - Pass `fileSha256Verified: isFileSha256Verified` and `uploadedByUserId: actorKey` inside `studyMetadata` on `setDeckCache`.
  - Never let unverified JSON payloads hit `getCachedParsedDocument`.
- In `multi-handler.ts`, use `fileCount` for the `!isPaid` Night 1 `<= 4` paywall check on JSON requests.
- Enforce `estimateTokenCount(...) <= HAIKU_TOKEN_CLIFF_THRESHOLD` for **all** tiers on JSON ingestion.
- Cap `multi-handler.ts` internal timeout at `REQUEST_TIMEOUT_MS` (`240_000 ms`, below Vercel's `300s` Fluid Compute ceiling).
- Align `rollbackQuota` argument order in `multi-handler.ts` with `handler.ts`.
- Enforce `maxAutoOcrBudgetUsd: 0` for **all unpaid requests** (`!isPaid`) **before** OCR quota reservation in `handler.ts`, `multi-handler.ts`, and `app/api/notes/generate/route.ts` (multipart branch).
- Pass `projection: "quiz"` in `handler.ts`/`multi-handler.ts` and `projection: "notes"` in `app/api/notes/generate/route.ts`.

### 5. Staged Upload & Extract-Once Flow (`components/workspace/survival-night-upload.tsx`)
- Lower `MULTIPART_FALLBACK_MAX_BYTES` from `4.5 * 1024 * 1024` to `4.2 * 1024 * 1024`.
- Store `cachedExtracted: ExtractedNightPayload | null` on `NightGenerationState`, reset across **all 3 nights** whenever `onDrop`, `handleRemoveFile`, or `handleClearFiles` runs.
- Extract `.pdf`/`.pptx` once per Night via `extractSlidesInBrowser`, preserving per-file labels (`${cleanDocName} · ${source.label}`) and running `deduplicateAnimationSlides` per file only (never across file boundaries). Only set `fileSha256` when `files.length === 1`. Keep `.txt` and `.docx` on binary `FormData` fallback (`<= 4.2 MB`).
- Separate `notesSources` (slides only, `<= 120_000` chars & `<= 150` slides) from `quizSources` (`<= 180_000` chars & `<= 600` slides). If a slide bundle exceeds `120_000` chars, show `t.cramFlow.notesSkippedSizeLimit` for Notes without blocking Quick Check.
- Include `nightIndex` in `runNotesForNight` request bodies (both JSON and `FormData`).
- In `handleGenerateNight`:
  - If anonymous (`!user && !token`) or `slideFiles.length === 0`, run `runQuizForNight` directly (`generatingSheet: false`).
  - Otherwise run `runNotesForNight` only (`generatingQuickCheck: false`).
- Render the **Generate Quick Check** button whenever `bucketFiles.length > 0 && !state.pack && !state.generatingQuickCheck && !state.generatingSheet` (never gated on `state.note`). Clicking it runs `runQuizForNight` using `cachedExtracted` JSON when all bucket files are extracted, or binary `FormData` fallback when `<= 4.2 MB` (re-extracting cleanly if `cachedExtracted === null` after reload).

### 6. Caller-Scoped Cache Projection (`lib/rate-limit.ts`)
- Add optional `projection?: "full" | "quiz" | "notes"` to `SharedDeckLookupKey` (default `"full"`).
- Select explicit columns: omit `clutch_note` for `"quiz"`, omit `question_pool` for `"notes"`, include all 14 operational columns for `"full"`.
- Store completeness flags (`hasQuestionPool`, `hasClutchNote`) on in-memory entries so a `"quiz"` fetch never serves a `"notes"` lookup as a false hit with `clutchNote: null`.

### 7. Cloud Library & Sync Hygiene (`lib/game/library.ts`)
- Export `compactDocumentForCloudSync(doc: ParsedDocument): ParsedDocument` guarding non-objects and destructuring away only `pageVisionStatus` and `ocrEquations` (keeping `imageHashes` so `computeContentHash` remains reproducible).
- Use `compactDocumentForCloudSync` in `syncStudyItemToCloud` and `migrateGuestLibraryToUser`.
- Add `.limit(MAX_LIBRARY_ITEMS)` to `fetchCloudLibrary`, select `"id, title, question_count, pack, document, created_at, course_id, week_number, night_index"`, and map nullable `course_id`, `week_number`, `night_index` (`1 | 2 | 3` only) onto `SavedStudyItem` omitting `null`.
- Include `course_id`, `week_number`, `night_index` when present in `migrateGuestLibraryToUser`.

### 8. Health Endpoint & Keepalive Workflow (`app/api/health/route.ts`, `.github/workflows/supabase-keepalive.yml`)
- `GET /api/health`: returns `{ ok: boolean, ts: string, db: "ok" | "skipped" | "error" }` with `Cache-Control: no-store`.
- When Supabase is configured (`isSupabaseServerConfigured()`), probe `shared_deck_cache` with `getSupabaseAdminClient()?.from("shared_deck_cache").select("id").limit(1)`. Check returned `{ error }`; on error return HTTP `503` with `ok: false`.
- Gate DB probes behind optional `HEALTH_CHECK_TOKEN` bearer secret when set; otherwise cache the last DB probe result for 60s at module scope so unauthenticated traffic cannot spam Supabase.
- `.github/workflows/supabase-keepalive.yml`: `runs-on: ubuntu-latest`, `timeout-minutes: 2`, `permissions: {}`, `cron: "0 6 */3 * *"` + `workflow_dispatch`, passing `APP_HEALTH_URL` and optional `HEALTH_CHECK_TOKEN` via `env:`.

### 9. User-Scoped Quota Cooldown (`hooks/use-user-tier.ts`)
- Update `UserTierHook.refreshQuota` type to `(force?: boolean) => Promise<ClientQuotaSummary | null>`.
- Add module-level cache object `{ userId, fetchedAtMs, quota, guestTrial, inFlight, seq }` (never referencing React state `quotaState` in `useCallback` deps).
- Deduplicate concurrent non-forced calls, return cached snapshot within `15_000 ms`, reset on `SIGNED_OUT` / `QUOTA_CLEARED_EVENT` / fetch failure, and pass `refreshQuota(true)` in `onAuthStateChange` (`SIGNED_IN` / `SIGNED_OUT`) using monotonic `seq` to discard stale responses.

### 10. Static Sample Edge Cache (`app/api/notes/sample/route.ts`)
- Return `Cache-Control: public, max-age=300, s-maxage=86400, stale-while-revalidate=604800` on `GET /api/notes/sample`.

### 11. Verification
- Update `tests/unit/multi-ingestion.test.ts` (`12` files accepted, `13` rejected; JSON ingestion + `fileCount` Night 1 paywall + `fileSha256Verified: false` regression).
- Add `tests/unit/platform-limits-optimization.test.ts` covering `readBoundedJson`, `buildParsedDocumentFromPreExtracted` (prototype pollution, `id+label+text` char count, `sources.length` limit, `fileName` sanitization), `compactDocumentForCloudSync`, `GET /api/health` (skipped / cached / 503 error), and `GET /api/notes/sample` `Cache-Control` header.
- Run `npm run typecheck`, targeted Vitest suites, `npm test`, and `npm run build`.
