import { z } from "zod";
import { isPrototypePollutionKey } from "@/lib/schemas/question";

export const COURSES_STORAGE_KEY = "clutch:courses:v1";

export const nightIndexSchema = z.union([
  z.literal(1),
  z.literal(2),
  z.literal(3),
]);
export type NightIndex = z.infer<typeof nightIndexSchema>;

export const nightChunkSchema = z.object({
  nightIndex: nightIndexSchema,
  label: z.string().trim().min(1).max(120),
  weekRange: z.string().trim().min(1).max(120),
  packIds: z.array(z.string()),
  sheetViewedAt: z.string().optional(),
  quickCheckBestScore: z.number().int().min(0).max(100).optional(),
  quickCheckPassedAt: z.string().optional(),
});
export type NightChunk = z.infer<typeof nightChunkSchema>;

export const courseExamSchema = z.object({
  id: z
    .string()
    .trim()
    .min(1)
    .max(120)
    .refine(
      (val) => !isPrototypePollutionKey(val),
      "Course ID cannot be a prototype pollution key ('__proto__', 'constructor', 'prototype').",
    ),
  title: z.string().trim().min(1).max(120),
  examDateIso: z.union([
    z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "examDateIso must be YYYY-MM-DD"),
    z.literal(""),
  ]),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
  nights: z.tuple([nightChunkSchema, nightChunkSchema, nightChunkSchema]),
});
export type CourseExam = z.infer<typeof courseExamSchema>;

/**
 * Splits weekly items into 3 night buckets (Night 1 = Weeks 1-4,
 * Night 2 = Weeks 5-8, Night 3 = Weeks 9-12) with front-loaded remainders.
 */
export function splitFilesIntoThreeNights<T>(items: T[]): [T[], T[], T[]] {
  const len = items.length;
  if (len === 0) {
    return [[], [], []];
  }

  const base = Math.floor(len / 3);
  const rem = len % 3;
  const size1 = base + (rem > 0 ? 1 : 0);
  const size2 = base + (rem > 1 ? 1 : 0);

  return [
    items.slice(0, size1),
    items.slice(size1, size1 + size2),
    items.slice(size1 + size2),
  ];
}

export function createCourseExam(params: {
  id: string;
  title: string;
  examDateIso?: string;
  nightPackIds?: [string[], string[], string[]];
}): CourseExam {
  const now = new Date().toISOString();
  const packIds = params.nightPackIds ?? [[], [], []];

  return courseExamSchema.parse({
    id: params.id,
    title: params.title,
    examDateIso: params.examDateIso ?? "",
    createdAt: now,
    updatedAt: now,
    nights: [
      {
        nightIndex: 1,
        label: "Night 1",
        weekRange: "Weeks 1–4",
        packIds: packIds[0],
      },
      {
        nightIndex: 2,
        label: "Night 2",
        weekRange: "Weeks 5–8",
        packIds: packIds[1],
      },
      {
        nightIndex: 3,
        label: "Night 3",
        weekRange: "Weeks 9–12",
        packIds: packIds[2],
      },
    ],
  });
}

function writeCoursesToStorage(courses: CourseExam[]): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(COURSES_STORAGE_KEY, JSON.stringify(courses));
  } catch {
    // Storage full or blocked
  }
}

export function readCourses(): CourseExam[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(COURSES_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const valid: CourseExam[] = [];
    for (const item of parsed) {
      const result = courseExamSchema.safeParse(item);
      if (result.success) {
        valid.push(result.data);
      }
    }
    return valid;
  } catch {
    return [];
  }
}

export function saveCourse(course: CourseExam): CourseExam[] {
  if (typeof window === "undefined") return [];
  const validated = courseExamSchema.parse(course);
  const current = readCourses().filter((c) => c.id !== validated.id);
  const updated = [validated, ...current];
  writeCoursesToStorage(updated);
  return updated;
}

export function getCourse(id: string): CourseExam | undefined {
  if (!id || isPrototypePollutionKey(id)) return undefined;
  return readCourses().find((c) => c.id === id);
}

export function deleteCourse(id: string): CourseExam[] {
  if (typeof window === "undefined") return [];
  if (!id || isPrototypePollutionKey(id)) return readCourses();
  const updated = readCourses().filter((c) => c.id !== id);
  writeCoursesToStorage(updated);
  return updated;
}

export function updateNightProgress(
  courseId: string,
  nightIndex: NightIndex,
  patch: {
    packIds?: string[];
    sheetViewedAt?: string;
    quickCheckBestScore?: number;
    quickCheckPassedAt?: string;
  },
): CourseExam | undefined {
  if (typeof window === "undefined") return undefined;
  if (!courseId || isPrototypePollutionKey(courseId)) return undefined;

  const existing = getCourse(courseId);
  if (!existing) return undefined;

  const idx = nightIndex - 1;
  const targetNight = existing.nights[idx];
  const mergedBestScore =
    patch.quickCheckBestScore !== undefined
      ? targetNight.quickCheckBestScore !== undefined
        ? Math.max(targetNight.quickCheckBestScore, patch.quickCheckBestScore)
        : patch.quickCheckBestScore
      : targetNight.quickCheckBestScore;

  const updatedNight: NightChunk = nightChunkSchema.parse({
    ...targetNight,
    ...(patch.packIds !== undefined ? { packIds: patch.packIds } : {}),
    ...(patch.sheetViewedAt !== undefined
      ? { sheetViewedAt: patch.sheetViewedAt }
      : {}),
    ...(mergedBestScore !== undefined
      ? { quickCheckBestScore: mergedBestScore }
      : {}),
    ...(patch.quickCheckPassedAt !== undefined
      ? { quickCheckPassedAt: patch.quickCheckPassedAt }
      : {}),
  });

  const nextNights: [NightChunk, NightChunk, NightChunk] = [
    existing.nights[0],
    existing.nights[1],
    existing.nights[2],
  ];
  nextNights[idx] = updatedNight;

  const updatedCourse = courseExamSchema.parse({
    ...existing,
    updatedAt: new Date().toISOString(),
    nights: nextNights,
  });

  saveCourse(updatedCourse);
  return updatedCourse;
}
