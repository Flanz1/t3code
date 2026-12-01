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
import { cn } from "../../lib/utils";
import {
  useProject,
  useProjects,
  useThreadShell,
  useThreadShellsForProjectRefs,
} from "../../state/entities";
import { buildThreadRouteParams } from "../../threadRoutes";
import { RelativeTime } from "../RelativeTime";
import { ThreadRowLeadingStatus } from "../ThreadStatusIndicators";
import {
  entityKey,
  groupProjectThreads,
  type ProjectThreadGroup,
} from "./ProjectThreadsPanel.logic";
import { RightPanelGroupSection } from "./RightPanelGroupSection";

const GROUP_LABELS = {
  "needs-you": msg("Needs you"),
  working: msg("Working", { $context: "project threads group" }),
  idle: msg("Idle"),
  resolved: msg("Resolved"),
} as const satisfies Record<ProjectThreadGroup, unknown>;

/** Groups listed here are collapsible; the rest keep a static heading. */
const GROUP_DISCLOSURES: Partial<
  Record<ProjectThreadGroup, { readonly storageKey: string; readonly defaultExpanded: boolean }>
> = {
  resolved: { storageKey: "t3code:project-threads:resolved-expanded", defaultExpanded: false },
};

const NO_PROJECT_REFS: [] = [];

/** @public Shared with the Scheduled tab's run lists. */
export function ProjectThreadRow(props: {
  readonly thread: EnvironmentThreadShell;
  readonly panelRef: ScopedThreadRef;
  readonly resolved: boolean;
}) {
  const { thread, panelRef, resolved } = props;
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
        data-resolved={resolved || undefined}
        className="group/project-thread flex w-full cursor-pointer flex-col gap-0.5 rounded-(--control-radius) px-2 py-1.5 text-left transition-colors hover:bg-accent/60"
        {...trigger(open)}
      >
        <span className="flex min-w-0 items-baseline gap-2">
          <span
            className={cn(
              "min-w-0 flex-1 truncate text-sm transition-colors",
              resolved
                ? "text-secondary-label group-hover/project-thread:text-foreground group-focus-visible/project-thread:text-foreground"
                : "text-foreground",
            )}
          >
            {thread.title}
          </span>
          <span className="shrink-0 text-3xs text-muted-foreground">
            <RelativeTime timestamp={thread.updatedAt} />
          </span>
        </span>
        <span
          className={cn(
            "flex min-w-0 items-center gap-2 text-xs text-muted-foreground",
            // Greyscale without opacity: muted text is already near the AA floor in light themes.
            resolved &&
              "grayscale transition-[filter] group-hover/project-thread:grayscale-0 group-focus-visible/project-thread:grayscale-0",
          )}
        >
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
            deriveLogicalProjectKeyFromSettings(candidate, groupingSettings) === groupKey,
        );
  const threads = useThreadShellsForProjectRefs(
    members.length === 0
      ? NO_PROJECT_REFS
      : members.map((member) => scopeProjectRef(member.environmentId, member.id)),
  );
  const groups = groupProjectThreads({
    threads,
    projectKeys: new Set(members.map((member) => entityKey(member.environmentId, member.id))),
    coordinatorThreadKeys: new Set(
      members.flatMap((member) =>
        member.coordinatorThreadId
          ? [entityKey(member.environmentId, member.coordinatorThreadId)]
          : [],
      ),
    ),
  });
  return (
    <div className="scrollbar-gutter-both min-h-0 flex-1 overflow-y-auto px-2 py-2">
      {groups.length === 0 ? (
        <p className="px-2 py-3 text-xs text-muted-foreground">
          <T>No other threads in this project yet.</T>
        </p>
      ) : (
        groups.map(({ group, threads: groupThreads }) => {
          const label = messages(GROUP_LABELS[group]);
          const disclosure = GROUP_DISCLOSURES[group];
          const rows = groupThreads.map((thread) => (
            <ProjectThreadRow
              key={`${thread.environmentId}:${thread.id}`}
              thread={thread}
              panelRef={threadRef}
              resolved={group === "resolved"}
            />
          ));
          return disclosure ? (
            <RightPanelGroupSection
              key={group}
              label={label}
              count={groupThreads.length}
              {...disclosure}
            >
              {rows}
            </RightPanelGroupSection>
          ) : (
            <section key={group} className="mb-3" aria-label={label}>
              <h3 className="px-2 pb-1 text-3xs font-medium tracking-wide text-muted-foreground uppercase">
                {label}
              </h3>
              <ul className="flex flex-col">{rows}</ul>
            </section>
          );
        })
      )}
    </div>
  );
}
