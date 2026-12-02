// @effect-diagnostics globalTimers:off - Shelf placement timers run in web and native clients, outside an Effect runtime.
import type { EnvironmentId } from "@t3tools/contracts";
import * as Option from "effect/Option";
import { AsyncResult, Atom } from "effect/reactivity";

import { threadRuntimeIsActive, type EnvironmentThreadShell } from "./models.ts";
import { toSortableTimestamp } from "./threadSort.ts";
import { effectiveSnoozed, hasUnseenRunFailure } from "./threadSettled.ts";

type WorkingThreadInput = Pick<
  EnvironmentThreadShell,
  | "hasActionableProposedPlan"
  | "hasPendingApprovals"
  | "hasPendingUserInput"
  | "pendingSubagentRequest"
  | "interactionMode"
  | "latestRun"
  | "runtime"
>;

export function isThreadWorking(thread: WorkingThreadInput): boolean {
  if (thread.hasPendingApprovals || thread.hasPendingUserInput) return false;
  if (thread.pendingSubagentRequest != null) return false;
  if (!threadRuntimeIsActive(thread.runtime) && thread.runtime?.status !== "idle") return false;
  const run = thread.latestRun;
  const runSettled =
    run !== null &&
    run.status !== "preparing" &&
    run.status !== "queued" &&
    run.status !== "starting" &&
    run.status !== "running" &&
    run.status !== "waiting" &&
    thread.runtime?.activeRunId !== run.runId;
  return !(thread.interactionMode === "plan" && thread.hasActionableProposedPlan && runSettled);
}

/**
 * A thread its own client is launching reads as preparing until its first run lands.
 * The server commits the thread before its run, so the list would otherwise place it twice.
 */
export function asLaunchingThread<T extends EnvironmentThreadShell>(thread: T): T {
  if (thread.latestRun !== null || thread.runtime !== null) return thread;
  return {
    ...thread,
    runtime: {
      status: "preparing",
      activeRunId: null,
      providerInstanceId: thread.providerInstanceId,
      providerName: null,
      lastError: null,
      updatedAt: thread.updatedAt,
    },
  };
}

/** What thread lists need to leave scheduled threads to their project's Scheduled tab. */
export interface ScheduledListing {
  /** "No project" chats, keyed `environmentId:projectId`; they have no Scheduled tab. */
  readonly projectsWithoutScheduledTab: ReadonlySet<string>;
  /** Threads a task is bound to; see `scheduledBindingKeys`. */
  readonly boundThreadKeys: ReadonlySet<string>;
}

export const EMPTY_SCHEDULED_LISTING: ScheduledListing = {
  projectsWithoutScheduledTab: new Set(),
  boundThreadKeys: new Set(),
};

/** Projects with no Scheduled tab ("No project" chats), keyed `environmentId:projectId`. */
export function projectKeysWithoutScheduledTab(
  projects: ReadonlyArray<{
    readonly environmentId: string;
    readonly id: string;
    readonly isScratch?: boolean | undefined;
  }>,
): ReadonlySet<string> {
  return new Set(
    projects.flatMap((project) =>
      project.isScratch === true ? [`${project.environmentId}:${project.id}`] : [],
    ),
  );
}

const boundThreadKey = (environmentId: string, projectId: string, threadId: string) =>
  `${environmentId}:${projectId}:${threadId}`;

/**
 * One environment's bound threads, keyed by the task's project too. A thread counts only in
 * that project, whose Scheduled tab lists it with the task, so no thread is listed nowhere.
 * The server counts older settled bound threads by the same rule.
 */
export function scheduledBindingKeys(
  environmentId: string,
  tasks: ReadonlyArray<{ readonly projectId: string; readonly threadId: string | null }>,
): ReadonlyArray<string> {
  return tasks.flatMap((task) =>
    task.threadId === null ? [] : [boundThreadKey(environmentId, task.projectId, task.threadId)],
  );
}

type ScheduledThreadInput = Pick<EnvironmentThreadShell, "environmentId" | "projectId" | "id"> &
  Partial<Pick<EnvironmentThreadShell, "scheduledTaskId">>;

/** Whether a scheduled task started the thread or is bound to it. */
export function isScheduledThread(
  thread: ScheduledThreadInput,
  listing: ScheduledListing,
): boolean {
  return (
    thread.scheduledTaskId != null ||
    listing.boundThreadKeys.has(boundThreadKey(thread.environmentId, thread.projectId, thread.id))
  );
}

/**
 * Both clients' listing input, from their projects and each environment's task list. It keeps
 * its identity until a binding or project changes, so task run updates rebuild no list.
 */
export function createScheduledListingAtom(input: {
  readonly projectsAtom: Atom.Atom<Parameters<typeof projectKeysWithoutScheduledTab>[0]>;
  readonly tasksAtom: (
    environmentId: EnvironmentId,
  ) => Atom.Atom<
    AsyncResult.AsyncResult<{ readonly tasks: Parameters<typeof scheduledBindingKeys>[1] }, unknown>
  >;
}): Atom.Atom<ScheduledListing> {
  let signature = JSON.stringify([[], []]);
  let listing = EMPTY_SCHEDULED_LISTING;
  return Atom.make((get) => {
    const projects = get(input.projectsAtom);
    const tabless = projectKeysWithoutScheduledTab(projects);
    const environmentIds = new Set(
      projects.map((project) => project.environmentId as EnvironmentId),
    );
    // Until an environment's tasks load, its bound threads stay listed.
    const bound = [...environmentIds].flatMap((environmentId) =>
      scheduledBindingKeys(
        environmentId,
        Option.getOrNull(AsyncResult.value(get(input.tasksAtom(environmentId))))?.tasks ?? [],
      ),
    );
    const next = JSON.stringify([[...tabless].sort(), [...bound].sort()]);
    if (next !== signature) {
      signature = next;
      listing = { projectsWithoutScheduledTab: tabless, boundThreadKeys: new Set(bound) };
    }
    return listing;
  }).pipe(Atom.withLabel("scheduled-listing"));
}

type ScheduledRunInput = ScheduledThreadInput &
  Pick<
    EnvironmentThreadShell,
    | "settledOverride"
    | "pinnedAt"
    | "hasPendingApprovals"
    | "hasPendingUserInput"
    | "pendingSubagentRequest"
    | "pendingGuestMessageCount"
    | "runtime"
    | "latestRun"
    | "lastVisitedAt"
  >;

/**
 * The thread lists' "needs you" states, until handled: an approval, an answer, a guest's
 * request, a usage limit, or a failure not yet opened. Settling also handles it.
 */
function scheduledRunNeedsUser(thread: ScheduledRunInput): boolean {
  if (thread.settledOverride === "settled") return false;
  if (
    thread.hasPendingApprovals ||
    thread.hasPendingUserInput ||
    thread.pendingSubagentRequest != null ||
    (thread.pendingGuestMessageCount ?? 0) > 0
  ) {
    return true;
  }
  if (thread.runtime?.status !== "failed") return false;
  if (thread.runtime.lastErrorClass === "usage_limit") return true;
  // A runtime failure without a failed run has nothing to date it, so it stays.
  return thread.latestRun?.status !== "failed" || hasUnseenRunFailure(thread);
}

/**
 * Whether thread lists leave a thread to its project's Scheduled tab: a scheduled task's run
 * or bound thread, unless it is pinned or needs the user. Searches still include it. A project
 * without that tab keeps listing its threads, so none is listed nowhere.
 */
export function isLeftToScheduledTab(
  thread: ScheduledRunInput,
  listing: ScheduledListing,
): boolean {
  return (
    isScheduledThread(thread, listing) &&
    thread.pinnedAt == null &&
    !listing.projectsWithoutScheduledTab.has(`${thread.environmentId}:${thread.projectId}`) &&
    !scheduledRunNeedsUser(thread)
  );
}

type InboxThreadInput = Pick<
  EnvironmentThreadShell,
  "id" | "environmentId" | "createdAt" | "unsettledAt" | "latestRun"
>;

export function sortInboxThreadsByReturn<T extends InboxThreadInput>(
  threads: readonly T[],
  observedReturnAt?: (thread: T) => number | undefined,
): T[] {
  const timestamps = new Map(
    threads.map((thread) => [
      thread,
      Math.max(
        toSortableTimestamp(thread.createdAt) ?? 0,
        toSortableTimestamp(thread.unsettledAt ?? undefined) ?? 0,
        toSortableTimestamp(thread.latestRun?.requestedAt ?? undefined) ?? 0,
        toSortableTimestamp(thread.latestRun?.completedAt ?? undefined) ?? 0,
        observedReturnAt?.(thread) ?? 0,
      ),
    ]),
  );
  return sortNewestFirst(threads, timestamps);
}

type WorkingSortInput = Pick<
  EnvironmentThreadShell,
  "id" | "environmentId" | "createdAt" | "latestRun" | "latestUserAuthoredMessageAt"
>;

export function sortWorkingThreadsBySend<T extends WorkingSortInput>(threads: readonly T[]): T[] {
  const timestamps = new Map(
    threads.map((thread) => [
      thread,
      Math.max(
        toSortableTimestamp(thread.createdAt) ?? 0,
        toSortableTimestamp(
          (thread.latestUserAuthoredMessageAt === undefined
            ? thread.latestRun?.requestedAt
            : thread.latestUserAuthoredMessageAt) ?? undefined,
        ) ?? 0,
      ),
    ]),
  );
  return sortNewestFirst(threads, timestamps);
}

function sortNewestFirst<T extends Pick<EnvironmentThreadShell, "id" | "environmentId">>(
  threads: readonly T[],
  timestamps: ReadonlyMap<T, number>,
): T[] {
  return [...threads].sort(
    (left, right) =>
      timestamps.get(right)! - timestamps.get(left)! ||
      left.id.localeCompare(right.id) ||
      left.environmentId.localeCompare(right.environmentId),
  );
}

type TrackedInboxThread = WorkingThreadInput &
  InboxThreadInput &
  Partial<
    Pick<
      EnvironmentThreadShell,
      | "archivedAt"
      | "deletedAt"
      | "pinnedAt"
      | "settledOverride"
      | "settledAt"
      | "snoozedAt"
      | "snoozedUntil"
      | "activeOrderKey"
      | "pendingGuestMessageCount"
    >
  >;

type ThreadKeyInput = Pick<EnvironmentThreadShell, "environmentId" | "id">;

/**
 * How long a thread that stopped working keeps reading as working. An orchestrator
 * run can end moments before its continuation starts, so clients wait this long
 * before treating the thread as done.
 */
const WORKING_EXIT_GRACE_MS = 2_000;

/**
 * A run that ended this long ago has no continuation about to start, so its thread gets no
 * grace. A client sees this for work that ended while it was closed or disconnected; the
 * margin is wide so a client clock that runs ahead of the server does not cancel the grace.
 */
const STALE_EXIT_MS = 60_000;

/**
 * Keep one at module scope so placement survives routes that unmount the list. Call
 * `observe` when the shells or the snapshot version change, or with null while the beta
 * is off. Its result stays fixed, so a list built from it can be cached.
 */
export function createInboxReturnTracker() {
  const keyOf = (thread: ThreadKeyInput) => `${thread.environmentId}:${thread.id}`;
  const states = new Map<
    string,
    {
      working: boolean;
      deadline: number | null;
      placement: string | null;
      endedAt: number | null;
    }
  >();
  const returns = new Map<string, number>();
  const listeners = new Set<() => void>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let version = 0;
  const now = () => {
    // @effect-diagnostics-next-line globalDate:off - The grace deadline is wall-clock time shared by web and native clients.
    return Date.now();
  };
  const schedule = () => {
    clearTimeout(timer);
    timer = undefined;
    let next = Infinity;
    for (const state of states.values()) {
      if (state.deadline !== null) next = Math.min(next, state.deadline);
    }
    if (next === Infinity) return;
    timer = setTimeout(
      () => {
        const at = now();
        for (const [key, state] of states) {
          if (state.deadline !== null && state.deadline <= at) {
            state.working = false;
            state.deadline = null;
            returns.set(key, at);
          }
        }
        schedule();
        version++;
        for (const listener of listeners) listener();
      },
      Math.max(0, next - now()),
    );
  };
  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getSnapshot: () => version,
    observe(threads: readonly TrackedInboxThread[] | null): {
      readonly isWorking: (thread: WorkingThreadInput & ThreadKeyInput) => boolean;
      readonly returnedAt: (thread: ThreadKeyInput) => number | undefined;
    } {
      if (threads === null) {
        clearTimeout(timer);
        timer = undefined;
        states.clear();
        returns.clear();
        return { isWorking: isThreadWorking, returnedAt: () => undefined };
      }
      const present = new Set<string>();
      const at = now();
      // @effect-diagnostics-next-line globalDate:off - Snooze checks compare wall-clock ISO times.
      const observedAt = new Date(at).toISOString();
      for (const thread of threads) {
        const key = keyOf(thread);
        present.add(key);
        const previous = states.get(key);
        const actual = isThreadWorking(thread);
        const placement =
          actual || previous?.working
            ? JSON.stringify([
                thread.archivedAt,
                thread.deletedAt,
                thread.pinnedAt,
                thread.settledOverride,
                thread.settledAt,
                thread.snoozedAt,
                thread.snoozedUntil,
                thread.activeOrderKey,
              ])
            : null;
        const actionable =
          thread.hasPendingApprovals ||
          thread.hasPendingUserInput ||
          thread.pendingSubagentRequest != null ||
          (thread.pendingGuestMessageCount ?? 0) > 0 ||
          (thread.interactionMode === "plan" && thread.hasActionableProposedPlan) ||
          thread.runtime?.lastError != null ||
          thread.latestRun?.status === "failed";
        const moved = previous !== undefined && previous.placement !== placement;
        const excluded =
          thread.archivedAt != null ||
          thread.deletedAt != null ||
          thread.pinnedAt != null ||
          thread.settledOverride === "settled" ||
          effectiveSnoozed(thread, { now: observedAt });
        // Only shelf placement is held: execution state and attention requests stay authoritative.
        const endedAt = toSortableTimestamp(thread.latestRun?.completedAt ?? undefined);
        // A run end already seen while the thread kept working (background subagents) is not stale.
        const endedLongAgo =
          endedAt !== null && endedAt <= at - STALE_EXIT_MS && previous?.endedAt !== endedAt;
        const deadline =
          !actual && previous?.working && !actionable && !moved && !excluded && !endedLongAgo
            ? (previous.deadline ?? at + WORKING_EXIT_GRACE_MS)
            : null;
        const working = actual || (deadline !== null && deadline > at);
        if (previous?.working && !working) returns.set(key, at);
        states.set(key, { working, deadline: working ? deadline : null, placement, endedAt });
      }
      for (const key of states.keys()) {
        if (!present.has(key)) {
          states.delete(key);
          returns.delete(key);
        }
      }
      schedule();
      const observedWorking = new Map<string, boolean>();
      states.forEach((state, key) => observedWorking.set(key, state.working));
      const observedReturns = new Map(returns);
      return {
        isWorking: (thread) => observedWorking.get(keyOf(thread)) ?? isThreadWorking(thread),
        returnedAt: (thread) => observedReturns.get(keyOf(thread)),
      };
    },
    isWorking: (thread: WorkingThreadInput & ThreadKeyInput) =>
      states.get(keyOf(thread))?.working ?? isThreadWorking(thread),
    returnedAt: (thread: ThreadKeyInput) => returns.get(keyOf(thread)),
  };
}
