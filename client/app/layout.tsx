import type { Metadata } from "next";
import { Toaster } from "@/components/feedback/toaster";
import "./globals.css";

export const metadata: Metadata = {
  title: "Bechedaw.com | Give good things another story",
  description: "Discover pre-loved finds and share useful things with your community on Bechedaw.com.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" data-scroll-behavior="smooth">
      <body>{children}<Toaster /></body>
    </html>
  );
}
