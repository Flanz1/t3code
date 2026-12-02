import "~/index.css";

import { RegistryContext } from "@effect/atom-react";
import type {
  EnvironmentProject,
  EnvironmentThreadShell,
} from "@t3tools/client-runtime/state/shell";
import { DEFAULT_UNIFIED_SETTINGS } from "@t3tools/contracts/settings";
import {
  EnvironmentId,
  ProjectId,
  ProviderInstanceId,
  ScheduledTaskId,
  ThreadId,
  type ScheduledTask,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import { AsyncResult, Atom, AtomRegistry } from "effect/reactivity";
import { page, userEvent } from "vite-plus/test/browser";
import { expect, it, vi } from "vite-plus/test";

import { act, render } from "../../../test/render";
import { ProjectScheduledPanel } from "./ProjectScheduledPanel";
import { ProjectThreadsPanel } from "./ProjectThreadsPanel";

const environmentId = EnvironmentId.make("env-1");
const projectId = ProjectId.make("project-1");

function task(id: string, title: string, overrides: Partial<ScheduledTask> = {}): ScheduledTask {
  return {
    id: ScheduledTaskId.make(id),
    title,
    prompt: title,
    enabled: true,
    schedule: { type: "interval", everyMs: 3_600_000 },
    projectId,
    threadId: null,
    workspaceStrategy: { type: "root" },
    modelSelection: { instanceId: ProviderInstanceId.make("codex"), model: "gpt-5.4" },
    runtimeMode: "full-access",
    interactionMode: "default",
    createdBy: "user",
    creationSource: "web",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    nextRunAt: null,
    lastRunAt: null,
    lastRunStatus: "never",
    lastRunError: null,
    runCount: 0,
    ...overrides,
  };
}

function shell(
  id: string,
  title: string,
  scheduledTaskId: string | null = null,
  minute = 0,
): EnvironmentThreadShell {
  return {
    id: ThreadId.make(id),
    title,
    projectId,
    environmentId,
    scheduledTaskId,
    lineage: { relationshipToParent: null, parentThreadId: null, rootThreadId: ThreadId.make(id) },
    archivedAt: null,
    deletedAt: null,
    settledOverride: null,
    updatedAt: `2026-01-01T00:${String(minute).padStart(2, "0")}:00.000Z`,
    hasActionableProposedPlan: false,
    hasPendingApprovals: false,
    hasPendingUserInput: false,
    interactionMode: "default",
    latestRun: null,
    runtime: null,
    source: { latestVisibleMessage: null },
  } as unknown as EnvironmentThreadShell;
}

type TaskList = AsyncResult.AsyncResult<{
  tasks: ReadonlyArray<ScheduledTask>;
  timeZone: string;
}>;

const fixture = vi.hoisted(() => ({
  project: null as unknown as EnvironmentProject,
  /** Other members of the project's logical group. */
  otherProjects: [] as EnvironmentProject[],
  threads: [] as EnvironmentThreadShell[],
  taskList: null as unknown as Atom.Writable<TaskList>,
  permission: null as unknown as Atom.Atom<boolean>,
  providers: null as unknown as Atom.Atom<ReadonlyArray<never>>,
  setEnabled: vi.fn(),
  runNow: vi.fn(),
}));

vi.mock(import("../../state/entities"), async (original) => ({
  ...(await original()),
  useThreadShell: (() => fixture.threads[0]) as never,
  useProject: (() => fixture.project) as never,
  useProjects: (() => [...fixture.otherProjects, fixture.project]) as never,
  useThreadShellsForProjectRefs: (() => fixture.threads) as never,
}));
// The task editor's reads that need a live environment.
vi.mock(import("../../state/queries"), async (original) => ({
  ...(await original()),
  usePaginatedBranches: (() => ({ refs: [], data: null, error: null })) as never,
  useThreadSearch: (() => null) as never,
}));
vi.mock(import("../../hooks/useSettings"), async (original) => ({
  ...(await original()),
  useEnvironmentSettings: (() => DEFAULT_UNIFIED_SETTINGS) as never,
}));
vi.mock(import("../../state/environments"), async (original) => ({
  ...(await original()),
  useEnvironment: (() => ({
    environmentId: "env-1",
    label: "Laptop",
    connection: { phase: "connected" },
    serverConfig: { environment: { platform: "linux", capabilities: {} } },
  })) as never,
  useEnvironments: (() => ({
    environments: [
      {
        environmentId: "env-1",
        label: "Laptop",
        connection: { phase: "connected" },
        serverConfig: { environment: { platform: "linux", capabilities: {} } },
      },
    ],
  })) as never,
}));
vi.mock(import("../../state/session"), async (original) => ({
  ...(await original()),
  readEnvironmentScope: () => true,
}));
vi.mock(import("../../state/server"), async (original) => {
  const actual = await original();
  return {
    ...actual,
    serverEnvironment: {
      ...actual.serverEnvironment,
      scheduledTasksLive: (() => fixture.taskList) as never,
      providersValueAtom: (() => fixture.providers) as never,
      setScheduledTaskEnabled: {
        ...actual.serverEnvironment.setScheduledTaskEnabled,
        run: fixture.setEnabled,
      },
      runScheduledTaskNow: {
        ...actual.serverEnvironment.runScheduledTaskNow,
        run: fixture.runNow,
      },
      upsertScheduledTask: {
        ...actual.serverEnvironment.upsertScheduledTask,
        permissionAtom: () => fixture.permission as never,
      },
    },
  };
});
// Its git and PR subscriptions need live environments; these tests are about what is listed.
vi.mock(import("../ThreadStatusIndicators"), async (original) => ({
  ...(await original()),
  ThreadRowLeadingStatus: (() => null) as never,
}));

const listed = (tasks: ReadonlyArray<ScheduledTask>): TaskList =>
  AsyncResult.success({ tasks, timeZone: "UTC" });

const audit = task("audit", "Dependency audit", {
  runCount: 7,
  lastRunStatus: "succeeded",
  lastRunAt: "2026-01-01T00:07:00.000Z",
});
const scan = task("scan", "Vulnerability scan", { enabled: false });
const followUp = task("follow-up", "Standup notes", { threadId: ThreadId.make("bound") });

function setup() {
  window.localStorage.clear();
  fixture.project = {
    environmentId,
    id: projectId,
    workspaceRoot: "/repo",
    repositoryIdentity: null,
    isScratch: false,
    coordinatorThreadId: null,
  } as unknown as EnvironmentProject;
  fixture.threads = [
    shell("panel", "Panel thread"),
    ...[1, 2, 3, 4, 5, 6, 7].map((run) => shell(`run-${run}`, `Audit run ${run}`, "audit", run)),
    shell("bound", "Release chat"),
    shell("orphan", "Retired report", "retired"),
  ];
  fixture.taskList = Atom.make(listed([audit, scan, followUp])).pipe(Atom.keepAlive);
  fixture.permission = Atom.make(true);
  fixture.providers = Atom.make<ReadonlyArray<never>>([]);
  fixture.otherProjects = [];
  fixture.setEnabled.mockReset().mockReturnValue(Effect.succeed({}));
  fixture.runNow.mockReset().mockReturnValue(Effect.succeed({}));
  return { [Symbol.dispose]: () => window.localStorage.clear() };
}

const panelRef = { environmentId, threadId: ThreadId.make("panel") };

function renderPanel(registry = AtomRegistry.make()) {
  return render(
    <RegistryContext value={registry}>
      <ProjectScheduledPanel threadRef={panelRef} />
    </RegistryContext>,
  );
}

it("lists each task with its newest runs and keeps a deleted task's threads", async () => {
  using _storage = setup();
  const registry = AtomRegistry.make();
  await using screen = await renderPanel(registry);

  const auditTask = screen.getByRole("region", { name: "Dependency audit" });
  await expect.element(auditTask.getByRole("button", { name: /Audit run 7/ })).toBeVisible();
  await expect.element(auditTask.getByText("Succeeded")).toBeVisible();
  expect(screen.container.textContent).not.toContain("Audit run 2");
  await userEvent.click(auditTask.getByRole("button", { name: "Show 2 more" }));
  await expect.element(auditTask.getByRole("button", { name: /Audit run 1/ })).toBeVisible();

  const runs = auditTask.getByRole("button", { name: /^Runs/ });
  await expect.element(runs).toHaveAttribute("aria-expanded", "true");
  expect(runs.element().textContent).toBe("Runs7");

  await expect
    .element(
      screen
        .getByRole("region", { name: "Standup notes" })
        .getByRole("button", { name: /Release chat/ }),
    )
    .toBeVisible();

  const paused = screen.getByRole("region", { name: "Vulnerability scan" });
  await expect.element(paused.getByText("Paused")).toBeVisible();
  await expect.element(paused.getByText("No runs yet.")).toBeVisible();
  expect(paused.element().querySelector("[data-paused]")).not.toBeNull();
  expect(auditTask.element().querySelector("[data-paused]")).toBeNull();

  const former = screen.getByRole("button", { name: /Former tasks/ });
  await expect.element(former).toHaveAttribute("aria-expanded", "false");
  expect(screen.container.textContent).not.toContain("Retired report");
  await userEvent.click(former);
  await expect.element(screen.getByRole("button", { name: /Retired report/ })).toBeVisible();

  await act(() => {
    // Deleting a task moves the threads it started to former tasks.
    registry.set(fixture.taskList, listed([scan, followUp]));
  });
  await expect
    .element(screen.getByRole("region", { name: "Dependency audit" }))
    .not.toBeInTheDocument();
  await expect.element(screen.getByRole("button", { name: /Audit run 7/ })).toBeVisible();
  expect(former.element().textContent).toBe("Former tasks8");
});

it("pauses, resumes and runs a task with the task commands", async () => {
  using _storage = setup();
  await using screen = await renderPanel();

  await userEvent.click(screen.getByRole("switch", { name: "Enable Dependency audit" }));
  await vi.waitFor(() =>
    expect(fixture.setEnabled).toHaveBeenLastCalledWith(expect.anything(), {
      environmentId,
      input: { id: audit.id, enabled: false },
    }),
  );
  await userEvent.click(screen.getByRole("switch", { name: "Enable Vulnerability scan" }));
  await vi.waitFor(() =>
    expect(fixture.setEnabled).toHaveBeenLastCalledWith(expect.anything(), {
      environmentId,
      input: { id: scan.id, enabled: true },
    }),
  );

  await userEvent.click(screen.getByRole("button", { name: "Actions for Dependency audit" }));
  await userEvent.click(page.getByRole("menuitem", { name: "Run now" }));
  await vi.waitFor(() =>
    expect(fixture.runNow).toHaveBeenCalledExactlyOnceWith(expect.anything(), {
      environmentId,
      input: { id: audit.id },
    }),
  );
});

it("opens a new task with the panel thread's project selected", async () => {
  using _storage = setup();
  const repositoryIdentity = {
    canonicalKey: "github.com/acme/app",
    locator: {
      source: "git-remote",
      remoteName: "origin",
      remoteUrl: "https://github.com/acme/app",
    },
  };
  fixture.project = {
    ...fixture.project,
    title: "Panel project",
    repositoryIdentity,
  } as unknown as EnvironmentProject;
  // A pinned member is the editor's own default, so only preselection picks the panel's.
  fixture.otherProjects = [
    {
      ...fixture.project,
      id: ProjectId.make("project-pinned"),
      title: "Pinned sibling",
      workspaceRoot: "/repo-sibling",
      pinnedAt: "2026-01-01T00:00:00.000Z",
    } as unknown as EnvironmentProject,
  ];
  await using screen = await renderPanel();

  await userEvent.click(screen.getByRole("button", { name: "New task" }));
  const dialog = page.getByRole("dialog");
  await expect.element(dialog).toBeVisible();
  await expect
    .poll(() => document.querySelector("#scheduled-task-project")?.textContent)
    .toBe("Panel project");
});

it("says when the project has no scheduled tasks", async () => {
  using _storage = setup();
  fixture.threads = [shell("panel", "Panel thread")];
  fixture.taskList = Atom.make(listed([]));
  await using screen = await renderPanel();

  await expect.element(screen.getByText("No scheduled tasks in this project yet.")).toBeVisible();
  await expect.element(screen.getByRole("button", { name: "New task" })).toBeEnabled();
});

it("leaves scheduled threads out of the Threads tab", async () => {
  using _storage = setup();
  fixture.threads = [
    shell("panel", "Panel thread"),
    shell("run-1", "Audit run 1", "audit"),
    shell("bound", "Release chat"),
    shell("orphan", "Retired report", "retired"),
  ];
  await using screen = await render(<ProjectThreadsPanel threadRef={panelRef} />);

  await expect.element(screen.getByRole("button", { name: /Panel thread/ })).toBeVisible();
  for (const hidden of ["Audit run 1", "Release chat", "Retired report"]) {
    expect(screen.container.textContent).not.toContain(hidden);
  }
});
