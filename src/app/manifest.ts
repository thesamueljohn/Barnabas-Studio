import type { MetadataRoute } from "next";

/** Lets the browser offer to install Barnabas Studio as an app. No brand artwork is invented: the icon is a neutral monogram. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Barnabas Studio",
    short_name: "Barnabas",
    description: "Design once. Create endlessly.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#faf9f7",
    theme_color: "#2f6f5e",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" }],
  };
}
