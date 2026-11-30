import type { Metadata, Viewport } from "next";
import { appleStartupImages, pwaTheme } from "@/lib/pwa";
import "./globals.css";

const title = "Sottolalbero — Organizza il tuo Secret Santa";
const description =
  "Crea il tuo gruppo, invita gli amici e scarta un regalo digitale per scoprire a chi fare il tuo regalo. Gli abbinamenti sono privati.";
const site = new URL("https://secret-santa-navy-gamma.vercel.app");

export const metadata: Metadata = {
  metadataBase: site,
  title,
  description,
  applicationName: "Sottolalbero",
  manifest: "/manifest.webmanifest",
  icons: { apple: { url: "/pwa/apple-touch-icon.png", sizes: "180x180", type: "image/png" } },
  appleWebApp: {
    capable: true,
    title: "Sottolalbero",
    statusBarStyle: "black-translucent",
    startupImage: appleStartupImages,
  },
  alternates: { canonical: "/" },
  openGraph: {
    title,
    description,
    type: "website",
    locale: "it_IT",
    url: "/",
    siteName: "Sottolalbero",
  },
  twitter: {
    card: "summary_large_image",
    title,
    description,
    images: ["/opengraph-image.jpg"],
  },
  robots:
    process.env.VERCEL_ENV === "preview"
      ? { index: false, follow: false }
      : { index: true, follow: true },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: pwaTheme,
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="it">
      <body>{children}</body>
    </html>
  );
}
