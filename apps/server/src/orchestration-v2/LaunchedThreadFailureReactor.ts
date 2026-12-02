import {
  CommandId,
  type EnvironmentId,
  MessageId,
  type ModelSelection,
  type OrchestrationV2DomainEvent,
  type OrchestrationV2Run,
  type OrchestrationV2ThreadProjection,
} from "@t3tools/contracts";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import type * as Scope from "effect/Scope";
import * as Stream from "effect/Stream";

import * as KeyedLock from "@t3tools/shared/KeyedLock";
import { latestRootProviderFailure } from "@t3tools/shared/orchestrationV2ThreadError";
import { formatThreadLink } from "@t3tools/shared/threadLinks";

import * as ServerEnvironment from "../environment/ServerEnvironment.ts";
import { forkParked } from "../serverActivation.ts";
import * as ServerSettings from "../serverSettings.ts";
import * as Orchestrator from "./Orchestrator.ts";
import * as ProjectionStore from "./ProjectionStore.ts";

const MESSAGE_PREFIX = "message:launched-failure:";

// Names the notified thread, then the launched thread the notice is about, then the failed run.
const noticePrefix = (launcherId: string, launchedId: string) =>
  `${MESSAGE_PREFIX}${launcherId}:${launchedId}:`;
const noticeMessageId = (launcherId: string, launchedId: string, runId: string) =>
  MessageId.make(`${noticePrefix(launcherId, launchedId)}${runId}`);

const describe = (selection: ModelSelection) => `${selection.instanceId}/${selection.model}`;

/**
 * Tells the thread that launched another thread when the launched thread's run fails, so the
 * launcher can switch it to another model or resume it. The notice is an ordinary queued
 * notification, so it starts a turn on an idle launcher and follows a busy one.
 */
export class LaunchedThreadFailureReactor extends Context.Service<
  LaunchedThreadFailureReactor,
  {
    readonly start: () => Effect.Effect<void, never, Scope.Scope>;
    readonly handle: (event: OrchestrationV2DomainEvent) => Effect.Effect<void>;
  }
>()("t3/orchestration-v2/LaunchedThreadFailureReactor") {}

const noticeText = (input: {
  readonly environmentId: EnvironmentId;
  readonly thread: OrchestrationV2ThreadProjection["thread"];
  readonly run: OrchestrationV2Run;
  readonly failure: ReturnType<typeof latestRootProviderFailure>;
  readonly autoResume: { readonly selection: ModelSelection } | null;
}) => {
  const { thread, run, failure, autoResume } = input;
  const link = formatThreadLink(
    { environmentId: input.environmentId, threadId: thread.id },
    thread.title,
  );
  const lines = [
    `Launched thread ${link} (id ${thread.id}) had run ${run.id} fail on ${describe(run.modelSelection)}.`,
  ];
  if (failure?.class === "usage_limit") {
    lines.push(
      failure.resetAt == null
        ? "Failure kind: usage_limit. No reset time was reported."
        : `Failure kind: usage_limit. The limit resets at ${failure.resetAt}.`,
    );
  } else {
    lines.push(`Failure kind: error. ${failure?.message ?? "The run failed."}`);
  }
  lines.push(
    autoResume === null
      ? "The server has not scheduled an auto-resume. Switch the thread to another model and send it a message to continue, or resume it yourself."
      : `The server will auto-resume it once the limit resets, on ${describe(autoResume.selection)}.`,
  );
  return lines.join("\n");
};

const make = Effect.gen(function* () {
  const engine = yield* Orchestrator.OrchestratorV2;
  const projections = yield* ProjectionStore.ProjectionStoreV2;
  const settings = yield* ServerSettings.ServerSettingsService;
  const environment = yield* ServerEnvironment.ServerEnvironmentIdentity;

  const notify = Effect.fnUntraced(function* (event: OrchestrationV2DomainEvent) {
    if (event.type !== "run.updated" || event.payload.status !== "failed") return;
    const launchedRecords = yield* projections
      .getThreadRecords(event.threadId, ["runs"], { runIds: [event.payload.id] })
      .pipe(Effect.option);
    if (launchedRecords._tag === "None") return;
    const launched = launchedRecords.value;
    const launcherId = launched.thread.launchedBy?.threadId;
    if (launcherId === undefined) return;
    const run = launched.runs.find((candidate) => candidate.id === event.payload.id);
    if (run === undefined || run.status !== "failed") return;
    // A run started by a notice about the launcher must not notify the launcher back.
    if (run.userMessageId?.startsWith(noticePrefix(event.threadId, launcherId)) === true) {
      return;
    }
    const messageId = noticeMessageId(launcherId, event.threadId, run.id);
    const launcher = yield* projections
      .getThreadRecords(launcherId, ["messages"], { messageIds: [messageId] })
      .pipe(Effect.option);
    if (launcher._tag === "None") return;
    if (
      launcher.value.thread.archivedAt !== null ||
      launcher.value.thread.deletedAt !== null ||
      launcher.value.messages.some((message) => message.id === messageId)
    ) {
      return;
    }
    const { turnItems } = yield* projections.getThreadRecords(event.threadId, ["turnItems"], {
      turnItemRunId: run.id,
    });
    const failure = latestRootProviderFailure(run, turnItems);
    // It resumes by itself on a model tier, so the launcher has nothing to do.
    if (
      failure?.class === "usage_limit" &&
      (yield* engine.coordinatorTierResumes(event.threadId, run))
    ) {
      return;
    }
    const recovery = launched.thread.limitRecovery;
    const preferences = yield* settings.getSettings;
    const resetMs =
      failure?.class === "usage_limit" && failure.resetAt != null
        ? Date.parse(failure.resetAt)
        : Number.NaN;
    // The recovery worker only resumes a live thread whose window ends after the run did.
    const resumable =
      launched.thread.archivedAt === null &&
      launched.thread.deletedAt === null &&
      launched.thread.settledOverride !== "settled" &&
      Number.isFinite(resetMs) &&
      resetMs > DateTime.toEpochMillis(run.completedAt ?? launched.thread.updatedAt);
    const autoResume =
      failure?.class === "usage_limit" &&
      resumable &&
      (recovery?.runId === run.id && recovery.resetAt === failure.resetAt
        ? recovery.autoResume
        : preferences.autoResumeLimitedThreads)
        ? { selection: launched.thread.modelSelection }
        : null;
    yield* engine.dispatch({
      type: "message.dispatch",
      commandId: CommandId.make(
        `server:launched-failure:${launcherId}:${event.threadId}:${run.id}`,
      ),
      threadId: launcherId,
      messageId,
      text: noticeText({
        environmentId: yield* environment.getEnvironmentId,
        thread: launched.thread,
        run,
        failure,
        autoResume,
      }),
      notification: {
        source: { kind: "system" },
        outcome: "failed",
        summary: `Launched thread "${launched.thread.title}" failed`,
      },
      attachments: [],
      dispatchMode: { type: "queue_after_active" },
      createdBy: "agent",
      creationSource: "server",
    });
  });

  const handle: LaunchedThreadFailureReactor["Service"]["handle"] = (event) =>
    notify(event).pipe(
      Effect.catchCause((cause) =>
        Effect.logWarning("notifying the launcher of a failed launched thread failed", {
          threadId: event.threadId,
          cause,
        }),
      ),
    );

  const start: LaunchedThreadFailureReactor["Service"]["start"] = Effect.fn(
    "LaunchedThreadFailureReactor.start",
  )(function* () {
    const byThread = yield* KeyedLock.makeRunner<string>();
    yield* forkParked(
      Stream.runForEach(engine.streamDomainEvents, (event) =>
        event.type === "run.updated" && event.payload.status === "failed"
          ? byThread.run(event.threadId, handle(event))
          : Effect.void,
      ).pipe(
        Effect.catchCause((cause) =>
          Effect.logWarning("launched thread failure event stream failed", { cause }),
        ),
      ),
    );
  });

  return { start, handle } satisfies LaunchedThreadFailureReactor["Service"];
});

export const layer = Layer.effect(LaunchedThreadFailureReactor, make);
