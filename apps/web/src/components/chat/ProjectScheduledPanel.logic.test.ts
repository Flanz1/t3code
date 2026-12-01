import {
  EnvironmentId,
  ProjectId,
  ScheduledTaskId,
  ThreadId,
  type ScheduledTask,
} from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import {
  boundScheduledThreadKeys,
  groupScheduledThreads,
  type EnvironmentScheduledTasks,
  type ScheduledThreadShell,
} from "./ProjectScheduledPanel.logic";
import { entityKey } from "./ProjectThreadsPanel.logic";

const env1 = EnvironmentId.make("env-1");
const env2 = EnvironmentId.make("env-2");
const projectId = ProjectId.make("project-1");
const otherProjectId = ProjectId.make("project-2");

function thread(
  id: string,
  taskId: string | null = null,
  overrides: Partial<ScheduledThreadShell> = {},
): ScheduledThreadShell {
  return {
    id: ThreadId.make(id),
    projectId,
    environmentId: env1,
    lineage: { relationshipToParent: null, parentThreadId: null, rootThreadId: ThreadId.make(id) },
    archivedAt: null,
    deletedAt: null,
    updatedAt: "2026-01-01T00:00:00.000Z",
    scheduledTaskId: taskId === null ? null : ScheduledTaskId.make(taskId),
    ...overrides,
  };
}

function task(id: string, overrides: Partial<ScheduledTask> = {}): ScheduledTask {
  return { id: ScheduledTaskId.make(id), projectId, threadId: null, ...overrides } as ScheduledTask;
}

const group = (
  threads: ScheduledThreadShell[],
  environments: EnvironmentScheduledTasks[],
  projectKeys = [entityKey(env1, projectId), entityKey(env2, projectId)],
) => {
  const result = groupScheduledThreads({
    threads,
    environments,
    projectKeys: new Set(projectKeys),
  });
  return {
    tasks: result.tasks.map((entry) => [entry.task.id, entry.threads.map((t) => t.id)]),
    former: result.formerThreads.map((t) => t.id),
    unresolved: result.unresolvedThreads.map((t) => t.id),
  };
};

describe("groupScheduledThreads", () => {
  it("lists each task's runs newest first, and a bound task's thread", () => {
    expect(
      group(
        [
          thread("run-1", "daily", { updatedAt: "2026-01-01T00:00:00.000Z" }),
          thread("run-2", "daily", { updatedAt: "2026-01-02T00:00:00.000Z" }),
          thread("chat"),
          thread("unrelated"),
        ],
        [
          {
            environmentId: env1,
            tasks: [task("daily"), task("follow-up", { threadId: ThreadId.make("chat") })],
          },
        ],
      ),
    ).toEqual({
      tasks: [
        ["daily", ["run-2", "run-1"]],
        ["follow-up", ["chat"]],
      ],
      former: [],
      unresolved: [],
    });
  });

  it("keeps a deleted task's threads under former tasks, but not a thread another task took over", () => {
    expect(
      group(
        [thread("orphan", "gone"), thread("adopted", "gone")],
        [
          {
            environmentId: env1,
            tasks: [task("next", { threadId: ThreadId.make("adopted") })],
          },
        ],
      ),
    ).toEqual({ tasks: [["next", ["adopted"]]], former: ["orphan"], unresolved: [] });
  });

  it("does not call a task deleted before its environment's tasks have loaded", () => {
    expect(
      group(
        [thread("waiting", "daily", { environmentId: env2 }), thread("orphan", "gone")],
        [
          { environmentId: env1, tasks: [] },
          { environmentId: env2, tasks: null },
        ],
      ),
    ).toEqual({ tasks: [], former: ["orphan"], unresolved: ["waiting"] });
  });

  it("matches tasks and threads within one environment of the project group", () => {
    expect(
      group(
        [thread("here", "daily"), thread("there", "daily", { environmentId: env2 })],
        [
          { environmentId: env1, tasks: [task("daily")] },
          { environmentId: env2, tasks: [task("daily")] },
        ],
      ).tasks,
    ).toEqual([
      ["daily", ["here"]],
      ["daily", ["there"]],
    ]);
  });

  it("leaves out other projects' tasks and archived, deleted, and unlisted threads", () => {
    expect(
      group(
        [
          thread("elsewhere", "daily", { projectId: otherProjectId }),
          thread("archived", "daily", { archivedAt: "2026-01-02T00:00:00.000Z" }),
          thread("deleted", "daily", { deletedAt: "2026-01-02T00:00:00.000Z" }),
          thread("subagent", "gone", {
            lineage: {
              relationshipToParent: "subagent",
              parentThreadId: ThreadId.make("parent"),
              rootThreadId: ThreadId.make("parent"),
            },
          }),
        ],
        [
          {
            environmentId: env1,
            tasks: [task("daily"), task("other", { projectId: otherProjectId })],
          },
        ],
      ),
    ).toEqual({ tasks: [["daily", []]], former: [], unresolved: [] });
  });
});

describe("boundScheduledThreadKeys", () => {
  const projectKeys = new Set([entityKey(env1, projectId), entityKey(env2, projectId)]);

  it("scopes each bound thread to its environment", () => {
    expect([
      ...boundScheduledThreadKeys(
        [
          {
            environmentId: env1,
            tasks: [task("a"), task("b", { threadId: ThreadId.make("chat") })],
          },
          { environmentId: env2, tasks: null },
        ],
        projectKeys,
      ),
    ]).toEqual([entityKey(env1, "chat")]);
  });

  it("hides from Threads only what the Scheduled tab lists", () => {
    const environments = [
      {
        environmentId: env1,
        tasks: [
          task("here", { threadId: ThreadId.make("bound-here") }),
          // Its task is in another project, so this project's Scheduled tab omits both.
          task("there", { projectId: otherProjectId, threadId: ThreadId.make("bound-there") }),
        ],
      },
    ];
    const threads = [thread("bound-here"), thread("bound-there")];

    expect([...boundScheduledThreadKeys(environments, projectKeys)]).toEqual([
      entityKey(env1, "bound-here"),
    ]);
    expect(
      groupScheduledThreads({ threads, environments, projectKeys }).tasks.flatMap((entry) =>
        entry.threads.map((t) => t.id),
      ),
    ).toEqual(["bound-here"]);
  });
});
