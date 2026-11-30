import { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import { groupProjectThreads, type ProjectThreadShell } from "./ProjectThreadsPanel.logic";

const projectId = ProjectId.make("project-1");

function thread(id: string, overrides: Partial<ProjectThreadShell> = {}): ProjectThreadShell {
  return {
    id: ThreadId.make(id),
    projectId,
    environmentId: EnvironmentId.make("env-1"),
    lineage: { relationshipToParent: null, parentThreadId: null, rootThreadId: ThreadId.make(id) },
    archivedAt: null,
    deletedAt: null,
    settledOverride: null,
    updatedAt: "2026-01-01T00:00:00.000Z",
    hasActionableProposedPlan: false,
    hasPendingApprovals: false,
    hasPendingUserInput: false,
    interactionMode: "default",
    latestRun: null,
    runtime: null,
    ...overrides,
  } as ProjectThreadShell;
}

const grouped = (threads: ProjectThreadShell[], coordinatorThreadId: string | null = "coord") =>
  groupProjectThreads({
    threads,
    projectIds: new Set([projectId]),
    coordinatorThreadIds: new Set(coordinatorThreadId === null ? [] : [coordinatorThreadId]),
  }).map((entry) => [entry.group, entry.threads.map((t) => t.id)]);

describe("groupProjectThreads", () => {
  it("groups by what the thread needs and omits empty groups", () => {
    expect(
      grouped([
        thread("approval", { hasPendingApprovals: true }),
        thread("input", { hasPendingUserInput: true }),
        thread("running", {
          runtime: { status: "running" } as ProjectThreadShell["runtime"],
        }),
        thread("idle"),
        thread("done", { settledOverride: "settled" }),
      ]),
    ).toEqual([
      ["needs-you", ["approval", "input"]],
      ["working", ["running"]],
      ["idle", ["idle"]],
      ["resolved", ["done"]],
    ]);
  });

  it("leaves out the coordinator, other projects, archived, deleted, and unlisted threads", () => {
    expect(
      grouped([
        thread("coord"),
        thread("other-project", { projectId: ProjectId.make("project-2") }),
        thread("archived", { archivedAt: "2026-01-02T00:00:00.000Z" }),
        thread("deleted", { deletedAt: "2026-01-02T00:00:00.000Z" }),
        thread("subagent", {
          lineage: {
            relationshipToParent: "subagent",
            parentThreadId: ThreadId.make("coord"),
            rootThreadId: ThreadId.make("coord"),
          },
        }),
        thread("side-chat", {
          lineage: {
            relationshipToParent: null,
            parentThreadId: ThreadId.make("coord"),
            rootThreadId: ThreadId.make("coord"),
            sideChat: true,
          },
        }),
        thread("kept"),
      ]),
    ).toEqual([["idle", ["kept"]]]);
  });

  it("keeps every thread when the project has no coordinator, newest activity first", () => {
    expect(
      grouped(
        [
          thread("older", { updatedAt: "2026-01-01T00:00:00.000Z" }),
          thread("newer", { updatedAt: "2026-01-03T00:00:00.000Z" }),
        ],
        null,
      ),
    ).toEqual([["idle", ["newer", "older"]]]);
  });

  it("shows a settled thread as resolved even while it needs approval", () => {
    expect(
      grouped([thread("both", { settledOverride: "settled", hasPendingApprovals: true })]),
    ).toEqual([["resolved", ["both"]]]);
  });
});
