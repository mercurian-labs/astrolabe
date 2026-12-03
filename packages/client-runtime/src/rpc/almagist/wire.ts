import { WsRpcGroup } from "@t3tools/contracts";
import type * as Exit from "effect/Exit";
import * as Schema from "effect/Schema";
import * as Rpc from "effect/rpc/Rpc";
import * as RpcSchema from "effect/rpc/RpcSchema";
import * as RpcSerialization from "effect/rpc/RpcSerialization";

/**
 * The encoders the WebSocket RPC server and client use (`RpcSerialization.layerJson`, whose codec
 * is `Schema.toCodecJson`), applied to the real contract group, so the frames written here are the
 * frames a socket carries.
 */
const parser = RpcSerialization.json.makeUnsafe();
// Contract schemas need no services to encode or decode.
const codecFor = (schema: Schema.Top) =>
  RpcSerialization.json.codecFor(schema) as unknown as Schema.Codec<unknown, unknown>;

// The group's typed middleware set is not assignable to the erased one; the runtime objects are.
const requests = WsRpcGroup.requests as unknown as ReadonlyMap<string, Rpc.AnyWithProps>;

export function rpcOf(tag: string): Rpc.AnyWithProps {
  const rpc = requests.get(tag);
  if (rpc === undefined) throw new Error(`Unknown RPC "${tag}"`);
  return rpc;
}

export function streamItemSchema(rpc: Rpc.AnyWithProps): Schema.Top | null {
  return RpcSchema.isStreamSchema(rpc.successSchema) ? rpc.successSchema.success : null;
}

export const encodeFrame = (message: unknown): string => parser.encode(message) as string;

/** What a peer's `RpcSerialization.json` parser yields for one frame: always an array of messages. */
export const decodeFrame = (frame: string): ReadonlyArray<unknown> => parser.decode(frame);

export function encodePayload(tag: string, payload: unknown): unknown {
  return Schema.encodeUnknownSync(codecFor(rpcOf(tag).payloadSchema))(payload);
}

export function decodePayload(tag: string, encoded: unknown): unknown {
  return Schema.decodeUnknownSync(codecFor(rpcOf(tag).payloadSchema))(encoded);
}

function chunkCodec(tag: string) {
  const item = streamItemSchema(rpcOf(tag));
  if (item === null) throw new Error(`RPC "${tag}" does not stream`);
  return codecFor(Schema.NonEmptyArray(item));
}

export function encodeChunkValues(
  tag: string,
  values: ReadonlyArray<unknown>,
): ReadonlyArray<unknown> {
  return Schema.encodeUnknownSync(chunkCodec(tag))(values) as ReadonlyArray<unknown>;
}

export function decodeChunkValues(
  tag: string,
  encoded: ReadonlyArray<unknown>,
): ReadonlyArray<unknown> {
  return Schema.decodeSync(chunkCodec(tag))(encoded) as ReadonlyArray<unknown>;
}

export function encodeExit(tag: string, exit: Exit.Exit<unknown, unknown>): unknown {
  return Schema.encodeUnknownSync(codecFor(Rpc.exitSchema(rpcOf(tag))))(exit);
}

export function decodeExit(tag: string, encoded: unknown): Exit.Exit<unknown, unknown> {
  return Schema.decodeUnknownSync(codecFor(Rpc.exitSchema(rpcOf(tag))))(encoded) as Exit.Exit<
    unknown,
    unknown
  >;
}

export function encodeDefect(defect: unknown): unknown {
  return Schema.encodeUnknownSync(codecFor(Schema.Defect()))(defect);
}

export function requestFrame(id: number, tag: string, payload: unknown): string {
  return encodeFrame({
    _tag: "Request",
    id,
    tag,
    payload: encodePayload(tag, payload),
    headers: [],
  });
}

/** A chunk whose values were already encoded, for items no server would encode itself. */
export function rawChunkFrame(requestId: number, encodedValues: ReadonlyArray<unknown>): string {
  return encodeFrame({ _tag: "Chunk", requestId, values: encodedValues });
}

export function chunkFrame(requestId: number, tag: string, values: ReadonlyArray<unknown>): string {
  return rawChunkFrame(requestId, encodeChunkValues(tag, values));
}

export function exitFrame(
  requestId: number,
  tag: string,
  exit: Exit.Exit<unknown, unknown>,
): string {
  return encodeFrame({ _tag: "Exit", requestId, exit: encodeExit(tag, exit) });
}

export function encodeWith<S extends Schema.Top>(schema: S, value: S["Type"]): unknown {
  return Schema.encodeUnknownSync(codecFor(schema))(value);
}

export function decodeWith<S extends Schema.Top>(schema: S, encoded: unknown): S["Type"] {
  return Schema.decodeUnknownSync(codecFor(schema))(encoded) as S["Type"];
}
