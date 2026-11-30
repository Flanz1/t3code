import { scopedThreadKey, scopeProjectRef } from "@t3tools/client-runtime/environment";
import type { ScopedProjectRef, ScopedThreadRef } from "@t3tools/contracts";
import * as Schema from "effect/Schema";

import {
  getLocalStorageItem,
  removeLocalStorageItem,
  setLocalStorageItem,
} from "../hooks/useLocalStorage";

const COORDINATOR_DRAFTS_STORAGE_KEY = "t3code:coordinator-drafts:v1";
const CoordinatorDrafts = Schema.Record(Schema.String, Schema.String);

function readCoordinatorDrafts(): Record<string, string> {
  try {
    return getLocalStorageItem(COORDINATOR_DRAFTS_STORAGE_KEY, CoordinatorDrafts) ?? {};
  } catch {
    return {};
  }
}

/** Records that the draft thread, once sent, becomes the project's coordinator. */
export function markCoordinatorDraft(threadRef: ScopedThreadRef, projectId: string): void {
  try {
    setLocalStorageItem(
      COORDINATOR_DRAFTS_STORAGE_KEY,
      { ...readCoordinatorDrafts(), [scopedThreadKey(threadRef)]: projectId },
      CoordinatorDrafts,
    );
  } catch {
    // A lost mark leaves an ordinary project thread.
  }
}

/** The project a draft thread was opened to coordinate, if it came from a project row. */
export function peekCoordinatorDraftProject(threadRef: ScopedThreadRef): ScopedProjectRef | null {
  const projectId = readCoordinatorDrafts()[scopedThreadKey(threadRef)];
  if (projectId === undefined) return null;
  return scopeProjectRef(threadRef.environmentId, projectId as ScopedProjectRef["projectId"]);
}

export function clearCoordinatorDraft(threadRef: ScopedThreadRef): void {
  const rest = { ...readCoordinatorDrafts() };
  delete rest[scopedThreadKey(threadRef)];
  try {
    if (Object.keys(rest).length === 0) removeLocalStorageItem(COORDINATOR_DRAFTS_STORAGE_KEY);
    else setLocalStorageItem(COORDINATOR_DRAFTS_STORAGE_KEY, rest, CoordinatorDrafts);
  } catch {
    // A stale mark only matters if this thread id is sent as a draft again, which it is not.
  }
}
