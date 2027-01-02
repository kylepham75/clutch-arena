"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, MotionConfig, useReducedMotion } from "framer-motion";
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Check,
  ChevronRight,
  CircleHelp,
  Clock3,
  Flame,
  GraduationCap,
  Heart,
  Keyboard,
  Layers3,
  ListChecks,
  Pause,
  Play,
  ShieldCheck,
  Sparkles,
  Target,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  X,
  Zap,
  Share2,
  FolderSync,
  Compass,
  Upload,
  MessageSquarePlus,
} from "lucide-react";
import type { StudyPack } from "@/lib/schemas/question";
import { activeQuestion } from "@/lib/game/reducer";
import { readHistory, saveRun, type SavedRun } from "@/lib/game/history";
import { useSoloGame } from "@/hooks/use-solo-game";
import { useGameKeyboard } from "@/hooks/use-game-keyboard";
import { useGameAudio } from "@/hooks/use-game-audio";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { GameHud } from "./game-hud";
import { TimerBar } from "./timer-bar";
import { QuestionCard } from "./question-card";
import { FeedbackCard } from "./feedback-card";
import { RunSummary } from "./run-summary";
import { ExamCramFlow } from "./exam-cram-flow";
import { DocumentViewer } from "@/components/workspace/document-viewer";
import { CoachPanel } from "@/components/workspace/coach-panel";
import { SurvivalNightUpload } from "@/components/workspace/survival-night-upload";
import { FeaturedSampleKits } from "@/components/workspace/featured-sample-kits";
import { LibraryDialog } from "@/components/workspace/library-dialog";
import { PackShareDialog } from "@/components/workspace/pack-share-dialog";
import { FlashcardReview } from "@/components/quiz/flashcard-review";
import { useLanguage } from "@/lib/i18n/context";
import { LanguageSwitcher } from "@/components/ui/language-switcher";
import { UserProfileButton } from "@/components/auth/user-profile-button";
import {
  readLibrary,
  saveStudyItem,
  getStudyItem,
  syncStudyItemToCloud,
  LIBRARY_UPDATED_EVENT,
  type SavedStudyItem,
} from "@/lib/game/library";
import {
  readShareToken,
  decodeSharedPack,
  documentFromPack,
  printStudyGuide,
  slicePackForPreview,
  FREE_SHARED_PACK_PREVIEW_LIMIT,
} from "@/lib/game/pack-transfer";
import { fetchCloudUserTier, isPaidTier } from "@/lib/pricing/tiers";
import {
  readMasteryStore,
  recordRunMastery,
  getMasteryLevel,
  getWeakSpotsForPack,
  createWeakSpotSprintPack,
  normalizeTopicKey,
  type ConceptStats,
} from "@/lib/game/concept-mastery";
import {
  computeCramPlan,
  createMockFinalPack,
  readExamGoal,
  saveExamGoal,
  type ExamGoal,
} from "@/lib/game/cram-plan";
import { mockMicroeconomicsDoc, mockMicroeconomics } from "@/data/mock-microeconomics";
import { TutorialDialog, isTutorialCompleted } from "@/components/tutorial/tutorial-dialog";
import { useUserTier } from "@/hooks/use-user-tier";
import { useAuth } from "@/lib/auth/context";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { PricingModal } from "@/components/pricing/pricing-modal";
import { PaymentReturnBanner } from "@/components/pricing/payment-return-banner";
import { FeedbackDialog } from "@/components/workspace/feedback-dialog";
import type { FeedbackCategory } from "@/lib/schemas/telemetry";
import type { ParsedDocument, SourceBlock } from "@/lib/schemas/ingestion";
import type { ClutchNote, PublishedHandout } from "@/lib/schemas/notes";
import type { CoachFocus } from "@/lib/schemas/coach";
import { findSourceBlockByCitation } from "@/lib/game/citation-matching";

type Panel = "help" | "progress" | "leave" | null;

export function SoloEngine({
  pack: initialPack,
  initialDoc,
}: {
  pack?: StudyPack;
  initialDoc?: ParsedDocument;
} = {}) {
  const router = useRouter();
  const { language, t } = useLanguage();
  const { user, loading: authLoading } = useAuth();
  const { tier, limits, unlockedRemixRuns, consumeRemixRun } = useUserTier();
  const [pricingOpen, setPricingOpen] = useState(false);
  const [pricingReason, setPricingReason] = useState<string | null>(null);
  const [questionCount, setQuestionCount] = useState<number>(10);
  const [libraryItems, setLibraryItems] = useState<SavedStudyItem[]>([]);
  const [pack, setPack] = useState<StudyPack | null>(() => initialPack ?? null);
  const [document, setDocument] = useState<ParsedDocument | null>(() => initialDoc ?? null);
  const [activeNote, setActiveNote] = useState<ClutchNote | PublishedHandout | null>(null);
  const [activeNoteSources, setActiveNoteSources] = useState<SourceBlock[]>([]);
  const [showDocViewer, setShowDocViewer] = useState(false);
  const [highlightedSourceId, setHighlightedSourceId] = useState<string | null>(null);
  const [highlightedExcerpt, setHighlightedExcerpt] = useState<string | null>(null);
  const [coachDrawerOpen, setCoachDrawerOpen] = useState(false);
  const [coachFocus, setCoachFocus] = useState<CoachFocus | null>(null);
  const [coachDebriefRunId, setCoachDebriefRunId] = useState<string | null>(null);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [showFlashcards, setShowFlashcards] = useState(false);
  const [tutorialOpen, setTutorialOpen] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [feedbackSeed, setFeedbackSeed] = useState<{
    category?: FeedbackCategory;
    questionId?: string;
    citation?: string;
    slideContext?: string;
  } | null>(null);
  const uploadSectionRef = useRef<HTMLDivElement>(null);
  const [sharedImportBanner, setSharedImportBanner] = useState<{
    id: string;
    title: string;
    synced: boolean;
    syncing?: boolean;
    error?: string;
    previewSliced?: boolean;
    totalSharedQuestions?: number;
    lockedQuestionCount?: number;
  } | null>(null);

  const handleSaveSharedDeckToCloud = useCallback(async () => {
    if (!sharedImportBanner) return;
    const item = getStudyItem(sharedImportBanner.id);
    if (!item) return;

    setSharedImportBanner((prev) => (prev ? { ...prev, syncing: true, error: undefined } : null));
    try {
      const success = await syncStudyItemToCloud(item);
      if (success) {
        setSharedImportBanner((prev) => (prev ? { ...prev, syncing: false, synced: true } : null));
      } else {
        setSharedImportBanner((prev) =>
          prev
            ? { ...prev, syncing: false, error: "Cloud sync failed. Ensure you are signed in." }
            : null,
        );
      }
    } catch {
      setSharedImportBanner((prev) =>
        prev ? { ...prev, syncing: false, error: "Cloud sync failed. Please try again." } : null,
      );
    }
  }, [sharedImportBanner]);

  // Prompt tutorial for first-time visitors / new accounts
  useEffect(() => {
    if (!isTutorialCompleted()) {
      setTutorialOpen(true);
    }
  }, []);


  // If no pack is active and library items exist, automatically select the first
  useEffect(() => {
    if (!pack && libraryItems.length > 0 && libraryItems[0].pack) {
      setPack(libraryItems[0].pack);
      if (libraryItems[0].document) {
        setDocument(libraryItems[0].document);
      }
    }
  }, [libraryItems, pack]);

  const availablePacks = useMemo(() => {
    const list: Array<{
      id: string;
      title: string;
      questionCount: number;
      pack: StudyPack;
      document?: ParsedDocument;
    }> = [];

    for (const item of libraryItems) {
      if (item.pack) {
        list.push({
          id: item.pack.id,
          title: item.title || item.pack.title,
          questionCount: item.pack.questions.length,
          pack: item.pack,
          document: item.document,
        });
      }
    }

    if (pack && !list.some((p) => p.id === pack.id)) {
      list.push({
        id: pack.id,
        title: pack.title,
        questionCount: pack.questions.length,
        pack,
        document: document || undefined,
      });
    }

    return list;
  }, [libraryItems, pack, document]);

  // Auto-load pack if URL contains #pack=<token> or ?pack=<token>
  // Wait for auth/cloud tier validation so stale cached tiers never bypass preview gating.
  useEffect(() => {
    if (typeof window === "undefined" || authLoading) return;
    const token = readShareToken(window.location.hash, window.location.search);
    if (!token) return;

    let cancelled = false;
    const existingIds = new Set(readLibrary().map((i) => i.id));
    void Promise.all([
      decodeSharedPack(token, { existingIds }),
      user
        ? fetchCloudUserTier().catch(() => ({ tier: "contender" as const }))
        : Promise.resolve({ tier: "contender" as const }),
    ])
      .then(([decodedPack, cloudTierRes]) => {
        if (cancelled) return;
        const totalQuestions = decodedPack.questions.length;
        const recipientIsPaid = isPaidTier(cloudTierRes.tier);
        const effectivePack = slicePackForPreview(
          decodedPack,
          FREE_SHARED_PACK_PREVIEW_LIMIT,
          { isPaidRecipient: recipientIsPaid },
        );

        const uniqueImportId = `shared-${typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`}`;
        effectivePack.id = uniqueImportId;
        setPack(effectivePack);
        const doc = documentFromPack(effectivePack);
        setDocument(doc);
        const savedItem: SavedStudyItem = {
          id: uniqueImportId,
          title: effectivePack.title,
          createdAt: new Date().toISOString(),
          questionCount: effectivePack.questions.length,
          format: "txt",
          fileName: `${effectivePack.title}.clutch.json`,
          pack: effectivePack,
          document: doc,
        };
        saveStudyItem(savedItem, { skipCloudSync: true });
        setSharedImportBanner({
          id: uniqueImportId,
          title: effectivePack.title,
          synced: false,
          previewSliced: !recipientIsPaid && totalQuestions > effectivePack.questions.length,
          totalSharedQuestions: totalQuestions,
          lockedQuestionCount: Math.max(0, totalQuestions - effectivePack.questions.length),
        });

        const searchParams = new URLSearchParams(window.location.search);
        searchParams.delete("pack");
        const cleanSearch = searchParams.toString() ? `?${searchParams.toString()}` : "";
        window.history.replaceState(
          null,
          "",
          window.location.pathname + cleanSearch,
        );
      })
      .catch((err) => {
        console.warn("Could not load shared pack from URL:", err);
      });
    return () => {
      cancelled = true;
    };
  }, [authLoading, user]);

  const { state, dispatch, answer, next, toggleUntimed } = useSoloGame(pack ? pack.questions : []);
  const audio = useGameAudio();
  const reducedMotion = useReducedMotion();
  const [mode, setMode] = useState<"exact" | "variants">("exact");
  const [panel, setPanel] = useState<Panel>(null);
  const [history, setHistory] = useState<SavedRun[]>([]);
  const [masteryStore, setMasteryStore] = useState<Record<string, ConceptStats>>({});
  const [examGoal, setExamGoal] = useState<ExamGoal | null>(null);
  const basePackRef = useRef<StudyPack | null>(pack);
  const [progressTab, setProgressTab] = useState<"runs" | "mastery">("runs");

  const isDerivedPack = Boolean(
    pack && (pack.id.endsWith("-weak-spots") || pack.id.endsWith("-mock-final")),
  );

  useEffect(() => {
    if (
      pack &&
      !pack.id.endsWith("-weak-spots") &&
      !pack.id.endsWith("-mock-final")
    ) {
      basePackRef.current = pack;
    }
  }, [pack]);

  const prevInitialPackId = useRef(initialPack?.id);
  useEffect(() => {
    if (initialPack && initialPack.id !== prevInitialPackId.current) {
      prevInitialPackId.current = initialPack.id;
      setPack(initialPack);
      if (initialDoc) setDocument(initialDoc);
    }
  }, [initialPack, initialDoc]);

  const pendingAutoStartRef = useRef<{
    mode: "exact" | "variants";
    untimed: boolean;
    noLives: boolean;
  } | null>(null);
  const untimedRef = useRef(state.untimed);
  untimedRef.current = state.untimed;
  const noLivesRef = useRef(state.noLives);
  noLivesRef.current = state.noLives;
  const skipNextPackLoadRef = useRef(false);

  useEffect(() => {
    if (skipNextPackLoadRef.current) {
      skipNextPackLoadRef.current = false;
      return;
    }
    if (pack) {
      dispatch({ type: "LOAD_PACK", questions: pack.questions });
      soundAttempt.current = 0;
      saved.current = false;
      if (pendingAutoStartRef.current) {
        const autoConfig = pendingAutoStartRef.current;
        pendingAutoStartRef.current = null;
        void audio.unlock();
        audio.play("start");
        runId.current = crypto.randomUUID();
        setCoachDebriefRunId(null);
        dispatch({
          type: "START",
          mode: autoConfig.mode,
          untimed: autoConfig.untimed,
          noLives: autoConfig.noLives,
          now: Date.now(),
        });
        window.scrollTo(0, 0);
      }
    } else {
      dispatch({ type: "LOAD_PACK", questions: [] });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pack, dispatch]);

  const handleLoadSamplePack = useCallback(() => {
    setPack(mockMicroeconomics);
    setDocument(mockMicroeconomicsDoc);
  }, []);
  const soundAttempt = useRef(0);
  const saved = useRef(false);
  const runId = useRef("");

  const reset = useCallback(() => {
    dispatch({ type: "RESET" });
    setPanel(null);
    soundAttempt.current = 0;
    saved.current = false;
    runId.current = "";
    setCoachDebriefRunId(null);
    window.scrollTo(0, 0);
  }, [dispatch]);

  const handleClearSession = useCallback(() => {
    setPack(null);
    setDocument(null);
    setHistory([]);
    setMasteryStore({});
    reset();
  }, [reset]);

  const prevUserRef = useRef(user);
  useEffect(() => {
    if (prevUserRef.current && !user) {
      handleClearSession();
    }
    prevUserRef.current = user;
  }, [user, handleClearSession]);

  const hadLibraryRef = useRef(false);
  useEffect(() => {
    const update = () => {
      const items = readLibrary();
      setLibraryItems(items);
      if (hadLibraryRef.current && items.length === 0) {
        hadLibraryRef.current = false;
        handleClearSession();
      } else if (items.length > 0) {
        hadLibraryRef.current = true;
      }
    };
    update();
    window.addEventListener(LIBRARY_UPDATED_EVENT, update);
    return () => window.removeEventListener(LIBRARY_UPDATED_EVENT, update);
  }, [libraryOpen, handleClearSession]);
  const current = activeQuestion(state);
  const attempt =
    state.phase === "feedback" ? state.attempts.at(-1) : undefined;
  const inRun = ["answering", "feedback", "paused"].includes(state.phase);
  const totalXp = history.reduce((sum, item) => sum + item.score, 0);

  useEffect(() => {
    setHistory(readHistory());
    setMasteryStore(readMasteryStore());
    setExamGoal(readExamGoal());
  }, []);
  useEffect(() => {
    if (state.attempts.length <= soundAttempt.current) return;
    soundAttempt.current = state.attempts.length;
    const latest = state.attempts.at(-1)!;
    audio.play(
      latest.correct
        ? [3, 5, 7].includes(state.streak)
          ? "streak"
          : "correct"
        : "wrong",
    );
  }, [state.attempts, state.streak, audio.play]);
  useEffect(() => {
    if (state.phase !== "finished" || saved.current) return;
    saved.current = true;
    setHistory(
      saveRun({
        id: runId.current,
        date: new Date().toISOString(),
        score: state.score,
        correct: state.attempts.filter((a) => a.correct).length,
        total: state.attempts.length,
        bestStreak: state.bestStreak,
      }),
    );
    const totalAttempts = state.attempts.length;
    const correctAttempts = state.attempts.filter((a) => a.correct).length;
    const accuracy = totalAttempts
      ? Math.round((correctAttempts / totalAttempts) * 100)
      : 0;
    if (pack) {
      const updated = recordRunMastery(pack, state.attempts);
      setMasteryStore(updated);
      if (pack.id.endsWith("-mock-final")) {
        const prevGoal = examGoal ?? {
          courseName: basePackRef.current?.title || pack.title,
          examDateIso: "",
          targetPassScore: 75,
        };
        const targetScore = prevGoal.targetPassScore ?? 75;
        const bestScore = Math.max(prevGoal.mockFinalBestScore ?? 0, accuracy);
        const passedNow = accuracy >= targetScore;
        const savedGoal = saveExamGoal({
          ...prevGoal,
          mockFinalBestScore: bestScore,
          ...(passedNow
            ? { mockFinalPassedAt: new Date().toISOString() }
            : prevGoal.mockFinalPassedAt
              ? { mockFinalPassedAt: prevGoal.mockFinalPassedAt }
              : {}),
        });
        setExamGoal(savedGoal);
      }
    }
    audio.play("finish");
    if ((state.noLives ? accuracy >= 70 : state.lives > 0) && !reducedMotion) {
      void import("canvas-confetti")
        .then(({ default: confetti }) =>
          confetti({
            particleCount: 90,
            spread: 75,
            origin: { y: 0.55 },
            colors: ["#ee714c", "#f3c77b", "#66876a"],
            disableForReducedMotion: true,
          }),
        )
        .catch(() => {});
    }
  }, [state, pack, reducedMotion, audio.play]);
  useEffect(() => {
    if (!inRun) return;
    const beforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener("beforeunload", beforeUnload);
    return () => window.removeEventListener("beforeunload", beforeUnload);
  }, [inRun]);

  const openLibrary = useCallback(() => {
    if (state.phase === "answering")
      dispatch({ type: "PAUSE", now: Date.now() });
    setLibraryOpen(true);
  }, [state.phase, dispatch]);

  const openPanel = (value: Panel) => {
    if (state.phase === "answering")
      dispatch({ type: "PAUSE", now: Date.now() });
    setPanel(value);
  };
  const closePanel = (open: boolean) => {
    if (!open) {
      setPanel(null);
      if (state.phase === "paused")
        dispatch({ type: "RESUME", now: Date.now() });
    }
  };
  const start = () => {
    if (!pack || !pack.questions.length) return;

    if (mode === "variants" && !limits.canUseConceptRemix) {
      if (unlockedRemixRuns > 0) {
        consumeRemixRun();
      } else {
        setPricingReason(
          language === "vi"
            ? "Chế độ Biến thể Concept Remix yêu cầu Vé Ôn Thi Cấp Tốc (Cram Pass) hoặc Clutch Pro."
            : "Concept Remix mode requires a 7-Day Cram Pass or Clutch Pro, or unlock free runs with Referrals!",
        );
        setPricingOpen(true);
        return;
      }
    }

    const cappedCount = Math.min(questionCount, limits.maxQuestionsPerRun, pack.questions.length);
    if (cappedCount < pack.questions.length) {
      dispatch({ type: "LOAD_PACK", questions: pack.questions.slice(0, cappedCount) });
    }

    void audio.unlock();
    audio.play("start");
    runId.current = crypto.randomUUID();
    setCoachDebriefRunId(null);
    dispatch({
      type: "START",
      mode,
      untimed: state.untimed,
      noLives: state.noLives,
      now: Date.now(),
    });
    window.scrollTo(0, 0);
  };

  const scrollToUpload = useCallback(() => {
    if (uploadSectionRef.current) {
      uploadSectionRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    if (showFlashcards) {
      setShowFlashcards(false);
    }
    if (state.phase === "finished") {
      reset();
    }
    if (typeof window !== "undefined") {
      window.requestAnimationFrame(() => {
        uploadSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    }
  }, [showFlashcards, state.phase, reset]);

  const handleExportCheatSheet = useCallback(() => {
    if (!limits.canExportCheatSheet) {
      setPricingReason(
        language === "vi"
          ? "Xuất cẩm nang Cheat Sheet PDF kèm trích dẫn nguyên văn yêu cầu Vé Ôn Thi Cấp Tốc hoặc Clutch Pro."
          : "1-Click PDF Cheat Sheet export of missed questions and verbatim citations requires a 7-Day Cram Pass or Clutch Pro.",
      );
      setPricingOpen(true);
      return;
    }
    if (pack) {
      printStudyGuide(pack, state.missed.length > 0 ? state.missed : undefined);
    }
  }, [limits.canExportCheatSheet, pack, state.missed, language]);

  const handleLaunchWeakSpotSprint = useCallback(() => {
    if (!basePackRef.current) return;
    const sprintPack = createWeakSpotSprintPack(basePackRef.current, 5, masteryStore);
    pendingAutoStartRef.current = {
      mode: "exact",
      untimed: untimedRef.current,
      noLives: noLivesRef.current,
    };
    setShowFlashcards(false);
    setPack(sprintPack);
    setPanel(null);
  }, [masteryStore]);

  const handleSaveExamGoal = useCallback((nextGoal: ExamGoal) => {
    const persisted = saveExamGoal(nextGoal);
    setExamGoal(persisted);
  }, []);

  const planSourcePack = isDerivedPack ? (basePackRef.current ?? pack) : pack;
  const cramPlan = useMemo(
    () => computeCramPlan(planSourcePack, masteryStore, examGoal),
    [planSourcePack, masteryStore, examGoal],
  );

  const handleStartNight1Diagnostic = useCallback(() => {
    const source = basePackRef.current ?? pack;
    if (!source || !source.questions.length) {
      scrollToUpload();
      return;
    }
    const capped = Math.min(limits.maxQuestionsPerRun, source.questions.length);
    setShowFlashcards(false);
    if (isDerivedPack) {
      pendingAutoStartRef.current = {
        mode: "exact",
        untimed: untimedRef.current,
        noLives: noLivesRef.current,
      };
      setPack(source);
      return;
    }
    dispatch({ type: "LOAD_PACK", questions: source.questions.slice(0, capped) });
    soundAttempt.current = 0;
    saved.current = false;
    void audio.unlock();
    audio.play("start");
    runId.current = crypto.randomUUID();
    setCoachDebriefRunId(null);
    dispatch({
      type: "START",
      mode: "exact",
      untimed: untimedRef.current,
      noLives: noLivesRef.current,
      now: Date.now(),
    });
    window.scrollTo(0, 0);
  }, [pack, isDerivedPack, limits.maxQuestionsPerRun, dispatch, audio, scrollToUpload]);

  const handleStartNight2WeakSpots = useCallback(() => {
    const source = basePackRef.current ?? pack;
    if (!source || !source.questions.length) {
      scrollToUpload();
      return;
    }
    const targetCount = Math.min(10, limits.maxQuestionsPerRun, source.questions.length);
    const sprintPack = createWeakSpotSprintPack(source, targetCount, masteryStore);
    let nextMode: "exact" | "variants" = "exact";
    if (limits.canUseConceptRemix) {
      nextMode = "variants";
    } else if (unlockedRemixRuns > 0) {
      consumeRemixRun();
      nextMode = "variants";
    }
    pendingAutoStartRef.current = {
      mode: nextMode,
      untimed: untimedRef.current,
      noLives: noLivesRef.current,
    };
    setShowFlashcards(false);
    setPack(sprintPack);
    setPanel(null);
  }, [pack, limits.maxQuestionsPerRun, limits.canUseConceptRemix, masteryStore, unlockedRemixRuns, consumeRemixRun, scrollToUpload]);

  const handleStartNight3MockFinal = useCallback(() => {
    const source = basePackRef.current ?? pack;
    if (!source || !source.questions.length) {
      scrollToUpload();
      return;
    }
    const mockCount = Math.min(limits.maxQuestionsPerRun, source.questions.length);
    const mockPack = createMockFinalPack(source, mockCount);
    pendingAutoStartRef.current = {
      mode: "exact",
      untimed: untimedRef.current,
      noLives: noLivesRef.current,
    };
    setShowFlashcards(false);
    setPack(mockPack);
    setPanel(null);
  }, [pack, limits.maxQuestionsPerRun, scrollToUpload]);

  const handleRunNextCramStep = useCallback(() => {
    switch (cramPlan.nextAction) {
      case "upload":
        scrollToUpload();
        break;
      case "diagnostic_drill":
        handleStartNight1Diagnostic();
        break;
      case "weak_spot_sprint":
        handleStartNight2WeakSpots();
        break;
      case "mock_final":
        handleStartNight3MockFinal();
        break;
      case "review_cheat_sheet":
      default:
        handleExportCheatSheet();
        break;
    }
  }, [
    cramPlan.nextAction,
    scrollToUpload,
    handleStartNight1Diagnostic,
    handleStartNight2WeakSpots,
    handleStartNight3MockFinal,
    handleExportCheatSheet,
  ]);

  const cramNextActionLabel = (() => {
    switch (cramPlan.nextAction) {
      case "upload":
        return t.cramFlow.ctaUpload;
      case "diagnostic_drill":
        return t.cramFlow.ctaNight1;
      case "weak_spot_sprint":
        return t.cramFlow.ctaNight2;
      case "mock_final":
        return t.cramFlow.ctaNight3;
      case "review_cheat_sheet":
      default:
        return t.cramFlow.ctaReady;
    }
  })();

  const isCurrentMockFinal = Boolean(pack?.id.endsWith("-mock-final"));
  const lastRunAccuracy = state.attempts.length
    ? Math.round((state.attempts.filter((a) => a.correct).length / state.attempts.length) * 100)
    : 0;
  const currentMockFinalPassed =
    isCurrentMockFinal && lastRunAccuracy >= cramPlan.readiness.targetPassScore;

  const handleRestoreBasePack = useCallback(() => {
    if (basePackRef.current) {
      setPack(basePackRef.current);
      reset();
    }
  }, [reset]);

  useGameKeyboard({ enabled: !panel && !coachDrawerOpen, phase: state.phase, answer, next });

  const closeCoachDrawer = useCallback(() => {
    setCoachDrawerOpen(false);
    if (state.phase === "paused" && !panel) {
      dispatch({ type: "RESUME", now: Date.now() });
    }
  }, [state.phase, panel, dispatch]);

  useEffect(() => {
    if (!coachDrawerOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.key === "Escape" &&
        !panel &&
        !pricingOpen &&
        !libraryOpen &&
        !shareOpen &&
        !tutorialOpen &&
        !feedbackOpen
      ) {
        event.preventDefault();
        closeCoachDrawer();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    coachDrawerOpen,
    panel,
    pricingOpen,
    libraryOpen,
    shareOpen,
    tutorialOpen,
    feedbackOpen,
    closeCoachDrawer,
  ]);

  const handleAskCoach = useCallback(
    (focus: CoachFocus, debriefRunId?: string | null) => {
      if (state.phase === "answering") {
        dispatch({ type: "PAUSE", now: Date.now() });
      }
      setCoachFocus(focus);
      setCoachDebriefRunId(debriefRunId ?? null);
      setCoachDrawerOpen(true);
    },
    [state.phase, dispatch],
  );

  const handleCitationClick = useCallback(
    (citationOrId: string, excerpt?: string) => {
      setShowDocViewer(true);
      const matched = findSourceBlockByCitation(document?.sources, citationOrId);
      if (matched) {
        setHighlightedSourceId(matched.id);
      } else {
        setHighlightedSourceId(citationOrId);
      }
      if (excerpt) setHighlightedExcerpt(excerpt);
    },
    [document],
  );

  const coachDocument = useMemo(
    () => document || (pack ? documentFromPack(pack, pack.title) : null),
    [document, pack],
  );

  const handleExplainMissWithCoach = useCallback(() => {
    if (!current || !attempt || !pack) return;
    const meta = pack.metadata[current.id];
    const sourceBlock = findSourceBlockByCitation(
      coachDocument?.sources,
      meta?.citation,
      meta?.rule || current.question,
    );

    handleAskCoach({
      type: "explain",
      question: current.question,
      options: current.options,
      correctIndex: current.correctIndex,
      selected: attempt.selected,
      explanation: current.explanation,
      topic: meta?.topic || t.run.conceptReviewFallback,
      rule: meta?.rule || current.explanation,
      sourceId: sourceBlock?.id,
      excerpt: meta?.citation || (sourceBlock ? sourceBlock.text.slice(0, 300) : undefined),
    });
  }, [current, attempt, pack, coachDocument, t.run.conceptReviewFallback, handleAskCoach]);

  const handleExplainMathStepsWithCoach = useCallback(() => {
    if (!current || !attempt || !pack) return;
    const meta = pack.metadata[current.id];
    const sourceBlock = findSourceBlockByCitation(
      coachDocument?.sources,
      meta?.citation,
      meta?.rule || current.question,
    );
    const baseRule = meta?.rule || current.explanation;
    const stepPromptPrefix =
      language === "vi"
        ? "Giải thích từng bước tính toán và logic cho câu hỏi này dựa trên nguồn: "
        : "Explain the step-by-step calculation and logic grounded in the source blocks: ";
    const seededRule = `${stepPromptPrefix}${baseRule}`.slice(0, 500);
    const seededExcerpt = (
      meta?.citation || (sourceBlock ? sourceBlock.text.slice(0, 300) : "")
    ).slice(0, 1000);

    handleAskCoach({
      type: "explain",
      question: current.question.slice(0, 2000),
      options: current.options.map((opt) => opt.slice(0, 500)) as [
        string,
        string,
        string,
        string,
      ],
      correctIndex: current.correctIndex,
      selected: attempt.selected,
      explanation: current.explanation.slice(0, 2000),
      topic: (meta?.topic || t.run.conceptReviewFallback).slice(0, 120),
      rule: seededRule,
      ...(sourceBlock?.id ? { sourceId: sourceBlock.id.slice(0, 100) } : {}),
      ...(seededExcerpt ? { excerpt: seededExcerpt } : {}),
    });
  }, [
    current,
    attempt,
    pack,
    coachDocument,
    language,
    t.run.conceptReviewFallback,
    handleAskCoach,
  ]);

  const handleVerifyAndFixQuestion = useCallback(async () => {
    if (!current || !pack) return;
    const canonicalQuestion = pack.questions.find((q) => q.id === current.id);
    if (!canonicalQuestion) return;

    const meta = pack.metadata ? pack.metadata[current.id] : undefined;
    const sourceBlock = findSourceBlockByCitation(
      document?.sources,
      meta?.citation,
      meta?.rule || canonicalQuestion.question,
    );

    const supabase = getSupabaseBrowserClient();
    const sessionRes = supabase ? await supabase.auth.getSession() : null;
    const accessToken = sessionRes?.data?.session?.access_token;

    const res = await fetch("/api/repair", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      },
      body: JSON.stringify({
        kind: "question",
        question: canonicalQuestion,
        metadata: meta,
        sourceText: sourceBlock?.text,
      }),
    });

    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.ok || !data.question) {
      throw new Error(data?.error || "Failed to verify and repair question.");
    }

    dispatch({
      type: "UPDATE_QUESTION",
      question: data.question,
      now: Date.now(),
    });

    const updatedQuestions = pack.questions.map((q) =>
      q.id === data.question.id ? data.question : q,
    );
    const updatedMetadata = { ...pack.metadata };
    if (data.metadata) {
      updatedMetadata[current.id] = data.metadata;
    }
    const updatedPack: StudyPack = {
      ...pack,
      questions: updatedQuestions,
      metadata: updatedMetadata,
    };

    skipNextPackLoadRef.current = true;
    setPack(updatedPack);

    const existing = getStudyItem(updatedPack.id);
    if (existing) {
      saveStudyItem(
        {
          ...existing,
          pack: updatedPack,
          questionCount: updatedPack.questions.length,
        },
        { overwrite: true },
      );
    }

    return {
      hallucinationDetected: Boolean(data.hallucinationDetected),
      summary: typeof data.summary === "string" ? data.summary : undefined,
    };
  }, [current, pack, document, dispatch]);

  const handleDebriefCoach = useCallback(() => {
    if (!pack) return;
    const correctCount = state.attempts.filter((a) => a.correct).length;
    const concepts = pack.questions.map((q) => {
      const meta = pack.metadata[q.id];
      const isMissed = state.missed.includes(q.id);
      const masteryCount = state.mastery[q.id] || 0;
      const status: "needs-review" | "reinforced" | "correct" = isMissed
        ? masteryCount >= 2
          ? "reinforced"
          : "needs-review"
        : "correct";

      const sourceBlock = findSourceBlockByCitation(
        document?.sources,
        meta?.citation,
        meta?.rule || q.explanation,
      );

      return {
        topic: meta?.topic || q.id,
        rule: meta?.rule || q.explanation,
        status,
        sourceId: sourceBlock?.id,
        excerpt: meta?.citation,
      };
    });

    if (!runId.current) {
      runId.current = crypto.randomUUID();
    }
    handleAskCoach(
      {
        type: "debrief",
        packTitle: pack.title,
        score: state.score,
        correct: correctCount,
        total: state.attempts.length || pack.questions.length,
        bestStreak: state.bestStreak,
        livesLeft: state.lives,
        concepts,
      },
      runId.current,
    );
  }, [state, pack, document, handleAskCoach]);

  const handleSelectPackFromLibrary = useCallback(
    (newPack: StudyPack, newDoc?: ParsedDocument) => {
      setShowFlashcards(false);
      setPack(newPack);
      setDocument(newDoc || documentFromPack(newPack, newPack.title));
      setLibraryOpen(false);
      reset();
    },
    [reset],
  );

  const handlePackGenerated = useCallback(
    (
      newPack: StudyPack,
      newDoc: ParsedDocument,
      references?: Record<string, any>,
    ) => {
      saveStudyItem({
        id: newPack.id,
        title: newPack.title,
        createdAt: new Date().toISOString(),
        questionCount: newPack.questions.length,
        format: newDoc.format,
        fileName: newDoc.fileName,
        pack: newPack,
        document: newDoc,
        references,
      });
      setPack(newPack);
      setDocument(newDoc);
      setLibraryItems(readLibrary());
    },
    [],
  );

  const handlePlayPack = useCallback(
    (newPack: StudyPack) => {
      setShowFlashcards(false);
      if (pack === newPack) {
        dispatch({ type: "LOAD_PACK", questions: newPack.questions });
        soundAttempt.current = 0;
        saved.current = false;
        void audio.unlock();
        audio.play("start");
        runId.current = crypto.randomUUID();
        setCoachDebriefRunId(null);
        dispatch({
          type: "START",
          mode: "exact",
          untimed: untimedRef.current,
          noLives: noLivesRef.current,
          now: Date.now(),
        });
        window.scrollTo(0, 0);
        return;
      }
      pendingAutoStartRef.current = {
        mode: "exact",
        untimed: untimedRef.current,
        noLives: noLivesRef.current,
      };
      setPack(newPack);
    },
    [pack, dispatch, audio],
  );

  const handleHostArena = useCallback(
    (targetPack: StudyPack) => {
      setPack(targetPack);
      try {
        window.sessionStorage.setItem(
          "clutch:arena_preset_pack:v1",
          JSON.stringify(targetPack),
        );
      } catch {
        // Ignore storage errors (private mode / quota)
      }
      setLibraryOpen(false);
      router.push("/arena");
    },
    [router],
  );

  const handleDocumentPreviewed = useCallback((newDoc: ParsedDocument) => {
    setDocument(newDoc);
    setShowDocViewer(true);
  }, []);

  const completedOriginals = Math.min(
    state.attempts.filter((_, index) => !state.queue[index]?.review).length,
    pack ? pack.questions.length : 0,
  );
  const topics = pack
    ? pack.questions.map((q) => ({
        id: q.id,
        ...pack.metadata[q.id],
      }))
    : [];

  const uniqueConcepts = useMemo(() => {
    if (!pack) return [];
    const seen = new Set<string>();
    const list: Array<{ id: string; topic: string; chapter?: string; questionCount: number }> = [];
    pack.questions.forEach((q) => {
      const meta = pack.metadata[q.id];
      const topicName = meta?.topic || t.run.practiceConceptFallback;
      const key = normalizeTopicKey(topicName);
      if (!seen.has(key)) {
        seen.add(key);
        const count = pack.questions.filter(
          (otherQ) => normalizeTopicKey(pack.metadata[otherQ.id]?.topic || "") === key,
        ).length;
        list.push({
          id: q.id,
          topic: topicName,
          chapter: meta?.chapter,
          questionCount: count,
        });
      }
    });
    return list;
  }, [pack, t.run.practiceConceptFallback]);

  return (
    <MotionConfig reducedMotion="user">
      <div className="app-shell">
        <aside className="sidebar">
          <Link
            href="/"
            className="brand"
            onClick={(event) => {
              if (inRun) {
                event.preventDefault();
                openPanel("leave");
              }
            }}
          >
            <span className="brand-icon brand-icon-logo">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/brand-icon.png" alt="Clutch Arena" className="brand-logo-img" />
            </span>
            <span>
              clutch<span className="brand-light">arena</span>
              <small>{t.brand.tagline}</small>
            </span>
          </Link>
          <div className="workspace">
            <span className="workspace-avatar">S</span>
            <div>
              <strong>{t.brand.space}</strong>
              <small>{t.brand.subspace}</small>
            </div>
            <ChevronRight size={14} />
          </div>
          <div className="nav-label">{t.nav.workspace}</div>
          <nav aria-label="Main navigation">
            <button
              className="nav-item active"
              onClick={() => {
                if (inRun) {
                  openPanel("leave");
                } else {
                  if (showFlashcards) setShowFlashcards(false);
                  if (state.phase === "finished") reset();
                }
              }}
            >
              <Zap size={19} />
              <span>{t.nav.survivalHome}</span>
              <span className="nav-dot" />
            </button>
            <button className="nav-item" onClick={openLibrary}>
              <Layers3 size={19} />
              <span>{t.nav.library}</span>
            </button>
            <button className="nav-item" onClick={() => openPanel("progress")}>
              <Trophy size={19} />
              <span>{t.nav.myProgress}</span>
            </button>
            <button className="nav-item" onClick={() => setTutorialOpen(true)}>
              <Compass size={19} />
              <span>{t.nav.howToPlay}</span>
            </button>
          </nav>
          <div className="sidebar-bottom">
            <Link
              href="/arena"
              className="nav-item text-xs opacity-80 hover:opacity-100"
              onClick={(event) => {
                if (inRun) {
                  event.preventDefault();
                  openPanel("leave");
                }
              }}
            >
              <Users size={16} />
              <span>{t.nav.arenaFooterLink}</span>
              <ArrowUpRight size={13} className="ml-auto opacity-70" />
            </Link>
          </div>
        </aside>

        <div className="main-shell">
          <header className="topbar">
            <div className="breadcrumb">
              <span>{t.topbar.workspace}</span>
              <ChevronRight size={14} />
              <strong>{t.nav.survivalHome}</strong>
            </div>

            <div className="topbar-actions flex items-center gap-2">
              <div className="flex items-center gap-1">
                <LanguageSwitcher />
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 text-stone-500 hover:text-stone-800"
                  aria-label={audio.muted ? t.topbar.soundOn : t.topbar.muteSound}
                  title={audio.muted ? t.topbar.soundOn : t.topbar.muteSound}
                  onClick={audio.toggle}
                >
                  {audio.muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 text-stone-500 hover:text-stone-800"
                  aria-label={t.topbar.howToPlay}
                  onClick={() => setTutorialOpen(true)}
                >
                  <CircleHelp size={16} />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 text-stone-500 hover:text-stone-800"
                  type="button"
                  data-testid="open-pilot-feedback"
                  aria-label={t.topbar.sendFeedback}
                  title={t.topbar.sendFeedback}
                  onClick={() => {
                    setFeedbackSeed(null);
                    setFeedbackOpen(true);
                  }}
                >
                  <MessageSquarePlus size={16} />
                </Button>
              </div>

              <span className="h-4 w-[1px] bg-stone-200 dark:bg-stone-800 mx-1" />

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  className={`toggle-viewer-btn text-xs font-semibold px-2.5 py-1.5 rounded-lg border border-stone-200 hover:bg-stone-50 flex items-center gap-1.5 transition-colors ${showDocViewer ? "active" : ""}`}
                  onClick={() => setShowDocViewer(!showDocViewer)}
                  title={showDocViewer ? t.topbar.hideDocViewer : t.topbar.showDocViewer}
                  aria-label={t.topbar.toggleDocViewer}
                >
                  <BookOpen size={14} />
                  <span>{t.topbar.docViewer}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPricingReason(null);
                    setPricingOpen(true);
                  }}
                  className="flex items-center gap-1.5 text-xs font-bold px-2.5 py-1.5 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:border-amber-800 dark:text-amber-300 transition-colors cursor-pointer"
                  title={t.topbar.viewPricing}
                >
                  <Flame size={14} className="text-amber-600" />
                  <span suppressHydrationWarning>
                    {tier === "contender"
                      ? t.topbar.cramPassBtn
                      : tier === "cram_pass"
                        ? "Cram Pass"
                        : tier === "pro"
                          ? "Pro"
                          : "Tutor"}
                  </span>
                </button>
              </div>

              <span className="h-4 w-[1px] bg-stone-200 dark:bg-stone-800 mx-1" />

              <UserProfileButton variant="topbar" />
            </div>
          </header>

          <main id="main-content" className="main-content">
            <PaymentReturnBanner />

            {!inRun && (
              <div className="page-heading">
                <div>
                  <h1>
                    {state.phase === "ready"
                      ? t.run.survivalWorkspaceTitle
                      : t.headings.clutchRunFinished}
                  </h1>
                  <p>
                    {state.phase === "ready"
                      ? t.run.survivalWorkspaceDesc
                      : t.headings.playDesc}
                  </p>
                </div>
                <div className="session-pill">
                  <span>{t.run.statusSolo}</span>
                </div>
              </div>
            )}

            {sharedImportBanner && (
              <div
                role="region"
                aria-label="Shared study pack notification"
                className="mb-4 rounded-xl border border-sky-200 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/40 p-4 text-stone-800 dark:text-stone-200 shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 animate-in fade-in duration-200"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-lg bg-sky-100 dark:bg-sky-900/60 text-sky-700 dark:text-sky-300 flex items-center justify-center shrink-0 mt-0.5">
                    <FolderSync size={18} />
                  </div>
                  <div className="min-w-0 text-sm">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-semibold text-stone-900 dark:text-stone-100 truncate">
                        {sharedImportBanner.title}
                      </span>
                      <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-sky-100 dark:bg-sky-900 text-sky-800 dark:text-sky-200">
                        {sharedImportBanner.synced ? "Synced to Cloud" : "Saved Locally (Unconfirmed in Cloud)"}
                      </span>
                    </div>
                    <p className="text-xs text-stone-600 dark:text-stone-400 mt-0.5">
                      {sharedImportBanner.synced
                        ? "This shared deck has been backed up to your Cloud study packs library."
                        : "Opened via share link. Saved to this device only to prevent unprompted cloud overwrite."}
                    </p>
                    {sharedImportBanner.previewSliced && (sharedImportBanner.lockedQuestionCount ?? 0) > 0 && (
                      <div className="mt-2.5 p-3 rounded-lg bg-amber-500/10 border border-amber-500/25 text-xs text-amber-900 dark:text-amber-200">
                        <p className="font-medium text-amber-950 dark:text-amber-100">
                          {`Free Preview: Showing first ${FREE_SHARED_PACK_PREVIEW_LIMIT} of ${sharedImportBanner.totalSharedQuestions} questions (+${sharedImportBanner.lockedQuestionCount} locked). Live /arena rooms remain 100% free.`}
                        </p>
                        <div className="mt-2">
                          <Button
                            size="sm"
                            type="button"
                            onClick={() => {
                              setPricingReason(
                                "Unlock all shared pack questions with a 7-Day Cram Pass or 3-Student Squad Pack.",
                              );
                              setPricingOpen(true);
                            }}
                            className="bg-amber-600 hover:bg-amber-700 text-white text-xs h-7 px-3 rounded-md font-semibold inline-flex items-center gap-1.5 shadow-sm"
                          >
                            <Zap size={13} />
                            Unlock Full Deck / Squad 3-Pack
                          </Button>
                        </div>
                      </div>
                    )}
                    {sharedImportBanner.error && (
                      <p className="text-xs text-rose-600 dark:text-rose-400 font-medium mt-1">
                        {sharedImportBanner.error}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                  {!sharedImportBanner.synced ? (
                    <Button
                      size="sm"
                      onClick={() => void handleSaveSharedDeckToCloud()}
                      disabled={sharedImportBanner.syncing}
                      className="bg-sky-600 hover:bg-sky-700 text-white text-xs h-8 px-3 rounded-lg flex items-center gap-1.5"
                    >
                      <FolderSync size={14} className={sharedImportBanner.syncing ? "animate-spin" : ""} />
                      {sharedImportBanner.syncing ? "Saving..." : "Save to Cloud"}
                    </Button>
                  ) : (
                    <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 flex items-center gap-1 px-2 py-1">
                      <Check size={14} /> Saved to Cloud
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => setSharedImportBanner(null)}
                    className="p-1.5 text-stone-400 hover:text-stone-600 dark:hover:text-stone-200 rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors"
                    aria-label="Dismiss notification"
                  >
                    <X size={16} />
                  </button>
                </div>
              </div>
            )}

            <div className={showDocViewer ? "workspace-split" : "workspace-full"}>
              {showDocViewer && (
                <DocumentViewer
                  document={document}
                  note={activeNote}
                  noteSources={activeNoteSources}
                  onNoteUpdated={(updated) => setActiveNote(updated)}
                  onResetNote={() => {
                    setActiveNote(null);
                    setActiveNoteSources([]);
                  }}
                  canExportPdf={limits.canExportCheatSheet}
                  onUpgradeClick={() => setPricingOpen(true)}
                  highlightedSourceId={highlightedSourceId}
                  highlightedExcerpt={highlightedExcerpt}
                  onSelectSource={(sourceId) => setHighlightedSourceId(sourceId)}
                  onAskCoachAboutSource={(source) => {
                    handleAskCoach({
                      type: "explain",
                      question: `What are the key concepts covered in ${source.label}?`,
                      options: [
                        "Core economic principles and definitions",
                        "Market mechanism interactions and effects",
                        "Real-world behavioral implications",
                        "Mathematical modeling and constraints",
                      ],
                      correctIndex: 0,
                      selected: null,
                      explanation: source.text.slice(0, 500),
                      topic: source.label,
                      rule: source.text.slice(0, 200),
                      sourceId: source.id,
                      excerpt: source.text.slice(0, 300),
                    });
                  }}
                  onOpenUpload={() => {
                    if (inRun) {
                      openPanel("leave");
                    } else {
                      scrollToUpload();
                    }
                  }}
                />
              )}

              <div className="workspace-main-pane">
                <>
                    {state.phase === "ready" ? (
                      pack && showFlashcards ? (
                        <FlashcardReview
                          pack={pack}
                          mode={mode}
                          onExit={() => setShowFlashcards(false)}
                          onStartRun={() => {
                            setShowFlashcards(false);
                            void start();
                          }}
                        />
                      ) : (
                        <div className="space-y-4">
                          <ExamCramFlow
                            plan={cramPlan}
                            goal={examGoal}
                            hasPack={Boolean(pack)}
                            tier={tier}
                            onUpgradeClick={(reason) => {
                              setPricingReason(reason ?? null);
                              setPricingOpen(true);
                            }}
                            onSaveGoal={handleSaveExamGoal}
                            onUploadSlides={scrollToUpload}
                            onStartNight1Diagnostic={handleStartNight1Diagnostic}
                            onStartNight2WeakSpots={handleStartNight2WeakSpots}
                            onStartNight3MockFinal={handleStartNight3MockFinal}
                            onOpenNotes={scrollToUpload}
                            onExportCheatSheet={handleExportCheatSheet}
                          />

                          <div
                            ref={uploadSectionRef}
                            id="survival-upload-section"
                            className="rounded-2xl border border-[#e2e5dc] bg-white p-4 sm:p-5"
                          >
                            <SurvivalNightUpload
                              onPackGenerated={handlePackGenerated}
                              onPlayPack={handlePlayPack}
                              onDocumentPreviewed={handleDocumentPreviewed}
                              onNoteGenerated={(note, sources) => {
                                setActiveNote(note);
                                setActiveNoteSources(sources);
                              }}
                            />
                          </div>

                          <FeaturedSampleKits />

                          {!pack ? (
                            <section className="setup-card surface empty-study-card">
                              <div className="hero-quick-start p-6 sm:p-7 rounded-2xl bg-[#fff8f4] border border-[#f5d2c2] flex flex-col md:flex-row items-center justify-between gap-5 shadow-xs">
                                <div className="space-y-1 text-center md:text-left">
                                  <h2 className="text-xl sm:text-2xl font-extrabold text-[#1a2118] tracking-tight">
                                    {t.run.welcomeTitle}
                                  </h2>
                                  <p className="text-xs sm:text-sm text-[#5d6754] max-w-lg leading-relaxed">
                                    {t.run.welcomeDesc}
                                  </p>
                                </div>
                                <div className="flex items-center gap-3 w-full md:w-auto">
                                  <Button
                                    onClick={handleLoadSamplePack}
                                    className="flex-1 md:flex-none px-6 py-3 bg-[#e85d2a] hover:bg-[#c2410c] text-[#18181b] hover:text-white font-bold text-sm rounded-xl shadow-sm hover:scale-[1.01] transition-all cursor-pointer flex items-center justify-center gap-2"
                                  >
                                    <Play size={16} fill="currentColor" />
                                    <span>{t.run.startRun}</span>
                                  </Button>
                                  <Button
                                    variant="outline"
                                    onClick={scrollToUpload}
                                    className="flex-1 md:flex-none px-5 py-3 border-[#d8ded0] bg-white hover:bg-[#f6f8f2] text-[#343e2c] font-semibold text-sm rounded-xl transition-all cursor-pointer flex items-center justify-center gap-2"
                                  >
                                    <Upload size={16} />
                                    <span>{t.nav.uploadNotes}</span>
                                  </Button>
                                </div>
                              </div>
                            </section>
                          ) : (
                            <div className="setup-grid">
                              <section className="setup-card surface space-y-6">
                                {/* Integrated Deck Hero Header */}
                                <div className="deck-hero-banner space-y-3">
                                  <div className="flex items-start justify-between gap-4">
                                    <div className="flex items-center gap-3.5 min-w-0">
                                      <div className="w-11 h-11 rounded-xl bg-orange-50 text-[#ea580c] border border-orange-200/80 flex items-center justify-center shrink-0 shadow-2xs">
                                        <BookOpen size={20} />
                                      </div>
                                      <div className="min-w-0">
                                        <div className="flex items-center gap-2 flex-wrap">
                                          <h2 className="text-xl sm:text-2xl font-bold text-stone-900 tracking-tight truncate">
                                            {pack.title}
                                          </h2>
                                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200">
                                            {t.run.quickCheckTarget}
                                          </span>
                                          {pack.id.endsWith("-weak-spots") && (
                                            <span className="mastery-badge badge-weak">{t.run.comebackSprint}</span>
                                          )}
                                        </div>
                                        <p className="text-xs sm:text-[13px] text-stone-500 mt-0.5 truncate">
                                          {pack.id === "mock-microeconomics"
                                            ? t.run.soloPracticeSubtitle
                                            : `${pack.questions.length} ${t.library.questionsCount}${pack.subtitle ? ` • ${pack.subtitle}` : ""}`}
                                        </p>
                                        {pack.id.endsWith("-weak-spots") && (
                                          <div className="sprint-indicator-banner mt-1">
                                            <button
                                              type="button"
                                              onClick={handleRestoreBasePack}
                                              className="restore-pack-link"
                                            >
                                              {t.run.backToFullDeck}
                                            </button>
                                          </div>
                                        )}
                                      </div>
                                    </div>

                                    <div className="deck-hero-actions flex items-center gap-2 shrink-0">
                                      <Button
                                        variant="outline"
                                        size="sm"
                                        onClick={openLibrary}
                                        title={t.run.switchDeckTooltip}
                                        className="change-deck-btn text-xs h-8 px-2.5 rounded-lg border-stone-200 hover:bg-stone-50"
                                        data-testid="clutch-run-change-deck-btn"
                                      >
                                        <FolderSync size={13} className="text-amber-700" />
                                        <span>{t.run.changeDeck}</span>
                                      </Button>
                                      <Button
                                        variant="outline"
                                        size="sm"
                                        onClick={() => setShareOpen(true)}
                                        title={t.run.shareExportTooltip}
                                        className="text-xs h-8 px-2.5 rounded-lg border-stone-200 hover:bg-stone-50"
                                      >
                                        <Share2 size={13} />
                                        <span>{t.library.shareBtn}</span>
                                      </Button>
                                    </div>
                                  </div>

                                  {availablePacks.length > 1 && (
                                    <div className="flex items-center gap-2 pt-2 border-t border-stone-100" role="region" aria-label="Quick deck switcher">
                                      <span className="text-stone-400 font-medium shrink-0 flex items-center gap-1 text-[11px]">
                                        <Layers3 size={12} className="text-stone-400" />
                                        <span>{t.run.quickSwitch}</span>
                                      </span>
                                      <div className="flex items-center gap-1.5 flex-wrap">
                                        {availablePacks.map((item) => {
                                          const isSelected = item.id === pack.id;
                                          return (
                                            <button
                                              key={item.id}
                                              type="button"
                                              onClick={() =>
                                                handleSelectPackFromLibrary(
                                                  item.pack,
                                                  item.document,
                                                )
                                              }
                                              className={`inline-flex items-center px-2.5 py-1 rounded-md text-xs font-medium transition-all cursor-pointer ${
                                                isSelected
                                                  ? "bg-orange-50 text-[#c9512c] border border-orange-200/80 font-semibold"
                                                  : "bg-stone-50 text-stone-600 border border-stone-200/70 hover:bg-stone-100"
                                              }`}
                                              title={item.title}
                                              aria-pressed={isSelected}
                                            >
                                              {isSelected && (
                                                <Check
                                                  size={11}
                                                  className="inline mr-1 text-emerald-600"
                                                />
                                              )}
                                              <span className="truncate max-w-[130px] inline-block align-bottom">
                                                {item.title}
                                              </span>
                                              <span className="text-[10px] opacity-70 ml-1">
                                                ({item.questionCount})
                                              </span>
                                            </button>
                                          );
                                        })}
                                        <button
                                          type="button"
                                          onClick={openLibrary}
                                          className="inline-flex items-center px-2 py-1 rounded-md text-xs font-medium text-stone-500 hover:text-stone-800 hover:bg-stone-100 border border-transparent transition-all cursor-pointer"
                                          title={t.library.title}
                                        >
                                          <span>{t.run.moreInLibrary}</span>
                                        </button>
                                      </div>
                                    </div>
                                  )}
                                </div>

                                {/* Question Count Segmented Track */}
                                <div className="control-section">
                                  <div className="flex items-center justify-between mb-2">
                                    <label className="text-xs font-semibold text-stone-700">
                                      {t.run.sessionLength}
                                    </label>
                                    {tier === "contender" && (
                                      <span
                                        suppressHydrationWarning
                                        className="text-[11px] font-semibold text-amber-700 dark:text-amber-400"
                                      >
                                        {t.run.contenderMax10Q}
                                      </span>
                                    )}
                                  </div>
                                  <div className="segmented-control w-full max-w-md grid grid-cols-3 gap-1.5 p-1 bg-stone-100/80 border border-stone-200/80 rounded-xl" role="group" aria-label={t.run.sessionLength}>
                                    {[10, 20, 30].map((count) => {
                                      const isLocked = count > limits.maxQuestionsPerRun;
                                      const isSelected = questionCount === count;
                                      return (
                                        <button
                                          key={count}
                                          type="button"
                                          onClick={() => {
                                            if (isLocked) {
                                              setPricingReason(
                                                language === "vi"
                                                  ? `Chế độ ${count} câu hỏi yêu cầu Vé Ôn Thi Cấp Tốc (Cram Pass) hoặc Clutch Pro.`
                                                  : `Full ${count}-question runs require a 7-Day Cram Pass or Clutch Pro.`,
                                              );
                                              setPricingOpen(true);
                                              return;
                                            }
                                            setQuestionCount(count);
                                          }}
                                          className={`flex flex-col items-center justify-center py-2.5 px-3 rounded-lg border transition-all text-center ${
                                            isSelected
                                              ? "bg-white border-[#ea580c] text-stone-900 shadow-2xs"
                                              : "bg-transparent border-transparent text-stone-600 hover:bg-white/60 hover:text-stone-900"
                                          } ${isLocked ? "opacity-60 cursor-pointer" : ""}`}
                                        >
                                          <div className="flex items-center justify-center gap-1 text-[13px] font-bold">
                                            <span className={isSelected ? "text-[#ea580c]" : ""}>{count} {t.run.questionsUnit}</span>
                                            {isLocked && (
                                              <span className="text-[9px] font-extrabold px-1.5 py-0.2 rounded bg-stone-900 text-white">PRO</span>
                                            )}
                                          </div>
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>

                                {/* Practice Mode Selection */}
                                <div className="control-section">
                                  <div className="mb-2">
                                    <label className="text-xs font-semibold text-stone-700">
                                      {t.run.howPractice}
                                    </label>
                                  </div>
                                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3" role="group" aria-label={t.run.howPractice}>
                                    <div
                                      role="button"
                                      tabIndex={0}
                                      aria-pressed={mode === "exact"}
                                      className={`flex items-center gap-3 p-3.5 rounded-xl border transition-all cursor-pointer ${
                                        mode === "exact"
                                          ? "border-[#ea580c] bg-orange-50/20 ring-1 ring-[#ea580c]"
                                          : "border-stone-200 bg-white hover:border-stone-300 hover:bg-stone-50/50"
                                      }`}
                                      onClick={() => setMode("exact")}
                                      onKeyDown={(e) => {
                                        if (e.key === "Enter" || e.key === " ") setMode("exact");
                                      }}
                                    >
                                      <div className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 border ${
                                        mode === "exact"
                                          ? "bg-orange-50 text-[#ea580c] border-orange-200"
                                          : "bg-stone-100 text-stone-600 border-stone-200"
                                      }`}>
                                        <ListChecks size={18} />
                                      </div>
                                      <div className="flex-1 min-w-0">
                                        <div className="flex items-center gap-1.5">
                                          <strong className="text-[13.5px] font-bold text-stone-900">{t.run.classicRecall}</strong>
                                        </div>
                                        <p className="text-xs text-stone-500 mt-0.5 truncate">{t.run.classicRecallDesc}</p>
                                      </div>
                                      <div className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                                        mode === "exact" ? "border-[#ea580c]" : "border-stone-300"
                                      }`}>
                                        {mode === "exact" && <div className="w-2 h-2 rounded-full bg-[#ea580c]" />}
                                      </div>
                                    </div>

                                    <div
                                      role="button"
                                      tabIndex={0}
                                      aria-pressed={mode === "variants"}
                                      className={`flex items-center gap-3 p-3.5 rounded-xl border transition-all cursor-pointer ${
                                        mode === "variants"
                                          ? "border-[#ea580c] bg-orange-50/20 ring-1 ring-[#ea580c]"
                                          : "border-stone-200 bg-white hover:border-stone-300 hover:bg-stone-50/50"
                                      }`}
                                      onClick={() => {
                                        if (!limits.canUseConceptRemix && unlockedRemixRuns === 0) {
                                          setPricingReason(
                                            language === "vi"
                                              ? "Chế độ Biến thể Concept Remix yêu cầu Vé Ôn Thi Cấp Tốc (Cram Pass) hoặc mở khóa bằng cách mời bạn bè!"
                                              : "Concept Remix mode requires a 7-Day Cram Pass or Clutch Pro, or unlock free runs with Referrals!",
                                          );
                                          setPricingOpen(true);
                                          return;
                                        }
                                        setMode("variants");
                                      }}
                                      onKeyDown={(e) => {
                                        if (e.key === "Enter" || e.key === " ") {
                                          if (!limits.canUseConceptRemix && unlockedRemixRuns === 0) {
                                            setPricingOpen(true);
                                            return;
                                          }
                                          setMode("variants");
                                        }
                                      }}
                                    >
                                      <div className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 border ${
                                        mode === "variants"
                                          ? "bg-orange-50 text-[#ea580c] border-orange-200"
                                          : "bg-stone-100 text-stone-600 border-stone-200"
                                      }`}>
                                        <Layers3 size={18} />
                                      </div>
                                      <div className="flex-1 min-w-0">
                                        <div className="flex items-center gap-1.5 flex-wrap">
                                          <strong className="text-[13.5px] font-bold text-stone-900">{t.run.conceptRemix}</strong>
                                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-stone-900 text-white">
                                            {!limits.canUseConceptRemix && unlockedRemixRuns > 0 ? `${unlockedRemixRuns} Pass` : "AI REMIX"}
                                          </span>
                                        </div>
                                        <p className="text-xs text-stone-500 mt-0.5 truncate">{t.run.conceptRemixDesc}</p>
                                      </div>
                                      <div className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                                        mode === "variants" ? "border-[#ea580c]" : "border-stone-300"
                                      }`}>
                                        {mode === "variants" && <div className="w-2 h-2 rounded-full bg-[#ea580c]" />}
                                      </div>
                                    </div>
                                  </div>
                                </div>

                                {/* Untimed Default / Optional Timed 15s Challenge Toggle */}
                                <div className="control-section">
                                  <div className="flex items-center justify-between gap-2 mb-2">
                                    <label className="text-xs font-semibold text-stone-700 dark:text-stone-300">
                                      {state.untimed ? t.run.untimedNoLivesDefault : t.run.timedModeToggle}
                                    </label>
                                    <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                                      {t.run.quickCheckTarget}
                                    </span>
                                  </div>
                                  <button
                                    type="button"
                                    data-testid="setup-untimed-toggle"
                                    aria-pressed={Boolean(state.untimed)}
                                    onClick={() => toggleUntimed()}
                                    className={`w-full flex items-center justify-between gap-3 p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                                      state.untimed
                                        ? "border-amber-500 bg-amber-50/40 dark:bg-amber-950/20 ring-1 ring-amber-500"
                                        : "border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 hover:border-stone-300 hover:bg-stone-50/50"
                                    }`}
                                  >
                                    <div className="flex items-center gap-3 min-w-0">
                                      <div
                                        className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 border ${
                                          state.untimed
                                            ? "bg-amber-100 dark:bg-amber-900/60 text-amber-700 dark:text-amber-300 border-amber-300 dark:border-amber-700"
                                            : "bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-400 border-stone-200 dark:border-stone-700"
                                        }`}
                                      >
                                        <Clock3 size={18} />
                                      </div>
                                      <div className="min-w-0">
                                        <div className="flex items-center gap-2 flex-wrap">
                                          <strong className="text-[13.5px] font-bold text-stone-900 dark:text-stone-100">
                                            {state.untimed ? t.run.untimedNoLivesDefault : t.run.timedModeToggle}
                                          </strong>
                                          <span className="text-[10.5px] font-semibold px-2 py-0.5 rounded-md bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300 border border-stone-200/80 dark:border-stone-700">
                                            {state.untimed ? t.run.switchToTimed : t.run.switchToUntimed}
                                          </span>
                                        </div>
                                        <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                                          {t.run.timedModeDesc}
                                        </p>
                                      </div>
                                    </div>
                                    <div
                                      className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                                        state.untimed
                                          ? "bg-amber-600 border-amber-600 text-white"
                                          : "border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950"
                                      }`}
                                    >
                                      {state.untimed && <Check size={14} strokeWidth={3} />}
                                    </div>
                                  </button>
                                </div>

                                {/* Launch Command Area */}
                                <div className="launch-section pt-5 border-t border-stone-100">
                                  <div className="flex items-center gap-3">
                                    <Button
                                      className="launch-primary-btn flex-1 h-11 text-sm font-bold rounded-lg"
                                      onClick={start}
                                      disabled={!pack.questions.length}
                                    >
                                      <Zap size={16} fill="currentColor" />
                                      <span>{t.run.startRun}</span>
                                      <span className="launch-shortcut-kbd text-[10.5px] py-0.5 px-1.5 rounded ml-2">↵ Enter</span>
                                      <ArrowRight size={15} className="ml-auto" />
                                    </Button>
                                    <Button
                                      variant="outline"
                                      className="launch-flashcard-btn h-11 text-xs font-semibold px-4 rounded-lg border-stone-200 hover:bg-stone-50"
                                      onClick={() => setShowFlashcards(true)}
                                      disabled={!pack.questions.length}
                                      title={t.run.reviewFlashcardsTooltip}
                                    >
                                      <Layers3 size={15} />
                                      <span>{t.run.flashcards}</span>
                                    </Button>
                                  </div>
                                </div>
                              </section>

                              <aside className="setup-aside">
                                {getWeakSpotsForPack(pack, masteryStore).length > 0 && (
                                  <div className="weak-spot-card">
                                    <div className="weak-spot-header">
                                      <span className="weak-spot-title">
                                        <Zap size={13} fill="currentColor" />
                                        {t.run.comebackSprintReady}
                                      </span>
                                      <span className="mastery-badge badge-weak">
                                        {getWeakSpotsForPack(pack, masteryStore).length} {getWeakSpotsForPack(pack, masteryStore).length > 1 ? t.run.weakSpotPlural : t.run.weakSpotSingle}
                                      </span>
                                    </div>
                                    <p className="weak-spot-desc">
                                      {t.run.weakSpotTargetPrefix} {getWeakSpotsForPack(pack, masteryStore).slice(0, 2).map((w) => w.topic).join(", ")}
                                      {getWeakSpotsForPack(pack, masteryStore).length > 2 ? ` +${getWeakSpotsForPack(pack, masteryStore).length - 2} ${t.run.weakSpotMore}` : ""} {t.run.weakSpotTargetSuffix}
                                    </p>
                                    <Button
                                      size="sm"
                                      variant="dark"
                                      className="weak-spot-action"
                                      onClick={handleLaunchWeakSpotSprint}
                                      type="button"
                                    >
                                      <Zap size={13} fill="currentColor" />
                                      {t.run.launchComeback}
                                    </Button>
                                  </div>
                                )}

                                {/* Knowledge Map & Quick-Check Rules Card */}
                                <section className="how-card deck-intel-card rounded-2xl bg-white border border-stone-200/80 p-5 shadow-xs flex flex-col justify-between">
                                  <div>
                                    <div className="deck-intel-header">
                                      <div className="flex items-center justify-between mb-1.5">
                                        <span className="text-xs font-semibold text-stone-600">
                                          {t.run.deckConcepts}
                                        </span>
                                        <span className="text-[11px] font-semibold text-stone-500 bg-stone-100 px-2 py-0.5 rounded-md border border-stone-200/60">
                                          {uniqueConcepts.length} · {t.run.keyConcepts}
                                        </span>
                                      </div>
                                      <div className="deck-intel-progress-track w-full h-1.5 rounded-full bg-stone-100 mt-2 overflow-hidden">
                                        <div
                                          className="deck-intel-progress-fill h-full bg-[#ea580c] rounded-full transition-all duration-300"
                                          style={{
                                            width: `${Math.max(8, Math.min(100, Math.round((uniqueConcepts.filter((c) => getMasteryLevel(masteryStore[normalizeTopicKey(c.topic)]).level === "mastered").length / Math.max(1, uniqueConcepts.length)) * 100)))}%`,
                                          }}
                                        />
                                      </div>
                                    </div>

                                    <div className="topic-list mt-3.5 divide-y divide-stone-100 rounded-xl border border-stone-200/70 overflow-hidden bg-white">
                                      {uniqueConcepts.slice(0, 6).map((concept, i) => {
                                        const topicKey = normalizeTopicKey(concept.topic);
                                        const stats = masteryStore[topicKey];
                                        const mastery = getMasteryLevel(stats);
                                        const masteryLabel =
                                          mastery.level === "untested"
                                            ? t.run.masteryUntested
                                            : mastery.level === "mastered"
                                              ? `${mastery.score}% ${t.run.masteryMastered}`
                                              : mastery.level === "weak"
                                                ? `${mastery.score}% ${t.run.masteryNeedsReview}`
                                                : `${mastery.score}% ${t.run.masteryLearning}`;
                                        const badgeColor =
                                          mastery.level === "untested"
                                            ? "bg-stone-100 text-stone-600 border-stone-200/60"
                                            : mastery.level === "mastered"
                                              ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                              : mastery.level === "weak"
                                                ? "bg-rose-50 text-rose-700 border-rose-200"
                                                : "bg-amber-50 text-amber-700 border-amber-200";

                                        return (
                                          <div className="topic-item flex items-center justify-between gap-2.5 px-3 py-2.5 text-xs hover:bg-stone-50/70 transition-colors" key={concept.topic}>
                                            <div className="flex items-center gap-2.5 min-w-0">
                                              <span className="topic-index text-[11px] font-mono font-medium text-stone-400 w-4 shrink-0">
                                                {String(i + 1).padStart(2, "0")}
                                              </span>
                                              <span className="topic-item-title font-medium text-stone-800 truncate" title={concept.topic}>
                                                {concept.topic}
                                              </span>
                                            </div>
                                            <span className={`text-[10.5px] font-medium px-2 py-0.5 rounded-md border ${badgeColor} shrink-0`}>
                                              {masteryLabel}
                                            </span>
                                          </div>
                                        );
                                      })}
                                    </div>
                                  </div>

                                  <div className="arena-rules-card mt-5 pt-4 border-t border-stone-200/70">
                                    <div className="text-xs font-semibold text-stone-600 mb-2">
                                      {t.run.howToPlay}
                                    </div>
                                    <div className="arena-rules-grid grid grid-cols-3 gap-2">
                                      <div className="rule-tile py-2.5 px-1 rounded-lg bg-stone-50 border border-stone-200/60 text-center flex flex-col items-center gap-1">
                                        {state.noLives ? (
                                          <ShieldCheck size={14} className="text-emerald-600" />
                                        ) : (
                                          <Heart size={14} className="text-rose-500" />
                                        )}
                                        <strong className="text-xs font-semibold text-stone-800">
                                          {state.noLives ? t.run.quickCheckTarget : t.run.livesCount}
                                        </strong>
                                      </div>
                                      <div className="rule-tile py-2.5 px-1 rounded-lg bg-stone-50 border border-stone-200/60 text-center flex flex-col items-center gap-1">
                                        <Clock3 size={14} className="text-amber-500" />
                                        <strong className="text-xs font-semibold text-stone-800">
                                          {state.untimed ? t.run.untimedNoLivesDefault : t.run.timerCount}
                                        </strong>
                                      </div>
                                      <div className="rule-tile py-2.5 px-1 rounded-lg bg-stone-50 border border-stone-200/60 text-center flex flex-col items-center gap-1">
                                        <Flame size={14} className="text-orange-500" />
                                        <strong className="text-xs font-semibold text-stone-800">{t.run.streakBonus}</strong>
                                      </div>
                                    </div>
                                    <button
                                      className="learn-link mt-3 flex items-center gap-1 text-xs font-medium text-stone-500 hover:text-orange-600 transition-colors"
                                      onClick={() => openPanel("help")}
                                    >
                                      <span>{t.run.howToPlay}</span>
                                      <ArrowUpRight size={13} />
                                    </button>
                                  </div>
                                </section>
                              </aside>
                            </div>
                          )}
                        </div>
                      )
                    ) : state.phase === "finished" ? (
              <RunSummary
                state={state}
                pack={pack!}
                onRestart={reset}
                onChangeDeck={openLibrary}
                onDebriefCoach={handleDebriefCoach}
                onExport={() => setShareOpen(true)}
                onSprintMissed={handleLaunchWeakSpotSprint}
                onExportCheatSheet={handleExportCheatSheet}
                readiness={cramPlan.readiness}
                nextActionLabel={cramNextActionLabel}
                onNextStep={handleRunNextCramStep}
                isMockFinal={isCurrentMockFinal}
                mockFinalPassed={currentMockFinalPassed}
              />
            ) : (
              <div className="play-grid">
                <section className="play-main">
                  <div className="run-heading">
                    <div>
                      <span className="run-pack-icon">
                        <BookOpen size={17} />
                      </span>
                      <strong>{pack ? pack.title : "Clutch Run"}</strong>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={openLibrary}
                        title={t.run.switchDeck}
                      >
                        <FolderSync size={14} />
                        {t.run.switchDeck}
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => openPanel("leave")}
                      >
                        <X size={15} />
                        {t.run.leaveRun}
                      </Button>
                    </div>
                  </div>
                  <GameHud state={state} onToggleUntimed={() => toggleUntimed()} />
                  <div className="quiz-card surface">
                    {!state.untimed ? (
                      <TimerBar
                        key={`${state.index}-${state.deadline}`}
                        deadline={state.deadline}
                        running={state.phase === "answering"}
                        frozenRemaining={state.pausedRemaining}
                      />
                    ) : (
                      <div
                        role="status"
                        aria-live="polite"
                        data-testid="untimed-cram-banner"
                        className="mb-3 px-3 py-2 rounded-xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-900/40 text-amber-900 dark:text-amber-200 text-xs font-medium flex items-center justify-between gap-2 shadow-2xs"
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          <Clock3 size={14} className="text-amber-600 shrink-0" />
                          <span className="truncate">{t.run.untimedNoLivesDefault}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => toggleUntimed()}
                          className="text-[11px] font-semibold text-amber-700 dark:text-amber-300 underline hover:text-amber-900 dark:hover:text-amber-100 shrink-0 cursor-pointer"
                        >
                          {t.run.switchToTimed}
                        </button>
                      </div>
                    )}
                    {current && pack?.metadata[current.id]?.isPastExamClone && (
                      <div className="mb-2 flex flex-wrap items-center gap-2">
                        <span
                          data-testid="past-exam-clone-badge"
                          title={pack.metadata[current.id]?.sourceExamPattern || undefined}
                          className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-900 border border-amber-200 dark:bg-amber-950/40 dark:text-amber-200 dark:border-amber-800"
                        >
                          <Flame size={11} className="text-amber-600 shrink-0" aria-hidden="true" />
                          <span>{t.run.pastExamCloneBadge}</span>
                        </span>
                      </div>
                    )}
                    <AnimatePresence mode="wait">
                      {current && (
                        <QuestionCard
                          key={state.index}
                          question={current}
                          metadata={pack ? pack.metadata[current.id] : undefined}
                          attempt={attempt}
                          number={state.index + 1}
                          disabled={state.phase !== "answering"}
                          variant={current.entry.variant}
                          review={current.entry.review}
                          onAnswer={answer}
                        />
                      )}
                    </AnimatePresence>
                    {attempt && current && (
                      <>
                        <FeedbackCard
                          key={`feedback-${state.index}`}
                          attempt={attempt}
                          explanation={current.explanation}
                          metadata={pack ? pack.metadata[current.id] : undefined}
                          unlockAt={state.unlockAt}
                          last={
                            (!state.noLives && state.lives === 0) ||
                            state.index + 1 === state.queue.length
                          }
                          onNext={next}
                          onAskCoach={handleExplainMissWithCoach}
                          onCitationClick={handleCitationClick}
                          onVerifyAndFix={handleVerifyAndFixQuestion}
                          onReportCitation={() => {
                            const meta = pack?.metadata[current.id];
                            setFeedbackSeed({
                              category: "citation_mismatch",
                              questionId: current.id,
                              citation: meta?.citation,
                              slideContext: [meta?.chapter, meta?.topic, meta?.rule].filter(Boolean).join(" • ") || undefined,
                            });
                            setFeedbackOpen(true);
                          }}
                        />
                        <div className="mt-2.5 flex flex-wrap items-center justify-end gap-2">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            data-testid="explain-math-steps-btn"
                            onClick={handleExplainMathStepsWithCoach}
                            className="inline-flex items-center gap-1.5 text-xs font-semibold border-amber-300 bg-amber-50/70 hover:bg-amber-100 text-amber-950 dark:bg-amber-950/40 dark:border-amber-800 dark:text-amber-200 dark:hover:bg-amber-900/50 cursor-pointer"
                          >
                            <Sparkles size={13} className="text-amber-600 shrink-0" aria-hidden="true" />
                            <span>{t.run.explainMathStepsBtn}</span>
                          </Button>
                        </div>
                      </>
                    )}
                  </div>
                  <div className="keyboard-footer">
                    <Keyboard size={16} />
                    <span>
                      <kbd>A</kbd> <kbd>B</kbd> <kbd>C</kbd> <kbd>D</kbd> {t.run.orWord}{" "}
                      <kbd>1</kbd>–<kbd>4</kbd> {t.run.keyboardAnswerHint}
                    </span>
                    <span className="keyboard-separator" />
                    <span>
                      <kbd>Enter</kbd> / <kbd>Space</kbd> {t.run.keyboardContinueHint}
                    </span>
                  </div>
                </section>
                <aside className="run-sidebar">
                  <section className="session-card">
                    <span className="eyebrow">{t.run.yourSession}</span>
                    <div className="session-progress-title">
                      <h3>{t.run.oneConceptAtATime}</h3>
                      <span>
                        {completedOriginals}/{pack ? pack.questions.length : 0}
                      </span>
                    </div>
                    <div className="session-progress">
                      <div
                        style={{
                          width: `${pack ? (completedOriginals / pack.questions.length) * 100 : 0}%`,
                        }}
                      />
                    </div>
                    <div className="topic-list">
                      {topics.map((topic, i) => {
                        const answered = state.attempts.some(
                          (a) => a.id === topic.id && a.correct,
                        );
                        const mastered = !state.missed.includes(topic.id)
                          ? answered
                          : state.mastery[topic.id] >= 2;
                        const active = current?.id === topic.id;
                        return (
                          <div
                            className={`topic ${active ? "topic-active" : ""}`}
                            key={topic.id}
                          >
                            <span
                              className={`topic-number ${mastered ? "topic-done" : ""}`}
                            >
                              {mastered ? (
                                <Check size={13} />
                              ) : (
                                i + 1
                              )}
                            </span>
                            <div>
                              <strong>
                                {topic.topic || t.run.practiceConceptFallback}
                              </strong>
                              <small>
                                {state.missed.includes(topic.id) && !mastered
                                  ? `${t.run.reinforcing} · ${state.mastery[topic.id] || 0}/2 ${t.run.correctCountWord}`
                                  : mastered
                                    ? t.run.lookingGood
                                    : topic.chapter}
                              </small>
                            </div>
                            {active && <span className="topic-active-dot" />}
                          </div>
                        );
                      })}
                    </div>
                    <div className="session-mode">
                      <Layers3 size={14} />
                      {mode === "variants" ? t.run.conceptRemix : t.run.classicRecall}
                      <span>
                        {state.untimed ? t.run.untimedNoLivesDefault : t.run.perQuestion15s}
                      </span>
                    </div>
                  </section>
                  <Button
                    variant="outline"
                    className="pause-button"
                    onClick={() => {
                      if (state.phase === "answering")
                        dispatch({ type: "PAUSE", now: Date.now() });
                    }}
                    disabled={state.phase !== "answering"}
                  >
                    <Pause size={15} />
                    {t.run.takeABreather}
                  </Button>
                </aside>
              </div>
            )}
                </>
              </div>
            </div>
          </main>
        </div>

        <TutorialDialog
          open={tutorialOpen || panel === "help"}
          onOpenChange={(open) => {
            setTutorialOpen(open);
            if (!open && panel === "help") {
              closePanel(false);
            }
          }}
          onSelectSamplePack={handleLoadSamplePack}
          onGoToUpload={() => {
            setTutorialOpen(false);
            scrollToUpload();
          }}
        />
        <FeedbackDialog
          open={feedbackOpen}
          onOpenChange={setFeedbackOpen}
          initialCategory={feedbackSeed?.category}
          context={{
            packTitle: pack?.title,
            questionId: feedbackSeed?.questionId,
            citation: feedbackSeed?.citation,
            slideContext: feedbackSeed?.slideContext,
            tier,
          }}
        />
        <Dialog
          open={panel === "progress"}
          onOpenChange={closePanel}
          title={t.run.progressTitle}
          description={t.run.progressDesc}
        >
          <div className="progress-totals">
            <div>
              <strong>{history.length}</strong>
              <span>{t.run.runsCompleted}</span>
            </div>
            <div>
              <strong>{totalXp.toLocaleString()}</strong>
              <span>{t.run.totalXp}</span>
            </div>
            <div>
              <strong>
                {Math.max(0, ...history.map((r) => r.bestStreak))}
              </strong>
              <span>{t.run.bestStreakLabel}</span>
            </div>
            <div>
              <strong>
                {Object.values(masteryStore).filter((s) => getMasteryLevel(s).level === "mastered").length}
              </strong>
              <span>{t.run.masteredLabel}</span>
            </div>
          </div>
          <div className="progress-tabs-nav">
            <button
              type="button"
              className={`progress-tab-btn ${progressTab === "runs" ? "active" : ""}`}
              onClick={() => setProgressTab("runs")}
            >
              {t.run.runsHistoryTab} ({history.length})
            </button>
            <button
              type="button"
              className={`progress-tab-btn ${progressTab === "mastery" ? "active" : ""}`}
              onClick={() => setProgressTab("mastery")}
            >
              {t.run.conceptMasteryTab} ({Object.keys(masteryStore).length})
            </button>
          </div>
          {progressTab === "runs" ? (
            history.length ? (
              <div className="history-list">
                {history.slice(0, 10).map((run) => (
                  <div key={run.id}>
                    <span className="history-icon">
                      <Zap size={17} />
                    </span>
                    <div>
                      <strong>{pack?.title || t.run.practiceRunItemTitle}</strong>
                      <small>
                        {new Date(run.date).toLocaleDateString(language === "vi" ? "vi-VN" : "en-US", {
                          month: "short",
                          day: "numeric",
                        })}{" "}
                        · {run.correct}/{run.total} {t.run.correctCountWord}
                      </small>
                    </div>
                    <b>{run.score} XP</b>
                  </div>
                ))}
              </div>
            ) : (
              <div className="history-empty">
                <Target size={34} />
                <h3>{t.run.historyEmptyTitle}</h3>
                <p>{t.run.historyEmptyDesc}</p>
              </div>
            )
          ) : (
            Object.keys(masteryStore).length ? (
              <div className="mastery-tab-content">
                {pack && getWeakSpotsForPack(pack, masteryStore).length > 0 && (
                  <Button
                    size="sm"
                    variant="dark"
                    className="w-full mb-3"
                    onClick={handleLaunchWeakSpotSprint}
                    type="button"
                  >
                    <Zap size={13} fill="currentColor" />
                    {t.run.launchComeback} ({getWeakSpotsForPack(pack, masteryStore).length} {getWeakSpotsForPack(pack, masteryStore).length > 1 ? t.run.weakSpotPlural : t.run.weakSpotSingle})
                  </Button>
                )}
                <div className="mastery-list max-h-[260px] overflow-y-auto pr-1">
                  {Object.values(masteryStore).map((stats) => {
                    const { score, level } = getMasteryLevel(stats);
                    const masteryLabel =
                      level === "untested"
                        ? t.run.masteryUntested
                        : level === "mastered"
                          ? t.run.masteryMastered
                          : level === "weak"
                            ? t.run.masteryNeedsReview
                            : t.run.masteryLearning;
                    return (
                      <div key={stats.topic} className="mastery-row">
                        <div className="flex-1 min-w-0 pr-3">
                          <strong className="block text-xs font-medium text-neutral-800 truncate">
                            {stats.topic}
                          </strong>
                          <small className="text-[10px] text-neutral-500">
                            {stats.correctAttempts}/{stats.totalAttempts} {t.run.correctCountWord} ({score}%) · {stats.consecutiveCorrect} {t.run.inARow}
                          </small>
                        </div>
                        <span className={`mastery-badge badge-${level}`}>
                          {masteryLabel}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="history-empty">
                <Target size={34} />
                <h3>{t.run.masteryEmptyTitle}</h3>
                <p>{t.run.masteryEmptyDesc}</p>
              </div>
            )
          )}
          <Button onClick={() => closePanel(false)}>
            {t.run.backToPractice} <ArrowRight size={16} />
          </Button>
        </Dialog>
        <Dialog
          open={panel === "leave"}
          onOpenChange={closePanel}
          title={t.run.leaveDialogTitle}
          description={t.run.leaveDialogDesc}
        >
          <div className="dialog-actions">
            <Button variant="outline" onClick={() => closePanel(false)}>
              {t.run.keepGoing}
            </Button>
            <Button onClick={reset}>{t.run.leaveRun}</Button>
          </div>
        </Dialog>
        <Dialog
          open={state.phase === "paused" && !panel && !coachDrawerOpen}
          onOpenChange={(open) => {
            if (!open) dispatch({ type: "RESUME", now: Date.now() });
          }}
          title={t.run.pauseDialogTitle}
          description={t.run.pauseDialogDesc}
        >
          <div className="pause-illustration">
            <Pause size={36} />
          </div>
          <Button
            className="resume-button"
            onClick={() => dispatch({ type: "RESUME", now: Date.now() })}
          >
            <Play size={17} fill="currentColor" />
            {t.run.resumeRun}
          </Button>
        </Dialog>

        <LibraryDialog
          open={libraryOpen}
          onOpenChange={(open) => {
            setLibraryOpen(open);
            if (!open && state.phase === "paused" && !panel && !coachDrawerOpen) {
              dispatch({ type: "RESUME", now: Date.now() });
            }
          }}
          onSelectPack={handleSelectPackFromLibrary}
          onHostArena={handleHostArena}
          onOpenUpload={() => {
            setLibraryOpen(false);
            scrollToUpload();
          }}
        />
        {pack && (
          <PackShareDialog
            open={shareOpen}
            onOpenChange={setShareOpen}
            pack={pack}
            missedIds={state.missed}
          />
        )}
        <PricingModal
          open={pricingOpen}
          onClose={() => setPricingOpen(false)}
          initialReason={pricingReason}
        />

        {coachDrawerOpen && (
          <>
            <div
              className="fixed inset-0 z-40 bg-black/40 backdrop-blur-[1px]"
              onClick={closeCoachDrawer}
              aria-hidden="true"
            />
            <aside
              data-testid="inline-coach-drawer"
              role="complementary"
              aria-label={t.nav.coachInlineTitle}
              className="fixed inset-y-0 right-0 z-50 w-full sm:w-[480px] md:w-[540px] max-w-full bg-[#fafbf9] dark:bg-stone-950 border-l border-[#e2e5dc] dark:border-stone-800 shadow-2xl flex flex-col"
            >
              <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-[#e2e5dc] dark:border-stone-800 bg-white dark:bg-stone-900 shrink-0">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-7 h-7 rounded-lg bg-[#fff1eb] text-[#e85d2a] border border-[#f5d2c2] flex items-center justify-center shrink-0">
                    <GraduationCap size={16} />
                  </span>
                  <h2 className="text-sm font-bold text-[#1c211a] dark:text-stone-100 truncate">
                    {t.nav.coachInlineTitle}
                  </h2>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={closeCoachDrawer}
                  aria-label={t.nav.coachDrawerClose}
                  className="h-8 px-2.5 text-xs font-semibold border-[#e2e5dc] hover:bg-stone-100 flex items-center gap-1.5 shrink-0 cursor-pointer"
                >
                  <X size={14} />
                  <span>{t.nav.coachDrawerClose}</span>
                </Button>
              </div>
              <div className="flex-1 overflow-y-auto p-3 sm:p-4">
                <CoachPanel
                  key={coachDebriefRunId || "coach-general"}
                  document={coachDocument}
                  activeFocus={coachFocus}
                  debriefRunId={coachDebriefRunId}
                  onClearFocus={() => setCoachFocus(null)}
                  onSelectCitation={(sourceId) => handleCitationClick(sourceId)}
                  onOpenUpload={() => {
                    closeCoachDrawer();
                    scrollToUpload();
                  }}
                  onOpenPricing={(reason) => {
                    setPricingReason(reason || null);
                    setPricingOpen(true);
                  }}
                  onBackToQuiz={closeCoachDrawer}
                  backToQuizLabel={t.nav.coachDrawerClose}
                />
              </div>
            </aside>
          </>
        )}
      </div>
    </MotionConfig>
  );
}
