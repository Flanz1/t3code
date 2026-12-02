import {
  type Announcements,
  DndContext,
  type DragEndEvent,
  type UniqueIdentifier,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { restrictToParentElement, restrictToVerticalAxis } from "@dnd-kit/modifiers";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type { CoordinatorModelTier, ModelSelection } from "@t3tools/contracts";
import { createModelSelection, pickModelSelection } from "@t3tools/shared/model";
import { T, useGT } from "gt-react";
import { AlertTriangleIcon, GripVerticalIcon, PlusIcon, XIcon } from "lucide-react";
import { useRef, useState } from "react";

import { cn } from "~/lib/utils";
import { getCustomModelOptionsByInstance } from "../../modelSelection";
import { providerInstanceEntriesFor, type ProviderInstanceEntry } from "../../providerInstances";
import { useEnvironmentProviders } from "../../state/environments";
import { EMPTY_SERVER_PROVIDERS } from "../../state/server";
import { ProviderModelPicker } from "../chat/ProviderModelPicker";
import { TraitsPicker } from "../chat/TraitsPicker";
import { Button } from "../ui/button";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import {
  defaultTier,
  selectionToTier,
  splitServerError,
  tierKeys,
  tierProblem,
  tierToSelection,
  type TierProblem,
} from "./CoordinatorModelTiersSettings.logic";
import {
  SETTINGS_PICKER_TRIGGER_CLASSNAME,
  SettingResetButton,
  SettingsRow,
} from "./settingsLayout";
import { useSearchableSetting } from "./settingsSearch";
import { useSettingsScope } from "./SettingsScopeContext";
import {
  useScopedSettings,
  useScopedSettingsMixed,
  useUpdateScopedSettings,
} from "./useScopedSettings";

interface FailedSave {
  /** The scope the save was made in; another scope must not show or build on this draft. */
  readonly scopeKey: string;
  readonly tiers: ReadonlyArray<CoordinatorModelTier>;
  /** What failed, one line per environment that rejected the save. */
  readonly messages: ReadonlyArray<string>;
  /** The save targeted several environments, so the summary names who rejected it. */
  readonly multiple: boolean;
  /** The row the server named in its first rejection, if any. */
  readonly row: number | null;
  /** That row's message without the row prefix. */
  readonly rowMessage: string | null;
}

/**
 * The order coordinator threads fail over in when their provider hits a usage limit. A save the
 * server rejects stays on screen with its message beside the row it names, so it can be fixed.
 */
export function CoordinatorModelTiersRow() {
  const gt = useGT();
  const searchableSetting = useSearchableSetting();
  const settings = useScopedSettings();
  const updateSettings = useUpdateScopedSettings();
  const { scope, environment, targets } = useSettingsScope();
  const scopeKey = scope.kind === "environment" ? scope.environmentId : scope.kind;
  const providersByEnvironment = useEnvironmentProviders();
  // Environments disagree, so there is no single list to show or reorder.
  const mixed = useScopedSettingsMixed(["coordinatorModelTiers"]);
  const [savedFailure, setFailed] = useState<FailedSave | null>(null);
  const failed = savedFailure?.scopeKey === scopeKey ? savedFailure : null;
  // Saves resolve out of order; only the newest may show or clear a failure.
  const latestSave = useRef(0);

  const providers =
    (environment?.serverConfig
      ? providersByEnvironment.get(environment.environmentId)
      : undefined) ?? EMPTY_SERVER_PROVIDERS;
  const entries = providerInstanceEntriesFor(providers, settings, null);
  // A rejected clear would read as failover being off while the saved list still applies.
  const tiers =
    failed !== null && failed.tiers.length > 0 ? failed.tiers : settings.coordinatorModelTiers;
  const keys = tierKeys(tiers);
  const newTier = defaultTier(entries);

  const save = (next: ReadonlyArray<CoordinatorModelTier>) => {
    const revision = ++latestSave.current;
    setFailed(null);
    updateSettings(
      { coordinatorModelTiers: next },
      {
        inlineFailure: true,
        onFailed: (failures) => {
          if (failures.length === 0 || revision !== latestSave.current) return;
          const first = splitServerError(failures[0]!.message, next.length);
          const labelled = targets.length > 1;
          setFailed({
            scopeKey,
            tiers: next,
            multiple: labelled,
            row: first.row,
            rowMessage: first.text,
            messages: failures.map(({ label, message }) => {
              const { text } = splitServerError(message, next.length);
              return labelled
                ? gt("Could not save on {label}: {message}", { label, message: text })
                : text;
            }),
          });
        },
      },
    );
  };
  const replaceAt = (index: number, tier: CoordinatorModelTier) =>
    save(tiers.map((candidate, position) => (position === index ? tier : candidate)));

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  // The default announcements read out the row ids, which are not meant to be spoken.
  const positionOf = (id: UniqueIdentifier) => keys.indexOf(String(id)) + 1;
  const announcements: Announcements = {
    onDragStart: ({ active }) =>
      gt("Picked up tier {position}.", { position: positionOf(active.id) }),
    onDragOver: ({ active, over }) =>
      over
        ? gt("Tier {from} is over position {position}.", {
            from: positionOf(active.id),
            position: positionOf(over.id),
          })
        : undefined,
    onDragEnd: ({ active, over }) =>
      over && over.id !== active.id
        ? gt("Tier {from} moved to position {position}.", {
            from: positionOf(active.id),
            position: positionOf(over.id),
          })
        : gt("Tier {position} dropped in place.", { position: positionOf(active.id) }),
    onDragCancel: ({ active }) =>
      gt("Reorder cancelled. Tier {position} stays in place.", { position: positionOf(active.id) }),
  };
  const screenReaderInstructions = {
    draggable: gt(
      "To reorder, press Space, move the tier with the arrow keys, then press Space again to drop it. Press Escape to cancel.",
    ),
  };
  const handleDragEnd = (event: DragEndEvent) => {
    if (event.over === null || event.active.id === event.over.id) return;
    const from = keys.indexOf(String(event.active.id));
    const to = keys.indexOf(String(event.over.id));
    if (from === -1 || to === -1) return;
    save(arrayMove([...tiers], from, to));
  };

  return (
    <SettingsRow
      serverScoped
      settingKeys={["coordinatorModelTiers"]}
      {...searchableSetting("coordinator-model-tiers")}
      description={gt(
        "When a coordinator thread's provider reaches a usage limit, it switches to the first model in this list that still has usage. Each environment keeps its own list.",
      )}
      resetAction={
        mixed || tiers.length > 0 ? (
          <SettingResetButton
            ariaLabel={gt("Clear coordinator model tiers")}
            tooltip={gt("Clear the list and turn failover off")}
            onClick={() => save([])}
          />
        ) : null
      }
    >
      <div className="flex flex-col gap-1.5 pt-3 pb-2">
        {failed !== null && (failed.row === null || mixed || failed.multiple) ? (
          <p role="alert" className="text-xs whitespace-pre-line text-destructive-foreground">
            {failed.messages.join("\n")}
          </p>
        ) : null}
        {mixed ? (
          <p className="text-xs text-muted-foreground">
            <T>
              The selected environments have different tiers. Select one environment to edit its
              list.
            </T>
          </p>
        ) : (
          <>
            {tiers.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                <T>
                  Failover is off. A coordinator thread stays on its model when that model's
                  provider reaches a usage limit.
                </T>
              </p>
            ) : (
              <DndContext
                accessibility={{ announcements, screenReaderInstructions }}
                sensors={sensors}
                collisionDetection={closestCenter}
                modifiers={[restrictToVerticalAxis, restrictToParentElement]}
                onDragEnd={handleDragEnd}
              >
                <SortableContext items={[...keys]} strategy={verticalListSortingStrategy}>
                  <ol aria-label={gt("Coordinator model tiers, in the order they are tried")}>
                    {tiers.map((tier, index) => (
                      <TierRow
                        key={keys[index]}
                        id={keys[index]!}
                        position={index + 1}
                        tier={tier}
                        entries={entries}
                        environmentId={environment?.environmentId ?? null}
                        modelOptions={getCustomModelOptionsByInstance(
                          settings,
                          providers,
                          tier.providerInstanceId,
                          tier.model,
                        )}
                        serverError={failed?.row === index ? failed.rowMessage : null}
                        onChange={(next) => replaceAt(index, next)}
                        onRemove={() => save(tiers.filter((_, position) => position !== index))}
                      />
                    ))}
                  </ol>
                </SortableContext>
              </DndContext>
            )}
            <div>
              <Button
                variant="ghost-muted"
                size="compact"
                disabled={newTier === null}
                onClick={() => {
                  if (newTier !== null) save([...tiers, newTier]);
                }}
              >
                <PlusIcon />
                <T>Add tier</T>
              </Button>
              {newTier === null ? (
                <span className="ps-2 text-xs text-muted-foreground">
                  <T>No enabled providers on this environment</T>
                </span>
              ) : null}
            </div>
          </>
        )}
      </div>
    </SettingsRow>
  );
}

function TierRow(props: {
  id: string;
  position: number;
  tier: CoordinatorModelTier;
  entries: ReadonlyArray<ProviderInstanceEntry>;
  environmentId: Parameters<typeof ProviderModelPicker>[0]["environmentId"];
  modelOptions: Parameters<typeof ProviderModelPicker>[0]["modelOptionsByInstance"];
  serverError: string | null;
  onChange: (tier: CoordinatorModelTier) => void;
  onRemove: () => void;
}) {
  const gt = useGT();
  const { tier, entries, position } = props;
  const entry = entries.find((candidate) => candidate.instanceId === tier.providerInstanceId);
  const problem = tierProblem(tier, entries);
  const selection = tierToSelection(tier);
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: props.id });
  const change = (next: ModelSelection) => props.onChange(selectionToTier(next));
  const providerLabel = entry?.displayName ?? tier.providerInstanceId;
  const warning = problem === null ? null : problemMessage(problem, providerLabel, tier.model, gt);

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn(
        "flex flex-col gap-1 py-1.5",
        isDragging && "relative z-10 rounded-md bg-background shadow-md",
      )}
    >
      <div className="flex items-center gap-2">
        <button
          type="button"
          ref={setActivatorNodeRef}
          {...attributes}
          {...listeners}
          aria-label={gt("Reorder {model}, position {position}", {
            model: tier.model,
            position,
          })}
          className="flex size-6 shrink-0 cursor-grab touch-none items-center justify-center rounded text-muted-foreground/70 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring active:cursor-grabbing"
        >
          <GripVerticalIcon className="size-3.5" />
        </button>
        <span
          aria-hidden="true"
          className="w-4 shrink-0 text-center text-xs text-muted-foreground tabular-nums"
        >
          {position}
        </span>
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
          <ProviderModelPicker
            environmentId={props.environmentId}
            activeInstanceId={tier.providerInstanceId}
            model={tier.model}
            lockedProvider={null}
            instanceEntries={entries}
            modelOptionsByInstance={props.modelOptions}
            triggerClassName={SETTINGS_PICKER_TRIGGER_CLASSNAME}
            triggerAriaLabel={gt("Model for tier {position}", { position })}
            onInstanceModelChange={(instanceId, model) =>
              change(pickModelSelection(selection, instanceId, model))
            }
          />
          {entry && problem === null ? (
            <TraitsPicker
              provider={entry.driverKind}
              models={entry.models}
              model={tier.model}
              modelOptions={selection.options ?? []}
              allowPromptInjectedEffort={false}
              triggerClassName={SETTINGS_PICKER_TRIGGER_CLASSNAME}
              onModelOptionsChange={(options) =>
                change(createModelSelection(selection.instanceId, selection.model, options))
              }
            />
          ) : null}
        </div>
        <SharedTooltipTrigger
          render={
            <Button
              type="button"
              variant="ghost-muted"
              size="icon-sm"
              aria-label={gt("Remove tier {position}", { position })}
              onClick={props.onRemove}
            />
          }
          label={gt("Remove tier")}
        >
          <XIcon />
        </SharedTooltipTrigger>
      </div>
      {warning ? (
        <p className="ps-14 flex items-start gap-1.5 text-xs text-warning-foreground">
          <AlertTriangleIcon className="mt-px size-3.5 shrink-0" />
          <span>{warning}</span>
        </p>
      ) : null}
      {props.serverError ? (
        <p role="alert" className="ps-14 text-xs text-destructive-foreground">
          {props.serverError}
        </p>
      ) : null}
    </li>
  );
}

function problemMessage(
  problem: TierProblem,
  provider: string,
  model: string,
  gt: ReturnType<typeof useGT>,
): string {
  switch (problem) {
    case "provider-missing":
      return gt("{provider} is not set up on this environment. Failover skips this tier.", {
        provider,
      });
    case "provider-disabled":
      return gt("{provider} is disabled or unavailable, so failover may skip this tier.", {
        provider,
      });
    case "model-missing":
      return gt(
        "{provider} no longer offers {model}. Pick another model or remove this tier to save other changes.",
        { provider, model },
      );
  }
}
