/** Small sources, one per language, that exercise every tag and import the index reads. */
export const TS_SNIPPET = `import { helper } from "./util.ts";
import * as Lib from "./lib.ts";

export interface Shape {
  area(): number;
}

export class Base {}

export class Square extends Base implements Shape {
  area(): number {
    return helper(2);
  }
}

export function build() {
  return new Square();
}

export const SIDES = 4;

Lib.run();
`;

export const PY_SNIPPET = `from .io import InputOutput
import os.path


class Coder(Base):
    def run(self):
        self.send()
        InputOutput()

    def send(self):
        pass


def main():
    Coder().run()


LIMIT = 3
`;

export const GO_SNIPPET = `package server

import (
	"fmt"
	st "example.com/app/store"
)

type Handler interface {
	Serve()
}

type Server struct {
	name string
}

func (s *Server) Serve() {
	fmt.Println(s.name)
	st.Open()
}

func New() *Server {
	return &Server{}
}
`;

export const RS_SNIPPET = `use crate::shapes::Shape;

pub struct Circle {
    r: f64,
}

impl Shape for Circle {
    fn area(&self) -> f64 {
        helper(self.r)
    }
}

impl Circle {
    pub fn new(r: f64) -> Self {
        Circle { r }
    }
}

fn helper(x: f64) -> f64 {
    x
}

fn main() {
    let c = Circle::new(1.0);
    c.area();
}
`;

export const ML_SNIPPET = `open Loupe_ffi
include Widgets

type point = { x : int; y : int }
type shape = Circle of int | Square of point
type id = string

exception Invalid_shape of string

module Geometry = struct
  let origin = { x = 0; y = 0 }
  let area = function Circle r -> r * r | Square _ -> 1
end

module type DRAWABLE = sig
  val draw : shape -> unit
end

module Cache (Key : Map.OrderedType) = struct
  let lookup k = Key.compare k k
end

module Enc = Loupe_ffi.Scene_encoder

let rec render shapes = List.iter draw shapes
and draw s = Scene_encoder.encode (Geometry.area s) |> Enc.flush

let limit = 3
let () = Ui.(run render)
`;

export const MLI_SNIPPET = `(** A drawing surface. *)
type t

(** Opens a surface.
    @raise Invalid_argument when the size is negative *)
val create : width:int -> Loupe_ffi.Scene.t -> t
(*@ s = create ~width scene
    requires width >= 0 *)

val default_size : int

module Layer : sig
  val add : t -> unit
end
`;
