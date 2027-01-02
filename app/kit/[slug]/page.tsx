import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getKitBySlug, KIT_SLUG_REGEX } from "@/lib/kits/kit-service";
import { SharedKitView } from "@/components/kits/shared-kit-view";

export const dynamic = "force-dynamic";

interface KitPageProps {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ ref?: string | string[] }>;
}

export async function generateMetadata({ params }: KitPageProps): Promise<Metadata> {
  const { slug } = await params;
  if (!KIT_SLUG_REGEX.test(slug)) {
    return {
      title: "Course Kit Not Found | Clutch Arena",
      robots: { index: false, follow: false },
    };
  }

  const kit = await getKitBySlug(slug);
  if (!kit) {
    return {
      title: "Course Kit Not Found | Clutch Arena",
      robots: { index: false, follow: false },
    };
  }

  const questionCount = kit.studyPack.questions.length;
  const calibrationNote = kit.hasPastExamCalibration
    ? " Past-exam calibrated traps and formulas included."
    : "";
  const coursePrefix = kit.courseCode ? `${kit.courseCode} · ` : "";
  const title = `${coursePrefix}${kit.title} — Course Survival Kit | Clutch Arena`;
  const description = `${kit.verifiedFormulaCount} verified formulas, ${questionCount} exam-style quick-check questions, and free Survival Sheets.${calibrationNote}`;

  const allowIndexing = kit.visibility === "vault_public" || kit.isFeaturedSample;

  return {
    title,
    description,
    robots: allowIndexing
      ? { index: true, follow: true }
      : { index: false, follow: false },
    openGraph: {
      title,
      description,
      type: "article",
    },
  };
}

export default async function KitPage({ params, searchParams }: KitPageProps) {
  const { slug } = await params;
  if (!KIT_SLUG_REGEX.test(slug)) {
    notFound();
  }

  const kit = await getKitBySlug(slug);
  if (!kit) {
    notFound();
  }

  const resolvedSearch = await searchParams;
  const rawRef = resolvedSearch?.ref;
  const initialRef =
    typeof rawRef === "string" && rawRef.trim().length > 0
      ? rawRef.trim()
      : undefined;

  return <SharedKitView initialKit={kit} initialRef={initialRef} />;
}
