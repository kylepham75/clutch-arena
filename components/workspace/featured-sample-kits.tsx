"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, CheckCircle2, Sparkles } from "lucide-react";
import { useLanguage } from "@/lib/i18n/context";

interface SampleKitSummary {
  slug: string;
  courseCode: string;
  title: string;
  verifiedFormulaCount: number;
  questionCount: number;
  hasPastExamCalibration: boolean;
}

const FALLBACK_SAMPLE_KITS: SampleKitSummary[] = [
  {
    slug: "corporate-finance-sample",
    courseCode: "FIN301",
    title: "Corporate Finance",
    verifiedFormulaCount: 12,
    questionCount: 10,
    hasPastExamCalibration: true,
  },
  {
    slug: "microeconomics-sample",
    courseCode: "ECON101",
    title: "Microeconomics",
    verifiedFormulaCount: 10,
    questionCount: 10,
    hasPastExamCalibration: true,
  },
  {
    slug: "financial-accounting-sample",
    courseCode: "ACCT201",
    title: "Financial Accounting",
    verifiedFormulaCount: 10,
    questionCount: 10,
    hasPastExamCalibration: true,
  },
  {
    slug: "applied-statistics-sample",
    courseCode: "STAT210",
    title: "Applied Statistics",
    verifiedFormulaCount: 12,
    questionCount: 10,
    hasPastExamCalibration: true,
  },
];

function isValidRemoteKit(item: unknown): item is Partial<SampleKitSummary> & { slug: string } {
  return (
    typeof item === "object" &&
    item !== null &&
    typeof (item as { slug?: unknown }).slug === "string"
  );
}

/**
 * Compact 1-tap strip of featured zero-upload Course Survival Kits on the `/` hero.
 * Uses an inline static fallback for instant zero-CLS paint and refreshes live counts via API.
 */
export function FeaturedSampleKits() {
  const { t } = useLanguage();
  const [kits, setKits] = useState<SampleKitSummary[]>(FALLBACK_SAMPLE_KITS);

  useEffect(() => {
    const controller = new AbortController();

    fetch("/api/kits?featured=true", { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) return null;
        return (await res.json()) as { kits?: unknown };
      })
      .then((payload) => {
        if (!payload || !Array.isArray(payload.kits)) return;

        const bySlug = new Map<string, Partial<SampleKitSummary>>();
        for (const entry of payload.kits) {
          if (isValidRemoteKit(entry)) {
            bySlug.set(entry.slug, entry);
          }
        }

        if (bySlug.size === 0) return;

        setKits((prev) =>
          prev.map((fallback) => {
            const live = bySlug.get(fallback.slug);
            if (!live) return fallback;
            return {
              slug: fallback.slug,
              courseCode:
                typeof live.courseCode === "string" && live.courseCode.trim()
                  ? live.courseCode
                  : fallback.courseCode,
              title:
                typeof live.title === "string" && live.title.trim()
                  ? live.title
                  : fallback.title,
              verifiedFormulaCount:
                typeof live.verifiedFormulaCount === "number" &&
                Number.isFinite(live.verifiedFormulaCount)
                  ? live.verifiedFormulaCount
                  : fallback.verifiedFormulaCount,
              questionCount:
                typeof live.questionCount === "number" &&
                Number.isFinite(live.questionCount)
                  ? live.questionCount
                  : fallback.questionCount,
              hasPastExamCalibration:
                typeof live.hasPastExamCalibration === "boolean"
                  ? live.hasPastExamCalibration
                  : fallback.hasPastExamCalibration,
            };
          }),
        );
      })
      .catch(() => {
        // Keep static fallback intact on abort or network failure
      });

    return () => {
      controller.abort();
    };
  }, []);

  return (
    <section
      data-testid="featured-sample-kits"
      className="rounded-2xl border border-[#e2e5dc] bg-[#fafbf9] p-4 sm:p-5 space-y-3"
    >
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5">
        <div className="space-y-0.5">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#e85d2a]">
            <Sparkles size={13} aria-hidden="true" />
            <span>{t.kit.sampleStripEyebrow}</span>
          </div>
          <h2 className="text-sm sm:text-base font-bold text-[#1c211a] tracking-tight">
            {t.kit.sampleStripTitle}
          </h2>
          <p className="text-xs text-[#5d6754] leading-snug">
            {t.kit.sampleStripSubtitle}
          </p>
        </div>
        <span className="self-start sm:self-center inline-flex items-center rounded-full border border-[#e2e5dc] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#1c211a] shrink-0">
          {t.kit.sampleChipZeroUpload}
        </span>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        {kits.map((kit) => (
          <Link
            key={kit.slug}
            href={`/kit/${kit.slug}`}
            data-testid={`sample-kit-chip-${kit.slug}`}
            className="group min-h-[44px] flex flex-col justify-between rounded-xl border border-[#e2e5dc] bg-white p-3 transition-all hover:border-[#e85d2a] hover:bg-[#fff8f4] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e85d2a]"
          >
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-1.5">
                <span className="inline-flex items-center rounded-md bg-[#fafbf9] border border-[#e2e5dc] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#1c211a]">
                  {kit.courseCode}
                </span>
                <ArrowUpRight
                  size={14}
                  className="text-[#5d6754] transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[#e85d2a]"
                  aria-hidden="true"
                />
              </div>
              <p className="text-xs sm:text-sm font-bold text-[#1c211a] leading-snug line-clamp-2">
                {kit.title}
              </p>
            </div>

            <div className="mt-2.5 pt-2 border-t border-[#e2e5dc]/70 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-[#5d6754]">
              <span>
                {t.kit.sampleChipFormulas.replace(
                  "{count}",
                  String(kit.verifiedFormulaCount),
                )}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {t.kit.sampleChipQuestions.replace(
                  "{count}",
                  String(kit.questionCount),
                )}
              </span>
              {kit.hasPastExamCalibration && (
                <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-[#e85d2a]">
                  <CheckCircle2 size={11} aria-hidden="true" />
                  <span>{t.kit.sampleChipCalibrated}</span>
                </span>
              )}
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}
