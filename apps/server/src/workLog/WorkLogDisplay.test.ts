import { WorkLogDescribeInput, WorkLogDescribeResult } from "@t3tools/contracts";
import * as Schema from "effect/Schema";
import { describe, expect, it } from "vite-plus/test";

import { describeWorkLog } from "./WorkLogDisplay.ts";

const at = "2026-12-01T12:00:00.000Z";
const base = (id: string, ordinal: number, status = "completed") => ({
  id,
  threadId: "thread-1",
  runId: "run-1",
  nodeId: null,
  providerThreadId: null,
  providerTurnId: null,
  nativeItemRef: null,
  parentItemId: null,
  ordinal,
  status,
  title: null,
  startedAt: at,
  completedAt: status === "running" ? null : at,
  updatedAt: at,
});

const command = (id: string, input: string, exitCode?: number, status = "completed") => ({
  ...base(id, 1, status),
  type: "command_execution",
  input,
  ...(exitCode === undefined ? {} : { output: exitCode === 0 ? "ok" : "boom", exitCode }),
});

const tool = (id: string, toolName: string | null, input: unknown, status = "completed") => ({
  ...base(id, 3, status),
  type: "dynamic_tool",
  toolName,
  input,
  ...(status === "completed" ? { output: { ok: true } } : {}),
});

const fileChange = {
  ...base("edit-1", 2),
  type: "file_change",
  fileName: "src/reducer.ml",
  changes: [
    { operation: "update", path: "src/reducer.ml" },
    { operation: "add", path: "src/reducer.mli" },
  ],
};

const decodeInput = Schema.decodeUnknownSync(Schema.toCodecJson(WorkLogDescribeInput));
const encodeResult = Schema.encodeSync(Schema.toCodecJson(WorkLogDescribeResult));

/** Decodes the payload and encodes the answer as the `workLog.describe` RPC does on the wire. */
const describeWire = (items: ReadonlyArray<unknown>) => {
  const result = describeWorkLog(decodeInput({ items, locale: "fr" }));
  encodeResult(result);
  return result;
};

describe("describeWorkLog", () => {
  it("labels shell commands with their command text and flags a non-zero exit", () => {
    const result = describeWire([
      command("cmd-ok", "pnpm vitest run src/reducer.test.ts", 0),
      command("cmd-fail", "dune build @runtest", 1, "failed"),
      command("cmd-running", "rg -n TODO src", undefined, "running"),
    ]);
    expect(result.entries).toEqual([
      expect.objectContaining({
        itemId: "cmd-ok",
        action: "command",
        label: "pnpm vitest run src/reducer.test.ts",
        failed: false,
        status: "completed",
      }),
      expect.objectContaining({
        itemId: "cmd-fail",
        action: "command",
        failed: true,
        status: "failed",
      }),
      expect.objectContaining({
        itemId: "cmd-running",
        label: "rg -n TODO src",
        status: "inProgress",
      }),
    ]);
  });

  it("falls back to a generic command label when the command text is missing", () => {
    const [entry] = describeWire([command("cmd-empty", "", 0)]).entries;
    expect(entry).toMatchObject({ action: "command", label: "Ran command" });
  });

  it("groups file edits as edits and lists every changed path", () => {
    const [entry] = describeWire([fileChange]).entries;
    expect(entry).toEqual({
      itemId: "edit-1",
      itemType: "file_change",
      action: "edit",
      label: "Changed 2 files",
      detail: "src/reducer.ml\nsrc/reducer.mli",
      failed: false,
      status: "completed",
    });
  });

  it("uses the shared T3 MCP tool sentences for each lifecycle status", () => {
    const input = { threadId: "thread-2" };
    const result = describeWire([
      tool("mcp-running", "mcp__t3-code__t3_thread_read", input, "running"),
      tool("mcp-done", "mcp__t3-code__t3_thread_read", input),
    ]);
    expect(result.entries.map((entry) => entry.label)).toEqual([
      "Reading a T3 thread",
      "Read a T3 thread",
    ]);
  });

  it("falls back gracefully for tools and item types it does not know", () => {
    const result = describeWire([
      tool("future-tool", "mcp__quantum__entangle_qubits", { qubits: 2 }),
      tool("nameless-tool", null, {}),
      { ...base("future-item", 9), type: "hologram", brightness: 3 },
    ]);
    expect(result.entries).toEqual([
      expect.objectContaining({
        itemId: "future-tool",
        action: "other",
        label: "mcp__quantum__entangle_qubits",
        failed: false,
      }),
      expect.objectContaining({ itemId: "nameless-tool", action: "other", label: "Tool call" }),
    ]);
  });

  it("summarizes the rows as one group and reports English as the locale", () => {
    const result = describeWire([
      command("cmd-1", "pnpm test", 0),
      command("cmd-2", "pnpm lint", 1, "failed"),
      fileChange,
    ]);
    expect(result.locale).toBe("en");
    expect(result.group).toEqual({ label: "Ran 2 commands and changed 2 files", failed: true });
    expect(describeWire([]).group).toBeNull();
  });
});
