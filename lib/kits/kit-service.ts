import { createHash, randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import { toPublishedHandout } from "@/lib/notes/export-pdf";
import { examStylePresetSchema, type ExamStylePreset } from "@/lib/schemas/ingestion";
import {
  noteSectionSchema,
  publishedHandoutSchema,
  type ClutchNote,
  type NoteFormula,
  type NoteSection,
  type PublishedHandout,
} from "@/lib/schemas/notes";
import {
  isPrototypePollutionKey,
  studyPackSchema,
  type QuestionItem,
  type QuestionMetadata,
  type StudyPack,
} from "@/lib/schemas/question";
import {
  getSupabaseAdminClient,
  getSupabaseServerClient,
  isSupabaseServerConfigured,
} from "@/lib/supabase/server";
import { invalidateUserQuotaLedgerCache } from "@/lib/rate-limit";
import {
  MAX_VAULT_REWARDS_PER_30_DAYS,
  claimVaultPublishReward,
  evaluateVaultModerationGate,
  type VaultPublishRewardResult,
} from "@/lib/vault/moderation-gate";

export const MAX_KIT_PAYLOAD_BYTES = 512 * 1024;
export const KIT_REFERRAL_TARGET = 2;
export const KIT_SLUG_REGEX = /^[a-z0-9][a-z0-9-]{2,120}$/;
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const RAW_FILE_FIELDS = [
  "rawPdf",
  "fileBuffer",
  "sourceBlob",
  "base64File",
  "rawFile",
  "pdfBase64",
  "fileBytes",
] as const;

export type KitVisibility = "unlisted" | "vault_pending" | "vault_public";

export class KitServiceError extends Error {
  public readonly code: string;
  public readonly status: number;
  public readonly reasons?: string[];

  constructor(
    code: string,
    status: number,
    message?: string,
    reasons?: string[],
  ) {
    super(message ?? code);
    this.name = "KitServiceError";
    this.code = code;
    this.status = status;
    if (reasons && reasons.length > 0) {
      this.reasons = reasons;
    }
  }
}

const handoutNightInputSchema = z
  .object({
    id: z
      .string()
      .trim()
      .min(1)
      .max(120)
      .refine((v) => !isPrototypePollutionKey(v), "Invalid handout ID."),
    title: z.string().trim().min(1).max(200),
    subject: z.string().trim().min(1).max(200),
    createdAt: z.string().optional(),
    originalFileName: z.string().trim().min(1).max(300),
    originalSlideCount: z.number().int().positive().max(500),
    estimatedDistilledPages: z.number().int().positive().max(30).optional(),
    noiseReductionRate: z.number().min(0).max(100).optional(),
    executiveSummary: z.string().max(1000).optional(),
    sections: z.array(noteSectionSchema).min(1).max(30),
    rawMarkdown: z.string().max(100_000).optional(),
  })
  .passthrough();

export const createKitRequestSchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    schoolSlug: z
      .string()
      .trim()
      .min(2)
      .max(80)
      .regex(/^[a-z0-9][a-z0-9-]*[a-z0-9]$/i, "Invalid school slug format")
      .nullable()
      .optional(),
    courseCode: z
      .string()
      .trim()
      .min(2)
      .max(40)
      .regex(/^[a-z0-9][a-z0-9\s_-]*$/i, "Invalid course code format")
      .nullable()
      .optional(),
    language: z.enum(["en", "vi"]).default("en"),
    examStylePreset: examStylePresetSchema.nullable().optional(),
    handoutNights: z.array(handoutNightInputSchema).max(12).default([]),
    studyPack: studyPackSchema,
    hasPastExamCalibration: z.boolean().default(false),
  })
  .strict();

export const recordAttemptRequestSchema = z
  .object({
    scorePct: z.number().int().min(0).max(100),
    ref: z.string().trim().min(1).max(128).optional(),
    visitorId: z.string().trim().min(1).max(128).optional(),
  })
  .strict();

export const publishVaultRequestSchema = z
  .object({
    schoolSlug: z
      .string()
      .trim()
      .min(2)
      .max(80)
      .regex(/^[a-z0-9][a-z0-9-]*[a-z0-9]$/i, "Invalid school slug format"),
    courseCode: z
      .string()
      .trim()
      .min(2)
      .max(40)
      .regex(/^[a-z0-9][a-z0-9\s_-]*$/i, "Invalid course code format"),
  })
  .strict();

export const courseKitRecordSchema = z
  .object({
    id: z.string().min(1),
    slug: z.string().regex(KIT_SLUG_REGEX),
    ownerUserId: z.string().nullable(),
    title: z.string().trim().min(1).max(200),
    schoolSlug: z.string().nullable(),
    courseCode: z.string().nullable(),
    language: z.enum(["en", "vi"]),
    examStylePreset: examStylePresetSchema.nullable(),
    visibility: z.enum(["unlisted", "vault_pending", "vault_public"]),
    handoutNights: z.array(publishedHandoutSchema),
    studyPack: studyPackSchema,
    hasPastExamCalibration: z.boolean(),
    verifiedFormulaCount: z.number().int().min(0),
    attemptCount: z.number().int().min(0),
    scoreHistogram: z.array(z.number().int().min(0)).length(10),
    isFeaturedSample: z.boolean(),
    createdAt: z.string(),
    updatedAt: z.string(),
  })
  .strict();

export type CreateKitRequest = z.infer<typeof createKitRequestSchema>;
export type RecordAttemptRequest = z.infer<typeof recordAttemptRequestSchema>;
export type PublishVaultRequest = z.infer<typeof publishVaultRequestSchema>;
export type CourseKitRecord = z.infer<typeof courseKitRecordSchema>;

export interface ReferralProgress {
  uniqueReferrals: number;
  target: number;
  unlocked: boolean;
}

export interface PublicCourseKit {
  id: string;
  slug: string;
  title: string;
  schoolSlug: string | null;
  courseCode: string | null;
  language: "en" | "vi";
  examStylePreset: ExamStylePreset | null;
  visibility: KitVisibility;
  handoutNights: PublishedHandout[];
  studyPack: StudyPack;
  hasPastExamCalibration: boolean;
  verifiedFormulaCount: number;
  attemptCount: number;
  scoreHistogram: number[];
  isFeaturedSample: boolean;
  createdAt: string;
  updatedAt: string;
  referralProgress?: ReferralProgress;
}

export interface FeaturedKitSummary {
  slug: string;
  title: string;
  subtitle: string;
  courseCode: string;
  schoolSlug: string;
  language: "en" | "vi";
  verifiedFormulaCount: number;
  questionCount: number;
  nightCount: number;
  attemptCount: number;
  hasPastExamCalibration: boolean;
  isFeaturedSample: true;
}

export interface PercentileResult {
  attemptCount: number;
  percentileRank: number;
  topPercent: number;
}

export interface AttemptResult extends PercentileResult {
  referralProgress: ReferralProgress | null;
}

export function computePercentileFromHistogram(
  histogram: readonly number[],
  scorePct: number,
): PercentileResult {
  const counts = new Array<number>(10).fill(0);
  let attemptCount = 0;

  for (let i = 0; i < 10; i++) {
    const raw = histogram[i];
    const normalized =
      typeof raw === "number" && Number.isFinite(raw) && raw > 0
        ? Math.floor(raw)
        : 0;
    counts[i] = normalized;
    attemptCount += normalized;
  }

  if (attemptCount === 0) {
    return {
      attemptCount: 0,
      percentileRank: 50,
      topPercent: 50,
    };
  }

  const clampedScore = Math.max(
    0,
    Math.min(100, Number.isFinite(scorePct) ? scorePct : 0),
  );
  const bucket = Math.min(9, Math.max(0, Math.floor(clampedScore / 10)));

  let strictlyBelow = 0;
  for (let i = 0; i < bucket; i++) {
    strictlyBelow += counts[i];
  }
  const atBucket = counts[bucket];

  const rawPercentile = ((strictlyBelow + 0.5 * atBucket) / attemptCount) * 100;
  const percentileRank = Math.max(0, Math.min(100, Math.round(rawPercentile)));
  const topPercent = Math.max(1, Math.min(100, 100 - percentileRank));

  return {
    attemptCount,
    percentileRank,
    topPercent,
  };
}

export function generateKitSlug(title: string): string {
  const normalized = title
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-{2,}/g, "-")
    .slice(0, 60)
    .replace(/-+$/g, "");

  const base = normalized.length >= 2 ? normalized : "course-kit";
  const suffix = randomBytes(3).toString("hex");
  return `${base}-${suffix}`;
}

export function hashVisitorIdentity(raw: string): string {
  const salt =
    process.env.KIT_REFERRAL_SALT ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    "clutch-arena-kit-ref-salt-v1";
  return createHash("sha256")
    .update(`${salt}:${raw.trim()}`)
    .digest("hex");
}

function isCountableFormula(formula: NoteFormula): boolean {
  return (
    formula.status !== "contradicted" &&
    typeof formula.latex === "string" &&
    formula.latex.trim().length > 0
  );
}

export function countVerifiedFormulas(nights: PublishedHandout[]): number {
  let count = 0;
  for (const night of nights) {
    for (const section of night.sections) {
      for (const formula of section.formulas ?? []) {
        if (isCountableFormula(formula)) {
          count += 1;
        }
      }
      for (const sub of section.subSections ?? []) {
        for (const formula of sub.formulas ?? []) {
          if (isCountableFormula(formula)) {
            count += 1;
          }
        }
      }
    }
  }
  return count;
}

function stripRawUploadedFileFields(value: unknown): unknown {
  if (!value || typeof value !== "object") {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map(stripRawUploadedFileFields);
  }
  const source = value as Record<string, unknown>;
  const cleaned: Record<string, unknown> = {};
  for (const key of Object.keys(source)) {
    if (isPrototypePollutionKey(key)) {
      continue;
    }
    if ((RAW_FILE_FIELDS as readonly string[]).includes(key)) {
      continue;
    }
    cleaned[key] = stripRawUploadedFileFields(source[key]);
  }
  return cleaned;
}

export function sanitizeHandoutNights(
  nights: ReadonlyArray<Record<string, unknown> | ClutchNote | PublishedHandout>,
): PublishedHandout[] {
  return nights.map((rawNight) => {
    const stripped = stripRawUploadedFileFields(rawNight) as
      | ClutchNote
      | PublishedHandout;
    const published = toPublishedHandout(stripped);
    return publishedHandoutSchema.parse(published);
  });
}

function buildQuestion(
  id: string,
  question: string,
  options: [string, string, string, string],
  correctIndex: 0 | 1 | 2 | 3,
  explanation: string,
  conceptVariant: {
    question: string;
    options: [string, string, string, string];
    correctIndex: 0 | 1 | 2 | 3;
    explanation: string;
  },
): QuestionItem {
  return {
    id,
    question,
    options,
    correctIndex,
    explanation,
    conceptVariant,
  };
}

function buildSection(
  id: string,
  letter: string,
  titleVi: string,
  titleEn: string,
  coreStatement: string,
  bulletPoints: string[],
  formulas: NoteFormula[],
  sourceSlides: number[],
): NoteSection {
  return {
    id,
    letter,
    titleVi,
    titleEn,
    coreStatement,
    overview: "",
    bulletPoints,
    formulas,
    subSections: [],
    keyTakeaways: null,
    sourceSlides,
  };
}

const SAMPLE_CREATED_AT = "2027-01-01T00:00:00.000Z";

function createSampleCorporateFinanceKit(): CourseKitRecord {
  const nights: PublishedHandout[] = [
    toPublishedHandout({
      id: "cf-night-1",
      title: "NIGHT 1: COST OF CAPITAL (WACC & CAPM)",
      subject: "Corporate Finance",
      createdAt: SAMPLE_CREATED_AT,
      originalFileName: "Corporate_Finance_WACC_CAPM.pdf",
      originalSlideCount: 28,
      estimatedDistilledPages: 3,
      noiseReductionRate: 88,
      executiveSummary:
        "Cost of equity via CAPM, after-tax cost of debt, and market-value weighted average cost of capital (WACC).",
      sections: [
        buildSection(
          "cf-n1-a",
          "A",
          "A. COST OF EQUITY (CAPM)",
          "Capital Asset Pricing Model",
          "Expected equity return equals the risk-free rate plus systematic risk exposure times the market risk premium.",
          [
            "Use market-value weights, never historical book-value weights",
            "Beta captures non-diversifiable systematic market risk",
          ],
          [
            {
              name: "CAPM Cost of Equity",
              latex: "R_E = R_f + \\beta_E (E[R_M] - R_f)",
              variables: [
                { symbol: "R_f", definition: "Risk-free interest rate" },
                { symbol: "\\beta_E", definition: "Equity beta relative to market portfolio" },
                { symbol: "E[R_M] - R_f", definition: "Market risk premium" },
              ],
              status: "verified",
              slide: 6,
            },
          ],
          [5, 6, 7],
        ),
        buildSection(
          "cf-n1-b",
          "B",
          "B. WEIGHTED AVERAGE COST OF CAPITAL (WACC)",
          "After-Tax WACC",
          "Discount unlevered project cash flows using the firm's after-tax WACC when project risk matches firm risk.",
          [
            "Interest expense is tax-deductible, creating the (1 - T_c) tax shield",
            "Market value of firm V = E + D",
          ],
          [
            {
              name: "WACC",
              latex:
                "\\text{WACC} = \\frac{E}{E + D} R_E + \\frac{D}{E + D} R_D (1 - T_c)",
              variables: [
                { symbol: "E", definition: "Market value of equity" },
                { symbol: "D", definition: "Market value of debt" },
                { symbol: "R_D", definition: "Pre-tax cost of debt (YTM)" },
                { symbol: "T_c", definition: "Marginal corporate tax rate" },
              ],
              status: "verified",
              slide: 14,
            },
          ],
          [12, 14, 15],
        ),
      ],
    }),
    toPublishedHandout({
      id: "cf-night-2",
      title: "NIGHT 2: CAPITAL BUDGETING (NPV & IRR)",
      subject: "Corporate Finance",
      createdAt: SAMPLE_CREATED_AT,
      originalFileName: "Corporate_Finance_NPV_IRR.pdf",
      originalSlideCount: 24,
      estimatedDistilledPages: 3,
      noiseReductionRate: 86,
      executiveSummary:
        "Net Present Value decision rule, incremental free cash flows, and Dividend Discount Model.",
      sections: [
        buildSection(
          "cf-n2-a",
          "A",
          "A. NET PRESENT VALUE (NPV)",
          "NPV Decision Rule",
          "Accept all independent projects with NPV > 0 because they directly increase shareholder wealth.",
          [
            "Include opportunity costs and side effects; ignore sunk costs",
            "NPV dominates IRR when comparing mutually exclusive projects",
          ],
          [
            {
              name: "Net Present Value",
              latex: "\\text{NPV} = -CF_0 + \\sum_{t=1}^{T} \\frac{CF_t}{(1 + r)^t}",
              variables: [
                { symbol: "CF_0", definition: "Initial investment outlay at t = 0" },
                { symbol: "CF_t", definition: "Incremental after-tax cash flow at time t" },
                { symbol: "r", definition: "Risk-adjusted discount rate" },
              ],
              status: "verified",
              slide: 4,
            },
          ],
          [3, 4, 8],
        ),
        buildSection(
          "cf-n2-b",
          "B",
          "B. GORDON GROWTH MODEL",
          "Constant Growth DDM",
          "A perpetuity growing at constant rate g requires r > g.",
          [
            "D_1 equals D_0(1 + g) — always discount next year's dividend",
          ],
          [
            {
              name: "Gordon Growth DDM",
              latex: "P_0 = \\frac{D_1}{r - g}",
              variables: [
                { symbol: "D_1", definition: "Expected dividend at t = 1" },
                { symbol: "g", definition: "Constant perpetual dividend growth rate" },
              ],
              status: "verified",
              slide: 19,
            },
          ],
          [18, 19],
        ),
      ],
    }),
  ];

  const questions: QuestionItem[] = [
    buildQuestion(
      "cf-q1",
      "A firm has $60M market value of equity (cost 12%) and $40M market value of debt (pre-tax cost 6%). With a 25% corporate tax rate, what is its WACC?",
      ["8.40%", "9.00%", "9.60%", "10.20%"],
      1,
      "WACC = (0.60)(12%) + (0.40)(6%)(1 - 0.25) = 7.20% + 1.80% = 9.00%.",
      {
        question: "Why is the cost of debt multiplied by (1 - T_c) in the WACC formula?",
        options: [
          "Dividends are tax-deductible for corporations",
          "Interest payments are tax-deductible, creating an interest tax shield",
          "Debt holders pay lower personal income taxes",
          "Book values overstate market values of debt",
        ],
        correctIndex: 1,
        explanation: "Corporate interest payments reduce taxable income, lowering the effective after-tax cost of debt by (1 - T_c).",
      },
    ),
    buildQuestion(
      "cf-q2",
      "If the risk-free rate is 3%, the market risk premium is 6%, and a stock has an equity beta of 1.25, what is its CAPM cost of equity?",
      ["9.00%", "10.50%", "11.25%", "13.50%"],
      1,
      "R_E = 3% + 1.25 × 6% = 3% + 7.5% = 10.50%.",
      {
        question: "Which type of risk determines a stock's expected return under CAPM?",
        options: [
          "Total variance of the firm's returns",
          "Idiosyncratic firm-specific risk",
          "Systematic market risk measured by beta",
          "Accounting leverage ratio alone",
        ],
        correctIndex: 2,
        explanation: "In CAPM, idiosyncratic risk is diversified away; only systematic risk (beta) earns a risk premium.",
      },
    ),
    buildQuestion(
      "cf-q3",
      "A project costs $1,000 today and pays $605 at t = 1 and $605 at t = 2. At a 10% discount rate, what is the project's NPV?",
      ["$50.00", "$100.00", "$105.00", "$210.00"],
      0,
      "PV = 605 / 1.1 + 605 / 1.21 = 550 + 500 = $1,050. NPV = 1,050 - 1,000 = $50.00.",
      {
        question: "When comparing two mutually exclusive projects of different scale, which rule maximizes firm value?",
        options: [
          "Accept the project with the higher IRR",
          "Accept the project with the shorter payback period",
          "Accept the project with the higher positive NPV",
          "Accept the project with the lowest initial outlay",
        ],
        correctIndex: 2,
        explanation: "IRR ignores project scale and can mislead on mutually exclusive choices; NPV directly measures dollar wealth added.",
      },
    ),
    buildQuestion(
      "cf-q4",
      "A stock just paid a dividend D_0 = $2.00. Dividends grow at 5% forever and the required return is 13%. What is P_0?",
      ["$25.00", "$26.25", "$28.00", "$40.00"],
      1,
      "D_1 = 2.00 × 1.05 = $2.10. P_0 = 2.10 / (0.13 - 0.05) = 2.10 / 0.08 = $26.25.",
      {
        question: "What common trap occurs when applying the Gordon Growth Model with a recently paid dividend D_0?",
        options: [
          "Forgetting to multiply D_0 by (1 + g) to get D_1",
          "Dividing by r + g instead of r - g",
          "Using market price instead of book value",
          "Ignoring depreciation tax shields",
        ],
        correctIndex: 0,
        explanation: "The formula P_0 = D_1 / (r - g) uses next period's expected dividend D_1 = D_0(1 + g), not D_0.",
      },
    ),
    buildQuestion(
      "cf-q5",
      "Which cash flow item MUST be excluded when computing incremental project free cash flow for NPV?",
      [
        "Opportunity cost of using an existing warehouse",
        "Net working capital recovery at project end",
        "Prior-year R&D feasibility study already paid",
        "Cannibalization of existing product sales",
      ],
      2,
      "Past R&D costs are sunk costs and do not change with the accept/reject decision.",
      {
        question: "Why are sunk costs excluded from capital budgeting cash flows?",
        options: [
          "They are not tax-deductible",
          "They occurred in the past and cannot be altered by the current decision",
          "They are always financed with debt",
          "They belong in working capital instead",
        ],
        correctIndex: 1,
        explanation: "Incremental cash flows measure only changes resulting from taking the project; sunk costs occur regardless.",
      },
    ),
    buildQuestion(
      "cf-q6",
      "If a firm increases its debt ratio toward an optimal target while keeping total asset risk fixed, what happens to the pre-tax cost of equity R_E?",
      [
        "It decreases because debt is cheaper than equity",
        "It stays constant regardless of leverage",
        "It increases because financial leverage amplifies equity risk",
        "It drops to the risk-free rate",
      ],
      2,
      "By MM Proposition II, higher leverage concentrates business risk on remaining equity, raising equity beta and R_E.",
      {
        question: "According to Modigliani-Miller Proposition II (without taxes), why doesn't substituting cheap debt for equity lower WACC?",
        options: [
          "Corporate tax rates rise with leverage",
          "The cost of equity rises linearly to offset the cheaper debt weight",
          "Bankruptcy costs immediately equal total debt",
          "Debt holders demand equity warrants",
        ],
        correctIndex: 1,
        explanation: "The benefit of a higher weight on lower-cost debt is exactly offset by the higher required return on more levered equity.",
      },
    ),
  ];

  const metadata: Record<string, QuestionMetadata> = {
    "cf-q1": {
      topic: "WACC",
      chapter: "Cost of Capital",
      citation: "Night 1 · Slide 14",
      rule: "WACC = (E/V)R_E + (D/V)R_D(1 - T_c)",
      isPastExamClone: true,
    },
    "cf-q2": {
      topic: "CAPM",
      chapter: "Cost of Capital",
      citation: "Night 1 · Slide 6",
      rule: "R_E = R_f + beta_E * MRP",
    },
    "cf-q3": {
      topic: "NPV",
      chapter: "Capital Budgeting",
      citation: "Night 2 · Slide 4",
      rule: "NPV = -CF_0 + sum(CF_t / (1 + r)^t)",
    },
    "cf-q4": {
      topic: "DDM",
      chapter: "Stock Valuation",
      citation: "Night 2 · Slide 19",
      rule: "P_0 = D_1 / (r - g), D_1 = D_0(1 + g)",
      isPastExamClone: true,
    },
    "cf-q5": {
      topic: "Incremental Cash Flows",
      chapter: "Capital Budgeting",
      citation: "Night 2 · Slide 8",
      rule: "Exclude sunk costs; include opportunity costs and side effects.",
    },
    "cf-q6": {
      topic: "Capital Structure",
      chapter: "MM Proposition II",
      citation: "Night 1 · Slide 15",
      rule: "Leverage increases equity beta and R_E.",
    },
  };

  const studyPack = studyPackSchema.parse({
    id: "pack-corporate-finance-sample",
    title: "Corporate Finance: WACC, NPV & DDM Drills",
    subtitle: "Sample quantitative drill pack · 6 exam-style questions",
    questions,
    metadata,
  });

  return {
    id: "11111111-1111-4111-8111-111111111101",
    slug: "corporate-finance-sample",
    ownerUserId: null,
    title: "Corporate Finance — WACC, NPV & Valuation",
    schoolSlug: "sample-university",
    courseCode: "FIN 301",
    language: "en",
    examStylePreset: "calculation_heavy",
    visibility: "vault_public",
    handoutNights: nights,
    studyPack,
    hasPastExamCalibration: true,
    verifiedFormulaCount: countVerifiedFormulas(nights),
    attemptCount: 142,
    scoreHistogram: [2, 4, 6, 9, 14, 21, 28, 26, 20, 12],
    isFeaturedSample: true,
    createdAt: SAMPLE_CREATED_AT,
    updatedAt: SAMPLE_CREATED_AT,
  };
}

function createSampleMicroeconomicsKit(): CourseKitRecord {
  const nights: PublishedHandout[] = [
    toPublishedHandout({
      id: "micro-night-1",
      title: "NIGHT 1: ELASTICITY & CONSUMER DEMAND",
      subject: "Microeconomics",
      createdAt: SAMPLE_CREATED_AT,
      originalFileName: "Microeconomics_Elasticity_Demand.pdf",
      originalSlideCount: 22,
      estimatedDistilledPages: 2,
      noiseReductionRate: 85,
      executiveSummary:
        "Price elasticity of demand, midpoint formula, total revenue test, and consumer surplus.",
      sections: [
        buildSection(
          "micro-n1-a",
          "A",
          "A. PRICE ELASTICITY OF DEMAND",
          "Elasticity & Revenue",
          "Demand is elastic when |E_d| > 1 and inelastic when |E_d| < 1.",
          [
            "Price cuts raise total revenue only when demand is elastic",
            "Linear demand curves have constant slope but changing elasticity",
          ],
          [
            {
              name: "Price Elasticity of Demand",
              latex: "\\varepsilon_d = \\frac{\\%\\Delta Q_d}{\\%\\Delta P} = \\frac{dQ}{dP} \\cdot \\frac{P}{Q}",
              variables: [
                { symbol: "Q_d", definition: "Quantity demanded" },
                { symbol: "P", definition: "Market price" },
              ],
              status: "verified",
              slide: 5,
            },
          ],
          [4, 5, 7],
        ),
      ],
    }),
    toPublishedHandout({
      id: "micro-night-2",
      title: "NIGHT 2: COST CURVES & PROFIT MAXIMIZATION",
      subject: "Microeconomics",
      createdAt: SAMPLE_CREATED_AT,
      originalFileName: "Microeconomics_Firm_Supply.pdf",
      originalSlideCount: 25,
      estimatedDistilledPages: 3,
      noiseReductionRate: 87,
      executiveSummary:
        "Marginal cost equals marginal revenue rule, short-run shutdown threshold, and deadweight loss.",
      sections: [
        buildSection(
          "micro-n2-a",
          "A",
          "A. PROFIT MAXIMIZATION & SHUTDOWN",
          "MR = MC & Shutdown Rule",
          "A firm maximizes profit where MR = MC (with MC rising) and shuts down in the short run if P < AVC_min.",
          [
            "Fixed costs are sunk in the short run and do not trigger shutdown",
            "In monopoly, P > MR = MC creates positive deadweight loss",
          ],
          [
            {
              name: "Profit Maximization Condition",
              latex: "\\frac{d\\pi}{dQ} = MR(Q) - MC(Q) = 0 \\implies MR = MC",
              variables: [
                { symbol: "MR", definition: "Marginal revenue" },
                { symbol: "MC", definition: "Marginal cost" },
              ],
              status: "verified",
              slide: 9,
            },
            {
              name: "Linear Monopoly Marginal Revenue",
              latex: "P = a - bQ \\implies MR = a - 2bQ",
              variables: [
                { symbol: "a", definition: "Demand choke price" },
                { symbol: "b", definition: "Absolute demand slope" },
              ],
              status: "derived",
              derivedFrom: ["F1"],
              slide: 14,
            },
          ],
          [9, 14, 16],
        ),
      ],
    }),
  ];

  const questions: QuestionItem[] = [
    buildQuestion(
      "micro-q1",
      "If market demand is Q = 100 - 2P, what is the point price elasticity of demand at P = 20?",
      ["-0.33", "-0.67", "-1.50", "-2.00"],
      1,
      "At P = 20, Q = 100 - 40 = 60. dQ/dP = -2, so elasticity = -2 × (20 / 60) = -2/3 ≈ -0.67.",
      {
        question: "Along a downward-sloping linear demand curve, how does elasticity vary as price increases?",
        options: [
          "Demand becomes less elastic (closer to 0)",
          "Elasticity stays constant everywhere",
          "Demand becomes more elastic (larger |E_d|)",
          "Demand turns perfectly inelastic at the choke price",
        ],
        correctIndex: 2,
        explanation: "Because dQ/dP is constant while P/Q rises at higher prices, |E_d| increases as you move up the demand curve.",
      },
    ),
    buildQuestion(
      "micro-q2",
      "When demand is price inelastic (|E_d| = 0.4), what happens to total revenue if the seller raises price by 10%?",
      [
        "Total revenue decreases by 10%",
        "Total revenue increases because quantity drops by only 4%",
        "Total revenue stays unchanged",
        "Total revenue falls to zero",
      ],
      1,
      "A 10% price increase causes quantity demanded to fall by 0.4 × 10% = 4%, so P × Q increases by roughly 6%.",
      {
        question: "At what absolute elasticity value is total revenue maximized along a linear demand curve?",
        options: ["|E_d| = 0", "|E_d| = 0.5", "|E_d| = 1", "|E_d| = 2"],
        correctIndex: 2,
        explanation: "Total revenue peaks at unit elasticity (|E_d| = 1), where marginal revenue equals zero.",
      },
    ),
    buildQuestion(
      "micro-q3",
      "A competitive firm faces market price P = $18, AVC = $15, and ATC = $22 at its MR = MC output of 50 units. What should it do in the short run?",
      [
        "Shut down immediately because economic profit is negative",
        "Keep producing in the short run because P > AVC",
        "Increase output until P = ATC",
        "Raise its own price above $22",
      ],
      1,
      "Because P ($18) > AVC ($15), operating generates $3/unit toward fixed costs, beating the -$7/unit shutdown loss.",
      {
        question: "Why do fixed costs not affect a firm's short-run shutdown decision?",
        options: [
          "Fixed costs are zero in competitive markets",
          "Fixed costs must be paid even if output is zero",
          "Average fixed cost increases with output",
          "Governments subsidize fixed costs",
        ],
        correctIndex: 1,
        explanation: "Short-run fixed costs are sunk; a firm should operate whenever revenue covers variable costs (P >= AVC).",
      },
    ),
    buildQuestion(
      "micro-q4",
      "A monopolist faces inverse demand P = 60 - Q and has constant MC = $20. What is the profit-maximizing output Q*?",
      ["10 units", "20 units", "30 units", "40 units"],
      1,
      "MR = 60 - 2Q. Setting MR = MC gives 60 - 2Q = 20 => 2Q = 40 => Q* = 20.",
      {
        question: "For a linear inverse demand curve P = a - bQ, how does the marginal revenue curve compare to demand?",
        options: [
          "Same intercept and half the slope",
          "Half the intercept and same slope",
          "Same vertical intercept and twice the slope",
          "Identical to the demand curve",
        ],
        correctIndex: 2,
        explanation: "TR = aQ - bQ^2, so MR = dTR/dQ = a - 2bQ: same vertical intercept a, twice the slope magnitude 2b.",
      },
    ),
    buildQuestion(
      "micro-q5",
      "Suppose the supply of insulin is upward-sloping while demand is nearly vertical (very inelastic). Who bears most of a per-unit excise tax?",
      [
        "Producers bear almost all the tax",
        "Consumers bear most of the economic burden",
        "The burden is always split 50/50",
        "Neither side bears any burden",
      ],
      1,
      "The less elastic side of the market cannot easily substitute away and therefore bears the larger share of tax incidence.",
      {
        question: "Does statutory tax incidence (who mails the tax check) change economic tax incidence?",
        options: [
          "Yes, buyers pay more only if taxed at checkout",
          "Yes, sellers pay more only if taxed on revenue",
          "No, economic incidence depends only on relative elasticities",
          "Only in competitive markets",
        ],
        correctIndex: 2,
        explanation: "In competitive markets, economic tax burden depends on the ratio of demand and supply elasticities, not statutory collection.",
      },
    ),
    buildQuestion(
      "micro-q6",
      "When a competitive equilibrium is replaced by a binding price ceiling below equilibrium price, what happens to total surplus?",
      [
        "Total surplus increases due to lower prices",
        "Total surplus decreases due to deadweight loss from underproduction",
        "Total surplus transfers entirely to producers",
        "Total surplus remains unchanged",
      ],
      1,
      "Trades with marginal benefit above marginal cost no longer occur below the ceiling quantity, creating deadweight loss.",
      {
        question: "What defines deadweight loss in welfare economics?",
        options: [
          "Tax revenue collected by the government",
          "The fall in total surplus caused by a market distortion",
          "Fixed overhead costs of a firm",
          "Producer profit above normal return",
        ],
        correctIndex: 1,
        explanation: "Deadweight loss measures the lost gains from mutually beneficial trades that fail to happen.",
      },
    ),
  ];

  const metadata: Record<string, QuestionMetadata> = {
    "micro-q1": {
      topic: "Price Elasticity",
      chapter: "Consumer Demand",
      citation: "Night 1 · Slide 5",
      rule: "E_d = (dQ/dP) * (P/Q)",
    },
    "micro-q2": {
      topic: "Total Revenue Test",
      chapter: "Consumer Demand",
      citation: "Night 1 · Slide 7",
      rule: "When |E_d| < 1, P and TR move in the same direction.",
    },
    "micro-q3": {
      topic: "Shutdown Rule",
      chapter: "Firm Supply",
      citation: "Night 2 · Slide 9",
      rule: "Operate in short run iff P >= AVC.",
      isPastExamClone: true,
    },
    "micro-q4": {
      topic: "Monopoly Pricing",
      chapter: "Market Power",
      citation: "Night 2 · Slide 14",
      rule: "Set MR = MC, then read price off demand curve.",
    },
    "micro-q5": {
      topic: "Tax Incidence",
      chapter: "Welfare Economics",
      citation: "Night 1 · Slide 12",
      rule: "More inelastic side bears higher tax burden.",
    },
    "micro-q6": {
      topic: "Price Controls",
      chapter: "Welfare Economics",
      citation: "Night 2 · Slide 16",
      rule: "Binding price ceiling creates shortage and deadweight loss.",
    },
  };

  const studyPack = studyPackSchema.parse({
    id: "pack-microeconomics-sample",
    title: "Microeconomics: Elasticity, Costs & Market Power",
    subtitle: "Sample quantitative drill pack · 6 exam-style questions",
    questions,
    metadata,
  });

  return {
    id: "11111111-1111-4111-8111-111111111102",
    slug: "microeconomics-sample",
    ownerUserId: null,
    title: "Microeconomics — Elasticity & Market Equilibrium",
    schoolSlug: "sample-university",
    courseCode: "ECON 101",
    language: "en",
    examStylePreset: "balanced_mixed",
    visibility: "vault_public",
    handoutNights: nights,
    studyPack,
    hasPastExamCalibration: true,
    verifiedFormulaCount: countVerifiedFormulas(nights),
    attemptCount: 98,
    scoreHistogram: [1, 3, 5, 8, 12, 18, 19, 15, 11, 6],
    isFeaturedSample: true,
    createdAt: SAMPLE_CREATED_AT,
    updatedAt: SAMPLE_CREATED_AT,
  };
}

function createSampleFinancialAccountingKit(): CourseKitRecord {
  const nights: PublishedHandout[] = [
    toPublishedHandout({
      id: "fa-night-1",
      title: "NIGHT 1: LIQUIDITY, SOLVENCY & DUPONT ROE",
      subject: "Financial Accounting",
      createdAt: SAMPLE_CREATED_AT,
      originalFileName: "Financial_Accounting_Ratios.pdf",
      originalSlideCount: 24,
      estimatedDistilledPages: 3,
      noiseReductionRate: 86,
      executiveSummary:
        "Core liquidity ratios (Current & Quick), DuPont decomposition of ROE, and interest coverage.",
      sections: [
        buildSection(
          "fa-n1-a",
          "A",
          "A. LIQUIDITY RATIOS",
          "Short-Term Solvency",
          "Current ratio gauges overall working-capital coverage; quick ratio strips out slower-moving inventory.",
          [
            "Inventory and prepaid expenses are excluded from quick assets",
          ],
          [
            {
              name: "Current Ratio",
              latex: "\\text{Current Ratio} = \\frac{\\text{Current Assets}}{\\text{Current Liabilities}}",
              variables: [
                { symbol: "\\text{Current Assets}", definition: "Cash, receivables, inventory, prepaids due within 1 year" },
                { symbol: "\\text{Current Liabilities}", definition: "Short-term payables and accrued obligations" },
              ],
              status: "verified",
              slide: 5,
            },
          ],
          [4, 5, 6],
        ),
        buildSection(
          "fa-n1-b",
          "B",
          "B. DUPONT IDENTITY (ROE)",
          "Profitability & Leverage Drivers",
          "Return on Equity breaks into profit margin, asset turnover, and equity multiplier.",
          [
            "Always pair flow numerators (Net Income) with average balance sheet denominators",
          ],
          [
            {
              name: "DuPont 3-Factor ROE",
              latex:
                "\\text{ROE} = \\frac{\\text{Net Income}}{\\text{Sales}} \\times \\frac{\\text{Sales}}{\\text{Avg Assets}} \\times \\frac{\\text{Avg Assets}}{\\text{Avg Equity}}",
              variables: [
                { symbol: "\\text{Net Income}/\\text{Sales}", definition: "Net profit margin" },
                { symbol: "\\text{Sales}/\\text{Avg Assets}", definition: "Total asset turnover" },
              ],
              status: "verified",
              slide: 15,
            },
          ],
          [14, 15],
        ),
      ],
    }),
    toPublishedHandout({
      id: "fa-night-2",
      title: "NIGHT 2: ACCRUALS, INVENTORY & CASH FLOWS",
      subject: "Financial Accounting",
      createdAt: SAMPLE_CREATED_AT,
      originalFileName: "Financial_Accounting_Inventory_CFO.pdf",
      originalSlideCount: 26,
      estimatedDistilledPages: 2,
      noiseReductionRate: 84,
      executiveSummary:
        "COGS inventory identity, FIFO vs. LIFO inflation effects, and indirect Operating Cash Flow.",
      sections: [
        buildSection(
          "fa-n2-a",
          "A",
          "A. INVENTORY & COGS IDENTITY",
          "Periodic Inventory Equation",
          "Beginning inventory plus net purchases equals goods available for sale (COGS + ending inventory).",
          [
            "In rising-price periods, FIFO yields higher ending inventory and higher net income than LIFO",
          ],
          [
            {
              name: "COGS Identity",
              latex: "\\text{COGS} = \\text{Beginning Inventory} + \\text{Purchases} - \\text{Ending Inventory}",
              variables: [],
              status: "verified",
              slide: 8,
            },
          ],
          [7, 8, 10],
        ),
      ],
    }),
  ];

  const questions: QuestionItem[] = [
    buildQuestion(
      "fa-q1",
      "A company reports Cash $40k, Accounts Receivable $60k, Inventory $80k, and Current Liabilities $90k. What is its Current Ratio?",
      ["1.11", "1.56", "2.00", "2.50"],
      2,
      "Current Assets = 40k + 60k + 80k = $180k. Current Ratio = 180k / 90k = 2.00.",
      {
        question: "Which current asset is excluded when moving from Current Ratio to Quick (Acid-Test) Ratio?",
        options: [
          "Cash and cash equivalents",
          "Short-term marketable securities",
          "Inventory and prepaid expenses",
          "Trade accounts receivable",
        ],
        correctIndex: 2,
        explanation: "The quick ratio keeps only liquid near-cash assets (cash, marketable securities, receivables) and excludes inventory.",
      },
    ),
    buildQuestion(
      "fa-q2",
      "Using the 3-factor DuPont identity, what is ROE for a firm with a 5% profit margin, 1.8× asset turnover, and 2.0× equity multiplier?",
      ["9.0%", "14.0%", "18.0%", "22.5%"],
      2,
      "ROE = 0.05 × 1.8 × 2.0 = 0.18 = 18.0%.",
      {
        question: "Which DuPont factor directly captures financial leverage?",
        options: [
          "Net profit margin",
          "Total asset turnover",
          "Equity multiplier (Assets / Equity)",
          "Gross margin percentage",
        ],
        correctIndex: 2,
        explanation: "The equity multiplier measures how many dollars of assets are supported by each dollar of shareholders' equity.",
      },
    ),
    buildQuestion(
      "fa-q3",
      "Beginning inventory is $50,000, net purchases are $210,000, and ending inventory is $40,000. What is Cost of Goods Sold (COGS)?",
      ["$200,000", "$220,000", "$250,000", "$260,000"],
      1,
      "COGS = 50,000 + 210,000 - 40,000 = $220,000.",
      {
        question: "During periods of rising inventory prices, which method reports lower taxable income and higher cash flow (assuming tax conformity)?",
        options: ["FIFO", "LIFO", "Specific identification of lowest cost units", "Weighted average over FIFO"],
        correctIndex: 1,
        explanation: "Under rising prices, LIFO assigns the newest (highest) unit costs to COGS, lowering pre-tax income and taxes.",
      },
    ),
    buildQuestion(
      "fa-q4",
      "Under the indirect method for Operating Cash Flow (CFO), how is a $15,000 increase in Accounts Receivable treated?",
      [
        "Added to Net Income",
        "Subtracted from Net Income",
        "Classified under Financing Cash Flows",
        "Ignored as a non-cash item",
      ],
      1,
      "An increase in Accounts Receivable means revenue was recognized on credit without collecting cash, so subtract $15,000 from Net Income.",
      {
        question: "Why is depreciation expense added back to Net Income when computing Operating Cash Flow?",
        options: [
          "Depreciation generates direct cash inflows",
          "Depreciation reduced Net Income without any cash outflow",
          "Depreciation is an investing cash inflow",
          "GAAP prohibits deducting depreciation on tax returns",
        ],
        correctIndex: 1,
        explanation: "Depreciation is a non-cash expense; adding it back reverses its non-cash reduction of Net Income.",
      },
    ),
    buildQuestion(
      "fa-q5",
      "A firm pays $12,000 cash for a 12-month insurance policy on October 1. At December 31, what adjusting entry is required?",
      [
        "Debit Insurance Expense $3,000; Credit Prepaid Insurance $3,000",
        "Debit Prepaid Insurance $9,000; Credit Cash $9,000",
        "Debit Insurance Expense $12,000; Credit Cash $12,000",
        "No adjusting entry is needed until next October",
      ],
      0,
      "Three months (Oct–Dec) have expired: 12,000 × (3/12) = $3,000 recognized as Insurance Expense.",
      {
        question: "Under accrual accounting, when is revenue recognized?",
        options: [
          "Only when cash hits the bank account",
          "When the performance obligation is satisfied",
          "When the sales contract is printed",
          "At fiscal year-end regardless of delivery",
        ],
        correctIndex: 1,
        explanation: "Accrual accounting recognizes revenue when earned (performance obligation satisfied), independent of cash timing.",
      },
    ),
    buildQuestion(
      "fa-q6",
      "Which transaction leaves the Accounting Equation (Assets = Liabilities + Equity) balanced while increasing both Assets and Liabilities?",
      [
        "Issuing common stock for cash",
        "Purchasing equipment on credit (notes payable)",
        "Paying off accounts payable with cash",
        "Collecting cash from a credit customer",
      ],
      1,
      "Purchasing equipment on credit increases PP&E (Asset) and Notes Payable (Liability) by the same amount.",
      {
        question: "If a firm pays down Accounts Payable using cash, what happens to its Current Ratio (initially 2.0)?",
        options: [
          "It increases above 2.0",
          "It decreases below 2.0",
          "It stays exactly 2.0",
          "It turns negative",
        ],
        correctIndex: 0,
        explanation: "Subtracting the same positive amount from a numerator and denominator when CA > CL increases the ratio (e.g., 200/100=2.0 -> 150/50=3.0).",
      },
    ),
  ];

  const metadata: Record<string, QuestionMetadata> = {
    "fa-q1": {
      topic: "Liquidity Ratios",
      chapter: "Financial Statement Analysis",
      citation: "Night 1 · Slide 5",
      rule: "Current Ratio = Current Assets / Current Liabilities",
    },
    "fa-q2": {
      topic: "DuPont Analysis",
      chapter: "Profitability",
      citation: "Night 1 · Slide 15",
      rule: "ROE = Margin * Turnover * Equity Multiplier",
      isPastExamClone: true,
    },
    "fa-q3": {
      topic: "Inventory Costing",
      chapter: "COGS Identity",
      citation: "Night 2 · Slide 8",
      rule: "COGS = Beg Inv + Purchases - End Inv",
    },
    "fa-q4": {
      topic: "Cash Flow Statement",
      chapter: "Indirect CFO",
      citation: "Night 2 · Slide 14",
      rule: "Increases in non-cash working capital assets are cash outflows.",
    },
    "fa-q5": {
      topic: "Accrual Adjustments",
      chapter: "Accounting Cycle",
      citation: "Night 1 · Slide 9",
      rule: "Expense prepaids over the benefited service periods.",
    },
    "fa-q6": {
      topic: "Accounting Equation",
      chapter: "Balance Sheet Mechanics",
      citation: "Night 1 · Slide 4",
      rule: "Assets = Liabilities + Shareholders' Equity",
    },
  };

  const studyPack = studyPackSchema.parse({
    id: "pack-financial-accounting-sample",
    title: "Financial Accounting: Ratios, Accruals & Cash Flows",
    subtitle: "Sample quantitative drill pack · 6 exam-style questions",
    questions,
    metadata,
  });

  return {
    id: "11111111-1111-4111-8111-111111111103",
    slug: "financial-accounting-sample",
    ownerUserId: null,
    title: "Financial Accounting — Ratios & Cash Flows",
    schoolSlug: "sample-university",
    courseCode: "ACC 201",
    language: "en",
    examStylePreset: "conceptual_traps",
    visibility: "vault_public",
    handoutNights: nights,
    studyPack,
    hasPastExamCalibration: false,
    verifiedFormulaCount: countVerifiedFormulas(nights),
    attemptCount: 115,
    scoreHistogram: [1, 2, 5, 7, 13, 19, 24, 21, 14, 9],
    isFeaturedSample: true,
    createdAt: SAMPLE_CREATED_AT,
    updatedAt: SAMPLE_CREATED_AT,
  };
}

function createSampleAppliedStatisticsKit(): CourseKitRecord {
  const nights: PublishedHandout[] = [
    toPublishedHandout({
      id: "stat-night-1",
      title: "NIGHT 1: NORMAL DISTRIBUTION & Z-SCORES",
      subject: "Applied Statistics",
      createdAt: SAMPLE_CREATED_AT,
      originalFileName: "Applied_Stats_Normal_CLT.pdf",
      originalSlideCount: 25,
      estimatedDistilledPages: 2,
      noiseReductionRate: 87,
      executiveSummary:
        "Standardization via Z-scores, Empirical Rule, and Central Limit Theorem standard error.",
      sections: [
        buildSection(
          "stat-n1-a",
          "A",
          "A. STANDARDIZATION (Z-SCORE)",
          "Normal Distribution & CLT",
          "A Z-score expresses how many standard deviations an observation or sample mean lies from the mean.",
          [
            "Divide by sigma/sqrt(n) when standardizing a sample mean x-bar",
          ],
          [
            {
              name: "Z-Score (Observation)",
              latex: "Z = \\frac{X - \\mu}{\\sigma}",
              variables: [
                { symbol: "\\mu", definition: "Population mean" },
                { symbol: "\\sigma", definition: "Population standard deviation" },
              ],
              status: "verified",
              slide: 5,
            },
            {
              name: "Standard Error of the Mean",
              latex: "SE(\\bar{X}) = \\frac{\\sigma}{\\sqrt{n}}",
              variables: [
                { symbol: "n", definition: "Independent sample size" },
              ],
              status: "verified",
              slide: 13,
            },
          ],
          [5, 13],
        ),
      ],
    }),
    toPublishedHandout({
      id: "stat-night-2",
      title: "NIGHT 2: CONFIDENCE INTERVALS & HYPOTHESIS TESTING",
      subject: "Applied Statistics",
      createdAt: SAMPLE_CREATED_AT,
      originalFileName: "Applied_Stats_Inference.pdf",
      originalSlideCount: 29,
      estimatedDistilledPages: 3,
      noiseReductionRate: 85,
      executiveSummary:
        "Confidence interval margin of error, Type I vs Type II errors, and p-value rejection criteria.",
      sections: [
        buildSection(
          "stat-n2-a",
          "A",
          "A. CONFIDENCE INTERVALS & P-VALUES",
          "Statistical Inference",
          "Reject H_0 whenever the p-value is strictly less than significance level alpha.",
          [
            "Quadrupling sample size cuts confidence interval width in half",
            "Type I error probability equals alpha",
          ],
          [
            {
              name: "Confidence Interval for Mean",
              latex: "\\bar{X} \\pm z_{\\alpha/2} \\frac{\\sigma}{\\sqrt{n}}",
              variables: [
                { symbol: "z_{\\alpha/2}", definition: "Critical normal quantile (1.96 for 95%)" },
              ],
              status: "verified",
              slide: 7,
            },
          ],
          [7, 14, 18],
        ),
      ],
    }),
  ];

  const questions: QuestionItem[] = [
    buildQuestion(
      "stat-q1",
      "Exam scores are normally distributed with mean 72 and standard deviation 8. What is the Z-score for a student scoring 84?",
      ["1.00", "1.25", "1.50", "2.00"],
      2,
      "Z = (84 - 72) / 8 = 12 / 8 = 1.50.",
      {
        question: "What does a Z-score of -2.0 indicate about an observation?",
        options: [
          "It is 2 units below the median",
          "It lies 2 standard deviations below the mean",
          "Its variance is negative",
          "It is in the top 2% of the distribution",
        ],
        correctIndex: 1,
        explanation: "A Z-score measures signed distance from the mean in units of standard deviation.",
      },
    ),
    buildQuestion(
      "stat-q2",
      "A population has standard deviation sigma = 20. If you draw a simple random sample of n = 25, what is the standard error of the sample mean?",
      ["0.80", "2.50", "4.00", "5.00"],
      2,
      "SE = sigma / sqrt(n) = 20 / sqrt(25) = 20 / 5 = 4.00.",
      {
        question: "To cut the standard error of a sample mean in half, by what factor must you increase sample size n?",
        options: ["2×", "3×", "4×", "16×"],
        correctIndex: 2,
        explanation: "Because standard error scales with 1 / sqrt(n), quadrupling n reduces SE by sqrt(4) = 2.",
      },
    ),
    buildQuestion(
      "stat-q3",
      "A 95% confidence interval for mean delivery time is (28.4, 33.6) minutes. What are the sample mean and margin of error?",
      [
        "Mean = 30.0, Margin = 3.6",
        "Mean = 31.0, Margin = 2.6",
        "Mean = 31.0, Margin = 5.2",
        "Mean = 28.4, Margin = 5.2",
      ],
      1,
      "Midpoint = (28.4 + 33.6) / 2 = 31.0. Margin of error = (33.6 - 28.4) / 2 = 2.6.",
      {
        question: "Holding sample size and standard deviation fixed, moving from a 95% to a 99% confidence level does what to interval width?",
        options: [
          "Narrows the interval",
          "Widens the interval",
          "Leaves width unchanged",
          "Shifts the midpoint upward",
        ],
        correctIndex: 1,
        explanation: "Higher confidence requires a larger critical value (2.576 vs 1.96), widening the margin of error.",
      },
    ),
    buildQuestion(
      "stat-q4",
      "A two-sided hypothesis test yields p-value = 0.032. At significance level alpha = 0.05, what is the correct decision?",
      [
        "Fail to reject H_0 because 0.032 < 0.05",
        "Reject H_0 because p-value < alpha",
        "Accept H_0 as proven true",
        "Increase alpha to 0.10 before deciding",
      ],
      1,
      "Whenever p-value < alpha (0.032 < 0.05), we reject the null hypothesis H_0.",
      {
        question: "What is a Type I error in hypothesis testing?",
        options: [
          "Failing to reject a false null hypothesis",
          "Rejecting a true null hypothesis",
          "Using too large a sample size",
          "Confusing median with mode",
        ],
        correctIndex: 1,
        explanation: "Type I error is a false positive: rejecting H_0 when H_0 is actually true (controlled at alpha).",
      },
    ),
    buildQuestion(
      "stat-q5",
      "By the Empirical Rule for a bell-shaped normal distribution, roughly what percentage of observations fall within 2 standard deviations of the mean?",
      ["68%", "75%", "95%", "99.7%"],
      2,
      "The 68–95–99.7 rule places ~95% of normal observations within mu ± 2*sigma.",
      {
        question: "When does the Central Limit Theorem guarantee an approximately normal sampling distribution for X-bar even if the population is skewed?",
        options: [
          "Whenever sample size n = 2",
          "When sample size n is sufficiently large (commonly n >= 30)",
          "Only when the population variance is zero",
          "Only when sampling without replacement from a finite set of 5 items",
        ],
        correctIndex: 1,
        explanation: "For independent draws with finite variance, the sampling distribution of X-bar converges to normal as n grows large.",
      },
    ),
    buildQuestion(
      "stat-q6",
      "In simple linear regression y_hat = 4.5 + 2.2x with R^2 = 0.64, how much of the variance in y is explained by x?",
      ["36%", "45%", "64%", "80%"],
      2,
      "The coefficient of determination R^2 = 0.64 means 64% of the sample variance in y is explained by linear variation in x.",
      {
        question: "Does a high R^2 alone prove that x causes y?",
        options: [
          "Yes, R^2 > 0.5 proves causation",
          "Yes, if the slope is positive",
          "No, correlation and regression fit do not establish causation without study design",
          "Only when the intercept is zero",
        ],
        correctIndex: 2,
        explanation: "Confounding variables or reverse causality can produce high R^2 without causal effect.",
      },
    ),
  ];

  const metadata: Record<string, QuestionMetadata> = {
    "stat-q1": {
      topic: "Z-Scores",
      chapter: "Normal Distribution",
      citation: "Night 1 · Slide 5",
      rule: "Z = (X - mu) / sigma",
    },
    "stat-q2": {
      topic: "Standard Error",
      chapter: "Central Limit Theorem",
      citation: "Night 1 · Slide 13",
      rule: "SE(X-bar) = sigma / sqrt(n)",
      isPastExamClone: true,
    },
    "stat-q3": {
      topic: "Confidence Intervals",
      chapter: "Inference",
      citation: "Night 2 · Slide 7",
      rule: "CI = point estimate +/- margin of error",
    },
    "stat-q4": {
      topic: "Hypothesis Testing",
      chapter: "Inference",
      citation: "Night 2 · Slide 14",
      rule: "Reject H_0 iff p-value < alpha.",
    },
    "stat-q5": {
      topic: "Empirical Rule & CLT",
      chapter: "Probability",
      citation: "Night 1 · Slide 8",
      rule: "68% within 1 SD, 95% within 2 SD, 99.7% within 3 SD.",
    },
    "stat-q6": {
      topic: "Linear Regression",
      chapter: "Bivariate Fit",
      citation: "Night 2 · Slide 18",
      rule: "R^2 is proportion of y-variance explained by linear model.",
    },
  };

  const studyPack = studyPackSchema.parse({
    id: "pack-applied-statistics-sample",
    title: "Applied Statistics: Z-Scores, CLT & Inference",
    subtitle: "Sample quantitative drill pack · 6 exam-style questions",
    questions,
    metadata,
  });

  return {
    id: "11111111-1111-4111-8111-111111111104",
    slug: "applied-statistics-sample",
    ownerUserId: null,
    title: "Applied Statistics — Distributions & Inference",
    schoolSlug: "sample-university",
    courseCode: "STAT 210",
    language: "en",
    examStylePreset: "calculation_heavy",
    visibility: "vault_public",
    handoutNights: nights,
    studyPack,
    hasPastExamCalibration: true,
    verifiedFormulaCount: countVerifiedFormulas(nights),
    attemptCount: 87,
    scoreHistogram: [2, 3, 4, 7, 10, 15, 17, 14, 10, 5],
    isFeaturedSample: true,
    createdAt: SAMPLE_CREATED_AT,
    updatedAt: SAMPLE_CREATED_AT,
  };
}

export const FEATURED_SAMPLE_KITS: CourseKitRecord[] = [
  createSampleCorporateFinanceKit(),
  createSampleMicroeconomicsKit(),
  createSampleFinancialAccountingKit(),
  createSampleAppliedStatisticsKit(),
];

export const FEATURED_SAMPLE_SUMMARIES: FeaturedKitSummary[] =
  FEATURED_SAMPLE_KITS.map((kit) => ({
    slug: kit.slug,
    title: kit.title,
    subtitle: kit.studyPack.subtitle,
    courseCode: kit.courseCode ?? "",
    schoolSlug: kit.schoolSlug ?? "sample-university",
    language: kit.language,
    verifiedFormulaCount: kit.verifiedFormulaCount,
    questionCount: kit.studyPack.questions.length,
    nightCount: kit.handoutNights.length,
    attemptCount: kit.attemptCount,
    hasPastExamCalibration: kit.hasPastExamCalibration,
    isFeaturedSample: true,
  }));

// ---------------------------------------------------------------------------
// In-Memory Store (Offline / Dev / Test Fallback)
// ---------------------------------------------------------------------------
interface InMemoryStore {
  kitsBySlug: Map<string, CourseKitRecord>;
  slugById: Map<string, string>;
  referralsByKitId: Map<string, Map<string, string>>; // kitId -> Map<visitorHash, sharerId>
  unlocks: Set<string>; // `${kitId}:${sharerId}:qr_pdf_export`
}

function cloneKitRecord(kit: CourseKitRecord): CourseKitRecord {
  return structuredClone(kit);
}

function createSeededInMemoryStore(): InMemoryStore {
  const kitsBySlug = new Map<string, CourseKitRecord>();
  const slugById = new Map<string, string>();
  for (const sample of FEATURED_SAMPLE_KITS) {
    const cloned = cloneKitRecord(sample);
    kitsBySlug.set(cloned.slug, cloned);
    slugById.set(cloned.id, cloned.slug);
  }
  return {
    kitsBySlug,
    slugById,
    referralsByKitId: new Map(),
    unlocks: new Set(),
  };
}

let inMemoryStore: InMemoryStore = createSeededInMemoryStore();

export function resetInMemoryKitStoreForTests(): void {
  inMemoryStore = createSeededInMemoryStore();
}

function toPublicCourseKit(
  record: CourseKitRecord,
  referralProgress?: ReferralProgress,
): PublicCourseKit {
  const base: PublicCourseKit = {
    id: record.id,
    slug: record.slug,
    title: record.title,
    schoolSlug: record.schoolSlug,
    courseCode: record.courseCode,
    language: record.language,
    examStylePreset: record.examStylePreset,
    visibility: record.visibility,
    handoutNights: record.handoutNights,
    studyPack: record.studyPack,
    hasPastExamCalibration: record.hasPastExamCalibration,
    verifiedFormulaCount: record.verifiedFormulaCount,
    attemptCount: record.attemptCount,
    scoreHistogram: [...record.scoreHistogram],
    isFeaturedSample: record.isFeaturedSample,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
  if (referralProgress) {
    base.referralProgress = referralProgress;
  }
  return base;
}

function normalizeHistogram(raw: unknown): number[] {
  const result = new Array<number>(10).fill(0);
  if (!Array.isArray(raw)) return result;
  for (let i = 0; i < 10; i++) {
    const val = Number(raw[i]);
    result[i] = Number.isFinite(val) && val >= 0 ? Math.floor(val) : 0;
  }
  return result;
}

interface SupabaseKitRow {
  id: string;
  slug: string;
  owner_user_id: string | null;
  title: string;
  school_slug: string | null;
  course_code: string | null;
  language: "en" | "vi";
  exam_style_preset: ExamStylePreset | null;
  visibility: KitVisibility;
  handout_nights: unknown;
  study_pack: unknown;
  has_past_exam_calibration: boolean;
  verified_formula_count: number;
  attempt_count: number;
  score_histogram: number[];
  is_featured_sample: boolean;
  created_at: string;
  updated_at: string;
}

function mapSupabaseRowToRecord(row: SupabaseKitRow): CourseKitRecord {
  const rawNights = Array.isArray(row.handout_nights) ? row.handout_nights : [];
  const sanitizedNights = sanitizeHandoutNights(
    rawNights as Array<Record<string, unknown>>,
  );
  const studyPack = studyPackSchema.parse(row.study_pack);

  return {
    id: row.id,
    slug: row.slug,
    ownerUserId: row.owner_user_id ?? null,
    title: row.title,
    schoolSlug: row.school_slug ?? null,
    courseCode: row.course_code ?? null,
    language: row.language === "vi" ? "vi" : "en",
    examStylePreset: row.exam_style_preset ?? null,
    visibility: row.visibility,
    handoutNights: sanitizedNights,
    studyPack,
    hasPastExamCalibration: Boolean(row.has_past_exam_calibration),
    verifiedFormulaCount: Number(row.verified_formula_count) || 0,
    attemptCount: Number(row.attempt_count) || 0,
    scoreHistogram: normalizeHistogram(row.score_histogram),
    isFeaturedSample: Boolean(row.is_featured_sample),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function getDbClient() {
  return getSupabaseAdminClient() ?? getSupabaseServerClient();
}

const MISSING_SCHEMA_ERROR_CODES = new Set([
  "PGRST205",
  "PGRST202",
  "42P01",
  "42883",
]);

function isMissingSchemaError(err: unknown): boolean {
  if (!err || typeof err !== "object") {
    return false;
  }
  const code = (err as { code?: unknown }).code;
  return typeof code === "string" && MISSING_SCHEMA_ERROR_CODES.has(code);
}

function getInMemoryReferralProgress(
  kitIdOrSlug: string,
  trimmedSharer: string,
): ReferralProgress {
  const resolvedKitId =
    inMemoryStore.kitsBySlug.get(kitIdOrSlug)?.id ?? kitIdOrSlug;
  const eventsMap = inMemoryStore.referralsByKitId.get(resolvedKitId);
  let uniqueReferrals = 0;
  if (eventsMap) {
    for (const sharer of eventsMap.values()) {
      if (sharer === trimmedSharer) {
        uniqueReferrals += 1;
      }
    }
  }
  const unlockKey = `${resolvedKitId}:${trimmedSharer}:qr_pdf_export`;
  const unlocked =
    uniqueReferrals >= KIT_REFERRAL_TARGET || inMemoryStore.unlocks.has(unlockKey);

  return {
    uniqueReferrals,
    target: KIT_REFERRAL_TARGET,
    unlocked,
  };
}

async function fetchKitRecordBySlug(slug: string): Promise<CourseKitRecord | null> {
  if (!KIT_SLUG_REGEX.test(slug)) {
    return null;
  }

  if (isSupabaseServerConfigured()) {
    const db = getDbClient();
    if (db) {
      const { data, error } = await db
        .from("course_kits")
        .select("*")
        .eq("slug", slug)
        .maybeSingle();

      if (!error && data) {
        return mapSupabaseRowToRecord(data as SupabaseKitRow);
      }
      if (
        error &&
        (error as { code?: string }).code !== "PGRST116" &&
        !isMissingSchemaError(error)
      ) {
        console.error("[KitService] Supabase fetchKitRecordBySlug error", error);
      }
    }
    const inMemory = inMemoryStore.kitsBySlug.get(slug);
    if (inMemory) {
      return cloneKitRecord(inMemory);
    }
    const sampleFallback = FEATURED_SAMPLE_KITS.find((k) => k.slug === slug);
    return sampleFallback ? cloneKitRecord(sampleFallback) : null;
  }

  const found = inMemoryStore.kitsBySlug.get(slug);
  return found ? cloneKitRecord(found) : null;
}

export function getFeaturedSampleSummaries(): FeaturedKitSummary[] {
  if (isSupabaseServerConfigured()) {
    return FEATURED_SAMPLE_SUMMARIES.map((summary) => ({ ...summary }));
  }
  return FEATURED_SAMPLE_SUMMARIES.map((summary) => {
    const live = inMemoryStore.kitsBySlug.get(summary.slug);
    return {
      ...summary,
      attemptCount: live ? live.attemptCount : summary.attemptCount,
    };
  });
}

export async function getReferralProgress(
  kitIdOrSlug: string,
  sharerId: string,
): Promise<ReferralProgress> {
  const trimmedSharer = sharerId.trim();
  if (!trimmedSharer) {
    return { uniqueReferrals: 0, target: KIT_REFERRAL_TARGET, unlocked: false };
  }

  if (isSupabaseServerConfigured()) {
    const db = getDbClient();
    if (!db) {
      return { uniqueReferrals: 0, target: KIT_REFERRAL_TARGET, unlocked: false };
    }

    let resolvedKitId = kitIdOrSlug;
    if (!UUID_REGEX.test(kitIdOrSlug)) {
      const found = await fetchKitRecordBySlug(kitIdOrSlug);
      if (!found) {
        return { uniqueReferrals: 0, target: KIT_REFERRAL_TARGET, unlocked: false };
      }
      resolvedKitId = found.id;
    }

    if (!UUID_REGEX.test(trimmedSharer)) {
      return getInMemoryReferralProgress(resolvedKitId, trimmedSharer);
    }

    const { count, error } = await db
      .from("kit_referral_events")
      .select("visitor_hash", { count: "exact", head: true })
      .eq("kit_id", resolvedKitId)
      .eq("sharer_user_id", trimmedSharer);

    if (error) {
      if (isMissingSchemaError(error)) {
        return getInMemoryReferralProgress(resolvedKitId, trimmedSharer);
      }
      console.error("[KitService] getReferralProgress query failed", error);
      return { uniqueReferrals: 0, target: KIT_REFERRAL_TARGET, unlocked: false };
    }

    const uniqueReferrals = count ?? 0;
    return {
      uniqueReferrals,
      target: KIT_REFERRAL_TARGET,
      unlocked: uniqueReferrals >= KIT_REFERRAL_TARGET,
    };
  }

  return getInMemoryReferralProgress(kitIdOrSlug, trimmedSharer);
}

export async function getKitBySlug(
  slug: string,
  viewerSharerId?: string,
): Promise<PublicCourseKit | null> {
  const record = await fetchKitRecordBySlug(slug);
  if (!record) {
    return null;
  }

  let referralProgress: ReferralProgress | undefined;
  if (viewerSharerId && viewerSharerId.trim().length > 0) {
    referralProgress = await getReferralProgress(record.id, viewerSharerId);
  }

  return toPublicCourseKit(record, referralProgress);
}

// ---------------------------------------------------------------------------
// Public Vault Directory (SEO)
// ---------------------------------------------------------------------------

/**
 * Normalizes a school slug / course code into a canonical URL segment:
 * strips diacritics, maps `đ` -> `d`, lowercases, collapses non-alphanumerics to `-`.
 * e.g. "FIN 301" -> "fin-301".
 */
export function normalizeVaultSegment(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function foldVaultSearchText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase();
}

const MAX_VAULT_SEARCH_TEXT_LENGTH = 4000;

/** Lightweight, client-safe projection of a public Vault kit for the directory UI. */
export interface VaultDirectoryKit {
  slug: string;
  title: string;
  schoolSlug: string | null;
  schoolKey: string;
  courseCode: string | null;
  courseKey: string;
  language: "en" | "vi";
  hasPastExamCalibration: boolean;
  verifiedFormulaCount: number;
  questionCount: number;
  nightCount: number;
  attemptCount: number;
  searchText: string;
}

export function toVaultDirectoryKit(kit: PublicCourseKit): VaultDirectoryKit {
  const parts: string[] = [
    kit.title,
    kit.courseCode ?? "",
    kit.schoolSlug ?? "",
  ];
  for (const night of kit.handoutNights) {
    parts.push(night.title, night.subject, night.executiveSummary ?? "");
    for (const section of night.sections) {
      parts.push(section.titleVi, section.titleEn ?? "");
    }
  }
  return {
    slug: kit.slug,
    title: kit.title,
    schoolSlug: kit.schoolSlug,
    schoolKey: kit.schoolSlug ? normalizeVaultSegment(kit.schoolSlug) : "",
    courseCode: kit.courseCode,
    courseKey: kit.courseCode ? normalizeVaultSegment(kit.courseCode) : "",
    language: kit.language,
    hasPastExamCalibration: kit.hasPastExamCalibration,
    verifiedFormulaCount: kit.verifiedFormulaCount,
    questionCount: kit.studyPack.questions.length,
    nightCount: kit.handoutNights.length,
    attemptCount: kit.attemptCount,
    searchText: foldVaultSearchText(parts.join(" ")).slice(
      0,
      MAX_VAULT_SEARCH_TEXT_LENGTH,
    ),
  };
}

export async function listVaultPublicKits(): Promise<PublicCourseKit[]> {
  const bySlug = new Map<string, CourseKitRecord>();

  if (isSupabaseServerConfigured()) {
    const db = getDbClient();
    if (db) {
      const { data, error } = await db
        .from("course_kits")
        .select("*")
        .eq("visibility", "vault_public")
        .order("attempt_count", { ascending: false })
        .limit(500);

      if (error) {
        if (!isMissingSchemaError(error)) {
          console.error("[KitService] Supabase listVaultPublicKits error", error);
        }
      } else if (Array.isArray(data)) {
        for (const row of data) {
          try {
            const record = mapSupabaseRowToRecord(row as SupabaseKitRow);
            if (record.visibility === "vault_public") {
              bySlug.set(record.slug, record);
            }
          } catch (rowError) {
            console.error("[KitService] Skipping malformed vault kit row", rowError);
          }
        }
      }
    }
  }

  for (const record of inMemoryStore.kitsBySlug.values()) {
    if (record.visibility === "vault_public" && !bySlug.has(record.slug)) {
      bySlug.set(record.slug, cloneKitRecord(record));
    }
  }
  for (const sample of FEATURED_SAMPLE_KITS) {
    if (sample.visibility === "vault_public" && !bySlug.has(sample.slug)) {
      bySlug.set(sample.slug, cloneKitRecord(sample));
    }
  }

  return Array.from(bySlug.values())
    .sort(
      (a, b) =>
        b.attemptCount - a.attemptCount || a.title.localeCompare(b.title),
    )
    .map((record) => toPublicCourseKit(record));
}

export async function getVaultKitsBySchoolAndCourse(
  schoolSlug: string,
  courseSlug: string,
): Promise<PublicCourseKit[]> {
  const schoolKey = normalizeVaultSegment(schoolSlug);
  const courseKey = normalizeVaultSegment(courseSlug);
  if (!schoolKey || !courseKey) {
    return [];
  }
  const kits = await listVaultPublicKits();
  return kits.filter(
    (kit) =>
      kit.visibility === "vault_public" &&
      kit.schoolSlug !== null &&
      kit.courseCode !== null &&
      normalizeVaultSegment(kit.schoolSlug) === schoolKey &&
      normalizeVaultSegment(kit.courseCode) === courseKey,
  );
}

export async function createCourseKit(
  input: unknown,
  ownerUserId: string | null,
): Promise<{ slug: string; kit: PublicCourseKit }> {
  const parsed = createKitRequestSchema.parse(input);
  const sanitizedNights = sanitizeHandoutNights(
    parsed.handoutNights as Array<Record<string, unknown>>,
  );
  const verifiedStudyPack = studyPackSchema.parse(parsed.studyPack);
  const verifiedFormulaCount = countVerifiedFormulas(sanitizedNights);
  const nowIso = new Date().toISOString();

  let slug = generateKitSlug(parsed.title);

  if (isSupabaseServerConfigured()) {
    const db = getDbClient();
    if (!db) {
      throw new KitServiceError("STORAGE_UNAVAILABLE", 503);
    }

    const { data, error } = await db
      .from("course_kits")
      .insert({
        slug,
        owner_user_id: ownerUserId,
        title: parsed.title,
        school_slug: parsed.schoolSlug ?? null,
        course_code: parsed.courseCode ?? null,
        language: parsed.language,
        exam_style_preset: parsed.examStylePreset ?? null,
        visibility: "unlisted",
        handout_nights: sanitizedNights,
        study_pack: verifiedStudyPack,
        has_past_exam_calibration: parsed.hasPastExamCalibration,
        verified_formula_count: verifiedFormulaCount,
        attempt_count: 0,
        score_histogram: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        is_featured_sample: false,
      })
      .select("*")
      .single();

    if (error || !data) {
      if (!isMissingSchemaError(error)) {
        console.error("[KitService] createCourseKit insert failed", error);
        throw new KitServiceError("KIT_CREATE_FAILED", 500);
      }
    } else {
      const record = mapSupabaseRowToRecord(data as SupabaseKitRow);
      return { slug: record.slug, kit: toPublicCourseKit(record) };
    }
  }

  while (inMemoryStore.kitsBySlug.has(slug)) {
    slug = generateKitSlug(parsed.title);
  }

  const record: CourseKitRecord = courseKitRecordSchema.parse({
    id: randomUUID(),
    slug,
    ownerUserId,
    title: parsed.title,
    schoolSlug: parsed.schoolSlug ?? null,
    courseCode: parsed.courseCode ?? null,
    language: parsed.language,
    examStylePreset: parsed.examStylePreset ?? null,
    visibility: "unlisted",
    handoutNights: sanitizedNights,
    studyPack: verifiedStudyPack,
    hasPastExamCalibration: parsed.hasPastExamCalibration,
    verifiedFormulaCount,
    attemptCount: 0,
    scoreHistogram: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    isFeaturedSample: false,
    createdAt: nowIso,
    updatedAt: nowIso,
  });

  inMemoryStore.kitsBySlug.set(record.slug, record);
  inMemoryStore.slugById.set(record.id, record.slug);

  return { slug: record.slug, kit: toPublicCourseKit(record) };
}

function isSelfReferralAttempt(params: {
  ref: string | null;
  visitorId: string | null;
  visitorHash: string;
  authUserId: string | null;
  kitOwnerUserId: string | null;
}): boolean {
  const { ref, visitorId, visitorHash, authUserId, kitOwnerUserId } = params;
  if (!ref) return false;

  if (authUserId && (authUserId === ref || (kitOwnerUserId && authUserId === kitOwnerUserId))) {
    return true;
  }

  if (visitorId && ref === visitorId) {
    return true;
  }

  const sharerVisitorHash = hashVisitorIdentity(ref);
  if (visitorHash === sharerVisitorHash) {
    return true;
  }

  if (kitOwnerUserId && visitorHash === hashVisitorIdentity(kitOwnerUserId)) {
    return true;
  }

  return false;
}

export async function recordKitAttemptAndReferral(
  slug: string,
  input: unknown,
  authUserId?: string | null,
  fallbackIdentity?: string,
): Promise<AttemptResult> {
  if (!KIT_SLUG_REGEX.test(slug)) {
    throw new KitServiceError("INVALID_SLUG", 400);
  }

  const parsed = recordAttemptRequestSchema.parse(input);
  const record = await fetchKitRecordBySlug(slug);
  if (!record) {
    throw new KitServiceError("KIT_NOT_FOUND", 404);
  }

  const cleanVisitorId = parsed.visitorId?.trim() || null;
  const cleanAuthUserId = authUserId?.trim() || null;
  const rawVisitorIdentity =
    cleanVisitorId ||
    (cleanAuthUserId
      ? `user:${cleanAuthUserId}`
      : fallbackIdentity?.trim() || `anon:${randomUUID()}`);
  const visitorHash = hashVisitorIdentity(rawVisitorIdentity);

  const rawRef = parsed.ref?.trim() || null;
  const selfReferralBlocked = isSelfReferralAttempt({
    ref: rawRef,
    visitorId: cleanVisitorId,
    visitorHash,
    authUserId: cleanAuthUserId,
    kitOwnerUserId: record.ownerUserId,
  });

  const effectiveSharerId = selfReferralBlocked ? null : rawRef;

  if (isSupabaseServerConfigured()) {
    const db = getDbClient();
    if (!db) {
      throw new KitServiceError("STORAGE_UNAVAILABLE", 503);
    }

    const rpcSharerUuid =
      effectiveSharerId && UUID_REGEX.test(effectiveSharerId)
        ? effectiveSharerId
        : null;

    const { data, error } = await db.rpc("record_kit_attempt_and_referral", {
      p_kit_id: record.id,
      p_score_pct: parsed.scorePct,
      p_visitor_hash: visitorHash,
      p_sharer_user_id: rpcSharerUuid,
    });

    if (error || !data) {
      if (!isMissingSchemaError(error)) {
        console.error("[KitService] record_kit_attempt_and_referral RPC error", error);
        throw new KitServiceError("ATTEMPT_RECORD_FAILED", 500);
      }
    } else {
      const payload = data as {
        attempt_count: number;
        score_histogram: number[];
        unique_referrals: number;
        unlocked: boolean;
      };

      const histogram = normalizeHistogram(payload.score_histogram);
      const percentile = computePercentileFromHistogram(histogram, parsed.scorePct);

      let referralProgress: ReferralProgress | null = null;
      if (rpcSharerUuid) {
        referralProgress = {
          uniqueReferrals: Number(payload.unique_referrals) || 0,
          target: KIT_REFERRAL_TARGET,
          unlocked: Boolean(payload.unlocked),
        };
      } else if (rawRef) {
        referralProgress = await getReferralProgress(record.id, rawRef);
      }

      return {
        attemptCount: Number(payload.attempt_count) || percentile.attemptCount,
        percentileRank: percentile.percentileRank,
        topPercent: percentile.topPercent,
        referralProgress,
      };
    }
  }

  let liveRecord = inMemoryStore.kitsBySlug.get(slug);
  if (!liveRecord) {
    liveRecord = cloneKitRecord(record);
    inMemoryStore.kitsBySlug.set(slug, liveRecord);
    inMemoryStore.slugById.set(liveRecord.id, slug);
  }

  const clampedScore = Math.max(0, Math.min(100, parsed.scorePct));
  const bucket = Math.min(9, Math.max(0, Math.floor(clampedScore / 10)));
  liveRecord.attemptCount += 1;
  liveRecord.scoreHistogram[bucket] = (liveRecord.scoreHistogram[bucket] ?? 0) + 1;
  liveRecord.updatedAt = new Date().toISOString();

  if (effectiveSharerId) {
    let kitEvents = inMemoryStore.referralsByKitId.get(liveRecord.id);
    if (!kitEvents) {
      kitEvents = new Map<string, string>();
      inMemoryStore.referralsByKitId.set(liveRecord.id, kitEvents);
    }
    if (!kitEvents.has(visitorHash)) {
      kitEvents.set(visitorHash, effectiveSharerId);
    }

    let uniqueReferrals = 0;
    for (const sharer of kitEvents.values()) {
      if (sharer === effectiveSharerId) {
        uniqueReferrals += 1;
      }
    }
    if (uniqueReferrals >= KIT_REFERRAL_TARGET) {
      inMemoryStore.unlocks.add(
        `${liveRecord.id}:${effectiveSharerId}:qr_pdf_export`,
      );
    }
  }

  const percentile = computePercentileFromHistogram(
    liveRecord.scoreHistogram,
    parsed.scorePct,
  );

  const referralProgress = rawRef
    ? await getReferralProgress(liveRecord.id, rawRef)
    : null;

  return {
    attemptCount: liveRecord.attemptCount,
    percentileRank: percentile.percentileRank,
    topPercent: percentile.topPercent,
    referralProgress,
  };
}

export interface RequestVaultPublishResult {
  slug: string;
  visibility: "vault_public";
  piiRedactionsCount: number;
  reward: VaultPublishRewardResult;
}

export async function requestVaultPublish(
  slug: string,
  input: unknown,
  ownerUserId: string | null,
): Promise<RequestVaultPublishResult> {
  if (!KIT_SLUG_REGEX.test(slug)) {
    throw new KitServiceError("INVALID_SLUG", 400);
  }

  const parsed = publishVaultRequestSchema.parse(input);
  const record = await fetchKitRecordBySlug(slug);
  if (!record) {
    throw new KitServiceError("KIT_NOT_FOUND", 404);
  }

  if (record.isFeaturedSample) {
    throw new KitServiceError("FORBIDDEN", 403);
  }

  if (isSupabaseServerConfigured()) {
    if (!ownerUserId || record.ownerUserId !== ownerUserId) {
      throw new KitServiceError("FORBIDDEN", 403);
    }
  } else if (record.ownerUserId && record.ownerUserId !== ownerUserId) {
    throw new KitServiceError("FORBIDDEN", 403);
  }

  const moderation = evaluateVaultModerationGate(record);
  if (!moderation.approved) {
    throw new KitServiceError(
      "VAULT_QUALITY_GATE_FAILED",
      422,
      "VAULT_QUALITY_GATE_FAILED",
      moderation.reasons,
    );
  }

  const isFirstVaultPublish = record.visibility !== "vault_public";
  const nowIso = new Date().toISOString();
  let persisted = false;

  if (isSupabaseServerConfigured()) {
    const db = getDbClient();
    if (!db) {
      throw new KitServiceError("STORAGE_UNAVAILABLE", 503);
    }

    const { error } = await db
      .from("course_kits")
      .update({
        visibility: "vault_public",
        school_slug: parsed.schoolSlug,
        course_code: parsed.courseCode,
        handout_nights: moderation.scrubbedHandoutNights,
        study_pack: moderation.scrubbedStudyPack,
        verified_formula_count: moderation.verifiedFormulaCount,
        updated_at: nowIso,
      })
      .eq("id", record.id)
      .eq("owner_user_id", ownerUserId);

    if (error) {
      if (!isMissingSchemaError(error)) {
        console.error("[KitService] requestVaultPublish update failed", error);
        throw new KitServiceError("VAULT_PUBLISH_FAILED", 500);
      }
    } else {
      persisted = true;
    }
  }

  if (!persisted) {
    let liveRecord = inMemoryStore.kitsBySlug.get(slug);
    if (!liveRecord) {
      liveRecord = cloneKitRecord(record);
      inMemoryStore.kitsBySlug.set(slug, liveRecord);
      inMemoryStore.slugById.set(liveRecord.id, slug);
    }

    if (liveRecord.ownerUserId && liveRecord.ownerUserId !== ownerUserId) {
      throw new KitServiceError("FORBIDDEN", 403);
    }

    liveRecord.visibility = "vault_public";
    liveRecord.schoolSlug = parsed.schoolSlug;
    liveRecord.courseCode = parsed.courseCode;
    liveRecord.handoutNights = moderation.scrubbedHandoutNights;
    liveRecord.studyPack = moderation.scrubbedStudyPack;
    liveRecord.verifiedFormulaCount = moderation.verifiedFormulaCount;
    liveRecord.updatedAt = nowIso;
  }

  let reward: VaultPublishRewardResult = {
    bonusGranted: false,
    rewardsUsedInWindow: 0,
    maxRewardsPerWindow: MAX_VAULT_REWARDS_PER_30_DAYS,
  };

  if (ownerUserId) {
    const claimResult = await claimVaultPublishReward(ownerUserId, record.id);
    if (isFirstVaultPublish) {
      reward = claimResult;
      if (reward.bonusGranted) {
        await invalidateUserQuotaLedgerCache(ownerUserId);
      }
    } else {
      reward = {
        ...claimResult,
        bonusGranted: false,
      };
    }
  }

  return {
    slug,
    visibility: "vault_public",
    piiRedactionsCount: moderation.piiRedactionsCount,
    reward,
  };
}
