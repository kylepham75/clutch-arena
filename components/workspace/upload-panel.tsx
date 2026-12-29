"use client";

import { useState, useCallback, useRef, useEffect, useMemo } from "react";
import { useDropzone } from "react-dropzone";
import {
  UploadCloud,
  FileText,
  AlertCircle,
  CheckCircle2,
  Play,
  RotateCcw,
  Sliders,
  X,
  FileCheck,
  Users,
  Zap,
  Layers,
  Clock,
  Sparkles,
} from "lucide-react";
import type {
  IngestionOptions,
  ParsedDocument,
  GenerationResult,
  SourceReference,
} from "@/lib/schemas/ingestion";
import type { StudyPack } from "@/lib/schemas/question";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/lib/i18n/context";
import { useAuth } from "@/lib/auth/context";
import { useUserTier, type ClientQuotaSummary } from "@/hooks/use-user-tier";
import { formatQuotaPercentBadge, formatQuotaResetCountdown } from "@/lib/pricing/tiers";
import { PricingModal } from "@/components/pricing/pricing-modal";
import { formatRejectionError } from "@/lib/utils/format-upload-error";
import { optimizeUploadFileIfNeeded } from "@/lib/ingestion/client-compress";
import { SurvivalNightUpload } from "@/components/workspace/survival-night-upload";

const QUOTA_EXHAUSTION_CODES = new Set([
  "COGS_CEILING_EXCEEDED",
  "WINDOW_QUOTA_EXCEEDED",
  "QUOTA_EXCEEDED",
  "DAILY_BURST_EXCEEDED",
  "DECK_CREDITS_EXCEEDED",
]);

export interface CoverageSummary {
  chapters: Array<{ label: string; count: number }>;
  topics: string[];
}

export function normalizeChapterName(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  const matchChapter = trimmed.match(/^chapter\s*(.*)$/i);
  if (matchChapter) {
    const rest = matchChapter[1].trim();
    return rest ? `Ch. ${rest}` : "Chapter";
  }
  const matchCh = trimmed.match(/^ch\.?\s*(.*)$/i);
  if (matchCh) {
    const rest = matchCh[1].trim();
    return rest ? `Ch. ${rest}` : "Ch.";
  }
  if (/^\d+$/.test(trimmed)) {
    return `Ch. ${trimmed}`;
  }
  return trimmed;
}

export function extractDocPrefix(
  sourceId?: string,
  citation?: string,
): string | null {
  if (sourceId) {
    const m = sourceId.match(/^doc(\d+)(?:_.*)?$/i);
    if (m) {
      const idx = parseInt(m[1], 10);
      return !isNaN(idx) ? `Doc ${idx + 1}` : null;
    }
  }
  if (citation) {
    const m = citation.match(/\bdoc(\d+)\b/i);
    if (m) {
      const idx = parseInt(m[1], 10);
      return !isNaN(idx) ? `Doc ${idx + 1}` : null;
    }
  }
  return null;
}

export function deriveCoverageSummary(
  pack?: StudyPack | null,
  references?: Record<string, SourceReference> | null,
): CoverageSummary | null {
  if (!pack || !pack.questions || pack.questions.length === 0) {
    return null;
  }
  const metadata = pack.metadata;
  if (!metadata || typeof metadata !== "object") {
    return null;
  }

  // Check if multiple document prefixes exist in sourceId or citation
  const distinctDocPrefixes = new Set<string>();
  for (const q of pack.questions) {
    const ref = references?.[q.id];
    const meta = metadata[q.id];
    const docPfx = extractDocPrefix(ref?.sourceId, meta?.citation);
    if (docPfx) {
      distinctDocPrefixes.add(docPfx);
    }
  }
  const hasMultipleDocs = distinctDocPrefixes.size > 1;

  // Group question counts by distinct chapter or multi-doc prefix
  const chapterCounts = new Map<string, number>();

  for (const q of pack.questions) {
    const meta = metadata[q.id];
    const rawChapter = meta?.chapter?.trim();
    let groupKey: string | null = null;

    if (rawChapter) {
      groupKey = normalizeChapterName(rawChapter);
    } else if (hasMultipleDocs) {
      const ref = references?.[q.id];
      groupKey = extractDocPrefix(ref?.sourceId, meta?.citation) || null;
    }

    if (groupKey) {
      chapterCounts.set(groupKey, (chapterCounts.get(groupKey) || 0) + 1);
    }
  }

  const chapters: Array<{ label: string; count: number }> = Array.from(
    chapterCounts.entries(),
  ).map(([label, count]) => ({ label, count }));

  // Collect top 4-6 unique non-empty topics ordered by frequency descending, then appearance
  const topicStats = new Map<string, { count: number; firstSeen: number }>();
  pack.questions.forEach((q, idx) => {
    const meta = metadata[q.id];
    const rawTopic = meta?.topic?.trim();
    if (rawTopic) {
      const existing = topicStats.get(rawTopic);
      if (existing) {
        existing.count += 1;
      } else {
        topicStats.set(rawTopic, { count: 1, firstSeen: idx });
      }
    }
  });

  const sortedTopics = Array.from(topicStats.entries())
    .sort((a, b) => {
      if (b[1].count !== a[1].count) {
        return b[1].count - a[1].count;
      }
      return a[1].firstSeen - b[1].firstSeen;
    })
    .map(([topic]) => topic);

  const topics = sortedTopics.slice(0, 6);

  if (chapters.length === 0 && topics.length === 0) {
    return null;
  }

  return { chapters, topics };
}

export function UploadPanel({
  onPackGenerated,
  onDocumentPreviewed,
  onPlayPack,
  onHostArena,
  onSourceFileChanged,
}: {
  onPackGenerated: (
    pack: StudyPack,
    doc: ParsedDocument,
    references?: GenerationResult["references"],
  ) => void;
  onDocumentPreviewed: (doc: ParsedDocument) => void;
  onPlayPack: (pack: StudyPack) => void;
  onHostArena?: (pack: StudyPack) => void;
  onSourceFileChanged?: (file: File | null) => void;
}) {
  const { language: siteLang, t } = useLanguage();
  const { session, user, openAuthModal } = useAuth();
  const { tier, limits, quotaState, guestTrial, refreshQuota, updateQuotaFromResponse, updateGuestTrialFromResponse } = useUserTier();
  const isVi = siteLang === "vi";
  const [uploadMode, setUploadMode] = useState<"survival" | "single">("single");
  const [pricingOpen, setPricingOpen] = useState(false);
  const [pricingReason, setPricingReason] = useState<string | null>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [operation, setOperation] = useState<"generate" | "preview">("generate");
  const [questionCount, setQuestionCount] = useState(5);
  const [mode, setMode] = useState<"variants" | "exact">("variants");
  const [language, setLanguage] = useState<"en" | "vi">(siteLang);

  useEffect(() => {
    setLanguage(siteLang);
  }, [siteLang]);

  useEffect(() => {
    if (onSourceFileChanged) {
      const singlePdf =
        files.length === 1 && files[0].name.toLowerCase().endsWith(".pdf")
          ? files[0]
          : null;
      onSourceFileChanged(singlePdf);
    }
  }, [files, onSourceFileChanged]);
  const [focus, setFocus] = useState("");
  const [copyrightConfirmed, setCopyrightConfirmed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [progressMsg, setProgressMsg] = useState("");
  const [error, setError] = useState<{
    code: string;
    message: string;
    quota?: ClientQuotaSummary | null;
    requestId?: string;
  } | null>(null);
  const [previewResult, setPreviewResult] = useState<ParsedDocument | null>(null);
  const [generatedResult, setGeneratedResult] = useState<GenerationResult | null>(null);
  const coverage = useMemo(() => {
    if (!generatedResult?.pack) return null;
    return deriveCoverageSummary(
      generatedResult.pack,
      generatedResult.references,
    );
  }, [generatedResult]);
  const abortControllerRef = useRef<AbortController | null>(null);

  const totalBytes = files.reduce((sum, f) => sum + f.size, 0);

  const onDrop = useCallback((acceptedFiles: File[]) => {
    if (acceptedFiles.length > 0) {
      setFiles((prev) => {
        const existingKeys = new Set(prev.map((f) => `${f.name}-${f.size}`));
        const fresh = acceptedFiles.filter((f) => !existingKeys.has(`${f.name}-${f.size}`));
        const updated = [...prev, ...fresh].slice(0, 10);
        const combinedBytes = updated.reduce((sum, f) => sum + f.size, 0);
        if (combinedBytes > 25 * 1024 * 1024) {
          setError({
            code: "TOO_LARGE",
            message: t.upload.tooLargeError,
          });
        } else {
          setError(null);
        }
        return updated;
      });
      setPreviewResult(null);
      setGeneratedResult(null);
    }
  }, [t.upload.tooLargeError]);

  const handleRemoveFile = (index: number) => {
    setFiles((prev) => {
      const remaining = prev.filter((_, i) => i !== index);
      const remainingBytes = remaining.reduce((sum, f) => sum + f.size, 0);
      if (remainingBytes <= 25 * 1024 * 1024) {
        setError((prevErr) => (prevErr?.code === "TOO_LARGE" ? null : prevErr));
      }
      return remaining;
    });
    setPreviewResult(null);
    setGeneratedResult(null);
  };

  const handleClearAll = () => {
    setFiles([]);
    setError(null);
    setPreviewResult(null);
    setGeneratedResult(null);
  };

  const { getRootProps, getInputProps, isDragActive, fileRejections } = useDropzone({
    onDrop,
    maxFiles: 10,
    multiple: true,
    maxSize: 25 * 1024 * 1024,
    accept: {
      "application/pdf": [".pdf"],
      "application/vnd.openxmlformats-officedocument.presentationml.presentation": [".pptx"],
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document": [".docx"],
      "text/plain": [".txt"],
    },
  });

  const handleCancel = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      setLoading(false);
      setProgressMsg("");
    }
  };

  const handleSubmit = async (overrideOperation?: "generate" | "preview") => {
    if (files.length === 0) {
      setError({ code: "NO_FILE", message: t.upload.noFileSelected });
      return;
    }

    if (!copyrightConfirmed) {
      setError({
        code: "COPYRIGHT_CONFIRM_REQUIRED",
        message:
          siteLang === "vi"
            ? "Vui lòng xác nhận tài liệu chỉ dùng cho mục đích tự ôn thi cá nhân trước khi tiếp tục."
            : "Please confirm these slides are for your personal exam study before continuing.",
      });
      return;
    }

    if (totalBytes > 25 * 1024 * 1024) {
      setError({
        code: "TOO_LARGE",
        message: t.upload.tooLargeError,
      });
      return;
    }

    if (files.length > limits.maxFilesPerUpload) {
      setPricingReason(t.upload.multiDocLimitReason);
      setPricingOpen(true);
      return;
    }

    const op = overrideOperation || operation;

    if (!user && op === "generate" && guestTrial && guestTrial.remainingDecks <= 0) {
      openAuthModal("guest_limit_reached");
      setError({
        code: "AUTH_REQUIRED",
        message: t.upload.guestLimitError,
        quota: null,
      });
      return;
    }

    setLoading(true);
    setError(null);
    const startTime = Date.now();
    const docNoun = siteLang === "vi" ? "tài liệu" : `document${files.length > 1 ? "s" : ""}`;
    setProgressMsg(
      op === "preview"
        ? `${t.upload.extractingStructure} ${files.length} ${docNoun}...`
        : `${t.upload.readingAnalyzing} ${files.length} ${docNoun}...`,
    );

    const progressInterval = setInterval(() => {
      const elapsed = Math.floor((Date.now() - startTime) / 1000);
      if (op === "preview") {
        setProgressMsg(
          `${t.upload.extractingTextBlocks} ${files.length} ${docNoun} (${elapsed}s)...`,
        );
      } else {
        if (elapsed < 6) {
          setProgressMsg(
            `${t.upload.readingParsing} ${files.length} ${docNoun} (${elapsed}s)...`,
          );
        } else if (elapsed < 16) {
          setProgressMsg(
            `${t.upload.synthesizingTopics} (${elapsed}s)...`,
          );
        } else if (elapsed < 30) {
          setProgressMsg(
            `${t.upload.formulatingQuestions} (${elapsed}s)...`,
          );
        } else {
          setProgressMsg(
            `${t.upload.verifyingCitations} (${elapsed}s)...`,
          );
        }
      }
    }, 1500);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const options: IngestionOptions = {
        operation: op,
        mode,
        questionCount,
        language,
        focus: focus.trim(),
        multiFile: files.length > 1,
      };

      const processedFiles: File[] = [];
      for (const f of files) {
        if (f.size > 4.2 * 1024 * 1024) {
          setProgressMsg(
            siteLang === "vi"
              ? `Đang tự động tối ưu hóa ${f.name} để tải lên nhanh...`
              : `Optimizing ${f.name} for fast upload...`,
          );
          try {
            const { file: optFile, wasCompressed, reason } = await optimizeUploadFileIfNeeded(
              f,
              controller.signal,
              (status) => setProgressMsg(status),
            );
            if (wasCompressed && reason) {
              console.log(`[UploadPanel] ${reason}`);
            }
            processedFiles.push(optFile);
          } catch (compErr: any) {
            console.warn("[UploadPanel] Auto-compression warning, falling back to original:", compErr);
            processedFiles.push(f);
          }
        } else {
          processedFiles.push(f);
        }
      }

      const formData = new FormData();
      if (processedFiles.length === 1) {
        formData.set("file", processedFiles[0]);
      } else {
        processedFiles.forEach((f) => formData.append("files", f));
      }
      formData.set("options", JSON.stringify(options));

      const endpoint = processedFiles.length > 1 ? "/api/ingest/multi" : "/api/ingest";

      const headers: Record<string, string> = {};
      if (session?.access_token) {
        headers["Authorization"] = `Bearer ${session.access_token}`;
      }
      if (process.env.NODE_ENV !== "production" && tier && tier !== "contender") {
        headers["x-test-tier"] = tier;
      }

      const res = await fetch(endpoint, {
        method: "POST",
        headers,
        body: formData,
        signal: controller.signal,
      });

      let data: any = null;
      let rawText = "";
      try {
        rawText = await res.text();
        data = JSON.parse(rawText);
      } catch {
        // Non-JSON response (e.g. Vercel 413 or 504 proxy page)
      }

      if (user && data?.quota) {
        updateQuotaFromResponse(data.quota as ClientQuotaSummary);
      } else if (!user && data?.guestTrial) {
        updateGuestTrialFromResponse(data.guestTrial);
      } else if (op === "generate" && (res.ok || res.status === 429 || res.status === 401)) {
        void refreshQuota();
      }

      const responseRequestId =
        (typeof data?.requestId === "string" && data.requestId.trim()
          ? data.requestId.trim()
          : res.headers.get("x-request-id")?.trim()) || undefined;

      if (!res.ok || !data || !data.ok) {
        if (
          !user &&
          op === "generate" &&
          (res.status === 401 || res.status === 429 || data?.error?.code === "AUTH_REQUIRED")
        ) {
          if (data?.guestTrial) {
            updateGuestTrialFromResponse(data.guestTrial);
          } else {
            void refreshQuota();
          }
          openAuthModal("guest_limit_reached");
          setError({
            code: "AUTH_REQUIRED",
            message: data?.error?.message || t.upload.guestLimitError,
            quota: null,
            requestId: responseRequestId,
          });
          return;
        }

        if (res.status === 413) {
          const err413: any = new Error(
            siteLang === "vi"
              ? "Tệp vượt quá giới hạn tải lên (4.5 MB). Vui lòng nén bớt hình ảnh trong slide hoặc chia nhỏ tệp."
              : "File exceeds server upload limit (4.5 MB). Please compress images in your slides or split the file.",
          );
          err413.requestId = responseRequestId;
          throw err413;
        }
        if (res.status === 504) {
          const err504: any = new Error(
            siteLang === "vi"
              ? "Máy chủ phản hồi quá lâu (Gateway Timeout). Vui lòng thử lại với ít câu hỏi hoặc slide hơn."
              : "Server response timed out (Gateway Timeout). Please retry with fewer questions or slides.",
          );
          err504.requestId = responseRequestId;
          throw err504;
        }
        const customErr: any = new Error(data?.error?.message || t.upload.genericIngestError);
        customErr.code = data?.error?.code;
        customErr.quota = (data?.quota as ClientQuotaSummary | undefined) ?? null;
        customErr.requestId = responseRequestId;
        throw customErr;
      }

      if (op === "preview") {
        setPreviewResult(data.document);
        onDocumentPreviewed(data.document);
      } else {
        setGeneratedResult(data);
        onPackGenerated(data.pack, data.document, data.references);
      }
    } catch (err: any) {
      if (err.code === "AUTH_REQUIRED") {
        openAuthModal("auth_required");
      }
      if (err.code === "TIER_UPGRADE_REQUIRED") {
        setPricingReason(err.message);
        setPricingOpen(true);
      }
      if (err.name === "AbortError") {
        setError({ code: "CANCELLED", message: t.upload.cancelledError });
      } else {
        setError({
          code: err.code || "INGEST_ERROR",
          message: err.message || t.upload.genericIngestError,
          quota: err.quota ?? null,
          requestId: err.requestId,
        });
      }
    } finally {
      clearInterval(progressInterval);
      setLoading(false);
      setProgressMsg("");
      abortControllerRef.current = null;
    }
  };

  return (
    <div className="upload-panel surface" aria-label={t.upload.title}>
      <div className="section-top flex items-center justify-between flex-wrap gap-2">
        <div className="flex items-center gap-3">
          <div className="section-icon">
            <UploadCloud size={20} />
          </div>
          <div>
            <h2>{t.upload.title}</h2>
          </div>
        </div>
        {!user ? (
          <button
            type="button"
            onClick={() =>
              openAuthModal(
                guestTrial && guestTrial.remainingDecks <= 0
                  ? "guest_limit_reached"
                  : "auth_required",
              )
            }
            className={`text-xs font-semibold px-3 py-1 rounded-full border flex items-center gap-2 cursor-pointer ${
              guestTrial && guestTrial.remainingDecks <= 0
                ? "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 border-amber-300 dark:border-amber-700"
                : "bg-stone-100 text-stone-700 dark:bg-stone-900 dark:text-stone-300 border-stone-300 dark:border-stone-700"
            }`}
          >
            <span>
              {guestTrial && guestTrial.remainingDecks <= 0
                ? t.upload.guestTrialUsedBadge
                : t.upload.guestTrialAvailableBadge}
            </span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              setPricingReason(null);
              setPricingOpen(true);
            }}
            className={`text-xs font-semibold px-3 py-1 rounded-full border flex items-center gap-2 cursor-pointer ${
              quotaState && quotaState.remainingPct <= 10
                ? "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300 border-red-300 dark:border-red-700"
                : quotaState && quotaState.remainingPct <= 30
                  ? "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 border-amber-300 dark:border-amber-700"
                  : "bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700"
            }`}
            title={quotaState ? formatQuotaPercentBadge(quotaState.remainingPct, isVi) : undefined}
          >
            {quotaState && (
              <span className="w-8 h-1.5 rounded-full bg-black/10 overflow-hidden inline-block" aria-hidden="true">
                <span
                  className={`block h-full rounded-full ${
                    quotaState.remainingPct <= 10
                      ? "bg-red-600"
                      : quotaState.remainingPct <= 30
                        ? "bg-amber-600"
                        : "bg-emerald-600"
                  }`}
                  style={{ width: `${Math.max(0, Math.min(100, Math.round(quotaState.remainingPct)))}%` }}
                />
              </span>
            )}
            <span>
              {quotaState
                ? `${Math.max(0, Math.min(100, Math.round(quotaState.remainingPct)))}% AI (${limits.rollingQuota.primaryWindowHours}h) · ${limits.maxFilesPerUpload} ${isVi ? "tệp" : limits.maxFilesPerUpload === 1 ? "file" : "files"}`
                : tier === "contender"
                  ? t.upload.contenderBadge
                  : `${tier.toUpperCase()}: ${t.upload.paidBadgeSuffix}`}
            </span>
          </button>
        )}
      </div>

      {/* Mode Switcher */}
      <div
        role="tablist"
        aria-label={t.cramFlow.unifiedTitle}
        className="mt-3 mb-4 inline-flex w-full sm:w-auto rounded-xl border border-[#e2e5dc] bg-[#fafbf9] p-1 gap-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={uploadMode === "survival"}
          onClick={() => setUploadMode("survival")}
          className={`flex-1 sm:flex-initial px-3.5 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer flex items-center justify-center gap-1.5 ${
            uploadMode === "survival"
              ? "bg-[#e85d2a] text-[#18181b] shadow-2xs"
              : "text-[#5a6452] hover:text-[#1c211a]"
          }`}
        >
          <Sparkles size={13} />
          <span>{t.cramFlow.modeSurvivalCourse}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={uploadMode === "single"}
          onClick={() => setUploadMode("single")}
          className={`flex-1 sm:flex-initial px-3.5 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer flex items-center justify-center gap-1.5 ${
            uploadMode === "single"
              ? "bg-[#1c211a] text-[#fafbf9] shadow-2xs"
              : "text-[#5a6452] hover:text-[#1c211a]"
          }`}
        >
          <Layers size={13} />
          <span>{t.cramFlow.modeSinglePack}</span>
        </button>
      </div>

      {uploadMode === "survival" ? (
        <SurvivalNightUpload
          onPackGenerated={onPackGenerated}
          onPlayPack={onPlayPack}
          onDocumentPreviewed={onDocumentPreviewed}
        />
      ) : (
        <>
      {/* Dropzone */}
      <div
        {...getRootProps()}
        className={`dropzone ${isDragActive ? "dropzone-active" : ""} ${files.length > 0 ? "dropzone-has-file" : ""}`}
      >
        <input {...getInputProps()} aria-label={t.upload.title} />
        <div className="dropzone-content">
          <div className="dropzone-icon">
            {files.length > 0 ? <FileCheck size={28} /> : <UploadCloud size={28} />}
          </div>
          {files.length > 0 ? (
            <div className="dropzone-selected">
              <strong>{files.length} {files.length === 1 ? t.upload.docSelectedSingle : t.upload.docSelectedPlural}</strong>
              <span>
                {files.length < 10
                  ? `${t.upload.addMoreFiles} (${files.length}/10 · ${totalBytes >= 1024 * 1024 ? `${(totalBytes / (1024 * 1024)).toFixed(1)} MB` : `${(totalBytes / 1024).toFixed(0)} KB`})`
                  : `${t.upload.maxFilesAttached} (${(totalBytes / (1024 * 1024)).toFixed(1)} MB)`}
              </span>
            </div>
          ) : (
            <div>
              <strong>{t.upload.dropIdle}</strong>
              <span>{t.upload.dropSubtitle}</span>
            </div>
          )}
        </div>
      </div>

      {/* Selected Files List */}
      {files.length > 0 && (
        <div className="selected-files-container">
          <div className="selected-files-header">
            <span className="selected-files-title">
              {t.upload.attachedFiles} ({files.length}/10)
            </span>
            <div className="selected-files-meta">
              <span className="selected-files-size">
                {totalBytes > 1024 * 1024
                  ? `${(totalBytes / (1024 * 1024)).toFixed(2)} MB`
                  : `${(totalBytes / 1024).toFixed(1)} KB`}
              </span>
              <button
                type="button"
                className="clear-all-btn"
                onClick={handleClearAll}
                title={t.upload.clearAll}
              >
                {t.upload.clearAll}
              </button>
            </div>
          </div>

          <div className="selected-files-list">
            {files.map((f, idx) => {
              const ext = f.name.split(".").pop()?.toUpperCase() || "FILE";
              return (
                <div key={`${f.name}-${f.size}-${idx}`} className="file-chip">
                  <span className={`file-badge file-badge-${ext.toLowerCase()}`}>
                    {ext}
                  </span>
                  <span className="file-name" title={f.name}>
                    {f.name}
                  </span>
                  <span className="file-size">
                    {f.size >= 1024 * 1024
                      ? `${(f.size / (1024 * 1024)).toFixed(1)} MB`
                      : `${(f.size / 1024).toFixed(0)} KB`}
                  </span>
                  <button
                    type="button"
                    className="file-remove-btn"
                    onClick={() => handleRemoveFile(idx)}
                    aria-label={`${t.upload.removeFileAria}: ${f.name}`}
                    title={t.upload.removeFileAria}
                  >
                    <X size={13} />
                  </button>
                </div>
              );
            })}
          </div>

          {files.length > 1 && (
            <div className="multi-file-notice">
              <Layers size={14} className="multi-file-notice-icon" />
              <span>
                <strong>{t.upload.unifiedMasterDeck}:</strong> {t.upload.unifiedDesc}
              </span>
            </div>
          )}
        </div>
      )}

      {fileRejections.length > 0 && (
        <div className="upload-error-box" role="alert">
          <AlertCircle size={16} />
          <span>
            {formatRejectionError(fileRejections[0].errors[0], t.upload.fileTypes)}
          </span>
        </div>
      )}

      {/* Options */}
      <div className="upload-config">
        <div className="field-label">
          <Sliders size={13} />
          {t.upload.optionsTitle}
        </div>
        <div className="operation-toggle" role="group" aria-label={t.upload.optionsTitle}>
          <button
            type="button"
            className={`op-button ${operation === "generate" ? "op-button-active" : ""}`}
            onClick={() => setOperation("generate")}
          >
            <Zap size={16} />
            <div>
              <strong>{t.upload.generateBtn}</strong>
              <small>{t.upload.generatePackDesc}</small>
            </div>
          </button>
          <button
            type="button"
            className={`op-button ${operation === "preview" ? "op-button-active" : ""}`}
            onClick={() => setOperation("preview")}
          >
            <FileText size={16} />
            <div>
              <strong>{t.upload.previewBtn}</strong>
              <small>{t.upload.previewOnlyDesc}</small>
            </div>
          </button>
        </div>

        {operation === "generate" && (
          <div className="generation-options-grid">
            <div className="option-field">
              <label htmlFor="question-count-select">{t.upload.questionCount}</label>
              <select
                id="question-count-select"
                value={questionCount}
                onChange={(e) => setQuestionCount(Number(e.target.value))}
                className="select-input"
              >
                <option value={5}>{t.upload.qCount5}</option>
                <option value={10}>{t.upload.qCount10}</option>
                <option value={15}>{t.upload.qCount15}</option>
                <option value={20}>{t.upload.qCount20}</option>
                <option value={30}>{t.upload.qCount30}</option>
              </select>
            </div>

            <div className="option-field">
              <label htmlFor="mode-select">{t.upload.mode}</label>
              <select
                id="mode-select"
                value={mode}
                onChange={(e) => setMode(e.target.value as "variants" | "exact")}
                className="select-input"
              >
                <option value="variants">{t.upload.modeVariants}</option>
                <option value="exact">{t.upload.modeExact}</option>
              </select>
              {mode === "exact" && (
                <p className="text-xs text-amber-600 dark:text-amber-400 mt-1">
                  {siteLang === "vi"
                    ? "Lưu ý: Chế độ này chỉ trích xuất câu hỏi trắc nghiệm có sẵn trong đề thi. Với slide bài giảng, hãy chọn 'Biến thể khái niệm'."
                    : "Note: This mode only extracts pre-existing questions from testbanks. For lecture slides, choose 'Concept variants'."}
                </p>
              )}
            </div>

            <div className="option-field">
              <label htmlFor="language-select">{t.upload.docLanguage}</label>
              <select
                id="language-select"
                value={language}
                onChange={(e) => setLanguage(e.target.value as "en" | "vi")}
                className="select-input"
              >
                <option value="en">{t.upload.langEn}</option>
                <option value="vi">{t.upload.langVi}</option>
              </select>
            </div>

            <div className="option-field option-field-full">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="focus-input">{t.upload.focus}</label>
                <span className="text-[11px] text-muted-foreground tabular-nums">
                  {focus.length}/300
                </span>
              </div>
              <textarea
                id="focus-input"
                rows={2}
                maxLength={300}
                placeholder={t.upload.focusPlaceholder}
                value={focus}
                onChange={(e) => setFocus(e.target.value)}
                className="text-input min-h-[60px] resize-y py-2 leading-snug"
              />
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {Object.values(t.upload.focusPresets).map((preset) => {
                  const isActive = focus.toLowerCase().includes(preset.toLowerCase());
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => {
                        setFocus((prev) => {
                          const trimmed = prev.trim();
                          if (trimmed.toLowerCase().includes(preset.toLowerCase())) {
                            return trimmed
                              .split(",")
                              .map((part) => part.trim())
                              .filter(
                                (part) => part && part.toLowerCase() !== preset.toLowerCase(),
                              )
                              .join(", ");
                          }
                          const next = trimmed ? `${trimmed}, ${preset}` : preset;
                          return next.slice(0, 300);
                        });
                      }}
                      className={`cursor-pointer rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors ${
                        isActive
                          ? "border-[#e85d2a] bg-[#fff4ef] text-[#c2410c] dark:bg-[#e85d2a]/20 dark:text-[#ffb499]"
                          : "border-[#dce1d5] bg-[#fafbf8] text-[#5a6452] hover:border-[#e85d2a]/50 hover:text-[#1f261b] dark:border-stone-700 dark:bg-stone-900 dark:text-stone-300"
                      }`}
                    >
                      + {preset}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>

      {error && (() => {
        const isQuotaExhausted =
          error.code !== "REGENERATION_LIMIT_EXCEEDED" &&
          (QUOTA_EXHAUSTION_CODES.has(error.code) ||
            error.quota?.mode === "cached_only" ||
            error.quota?.mode === "halted" ||
            error.quota?.remainingPct === 0);
        const activeErrorQuota = error.quota ?? quotaState;
        const resetCountdown = isQuotaExhausted
          ? formatQuotaResetCountdown(activeErrorQuota?.resetsAt, isVi)
          : null;

        return (
          <div className="upload-error-box" role="alert">
            <AlertCircle size={18} />
            <div>
              <strong>{t.upload.errorPrefix} ({error.code}):</strong>
              <p>{error.message}</p>
              {isQuotaExhausted && (
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  {resetCountdown && (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200 border border-amber-300 dark:border-amber-700 text-xs font-medium">
                      <Clock size={12} />
                      <span>{resetCountdown}</span>
                    </span>
                  )}
                  <Button
                    size="sm"
                    variant="default"
                    className="text-xs"
                    onClick={() => {
                      setPricingReason(error.message);
                      setPricingOpen(true);
                    }}
                  >
                    <Sparkles size={12} />
                    <span>
                      {isVi ? "Mua Vé Cram Pass / Nâng Cấp Pro" : "Get Cram Pass or Upgrade to Pro"}
                    </span>
                  </Button>
                </div>
              )}
              {error.code === "AUTH_REQUIRED" && (
                <Button
                  size="sm"
                  variant="default"
                  className="mt-2 text-xs"
                  onClick={() => openAuthModal("guest_limit_reached")}
                >
                  {t.upload.signInFreeCta}
                </Button>
              )}
              {error.code === "TIER_UPGRADE_REQUIRED" && (
                <Button
                  size="sm"
                  variant="default"
                  className="mt-2 text-xs"
                  onClick={() => {
                    setPricingReason(error.message);
                    setPricingOpen(true);
                  }}
                >
                  {isVi ? "Mua Vé Cram Pass / Nâng Cấp Pro" : "Get Cram Pass or Upgrade to Pro"}
                </Button>
              )}
              {error.code === "NO_SUPPORTED_QUESTIONS" && mode === "exact" && (
                <Button
                  size="sm"
                  variant="default"
                  className="mt-2 text-xs"
                  onClick={() => {
                    setMode("variants");
                    setError(null);
                    void handleSubmit("generate");
                  }}
                >
                  {isVi
                    ? "Chuyển sang 'Biến thể khái niệm' & Thử lại ngay"
                    : "Switch to 'Concept variants' & Retry now"}
                </Button>
              )}
              {error.code === "AI_NOT_CONFIGURED" && (
                <small className="block mt-1 text-xs">
                  {t.upload.apiTip}
                </small>
              )}
              {error.requestId && (
                <small
                  className="block mt-1.5 font-mono text-[11px] opacity-70"
                  title={error.requestId}
                >
                  Ref: {error.requestId.slice(0, 8)}
                </small>
              )}
            </div>
          </div>
        );
      })()}

      {/* Copyright confirmation */}
      <label
        htmlFor="upload-copyright-confirm"
        data-testid="upload-copyright-checkbox"
        data-copy="These slides are for my personal exam study; I will not redistribute copyrighted course decks publicly."
        className="mt-3 flex items-start gap-2.5 rounded-lg border border-stone-200 dark:border-stone-800 bg-stone-50/80 dark:bg-stone-900/50 p-3 text-xs text-stone-700 dark:text-stone-300 cursor-pointer"
      >
        <input
          id="upload-copyright-confirm"
          type="checkbox"
          required
          checked={copyrightConfirmed}
          onChange={(e) => setCopyrightConfirmed(e.target.checked)}
          className="mt-0.5 h-4 w-4 rounded border-stone-300 accent-[#c2410c] cursor-pointer"
        />
        <span>
          {siteLang === "vi"
            ? "Chỉ dùng để ôn tập cá nhân, không phát tán tài liệu bản quyền."
            : "For personal study only; I will not redistribute copyrighted material."}
        </span>
      </label>

      {/* Actions */}
      <div className="upload-actions">
        {loading ? (
          <div className="loading-state">
            <span className="spinner" />
            <span>{progressMsg}</span>
            <Button variant="ghost" size="sm" onClick={handleCancel}>
              <X size={14} />
              {t.upload.cancel}
            </Button>
          </div>
        ) : (
          <Button
            className="w-full start-button"
            disabled={files.length === 0 || !copyrightConfirmed}
            onClick={() => handleSubmit()}
          >
            {operation === "generate" ? (
              <>
                <Zap size={16} />
                {files.length > 1
                  ? `${t.upload.generateMasterBtn} (${files.length})`
                  : t.upload.generateBtn}
              </>
            ) : (
              <>
                <FileText size={16} />
                {files.length > 1
                  ? `${t.upload.previewMasterBtn} (${files.length})`
                  : t.upload.previewBtn}
              </>
            )}
          </Button>
        )}
      </div>

      {/* Generated Success Card */}
      {generatedResult && (
        <div className="result-card result-success">
          <div className="result-header">
            <CheckCircle2 size={20} className="text-green-600" />
            <div>
              <strong>{t.upload.studyPackReady}: {generatedResult.pack.title}</strong>
              <span>
                {generatedResult.pack.questions.length} {t.library.questionsCount} · {generatedResult.sourceKind}
              </span>
            </div>
          </div>
          {coverage && (coverage.chapters.length > 0 || coverage.topics.length > 0) && (
            <div className="mt-3 pt-3 border-t border-emerald-100/80 dark:border-stone-800 text-xs">
              <div className="flex items-center gap-1.5 font-medium text-stone-600 dark:text-stone-400 mb-2">
                <Layers size={13} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>
                  {(t as { workspace?: { coverageSummaryLabel?: string } }).workspace?.coverageSummaryLabel ||
                    t.upload.coverageSummaryLabel}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {coverage.chapters.map((ch, idx) => (
                  <span key={`ch-${ch.label}-${idx}`} className="inline-flex items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11.5px] font-medium bg-emerald-50 text-emerald-800 border border-emerald-200/80 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60 shadow-xs">
                      <span>{ch.label}</span>
                      <span className="text-[10.5px] text-emerald-600 dark:text-emerald-400 font-semibold">({ch.count})</span>
                    </span>
                    {idx < coverage.chapters.length - 1 && (
                      <span className="text-stone-300 dark:text-stone-600 select-none">·</span>
                    )}
                  </span>
                ))}
                {coverage.chapters.length > 0 && coverage.topics.length > 0 && (
                  <span className="text-stone-300 dark:text-stone-600 px-0.5 select-none">·</span>
                )}
                {coverage.topics.map((topic, idx) => (
                  <span
                    key={`topic-${topic}-${idx}`}
                    className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-normal bg-stone-100 text-stone-700 border border-stone-200/80 dark:bg-stone-800/80 dark:text-stone-300 dark:border-stone-700 shadow-xs"
                  >
                    {topic}
                  </span>
                ))}
              </div>
            </div>
          )}
          {generatedResult.warnings.length > 0 && (
            <div className="result-warnings">
              {generatedResult.warnings.map((w, i) => (
                <p key={i}>⚠️ {w}</p>
              ))}
            </div>
          )}
          <div className="result-actions flex items-center gap-2">
            <Button
              className="btn-primary"
              onClick={() => onPlayPack(generatedResult.pack)}
            >
              <Play size={16} fill="currentColor" />
              {t.upload.playSoloRun}
            </Button>
            {onHostArena && (
              <Button
                variant="outline"
                className="btn-arena"
                onClick={() => onHostArena(generatedResult.pack)}
              >
                <Users size={16} />
                {t.upload.hostInArena}
              </Button>
            )}
          </div>
        </div>
      )}

      {/* Preview Success Card */}
      {previewResult && !generatedResult && (
        <div className="result-card result-preview">
          <div className="result-header">
            <FileText size={20} className="text-blue-600" />
            <div>
              <strong>{t.upload.previewExtractedTitle}: {previewResult.fileName}</strong>
              <span>
                {previewResult.sources.length} {t.upload.blocksWord} · {previewResult.characterCount.toLocaleString()} {t.upload.charactersWord}
              </span>
            </div>
          </div>
          <p className="text-xs text-muted-foreground mt-2">
            {t.upload.previewLoadedDesc}
          </p>
          <div className="result-actions">
            <Button
              className="btn-primary"
              onClick={() => handleSubmit("generate")}
            >
              <Zap size={16} />
              {t.upload.generateQuestionsNowPrefix} {questionCount} {t.upload.generateQuestionsNowSuffix}
            </Button>
          </div>
        </div>
      )}
        </>
      )}

      <PricingModal
        open={pricingOpen}
        onClose={() => setPricingOpen(false)}
        initialReason={pricingReason}
      />
    </div>
  );
}
