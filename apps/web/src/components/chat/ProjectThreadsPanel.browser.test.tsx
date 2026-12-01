import "~/index.css";

import type {
  EnvironmentProject,
  EnvironmentThreadShell,
} from "@t3tools/client-runtime/state/shell";
import { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts";
import { userEvent } from "vite-plus/test/browser";
import { expect, it, vi } from "vite-plus/test";

const environmentId = EnvironmentId.make("env-1");
const projectId = ProjectId.make("project-1");

function shell(id: string, title: string, settled: boolean) {
  return {
    id: ThreadId.make(id),
    title,
    projectId,
    environmentId,
    lineage: { relationshipToParent: null, parentThreadId: null, rootThreadId: ThreadId.make(id) },
    archivedAt: null,
    deletedAt: null,
    settledOverride: settled ? "settled" : null,
    updatedAt: "2026-01-01T00:00:00.000Z",
    hasActionableProposedPlan: false,
    hasPendingApprovals: false,
    hasPendingUserInput: false,
    interactionMode: "default",
    latestRun: null,
    runtime: null,
    source: { latestVisibleMessage: null },
  } as unknown as EnvironmentThreadShell;
}

const fixture = vi.hoisted(() => ({
  project: null as unknown as EnvironmentProject,
  threads: [] as EnvironmentThreadShell[],
}));
vi.mock(import("../../state/entities"), async (original) => ({
  ...(await original()),
  useThreadShell: (() => fixture.threads[0]) as never,
  useProject: (() => fixture.project) as never,
  useProjects: (() => [fixture.project]) as never,
  useThreadShellsForProjectRefs: (() => fixture.threads) as never,
}));
// Its git and PR subscriptions need live environments; this test is about the group around it.
vi.mock(import("../ThreadStatusIndicators"), async (original) => ({
  ...(await original()),
  ThreadRowLeadingStatus: (() => null) as never,
}));

import { render } from "../../../test/render";
import { ProjectThreadsPanel } from "./ProjectThreadsPanel";

it("starts Resolved collapsed, expands it on click, and dims its rows", async () => {
  using _storage = { [Symbol.dispose]: () => window.localStorage.clear() };
  fixture.project = {
    environmentId,
    id: projectId,
    workspaceRoot: "/repo",
    repositoryIdentity: null,
    isScratch: false,
    coordinatorThreadId: ThreadId.make("coord"),
  } as unknown as EnvironmentProject;
  fixture.threads = [
    shell("coord", "Coordinator", false),
    shell("active", "Active work", false),
    shell("done-1", "Shipped fix", true),
    shell("done-2", "Old spike", true),
  ];
  await using screen = await render(
    <ProjectThreadsPanel threadRef={{ environmentId, threadId: ThreadId.make("coord") }} />,
  );

  const toggle = screen.getByRole("button", { name: /Resolved/ });
  await expect.element(toggle).toHaveAttribute("aria-expanded", "false");
  expect(toggle.element().textContent).toBe("Resolved2");
  await expect.element(screen.getByRole("button", { name: /Active work/ })).toBeVisible();
  expect(screen.container.textContent).not.toContain("Shipped fix");

  await userEvent.click(toggle);
  await expect.element(toggle).toHaveAttribute("aria-expanded", "true");
  const list = document.getElementById(toggle.element().getAttribute("aria-controls")!)!;
  await expect.element(screen.getByRole("button", { name: /Shipped fix/ })).toBeVisible();
  const resolvedRows = list.querySelectorAll("button[data-resolved]");
  expect(resolvedRows).toHaveLength(2);
  const row = resolvedRows[0]!;
  const title = row.querySelector("span > span")!;
  const meta = row.lastElementChild!;
  const activeTitle = screen
    .getByRole("button", { name: /Active work/ })
    .element()
    .querySelector("span > span")!;
  const fullColor = getComputedStyle(activeTitle).color;
  expect(getComputedStyle(title).color).not.toBe(fullColor);
  expect(getComputedStyle(meta).filter).toContain("grayscale(1)");
  await userEvent.hover(row);
  await vi.waitFor(() => {
    expect(getComputedStyle(title).color).toBe(fullColor);
    expect(getComputedStyle(meta).filter).not.toContain("grayscale(1)");
  });
  expect(
    screen
      .getByRole("button", { name: /Active work/ })
      .element()
      .hasAttribute("data-resolved"),
  ).toBe(false);
});
