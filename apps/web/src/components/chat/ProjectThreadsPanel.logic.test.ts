import { EnvironmentId, ProjectId, ScheduledTaskId, ThreadId } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import {
  entityKey,
  groupProjectThreads,
  type ProjectThreadShell,
} from "./ProjectThreadsPanel.logic";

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
    projectKeys: new Set([entityKey("env-1", projectId)]),
    coordinatorThreadKeys: new Set(
      coordinatorThreadId === null ? [] : [entityKey("env-1", coordinatorThreadId)],
    ),
    boundScheduledThreadKeys: new Set([entityKey("env-1", "bound")]),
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

  it("leaves threads a scheduled task started or is bound to for the Scheduled tab", () => {
    expect(
      grouped([
        thread("started", {
          scheduledTaskId: ScheduledTaskId.make("scheduled-task:1"),
          hasPendingApprovals: true,
        }),
        thread("bound"),
        thread("kept", { scheduledTaskId: null }),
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

  it("files a finished turn with a live session as idle, and a turn waiting on a child as working", () => {
    expect(
      grouped([
        thread("idle-session", { runtime: { status: "idle" } as ProjectThreadShell["runtime"] }),
        thread("waiting-on-child", {
          runtime: { status: "running" } as ProjectThreadShell["runtime"],
          blockedOnThreadWait: true,
        }),
      ]),
    ).toEqual([
      ["working", ["waiting-on-child"]],
      ["idle", ["idle-session"]],
    ]);
  });

  it("keeps threads from every environment of the project group", () => {
    expect(
      groupProjectThreads({
        threads: [
          thread("here"),
          thread("there", { environmentId: EnvironmentId.make("env-2") }),
          thread("coord-there", { environmentId: EnvironmentId.make("env-2") }),
        ],
        projectKeys: new Set([entityKey("env-1", projectId), entityKey("env-2", projectId)]),
        coordinatorThreadKeys: new Set([entityKey("env-2", "coord-there")]),
        boundScheduledThreadKeys: new Set(),
      }).flatMap((entry) => entry.threads.map((t) => t.id)),
    ).toEqual(["here", "there"]);
  });

  it("shows a settled thread as resolved even while it needs approval", () => {
    expect(
      grouped([thread("both", { settledOverride: "settled", hasPendingApprovals: true })]),
    ).toEqual([["resolved", ["both"]]]);
  });
});
