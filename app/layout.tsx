import {
  SessionNavigationProvider,
  PublicNavigationOnly,
  SessionHeader,
  SessionPageContent,
} from "@/components/session-navigation";
import { navigationSession } from "@/lib/navigation-server";
import type { Metadata } from "next";
import Script from "next/script";
import { ThemeProvider } from "next-themes";
import { SiteFooter, SiteHeader } from "@/components/site-shell";
import { description, name } from "@/lib/content";
import { siteUrl } from "@/lib/site-config";
import "@fontsource-variable/dm-sans/wght.css";
import "@fontsource-variable/fraunces/wght.css";
import "@fontsource-variable/fraunces/wght-italic.css";
import "./globals.css";
import "./gateway.css";
import "./mobile.css";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: name + " | Learn. Build. Prove.",
    template: "%s | " + name,
  },
  description,
  openGraph: {
    type: "website",
    locale: "en_IN",
    siteName: name,
    title: name,
    description,
    images: [{ url: "/logo.webp", width: 722, height: 720, alt: name }],
  },
  twitter: {
    card: "summary",
    title: name,
    description,
    images: ["/logo.webp"],
  },
  icons: { icon: "/logo.webp" },
};

export default async function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const navigation = await navigationSession();
  return (
    <html lang="en-IN" suppressHydrationWarning>
      <body>
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
          storageKey="ssg-theme"
          disableTransitionOnChange
        >
          <a href="#main" className="skip-link">
            Skip to main content
          </a>
          <SessionNavigationProvider
            initial={navigation}
            key={navigation.key + navigation.kind}
          >
            <SessionHeader><SiteHeader /></SessionHeader>
            <main id="main" tabIndex={-1}>
              <SessionPageContent>{children}</SessionPageContent>
            </main>
            <PublicNavigationOnly>
              <SiteFooter />
            </PublicNavigationOnly>
          </SessionNavigationProvider>
        </ThemeProvider>
        <Script
          id="skill-set-go-chatbot"
          src="https://www.noupe.com/embed/01a2a4da9088700087715f1e766438abebab.js"
          strategy="afterInteractive"
        />
      </body>
    </html>
  );
}
