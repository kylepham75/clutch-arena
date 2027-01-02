import {
  preExtractedIngestionSchema,
  type IngestionOptions,
  type ParsedDocument,
  type SourceBlock,
} from "@/lib/schemas/ingestion";
import { normalizePdfMathSymbols } from "@/lib/notes/pdf-symbol-normalizer";
import {
  computeDocumentContentHash,
  deduplicateAnimationSlides,
} from "./content-hash";
import { IngestionError } from "./errors";
import {
  MAX_EXTRACTED_CHARACTERS,
  MAX_MULTI_PDF_PAGES,
  MAX_PDF_PAGES,
  MAX_PRE_EXTRACTED_JSON_BYTES,
} from "./limits";

/**
 * Checks whether a Request uses an exact `application/json` media type
 * (case-insensitive, ignoring charset/parameters).
 */
export function isJsonContentType(request: Request): boolean {
  const raw = request.headers.get("content-type") || "";
  const mediaType = raw.toLowerCase().split(";")[0]?.trim() ?? "";
  return mediaType === "application/json";
}

/**
 * Reads a bounded UTF-8 JSON body with upfront Content-Length check,
 * streaming byte-counter enforcement, and proper abort/lock cleanup.
 */
export async function readBoundedJson(
  request: Request,
  maxBytes: number = MAX_PRE_EXTRACTED_JSON_BYTES,
  signal: AbortSignal,
): Promise<unknown> {
  const contentLengthHeader = request.headers.get("content-length");
  if (contentLengthHeader) {
    const contentLength = Number(contentLengthHeader);
    if (Number.isFinite(contentLength) && contentLength > maxBytes) {
      throw new IngestionError(
        "REQUEST_TOO_LARGE",
        `Request payload exceeds the ${Math.round(maxBytes / (1024 * 1024))} MB limit.`,
        413,
      );
    }
  }

  let buffer: Buffer;
  if (!request.body) {
    const ab = await request.arrayBuffer();
    if (ab.byteLength > maxBytes) {
      throw new IngestionError(
        "REQUEST_TOO_LARGE",
        `Request payload exceeds the ${Math.round(maxBytes / (1024 * 1024))} MB limit.`,
        413,
      );
    }
    buffer = Buffer.from(ab);
  } else {
    const reader = request.body.getReader();
    const abort = () => {
      void reader.cancel().catch(() => {});
    };
    signal.addEventListener("abort", abort, { once: true });

    const chunks: Uint8Array[] = [];
    let length = 0;
    try {
      while (true) {
        signal.throwIfAborted();
        const { value, done } = await reader.read();
        if (done) break;
        length += value.byteLength;
        if (length > maxBytes) {
          await reader.cancel().catch(() => {});
          throw new IngestionError(
            "REQUEST_TOO_LARGE",
            `Request payload exceeds the ${Math.round(maxBytes / (1024 * 1024))} MB limit.`,
            413,
          );
        }
        chunks.push(value);
      }
      signal.throwIfAborted();
    } finally {
      signal.removeEventListener("abort", abort);
      reader.releaseLock();
    }

    buffer = Buffer.concat(chunks);
  }

  const text = new TextDecoder("utf-8", { fatal: false }).decode(buffer);
  if (!text.trim()) {
    throw new IngestionError("INVALID_JSON", "Request JSON body is empty.", 400);
  }

  try {
    return JSON.parse(text);
  } catch {
    throw new IngestionError(
      "INVALID_JSON",
      "Request body must be valid JSON.",
      400,
    );
  }
}

function sanitizeFileName(raw: string): string {
  const base = raw
    .split(/[\\/]/)
    .at(-1)
    ?.replace(/[\x00-\x1f\x7f]/g, "")
    .trim();
  const cleaned = (base || "slides.pdf").slice(0, 200);
  return cleaned || "slides.pdf";
}

function sanitizeInlineLabel(raw: string): string {
  return raw.replace(/[\x00-\x1f\x7f]/g, " ").trim().slice(0, 80) || "Slide";
}

function normalizeSourceBlock(block: SourceBlock): SourceBlock | null {
  const cleanText = normalizePdfMathSymbols(block.text).trim();
  if (!cleanText) return null;

  const cleanId = block.id.replace(/[\x00-\x1f\x7f]/g, "").trim();
  if (!cleanId) return null;

  return {
    id: cleanId,
    label: sanitizeInlineLabel(block.label),
    text: cleanText,
  };
}

/**
 * Validates and converts a browser-extracted JSON slide payload into a server
 * `ParsedDocument`, enforcing page caps, character caps (including id/label
 * overhead against prompt amplification), and deterministic content hashing.
 *
 * NOTE: Client-supplied `fileSha256` is NEVER verified by the server and MUST
 * be treated as unverified (`fileSha256Verified: false`) by callers.
 */
export function buildParsedDocumentFromPreExtracted(
  payload: unknown,
  opts: { isMulti: boolean },
): {
  document: ParsedDocument;
  options: IngestionOptions;
  fileCount: number;
} {
  const parsedResult = preExtractedIngestionSchema.safeParse(payload);
  if (!parsedResult.success) {
    const hasPastExamTooManyPages = parsedResult.error.issues.some(
      (issue) =>
        issue.code === "too_big" &&
        issue.path.length === 1 &&
        issue.path[0] === "pastExamSources",
    );
    if (hasPastExamTooManyPages) {
      throw new IngestionError(
        "TOO_MANY_PAGES",
        `Upload at most ${MAX_PDF_PAGES} past exam slides/pages at a time.`,
        413,
      );
    }
    throw new IngestionError(
      "INVALID_PAYLOAD",
      "Pre-extracted slide payload is invalid. Verify source blocks, options, and size limits.",
      400,
    );
  }

  const parsed = parsedResult.data;
  const maxPages = opts.isMulti ? MAX_MULTI_PDF_PAGES : MAX_PDF_PAGES;
  const maxChars = opts.isMulti
    ? Math.floor(MAX_EXTRACTED_CHARACTERS * 1.5)
    : MAX_EXTRACTED_CHARACTERS;

  if (parsed.sources.length > maxPages) {
    throw new IngestionError(
      "TOO_MANY_PAGES",
      `Upload at most ${maxPages} slides/pages at a time.`,
      413,
    );
  }

  if (typeof parsed.pageCount === "number" && parsed.pageCount > maxPages) {
    throw new IngestionError(
      "TOO_MANY_PAGES",
      `Upload at most ${maxPages} slides/pages at a time.`,
      413,
    );
  }

  const normalizedSources: SourceBlock[] = [];
  let totalCharsWithOverhead = 0;

  for (const block of parsed.sources) {
    const normalized = normalizeSourceBlock(block);
    if (!normalized) continue;

    totalCharsWithOverhead +=
      normalized.id.length + normalized.label.length + normalized.text.length;
    if (totalCharsWithOverhead > maxChars) {
      throw new IngestionError(
        "TOO_MUCH_TEXT",
        `The document exceeds ${maxChars.toLocaleString()} characters. Split it by chapter.`,
        413,
      );
    }

    normalizedSources.push(normalized);
  }

  if (totalCharsWithOverhead < 40 || normalizedSources.length === 0) {
    throw new IngestionError(
      "INSUFFICIENT_TEXT",
      "The document needs at least 40 characters of readable study material.",
      422,
    );
  }

  const normalizedPastExamSources: SourceBlock[] = [];
  if (parsed.pastExamSources) {
    for (const block of parsed.pastExamSources) {
      const normalized = normalizeSourceBlock(block);
      if (!normalized) continue;

      if (normalizedPastExamSources.length >= MAX_PDF_PAGES) {
        throw new IngestionError(
          "TOO_MANY_PAGES",
          `Upload at most ${MAX_PDF_PAGES} past exam slides/pages at a time.`,
          413,
        );
      }

      totalCharsWithOverhead +=
        normalized.id.length + normalized.label.length + normalized.text.length;
      if (totalCharsWithOverhead > maxChars) {
        throw new IngestionError(
          "TOO_MUCH_TEXT",
          `The document exceeds ${maxChars.toLocaleString()} characters. Split it by chapter.`,
          413,
        );
      }

      normalizedPastExamSources.push(normalized);
    }
  }

  const warnings = parsed.warnings
    .map((w) => w.replace(/[\x00-\x1f\x7f]/g, " ").trim())
    .filter(Boolean);

  let finalSources = normalizedSources;
  let dedupedSlideCount: number | undefined;

  // Deduplicate incremental animation slides only for single-file decks.
  // Multi-file bundles deduplicate per file in the client before concatenation
  // so File A's last slide is never dropped against File B's title slide.
  if (
    !opts.isMulti &&
    (parsed.format === "pdf" || parsed.format === "pptx") &&
    normalizedSources.length > 1
  ) {
    const dedupeResult = deduplicateAnimationSlides(normalizedSources);
    finalSources = dedupeResult.sources;
    if (dedupeResult.droppedCount > 0) {
      dedupedSlideCount = dedupeResult.droppedCount;
      warnings.push(
        `Deduplicated ${dedupeResult.droppedCount} incremental animation slide(s).`,
      );
    }
  }

  const characterCount = finalSources.reduce((sum, s) => sum + s.text.length, 0);
  if (characterCount < 40) {
    throw new IngestionError(
      "INSUFFICIENT_TEXT",
      "The document needs at least 40 characters of readable study material.",
      422,
    );
  }

  const pageCount =
    parsed.pageCount !== undefined
      ? parsed.pageCount
      : parsed.format === "pdf" || parsed.format === "pptx"
        ? finalSources.length
        : null;

  const contentHash = computeDocumentContentHash({
    sources: finalSources,
    pageCount,
  });

  const document: ParsedDocument = {
    fileName: sanitizeFileName(parsed.fileName),
    format: parsed.format,
    sources: finalSources,
    ...(normalizedPastExamSources.length > 0
      ? { pastExamSources: normalizedPastExamSources }
      : {}),
    characterCount,
    pageCount,
    warnings: Array.from(new Set(warnings)),
    contentHash,
    ...(parsed.fileSha256 && !opts.isMulti ? { fileSha256: parsed.fileSha256 } : {}),
    ...(dedupedSlideCount ? { dedupedSlideCount } : {}),
  };

  const options: IngestionOptions = opts.isMulti
    ? { ...parsed.options, multiFile: true }
    : parsed.options;

  return {
    document,
    options,
    fileCount: parsed.fileCount,
  };
}
