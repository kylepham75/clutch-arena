import { expect, test } from "@playwright/test";

test.describe("Stage 2: Course Survival Kits, Zero-Upload Nights, Drill & Referral Gating", () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem("clutch:tutorial_completed:v1", "true");
      if (!localStorage.getItem("clutch_language")) {
        localStorage.setItem("clutch_language", "en");
      }
    });
  });

  test("Home page renders 4 featured sample kit chips and navigates to Corporate Finance kit", async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    await page.goto("/");

    const strip = page.getByTestId("featured-sample-kits");
    await expect(strip).toBeVisible();

    const expectedSlugs = [
      "corporate-finance-sample",
      "microeconomics-sample",
      "financial-accounting-sample",
      "applied-statistics-sample",
    ] as const;

    for (const slug of expectedSlugs) {
      await expect(page.getByTestId(`sample-kit-chip-${slug}`)).toBeVisible();
    }

    await page.getByTestId("sample-kit-chip-corporate-finance-sample").click();
    await expect(page).toHaveURL(/\/kit\/corporate-finance-sample/);
    await expect(page.getByTestId("kit-night-tab-0")).toBeVisible();
    expect(pageErrors).toEqual([]);
  });

  test("/kit/corporate-finance-sample loads Nights 1-2, KaTeX formulas, active-AI CTAs, and referral card with zero console/hydration errors", async ({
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

    await page.goto("/kit/corporate-finance-sample");

    // Nights 1-2 tabs (corporate-finance-sample has 2 verified handout nights)
    const night0 = page.getByTestId("kit-night-tab-0");
    const night1 = page.getByTestId("kit-night-tab-1");

    await expect(night0).toBeVisible();
    await expect(night0).toHaveAttribute("aria-selected", "true");
    await expect(night1).toBeVisible();
    await expect(page.getByTestId("kit-night-tab-2")).toHaveCount(0);

    // KaTeX formula sheet content rendered
    await expect(page.locator(".katex").first()).toBeVisible();

    // Switch to Night 2 tab
    await night1.click();
    await expect(night1).toHaveAttribute("aria-selected", "true");
    await expect(night0).toHaveAttribute("aria-selected", "false");
    await expect(page.locator(".katex").first()).toBeVisible();

    // Active-AI & navigation CTAs
    await expect(page.getByTestId("kit-remix-btn")).toBeVisible();
    await expect(page.getByTestId("kit-export-clean-pdf")).toBeVisible();
    await expect(page.getByTestId("kit-upload-own-cta")).toBeVisible();

    // Referral card & locked QR PDF export button
    const referralCard = page.getByTestId("kit-referral-card");
    const qrPdfBtn = page.getByTestId("kit-export-qr-pdf");
    await expect(referralCard).toBeVisible();
    await expect(page.getByTestId("kit-referral-progress")).toContainText("0/2");
    await expect(qrPdfBtn).toBeVisible();
    await expect(qrPdfBtn).toBeDisabled();

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test("Completing the Base Quick-Check drill posts to /api/kits/corporate-finance-sample/attempt and renders RunSummary percentile", async ({
    page,
  }) => {
    await page.goto("/kit/corporate-finance-sample");

    const startBtn = page.getByTestId("kit-drill-start");
    await expect(startBtn).toBeVisible();
    await startBtn.click();

    const attemptResponsePromise = page.waitForResponse(
      (res) =>
        res.url().includes("/api/kits/corporate-finance-sample/attempt") &&
        res.request().method() === "POST",
    );

    const percentileBadge = page.getByTestId("run-summary-percentile");

    // Answer every question in the drill until RunSummary appears
    for (let step = 0; step < 25; step++) {
      if (await percentileBadge.isVisible().catch(() => false)) {
        break;
      }

      const firstOption = page
        .locator("button:not([disabled])")
        .filter({ has: page.locator("span", { hasText: /^A$/ }) })
        .first();
      await expect(firstOption).toBeVisible({ timeout: 5_000 });
      await firstOption.click();

      const advanceBtn = page
        .getByRole("button", { name: /Next Question|Finish & See Percentile/i })
        .first();
      await expect(advanceBtn).toBeVisible({ timeout: 5_000 });
      const label = (await advanceBtn.textContent()) ?? "";
      await advanceBtn.click();
      if (/Finish/i.test(label)) {
        break;
      }
    }

    const attemptRes = await attemptResponsePromise;
    expect(attemptRes.status()).toBe(200);
    const attemptBody = (await attemptRes.json()) as {
      attemptCount?: number;
      topPercent?: number;
    };
    expect(typeof attemptBody.attemptCount).toBe("number");
    expect(attemptBody.attemptCount).toBeGreaterThan(0);
    expect(typeof attemptBody.topPercent).toBe("number");

    await expect(percentileBadge).toBeVisible({ timeout: 10_000 });
  });

  test("Referral gating enforces self-referral, unique visitor deduplication, and 2-classmate unlock via API and UI", async ({
    page,
    request,
  }) => {
    const runSuffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const sharerId = `sharer-${runSuffix}`;
    const visitorA = `visitor-a-${runSuffix}`;
    const visitorB = `visitor-b-${runSuffix}`;

    // 1. Self-referral (ref === visitorId) must NOT increment uniqueReferrals or unlock
    const selfRes = await request.post("/api/kits/corporate-finance-sample/attempt", {
      data: {
        scorePct: 80,
        ref: sharerId,
        visitorId: sharerId,
      },
    });
    expect(selfRes.status()).toBe(200);
    const selfBody = (await selfRes.json()) as {
      referralProgress?: { uniqueReferrals: number; target: number; unlocked: boolean } | null;
    };
    if (selfBody.referralProgress) {
      expect(selfBody.referralProgress.uniqueReferrals).toBe(0);
      expect(selfBody.referralProgress.unlocked).toBe(false);
    }

    const checkSelfGet = await request.get(
      `/api/kits/corporate-finance-sample?sharer=${encodeURIComponent(sharerId)}`,
      {
        headers: {
          "x-kit-sharer-token": sharerId,
        },
      },
    );
    expect(checkSelfGet.status()).toBe(200);
    const checkSelfBody = (await checkSelfGet.json()) as {
      kit: {
        referralProgress?: { uniqueReferrals: number; target: number; unlocked: boolean };
      };
    };
    expect(checkSelfBody.kit.referralProgress?.uniqueReferrals).toBe(0);
    expect(checkSelfBody.kit.referralProgress?.unlocked).toBe(false);

    // 2. 1st unique visitor -> uniqueReferrals === 1, unlocked === false
    const firstRes = await request.post("/api/kits/corporate-finance-sample/attempt", {
      data: {
        scorePct: 75,
        ref: sharerId,
        visitorId: visitorA,
      },
    });
    expect(firstRes.status()).toBe(200);
    const firstBody = (await firstRes.json()) as {
      referralProgress: { uniqueReferrals: number; target: number; unlocked: boolean };
    };
    expect(firstBody.referralProgress.uniqueReferrals).toBe(1);
    expect(firstBody.referralProgress.unlocked).toBe(false);

    // 3. Duplicate 1st visitor -> uniqueReferrals remains 1, unlocked === false
    const dupRes = await request.post("/api/kits/corporate-finance-sample/attempt", {
      data: {
        scorePct: 90,
        ref: sharerId,
        visitorId: visitorA,
      },
    });
    expect(dupRes.status()).toBe(200);
    const dupBody = (await dupRes.json()) as {
      referralProgress: { uniqueReferrals: number; target: number; unlocked: boolean };
    };
    expect(dupBody.referralProgress.uniqueReferrals).toBe(1);
    expect(dupBody.referralProgress.unlocked).toBe(false);

    // 4. 2nd unique visitor -> uniqueReferrals === 2, unlocked === true
    const secondRes = await request.post("/api/kits/corporate-finance-sample/attempt", {
      data: {
        scorePct: 85,
        ref: sharerId,
        visitorId: visitorB,
      },
    });
    expect(secondRes.status()).toBe(200);
    const secondBody = (await secondRes.json()) as {
      referralProgress: { uniqueReferrals: number; target: number; unlocked: boolean };
    };
    expect(secondBody.referralProgress.uniqueReferrals).toBe(2);
    expect(secondBody.referralProgress.unlocked).toBe(true);

    // 5. Verify UI reflects unlocked state for the sharer
    await page.addInitScript((id) => {
      localStorage.setItem("clutch_kit_visitor_id", id);
    }, sharerId);
    await page.goto("/kit/corporate-finance-sample");

    const qrPdfBtn = page.getByTestId("kit-export-qr-pdf");
    await expect(qrPdfBtn).toBeEnabled({ timeout: 10_000 });
  });
});
