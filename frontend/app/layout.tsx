import type { Metadata, Viewport } from "next";
import "@fontsource-variable/manrope";
import "@fontsource-variable/fraunces";
import "@fontsource-variable/noto-sans-arabic";
import "./globals.css";
import { Providers } from "@/components/providers";

export const metadata: Metadata = {
  title: {
    default: "TeeGrid — The living operating system for modern golf",
    template: "%s · TeeGrid",
  },
  description:
    "Tee sheet, point of sale, members, and a real double-entry ledger in one calm, beautifully composed club operating system.",
  applicationName: "TeeGrid",
  keywords: ["golf club software", "tee sheet", "golf POS", "club management", "Saudi golf"],
};

export const viewport: Viewport = {
  themeColor: "#0b3b2e",
  colorScheme: "light",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" dir="ltr" suppressHydrationWarning>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
