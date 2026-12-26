import type { Metadata } from "next";
import { LanguageProvider } from "@/lib/i18n/context";
import { AuthProvider } from "@/lib/auth/context";
import { AuthDialog } from "@/components/auth/auth-dialog";
import "@fontsource/space-grotesk/latin-700.css";
import "@fontsource/be-vietnam-pro/400.css";
import "@fontsource/be-vietnam-pro/500.css";
import "@fontsource/be-vietnam-pro/600.css";
import "@fontsource/be-vietnam-pro/700.css";
import "@fontsource/jetbrains-mono/latin-400.css";
import "@fontsource/jetbrains-mono/latin-500.css";
import "@fontsource/jetbrains-mono/latin-700.css";
import "@fontsource/lora/400.css";
import "@fontsource/lora/500.css";
import "@fontsource/lora/600.css";
import "@fontsource/lora/700.css";
import "katex/dist/katex.min.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "ClutchArena — Make every minute count",
  description:
    "Your last-minute study session, upgraded. Turn notes into knowledge with active recall, clutch runs, and study battles.",
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL || "https://clutcharena.com"),
  alternates: {
    canonical: "/",
  },
  openGraph: {
    type: "website",
    locale: "vi_VN",
    alternateLocale: ["en_US"],
    url: "/",
    siteName: "Clutch Arena",
    title: "Clutch Arena — Convert 200 Lecture Slides into a 60s Exam Battle & 2-Page Formula Sheet",
    description:
      "Biến 200 slide bài giảng thành đấu trường ôn thi 60 giây và cẩm nang tóm tắt công thức 2 trang. Active recall, multiplayer arena, and AI-verified study decks.",
    images: [
      {
        url: "/clutch-arena-full.png",
        width: 1200,
        height: 630,
        alt: "Clutch Arena — 60s Exam Battle & 2-Page Formula Sheet",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Clutch Arena — Convert 200 Lecture Slides into a 60s Exam Battle & 2-Page Formula Sheet",
    description:
      "Biến 200 slide bài giảng thành đấu trường ôn thi 60 giây và cẩm nang tóm tắt công thức 2 trang. Active recall, multiplayer arena, and AI-verified study decks.",
    images: ["/clutch-arena-full.png"],
  },
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "32x32" },
      { url: "/brand-icon.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [
      { url: "/apple-icon.png", sizes: "180x180", type: "image/png" },
    ],
  },
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <LanguageProvider>
          <AuthProvider>
            {children}
            <AuthDialog />
            {/* Screen-reader and accessibility navigation for legal compliance */}
            <footer className="sr-only" aria-label="Legal & Compliance">
              <nav aria-label="Legal Links">
                <a href="/terms">Terms of Service</a>
                <a href="/privacy">Privacy Policy</a>
              </nav>
            </footer>
          </AuthProvider>
        </LanguageProvider>
      </body>
    </html>
  );
}
