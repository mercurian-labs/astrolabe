; What the grammar's tags.scm leaves out of a `.ml` file, written for @mercurian/code-graph.
; The interface grammar has no top-level `let`, so these patterns are the implementation's own.

; Values bound at a structure's top level: `let default_size = 12`. A function bound
; the same way is tagged a function too, and that kind wins.
(compilation_unit
  (value_definition
    (let_binding
      pattern: (value_name) @name) @definition.constant))

(structure
  (value_definition
    (let_binding
      pattern: (value_name) @name) @definition.constant))
