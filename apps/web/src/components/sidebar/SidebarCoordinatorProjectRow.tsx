import { groupIconFallbacks } from "@t3tools/client-runtime/state/project-grouping";
import type { ContextMenuSource } from "@t3tools/contracts";
import { useGT } from "gt-react";
import { memo } from "react";

import { cn } from "~/lib/utils";
import { contextMenuSourceOf } from "../../contextMenuSource";
import type { SidebarProjectSnapshot } from "../../sidebarProjectGrouping";
import { ProjectFavicon } from "../ProjectFavicon";

/** A project in the coordinator sidebar: opening it shows the project's coordinator thread. */
export const SidebarCoordinatorProjectRow = memo(function SidebarCoordinatorProjectRow(props: {
  group: SidebarProjectSnapshot;
  isCurrent: boolean;
  attentionCount: number;
  onOpen: (group: SidebarProjectSnapshot) => void;
  onContextMenu: (
    group: SidebarProjectSnapshot,
    position: { x: number; y: number },
    source: ContextMenuSource,
  ) => void;
}) {
  const gt = useGT();
  const { group, isCurrent, attentionCount } = props;
  return (
    <li data-testid="sidebar-coordinator-project" className="list-none">
      <button
        type="button"
        data-sidebar-row={`project:${group.projectKey}`}
        aria-current={isCurrent ? "page" : undefined}
        onClick={() => props.onOpen(group)}
        onContextMenu={(event) => {
          event.preventDefault();
          props.onContextMenu(
            group,
            { x: event.clientX, y: event.clientY },
            contextMenuSourceOf(event),
          );
        }}
        className={cn(
          "flex h-8 w-full cursor-pointer items-center gap-2.5 rounded-(--control-radius) px-(--sidebar-row-content-inset) text-left outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
          isCurrent
            ? "bg-sidebar-row-active text-sidebar-foreground"
            : "text-sidebar-foreground/90 hover:bg-sidebar-row-hover",
        )}
      >
        <ProjectFavicon
          project={group}
          fallbackProjects={groupIconFallbacks(group.memberProjects, group)}
          className="size-4 shrink-0"
        />
        <span className="min-w-0 flex-1 truncate text-sm font-medium">{group.displayName}</span>
        {attentionCount > 0 ? (
          <span
            aria-label={gt(
              "{count, plural, one {{count} thread needs you} other {{count} threads need you}}",
              {
                count: attentionCount,
              },
            )}
            className="shrink-0 rounded-full bg-warning/8 px-1.5 text-xs font-medium tabular-nums text-warning-foreground dark:bg-warning/16"
          >
            {attentionCount}
          </span>
        ) : null}
      </button>
    </li>
  );
});

export function SidebarCoordinatorHeading(props: { label: string; subtle?: boolean }) {
  return (
    <li
      className={cn(
        "list-none px-(--sidebar-row-content-inset) text-xs text-sidebar-muted-foreground",
        props.subtle ? "mt-1 text-sidebar-muted-foreground/75" : "mt-3 font-medium first:mt-0",
      )}
    >
      {props.label}
    </li>
  );
}
