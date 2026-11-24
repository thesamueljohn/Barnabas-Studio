import type { MetadataRoute } from "next";

/**
 * Lets the browser install Barnabas Studio as a desktop/mobile app. No brand artwork is invented: the icons are a
 * neutral monogram (regenerate with scripts/make-icons.mjs). `.tbcs` files can be opened with the installed app.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Barnabas Studio",
    short_name: "Barnabas",
    description: "Design once. Create endlessly.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#faf9f7",
    theme_color: "#2f6f5e",
    categories: ["graphics", "design", "productivity"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
    ],
    shortcuts: [
      { name: "Templates", url: "/templates", description: "Browse starter templates" },
      { name: "Bulk create", url: "/bulk", description: "Make many designs from a spreadsheet" },
      { name: "Brand Kit", url: "/brand", description: "Your colours, fonts and logos" },
    ],
    // Double-clicking a .tbcs project file opens it here; the page reads it through window.launchQueue.
    file_handlers: [{ action: "/", accept: { "application/x-barnabas-project": [".tbcs"] } }],
    // One window: opening a file or a shortcut focuses it instead of starting a second copy.
    launch_handler: { client_mode: "focus-existing" },
  };
}
