import { expect, test } from "@playwright/test";

test.describe("Stage 3: Public Course Vault, SSR KaTeX, JSON-LD & SEO", () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem("clutch:tutorial_completed:v1", "true");
      if (!localStorage.getItem("clutch_language")) {
        localStorage.setItem("clutch_language", "en");
      }
    });
  });

  test("/vault renders bilingual directory, featured courses including FIN 301, filters via search, with zero console/hydration errors", async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];

    page.on("pageerror", (err) => pageErrors.push(err.message));
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        consoleErrors.push(msg.text());
      }
    });

    const response = await page.goto("/vault");
    expect(response?.status()).toBe(200);

    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

    // Bilingual directory controls (search input and language selector)
    const searchInput = page.getByRole("searchbox");
    await expect(searchInput).toBeVisible();

    const languageSelect = page.locator("select").nth(1);
    await expect(languageSelect.locator('option[value="en"]')).toHaveCount(1);
    await expect(languageSelect.locator('option[value="vi"]')).toHaveCount(1);

    // Featured public courses including Corporate Finance / FIN 301
    const finKitLink = page.locator('a[href="/kit/corporate-finance-sample"]');
    const finVaultLink = page.locator('a[href="/vault/sample-university/fin-301"]');
    await expect(finKitLink).toBeVisible();
    await expect(finVaultLink).toBeVisible();
    await expect(page.getByText(/FIN 301/i).first()).toBeVisible();
    await expect(page.getByText(/Corporate Finance/i).first()).toBeVisible();

    const initialKitCount = await page.locator('a[href^="/kit/"]').count();
    expect(initialKitCount).toBeGreaterThan(1);

    // Search filtering narrows results accurately
    await searchInput.fill("FIN 301");
    await expect(finKitLink).toBeVisible();
    const filteredCount = await page.locator('a[href^="/kit/"]').count();
    expect(filteredCount).toBeGreaterThanOrEqual(1);
    expect(filteredCount).toBeLessThan(initialKitCount);

    // Non-matching query yields empty state
    await searchInput.fill("__nonexistent_course_query_999__");
    await expect(page.locator('a[href^="/kit/"]')).toHaveCount(0);
    await expect(page.getByRole("status")).toContainText("0");

    // Clearing search restores featured courses
    await searchInput.fill("");
    await expect(page.locator('a[href^="/kit/"]')).toHaveCount(initialKitCount);

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test("/vault/sample-university/fin-301 renders SSR KaTeX, LearningResource + Quiz JSON-LD, syllabus nights, and 1-tap launch link with zero errors", async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];

    page.on("pageerror", (err) => pageErrors.push(err.message));
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        consoleErrors.push(msg.text());
      }
    });

    const response = await page.goto("/vault/sample-university/fin-301");
    expect(response?.status()).toBe(200);

    // Verify SSR HTML contains KaTeX markup and JSON-LD
    const ssrHtml = await response!.text();
    expect(ssrHtml).toContain("katex");
    expect(ssrHtml).toContain("application/ld+json");

    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

    // KaTeX formulas rendered
    await expect(page.locator(".katex").first()).toBeVisible();

    // JSON-LD structured data includes both LearningResource and Quiz
    const jsonLdScripts = page.locator('script[type="application/ld+json"]');
    const scriptTexts = await jsonLdScripts.allTextContents();
    expect(scriptTexts.length).toBeGreaterThanOrEqual(2);

    const schemaTypes = scriptTexts.flatMap((raw) => {
      const parsed = JSON.parse(raw) as
        | { "@type"?: string; "@graph"?: Array<{ "@type"?: string }> }
        | Array<{ "@type"?: string }>;
      if (Array.isArray(parsed)) {
        return parsed.map((entry) => entry["@type"]).filter(Boolean);
      }
      if (Array.isArray(parsed["@graph"])) {
        return parsed["@graph"].map((entry) => entry["@type"]).filter(Boolean);
      }
      return parsed["@type"] ? [parsed["@type"]] : [];
    });
    expect(schemaTypes).toContain("LearningResource");
    expect(schemaTypes).toContain("Quiz");

    // Syllabus night breakdown
    await expect(page.getByText(/Night 1/i).first()).toBeVisible();
    await expect(page.getByText(/Night 2/i).first()).toBeVisible();

    // 1-tap launch link to /kit/corporate-finance-sample
    const launchLink = page.locator('a[href="/kit/corporate-finance-sample"]').first();
    await expect(launchLink).toBeVisible();
    await launchLink.click();
    await expect(page).toHaveURL(/\/kit\/corporate-finance-sample/);
    await expect(page.getByTestId("kit-night-tab-0")).toBeVisible();

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test("GET /sitemap.xml and GET /robots.txt expose expected Stage 3 routes and crawl directives", async ({
    request,
  }) => {
    const sitemapRes = await request.get("/sitemap.xml");
    expect(sitemapRes.status()).toBe(200);
    const sitemapXml = await sitemapRes.text();
    expect(sitemapXml).toContain("/vault");
    expect(sitemapXml).toContain("/vault/sample-university/fin-301");
    expect(sitemapXml).toContain("/kit/corporate-finance-sample");

    const robotsRes = await request.get("/robots.txt");
    expect(robotsRes.status()).toBe(200);
    const robotsTxt = await robotsRes.text();
    expect(robotsTxt).toMatch(/Allow:\s*\/vault\//i);
    expect(robotsTxt).toMatch(/Allow:\s*\/kit\//i);
    expect(robotsTxt).toMatch(/Disallow:\s*\/api\//i);
  });
});
