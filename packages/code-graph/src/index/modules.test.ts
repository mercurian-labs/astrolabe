import { describe, expect, it } from "vite-plus/test";

import { ModuleIndex, offeredKeys, wantedKeys } from "./modules.ts";

/** An index over OCaml files, and the files a module path names from one of them. */
const ocaml = (files: ReadonlyArray<string>) => {
  const index = new ModuleIndex();
  for (const file of files) index.add(file, file.endsWith(".mli") ? "ocaml_interface" : "ocaml");
  return (from: string, source: string) =>
    [...index.lookup(wantedKeys("ocaml", from, source))].toSorted();
};

describe("OCaml modules", () => {
  it("offers a file as its module, qualified by its library, and its folder as the library", () => {
    expect(offeredKeys("ocaml/loupe_ffi/Scene_encoder.mli", "ocaml_interface")).toEqual([
      "ml:ocaml.loupe_ffi.scene_encoder",
      "ml:loupe_ffi.scene_encoder",
      "ml:scene_encoder",
      "mllib:loupe_ffi",
    ]);
    expect(offeredKeys("main.ml", "ocaml")).toEqual(["ml:main"]);
  });

  it("asks for its own library's module first, then a library, then a file of the name", () => {
    expect(wantedKeys("ocaml", "ocaml/loupe_ui/view.ml", "Loupe_ffi.Scene_encoder")).toEqual([
      "ml:ocaml.loupe_ui.loupe_ffi.scene_encoder",
      "ml:loupe_ffi.scene_encoder",
      "ml:ocaml.loupe_ui.loupe_ffi",
      "mllib:loupe_ffi",
      "ml:loupe_ffi",
    ]);
  });

  it("resolves a module to its .ml and .mli, through a Dune wrapped library's prefix", () => {
    const lookup = ocaml([
      "ocaml/loupe_ffi/scene_encoder.ml",
      "ocaml/loupe_ffi/scene_encoder.mli",
      "ocaml/loupe_ffi/wire.ml",
      "ocaml/loupe_ui/view.ml",
      "ocaml/loupe_ui/scene_encoder.ml",
    ]);
    const pair = ["ocaml/loupe_ffi/scene_encoder.ml", "ocaml/loupe_ffi/scene_encoder.mli"];
    expect(lookup("ocaml/loupe_ui/view.ml", "Loupe_ffi.Scene_encoder")).toEqual(pair);
    // Unqualified, a module in the asking file's own library wins.
    expect(lookup("ocaml/loupe_ui/view.ml", "Scene_encoder")).toEqual([
      "ocaml/loupe_ui/scene_encoder.ml",
    ]);
    expect(lookup("ocaml/loupe_ffi/wire.ml", "Scene_encoder")).toEqual(pair);
    // `Scene_encoder.Inner` is a submodule of scene_encoder.ml(i).
    expect(lookup("ocaml/loupe_ffi/wire.ml", "Scene_encoder.Inner")).toEqual(pair);
  });

  it("opens a wrapped library by its folder before a stub that shares its name", () => {
    const lookup = ocaml([
      "ocaml/loupe_ffi/scene.ml",
      "ocaml/loupe_ffi/wire.ml",
      "verify/gospel_stubs/loupe_ffi.mli",
    ]);
    expect(lookup("ocaml/loupe_ui/view.ml", "Loupe_ffi")).toEqual([
      "ocaml/loupe_ffi/scene.ml",
      "ocaml/loupe_ffi/wire.ml",
    ]);
    expect(lookup("ocaml/loupe_ui/view.ml", "Printf")).toEqual([]);
  });
});
