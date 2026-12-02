import {
  type CoordinatorModelTier,
  type ModelSelection,
  type ProjectId,
  type ProviderInstanceId,
  resolveProjectProviderInstanceEnabled,
  type ServerSettings,
} from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";

export const UNKNOWN_LIMIT_WINDOW_MS = 15 * 60 * 1000;
/** Stops a provider that reports an immediate reset from failing over in a tight loop. */
export const MIN_LIMIT_WINDOW_MS = 60 * 1000;
/** Longer than any provider's usage window, which are monthly at most. */
export const LIMIT_LOOKBACK_MS = 32 * 24 * 60 * 60 * 1000;

export function chooseCoordinatorTier(
  settings: ServerSettings,
  projectId: ProjectId,
  instances: ReadonlyArray<ProviderInstanceId>,
  resets: ReadonlyMap<ProviderInstanceId, number>,
  nowMs: number,
) {
  let firstReset: { tier: CoordinatorModelTier; index: number; availableAt: number } | undefined;
  for (const [index, tier] of settings.coordinatorModelTiers.entries()) {
    if (
      !instances.includes(tier.providerInstanceId) ||
      !resolveProjectProviderInstanceEnabled(settings, projectId, tier.providerInstanceId)
    )
      continue;
    const availableAt = resets.get(tier.providerInstanceId) ?? 0;
    const candidate = { tier, index, availableAt };
    if (availableAt <= nowMs) return candidate;
    if (!firstReset || availableAt < firstReset.availableAt) firstReset = candidate;
  }
  return firstReset;
}

export function tierModelSelection(tier: CoordinatorModelTier): ModelSelection {
  return {
    instanceId: tier.providerInstanceId,
    model: tier.model,
    ...(tier.options === undefined
      ? {}
      : {
          options: Object.entries(tier.options).map(([id, value]) => ({ id, value })),
        }),
  };
}

export function coordinatorRecoveryTime(
  choice: NonNullable<ReturnType<typeof chooseCoordinatorTier>>,
  failedAt: number,
  nowMs: number,
  armedAt?: string,
) {
  if (choice.availableAt > nowMs)
    return DateTime.formatIso(DateTime.makeUnsafe(choice.availableAt));
  if (armedAt && Date.parse(armedAt) <= nowMs) return armedAt;
  return DateTime.formatIso(DateTime.makeUnsafe(failedAt + 1));
}
