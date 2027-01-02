"use client";

import { useEffect, useState } from "react";
import {
  Check,
  Copy,
  FileJson,
  FileSpreadsheet,
  FileText,
  Layers,
  Link2,
  Printer,
  Zap,
  AlertTriangle,
  ExternalLink,
  Sparkles,
} from "lucide-react";
import type { StudyPack } from "@/lib/schemas/question";
import type { PublishedHandout } from "@/lib/schemas/notes";
import {
  LONG_LINK_THRESHOLD,
  buildShareUrl,
  copyTextWithFallback,
  downloadTextFile,
  encodePackForShare,
  packToAnki,
  packToCsv,
  packToJson,
  packToMarkdown,
  packToQuizlet,
  printStudyGuide,
  slugify,
} from "@/lib/game/pack-transfer";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/lib/i18n/context";
import { useAuth } from "@/lib/auth/context";

export function PackShareDialog({
  open,
  onOpenChange,
  pack,
  missedIds,
  handoutNights,
  initialKitSlug,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  pack: StudyPack;
  missedIds?: string[];
  handoutNights?: PublishedHandout[];
  initialKitSlug?: string;
}) {
  const { language, t } = useLanguage();
  const { session } = useAuth();
  const [link, setLink] = useState<string | null>(null);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [copiedMd, setCopiedMd] = useState(false);
  const [scope, setScope] = useState<"all" | "missed">("all");
  const [kitSlug, setKitSlug] = useState<string | null>(initialKitSlug ?? null);
  const [isCreatingKit, setIsCreatingKit] = useState(false);
  const [kitError, setKitError] = useState<string | null>(null);
  const [kitCopied, setKitCopied] = useState(false);

  const hasMissed = Boolean(missedIds && missedIds.length > 0);
  const activeIds = scope === "missed" && hasMissed ? missedIds : undefined;
  const count = activeIds ? activeIds.length : pack.questions.length;
  const suffix = scope === "missed" && hasMissed ? "missed" : "deck";

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLink(null);
    setLinkError(null);
    setCopied(false);
    setCopiedMd(false);
    setScope("all");
    setKitSlug(initialKitSlug ?? null);
    setKitError(null);
    setKitCopied(false);
    encodePackForShare(pack)
      .then((token) => {
        if (!cancelled) setLink(buildShareUrl(window.location.origin, token));
      })
      .catch(() => {
        if (!cancelled) setLinkError(t.share.linkErrorBuild);
      });
    return () => {
      cancelled = true;
    };
  }, [open, pack, initialKitSlug, t.share.linkErrorBuild]);

  const kitUrl =
    kitSlug && typeof window !== "undefined"
      ? `${window.location.origin}/kit/${kitSlug}`
      : kitSlug
        ? `/kit/${kitSlug}`
        : null;

  const generateKitLink = async () => {
    if (isCreatingKit) return;
    setIsCreatingKit(true);
    setKitError(null);
    try {
      const hasPastExamCalibration = Object.values(pack.metadata || {}).some((m) =>
        Boolean(m?.isPastExamClone),
      );
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (session?.access_token) {
        headers.Authorization = `Bearer ${session.access_token}`;
      }
      const res = await fetch("/api/kits", {
        method: "POST",
        headers,
        body: JSON.stringify({
          title: pack.title,
          language,
          handoutNights: handoutNights ?? [],
          studyPack: pack,
          hasPastExamCalibration,
        }),
      });
      if (!res.ok) {
        if (res.status === 401 || res.status === 403) {
          setKitError(t.share.kitAuthError);
        } else if (res.status === 413) {
          setKitError(t.share.kitPayloadTooLargeError);
        } else {
          setKitError(t.share.kitGenericError);
        }
        return;
      }
      const data = (await res.json().catch(() => null)) as { slug?: string } | null;
      if (data?.slug) {
        setKitSlug(data.slug);
      } else {
        setKitError(t.share.kitGenericError);
      }
    } catch {
      setKitError(t.share.kitGenericError);
    } finally {
      setIsCreatingKit(false);
    }
  };

  const copyKitLink = async () => {
    if (!kitUrl) return;
    const ok = await copyTextWithFallback(kitUrl);
    if (ok) {
      setKitCopied(true);
      setTimeout(() => setKitCopied(false), 2_000);
    } else {
      setKitError(t.share.clipboardBlockedLink);
    }
  };

  const copyLink = async () => {
    if (!link) return;
    const ok = await copyTextWithFallback(link);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2_000);
    } else {
      setLinkError(t.share.clipboardBlockedLink);
    }
  };

  const copyMarkdown = async () => {
    const md = packToMarkdown(pack, activeIds);
    const ok = await copyTextWithFallback(md);
    if (ok) {
      setCopiedMd(true);
      setTimeout(() => setCopiedMd(false), 2_000);
    } else {
      setLinkError(t.share.clipboardBlockedMd);
    }
  };

  const base = slugify(pack.title);

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={t.share.title}
      description={`${pack.title} · ${count} ${t.share.conceptsSelected}`}
    >
      <div className="share-dialog">
        <section
          className="share-section rounded-xl border border-[#fbd5c5] bg-[#fff8f5] p-3.5 space-y-2"
          data-testid="share-kit-link-section"
        >
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="field-label flex items-center gap-1.5 text-[#b83d10]">
              <Sparkles size={13} aria-hidden="true" />
              {t.share.kitLinkTitle}
            </span>
          </div>
          <p className="text-xs text-[#5d6754] leading-relaxed">
            {t.share.kitLinkDesc}
          </p>
          {kitUrl ? (
            <div className="share-link-row">
              <Link2 size={16} aria-hidden="true" />
              <input
                readOnly
                aria-label={t.share.kitLinkAria}
                className="text-input share-link-input"
                value={kitUrl}
                onFocus={(e) => e.currentTarget.select()}
              />
              <Button size="sm" variant="dark" onClick={copyKitLink}>
                {kitCopied ? <Check size={14} /> : <Copy size={14} />}
                {kitCopied ? t.share.copiedBtn : t.share.copyBtn}
              </Button>
              <a
                href={`/kit/${kitSlug}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#dce1d5] bg-white text-xs font-semibold text-[#1c211a] hover:bg-[#f7f8f4] transition-colors"
              >
                <ExternalLink size={13} aria-hidden="true" />
                <span>{t.share.kitOpenBtn}</span>
              </a>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                onClick={generateKitLink}
                disabled={isCreatingKit}
                className="bg-[#e85d2a] hover:bg-[#d14f20] text-white font-semibold"
                data-testid="share-generate-kit-link-btn"
              >
                <Link2 size={14} aria-hidden="true" />
                <span>
                  {isCreatingKit ? t.share.kitGeneratingBtn : t.share.kitGenerateBtn}
                </span>
              </Button>
            </div>
          )}
          {kitError && (
            <p className="share-warning" role="alert">
              <AlertTriangle size={14} />
              {kitError}
            </p>
          )}
        </section>

        {hasMissed && (
          <section className="share-section">
            <span className="field-label">{t.share.exportScope}</span>
            <div className="export-scope-toggle">
              <button
                type="button"
                className={`export-scope-btn ${scope === "all" ? "active" : ""}`}
                onClick={() => setScope("all")}
              >
                {t.share.allConcepts} ({pack.questions.length})
              </button>
              <button
                type="button"
                className={`export-scope-btn ${scope === "missed" ? "active" : ""}`}
                onClick={() => setScope("missed")}
              >
                {t.share.missedOnly} ({missedIds?.length})
              </button>
            </div>
          </section>
        )}

        <section className="share-section">
          <div className="flex items-center justify-between mb-1.5">
            <span className="field-label">{t.share.exportFormats}</span>
            <button
              type="button"
              className="text-xs text-stone-400 hover:text-stone-200 inline-flex items-center gap-1 transition-colors"
              onClick={copyMarkdown}
            >
              {copiedMd ? <Check size={12} className="text-emerald-400" /> : <Copy size={12} />}
              <span>{copiedMd ? t.share.copiedMarkdown : t.share.copyMarkdown}</span>
            </button>
          </div>

          <div className="export-grid">
            <button
              type="button"
              className="export-option"
              onClick={() => printStudyGuide(pack, activeIds)}
              title={t.share.printableGuideTooltip}
            >
              <Printer size={20} className="text-emerald-400" />
              <strong>{t.share.printableGuideTitle}</strong>
              <span>{t.share.printableGuideDesc}</span>
            </button>

            <button
              type="button"
              className="export-option"
              onClick={() =>
                downloadTextFile(`${base}-${suffix}.md`, packToMarkdown(pack, activeIds), "text/markdown")
              }
              title={t.share.markdownTooltip}
            >
              <FileText size={20} className="text-blue-400" />
              <strong>{t.share.markdownTitle}</strong>
              <span>{t.share.markdownDesc}</span>
            </button>

            <button
              type="button"
              className="export-option"
              onClick={() =>
                downloadTextFile(`${base}-${suffix}.anki.txt`, packToAnki(pack, activeIds), "text/plain")
              }
              title={t.share.ankiTooltip}
            >
              <Layers size={20} className="text-amber-400" />
              <strong>{t.share.ankiTitle}</strong>
              <span>{t.share.ankiDesc}</span>
            </button>

            <button
              type="button"
              className="export-option"
              onClick={() =>
                downloadTextFile(`${base}-${suffix}.quizlet.txt`, packToQuizlet(pack, activeIds), "text/plain")
              }
              title={t.share.quizletTooltip}
            >
              <Zap size={20} className="text-purple-400" />
              <strong>{t.share.quizletTitle}</strong>
              <span>{t.share.quizletDesc}</span>
            </button>

            <button
              type="button"
              className="export-option"
              onClick={() =>
                downloadTextFile(`${base}-${suffix}.csv`, `\uFEFF${packToCsv(pack, activeIds)}`, "text/csv")
              }
              title={t.share.csvTooltip}
            >
              <FileSpreadsheet size={20} className="text-teal-400" />
              <strong>{t.share.csvTitle}</strong>
              <span>{t.share.csvDesc}</span>
            </button>

            <button
              type="button"
              className="export-option"
              onClick={() =>
                downloadTextFile(`${base}-${suffix}.clutch.json`, packToJson(pack, activeIds), "application/json")
              }
              title={t.share.jsonTooltip}
            >
              <FileJson size={20} className="text-orange-400" />
              <strong>{t.share.jsonTitle}</strong>
              <span>{t.share.jsonDesc}</span>
            </button>
          </div>
        </section>

        <section className="share-section">
          <span className="field-label">{t.share.legacyPackTitle}</span>
          <div className="share-link-row">
            <Link2 size={16} aria-hidden="true" />
            <input
              readOnly
              aria-label={t.share.shareLinkAria}
              className="text-input share-link-input"
              value={link ?? (linkError ? "" : t.share.buildingLink)}
              onFocus={(e) => e.currentTarget.select()}
            />
            <Button size="sm" variant="dark" onClick={copyLink} disabled={!link}>
              {copied ? <Check size={14} /> : <Copy size={14} />}
              {copied ? t.share.copiedBtn : t.share.copyBtn}
            </Button>
          </div>
          {link && link.length > LONG_LINK_THRESHOLD && (
            <p className="share-warning">
              <AlertTriangle size={14} />
              {t.share.longLinkWarningPrefix} ({link.length.toLocaleString()} {t.share.charactersWord}). {t.share.longLinkWarningSuffix}
            </p>
          )}
          {linkError && (
            <p className="share-warning" role="alert">
              <AlertTriangle size={14} />
              {linkError}
            </p>
          )}
          <small className="share-note">
            {t.share.shareNote}
          </small>
          <div className="mt-2.5 p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-800 dark:text-amber-200">
            <strong className="flex items-center gap-1 font-bold text-amber-900 dark:text-amber-100">
              <Zap size={13} className="text-amber-600" />
              {language === "vi"
                ? "Bản xem trước 15 câu miễn phí & Tham gia phòng /arena $0"
                : "Free 15-Question Preview & $0 /arena Joining"}
            </strong>
            <p className="mt-1 text-stone-600 dark:text-stone-300">
              {language === "vi"
                ? "Bạn học mở liên kết #pack= sẽ được xem trước 15 câu hỏi đầu tiên hoàn toàn miễn phí, hoặc mở khóa trọn bộ 30 câu hỏi với Vé Ôn Thi Cấp Tốc 7 Ngày hay Combo Nhóm 3 Người. Tham gia phòng đấu /arena trực tiếp luôn miễn phí 100% cho tất cả mọi người."
                : "Classmates opening this #pack= link preview the first 15 questions free or redeem a 7-Day Cram Pass / 3-Student Squad Pack to unlock all 30 questions, while joining live /arena multiplayer lobbies remains 100% free for everyone."}
            </p>
            <p className="mt-1 font-semibold text-emerald-700 dark:text-emerald-400">
              {language === "vi"
                ? "Mẹo: Mở phòng /arena để cùng bạn bè thi đấu ôn tập tương tác không giới hạn!"
                : "Tip: Host live /arena lobbies to challenge your study squad with zero friction!"}
            </p>
          </div>
        </section>
      </div>
    </Dialog>
  );
}
