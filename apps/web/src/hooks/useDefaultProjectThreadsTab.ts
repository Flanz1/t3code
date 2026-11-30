import type { ScopedThreadRef } from "@t3tools/contracts";
import { useEffect } from "react";

import { useRightPanelStore } from "../rightPanelStore";

/** Offers the Threads tab once per coordinator thread; closing it later is not undone. */
export function useDefaultProjectThreadsTab(threadRef: ScopedThreadRef | null) {
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- opens the Threads tab in the right panel store the first time a coordinator thread is shown
  useEffect(() => {
    if (threadRef === null) return;
    const panels = useRightPanelStore.getState();
    panels.openProactive(
      threadRef,
      { kind: "project-threads" },
      panels.getUserActionRevision(threadRef),
    );
  }, [threadRef]);
}
