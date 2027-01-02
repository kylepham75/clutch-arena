import type { Metadata } from "next";
import { VaultDirectory } from "@/components/vault/vault-directory";
import { listVaultPublicKits, toVaultDirectoryKit } from "@/lib/kits/kit-service";
import { translations } from "@/lib/i18n/translations";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: translations.en.vault.metaTitle,
  description: translations.en.vault.metaDescription,
  alternates: { canonical: "/vault" },
  robots: { index: true, follow: true },
  openGraph: {
    title: translations.en.vault.metaTitle,
    description: translations.en.vault.metaDescription,
    type: "website",
    url: "/vault",
  },
};

export default async function VaultPage() {
  const kits = (await listVaultPublicKits()).map(toVaultDirectoryKit);

  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-8 sm:py-12">
      <VaultDirectory initialKits={kits} />
    </main>
  );
}
