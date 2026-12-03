import * as Schema from "effect/Schema";

import { ForwardCompatibleUnionArray, TrimmedNonEmptyString, TurnItemId } from "./baseSchemas.ts";
import { OrchestrationV2TurnItem } from "./orchestrationV2.ts";

/** The work-log group a row belongs to, as web and mobile group tool rows. */
export const WorkLogDisplayAction = Schema.Literals([
  "link-pr",
  "unlink-pr",
  "list-prs",
  "watch-pr",
  "unwatch-pr",
  "read",
  "edit",
  "command",
  "thread-create",
  "browser",
  "device",
  "code-search",
  "search",
  "other",
  "update",
]);
export type WorkLogDisplayAction = typeof WorkLogDisplayAction.Type;

export const WorkLogDisplayStatus = Schema.Literals([
  "inProgress",
  "completed",
  "failed",
  "declined",
  "stopped",
  "idle",
]);
export type WorkLogDisplayStatus = typeof WorkLogDisplayStatus.Type;

/**
 * Astrolabe: work-log rows labelled by the server, for clients that cannot run the TypeScript
 * work-log formatters. Web and mobile format rows themselves and never call this.
 */
export const WorkLogDescribeInput = Schema.Struct({
  /** Items of a type the server does not know are dropped, as the thread stream drops them. */
  items: ForwardCompatibleUnionArray(OrchestrationV2TurnItem.members, "type"),
  /** The locale the client would like; `WorkLogDescribeResult.locale` says what it got. */
  locale: Schema.optionalKey(TrimmedNonEmptyString),
});
export type WorkLogDescribeInput = typeof WorkLogDescribeInput.Type;

export const WorkLogDisplayEntry = Schema.Struct({
  itemId: TurnItemId,
  itemType: Schema.String,
  action: WorkLogDisplayAction,
  label: Schema.String,
  /** The full command, the changed paths, or the item's own detail; null when the label says it all. */
  detail: Schema.NullOr(Schema.String),
  failed: Schema.Boolean,
  status: WorkLogDisplayStatus,
});
export type WorkLogDisplayEntry = typeof WorkLogDisplayEntry.Type;

export const WorkLogDescribeResult = Schema.Struct({
  /** Server-rendered labels are English; translated clients render `action` themselves. */
  locale: Schema.String,
  entries: Schema.Array(WorkLogDisplayEntry),
  /** The collapsed summary of all `entries` as one group, or null when there are none. */
  group: Schema.NullOr(Schema.Struct({ label: Schema.String, failed: Schema.Boolean })),
});
export type WorkLogDescribeResult = typeof WorkLogDescribeResult.Type;
