import "~/index.css";
import { EnvironmentId, NodeId, ThreadId } from "@t3tools/contracts";
import { DEFAULT_CLIENT_SETTINGS } from "@t3tools/contracts/settings";
import { expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

const state = vi.hoisted(() => ({
  projection: null as unknown,
  relatedShells: [] as unknown[],
}));

vi.mock(import("../../state/session"), async (importOriginal) => ({
  ...(await importOriginal()),
  useEnvironmentScope: () => true,
  readEnvironmentScope: () => true,
}));
vi.mock(import("~/hooks/useThreadActionMenu"), () => ({
  useThreadActionMenu: () => ({ openMenu: () => {}, closeMenu: () => {}, readMenu: () => null }),
}));
vi.mock(import("../../state/use-orchestration-command"), async (importOriginal) => ({
  ...(await importOriginal()),
  useOrchestrationCommand: (() => async () => ({ _tag: "Success" })) as never,
}));
vi.mock(import("../../state/query"), async (original) => ({
  ...(await original()),
  useEnvironmentQuery: (() => ({ data: {}, isSuccess: true, isPending: false })) as never,
}));
vi.mock(import("@effect/atom-react"), async (original) => ({
  ...(await original()),
  useAtomValue: (() => false) as never,
}));
vi.mock(import("../../state/entities"), () => ({
  useQuietThreadShell: (() => null) as never,
  useQuietThreadProjection: ((ref: unknown) =>
    ref === null ? null : { projection: state.projection }) as never,
  useThreadRelationshipShells: (() =>
    state.projection === null
      ? []
      : [(state.projection as { thread: unknown }).thread, ...state.relatedShells]) as never,
  useProjects: (() => []) as never,
  useHiddenThreadKeys: (() => new Set()) as never,
  useAnyEnvironmentHiding: (() => false) as never,
}));
vi.mock(import("../../state/environments"), () => ({
  useEnvironments: (() => []) as never,
  usePrimaryEnvironment: (() => null) as never,
  useEnvironment: (() => null) as never,
  useEnvironmentProviders: () => new Map(),
}));
vi.mock(import("../../state/peerLinks"), () => ({
  peerLinkEnvironment: { readThread: {} } as never,
  useLinkedEnvironments: (() => new Map()) as never,
}));
vi.mock(import("../../lib/archivedThreadsState"), () => ({
  useArchivedThreadSnapshots: (() => ({ snapshots: [] })) as never,
}));
vi.mock(import("../../state/use-atom-command"), () => ({
  useAtomCommand: (() => async () => ({ _tag: "Success" })) as never,
}));

import { render } from "../../../test/render";
import { __setClientSettingsForTests } from "../../hooks/useSettings";
import { makeThreadProjectionFixture } from "../../test-fixtures";
import { ChatHeader } from "./ChatHeader";

const environmentId = EnvironmentId.make("local");

function header(options: { readonly isServerThread?: boolean } = {}) {
  const projection = state.projection as ReturnType<typeof makeThreadProjectionFixture>;
  return (
    <ChatHeader
      onSettleThread={() => {}}
      activeThreadEnvironmentId={environmentId}
      activeThreadId={projection.thread.id}
      activeThreadTitle="Coordinator"
      isServerThread={options.isServerThread ?? true}
      activeProject={null}
      parentThreadLink={null}
      onOpenThread={() => {}}
      rightPanelOpen={false}
      onNewThreadInProject={() => {}}
    />
  );
}

/** A `delegate_task` child is an app-owned subagent, and a finished idle one is left out of the shell. */
function delegatedReview(projection: ReturnType<typeof makeThreadProjectionFixture>) {
  return {
    id: NodeId.make("review"),
    threadId: projection.thread.id,
    runId: null,
    parentNodeId: NodeId.make("parent"),
    origin: "app_owned" as const,
    createdBy: "agent" as const,
    driver: "antigravity",
    providerInstanceId: projection.thread.providerInstanceId,
    providerThreadId: null,
    childThreadId: ThreadId.make("review-thread"),
    nativeTaskRef: null,
    prompt: "Review the change",
    title: "Code review",
    model: null,
    status: "completed" as const,
    result: null,
    startedAt: null,
    completedAt: projection.thread.updatedAt,
    updatedAt: projection.thread.updatedAt,
  };
}

function setup() {
  __setClientSettingsForTests(DEFAULT_CLIENT_SETTINGS);
  state.relatedShells = [];
  state.projection = makeThreadProjectionFixture();
}

it("shows Lineage before Resolve for a coordinator with only completed delegate_task reviews", async () => {
  setup();
  const projection = makeThreadProjectionFixture();
  state.projection = { ...projection, subagents: [delegatedReview(projection)] };
  await using screen = await render(header());

  const lineage = screen.getByRole("button", { name: "Lineage" });
  const resolve = screen.getByRole("button", { name: "Resolve thread" });
  await expect.element(lineage).toBeVisible();
  expect(
    lineage.element().compareDocumentPosition(resolve.element()) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).not.toBe(0);

  await expect.element(lineage).toHaveAttribute("aria-expanded", "false");
  await lineage.click();
  await expect.element(lineage).toHaveAttribute("aria-expanded", "true");
  // Finished agents sit under a collapsed group until it is opened.
  await page.getByRole("button", { name: /Previous agents/ }).click();
  await expect.element(page.getByRole("button", { name: /Code review/ })).toBeVisible();

  await userEvent.keyboard("{Escape}");
  await expect.element(lineage).toHaveAttribute("aria-expanded", "false");
  await expect.element(lineage).toHaveFocus();
});

it("hides Lineage when the thread has none", async () => {
  setup();
  await using screen = await render(header());
  await expect.element(screen.getByRole("button", { name: "Resolve thread" })).toBeVisible();
  await expect.element(screen.getByRole("button", { name: /Lineage/ })).not.toBeInTheDocument();
});

it("shows Lineage for a thread launched by another, but not for a draft", async () => {
  setup();
  const projection = makeThreadProjectionFixture();
  state.projection = {
    ...projection,
    thread: { ...projection.thread, launchedBy: { threadId: ThreadId.make("coordinator") } },
  };
  state.relatedShells = [
    {
      ...projection.thread,
      id: ThreadId.make("coordinator"),
      title: "Launcher",
      activityRunStatus: null,
      status: "completed",
    },
  ];
  {
    await using screen = await render(header());
    await expect.element(screen.getByRole("button", { name: "Lineage" })).toBeVisible();
  }
  await using draft = await render(header({ isServerThread: false }));
  await expect.element(draft.getByRole("button", { name: "Resolve thread" })).toBeVisible();
  await expect.element(draft.getByRole("button", { name: /Lineage/ })).not.toBeInTheDocument();
});

it("leaves the header without Lineage when the details setting turns it off", async () => {
  setup();
  const projection = makeThreadProjectionFixture();
  state.projection = { ...projection, subagents: [delegatedReview(projection)] };
  __setClientSettingsForTests({
    ...DEFAULT_CLIENT_SETTINGS,
    threadDetailsItems: { lineage: false },
  });
  await using screen = await render(header());
  await expect.element(screen.getByRole("button", { name: "Resolve thread" })).toBeVisible();
  await expect.element(screen.getByRole("button", { name: /Lineage/ })).not.toBeInTheDocument();
});
