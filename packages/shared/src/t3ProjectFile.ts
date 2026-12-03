import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";

import {
  T3ProjectFile,
  T3_PROJECT_FILE_NAMES,
  T3_PROJECT_FILE_SCHEMA_URL,
} from "@t3tools/contracts";

import { fromLenientJson } from "./schemaJson.ts";

export const T3ProjectFileFromJson = fromLenientJson(T3ProjectFile);

const decodeT3ProjectFile = Schema.decodeExit(T3ProjectFileFromJson);

export function parseT3ProjectFile(contents: string): T3ProjectFile | null {
  const decoded = decodeT3ProjectFile(contents);
  return Exit.isSuccess(decoded) ? decoded.value : null;
}

/**
 * The project file's text: `almagist.json`, or `t3.json` when the project has no `almagist.json`.
 * None when neither exists; any other read failure fails.
 */
export const readT3ProjectFileText = Effect.fn("readT3ProjectFileText")(function* (
  projectRoot: string,
) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  for (const name of T3_PROJECT_FILE_NAMES) {
    const filePath = path.join(projectRoot, name);
    const contents = yield* fileSystem.readFileString(filePath).pipe(
      Effect.asSome,
      Effect.catchTags({
        PlatformError: (error) =>
          error.reason._tag === "NotFound" ? Effect.succeedNone : Effect.fail(error),
      }),
    );
    if (Option.isSome(contents)) return Option.some({ filePath, contents: contents.value });
  }
  return Option.none<{ readonly filePath: string; readonly contents: string }>();
});

/**
 * Of a project's reads of `almagist.json` and `t3.json`, the one it uses: `almagist.json` when it
 * exists, else `t3.json`. Undefined while a read it depends on is still loading; null read
 * results count as absent.
 */
export function preferredProjectFileRead<R extends { readonly exists?: boolean | undefined }>(
  primary: R | null | undefined,
  fallback: R | null | undefined,
): R | null | undefined {
  if (primary === undefined) return undefined;
  if (primary !== null && primary.exists !== false) return primary;
  return fallback;
}

export function buildT3ProjectFileJsonSchema(): Record<string, unknown> {
  const document = Schema.toJsonSchemaDocument(T3ProjectFile, { onExcessProperty: "error" });
  const jsonSchema: Record<string, unknown> = {
    $schema: "https://json-schema.org/draft/2020-12/schema",
    $id: T3_PROJECT_FILE_SCHEMA_URL,
    ...document.schema,
  };
  if (document.definitions && Object.keys(document.definitions).length > 0) {
    jsonSchema.$defs = document.definitions;
  }
  return jsonSchema;
}
