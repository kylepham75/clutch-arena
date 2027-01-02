import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { z } from "zod";
import { generateClutchNote } from "@/lib/ai/generate-notes";
import { generateQuestions } from "@/lib/ai/generate-questions";
import {
  KIT_SLUG_REGEX,
  normalizeVaultSegment,
  sanitizeHandoutNights,
} from "@/lib/kits/kit-service";
import {
  examStylePresetSchema,
  type ParsedDocument,
  type SourceBlock,
} from "@/lib/schemas/ingestion";
import { getSupabaseAdminClient } from "@/lib/supabase/server";
import {
  evaluateVaultModerationGate,
  validateFormulaLatex,
} from "@/lib/vault/moderation-gate";

const DEFAULT_MANIFEST_PATH = "data/vault-seed-manifest.example.json";
const MIN_MANIFEST_COURSES = 30;
const MAX_MANIFEST_COURSES = 50;
const MIN_FEATURED_SAMPLES = 4;
const MAX_FEATURED_SAMPLES = 6;
const TARGET_QUESTION_COUNT = 12;

export const vaultSeedCourseSchema = z.strictObject({
  schoolSlug: z
    .string()
    .trim()
    .min(2)
    .max(80)
    .regex(/^[a-z0-9][a-z0-9-]*[a-z0-9]$/i, "Invalid schoolSlug format"),
  courseCode: z
    .string()
    .trim()
    .min(2)
    .max(40)
    .regex(/^[a-z0-9][a-z0-9\s_-]*$/i, "Invalid courseCode format"),
  title: z.string().trim().min(3).max(200),
  language: z.enum(["en", "vi"]),
  examStylePreset: examStylePresetSchema,
  isFeaturedSample: z.boolean(),
  syllabusTopics: z.array(z.string().trim().min(3).max(200)).min(3).max(20),
  coreFormulasHint: z.array(z.string().trim().min(2).max(300)).min(3).max(20),
});

export type VaultSeedCourse = z.infer<typeof vaultSeedCourseSchema>;

const manifestArraySchema = z
  .array(vaultSeedCourseSchema)
  .min(
    MIN_MANIFEST_COURSES,
    `Manifest must contain at least ${MIN_MANIFEST_COURSES} courses`,
  )
  .max(
    MAX_MANIFEST_COURSES,
    `Manifest must contain at most ${MAX_MANIFEST_COURSES} courses`,
  );

const manifestDocumentSchema = z.union([
  manifestArraySchema,
  z.strictObject({
    courses: manifestArraySchema,
  }),
]);

interface CliOptions {
  dryRun: boolean;
  manifestPath: string;
  limit?: number;
  onlyFeatured: boolean;
}

interface NormalizedCourseEntry {
  index: number;
  course: VaultSeedCourse;
  schoolKey: string;
  courseKey: string;
  canonicalUrl: string;
  canonicalSlug: string;
}

interface SeedRunOutcome {
  canonicalUrl: string;
  slug: string;
  status: "seeded" | "failed";
  verifiedFormulas?: number;
  questionCount?: number;
  error?: string;
}

function parseCliArgs(argv: string[]): CliOptions {
  let dryRun = false;
  let manifestPath = DEFAULT_MANIFEST_PATH;
  let limit: number | undefined;
  let onlyFeatured = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];

    if (arg === "--dry-run") {
      dryRun = true;
      continue;
    }

    if (arg === "--only-featured") {
      onlyFeatured = true;
      continue;
    }

    if (arg === "--manifest" || arg.startsWith("--manifest=")) {
      const value = arg.includes("=") ? arg.slice(arg.indexOf("=") + 1) : argv[++i];
      if (!value || !value.trim()) {
        throw new Error("Missing path value for --manifest.");
      }
      manifestPath = value.trim();
      continue;
    }

    if (arg === "--limit" || arg.startsWith("--limit=")) {
      const rawValue = arg.includes("=")
        ? arg.slice(arg.indexOf("=") + 1)
        : argv[++i];
      if (!rawValue || !/^\d+$/.test(rawValue.trim())) {
        throw new Error(
          `Invalid --limit value "${rawValue ?? ""}". Expected a positive integer.`,
        );
      }
      const parsed = Number.parseInt(rawValue.trim(), 10);
      if (!Number.isFinite(parsed) || parsed <= 0) {
        throw new Error("--limit must be greater than 0.");
      }
      limit = parsed;
      continue;
    }

    throw new Error(`Unknown CLI argument: ${arg}`);
  }

  return {
    dryRun,
    manifestPath,
    limit,
    onlyFeatured,
  };
}

function validateAndNormalizeManifest(raw: unknown): NormalizedCourseEntry[] {
  const parsed = manifestDocumentSchema.parse(raw);
  const courses = Array.isArray(parsed) ? parsed : parsed.courses;

  const seenCanonicalUrls = new Map<string, number>();
  const seenSlugs = new Map<string, number>();
  const normalizedEntries: NormalizedCourseEntry[] = [];
  let featuredCount = 0;

  for (let i = 0; i < courses.length; i += 1) {
    const course = courses[i];
    const schoolKey = normalizeVaultSegment(course.schoolSlug);
    const courseKey = normalizeVaultSegment(course.courseCode);

    if (!schoolKey || !courseKey) {
      throw new Error(
        `Entry #${i + 1} (${course.schoolSlug} / ${course.courseCode}) produced an empty canonical URL segment.`,
      );
    }

    const canonicalUrl = `/vault/${schoolKey}/${courseKey}`;
    const existingUrlIdx = seenCanonicalUrls.get(canonicalUrl);
    if (existingUrlIdx !== undefined) {
      throw new Error(
        `Duplicate canonical Vault URL "${canonicalUrl}" at manifest index ${i} (already defined at index ${existingUrlIdx}).`,
      );
    }
    seenCanonicalUrls.set(canonicalUrl, i);

    const canonicalSlug = `${schoolKey}-${courseKey}`.slice(0, 120).replace(/-+$/g, "");
    if (!KIT_SLUG_REGEX.test(canonicalSlug)) {
      throw new Error(
        `Entry #${i + 1} (${canonicalUrl}) produced invalid kit slug "${canonicalSlug}".`,
      );
    }
    const existingSlugIdx = seenSlugs.get(canonicalSlug);
    if (existingSlugIdx !== undefined) {
      throw new Error(
        `Duplicate kit slug "${canonicalSlug}" at manifest index ${i} (already defined at index ${existingSlugIdx}).`,
      );
    }
    seenSlugs.set(canonicalSlug, i);

    if (course.isFeaturedSample) {
      featuredCount += 1;
    }

    for (let fIdx = 0; fIdx < course.coreFormulasHint.length; fIdx += 1) {
      const latex = course.coreFormulasHint[fIdx];
      if (!validateFormulaLatex(latex)) {
        throw new Error(
          `Entry #${i + 1} (${canonicalUrl}) has invalid LaTeX in coreFormulasHint[${fIdx}]: "${latex}"`,
        );
      }
    }

    normalizedEntries.push({
      index: i,
      course,
      schoolKey,
      courseKey,
      canonicalUrl,
      canonicalSlug,
    });
  }

  if (
    featuredCount < MIN_FEATURED_SAMPLES ||
    featuredCount > MAX_FEATURED_SAMPLES
  ) {
    throw new Error(
      `Manifest must mark between ${MIN_FEATURED_SAMPLES} and ${MAX_FEATURED_SAMPLES} courses as isFeaturedSample=true (found ${featuredCount}).`,
    );
  }

  return normalizedEntries;
}

function selectEntriesForRun(
  entries: NormalizedCourseEntry[],
  options: CliOptions,
): NormalizedCourseEntry[] {
  const filtered = options.onlyFeatured
    ? entries.filter((entry) => entry.course.isFeaturedSample)
    : entries;

  return options.limit !== undefined ? filtered.slice(0, options.limit) : filtered;
}

function buildSyntheticSyllabusSources(entry: NormalizedCourseEntry): SourceBlock[] {
  const { course } = entry;
  const languageNote =
    course.language === "vi"
      ? "Ngôn ngữ giảng dạy: Tiếng Việt (thuật ngữ chuyên ngành song ngữ Anh - Việt)."
      : "Language of instruction: English.";

  const overviewBlock: SourceBlock = {
    id: "slide-1",
    label: "Slide 1",
    text: [
      `Course: ${course.courseCode} — ${course.title}`,
      `Institution Code: ${course.schoolSlug}`,
      `Exam Style Focus: ${course.examStylePreset}`,
      languageNote,
      "Syllabus Modules Overview:",
      ...course.syllabusTopics.map((topic, idx) => `${idx + 1}. ${topic}`),
      "Core Quantitative Relationships:",
      ...course.coreFormulasHint.map((latex, idx) => `Formula ${idx + 1}: $$${latex}$$`),
    ].join("\n"),
  };

  const topicBlocks: SourceBlock[] = course.syllabusTopics.map((topic, idx) => {
    const primaryFormula =
      course.coreFormulasHint[idx % course.coreFormulasHint.length];
    const secondaryFormula =
      course.coreFormulasHint[(idx + 1) % course.coreFormulasHint.length];

    return {
      id: `slide-${idx + 2}`,
      label: `Slide ${idx + 2}`,
      text: [
        `Module ${idx + 1}: ${topic}`,
        `Course Context: ${course.title} (${course.courseCode})`,
        `Key Equation: $$${primaryFormula}$$`,
        secondaryFormula !== primaryFormula
          ? `Related Equation: $$${secondaryFormula}$$`
          : "",
        `Quantitative Application: Students must apply ${topic} accurately, avoid sign or unit conversion mistakes, and verify assumptions before computing final exam solutions.`,
      ]
        .filter(Boolean)
        .join("\n"),
    };
  });

  return [overviewBlock, ...topicBlocks];
}

function buildParsedDocumentForSeed(
  entry: NormalizedCourseEntry,
  sources: SourceBlock[],
): ParsedDocument {
  const characterCount = sources.reduce((sum, s) => sum + s.text.length, 0);
  return {
    fileName: `${entry.schoolKey}_${entry.courseKey}_syllabus.pdf`,
    format: "pdf",
    pageCount: sources.length,
    characterCount,
    sources,
    warnings: [],
  };
}

function printDryRunSummary(
  resolvedManifestPath: string,
  allEntries: NormalizedCourseEntry[],
  selectedEntries: NormalizedCourseEntry[],
  options: CliOptions,
): void {
  const featuredCount = allEntries.filter(
    (entry) => entry.course.isFeaturedSample,
  ).length;
  const uniqueSchools = new Set(allEntries.map((entry) => entry.schoolKey)).size;
  const enCount = allEntries.filter((e) => e.course.language === "en").length;
  const viCount = allEntries.filter((e) => e.course.language === "vi").length;

  console.log("=== Vault Course Seed Pipeline (DRY RUN) ===");
  console.log(`Manifest Path: ${resolvedManifestPath}`);
  console.log(
    `Filters: onlyFeatured=${options.onlyFeatured}, limit=${options.limit ?? "none"}`,
  );
  console.log("");

  console.table(
    selectedEntries.map((entry) => ({
      school: entry.schoolKey,
      course: entry.course.courseCode,
      lang: entry.course.language,
      preset: entry.course.examStylePreset,
      featured: entry.course.isFeaturedSample,
      topics: entry.course.syllabusTopics.length,
      canonicalUrl: entry.canonicalUrl,
    })),
  );

  console.log("=== Summary Totals ===");
  console.log(`Total courses in manifest: ${allEntries.length} (valid range: ${MIN_MANIFEST_COURSES}-${MAX_MANIFEST_COURSES})`);
  console.log(`Selected for this run: ${selectedEntries.length}`);
  console.log(`Featured sample courses: ${featuredCount}`);
  console.log(`Languages: en=${enCount}, vi=${viCount}`);
  console.log(`Unique schools: ${uniqueSchools}`);
  console.log(`Unique canonical URLs verified: ${allEntries.length}/${allEntries.length}`);
}

async function upsertSeededCourseKit(params: {
  entry: NormalizedCourseEntry;
  handoutNights: ReturnType<typeof sanitizeHandoutNights>;
  studyPack: ReturnType<typeof evaluateVaultModerationGate>["scrubbedStudyPack"];
  verifiedFormulaCount: number;
}): Promise<void> {
  const admin = getSupabaseAdminClient();
  if (!admin) {
    throw new Error(
      "Supabase admin client unavailable. Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.",
    );
  }

  const { entry, handoutNights, studyPack, verifiedFormulaCount } = params;
  const nowIso = new Date().toISOString();

  const { data: existing, error: selectError } = await admin
    .from("course_kits")
    .select("id")
    .eq("slug", entry.canonicalSlug)
    .maybeSingle();

  if (selectError) {
    throw new Error(
      `Failed checking existing course_kits row for "${entry.canonicalSlug}": ${selectError.message}`,
    );
  }

  if (existing?.id) {
    const { error: updateError } = await admin
      .from("course_kits")
      .update({
        title: entry.course.title,
        school_slug: entry.schoolKey,
        course_code: entry.course.courseCode,
        language: entry.course.language,
        exam_style_preset: entry.course.examStylePreset,
        visibility: "vault_public",
        handout_nights: handoutNights,
        study_pack: studyPack,
        verified_formula_count: verifiedFormulaCount,
        is_featured_sample: entry.course.isFeaturedSample,
        updated_at: nowIso,
      })
      .eq("id", existing.id);

    if (updateError) {
      throw new Error(
        `Failed updating course_kits row "${entry.canonicalSlug}": ${updateError.message}`,
      );
    }
    return;
  }

  const { error: insertError } = await admin.from("course_kits").upsert(
    {
      slug: entry.canonicalSlug,
      owner_user_id: null,
      title: entry.course.title,
      school_slug: entry.schoolKey,
      course_code: entry.course.courseCode,
      language: entry.course.language,
      exam_style_preset: entry.course.examStylePreset,
      visibility: "vault_public",
      handout_nights: handoutNights,
      study_pack: studyPack,
      has_past_exam_calibration: false,
      verified_formula_count: verifiedFormulaCount,
      attempt_count: 0,
      score_histogram: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      is_featured_sample: entry.course.isFeaturedSample,
      created_at: nowIso,
      updated_at: nowIso,
    },
    { onConflict: "slug" },
  );

  if (insertError) {
    throw new Error(
      `Failed upserting course_kits row "${entry.canonicalSlug}": ${insertError.message}`,
    );
  }
}

async function seedSingleCourse(
  entry: NormalizedCourseEntry,
): Promise<SeedRunOutcome> {
  const sources = buildSyntheticSyllabusSources(entry);
  const document = buildParsedDocumentForSeed(entry, sources);
  const focus = `${entry.course.title} (${entry.course.courseCode}) — ${entry.course.syllabusTopics.slice(0, 3).join("; ")}`.slice(
    0,
    300,
  );

  const note = await generateClutchNote({
    fileName: document.fileName,
    slideCount: sources.length,
    sources,
    examStylePreset: entry.course.examStylePreset,
    focus,
    tier: "pro",
    useCompilerV2: true,
  });

  const controller = new AbortController();
  const questionResult = await generateQuestions(
    document,
    {
      operation: "generate",
      mode: "variants",
      questionCount: TARGET_QUESTION_COUNT,
      language: entry.course.language,
      focus,
      tier: "pro",
    },
    controller.signal,
  );

  const handoutNights = sanitizeHandoutNights([note]);
  const moderation = evaluateVaultModerationGate({
    handoutNights,
    studyPack: questionResult.pack,
  });

  if (!moderation.approved) {
    return {
      canonicalUrl: entry.canonicalUrl,
      slug: entry.canonicalSlug,
      status: "failed",
      verifiedFormulas: moderation.verifiedFormulaCount,
      questionCount: moderation.questionCount,
      error: `Moderation gate rejected kit: ${moderation.reasons.join(", ")}`,
    };
  }

  await upsertSeededCourseKit({
    entry,
    handoutNights: moderation.scrubbedHandoutNights,
    studyPack: moderation.scrubbedStudyPack,
    verifiedFormulaCount: moderation.verifiedFormulaCount,
  });

  return {
    canonicalUrl: entry.canonicalUrl,
    slug: entry.canonicalSlug,
    status: "seeded",
    verifiedFormulas: moderation.verifiedFormulaCount,
    questionCount: moderation.questionCount,
  };
}

async function main(): Promise<void> {
  const options = parseCliArgs(process.argv.slice(2));
  const resolvedManifestPath = resolve(process.cwd(), options.manifestPath);
  const rawContent = await readFile(resolvedManifestPath, "utf8");
  const parsedJson: unknown = JSON.parse(rawContent);

  const allEntries = validateAndNormalizeManifest(parsedJson);
  const selectedEntries = selectEntriesForRun(allEntries, options);

  if (options.dryRun) {
    printDryRunSummary(resolvedManifestPath, allEntries, selectedEntries, options);
    process.exit(0);
  }

  if (!process.env.OPENROUTER_API_KEY?.trim()) {
    throw new Error(
      "OPENROUTER_API_KEY is required in live mode. Pass --dry-run to validate the manifest without LLM or DB calls.",
    );
  }

  if (!getSupabaseAdminClient()) {
    throw new Error(
      "NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required in live mode.",
    );
  }

  console.log(
    `[seed-vault-courses] Starting live seed for ${selectedEntries.length} course(s)...`,
  );

  const outcomes: SeedRunOutcome[] = [];
  for (const entry of selectedEntries) {
    console.log(
      `[seed-vault-courses] Seeding ${entry.canonicalUrl} (${entry.course.language}, ${entry.course.examStylePreset})...`,
    );
    try {
      const outcome = await seedSingleCourse(entry);
      outcomes.push(outcome);
      if (outcome.status === "seeded") {
        console.log(
          `[seed-vault-courses] Seeded ${outcome.canonicalUrl} -> slug=${outcome.slug}, formulas=${outcome.verifiedFormulas}, questions=${outcome.questionCount}`,
        );
      } else {
        console.error(
          `[seed-vault-courses] Failed ${outcome.canonicalUrl}: ${outcome.error}`,
        );
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      outcomes.push({
        canonicalUrl: entry.canonicalUrl,
        slug: entry.canonicalSlug,
        status: "failed",
        error: message,
      });
      console.error(
        `[seed-vault-courses] Error seeding ${entry.canonicalUrl}: ${message}`,
      );
    }
  }

  const seededCount = outcomes.filter((o) => o.status === "seeded").length;
  const failedCount = outcomes.length - seededCount;
  console.log("");
  console.log(
    `[seed-vault-courses] Completed: ${seededCount} seeded, ${failedCount} failed.`,
  );

  process.exit(failedCount === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error(
    `[seed-vault-courses] Fatal error: ${err instanceof Error ? err.message : String(err)}`,
  );
  process.exit(1);
});
