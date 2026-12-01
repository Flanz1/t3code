import { isListedThreadLineage, type EnvironmentId, type ScheduledTask } from "@t3tools/contracts";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";

import { entityKey } from "./ProjectThreadsPanel.logic";

export type ScheduledThreadShell = Pick<
  EnvironmentThreadShell,
  | "id"
  | "projectId"
  | "environmentId"
  | "lineage"
  | "archivedAt"
  | "deletedAt"
  | "updatedAt"
  | "scheduledTaskId"
>;

/** One environment's task list; `tasks` is null until it has loaded. */
export interface EnvironmentScheduledTasks {
  readonly environmentId: EnvironmentId;
  readonly tasks: ReadonlyArray<ScheduledTask> | null;
}

/**
 * The threads these projects' tasks are bound to, including ones a task did not start. Only
 * tasks the Scheduled tab lists count, so a thread the Threads tab hides shows there.
 */
export function boundScheduledThreadKeys(
  environments: ReadonlyArray<EnvironmentScheduledTasks>,
  projectKeys: ReadonlySet<string>,
): ReadonlySet<string> {
  return new Set(
    environments.flatMap(({ environmentId, tasks }) =>
      (tasks ?? []).flatMap((task) =>
        task.threadId === null || !projectKeys.has(entityKey(environmentId, task.projectId))
          ? []
          : [entityKey(environmentId, task.threadId)],
      ),
    ),
  );
}

/**
 * The projects' tasks, each with the threads it started or is bound to, newest activity
 * first. A scheduled thread no listed task claims is `former` once its environment's tasks
 * have loaded, and `unresolved` until then, so a thread the Threads tab hides always shows
 * here. Keys are `entityKey(environmentId, id)` since a project group can span environments.
 */
export function groupScheduledThreads<T extends ScheduledThreadShell>(input: {
  readonly threads: ReadonlyArray<T>;
  readonly projectKeys: ReadonlySet<string>;
  readonly environments: ReadonlyArray<EnvironmentScheduledTasks>;
}) {
  const listed = input.threads
    .filter(
      (thread) =>
        input.projectKeys.has(entityKey(thread.environmentId, thread.projectId)) &&
        thread.archivedAt === null &&
        thread.deletedAt === null &&
        isListedThreadLineage(thread.lineage),
    )
    .toSorted((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
  const claimed = new Set<T>();
  const tasks = input.environments.flatMap(({ environmentId, tasks }) =>
    (tasks ?? [])
      .filter((task) => input.projectKeys.has(entityKey(environmentId, task.projectId)))
      .map((task) => {
        const threads = listed.filter(
          (thread) =>
            thread.environmentId === environmentId &&
            (thread.scheduledTaskId === task.id || thread.id === task.threadId),
        );
        for (const thread of threads) claimed.add(thread);
        return { environmentId, task, threads };
      }),
  );
  const loaded = new Set(
    input.environments.flatMap(({ environmentId, tasks }) =>
      tasks === null ? [] : [environmentId],
    ),
  );
  const unclaimed = listed.filter(
    (thread) => thread.scheduledTaskId != null && !claimed.has(thread),
  );
  return {
    tasks,
    formerThreads: unclaimed.filter((thread) => loaded.has(thread.environmentId)),
    unresolvedThreads: unclaimed.filter((thread) => !loaded.has(thread.environmentId)),
  };
}
