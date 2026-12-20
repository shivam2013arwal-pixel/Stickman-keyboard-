import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "Keyboard Warrior Stickman",
  description:
    "Type words. Land hits. Every letter is a strike, Space is a heavy hit — five-level stickman typing beat'em up.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="bg-[#07070d] text-white antialiased">{children}</body>
    </html>
  );
}
