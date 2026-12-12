// Build-time loader and wikilink graph resolver for src/content/notes/*.md.
import type { MarkdownInstance } from "astro";

export const PILLARS = [
  "Understanding",
  "Code",
  "Knowledge",
  "Agents",
  "Workspace",
  "Shipping",
] as const;
export type Pillar = (typeof PILLARS)[number];

export const SURFACES = ["web", "desktop", "mobile"] as const;
export type Surface = (typeof SURFACES)[number];

// The properties a note carries, as Obsidian and Astrolabe read them (product-map.base shows them).
export interface NoteFrontmatter {
  title: string;
  pillar: Pillar;
  summary: string;
  order: number;
  /** Astrolabe's own layer, or what it inherits from T3 Code. */
  from: "Astrolabe" | "T3 Code";
  surfaces: Surface[];
  /** Where a person finds it in the app. */
  reach: string;
  /** The verify-astrolabe feature files that walk it. */
  walk?: string[];
  /** The day a live walk last proved it, as YYYY-MM-DD. */
  walked?: string;
}

export interface NoteLink {
  slug: string;
  title: string;
  pillar: Pillar;
  rel?: string;
}

export interface NoteRecord extends NoteFrontmatter {
  slug: string;
  html: string;
  raw: string;
  outgoing: NoteLink[];
  backlinks: NoteLink[];
}

export interface PopoverRelated {
  slug: string;
  title: string;
  rel?: string;
}

export interface PopoverEntry {
  slug: string;
  title: string;
  pillar: Pillar;
  summary: string;
  related: PopoverRelated[];
}

export type PopoverManifest = Record<string, PopoverEntry>;

const compiledModules = import.meta.glob<MarkdownInstance<NoteFrontmatter>>(
  "../content/notes/*.md",
  { eager: true },
);
const rawModules = import.meta.glob<string>("../content/notes/*.md", {
  query: "?raw",
  import: "default",
  eager: true,
});

const CODE_BLOCK_RE = /(<pre\b[^>]*>[\s\S]*?<\/pre>|<code\b[^>]*>[\s\S]*?<\/code>)/gi;
const WIKILINK_RE = /\[\[([^\]|]+?)(?:\|([^\]]+?))?\]\]/g;
const REL_SUFFIX_RE = /^(.*?)\s+@([a-z0-9_-]+)$/i;

function slugFromPath(filePath: string): string {
  const name = filePath.split("/").pop();
  if (!name) {
    throw new Error(`Unable to derive note slug from path "${filePath}".`);
  }
  return name.replace(/\.md$/, "");
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function isPillar(value: unknown): value is Pillar {
  return typeof value === "string" && (PILLARS as readonly string[]).includes(value);
}

const isStringList = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === "string");

function propertyProblem(fm: NoteFrontmatter): string | null {
  if (typeof fm?.title !== "string") return "title";
  if (!isPillar(fm.pillar)) return `pillar (one of ${PILLARS.join(", ")})`;
  if (typeof fm.summary !== "string") return "summary";
  if (typeof fm.order !== "number") return "numeric order";
  if (fm.from !== "Astrolabe" && fm.from !== "T3 Code") return 'from ("Astrolabe" or "T3 Code")';
  if (
    !isStringList(fm.surfaces) ||
    !fm.surfaces.every((s) => (SURFACES as readonly string[]).includes(s))
  )
    return `surfaces (a list of ${SURFACES.join(", ")})`;
  if (typeof fm.reach !== "string") return "reach";
  if (fm.walk !== undefined && !isStringList(fm.walk)) return "walk (a list)";
  if (fm.walked !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(String(fm.walked)))
    return 'walked (a quoted "YYYY-MM-DD")';
  return null;
}

interface RawNoteMeta {
  slug: string;
  frontmatter: NoteFrontmatter;
  doc: MarkdownInstance<NoteFrontmatter>;
  raw: string;
}

const rawEntries = new Map<string, RawNoteMeta>();

for (const [filePath, doc] of Object.entries(compiledModules)) {
  const slug = slugFromPath(filePath);
  const raw = rawModules[filePath];
  if (typeof raw !== "string") {
    throw new Error(`Missing raw Markdown source for note "${slug}".`);
  }
  const fm = doc.frontmatter;
  const problem = propertyProblem(fm);
  if (problem) {
    throw new Error(`Invalid frontmatter in "${slug}.md": expected ${problem}.`);
  }
  rawEntries.set(slug, { slug, frontmatter: fm, doc, raw });
}

function transformWikilinks(
  sourceSlug: string,
  compiledHtml: string,
): { html: string; outgoing: NoteLink[] } {
  const outgoingMap = new Map<string, NoteLink>();

  const parts = compiledHtml.split(CODE_BLOCK_RE);
  const transformed = parts
    .map((segment, index) => {
      // Odd capture segments are <pre>...</pre> or <code>...</code> blocks.
      if (index % 2 === 1) return segment;
      return segment.replace(WIKILINK_RE, (_full, rawTarget: string, rawPipe?: string) => {
        let targetSlug = rawTarget.trim();
        let label = "";
        let rel: string | undefined;

        if (rawPipe !== undefined) {
          const trimmedPipe = rawPipe.trim();
          const relMatch = REL_SUFFIX_RE.exec(trimmedPipe);
          if (relMatch) {
            label = (relMatch[1] ?? "").trim();
            rel = (relMatch[2] ?? "").trim();
          } else {
            label = trimmedPipe;
          }
        } else {
          const relMatch = REL_SUFFIX_RE.exec(targetSlug);
          if (relMatch) {
            targetSlug = (relMatch[1] ?? "").trim();
            rel = (relMatch[2] ?? "").trim();
          }
        }

        const target = rawEntries.get(targetSlug);
        if (!target) {
          throw new Error(
            `Broken wikilink "[[${rawTarget}]]" in "${sourceSlug}.md": target note "${targetSlug}" does not exist.`,
          );
        }

        const linkLabel = label || target.frontmatter.title;
        const existing = outgoingMap.get(targetSlug);
        if (!existing || (!existing.rel && rel)) {
          outgoingMap.set(targetSlug, {
            slug: targetSlug,
            title: target.frontmatter.title,
            pillar: target.frontmatter.pillar,
            ...(rel ? { rel } : {}),
          });
        }

        const relAttr = rel ? ` data-wl-rel="${escapeHtml(rel)}"` : "";
        return `<a class="wl" href="/notes/${escapeHtml(targetSlug)}" data-wl="${escapeHtml(targetSlug)}"${relAttr}>${escapeHtml(linkLabel)}</a>`;
      });
    })
    .join("");

  return { html: transformed, outgoing: [...outgoingMap.values()] };
}

const noteMap = new Map<string, NoteRecord>();

await Promise.all(
  [...rawEntries.values()].map(async ({ slug, frontmatter, doc, raw }) => {
    const compiled = await doc.compiledContent();
    const { html, outgoing } = transformWikilinks(slug, compiled);
    noteMap.set(slug, {
      slug,
      ...frontmatter,
      html,
      raw,
      outgoing,
      backlinks: [],
    });
  }),
);

const sortedNotes = [...noteMap.values()].sort((a, b) => a.order - b.order);

for (const source of sortedNotes) {
  for (const link of source.outgoing) {
    const target = noteMap.get(link.slug);
    if (!target) continue;
    if (target.backlinks.some((item) => item.slug === source.slug)) continue;
    target.backlinks.push({
      slug: source.slug,
      title: source.title,
      pillar: source.pillar,
      ...(link.rel ? { rel: link.rel } : {}),
    });
  }
}

const popoverManifest: PopoverManifest = {};

for (const note of sortedNotes) {
  const related: PopoverRelated[] = [];
  const seen = new Set<string>();
  for (const item of [...note.outgoing, ...note.backlinks]) {
    if (seen.has(item.slug)) continue;
    seen.add(item.slug);
    related.push({
      slug: item.slug,
      title: item.title,
      ...(item.rel ? { rel: item.rel } : {}),
    });
    if (related.length >= 3) break;
  }

  popoverManifest[note.slug] = {
    slug: note.slug,
    title: note.title,
    pillar: note.pillar,
    summary: note.summary,
    related,
  };
}

export function getAllNotes(): NoteRecord[] {
  return sortedNotes;
}

export function getNote(slug: string): NoteRecord {
  const note = noteMap.get(slug);
  if (!note) {
    throw new Error(`Unknown note slug "${slug}".`);
  }
  return note;
}

export function getPopoverManifest(): PopoverManifest {
  return popoverManifest;
}
