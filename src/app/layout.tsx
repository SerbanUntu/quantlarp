import type { Metadata } from "next";
import { Archivo, IBM_Plex_Mono } from "next/font/google";
import { ThemeProvider } from "next-themes";
import type { ReactNode } from "react";
import { DesktopOnly } from "@/components/layout/desktop-only";
import { Header } from "@/components/layout/header";
import "./globals.css";

const sans = Archivo({ subsets: ["latin"], axes: ["wdth"], variable: "--font-archivo" });
const mono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-plex-mono",
});

export const metadata: Metadata = {
  title: { default: "QuantLarp", template: "%s - QuantLarp" },
  description: "Trading puzzles in simulated markets, each with a hidden mechanism to find",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable}`} suppressHydrationWarning>
      <body className="flex min-h-screen flex-col antialiased" suppressHydrationWarning>
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
          disableTransitionOnChange
        >
          <DesktopOnly>
            <Header />
            <main className="flex min-h-0 flex-1 flex-col">{children}</main>
          </DesktopOnly>
        </ThemeProvider>
      </body>
    </html>
  );
}
