import {
  T3_PROJECT_FILE_FALLBACK_NAME,
  T3_PROJECT_FILE_NAME,
  type EnvironmentId,
  type ProjectReadFileResult,
  type T3ProjectFile,
} from "@t3tools/contracts";
import { parseT3ProjectFile, preferredProjectFileRead } from "@t3tools/shared/t3ProjectFile";
import { executeAtomQuery } from "@t3tools/client-runtime/state/runtime";
import { AsyncResult } from "effect/reactivity";

import { getProjectFileQueryAtom } from "~/components/files/projectFilesQueryState";
import { appAtomRegistry } from "~/rpc/atomRegistry";

function toT3ProjectFile(data: ProjectReadFileResult | null): T3ProjectFile | null {
  if (data === null || data.exists === false || data.truncated) return null;
  return parseT3ProjectFile(data.contents);
}

async function readProjectFile(
  environmentId: EnvironmentId,
  workspaceRoot: string,
  name: string,
  signal?: AbortSignal,
) {
  const result = await executeAtomQuery(
    appAtomRegistry,
    getProjectFileQueryAtom(environmentId, workspaceRoot, name),
    { reportDefect: false, reportFailure: false, signal },
  );
  return result._tag === "Success" ? result.value : null;
}

/** The project's almagist.json, or its t3.json when it has none. */
export async function readT3ProjectFile(
  environmentId: EnvironmentId,
  workspaceRoot: string,
  signal?: AbortSignal,
): Promise<T3ProjectFile | null> {
  const primary = await readProjectFile(environmentId, workspaceRoot, T3_PROJECT_FILE_NAME, signal);
  const read =
    preferredProjectFileRead(primary, null) ??
    (await readProjectFile(environmentId, workspaceRoot, T3_PROJECT_FILE_FALLBACK_NAME, signal));
  return toT3ProjectFile(read);
}

function peekProjectFile(environmentId: EnvironmentId, workspaceRoot: string, name: string) {
  const result = appAtomRegistry.get(getProjectFileQueryAtom(environmentId, workspaceRoot, name));
  return AsyncResult.isSuccess(result) ? result.value : undefined;
}

/** The project file from an earlier read, or `undefined` when none has loaded yet. */
export function peekT3ProjectFile(
  environmentId: EnvironmentId,
  workspaceRoot: string,
): T3ProjectFile | null | undefined {
  const read = preferredProjectFileRead(
    peekProjectFile(environmentId, workspaceRoot, T3_PROJECT_FILE_NAME),
    peekProjectFile(environmentId, workspaceRoot, T3_PROJECT_FILE_FALLBACK_NAME),
  );
  return read === undefined ? undefined : toT3ProjectFile(read);
}
