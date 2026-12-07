import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { PrototypeProvider } from "@/components/PrototypeProvider";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains-mono",
});

export const metadata: Metadata = {
  title: "FSA SuperApp · MiniApp Platform Prototype",
  description:
    "Standalone UI/UX & motion prototype for Method-First MiniApp Registration & Unified Workspace",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${jetbrainsMono.variable}`}
      suppressHydrationWarning
    >
      <body className="min-h-screen antialiased selection:bg-brand-500/20 selection:text-brand-700 dark:selection:text-brand-50">
        <PrototypeProvider>{children}</PrototypeProvider>
      </body>
    </html>
  );
}
