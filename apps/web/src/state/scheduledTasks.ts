import { environmentAtomList } from "./environmentAtomList";
import { serverEnvironment } from "./server";

/** Live scheduled task lists for a set of environments, keyed by `environmentIdsKey`. */
export const scheduledTasksListAtom = environmentAtomList(
  "web-scheduled-tasks-list",
  (environmentId) => serverEnvironment.scheduledTasksLive({ environmentId, input: {} }),
);
