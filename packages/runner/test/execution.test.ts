import { mkdtempSync, readFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { describe, expect, test } from "vitest";
import type { FlowContract } from "@flowlock/core";
import { runAudit } from "../src/execution.js";

const contract: FlowContract = {
  version: 1,
  product: {
    name: "Demo App",
    summary: "A demo application contract used to verify audit artifact generation.",
    primary_user: "User",
  },
  actors: ["User"],
  runtime: {
    systems: [
      {
        id: "local_state",
        kind: "file_system",
        entry_point: "local://state",
        purpose: "A local placeholder target.",
      },
    ],
    seed_strategy: "Reset fixtures before each run.",
    notes: [],
  },
  plugins: [
    {
      name: "local_state-probe",
      role: "state_probe",
      target: "local_state",
      config_hint: "Local state probe",
    },
  ],
  definition_of_done: ["The flow is declared and the smoke audit artifacts are generated."],
  flows: [
    {
      id: "user-flow",
      title: "User flow",
      goal: "Allow the user to complete one representative workflow.",
      priority: "high",
      touchpoints: ["local_state"],
      preconditions: ["The system exists."],
      steps: [
        {
          actor: "User",
          action: "Run the representative workflow",
          expected: "The audit mission is created",
        },
      ],
      acceptance: ["The workflow is listed in the summary."],
      negative_cases: [
        {
          title: "Invalid input",
          trigger: "The workflow receives invalid input.",
          expected: "The system rejects it cleanly.",
        },
      ],
      edge_cases: [
        {
          title: "Slow dependency",
          trigger: "A dependency responds slowly.",
          expected: "The workflow remains stable.",
        },
      ],
      observability: ["The mission appears in the generated artifacts."],
    },
  ],
};

describe("runAudit", () => {
  test("writes summary and runbook artifacts", async () => {
    const artifactsDir = mkdtempSync(join(tmpdir(), "flowlock-runner-"));
    const result = await runAudit(contract, {
      artifactsDir,
      environment: "test",
    });

    const summaryJson = JSON.parse(readFileSync(join(result.runDirectory, "summary.json"), "utf8")) as {
      missionCount: number;
    };
    const runbook = readFileSync(join(result.runDirectory, "runbook.md"), "utf8");

    expect(summaryJson.missionCount).toBe(1);
    expect(runbook).toContain("Re-run command");
  });
});
