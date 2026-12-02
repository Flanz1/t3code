import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import { AuthOrchestrationOperateScope, type ScopedThreadRef } from "@t3tools/contracts";
import { useAtomValue } from "@effect/atom-react";
import { msg, T, useGT } from "gt-react";
import { CheckIcon } from "lucide-react";

import { useThreadActions } from "../../hooks/useThreadActions";
import { m } from "~/i18n/messages";
import { serverEnvironment } from "../../state/server";
import { useEnvironmentScopeDenied } from "../../state/session";
import { Button } from "../ui/button";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { stackedThreadToast, toastManager } from "../ui/toast";

export function SettleThreadButton(props: {
  readonly onSettle: () => void;
  readonly shortcutLabel?: string | null | undefined;
}) {
  const gt = useGT();
  return (
    <SharedTooltipTrigger
      render={
        <Button
          size="xs"
          variant="ghost-muted"
          aria-label={gt("Resolve thread")}
          onClick={props.onSettle}
        />
      }
      label={
        props.shortcutLabel
          ? gt("Resolve thread ({shortcut})", { shortcut: props.shortcutLabel })
          : gt("Resolve thread")
      }
      side="bottom"
    >
      <CheckIcon aria-hidden />
      <span className="max-sm:hidden">
        <T context="verb, thread action">Resolve</T>
      </span>
    </SharedTooltipTrigger>
  );
}

/** Settles a thread shown beside the main one, so the main view stays where it is. */
export function SettleThreadInPlaceButton(props: {
  readonly threadRef: ScopedThreadRef;
  readonly settled: boolean;
}) {
  const { threadRef } = props;
  const { settleThread } = useThreadActions();
  const canTriage = !useEnvironmentScopeDenied(
    threadRef.environmentId,
    AuthOrchestrationOperateScope,
  );
  const configLoaded =
    useAtomValue(serverEnvironment.configValueAtom(threadRef.environmentId)) != null;
  if (!canTriage || !configLoaded || props.settled) return null;
  const settle = async () => {
    const result = await settleThread(threadRef);
    if (result._tag !== "Failure" || isAtomCommandInterrupted(result)) return;
    toastManager.add(
      stackedThreadToast({
        type: "error",
        title: m(msg("Failed to resolve thread")),
        description:
          thrownErrorMessage(squashAtomCommandFailure(result), m) ?? m(msg("An error occurred.")),
      }),
    );
  };
  return <SettleThreadButton onSettle={() => void settle()} />;
}
