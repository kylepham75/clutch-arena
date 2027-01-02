import { ImageResponse } from "next/og";
import { getKitBySlug, KIT_SLUG_REGEX } from "@/lib/kits/kit-service";

export const runtime = "nodejs";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "Clutch Arena Course Kit";

export default async function Image({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const kit = KIT_SLUG_REGEX.test(slug) ? await getKitBySlug(slug) : null;

  const title = kit?.title ?? "Course Survival Kit";
  const courseCode = kit?.courseCode ?? "CLUTCH ARENA";
  const formulaCount = kit?.verifiedFormulaCount ?? 0;
  const questionCount = kit?.studyPack.questions.length ?? 0;
  const nightCount = kit?.handoutNights.length ?? 0;
  const hasPastExamCalibration = Boolean(kit?.hasPastExamCalibration);

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          backgroundColor: "#fafbf9",
          color: "#1c211a",
          padding: "56px 64px",
          fontFamily: "sans-serif",
        }}
      >
        {/* Top bar */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            width: "100%",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "14px",
            }}
          >
            <div
              style={{
                width: "44px",
                height: "44px",
                borderRadius: "12px",
                backgroundColor: "#e85d2a",
                color: "#ffffff",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: "24px",
                fontWeight: 800,
              }}
            >
              C
            </div>
            <div
              style={{
                display: "flex",
                flexDirection: "column",
              }}
            >
              <span
                style={{
                  fontSize: "24px",
                  fontWeight: 800,
                  letterSpacing: "-0.02em",
                  color: "#1c211a",
                }}
              >
                Clutch Arena
              </span>
              <span
                style={{
                  fontSize: "15px",
                  fontWeight: 600,
                  color: "#5d6754",
                }}
              >
                Course Survival Kit
              </span>
            </div>
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "12px",
            }}
          >
            {courseCode ? (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  padding: "10px 18px",
                  borderRadius: "999px",
                  backgroundColor: "#eef0e9",
                  border: "1px solid #d7ddd0",
                  fontSize: "18px",
                  fontWeight: 700,
                  color: "#1c211a",
                }}
              >
                {courseCode}
              </div>
            ) : null}
            {hasPastExamCalibration ? (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  padding: "10px 18px",
                  borderRadius: "999px",
                  backgroundColor: "#fff3ee",
                  border: "1px solid #fbd5c5",
                  fontSize: "18px",
                  fontWeight: 700,
                  color: "#b83d10",
                }}
              >
                Past-Exam Calibrated
              </div>
            ) : null}
          </div>
        </div>

        {/* Center title card */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "18px",
            backgroundColor: "#ffffff",
            border: "2px solid #e2e5dc",
            borderRadius: "24px",
            padding: "40px 44px",
          }}
        >
          <span
            style={{
              fontSize: "18px",
              fontWeight: 700,
              color: "#e85d2a",
              textTransform: "uppercase",
              letterSpacing: "0.08em",
            }}
          >
            Free Survival Sheets &amp; Quick-Check Drill
          </span>
          <div
            style={{
              display: "flex",
              fontSize: "48px",
              fontWeight: 800,
              lineHeight: 1.15,
              color: "#1c211a",
              letterSpacing: "-0.02em",
            }}
          >
            {title}
          </div>
        </div>

        {/* Bottom stats row */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            width: "100%",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "16px",
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                padding: "12px 22px",
                borderRadius: "14px",
                backgroundColor: "#1c211a",
                color: "#ffffff",
                fontSize: "20px",
                fontWeight: 700,
              }}
            >
              {formulaCount} Verified Formulas
            </div>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                padding: "12px 22px",
                borderRadius: "14px",
                backgroundColor: "#ffffff",
                border: "1px solid #d7ddd0",
                color: "#1c211a",
                fontSize: "20px",
                fontWeight: 700,
              }}
            >
              {questionCount} Quick-Check Questions
            </div>
            {nightCount > 0 ? (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  padding: "12px 22px",
                  borderRadius: "14px",
                  backgroundColor: "#ffffff",
                  border: "1px solid #d7ddd0",
                  color: "#4c5745",
                  fontSize: "20px",
                  fontWeight: 700,
                }}
              >
                {nightCount} Survival {nightCount === 1 ? "Sheet" : "Sheets"}
              </div>
            ) : null}
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              fontSize: "20px",
              fontWeight: 700,
              color: "#e85d2a",
            }}
          >
            100% Free to Study
          </div>
        </div>
      </div>
    ),
    {
      ...size,
    },
  );
}
