import { createScheduledListingAtom } from "@t3tools/client-runtime/state/thread-inbox";

import { environmentAtomList } from "./environmentAtomList";
import { environmentProjects } from "./projects";
import { serverEnvironment } from "./server";

/** Live scheduled task lists for a set of environments, keyed by `environmentIdsKey`. */
export const scheduledTasksListAtom = environmentAtomList(
  "web-scheduled-tasks-list",
  (environmentId) => serverEnvironment.scheduledTasksLive({ environmentId, input: {} }),
);

/** Which threads lists leave to the Scheduled tab; see `isLeftToScheduledTab`. */
export const scheduledListingAtom = createScheduledListingAtom({
  projectsAtom: environmentProjects.projectsAtom,
  tasksAtom: (environmentId) => serverEnvironment.scheduledTasksLive({ environmentId, input: {} }),
});
