import type { ParsedDocument, SourceBlock } from "@/lib/schemas/ingestion";

export const QUIZ_CI_THRESHOLDS = {
  MIN_DELIVERY_RATIO: 0.8,
  MAX_DROP_RATE: 0.35,
  MAX_VERIFIER_DISAGREEMENT_RATE: 0.25,
  MAX_FINANCE_SOLVER_MISMATCH_RATE: 0.0,
} as const;

export interface QuizGoldenDeckDefinition {
  id: string;
  title: string;
  language: "en" | "vi";
  tier: "contender" | "pro";
  questionCount: number;
  mode: "variants" | "exact";
  document: ParsedDocument;
  expectsFinanceSolver?: boolean;
}

export interface QuizGoldenDeckRunMetrics {
  deliveredCount: number;
  requestedCount: number;
  verifierDisagreementCount?: number;
  verifierEvaluatedCount?: number;
  financeSolverMismatchCount?: number;
  financeSolverEvaluatedCount?: number;
  droppedCount?: number;
  generatedCount?: number;
  costUsd: number;
  latencyMs: number;
  servedGeneratorModel?: string | null;
  servedVerifierModel?: string | null;
}

export interface QuizGoldenDeckEvalResult {
  deckId: string;
  deckTitle: string;
  passed: boolean;
  deliveryRatio: number;
  dropRate: number;
  verifierDisagreementRate: number;
  financeSolverMismatchRate: number;
  costUsd: number;
  latencyMs: number;
  servedGeneratorModel: string | null;
  servedVerifierModel: string | null;
  violations: string[];
}

export interface QuizGoldenSuiteEvalReport {
  passed: boolean;
  totalDecks: number;
  passedDecks: number;
  failedDecks: number;
  averageDeliveryRatio: number;
  averageDropRate: number;
  averageVerifierDisagreementRate: number;
  totalCostUsd: number;
  totalLatencyMs: number;
  deckResults: QuizGoldenDeckEvalResult[];
  violations: string[];
}

function buildParsedDocument(
  fileName: string,
  format: ParsedDocument["format"],
  sources: SourceBlock[],
): ParsedDocument {
  const characterCount = sources.reduce((sum, block) => sum + block.text.length, 0);
  return {
    fileName,
    format,
    sources,
    characterCount,
    pageCount: sources.length,
    warnings: [],
  };
}

const CORP_FIN_CONCEPTUAL_SOURCES: SourceBlock[] = [
  {
    id: "slide-1",
    label: "Slide 1",
    text: "Agency Theory and Corporate Governance. In publicly traded corporations, separation of ownership (shareholders as principals) and control (managers as agents) creates agency problems. Managers may pursue empire-building, excessive perquisites, or risk aversion at the expense of shareholder wealth maximization. Agency costs include monitoring expenditures (audits, independent boards), bonding costs, and residual loss.",
  },
  {
    id: "slide-2",
    label: "Slide 2",
    text: "Mechanisms to Mitigate Agency Conflicts. Boards of directors align managerial incentives through performance-based compensation such as stock options and restricted equity grants, threat of hostile takeovers in the market for corporate control, institutional investor activism, and debt financing that restricts free cash flow waste (Jensen's free cash flow hypothesis).",
  },
  {
    id: "slide-3",
    label: "Slide 3",
    text: "Efficient Market Hypothesis (EMH). Fama (1970) defines three forms of market efficiency based on information sets: (1) Weak-form efficiency states that asset prices fully reflect all historical price and volume data, rendering technical analysis ineffective; (2) Semi-strong efficiency holds that prices instantaneously reflect all publicly available information such as earnings announcements; (3) Strong-form efficiency asserts that prices reflect all public and private (insider) information.",
  },
  {
    id: "slide-4",
    label: "Slide 4",
    text: "Modigliani-Miller (MM) Capital Structure Propositions without Taxes. Under perfect capital markets (no taxes, no bankruptcy costs, symmetric information, frictionless borrowing), MM Proposition I states that firm value is independent of capital structure: V_L = V_U. MM Proposition II shows that the cost of levered equity rises linearly with the debt-to-equity ratio to offset the cheaper cost of debt, leaving WACC unchanged.",
  },
  {
    id: "slide-5",
    label: "Slide 5",
    text: "Trade-Off Theory and Pecking Order Theory. Introducing corporate taxes creates an interest tax shield (PV = T_c * D), raising levered firm value, while financial distress and bankruptcy costs limit optimal leverage in Static Trade-Off Theory. By contrast, Myers and Majluf's Pecking Order Theory argues that asymmetric information causes firms to prefer internal retained earnings first, followed by debt, and issue external equity only as a last resort.",
  },
];

const QUANT_NPV_CAPM_SOURCES: SourceBlock[] = [
  {
    id: "slide-1",
    label: "Slide 1",
    text: "Net Present Value (NPV) Capital Budgeting. A project requires an initial capital outlay of $120,000 at t = 0 and generates expected after-tax cash flows of $45,000 in Year 1, $55,000 in Year 2, and $60,000 in Year 3. With a project discount rate (cost of capital) of 10% per annum, NPV = -120,000 + 45,000 / 1.10 + 55,000 / 1.10^2 + 60,000 / 1.10^3 = $11,442.52. Accept any independent project with NPV > 0.",
  },
  {
    id: "slide-2",
    label: "Slide 2",
    text: "Capital Asset Pricing Model (CAPM). The Security Market Line relates expected asset return to systematic risk: E(R_i) = R_f + beta_i * (E(R_m) - R_f). For an equity security with beta = 1.25, when the risk-free Treasury yield R_f is 4.0% and the expected market return E(R_m) is 11.2% (market risk premium = 7.2%), the required return on equity is E(R_i) = 4.0% + 1.25 * 7.2% = 13.0%.",
  },
  {
    id: "slide-3",
    label: "Slide 3",
    text: "Weighted Average Cost of Capital (WACC). A firm is financed with 60% common equity (market value $600 million) and 40% corporate debt (market value $400 million). Its cost of equity is 12.5%, pre-tax cost of debt is 6.0%, and marginal corporate tax rate T_c is 25%. WACC = (E/V) * R_e + (D/V) * R_d * (1 - T_c) = 0.60 * 12.5% + 0.40 * 6.0% * (1 - 0.25) = 7.5% + 1.8% = 9.3%.",
  },
  {
    id: "slide-4",
    label: "Slide 4",
    text: "Constant Growth Dividend Discount Model & Annuity Valuation. Consider a mature firm that just paid an annual dividend D_0 = $3.00 per share, expects constant dividend growth g = 4% per year, and has a required equity return R = 10%. Next year's dividend is D_1 = 3.00 * 1.04 = $3.12, giving intrinsic price P_0 = 3.12 / (0.10 - 0.04) = $52.00. Separately, a 5-year ordinary annuity paying $10,000 annually at 8% interest has present value PV = 10,000 * [1 - (1.08)^-5] / 0.08 = $39,927.10.",
  },
  {
    id: "slide-5",
    label: "Slide 5",
    text: "Corporate Bond Pricing and Yield. A 4-year corporate bond has a face value of $1,000, pays an annual coupon rate of 7% ($70 per year), and trades at a yield to maturity (YTM) of 5%. Discounting the four $70 coupons and the $1,000 principal at 5% produces a bond price of $1,070.92 (trading at a premium because coupon rate > YTM).",
  },
];

const VN_ECONOMICS_SOURCES: SourceBlock[] = [
  {
    id: "slide-1",
    label: "Slide 1",
    text: "Quy luật Cung - Cầu và Cân bằng Thị trường. Trong kinh tế học vi mô, đường cầu dốc xuống phản ánh mối quan hệ nghịch biến giữa giá hàng hóa và lượng cầu (giả định các yếu tố khác không đổi - ceteris paribus). Điểm cân bằng thị trường xảy ra tại mức giá mà lượng cung bằng lượng cầu (Q_s = Q_d), không tồn tại tình trạng dư cung hay thiếu hụt.",
  },
  {
    id: "slide-2",
    label: "Slide 2",
    text: "Độ co giãn của Cầu theo Giá (PED). Độ co giãn của cầu theo giá đo lường phần trăm thay đổi của lượng cầu khi giá thay đổi 1%: E_d = (%ΔQ_d) / (%ΔP). Khi |E_d| > 1 (cầu co giãn nhiều), việc giảm giá sẽ làm tăng tổng doanh thu (TR = P × Q). Ngược lại, khi |E_d| < 1 (cầu ít co giãn), tăng giá giúp tăng tổng doanh thu.",
  },
  {
    id: "slide-3",
    label: "Slide 3",
    text: "Chi phí Biên và Nguyên tắc Tối đa hóa Lợi nhuận. Chi phí biên (MC) là phần chi phí tăng thêm khi doanh nghiệp sản xuất thêm một đơn vị sản phẩm. Trong thị trường cạnh tranh hoàn hảo, doanh nghiệp tối đa hóa lợi nhuận tại mức sản lượng có doanh thu biên bằng chi phí biên (MR = MC = P), với điều kiện đường MC đang dốc lên và giá lớn hơn chi phí biến đổi trung bình tối thiểu (P >= AVC_min).",
  },
  {
    id: "slide-4",
    label: "Slide 4",
    text: "Giá trị Thời gian của Tiền và Tiêu chuẩn NPV. Một đồng nhận được hôm nay có giá trị cao hơn một đồng nhận được trong tương lai do chi phí cơ hội của vốn và lạm phát. Giá trị hiện tại ròng (NPV) bằng tổng giá trị hiện tại của các dòng tiền ròng trong tương lai trừ đi vốn đầu tư ban đầu. Doanh nghiệp nên chấp nhận dự án đầu tư độc lập khi NPV > 0 vì dự án tạo ra giá trị gia tăng cho cổ đông.",
  },
  {
    id: "slide-5",
    label: "Slide 5",
    text: "Đa dạng hóa Danh mục và Rủi ro Hệ thống. Rủi ro tổng thể của một cổ phiếu gồm rủi ro phi hệ thống (riêng biệt của doanh nghiệp, có thể loại bỏ bằng cách đa dạng hóa danh mục) và rủi ro hệ thống (rủi ro thị trường, đo lường bằng hệ số Beta, không thể đa dạng hóa). Thị trường chỉ đền bù phần bù rủi ro cho rủi ro hệ thống mà nhà đầu tư phải gánh chịu.",
  },
];

export const QUIZ_GOLDEN_DECKS: QuizGoldenDeckDefinition[] = [
  {
    id: "quiz-corp-fin-conceptual",
    title: "Corporate Finance: Agency Theory, EMH & Capital Structure",
    language: "en",
    tier: "contender",
    questionCount: 5,
    mode: "variants",
    document: buildParsedDocument(
      "corp-fin-conceptual.pptx",
      "pptx",
      CORP_FIN_CONCEPTUAL_SOURCES,
    ),
    expectsFinanceSolver: false,
  },
  {
    id: "quiz-quant-npv-capm",
    title: "Quantitative Corporate Finance: NPV, CAPM, WACC & Valuation",
    language: "en",
    tier: "pro",
    questionCount: 5,
    mode: "variants",
    document: buildParsedDocument(
      "quant-npv-capm-wacc.pptx",
      "pptx",
      QUANT_NPV_CAPM_SOURCES,
    ),
    expectsFinanceSolver: true,
  },
  {
    id: "quiz-vn-economics",
    title: "Kinh tế Vi mô & Tài chính Doanh nghiệp (Tiếng Việt)",
    language: "vi",
    tier: "pro",
    questionCount: 5,
    mode: "variants",
    document: buildParsedDocument(
      "kinh-te-vi-mo-tai-chinh.pptx",
      "pptx",
      VN_ECONOMICS_SOURCES,
    ),
    expectsFinanceSolver: false,
  },
];

function roundRate(value: number): number {
  return Number(value.toFixed(4));
}

export function evaluateQuizGoldenDeck(
  deck: QuizGoldenDeckDefinition,
  metrics: QuizGoldenDeckRunMetrics,
): QuizGoldenDeckEvalResult {
  const violations: string[] = [];

  const deliveredCount = Math.max(0, metrics.deliveredCount);
  const requestedCount = Math.max(
    0,
    metrics.requestedCount > 0 ? metrics.requestedCount : deck.questionCount,
  );

  const deliveryRatio =
    requestedCount === 0 ? 1.0 : roundRate(deliveredCount / requestedCount);

  if (deliveryRatio < QUIZ_CI_THRESHOLDS.MIN_DELIVERY_RATIO) {
    violations.push(
      `Delivery ratio ${(deliveryRatio * 100).toFixed(1)}% (${deliveredCount}/${requestedCount}) is below threshold ${(QUIZ_CI_THRESHOLDS.MIN_DELIVERY_RATIO * 100).toFixed(1)}%.`,
    );
  }

  let dropRate = 0;
  if (metrics.generatedCount !== undefined && metrics.generatedCount > 0) {
    const dropped =
      metrics.droppedCount !== undefined
        ? Math.max(0, metrics.droppedCount)
        : Math.max(0, metrics.generatedCount - deliveredCount);
    dropRate = roundRate(dropped / metrics.generatedCount);
  } else if (metrics.droppedCount !== undefined && metrics.droppedCount > 0) {
    const denominator = Math.max(
      metrics.droppedCount,
      deliveredCount + metrics.droppedCount,
    );
    dropRate = roundRate(metrics.droppedCount / denominator);
  }

  if (dropRate > QUIZ_CI_THRESHOLDS.MAX_DROP_RATE) {
    violations.push(
      `Drop rate ${(dropRate * 100).toFixed(1)}% exceeds threshold ${(QUIZ_CI_THRESHOLDS.MAX_DROP_RATE * 100).toFixed(1)}%.`,
    );
  }

  let verifierDisagreementRate = 0;
  if (
    metrics.verifierEvaluatedCount !== undefined &&
    metrics.verifierEvaluatedCount > 0
  ) {
    const disagreements = Math.max(0, metrics.verifierDisagreementCount ?? 0);
    verifierDisagreementRate = roundRate(
      disagreements / metrics.verifierEvaluatedCount,
    );
  } else if (
    metrics.verifierDisagreementCount !== undefined &&
    metrics.verifierDisagreementCount > 0
  ) {
    const denominator = Math.max(
      metrics.verifierDisagreementCount,
      deliveredCount + metrics.verifierDisagreementCount,
    );
    verifierDisagreementRate = roundRate(
      metrics.verifierDisagreementCount / denominator,
    );
  }

  if (
    verifierDisagreementRate > QUIZ_CI_THRESHOLDS.MAX_VERIFIER_DISAGREEMENT_RATE
  ) {
    violations.push(
      `Verifier disagreement rate ${(verifierDisagreementRate * 100).toFixed(1)}% exceeds threshold ${(QUIZ_CI_THRESHOLDS.MAX_VERIFIER_DISAGREEMENT_RATE * 100).toFixed(1)}%.`,
    );
  }

  let financeSolverMismatchRate = 0;
  if (
    metrics.financeSolverEvaluatedCount !== undefined &&
    metrics.financeSolverEvaluatedCount > 0
  ) {
    const mismatches = Math.max(0, metrics.financeSolverMismatchCount ?? 0);
    financeSolverMismatchRate = roundRate(
      mismatches / metrics.financeSolverEvaluatedCount,
    );
  } else if (
    metrics.financeSolverMismatchCount !== undefined &&
    metrics.financeSolverMismatchCount > 0
  ) {
    financeSolverMismatchRate = 1.0;
  }

  if (
    financeSolverMismatchRate >
    QUIZ_CI_THRESHOLDS.MAX_FINANCE_SOLVER_MISMATCH_RATE
  ) {
    violations.push(
      `Finance solver mismatch rate ${(financeSolverMismatchRate * 100).toFixed(1)}% exceeds threshold ${(QUIZ_CI_THRESHOLDS.MAX_FINANCE_SOLVER_MISMATCH_RATE * 100).toFixed(1)}%.`,
    );
  }

  if (
    deck.expectsFinanceSolver === true &&
    (metrics.financeSolverEvaluatedCount ?? 0) === 0
  ) {
    violations.push(
      "Deck expects deterministic finance solver usage, but financeSolverEvaluatedCount was 0.",
    );
  }

  const passed = violations.length === 0;

  return {
    deckId: deck.id,
    deckTitle: deck.title,
    passed,
    deliveryRatio,
    dropRate,
    verifierDisagreementRate,
    financeSolverMismatchRate,
    costUsd: Number(Math.max(0, metrics.costUsd).toFixed(6)),
    latencyMs: Math.max(0, Math.round(metrics.latencyMs)),
    servedGeneratorModel: metrics.servedGeneratorModel ?? null,
    servedVerifierModel: metrics.servedVerifierModel ?? null,
    violations,
  };
}

export function evaluateQuizGoldenSuite(
  results: QuizGoldenDeckEvalResult[],
): QuizGoldenSuiteEvalReport {
  const totalDecks = results.length;
  let passedDecks = 0;
  let failedDecks = 0;
  let deliverySum = 0;
  let dropSum = 0;
  let verifierSum = 0;
  let totalCostUsd = 0;
  let totalLatencyMs = 0;
  const aggregatedViolations: string[] = [];

  for (const result of results) {
    deliverySum += result.deliveryRatio;
    dropSum += result.dropRate;
    verifierSum += result.verifierDisagreementRate;
    totalCostUsd += result.costUsd;
    totalLatencyMs += result.latencyMs;

    if (result.passed) {
      passedDecks++;
    } else {
      failedDecks++;
      aggregatedViolations.push(
        `[${result.deckId}] ${result.violations.join(" | ")}`,
      );
    }
  }

  const averageDeliveryRatio =
    totalDecks === 0 ? 1.0 : roundRate(deliverySum / totalDecks);
  const averageDropRate =
    totalDecks === 0 ? 0 : roundRate(dropSum / totalDecks);
  const averageVerifierDisagreementRate =
    totalDecks === 0 ? 0 : roundRate(verifierSum / totalDecks);

  const passed =
    failedDecks === 0 &&
    averageDeliveryRatio >= QUIZ_CI_THRESHOLDS.MIN_DELIVERY_RATIO &&
    averageDropRate <= QUIZ_CI_THRESHOLDS.MAX_DROP_RATE &&
    averageVerifierDisagreementRate <=
      QUIZ_CI_THRESHOLDS.MAX_VERIFIER_DISAGREEMENT_RATE &&
    results.every(
      (r) =>
        r.financeSolverMismatchRate <=
        QUIZ_CI_THRESHOLDS.MAX_FINANCE_SOLVER_MISMATCH_RATE,
    );

  return {
    passed,
    totalDecks,
    passedDecks,
    failedDecks,
    averageDeliveryRatio,
    averageDropRate,
    averageVerifierDisagreementRate,
    totalCostUsd: Number(totalCostUsd.toFixed(6)),
    totalLatencyMs: Math.round(totalLatencyMs),
    deckResults: results,
    violations: aggregatedViolations,
  };
}
