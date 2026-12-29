import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  COURSES_STORAGE_KEY,
  courseExamSchema,
  createCourseExam,
  deleteCourse,
  getCourse,
  readCourses,
  saveCourse,
  splitFilesIntoThreeNights,
  updateNightProgress,
} from "@/lib/game/course-exam";
import {
  KEY as LIBRARY_STORAGE_KEY,
  getStudyItemsByCourse,
  type SavedStudyItem,
} from "@/lib/game/library";

function createMemoryStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
    clear: () => {
      store.clear();
    },
    key: (i: number) => Array.from(store.keys())[i] ?? null,
    get length() {
      return store.size;
    },
  };
}

describe("splitFilesIntoThreeNights", () => {
  it.each([
    { count: 0, expected: [0, 0, 0] },
    { count: 1, expected: [1, 0, 0] },
    { count: 3, expected: [1, 1, 1] },
    { count: 5, expected: [2, 2, 1] },
    { count: 6, expected: [2, 2, 2] },
    { count: 10, expected: [4, 3, 3] },
    { count: 12, expected: [4, 4, 4] },
    { count: 15, expected: [5, 5, 5] },
  ])("splits $count items into $expected", ({ count, expected }) => {
    const items = Array.from({ length: count }, (_, idx) => `week-${idx + 1}`);
    const [n1, n2, n3] = splitFilesIntoThreeNights(items);
    expect([n1.length, n2.length, n3.length]).toEqual(expected);
    expect([...n1, ...n2, ...n3]).toEqual(items);
  });
});

describe("courseExamSchema & prototype pollution guards", () => {
  it("validates a well-formed course exam", () => {
    const course = createCourseExam({
      id: "course-econ-101",
      title: "Microeconomics 101",
      examDateIso: "2026-12-31",
      nightPackIds: [["p1"], ["p2"], ["p3"]],
    });

    const parsed = courseExamSchema.safeParse(course);
    expect(parsed.success).toBe(true);
    expect(course.nights[0].weekRange).toBe("Weeks 1–4");
    expect(course.nights[1].weekRange).toBe("Weeks 5–8");
    expect(course.nights[2].weekRange).toBe("Weeks 9–12");
  });

  it.each(["__proto__", "constructor", "prototype"])(
    "rejects prototype pollution key '%s'",
    (badKey) => {
      expect(() =>
        createCourseExam({
          id: badKey,
          title: "Bad Course",
        }),
      ).toThrow();
    },
  );

  it("rejects invalid examDateIso formats", () => {
    expect(() =>
      createCourseExam({
        id: "course-1",
        title: "Course 1",
        examDateIso: "31-12-2026",
      }),
    ).toThrow();
  });
});

describe("course storage CRUD & updateNightProgress", () => {
  const storage = createMemoryStorage();

  beforeEach(() => {
    storage.clear();
    vi.stubGlobal("window", {});
    vi.stubGlobal("localStorage", storage);
  });

  it("round-trips saveCourse, readCourses, getCourse, deleteCourse", () => {
    const c1 = createCourseExam({ id: "c-1", title: "Algorithms" });
    const c2 = createCourseExam({ id: "c-2", title: "Databases" });

    saveCourse(c1);
    saveCourse(c2);

    expect(readCourses()).toHaveLength(2);
    expect(getCourse("c-1")?.title).toBe("Algorithms");
    expect(getCourse("__proto__")).toBeUndefined();

    const afterDelete = deleteCourse("c-1");
    expect(afterDelete).toHaveLength(1);
    expect(getCourse("c-1")).toBeUndefined();
    expect(getCourse("c-2")?.title).toBe("Databases");
  });

  it("handles corrupted JSON in localStorage gracefully", () => {
    storage.setItem(COURSES_STORAGE_KEY, "{not-valid-json");
    expect(readCourses()).toEqual([]);

    storage.setItem(COURSES_STORAGE_KEY, JSON.stringify({ not: "an-array" }));
    expect(readCourses()).toEqual([]);
  });

  it("updates night progress and keeps highest quickCheckBestScore", () => {
    const course = createCourseExam({ id: "c-prog", title: "Physics" });
    saveCourse(course);

    const updated1 = updateNightProgress("c-prog", 2, {
      packIds: ["pack-w5", "pack-w6"],
      sheetViewedAt: "2026-12-29T10:00:00.000Z",
      quickCheckBestScore: 75,
    });
    expect(updated1?.nights[1].packIds).toEqual(["pack-w5", "pack-w6"]);
    expect(updated1?.nights[1].quickCheckBestScore).toBe(75);

    const updated2 = updateNightProgress("c-prog", 2, {
      quickCheckBestScore: 60,
      quickCheckPassedAt: "2026-12-29T10:05:00.000Z",
    });
    expect(updated2?.nights[1].quickCheckBestScore).toBe(75);
    expect(updated2?.nights[1].quickCheckPassedAt).toBe(
      "2026-12-29T10:05:00.000Z",
    );

    expect(updateNightProgress("__proto__", 1, { packIds: [] })).toBeUndefined();
  });
});

describe("getStudyItemsByCourse", () => {
  const storage = createMemoryStorage();

  beforeEach(() => {
    storage.clear();
    vi.stubGlobal("window", {});
    vi.stubGlobal("localStorage", storage);
  });

  it("filters saved study items by courseId and rejects prototype-pollution keys", () => {
    const items: Partial<SavedStudyItem>[] = [
      { id: "p1", title: "Week 1", courseId: "course-a", weekNumber: 1, nightIndex: 1 },
      { id: "p2", title: "Week 2", courseId: "course-b", weekNumber: 2, nightIndex: 1 },
      { id: "p3", title: "Week 3", courseId: "course-a", weekNumber: 3, nightIndex: 1 },
    ];
    storage.setItem(LIBRARY_STORAGE_KEY, JSON.stringify(items));

    const courseAItems = getStudyItemsByCourse("course-a");
    expect(courseAItems.map((i) => i.id)).toEqual(["p1", "p3"]);
    expect(getStudyItemsByCourse("__proto__")).toEqual([]);
    expect(getStudyItemsByCourse("constructor")).toEqual([]);
  });
});
