"use client";

import React, { useState, useCallback, useMemo, useRef } from "react";
import { useDropzone } from "react-dropzone";
import {
  UploadCloud,
  Zap,
  AlertCircle,
  CheckCircle2,
  Play,
  X,
  Sparkles,
  Calendar,
  BookOpen,
  Loader2,
  Lock,
  Layers,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/lib/i18n/context";
import { useAuth } from "@/lib/auth/context";
import { useUserTier, type ClientQuotaSummary } from "@/hooks/use-user-tier";
import { PricingModal } from "@/components/pricing/pricing-modal";
import { NoteRenderer } from "@/components/notes/note-renderer";
import { optimizeUploadFileIfNeeded } from "@/lib/ingestion/client-compress";
import {
  extractSlidesInBrowser,
  ClientSlideExtractionError,
  type ExtractedSlideDeck,
} from "@/lib/notes/client-extract-slides";
import {
  createCourseExam,
  saveCourse,
  getCourse,
  splitFilesIntoThreeNights,
  updateNightProgress,
  type NightIndex,
} from "@/lib/game/course-exam";
import { formatRejectionError } from "@/lib/utils/format-upload-error";
import type { StudyPack } from "@/lib/schemas/question";
import type { ClutchNote, PublishedHandout } from "@/lib/schemas/notes";
import type {
  ParsedDocument,
  GenerationResult,
  IngestionOptions,
  SourceBlock,
} from "@/lib/schemas/ingestion";

const MAX_COMBINED_NOTES_CHARS = 120_000;
const MAX_SINGLE_FILE_BYTES = 25 * 1024 * 1024;
const MULTIPART_FALLBACK_MAX_BYTES = 4.5 * 1024 * 1024;

export interface SurvivalNightUploadProps {
  onPackGenerated: (
    pack: StudyPack,
    doc: ParsedDocument,
    references?: GenerationResult["references"],
  ) => void;
  onPlayPack: (pack: StudyPack) => void;
  onDocumentPreviewed: (doc: ParsedDocument) => void;
}

interface NightGenerationState {
  generatingSheet: boolean;
  generatingQuickCheck: boolean;
  note: ClutchNote | PublishedHandout | null;
  sources: SourceBlock[];
  pack: StudyPack | null;
  notesError: string | null;
  notesNeedsAuth: boolean;
  notesNeedsUpgrade: boolean;
  quizError: string | null;
  quizNeedsAuth: boolean;
  quizNeedsUpgrade: boolean;
}

function createInitialNightState(): NightGenerationState {
  return {
    generatingSheet: false,
    generatingQuickCheck: false,
    note: null,
    sources: [],
    pack: null,
    notesError: null,
    notesNeedsAuth: false,
    notesNeedsUpgrade: false,
    quizError: null,
    quizNeedsAuth: false,
    quizNeedsUpgrade: false,
  };
}

function formatTemplate(
  template: string,
  values: Record<string, string | number>,
): string {
  return Object.entries(values).reduce(
    (acc, [key, val]) => acc.replaceAll(`{${key}}`, String(val)),
    template,
  );
}

function formatBytesLabel(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function SurvivalNightUpload({
  onPackGenerated,
  onPlayPack,
  onDocumentPreviewed,
}: SurvivalNightUploadProps) {
  const { t, language } = useLanguage();
  const { user, session, openAuthModal } = useAuth();
  const {
    tier,
    limits,
    guestTrial,
    refreshQuota,
    updateQuotaFromResponse,
    updateGuestTrialFromResponse,
  } = useUserTier();

  const [courseId] = useState<string>(
    () => `course-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  );
  const [courseTitle, setCourseTitle] = useState("");
  const [examDateIso, setExamDateIso] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [dropError, setDropError] = useState<string | null>(null);
  const [pricingOpen, setPricingOpen] = useState(false);
  const [pricingReason, setPricingReason] = useState<string | null>(null);

  const [nightStates, setNightStates] = useState<
    Record<NightIndex, NightGenerationState>
  >({
    1: createInitialNightState(),
    2: createInitialNightState(),
    3: createInitialNightState(),
  });

  const abortControllersRef = useRef<
    Partial<Record<NightIndex, AbortController>>
  >({});

  const maxFilesAllowed = Math.max(1, Math.min(12, limits.maxFilesPerUpload));
  const nightBuckets = useMemo(() => splitFilesIntoThreeNights(files), [files]);

  const ensureCourseSaved = useCallback(
    (titleOverride?: string, dateOverride?: string) => {
      const resolvedTitle =
        (titleOverride ?? courseTitle).trim() || t.cramFlow.defaultCourseTitle;
      const resolvedDate = dateOverride ?? examDateIso;
      const existing = getCourse(courseId);
      if (existing) {
        saveCourse({
          ...existing,
          title: resolvedTitle,
          examDateIso: resolvedDate,
          updatedAt: new Date().toISOString(),
        });
        return;
      }
      const created = createCourseExam({
        id: courseId,
        title: resolvedTitle,
        examDateIso: resolvedDate,
      });
      saveCourse(created);
    },
    [courseId, courseTitle, examDateIso, t.cramFlow.defaultCourseTitle],
  );

  const updateNightState = useCallback(
    (
      nightIndex: NightIndex,
      updater: (prev: NightGenerationState) => NightGenerationState,
    ) => {
      setNightStates((prev) => ({
        ...prev,
        [nightIndex]: updater(prev[nightIndex]),
      }));
    },
    [],
  );

  const onDrop = useCallback(
    (acceptedFiles: File[]) => {
      if (!acceptedFiles || acceptedFiles.length === 0) return;

      const oversized = acceptedFiles.some(
        (f) => f.size > MAX_SINGLE_FILE_BYTES,
      );
      if (oversized) {
        setDropError(t.cramFlow.unifiedFileTooLargeSingle);
        return;
      }

      setDropError(null);
      setFiles((prev) => {
        const existingKeys = new Set(prev.map((f) => `${f.name}-${f.size}`));
        const fresh = acceptedFiles.filter(
          (f) => !existingKeys.has(`${f.name}-${f.size}`),
        );
        const combined = [...prev, ...fresh];
        if (combined.length > maxFilesAllowed && limits.maxFilesPerUpload <= 1) {
          setPricingReason(t.cramFlow.freeTierSingleFileHint);
          setPricingOpen(true);
        }
        return combined.slice(0, maxFilesAllowed);
      });
    },
    [
      limits.maxFilesPerUpload,
      maxFilesAllowed,
      t.cramFlow.freeTierSingleFileHint,
      t.cramFlow.unifiedFileTooLargeSingle,
    ],
  );

  const { getRootProps, getInputProps, isDragActive, fileRejections } =
    useDropzone({
      onDrop,
      maxFiles: maxFilesAllowed,
      multiple: maxFilesAllowed > 1,
      maxSize: MAX_SINGLE_FILE_BYTES,
      accept: {
        "application/pdf": [".pdf"],
        "application/vnd.openxmlformats-officedocument.presentationml.presentation":
          [".pptx"],
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document":
          [".docx"],
        "text/plain": [".txt"],
      },
    });

  const handleRemoveFile = useCallback((targetFile: File) => {
    setFiles((prev) => prev.filter((f) => f !== targetFile));
    setDropError(null);
  }, []);

  const handleClearFiles = useCallback(() => {
    setFiles([]);
    setDropError(null);
    setNightStates({
      1: createInitialNightState(),
      2: createInitialNightState(),
      3: createInitialNightState(),
    });
  }, []);

  const resolveAccessToken = useCallback(async (): Promise<
    string | undefined
  > => {
    let token = session?.access_token;
    if (!token) {
      try {
        const { getSupabaseBrowserClient } = await import(
          "@/lib/supabase/client"
        );
        const supabase = getSupabaseBrowserClient();
        if (supabase) {
          const { data } = await supabase.auth.getSession();
          token = data.session?.access_token;
        }
      } catch {
        // Ignore storage errors
      }
    }
    return token;
  }, [session?.access_token]);

  const mapSlideExtractionError = useCallback(
    (err: ClientSlideExtractionError): string => {
      switch (err.code) {
        case "FILE_TOO_LARGE":
          return t.cramFlow.unifiedFileTooLargeSingle;
        case "UNSUPPORTED_FILE_TYPE":
          return t.cramFlow.notesUnsupportedFormatError;
        case "TOO_MUCH_TEXT":
          return t.cramFlow.unifiedExtractedTooLarge;
        case "INVALID_FILE":
          return t.notes.errInvalidFileType;
        case "TOO_MANY_PAGES":
        case "OCR_REQUIRED":
        case "PASSWORD_PROTECTED_PDF":
        default:
          return t.cramFlow.unifiedErrorFallback;
      }
    },
    [t.cramFlow, t.notes.errInvalidFileType],
  );

  const runNotesForNight = useCallback(
    async (
      nightIndex: NightIndex,
      bucketFiles: File[],
      token: string | undefined,
      signal: AbortSignal,
    ) => {
      if (!user && !token) {
        updateNightState(nightIndex, (prev) => ({
          ...prev,
          generatingSheet: false,
          notesError: t.cramFlow.signInForNotesPrompt,
          notesNeedsAuth: true,
        }));
        return;
      }

      if (!limits.canUseClutchNotes) {
        updateNightState(nightIndex, (prev) => ({
          ...prev,
          generatingSheet: false,
          notesError: t.cramFlow.unifiedUpgradeRequiredError,
          notesNeedsUpgrade: true,
        }));
        return;
      }

      const slideFiles = bucketFiles.filter((f) =>
        /\.(pdf|pptx)$/i.test(f.name),
      );
      if (slideFiles.length === 0) {
        updateNightState(nightIndex, (prev) => ({
          ...prev,
          generatingSheet: false,
          notesError: t.cramFlow.notesUnsupportedFormatError,
        }));
        return;
      }

      try {
        let extractedSources: SourceBlock[] = [];
        let requestBody: BodyInit;
        const headers: Record<string, string> = {};

        if (process.env.NODE_ENV !== "production") {
          headers["x-test-tier"] =
            tier && tier !== "contender" ? tier : "contender";
        }
        if (token) {
          headers["Authorization"] = `Bearer ${token}`;
        }

        if (slideFiles.length === 1) {
          const singleFile = slideFiles[0];
          let extracted: ExtractedSlideDeck | null = null;
          let useMultipartFallback = false;

          try {
            extracted = await extractSlidesInBrowser(singleFile, signal);
          } catch (err: unknown) {
            if (err instanceof Error && err.name === "AbortError") {
              return;
            }
            if (err instanceof ClientSlideExtractionError) {
              throw err;
            }
            if (singleFile.size <= MULTIPART_FALLBACK_MAX_BYTES) {
              useMultipartFallback = true;
            } else {
              throw new Error("LOCAL_EXTRACTION_FAILED");
            }
          }

          if (!useMultipartFallback && extracted) {
            extractedSources = extracted.sources;
            headers["Content-Type"] = "application/json";
            requestBody = JSON.stringify({
              fileName: extracted.fileName,
              slideCount: extracted.slideCount,
              sources: extracted.sources,
              warnings: extracted.warnings,
              ...(extracted.fileSha256
                ? { fileSha256: extracted.fileSha256 }
                : {}),
            });
          } else {
            const formData = new FormData();
            formData.append("file", singleFile);
            requestBody = formData;
          }
        } else {
          const decks: ExtractedSlideDeck[] = [];
          for (const sf of slideFiles) {
            const deck = await extractSlidesInBrowser(sf, signal);
            decks.push(deck);
          }

          let seq = 0;
          let totalChars = 0;
          let totalSlides = 0;
          const combinedWarnings: string[] = [];
          const combinedSources: SourceBlock[] = [];

          for (const deck of decks) {
            totalSlides += deck.slideCount;
            combinedWarnings.push(...deck.warnings);
            for (const src of deck.sources) {
              seq += 1;
              totalChars += src.text.length;
              if (totalChars > MAX_COMBINED_NOTES_CHARS) {
                throw new ClientSlideExtractionError(
                  "TOO_MUCH_TEXT",
                  t.cramFlow.unifiedExtractedTooLarge,
                  true,
                );
              }
              combinedSources.push({
                id: `slide-${seq}`,
                label: `Slide ${seq}`,
                text: src.text,
              });
            }
          }

          extractedSources = combinedSources;
          headers["Content-Type"] = "application/json";
          requestBody = JSON.stringify({
            fileName: slideFiles
              .map((f) => f.name)
              .join(" + ")
              .slice(0, 120),
            slideCount: Math.max(1, totalSlides),
            sources: combinedSources,
            warnings: combinedWarnings,
          });
        }

        const res = await fetch("/api/notes/generate", {
          method: "POST",
          headers,
          body: requestBody,
          signal,
        });

        let data: Record<string, any> | null = null;
        try {
          const rawText = await res.text();
          data = JSON.parse(rawText);
        } catch {
          data = null;
        }

        if (data?.quota) {
          updateQuotaFromResponse(data.quota as ClientQuotaSummary);
        } else if (res.ok || res.status === 429) {
          void refreshQuota();
        }

        if (!res.ok || !data || !data.ok || !data.note) {
          if (res.status === 401) {
            openAuthModal(t.cramFlow.signInForNotesPrompt);
            updateNightState(nightIndex, (prev) => ({
              ...prev,
              generatingSheet: false,
              notesError: t.cramFlow.signInForNotesPrompt,
              notesNeedsAuth: true,
            }));
            return;
          }
          if (res.status === 403) {
            updateNightState(nightIndex, (prev) => ({
              ...prev,
              generatingSheet: false,
              notesError: t.cramFlow.unifiedUpgradeRequiredError,
              notesNeedsUpgrade: true,
            }));
            return;
          }
          if (res.status === 413) {
            updateNightState(nightIndex, (prev) => ({
              ...prev,
              generatingSheet: false,
              notesError: t.cramFlow.unifiedPayloadTooLargeError,
            }));
            return;
          }
          if (res.status === 429) {
            updateNightState(nightIndex, (prev) => ({
              ...prev,
              generatingSheet: false,
              notesError: t.cramFlow.unifiedQuotaExceededError,
              notesNeedsUpgrade: true,
            }));
            return;
          }
          if (res.status === 504) {
            updateNightState(nightIndex, (prev) => ({
              ...prev,
              generatingSheet: false,
              notesError: t.cramFlow.unifiedTimeoutError,
            }));
            return;
          }

          updateNightState(nightIndex, (prev) => ({
            ...prev,
            generatingSheet: false,
            notesError: t.cramFlow.unifiedErrorFallback,
          }));
          return;
        }

        const resolvedSources =
          Array.isArray(data.sources) && data.sources.length > 0
            ? (data.sources as SourceBlock[])
            : extractedSources;

        updateNightProgress(courseId, nightIndex, {
          sheetViewedAt: new Date().toISOString(),
        });

        updateNightState(nightIndex, (prev) => ({
          ...prev,
          generatingSheet: false,
          note: data.note as ClutchNote,
          sources: resolvedSources,
          notesError: null,
          notesNeedsAuth: false,
          notesNeedsUpgrade: false,
        }));
      } catch (err: unknown) {
        if (err instanceof Error && err.name === "AbortError") {
          updateNightState(nightIndex, (prev) => ({
            ...prev,
            generatingSheet: false,
          }));
          return;
        }

        const friendlyError =
          err instanceof ClientSlideExtractionError
            ? mapSlideExtractionError(err)
            : err instanceof TypeError
              ? t.cramFlow.unifiedNetworkError
              : t.cramFlow.unifiedErrorFallback;

        updateNightState(nightIndex, (prev) => ({
          ...prev,
          generatingSheet: false,
          notesError: friendlyError,
        }));
      }
    },
    [
      courseId,
      limits.canUseClutchNotes,
      mapSlideExtractionError,
      openAuthModal,
      refreshQuota,
      t.cramFlow,
      tier,
      updateNightState,
      updateQuotaFromResponse,
      user,
    ],
  );

  const runQuizForNight = useCallback(
    async (
      nightIndex: NightIndex,
      bucketFiles: File[],
      token: string | undefined,
      signal: AbortSignal,
    ) => {
      if (!user && guestTrial && guestTrial.remainingDecks <= 0) {
        openAuthModal("guest_limit_reached");
        updateNightState(nightIndex, (prev) => ({
          ...prev,
          generatingQuickCheck: false,
          quizError: t.upload.guestLimitError,
          quizNeedsAuth: true,
        }));
        return;
      }

      try {
        const options: IngestionOptions = {
          operation: "generate",
          mode: limits.canUseConceptRemix ? "variants" : "exact",
          questionCount: Math.max(1, Math.min(15, limits.maxQuestionsPerRun)),
          language: language === "vi" ? "vi" : "en",
          focus: "",
          multiFile: bucketFiles.length > 1,
          courseId,
          nightIndex,
        };

        const formData = new FormData();
        if (bucketFiles.length === 1) {
          formData.set("file", bucketFiles[0]);
        } else {
          bucketFiles.forEach((f) => formData.append("files", f));
        }
        formData.set("options", JSON.stringify(options));

        const endpoint =
          bucketFiles.length > 1 ? "/api/ingest/multi" : "/api/ingest";

        const headers: Record<string, string> = {};
        if (token) {
          headers["Authorization"] = `Bearer ${token}`;
        }
        if (
          process.env.NODE_ENV !== "production" &&
          tier &&
          tier !== "contender"
        ) {
          headers["x-test-tier"] = tier;
        }

        const res = await fetch(endpoint, {
          method: "POST",
          headers,
          body: formData,
          signal,
        });

        let data: Record<string, any> | null = null;
        try {
          const rawText = await res.text();
          data = JSON.parse(rawText);
        } catch {
          data = null;
        }

        if (user && data?.quota) {
          updateQuotaFromResponse(data.quota as ClientQuotaSummary);
        } else if (!user && data?.guestTrial) {
          updateGuestTrialFromResponse(data.guestTrial);
        } else if (res.ok || res.status === 429 || res.status === 401) {
          void refreshQuota();
        }

        if (!res.ok || !data || !data.ok || !data.pack || !data.document) {
          const errCode = data?.error?.code as string | undefined;

          if (
            !user &&
            (res.status === 401 ||
              res.status === 429 ||
              errCode === "AUTH_REQUIRED")
          ) {
            openAuthModal("guest_limit_reached");
            updateNightState(nightIndex, (prev) => ({
              ...prev,
              generatingQuickCheck: false,
              quizError: t.upload.guestLimitError,
              quizNeedsAuth: true,
            }));
            return;
          }

          if (res.status === 401 || errCode === "AUTH_REQUIRED") {
            openAuthModal("auth_required");
            updateNightState(nightIndex, (prev) => ({
              ...prev,
              generatingQuickCheck: false,
              quizError: t.cramFlow.signInForNotesPrompt,
              quizNeedsAuth: true,
            }));
            return;
          }

          if (res.status === 403 || errCode === "TIER_UPGRADE_REQUIRED") {
            updateNightState(nightIndex, (prev) => ({
              ...prev,
              generatingQuickCheck: false,
              quizError: t.cramFlow.unifiedUpgradeRequiredError,
              quizNeedsUpgrade: true,
            }));
            return;
          }

          if (res.status === 413) {
            updateNightState(nightIndex, (prev) => ({
              ...prev,
              generatingQuickCheck: false,
              quizError: t.cramFlow.unifiedPayloadTooLargeError,
            }));
            return;
          }

          if (
            res.status === 429 ||
            errCode === "COGS_CEILING_EXCEEDED" ||
            errCode === "WINDOW_QUOTA_EXCEEDED" ||
            errCode === "QUOTA_EXCEEDED"
          ) {
            updateNightState(nightIndex, (prev) => ({
              ...prev,
              generatingQuickCheck: false,
              quizError: t.cramFlow.unifiedQuotaExceededError,
              quizNeedsUpgrade: true,
            }));
            return;
          }

          if (res.status === 504) {
            updateNightState(nightIndex, (prev) => ({
              ...prev,
              generatingQuickCheck: false,
              quizError: t.cramFlow.unifiedTimeoutError,
            }));
            return;
          }

          updateNightState(nightIndex, (prev) => ({
            ...prev,
            generatingQuickCheck: false,
            quizError: t.cramFlow.unifiedErrorFallback,
          }));
          return;
        }

        const generatedPack = data.pack as StudyPack;
        const parsedDoc = data.document as ParsedDocument;
        const references = data.references as GenerationResult["references"];

        onPackGenerated(generatedPack, parsedDoc, references);
        onDocumentPreviewed(parsedDoc);
        updateNightProgress(courseId, nightIndex, {
          packIds: [generatedPack.id],
        });

        updateNightState(nightIndex, (prev) => ({
          ...prev,
          generatingQuickCheck: false,
          pack: generatedPack,
          quizError: null,
          quizNeedsAuth: false,
          quizNeedsUpgrade: false,
        }));
      } catch (err: unknown) {
        if (err instanceof Error && err.name === "AbortError") {
          updateNightState(nightIndex, (prev) => ({
            ...prev,
            generatingQuickCheck: false,
          }));
          return;
        }

        updateNightState(nightIndex, (prev) => ({
          ...prev,
          generatingQuickCheck: false,
          quizError:
            err instanceof TypeError
              ? t.cramFlow.unifiedNetworkError
              : t.cramFlow.unifiedErrorFallback,
        }));
      }
    },
    [
      courseId,
      guestTrial,
      language,
      limits.canUseConceptRemix,
      limits.maxQuestionsPerRun,
      onDocumentPreviewed,
      onPackGenerated,
      openAuthModal,
      refreshQuota,
      t.cramFlow,
      t.upload.guestLimitError,
      tier,
      updateGuestTrialFromResponse,
      updateNightState,
      updateQuotaFromResponse,
      user,
    ],
  );

  const handleGenerateNight = useCallback(
    async (nightIndex: NightIndex) => {
      const rawFiles = nightBuckets[nightIndex - 1];
      if (!rawFiles || rawFiles.length === 0) return;

      abortControllersRef.current[nightIndex]?.abort();
      const controller = new AbortController();
      abortControllersRef.current[nightIndex] = controller;

      ensureCourseSaved();

      updateNightState(nightIndex, (prev) => ({
        ...prev,
        generatingSheet: true,
        generatingQuickCheck: true,
        notesError: null,
        notesNeedsAuth: false,
        notesNeedsUpgrade: false,
        quizError: null,
        quizNeedsAuth: false,
        quizNeedsUpgrade: false,
      }));

      const optimizedFiles: File[] = [];
      for (const file of rawFiles) {
        try {
          const { file: optFile } = await optimizeUploadFileIfNeeded(
            file,
            controller.signal,
          );
          optimizedFiles.push(optFile);
        } catch {
          optimizedFiles.push(file);
        }
      }

      if (controller.signal.aborted) return;

      const token = await resolveAccessToken();

      await Promise.allSettled([
        runNotesForNight(nightIndex, optimizedFiles, token, controller.signal),
        runQuizForNight(nightIndex, optimizedFiles, token, controller.signal),
      ]);
    },
    [
      ensureCourseSaved,
      nightBuckets,
      resolveAccessToken,
      runNotesForNight,
      runQuizForNight,
      updateNightState,
    ],
  );

  const nightMetaList: Array<{ index: NightIndex; label: string }> = [
    { index: 1, label: t.cramFlow.night1BucketLabel },
    { index: 2, label: t.cramFlow.night2BucketLabel },
    { index: 3, label: t.cramFlow.night3BucketLabel },
  ];

  return (
    <div className="space-y-4">
      {/* Header Summary */}
      <div className="rounded-xl border border-[#e2e5dc] bg-[#fafbf9] p-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-[#1c211a] flex items-center gap-2">
              <Layers size={16} className="text-[#e85d2a]" />
              <span>{t.cramFlow.unifiedTitle}</span>
            </h3>
            <p className="text-xs text-[#5a6452] mt-1 leading-relaxed">
              {t.cramFlow.unifiedSubtitle}
            </p>
          </div>
          {files.length > 0 && (
            <button
              type="button"
              onClick={handleClearFiles}
              className="text-xs font-semibold text-[#5a6452] hover:text-[#1c211a] underline cursor-pointer"
            >
              {t.cramFlow.clearCourseFiles}
            </button>
          )}
        </div>

        {/* Course Title & Exam Date Inputs */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          <div className="space-y-1">
            <label
              htmlFor="survival-course-title"
              className="flex items-center gap-1.5 text-xs font-semibold text-[#1c211a]"
            >
              <BookOpen size={13} className="text-[#5a6452]" />
              <span>{t.cramFlow.courseTitleLabel}</span>
            </label>
            <input
              id="survival-course-title"
              type="text"
              maxLength={120}
              value={courseTitle}
              placeholder={t.cramFlow.courseTitlePlaceholder}
              onChange={(e) => {
                const nextTitle = e.target.value;
                setCourseTitle(nextTitle);
                if (files.length > 0) {
                  ensureCourseSaved(nextTitle, examDateIso);
                }
              }}
              className="w-full rounded-lg border border-[#e2e5dc] bg-white px-3 py-2 text-xs text-[#1c211a] placeholder:text-[#86907d] focus:border-[#e85d2a] focus:outline-none"
            />
          </div>

          <div className="space-y-1">
            <label
              htmlFor="survival-exam-date"
              className="flex items-center gap-1.5 text-xs font-semibold text-[#1c211a]"
            >
              <Calendar size={13} className="text-[#5a6452]" />
              <span>{t.cramFlow.examDateInputLabel}</span>
            </label>
            <input
              id="survival-exam-date"
              type="date"
              value={examDateIso}
              onChange={(e) => {
                const nextDate = e.target.value;
                setExamDateIso(nextDate);
                if (files.length > 0) {
                  ensureCourseSaved(courseTitle, nextDate);
                }
              }}
              className="w-full rounded-lg border border-[#e2e5dc] bg-white px-3 py-2 text-xs text-[#1c211a] focus:border-[#e85d2a] focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Free Tier 1-File Hint */}
      {limits.maxFilesPerUpload <= 1 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900">
          <span className="flex items-center gap-2">
            <Lock size={14} className="shrink-0 text-amber-700" />
            <span>{t.cramFlow.freeTierSingleFileHint}</span>
          </span>
          <button
            type="button"
            onClick={() => {
              setPricingReason(t.cramFlow.freeTierSingleFileHint);
              setPricingOpen(true);
            }}
            className="inline-flex items-center gap-1 font-bold text-[#18181b] bg-[#e85d2a] hover:bg-[#d14d1d] px-2.5 py-1 rounded-lg transition-colors cursor-pointer"
          >
            <Sparkles size={12} />
            <span>{t.cramFlow.upgradeToMultiFile}</span>
          </button>
        </div>
      )}

      {/* Multi-file Dropzone */}
      <div
        {...getRootProps()}
        className={`dropzone ${isDragActive ? "dropzone-active" : ""} ${files.length > 0 ? "dropzone-has-file" : ""}`}
      >
        <input
          {...getInputProps()}
          aria-label={formatTemplate(t.cramFlow.dropzoneTitle, {
            max: maxFilesAllowed,
          })}
        />
        <div className="dropzone-content">
          <div className="dropzone-icon">
            <UploadCloud size={28} />
          </div>
          <div>
            <strong>
              {formatTemplate(t.cramFlow.dropzoneTitle, {
                max: maxFilesAllowed,
              })}
            </strong>
            <span>
              {formatTemplate(t.cramFlow.dropzoneHint, {
                max: maxFilesAllowed,
              })}
            </span>
          </div>
        </div>
      </div>

      {(dropError || fileRejections.length > 0) && (
        <div className="upload-error-box" role="alert">
          <AlertCircle size={16} />
          <span>
            {dropError ||
              formatRejectionError(
                fileRejections[0].errors[0],
                t.upload.fileTypes,
              )}
          </span>
        </div>
      )}

      {/* 3-Night Buckets */}
      <div className="space-y-4">
        {nightMetaList.map(({ index, label }) => {
          const bucketFiles = nightBuckets[index - 1];
          const state = nightStates[index];
          const isBusy = state.generatingSheet || state.generatingQuickCheck;
          const fileCountBadge =
            bucketFiles.length === 1
              ? t.cramFlow.singleFileCountLabel
              : formatTemplate(t.cramFlow.filesCountLabel, {
                  n: bucketFiles.length,
                });

          return (
            <section
              key={index}
              aria-label={label}
              className="rounded-xl border border-[#e2e5dc] bg-[#fafbf9] p-4 space-y-3"
            >
              {/* Night Header & CTA */}
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[#1c211a] text-[#fafbf9] text-xs font-bold">
                    {label}
                  </span>
                  <span className="text-xs font-medium text-[#5a6452]">
                    {fileCountBadge}
                  </span>
                  {state.note && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-semibold">
                      <CheckCircle2 size={12} />
                      <span>{t.cramFlow.sheetReadyBadge}</span>
                    </span>
                  )}
                  {state.pack && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-semibold">
                      <CheckCircle2 size={12} />
                      <span>
                        {formatTemplate(t.cramFlow.quickCheckReadyBadge, {
                          n: state.pack.questions.length,
                        })}
                      </span>
                    </span>
                  )}
                </div>

                <Button
                  type="button"
                  disabled={bucketFiles.length === 0 || isBusy}
                  onClick={() => handleGenerateNight(index)}
                  className="bg-[#e85d2a] hover:bg-[#d14d1d] text-[#18181b] font-bold text-xs px-3.5 py-2 rounded-lg flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isBusy ? (
                    <Loader2 size={14} className="animate-spin" />
                  ) : (
                    <Zap size={14} />
                  )}
                  <span>
                    {state.note || state.pack
                      ? t.cramFlow.regenerateNightCta
                      : t.cramFlow.generateNightCta}
                  </span>
                </Button>
              </div>

              {/* Files in Night Bucket */}
              {bucketFiles.length === 0 ? (
                <p className="text-xs text-[#67705f] italic py-1">
                  {t.cramFlow.emptyBucketHint}
                </p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {bucketFiles.map((file, fileIdx) => {
                    const ext =
                      file.name.split(".").pop()?.toUpperCase() || "FILE";
                    return (
                      <div
                        key={`${file.name}-${file.size}-${fileIdx}`}
                        className="inline-flex items-center gap-2 rounded-lg border border-[#e2e5dc] bg-white px-2.5 py-1.5 text-xs text-[#1c211a]"
                      >
                        <span className="px-1.5 py-0.5 rounded bg-[#f3f5ee] text-[10px] font-bold text-[#424c3a]">
                          {ext}
                        </span>
                        <span
                          className="max-w-[180px] truncate font-medium"
                          title={file.name}
                        >
                          {file.name}
                        </span>
                        <span className="text-[11px] text-[#67705f]">
                          {formatBytesLabel(file.size)}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleRemoveFile(file)}
                          disabled={isBusy}
                          aria-label={`${t.cramFlow.removeFileAria}: ${file.name}`}
                          title={t.cramFlow.removeFileAria}
                          className="text-[#67705f] hover:text-[#1c211a] cursor-pointer disabled:opacity-40"
                        >
                          <X size={13} />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Live Generation Status */}
              {isBusy && (
                <div className="flex flex-wrap items-center gap-3 rounded-lg border border-[#e2e5dc] bg-white px-3 py-2 text-xs text-[#1c211a]">
                  {state.generatingSheet && (
                    <span className="inline-flex items-center gap-1.5 font-medium">
                      <Loader2
                        size={13}
                        className="animate-spin text-[#e85d2a]"
                      />
                      <span>{t.cramFlow.statusGeneratingSheet}</span>
                    </span>
                  )}
                  {state.generatingQuickCheck && (
                    <span className="inline-flex items-center gap-1.5 font-medium">
                      <Loader2
                        size={13}
                        className="animate-spin text-[#e85d2a]"
                      />
                      <span>{t.cramFlow.statusGeneratingQuickCheck}</span>
                    </span>
                  )}
                </div>
              )}

              {/* Partial / Inline Errors */}
              {state.notesError && (
                <div
                  role="alert"
                  className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-950 flex flex-wrap items-center justify-between gap-2"
                >
                  <div className="flex items-start gap-2">
                    <AlertCircle
                      size={15}
                      className="text-amber-700 shrink-0 mt-0.5"
                    />
                    <span>
                      <strong>{t.cramFlow.notesPartialFailurePrefix}</strong>{" "}
                      {state.notesError}
                    </span>
                  </div>
                  {state.notesNeedsAuth && (
                    <Button
                      type="button"
                      size="sm"
                      onClick={() =>
                        openAuthModal(t.cramFlow.signInForNotesPrompt)
                      }
                      className="bg-[#e85d2a] hover:bg-[#d14d1d] text-[#18181b] font-bold text-xs cursor-pointer"
                    >
                      {t.cramFlow.signInCta}
                    </Button>
                  )}
                  {state.notesNeedsUpgrade && (
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => {
                        setPricingReason(state.notesError);
                        setPricingOpen(true);
                      }}
                      className="bg-[#e85d2a] hover:bg-[#d14d1d] text-[#18181b] font-bold text-xs cursor-pointer"
                    >
                      {t.cramFlow.upgradeToMultiFile}
                    </Button>
                  )}
                </div>
              )}

              {state.quizError && (
                <div
                  role="alert"
                  className="rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-900 flex flex-wrap items-center justify-between gap-2"
                >
                  <div className="flex items-start gap-2">
                    <AlertCircle
                      size={15}
                      className="text-red-600 shrink-0 mt-0.5"
                    />
                    <span>
                      <strong>{t.cramFlow.quizPartialFailurePrefix}</strong>{" "}
                      {state.quizError}
                    </span>
                  </div>
                  {state.quizNeedsAuth && (
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => openAuthModal("guest_limit_reached")}
                      className="bg-[#e85d2a] hover:bg-[#d14d1d] text-[#18181b] font-bold text-xs cursor-pointer"
                    >
                      {t.upload.signInFreeCta}
                    </Button>
                  )}
                  {state.quizNeedsUpgrade && (
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => {
                        setPricingReason(state.quizError);
                        setPricingOpen(true);
                      }}
                      className="bg-[#e85d2a] hover:bg-[#d14d1d] text-[#18181b] font-bold text-xs cursor-pointer"
                    >
                      {t.cramFlow.upgradeToMultiFile}
                    </Button>
                  )}
                </div>
              )}

              {/* Survival Sheet Rendered Immediately */}
              {state.note && (
                <div className="pt-2">
                  <NoteRenderer
                    note={state.note}
                    sources={state.sources}
                    onNoteUpdated={(updated) =>
                      updateNightState(index, (prev) => ({
                        ...prev,
                        note: updated,
                      }))
                    }
                    onReset={() =>
                      updateNightState(index, (prev) => ({
                        ...prev,
                        note: null,
                        sources: [],
                      }))
                    }
                    canExportPdf={limits.canExportCheatSheet}
                    onUpgradeClick={() => setPricingOpen(true)}
                  />
                </div>
              )}

              {/* Prominent Start Quick-Check CTA Directly Below Sheet */}
              {state.pack && (
                <div className="pt-1">
                  <Button
                    type="button"
                    onClick={() => onPlayPack(state.pack!)}
                    className="w-full py-3 bg-[#e85d2a] hover:bg-[#d14d1d] text-[#18181b] font-bold text-sm rounded-xl flex items-center justify-center gap-2 shadow-xs cursor-pointer"
                  >
                    <Play size={16} fill="currentColor" />
                    <span>
                      {formatTemplate(t.cramFlow.startQuickCheckBtn, {
                        n: state.pack.questions.length,
                      })}
                    </span>
                  </Button>
                </div>
              )}
            </section>
          );
        })}
      </div>

      <PricingModal
        open={pricingOpen}
        onClose={() => setPricingOpen(false)}
        initialReason={pricingReason}
      />
    </div>
  );
}
