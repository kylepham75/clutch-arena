import type { MetadataRoute } from "next";
import { listVaultPublicKits, normalizeVaultSegment } from "@/lib/kits/kit-service";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = (process.env.NEXT_PUBLIC_APP_URL || "https://clutcharena.com").replace(/\/$/, "");
  const currentDate = new Date();

  const staticEntries: MetadataRoute.Sitemap = [
    {
      url: `${baseUrl}/`,
      lastModified: currentDate,
      changeFrequency: "daily",
      priority: 1.0,
    },
    {
      url: `${baseUrl}/vault`,
      lastModified: currentDate,
      changeFrequency: "daily",
      priority: 0.9,
    },
    {
      url: `${baseUrl}/pricing`,
      lastModified: currentDate,
      changeFrequency: "weekly",
      priority: 0.8,
    },
    {
      url: `${baseUrl}/terms`,
      lastModified: currentDate,
      changeFrequency: "monthly",
      priority: 0.3,
    },
    {
      url: `${baseUrl}/privacy`,
      lastModified: currentDate,
      changeFrequency: "monthly",
      priority: 0.3,
    },
  ];

  let vaultKits: Awaited<ReturnType<typeof listVaultPublicKits>> = [];
  try {
    vaultKits = await listVaultPublicKits();
  } catch (error) {
    console.error("[sitemap] Failed to load vault kits", error);
  }

  const courseEntries = new Map<string, MetadataRoute.Sitemap[number]>();
  const kitEntries: MetadataRoute.Sitemap = [];

  for (const kit of vaultKits) {
    if (kit.visibility !== "vault_public") continue;

    const lastModified = new Date(kit.updatedAt);
    const safeLastModified = Number.isNaN(lastModified.getTime()) ? currentDate : lastModified;

    if (kit.schoolSlug && kit.courseCode) {
      const schoolKey = normalizeVaultSegment(kit.schoolSlug);
      const courseKey = normalizeVaultSegment(kit.courseCode);
      if (schoolKey && courseKey) {
        const url = `${baseUrl}/vault/${schoolKey}/${courseKey}`;
        const existing = courseEntries.get(url);
        if (
          !existing ||
          (existing.lastModified instanceof Date && existing.lastModified < safeLastModified)
        ) {
          courseEntries.set(url, {
            url,
            lastModified: safeLastModified,
            changeFrequency: "weekly",
            priority: 0.7,
          });
        }
      }
    }

    kitEntries.push({
      url: `${baseUrl}/kit/${kit.slug}`,
      lastModified: safeLastModified,
      changeFrequency: "weekly",
      priority: 0.6,
    });
  }

  return [...staticEntries, ...courseEntries.values(), ...kitEntries];
}
