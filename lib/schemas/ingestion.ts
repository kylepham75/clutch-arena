import { z } from "zod";
import {
  MAX_EXTRACTED_CHARACTERS,
  MAX_MULTI_PDF_PAGES,
} from "@/lib/ingestion/limits";
import { isPrototypePollutionKey, type StudyPack } from "./question";

export const examStylePresetSchema = z.enum([
  "calculation_heavy",
  "conceptual_traps",
  "balanced_mixed",
]);
export type ExamStylePreset = z.infer<typeof examStylePresetSchema>;

export const ingestionOptionsSchema = z
  .object({
    operation: z.enum(["preview", "generate"]).default("generate"),
    mode: z.enum(["exact", "variants"]).default("variants"),
    questionCount: z.number().int().min(1).max(35).default(15),
    language: z.enum(["en", "vi"]).default("en"),
    focus: z.string().trim().max(1000).default(""),
    multiFile: z.boolean().optional(),
    tier: z.string().optional(),
    rescanPages: z.array(z.number().int().min(1).max(150)).max(150).optional(),
    courseId: z.string().trim().max(120).optional(),
    nightIndex: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional(),
    examStylePreset: examStylePresetSchema.optional(),
  })
  .strict();
export type IngestionOptions = z.infer<typeof ingestionOptionsSchema>;

export const sourceBlockSchema = z
  .object({
    id: z
      .string()
      .trim()
      .min(1)
      .max(120)
      .refine((id) => !isPrototypePollutionKey(id), {
        message: "Invalid source block identifier.",
      }),
    label: z.string().trim().min(1).max(80),
    text: z.string().max(Math.floor(MAX_EXTRACTED_CHARACTERS * 1.5)),
  })
  .strict();

export const preExtractedIngestionSchema = z
  .object({
    fileName: z.string().trim().min(1).max(255),
    format: z.enum(["pdf", "pptx", "txt", "mixed"]).default("pdf"),
    fileCount: z.number().int().min(1).max(12).default(1),
    sources: z.array(sourceBlockSchema).min(1).max(MAX_MULTI_PDF_PAGES),
    pastExamSources: z.array(sourceBlockSchema).max(150).optional(),
    pageCount: z.number().int().min(1).max(MAX_MULTI_PDF_PAGES).nullable().optional(),
    warnings: z.array(z.string().max(300)).max(20).default([]),
    fileSha256: z
      .string()
      .regex(/^[a-f0-9]{64}$/i)
      .transform((value) => value.toLowerCase())
      .optional(),
    options: ingestionOptionsSchema.default({
      operation: "generate",
      mode: "variants",
      questionCount: 15,
      language: "en",
      focus: "",
    }),
  })
  .strict();

export type PreExtractedIngestionPayload = z.infer<typeof preExtractedIngestionSchema>;
export type SourceBlock = { id: string; label: string; text: string };

export type PageVisionMode = "native" | "equation_crop" | "full_page";
export type PageVisionReason =
  | "low_text"
  | "single_image_area"
  | "combined_image_area"
  | "math_image_detected";
export type PageVisionInfo = {
  page: number;
  flagged: boolean;
  reasons: PageVisionReason[];
  processed: boolean;
  mode: PageVisionMode;
  cached: boolean;
  lowConfidence: boolean;
  costUsd: number;
};

export type ParsedDocument = {
  fileName: string;
  format: "pdf" | "docx" | "txt" | "pptx" | "mixed";
  sources: SourceBlock[];
  pastExamSources?: SourceBlock[];
  characterCount: number;
  pageCount: number | null;
  warnings: string[];
  contentHash?: string;
  fileSha256?: string;
  imageHashes?: string[];
  dedupedSlideCount?: number;
  visionBanner?: string | null;
  lowConfidenceSourceIds?: string[];
  pageVisionStatus?: Record<string, PageVisionInfo>;
  ocrEquations?: Array<{
    slide: number;
    raw: string;
    latex: string;
    origin: "ocr";
    confidence: number;
    mediaPath?: string;
  }>;
};
export type SourceReference = {
  sourceId: string;
  label: string;
  excerpt: string;
};
export type GenerationResult = {
  pack: StudyPack;
  sourceKind: "testbank" | "lecture" | "mixed";
  references: Record<string, SourceReference>;
  warnings: string[];
  usage: {
    inputTokens: number | null;
    outputTokens: number | null;
    totalTokens: number | null;
  };
  pipelineVersion?: string;
  servedModel?: string | null;
  costUsd?: number;
  evalMetrics?: {
    generatedCount: number;
    droppedCount: number;
    verifierEvaluatedCount: number;
    verifierDisagreementCount: number;
    financeSolverEvaluatedCount: number;
    financeSolverMismatchCount: number;
  };
};
