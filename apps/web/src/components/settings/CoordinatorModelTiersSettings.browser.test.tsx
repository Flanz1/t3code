import {
  type CoordinatorModelTier,
  DEFAULT_UNIFIED_SETTINGS,
  EnvironmentId,
  ProviderDriverKind,
  ProviderInstanceId,
  type ServerProvider,
} from "@t3tools/contracts";
import { describe, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import "../../index.css";
import { render } from "../../../test/render";
import type { ScopedSettingsFailure } from "./useScopedSettings";
import type { ScopedSettingsPatch } from "./scopedSettings";

const ENVIRONMENT_ID = EnvironmentId.make("environment-1");
const codex = ProviderInstanceId.make("codex");
const claude = ProviderInstanceId.make("claudeAgent");

function provider(
  instanceId: ProviderInstanceId,
  driver: string,
  displayName: string,
  overrides: Partial<ServerProvider> = {},
): ServerProvider {
  return {
    instanceId,
    driver: ProviderDriverKind.make(driver),
    displayName,
    enabled: true,
    installed: true,
    version: null,
    status: "ready",
    auth: { status: "authenticated" },
    checkedAt: "2026-01-01T00:00:00.000Z",
    models: [
      { slug: `${driver}-one`, name: `${displayName} One`, isCustom: false, capabilities: {} },
      { slug: `${driver}-two`, name: `${displayName} Two`, isCustom: false, capabilities: {} },
    ],
    slashCommands: [],
    skills: [],
    ...overrides,
  };
}

const state = vi.hoisted(() => ({
  tiers: [] as ReadonlyArray<CoordinatorModelTier>,
  providers: [] as ReadonlyArray<ServerProvider>,
  providerInstances: {} as Record<string, { driver: string; enabled?: boolean }>,
  mixed: false,
  targets: 1,
  environmentScope: "environment-1" as string | null,
  updateSettings: vi.fn<
    (
      patch: ScopedSettingsPatch,
      options?: {
        onFailed?: (failures: readonly ScopedSettingsFailure[]) => void;
        inlineFailure?: boolean;
      },
    ) => void
  >(),
}));

vi.mock(import("./useScopedSettings"), async (original) => ({
  ...(await original()),
  useScopedSettings: (() => ({
    ...DEFAULT_UNIFIED_SETTINGS,
    coordinatorModelTiers: state.tiers,
    providerInstances: state.providerInstances,
  })) as never,
  useScopedSettingsMixed: () => state.mixed,
  useUpdateScopedSettings: () => state.updateSettings,
}));
vi.mock(import("./SettingsScopeContext"), async (original) => ({
  ...(await original()),
  useSettingsScope: (() => ({
    scope: state.environmentScope
      ? { kind: "environment", environmentId: state.environmentScope }
      : { kind: "all" },
    environment: { environmentId: ENVIRONMENT_ID, serverConfig: {} },
    targets: Array.from({ length: state.targets }, (_, index) => ({ environmentId: index })),
  })) as never,
}));
vi.mock(import("../../state/environments"), async (original) => ({
  ...(await original()),
  useEnvironmentProviders: () => new Map([[ENVIRONMENT_ID, state.providers]]),
}));
vi.mock(import("./settingsLayout"), async (original) => ({
  ...(await original()),
  SettingsRow: ({ title, description, control, resetAction, children }) => (
    <div>
      <h3>{title}</h3>
      <p>{description}</p>
      {control}
      {resetAction}
      {children}
    </div>
  ),
}));

import { CoordinatorModelTiersRow } from "./CoordinatorModelTiersSettings";

const tier = (
  providerInstanceId: ProviderInstanceId,
  model: string,
  options?: CoordinatorModelTier["options"],
): CoordinatorModelTier => ({ providerInstanceId, model, ...(options ? { options } : {}) });

const lastPatch = () => state.updateSettings.mock.lastCall?.[0].coordinatorModelTiers;

// The row reads no route state.
const content = () => render(<CoordinatorModelTiersRow />, { router: false });

function reset() {
  state.tiers = [];
  state.mixed = false;
  state.targets = 1;
  state.environmentScope = "environment-1";
  state.providerInstances = {};
  state.providers = [provider(codex, "codex", "Codex"), provider(claude, "claudeAgent", "Claude")];
  // A save shows up in settings the way the server pushes it back.
  state.updateSettings.mockReset();
}

describe("CoordinatorModelTiersRow", () => {
  it("explains that failover is off while the list is empty", async () => {
    reset();
    await using _screen = await content();

    await expect.element(page.getByText(/Failover is off/)).toBeVisible();
    expect(page.getByRole("listitem").elements()).toHaveLength(0);
  });

  it("adds a tier on the first enabled provider and removes one", async () => {
    reset();
    await using screen = await content();
    state.updateSettings.mockImplementation((patch) => {
      state.tiers = patch.coordinatorModelTiers ?? state.tiers;
      void screen.rerender(<CoordinatorModelTiersRow />);
    });

    await userEvent.click(page.getByRole("button", { name: "Add tier" }));
    expect(lastPatch()).toEqual([tier(codex, "codex-one")]);
    await expect.element(page.getByRole("button", { name: "Model for tier 1" })).toBeVisible();

    await userEvent.click(page.getByRole("button", { name: "Add tier" }));
    expect(lastPatch()).toHaveLength(2);

    await userEvent.click(page.getByRole("button", { name: "Remove tier 1" }));
    expect(lastPatch()).toEqual([tier(codex, "codex-one")]);
    await userEvent.click(page.getByRole("button", { name: "Remove tier 1" }));
    expect(lastPatch()).toEqual([]);
    await expect.element(page.getByText(/Failover is off/)).toBeVisible();
  });

  it("reorders a tier with the keyboard", async () => {
    reset();
    state.tiers = [tier(codex, "codex-one"), tier(claude, "claudeAgent-two")];
    await using _screen = await content();

    await userEvent.click(page.getByRole("button", { name: "Reorder codex-one, position 1" }));
    await userEvent.keyboard(" ");
    await userEvent.keyboard("{ArrowDown}");
    await userEvent.keyboard(" ");

    expect(lastPatch()).toEqual([tier(claude, "claudeAgent-two"), tier(codex, "codex-one")]);
    // Screen readers hear positions, not the rows' internal ids.
    await expect.element(page.getByText("Tier 1 moved to position 2.")).toBeInTheDocument();
  });

  it("starts the model and its options over when another provider is picked", async () => {
    reset();
    state.tiers = [tier(codex, "codex-one", { reasoningEffort: "high" })];
    await using _screen = await content();

    await userEvent.click(page.getByRole("button", { name: "Model for tier 1" }));
    await userEvent.click(page.getByRole("button", { name: "Claude", exact: true }));
    await userEvent.click(page.getByRole("option", { name: /Claude Two/ }));

    expect(lastPatch()).toEqual([tier(claude, "claudeAgent-two")]);
  });

  it("keeps a disabled provider and a retired model listed with a warning", async () => {
    reset();
    state.providerInstances = { claudeAgent: { driver: "claudeAgent", enabled: false } };
    state.providers = [
      provider(codex, "codex", "Codex"),
      provider(claude, "claudeAgent", "Claude", { enabled: false }),
    ];
    state.tiers = [tier(claude, "claudeAgent-one"), tier(codex, "codex-retired")];
    await using _screen = await content();

    await expect.element(page.getByText(/Claude is disabled or unavailable/)).toBeVisible();
    await expect.element(page.getByText(/Codex no longer offers codex-retired/)).toBeVisible();
    expect(page.getByRole("listitem").elements()).toHaveLength(2);
  });

  it("shows a rejected save beside the row the server names and keeps the edit", async () => {
    reset();
    state.tiers = [tier(codex, "codex-one")];
    await using _screen = await content();
    state.updateSettings.mockImplementation((_patch, options) => {
      options?.onFailed?.([
        {
          label: "Desk",
          message: "coordinatorModelTiers[1]: Provider instance ghost is not registered.",
        },
      ]);
    });

    await userEvent.click(page.getByRole("button", { name: "Add tier" }));

    const alert = page.getByRole("alert");
    await expect.element(alert).toHaveTextContent("Provider instance ghost is not registered.");
    await expect.element(alert).not.toHaveTextContent("coordinatorModelTiers[1]");
    // The rejected second tier is still on screen to fix or remove.
    await expect.element(page.getByRole("button", { name: "Model for tier 2" })).toBeVisible();
    expect(state.updateSettings.mock.lastCall?.[1]?.inlineFailure).toBe(true);
  });

  it("ignores a rejection from a save that a newer one replaced", async () => {
    reset();
    state.tiers = [tier(codex, "codex-one")];
    await using _screen = await content();
    const rejections: Array<() => void> = [];
    state.updateSettings.mockImplementation((_patch, options) => {
      rejections.push(() => options?.onFailed?.([{ label: "Desk", message: "Rejected." }]));
    });

    await userEvent.click(page.getByRole("button", { name: "Add tier" }));
    await userEvent.click(page.getByRole("button", { name: "Add tier" }));
    rejections[0]!();
    expect(page.getByRole("alert").elements()).toHaveLength(0);

    rejections[1]!();
    await expect.element(page.getByRole("alert")).toHaveTextContent("Rejected.");
  });

  it("names the environment that rejected a save the others accepted", async () => {
    reset();
    state.targets = 2;
    state.mixed = true;
    state.tiers = [tier(codex, "codex-one")];
    await using _screen = await content();
    state.updateSettings.mockImplementation((_patch, options) => {
      options?.onFailed?.([
        { label: "Laptop", message: "coordinatorModelTiers[0]: Not registered." },
      ]);
    });

    await userEvent.click(page.getByRole("button", { name: "Clear coordinator model tiers" }));

    await expect
      .element(page.getByRole("alert"))
      .toHaveTextContent("Could not save on Laptop: Not registered.");
    await expect.element(page.getByText(/have different tiers/)).toBeVisible();
  });

  it("keeps the saved list and says why when a clear is rejected", async () => {
    reset();
    state.tiers = [tier(codex, "codex-one")];
    await using _screen = await content();
    state.updateSettings.mockImplementation((_patch, options) => {
      options?.onFailed?.([{ label: "Desk", message: "Not allowed." }]);
    });

    await userEvent.click(page.getByRole("button", { name: "Remove tier 1" }));

    await expect.element(page.getByRole("alert")).toHaveTextContent("Not allowed.");
    await expect.element(page.getByRole("button", { name: "Model for tier 1" })).toBeVisible();
    expect(page.getByText(/Failover is off/).elements()).toHaveLength(0);
  });

  it("lists every environment that rejected a save even when their lists still match", async () => {
    reset();
    state.targets = 2;
    state.tiers = [tier(codex, "codex-one")];
    await using _screen = await content();
    state.updateSettings.mockImplementation((_patch, options) => {
      options?.onFailed?.([
        { label: "Desk", message: "coordinatorModelTiers[1]: Not registered." },
        { label: "Laptop", message: "coordinatorModelTiers[1]: Disabled." },
      ]);
    });

    await userEvent.click(page.getByRole("button", { name: "Add tier" }));

    await expect
      .element(page.getByRole("alert").first())
      .toHaveTextContent(
        "Could not save on Desk: Not registered. Could not save on Laptop: Disabled.",
      );
  });

  it("keeps naming the rejecting environments after another one disconnects mid-save", async () => {
    reset();
    state.targets = 2;
    state.tiers = [tier(codex, "codex-one")];
    await using screen = await content();
    state.updateSettings.mockImplementation((_patch, options) => {
      state.targets = 1;
      state.environmentScope = "environment-1";
      void screen.rerender(<CoordinatorModelTiersRow />);
      options?.onFailed?.([
        { label: "Desk", message: "coordinatorModelTiers[1]: Not registered." },
        { label: "Laptop", message: "coordinatorModelTiers[1]: Disabled." },
      ]);
    });

    await userEvent.click(page.getByRole("button", { name: "Add tier" }));

    await expect
      .element(page.getByRole("alert").first())
      .toHaveTextContent(
        "Could not save on Desk: Not registered. Could not save on Laptop: Disabled.",
      );
  });

  it("does not carry a rejected draft into another environment's scope", async () => {
    reset();
    state.tiers = [tier(codex, "codex-one")];
    await using screen = await content();
    state.updateSettings.mockImplementation((_patch, options) => {
      options?.onFailed?.([{ label: "Desk", message: "Rejected." }]);
    });
    await userEvent.click(page.getByRole("button", { name: "Add tier" }));
    await expect.element(page.getByRole("button", { name: "Model for tier 2" })).toBeVisible();

    state.environmentScope = "environment-2";
    state.updateSettings.mockReset();
    await screen.rerender(<CoordinatorModelTiersRow />);

    expect(page.getByRole("alert").elements()).toHaveLength(0);
    expect(page.getByRole("button", { name: "Model for tier 2" }).elements()).toHaveLength(0);
    await userEvent.click(page.getByRole("button", { name: "Add tier" }));
    expect(lastPatch()).toEqual([tier(codex, "codex-one"), tier(codex, "codex-one")]);
  });

  it("asks for one environment when they disagree", async () => {
    reset();
    state.mixed = true;
    state.tiers = [tier(codex, "codex-one")];
    await using _screen = await content();

    await expect.element(page.getByText(/have different tiers/)).toBeVisible();
    expect(page.getByRole("button", { name: "Add tier" }).elements()).toHaveLength(0);
  });
});
