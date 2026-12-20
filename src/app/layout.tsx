import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "Stickman Keyboard Fighter",
  description:
    "Frame-by-frame stickman fighting game: jump, guard, combo and KO — offline AI, practice and online rooms.",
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
