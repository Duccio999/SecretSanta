import type { Metadata } from "next";
import "./globals.css";

const title = "Sottolalbero — Organizza il tuo Secret Santa";
const description =
  "Crea il tuo gruppo, invita gli amici e scarta un regalo digitale per scoprire a chi fare il tuo regalo. Gli abbinamenti sono privati.";
const site = new URL("https://secret-santa-navy-gamma.vercel.app");

export const metadata: Metadata = {
  metadataBase: site,
  title,
  description,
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

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="it">
      <body>{children}</body>
    </html>
  );
}
