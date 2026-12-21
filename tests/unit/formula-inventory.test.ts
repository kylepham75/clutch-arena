import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { generateObject, type LanguageModel } from "ai";
import {
  buildFormulaInventory,
  normalizeInventoryFormulaKey,
  cleanLatexEquation,
  convertUnicodeMath,
  isNumericPluginOrScalarAssignment,
  isNontrivialFormula,
  parseSlideNumber,
  chunkSlideSources,
  DEFAULT_EXTRACTION_CHUNK_SIZE,
  EXTRACTION_SYSTEM_PROMPT,
  buildChunkExtractionPrompt,
  extractChunkedSlideInventory,
  mergeFormulaLedger,
  buildMergedFormulaLedger,
  isFormulaGroundedOnSlide,
  extractTextFormulas,
  type FormulaInventoryItem,
  classifyFormulaCandidate,
  adjudicateFormulaCandidates,
  getAcceptedFormulasForSlides,
  extractSymbolsFromLatex,
  areFormulasEquivalentVariants,
  getFormulaQualityScore,
  formulaCandidateSchema,
  acceptedFormulaSchema,
  symbolBindingSchema,
} from "@/lib/notes/formula-inventory";
import { normalizePdfArrowSymbols } from "@/lib/ingestion/parse-pdf";
import { parseSlideDeck } from "@/lib/notes/parse-slides";
import type { SourceBlock } from "@/lib/schemas/ingestion";
import type {
  OcrTranscribedEquation,
  OmmlTranscribedEquation,
} from "@/lib/ingestion/parse-pptx";
import {
  extractionSchema,
  type ExtractedFormulaItem,
  type ExtractedSlideClaim,
} from "@/lib/schemas/notes";

vi.mock("ai", async (importOriginal) => {
  const actual = await importOriginal<typeof import("ai")>();
  return {
    ...actual,
    generateObject: vi.fn(),
  };
});

vi.mock("@/lib/ingestion/parse-pdf", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/lib/ingestion/parse-pdf")>();
  return {
    ...actual,
    parsePdf: vi.fn().mockResolvedValue({
      pageCount: 2,
      sources: [
        {
          id: "page-1",
          label: "Page 1",
          text: "Net Working Capital = Current Assets - Current Liabilities\nThis is sufficient text to meet the minimum character threshold.",
        },
        {
          id: "page-2",
          label: "Page 2",
          text: "P₀ = D₁ / (R − g)\nThis is sufficient text to meet the minimum character threshold.",
        },
      ],
      warnings: [],
    }),
  };
});

vi.mock("@/lib/ingestion/parse-pptx", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/lib/ingestion/parse-pptx")>();
  return {
    ...actual,
    parsePptx: vi.fn().mockResolvedValue({
      pageCount: 3,
      warnings: [],
      sources: [
        {
          id: "slide-1",
          label: "Slide 1",
          text: "Slide 1 with OMML equation: $P_0 = \\frac{D_1}{R - g}$\nThis meets minimum character count requirements.",
        },
        {
          id: "slide-2",
          label: "Slide 2",
          text: "Slide 2 with OCR equation: $NPV = \\sum \\frac{CF_t}{(1+r)^t}$\nThis meets minimum character count requirements.",
        },
        {
          id: "slide-3",
          label: "Slide 3",
          text: "Net Working Capital = Current Assets - Current Liabilities\nThis meets minimum character count requirements.",
        },
      ],
      ommlEquations: [
        {
          slide: 1,
          raw: "P_0 = D_1 / (R - g)",
          latex: "P_0 = \\frac{D_1}{R - g}",
          origin: "omml",
        },
      ],
      ocrEquations: [
        {
          slide: 2,
          raw: "NPV = sum CF_t / (1+r)^t",
          latex: "NPV = \\sum \\frac{CF_t}{(1+r)^t}",
          origin: "ocr",
          confidence: 0.92,
        },
      ],
    }),
  };
});

describe("normalizeInventoryFormulaKey", () => {
  it("strips whitespace and dollar signs", () => {
    const raw = "  $ P_0 = D_1 / (R - g) $  ";
    expect(normalizeInventoryFormulaKey(raw)).toBe("P_0=D_1/(R-g)");
  });

  it("strips font wrappers: text, mathrm, mathbf, boldsymbol", () => {
    const tex =
      "\\mathbf{P}_0 = \\frac{\\mathbf{D}_1}{\\mathrm{R} - \\boldsymbol{g}}";
    expect(normalizeInventoryFormulaKey(tex)).toBe("P_0=\\frac{D_1}{R-g}");
  });

  it("strips \\left and \\right delimiters", () => {
    const tex =
      "\\left( P_0 \\right) = \\left( \\frac{D_1}{R - g} \\right)";
    expect(normalizeInventoryFormulaKey(tex)).toBe("P_0=\\frac{D_1}{R-g}");
  });

  it("strips single-char braces {x} -> x while preserving multi-char braces", () => {
    const tex = "P_{0} = \\frac{D_{1}}{R - g}";
    expect(normalizeInventoryFormulaKey(tex)).toBe("P_0=\\frac{D_1}{R-g}");
  });

  it("strips outer parens on LHS and RHS", () => {
    const tex = "(P_0) = (D_1 / (R - g))";
    expect(normalizeInventoryFormulaKey(tex)).toBe("P_0=D_1/(R-g)");
  });

  it("preserves math operators ^, _, /, +, -, \\frac, \\sum, \\sqrt, \\prod", () => {
    const tex = "\\sigma^2 = \\frac{1}{N} \\sum_{i=1}^N (X_i - \\mu)^2 + c";
    const key = normalizeInventoryFormulaKey(tex);
    expect(key).toContain("^2");
    expect(key).toContain("\\frac");
    expect(key).toContain("\\sum_{i=1}^N");
    expect(key).toContain("+");
    expect(key).toContain("-");
  });

  it("equates different representations of the same formula", () => {
    const rep1 = "$P_0 = \\frac{D_1}{R - g}$";
    const rep2 =
      "\\mathbf{P}_{0} = \\left( \\frac{\\mathbf{D}_{1}}{R - g} \\right)";
    expect(normalizeInventoryFormulaKey(rep1)).toBe(
      normalizeInventoryFormulaKey(rep2),
    );
  });
});

describe("convertUnicodeMath", () => {
  it("converts Unicode subscripts and superscripts", () => {
    const input = "P₀ = D₁ / (1 + r)¹ + P₁ / (1 + r)¹";
    const converted = convertUnicodeMath(input);
    expect(converted).toBe("P_0 = D_1 / (1 + r)^1 + P_1 / (1 + r)^1");
  });

  it("converts Unicode Greek letters and symbols", () => {
    const input = "σ² = ∑ Pᵢ × (Rᵢ − E[R])²";
    const converted = convertUnicodeMath(input);
    expect(converted).toContain("\\sigma^2");
    expect(converted).toContain("\\sum");
    expect(converted).toContain("\\times");
    expect(converted).toContain("-");
  });
});

describe("isNumericPluginOrScalarAssignment", () => {
  it("detects pure numeric lines starting with '='", () => {
    expect(
      isNumericPluginOrScalarAssignment("= 2.50 / (0.10 - 0.05) = $50"),
    ).toBe(true);
    expect(isNumericPluginOrScalarAssignment("= 100 / 0.10 = 1000")).toBe(true);
  });

  it("detects trivial scalar assignments", () => {
    expect(isNumericPluginOrScalarAssignment("t = 1")).toBe(true);
    expect(isNumericPluginOrScalarAssignment("r = 10%")).toBe(true);
    expect(isNumericPluginOrScalarAssignment("P = $50")).toBe(true);
    expect(isNumericPluginOrScalarAssignment("n = 5")).toBe(true);
  });

  it("keeps formulas with symbolic expressions on RHS", () => {
    expect(isNumericPluginOrScalarAssignment("P_0 = D_1 / (R - g)")).toBe(
      false,
    );
    expect(
      isNumericPluginOrScalarAssignment(
        "Net Working Capital = Current Assets - Current Liabilities",
      ),
    ).toBe(false);
    expect(
      isNumericPluginOrScalarAssignment(
        "Inventory Period = 365 / Inventory Turnover",
      ),
    ).toBe(false);
  });
});

describe("parseSlideNumber", () => {
  it("parses slide number from id or label", () => {
    expect(
      parseSlideNumber({ id: "slide-5", label: "Slide 5", text: "" }, 0),
    ).toBe(5);
    expect(
      parseSlideNumber({ id: "page_12", label: "Page 12", text: "" }, 0),
    ).toBe(12);
    expect(
      parseSlideNumber({ id: "custom", label: "Slide 8", text: "" }, 0),
    ).toBe(8);
    expect(
      parseSlideNumber({ id: "custom", label: "Intro", text: "" }, 3),
    ).toBe(4);
  });
});

describe("buildFormulaInventory", () => {
  it("assigns sequential deterministic IDs (F1, F2, F3) in slide order", () => {
    const sources: SourceBlock[] = [
      {
        id: "slide-3",
        label: "Slide 3",
        text: "P_0 = D_1 / (R - g)",
      },
      {
        id: "slide-1",
        label: "Slide 1",
        text: "Net Working Capital = Current Assets - Current Liabilities",
      },
      {
        id: "slide-2",
        label: "Slide 2",
        text: "g = Retention ratio × ROE",
      },
    ];

    const inventory = buildFormulaInventory(sources);
    expect(inventory).toHaveLength(3);

    // Sorted by slide ascending: 1, 2, 3
    expect(inventory[0].id).toBe("F1");
    expect(inventory[0].slide).toBe(1);
    expect(inventory[0].latex).toContain("Net Working Capital");

    expect(inventory[1].id).toBe("F2");
    expect(inventory[1].slide).toBe(2);
    expect(inventory[1].latex).toContain("Retention ratio");

    expect(inventory[2].id).toBe("F3");
    expect(inventory[2].slide).toBe(3);
    expect(inventory[2].latex).toContain("P_0");
  });

  it("preserves origin: 'omml' when ommlEquations match source text $...$", () => {
    const sources: SourceBlock[] = [
      {
        id: "slide-1",
        label: "Slide 1",
        text: "Dividend growth model: $P_0 = \\frac{D_1}{R - g}$",
      },
    ];
    const ommlEquations: OmmlTranscribedEquation[] = [
      {
        slide: 1,
        raw: "P_0 = D_1 / (R - g)",
        latex: "P_0 = \\frac{D_1}{R - g}",
        origin: "omml",
      },
    ];

    const inventory = buildFormulaInventory({ sources, ommlEquations });
    expect(inventory).toHaveLength(1);
    expect(inventory[0].id).toBe("F1");
    expect(inventory[0].origin).toBe("omml");
    expect(inventory[0].raw).toBe("P_0 = D_1 / (R - g)");
    expect(inventory[0].latex).toBe("P_0 = \\frac{D_1}{R - g}");
  });

  it("filters out trivial non-formula single tokens in OMML", () => {
    const sources: SourceBlock[] = [
      {
        id: "slide-1",
        label: "Slide 1",
        text: "Slide content",
      },
    ];
    const ommlEquations: OmmlTranscribedEquation[] = [
      {
        slide: 1,
        raw: "R",
        latex: "R",
        origin: "omml",
      },
      {
        slide: 1,
        raw: "g",
        latex: "g",
        origin: "omml",
      },
      {
        slide: 1,
        raw: "P_0 = D_1 / (R - g)",
        latex: "P_0 = \\frac{D_1}{R - g}",
        origin: "omml",
      },
    ];

    const inventory = buildFormulaInventory({ sources, ommlEquations });
    expect(inventory).toHaveLength(1);
    expect(inventory[0].latex).toBe("P_0 = \\frac{D_1}{R - g}");
  });

  it("preserves origin: 'ocr' and propagates confidence", () => {
    const sources: SourceBlock[] = [
      {
        id: "slide-2",
        label: "Slide 2",
        text: "Image equation: $NPV = \\sum_{t=1}^T \\frac{CF_t}{(1+r)^t} - CF_0$",
      },
    ];
    const ocrEquations: OcrTranscribedEquation[] = [
      {
        slide: 2,
        raw: "NPV = sum CF_t / (1+r)^t - CF_0",
        latex: "NPV = \\sum_{t=1}^T \\frac{CF_t}{(1+r)^t} - CF_0",
        origin: "ocr",
        confidence: 0.94,
      },
    ];

    const inventory = buildFormulaInventory({ sources, ocrEquations });
    expect(inventory).toHaveLength(1);
    expect(inventory[0].origin).toBe("ocr");
    expect(inventory[0].confidence).toBe(0.94);
    expect(inventory[0].slide).toBe(2);
  });

  it("extracts origin: 'text' from inline $...$ LaTeX", () => {
    const sources: SourceBlock[] = [
      {
        id: "slide-1",
        label: "Slide 1",
        text: "The CAPM equation is $R = R_f + \\beta \\times (R_M - R_f)$ for any asset.",
      },
    ];

    const inventory = buildFormulaInventory(sources);
    expect(inventory).toHaveLength(1);
    expect(inventory[0].origin).toBe("text");
    expect(inventory[0].latex).toContain("R_f + \\beta \\times (R_M - R_f)");
  });

  it("extracts plain-text formulas with Unicode subscripts, superscripts, and math symbols", () => {
    const sources: SourceBlock[] = [
      {
        id: "slide-1",
        label: "Slide 1",
        text: "Constant growth: P₀ = D₁ / (R − g)",
      },
      {
        id: "slide-2",
        label: "Slide 2",
        text: "Portfolio variance: σ² = ∑ Pᵢ × (Rᵢ − E[R])²",
      },
    ];

    const inventory = buildFormulaInventory(sources);
    expect(inventory).toHaveLength(2);

    expect(inventory[0].slide).toBe(1);
    expect(inventory[0].origin).toBe("text");
    expect(inventory[0].latex).toBe("P_0 = D_1 / (R - g)");

    expect(inventory[1].slide).toBe(2);
    expect(inventory[1].origin).toBe("text");
    expect(inventory[1].latex).toContain(
      "\\sigma^2 = \\sum P_i \\times (R_i - E[R])^2",
    );
  });

  it("extracts accounting and financial word equations", () => {
    const sources: SourceBlock[] = [
      {
        id: "slide-1",
        label: "Slide 1",
        text: "• Net Working Capital = Current Assets - Current Liabilities",
      },
      {
        id: "slide-2",
        label: "Slide 2",
        text: "• Sustainable growth rate: g = Retention ratio × ROE",
      },
    ];

    const inventory = buildFormulaInventory(sources);
    expect(inventory).toHaveLength(2);

    expect(inventory[0].latex).toBe(
      "\\text{Net Working Capital} = \\text{Current Assets} - \\text{Current Liabilities}",
    );
    expect(inventory[1].latex).toContain(
      "\\text{Retention ratio} \\times \\text{ROE}",
    );
  });

  it("captures taught formulas in exercise slides while ignoring numeric plug-ins and scalars", () => {
    const sources: SourceBlock[] = [
      {
        id: "slide-4",
        label: "Slide 4",
        text: [
          "Exercise 1: Stock Price Calculation",
          "Use P_0 = D_1 / (R - g) to find price",
          "= 2.50 / (0.10 - 0.05) = $50",
          "t = 1",
          "r = 10%",
        ].join("\n"),
      },
    ];

    const inventory = buildFormulaInventory(sources);
    expect(inventory).toHaveLength(1);
    expect(inventory[0].id).toBe("F1");
    expect(inventory[0].slide).toBe(4);
    expect(inventory[0].raw).toBe("P_0 = D_1 / (R - g)");
    expect(inventory[0].latex).toBe("P_0 = D_1 / (R - g)");
  });

  it("strips trailing prose parentheticals while preserving math parentheses", () => {
    const sources: SourceBlock[] = [
      {
        id: "slide-1",
        label: "Slide 1",
        text: "P_0 = D_1 / (R - g) (assuming constant dividend growth)",
      },
    ];

    const inventory = buildFormulaInventory(sources);
    expect(inventory).toHaveLength(1);
    expect(inventory[0].latex).toBe("P_0 = D_1 / (R - g)");
    expect(inventory[0].latex).not.toContain("assuming");
  });

  it("deduplicates identical formulas within the same slide", () => {
    const sources: SourceBlock[] = [
      {
        id: "slide-1",
        label: "Slide 1",
        text: [
          "Constant growth model: P_0 = D_1 / (R - g)",
          "Recall that P_0 = D_1 / (R - g)",
          "Use P_0 = D_1 / (R - g) for valuation",
        ].join("\n"),
      },
    ];

    const inventory = buildFormulaInventory(sources);
    expect(inventory).toHaveLength(1);
    expect(inventory[0].id).toBe("F1");
  });
});

describe("parseSlideDeck end-to-end integration", () => {
  it("populates formulaInventory on PDF decks", async () => {
    const file = new File(
      [
        "%PDF-1.4\n1 0 obj\n<<\n/Type /Catalog\n>>\nendobj\ntrailer\n<<\n/Root 1 0 R\n>>\n%%EOF",
      ],
      "lecture.pdf",
      { type: "application/pdf" },
    );

    const result = await parseSlideDeck(file);
    expect(result.formulaInventory).toBeDefined();
    expect(result.formulaInventory).toHaveLength(2);
    expect(result.formulaInventory[0].id).toBe("F1");
    expect(result.formulaInventory[0].slide).toBe(1);
    expect(result.formulaInventory[0].origin).toBe("text");
    expect(result.formulaInventory[1].id).toBe("F2");
    expect(result.formulaInventory[1].slide).toBe(2);
    expect(result.formulaInventory[1].origin).toBe("text");
  });

  it("populates formulaInventory on PPTX decks with OMML, OCR, and text formulas", async () => {
    const file = new File([new Uint8Array(200)], "lecture.pptx", {
      type: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    });

    const result = await parseSlideDeck(file);
    expect(result.formulaInventory).toBeDefined();
    expect(result.formulaInventory).toHaveLength(3);

    // Slide 1 has OMML
    expect(result.formulaInventory[0].id).toBe("F1");
    expect(result.formulaInventory[0].slide).toBe(1);
    expect(result.formulaInventory[0].origin).toBe("omml");

    // Slide 2 has OCR
    expect(result.formulaInventory[1].id).toBe("F2");
    expect(result.formulaInventory[1].slide).toBe(2);
    expect(result.formulaInventory[1].origin).toBe("ocr");
    expect(result.formulaInventory[1].confidence).toBe(0.92);

    // Slide 3 has text
    expect(result.formulaInventory[2].id).toBe("F3");
    expect(result.formulaInventory[2].slide).toBe(3);
    expect(result.formulaInventory[2].origin).toBe("text");
  });
});

describe("Stage 3.2: Chunked Extraction Pass & Merged Formula Ledger", () => {
  describe("chunkSlideSources", () => {
    it("splits 20 slides into 3 chunks of [8, 8, 4] sorted by 1-based slide number", () => {
      const shuffledNumbers = [
        14, 2, 7, 19, 1, 20, 8, 12, 5, 16, 3, 10, 15, 6, 18, 4, 11, 9, 17, 13,
      ];
      const sources: SourceBlock[] = shuffledNumbers.map((num) => ({
        id: `slide-${num}`,
        label: `Slide ${num}`,
        text: `Slide ${num} content`,
      }));

      const chunks = chunkSlideSources(sources);
      expect(chunks).toHaveLength(3);
      expect(chunks[0]).toHaveLength(8);
      expect(chunks[1]).toHaveLength(8);
      expect(chunks[2]).toHaveLength(4);

      // Verify each chunk is strictly sorted by 1-based slide number
      expect(chunks[0].map((c) => c.slide)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
      expect(chunks[1].map((c) => c.slide)).toEqual([
        9, 10, 11, 12, 13, 14, 15, 16,
      ]);
      expect(chunks[2].map((c) => c.slide)).toEqual([17, 18, 19, 20]);
    });

    it("returns empty array when sources is empty", () => {
      expect(chunkSlideSources([])).toEqual([]);
    });

    it("supports custom chunkSize parameter", () => {
      const sources: SourceBlock[] = Array.from({ length: 11 }, (_, i) => ({
        id: `slide-${i + 1}`,
        label: `Slide ${i + 1}`,
        text: `Content ${i + 1}`,
      }));

      const chunks = chunkSlideSources(sources, 5);
      expect(chunks).toHaveLength(3);
      expect(chunks[0]).toHaveLength(5);
      expect(chunks[1]).toHaveLength(5);
      expect(chunks[2]).toHaveLength(1);
    });
  });

  describe("isFormulaGroundedOnSlide", () => {
    const slideText =
      "Constant growth valuation: P_0 = D_1 / (R - g)\nWhere P_0 is stock price today and ROE affects growth.";

    it("returns true when verbatim evidence quote is in slide text", () => {
      const item: ExtractedFormulaItem = {
        slide: 1,
        raw: "P_0 = D_1 / (R - g)",
        latex: "P_0 = \\frac{D_1}{R - g}",
        label: "Gordon Growth",
        variables: [],
        evidence: "Constant growth valuation: P_0 = D_1 / (R - g)",
        isExerciseOnly: false,
      };
      expect(isFormulaGroundedOnSlide(item, slideText)).toBe(true);
    });

    it("returns true when raw equation matches slide text", () => {
      const item: ExtractedFormulaItem = {
        slide: 1,
        raw: "P_0 = D_1 / (R - g)",
        latex: "P_0 = \\frac{D_1}{R - g}",
        label: "Gordon Growth",
        variables: [],
        evidence: "Arbitrary summary note",
        isExerciseOnly: false,
      };
      expect(isFormulaGroundedOnSlide(item, slideText)).toBe(true);
    });

    it("returns true when variable token matches slide text", () => {
      const item: ExtractedFormulaItem = {
        slide: 1,
        raw: "P = D / (R - g)",
        latex: "P = \\frac{D}{R - g}",
        label: "",
        variables: [{ symbol: "ROE", definition: "Return on equity" }],
        evidence: "Summary note",
        isExerciseOnly: false,
      };
      expect(isFormulaGroundedOnSlide(item, slideText)).toBe(true);
    });

    it("returns false for completely ungrounded formula", () => {
      const item: ExtractedFormulaItem = {
        slide: 1,
        raw: "WACC = (E/V)*Re + (D/V)*Rd*(1-Tc)",
        latex: "WACC = \\frac{E}{V} R_e + \\frac{D}{V} R_d (1 - T_c)",
        label: "WACC",
        variables: [{ symbol: "WACC", definition: "Weighted average cost of capital" }],
        evidence: "Weighted average cost of capital formula",
        isExerciseOnly: false,
      };
      expect(isFormulaGroundedOnSlide(item, slideText)).toBe(false);
    });

    it("returns false when slide text is empty", () => {
      const item: ExtractedFormulaItem = {
        slide: 1,
        raw: "P_0 = D_1 / (R - g)",
        latex: "P_0 = \\frac{D_1}{R - g}",
        label: "",
        variables: [],
        evidence: "P_0 = D_1 / (R - g)",
        isExerciseOnly: false,
      };
      expect(isFormulaGroundedOnSlide(item, "")).toBe(false);
    });
  });

  describe("buildChunkExtractionPrompt & EXTRACTION_SYSTEM_PROMPT", () => {
    it("formats slide chunk boundaries, numbers, and labels in prompt", () => {
      const chunk = [
        {
          slide: 1,
          source: { id: "s-1", label: "Intro", text: "Introduction to finance" },
        },
        {
          slide: 2,
          source: { id: "s-2", label: "Formulas", text: "P_0 = D_1 / (R - g)" },
        },
      ];

      const prompt = buildChunkExtractionPrompt(chunk);
      expect(prompt).toContain("CHUNK SLIDES: 1, 2");
      expect(prompt).toContain("=== SLIDE 1 [Intro] ===");
      expect(prompt).toContain("Introduction to finance");
      expect(prompt).toContain("=== SLIDE 2 [Formulas] ===");
      expect(prompt).toContain("P_0 = D_1 / (R - g)");
    });

    it("contains strict source grounding and clean LaTeX rules in system prompt", () => {
      expect(EXTRACTION_SYSTEM_PROMPT).toContain("STRICT SOURCE GROUNDING");
      expect(EXTRACTION_SYSTEM_PROMPT).toContain("Clean LaTeX representation WITHOUT surrounding dollar signs");
      expect(EXTRACTION_SYSTEM_PROMPT).toContain("DO NOT extract trivial numeric calculation steps or plug-in lines");
      expect(EXTRACTION_SYSTEM_PROMPT).toContain("isExerciseOnly");
    });
  });

  describe("extractChunkedSlideInventory", () => {
    it("calls generateObject once per 8-slide chunk with temperature: 0 and schema: extractionSchema, filters out numeric plug-in lines and out-of-chunk slide numbers, and aggregates formulas & claims", async () => {
      const mockModel = { id: "mock-model" } as unknown as LanguageModel;
      const sources: SourceBlock[] = Array.from({ length: 10 }, (_, i) => ({
        id: `slide-${i + 1}`,
        label: `Slide ${i + 1}`,
        text: `Slide ${i + 1} content text`,
      }));

      vi.mocked(generateObject)
        .mockReset()
        .mockResolvedValueOnce({
          object: {
            formulas: [
              // Valid formula on slide 2
              {
                slide: 2,
                raw: "P_0 = D_1 / (R - g)",
                latex: "P_0 = \\frac{D_1}{R - g}",
                label: "Constant Growth DGM",
                variables: [
                  { symbol: "P_0", definition: "Current stock price" },
                  { symbol: "D_1", definition: "Next dividend" },
                ],
                evidence: "Constant Growth DGM: P_0 = D_1 / (R - g)",
                isExerciseOnly: false,
              },
              // Valid formula with outer dollar signs on slide 3 -> outer $ stripped
              {
                slide: 3,
                raw: "g = b * ROE",
                latex: "$$g = b \\times \\text{ROE}$$",
                label: "Sustainable Growth",
                variables: [],
                evidence: "g = b * ROE",
                isExerciseOnly: false,
              },
              // Numeric plug-in line on slide 2 -> filtered out
              {
                slide: 2,
                raw: "= 2.50 / (0.10 - 0.05) = $50",
                latex: "= 2.50 / (0.10 - 0.05) = 50",
                label: "",
                variables: [],
                evidence: "Plug in numbers",
                isExerciseOnly: true,
              },
              // Trivial scalar assignment on slide 4 -> filtered out
              {
                slide: 4,
                raw: "t = 1",
                latex: "t = 1",
                label: "",
                variables: [],
                evidence: "Time t = 1",
                isExerciseOnly: true,
              },
              // Out-of-chunk slide formula (slide 15 not in chunk 1 [1..8]) -> filtered out
              {
                slide: 15,
                raw: "WACC = (E/V)*Re + (D/V)*Rd*(1-Tc)",
                latex: "WACC = \\frac{E}{V} R_e + \\frac{D}{V} R_d (1 - T_c)",
                label: "WACC",
                variables: [],
                evidence: "WACC formula",
                isExerciseOnly: false,
              },
            ],
            claims: [
              {
                slide: 1,
                topic: "Valuation Principle",
                claim: "Stock value equals PV of future dividends",
                evidence: "Stock value equals PV of future dividends",
              },
              // Out-of-chunk claim (slide 12 not in chunk 1) -> filtered out
              {
                slide: 12,
                topic: "Capital Structure",
                claim: "Irrelevant in perfect markets",
                evidence: "Modigliani-Miller theorem",
              },
            ],
          },
        } as any)
        .mockResolvedValueOnce({
          object: {
            formulas: [
              // Valid formula on slide 9 (in chunk 2 [9..10])
              {
                slide: 9,
                raw: "PV = C / r",
                latex: "PV = \\frac{C}{r}",
                label: "Perpetuity",
                variables: [{ symbol: "C", definition: "Cash flow" }],
                evidence: "Perpetuity formula: PV = C / r",
                isExerciseOnly: true,
              },
            ],
            claims: [
              {
                slide: 10,
                topic: "Perpetuity Assumption",
                claim: "Cash flows continue indefinitely",
                evidence: "Cash flows continue indefinitely",
              },
            ],
          },
        } as any);

      const result = await extractChunkedSlideInventory({
        sources,
        model: mockModel,
      });

      // 10 slides split into 2 chunks [8, 2] -> 2 generateObject calls
      expect(generateObject).toHaveBeenCalledTimes(2);
      expect(generateObject).toHaveBeenCalledWith(
        expect.objectContaining({
          model: mockModel,
          schema: extractionSchema,
          temperature: 0,
          system: EXTRACTION_SYSTEM_PROMPT,
        }),
      );

      expect(result.chunkCount).toBe(2);
      expect(result.formulas).toHaveLength(3);

      // Formulas sorted by slide ascending
      expect(result.formulas[0].slide).toBe(2);
      expect(result.formulas[0].latex).toBe("P_0 = \\frac{D_1}{R - g}");
      expect(result.formulas[0].label).toBe("Constant Growth DGM");

      expect(result.formulas[1].slide).toBe(3);
      expect(result.formulas[1].latex).toBe("g = b \\times \\text{ROE}");

      expect(result.formulas[2].slide).toBe(9);
      expect(result.formulas[2].latex).toBe("PV = \\frac{C}{r}");
      expect(result.formulas[2].isExerciseOnly).toBe(true);

      // Claims aggregated and sorted by slide ascending
      expect(result.claims).toHaveLength(2);
      expect(result.claims[0].slide).toBe(1);
      expect(result.claims[0].topic).toBe("Valuation Principle");
      expect(result.claims[1].slide).toBe(10);
      expect(result.claims[1].topic).toBe("Perpetuity Assumption");
    });

    it("returns empty result when sources is empty", async () => {
      const mockModel = { id: "mock-model" } as unknown as LanguageModel;
      const result = await extractChunkedSlideInventory({
        sources: [],
        model: mockModel,
      });
      expect(result).toEqual({ formulas: [], claims: [], chunkCount: 0 });
    });
  });

  describe("mergeFormulaLedger", () => {
    it("preserves deterministic omml/ocr/text entries' latex and origin, enriches them with label, variables, evidence, and isExerciseOnly from matching LLM extractions, appends novel grounded LLM formulas with origin: 'llm', rejects ungrounded LLM formulas whose evidence/tokens are absent from the slide, deduplicates across slides, and assigns sequential 'F1', 'F2', ... IDs", () => {
      const sources: SourceBlock[] = [
        {
          id: "slide-1",
          label: "Slide 1",
          text: "Slide 1: Valuation basics\nP_0 = D_1 / (R - g)\nWhere P_0 is stock price",
        },
        {
          id: "slide-2",
          label: "Slide 2",
          text: "Slide 2: Capital budgeting\nNPV = sum CF_t / (1+r)^t - CF_0",
        },
        {
          id: "slide-3",
          label: "Slide 3",
          text: "Slide 3: Sustainable growth rate: g = Retention ratio × ROE\nWhere ROE is return on equity.",
        },
        {
          id: "slide-4",
          label: "Slide 4",
          text: "Slide 4: Worked example using P_0 = D_1 / (R - g)",
        },
      ];

      const deterministicInventory: FormulaInventoryItem[] = [
        {
          id: "F1",
          slide: 1,
          raw: "P_0 = D_1 / (R - g)",
          latex: "P_0 = \\frac{D_1}{R - g}",
          origin: "omml",
        },
        {
          id: "F2",
          slide: 2,
          raw: "NPV = sum CF_t / (1+r)^t - CF_0",
          latex: "NPV = \\sum_{t=1}^T \\frac{CF_t}{(1+r)^t} - CF_0",
          origin: "ocr",
          confidence: 0.94,
        },
      ];

      const extractedFormulas: ExtractedFormulaItem[] = [
        // 1. Matches F1 (deterministic OMML): should enrich F1 without changing its origin or latex
        {
          slide: 1,
          raw: "P_0 = D_1 / (R - g)",
          latex: "P_0 = \\frac{D_1}{R - g}",
          label: "Gordon Growth Model",
          variables: [
            { symbol: "P_0", definition: "Current stock price" },
            { symbol: "D_1", definition: "Dividend next year" },
          ],
          evidence: "Slide 1: Valuation basics: P_0 = D_1 / (R - g)",
          isExerciseOnly: false,
        },
        // 2. Novel grounded formula on slide 3: should be appended with origin: "llm"
        {
          slide: 3,
          raw: "g = Retention ratio × ROE",
          latex: "g = \\text{Retention ratio} \\times \\text{ROE}",
          label: "Sustainable Growth Rate",
          variables: [{ symbol: "ROE", definition: "Return on equity" }],
          evidence: "Sustainable growth rate: g = Retention ratio × ROE",
          isExerciseOnly: false,
        },
        // 3. Ungrounded hallucinated formula on slide 1: absent from slide 1 text -> rejected!
        {
          slide: 1,
          raw: "C = S * N(d1) - K * e^(-rt) * N(d2)",
          latex: "C = S N(d_1) - K e^{-rt} N(d_2)",
          label: "Black-Scholes Model",
          variables: [{ symbol: "d_1", definition: "Delta factor" }],
          evidence: "European call option pricing formula",
          isExerciseOnly: false,
        },
        // 4. Duplicate formula on slide 4 (matches F1): should be deduplicated across slides
        {
          slide: 4,
          raw: "P_0 = D_1 / (R - g)",
          latex: "P_0 = \\frac{D_1}{R - g}",
          label: "Gordon Model Exercise",
          variables: [],
          evidence: "Worked example using P_0 = D_1 / (R - g)",
          isExerciseOnly: true,
        },
      ];

      const ledger = mergeFormulaLedger({
        deterministicInventory,
        extractedFormulas,
        sources,
      });

      // Expected ledger items:
      // F1: Gordon Growth Model (OMML, slide 1)
      // F2: NPV (OCR, slide 2)
      // F3: Sustainable Growth Rate (LLM, slide 3)
      // (Black-Scholes rejected, slide 4 duplicate merged/deduplicated)
      expect(ledger).toHaveLength(3);
      expect(ledger.map((e) => e.id)).toEqual(["F1", "F2", "F3"]);

      // Verify F1 properties
      expect(ledger[0].id).toBe("F1");
      expect(ledger[0].slide).toBe(1);
      expect(ledger[0].origin).toBe("omml");
      expect(ledger[0].latex).toBe("P_0 = \\frac{D_1}{R - g}");
      expect(ledger[0].raw).toBe("P_0 = D_1 / (R - g)");
      expect(ledger[0].label).toBe("Gordon Growth Model");
      expect(ledger[0].evidence).toBe(
        "Slide 1: Valuation basics: P_0 = D_1 / (R - g)",
      );
      expect(ledger[0].variables).toEqual([
        { symbol: "P_0", definition: "Current stock price" },
        { symbol: "D_1", definition: "Dividend next year" },
      ]);
      expect(ledger[0].isExerciseOnly).toBe(false);

      // Verify F2 properties
      expect(ledger[1].id).toBe("F2");
      expect(ledger[1].slide).toBe(2);
      expect(ledger[1].origin).toBe("ocr");
      expect(ledger[1].confidence).toBe(0.94);

      // Verify F3 properties (novel grounded LLM formula)
      expect(ledger[2].id).toBe("F3");
      expect(ledger[2].slide).toBe(3);
      expect(ledger[2].origin).toBe("llm");
      expect(ledger[2].latex).toBe(
        "g = \\text{Retention ratio} \\times \\text{ROE}",
      );
      expect(ledger[2].label).toBe("Sustainable Growth Rate");
      expect(ledger[2].variables).toEqual([
        { symbol: "ROE", definition: "Return on equity" },
      ]);

      // Verify ungrounded Black-Scholes formula is NOT in ledger
      const hasBlackScholes = ledger.some((entry) =>
        entry.latex.includes("N(d_1)"),
      );
      expect(hasBlackScholes).toBe(false);
    });
  });

  describe("buildMergedFormulaLedger", () => {
    it("integrates buildFormulaInventory + extractChunkedSlideInventory + mergeFormulaLedger end-to-end with model", async () => {
      const mockModel = { id: "test-model" } as unknown as LanguageModel;
      const sources: SourceBlock[] = [
        {
          id: "slide-1",
          label: "Slide 1",
          text: "Dividend valuation: $P_0 = \\frac{D_1}{R - g}$",
        },
        {
          id: "slide-2",
          label: "Slide 2",
          text: "WACC = (E/V)*Re + (D/V)*Rd*(1-Tc)\nFirm cost of capital calculation",
        },
      ];

      vi.mocked(generateObject)
        .mockReset()
        .mockResolvedValueOnce({
          object: {
            formulas: [
              {
                slide: 1,
                raw: "P_0 = D_1 / (R - g)",
                latex: "P_0 = \\frac{D_1}{R - g}",
                label: "Gordon Growth Model",
                variables: [{ symbol: "P_0", definition: "Stock price" }],
                evidence: "Dividend valuation: $P_0 = \\frac{D_1}{R - g}$",
                isExerciseOnly: false,
              },
              {
                slide: 2,
                raw: "WACC = (E/V)*Re + (D/V)*Rd*(1-Tc)",
                latex: "WACC = \\frac{E}{V} R_e + \\frac{D}{V} R_d (1 - T_c)",
                label: "WACC",
                variables: [{ symbol: "WACC", definition: "Cost of capital" }],
                evidence: "WACC = (E/V)*Re + (D/V)*Rd*(1-Tc)",
                isExerciseOnly: false,
              },
            ],
            claims: [
              {
                slide: 1,
                topic: "Valuation",
                claim: "Stock value depends on future dividends",
                evidence: "Dividend valuation",
              },
            ],
          },
        } as any);

      const result = await buildMergedFormulaLedger({
        sources,
        model: mockModel,
      });

      expect(result.chunkCount).toBe(1);
      expect(result.claims).toHaveLength(1);
      expect(result.ledger).toHaveLength(2);

      // Slide 1 formula was discovered deterministically by buildFormulaInventory (text),
      // then enriched with label & variables by LLM extraction pass
      expect(result.ledger[0].id).toBe("F1");
      expect(result.ledger[0].slide).toBe(1);
      expect(result.ledger[0].origin).toBe("text");
      expect(result.ledger[0].label).toBe("Gordon Growth Model");
      expect(result.ledger[0].variables).toEqual([
        { symbol: "P_0", definition: "Stock price" },
      ]);

      // Slide 2 formula was also extracted and merged
      expect(result.ledger[1].id).toBe("F2");
      expect(result.ledger[1].slide).toBe(2);
      expect(result.ledger[1].label).toBe("WACC");
    });

    it("falls back to deterministic inventory without calling model when model is not provided", async () => {
      const sources: SourceBlock[] = [
        {
          id: "slide-1",
          label: "Slide 1",
          text: "P_0 = D_1 / (R - g)",
        },
      ];

      vi.mocked(generateObject).mockReset();

      const result = await buildMergedFormulaLedger({ sources });
      expect(generateObject).not.toHaveBeenCalled();
      expect(result.chunkCount).toBe(0);
      expect(result.claims).toEqual([]);
      expect(result.ledger).toHaveLength(1);
      expect(result.ledger[0].id).toBe("F1");
      expect(result.ledger[0].origin).toBe("text");
      expect(result.ledger[0].latex).toBe("P_0 = D_1 / (R - g)");
    });
  });
});

describe("Regression Tests: Bug 2 & Bug 3 (normalizePdfArrowSymbols, extractTextFormulas arrow-only lines, convertUnicodeMath)", () => {
  describe("normalizePdfArrowSymbols", () => {
    it("maps Private Use Area Wingdings/Symbol arrow codepoints (\\uF0AD, \\uF0AF, \\uF0E1, \\uF0E2) to ↑ and ↓", () => {
      // \uF0AD, \uF0E1 -> ↑
      expect(normalizePdfArrowSymbols("\uF0AD")).toBe("↑");
      expect(normalizePdfArrowSymbols("\uF0E1")).toBe("↑");
      // \uF0AF, \uF0E2 -> ↓
      expect(normalizePdfArrowSymbols("\uF0AF")).toBe("↓");
      expect(normalizePdfArrowSymbols("\uF0E2")).toBe("↓");

      const rawPuaText =
        "Activities \uF0AD cash => \uF0AD Cash inflow; Activities \uF0AF cash => \uF0AF Cash outflow";
      const normalized = normalizePdfArrowSymbols(rawPuaText);
      expect(normalized).toBe(
        "Activities ↑ cash => ↑ Cash inflow; Activities ↓ cash => ↓ Cash outflow",
      );
    });

    it("maps horizontal arrow codepoints (\\uF0E0, \\uF0DF, \\uF0DC) to →, ←, ⇒", () => {
      expect(normalizePdfArrowSymbols("\uF0E0")).toBe("→");
      expect(normalizePdfArrowSymbols("\uF0DF")).toBe("←");
      expect(normalizePdfArrowSymbols("\uF0DC")).toBe("⇒");
    });
  });

  describe("extractTextFormulas arrow line handling", () => {
    it("does NOT split arrow-only lines ('Activities ↑ cash => ↑ Cash inflow') on the = inside => into broken formulas", () => {
      const arrowLine = "Activities ↑ cash => ↑ Cash inflow";
      const results = extractTextFormulas(arrowLine);

      // Should not extract anything because this is an arrow relation without standalone '='
      expect(results).toEqual([]);
    });

    it("does NOT extract broken '= >' formula when arrow lines are interspersed with real formulas", () => {
      const text = [
        "Operating Activities:",
        "Activities ↑ cash => ↑ Cash inflow",
        "Activities ↓ cash => ↓ Cash outflow",
        "Net Working Capital = Current Assets - Current Liabilities",
      ].join("\n");

      const results = extractTextFormulas(text);
      expect(results).toHaveLength(1);
      expect(results[0].raw).toBe(
        "Net Working Capital = Current Assets - Current Liabilities",
      );
      expect(results[0].latex).toBe(
        "\\text{Net Working Capital} = \\text{Current Assets} - \\text{Current Liabilities}",
      );

      // None of the extracted results should have broken '= >' or arrow LHS
      for (const res of results) {
        expect(res.raw).not.toContain("= >");
        expect(res.latex).not.toContain("= >");
        expect(res.raw).not.toContain("Activities ↑ cash");
      }
    });
  });

  describe("convertUnicodeMath arrow and implication conversions", () => {
    it("converts ↑, ↓, →, ←, => into \\uparrow, \\downarrow, \\rightarrow, \\leftarrow, \\implies", () => {
      const input = "Activities ↑ cash => ↑ Cash inflow";
      const converted = convertUnicodeMath(input);

      expect(converted).toContain("\\uparrow");
      expect(converted).toContain("\\implies");
      expect(converted).not.toContain("=>");
      expect(converted).not.toContain("↑");

      const arrowsInput = "A ↓ B → C ← D ⇒ E";
      const arrowsConverted = convertUnicodeMath(arrowsInput);

      expect(arrowsConverted).toContain("\\downarrow");
      expect(arrowsConverted).toContain("\\rightarrow");
      expect(arrowsConverted).toContain("\\leftarrow");
      expect(arrowsConverted).toContain("\\implies");
    });
  });
});

describe("Stage 1 Task 1.3: PUA Math Symbol Normalization, Dangling = Rejection, Numeric Plug-In & Prose Filtering", () => {
  describe("Dangling / Empty-Side Equations Rejection", () => {
    const danglingCases = [
      "T =",
      "S ==",
      "(Average of Independent, Identical Risks) =",
      "= 0.15",
      "= 0.12",
      "SD(Average of Independent, Identical Risks) =",
    ];

    it("rejects dangling equations in isNontrivialFormula", () => {
      for (const eq of danglingCases) {
        expect(isNontrivialFormula(eq)).toBe(false);
      }
    });

    it("classifies dangling equations as numeric plugin / invalid assignment in isNumericPluginOrScalarAssignment", () => {
      for (const eq of danglingCases) {
        expect(isNumericPluginOrScalarAssignment(eq)).toBe(true);
      }
    });

    it("returns empty string from cleanLatexEquation for dangling equations", () => {
      for (const eq of danglingCases) {
        expect(cleanLatexEquation(eq)).toBe("");
      }
    });

    it("rejects dangling equations in extractTextFormulas", () => {
      for (const eq of danglingCases) {
        const results = extractTextFormulas(eq);
        expect(results).toEqual([]);
      }

      // Also when embedded in multi-line text
      const multiLine = danglingCases.join("\n");
      expect(extractTextFormulas(multiLine)).toEqual([]);
    });

    it("filters out dangling equations in mergeFormulaLedger from both deterministic and LLM inputs", () => {
      const deterministicInventory: FormulaInventoryItem[] = [
        {
          id: "F1",
          slide: 1,
          raw: "T =",
          latex: "T =",
          origin: "text",
        },
        {
          id: "F2",
          slide: 1,
          raw: "S ==",
          latex: "S ==",
          origin: "text",
        },
        {
          id: "F3",
          slide: 2,
          raw: "(Average of Independent, Identical Risks) =",
          latex: "(Average of Independent, Identical Risks) =",
          origin: "text",
        },
        {
          id: "F4",
          slide: 2,
          raw: "= 0.15",
          latex: "= 0.15",
          origin: "text",
        },
        {
          id: "F5",
          slide: 3,
          raw: "P_0 = D_1 / (R - g)",
          latex: "P_0 = \\frac{D_1}{R - g}",
          origin: "omml",
        },
      ];

      const extractedFormulas: ExtractedFormulaItem[] = [
        {
          slide: 1,
          raw: "T =",
          latex: "T =",
          label: "Dangling T",
          variables: [],
          evidence: "T =",
          isExerciseOnly: false,
        },
        {
          slide: 2,
          raw: "= 0.15",
          latex: "= 0.15",
          label: "Dangling 0.15",
          variables: [],
          evidence: "= 0.15",
          isExerciseOnly: false,
        },
      ];

      const ledger = mergeFormulaLedger({
        deterministicInventory,
        extractedFormulas,
      });

      // Only the valid formula P_0 = D_1 / (R - g) should survive
      expect(ledger).toHaveLength(1);
      expect(ledger[0].id).toBe("F1");
      expect(ledger[0].latex).toBe("P_0 = \\frac{D_1}{R - g}");
      expect(ledger[0].origin).toBe("omml");
    });
  });

  describe("Multi-Term Numeric Worked-Example Plug-In Calculations", () => {
    const numericPlugins = [
      "0.26 = 0.04 + 1.1 \\times (0.24 - 0.04)",
      "\\bar{R} = (0.10 + 0.12 - 0.04) / 3 = 0.06",
      "\\sqrt{(0.12 - 0.08)^2 + (0.05 - 0.08)^2} = 0.05",
      "Var = (0.2056)^2 = 0.04227",
      "R = (0.21 - 0.05 + 0.14) / 3 = 0.10",
      "= 2.50 / (0.10 - 0.05) = $50",
      "P = 2.50 / (0.10 - 0.05) = 50",
    ];

    it("classifies multi-term worked examples as numeric plug-ins in isNumericPluginOrScalarAssignment", () => {
      for (const eq of numericPlugins) {
        expect(isNumericPluginOrScalarAssignment(eq)).toBe(true);
      }
    });

    it("rejects multi-term worked examples in isNontrivialFormula", () => {
      for (const eq of numericPlugins) {
        expect(isNontrivialFormula(eq)).toBe(false);
      }
    });

    it("does not extract multi-term worked examples in extractTextFormulas", () => {
      for (const eq of numericPlugins) {
        const results = extractTextFormulas(eq);
        expect(results).toEqual([]);
      }
    });

    it("excludes multi-term worked examples from mergeFormulaLedger", () => {
      const deterministicInventory: FormulaInventoryItem[] = [
        {
          id: "F1",
          slide: 1,
          raw: "0.26 = 0.04 + 1.1 \\times (0.24 - 0.04)",
          latex: "0.26 = 0.04 + 1.1 \\times (0.24 - 0.04)",
          origin: "text",
        },
        {
          id: "F2",
          slide: 2,
          raw: "Var = (0.2056)^2 = 0.04227",
          latex: "\\text{Var} = (0.2056)^2 = 0.04227",
          origin: "text",
        },
        {
          id: "F3",
          slide: 3,
          raw: "E[R_i] = r_f + \\beta_i (E[R_M] - r_f)",
          latex: "E[R_i] = r_f + \\beta_i (E[R_M] - r_f)",
          origin: "text",
        },
      ];

      const ledger = mergeFormulaLedger({ deterministicInventory });
      expect(ledger).toHaveLength(1);
      expect(ledger[0].id).toBe("F1");
      expect(ledger[0].latex).toBe("E[R_i] = r_f + \\beta_i (E[R_M] - r_f)");
    });
  });

  describe("Long Prose Fragments with = Exclusion", () => {
    const proseFragments = [
      "Total risk of a security = Systematic risk plus unsystematic risk",
      "The average return of the portfolio = Expected return of benchmark index",
      "Firm value is maximized when = Debt to equity ratio is optimal",
      "Slide callout: Note that variance of returns = Standard deviation squared",
    ];

    it("rejects long prose fragments lacking symbolic math operators in isNontrivialFormula", () => {
      for (const prose of proseFragments) {
        expect(isNontrivialFormula(prose)).toBe(false);
      }
    });

    it("does not extract pure prose fragments in extractTextFormulas", () => {
      for (const prose of proseFragments) {
        expect(extractTextFormulas(prose)).toEqual([]);
      }
    });

    it("preserves legitimate word-based accounting formulas with math operators", () => {
      const accounting =
        "Net Working Capital = Current Assets - Current Liabilities";
      expect(isNontrivialFormula(accounting)).toBe(true);
      expect(isNumericPluginOrScalarAssignment(accounting)).toBe(false);

      const res = extractTextFormulas(accounting);
      expect(res).toHaveLength(1);
      expect(res[0].latex).toBe(
        "\\text{Net Working Capital} = \\text{Current Assets} - \\text{Current Liabilities}",
      );

      const growth = "g = Retention ratio × ROE";
      expect(isNontrivialFormula(growth)).toBe(true);
      expect(isNumericPluginOrScalarAssignment(growth)).toBe(false);
      expect(extractTextFormulas(growth)).toHaveLength(1);

      const period = "Inventory Period = 365 / Inventory Turnover";
      expect(isNontrivialFormula(period)).toBe(true);
      expect(isNumericPluginOrScalarAssignment(period)).toBe(false);
      expect(extractTextFormulas(period)).toHaveLength(1);
    });
  });

  describe("Valid Symbolic Finance Formulas & PUA Math Normalization", () => {
    it("captures CAPM equation cleanly", () => {
      const capm = "E[R_i] = r_f + \\beta_i (E[R_M] - r_f)";
      expect(isNontrivialFormula(capm)).toBe(true);
      expect(isNumericPluginOrScalarAssignment(capm)).toBe(false);

      const text = `The capital asset pricing model is $${capm}$ for all assets.`;
      const extracted = extractTextFormulas(text);
      expect(extracted).toHaveLength(1);
      expect(extracted[0].latex).toBe("E[R_i] = r_f + \\beta_i (E[R_M] - r_f)");
    });

    it("captures sample variance formula cleanly", () => {
      const variance = "\\frac{1}{T - 1} \\sum_{t=1}^T (R_t - \\bar{R})^2";
      expect(isNontrivialFormula(variance)).toBe(true);
      expect(isNumericPluginOrScalarAssignment(variance)).toBe(false);

      const text = `Sample variance is defined as $$${variance}$$.`;
      const extracted = extractTextFormulas(text);
      expect(extracted).toHaveLength(1);
      expect(extracted[0].latex).toBe(variance);
    });

    it("captures dividend return formula cleanly", () => {
      const divReturn = "R_{t+1} = \\frac{Div_{t+1} + P_{t+1} - P_t}{P_t}";
      expect(isNontrivialFormula(divReturn)).toBe(true);
      expect(isNumericPluginOrScalarAssignment(divReturn)).toBe(false);

      const text = `Total return: $${divReturn}$`;
      const extracted = extractTextFormulas(text);
      expect(extracted).toHaveLength(1);
      expect(extracted[0].latex).toBe(divReturn);
    });

    it("normalizes Private Use Area (PUA) math symbols in portfolio volatility formulas", () => {
      // \uF073 is PUA for σ (sigma), \uF0D6 is PUA for √ (sqrt), \uF02B is PUA for +, \uF0D7 is PUA for ×
      const puaFormula =
        "\uF073_p = \uF0D6(w_1^2 \uF073_1^2 \uF02B w_2^2 \uF073_2^2 \uF02B 2 w_1 w_2 \uF073_{12})";

      const cleaned = cleanLatexEquation(puaFormula);
      // PUA symbols must be normalized to standard LaTeX and never contain \uF000-\uF0FF
      expect(cleaned).toContain("\\sigma");
      expect(cleaned).toContain("\\sqrt");
      expect(cleaned).not.toMatch(/[\uE000-\uF8FF]/);

      expect(isNontrivialFormula(cleaned)).toBe(true);
      expect(isNumericPluginOrScalarAssignment(cleaned)).toBe(false);

      const text = `Portfolio risk equation: ${puaFormula}`;
      const extracted = extractTextFormulas(text);
      expect(extracted).toHaveLength(1);
      expect(extracted[0].latex).toContain("\\sigma");
      expect(extracted[0].latex).not.toMatch(/[\uE000-\uF8FF]/);

      // Verify mergeFormulaLedger also strips any PUA characters
      const ledger = mergeFormulaLedger({
        deterministicInventory: [
          {
            id: "F1",
            slide: 1,
            raw: puaFormula,
            latex: puaFormula,
            origin: "text",
          },
        ],
      });
      expect(ledger).toHaveLength(1);
      expect(ledger[0].latex).toContain("\\sigma");
      expect(ledger[0].latex).not.toMatch(/[\uE000-\uF8FF]/);
      expect(ledger[0].raw).not.toMatch(/[\uE000-\uF8FF]/);
    });
  });

  describe("Clutch Note AI v2 — Formula Candidate Adjudication & Scoped Symbol Bindings", () => {
    describe("classifyFormulaCandidate", () => {
      it("rejects incomplete or dangling equations with EXCLUDED_WITH_REASON", () => {
        const dangling1 = classifyFormulaCandidate("T =", "T =");
        expect(dangling1.state).toBe("EXCLUDED_WITH_REASON");
        expect(dangling1.kind).toBe("incomplete_fragment");
        expect(dangling1.exclusionReason).toContain("Incomplete or dangling");

        const dangling2 = classifyFormulaCandidate("S ==", "S ==");
        expect(dangling2.state).toBe("EXCLUDED_WITH_REASON");
        expect(dangling2.kind).toBe("incomplete_fragment");

        const dangling3 = classifyFormulaCandidate("= 0.12", "= 0.12");
        expect(dangling3.state).toBe("EXCLUDED_WITH_REASON");
        expect(dangling3.kind).toBe("incomplete_fragment");

        const dangling4 = classifyFormulaCandidate("g <", "g <");
        expect(dangling4.state).toBe("EXCLUDED_WITH_REASON");
        expect(dangling4.kind).toBe("incomplete_fragment");
      });

      it("rejects numeric plug-ins and scalar assignments with EXCLUDED_WITH_REASON", () => {
        const plugin = classifyFormulaCandidate(
          "0.26 = 0.04 + 1.1 * (0.24 - 0.04)",
          "0.26 = 0.04 + 1.1 \\times (0.24 - 0.04)",
        );
        expect(plugin.state).toBe("EXCLUDED_WITH_REASON");
        expect(plugin.kind).toBe("numeric_instantiation");
        expect(plugin.exclusionReason).toContain("Numeric substitution");

        const scalar = classifyFormulaCandidate("t = 1", "t = 1");
        expect(scalar.state).toBe("EXCLUDED_WITH_REASON");
        expect(scalar.kind).toBe("numeric_instantiation");

        const currencyScalar = classifyFormulaCandidate("P = $50", "P = \\$50");
        expect(currencyScalar.state).toBe("EXCLUDED_WITH_REASON");
        expect(currencyScalar.kind).toBe("numeric_instantiation");
      });

      it("rejects non-symbolic prose fragments with EXCLUDED_WITH_REASON", () => {
        const prose = classifyFormulaCandidate(
          "Average of Independent Identical Risks",
          "Average of Independent Identical Risks",
        );
        expect(prose.state).toBe("EXCLUDED_WITH_REASON");
        expect([
          "intermediate_arithmetic",
          "incomplete_fragment",
          "numeric_instantiation",
        ]).toContain(prose.kind);
        expect(prose.exclusionReason).toContain(
          "Numeric substitution drill or non-symbolic prose fragment",
        );
      });

      it("accepts standard symbolic general formulas", () => {
        const dgm = classifyFormulaCandidate(
          "P_0 = D_1 / (R - g)",
          "P_0 = \\frac{D_1}{R - g}",
        );
        expect(dgm.state).toBe("ACCEPTED");
        expect(dgm.kind).toBe("general_formula");
        expect(dgm.exclusionReason).toBeUndefined();

        const capm = classifyFormulaCandidate(
          "E[R_i] = r_f + \\beta_i (E[R_M] - r_f)",
          "E[R_i] = r_f + \\beta_i (E[R_M] - r_f)",
        );
        expect(capm.state).toBe("ACCEPTED");
        expect(capm.kind).toBe("general_formula");
      });

      it("accepts accounting identities with multi-word terms", () => {
        const nwc = classifyFormulaCandidate(
          "Net Working Capital = Current Assets - Current Liabilities",
          "\\text{Net Working Capital} = \\text{Current Assets} - \\text{Current Liabilities}",
        );
        expect(nwc.state).toBe("ACCEPTED");
        expect(nwc.kind).toBe("identity");
      });

      it("accepts boundary conditions and domain restrictions with symbolic variables", () => {
        const bound1 = classifyFormulaCandidate("g < R", "g < R");
        expect(bound1.state).toBe("ACCEPTED");
        expect(bound1.kind).toBe("boundary_condition");

        const bound2 = classifyFormulaCandidate("R > g", "R > g");
        expect(bound2.state).toBe("ACCEPTED");
        expect(bound2.kind).toBe("boundary_condition");

        const bound3 = classifyFormulaCandidate(
          "\\rho_{ij} \\in [-1, 1]",
          "\\rho_{ij} \\in [-1, 1]",
        );
        expect(bound3.state).toBe("ACCEPTED");
        expect(bound3.kind).toBe("boundary_condition");
      });

      it("accepts decision rules with implication arrows and symbolic variables", () => {
        const rule1 = classifyFormulaCandidate(
          "NPV > 0 => Accept",
          "NPV > 0 \\implies \\text{Accept}",
        );
        expect(rule1.state).toBe("ACCEPTED");
        expect(rule1.kind).toBe("decision_rule");

        const rule2 = classifyFormulaCandidate(
          "IRR > R => Invest",
          "IRR > R \\implies \\text{Invest}",
        );
        expect(rule2.state).toBe("ACCEPTED");
        expect(rule2.kind).toBe("decision_rule");
      });

      it("flags low-confidence OCR formulas as NEEDS_ADJUDICATION", () => {
        const ocrLow = classifyFormulaCandidate(
          "P_0 = D_1 / (R - g)",
          "P_0 = \\frac{D_1}{R - g}",
          { origin: "ocr", confidence: 0.65 },
        );
        expect(ocrLow.state).toBe("NEEDS_ADJUDICATION");
        expect(ocrLow.warnings).toContain(
          "Low-confidence OCR transcription requires adjudication",
        );

        const ocrHigh = classifyFormulaCandidate(
          "P_0 = D_1 / (R - g)",
          "P_0 = \\frac{D_1}{R - g}",
          { origin: "ocr", confidence: 0.95 },
        );
        expect(ocrHigh.state).toBe("ACCEPTED");
      });

      it("excludes syntactically invalid KaTeX formulas", () => {
        const broken = classifyFormulaCandidate(
          "\\frac{D_1}{",
          "\\frac{D_1}{",
        );
        expect(broken.state).toBe("EXCLUDED_WITH_REASON");
        expect(broken.exclusionReason).toContain("KaTeX");
      });
    });

    describe("adjudicateFormulaCandidates", () => {
      it("prefers structured LaTeX over flattened text scrapes when merging variants on same or adjacent slides", () => {
        const result = adjudicateFormulaCandidates({
          deterministicInventory: [
            {
              id: "F1",
              slide: 2,
              raw: "D1/(R-g)",
              latex: "D1/(R-g)",
              origin: "text",
            },
            {
              id: "F2",
              slide: 2,
              raw: "P_0 = D_1 / (R - g)",
              latex: "P_0 = \\frac{D_1}{R - g}",
              origin: "omml",
            },
          ],
        });

        expect(result.candidates).toHaveLength(2);
        expect(result.acceptedFormulas).toHaveLength(1);

        const accepted = result.acceptedFormulas[0];
        expect(accepted.displayLatex).toBe("P_0 = \\frac{D_1}{R - g}");
        expect(accepted.origin).toBe("omml");
        expect(accepted.sourceVariantIds).toContain("C_F1");
        expect(accepted.sourceVariantIds).toContain("C_F2");
      });

      it("never admits KaTeX-invalid strings into acceptedFormulas", () => {
        const result = adjudicateFormulaCandidates({
          deterministicInventory: [
            {
              id: "F1",
              slide: 1,
              raw: "P_0 = \\frac{D_1}{R - g}",
              latex: "P_0 = \\frac{D_1}{R - g}",
              origin: "omml",
            },
            {
              id: "F2",
              slide: 3,
              raw: "\\frac{unclosed_brace",
              latex: "\\frac{unclosed_brace",
              origin: "text",
            },
          ],
        });

        expect(result.acceptedFormulas).toHaveLength(1);
        expect(result.acceptedFormulas[0].displayLatex).toBe(
          "P_0 = \\frac{D_1}{R - g}",
        );
        expect(
          result.excludedCandidates.some(
            (c) => c.raw === "\\frac{unclosed_brace",
          ),
        ).toBe(true);
      });

      it("keeps distinct pedagogical forms as separate AcceptedFormula entries", () => {
        const result = adjudicateFormulaCandidates({
          ledger: [
            {
              id: "F1",
              slide: 4,
              raw: "P_0 = \\sum_{t=1}^\\infty \\frac{D_t}{(1+R)^t}",
              latex: "P_0 = \\sum_{t=1}^\\infty \\frac{D_t}{(1+R)^t}",
              origin: "omml",
              variables: [],
            },
            {
              id: "F2",
              slide: 4,
              raw: "P_0 = \\frac{D_1}{R - g}",
              latex: "P_0 = \\frac{D_1}{R - g}",
              origin: "omml",
              variables: [],
            },
          ],
        });

        expect(result.acceptedFormulas).toHaveLength(2);
        expect(result.acceptedFormulas[0].displayLatex).toContain("\\sum");
        expect(result.acceptedFormulas[1].displayLatex).toContain("R - g");
      });
    });

    describe("Scoped SymbolBinding creation", () => {
      it("shares SymbolBinding.id when same symbol has same meaning across deck", () => {
        const result = adjudicateFormulaCandidates({
          ledger: [
            {
              id: "F1",
              slide: 2,
              raw: "P_0 = \\frac{D_1}{R - g}",
              latex: "P_0 = \\frac{D_1}{R - g}",
              origin: "omml",
              variables: [
                { symbol: "R", definition: "Required rate of return" },
                { symbol: "g", definition: "Dividend growth rate" },
              ],
            },
            {
              id: "F2",
              slide: 5,
              raw: "R = \\frac{D_1}{P_0} + g",
              latex: "R = \\frac{D_1}{P_0} + g",
              origin: "omml",
              variables: [
                { symbol: "R", definition: "Required rate of return" },
                { symbol: "g", definition: "Dividend growth rate" },
              ],
            },
          ],
        });

        const rBindings = result.symbolBindings.filter(
          (s) => s.symbolLatex === "R",
        );
        expect(rBindings).toHaveLength(1);

        const f1 = result.acceptedFormulas[0];
        const f2 = result.acceptedFormulas[1];
        expect(f1.symbolBindingIds).toContain(rBindings[0].id);
        expect(f2.symbolBindingIds).toContain(rBindings[0].id);
      });

      it("creates distinct SymbolBinding.id when symbol has a different meaning in a new scope", () => {
        const scopeResolver = (slide: number) => {
          return slide >= 10 ? "macro_finance" : "equity_valuation";
        };

        const result = adjudicateFormulaCandidates({
          scopeResolver,
          ledger: [
            {
              id: "F1",
              slide: 2,
              raw: "P_0 = \\frac{D_1}{R - g}",
              latex: "P_0 = \\frac{D_1}{R - g}",
              origin: "omml",
              variables: [
                { symbol: "R", definition: "Required rate of return on equity" },
              ],
            },
            {
              id: "F2",
              slide: 10,
              raw: "Y = C + I + G + R",
              latex: "Y = C + I + G + R",
              origin: "omml",
              variables: [
                {
                  symbol: "R",
                  definition: "Total government revenue from tariffs",
                },
              ],
            },
          ],
        });

        const rBindings = result.symbolBindings.filter(
          (s) => s.symbolLatex === "R",
        );
        expect(rBindings).toHaveLength(2);

        const equityR = rBindings.find((b) => b.scopeId === "equity_valuation");
        const macroR = rBindings.find((b) => b.scopeId === "macro_finance");

        expect(equityR).toBeDefined();
        expect(macroR).toBeDefined();
        expect(equityR?.id).not.toBe(macroR?.id);
        expect(equityR?.meaning).toBe("Required rate of return on equity");
        expect(macroR?.meaning).toBe("Total government revenue from tariffs");
      });

      it("sets meaning: null for symbols without explicit slide definitions (no fabricated definitions)", () => {
        const result = adjudicateFormulaCandidates({
          ledger: [
            {
              id: "F1",
              slide: 3,
              raw: "P_0 = \\frac{D_1}{R - g}",
              latex: "P_0 = \\frac{D_1}{R - g}",
              origin: "omml",
              variables: [],
            },
          ],
        });

        expect(result.symbolBindings.length).toBeGreaterThanOrEqual(4);
        for (const binding of result.symbolBindings) {
          expect(binding.meaning).toBeNull();
        }
      });
    });

    describe("Validation of outputs against Zod schemas", () => {
      it("validates all output structures against formulaCandidateSchema, acceptedFormulaSchema, and symbolBindingSchema", () => {
        const result = adjudicateFormulaCandidates({
          deterministicInventory: [
            {
              id: "F1",
              slide: 1,
              raw: "T =",
              latex: "T =",
              origin: "text",
            },
            {
              id: "F2",
              slide: 2,
              raw: "0.26 = 0.04 + 1.1 * (0.24 - 0.04)",
              latex: "0.26 = 0.04 + 1.1 \\times (0.24 - 0.04)",
              origin: "text",
            },
            {
              id: "F3",
              slide: 3,
              raw: "P_0 = D_1 / (R - g)",
              latex: "P_0 = \\frac{D_1}{R - g}",
              origin: "omml",
            },
            {
              id: "F4",
              slide: 4,
              raw: "g < R",
              latex: "g < R",
              origin: "text",
            },
            {
              id: "F5",
              slide: 5,
              raw: "NPV > 0 => Accept",
              latex: "NPV > 0 \\implies \\text{Accept}",
              origin: "text",
            },
          ],
        });

        // 1. Every candidate passes formulaCandidateSchema
        for (const cand of result.candidates) {
          expect(() => formulaCandidateSchema.parse(cand)).not.toThrow();
        }

        // 2. Every accepted formula passes acceptedFormulaSchema
        for (const formula of result.acceptedFormulas) {
          expect(() => acceptedFormulaSchema.parse(formula)).not.toThrow();
        }

        // 3. Every symbol binding passes symbolBindingSchema
        for (const binding of result.symbolBindings) {
          expect(() => symbolBindingSchema.parse(binding)).not.toThrow();
        }

        // 4. Excluded and needs-adjudication collections
        for (const excluded of result.excludedCandidates) {
          expect(() => formulaCandidateSchema.parse(excluded)).not.toThrow();
          expect(excluded.state).toBe("EXCLUDED_WITH_REASON");
        }

        for (const adj of result.needsAdjudication) {
          expect(() => formulaCandidateSchema.parse(adj)).not.toThrow();
          expect(adj.state).toBe("NEEDS_ADJUDICATION");
        }
      });

      it("filters and sorts section-scoped formulas with getAcceptedFormulasForSlides", () => {
        const result = adjudicateFormulaCandidates({
          ledger: [
            {
              id: "F1",
              slide: 1,
              raw: "A = B",
              latex: "A = B",
              origin: "omml",
              variables: [],
            },
            {
              id: "F2",
              slide: 3,
              raw: "C = D",
              latex: "C = D",
              origin: "omml",
              variables: [],
            },
            {
              id: "F3",
              slide: 2,
              raw: "E = F",
              latex: "E = F",
              origin: "omml",
              variables: [],
            },
            {
              id: "F4",
              slide: 3,
              raw: "G = H",
              latex: "G = H",
              origin: "omml",
              variables: [],
            },
          ],
        });

        const sectionFormulas = getAcceptedFormulasForSlides(
          result.acceptedFormulas,
          [2, 3],
        );

        expect(sectionFormulas).toHaveLength(3);
        expect(sectionFormulas[0].slide).toBe(2);
        expect(sectionFormulas[1].slide).toBe(3);
        expect(sectionFormulas[2].slide).toBe(3);
        expect(sectionFormulas.some((f) => f.slide === 1)).toBe(false);
      });
    });
  });
});



