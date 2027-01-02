"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Search,
  Sparkles,
  Users,
} from "lucide-react";
import { useLanguage } from "@/lib/i18n/context";
import type { VaultDirectoryKit } from "@/lib/kits/kit-service";

interface VaultDirectoryProps {
  initialKits: VaultDirectoryKit[];
}

type LanguageFilter = "all" | "en" | "vi";

function fillTemplate(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    key in values ? String(values[key]) : match,
  );
}

function foldSearchText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase();
}

export function VaultDirectory({ initialKits }: VaultDirectoryProps) {
  const { t, language } = useLanguage();
  const v = t.vault;

  const [query, setQuery] = useState("");
  const [school, setSchool] = useState("all");
  const [languageFilter, setLanguageFilter] = useState<LanguageFilter>("all");
  const [calibratedOnly, setCalibratedOnly] = useState(false);
  const telemetrySentRef = useRef(false);

  useEffect(() => {
    if (telemetrySentRef.current) return;
    telemetrySentRef.current = true;
    try {
      fetch("/api/telemetry", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "growth_funnel",
          event: "vault_page_viewed",
          language,
        }),
        keepalive: true,
      }).catch(() => {});
    } catch {
      // Telemetry is best-effort and must never affect the UI.
    }
  }, [language]);

  const schoolOptions = useMemo(() => {
    const unique = new Set<string>();
    for (const kit of initialKits) {
      if (kit.schoolKey) unique.add(kit.schoolKey);
    }
    return Array.from(unique).sort((a, b) => a.localeCompare(b));
  }, [initialKits]);

  const filteredKits = useMemo(() => {
    const needle = foldSearchText(query.trim());
    return initialKits.filter((kit) => {
      if (school !== "all" && kit.schoolKey !== school) return false;
      if (languageFilter !== "all" && kit.language !== languageFilter) return false;
      if (calibratedOnly && !kit.hasPastExamCalibration) return false;
      if (needle && !kit.searchText.includes(needle)) return false;
      return true;
    });
  }, [initialKits, query, school, languageFilter, calibratedOnly]);

  const hasActiveFilters =
    query.trim().length > 0 ||
    school !== "all" ||
    languageFilter !== "all" ||
    calibratedOnly;

  const resetFilters = () => {
    setQuery("");
    setSchool("all");
    setLanguageFilter("all");
    setCalibratedOnly(false);
  };

  const fieldClass =
    "w-full min-h-[44px] rounded-xl border border-[#e2e5dc] bg-white px-3 py-2 text-sm text-[#1c211a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e85d2a]";

  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#e85d2a]">
          <Sparkles size={13} aria-hidden="true" />
          {v.eyebrow}
        </div>
        <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-[#1c211a] font-[family-name:var(--font-heading)]">
          {v.title}
        </h1>
        <p className="max-w-2xl text-sm sm:text-base text-[#5d6754] leading-relaxed">
          {v.subtitle}
        </p>
      </header>

      <section
        aria-label={v.searchLabel}
        className="rounded-2xl border border-[#e2e5dc] bg-[#fafbf9] p-4 space-y-3"
      >
        <div className="relative">
          <Search
            size={16}
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#81857b]"
          />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={v.searchPlaceholder}
            aria-label={v.searchLabel}
            className={`${fieldClass} pl-9`}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <label className="space-y-1 text-xs font-semibold text-[#5d6754]">
            <span>{v.universityLabel}</span>
            <select
              value={school}
              onChange={(event) => setSchool(event.target.value)}
              className={fieldClass}
            >
              <option value="all">{v.allUniversities}</option>
              {schoolOptions.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1 text-xs font-semibold text-[#5d6754]">
            <span>{v.languageLabel}</span>
            <select
              value={languageFilter}
              onChange={(event) =>
                setLanguageFilter(event.target.value as LanguageFilter)
              }
              className={fieldClass}
            >
              <option value="all">{v.allLanguages}</option>
              <option value="en">{v.languageEn}</option>
              <option value="vi">{v.languageVi}</option>
            </select>
          </label>

          <label className="flex items-center gap-2 self-end min-h-[44px] rounded-xl border border-[#e2e5dc] bg-white px-3 text-sm font-semibold text-[#1c211a] cursor-pointer">
            <input
              type="checkbox"
              checked={calibratedOnly}
              onChange={(event) => setCalibratedOnly(event.target.checked)}
              className="h-4 w-4 accent-[#e85d2a]"
            />
            {v.calibratedToggle}
          </label>
        </div>
      </section>

      <div className="flex items-center justify-between gap-3 text-xs font-semibold text-[#5d6754]">
        <p role="status" aria-live="polite">
          {fillTemplate(v.resultsCount, { count: filteredKits.length })}
        </p>
        {hasActiveFilters ? (
          <button
            type="button"
            onClick={resetFilters}
            className="min-h-[44px] px-2 font-bold text-[#e85d2a] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e85d2a] rounded-md"
          >
            {v.clearFilters}
          </button>
        ) : null}
      </div>

      {filteredKits.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#e2e5dc] bg-white p-8 text-center space-y-1.5">
          <p className="text-sm font-bold text-[#1c211a]">{v.emptyTitle}</p>
          <p className="text-xs text-[#5d6754]">{v.emptyHint}</p>
        </div>
      ) : (
        <ul className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredKits.map((kit) => {
            const courseHref =
              kit.schoolKey && kit.courseKey
                ? `/vault/${kit.schoolKey}/${kit.courseKey}`
                : null;
            return (
              <li
                key={kit.slug}
                className="flex flex-col justify-between gap-4 rounded-2xl border border-[#e2e5dc] bg-white p-5 shadow-xs transition-colors hover:border-[#e85d2a]"
              >
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {kit.courseCode ? (
                      <span className="inline-flex items-center rounded-md border border-[#e2e5dc] bg-[#fafbf9] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#1c211a]">
                        {kit.courseCode}
                      </span>
                    ) : null}
                    {kit.schoolSlug ? (
                      <span className="inline-flex items-center rounded-md bg-[#eef0e9] px-1.5 py-0.5 text-[10px] font-semibold text-[#5d6754]">
                        {kit.schoolSlug}
                      </span>
                    ) : null}
                    <span className="inline-flex items-center rounded-md bg-[#eef0e9] px-1.5 py-0.5 text-[10px] font-semibold uppercase text-[#5d6754]">
                      {kit.language === "vi" ? v.languageVi : v.languageEn}
                    </span>
                    {kit.hasPastExamCalibration ? (
                      <span className="inline-flex items-center gap-1 rounded-md bg-[#fff1ea] px-1.5 py-0.5 text-[10px] font-bold text-[#e85d2a]">
                        <CheckCircle2 size={11} aria-hidden="true" />
                        {v.calibratedBadge}
                      </span>
                    ) : null}
                  </div>

                  <h2 className="text-base font-bold leading-snug text-[#1c211a] font-[family-name:var(--font-heading)]">
                    {kit.title}
                  </h2>

                  <ul className="flex flex-wrap gap-x-3 gap-y-1 text-[11.5px] font-semibold text-[#5d6754]">
                    <li className="inline-flex items-center gap-1">
                      <CheckCircle2 size={12} aria-hidden="true" className="text-[#e85d2a]" />
                      {fillTemplate(v.formulasChip, { count: kit.verifiedFormulaCount })}
                    </li>
                    <li className="inline-flex items-center gap-1">
                      <BookOpen size={12} aria-hidden="true" className="text-[#e85d2a]" />
                      {fillTemplate(v.questionsChip, { count: kit.questionCount })}
                    </li>
                    <li className="inline-flex items-center gap-1">
                      <Users size={12} aria-hidden="true" className="text-[#e85d2a]" />
                      {fillTemplate(v.attemptsChip, { count: kit.attemptCount })}
                    </li>
                  </ul>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    href={`/kit/${kit.slug}`}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#e85d2a] px-4 py-2 text-sm font-bold text-[#18181b] transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e85d2a] focus-visible:ring-offset-2"
                  >
                    {v.launchKit}
                    <ArrowRight size={14} aria-hidden="true" />
                  </Link>
                  {courseHref ? (
                    <Link
                      href={courseHref}
                      className="inline-flex min-h-[44px] items-center rounded-xl border border-[#e2e5dc] bg-white px-3 py-2 text-xs font-bold text-[#1c211a] transition-colors hover:border-[#e85d2a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e85d2a]"
                    >
                      {v.viewCourse}
                    </Link>
                  ) : null}
                  <span className="ml-auto text-[10.5px] font-bold uppercase tracking-wide text-[#81857b]">
                    {v.freeBadge}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
