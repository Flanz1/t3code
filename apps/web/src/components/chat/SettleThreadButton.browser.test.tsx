import { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { Atom } from "effect/reactivity";
import { expect, it, vi } from "vite-plus/test";

const access = vi.hoisted(() => ({ denied: false }));
const settleThread = vi.hoisted(() => vi.fn(async () => ({ _tag: "Success" as const })));
vi.mock(import("../../state/session"), async (importOriginal) => ({
  ...(await importOriginal()),
  useEnvironmentScopeDenied: () => access.denied,
}));
vi.mock(import("../../state/server"), async (importOriginal) => {
  const actual = await importOriginal();
  const loaded = Atom.make({});
  return {
    ...actual,
    serverEnvironment: { ...actual.serverEnvironment, configValueAtom: () => loaded } as never,
  };
});
vi.mock(import("../../hooks/useThreadActions"), async (importOriginal) => ({
  ...(await importOriginal()),
  useThreadActions: () => ({ settleThread }) as never,
}));

import { render } from "../../../test/render";
import { SettleThreadInPlaceButton } from "./SettleThreadButton";

const threadRef = scopeThreadRef(EnvironmentId.make("environment"), ThreadId.make("pane-thread"));

it("settles the thread it shows, and hides once settled or when triage is denied", async () => {
  access.denied = false;
  await using screen = await render(
    <SettleThreadInPlaceButton threadRef={threadRef} settled={false} />,
  );
  await screen.getByRole("button", { name: "Settle thread" }).click();
  expect(settleThread).toHaveBeenCalledExactlyOnceWith(threadRef);

  await screen.rerender(<SettleThreadInPlaceButton threadRef={threadRef} settled />);
  await expect
    .element(screen.getByRole("button", { name: "Settle thread" }))
    .not.toBeInTheDocument();

  access.denied = true;
  await screen.rerender(<SettleThreadInPlaceButton threadRef={threadRef} settled={false} />);
  await expect
    .element(screen.getByRole("button", { name: "Settle thread" }))
    .not.toBeInTheDocument();
});
