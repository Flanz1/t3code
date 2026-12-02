import { RunId } from "@t3tools/contracts";
import type { TimestampFormat } from "@t3tools/contracts/settings";
import {
  CHATGPT_USAGE_LIMIT_CODE,
  CHATGPT_WORKSPACE_USAGE_LIMIT_CODE,
} from "@t3tools/shared/usageLimits";
import type { ReactElement } from "react";
import { describe, expect, it, vi } from "vite-plus/test";

import { ChatGptUsageButton } from "../settings/ChatGptUsageButton";
import { Button } from "../ui/button";
import { usageLimitRecoveryBannerItem } from "./UsageLimitRecoveryBanner";

const stoppedAt = new Date(2026, 9, 20, 12, 0);

function bannerItem(resetAt: Date, timestampFormat: TimestampFormat = "24-hour") {
  return usageLimitRecoveryBannerItem({
    runId: RunId.make("run-1"),
    errorCode: null,
    resetAt: resetAt.toISOString(),
    stoppedAt: stoppedAt.toISOString(),
    settled: false,
    requestPending: false,
    snoozedUntil: null,
    recovery: null,
    timestampFormat,
    onChange: async () => {},
  });
}

describe("usageLimitRecoveryBannerItem", () => {
  it.each([
    ["12-hour", "Resets 5:30 PM"],
    ["24-hour", "Resets 17:30"],
  ] as const)("formats a same-day reset with the %s setting", (timestampFormat, expected) => {
    using _now = vi.spyOn(Date, "now").mockReturnValue(stoppedAt.getTime());
    expect(bannerItem(new Date(2026, 9, 20, 17, 30), timestampFormat).description).toBe(expected);
  });

  it("names the day when the reset is tomorrow", () => {
    using _now = vi.spyOn(Date, "now").mockReturnValue(stoppedAt.getTime());
    expect(bannerItem(new Date(2026, 9, 21, 17, 30)).description).toBe("Resets tomorrow at 17:30");
  });

  it("uses past-tense copy after the reset time has passed", () => {
    const resetAt = new Date(2026, 9, 20, 15, 0);
    {
      using _before = vi
        .spyOn(Date, "now")
        .mockReturnValue(new Date(2026, 9, 20, 14, 57).getTime());
      expect(bannerItem(resetAt).description).toBe("Resets 15:00");
    }
    {
      using _after = vi.spyOn(Date, "now").mockReturnValue(new Date(2026, 9, 20, 15, 14).getTime());
      expect(bannerItem(resetAt).description).toBe("Reset 15:00");
    }
  });

  describe("coordinator tier recovery", () => {
    const runId = RunId.make("run-1");
    const retryAt = new Date(2026, 9, 20, 15, 0);
    const tierBanner = (
      resetAt: Date | null,
      tierRecovery = true,
      {
        errorCode = null,
        autoResume = true,
      }: { errorCode?: string | null; autoResume?: boolean } = {},
    ) =>
      usageLimitRecoveryBannerItem({
        runId,
        errorCode,
        resetAt: resetAt?.toISOString() ?? null,
        stoppedAt: stoppedAt.toISOString(),
        settled: false,
        requestPending: false,
        snoozedUntil: null,
        recovery: {
          runId,
          resetAt: retryAt.toISOString(),
          autoResume,
          ...(tierRecovery ? { coordinatorTierRecovery: true } : {}),
        },
        timestampFormat: "24-hour",
        onChange: async () => {},
      });
    // The ChatGPT action is the last child of the actions fragment.
    const chatGptAction = (item: ReturnType<typeof tierBanner>) => {
      const children = (item.actions as ReactElement<{ children: ReactElement[] }>).props.children;
      return children[children.length - 1]!;
    };

    it("shows the thread as waiting with the retry time", () => {
      using _now = vi.spyOn(Date, "now").mockReturnValue(stoppedAt.getTime());
      const item = tierBanner(retryAt);
      expect(item.title).toBe("Waiting for a coordinator model");
      expect(item.variant).toBe("info");
      expect(item.description).toBe("Retries 15:00");
    });

    it("still shows the retry time when the provider gave no reset time", () => {
      using _now = vi.spyOn(Date, "now").mockReturnValue(stoppedAt.getTime());
      const item = tierBanner(null);
      expect(item.title).toBe("Waiting for a coordinator model");
      expect(item.description).toBe("Retries 15:00");
    });

    it("says the retry is due once its time has passed", () => {
      using _now = vi.spyOn(Date, "now").mockReturnValue(new Date(2026, 9, 20, 15, 14).getTime());
      expect(tierBanner(retryAt).description).toBe("Retry due 15:00");
    });

    it("keeps the usual copy for a recovery that is not a tier failover", () => {
      using _now = vi.spyOn(Date, "now").mockReturnValue(stoppedAt.getTime());
      expect(tierBanner(retryAt, false).title).toBe("Usage limit reached");
    });

    it("follows the hook's deadline when the provider gave no reset time", () => {
      using _now = vi.spyOn(Date, "now").mockReturnValue(stoppedAt.getTime());
      const base = {
        runId,
        errorCode: null,
        resetAt: null,
        stoppedAt: stoppedAt.toISOString(),
        settled: false,
        requestPending: false,
        snoozedUntil: null,
        recovery: {
          runId,
          resetAt: retryAt.toISOString(),
          autoResume: true,
          coordinatorTierRecovery: true as const,
        },
        timestampFormat: "24-hour" as const,
        onChange: async () => {},
      };
      expect(usageLimitRecoveryBannerItem({ ...base, displayPassed: false }).description).toBe(
        "Retries 15:00",
      );
      expect(usageLimitRecoveryBannerItem({ ...base, displayPassed: true }).description).toBe(
        "Retry due 15:00",
      );
    });

    it("does not claim a wait for a settled thread or one with a pending request", () => {
      using _now = vi.spyOn(Date, "now").mockReturnValue(stoppedAt.getTime());
      const settled = usageLimitRecoveryBannerItem({
        runId,
        errorCode: null,
        resetAt: retryAt.toISOString(),
        stoppedAt: stoppedAt.toISOString(),
        settled: true,
        requestPending: false,
        snoozedUntil: null,
        recovery: {
          runId,
          resetAt: retryAt.toISOString(),
          autoResume: true,
          coordinatorTierRecovery: true,
        },
        timestampFormat: "24-hour",
        onChange: async () => {},
      });
      expect(settled.title).toBe("Usage limit reached");
    });

    it("goes back to the usual copy once auto-resume is cancelled", () => {
      using _now = vi.spyOn(Date, "now").mockReturnValue(stoppedAt.getTime());
      const item = tierBanner(retryAt, true, { autoResume: false });
      expect(item.title).toBe("Usage limit reached");
      expect(item.variant).toBe("warning");
      expect(item.description).toBe("Resets 15:00");
    });

    it("keeps the ChatGPT usage action while waiting", () => {
      using _now = vi.spyOn(Date, "now").mockReturnValue(stoppedAt.getTime());
      const item = tierBanner(retryAt, true, { errorCode: CHATGPT_USAGE_LIMIT_CODE });
      expect(item.title).toBe("Waiting for a coordinator model");
      expect(item.description).toBe("Retries 15:00");
      expect(chatGptAction(item).type).toBe(ChatGptUsageButton);
    });

    it("keeps the workspace notice and admin request while waiting", () => {
      using _now = vi.spyOn(Date, "now").mockReturnValue(stoppedAt.getTime());
      const item = tierBanner(retryAt, true, { errorCode: CHATGPT_WORKSPACE_USAGE_LIMIT_CODE });
      expect(item.title).toBe("Waiting for a coordinator model");
      expect(item.description).toBe(
        "You've reached your workspace's limit for using your ChatGPT plan in other apps. Retries 15:00",
      );
      expect(chatGptAction(item).type).toBe(Button);
    });
  });

  it("keeps Resumes copy until a later snooze wake time, then falls back to Reset", () => {
    const resetAt = new Date(2026, 9, 20, 15, 0);
    const snoozedUntil = new Date(2026, 9, 20, 16, 0);
    const runId = RunId.make("run-1");
    const makeScheduled = () =>
      usageLimitRecoveryBannerItem({
        runId,
        errorCode: null,
        resetAt: resetAt.toISOString(),
        stoppedAt: stoppedAt.toISOString(),
        settled: false,
        requestPending: false,
        snoozedUntil: snoozedUntil.toISOString(),
        recovery: {
          runId,
          resetAt: resetAt.toISOString(),
          autoResume: true,
        },
        timestampFormat: "24-hour",
        onChange: async () => {},
      });
    {
      using _between = vi
        .spyOn(Date, "now")
        .mockReturnValue(new Date(2026, 9, 20, 15, 14).getTime());
      expect(makeScheduled().description).toBe("Resumes 16:00");
    }
    {
      using _afterSnooze = vi
        .spyOn(Date, "now")
        .mockReturnValue(new Date(2026, 9, 20, 16, 5).getTime());
      expect(makeScheduled().description).toBe("Reset 15:00");
    }
  });
});
