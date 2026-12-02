import {
  type CoordinatorModelTier,
  ProviderDriverKind,
  ProviderInstanceId,
  type ServerProvider,
} from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import { deriveProviderInstanceEntries } from "../../providerInstances";
import {
  defaultTier,
  selectionToTier,
  splitServerError,
  tierKeys,
  tierProblem,
  tierToSelection,
} from "./CoordinatorModelTiersSettings.logic";

const codex = ProviderInstanceId.make("codex");
const claude = ProviderInstanceId.make("claudeAgent");

function provider(
  instanceId: ProviderInstanceId,
  driver: string,
  overrides: Partial<ServerProvider> = {},
): ServerProvider {
  return {
    instanceId,
    driver: ProviderDriverKind.make(driver),
    enabled: true,
    installed: true,
    version: null,
    status: "ready",
    auth: { status: "authenticated" },
    checkedAt: "2026-01-01T00:00:00.000Z",
    models: [
      { slug: `${driver}-a`, name: "A", isCustom: false, capabilities: {} },
      { slug: `${driver}-b`, name: "B", isCustom: false, isDefault: true, capabilities: {} },
    ],
    slashCommands: [],
    skills: [],
    ...overrides,
  };
}

const tier = (
  providerInstanceId: ProviderInstanceId,
  model: string,
  options?: CoordinatorModelTier["options"],
): CoordinatorModelTier => ({ providerInstanceId, model, ...(options ? { options } : {}) });

describe("tier and model selection conversion", () => {
  it("round-trips options between the tier record and the picker's list", () => {
    const original = tier(codex, "codex-a", { reasoningEffort: "high", fastMode: true });
    expect(tierToSelection(original)).toEqual({
      instanceId: codex,
      model: "codex-a",
      options: [
        { id: "reasoningEffort", value: "high" },
        { id: "fastMode", value: true },
      ],
    });
    expect(selectionToTier(tierToSelection(original))).toEqual(original);
  });

  it("leaves options off a tier with none", () => {
    expect(selectionToTier({ instanceId: codex, model: "codex-a", options: [] })).toEqual(
      tier(codex, "codex-a"),
    );
  });
});

describe("tierProblem", () => {
  const entries = deriveProviderInstanceEntries([
    provider(codex, "codex"),
    provider(claude, "claudeAgent", { enabled: false }),
  ]);

  it("passes a tier whose provider is enabled and still offers the model", () => {
    expect(tierProblem(tier(codex, "codex-b"), entries)).toBeNull();
  });

  it("reports a provider that is gone, a disabled one and a model no longer offered", () => {
    expect(tierProblem(tier(ProviderInstanceId.make("ghost"), "x"), entries)).toBe(
      "provider-missing",
    );
    expect(tierProblem(tier(claude, "claudeAgent-a"), entries)).toBe("provider-disabled");
    expect(tierProblem(tier(codex, "retired"), entries)).toBe("model-missing");
  });
});

describe("defaultTier", () => {
  it("starts on the first enabled provider's default model", () => {
    const entries = deriveProviderInstanceEntries([
      provider(claude, "claudeAgent", { enabled: false }),
      provider(codex, "codex"),
    ]);
    expect(defaultTier(entries)).toEqual(tier(codex, "codex-b"));
  });

  it("offers nothing when no provider is enabled", () => {
    expect(
      defaultTier(deriveProviderInstanceEntries([provider(codex, "codex", { enabled: false })])),
    ).toBeNull();
  });
});

describe("splitServerError", () => {
  it("pins a prefixed message to its row and drops the prefix", () => {
    expect(
      splitServerError("coordinatorModelTiers[1]: Provider instance ghost is not registered.", 3),
    ).toEqual({ row: 1, text: "Provider instance ghost is not registered." });
  });

  it("keeps a message with no prefix, or a row that is gone, for the whole list", () => {
    expect(splitServerError("Something broke.", 2)).toEqual({
      row: null,
      text: "Something broke.",
    });
    expect(splitServerError("coordinatorModelTiers[4]: Gone.", 2)).toEqual({
      row: null,
      text: "Gone.",
    });
  });
});

describe("tierKeys", () => {
  it("tells repeated provider and model pairs apart", () => {
    const first = tier(codex, "codex-a");
    const second = tier(codex, "codex-a", { reasoningEffort: "high" });
    const other = tier(claude, "claudeAgent-a");
    const keys = tierKeys([first, other, second]);
    expect(new Set(keys).size).toBe(3);
    expect(tierKeys([other, second, first])).toEqual([keys[1], keys[0], keys[2]]);
  });
});
