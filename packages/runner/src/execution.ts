import { mkdirSync, writeFileSync } from "fs";
import { resolve } from "path";
import type { FlowContract } from "@flowlock/core";
import { buildAuditPlan, type AuditMission } from "./index.js";

export type SystemCheck = {
  systemId: string;
  kind: FlowContract["runtime"]["systems"][number]["kind"];
  entryPoint: string;
  status: "reachable" | "unreachable" | "not_executed";
  detail: string;
};

export type PluginCheck = {
  name: string;
  role: FlowContract["plugins"][number]["role"];
  target: string;
  status: "valid" | "invalid";
  detail: string;
};

export type MissionResult = {
  flowId: string;
  title: string;
  status: "passed" | "failed";
  mode: "smoke";
  detail: string;
  checks: string[];
};

export type AuditRunSummary = {
  product: string;
  environment: string;
  mode: "smoke";
  startedAt: string;
  finishedAt: string;
  missionCount: number;
  passedCount: number;
  failedCount: number;
  systemChecks: SystemCheck[];
  pluginChecks: PluginCheck[];
  missions: MissionResult[];
  caveats: string[];
};

export type AuditRunOptions = {
  artifactsDir: string;
  environment: string;
};

async function checkHttp(entryPoint: string): Promise<SystemCheck["status"]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);

  try {
    const response = await fetch(entryPoint, {
      method: "GET",
      signal: controller.signal,
    });
    return response.ok || response.status >= 400 ? "reachable" : "unreachable";
  } catch {
    return "unreachable";
  } finally {
    clearTimeout(timer);
  }
}

async function verifySystems(contract: FlowContract): Promise<SystemCheck[]> {
  const checks: SystemCheck[] = [];

  for (const system of contract.runtime.systems) {
    if (/^https?:\/\//i.test(system.entry_point)) {
      const status = await checkHttp(system.entry_point);
      checks.push({
        systemId: system.id,
        kind: system.kind,
        entryPoint: system.entry_point,
        status,
        detail:
          status === "reachable"
            ? "HTTP target responded during smoke verification."
            : "HTTP target did not respond during smoke verification.",
      });
      continue;
    }

    checks.push({
      systemId: system.id,
      kind: system.kind,
      entryPoint: system.entry_point,
      status: "not_executed",
      detail: "No built-in executor exists for this entry point type in smoke mode.",
    });
  }

  return checks;
}

function verifyPlugins(contract: FlowContract): PluginCheck[] {
  const systems = new Map(contract.runtime.systems.map((system) => [system.id, system]));

  return contract.plugins.map((plugin) => {
    const target = systems.get(plugin.target);
    if (!target) {
      return {
        name: plugin.name,
        role: plugin.role,
        target: plugin.target,
        status: "invalid",
        detail: "Plugin target does not exist in runtime.systems.",
      };
    }

    return {
      name: plugin.name,
      role: plugin.role,
      target: plugin.target,
      status: "valid",
      detail: `Plugin is bound to ${target.kind} system ${target.id}.`,
    };
  });
}

function evaluateMission(
  mission: AuditMission,
  contract: FlowContract,
  systemChecks: SystemCheck[],
  pluginChecks: PluginCheck[],
): MissionResult {
  const flow = contract.flows.find((item) => item.id === mission.flowId);
  const flowTouchpoints = new Set(flow?.touchpoints ?? []);
  const relevantSystems = systemChecks.filter((check) => flowTouchpoints.has(check.systemId));
  const failedSystems = relevantSystems.filter((check) => check.status === "unreachable");
  const invalidPlugins = pluginChecks.filter(
    (plugin) => flowTouchpoints.has(plugin.target) && plugin.status === "invalid",
  );

  if (failedSystems.length > 0 || invalidPlugins.length > 0) {
    return {
      flowId: mission.flowId,
      title: mission.title,
      status: "failed",
      mode: "smoke",
      detail: `Smoke verification failed for ${failedSystems.length} systems and ${invalidPlugins.length} plugin bindings.`,
      checks: mission.checks,
    };
  }

  return {
    flowId: mission.flowId,
    title: mission.title,
    status: "passed",
    mode: "smoke",
    detail: "Smoke verification completed. Reachability and plugin wiring look valid, but business logic assertions remain declarative until custom executors are implemented.",
    checks: mission.checks,
  };
}

export function renderAuditSummary(summary: AuditRunSummary): string {
  const lines = [
    `# ${summary.product} audit summary`,
    "",
    `Environment: ${summary.environment}`,
    `Mode: ${summary.mode}`,
    `Started: ${summary.startedAt}`,
    `Finished: ${summary.finishedAt}`,
    `Missions: ${summary.missionCount}`,
    `Passed: ${summary.passedCount}`,
    `Failed: ${summary.failedCount}`,
    "",
    "## Caveats",
    ...summary.caveats.map((item) => `- ${item}`),
    "",
    "## System checks",
    ...summary.systemChecks.map(
      (check) => `- ${check.systemId} [${check.kind}] -> ${check.status} | ${check.detail}`,
    ),
    "",
    "## Plugin checks",
    ...summary.pluginChecks.map(
      (check) => `- ${check.name} [${check.role}] -> ${check.status} | ${check.detail}`,
    ),
    "",
    "## Missions",
    ...summary.missions.map(
      (mission) => `- ${mission.flowId}: ${mission.status} | ${mission.detail}`,
    ),
  ];

  return lines.join("\n");
}

export function renderRunbook(summary: AuditRunSummary, artifactsPath: string): string {
  const lines = [
    `# ${summary.product} runbook`,
    "",
    `Artifacts directory: ${artifactsPath}`,
    `Execution mode: ${summary.mode}`,
    `Environment: ${summary.environment}`,
    "",
    "## Operator steps",
    "- Ensure every runtime system is reachable before rerunning the audit.",
    "- Review summary.md first to see which missions passed or failed.",
    "- Inspect missions.json for flow-level details and checks.",
    "- Inspect diagnostics.json for system and plugin verification details.",
    "- Re-run the command after fixing unreachable systems or invalid plugin bindings.",
    "",
    "## Re-run command",
    `flowlock audit run <contract> --env ${summary.environment} --artifacts ${artifactsPath}`,
    "",
    "## Caveats",
    ...summary.caveats.map((item) => `- ${item}`),
  ];

  return lines.join("\n");
}

export async function runAudit(
  contract: FlowContract,
  options: AuditRunOptions,
): Promise<{ runDirectory: string; summary: AuditRunSummary }> {
  const missions = buildAuditPlan(contract);
  const startedAt = new Date().toISOString();
  const runDirectory = resolve(
    options.artifactsDir,
    `run-${startedAt.replace(/[:.]/g, "-")}`,
  );

  mkdirSync(runDirectory, { recursive: true });
  const systemChecks = await verifySystems(contract);
  const pluginChecks = verifyPlugins(contract);
  const missionResults = missions.map((mission) =>
    evaluateMission(mission, contract, systemChecks, pluginChecks),
  );
  const finishedAt = new Date().toISOString();

  const summary: AuditRunSummary = {
    product: contract.product.name,
    environment: options.environment,
    mode: "smoke",
    startedAt,
    finishedAt,
    missionCount: missionResults.length,
    passedCount: missionResults.filter((item) => item.status === "passed").length,
    failedCount: missionResults.filter((item) => item.status === "failed").length,
    systemChecks,
    pluginChecks,
    missions: missionResults,
    caveats: [
      "Smoke mode verifies reachability and plugin wiring only.",
      "Business assertions from acceptance, negative, and edge cases remain part of the mission plan but are not yet executed by specialized drivers.",
    ],
  };

  const summaryMarkdown = renderAuditSummary(summary);
  const runbookMarkdown = renderRunbook(summary, runDirectory);
  writeFileSync(resolve(runDirectory, "summary.json"), JSON.stringify(summary, null, 2), "utf8");
  writeFileSync(resolve(runDirectory, "summary.md"), summaryMarkdown, "utf8");
  writeFileSync(resolve(runDirectory, "runbook.md"), runbookMarkdown, "utf8");
  writeFileSync(resolve(runDirectory, "missions.json"), JSON.stringify(missions, null, 2), "utf8");
  writeFileSync(
    resolve(runDirectory, "diagnostics.json"),
    JSON.stringify({ systemChecks, pluginChecks }, null, 2),
    "utf8",
  );

  return { runDirectory, summary };
}
