import { projectKeysWithoutScheduledTab } from "@t3tools/client-runtime/state/thread-inbox";
import { Atom } from "effect/reactivity";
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
/** Where thread lists keep listing scheduled runs, as on web. */
export const projectsWithoutScheduledTabAtom = Atom.make((get) =>
  projectKeysWithoutScheduledTab(get(environmentProjects.projectsAtom)),
);
export const projectEnvironment = createProjectEnvironmentAtoms(connectionAtomRuntime, {
  projectAtom: environmentProjects.projectAtom,
});
