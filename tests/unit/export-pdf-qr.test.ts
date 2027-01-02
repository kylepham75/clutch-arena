import { describe, expect, it } from "vitest";
import { generateQrSvg } from "@/lib/notes/qr-svg";
import { generateClutchNotePdfHtml } from "@/lib/notes/export-pdf";
import type { PublishedHandout } from "@/lib/schemas/notes";

function makeSampleHandout(): PublishedHandout {
  return {
    id: "note-qr-test-1",
    title: "Corporate Finance — Valuation Formulas",
    subject: "Corporate Finance",
    createdAt: "2026-12-31T00:00:00.000Z",
    originalFileName: "corp-fin-ch4.pdf",
    originalSlideCount: 24,
    estimatedDistilledPages: 3,
    noiseReductionRate: 85,
    executiveSummary: "Key discounted cash flow and WACC formulas.",
    sections: [
      {
        id: "sec-1",
        letter: "A",
        titleVi: "Chi phí sử dụng vốn (WACC & CAPM)",
        titleEn: "WACC & CAPM",
        overview: "Weighted average cost of capital and equity pricing.",
        sourceSlides: [1, 2, 3],
        bulletPoints: ["Weighted average cost of capital reflects debt and equity weights."],
        formulas: [
          {
            name: "WACC",
            latex: "WACC = \\frac{E}{V} R_e + \\frac{D}{V} R_d (1 - T_c)",
            variables: [],
            description: "After-tax weighted average cost of capital.",
          },
        ],
        subSections: [],
      },
    ],
    divergenceNotices: [],
  };
}

describe("generateQrSvg", () => {
  it("produces a valid crisp inline SVG with viewBox and dark module geometry", () => {
    const svg = generateQrSvg("https://clutcharena.vn/kit/corp-fin?ref=pdf", {
      size: 68,
      margin: 2,
    });

    expect(svg).toMatch(/^<svg\s/);
    expect(svg).toContain('xmlns="http://www.w3.org/2000/svg"');
    expect(svg).toContain('width="68"');
    expect(svg).toContain('height="68"');
    expect(svg).toContain('role="img"');
    expect(svg).toContain('aria-label="QR Code"');
    expect(svg).toContain('shape-rendering="crispEdges"');
    expect(svg).toMatch(/viewBox="0 0 \d+ \d+"/);
    expect(svg).toContain("<rect ");
    expect(svg).toContain("<path d=\"M");
    expect(svg).toContain("</svg>");
  });

  it("is deterministic for the same input and distinct for different inputs", () => {
    const urlA = "https://clutcharena.vn/kit/corporate-finance-abc123?ref=pdf";
    const urlB = "https://clutcharena.vn/kit/corporate-finance-xyz999?ref=pdf";

    expect(generateQrSvg(urlA)).toBe(generateQrSvg(urlA));
    expect(generateQrSvg(urlA)).not.toBe(generateQrSvg(urlB));
  });

  it("supports Version 1 through Version 6 including 120-char URLs and Vietnamese UTF-8 text", () => {
    // Version 1 (<=17 bytes): dim = 21, with margin 2 -> viewBox 25x25
    const v1 = generateQrSvg("https://ca.vn/a", { margin: 2 });
    expect(v1).toContain('viewBox="0 0 25 25"');

    // ~120 chars URL -> Version 6 (dim = 41, with margin 2 -> viewBox 45x45)
    const longUrl =
      "https://clutcharena.vn/kit/corporate-finance-midterm-review-session-2026-section-alpha-beta-gamma-delta?ref=pdf_export";
    expect(longUrl.length).toBeGreaterThanOrEqual(115);
    expect(new TextEncoder().encode(longUrl).length).toBeLessThanOrEqual(134);
    const v6 = generateQrSvg(longUrl, { margin: 2 });
    expect(v6).toContain('viewBox="0 0 45 45"');

    // Vietnamese UTF-8 multi-byte string
    const viSvg = generateQrSvg("https://clutcharena.vn/kit/ôn-tập-tài-chính?ref=pdf");
    expect(viSvg).toContain("<path d=\"M");
  });

  it("escapes XML special characters in color and background attributes", () => {
    const svg = generateQrSvg("https://clutcharena.vn/k", {
      color: '#111827" onclick="alert(1)',
      background: "#ffffff<script>",
    });

    expect(svg).not.toContain('onclick="alert(1)"');
    expect(svg).not.toContain("<script>");
    expect(svg).toContain("&quot;");
    expect(svg).toContain("&lt;script&gt;");
  });

  it("throws a descriptive error on empty or oversized input", () => {
    expect(() => generateQrSvg("")).toThrow(/non-empty/i);
    const oversized = "a".repeat(135);
    expect(() => generateQrSvg(oversized)).toThrow(/exceeds maximum/i);
  });
});

describe("generateClutchNotePdfHtml watermark modes & referral QR", () => {
  it("default (free contender) includes .watermark-overlay and omits .pdf-qr-footer", () => {
    const html = generateClutchNotePdfHtml(makeSampleHandout());
    expect(html).toContain('class="watermark-overlay"');
    expect(html).not.toContain("pdf-qr-footer");

    const contenderHtml = generateClutchNotePdfHtml(makeSampleHandout(), {
      tier: "contender",
    });
    expect(contenderHtml).toContain('class="watermark-overlay"');
    expect(contenderHtml).not.toContain("pdf-qr-footer");
  });

  it("clean mode (explicit or paid tiers cram/cram_pass/semester) omits both .watermark-overlay and .pdf-qr-footer", () => {
    const explicitClean = generateClutchNotePdfHtml(makeSampleHandout(), {
      watermarkMode: "clean",
    });
    expect(explicitClean).not.toContain("watermark-overlay");
    expect(explicitClean).not.toContain("pdf-qr-footer");

    for (const tier of ["cram", "cram_pass", "semester", "pro"]) {
      const paidHtml = generateClutchNotePdfHtml(makeSampleHandout(), { tier });
      expect(paidHtml).not.toContain("watermark-overlay");
      expect(paidHtml).not.toContain("pdf-qr-footer");
    }
  });

  it("tutor tier with customBrandName keeps custom watermark in .watermark-overlay", () => {
    const tutorHtml = generateClutchNotePdfHtml(makeSampleHandout(), {
      tier: "tutor",
      customBrandName: "Apex Study Guild",
    });

    expect(tutorHtml).toContain('class="watermark-overlay"');
    expect(tutorHtml).toContain("Apex Study Guild");
    expect(tutorHtml).not.toContain("pdf-qr-footer");
  });

  it("referral_qr with valid kitShareUrl omits .watermark-overlay, renders .pdf-qr-footer with inline SVG, label, and escaped XSS guards", () => {
    const shareUrl = "https://clutcharena.vn/kit/corp-fin-123?ref=pdf&tag=<test>";
    const defaultLabelHtml = generateClutchNotePdfHtml(makeSampleHandout(), {
      watermarkMode: "referral_qr",
      kitShareUrl: shareUrl,
    });

    expect(defaultLabelHtml).not.toContain("watermark-overlay");
    expect(defaultLabelHtml).toContain('class="pdf-qr-footer"');
    expect(defaultLabelHtml).toContain("<svg ");
    expect(defaultLabelHtml).toContain("Free interactive drills &amp; fresh exam numbers");
    expect(defaultLabelHtml).toContain("break-inside: avoid");
    expect(defaultLabelHtml).not.toContain("<test>");
    expect(defaultLabelHtml).toContain("&lt;test&gt;");

    const customLabelHtml = generateClutchNotePdfHtml(makeSampleHandout(), {
      watermarkMode: "referral_qr",
      kitShareUrl: "/kit/corp-fin-123",
      qrLabel: 'Scan <script>alert("xss")</script> for drills',
    });

    expect(customLabelHtml).not.toContain("watermark-overlay");
    expect(customLabelHtml).toContain('class="pdf-qr-footer"');
    expect(customLabelHtml).not.toContain("<script>alert");
    expect(customLabelHtml).toContain("&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;");
  });

  it("referral_qr rejects javascript: and data: URLs safely without crashing or embedding them", () => {
    const jsSchemeHtml = generateClutchNotePdfHtml(makeSampleHandout(), {
      watermarkMode: "referral_qr",
      kitShareUrl: "javascript:alert(1)",
    });

    expect(jsSchemeHtml).not.toContain("pdf-qr-footer");
    expect(jsSchemeHtml).not.toContain("javascript:");
    expect(jsSchemeHtml).toContain('class="watermark-overlay"');

    const dataSchemeHtml = generateClutchNotePdfHtml(makeSampleHandout(), {
      watermarkMode: "referral_qr",
      kitShareUrl: "data:text/html,<script>alert(1)</script>",
      tier: "pro",
    });

    expect(dataSchemeHtml).not.toContain("pdf-qr-footer");
    expect(dataSchemeHtml).not.toContain("data:text/html");
    expect(dataSchemeHtml).not.toContain("watermark-overlay");
  });
});
