import localFont from "next/font/local";

/** Fonts for the app chrome (not the canvas). Same self-hosted files as the catalog. */
export const uiSans = localFont({
  variable: "--font-inter",
  display: "swap",
  src: [{ path: "./files/inter/inter-latin-wght-normal.woff2", weight: "100 900", style: "normal" }],
});

export const uiDisplay = localFont({
  variable: "--font-display",
  display: "swap",
  src: [{ path: "./files/fraunces/fraunces-latin-wght-normal.woff2", weight: "100 900", style: "normal" }],
});
