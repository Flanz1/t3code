import { isListedThreadLineage } from "@t3tools/contracts";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";

import { resolveSidebarRowStatus, type SidebarThreadStatus } from "../Sidebar.logic";

const PROJECT_THREAD_GROUPS = ["needs-you", "working", "idle", "resolved"] as const;
export type ProjectThreadGroup = (typeof PROJECT_THREAD_GROUPS)[number];

export type ProjectThreadShell = Pick<
  EnvironmentThreadShell,
  | "id"
  | "projectId"
  | "environmentId"
  | "lineage"
  | "archivedAt"
  | "deletedAt"
  | "settledOverride"
  | "updatedAt"
  | "scheduledTaskId"
> &
  Parameters<typeof resolveSidebarRowStatus>[0];

const NEEDS_YOU: ReadonlySet<SidebarThreadStatus> = new Set([
  "approval",
  "input",
  "request",
  "failed",
  "limited",
]);
const WORKING: ReadonlySet<SidebarThreadStatus> = new Set(["preparing", "working"]);

function projectThreadGroupOf(thread: ProjectThreadShell): ProjectThreadGroup {
  if (thread.settledOverride === "settled") return "resolved";
  const status = resolveSidebarRowStatus(thread);
  if (NEEDS_YOU.has(status)) return "needs-you";
  if (WORKING.has(status)) return "working";
  // "waiting" is a finished turn with a live session, unless the turn still waits on a child.
  if (status === "waiting" && thread.runtime?.status === "running") return "working";
  return "idle";
}

export const entityKey = (environmentId: string, id: string) => `${environmentId}:${id}`;

/**
 * The projects' other listed threads, grouped by what they need, newest activity first. Keys
 * are `entityKey(environmentId, id)` since a project group can span environments. Threads a
 * scheduled task started (`scheduledTaskId`) or is bound to belong to the Scheduled tab.
 */
export function groupProjectThreads<T extends ProjectThreadShell>(input: {
  readonly threads: ReadonlyArray<T>;
  readonly projectKeys: ReadonlySet<string>;
  readonly coordinatorThreadKeys: ReadonlySet<string>;
  readonly boundScheduledThreadKeys: ReadonlySet<string>;
}): ReadonlyArray<{ readonly group: ProjectThreadGroup; readonly threads: ReadonlyArray<T> }> {
  const byGroup = new Map<ProjectThreadGroup, T[]>(
    PROJECT_THREAD_GROUPS.map((group) => [group, []]),
  );
  for (const thread of input.threads) {
    if (
      !input.projectKeys.has(entityKey(thread.environmentId, thread.projectId)) ||
      input.coordinatorThreadKeys.has(entityKey(thread.environmentId, thread.id)) ||
      thread.scheduledTaskId != null ||
      input.boundScheduledThreadKeys.has(entityKey(thread.environmentId, thread.id)) ||
      thread.archivedAt !== null ||
      thread.deletedAt !== null ||
      !isListedThreadLineage(thread.lineage)
    ) {
      continue;
    }
    byGroup.get(projectThreadGroupOf(thread))?.push(thread);
  }
  return PROJECT_THREAD_GROUPS.flatMap((group) => {
    const threads = byGroup.get(group) ?? [];
    return threads.length === 0
      ? []
      : [
          {
            group,
            threads: threads.toSorted((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt)),
          },
        ];
  });
}
