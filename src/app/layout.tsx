import type { Metadata } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";

const display = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-display",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Builder Day Mural",
  description:
    "A collaborative Toronto mural drawn live at Supabase Builder Day.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`h-full antialiased ${display.variable}`}>
      <body className="min-h-full flex flex-col font-data">{children}</body>
    </html>
  );
}
