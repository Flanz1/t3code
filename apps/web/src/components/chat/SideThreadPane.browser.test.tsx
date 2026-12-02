import { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import * as Option from "effect/Option";
import { Atom } from "effect/reactivity";
import { expect, it, vi } from "vite-plus/test";

const panelThread = vi.hoisted(() => ({ shell: null as unknown, detailStatus: "idle" }));
vi.mock(import("../ChatView"), () => ({ default: () => <div>Embedded chat</div> }));
vi.mock(import("../ThreadRouteView"), () => ({ useOpenThreadFamily: () => {} }) as never);
vi.mock(import("../../state/entities"), async (importOriginal) => ({
  ...(await importOriginal()),
  useQuietThreadShell: () => panelThread.shell as never,
  useQuietThreadProjection: () => null,
}));
vi.mock(import("../../state/shell"), async (importOriginal) => ({
  ...(await importOriginal()),
  useEnvironmentShellStatus: () => "live" as never,
}));
vi.mock(import("../../state/threads"), async (importOriginal) => ({
  ...(await importOriginal()),
  useEnvironmentThread: () =>
    ({ status: panelThread.detailStatus, data: Option.none(), error: Option.none() }) as never,
}));
vi.mock(import("../../state/session"), async (importOriginal) => ({
  ...(await importOriginal()),
  useEnvironmentScope: () => true,
  useEnvironmentScopeDenied: () => false,
}));
vi.mock(import("../../state/server"), async (importOriginal) => {
  const actual = await importOriginal();
  const loaded = Atom.make({});
  return {
    ...actual,
    serverEnvironment: { ...actual.serverEnvironment, configValueAtom: () => loaded } as never,
  };
});

import { render } from "../../../test/render";
import SideThreadPane from "./SideThreadPane";

const environmentId = EnvironmentId.make("environment");
const parentRef = scopeThreadRef(environmentId, ThreadId.make("coordinator"));
const threadId = ThreadId.make("project-thread");

function projectThread(overrides: { deletedAt?: string | null } = {}) {
  return {
    environmentId,
    id: threadId,
    title: "Tidy the README",
    lineage: { parentThreadId: null, sideChat: false, relationshipToParent: null },
    creationSource: "user",
    settledOverride: null,
    deletedAt: null,
    latestUserMessageAt: null,
    ...overrides,
  };
}

function pane() {
  return (
    <SideThreadPane
      parentRef={parentRef}
      surface={{ id: `thread:${threadId}`, kind: "thread", threadId }}
      parentPanel={{ hostRef: parentRef, openToolDiff: () => {}, runShellCommand: () => {} }}
      onClose={() => {}}
    />
  );
}

it("offers Settle for a project thread opened in the panel, and hides it once deleted or missing", async () => {
  panelThread.shell = projectThread();
  panelThread.detailStatus = "idle";
  await using screen = await render(pane());
  await expect.element(screen.getByRole("heading", { name: "Tidy the README" })).toBeVisible();
  await expect.element(screen.getByRole("button", { name: "Resolve thread" })).toBeVisible();

  panelThread.shell = projectThread({ deletedAt: "2026-11-30T22:00:00.000Z" });
  await screen.rerender(pane());
  await expect.element(screen.getByText("This thread is no longer available.")).toBeVisible();
  await expect
    .element(screen.getByRole("button", { name: "Resolve thread" }))
    .not.toBeInTheDocument();

  panelThread.shell = null;
  panelThread.detailStatus = "deleted";
  await screen.rerender(pane());
  await expect.element(screen.getByText("This thread is no longer available.")).toBeVisible();
  await expect
    .element(screen.getByRole("button", { name: "Resolve thread" }))
    .not.toBeInTheDocument();
});
