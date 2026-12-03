; Names an OCaml file binds locally, written for @mercurian/code-graph: parameters and
; pattern variables, and `let … in` bindings.

(value_pattern) @local

(let_expression
  (value_definition
    (let_binding
      pattern: (value_name) @local)))

(let_expression
  (value_definition
    (let_binding
      pattern: (_
        (value_name) @local))))

; A functor's parameter, which `X.v` reaches through.
(module_parameter
  (module_name) @local)
