import { assert, it } from "@effect/vitest";
import {
  CommandId,
  EnvironmentId,
  EventId,
  MessageId,
  type OrchestrationV2DomainEvent,
  type OrchestrationV2ProviderFailure,
  ProjectId,
  ProviderDriverKind,
  ProviderInstanceId,
  ThreadId,
  TurnItemId,
} from "@t3tools/contracts";
import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import * as ServerEnvironment from "../environment/ServerEnvironment.ts";
import * as SqlitePersistence from "../persistence/Sqlite.ts";
import * as ServerSettings from "../serverSettings.ts";
import { CodexProviderCapabilitiesV2 } from "./Adapters/CodexAdapterV2.ts";
import * as EffectOutbox from "./EffectOutbox.ts";
import * as EventSink from "./EventSink.ts";
import * as LaunchedThreadFailureReactor from "./LaunchedThreadFailureReactor.ts";
import * as Orchestrator from "./Orchestrator.ts";
import * as ProjectionStore from "./ProjectionStore.ts";
import * as ProviderAdapterRegistry from "./ProviderAdapterRegistry.ts";
import * as ProviderReplayHarness from "./testkit/ProviderReplayHarness.ts";
import type * as ProviderAdapter from "@t3tools/provider-core/server/ProviderAdapter";

const instanceId = ProviderInstanceId.make("codex");
const modelSelection = { instanceId, model: "gpt-5.1-codex" };
const adapter = {
  instanceId,
  driver: ProviderDriverKind.make("codex"),
  getCapabilities: () => Effect.succeed(CodexProviderCapabilitiesV2),
  planSelectionTransition: () => Effect.succeed({ type: "apply_on_next_turn" as const }),
  openSession: () => Effect.die("No provider process needed"),
} as ProviderAdapter.ProviderAdapterV2["Service"];
const layerDatabase = SqlitePersistence.layerMemory;

const makeLayer = (autoResumeLimitedThreads: boolean) =>
  LaunchedThreadFailureReactor.layer.pipe(
    Layer.provideMerge(
      Layer.mergeAll(
        Layer.succeed(ServerEnvironment.ServerEnvironmentIdentity, {
          getEnvironmentId: Effect.succeed(EnvironmentId.make("environment:test")),
        }),
        ServerSettings.layerTest({ autoResumeLimitedThreads }),
        layerDatabase,
        ProjectionStore.layer.pipe(
          Layer.provide(NodeCrypto.layerDigest),
          Layer.provide(layerDatabase),
        ),
        EffectOutbox.layer.pipe(Layer.provide(layerDatabase)),
        ProviderReplayHarness.layerWithRegistry(
          { name: "launched-failure" },
          ProviderAdapterRegistry.layerFromAdapters([adapter]),
          { databaseLayer: layerDatabase, runEffectWorker: false },
        ),
      ),
    ),
  );

const usageLimit = (resetAt: string): OrchestrationV2ProviderFailure => ({
  class: "usage_limit",
  message: "Usage limit reached.",
  resetAt,
  code: "usageLimitExceeded",
  retryable: null,
});
const providerError: OrchestrationV2ProviderFailure = {
  class: "provider_error",
  message: "Backend exploded.",
  code: null,
  retryable: null,
};

const setup = (name: string, options?: { readonly launcherLaunchedBy?: string }) =>
  Effect.gen(function* () {
    const orchestrator = yield* Orchestrator.OrchestratorV2;
    const projections = yield* ProjectionStore.ProjectionStoreV2;
    const eventSink = yield* EventSink.EventSinkV2;
    const reactor = yield* LaunchedThreadFailureReactor.LaunchedThreadFailureReactor;
    const projectId = ProjectId.make(`project:${name}`);
    const create = (id: ThreadId, title: string, launchedBy?: ThreadId) =>
      orchestrator
        .dispatch({
          type: "thread.create",
          commandId: CommandId.make(`create-${id}`),
          threadId: id,
          projectId,
          title,
          modelSelection,
          runtimeMode: "full-access",
          interactionMode: "default",
          branch: null,
          worktreePath: null,
          createdBy: "agent",
          creationSource: "mcp",
          ...(launchedBy === undefined ? {} : { launchedBy: { threadId: launchedBy } }),
        })
        .pipe(Effect.asVoid);
    const launcherId = ThreadId.make(`thread:${name}:launcher`);
    const workerId = ThreadId.make(`thread:${name}:worker`);
    yield* create(
      launcherId,
      "Coordinator",
      options?.launcherLaunchedBy === undefined
        ? undefined
        : ThreadId.make(options.launcherLaunchedBy),
    );
    return {
      orchestrator,
      projections,
      reactor,
      launcherId,
      workerId,
      create,
      // Starts a run on the thread with the given message id, then ends it as asked.
      endRun: Effect.fnUntraced(function* (
        threadId: ThreadId,
        messageId: string,
        status: "failed" | "cancelled" | "interrupted" | "completed",
        failure?: OrchestrationV2ProviderFailure,
      ) {
        yield* orchestrator.dispatch({
          type: "message.dispatch",
          commandId: CommandId.make(`start-${threadId}-${messageId}`),
          threadId,
          messageId: MessageId.make(messageId),
          text: "Work",
          attachments: [],
          dispatchMode: { type: "start_immediately" },
          createdBy: "user",
          creationSource: "web",
        });
        const run = (yield* projections.getThreadRecords(threadId, ["runs"])).runs.find(
          (candidate) => candidate.userMessageId === messageId,
        )!;
        const now = yield* DateTime.now;
        const events: Array<OrchestrationV2DomainEvent> = [];
        if (failure !== undefined) {
          events.push({
            id: EventId.make(`event:${run.id}:error`),
            type: "turn-item.updated",
            threadId,
            runId: run.id,
            nodeId: run.rootNodeId!,
            driver: ProviderDriverKind.make("codex"),
            occurredAt: now,
            payload: {
              id: TurnItemId.make(`item:${run.id}:error`),
              threadId,
              runId: run.id,
              nodeId: run.rootNodeId!,
              providerThreadId: null,
              providerTurnId: null,
              nativeItemRef: null,
              parentItemId: null,
              ordinal: 1,
              status: "failed",
              title: null,
              startedAt: now,
              completedAt: now,
              updatedAt: now,
              type: "error",
              failure,
            },
          });
        }
        const ended = {
          id: EventId.make(`event:${run.id}:ended`),
          type: "run.updated",
          threadId,
          runId: run.id,
          occurredAt: now,
          payload: { ...run, status, completedAt: now },
        } satisfies OrchestrationV2DomainEvent;
        events.push(ended);
        yield* eventSink.write({ commandId: CommandId.make(`end-${run.id}`), events });
        return ended;
      }),
      notices: (threadId: ThreadId) =>
        projections
          .getThreadRecords(threadId, ["messages"])
          .pipe(
            Effect.map(({ messages }) =>
              messages.filter((message) => message.id.startsWith("message:launched-failure:")),
            ),
          ),
    };
  });

const resetAt = "2099-01-01T00:00:00.000Z";

it.effect("notifies the launcher once about a usage-limit failure, with auto-resume details", () =>
  Effect.gen(function* () {
    const t = yield* setup("limit");
    yield* t.create(t.workerId, "Worker", t.launcherId);
    const ended = yield* t.endRun(t.workerId, "message:limit:work", "failed", usageLimit(resetAt));
    yield* t.reactor.handle(ended);
    yield* t.reactor.handle(ended);
    const notices = yield* t.notices(t.launcherId);
    assert.lengthOf(notices, 1);
    const notice = notices[0]!;
    assert.equal(notice.creationSource, "server");
    assert.equal(notice.notification?.outcome, "failed");
    assert.include(notice.text, "usage_limit");
    assert.include(notice.text, resetAt);
    assert.include(notice.text, "will auto-resume");
    assert.include(notice.text, "codex/gpt-5.1-codex");
    assert.include(notice.text, t.workerId);
    assert.include(notice.text, "Worker");
  }).pipe(Effect.provide(makeLayer(true))),
);

it.effect("says no auto-resume is scheduled when the setting is off", () =>
  Effect.gen(function* () {
    const t = yield* setup("limit-off");
    yield* t.create(t.workerId, "Worker", t.launcherId);
    yield* t.reactor.handle(
      yield* t.endRun(t.workerId, "message:limit-off:work", "failed", usageLimit(resetAt)),
    );
    const [notice] = yield* t.notices(t.launcherId);
    assert.include(notice!.text, "has not scheduled an auto-resume");
  }).pipe(Effect.provide(makeLayer(false))),
);

it.effect("notifies once about a generic error", () =>
  Effect.gen(function* () {
    const t = yield* setup("error");
    yield* t.create(t.workerId, "Worker", t.launcherId);
    yield* t.reactor.handle(
      yield* t.endRun(t.workerId, "message:error:work", "failed", providerError),
    );
    const notices = yield* t.notices(t.launcherId);
    assert.lengthOf(notices, 1);
    assert.include(notices[0]!.text, "Failure kind: error. Backend exploded.");
    assert.include(notices[0]!.text, "has not scheduled an auto-resume");
  }).pipe(Effect.provide(makeLayer(true))),
);

it.effect.each(["cancelled", "interrupted", "completed"] as const)(
  "does not notify for a %s run",
  (status) =>
    Effect.gen(function* () {
      const t = yield* setup(`status-${status}`);
      yield* t.create(t.workerId, "Worker", t.launcherId);
      yield* t.reactor.handle(yield* t.endRun(t.workerId, `message:${status}:work`, status));
      assert.lengthOf(yield* t.notices(t.launcherId), 0);
    }).pipe(Effect.provide(makeLayer(true))),
);

it.effect("does not notify when the thread was not launched by another thread", () =>
  Effect.gen(function* () {
    const t = yield* setup("unlaunched");
    yield* t.create(t.workerId, "Worker");
    yield* t.reactor.handle(
      yield* t.endRun(t.workerId, "message:unlaunched:work", "failed", providerError),
    );
    assert.lengthOf(yield* t.notices(t.launcherId), 0);
  }).pipe(Effect.provide(makeLayer(true))),
);

it.effect("skips an archived launcher", () =>
  Effect.gen(function* () {
    const t = yield* setup("archived");
    yield* t.create(t.workerId, "Worker", t.launcherId);
    yield* t.orchestrator.dispatch({
      type: "thread.archive",
      commandId: CommandId.make("archive-launcher"),
      threadId: t.launcherId,
    });
    yield* t.reactor.handle(
      yield* t.endRun(t.workerId, "message:archived:work", "failed", providerError),
    );
    assert.lengthOf(yield* t.notices(t.launcherId), 0);
  }).pipe(Effect.provide(makeLayer(true))),
);

it.effect("a failed notice run never notifies the thread it was about", () =>
  Effect.gen(function* () {
    // The launcher was itself launched by the worker, so a naive reactor would ping-pong.
    const eventSink = yield* EventSink.EventSinkV2;
    const t = yield* setup("loop", { launcherLaunchedBy: "thread:loop:worker" });
    yield* t.create(t.workerId, "Worker", t.launcherId);
    yield* t.reactor.handle(
      yield* t.endRun(t.workerId, "message:loop:work", "failed", providerError),
    );
    const [notice] = yield* t.notices(t.launcherId);
    assert.isDefined(notice);
    const noticeRun = (yield* t.projections.getThreadRecords(t.launcherId, ["runs"])).runs.find(
      (run) => run.userMessageId === notice!.id,
    )!;
    const now = yield* DateTime.now;
    const failed = {
      id: EventId.make("event:loop:notice-run-failed"),
      type: "run.updated",
      threadId: t.launcherId,
      runId: noticeRun.id,
      occurredAt: now,
      payload: { ...noticeRun, status: "failed", completedAt: now },
    } satisfies OrchestrationV2DomainEvent;
    yield* eventSink.write({ commandId: CommandId.make("end-loop-notice-run"), events: [failed] });
    yield* t.reactor.handle(failed);
    assert.lengthOf(yield* t.notices(t.workerId), 0);
  }).pipe(Effect.provide(makeLayer(true))),
);
