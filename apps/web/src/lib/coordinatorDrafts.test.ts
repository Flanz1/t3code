import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import {
  clearCoordinatorDraft,
  markCoordinatorDraft,
  peekCoordinatorDraftProject,
} from "./coordinatorDrafts";

const environmentId = EnvironmentId.make("env-1");
const draft = scopeThreadRef(environmentId, ThreadId.make("draft-1"));
const other = scopeThreadRef(environmentId, ThreadId.make("draft-2"));

describe("coordinator drafts", () => {
  it("keeps a mark until it is cleared, so a failed pointer write leaves it in place", () => {
    markCoordinatorDraft(draft, "project-1");
    markCoordinatorDraft(other, "project-2");

    expect(peekCoordinatorDraftProject(draft)).toEqual({ environmentId, projectId: "project-1" });
    expect(peekCoordinatorDraftProject(draft)?.projectId).toBe("project-1");

    clearCoordinatorDraft(draft);
    expect(peekCoordinatorDraftProject(draft)).toBeNull();
    expect(peekCoordinatorDraftProject(other)?.projectId).toBe("project-2");

    clearCoordinatorDraft(other);
    expect(peekCoordinatorDraftProject(other)).toBeNull();
  });

  it("does not match the same thread id on another environment", () => {
    markCoordinatorDraft(draft, "project-1");
    expect(
      peekCoordinatorDraftProject(scopeThreadRef(EnvironmentId.make("env-2"), draft.threadId)),
    ).toBeNull();
    clearCoordinatorDraft(draft);
  });
});
