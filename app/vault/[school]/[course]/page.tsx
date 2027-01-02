import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Sparkles,
  Users,
} from "lucide-react";
import {
  getVaultKitsBySchoolAndCourse,
  normalizeVaultSegment,
  type PublicCourseKit,
} from "@/lib/kits/kit-service";
import { translations } from "@/lib/i18n/translations";
import { renderKatexSafe } from "@/lib/math/latex";

export const dynamic = "force-dynamic";

interface VaultCoursePageProps {
  params: Promise<{ school: string; course: string }>;
}

const MAX_FORMULA_PREVIEWS = 4;
const MAX_QUIZ_QUESTIONS_IN_JSON_LD = 5;

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function fillTemplate(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    key in values ? String(values[key]) : match,
  );
}

function getBaseUrl(): string {
  return (process.env.NEXT_PUBLIC_APP_URL || "https://clutcharena.com").replace(/\/$/, "");
}

function describeKit(kit: PublicCourseKit): string {
  const v = translations[kit.language].vault;
  return fillTemplate(v.landingDescription, {
    formulas: kit.verifiedFormulaCount,
    questions: kit.studyPack.questions.length,
    nights: kit.handoutNights.length,
    course: kit.courseCode ?? kit.title,
    school: kit.schoolSlug ?? "",
  });
}

function buildLandingTitle(kit: PublicCourseKit): string {
  const v = translations[kit.language].vault;
  return fillTemplate(v.landingTitle, {
    course: kit.courseCode ?? kit.title,
    title: kit.title,
  });
}

interface FormulaPreview {
  key: string;
  label: string;
  caption: string;
  html: string;
}

function collectFormulaPreviews(kit: PublicCourseKit): FormulaPreview[] {
  const previews: FormulaPreview[] = [];
  for (const night of kit.handoutNights) {
    for (const section of night.sections) {
      const sectionTitle = section.titleEn?.trim() || section.titleVi;
      const formulas = [
        ...(section.formulas ?? []),
        ...(section.subSections ?? []).flatMap((sub) => sub.formulas ?? []),
      ];
      for (const formula of formulas) {
        if (previews.length >= MAX_FORMULA_PREVIEWS) {
          return previews;
        }
        if (
          formula.status === "contradicted" ||
          typeof formula.latex !== "string" ||
          formula.latex.trim().length === 0
        ) {
          continue;
        }
        previews.push({
          key: `${night.id}-${section.id}-${previews.length}`,
          label: formula.name?.trim() || formula.leadText?.trim() || sectionTitle,
          caption: sectionTitle,
          html: renderKatexSafe(formula.latex, true),
        });
      }
    }
  }
  return previews;
}

function serializeJsonLd(payload: unknown): string {
  return JSON.stringify(payload)
    .replace(/</g, "\\u003c")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

export async function generateMetadata({
  params,
}: VaultCoursePageProps): Promise<Metadata> {
  const { school, course } = await params;
  const schoolKey = normalizeVaultSegment(safeDecode(school));
  const courseKey = normalizeVaultSegment(safeDecode(course));
  const kits = await getVaultKitsBySchoolAndCourse(schoolKey, courseKey);
  const primaryKit = kits[0];

  if (!primaryKit) {
    return {
      title: translations.en.vault.notFoundTitle,
      robots: { index: false, follow: false },
    };
  }

  const title = `${buildLandingTitle(primaryKit)} | Clutch Arena`;
  const description = describeKit(primaryKit);
  const canonical = `/vault/${schoolKey}/${courseKey}`;

  return {
    title,
    description,
    alternates: { canonical },
    robots: { index: true, follow: true },
    openGraph: {
      title,
      description,
      type: "article",
      url: canonical,
    },
  };
}

export default async function VaultCoursePage({ params }: VaultCoursePageProps) {
  const { school, course } = await params;
  const schoolKey = normalizeVaultSegment(safeDecode(school));
  const courseKey = normalizeVaultSegment(safeDecode(course));
  const kits = await getVaultKitsBySchoolAndCourse(schoolKey, courseKey);
  const primaryKit = kits[0];
  if (!primaryKit) {
    notFound();
  }

  const alternateKits = kits.slice(1);
  const v = translations[primaryKit.language].vault;
  const courseLabel = primaryKit.courseCode ?? primaryKit.title;
  const questionCount = primaryKit.studyPack.questions.length;
  const formulaPreviews = collectFormulaPreviews(primaryKit);
  const canonicalUrl = `${getBaseUrl()}/vault/${schoolKey}/${courseKey}`;
  const kitUrl = `${getBaseUrl()}/kit/${primaryKit.slug}`;

  const provider = {
    "@type": "Organization",
    name: "Clutch Arena",
    url: getBaseUrl(),
  };

  const learningResourceJsonLd = {
    "@context": "https://schema.org",
    "@type": "LearningResource",
    name: buildLandingTitle(primaryKit),
    description: describeKit(primaryKit),
    url: canonicalUrl,
    inLanguage: primaryKit.language,
    isAccessibleForFree: true,
    about: courseLabel,
    dateModified: primaryKit.updatedAt,
    provider,
    hasPart: primaryKit.handoutNights.map((night) => ({
      "@type": "LearningResource",
      name: night.title,
      inLanguage: primaryKit.language,
    })),
  };

  const quizJsonLd = {
    "@context": "https://schema.org",
    "@type": "Quiz",
    name: fillTemplate(v.quizName, { title: primaryKit.title }),
    url: kitUrl,
    inLanguage: primaryKit.language,
    isAccessibleForFree: true,
    about: courseLabel,
    provider,
    hasPart: primaryKit.studyPack.questions
      .slice(0, MAX_QUIZ_QUESTIONS_IN_JSON_LD)
      .map((question) => ({
        "@type": "Question",
        name: question.question,
      })),
  };

  const stats = [
    { label: v.statFormulas, value: primaryKit.verifiedFormulaCount, icon: CheckCircle2 },
    { label: v.statQuestions, value: questionCount, icon: BookOpen },
    { label: v.statNights, value: primaryKit.handoutNights.length, icon: Sparkles },
    { label: v.statAttempts, value: primaryKit.attemptCount, icon: Users },
  ];

  return (
    <main className="mx-auto w-full max-w-4xl space-y-8 px-4 py-8 sm:py-12">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(learningResourceJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(quizJsonLd) }}
      />

      <nav aria-label={v.breadcrumbLabel} className="text-xs font-semibold text-[#5d6754]">
        <ol className="flex flex-wrap items-center gap-1.5">
          <li>
            <Link href="/" className="hover:underline">
              {v.breadcrumbHome}
            </Link>
          </li>
          <li aria-hidden="true">/</li>
          <li>
            <Link href="/vault" className="hover:underline">
              {v.breadcrumbVault}
            </Link>
          </li>
          <li aria-hidden="true">/</li>
          <li aria-current="page" className="text-[#1c211a]">
            {courseLabel}
          </li>
        </ol>
      </nav>

      <header className="space-y-3">
        <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#e85d2a]">
          <Sparkles size={13} aria-hidden="true" />
          {v.courseEyebrow}
        </div>
        <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-[#1c211a] font-[family-name:var(--font-heading)]">
          {buildLandingTitle(primaryKit)}
        </h1>
        <p className="max-w-2xl text-sm sm:text-base leading-relaxed text-[#5d6754]">
          {describeKit(primaryKit)}
        </p>
        <div className="flex flex-wrap items-center gap-1.5">
          {primaryKit.schoolSlug ? (
            <span className="inline-flex items-center rounded-md bg-[#eef0e9] px-2 py-0.5 text-[11px] font-semibold text-[#5d6754]">
              {primaryKit.schoolSlug}
            </span>
          ) : null}
          {primaryKit.hasPastExamCalibration ? (
            <span className="inline-flex items-center gap-1 rounded-md bg-[#fff1ea] px-2 py-0.5 text-[11px] font-bold text-[#e85d2a]">
              <CheckCircle2 size={12} aria-hidden="true" />
              {v.calibratedBadge}
            </span>
          ) : null}
          <span className="inline-flex items-center rounded-md border border-[#e2e5dc] bg-white px-2 py-0.5 text-[11px] font-bold text-[#1c211a]">
            {v.freeReadingBadge}
          </span>
        </div>
      </header>

      <section aria-label={v.courseEyebrow} className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {stats.map((stat) => (
          <div
            key={stat.label}
            className="rounded-xl border border-[#e2e5dc] bg-white p-3.5 space-y-1"
          >
            <stat.icon size={14} aria-hidden="true" className="text-[#e85d2a]" />
            <p className="text-xl font-extrabold text-[#1c211a] font-[family-name:var(--font-heading)]">
              {stat.value}
            </p>
            <p className="text-[11px] font-semibold text-[#5d6754]">{stat.label}</p>
          </div>
        ))}
      </section>

      <section
        aria-label={v.launchTitle}
        className="rounded-2xl border border-[#e85d2a] bg-[#fff8f4] p-5 sm:p-6 space-y-3"
      >
        <h2 className="text-lg font-bold text-[#1c211a] font-[family-name:var(--font-heading)]">
          {v.launchTitle}
        </h2>
        <p className="text-sm text-[#5d6754] leading-relaxed">{v.launchSubtitle}</p>
        <Link
          href={`/kit/${primaryKit.slug}`}
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#e85d2a] px-5 py-2 text-sm font-bold text-[#18181b] transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e85d2a] focus-visible:ring-offset-2"
        >
          {v.launchCta}
          <ArrowRight size={14} aria-hidden="true" />
        </Link>
        <p className="text-xs font-semibold text-[#5d6754]">{v.activeAiCue}</p>
      </section>

      {formulaPreviews.length > 0 ? (
        <section aria-label={v.formulaPreviewTitle} className="space-y-3">
          <div className="space-y-0.5">
            <h2 className="text-lg font-bold text-[#1c211a] font-[family-name:var(--font-heading)]">
              {v.formulaPreviewTitle}
            </h2>
            <p className="text-xs text-[#5d6754]">{v.formulaPreviewSubtitle}</p>
          </div>
          <ul className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {formulaPreviews.map((preview) => (
              <li
                key={preview.key}
                className="rounded-xl border border-[#e2e5dc] bg-white p-4 space-y-2 overflow-x-auto"
              >
                <p className="text-[11px] font-bold uppercase tracking-wide text-[#81857b]">
                  {preview.caption}
                </p>
                <p className="text-sm font-semibold text-[#1c211a]">{preview.label}</p>
                <div
                  className="text-[#1c211a]"
                  dangerouslySetInnerHTML={{ __html: preview.html }}
                />
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section aria-label={v.syllabusTitle} className="space-y-3">
        <div className="space-y-0.5">
          <h2 className="text-lg font-bold text-[#1c211a] font-[family-name:var(--font-heading)]">
            {v.syllabusTitle}
          </h2>
          <p className="text-xs text-[#5d6754]">{v.syllabusSubtitle}</p>
        </div>
        <ol className="space-y-3">
          {primaryKit.handoutNights.map((night, index) => (
            <li
              key={night.id}
              className="rounded-xl border border-[#e2e5dc] bg-white p-4 space-y-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wide text-[#e85d2a]">
                  {fillTemplate(v.nightLabel, { n: index + 1 })}
                </span>
                <span className="text-[11px] font-semibold text-[#81857b]">
                  {fillTemplate(v.sectionsCount, { count: night.sections.length })}
                </span>
              </div>
              <h3 className="text-sm font-bold text-[#1c211a]">{night.title}</h3>
              {night.executiveSummary ? (
                <p className="text-xs leading-relaxed text-[#5d6754]">
                  {night.executiveSummary}
                </p>
              ) : null}
              <ul className="flex flex-wrap gap-1.5">
                {night.sections.map((section) => (
                  <li
                    key={section.id}
                    className="rounded-md bg-[#eef0e9] px-2 py-0.5 text-[11px] font-semibold text-[#5d6754]"
                  >
                    {section.titleEn?.trim() || section.titleVi}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
      </section>

      {alternateKits.length > 0 ? (
        <section aria-label={v.alternatesTitle} className="space-y-3">
          <div className="space-y-0.5">
            <h2 className="text-lg font-bold text-[#1c211a] font-[family-name:var(--font-heading)]">
              {v.alternatesTitle}
            </h2>
            <p className="text-xs text-[#5d6754]">{v.alternatesSubtitle}</p>
          </div>
          <ul className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {alternateKits.map((kit) => (
              <li
                key={kit.slug}
                className="flex flex-col justify-between gap-3 rounded-xl border border-[#e2e5dc] bg-white p-4"
              >
                <div className="space-y-1">
                  <h3 className="text-sm font-bold text-[#1c211a]">{kit.title}</h3>
                  <p className="text-[11.5px] font-semibold text-[#5d6754]">
                    {fillTemplate(v.formulasChip, { count: kit.verifiedFormulaCount })}
                    {" · "}
                    {fillTemplate(v.questionsChip, { count: kit.studyPack.questions.length })}
                    {" · "}
                    {fillTemplate(v.attemptsChip, { count: kit.attemptCount })}
                  </p>
                </div>
                <Link
                  href={`/kit/${kit.slug}`}
                  className="inline-flex min-h-[44px] w-fit items-center gap-1.5 rounded-xl border border-[#e2e5dc] px-3 py-2 text-xs font-bold text-[#1c211a] transition-colors hover:border-[#e85d2a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e85d2a]"
                >
                  {v.launchKit}
                  <ArrowRight size={13} aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </main>
  );
}
