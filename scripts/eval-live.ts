import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import {
  GOLDEN_DECKS,
  type GoldenDeckDefinition,
} from "@/lib/notes/eval/golden-decks";
import {
  CI_THRESHOLDS,
  evaluateGoldenDeck,
  type GoldenDeckEvalResult,
  type GoldenSuiteEvalReport,
} from "@/lib/notes/eval/golden-eval";
import {
  QUIZ_CI_THRESHOLDS,
  QUIZ_GOLDEN_DECKS,
  evaluateQuizGoldenDeck,
  evaluateQuizGoldenSuite,
  type QuizGoldenDeckDefinition,
  type QuizGoldenDeckEvalResult,
  type QuizGoldenSuiteEvalReport,
} from "@/lib/ai/eval/quiz-golden-eval";

type EvalSuite = "notes" | "quiz" | "all";

interface CliOptions {
  suite: EvalSuite;
  deckId?: string;
  outPath: string;
  dryRun: boolean;
}

interface NotesDeckTelemetry {
  deckId: string;
  costUsd: number;
  totalTokens: number;
  latencyMs: number;
  servedModel: string | null;
}

interface LiveEvalReport {
  generatedAt: string;
  suite: EvalSuite;
  deckFilter: string | null;
  passed: boolean;
  totalCostUsd: number;
  totalLatencyMs: number;
  thresholds: {
    notes: typeof CI_THRESHOLDS;
    quiz: typeof QUIZ_CI_THRESHOLDS;
  };
  notesReport: GoldenSuiteEvalReport | null;
  notesTelemetry: NotesDeckTelemetry[];
  quizReport: QuizGoldenSuiteEvalReport | null;
}

function parseArgs(argv: string[]): CliOptions {
  let suite: EvalSuite = "all";
  let deckId: string | undefined;
  let outPath = "reports/eval-live-latest.json";
  let dryRun = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--dry-run") {
      dryRun = true;
      continue;
    }

    if (arg === "--suite" || arg.startsWith("--suite=")) {
      const value = arg.includes("=") ? arg.split("=")[1] : argv[++i];
      if (value !== "notes" && value !== "quiz" && value !== "all") {
        throw new Error(
          `Invalid --suite value "${value ?? ""}". Expected one of: notes, quiz, all.`,
        );
      }
      suite = value;
      continue;
    }

    if (arg === "--deck" || arg.startsWith("--deck=")) {
      const value = arg.includes("=") ? arg.split("=")[1] : argv[++i];
      if (!value || !value.trim()) {
        throw new Error("Missing value for --deck <id>.");
      }
      deckId = value.trim();
      continue;
    }

    if (arg === "--out" || arg.startsWith("--out=")) {
      const value = arg.includes("=") ? arg.split("=")[1] : argv[++i];
      if (!value || !value.trim()) {
        throw new Error("Missing value for --out <path>.");
      }
      outPath = value.trim();
      continue;
    }

    throw new Error(`Unknown CLI argument: ${arg}`);
  }

  return { suite, deckId, outPath, dryRun };
}

function selectDecks(options: CliOptions): {
  notesDecks: GoldenDeckDefinition[];
  quizDecks: QuizGoldenDeckDefinition[];
} {
  const includeNotes = options.suite === "notes" || options.suite === "all";
  const includeQuiz = options.suite === "quiz" || options.suite === "all";

  const notesDecks = includeNotes
    ? GOLDEN_DECKS.filter((d) => !options.deckId || d.id === options.deckId)
    : [];
  const quizDecks = includeQuiz
    ? QUIZ_GOLDEN_DECKS.filter(
        (d) => !options.deckId || d.id === options.deckId,
      )
    : [];

  if (options.deckId && notesDecks.length === 0 && quizDecks.length === 0) {
    const availableNotes = includeNotes ? GOLDEN_DECKS.map((d) => d.id) : [];
    const availableQuiz = includeQuiz ? QUIZ_GOLDEN_DECKS.map((d) => d.id) : [];
    throw new Error(
      `No deck matched --deck "${options.deckId}" in suite "${options.suite}". Available decks: ${[...availableNotes, ...availableQuiz].join(", ")}`,
    );
  }

  return { notesDecks, quizDecks };
}

function printDryRunPlan(
  options: CliOptions,
  notesDecks: GoldenDeckDefinition[],
  quizDecks: QuizGoldenDeckDefinition[],
): void {
  console.log("=== Live Eval Harness (DRY RUN) ===");
  console.log(`Suite: ${options.suite}`);
  console.log(`Deck Filter: ${options.deckId ?? "(none)"}`);
  console.log(`Report Output Path: ${resolve(process.cwd(), options.outPath)}`);
  console.log("");

  console.log(`Notes Decks Selected (${notesDecks.length}):`);
  if (notesDecks.length === 0) {
    console.log("  (none)");
  } else {
    for (const deck of notesDecks) {
      console.log(
        `  - ${deck.id} | mode=compiler-v2 | tier=pro | slides=${deck.slideCount} | title="${deck.title}"`,
      );
    }
  }
  console.log(
    `Notes CI Thresholds: MIN_FORMULA_RECALL=${CI_THRESHOLDS.MIN_FORMULA_RECALL}, MIN_PLACED_FORMULA_EQUIVALENCE=${CI_THRESHOLDS.MIN_PLACED_FORMULA_EQUIVALENCE}, MAX_UNSUPPORTED_CLAIMS=${CI_THRESHOLDS.MAX_UNSUPPORTED_CLAIMS}, MAX_INJECTED_CONTENT=${CI_THRESHOLDS.MAX_INJECTED_CONTENT}`,
  );
  console.log("");

  console.log(`Quiz Decks Selected (${quizDecks.length}):`);
  if (quizDecks.length === 0) {
    console.log("  (none)");
  } else {
    for (const deck of quizDecks) {
      console.log(
        `  - ${deck.id} | mode=${deck.mode} | tier=${deck.tier} | lang=${deck.language} | questions=${deck.questionCount} | expectsFinanceSolver=${Boolean(deck.expectsFinanceSolver)}`,
      );
    }
  }
  console.log(
    `Quiz CI Thresholds: MIN_DELIVERY_RATIO=${QUIZ_CI_THRESHOLDS.MIN_DELIVERY_RATIO}, MAX_DROP_RATE=${QUIZ_CI_THRESHOLDS.MAX_DROP_RATE}, MAX_VERIFIER_DISAGREEMENT_RATE=${QUIZ_CI_THRESHOLDS.MAX_VERIFIER_DISAGREEMENT_RATE}, MAX_FINANCE_SOLVER_MISMATCH_RATE=${QUIZ_CI_THRESHOLDS.MAX_FINANCE_SOLVER_MISMATCH_RATE}`,
  );
}

function summarizeNotesReport(
  results: GoldenDeckEvalResult[],
): GoldenSuiteEvalReport {
  const totalDecks = results.length;
  let passedDecks = 0;
  let failedDecks = 0;
  let recallSum = 0;
  let equivSum = 0;
  let totalUnsupportedClaims = 0;
  let totalInjectedContent = 0;
  const violations: string[] = [];

  for (const res of results) {
    recallSum += res.formulaRecall;
    equivSum += res.placedEquivalenceRatio;
    totalUnsupportedClaims += res.unsupportedClaimCount;
    totalInjectedContent += res.injectedContentCount;
    if (res.passed) {
      passedDecks++;
    } else {
      failedDecks++;
      violations.push(`[${res.deckId}] ${res.violations.join(" | ")}`);
    }
  }

  const averageRecall =
    totalDecks === 0 ? 1.0 : Number((recallSum / totalDecks).toFixed(4));
  const averageEquivalence =
    totalDecks === 0 ? 1.0 : Number((equivSum / totalDecks).toFixed(4));

  const passed =
    failedDecks === 0 &&
    averageRecall >= CI_THRESHOLDS.MIN_FORMULA_RECALL &&
    averageEquivalence >= CI_THRESHOLDS.MIN_PLACED_FORMULA_EQUIVALENCE &&
    totalUnsupportedClaims <= CI_THRESHOLDS.MAX_UNSUPPORTED_CLAIMS &&
    totalInjectedContent <= CI_THRESHOLDS.MAX_INJECTED_CONTENT;

  return {
    passed,
    totalDecks,
    passedDecks,
    failedDecks,
    averageRecall,
    averageEquivalence,
    totalUnsupportedClaims,
    totalInjectedContent,
    deckResults: results,
    violations,
  };
}

function extractVerifierFromPipelineVersion(
  pipelineVersion?: string,
): string | null {
  if (!pipelineVersion) return null;
  const parts = pipelineVersion.split("+");
  if (parts.length >= 3) {
    return parts.slice(2).join("+") || null;
  }
  return null;
}

function buildErrorNotesResult(
  deck: GoldenDeckDefinition,
  errorMessage: string,
): GoldenDeckEvalResult {
  return {
    deckId: deck.id,
    deckTitle: deck.title,
    passed: false,
    formulaRecall: 0,
    placedEquivalenceRatio: 0,
    unsupportedClaimCount: 0,
    injectedContentCount: 0,
    placedFormulaIds: [],
    missingFormulaIds: [...deck.expectedPlacedFormulaIds],
    omittedFormulaIds: [],
    unsupportedClaims: [],
    injectedFormulas: [],
    violations: [`Execution error: ${errorMessage}`],
  };
}

async function runLiveEvaluation(
  options: CliOptions,
  notesDecks: GoldenDeckDefinition[],
  quizDecks: QuizGoldenDeckDefinition[],
): Promise<LiveEvalReport> {
  const [{ generateClutchNote }, { generateQuestions }] = await Promise.all([
    import("@/lib/ai/generate-notes"),
    import("@/lib/ai/generate-questions"),
  ]);

  const notesResults: GoldenDeckEvalResult[] = [];
  const notesTelemetry: NotesDeckTelemetry[] = [];

  for (const deck of notesDecks) {
    console.log(`[Notes] Running live eval for "${deck.id}"...`);
    const startedAt = Date.now();
    let totalTokens = 0;
    let costUsd = 0;
    let servedModel: string | null = null;

    try {
      const note = await generateClutchNote({
        fileName: `${deck.id}.pptx`,
        slideCount: deck.slideCount,
        sources: deck.sources,
        tier: "pro",
        useCompilerV2: true,
        onTelemetry: (telemetry) => {
          totalTokens += telemetry.totalTokens || 0;
          costUsd += telemetry.costUsd || 0;
          if (telemetry.servedModel) {
            servedModel = telemetry.servedModel;
          }
        },
      });
      const evalResult = evaluateGoldenDeck(deck, note);
      notesResults.push(evalResult);
      notesTelemetry.push({
        deckId: deck.id,
        costUsd: Number(costUsd.toFixed(6)),
        totalTokens,
        latencyMs: Date.now() - startedAt,
        servedModel,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      notesResults.push(buildErrorNotesResult(deck, message));
      notesTelemetry.push({
        deckId: deck.id,
        costUsd: Number(costUsd.toFixed(6)),
        totalTokens,
        latencyMs: Date.now() - startedAt,
        servedModel,
      });
    }
  }

  const quizResults: QuizGoldenDeckEvalResult[] = [];

  for (const deck of quizDecks) {
    console.log(`[Quiz] Running live eval for "${deck.id}"...`);
    const startedAt = Date.now();
    const controller = new AbortController();

    try {
      const result = await generateQuestions(
        deck.document,
        {
          operation: "generate",
          mode: deck.mode,
          questionCount: deck.questionCount,
          language: deck.language,
          focus: "",
          tier: deck.tier,
        },
        controller.signal,
      );

      const latencyMs = Date.now() - startedAt;
      const evalResult = evaluateQuizGoldenDeck(deck, {
        deliveredCount: result.pack.questions.length,
        requestedCount: deck.questionCount,
        generatedCount: result.evalMetrics?.generatedCount,
        droppedCount: result.evalMetrics?.droppedCount,
        verifierEvaluatedCount: result.evalMetrics?.verifierEvaluatedCount,
        verifierDisagreementCount: result.evalMetrics?.verifierDisagreementCount,
        financeSolverEvaluatedCount: result.evalMetrics?.financeSolverEvaluatedCount,
        financeSolverMismatchCount: result.evalMetrics?.financeSolverMismatchCount,
        costUsd: result.costUsd ?? 0,
        latencyMs,
        servedGeneratorModel: result.servedModel ?? null,
        servedVerifierModel: extractVerifierFromPipelineVersion(
          result.pipelineVersion,
        ),
      });
      quizResults.push(evalResult);
    } catch (err) {
      const latencyMs = Date.now() - startedAt;
      const message = err instanceof Error ? err.message : String(err);
      const evalResult = evaluateQuizGoldenDeck(deck, {
        deliveredCount: 0,
        requestedCount: deck.questionCount,
        costUsd: 0,
        latencyMs,
      });
      evalResult.passed = false;
      evalResult.violations.push(`Execution error: ${message}`);
      quizResults.push(evalResult);
    }
  }

  const notesReport =
    notesDecks.length > 0 ? summarizeNotesReport(notesResults) : null;
  const quizReport =
    quizDecks.length > 0 ? evaluateQuizGoldenSuite(quizResults) : null;

  const totalCostUsd = Number(
    (
      notesTelemetry.reduce((sum, item) => sum + item.costUsd, 0) +
      (quizReport?.totalCostUsd ?? 0)
    ).toFixed(6),
  );
  const totalLatencyMs =
    notesTelemetry.reduce((sum, item) => sum + item.latencyMs, 0) +
    (quizReport?.totalLatencyMs ?? 0);

  const passed =
    (notesReport ? notesReport.passed : true) &&
    (quizReport ? quizReport.passed : true);

  return {
    generatedAt: new Date().toISOString(),
    suite: options.suite,
    deckFilter: options.deckId ?? null,
    passed,
    totalCostUsd,
    totalLatencyMs,
    thresholds: {
      notes: CI_THRESHOLDS,
      quiz: QUIZ_CI_THRESHOLDS,
    },
    notesReport,
    notesTelemetry,
    quizReport,
  };
}

function printSummary(report: LiveEvalReport, resolvedOutPath: string): void {
  console.log("");
  console.log("=== Live Eval Summary ===");
  console.log(`Status: ${report.passed ? "PASS" : "FAIL"}`);
  console.log(`Total Cost: $${report.totalCostUsd.toFixed(6)}`);
  console.log(`Total Latency: ${report.totalLatencyMs}ms`);
  console.log(`Report Written: ${resolvedOutPath}`);

  if (report.notesReport) {
    console.log("");
    console.log(
      `Notes Suite (${report.notesReport.passedDecks}/${report.notesReport.totalDecks} passed):`,
    );
    console.table(
      report.notesReport.deckResults.map((r) => {
        const t = report.notesTelemetry.find((item) => item.deckId === r.deckId);
        return {
          deckId: r.deckId,
          passed: r.passed,
          recall: r.formulaRecall,
          equiv: r.placedEquivalenceRatio,
          unsupported: r.unsupportedClaimCount,
          injected: r.injectedContentCount,
          costUsd: t?.costUsd ?? 0,
          latencyMs: t?.latencyMs ?? 0,
        };
      }),
    );
  }

  if (report.quizReport) {
    console.log("");
    console.log(
      `Quiz Suite (${report.quizReport.passedDecks}/${report.quizReport.totalDecks} passed):`,
    );
    console.table(
      report.quizReport.deckResults.map((r) => ({
        deckId: r.deckId,
        passed: r.passed,
        delivery: r.deliveryRatio,
        dropRate: r.dropRate,
        verifierDisagree: r.verifierDisagreementRate,
        solverMismatch: r.financeSolverMismatchRate,
        costUsd: r.costUsd,
        latencyMs: r.latencyMs,
      })),
    );
  }
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  const { notesDecks, quizDecks } = selectDecks(options);

  if (options.dryRun) {
    printDryRunPlan(options, notesDecks, quizDecks);
    process.exit(0);
  }

  if (!process.env.OPENROUTER_API_KEY?.trim()) {
    console.error(
      "Error: OPENROUTER_API_KEY is required for live evaluation runs. Pass --dry-run to validate the execution plan without calling OpenRouter.",
    );
    process.exit(1);
  }

  const report = await runLiveEvaluation(options, notesDecks, quizDecks);
  const resolvedOutPath = resolve(process.cwd(), options.outPath);
  await mkdir(dirname(resolvedOutPath), { recursive: true });
  await writeFile(resolvedOutPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");

  printSummary(report, resolvedOutPath);
  process.exit(report.passed ? 0 : 1);
}

main().catch((err) => {
  console.error(
    `[eval-live] Fatal error: ${err instanceof Error ? err.message : String(err)}`,
  );
  process.exit(1);
});
