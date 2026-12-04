import { describe, expect, it } from "vite-plus/test";

import {
  T3_MCP_TOOL_NAMES,
  resolveT3McpSummaryAction,
  resolveT3McpToolDefinition,
  resolveT3McpToolId,
  resolveT3McpToolPresentation,
} from "./t3McpToolPresentation.ts";

describe("resolveT3McpToolPresentation", () => {
  it("recognizes every T3 tool across provider prefixes and completion suffixes", () => {
    for (const tool of T3_MCP_TOOL_NAMES) {
      const presentation = resolveT3McpToolPresentation(tool);
      for (const prefix of [
        "mcp__t3-code__",
        "mcp__t3_code__",
        "mcp__t3code__",
        "T3-code.",
        "t3code.",
        "t3-code-direct.",
        "mcp__t3_code_direct__",
        "t3_code/",
        "t3code:",
        "mcp_t3-code_",
        "T3 Code ",
        "t3-code · ",
      ]) {
        expect(resolveT3McpToolPresentation(`${prefix}${tool} completed`), tool).toEqual(
          presentation,
        );
      }
      expect(resolveT3McpToolPresentation(`mcp__another-server__${tool}`), tool).toBeNull();
    }
  });

  it("reads Almagist's wiki and change-group tools by the t3_ names older threads recorded", () => {
    for (const [legacy, current] of [
      ["t3_wiki_amend", "almagist_wiki_amend"],
      ["t3_change_group_suggest", "almagist_change_group_suggest"],
    ]) {
      expect(resolveT3McpToolPresentation(`mcp__t3-code__${legacy}`)).toEqual(
        resolveT3McpToolPresentation(`mcp__t3-code__${current}`),
      );
    }
    expect(resolveT3McpToolPresentation("mcp__t3-code__t3_code_find")).toBeNull();
  });

  it("reads the astrolabe_ names older threads recorded as the almagist_ tools", () => {
    expect(resolveT3McpToolId("mcp__t3-code__astrolabe_canvas_show")).toBe("almagist_canvas_show");
    expect(resolveT3McpToolId("t3_wiki_transform")).toBe("almagist_wiki_transform");
    expect(resolveT3McpToolPresentation("mcp__t3-code__astrolabe_code_find")).toEqual(
      resolveT3McpToolPresentation("mcp__t3-code__almagist_code_find"),
    );
  });

  it("names the project docs tools, and still the wiki tools past turns called", () => {
    expect(resolveT3McpToolPresentation("mcp__t3-code__almagist_project_links")?.displayName).toBe(
      "Read project links",
    );
    expect(resolveT3McpSummaryAction("mcp__t3-code__almagist_project_transform", {})).toBe(
      "wiki-amend",
    );
    for (const retired of ["astrolabe_wiki_read", "astrolabe_wiki_write", "t3_wiki_search"]) {
      expect(resolveT3McpToolPresentation(`mcp__t3-code__${retired}`), retired).not.toBeNull();
    }
  });

  it("matches OpenCode 2's per-thread server names, whose thread ids hold underscores", () => {
    expect(
      resolveT3McpToolPresentation("t3-code-thread_opencode2-adapter_delegate_task")?.displayName,
    ).toBe("Delegate a child task");
    expect(resolveT3McpToolPresentation("t3-code-thread_opencode2-adapter_not_a_tool")).toBeNull();
  });
});

describe("resolveT3McpToolDefinition", () => {
  it("labels an action tool call as the action it ran", () => {
    expect(
      resolveT3McpToolDefinition("mcp__t3-code__preview_act", { action: "type" })?.labels,
    ).toEqual(resolveT3McpToolDefinition("preview_type")?.labels);
    expect(resolveT3McpToolDefinition("t3_thread_transfer", { action: "fork" })?.displayName).toBe(
      resolveT3McpToolDefinition("t3_thread_fork")?.displayName,
    );
    expect(resolveT3McpToolDefinition("preview_act", { action: "unknown" })?.labels[2]).toBe(
      "Used",
    );
  });
});

describe("resolveT3McpSummaryAction", () => {
  it("summarizes an action tool by the action each call ran", () => {
    expect(resolveT3McpSummaryAction("mcp__t3-code__t3_queue", { action: "list" })).toBe(
      "queue-list",
    );
    expect(resolveT3McpSummaryAction("t3_queue", { action: "edit" })).toBe("queue-edit");
    expect(resolveT3McpSummaryAction("t3_thread_transfer", { action: "status" })).toBe(
      "thread-transfers",
    );
    expect(resolveT3McpSummaryAction("t3_thread_configure", {})).toBe("thread-configuration");
    expect(resolveT3McpSummaryAction("schedule_task", { scheduledTaskId: "task-1" })).toBe(
      "schedule-update",
    );
    expect(resolveT3McpSummaryAction("delegate_task", { task: "x" })).toBe("delegate");
  });
});
