import { scopeProjectRef, scopeThreadRef } from "@t3tools/client-runtime/environment";
import {
  deriveLogicalProjectKeyFromSettings,
  selectProjectGroupingSettings,
} from "@t3tools/client-runtime/state/project-grouping";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { useNavigate } from "@tanstack/react-router";
import { msg, T, useMessages } from "gt-react";

import { useSideThreadTrigger } from "../../hooks/useSideThreadTrigger";
import { openSideThread } from "../../lib/sideChatPane";
import { useClientSettings } from "../../hooks/useSettings";
import {
  useProject,
  useProjects,
  useThreadShell,
  useThreadShellsForProjectRefs,
} from "../../state/entities";
import { buildThreadRouteParams } from "../../threadRoutes";
import { RelativeTime } from "../RelativeTime";
import { ThreadRowLeadingStatus } from "../ThreadStatusIndicators";
import { groupProjectThreads, type ProjectThreadGroup } from "./ProjectThreadsPanel.logic";

const GROUP_LABELS = {
  "needs-you": msg("Needs you"),
  working: msg("Working", { $context: "project threads group" }),
  idle: msg("Idle"),
  resolved: msg("Resolved"),
} as const satisfies Record<ProjectThreadGroup, unknown>;

const NO_PROJECT_REFS: [] = [];

function ProjectThreadRow(props: {
  readonly thread: EnvironmentThreadShell;
  readonly panelRef: ScopedThreadRef;
}) {
  const { thread, panelRef } = props;
  const navigate = useNavigate();
  const trigger = useSideThreadTrigger();
  const summary = thread.source.latestVisibleMessage;
  const open = (intent: Parameters<Parameters<typeof trigger>[0]>[0]) =>
    openSideThread({
      threadRef: scopeThreadRef(thread.environmentId, thread.id),
      panelRef,
      intent,
      navigate: (threadRef) =>
        void navigate({
          to: "/$environmentId/$threadId",
          params: buildThreadRouteParams(threadRef),
        }),
    });
  return (
    <li>
      <button
        type="button"
        className="flex w-full cursor-pointer flex-col gap-0.5 rounded-(--control-radius) px-2 py-1.5 text-left transition-colors hover:bg-accent/60"
        {...trigger(open)}
      >
        <span className="flex min-w-0 items-baseline gap-2">
          <span className="min-w-0 flex-1 truncate text-sm text-foreground">{thread.title}</span>
          <span className="shrink-0 text-3xs text-muted-foreground">
            <RelativeTime timestamp={thread.updatedAt} />
          </span>
        </span>
        <span className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
          <ThreadRowLeadingStatus thread={thread} />
          {summary && summary.role === "assistant" ? (
            <span className="min-w-0 flex-1 truncate">{summary.text.slice(0, 200)}</span>
          ) : null}
        </span>
      </button>
    </li>
  );
}

/** The panel thread's project's other threads, grouped by what each needs from you. */
export function ProjectThreadsPanel(props: { readonly threadRef: ScopedThreadRef }) {
  const { threadRef } = props;
  const messages = useMessages();
  const panelThread = useThreadShell(threadRef);
  const projectRef =
    panelThread === null ? null : scopeProjectRef(threadRef.environmentId, panelThread.projectId);
  const project = useProject(projectRef);
  const projects = useProjects();
  const groupingSettings = useClientSettings(selectProjectGroupingSettings);
  // The sidebar row is the project's logical group, so its threads span every member here.
  const groupKey =
    project === null ? null : deriveLogicalProjectKeyFromSettings(project, groupingSettings);
  const members =
    groupKey === null
      ? []
      : projects.filter(
          (candidate) =>
            candidate.environmentId === threadRef.environmentId &&
            deriveLogicalProjectKeyFromSettings(candidate, groupingSettings) === groupKey,
        );
  const threads = useThreadShellsForProjectRefs(
    members.length === 0
      ? NO_PROJECT_REFS
      : members.map((member) => scopeProjectRef(member.environmentId, member.id)),
  );
  const groups = groupProjectThreads({
    threads: threads.filter((thread) => thread.environmentId === threadRef.environmentId),
    projectIds: new Set(members.map((member) => member.id)),
    coordinatorThreadIds: new Set(
      members.flatMap((member) => (member.coordinatorThreadId ? [member.coordinatorThreadId] : [])),
    ),
  });
  return (
    <div className="scrollbar-gutter-both min-h-0 flex-1 overflow-y-auto px-2 py-2">
      {groups.length === 0 ? (
        <p className="px-2 py-3 text-xs text-muted-foreground">
          <T>No other threads in this project yet.</T>
        </p>
      ) : (
        groups.map(({ group, threads: groupThreads }) => (
          <section key={group} className="mb-3" aria-label={messages(GROUP_LABELS[group])}>
            <h3 className="px-2 pb-1 text-3xs font-medium tracking-wide text-muted-foreground uppercase">
              {messages(GROUP_LABELS[group])}
            </h3>
            <ul className="flex flex-col">
              {groupThreads.map((thread) => (
                <ProjectThreadRow
                  key={`${thread.environmentId}:${thread.id}`}
                  thread={thread}
                  panelRef={threadRef}
                />
              ))}
            </ul>
          </section>
        ))
      )}
    </div>
  );
}
