---
name: port-almagist-surface
description: Provision and verify agents porting an Almagist UI/UX surface to the native Loupe client (`native/loupe/apps/almagist`). Enforces 4-source grounding (`almagest` product notes, live Reference Pack screenshots/tokens, `verify-astrolabe` features & `*.logic.ts` / `*.browser.test.tsx`, and `packages/contracts`), hardened `loupe_ui` ergonomics, side-by-side visual self-critique, and independent live macOS QA. Use whenever building or refining any Almagist feature in `native/loupe`.
---

# Porting an Almagist Surface to Native Loupe

Never guess Almagist colors, spacing, shortcuts, or edge cases from memory or prose descriptions. Every agent working on native Almagist parity follows these five layers in order.

## Layer 1 — Refresh the Reference Pack

Before touching code on a surface, generate fresh machine-readable truth from the live Astrolabe/Almagist repo:

```bash
# Fast (<1s): exact Mercurian Light/Dark OKLCH+hex tokens, CSS vars, and feature map
vp run loupe:reference-pack --tokens-only --out /tmp/almagist-ref

# Full visual capture (Light + Dark 2x Retina PNGs + DOM computed geometry at 1440x900)
vp run loupe:reference-pack --capture --out /tmp/almagist-ref
```

Read `/tmp/almagist-ref/design-tokens.json` and visually inspect the captured `apps/web` PNGs before implementing.

## Layer 2 — Mandatory 4-Source Grounding

Before writing a line of OCaml or Rust, ground the surface in all four sources:

1. **Product intent (`almagest`):** Orient on the feature's product and decision notes (`astrolabe_project_orient` on `almagest`'s Product / Decisions maps) to capture the _why_, reverse states, and invariants.
2. **Feature walkthrough & visual truth:** Read the matching feature doc in [../verify-astrolabe/features/README.md](../verify-astrolabe/features/README.md) and inspect the Light + Dark Reference Pack screenshots and `geometry-*.json`.
3. **Behavioral truth (logic + browser tests):** Read the surface's pure TypeScript logic modules (`*.logic.ts`) and browser tests (`*.browser.test.tsx`) in `apps/web/src/` and `packages/client-runtime/src/` — these encode every keyboard chord, focus transition, truncation rule, empty/error state, and reverse state.
4. **Wire contract truth (`packages/contracts`):** Run `vp run loupe:sync-contracts --check` (or `--write` if adding/updating RPCs) so `native/loupe/schema/astrolabe/` and generated OCaml codecs match `packages/contracts` byte for byte. Never hand-roll wire schemas or re-implement server logic (`apps/server` stays the brain).

## Layer 3 — Ergonomics & Focus Contract (10-Point Checklist)

Prefer shared `loupe_ui` primitives over one-off widget focus/selection code. Every ported surface must satisfy:

1. **Text inputs:** `Cmd+A` select-all highlight + replace/backspace/delete, `Cmd+C`/`X`/`V` native clipboard, `IBeam` cursor, text-focus arbitration (global `Space` / `Cmd+C` never preempt typing), and clean blur on submit/overlay/tab click.
2. **Hover & pointer feedback:** Exact native cursors (`ResizeLeftRight`, `IBeam`, `PointingHand`, `Arrow`) and subtle hover tints on interactive rows and buttons.
3. **Trackpad & wheel scrolling:** Sub-pixel macOS trackpad accumulation (no dropped `<1 px` deltas, no gesture-boundary snap-back) plus interactive scrollbar thumb where scrollable.
4. **Window chrome & traffic lights:** No border, divider, or control intrudes on `x < 78, y < 36` in either expanded or collapsed layouts; empty tab-strip regions drag the window cleanly.
5. **Overlays & `WKWebView` stacking:** Translucent overlays (`Cmd+K`, Which-Key, drag ghosts) paint after `PaintSurface` so they blend cleanly above live `WKWebView`; opaque overlays (`Settings`) and tab switches hide `WKWebView` completely (`visible:false`).
6. **Mercurian Light & Dark parity:** Every text node and sub-surface sets explicit theme tokens from `design-tokens.json` (Loupe text does not inherit parent color).
7. **Narrow / split resilience:** Toolbars wrap or scroll gracefully; labels ellipsize instead of colliding.
8. **Reverse states:** Every way in has a way out (open/close, pin/unpin, snooze/unsnooze, expand/collapse, split/merge).
9. **Live server reconnect & empty/error states:** No stale overlays after mode/connection switches; zero `Unix`/`Threads`/C stubs inside pure OCaml libraries (`almagist_*`, `loupe_ui`, `qeditor_*`).
10. **Clean exit:** `Cmd+Q` exits `0` immediately even while a live `WKWebView` or terminal is focused, leaving zero orphan processes.

## Layer 4 — Same-Fixture Side-by-Side Self-Critique

Before marking a unit done:

1. Run `native/loupe/_build/default/apps/almagist/main.exe --png` at `1440×900` in both Light and Dark against the same fixture/vault, and visually compare your PNGs side-by-side against the `apps/web` Reference Pack PNGs using `read_file`. Fix alignment, contrast, truncation, or spacing discrepancies before handoff.
2. Add headless `loupe_driver` tests replaying real keystrokes and clicks (one event per frame) covering focus transitions, keyboard shortcuts, and emitted RPC effects.
3. Run `vp run check:changed` in `astrolabe` (if server/contracts changed) and the native Rust + OCaml gates in `native/loupe`.

## Layer 5 — OCaml Formal Verification & Independent Live macOS QA

Every stateful OCaml module added under `native/loupe/ocaml/` also runs through the WSL formal verification pipeline (`verify/run_all.sh` + `verify/melange_check.sh --mutants`):

1. **Gospel `.mli` contracts:** Annotate new pure state-machine interfaces with scalar Gospel clauses (never compare `int * int` tuples against `integer`) and register them in `verify/gospel_check.sh`.
2. **Ortac / `QCheck-STM` stateful models:** Add STM harnesses under `verify/ortac/` for high-risk UI/sync state machines (reverse states, focus/dismiss bounds, reconnect/backoff, selection/queue invariants) with mutation tests proving each harness catches deliberate breaks.
3. **Cameleer / Why3 SMT proofs:** Prove overflow- and panic-freedom on bounded-integer arithmetic kernels (clamping, backoff, windowing) with refinement checks against production code.
4. **Melange 7.0.1 & dual-compiler purity gate:** All pure OCaml libraries must compile cleanly under Melange (zero `Unix`/`Threads`/C stubs, zero `effect` identifiers reserved by OCaml 5.3+) and pass both OCaml 5.3 and 4.14.2.

Finally, a surface only moves from `Wired (Live RPC)` to **`Parity`** in [parity-scorecard.md](parity-scorecard.md) after an independent live macOS QA pass (GPT 6.2 Sol driving real native Core Graphics events against a live `apps/server` via `vp run dev:loupe`) signs off **0 P0, 0 P1** against the `verify-astrolabe` walkthrough.
