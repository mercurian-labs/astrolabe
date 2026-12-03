; What the grammar's tags.scm leaves out, written for @mercurian/code-graph.

; Signatures: `val f : a -> b` is a function, `val x : t` a value (its type decides).
(value_specification
  (value_name) @name) @definition.function

; Method signatures in class types: `method m : int`.
(method_specification
  (method_name) @name) @definition.method

; Exceptions: `exception Parse_error of string`.
(exception_definition
  (constructor_declaration
    (constructor_name) @name)) @definition.class

; A function passed as a value, not called: `List.iter print_endline`.
(application_expression
  argument: (value_path
    (value_name) @name)) @reference.value
