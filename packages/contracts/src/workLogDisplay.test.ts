import { describe, expect, it } from "@effect/vitest";
import * as Schema from "effect/Schema";

import { WS_METHODS, WsAstrolabeRpcGroup } from "./rpc.ts";
import { WorkLogDescribeInput, WorkLogDescribeResult } from "./workLogDisplay.ts";

const at = "2026-12-01T12:00:00.000Z";
const command = {
  id: "item-1",
  threadId: "thread-1",
  runId: null,
  nodeId: null,
  providerThreadId: null,
  providerTurnId: null,
  nativeItemRef: null,
  parentItemId: null,
  ordinal: 1,
  status: "completed",
  title: null,
  startedAt: at,
  completedAt: at,
  updatedAt: at,
  type: "command_execution",
  input: "pnpm test",
};

const decodeInput = Schema.decodeSync(Schema.toCodecJson(WorkLogDescribeInput));
const encodeResult = Schema.encodeUnknownSync(Schema.toCodecJson(WorkLogDescribeResult));

describe("WorkLogDescribeInput", () => {
  it("keeps known turn items and drops item types this server does not know", () => {
    const decoded = decodeInput({
      items: [command, { ...command, id: "item-2", type: "hologram" }],
    });
    expect(decoded.items.map((item) => item.id)).toEqual(["item-1"]);
    expect(decoded.locale).toBeUndefined();
  });

  it("rejects a row whose action is outside the work-log groups", () => {
    const entry = {
      itemId: "item-1",
      itemType: "command_execution",
      action: "command",
      label: "pnpm test",
      detail: null,
      failed: false,
      status: "completed",
    };
    expect(encodeResult({ locale: "en", entries: [entry], group: null })).toMatchObject({
      locale: "en",
    });
    expect(() =>
      encodeResult({ locale: "en", entries: [{ ...entry, action: "teleport" }], group: null }),
    ).toThrow();
  });

  it("is served by the Astrolabe RPC group", () => {
    expect(WsAstrolabeRpcGroup.requests.has(WS_METHODS.workLogDescribe)).toBe(true);
  });
});
