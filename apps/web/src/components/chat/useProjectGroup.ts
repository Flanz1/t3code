import { useAtomValue } from "@effect/atom-react";
import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import {
  deriveLogicalProjectKeyFromSettings,
  selectProjectGroupingSettings,
} from "@t3tools/client-runtime/state/project-grouping";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { AsyncResult } from "effect/reactivity";
import { useMessages } from "gt-react";

import { useClientSettings } from "../../hooks/useSettings";
import {
  useProject,
  useProjects,
  useThreadShell,
  useThreadShellsForProjectRefs,
} from "../../state/entities";
import { environmentIdsKey } from "../../state/environmentAtomList";
import { formatEnvironmentQueryError } from "../../state/query";
import { scheduledTasksListAtom } from "../../state/scheduledTasks";
import { entityKey } from "./ProjectThreadsPanel.logic";

const NO_PROJECT_REFS: [] = [];

/**
 * The panel thread's project as the sidebar shows it: its logical group, whose members and
 * threads can span environments.
 */
export function useProjectGroup(threadRef: ScopedThreadRef) {
  const panelThread = useThreadShell(threadRef);
  const projectRef =
    panelThread === null ? null : scopeProjectRef(threadRef.environmentId, panelThread.projectId);
  const project = useProject(projectRef);
  const projects = useProjects();
  const groupingSettings = useClientSettings(selectProjectGroupingSettings);
  const groupKey =
    project === null ? null : deriveLogicalProjectKeyFromSettings(project, groupingSettings);
  const members =
    groupKey === null
      ? []
      : projects.filter(
          (candidate) =>
            deriveLogicalProjectKeyFromSettings(candidate, groupingSettings) === groupKey,
        );
  const threads = useThreadShellsForProjectRefs(
    members.length === 0
      ? NO_PROJECT_REFS
      : members.map((member) => scopeProjectRef(member.environmentId, member.id)),
  );
  return {
    project,
    members,
    threads,
    projectKeys: new Set(members.map((member) => entityKey(member.environmentId, member.id))),
  };
}

/** Each member environment's task list. One live subscription per environment. */
export function useProjectGroupScheduledTasks(
  members: ReturnType<typeof useProjectGroup>["members"],
) {
  const messages = useMessages();
  const environmentIds = [...new Set(members.map((member) => member.environmentId))].sort();
  const queries = useAtomValue(scheduledTasksListAtom(environmentIdsKey(environmentIds)));
  return environmentIds.map((environmentId, index) => {
    const query = queries[index]!;
    const data = AsyncResult.getOrElse(query, () => null);
    return {
      environmentId,
      tasks: data?.tasks ?? null,
      timeZone: data?.timeZone,
      error: query._tag === "Failure" ? formatEnvironmentQueryError(query.cause, messages) : null,
    };
  });
}
