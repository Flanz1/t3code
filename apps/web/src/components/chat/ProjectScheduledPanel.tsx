import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import type { EnvironmentId, ScheduledTask, ScopedThreadRef } from "@t3tools/contracts";
import { PlusIcon } from "lucide-react";
import { T, useGT, useLocale, useMessages } from "gt-react";
import { useState } from "react";

import { useClientSettings } from "../../hooks/useSettings";
import { cn } from "../../lib/utils";
import { environmentIdsKey } from "../../state/environmentAtomList";
import { useEnvironments } from "../../state/environments";
import { RelativeTime } from "../RelativeTime";
import {
  RUN_STATUS_LABELS,
  ScheduledRelativeLabel,
  ScheduledTaskControls,
  ScheduledTaskEditorDialog,
  ScheduledTaskRowsSkeleton,
  scheduledTaskCreatePermissionsAtom,
  scheduledTaskStatusVariant,
} from "../settings/ScheduledTasksSettings";
import { scheduleLabel } from "../settings/scheduledTasksSettings.logic";
import { settingsScopeEnvironmentLabel } from "../settings/settingsScopeAxis";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { groupScheduledThreads } from "./ProjectScheduledPanel.logic";
import { ProjectThreadRow } from "./ProjectThreadsPanel";
import { RightPanelGroupSection } from "./RightPanelGroupSection";
import { useProjectGroup, useProjectGroupScheduledTasks } from "./useProjectGroup";

// Each row looks up git and pull request status, and a recurring task starts threads without limit.
const THREADS_SHOWN = 5;
const KEY_PREFIX = "t3code:project-scheduled";

/** The newest threads of a group, with the rest behind a button. */
function CappedThreadRows(props: {
  readonly threads: ReadonlyArray<EnvironmentThreadShell>;
  readonly panelRef: ScopedThreadRef;
}) {
  const gt = useGT();
  const [showAll, setShowAll] = useState(false);
  const visible = showAll ? props.threads : props.threads.slice(0, THREADS_SHOWN);
  const hidden = props.threads.length - visible.length;
  return (
    <>
      {visible.map((thread) => (
        <ProjectThreadRow
          key={`${thread.environmentId}:${thread.id}`}
          thread={thread}
          panelRef={props.panelRef}
          resolved={thread.settledOverride === "settled"}
        />
      ))}
      {hidden > 0 ? (
        <li>
          <Button size="xs" variant="ghost-muted" onClick={() => setShowAll(true)}>
            {gt("Show {count} more", { count: hidden })}
          </Button>
        </li>
      ) : null}
    </>
  );
}

function ProjectScheduledTask(props: {
  readonly environmentId: EnvironmentId;
  readonly task: ScheduledTask;
  readonly timeZone: string | undefined;
  /** Set when the project spans environments. */
  readonly environmentLabel: string | null;
  readonly threads: ReadonlyArray<EnvironmentThreadShell>;
  readonly panelRef: ScopedThreadRef;
  readonly onEdit: () => void;
}) {
  const { task, threads } = props;
  const gt = useGT();
  const messages = useMessages();
  const locale = useLocale();
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  const paused = !task.enabled;
  const nextRun =
    task.blockedByPolicy !== undefined ? null : paused ? (
      gt("Paused")
    ) : task.schedule.type === "webhook" ? (
      gt("Listening")
    ) : task.nextRunAt !== null ? (
      <ScheduledRelativeLabel value={task.nextRunAt} />
    ) : (
      gt("Not scheduled")
    );
  return (
    <section className="mb-3" aria-label={task.title}>
      <div
        className="group/scheduled-task flex flex-col gap-0.5 px-2 py-1.5"
        data-paused={paused || undefined}
      >
        <div className="flex min-w-0 items-center gap-2">
          <h3
            className={cn(
              "min-w-0 flex-1 truncate text-sm font-medium transition-colors",
              paused
                ? "text-secondary-label group-focus-within/scheduled-task:text-foreground group-hover/scheduled-task:text-foreground"
                : "text-foreground",
            )}
          >
            {task.title}
          </h3>
          {/* The controls are taller than the title; this keeps line 2 close under it. */}
          <div className="-my-1 shrink-0">
            <ScheduledTaskControls
              environmentId={props.environmentId}
              task={task}
              onEdit={props.onEdit}
            />
          </div>
        </div>
        <div
          className={cn(
            "flex flex-col gap-0.5 text-xs text-muted-foreground",
            // Greyscale without opacity: muted text is already near the AA floor in light themes.
            paused &&
              "grayscale transition-[filter] group-focus-within/scheduled-task:grayscale-0 group-hover/scheduled-task:grayscale-0",
          )}
        >
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
            <span>
              {nextRun !== null ? (
                <>
                  <span>{nextRun}</span> ·{" "}
                </>
              ) : null}
              {scheduleLabel(
                task.schedule,
                timestampFormat,
                props.timeZone,
                task.nextRunAt,
                messages,
                locale,
              )}
            </span>
            {task.lastRunStatus !== "never" ? (
              <span className="flex items-center gap-1">
                <Badge variant={scheduledTaskStatusVariant(task.lastRunStatus)}>
                  {messages(RUN_STATUS_LABELS[task.lastRunStatus])}
                </Badge>
                {task.lastRunAt !== null ? (
                  <span className="text-3xs">
                    <RelativeTime timestamp={task.lastRunAt} />
                  </span>
                ) : null}
              </span>
            ) : null}
            {props.environmentLabel !== null ? (
              <span className="truncate">{props.environmentLabel}</span>
            ) : null}
          </div>
          {task.blockedByPolicy !== undefined ? <p>{task.blockedByPolicy}</p> : null}
          {task.lastRunError ? (
            <p className="line-clamp-2 text-destructive">{task.lastRunError}</p>
          ) : null}
        </div>
      </div>
      {threads.length > 0 ? (
        <div className="ms-2 border-s border-border ps-1">
          <RightPanelGroupSection
            label={gt("Runs", { $context: "scheduled task run threads" })}
            count={threads.length}
            storageKey={`${KEY_PREFIX}:runs-expanded:${props.environmentId}:${task.id}`}
            defaultExpanded
            headingLevel="h4"
          >
            <CappedThreadRows threads={threads} panelRef={props.panelRef} />
          </RightPanelGroupSection>
        </div>
      ) : task.runCount === 0 ? (
        <p className="px-2 pb-1 text-xs text-muted-foreground">
          <T>No runs yet.</T>
        </p>
      ) : null}
    </section>
  );
}

/** The panel thread's project's scheduled tasks and the threads they run. */
export function ProjectScheduledPanel(props: { readonly threadRef: ScopedThreadRef }) {
  const { threadRef } = props;
  const gt = useGT();
  const { project, members, threads, projectKeys } = useProjectGroup(threadRef);
  const scheduled = useProjectGroupScheduledTasks(members);
  const { tasks, formerThreads, unresolvedThreads } = groupScheduledThreads({
    threads,
    projectKeys,
    environments: scheduled,
  });
  const { environments } = useEnvironments();
  const memberEnvironmentIds = scheduled.map((entry) => entry.environmentId);
  const connectedEnvironments = environments.filter(
    (environment) =>
      memberEnvironmentIds.includes(environment.environmentId) &&
      environment.connection.phase === "connected" &&
      environment.serverConfig !== null,
  );
  const createPermissions = useAtomValue(
    scheduledTaskCreatePermissionsAtom(
      environmentIdsKey(connectedEnvironments.map((entry) => entry.environmentId)),
    ),
  );
  const permitted = connectedEnvironments.filter((_entry, index) => createPermissions[index]);
  const creationEnvironment =
    permitted.find((entry) => entry.environmentId === threadRef.environmentId) ?? permitted[0];
  const [editor, setEditor] = useState<{
    environmentId: EnvironmentId;
    task: ScheduledTask | null;
  } | null>(null);
  const environmentLabel = (environmentId: EnvironmentId) => {
    const environment = environments.find((entry) => entry.environmentId === environmentId);
    return environment
      ? settingsScopeEnvironmentLabel(environment, environments)
      : String(environmentId);
  };
  const unloaded = scheduled.filter((entry) => entry.tasks === null);
  const loading = unloaded.some(
    (entry) =>
      entry.error === null &&
      connectedEnvironments.some((item) => item.environmentId === entry.environmentId),
  );
  return (
    <div className="scrollbar-gutter-both min-h-0 flex-1 overflow-y-auto px-2 py-2">
      <div className="flex justify-end">
        <Button
          size="xs"
          variant="ghost-muted"
          disabled={!creationEnvironment}
          onClick={() =>
            creationEnvironment &&
            setEditor({ environmentId: creationEnvironment.environmentId, task: null })
          }
        >
          <PlusIcon className="size-3" />
          <T>New task</T>
        </Button>
      </div>
      {tasks.map((entry) => (
        <ProjectScheduledTask
          key={`${entry.environmentId}:${entry.task.id}`}
          environmentId={entry.environmentId}
          task={entry.task}
          timeZone={scheduled.find((item) => item.environmentId === entry.environmentId)?.timeZone}
          environmentLabel={
            memberEnvironmentIds.length > 1 ? environmentLabel(entry.environmentId) : null
          }
          threads={entry.threads}
          panelRef={threadRef}
          onEdit={() => setEditor({ environmentId: entry.environmentId, task: entry.task })}
        />
      ))}
      {tasks.length === 0 && members.length > 0 && unloaded.length === 0 ? (
        <p className="px-2 py-3 text-xs text-muted-foreground">
          <T>No scheduled tasks in this project yet.</T>
        </p>
      ) : null}
      {unloaded.map((entry) =>
        entry.error !== null ? (
          <p
            key={entry.environmentId}
            className="px-2 py-1.5 text-xs text-destructive"
            role="status"
          >
            {gt("Could not load scheduled tasks")} · {environmentLabel(entry.environmentId)}:{" "}
            {entry.error}
          </p>
        ) : connectedEnvironments.some(
            (item) => item.environmentId === entry.environmentId,
          ) ? null : (
          <p
            key={entry.environmentId}
            className="px-2 py-1.5 text-xs text-muted-foreground"
            role="status"
          >
            {gt("Reconnect {label} to view its scheduled tasks.", {
              label: environmentLabel(entry.environmentId),
            })}
          </p>
        ),
      )}
      {loading && tasks.length === 0 ? <ScheduledTaskRowsSkeleton /> : null}
      {unresolvedThreads.length > 0 ? (
        <RightPanelGroupSection
          label={gt("Runs", { $context: "scheduled task run threads" })}
          count={unresolvedThreads.length}
          storageKey={`${KEY_PREFIX}:unresolved-expanded`}
          defaultExpanded
        >
          <CappedThreadRows threads={unresolvedThreads} panelRef={threadRef} />
        </RightPanelGroupSection>
      ) : null}
      {formerThreads.length > 0 ? (
        <RightPanelGroupSection
          label={gt("Former tasks")}
          count={formerThreads.length}
          storageKey={`${KEY_PREFIX}:former-expanded`}
          defaultExpanded={false}
        >
          <CappedThreadRows threads={formerThreads} panelRef={threadRef} />
        </RightPanelGroupSection>
      ) : null}
      {editor !== null ? (
        <ScheduledTaskEditorDialog
          key={`${editor.environmentId}:${editor.task?.id ?? "new"}`}
          scope={{ kind: "project", environmentIds: memberEnvironmentIds, members }}
          connectedEnvironments={connectedEnvironments}
          initialEnvironmentId={editor.environmentId}
          initialProjectId={
            editor.environmentId === threadRef.environmentId ? project?.id : undefined
          }
          task={editor.task}
          onClose={() => setEditor(null)}
        />
      ) : null}
    </div>
  );
}
