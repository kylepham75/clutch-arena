import { expect, test, type Page } from "@playwright/test";
import type { ParsedDocument } from "../../lib/schemas/ingestion";
import type { StudyPack } from "../../lib/schemas/question";

const seededStage1Pack: StudyPack = {
  id: "stage1-e2e-seeded-pack",
  title: "Corporate Finance Midterm Drill",
  subtitle: "2 deterministic questions for Stage 1 verification",
  questions: [
    {
      id: "s1-q1",
      question:
        "If WACC is 10% and a project's IRR is 12%, what is the sign of the project's NPV?",
      options: [
        "Positive (NPV > 0)",
        "Negative (NPV < 0)",
        "Exactly zero (NPV = 0)",
        "Indeterminate without tax rate",
      ],
      correctIndex: 0,
      explanation:
        "When IRR exceeds the discount rate (WACC), discounted cash inflows exceed initial cost, yielding NPV > 0.",
      conceptVariant: {
        question:
          "A project has IRR = 8% while WACC = 10%. Should the firm accept it based on NPV?",
        options: [
          "Reject, because NPV < 0",
          "Accept, because IRR > 0",
          "Accept, because WACC > IRR",
          "Indeterminate without depreciation",
        ],
        correctIndex: 0,
        explanation:
          "Because IRR (8%) < WACC (10%), the project earns less than its cost of capital, so NPV is negative.",
      },
    },
    {
      id: "s1-q2",
      question:
        "According to Modigliani-Miller Proposition I without taxes, what determines firm value?",
      options: [
        "The earning power of its real assets, independent of leverage",
        "The ratio of short-term debt to equity",
        "Dividend payout frequency",
        "Book value of retained earnings only",
      ],
      correctIndex: 0,
      explanation:
        "Without taxes or distress costs, capital structure does not alter total firm value.",
      conceptVariant: {
        question:
          "Under MM Proposition I (no taxes), increasing financial leverage changes total firm value by:",
        options: [
          "Zero (firm value is invariant to leverage)",
          "Increasing value linearly with debt",
          "Decreasing value by the risk-free rate",
          "Doubling equity beta without changing WACC",
        ],
        correctIndex: 0,
        explanation:
          "In a frictionless market without taxes, total firm value is unaffected by debt-to-equity mix.",
      },
    },
  ],
  metadata: {
    "s1-q1": {
      topic: "NPV & IRR Decision Rule",
      chapter: "Capital Budgeting",
      citation: "Slide 4",
      rule: "Accept when IRR > WACC because NPV > 0.",
      isPastExamClone: true,
      sourceExamPattern:
        "Mirrors past-exam IRR vs WACC decision-rule sign convention trap.",
    },
    "s1-q2": {
      topic: "MM Proposition I",
      chapter: "Capital Structure",
      citation: "Slide 9",
      rule: "Without taxes, V_L = V_U.",
      isPastExamClone: false,
    },
  },
};

const seededStage1Doc: ParsedDocument = {
  fileName: "Corporate_Finance_Midterm.pdf",
  format: "pdf",
  characterCount: 320,
  pageCount: 2,
  warnings: [],
  sources: [
    {
      id: "slide-4",
      label: "Slide 4",
      text: "Capital Budgeting rule: accept independent projects when IRR exceeds WACC (NPV > 0).",
    },
    {
      id: "slide-9",
      label: "Slide 9",
      text: "Modigliani-Miller Proposition I (no taxes): total firm value is independent of capital structure (V_L = V_U).",
    },
  ],
};

async function seedLibraryPack(page: Page) {
  await page.goto("/");
  await page.evaluate(
    ({ pack, doc }) => {
      localStorage.setItem(
        "clutch:library:v1",
        JSON.stringify([
          {
            id: pack.id,
            title: pack.title,
            createdAt: "2026-01-01T00:00:00.000Z",
            questionCount: pack.questions.length,
            format: doc.format,
            fileName: doc.fileName,
            pack,
            document: doc,
          },
        ]),
      );
    },
    { pack: seededStage1Pack, doc: seededStage1Doc },
  );
  await page.reload();
}

test.describe("Stage 1: Past-Exam Dual-Slot, Trial Unlocks & Math Coach Triggers", () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem("clutch:tutorial_completed:v1", "true");
      if (!localStorage.getItem("clutch_language")) {
        localStorage.setItem("clutch_language", "en");
      }
    });
  });

  test("Dual-Slot Past-Exam toggle, Exam-Style Preset pills, and EN/VI switching work on /", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));

    await page.goto("/");

    const pastExamToggle = page.getByTestId("past-exam-slot-toggle");
    const pastExamDropzone = page.getByTestId("past-exam-dropzone");

    await expect(pastExamToggle).toBeVisible();
    await expect(pastExamToggle).toHaveAttribute("aria-expanded", "false");
    await expect(pastExamDropzone).not.toBeVisible();

    await pastExamToggle.click();
    await expect(pastExamToggle).toHaveAttribute("aria-expanded", "true");
    await expect(pastExamDropzone).toBeVisible();

    const presetGroup = page.getByTestId("exam-style-preset-group");
    const balancedBtn = page.getByTestId("exam-style-preset-balanced_mixed");
    const calcBtn = page.getByTestId("exam-style-preset-calculation_heavy");
    const trapsBtn = page.getByTestId("exam-style-preset-conceptual_traps");

    await expect(presetGroup).toBeVisible();
    await expect(balancedBtn).toBeVisible();
    await expect(calcBtn).toBeVisible();
    await expect(trapsBtn).toBeVisible();

    await expect(balancedBtn).toHaveAttribute("aria-pressed", "true");
    await expect(calcBtn).toHaveAttribute("aria-pressed", "false");
    await expect(trapsBtn).toHaveAttribute("aria-pressed", "false");

    await expect(balancedBtn).toHaveText("Balanced Mixed");
    await expect(calcBtn).toHaveText("Calculation-Heavy");
    await expect(trapsBtn).toHaveText("Conceptual Traps");

    await calcBtn.click();
    await expect(calcBtn).toHaveAttribute("aria-pressed", "true");
    await expect(balancedBtn).toHaveAttribute("aria-pressed", "false");
    await expect(trapsBtn).toHaveAttribute("aria-pressed", "false");

    await trapsBtn.click();
    await expect(trapsBtn).toHaveAttribute("aria-pressed", "true");
    await expect(calcBtn).toHaveAttribute("aria-pressed", "false");
    await expect(balancedBtn).toHaveAttribute("aria-pressed", "false");

    const langGroup = page.getByRole("radiogroup", {
      name: "Select website language",
    });
    await langGroup.getByRole("radio", { name: "VI" }).click();

    await expect(pastExamToggle).toContainText(
      "Đề thi cũ / Bộ bài tập (Tùy chọn)",
    );
    await expect(pastExamDropzone).toContainText(
      "Thả tối đa 3 đề thi cũ hoặc bộ bài tập",
    );
    await expect(balancedBtn).toHaveText("Cân bằng hỗn hợp");
    await expect(calcBtn).toHaveText("Nặng tính toán");
    await expect(trapsBtn).toHaveText("Bẫy lý thuyết");
    await expect(trapsBtn).toHaveAttribute("aria-pressed", "true");

    await langGroup.getByRole("radio", { name: "EN" }).click();

    await expect(pastExamToggle).toContainText(
      "Past Exams / Problem Sets (Optional)",
    );
    await expect(pastExamDropzone).toContainText(
      "Drop up to 3 past exams or problem sets",
    );
    await expect(balancedBtn).toHaveText("Balanced Mixed");
    await expect(calcBtn).toHaveText("Calculation-Heavy");
    await expect(trapsBtn).toHaveText("Conceptual Traps");
    await expect(trapsBtn).toHaveAttribute("aria-pressed", "true");

    expect(errors).toEqual([]);
  });

  test("Night 2 and Night 3 actions are unlocked for free contender flow without paywall modal", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));

    await seedLibraryPack(page);

    const cramFlow = page.getByTestId("exam-cram-flow");
    await expect(cramFlow).toBeVisible();

    const night2Btn = cramFlow
      .getByRole("listitem")
      .filter({ hasText: /Night 2 · Weak Spots/ });
    const night3Btn = cramFlow
      .getByRole("listitem")
      .filter({ hasText: /Night 3 · Mock Final/ });

    await expect(night2Btn).toBeVisible();
    await expect(night2Btn).toBeEnabled();
    await expect(night2Btn).not.toContainText("Cram Pass");

    await expect(night3Btn).toBeVisible();
    await expect(night3Btn).toBeEnabled();
    await expect(night3Btn).not.toContainText("Cram Pass");

    // Launch Night 2 directly on free contender tier
    await night2Btn.click();
    await expect(
      page.getByRole("heading", {
        name: /If WACC is 10%|According to Modigliani-Miller/,
      }),
    ).toBeVisible();
    await expect(page.getByRole("dialog")).not.toBeVisible();

    // Exit back to 3-Night Survival ready view
    await page.getByRole("button", { name: "3-Night Survival" }).click();
    await expect(
      page.getByRole("heading", { name: "Call it a practice round?" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Leave run" }).click();
    await expect(cramFlow).toBeVisible();

    // Launch Night 3 directly on free contender tier
    await night3Btn.click();
    await expect(
      page.getByRole("heading", {
        name: /If WACC is 10%|According to Modigliani-Miller/,
      }),
    ).toBeVisible();
    await expect(page.getByRole("dialog")).not.toBeVisible();

    expect(errors).toEqual([]);
  });

  test("Seeded quiz run shows Past-Exam Clone badge and inline Explain Math Steps trigger in feedback phase", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));

    await seedLibraryPack(page);

    await expect(
      page.getByRole("heading", { name: "Corporate Finance Midterm Drill" }),
    ).toBeVisible();

    await page.getByRole("button", { name: /Start Clutch Run/ }).click();

    await expect(
      page.getByRole("heading", { name: /If WACC is 10%/ }),
    ).toBeVisible();

    // Q1 has isPastExamClone: true
    const cloneBadge = page.getByTestId("past-exam-clone-badge");
    await expect(cloneBadge).toBeVisible();
    await expect(cloneBadge).toHaveText("Past-Exam Clone");

    // Answer Q1 and check feedback phase Coach trigger
    await page.keyboard.press("a");
    await expect(page.getByRole("status").getByText("Correct!")).toBeVisible();

    const explainMathBtn = page.getByTestId("explain-math-steps-btn");
    await expect(explainMathBtn).toBeVisible();
    await expect(explainMathBtn).toBeEnabled();
    await expect(explainMathBtn).toHaveText("Explain Math Steps");

    // Advance to Q2 where isPastExamClone: false
    await page.getByRole("button", { name: "Next question" }).click();
    await expect(
      page.getByRole("heading", {
        name: /According to Modigliani-Miller Proposition I/,
      }),
    ).toBeVisible();
    await expect(page.getByTestId("past-exam-clone-badge")).not.toBeVisible();

    expect(errors).toEqual([]);
  });
});
