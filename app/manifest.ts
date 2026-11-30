import type { MetadataRoute } from "next";
import { pwaTheme } from "@/lib/pwa";

export default function manifest(): MetadataRoute.Manifest {
  const icon = { src: "/pwa/icon-192.png", sizes: "192x192", type: "image/png" };
  return {
    id: "/",
    name: "Sottolalbero",
    short_name: "Sottolalbero",
    description: "Organizza i tuoi Secret Santa e ritrova tutti i tuoi gruppi.",
    lang: "it",
    start_url: "/",
    scope: "/",
    display: "standalone",
    theme_color: pwaTheme,
    background_color: pwaTheme,
    categories: ["lifestyle", "entertainment"],
    icons: [
      { ...icon, purpose: "any" },
      { src: "/pwa/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/pwa/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [{ name: "I miei Secret Santa", url: "/?vista=gruppi", icons: [icon] }],
    prefer_related_applications: false,
    related_applications: [{ platform: "webapp", url: "/manifest.webmanifest", id: "/" }],
  };
}
