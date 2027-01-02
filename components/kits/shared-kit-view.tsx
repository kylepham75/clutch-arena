"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileText,
  Lock,
  Play,
  RotateCcw,
  Share2,
  Sparkles,
  Target,
  Upload,
  Users,
  X,
  XCircle,
  Zap,
} from "lucide-react";
import { NoteRenderer } from "@/components/notes/note-renderer";
import { MathText } from "@/components/ui/math-text";
import { Button } from "@/components/ui/button";
import { RunSummary } from "@/components/quiz/run-summary";
import { CoachPanel } from "@/components/workspace/coach-panel";
import { PricingModal } from "@/components/pricing/pricing-modal";
import { exportClutchNotePdf } from "@/lib/notes/export-pdf";
import { copyTextWithFallback } from "@/lib/game/pack-transfer";
import { isPaidTier } from "@/lib/pricing/tiers";
import { useUserTier } from "@/hooks/use-user-tier";
import { useAuth } from "@/lib/auth/context";
import { useLanguage } from "@/lib/i18n/context";
import type { PublishedHandout } from "@/lib/schemas/notes";
import type { QuestionItem, StudyPack } from "@/lib/schemas/question";
import type {
  ExamStylePreset,
  ParsedDocument,
  SourceBlock,
} from "@/lib/schemas/ingestion";
import type { CoachFocus } from "@/lib/schemas/coach";
import type { Attempt, GameState } from "@/lib/game/reducer";

const VISITOR_ID_STORAGE_KEY = "clutch_kit_visitor_id";
const REFERRAL_TARGET = 2;
const LETTERS = ["A", "B", "C", "D"] as const;

export interface KitReferralProgress {
  uniqueReferrals: number;
  target: number;
  unlocked: boolean;
}

export interface PublicCourseKitData {
  id: string;
  slug: string;
  title: string;
  schoolSlug: string | null;
  courseCode: string | null;
  language: "en" | "vi";
  examStylePreset: ExamStylePreset | null;
  visibility: "unlisted" | "vault_pending" | "vault_public";
  handoutNights: PublishedHandout[];
  studyPack: StudyPack;
  hasPastExamCalibration: boolean;
  verifiedFormulaCount: number;
  attemptCount: number;
  scoreHistogram: number[];
  isFeaturedSample: boolean;
  createdAt: string;
  updatedAt: string;
  referralProgress?: KitReferralProgress;
}

function getOrCreateVisitorId(): string {
  if (typeof window === "undefined") return "";
  try {
    const existing = window.localStorage.getItem(VISITOR_ID_STORAGE_KEY);
    if (existing && existing.trim().length > 0) {
      return existing.trim();
    }
    const generated =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `anon-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    window.localStorage.setItem(VISITOR_ID_STORAGE_KEY, generated);
    return generated;
  } catch {
    return `anon-${Date.now().toString(36)}`;
  }
}

function buildCoachDocumentFromKit(kit: PublicCourseKitData): ParsedDocument {
  const sources: SourceBlock[] = [];

  kit.handoutNights.forEach((night, nIdx) => {
    night.sections.forEach((sec, sIdx) => {
      const parts: string[] = [];
      if (sec.coreStatement) parts.push(sec.coreStatement);
      if (sec.overview) parts.push(sec.overview);
      if (sec.groundedBullets && sec.groundedBullets.length > 0) {
        parts.push(...sec.groundedBullets.map((b) => `- ${b.text}`));
      } else if (sec.bulletPoints && sec.bulletPoints.length > 0) {
        parts.push(...sec.bulletPoints.map((b) => `- ${b}`));
      }
      for (const f of sec.formulas ?? []) {
        const varText = (f.variables ?? [])
          .map((v) => `${v.symbol}: ${v.definition}`)
          .join("; ");
        parts.push(
          `${f.name ? `${f.name}: ` : ""}$$${f.latex}$$${varText ? ` (${varText})` : ""}`,
        );
      }
      for (const sub of sec.subSections ?? []) {
        if (sub.heading) parts.push(sub.heading);
        for (const f of sub.formulas ?? []) {
          parts.push(`${f.name ? `${f.name}: ` : ""}$$${f.latex}$$`);
        }
      }

      const text = parts.join("\n").trim();
      if (text.length > 0) {
        sources.push({
          id: `night-${nIdx + 1}-sec-${sec.id || sIdx + 1}`,
          label: `${night.title} · ${sec.titleVi || sec.titleEn}`,
          text: text.slice(0, 8000),
        });
      }
    });
  });

  if (sources.length === 0) {
    const fallbackText = kit.studyPack.questions
      .map((q, idx) => {
        const meta = kit.studyPack.metadata?.[q.id];
        return `Q${idx + 1}: ${q.question}\nRule: ${meta?.rule ?? q.explanation}\nExplanation: ${q.explanation}`;
      })
      .join("\n\n");
    sources.push({
      id: "kit-questions-summary",
      label: kit.title,
      text: (fallbackText || kit.title).slice(0, 12_000),
    });
  }

  const characterCount = sources.reduce((sum, s) => sum + s.text.length, 0);

  return {
    fileName: kit.title.slice(0, 250),
    format: "mixed",
    sources,
    characterCount,
    pageCount: sources.length,
    warnings: [],
  };
}

function buildExplainFocus(
  kit: PublicCourseKitData,
  question: QuestionItem,
  selected: number | null,
): CoachFocus {
  const meta = kit.studyPack.metadata?.[question.id];
  return {
    type: "explain",
    question: question.question.slice(0, 2000),
    options: [
      question.options[0],
      question.options[1],
      question.options[2],
      question.options[3],
    ],
    correctIndex: question.correctIndex,
    selected,
    explanation: question.explanation.slice(0, 2000),
    topic: (meta?.topic || kit.title).slice(0, 120),
    rule: (meta?.rule || question.explanation).slice(0, 500),
    ...(meta?.citation ? { excerpt: meta.citation.slice(0, 1000) } : {}),
  };
}

export function SharedKitView({
  initialKit,
  initialRef,
}: {
  initialKit: PublicCourseKitData;
  initialRef?: string;
}) {
  const { t } = useLanguage();
  const { user, session } = useAuth();
  const { tier } = useUserTier();

  const [activeNightIndex, setActiveNightIndex] = useState(0);
  const [visitorId, setVisitorId] = useState("");
  const [origin, setOrigin] = useState("");

  const [attemptCount, setAttemptCount] = useState<number>(initialKit.attemptCount);
  const [topPercent, setTopPercent] = useState<number | null>(null);
  const [referralProgress, setReferralProgress] = useState<KitReferralProgress>(
    initialKit.referralProgress ?? {
      uniqueReferrals: 0,
      target: REFERRAL_TARGET,
      unlocked: false,
    },
  );
  const [copiedShareLink, setCopiedShareLink] = useState(false);
  const [copyError, setCopyError] = useState(false);

  // Base Quick-Check Drill state
  const questions = initialKit.studyPack.questions;
  const [drillPhase, setDrillPhase] = useState<"idle" | "active" | "finished">("idle");
  const [currentIndex, setCurrentIndex] = useState(0);
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [attempts, setAttempts] = useState<Attempt[]>([]);
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState(0);
  const [isSubmittingAttempt, setIsSubmittingAttempt] = useState(false);
  const [attemptError, setAttemptError] = useState(false);

  // Active-AI / Pricing state
  const [pricingOpen, setPricingOpen] = useState(false);
  const [pricingReason, setPricingReason] = useState<string | null>(null);
  const [coachOpen, setCoachOpen] = useState(false);
  const [coachFocus, setCoachFocus] = useState<CoachFocus | null>(null);

  useEffect(() => {
    setVisitorId(getOrCreateVisitorId());
    if (typeof window !== "undefined") {
      setOrigin(window.location.origin);
    }
  }, []);

  const sharerToken = user?.id ?? visitorId;

  // Hydrate live attemptCount & caller's referral progress on mount
  useEffect(() => {
    if (!sharerToken) return;
    if (initialKit.isFeaturedSample && !user && !visitorId) return;

    let cancelled = false;
    const headers: Record<string, string> = {
      "x-kit-sharer-token": sharerToken,
    };
    if (session?.access_token) {
      headers.Authorization = `Bearer ${session.access_token}`;
    }

    fetch(
      `/api/kits/${encodeURIComponent(initialKit.slug)}?sharer=${encodeURIComponent(sharerToken)}`,
      {
        method: "GET",
        cache: "no-store",
        ...(Object.keys(headers).length > 0 ? { headers } : {}),
      },
    )
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          data: {
            kit?: {
              attemptCount?: number;
              referralProgress?: KitReferralProgress;
            };
          } | null,
        ) => {
          if (cancelled || !data?.kit) return;
          if (typeof data.kit.attemptCount === "number") {
            setAttemptCount(data.kit.attemptCount);
          }
          if (data.kit.referralProgress) {
            setReferralProgress(data.kit.referralProgress);
          }
        },
      )
      .catch(() => {
        // Ignore silent hydration error; initial SSR kit remains intact
      });

    return () => {
      cancelled = true;
    };
  }, [
    sharerToken,
    initialKit.slug,
    initialKit.isFeaturedSample,
    user,
    visitorId,
    session?.access_token,
  ]);

  const shareUrl = useMemo(() => {
    const base = origin ? `${origin}/kit/${initialKit.slug}` : `/kit/${initialKit.slug}`;
    return sharerToken ? `${base}?ref=${encodeURIComponent(sharerToken)}` : base;
  }, [origin, initialKit.slug, sharerToken]);

  const activeNight =
    initialKit.handoutNights[activeNightIndex] ??
    initialKit.handoutNights[0] ??
    null;

  const isPaid = isPaidTier(tier);
  const activeQuestion = questions[currentIndex] ?? null;
  const coachDocument = useMemo(() => buildCoachDocumentFromKit(initialKit), [initialKit]);

  const handleCopyShareLink = useCallback(async () => {
    setCopyError(false);
    const ok = await copyTextWithFallback(shareUrl);
    if (ok) {
      setCopiedShareLink(true);
      setTimeout(() => setCopiedShareLink(false), 2_000);
    } else {
      setCopyError(true);
    }
  }, [shareUrl]);

  const handleStartDrill = useCallback(() => {
    setDrillPhase("active");
    setCurrentIndex(0);
    setSelectedOption(null);
    setAttempts([]);
    setScore(0);
    setStreak(0);
    setBestStreak(0);
    setTopPercent(null);
    setAttemptError(false);
  }, []);

  const handleSelectOption = useCallback(
    (optionIndex: number) => {
      if (!activeQuestion || selectedOption !== null) return;
      const isCorrect = optionIndex === activeQuestion.correctIndex;
      const nextStreak = isCorrect ? streak + 1 : 0;
      const earnedPoints = isCorrect ? 100 + streak * 20 : 0;

      setSelectedOption(optionIndex);
      setStreak(nextStreak);
      setBestStreak((prev) => Math.max(prev, nextStreak));
      setScore((prev) => prev + earnedPoints);
      setAttempts((prev) => [
        ...prev,
        {
          id: activeQuestion.id,
          variant: false,
          selected: optionIndex,
          correct: isCorrect,
          points: earnedPoints,
        },
      ]);
    },
    [activeQuestion, selectedOption, streak],
  );

  const handleAdvanceDrill = useCallback(async () => {
    if (selectedOption === null) return;

    if (currentIndex + 1 < questions.length) {
      setCurrentIndex((prev) => prev + 1);
      setSelectedOption(null);
      return;
    }

    setDrillPhase("finished");
    setIsSubmittingAttempt(true);
    setAttemptError(false);

    const correctCount = attempts.filter((a) => a.correct).length;
    const scorePct =
      questions.length > 0
        ? Math.round((correctCount / questions.length) * 100)
        : 0;

    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (session?.access_token) {
        headers.Authorization = `Bearer ${session.access_token}`;
      }

      const res = await fetch(
        `/api/kits/${encodeURIComponent(initialKit.slug)}/attempt`,
        {
          method: "POST",
          headers,
          body: JSON.stringify({
            scorePct,
            ...(initialRef ? { ref: initialRef } : {}),
            ...(visitorId ? { visitorId } : {}),
          }),
        },
      );

      if (!res.ok) {
        setAttemptError(true);
        return;
      }

      const data = (await res.json().catch(() => null)) as {
        attemptCount?: number;
        topPercent?: number;
        referralProgress?: KitReferralProgress | null;
      } | null;

      if (typeof data?.attemptCount === "number") {
        setAttemptCount(data.attemptCount);
      }
      if (typeof data?.topPercent === "number") {
        setTopPercent(data.topPercent);
      }
      if (
        data?.referralProgress &&
        (!initialRef || initialRef === sharerToken)
      ) {
        setReferralProgress(data.referralProgress);
      }
    } catch {
      setAttemptError(true);
    } finally {
      setIsSubmittingAttempt(false);
    }
  }, [
    selectedOption,
    currentIndex,
    questions.length,
    attempts,
    session?.access_token,
    initialKit.slug,
    initialRef,
    visitorId,
    sharerToken,
  ]);

  const handleOpenExplainSteps = useCallback(() => {
    const targetQuestion =
      drillPhase === "active" && activeQuestion ? activeQuestion : questions[0];
    if (!targetQuestion) return;
    const chosen = drillPhase === "active" ? selectedOption : null;
    setCoachFocus(buildExplainFocus(initialKit, targetQuestion, chosen));
    setCoachOpen(true);
  }, [drillPhase, activeQuestion, questions, selectedOption, initialKit]);

  const handleDebriefCoach = useCallback(() => {
    const concepts = questions.slice(0, 30).map((q) => {
      const meta = initialKit.studyPack.metadata?.[q.id];
      const attempt = attempts.find((a) => a.id === q.id);
      const status: "needs-review" | "correct" =
        attempt && attempt.correct ? "correct" : "needs-review";
      return {
        topic: (meta?.topic || initialKit.title).slice(0, 120),
        rule: (meta?.rule || q.explanation).slice(0, 500),
        status,
        ...(meta?.citation ? { excerpt: meta.citation.slice(0, 1000) } : {}),
      };
    });
    const correctNum = attempts.filter((a) => a.correct).length;
    setCoachFocus({
      type: "debrief",
      packTitle: initialKit.title.slice(0, 200),
      score,
      correct: correctNum,
      total: questions.length,
      bestStreak,
      livesLeft: 3,
      concepts,
    });
    setCoachOpen(true);
  }, [attempts, bestStreak, initialKit.studyPack.metadata, initialKit.title, questions, score]);

  const handleExportCleanPdf = useCallback(() => {
    if (!isPaid) {
      setPricingReason(t.notes.pricingInitialReason);
      setPricingOpen(true);
      return;
    }
    if (!activeNight) return;
    exportClutchNotePdf(activeNight, {
      watermarkMode: "clean",
      tier,
    });
  }, [isPaid, activeNight, tier, t.notes.pricingInitialReason]);

  const handleExportQrPdf = useCallback(() => {
    if (!referralProgress.unlocked || !activeNight) return;
    const qrShareUrl = origin
      ? `${origin}/kit/${initialKit.slug}?ref=pdf`
      : `/kit/${initialKit.slug}?ref=pdf`;
    exportClutchNotePdf(activeNight, {
      watermarkMode: "referral_qr",
      kitShareUrl: qrShareUrl,
      qrLabel: t.kit.qrPdfFooterLabel,
    });
  }, [
    referralProgress.unlocked,
    activeNight,
    origin,
    initialKit.slug,
    t.kit.qrPdfFooterLabel,
  ]);

  const summaryGameState: GameState = useMemo(() => {
    const missed: string[] = [];
    const mastery: Record<string, number> = {};
    for (const a of attempts) {
      if (a.correct) {
        mastery[a.id] = 2;
      } else {
        missed.push(a.id);
        mastery[a.id] = 0;
      }
    }
    return {
      phase: "finished",
      questions,
      queue: questions.map((q) => ({ id: q.id, variant: false, review: false })),
      index: questions.length,
      lives: 3,
      score,
      streak,
      bestStreak,
      deadline: 0,
      unlockAt: 0,
      pausedRemaining: 0,
      attempts,
      missed,
      mastery,
      mode: "exact",
      untimed: true,
      noLives: true,
    };
  }, [attempts, bestStreak, questions, score, streak]);

  const completedCount = attempts.length;
  const correctCount = attempts.filter((a) => a.correct).length;
  const referralPct = Math.min(
    100,
    Math.round((referralProgress.uniqueReferrals / Math.max(1, referralProgress.target)) * 100),
  );

  return (
    <div className="min-h-screen bg-[#fafbf9] text-[#1c211a]">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 sm:py-10 space-y-6">
        {/* Top Brand Bar */}
        <header className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-sm font-extrabold tracking-tight text-[#1c211a] hover:text-[#e85d2a] transition-colors"
          >
            <span className="w-7 h-7 rounded-lg bg-[#e85d2a] text-white inline-flex items-center justify-center font-black text-sm">
              C
            </span>
            <span>{t.headings.eyebrow}</span>
          </Link>

          <Link
            href="/"
            data-testid="kit-upload-own-cta"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#dce1d5] bg-white hover:bg-[#f4f6f1] text-xs font-bold text-[#1c211a] transition-colors shadow-2xs"
          >
            <Upload size={14} className="text-[#e85d2a]" aria-hidden="true" />
            <span>{t.kit.uploadOwnCta}</span>
          </Link>
        </header>

        {/* Course Kit Hero Card */}
        <section className="rounded-2xl border border-[#e2e5dc] bg-white p-5 sm:p-7 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            {initialKit.isFeaturedSample && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#eef0e9] text-[#4c5745] text-[11px] font-bold">
                <BookOpen size={12} aria-hidden="true" />
                <span>{t.kit.featuredBadge}</span>
              </span>
            )}
            {initialKit.courseCode && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#1c211a] text-white text-[11px] font-bold">
                <span>
                  {t.kit.courseCodeLabel}: {initialKit.courseCode}
                </span>
              </span>
            )}
            {initialKit.hasPastExamCalibration && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-50 border border-amber-300 text-amber-900 text-[11px] font-bold">
                <Target size={12} className="text-amber-700" aria-hidden="true" />
                <span>{t.kit.pastExamCalibratedBadge}</span>
              </span>
            )}
          </div>

          <div className="space-y-1.5">
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#1c211a]">
              {initialKit.title}
            </h1>
            <p className="text-sm text-[#5d6754]">
              {t.kit.freeBannerTitle} — {t.kit.freeBannerDesc}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <span className="px-3 py-1 rounded-lg bg-[#f7f8f4] border border-[#e2e5dc] text-xs font-semibold text-[#1c211a]">
              {t.kit.formulasCount.replace("{count}", String(initialKit.verifiedFormulaCount))}
            </span>
            <span className="px-3 py-1 rounded-lg bg-[#f7f8f4] border border-[#e2e5dc] text-xs font-semibold text-[#1c211a]">
              {t.kit.questionsCount.replace("{count}", String(questions.length))}
            </span>
            <span className="px-3 py-1 rounded-lg bg-[#f7f8f4] border border-[#e2e5dc] text-xs font-semibold text-[#5d6754]">
              {t.kit.attemptsCount.replace("{count}", String(attemptCount))}
            </span>
          </div>
        </section>

        {/* 2-Classmate Referral Unlock + Metered Active-AI / PDF Export Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* 2-Classmate Share Progress Card */}
          <section
            data-testid="kit-referral-card"
            className="rounded-2xl border border-[#e2e5dc] bg-white p-5 shadow-xs space-y-3.5"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <h2 className="text-sm sm:text-base font-extrabold text-[#1c211a] flex items-center gap-2">
                  <Users size={16} className="text-[#e85d2a]" aria-hidden="true" />
                  <span>{t.kit.referralCardTitle}</span>
                </h2>
                <p className="text-xs text-[#5d6754] leading-relaxed">
                  {referralProgress.unlocked
                    ? t.kit.referralUnlockedDesc
                    : t.kit.referralCardDesc}
                </p>
              </div>
              <span
                data-testid="kit-referral-progress"
                className={`shrink-0 px-2.5 py-1 rounded-full text-xs font-bold border ${
                  referralProgress.unlocked
                    ? "bg-emerald-50 border-emerald-300 text-emerald-800"
                    : "bg-[#fff8f5] border-[#fbd5c5] text-[#b83d10]"
                }`}
              >
                {referralProgress.unlocked
                  ? t.kit.referralUnlockedBadge
                  : `${referralProgress.uniqueReferrals}/${referralProgress.target}`}
              </span>
            </div>

            <div className="space-y-1.5">
              <div className="h-2 w-full rounded-full bg-[#eef0e9] overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    referralProgress.unlocked ? "bg-emerald-600" : "bg-[#e85d2a]"
                  }`}
                  style={{ width: `${referralPct}%` }}
                />
              </div>
              <p className="text-[11.5px] font-semibold text-[#5d6754]">
                {t.kit.referralProgressLabel
                  .replace("{count}", String(referralProgress.uniqueReferrals))
                  .replace("{target}", String(referralProgress.target))}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                readOnly
                aria-label={t.kit.referralLinkAria}
                value={shareUrl}
                onFocus={(e) => e.currentTarget.select()}
                className="flex-1 min-w-[180px] px-3 py-1.5 rounded-lg border border-[#dce1d5] bg-[#fafbf9] text-xs font-mono text-[#1c211a]"
              />
              <Button
                type="button"
                size="sm"
                variant="dark"
                onClick={handleCopyShareLink}
              >
                {copiedShareLink ? (
                  <Check size={14} aria-hidden="true" />
                ) : (
                  <Copy size={14} aria-hidden="true" />
                )}
                <span>
                  {copiedShareLink ? t.kit.referralCopiedBtn : t.kit.referralCopyLinkBtn}
                </span>
              </Button>
            </div>

            {copyError && (
              <p className="text-xs text-amber-800" role="alert">
                {t.kit.referralCopyError}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <Button
                type="button"
                size="sm"
                data-testid="kit-export-qr-pdf"
                disabled={!referralProgress.unlocked || !activeNight}
                onClick={handleExportQrPdf}
                className={
                  referralProgress.unlocked
                    ? "bg-emerald-700 hover:bg-emerald-800 text-white font-bold"
                    : "bg-[#eef0e9] text-[#5d6754] cursor-not-allowed"
                }
              >
                {referralProgress.unlocked ? (
                  <Download size={14} aria-hidden="true" />
                ) : (
                  <Lock size={14} aria-hidden="true" />
                )}
                <span>
                  {referralProgress.unlocked
                    ? t.kit.exportQrPdfBtn
                    : t.kit.exportQrPdfLockedBtn
                        .replace("{count}", String(referralProgress.uniqueReferrals))
                        .replace("{target}", String(referralProgress.target))}
                </span>
              </Button>

              <Button
                type="button"
                size="sm"
                variant="outline"
                data-testid="kit-export-clean-pdf"
                disabled={!activeNight}
                onClick={handleExportCleanPdf}
                className="border-[#dce1d5] bg-white hover:bg-[#f7f8f4] text-[#1c211a] font-bold"
              >
                {isPaid ? (
                  <FileText size={14} className="text-[#e85d2a]" aria-hidden="true" />
                ) : (
                  <Lock size={13} className="text-amber-700" aria-hidden="true" />
                )}
                <span>{t.kit.exportCleanPdfBtn}</span>
                {!isPaid && (
                  <span className="ml-1 px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 text-[10px] font-black">
                    {t.kit.exportCleanPdfProTag}
                  </span>
                )}
              </Button>
            </div>
          </section>

          {/* Metered Active-AI & Upgrade CTAs */}
          <section className="rounded-2xl border border-[#e2e5dc] bg-white p-5 shadow-xs flex flex-col justify-between space-y-4">
            <div className="space-y-1">
              <h2 className="text-sm sm:text-base font-extrabold text-[#1c211a] flex items-center gap-2">
                <Sparkles size={16} className="text-[#e85d2a]" aria-hidden="true" />
                <span>{t.kit.activeAiActionsTitle}</span>
              </h2>
              <p className="text-xs text-[#5d6754] leading-relaxed">
                {t.kit.activeAiActionsDesc}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {isPaid ? (
                <Link
                  href={`/?remix=${encodeURIComponent(initialKit.slug)}`}
                  data-testid="kit-remix-btn"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#e85d2a] hover:bg-[#d14f20] text-white text-xs font-bold transition-colors shadow-2xs"
                >
                  <Zap size={14} aria-hidden="true" />
                  <span>{t.kit.remixBtn}</span>
                </Link>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  data-testid="kit-remix-btn"
                  onClick={() => {
                    setPricingReason(t.notes.pricingInitialReason);
                    setPricingOpen(true);
                  }}
                  className="bg-[#e85d2a] hover:bg-[#d14f20] text-white text-xs font-bold"
                >
                  <Zap size={14} aria-hidden="true" />
                  <span>{t.kit.remixBtn}</span>
                </Button>
              )}

              {drillPhase !== "active" && questions.length > 0 && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  data-testid="kit-explain-steps"
                  onClick={handleOpenExplainSteps}
                  className="border-[#dce1d5] bg-white hover:bg-[#f7f8f4] text-[#1c211a] text-xs font-bold"
                >
                  <Sparkles size={14} className="text-[#e85d2a]" aria-hidden="true" />
                  <span>{t.kit.explainStepsBtn}</span>
                </Button>
              )}

              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handleCopyShareLink}
                className="border-[#dce1d5] bg-white hover:bg-[#f7f8f4] text-[#1c211a] text-xs font-semibold"
              >
                <Share2 size={14} aria-hidden="true" />
                <span>{t.kit.referralCopyLinkBtn}</span>
              </Button>
            </div>
          </section>
        </div>

        {/* Inline AI Coach Drawer (Metered under Coach AI) */}
        {coachOpen && (
          <section className="rounded-2xl border border-[#fbd5c5] bg-white p-4 shadow-sm space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-[#b83d10]">
                {t.nav.coachInlineTitle}
              </span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setCoachOpen(false)}
              >
                <X size={14} aria-hidden="true" />
                <span>{t.kit.closeCoachBtn}</span>
              </Button>
            </div>
            <CoachPanel
              document={coachDocument}
              activeFocus={coachFocus}
              onClearFocus={() => setCoachFocus(null)}
              onOpenPricing={(reason) => {
                setPricingReason(reason ?? null);
                setPricingOpen(true);
              }}
              onBackToQuiz={() => setCoachOpen(false)}
              backToQuizLabel={t.kit.closeCoachBtn}
            />
          </section>
        )}

        {/* Base Quick-Check Drill Section */}
        <section className="rounded-2xl border border-[#e2e5dc] bg-white p-5 sm:p-7 shadow-xs space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg sm:text-xl font-extrabold text-[#1c211a]">
                {t.kit.tabDrill}
              </h2>
              <p className="text-xs sm:text-sm text-[#5d6754]">
                {t.kit.drillStartDesc.replace("{count}", String(questions.length))}
              </p>
            </div>
            {drillPhase === "active" && (
              <span className="px-3 py-1 rounded-full bg-[#eef0e9] text-xs font-bold text-[#1c211a]">
                {t.kit.drillScoreLabel
                  .replace("{correct}", String(correctCount))
                  .replace("{answered}", String(completedCount))}
              </span>
            )}
          </div>

          {questions.length === 0 ? (
            <p className="text-sm text-[#5d6754]">{t.kit.drillEmpty}</p>
          ) : drillPhase === "idle" ? (
            <div className="rounded-xl border border-[#e2e5dc] bg-[#fafbf9] p-5 flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="font-bold text-[#1c211a]">{t.kit.drillStartTitle}</div>
                <p className="text-xs text-[#5d6754]">
                  {t.kit.questionsCount.replace("{count}", String(questions.length))} ·{" "}
                  {t.run.untimedNoLivesDefault}
                </p>
              </div>
              <Button
                type="button"
                data-testid="kit-drill-start"
                onClick={handleStartDrill}
                className="bg-[#e85d2a] hover:bg-[#d14f20] text-white font-bold"
              >
                <Play size={15} aria-hidden="true" />
                <span>{t.kit.drillStartBtn}</span>
              </Button>
            </div>
          ) : drillPhase === "active" && activeQuestion ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-[#5d6754]">
                <span>
                  {t.kit.drillQuestionOf
                    .replace("{current}", String(currentIndex + 1))
                    .replace("{total}", String(questions.length))}
                </span>
                {initialKit.studyPack.metadata?.[activeQuestion.id]?.isPastExamClone && (
                  <span className="px-2 py-0.5 rounded-full bg-amber-50 border border-amber-300 text-amber-900 text-[11px]">
                    {t.run.pastExamCloneBadge}
                  </span>
                )}
              </div>

              <div className="text-base sm:text-lg font-bold text-[#1c211a] leading-relaxed">
                <MathText content={activeQuestion.question} />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {activeQuestion.options.map((opt, oIdx) => {
                  const isAnswered = selectedOption !== null;
                  const isSelected = selectedOption === oIdx;
                  const isCorrectOption = oIdx === activeQuestion.correctIndex;

                  let cardStyle =
                    "border-[#dce1d5] bg-[#fafbf9] hover:border-[#e85d2a] text-[#1c211a]";
                  if (isAnswered) {
                    if (isCorrectOption) {
                      cardStyle =
                        "border-emerald-500 bg-emerald-50 text-emerald-950";
                    } else if (isSelected) {
                      cardStyle = "border-rose-400 bg-rose-50 text-rose-950";
                    } else {
                      cardStyle = "border-[#e2e5dc] bg-white text-[#5d6754] opacity-75";
                    }
                  }

                  return (
                    <button
                      key={oIdx}
                      type="button"
                      disabled={isAnswered}
                      onClick={() => handleSelectOption(oIdx)}
                      className={`text-left rounded-xl border p-3.5 text-sm font-medium transition-colors flex items-start gap-2.5 cursor-pointer disabled:cursor-default ${cardStyle}`}
                    >
                      <span className="w-6 h-6 rounded-md bg-white border border-[#dce1d5] text-xs font-bold inline-flex items-center justify-center shrink-0">
                        {LETTERS[oIdx]}
                      </span>
                      <span className="flex-1 leading-snug">
                        <MathText content={opt} inline />
                      </span>
                    </button>
                  );
                })}
              </div>

              {selectedOption !== null && (
                <div className="rounded-xl border border-[#e2e5dc] bg-[#fafbf9] p-4 space-y-3">
                  <div className="flex items-center gap-2 font-bold text-sm">
                    {selectedOption === activeQuestion.correctIndex ? (
                      <>
                        <CheckCircle2
                          size={18}
                          className="text-emerald-600 shrink-0"
                          aria-hidden="true"
                        />
                        <span className="text-emerald-800">{t.kit.drillCorrect}</span>
                      </>
                    ) : (
                      <>
                        <XCircle
                          size={18}
                          className="text-rose-600 shrink-0"
                          aria-hidden="true"
                        />
                        <span className="text-rose-800">{t.kit.drillIncorrect}</span>
                      </>
                    )}
                  </div>

                  <div className="text-sm text-[#1c211a] leading-relaxed">
                    <span className="font-bold mr-1">{t.kit.explanationLabel}:</span>
                    <MathText content={activeQuestion.explanation} inline />
                  </div>

                  {initialKit.studyPack.metadata?.[activeQuestion.id]?.citation && (
                    <div className="text-xs text-[#5d6754]">
                      <span className="font-semibold">{t.kit.citationLabel}: </span>
                      {initialKit.studyPack.metadata[activeQuestion.id].citation}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      data-testid="kit-explain-steps"
                      onClick={handleOpenExplainSteps}
                      className="border-[#dce1d5] bg-white hover:bg-[#f7f8f4] text-[#1c211a] font-bold"
                    >
                      <Sparkles
                        size={14}
                        className="text-[#e85d2a]"
                        aria-hidden="true"
                      />
                      <span>{t.kit.explainStepsBtn}</span>
                    </Button>

                    <Button
                      type="button"
                      size="sm"
                      onClick={handleAdvanceDrill}
                      className="bg-[#1c211a] hover:bg-[#2d352a] text-white font-bold"
                    >
                      <span>
                        {currentIndex + 1 < questions.length
                          ? t.kit.drillNextBtn
                          : t.kit.drillFinishBtn}
                      </span>
                      <ArrowRight size={14} aria-hidden="true" />
                    </Button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {isSubmittingAttempt && (
                <p className="text-xs font-semibold text-[#5d6754]">
                  {t.kit.submittingAttempt}
                </p>
              )}
              {attemptError && (
                <p className="text-xs text-amber-800" role="alert">
                  {t.kit.attemptError}
                </p>
              )}

              <RunSummary
                state={summaryGameState}
                pack={initialKit.studyPack}
                onRestart={handleStartDrill}
                onDebriefCoach={handleDebriefCoach}
                onExportCheatSheet={
                  referralProgress.unlocked
                    ? handleExportQrPdf
                    : handleExportCleanPdf
                }
                kitPercentile={
                  topPercent !== null && attemptCount > 0
                    ? { attemptCount, topPercent }
                    : undefined
                }
              />

              <div className="flex justify-center">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleStartDrill}
                >
                  <RotateCcw size={14} aria-hidden="true" />
                  <span>{t.kit.drillRestartBtn}</span>
                </Button>
              </div>
            </div>
          )}
        </section>

        {/* Static Nights 1-3 Survival Sheets ($0 AI cost) */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg sm:text-xl font-extrabold text-[#1c211a]">
              {t.kit.tabSheets}
            </h2>
            {initialKit.handoutNights.length > 0 && (
              <div
                className="flex flex-wrap items-center gap-2"
                role="tablist"
                aria-label={t.kit.tabSheets}
              >
                {initialKit.handoutNights.map((night, idx) => {
                  const isActive = idx === activeNightIndex;
                  return (
                    <button
                      key={night.id || idx}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      data-testid={`kit-night-tab-${idx}`}
                      onClick={() => setActiveNightIndex(idx)}
                      className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                        isActive
                          ? "bg-[#1c211a] text-white border-[#1c211a]"
                          : "bg-white text-[#4c5745] border-[#dce1d5] hover:bg-[#f4f6f1]"
                      }`}
                    >
                      {t.kit.nightTabLabel.replace("{n}", String(idx + 1))}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {activeNight ? (
            <NoteRenderer
              note={activeNight}
              onReset={() => setActiveNightIndex(0)}
              canExportPdf={isPaid}
              onUpgradeClick={() => {
                setPricingReason(t.notes.pricingInitialReason);
                setPricingOpen(true);
              }}
            />
          ) : (
            <div className="rounded-2xl border border-[#e2e5dc] bg-white p-6 text-center space-y-1.5">
              <h3 className="text-base font-bold text-[#1c211a]">
                {t.kit.noSheetsTitle}
              </h3>
              <p className="text-xs text-[#5d6754]">{t.kit.noSheetsDesc}</p>
            </div>
          )}
        </section>
      </div>

      <PricingModal
        open={pricingOpen}
        onClose={() => setPricingOpen(false)}
        initialReason={pricingReason}
      />
    </div>
  );
}
