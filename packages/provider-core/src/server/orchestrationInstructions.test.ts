import { assert, describe, it } from "@effect/vitest";

import {
  T3_CODE_DEVICE_TOOL_INSTRUCTIONS,
  T3_CODE_DEVICE_TOOL_INSTRUCTIONS_WITH_TOOL_SEARCH,
  T3_CODE_ORCHESTRATION_INSTRUCTIONS,
  t3AcpPromptWithInstructions,
  t3OrchestrationPrompt,
  t3OrchestrationSystemPrompt,
} from "./orchestrationInstructions.ts";

describe("role instructions for prompt-prepending and system-prompt providers", () => {
  const prompt = "Fix cache export.";
  const run = (
    orchestrationRole: "coordinator" | "worker" | undefined,
    deliveredOrchestrationRole: "coordinator" | "worker" | undefined,
    orchestrationDelivered: boolean,
  ) =>
    t3OrchestrationPrompt({
      prompt,
      hasT3Mcp: true,
      hasDeviceTools: false,
      orchestrationDelivered,
      deviceInstructionsDelivered: false,
      orchestrationRole,
      deliveredOrchestrationRole,
    });

  it("reach Cursor-style prompts once and again when the role changes", () => {
    assert.equal(
      run(undefined, undefined, false),
      t3OrchestrationPrompt({
        prompt,
        hasT3Mcp: true,
        hasDeviceTools: false,
        orchestrationDelivered: false,
        deviceInstructionsDelivered: false,
      }),
    );
    assert.notInclude(run(undefined, undefined, false), "## T3 Code Coordinator");
    assert.include(run("coordinator", undefined, false), "## T3 Code Coordinator");
    assert.equal(run("coordinator", "coordinator", true), prompt);
    const switched = run("worker", "coordinator", true);
    assert.include(switched, "## T3 Code Worker thread");
    assert.notInclude(switched, T3_CODE_ORCHESTRATION_INSTRUCTIONS.trim());
    assert.include(switched, "replaces the T3 Code role section sent earlier");
    assert.include(run("worker", undefined, true), "## T3 Code Worker thread");
    assert.notInclude(run("worker", undefined, true), "replaces the T3 Code role section");
    const cleared = run(undefined, "coordinator", true);
    assert.include(cleared, "no longer applies to this thread");
    assert.notInclude(cleared, "## T3 Code Coordinator");
    assert.equal(run(undefined, undefined, true), prompt);
  });

  it("reach OpenCode-style system prompts only for a role, leaving the baseline unchanged", () => {
    const baseline = t3OrchestrationSystemPrompt(true, false);
    assert.equal(t3OrchestrationSystemPrompt(true, false, undefined), baseline);
    assert.include(
      t3OrchestrationSystemPrompt(true, false, "coordinator"),
      "## T3 Code Coordinator",
    );
    assert.include(t3OrchestrationSystemPrompt(true, false, "worker"), "## T3 Code Worker thread");
    assert.isUndefined(t3OrchestrationSystemPrompt(false, false, "coordinator"));
  });
});

describe("ACP role instructions", () => {
  it("adds role instructions on the first prompt and when the role changes", () => {
    const prompt = "Fix cache export.";
    const state = { interactionMode: "default", hasT3Mcp: true, hasDeviceTools: false } as const;
    const coordinator = { ...state, orchestrationRole: "coordinator" } as const;
    const worker = { ...state, orchestrationRole: "worker" } as const;
    const baseline = t3AcpPromptWithInstructions({ prompt, state });
    const coordinatorPrompt = t3AcpPromptWithInstructions({ prompt, state: coordinator });
    assert.notInclude(baseline, "## T3 Code Coordinator");
    assert.notInclude(baseline, "## T3 Code Worker thread");
    assert.include(coordinatorPrompt, "## T3 Code Coordinator");
    assert.notInclude(coordinatorPrompt, "## T3 Code Worker thread");
    assert.include(
      t3AcpPromptWithInstructions({ prompt, state: worker, previousState: coordinator }),
      "## T3 Code Worker thread",
    );
    assert.equal(
      t3AcpPromptWithInstructions({ prompt, state: worker, previousState: worker }),
      prompt,
    );
    assert.equal(t3AcpPromptWithInstructions({ prompt, state, previousState: worker }), baseline);
  });
});

describe("T3 device instructions", () => {
  it("route device work through device_open and give Claude the line that loads the tools", () => {
    for (const intent of ["`device_list`", "`device_open`", "`agent-device`", "ssh", "`hostId`"]) {
      assert.include(T3_CODE_DEVICE_TOOL_INSTRUCTIONS, intent);
    }
    assert.notInclude(T3_CODE_DEVICE_TOOL_INSTRUCTIONS, "ToolSearch");
    const loadLine =
      " Load them with ToolSearch `select:mcp__t3-code__device_list,mcp__t3-code__device_open,mcp__t3-code__device_screenshot,mcp__t3-code__device_close`.";
    assert.include(T3_CODE_DEVICE_TOOL_INSTRUCTIONS_WITH_TOOL_SEARCH, loadLine);
    assert.equal(
      T3_CODE_DEVICE_TOOL_INSTRUCTIONS_WITH_TOOL_SEARCH.replace(loadLine, ""),
      T3_CODE_DEVICE_TOOL_INSTRUCTIONS,
    );
  });

  it("open the app before the returned command's snapshots, screenshots and input", () => {
    assert.include(
      T3_CODE_DEVICE_TOOL_INSTRUCTIONS,
      "its snapshots, screenshots and input need `open <app>` first,",
    );
  });

  it("keep the failure rule from taking over or closing a session another thread holds", () => {
    // agent-device's DEVICE_IN_USE advice is to rerun with the owner's --session or close it first.
    assert.include(
      T3_CODE_DEVICE_TOOL_INSTRUCTIONS,
      "follow its advice once, but never reuse or close another session unless the user explicitly asked; if it still fails,",
    );
  });

  it("reach OpenCode and Cursor only when the session holds device access", () => {
    assert.include(t3OrchestrationSystemPrompt(true, true), T3_CODE_DEVICE_TOOL_INSTRUCTIONS);
    assert.notInclude(t3OrchestrationSystemPrompt(true, false), "## T3 Code devices");
    assert.isUndefined(t3OrchestrationSystemPrompt(false, true));

    const firstRun = (hasDeviceTools: boolean) =>
      t3OrchestrationPrompt({
        prompt: "Check the login screen.",
        hasT3Mcp: true,
        hasDeviceTools,
        orchestrationDelivered: false,
        deviceInstructionsDelivered: false,
      });
    assert.include(firstRun(true), T3_CODE_DEVICE_TOOL_INSTRUCTIONS);
    assert.notInclude(firstRun(false), "## T3 Code devices");

    const laterRun = (deviceInstructionsDelivered: boolean) =>
      t3OrchestrationPrompt({
        prompt: "Check the login screen.",
        hasT3Mcp: true,
        hasDeviceTools: true,
        orchestrationDelivered: true,
        deviceInstructionsDelivered,
      });
    assert.include(laterRun(false), T3_CODE_DEVICE_TOOL_INSTRUCTIONS);
    assert.notInclude(laterRun(false), T3_CODE_ORCHESTRATION_INSTRUCTIONS.trim());
    assert.equal(laterRun(true), "Check the login screen.");

    // A provider's own guidance reaches a conversation that already had the rest.
    const providerRun = (providerInstructionsDelivered: boolean) =>
      t3OrchestrationPrompt({
        prompt: "Check the login screen.",
        hasT3Mcp: true,
        hasDeviceTools: false,
        orchestrationDelivered: true,
        deviceInstructionsDelivered: false,
        providerInstructions: "Mark awaited shells.",
        providerInstructionsDelivered,
      });
    assert.include(providerRun(false), "Mark awaited shells.");
    assert.notInclude(providerRun(false), T3_CODE_ORCHESTRATION_INSTRUCTIONS.trim());
    assert.equal(providerRun(true), "Check the login screen.");
  });

  it("reach ACP agents again when device access changes mid-thread", () => {
    const state = { interactionMode: "default", hasT3Mcp: true, hasDeviceTools: false } as const;
    const withDevices = t3AcpPromptWithInstructions({
      prompt: "Check the login screen.",
      state: { ...state, hasDeviceTools: true },
      previousState: state,
    });
    assert.include(withDevices, T3_CODE_DEVICE_TOOL_INSTRUCTIONS);
    assert.equal(
      t3AcpPromptWithInstructions({ prompt: "Again.", state, previousState: state }),
      "Again.",
    );
    assert.notInclude(t3AcpPromptWithInstructions({ prompt: "Hi.", state }), "## T3 Code devices");
    const withProxy = t3AcpPromptWithInstructions({
      prompt: "Render a chart.",
      state: { ...state, toolExposure: "deferred-proxy" },
    });
    assert.include(withProxy, "including `delegate_task`");
    assert.include(withProxy, "tool_call({ name, arguments })");
    assert.notInclude(t3AcpPromptWithInstructions({ prompt: "Hi.", state }), "tool_call(");
  });
});
