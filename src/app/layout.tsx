import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "@/components/arc/foundation.css";
import "./globals.css";
import { getCompany, accentCss } from "@/lib/company";
import { ToastStack, ToastStackProvider } from "@/components/arc/toast-stack/toast-stack";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Offertestudio",
  description: "Offertes opbouwen, versturen en opvolgen.",
};

// Runs before paint so the saved or system theme applies without a flash.
const themeScript = `(function(){try{var t=localStorage.getItem("theme");if(t!=="light"&&t!=="dark"){t=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"}document.documentElement.dataset.theme=t}catch(e){}})()`;

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const company = await getCompany();
  return (
    <html
      lang="nl-BE"
      data-accent="coral"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        <style dangerouslySetInnerHTML={{ __html: accentCss(company.accent_color) }} />
      </head>
      <body className="min-h-full flex flex-col">
        <ToastStackProvider>
          {children}
          <ToastStack label="Meldingen" className="no-print" />
        </ToastStackProvider>
      </body>
    </html>
  );
}
