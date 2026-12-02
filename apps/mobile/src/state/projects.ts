import { createScheduledListingAtom } from "@t3tools/client-runtime/state/thread-inbox";
import { createEnvironmentProjectAtoms } from "@t3tools/client-runtime/state/projects";
import { createProjectEnvironmentAtoms } from "@t3tools/client-runtime/state/projects";

import { environmentCatalog } from "../connection/catalog";
import { connectionAtomRuntime } from "../connection/runtime";
import { environmentSnapshotAtom } from "./shell";
import { serverEnvironment } from "./server";

export const environmentProjects = createEnvironmentProjectAtoms({
  catalogValueAtom: environmentCatalog.catalogValueAtom,
  snapshotAtom: environmentSnapshotAtom,
  serverConfigValueAtom: serverEnvironment.configValueAtom,
});
/** Which threads lists leave to the Scheduled tab, as on web. */
export const scheduledListingAtom = createScheduledListingAtom({
  projectsAtom: environmentProjects.projectsAtom,
  tasksAtom: (environmentId) => serverEnvironment.scheduledTasksLive({ environmentId, input: {} }),
});
export const projectEnvironment = createProjectEnvironmentAtoms(connectionAtomRuntime, {
  projectAtom: environmentProjects.projectAtom,
});
