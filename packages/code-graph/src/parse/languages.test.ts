import { describe, expect, it } from "vite-plus/test";

import { isIndexable, languageOf } from "./languages.ts";

describe("languages", () => {
  it("reads OCaml implementations and interfaces, never Dune's build output or an opam switch", () => {
    expect(languageOf("ocaml/loupe_ffi/scene.ml")).toBe("ocaml");
    expect(languageOf("ocaml/loupe_ffi/scene.mli")).toBe("ocaml_interface");
    expect(isIndexable("ocaml/loupe_ffi/scene.ml")).toBe(true);
    expect(isIndexable("_build/default/ocaml/loupe_ffi/scene.ml")).toBe(false);
    expect(isIndexable("ocaml/_build/default/scene.mli")).toBe(false);
    expect(isIndexable("_opam/lib/fmt/fmt.mli")).toBe(false);
    // Lexer and parser generator sources are not OCaml the grammar reads.
    expect(languageOf("ocaml/lexer.mll")).toBe(null);
  });
});
