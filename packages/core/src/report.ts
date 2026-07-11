import type { FlowContract, FlowDefinition } from "./schema.js";

export type FlowSummary = {
  id: string;
  title: string;
  priority: FlowDefinition["priority"];
  touchpointCount: number;
  stepCount: number;
  acceptanceCount: number;
  negativeCount: number;
  edgeCount: number;
};

export type CoverageSummary = {
  flowCount: number;
  highPriorityFlows: number;
  systemCount: number;
  pluginCount: number;
  touchpointCoverage: Record<string, number>;
};

export function summarizeFlows(contract: FlowContract): FlowSummary[] {
  return contract.flows.map((flow) => ({
    id: flow.id,
    title: flow.title,
    priority: flow.priority,
    touchpointCount: flow.touchpoints.length,
    stepCount: flow.steps.length,
    acceptanceCount: flow.acceptance.length,
    negativeCount: flow.negative_cases.length,
    edgeCount: flow.edge_cases.length,
  }));
}

export function summarizeCoverage(contract: FlowContract): CoverageSummary {
  const touched: Record<string, number> = {};

  for (const flow of contract.flows) {
    for (const touchpoint of flow.touchpoints) {
      touched[touchpoint] = (touched[touchpoint] ?? 0) + 1;
    }
  }

  return {
    flowCount: contract.flows.length,
    highPriorityFlows: contract.flows.filter((flow) => flow.priority === "high").length,
    systemCount: contract.runtime.systems.length,
    pluginCount: contract.plugins.length,
    touchpointCoverage: touched,
  };
}

export function renderCoverageReport(contract: FlowContract): string {
  const coverage = summarizeCoverage(contract);
  const touchpointSummary = Object.entries(coverage.touchpointCoverage)
    .map(([name, count]) => `${name} ${count}`)
    .join(", ");
  const lines = [
    `# ${contract.product.name} flow coverage`,
    "",
    contract.product.summary,
    "",
    `Primary user: ${contract.product.primary_user}`,
    `Approved flows: ${coverage.flowCount}`,
    `High-priority flows: ${coverage.highPriorityFlows}`,
    `Registered systems: ${coverage.systemCount}`,
    `Registered plugins: ${coverage.pluginCount}`,
    `Touchpoint coverage: ${touchpointSummary || "none"}`,
    "",
    "## Definition of done",
    ...contract.definition_of_done.map((item) => `- ${item}`),
    "",
    "## Runtime systems",
    ...contract.runtime.systems.map(
      (system) => `- ${system.id} [${system.kind}] -> ${system.entry_point} | ${system.purpose}`,
    ),
    "",
    "## Plugins",
    ...(contract.plugins.length > 0
      ? contract.plugins.map(
          (plugin) =>
            `- ${plugin.name} [${plugin.role}] -> ${plugin.target}${plugin.config_hint ? ` | ${plugin.config_hint}` : ""}`,
        )
      : ["- none declared"]),
    "",
    "## Flow summaries",
  ];

  for (const flow of summarizeFlows(contract)) {
    lines.push(
      `- [${flow.priority}] ${flow.id}: ${flow.title} | steps ${flow.stepCount} | acceptance ${flow.acceptanceCount} | negative ${flow.negativeCount} | edge ${flow.edgeCount} | touchpoints ${flow.touchpointCount}`,
    );
  }

  return lines.join("\n");
}
