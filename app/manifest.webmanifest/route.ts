/**
 * The member app's web manifest. It is linked from the member pages only, so adding the
 * public landing page to a home screen stays a bookmark, and installing from the app opens Today.
 */
export const dynamic = "force-static";

export function GET() {
  const manifest = {
    id: "/app/today",
    name: "Circles",
    short_name: "Circles",
    description: "Your private network.",
    start_url: "/app/today",
    scope: "/app",
    display: "standalone",
    orientation: "portrait",
    background_color: "#000000",
    theme_color: "#000000",
    categories: ["social", "lifestyle"],
    icons: [
      { src: "/app-icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/app-icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/app-icon-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
  return new Response(JSON.stringify(manifest), {
    headers: { "Content-Type": "application/manifest+json", "Cache-Control": "public, max-age=3600" },
  });
}
