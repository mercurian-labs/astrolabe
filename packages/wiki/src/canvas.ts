/**
 * JSON Canvas (https://jsoncanvas.org/spec/1.0/): reading one, writing it back as Obsidian writes
 * it, and comparing two versions. This file is what clients import, the
 * phone's engine included: it must stay free of the wiki's parsers.
 */

export * from "./canvasPlace.ts";
export * from "./canvasOrder.ts";
import {
  canvasLayerOf,
  canvasOrderKeysBetween,
  canvasStack,
  isCanvasOrderKey,
} from "./canvasOrder.ts";
import { insideGroup } from "./canvasPlace.ts";

export type CanvasSide = "top" | "right" | "bottom" | "left";

interface CanvasNodeBase {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  /** A preset, "1" to "6", or a hex colour. */
  readonly color?: string;
}

/** A text card's outline other than the rectangle, which other apps draw it as. */
export type CanvasShape = "ellipse" | "diamond";

export type CanvasDash = "solid" | "dashed" | "dotted";
export type CanvasCorners = "round" | "sharp";
/** How hand-drawn a line looks: 0 is clean, as a line with none is; 1 and 2 are rougher. */
export type CanvasSloppiness = 0 | 1 | 2;
/** How an arrow runs between its ends. Left out, it curves, as it always has. */
export type CanvasRoute = "curved" | "straight" | "elbow";

/**
 * How a card, section, arrow or drawing is drawn beyond its `color`, which stays the stroke's so
 * other apps still show it. Kept under `almagist.style`; what's left out draws as it always has.
 */
export interface CanvasStyle {
  /** A preset, a hex colour, or "none". Left out, a card's fill is tinted from its `color`. */
  readonly fill?: string;
  /** The line's width in board units. */
  readonly width?: number;
  readonly dash?: CanvasDash;
  /** Boxes only: cards drawn as rectangles, and sections. */
  readonly corners?: CanvasCorners;
  /** 0 to 1. */
  readonly opacity?: number;
  readonly sloppiness?: CanvasSloppiness;
  /** Arrows only. Worked out where it's drawn, never stored: other apps draw their own. */
  readonly route?: CanvasRoute;
}

/** Wider than this reads as a fill, not a line. */
export const CANVAS_MAX_STYLE_WIDTH = 64;

interface Styled {
  readonly almagist?: { readonly style?: CanvasStyle; readonly z?: string };
}

export interface CanvasTextNode extends CanvasNodeBase {
  readonly type: "text";
  readonly text: string;
  readonly almagist?: {
    readonly shape?: CanvasShape;
    readonly style?: CanvasStyle;
    /** Where it stacks among the board's cards, arrows and drawings: see `canvasStack`. */
    readonly z?: string;
  };
}

/** Code a link card cites. Kept beside `url` so the card still works away from the product. */
export interface CanvasCodeReference {
  /** On a thread's board, the project folder `path` is in, by key; absent for the project's own. */
  readonly root?: string;
  readonly path: string;
  readonly lines?: readonly [number, number];
  readonly repository?: string;
  readonly commit?: string;
}

export interface CanvasLinkNode extends CanvasNodeBase {
  readonly type: "link";
  /** Empty only on a code card in a thread, which has no link until it is saved to a wiki. */
  readonly url: string;
  readonly almagist?: {
    readonly caption?: string;
    readonly code?: CanvasCodeReference;
    readonly style?: CanvasStyle;
    readonly z?: string;
  };
}

export interface CanvasFileNode extends CanvasNodeBase, Styled {
  readonly type: "file";
  /** Its path from the wiki's root, any depth, extension included. */
  readonly file: string;
  /** A note's `#Heading` or `#^block`, or a base's `#View`. */
  readonly subpath?: string;
}

export interface CanvasGroupNode extends CanvasNodeBase, Styled {
  readonly type: "group";
  readonly label?: string;
  /** An image's path from the wiki's root. */
  readonly background?: string;
  /** `ratio` or `repeat`; a group with none covers, as Obsidian writes it. */
  readonly backgroundStyle?: string;
}

export type CanvasNode = CanvasTextNode | CanvasLinkNode | CanvasFileNode | CanvasGroupNode;

export interface CanvasEdge extends Styled {
  readonly id: string;
  readonly fromNode: string;
  readonly toNode: string;
  readonly fromSide?: CanvasSide;
  readonly toSide?: CanvasSide;
  readonly fromEnd?: "none" | "arrow";
  readonly toEnd?: "none" | "arrow";
  readonly color?: string;
  readonly label?: string;
}

/**
 * One end of a hand-drawn arrow: a point on the board, or on a node, which it follows. On a node
 * it's the middle of `side`, or with `at`, that share of the node's width and height, on `side`.
 */
export type CanvasInkEnd =
  | { readonly x: number; readonly y: number }
  | {
      readonly node: string;
      readonly side: CanvasSide;
      readonly at?: readonly [number, number];
    };

/** A long scribble simplifies to a few hundred; the board simplifies harder past this. */
export const CANVAS_MAX_STROKE_POINTS = 1_000;

/** A freehand line. `points` are x, y pairs from `x`, `y`, so moving it moves only those two. */
export interface CanvasInkStroke extends Styled {
  readonly id: string;
  readonly type: "stroke";
  readonly x: number;
  readonly y: number;
  readonly points: ReadonlyArray<number>;
  /** 0 to 1, one for each point. A stroke with it is ink, drawn wider where pressed harder. */
  readonly pressure?: ReadonlyArray<number>;
  readonly color?: string;
}

/**
 * An arrow or line with an end that isn't on a node, or what an edge can't hold: an end off a
 * side's middle, or bends. One with both ends on side middles is an edge.
 */
export interface CanvasInkArrow extends Styled {
  readonly id: string;
  readonly type: "arrow";
  readonly from: CanvasInkEnd;
  readonly to: CanvasInkEnd;
  /** As an edge's: none at `from` and an arrowhead at `to` when left out. */
  readonly fromEnd?: "none" | "arrow";
  readonly toEnd?: "none" | "arrow";
  /** The points it bends at between its ends, as x, y pairs on the board. An elbow leaves them. */
  readonly bends?: ReadonlyArray<number>;
  readonly color?: string;
  readonly label?: string;
}

/** What a person drew by hand, which JSON Canvas has no node for. */
export type CanvasInk = CanvasInkStroke | CanvasInkArrow;

/** What a board draws. A file's exact contents live in the document `parseCanvas` returns. */
export interface CanvasData {
  /** Without order keys, earlier nodes draw beneath later ones: `canvasStack` says how they draw. */
  readonly nodes: ReadonlyArray<CanvasNode>;
  readonly edges: ReadonlyArray<CanvasEdge>;
  /** Kept under `almagist` at the file's top level, which Obsidian writes back untouched, as
   * `drawings`; without order keys, above the cards in the file's order. */
  readonly drawings?: ReadonlyArray<CanvasInk>;
}

export interface CanvasBounds {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** What a board covers: its cards and groups, and its drawings. */
export function canvasBounds(
  data: Pick<CanvasData, "nodes"> & Pick<Partial<CanvasData>, "drawings">,
): CanvasBounds {
  const nodes = new Map(data.nodes.map((node) => [node.id, node]));
  const drawn = (data.drawings ?? []).flatMap((ink) => canvasInkBounds(ink, nodes) ?? []);
  if (data.nodes.length === 0 && drawn.length === 0) return { x: 0, y: 0, width: 0, height: 0 };
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const node of [...data.nodes, ...drawn]) {
    left = Math.min(left, node.x);
    top = Math.min(top, node.y);
    right = Math.max(right, node.x + node.width);
    bottom = Math.max(bottom, node.y + node.height);
  }
  return { x: left, y: top, width: right - left, height: bottom - top };
}

const sideMiddle = (node: CanvasBounds, side: CanvasSide) => {
  switch (side) {
    case "top":
      return { x: node.x + node.width / 2, y: node.y };
    case "right":
      return { x: node.x + node.width, y: node.y + node.height / 2 };
    case "bottom":
      return { x: node.x + node.width / 2, y: node.y + node.height };
    case "left":
      return { x: node.x, y: node.y + node.height / 2 };
  }
};

/** Where an arrow's end is now; none when the node it was on is gone. */
export function canvasInkEnd(
  end: CanvasInkEnd,
  nodes: Pick<ReadonlyMap<string, CanvasBounds>, "get">,
): { readonly x: number; readonly y: number } | undefined {
  if (!("node" in end)) return end;
  const node = nodes.get(end.node);
  if (node === undefined) return undefined;
  if (end.at === undefined) return sideMiddle(node, end.side);
  return { x: node.x + end.at[0] * node.width, y: node.y + end.at[1] * node.height };
}

/** What a drawing covers; none for an arrow whose node is gone, which isn't drawn. */
export function canvasInkBounds(
  ink: CanvasInk,
  nodes: Pick<ReadonlyMap<string, CanvasBounds>, "get">,
): CanvasBounds | undefined {
  const xs: number[] = [];
  const ys: number[] = [];
  if (ink.type === "stroke") {
    for (let at = 0; at + 1 < ink.points.length; at += 2) {
      xs.push(ink.x + ink.points[at]!);
      ys.push(ink.y + ink.points[at + 1]!);
    }
  } else {
    const from = canvasInkEnd(ink.from, nodes);
    const to = canvasInkEnd(ink.to, nodes);
    if (from === undefined || to === undefined) return undefined;
    xs.push(from.x, to.x);
    ys.push(from.y, to.y);
    const bends = ink.bends ?? [];
    for (let at = 0; at + 1 < bends.length; at += 2) {
      xs.push(bends[at]!);
      ys.push(bends[at + 1]!);
    }
  }
  if (xs.length === 0) return undefined;
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

export const isCanvasFile = (file: string): boolean => /\.canvas$/i.test(file);

/** The groups a reader can jump to: those with a label, in the file's order. */
export const canvasGroups = (
  data: Pick<CanvasData, "nodes">,
): ReadonlyArray<{ readonly id: string; readonly label: string }> =>
  data.nodes.flatMap((node) =>
    node.type === "group" && node.label !== undefined ? [{ id: node.id, label: node.label }] : [],
  );

/**
 * The frame a link or embed names after its `#`: a group, by its label ignoring case, else by its
 * id. A frame is only ever a named group, so a board needs nothing beyond JSON Canvas to have one.
 */
export function canvasFrame(
  data: Pick<CanvasData, "nodes">,
  name: string,
): CanvasGroupNode | undefined {
  const wanted = name.trim().toLowerCase();
  if (wanted === "") return undefined;
  let byId: CanvasGroupNode | undefined;
  for (const node of data.nodes) {
    if (node.type !== "group") continue;
    if (node.label?.trim().toLowerCase() === wanted) return node;
    if (byId === undefined && node.id.toLowerCase() === wanted) byId = node;
  }
  return byId;
}

/** What a canvas's name can't hold: what a file name or a `[[link]]` would break on. */
const UNSAFE_NAME = /[\\/:*?"<>|#^[\]\p{Cc}]+/gu;
const MAX_NAME = 100;

/** A canvas's file name, from its title: what a link or an embed calls it, `.canvas` included. */
export function canvasFileName(title: string): string {
  const name = title
    .replace(UNSAFE_NAME, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\.canvas$/i, "")
    .replace(/^[.\s]+/, "")
    .slice(0, MAX_NAME)
    .trim();
  return `${name === "" ? "Canvas" : name}.canvas`;
}

/** How a link names a canvas, with or without `.canvas`, ignoring case. */
export const canvasNameKey = (name: string): string =>
  name
    .trim()
    .replace(/\.canvas$/i, "")
    .trim()
    .normalize("NFC")
    .toLowerCase();

/** The title a new canvas takes so no earlier one shares its file name: its own, else numbered. */
export function canvasUniqueTitle(title: string, earlier: Iterable<string>): string {
  const taken = new Set([...earlier].map((each) => canvasNameKey(canvasFileName(each))));
  const own = canvasFileName(title).replace(/\.canvas$/i, "");
  if (!taken.has(canvasNameKey(own))) return title;
  for (let next = 2; ; next++) {
    const suffix = ` ${next}`;
    const maxBase = Math.max(1, MAX_NAME - suffix.length);
    const candidate = `${own.slice(0, maxBase).trimEnd()}${suffix}`;
    if (!taken.has(canvasNameKey(candidate))) {
      const trimmed = title.trim();
      const titled = `${trimmed.slice(0, maxBase).trimEnd()}${suffix}`;
      return canvasNameKey(canvasFileName(titled)) === canvasNameKey(candidate)
        ? titled
        : candidate;
    }
  }
}

/** What a link or embed writes after the `#` for a frame: its label, else its id when the label can't be written. */
const canvasFrameRef = (group: { readonly id: string; readonly label: string }): string =>
  /[\]|#^[]/.test(group.label) || group.label.trim() === "" ? group.id : group.label.trim();

/** Ready-to-write embeds of a board: the whole of it, then each of its frames. */
export function canvasEmbeds(file: string, data: Pick<CanvasData, "nodes">): string[] {
  return [
    `![[${file}]]`,
    ...canvasGroups(data).map((group) => `![[${file}#${canvasFrameRef(group)}]]`),
  ];
}

/** The cards a frame holds: those wholly inside its group, groups inside it included. */
export const canvasFrameCards = (
  data: Pick<CanvasData, "nodes">,
  group: CanvasBounds & { readonly id: string },
): ReadonlySet<string> =>
  new Set(
    data.nodes
      .filter((node) => node.id !== group.id && insideGroup(group, node))
      .map((node) => node.id),
  );

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const number = (value: unknown, fallback: number) =>
  typeof value === "number" && Number.isFinite(value) ? value : fallback;
const text = (value: unknown) => (typeof value === "string" ? value : undefined);
const side = (value: unknown) =>
  value === "top" || value === "right" || value === "bottom" || value === "left"
    ? value
    : undefined;
const end = (value: unknown) => (value === "none" || value === "arrow" ? value : undefined);

/** A kept card holds its code on `almagist` itself; a thread's board nests it under `code`. */
function codeReference(almagist: unknown): CanvasCodeReference | undefined {
  if (!isRecord(almagist)) return undefined;
  const value = isRecord(almagist.code) ? almagist.code : almagist;
  if (typeof value.path !== "string") return undefined;
  const { lines } = value;
  const root = text(value.root);
  const repository = text(value.repository);
  const commit = text(value.commit);
  return {
    ...(root === undefined ? {} : { root }),
    path: value.path,
    ...(Array.isArray(lines) && typeof lines[0] === "number" && typeof lines[1] === "number"
      ? { lines: [lines[0], lines[1]] as const }
      : {}),
    ...(repository === undefined ? {} : { repository }),
    ...(commit === undefined ? {} : { commit }),
  };
}

const finite = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);
/** A style as drawn: what it holds that this version can't use is left for the file to keep. */
export function canvasStyle(almagist: unknown): CanvasStyle | undefined {
  if (!isRecord(almagist) || !isRecord(almagist.style)) return undefined;
  const { fill, width, dash, corners, opacity, sloppiness, route } = almagist.style;
  const style: CanvasStyle = {
    ...(typeof fill === "string" && fill !== "" ? { fill } : {}),
    ...(finite(width) && width > 0 && width <= CANVAS_MAX_STYLE_WIDTH ? { width } : {}),
    ...(dash === "solid" || dash === "dashed" || dash === "dotted" ? { dash } : {}),
    ...(corners === "round" || corners === "sharp" ? { corners } : {}),
    ...(finite(opacity) && opacity >= 0 && opacity <= 1 ? { opacity } : {}),
    ...(sloppiness === 0 || sloppiness === 1 || sloppiness === 2 ? { sloppiness } : {}),
    ...(route === "curved" || route === "straight" || route === "elbow" ? { route } : {}),
  };
  return Object.keys(style).length === 0 ? undefined : style;
}

const orderKey = (almagist: unknown) =>
  isRecord(almagist) && isCanvasOrderKey(almagist.z) ? almagist.z : undefined;

/** What `almagist` holds that was read, or nothing when that's nothing. */
function kept<A extends Record<string, unknown>>(
  almagist: A,
): { almagist?: { [Key in keyof A]?: Exclude<A[Key], undefined> } } {
  const held = Object.fromEntries(
    Object.entries(almagist).filter(([, value]) => value !== undefined),
  );
  return Object.keys(held).length === 0
    ? {}
    : { almagist: held as { [Key in keyof A]?: Exclude<A[Key], undefined> } };
}

const styled = (raw: Record<string, unknown>) =>
  kept({ style: canvasStyle(raw.almagist), z: orderKey(raw.almagist) });

const shapeOf = (almagist: unknown): CanvasShape | undefined =>
  isRecord(almagist) && (almagist.shape === "ellipse" || almagist.shape === "diamond")
    ? almagist.shape
    : undefined;

const share = (value: unknown): value is number => finite(value) && value >= 0 && value <= 1;

function inkEnd(value: unknown): CanvasInkEnd | undefined {
  if (!isRecord(value)) return undefined;
  const on = side(value.side);
  if (typeof value.node === "string" && on !== undefined) {
    const { at } = value;
    // A share that isn't one is the side's middle, as older versions read every end.
    const [fx, fy] = Array.isArray(at) && at.length === 2 ? at : [];
    return {
      node: value.node,
      side: on,
      ...(share(fx) && share(fy) ? { at: [fx, fy] as const } : {}),
    };
  }
  return finite(value.x) && finite(value.y) ? { x: value.x, y: value.y } : undefined;
}

/** A drawing as drawn; none for a kind this version doesn't know, which the file keeps. */
function canvasInk(raw: Record<string, unknown>, id: string): CanvasInk | undefined {
  const color = text(raw.color);
  const colored = color === undefined ? {} : { color };
  if (raw.type === "stroke") {
    const { points } = raw;
    if (!finite(raw.x) || !finite(raw.y) || !Array.isArray(points)) return undefined;
    if (points.length < 2 || points.length % 2 !== 0 || !points.every(finite)) return undefined;
    const { pressure } = raw;
    // Pressure that doesn't fit its points draws as a stroke without any.
    const pressed =
      Array.isArray(pressure) &&
      pressure.length === points.length / 2 &&
      pressure.every((each) => finite(each) && each >= 0 && each <= 1);
    return {
      id,
      type: "stroke",
      x: raw.x,
      y: raw.y,
      points: points as number[],
      ...(pressed ? { pressure: pressure as number[] } : {}),
      ...colored,
      ...styled(raw),
    };
  }
  if (raw.type === "arrow") {
    const from = inkEnd(raw.from);
    const to = inkEnd(raw.to);
    if (from === undefined || to === undefined) return undefined;
    const label = text(raw.label);
    const fromEnd = end(raw.fromEnd);
    const toEnd = end(raw.toEnd);
    const { bends } = raw;
    // Bends that aren't whole points draw as a line without them.
    const bent =
      Array.isArray(bends) &&
      bends.length > 0 &&
      bends.length % 2 === 0 &&
      bends.length <= CANVAS_MAX_STROKE_POINTS * 2 &&
      bends.every(finite);
    return {
      id,
      type: "arrow",
      from,
      to,
      ...(fromEnd === undefined ? {} : { fromEnd }),
      ...(toEnd === undefined ? {} : { toEnd }),
      ...(bent ? { bends: bends as number[] } : {}),
      ...colored,
      ...(label === undefined ? {} : { label }),
      ...styled(raw),
    };
  }
  return undefined;
}

/** The card a node draws as; none for a type this version doesn't know, which Obsidian skips too. */
function canvasNode(raw: Record<string, unknown>, id: string): CanvasNode | undefined {
  const color = text(raw.color);
  const base = {
    id,
    x: number(raw.x, 0),
    y: number(raw.y, 0),
    width: number(raw.width, 100),
    height: number(raw.height, 100),
    ...(color === undefined ? {} : { color }),
  };
  switch (raw.type) {
    case "text": {
      const shape = shapeOf(raw.almagist);
      return {
        ...base,
        type: "text",
        text: text(raw.text) ?? "",
        ...kept({ shape, style: canvasStyle(raw.almagist), z: orderKey(raw.almagist) }),
      };
    }
    case "file": {
      const subpath = text(raw.subpath);
      return {
        ...base,
        type: "file",
        file: text(raw.file) ?? "",
        ...(subpath === undefined ? {} : { subpath }),
        ...styled(raw),
      };
    }
    case "link": {
      const almagist = isRecord(raw.almagist) ? raw.almagist : undefined;
      return {
        ...base,
        type: "link",
        url: text(raw.url) ?? "",
        ...kept({
          caption: text(almagist?.caption),
          code: codeReference(almagist),
          style: canvasStyle(almagist),
          z: orderKey(almagist),
        }),
      };
    }
    case "group": {
      const label = text(raw.label);
      const background = text(raw.background);
      const backgroundStyle = text(raw.backgroundStyle);
      return {
        ...base,
        type: "group",
        ...(label === undefined ? {} : { label }),
        ...(background === undefined ? {} : { background }),
        ...(backgroundStyle === undefined ? {} : { backgroundStyle }),
        ...styled(raw),
      };
    }
    default:
      return undefined;
  }
}

function canvasEdge(raw: Record<string, unknown>, id: string): CanvasEdge | undefined {
  const { fromNode, toNode } = raw;
  if (typeof fromNode !== "string" || typeof toNode !== "string") return undefined;
  const fromSide = side(raw.fromSide);
  const toSide = side(raw.toSide);
  const fromEnd = end(raw.fromEnd);
  const toEnd = end(raw.toEnd);
  const color = text(raw.color);
  const label = text(raw.label);
  return {
    id,
    fromNode,
    toNode,
    ...(fromSide === undefined ? {} : { fromSide }),
    ...(toSide === undefined ? {} : { toSide }),
    ...(fromEnd === undefined ? {} : { fromEnd }),
    ...(toEnd === undefined ? {} : { toEnd }),
    ...(color === undefined ? {} : { color }),
    ...(label === undefined ? {} : { label }),
    ...styled(raw),
  };
}

/** A list's entries by the ids they draw under, unique though a file's may repeat or be missing. */
export function canvasEntries(
  list: unknown,
  prefix: string,
): ReadonlyArray<{ readonly id: string; readonly raw: Record<string, unknown> }> {
  const seen = new Set<string>();
  return (Array.isArray(list) ? list : []).flatMap((raw: unknown, position) => {
    if (!isRecord(raw)) return [];
    const named = typeof raw.id === "string" && raw.id !== "" ? raw.id : `${prefix}-${position}`;
    const id = seen.has(named) ? `${named}~${position}` : named;
    seen.add(id);
    return [{ id, raw }];
  });
}

const drawn = <A>(
  list: unknown,
  prefix: string,
  read: (raw: Record<string, unknown>, id: string) => A | undefined,
): A[] =>
  canvasEntries(list, prefix).flatMap(({ id, raw }) => {
    const item = read(raw, id);
    return item === undefined ? [] : [item];
  });

/** The JSON Canvas extension key boards were written under before the product became Almagist. */
const LEGACY_KEY = "astrolabe";

/** `raw` with its legacy key folded into `almagist`, where either sat; `almagist` wins a clash. */
function upgradedKey(raw: Record<string, unknown>): Record<string, unknown> {
  if (!(LEGACY_KEY in raw)) return raw;
  const { [LEGACY_KEY]: legacy, almagist } = raw;
  const value =
    almagist === undefined
      ? legacy
      : isRecord(legacy) && isRecord(almagist)
        ? { ...legacy, ...almagist }
        : almagist;
  const at = "almagist" in raw ? "almagist" : LEGACY_KEY;
  return Object.fromEntries(
    Object.entries(raw).flatMap(([key, item]): Array<[string, unknown]> =>
      key === at ? [["almagist", value]] : key === LEGACY_KEY ? [] : [[key, item]],
    ),
  );
}

function upgradedList(list: unknown): unknown {
  if (!Array.isArray(list)) return list;
  const next = list.map((item: unknown) => (isRecord(item) ? upgradedKey(item) : item));
  return next.some((item, position) => item !== list[position]) ? next : list;
}

/**
 * A file's JSON with what boards wrote under `astrolabe` moved to `almagist`, so older files read
 * and write back under the one key. The same document when there was nothing to move.
 */
export function canvasUpgraded(document: unknown): unknown {
  if (!isRecord(document)) return document;
  const top = upgradedKey(document);
  const nodes = upgradedList(top.nodes);
  const edges = upgradedList(top.edges);
  const extension = top.almagist;
  const drawings = isRecord(extension) ? upgradedList(extension.drawings) : undefined;
  if (
    top === document &&
    nodes === top.nodes &&
    edges === top.edges &&
    (!isRecord(extension) || drawings === extension.drawings)
  ) {
    return document;
  }
  return {
    ...top,
    ...("nodes" in top ? { nodes } : {}),
    ...("edges" in top ? { edges } : {}),
    ...(isRecord(extension) && "drawings" in extension
      ? { almagist: { ...extension, drawings } }
      : {}),
  };
}

/** A file's JSON as drawn: every card with what it needs, whatever the file left out. */
export function canvasData(file: unknown): CanvasData {
  const document = canvasUpgraded(file);
  if (!isRecord(document)) return { nodes: [], edges: [] };
  const nodes = drawn(document.nodes, "node", canvasNode);
  // A drawn arrow on a node that's gone draws nothing and can't be picked, so it isn't the board's.
  const ids = new Set(nodes.map((node) => node.id));
  const onBoard = (end: CanvasInkEnd) => !("node" in end) || ids.has(end.node);
  const drawings = (
    isRecord(document.almagist) ? drawn(document.almagist.drawings, "drawing", canvasInk) : []
  ).filter((ink) => ink.type !== "arrow" || (onBoard(ink.from) && onBoard(ink.to)));
  return {
    nodes,
    edges: drawn(document.edges, "edge", canvasEdge),
    ...(drawings.length === 0 ? {} : { drawings }),
  };
}

/** A board as a file holds it, which `canvasData` reads back. */
export const canvasDocument = (data: CanvasData) => {
  return {
    nodes: data.nodes,
    edges: data.edges,
    ...(data.drawings === undefined || data.drawings.length === 0
      ? {}
      : { almagist: { drawings: data.drawings } }),
  };
};

export type ParsedCanvas =
  | {
      readonly ok: true;
      /** The file as read. It alone is what writes back: `data` drops what doesn't draw. */
      readonly document: unknown;
      readonly data: CanvasData;
    }
  | { readonly ok: false; readonly error: string };

/** Reads a canvas as Obsidian opens one: only text that isn't JSON at all is refused. */
export function parseCanvas(source: string): ParsedCanvas {
  if (source.trim() === "") return { ok: true, document: {}, data: { nodes: [], edges: [] } };
  try {
    const document = canvasUpgraded(JSON.parse(source));
    return { ok: true, document, data: canvasData(document) };
  } catch (cause) {
    return { ok: false, error: cause instanceof Error ? cause.message : String(cause) };
  }
}

const isContainer = (value: unknown) => typeof value === "object" && value !== null;

function written(value: unknown, depth: number): string {
  if (!isContainer(value)) return JSON.stringify(value) ?? "null";
  const entries: ReadonlyArray<readonly [string | null, unknown]> = Array.isArray(value)
    ? value.map((item: unknown) => [null, item] as const)
    : Object.entries(value as object).filter(([, item]) => item !== undefined);
  const [open, close] = Array.isArray(value) ? ["[", "]"] : ["{", "}"];
  if (!entries.some(([, item]) => isContainer(item))) return JSON.stringify(value);
  const indent = "\t".repeat(depth + 1);
  const lines = entries.map(
    ([name, item]) =>
      `${indent}${name === null ? "" : `${JSON.stringify(name)}:`}${written(item, depth + 1)}`,
  );
  return `${open}\n${lines.join(",\n")}\n${"\t".repeat(depth)}${close}`;
}

/**
 * The bytes Obsidian writes for a canvas: tabs, LF, no spaces, no final newline. A container sits
 * on one line only when everything in it is a scalar; an empty `{}` or `[]` counts as a container.
 */
export const serializeCanvas = (document: unknown): string => written(document, 0);

/** How looks name a card's, arrow's or drawing's `almagist.style`. */
export const STYLE_KEY = "almagist.style";
/** And its order key, `almagist.z`. */
export const ORDER_KEY = "almagist.z";

/**
 * What a look's keys do to a card or arrow: anything not named here is what it says. An order
 * marks nothing of its own: a diff says once that the board's order changed.
 */
export interface CanvasLook {
  /** As a merge's preview names it, such as "position". */
  readonly name: string;
  readonly keys: ReadonlyArray<string>;
  readonly mark: "moved" | "restyled" | "order";
}

const ORDER_LOOK: CanvasLook = { name: "order", keys: [ORDER_KEY], mark: "order" };

export const CANVAS_CARD_LOOKS: ReadonlyArray<CanvasLook> = [
  { name: "position", keys: ["x", "y"], mark: "moved" },
  { name: "size", keys: ["width", "height"], mark: "moved" },
  { name: "colour", keys: ["color"], mark: "restyled" },
  { name: "background", keys: ["background", "backgroundStyle"], mark: "restyled" },
  { name: "style", keys: [STYLE_KEY], mark: "restyled" },
  ORDER_LOOK,
];

export const CANVAS_ARROW_LOOKS: ReadonlyArray<CanvasLook> = [
  { name: "sides", keys: ["fromSide", "toSide"], mark: "moved" },
  { name: "colour", keys: ["color"], mark: "restyled" },
  { name: "ends", keys: ["fromEnd", "toEnd"], mark: "restyled" },
  { name: "style", keys: [STYLE_KEY], mark: "restyled" },
  ORDER_LOOK,
];

/** A stroke's points and a drawn arrow's label are what it says; the rest is where and how. */
export const CANVAS_DRAWING_LOOKS: ReadonlyArray<CanvasLook> = [
  { name: "position", keys: ["x", "y"], mark: "moved" },
  { name: "ends", keys: ["from", "to"], mark: "moved" },
  { name: "bends", keys: ["bends"], mark: "moved" },
  { name: "colour", keys: ["color"], mark: "restyled" },
  { name: "arrowheads", keys: ["fromEnd", "toEnd"], mark: "restyled" },
  { name: "style", keys: [STYLE_KEY], mark: "restyled" },
  ORDER_LOOK,
];

/**
 * `raw` with `almagist.style` and `almagist.z` as keys of their own, as looks name them, so a
 * style or order that changed reads as that while the rest of `almagist` (a shape, a code card's
 * code) still says.
 */
export function canvasLookKeys(raw: Record<string, unknown>): Record<string, unknown> {
  if (!isRecord(raw.almagist) || !("style" in raw.almagist || "z" in raw.almagist)) return raw;
  const { style, z, ...almagist } = raw.almagist;
  return {
    ...raw,
    almagist: Object.keys(almagist).length === 0 ? undefined : almagist,
    [STYLE_KEY]: style,
    [ORDER_KEY]: z,
  };
}

/** What `canvasLookKeys` lifted, back where the file keeps it. */
export function canvasLookRaw(raw: Record<string, unknown>): Record<string, unknown> {
  if (!(STYLE_KEY in raw) && !(ORDER_KEY in raw)) return raw;
  const { [STYLE_KEY]: style, [ORDER_KEY]: z, ...rest } = raw;
  if (style === undefined && z === undefined) return rest;
  const almagist = {
    ...(isRecord(rest.almagist) ? rest.almagist : {}),
    ...(style === undefined ? {} : { style }),
    ...(z === undefined ? {} : { z }),
  };
  return { ...rest, almagist };
}

/** A file's drawings, the same way `canvasData` reads them. */
export const canvasDrawingEntries = (file: unknown) => {
  const document = canvasUpgraded(file);
  return canvasEntries(
    isRecord(document) && isRecord(document.almagist) ? document.almagist.drawings : undefined,
    "drawing",
  );
};

/** Same JSON, whatever order its keys were written in. */
const sorted = (_key: string, value: unknown) =>
  isRecord(value)
    ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
    : value;
export const sameJson = (a: unknown, b: unknown): boolean =>
  JSON.stringify(a, sorted) === JSON.stringify(b, sorted);

/** What a change does, strongest first. A moved or resized card alone is `moved`. */
export type CanvasMark = "added" | "removed" | "text" | "restyled" | "moved";

export interface CanvasChange {
  readonly id: string;
  readonly item: "card" | "arrow" | "drawing";
  /** The strongest thing that happened to it. */
  readonly mark: CanvasMark;
  /** What else did, so a card can read as changed and moved. */
  readonly also: ReadonlyArray<"restyled" | "moved">;
  /** How a person would name it. */
  readonly name: string;
  /** What it said before, when that's what changed. */
  readonly was: string | null;
}

export interface CanvasDiff {
  readonly changes: ReadonlyArray<CanvasChange>;
  /** What's on top of what changed among the things both versions hold, however many keys that took. */
  readonly order: boolean;
  /** Something outside the cards, arrows and drawings changed, which only the file's JSON shows. */
  readonly rest: boolean;
}

const NAME_CHARS = 60;

/** A line as it reads, without the marks that format it. */
const plainLine = (line: string): string =>
  line
    .replace(
      /!?\[\[([^\]|]*)(?:\|([^\]]*))?\]\]/g,
      (_, target: string, alias?: string) => alias ?? target,
    )
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/(\*\*|__|~~|==|`)(.+?)\1/g, "$2")
    .replace(/(^|[^\w*])[*_](\S(?:.*?\S)?)[*_](?![\w*])/g, "$1$2");

function brief(text: string): string {
  const line = plainLine(
    text
      .trim()
      .split("\n", 1)[0]
      ?.replace(/^#+\s*/, "")
      .trim() ?? "",
  );
  return line.length > NAME_CHARS ? `${line.slice(0, NAME_CHARS - 1)}…` : line;
}

const lastPart = (path: string) => path.slice(path.lastIndexOf("/") + 1);

/** A card as a person would name it, for a change list or a merge's preview. */
export function canvasCardName(card: Readonly<Record<string, unknown>>): string {
  const code = codeReference(card.almagist);
  const named =
    card.type === "text"
      ? brief(text(card.text) ?? "")
      : card.type === "file"
        ? `${lastPart(text(card.file) ?? "")}${text(card.subpath) ?? ""}`
        : card.type === "link"
          ? (code?.path ?? text(card.url) ?? "")
          : card.type === "group"
            ? (text(card.label) ?? "")
            : "";
  if (named !== "") return named;
  if (card.type === "group") return "Unlabelled group";
  return card.type === "text" ? "Empty card" : `${text(card.type) ?? "Unknown"} card`;
}

/** The name of an arrow, from cards read from any version that held them. */
export function canvasArrowName(
  arrow: Readonly<Record<string, unknown>>,
  cardName: (id: unknown) => string,
): string {
  const label = text(arrow.label);
  const line = `${cardName(arrow.fromNode)} → ${cardName(arrow.toNode)}`;
  return label === undefined || label === "" ? line : `${line}: ${label}`;
}

/** A drawing as a person would name it: a drawn arrow by the cards it touches. */
export function canvasDrawingName(
  drawing: Readonly<Record<string, unknown>>,
  cardName: (id: unknown) => string,
): string {
  if (drawing.type !== "arrow") {
    return drawing.type === "stroke" ? "Drawing" : `${text(drawing.type) ?? "Unknown"} drawing`;
  }
  const end = (value: unknown) =>
    isRecord(value) && typeof value.node === "string" ? cardName(value.node) : undefined;
  const from = end(drawing.from);
  const to = end(drawing.to);
  const line =
    from === undefined && to === undefined
      ? "Drawn arrow"
      : `${from ?? "A point"} → ${to ?? "a point"}`;
  const label = text(drawing.label);
  return label === undefined || label === "" ? line : `${line}: ${label}`;
}

/** The first line that differs, as it read before. */
function wasLine(before: string, after: string) {
  const lines = after.split("\n");
  return before.split("\n").find((line, position) => line !== lines[position]) ?? before;
}

function wasText(before: Record<string, unknown>, after: Record<string, unknown>) {
  for (const key of ["text", "file", "url", "label"]) {
    const was = before[key];
    if (sameJson(was, after[key])) continue;
    if (typeof was !== "string") return "empty";
    return brief(typeof after[key] === "string" ? wasLine(was, after[key]) : was) || "empty";
  }
  return null;
}

function changeOf(
  beforeRaw: Record<string, unknown>,
  afterRaw: Record<string, unknown>,
  looks: ReadonlyArray<CanvasLook>,
): Pick<CanvasChange, "mark" | "also"> | null {
  const before = canvasLookKeys(beforeRaw);
  const after = canvasLookKeys(afterRaw);
  const differs = (key: string) => !sameJson(before[key], after[key]);
  const looked = new Set(looks.flatMap((look) => look.keys));
  const said = [...new Set([...Object.keys(before), ...Object.keys(after)])].some(
    (key) => !looked.has(key) && differs(key),
  );
  const marks = looks
    .filter((look) => look.mark !== "order" && look.keys.some(differs))
    .map((look) => look.mark);
  const restyled = marks.includes("restyled");
  const moved = marks.includes("moved");
  if (said) {
    return {
      mark: "text",
      also: [...(restyled ? (["restyled"] as const) : []), ...(moved ? (["moved"] as const) : [])],
    };
  }
  if (restyled) return { mark: "restyled", also: moved ? ["moved"] : [] };
  return moved ? { mark: "moved", also: [] } : null;
}

/**
 * Two versions of a file's document, compared card by card and arrow by arrow. It reads the JSON
 * and not what draws, so a key or card type this version can't show still counts as a change.
 */
export function diffCanvas(before: unknown, after: unknown): CanvasDiff {
  const [upgradedBefore, upgradedAfter] = [canvasUpgraded(before), canvasUpgraded(after)];
  const was = isRecord(upgradedBefore) ? upgradedBefore : {};
  const now = isRecord(upgradedAfter) ? upgradedAfter : {};
  const cards = [canvasEntries(was.nodes, "node"), canvasEntries(now.nodes, "node")] as const;
  const arrows = [canvasEntries(was.edges, "edge"), canvasEntries(now.edges, "edge")] as const;
  const drawings = [canvasDrawingEntries(was), canvasDrawingEntries(now)] as const;
  const names = new Map([...cards[0], ...cards[1]].map(({ id, raw }) => [id, raw]));
  const cardName = (id: unknown) => {
    const card = typeof id === "string" ? names.get(id) : undefined;
    return card === undefined ? "A missing card" : canvasCardName(card);
  };
  const compare = (
    item: CanvasChange["item"],
    [from, to]: readonly [ReturnType<typeof canvasEntries>, ReturnType<typeof canvasEntries>],
    looks: ReadonlyArray<CanvasLook>,
  ): CanvasChange[] => {
    const name = (raw: Record<string, unknown>) =>
      item === "card"
        ? canvasCardName(raw)
        : item === "arrow"
          ? canvasArrowName(raw, cardName)
          : canvasDrawingName(raw, cardName);
    const earlier = new Map(from.map(({ id, raw }) => [id, raw]));
    const later = new Set(to.map(({ id }) => id));
    return [
      ...to.flatMap(({ id, raw }): CanvasChange[] => {
        const old = earlier.get(id);
        if (old === undefined) {
          return [{ id, item, mark: "added", also: [], name: name(raw), was: null }];
        }
        const change = changeOf(old, raw, looks);
        if (change === null) return [];
        const said = change.mark === "text" ? wasText(old, raw) : null;
        return [{ id, item, ...change, name: name(raw), was: said }];
      }),
      ...from.flatMap(({ id, raw }): CanvasChange[] =>
        later.has(id) ? [] : [{ id, item, mark: "removed", also: [], name: name(raw), was: null }],
      ),
    ];
  };
  const outside = (document: Record<string, unknown>) => {
    const { drawings: _drawings, ...almagist } = isRecord(document.almagist)
      ? document.almagist
      : {};
    return {
      ...document,
      nodes: undefined,
      edges: undefined,
      almagist:
        isRecord(document.almagist) && Object.keys(almagist).length === 0
          ? undefined
          : isRecord(document.almagist)
            ? almagist
            : document.almagist,
    };
  };
  return {
    changes: [
      ...compare("card", cards, CANVAS_CARD_LOOKS),
      ...compare("arrow", arrows, CANVAS_ARROW_LOOKS),
      ...compare("drawing", drawings, CANVAS_DRAWING_LOOKS),
    ],
    order: orderChanged(canvasData(was), canvasData(now)),
    rest: !sameJson(outside(was), outside(now)),
  };
}

/** Whether what both boards hold stacks differently, band by band. */
function orderChanged(before: CanvasData, after: CanvasData): boolean {
  const bands = (data: CanvasData) => {
    const { sections, content } = canvasStack(data);
    return [
      sections.map((node) => `card:${node.id}`),
      content.map((layer) => `${layer.kind}:${canvasLayerOf(layer).id}`),
    ];
  };
  const was = bands(before);
  const now = bands(after);
  return was.some((band, at) => {
    const later = now[at]!;
    const earlier = new Set(band);
    const shared = new Set(later.filter((key) => earlier.has(key)));
    const kept = later.filter((key) => shared.has(key));
    return band.filter((key) => shared.has(key)).some((key, place) => key !== kept[place]);
  });
}

/** The cards still on the board that changed between two versions: what to catch the eye. */
export const canvasChangedCards = (before: CanvasData, after: CanvasData): ReadonlySet<string> =>
  new Set(
    diffCanvas(before, after)
      .changes.filter((change) => change.item === "card" && change.mark !== "removed")
      .map((change) => change.id),
  );

/** Which cards, arrows and drawings a board marks, by id: kinds may share an id. */
export interface CanvasMarks {
  readonly cards: Readonly<Record<string, CanvasMark>>;
  readonly arrows: Readonly<Record<string, CanvasMark>>;
  readonly drawings?: Readonly<Record<string, CanvasMark>>;
}

/** A board for reviewing a change: the new version, with what it removed still drawn. */
export interface CanvasReview {
  readonly data: CanvasData;
  readonly marks: CanvasMarks;
  /** `drawn` is false for what the board can't show, such as a card type it doesn't know. */
  readonly changes: ReadonlyArray<CanvasChange & { readonly drawn: boolean }>;
  readonly order: boolean;
  readonly rest: boolean;
}

/** Two versions of a file's document as one board to review. */
export function reviewCanvas(before: unknown, after: unknown): CanvasReview {
  const { changes, order, rest } = diffCanvas(before, after);
  const was = canvasData(before);
  const now = canvasData(after);
  const marked = (item: CanvasChange["item"]) =>
    Object.fromEntries(
      changes.filter((change) => change.item === item).map(({ id, mark }) => [id, mark]),
    );
  const marks = { cards: marked("card"), arrows: marked("arrow"), drawings: marked("drawing") };
  // Beneath the rest: what replaced a removed card stays on top until the removed one is picked.
  const removed = was.nodes.filter((node) => marks.cards[node.id] === "removed");
  const lowest = canvasStack(now).content.find((layer) => canvasLayerOf(layer).almagist?.z);
  const under = canvasOrderKeysBetween(
    null,
    lowest === undefined ? null : (canvasLayerOf(lowest).almagist?.z ?? null),
    removed.length,
  );
  const nodes = [
    ...removed.map((node, at): CanvasNode => {
      if (node.type === "group") return node;
      const { z: _z, ...almagist } = node.almagist ?? {};
      const z = lowest === undefined ? {} : { z: under[at]! };
      return { ...node, almagist: { ...almagist, ...z } } as CanvasNode;
    }),
    ...now.nodes,
  ];
  const edges = [...now.edges, ...was.edges.filter((edge) => marks.arrows[edge.id] === "removed")];
  const drawings = [
    ...(now.drawings ?? []),
    ...(was.drawings ?? []).filter((ink) => marks.drawings[ink.id] === "removed"),
  ];
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const drawnArrows = new Set(
    edges.filter((edge) => byId.has(edge.fromNode) && byId.has(edge.toNode)).map((edge) => edge.id),
  );
  const drawnInks = new Set(
    drawings.filter((ink) => canvasInkBounds(ink, byId) !== undefined).map((ink) => ink.id),
  );
  const drawn = { card: byId, arrow: drawnArrows, drawing: drawnInks };
  return {
    data: {
      nodes,
      edges,
      ...(drawings.length === 0 ? {} : { drawings }),
    },
    marks,
    changes: changes.map((change) => ({ ...change, drawn: drawn[change.item].has(change.id) })),
    order,
    rest,
  };
}

/** A change request's two versions of a file to review; either is null when it isn't there. */
export function reviewCanvasFiles(
  before: string | null,
  after: string | null,
): CanvasReview | { readonly invalid: string } {
  const was = parseCanvas(before ?? "");
  if (!was.ok) return { invalid: `The version before this change isn't valid JSON: ${was.error}` };
  const now = parseCanvas(after ?? "");
  if (!now.ok) return { invalid: `This change's version isn't valid JSON: ${now.error}` };
  return reviewCanvas(was.document, now.document);
}

const MARK_ORDER: ReadonlyArray<CanvasMark> = ["added", "removed", "text", "restyled", "moved"];

const MARK_WORDS: Readonly<Record<CanvasMark, string>> = {
  added: "added",
  removed: "removed",
  text: "changed",
  restyled: "restyled",
  moved: "moved",
};

/** A change's mark in a list or on a card, capitalised for a label. */
export const CANVAS_MARK_LABELS: Readonly<Record<CanvasMark, string>> = {
  added: "Added",
  removed: "Removed",
  text: "Text",
  restyled: "Style",
  moved: "Moved",
};

/** A change list's rows: what to read first, and the moves, folded until asked for. */
export function canvasChangeSections<A extends Pick<CanvasChange, "mark">>(
  changes: ReadonlyArray<A>,
): { readonly changed: ReadonlyArray<A>; readonly moved: ReadonlyArray<A> } {
  return {
    changed: MARK_ORDER.flatMap((mark) =>
      mark === "moved" ? [] : changes.filter((change) => change.mark === mark),
    ),
    moved: changes.filter((change) => change.mark === "moved"),
  };
}

/** A change list in one line, such as "2 added, 1 changed, 4 moved, order changed". */
export function canvasChangeSummary(
  changes: ReadonlyArray<Pick<CanvasChange, "mark">>,
  order = false,
): string {
  const counts = MARK_ORDER.flatMap((mark) => {
    const count = changes.filter((change) => change.mark === mark).length;
    return count === 0 ? [] : [`${count} ${MARK_WORDS[mark]}`];
  });
  if (counts.length === 0)
    return order ? "Order changed" : "No changes to its cards, arrows or drawings";
  return [...counts, ...(order ? ["order changed"] : [])].join(", ");
}
