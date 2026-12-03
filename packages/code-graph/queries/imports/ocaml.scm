; Import bindings for OCaml, written for @mercurian/code-graph. Captures as in
; typescript.scm; @source is the module path as written. `open`, `include` and local
; opens bring a module's names into scope; `module N = Foo.Bar` binds N to it.

(open_module
  module: (module_path) @source) @import.module

(include_module
  module: (module_path) @source) @import.module

(local_open_expression
  (module_path) @source @import.module)

(module_binding
  (module_name) @local
  body: (module_path) @source) @import.namespace

; A module named where it is used (`Loupe_ffi.Scene_encoder.encode`, `Foo.t`) is a dependency
; without any import, as `ocamldep` reads it. The extractor drops the standard library's and
; the file's own modules.

(value_path
  (module_path) @source @import.namespace)

(constructor_path
  (module_path) @source @import.namespace)

(class_path
  (module_path) @source @import.namespace)

(field_path
  (module_path) @source @import.namespace)

(type_constructor_path
  (extended_module_path) @source @import.namespace)

(module_type_path
  (extended_module_path) @source @import.namespace)

(module_application
  functor: (module_path) @source @import.namespace)
