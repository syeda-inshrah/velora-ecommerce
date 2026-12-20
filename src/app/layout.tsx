import type { Metadata, Viewport } from "next";
import "@fontsource/hedvig-letters-serif/latin-400.css";
import "@fontsource-variable/hanken-grotesk/wght.css";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.APP_ORIGIN || "http://localhost:3500"),
  title: { default: "Velora: things for the whole day", template: "%s | Velora" },
  description: "A fictional home, desk, wellness and travel store with a working shopping assistant. Demonstration only.",
  robots: { index: false, follow: false },
};
export const viewport: Viewport = { themeColor: "#f7f4ed", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
