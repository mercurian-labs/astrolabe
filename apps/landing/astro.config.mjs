import { defineConfig } from "astro/config";

export default defineConfig({
  // The public origin: canonical URLs and the share cards' absolute addresses are built on it.
  site: "https://almagist.app",
  // The page was written as hand-set HTML; keep its whitespace as written.
  compressHTML: false,
  // Notes renamed when projects replaced wikis.
  redirects: {
    "/notes/wikis": "/notes/project-docs",
    "/notes/amendments": "/notes/drafts",
  },
  server: {
    port: Number(process.env.PORT ?? 4174),
  },
});
