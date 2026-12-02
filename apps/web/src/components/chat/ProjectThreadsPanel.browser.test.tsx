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

function shell(
  id: string,
  title: string,
  settled: boolean,
  overrides: Partial<EnvironmentThreadShell> = {},
) {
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
    ...overrides,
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

function useProjectFixture(threads: EnvironmentThreadShell[]) {
  fixture.project = {
    environmentId,
    id: projectId,
    workspaceRoot: "/repo",
    repositoryIdentity: null,
    isScratch: false,
    coordinatorThreadId: ThreadId.make("coord"),
  } as unknown as EnvironmentProject;
  fixture.threads = [shell("coord", "Coordinator", false), ...threads];
}

const panel = (
  <ProjectThreadsPanel threadRef={{ environmentId, threadId: ThreadId.make("coord") }} />
);

it("starts the live groups expanded and remembers each one's state on its own", async () => {
  using _storage = { [Symbol.dispose]: () => window.localStorage.clear() };
  useProjectFixture([
    shell("approval", "Review migration", false, { hasPendingApprovals: true }),
    shell("running", "Index the repo", false, {
      runtime: { status: "running" } as EnvironmentThreadShell["runtime"],
    }),
    shell("quiet", "Parked idea", false),
  ]);
  const groups = [
    [/^Needs you/, /Review migration/],
    [/^Working/, /Index the repo/],
    [/^Idle/, /Parked idea/],
  ] as const;
  {
    await using screen = await render(panel);
    for (const [header, row] of groups) {
      const toggle = screen.getByRole("button", { name: header });
      await expect.element(toggle).toHaveAttribute("aria-expanded", "true");
      expect(toggle.element().textContent).toMatch(/1$/);
      await expect.element(screen.getByRole("button", { name: row })).toBeVisible();
    }
    await userEvent.click(screen.getByRole("button", { name: /^Working/ }));
    await expect
      .element(screen.getByRole("button", { name: /^Working/ }))
      .toHaveAttribute("aria-expanded", "false");
    expect(screen.container.textContent).not.toContain("Index the repo");
  }
  await using screen = await render(panel);
  for (const [header] of groups) {
    await expect
      .element(screen.getByRole("button", { name: header }))
      .toHaveAttribute("aria-expanded", String(header.source !== "^Working"));
  }
});

it("starts Resolved collapsed, stays expanded once opened, and dims its rows", async () => {
  using _storage = { [Symbol.dispose]: () => window.localStorage.clear() };
  useProjectFixture([
    shell("active", "Active work", false),
    shell("done-1", "Shipped fix", true),
    shell("done-2", "Old spike", true),
  ]);
  {
    await using screen = await render(panel);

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

    await userEvent.unhover(row);
    await vi.waitFor(() => expect(getComputedStyle(title).color).not.toBe(fullColor));
    (toggle.element() as HTMLElement).focus();
    await userEvent.tab();
    expect(document.activeElement).toBe(row);
    expect(row.matches(":focus-visible")).toBe(true);
    await vi.waitFor(() => {
      expect(getComputedStyle(title).color).toBe(fullColor);
      expect(getComputedStyle(meta).filter).not.toContain("grayscale(1)");
    });
  }
  await using screen = await render(panel);
  await expect
    .element(screen.getByRole("button", { name: /^Resolved/ }))
    .toHaveAttribute("aria-expanded", "true");
  await expect.element(screen.getByRole("button", { name: /Shipped fix/ })).toBeVisible();
});
