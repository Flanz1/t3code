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

/** The project a sent draft thread coordinates, if it was opened from a project row. Clears the mark. */
export function takeCoordinatorDraftProject(threadRef: ScopedThreadRef): ScopedProjectRef | null {
  const drafts = readCoordinatorDrafts();
  const key = scopedThreadKey(threadRef);
  const projectId = drafts[key];
  if (projectId === undefined) return null;
  const rest = { ...drafts };
  delete rest[key];
  try {
    if (Object.keys(rest).length === 0) removeLocalStorageItem(COORDINATOR_DRAFTS_STORAGE_KEY);
    else setLocalStorageItem(COORDINATOR_DRAFTS_STORAGE_KEY, rest, CoordinatorDrafts);
  } catch {
    // The mark stays; a later send of the same thread repeats the same write.
  }
  return scopeProjectRef(threadRef.environmentId, projectId as ScopedProjectRef["projectId"]);
}
