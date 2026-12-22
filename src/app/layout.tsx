import type { Metadata, Viewport } from "next";
import { Heebo } from "next/font/google";
import "./globals.css";

const heebo = Heebo({ variable: "--font-heebo", subsets: ["hebrew", "latin"] });

export const metadata: Metadata = {
  title: "הקונסולה",
  description: "הקונסולה: המקום של עובדי 100FM, 91FM ו-89.1FM",
  appleWebApp: { capable: true, title: "הקונסולה", statusBarStyle: "black" },
};

// Android's install event can fire before React loads, so it is kept here for the "התקנה לנייד" button on /login.
const KEEP_INSTALL_PROMPT =
  'addEventListener("beforeinstallprompt",function(e){e.preventDefault();window.installPrompt=e})';

export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="he" dir="rtl">
      <body className={`${heebo.variable} antialiased`}>
        <script dangerouslySetInnerHTML={{ __html: KEEP_INSTALL_PROMPT }} />
        {children}
      </body>
    </html>
  );
}
