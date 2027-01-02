"use client";

import React, { useState, useCallback, useMemo, useRef, useEffect } from "react";
import { useDropzone, type FileRejection } from "react-dropzone";
import {
  UploadCloud,
  Zap,
  AlertCircle,
  CheckCircle2,
  Play,
  X,
  Sparkles,
  Loader2,
  ChevronDown,
  ChevronUp,
  FileText,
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
  ExamStylePreset,
  ParsedDocument,
  GenerationResult,
  IngestionOptions,
  SourceBlock,
} from "@/lib/schemas/ingestion";

const MAX_COMBINED_NOTES_CHARS = 120_000;
const MAX_COMBINED_QUIZ_CHARS = 180_000;
const MAX_SINGLE_FILE_BYTES = 25 * 1024 * 1024;
const MULTIPART_FALLBACK_MAX_BYTES = 4.2 * 1024 * 1024;
const MAX_COURSE_SLIDE_FILES = 12;
const MAX_PAST_EXAM_FILES = 3;
const MAX_PAST_EXAM_BLOCKS = 150;

interface ExtractedNightPayload {
  fileName: string;
  format: "pdf" | "pptx" | "mixed";
  fileCount: number;
  slideCount: number;
  notesSources: SourceBlock[];
  notesCharCount: number;
  quizSources: SourceBlock[];
  quizCharCount: number;
  warnings: string[];
  fileSha256?: string;
  allFilesExtracted: boolean;
  extractionError: string | null;
}

export interface SurvivalNightUploadProps {
  onPackGenerated: (
    pack: StudyPack,
    doc: ParsedDocument,
    references?: GenerationResult["references"],
  ) => void;
  onPlayPack: (pack: StudyPack) => void;
  onDocumentPreviewed: (doc: ParsedDocument) => void;
  onNoteGenerated?: (
    note: ClutchNote | PublishedHandout | null,
    sources: SourceBlock[],
  ) => void;
}

interface NightGenerationState {
  generatingSheet: boolean;
  generatingQuickCheck: boolean;
  cachedExtracted: ExtractedNightPayload | null;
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
    cachedExtracted: null,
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

function clearCachedExtractedAcrossNights(
  prev: Record<NightIndex, NightGenerationState>,
): Record<NightIndex, NightGenerationState> {
  return {
    1: { ...prev[1], cachedExtracted: null },
    2: { ...prev[2], cachedExtracted: null },
    3: { ...prev[3], cachedExtracted: null },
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
  onNoteGenerated,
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
  const [courseTitle] = useState("");
  const [examDateIso] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [dropError, setDropError] = useState<string | null>(null);
  const [pastExamOpen, setPastExamOpen] = useState(false);
  const [pastExamFiles, setPastExamFiles] = useState<File[]>([]);
  const [pastExamSources, setPastExamSources] = useState<SourceBlock[]>([]);
  const [pastExamExtracting, setPastExamExtracting] = useState(false);
  const [pastExamError, setPastExamError] = useState<string | null>(null);
  const [examStylePreset, setExamStylePreset] =
    useState<ExamStylePreset>("balanced_mixed");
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
  const pastExamFilesRef = useRef<File[]>([]);
  const lastEmittedNoteRef = useRef<ClutchNote | PublishedHandout | null>(null);

  useEffect(() => {
    if (!onNoteGenerated) return;
    const matchedNight = ([1, 2, 3] as NightIndex[]).find(
      (idx) => nightStates[idx].note !== null,
    );
    const nextNote = matchedNight ? nightStates[matchedNight].note : null;
    const nextSources = matchedNight ? nightStates[matchedNight].sources : [];
    if (lastEmittedNoteRef.current !== nextNote) {
      lastEmittedNoteRef.current = nextNote;
      onNoteGenerated(nextNote, nextSources);
    }
  }, [nightStates, onNoteGenerated]);
  const pastExamAbortRef = useRef<AbortController | null>(null);
  const pastExamCacheRef = useRef<{
    files: File[];
    promise: Promise<SourceBlock[]>;
    sources: SourceBlock[] | null;
  } | null>(null);

  const maxFilesAllowed = MAX_COURSE_SLIDE_FILES;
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
      setNightStates(clearCachedExtractedAcrossNights);
      setFiles((prev) => {
        const existingKeys = new Set(prev.map((f) => `${f.name}-${f.size}`));
        const fresh = acceptedFiles.filter(
          (f) => !existingKeys.has(`${f.name}-${f.size}`),
        );
        const combined = [...prev, ...fresh];
        return combined.slice(0, maxFilesAllowed);
      });
    },
    [maxFilesAllowed, t.cramFlow.unifiedFileTooLargeSingle],
  );

  const { getRootProps, getInputProps, isDragActive, fileRejections } =
    useDropzone({
      onDrop,
      maxFiles: maxFilesAllowed,
      multiple: true,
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
    setNightStates(clearCachedExtractedAcrossNights);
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

  const syncPastExamFilesAndExtract = useCallback(
    (nextFiles: File[]) => {
      pastExamAbortRef.current?.abort();
      pastExamFilesRef.current = nextFiles;
      setPastExamFiles(nextFiles);
      pastExamCacheRef.current = null;
      setPastExamSources([]);
      setPastExamError(null);

      if (nextFiles.length === 0) {
        setPastExamExtracting(false);
        return;
      }

      const controller = new AbortController();
      pastExamAbortRef.current = controller;
      setPastExamExtracting(true);

      const promise = (async (): Promise<SourceBlock[]> => {
        try {
          const blocks: SourceBlock[] = [];
          let totalChars = 0;

          for (let fileIdx = 0; fileIdx < nextFiles.length; fileIdx++) {
            controller.signal.throwIfAborted();
            const pastExamFile = nextFiles[fileIdx];
            const deck = await extractSlidesInBrowser(
              pastExamFile,
              controller.signal,
            );
            const cleanDocName =
              deck.fileName.replace(/\.[^/.]+$/, "").trim() || "Exam";

            for (const src of deck.sources) {
              const cleanText = src.text.trim();
              if (!cleanText) continue;

              const blockId = `exam-${fileIdx + 1}-${src.id}`.slice(0, 120);
              const blockLabel = `${cleanDocName} · ${src.label}`.slice(0, 80);
              blocks.push({
                id: blockId,
                label: blockLabel,
                text: cleanText,
              });
              totalChars += cleanText.length;

              if (blocks.length > MAX_PAST_EXAM_BLOCKS) {
                throw new ClientSlideExtractionError(
                  "TOO_MANY_PAGES",
                  t.cramFlow.pastExamTooManyPagesError,
                  true,
                );
              }
              if (totalChars > MAX_COMBINED_NOTES_CHARS) {
                throw new ClientSlideExtractionError(
                  "TOO_MUCH_TEXT",
                  t.cramFlow.unifiedExtractedTooLarge,
                  true,
                );
              }
            }
          }

          if (controller.signal.aborted) return [];
          setPastExamSources(blocks);
          if (pastExamCacheRef.current?.files === nextFiles) {
            pastExamCacheRef.current.sources = blocks;
          }
          return blocks;
        } catch (err: unknown) {
          if (err instanceof Error && err.name === "AbortError") {
            return [];
          }
          const rawMessage =
            err instanceof ClientSlideExtractionError
              ? err.code === "TOO_MANY_PAGES"
                ? t.cramFlow.pastExamTooManyPagesError
                : mapSlideExtractionError(err)
              : err instanceof Error
                ? err.message
                : t.cramFlow.unifiedErrorFallback;
          const code =
            err instanceof ClientSlideExtractionError
              ? err.code
              : "extraction-failed";
          setPastExamSources([]);
          setPastExamError(
            formatRejectionError(
              { code, message: rawMessage },
              t.cramFlow.unifiedErrorFallback,
            ),
          );
          return [];
        } finally {
          if (!controller.signal.aborted) {
            setPastExamExtracting(false);
          }
        }
      })();

      pastExamCacheRef.current = {
        files: nextFiles,
        promise,
        sources: null,
      };
    },
    [
      mapSlideExtractionError,
      t.cramFlow.pastExamTooManyPagesError,
      t.cramFlow.unifiedErrorFallback,
      t.cramFlow.unifiedExtractedTooLarge,
    ],
  );

  const onPastExamDrop = useCallback(
    (acceptedFiles: File[]) => {
      if (!acceptedFiles || acceptedFiles.length === 0) return;

      const oversized = acceptedFiles.some(
        (f) => f.size > MAX_SINGLE_FILE_BYTES,
      );
      if (oversized) {
        setPastExamError(
          formatRejectionError(
            {
              code: "file-too-large",
              message: `File is larger than ${MAX_SINGLE_FILE_BYTES} bytes`,
            },
            t.cramFlow.unifiedFileTooLargeSingle,
          ),
        );
        return;
      }

      const invalidType = acceptedFiles.some(
        (f) => !/\.(pdf|pptx)$/i.test(f.name),
      );
      if (invalidType) {
        setPastExamError(
          formatRejectionError(
            {
              code: "file-invalid-type",
              message: t.cramFlow.pastExamInvalidTypeError,
            },
            t.cramFlow.pastExamInvalidTypeError,
          ),
        );
        return;
      }

      const prevFiles = pastExamFilesRef.current;
      const existingKeys = new Set(prevFiles.map((f) => `${f.name}-${f.size}`));
      const fresh = acceptedFiles.filter(
        (f) => !existingKeys.has(`${f.name}-${f.size}`),
      );
      if (fresh.length === 0) return;

      if (prevFiles.length >= MAX_PAST_EXAM_FILES) {
        setPastExamError(
          formatRejectionError(
            {
              code: "too-many-files",
              message: t.cramFlow.pastExamMaxFilesError,
            },
            t.cramFlow.pastExamMaxFilesError,
          ),
        );
        return;
      }

      const nextFiles = [...prevFiles, ...fresh].slice(0, MAX_PAST_EXAM_FILES);
      syncPastExamFilesAndExtract(nextFiles);
    },
    [
      syncPastExamFilesAndExtract,
      t.cramFlow.pastExamInvalidTypeError,
      t.cramFlow.pastExamMaxFilesError,
      t.cramFlow.unifiedFileTooLargeSingle,
    ],
  );

  const onPastExamDropRejected = useCallback(
    (rejections: FileRejection[]) => {
      const firstError = rejections[0]?.errors[0];
      const message =
        firstError?.code === "too-many-files"
          ? t.cramFlow.pastExamMaxFilesError
          : formatRejectionError(firstError, t.cramFlow.pastExamInvalidTypeError);
      setPastExamError(message || t.cramFlow.pastExamInvalidTypeError);
    },
    [t.cramFlow.pastExamInvalidTypeError, t.cramFlow.pastExamMaxFilesError],
  );

  const {
    getRootProps: getPastExamRootProps,
    getInputProps: getPastExamInputProps,
    isDragActive: isPastExamDragActive,
  } = useDropzone({
    onDrop: onPastExamDrop,
    onDropRejected: onPastExamDropRejected,
    maxFiles: MAX_PAST_EXAM_FILES,
    multiple: true,
    maxSize: MAX_SINGLE_FILE_BYTES,
    accept: {
      "application/pdf": [".pdf"],
      "application/vnd.openxmlformats-officedocument.presentationml.presentation":
        [".pptx"],
    },
  });

  const handleRemovePastExamFile = useCallback(
    (targetFile: File) => {
      const nextFiles = pastExamFilesRef.current.filter((f) => f !== targetFile);
      syncPastExamFilesAndExtract(nextFiles);
    },
    [syncPastExamFilesAndExtract],
  );

  const handleClearPastExamFiles = useCallback(() => {
    syncPastExamFilesAndExtract([]);
  }, [syncPastExamFilesAndExtract]);

  const resolvePastExamSources = useCallback(
    async (signal: AbortSignal): Promise<SourceBlock[]> => {
      signal.throwIfAborted();
      const currentFiles = pastExamFilesRef.current;
      if (currentFiles.length === 0) return [];
      const cached = pastExamCacheRef.current;
      if (cached && cached.files === currentFiles) {
        if (cached.sources !== null) {
          return cached.sources;
        }
        const extractedBlocks = await cached.promise;
        signal.throwIfAborted();
        return extractedBlocks;
      }
      return pastExamSources;
    },
    [pastExamSources],
  );

  const extractNightBucketSlides = useCallback(
    async (
      bucketFiles: File[],
      signal: AbortSignal,
    ): Promise<ExtractedNightPayload | null> => {
      const slideFiles = bucketFiles.filter((f) =>
        /\.(pdf|pptx)$/i.test(f.name),
      );
      if (slideFiles.length === 0) {
        return null;
      }

      const allFilesExtracted = slideFiles.length === bucketFiles.length;
      const decks: ExtractedSlideDeck[] = [];
      const formats = new Set<"pdf" | "pptx">();

      try {
        for (const sf of slideFiles) {
          signal.throwIfAborted();
          const deck = await extractSlidesInBrowser(sf, signal);
          decks.push(deck);
          formats.add(sf.name.toLowerCase().endsWith(".pptx") ? "pptx" : "pdf");
        }
      } catch (err: unknown) {
        if (err instanceof Error && err.name === "AbortError") {
          throw err;
        }
        const friendlyError =
          err instanceof ClientSlideExtractionError
            ? mapSlideExtractionError(err)
            : null;
        return {
          fileName: slideFiles
            .map((f) => f.name)
            .join(" + ")
            .slice(0, 120),
          format: "mixed",
          fileCount: bucketFiles.length,
          slideCount: 1,
          notesSources: [],
          notesCharCount: 0,
          quizSources: [],
          quizCharCount: 0,
          warnings: [],
          allFilesExtracted: false,
          extractionError: friendlyError,
        };
      }

      let notesSeq = 0;
      let notesCharCount = 0;
      let quizCharCount = 0;
      let totalSlides = 0;
      const combinedWarnings: string[] = [];
      const notesSources: SourceBlock[] = [];
      const quizSources: SourceBlock[] = [];

      for (let fileIndex = 0; fileIndex < decks.length; fileIndex++) {
        const deck = decks[fileIndex];
        const cleanDocName = deck.fileName.replace(/\.[^/.]+$/, "").trim();
        totalSlides += deck.slideCount;
        combinedWarnings.push(...deck.warnings);

        for (const src of deck.sources) {
          notesSeq += 1;
          const textLen = src.text.length;
          notesCharCount += textLen;
          notesSources.push({
            id: `slide-${notesSeq}`,
            label: `Slide ${notesSeq}`,
            text: src.text,
          });

          const qId =
            decks.length > 1 ? `doc${fileIndex}_${src.id}` : src.id;
          const qLabel = (
            decks.length > 1
              ? `${cleanDocName} · ${src.label}`
              : src.label
          ).slice(0, 80);
          quizCharCount += qId.length + qLabel.length + textLen;
          quizSources.push({
            id: qId,
            label: qLabel,
            text: src.text,
          });
        }
      }

      const format: "pdf" | "pptx" | "mixed" =
        formats.size === 1
          ? (Array.from(formats)[0] as "pdf" | "pptx")
          : "mixed";

      return {
        fileName:
          slideFiles.length === 1
            ? slideFiles[0].name
            : slideFiles
                .map((f) => f.name)
                .join(" + ")
                .slice(0, 120),
        format,
        fileCount: bucketFiles.length,
        slideCount: Math.max(1, totalSlides),
        notesSources,
        notesCharCount,
        quizSources,
        quizCharCount,
        warnings: combinedWarnings,
        ...(slideFiles.length === 1 && decks[0]?.fileSha256
          ? { fileSha256: decks[0].fileSha256 }
          : {}),
        allFilesExtracted,
        extractionError: null,
      };
    },
    [mapSlideExtractionError],
  );

  const runNotesForNight = useCallback(
    async (
      nightIndex: NightIndex,
      bucketFiles: File[],
      token: string | undefined,
      signal: AbortSignal,
      preExtracted: ExtractedNightPayload | null,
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
        const resolvedPastExamSources = await resolvePastExamSources(signal);
        const pastExamCharCount = resolvedPastExamSources.reduce(
          (sum, block) => sum + block.text.length,
          0,
        );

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

        if (
          preExtracted &&
          preExtracted.notesSources.length > 0 &&
          !preExtracted.extractionError
        ) {
          if (
            preExtracted.notesCharCount + pastExamCharCount >
            MAX_COMBINED_NOTES_CHARS
          ) {
            updateNightState(nightIndex, (prev) => ({
              ...prev,
              generatingSheet: false,
              notesError: t.cramFlow.notesSkippedSizeLimit,
            }));
            return;
          }
          extractedSources = preExtracted.notesSources;
          headers["Content-Type"] = "application/json";
          requestBody = JSON.stringify({
            fileName: preExtracted.fileName,
            slideCount: preExtracted.slideCount,
            sources: preExtracted.notesSources,
            ...(resolvedPastExamSources.length > 0
              ? { pastExamSources: resolvedPastExamSources }
              : {}),
            examStylePreset,
            warnings: preExtracted.warnings,
            nightIndex,
            ...(preExtracted.fileSha256
              ? { fileSha256: preExtracted.fileSha256 }
              : {}),
          });
        } else if (
          slideFiles.length === 1 &&
          slideFiles[0].size <= MULTIPART_FALLBACK_MAX_BYTES
        ) {
          const formData = new FormData();
          formData.append("file", slideFiles[0]);
          formData.append("nightIndex", String(nightIndex));
          formData.append("examStylePreset", examStylePreset);
          requestBody = formData;
        } else {
          throw new ClientSlideExtractionError(
            "INVALID_FILE",
            preExtracted?.extractionError || t.cramFlow.unifiedErrorFallback,
            true,
          );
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
        lastEmittedNoteRef.current = data.note as ClutchNote;
        onNoteGenerated?.(data.note as ClutchNote, resolvedSources);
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
      examStylePreset,
      limits.canUseClutchNotes,
      mapSlideExtractionError,
      onNoteGenerated,
      openAuthModal,
      refreshQuota,
      resolvePastExamSources,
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
      preExtracted: ExtractedNightPayload | null,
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
        const resolvedPastExamSources = await resolvePastExamSources(signal);
        const pastExamQuizChars = resolvedPastExamSources.reduce(
          (sum, block) =>
            sum + block.id.length + block.label.length + block.text.length,
          0,
        );

        const options: IngestionOptions = {
          operation: "generate",
          mode: limits.canUseConceptRemix ? "variants" : "exact",
          questionCount: Math.max(1, Math.min(15, limits.maxQuestionsPerRun)),
          language: language === "vi" ? "vi" : "en",
          focus: "",
          multiFile: bucketFiles.length > 1,
          courseId,
          nightIndex,
          examStylePreset,
        };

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

        const canSendPreExtractedJson = Boolean(
          preExtracted &&
            preExtracted.allFilesExtracted &&
            preExtracted.quizSources.length > 0 &&
            !preExtracted.extractionError,
        );

        let requestBody: BodyInit;
        if (canSendPreExtractedJson && preExtracted) {
          const maxQuizChars =
            bucketFiles.length > 1
              ? MAX_COMBINED_QUIZ_CHARS
              : MAX_COMBINED_NOTES_CHARS;
          if (preExtracted.quizCharCount + pastExamQuizChars > maxQuizChars) {
            updateNightState(nightIndex, (prev) => ({
              ...prev,
              generatingQuickCheck: false,
              quizError: t.cramFlow.unifiedPayloadTooLargeError,
            }));
            return;
          }
          headers["Content-Type"] = "application/json";
          requestBody = JSON.stringify({
            fileName: preExtracted.fileName,
            format: preExtracted.format,
            fileCount: bucketFiles.length,
            pageCount: preExtracted.slideCount,
            sources: preExtracted.quizSources,
            ...(resolvedPastExamSources.length > 0
              ? { pastExamSources: resolvedPastExamSources }
              : {}),
            warnings: preExtracted.warnings.slice(0, 20),
            ...(bucketFiles.length === 1 && preExtracted.fileSha256
              ? { fileSha256: preExtracted.fileSha256 }
              : {}),
            options,
          });
        } else {
          const totalBytes = bucketFiles.reduce((sum, f) => sum + f.size, 0);
          if (totalBytes > MULTIPART_FALLBACK_MAX_BYTES) {
            updateNightState(nightIndex, (prev) => ({
              ...prev,
              generatingQuickCheck: false,
              quizError: t.cramFlow.unifiedPayloadTooLargeError,
            }));
            return;
          }
          const formData = new FormData();
          if (bucketFiles.length === 1) {
            formData.set("file", bucketFiles[0]);
          } else {
            bucketFiles.forEach((f) => formData.append("files", f));
          }
          formData.set("options", JSON.stringify(options));
          formData.append("examStylePreset", examStylePreset);
          requestBody = formData;
        }

        const res = await fetch(endpoint, {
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
      examStylePreset,
      guestTrial,
      language,
      limits.canUseConceptRemix,
      limits.maxQuestionsPerRun,
      onDocumentPreviewed,
      onPackGenerated,
      openAuthModal,
      refreshQuota,
      resolvePastExamSources,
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

      const slideFiles = rawFiles.filter((f) => /\.(pdf|pptx)$/i.test(f.name));
      const token = await resolveAccessToken();
      const canAttemptNotes =
        slideFiles.length > 0 && Boolean(user || token) && limits.canUseClutchNotes;

      updateNightState(nightIndex, (prev) => ({
        ...prev,
        generatingSheet: canAttemptNotes,
        generatingQuickCheck: !canAttemptNotes,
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

      let extracted: ExtractedNightPayload | null = null;
      try {
        extracted = await extractNightBucketSlides(
          rawFiles,
          controller.signal,
        );
      } catch (err: unknown) {
        if (err instanceof Error && err.name === "AbortError") return;
        extracted = null;
      }

      if (controller.signal.aborted) return;

      updateNightState(nightIndex, (prev) => ({
        ...prev,
        cachedExtracted: extracted,
      }));

      // Staged generation: run Survival Sheet first for signed-in slide uploads
      // so students who only read the sheet never burn Quick-Check tokens.
      // Anonymous guests and non-slide buckets (.docx/.txt) run Quiz directly.
      if (canAttemptNotes) {
        await runNotesForNight(
          nightIndex,
          rawFiles,
          token,
          controller.signal,
          extracted,
        );
      } else {
        await runQuizForNight(
          nightIndex,
          optimizedFiles,
          token,
          controller.signal,
          extracted,
        );
      }
    },
    [
      ensureCourseSaved,
      extractNightBucketSlides,
      limits.canUseClutchNotes,
      nightBuckets,
      resolveAccessToken,
      runNotesForNight,
      runQuizForNight,
      updateNightState,
      user,
    ],
  );

  const handleGenerateQuickCheck = useCallback(
    async (nightIndex: NightIndex) => {
      const rawFiles = nightBuckets[nightIndex - 1];
      if (!rawFiles || rawFiles.length === 0) return;

      abortControllersRef.current[nightIndex]?.abort();
      const controller = new AbortController();
      abortControllersRef.current[nightIndex] = controller;

      ensureCourseSaved();

      updateNightState(nightIndex, (prev) => ({
        ...prev,
        generatingQuickCheck: true,
        quizError: null,
        quizNeedsAuth: false,
        quizNeedsUpgrade: false,
      }));

      const token = await resolveAccessToken();
      let extracted = nightStates[nightIndex].cachedExtracted;

      if (!extracted) {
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

        try {
          extracted = await extractNightBucketSlides(
            rawFiles,
            controller.signal,
          );
        } catch (err: unknown) {
          if (err instanceof Error && err.name === "AbortError") return;
          extracted = null;
        }
        if (controller.signal.aborted) return;

        updateNightState(nightIndex, (prev) => ({
          ...prev,
          cachedExtracted: extracted,
        }));

        await runQuizForNight(
          nightIndex,
          optimizedFiles,
          token,
          controller.signal,
          extracted,
        );
        return;
      }

      await runQuizForNight(
        nightIndex,
        rawFiles,
        token,
        controller.signal,
        extracted,
      );
    },
    [
      ensureCourseSaved,
      extractNightBucketSlides,
      nightBuckets,
      nightStates,
      resolveAccessToken,
      runQuizForNight,
      updateNightState,
    ],
  );

  const nightMetaList: Array<{ index: NightIndex; label: string }> = [
    { index: 1, label: t.cramFlow.night1BucketLabel },
    { index: 2, label: t.cramFlow.night2BucketLabel },
    { index: 3, label: t.cramFlow.night3BucketLabel },
  ];

  const activeNights = nightMetaList.filter(({ index }) => {
    const bucketFiles = nightBuckets[index - 1];
    const state = nightStates[index];
    return Boolean(
      bucketFiles.length > 0 ||
        state.note ||
        state.pack ||
        state.notesError ||
        state.quizError ||
        state.generatingSheet ||
        state.generatingQuickCheck,
    );
  });

  const hasAnyNightActivity = files.length > 0 || activeNights.length > 0;

  return (
    <div className="space-y-3">
      {/* Primary Slot: Lecture Slides */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2 px-0.5">
          <span className="text-xs font-bold uppercase tracking-wide text-[#424c3a]">
            {t.cramFlow.lectureSlidesSlotLabel}
          </span>
          {files.length > 0 && (
            <button
              type="button"
              onClick={handleClearFiles}
              className="text-xs font-medium text-[#5d6754] hover:text-[#1c211a] underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e85d2a]/60 rounded-sm cursor-pointer"
            >
              {t.cramFlow.clearCourseFiles}
            </button>
          )}
        </div>

        <div
          {...getRootProps()}
          className={`dropzone focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e85d2a]/60 ${isDragActive ? "dropzone-active" : ""} ${files.length > 0 ? "dropzone-has-file" : ""}`}
        >
          <input
            {...getInputProps()}
            aria-label={formatTemplate(t.cramFlow.dropzoneTitle, {
              max: maxFilesAllowed,
            })}
          />
          <div className="dropzone-content">
            <div className="dropzone-icon" aria-hidden="true">
              <UploadCloud size={26} />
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
      </div>

      {(dropError || fileRejections.length > 0) && (
        <div className="upload-error-box" role="alert" aria-live="polite">
          <AlertCircle size={16} aria-hidden="true" />
          <span>
            {dropError ||
              formatRejectionError(
                fileRejections[0].errors[0],
                t.upload.fileTypes,
              )}
          </span>
        </div>
      )}

      {/* Collapsible Secondary Slot: Past Exams / Problem Sets (Optional) */}
      <div className="rounded-xl border border-[#e2e5dc] bg-[#fafbf9] p-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            data-testid="past-exam-slot-toggle"
            aria-expanded={pastExamOpen}
            onClick={() => setPastExamOpen((prev) => !prev)}
            className="inline-flex items-center gap-2 text-xs font-semibold text-[#1c211a] hover:text-[#b83d10] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e85d2a]/60 rounded-sm cursor-pointer"
          >
            <FileText
              size={14}
              aria-hidden="true"
              className="text-[#b83d10] shrink-0"
            />
            <span>{t.cramFlow.pastExamToggleLabel}</span>
            {pastExamFiles.length > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-amber-100 border border-amber-200 text-amber-900 text-[11px] font-bold tabular-nums">
                {pastExamFiles.length === 1
                  ? t.cramFlow.singleFileCountLabel
                  : formatTemplate(t.cramFlow.filesCountLabel, {
                      n: pastExamFiles.length,
                    })}
              </span>
            )}
            {pastExamOpen ? (
              <ChevronUp size={14} aria-hidden="true" className="text-[#5d6754]" />
            ) : (
              <ChevronDown
                size={14}
                aria-hidden="true"
                className="text-[#5d6754]"
              />
            )}
          </button>

          {pastExamFiles.length > 0 && (
            <button
              type="button"
              onClick={handleClearPastExamFiles}
              className="text-xs font-medium text-[#5d6754] hover:text-[#1c211a] underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e85d2a]/60 rounded-sm cursor-pointer"
            >
              {t.cramFlow.pastExamClearBtn}
            </button>
          )}
        </div>

        {pastExamOpen && (
          <div className="space-y-2.5 pt-1">
            <div
              {...getPastExamRootProps()}
              data-testid="past-exam-dropzone"
              className={`dropzone py-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e85d2a]/60 ${isPastExamDragActive ? "dropzone-active" : ""} ${pastExamFiles.length > 0 ? "dropzone-has-file" : ""}`}
            >
              <input
                {...getPastExamInputProps()}
                aria-label={t.cramFlow.pastExamDropzoneTitle}
              />
              <div className="dropzone-content">
                <div className="dropzone-icon" aria-hidden="true">
                  <Sparkles size={20} />
                </div>
                <div>
                  <strong>{t.cramFlow.pastExamDropzoneTitle}</strong>
                  <span>{t.cramFlow.pastExamDropzoneHint}</span>
                </div>
              </div>
            </div>

            {pastExamFiles.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {pastExamFiles.map((file, idx) => {
                  const ext =
                    file.name.split(".").pop()?.toUpperCase() || "FILE";
                  return (
                    <div
                      key={`${file.name}-${file.size}-${idx}`}
                      className="inline-flex items-center gap-2 rounded-lg border border-[#e2e5dc] bg-white px-2.5 py-1.5 text-xs text-[#1c211a]"
                    >
                      <span className="px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-[10px] font-bold text-amber-900">
                        {ext}
                      </span>
                      <span
                        className="max-w-[180px] truncate font-medium"
                        title={file.name}
                      >
                        {file.name}
                      </span>
                      <span className="text-[11px] text-[#67705f] tabular-nums">
                        {formatBytesLabel(file.size)}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleRemovePastExamFile(file)}
                        aria-label={`${t.cramFlow.removeFileAria}: ${file.name}`}
                        title={t.cramFlow.removeFileAria}
                        className="text-[#67705f] hover:text-[#1c211a] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e85d2a]/60 rounded-sm"
                      >
                        <X size={13} aria-hidden="true" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            {pastExamExtracting && (
              <div
                aria-live="polite"
                className="flex items-center gap-2 text-xs font-medium text-[#5d6754]"
              >
                <Loader2
                  size={13}
                  aria-hidden="true"
                  className="animate-spin text-[#e85d2a]"
                />
                <span>{t.cramFlow.pastExamExtracting}</span>
              </div>
            )}

            {!pastExamExtracting && pastExamSources.length > 0 && !pastExamError && (
              <div
                aria-live="polite"
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-semibold"
              >
                <CheckCircle2 size={12} aria-hidden="true" />
                <span>
                  {formatTemplate(t.cramFlow.pastExamExtractedReady, {
                    n: pastExamSources.length,
                  })}
                </span>
              </div>
            )}

            {pastExamError && (
              <div className="upload-error-box" role="alert" aria-live="polite">
                <AlertCircle size={16} aria-hidden="true" />
                <span>{pastExamError}</span>
              </div>
            )}
          </div>
        )}

        {/* Exam-Style Presets when no past-exam files are attached */}
        {pastExamFiles.length === 0 && (
          <div className="space-y-1.5 pt-0.5">
            <span className="block text-[11px] font-semibold uppercase tracking-wide text-[#5d6754]">
              {t.cramFlow.examStylePresetLabel}
            </span>
            <div
              data-testid="exam-style-preset-group"
              role="group"
              aria-label={t.cramFlow.examStylePresetLabel}
              className="flex flex-wrap gap-1.5"
            >
              {(
                [
                  {
                    id: "balanced_mixed",
                    label: t.cramFlow.presetBalancedMixed,
                  },
                  {
                    id: "calculation_heavy",
                    label: t.cramFlow.presetCalculationHeavy,
                  },
                  {
                    id: "conceptual_traps",
                    label: t.cramFlow.presetConceptualTraps,
                  },
                ] as const
              ).map((preset) => {
                const selected = examStylePreset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    data-testid={`exam-style-preset-${preset.id}`}
                    aria-pressed={selected}
                    onClick={() => setExamStylePreset(preset.id)}
                    className={`px-3 py-1 rounded-full text-xs font-semibold border transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e85d2a]/60 ${
                      selected
                        ? "bg-[#1c211a] text-[#fafbf9] border-[#1c211a]"
                        : "bg-white text-[#424c3a] border-[#dce1d5] hover:border-[#b83d10] hover:text-[#1c211a]"
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Active Night Buckets (Progressive Disclosure) */}
      {hasAnyNightActivity && (
        <div className="space-y-3 pt-1">
          {activeNights.map(({ index, label }) => {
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
                    <span className="text-xs font-medium text-[#5a6452] tabular-nums">
                      {fileCountBadge}
                    </span>
                    {state.note && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-semibold">
                        <CheckCircle2 size={12} aria-hidden="true" />
                        <span>{t.cramFlow.sheetReadyBadge}</span>
                      </span>
                    )}
                    {state.pack && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-semibold tabular-nums">
                        <CheckCircle2 size={12} aria-hidden="true" />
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
                    className="bg-[#e85d2a] hover:bg-[#d14d1d] text-[#18181b] font-bold text-xs px-3.5 py-2 rounded-lg flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e85d2a]/60 transition-colors"
                  >
                    {isBusy ? (
                      <Loader2 size={14} aria-hidden="true" className="animate-spin" />
                    ) : (
                      <Zap size={14} aria-hidden="true" />
                    )}
                    <span>
                      {state.note || state.pack
                        ? t.cramFlow.regenerateNightCta
                        : t.cramFlow.generateNightCta}
                    </span>
                  </Button>
                </div>

                {/* Files in Night Bucket */}
                {bucketFiles.length > 0 && (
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
                          <span className="text-[11px] text-[#67705f] tabular-nums">
                            {formatBytesLabel(file.size)}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleRemoveFile(file)}
                            disabled={isBusy}
                            aria-label={`${t.cramFlow.removeFileAria}: ${file.name}`}
                            title={t.cramFlow.removeFileAria}
                            className="text-[#67705f] hover:text-[#1c211a] cursor-pointer disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e85d2a]/60 rounded-sm"
                          >
                            <X size={13} aria-hidden="true" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Live Generation Status */}
                {isBusy && (
                  <div
                    aria-live="polite"
                    className="flex flex-wrap items-center gap-3 rounded-lg border border-[#e2e5dc] bg-white px-3 py-2 text-xs text-[#1c211a]"
                  >
                    {state.generatingSheet && (
                      <span className="inline-flex items-center gap-1.5 font-medium">
                        <Loader2
                          size={13}
                          aria-hidden="true"
                          className="animate-spin text-[#e85d2a]"
                        />
                        <span>{t.cramFlow.statusGeneratingSheet}</span>
                      </span>
                    )}
                    {state.generatingQuickCheck && (
                      <span className="inline-flex items-center gap-1.5 font-medium">
                        <Loader2
                          size={13}
                          aria-hidden="true"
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
                    aria-live="polite"
                    className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-950 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="flex items-start gap-2">
                      <AlertCircle
                        size={15}
                        aria-hidden="true"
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
                        {t.cramFlow.upgradePlanCta}
                      </Button>
                    )}
                  </div>
                )}

                {state.quizError && (
                  <div
                    role="alert"
                    aria-live="polite"
                    className="rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-900 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="flex items-start gap-2">
                      <AlertCircle
                        size={15}
                        aria-hidden="true"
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
                        {t.cramFlow.upgradePlanCta}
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
                      onNoteUpdated={(updated) => {
                        updateNightState(index, (prev) => ({
                          ...prev,
                          note: updated,
                        }));
                        lastEmittedNoteRef.current = updated;
                        onNoteGenerated?.(updated, state.sources);
                      }}
                      onReset={() => {
                        updateNightState(index, (prev) => ({
                          ...prev,
                          note: null,
                          sources: [],
                        }));
                        lastEmittedNoteRef.current = null;
                        onNoteGenerated?.(null, []);
                      }}
                      canExportPdf={limits.canExportCheatSheet}
                      onUpgradeClick={() => setPricingOpen(true)}
                    />
                  </div>
                )}

                {/* Prominent Start or On-Demand Generate Quick-Check CTA */}
                {state.pack ? (
                  <div className="pt-1">
                    <Button
                      type="button"
                      onClick={() => onPlayPack(state.pack!)}
                      className="w-full py-3 bg-[#e85d2a] hover:bg-[#d14d1d] text-[#18181b] font-bold text-sm rounded-xl flex items-center justify-center gap-2 shadow-xs cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e85d2a]/60 transition-colors"
                    >
                      <Play size={16} fill="currentColor" aria-hidden="true" />
                      <span>
                        {formatTemplate(t.cramFlow.startQuickCheckBtn, {
                          n: state.pack.questions.length,
                        })}
                      </span>
                    </Button>
                  </div>
                ) : (
                  bucketFiles.length > 0 &&
                  !isBusy && (
                    <div className="pt-1">
                      <Button
                        type="button"
                        onClick={() => handleGenerateQuickCheck(index)}
                        className="w-full py-3 bg-[#1c211a] hover:bg-[#2d352a] text-[#fafbf9] font-bold text-sm rounded-xl flex items-center justify-center gap-2 shadow-xs cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e85d2a]/60 transition-colors"
                      >
                        <Zap size={16} aria-hidden="true" />
                        <span>{t.cramFlow.generateQuickCheckBtn}</span>
                      </Button>
                    </div>
                  )
                )}
              </section>
            );
          })}
        </div>
      )}

      <PricingModal
        open={pricingOpen}
        onClose={() => setPricingOpen(false)}
        initialReason={pricingReason}
      />
    </div>
  );
}
