import type { CoordinatorModelTier, ModelSelection } from "@t3tools/contracts";

import type { ProviderInstanceEntry } from "../../providerInstances";

export function tierToSelection(tier: CoordinatorModelTier): ModelSelection {
  const options = Object.entries(tier.options ?? {}).map(([id, value]) => ({ id, value }));
  return {
    instanceId: tier.providerInstanceId,
    model: tier.model,
    ...(options.length > 0 ? { options } : {}),
  };
}

export function selectionToTier(selection: ModelSelection): CoordinatorModelTier {
  const options = Object.fromEntries((selection.options ?? []).map(({ id, value }) => [id, value]));
  return {
    providerInstanceId: selection.instanceId,
    model: selection.model,
    ...(Object.keys(options).length > 0 ? { options } : {}),
  };
}

export type TierProblem = "provider-missing" | "provider-disabled" | "model-missing";

/**
 * The server skips a tier whose provider is gone or disabled, and rejects a save that names a
 * model the provider no longer advertises. The row stays listed so the user can fix or remove it.
 */
export function tierProblem(
  tier: CoordinatorModelTier,
  entries: ReadonlyArray<ProviderInstanceEntry>,
): TierProblem | null {
  const entry = entries.find((candidate) => candidate.instanceId === tier.providerInstanceId);
  if (entry === undefined) return "provider-missing";
  if (!entry.enabled || !entry.isAvailable) return "provider-disabled";
  return entry.models.some((model) => model.slug === tier.model) ? null : "model-missing";
}

/** The first enabled provider's default model, which a new tier starts on. */
export function defaultTier(entries: ReadonlyArray<ProviderInstanceEntry>) {
  for (const entry of entries) {
    if (!entry.enabled || !entry.isAvailable) continue;
    const model = entry.models.find((candidate) => candidate.isDefault) ?? entry.models[0];
    if (model) return selectionToTier({ instanceId: entry.instanceId, model: model.slug });
  }
  return null;
}

const TIER_ERROR_PREFIX = /^coordinatorModelTiers\[(\d+)\]: /;

/**
 * The server rejects a whole patch, prefixing the message with the zero-based index of the tier
 * at fault. A message without a prefix, or naming a row that is gone, belongs to the list.
 */
export function splitServerError(
  message: string,
  tierCount: number,
): { readonly row: number | null; readonly text: string } {
  const match = TIER_ERROR_PREFIX.exec(message);
  if (match === null) return { row: null, text: message };
  const row = Number(match[1]);
  return { row: row < tierCount ? row : null, text: message.slice(match[0].length) };
}

/** Stable across reorders; a repeated provider and model is told apart by its place among repeats. */
export function tierKeys(tiers: ReadonlyArray<CoordinatorModelTier>): ReadonlyArray<string> {
  const seen = new Map<string, number>();
  return tiers.map((tier) => {
    const base = `${tier.providerInstanceId}\u0000${tier.model}`;
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    return `${base}\u0000${count}`;
  });
}
