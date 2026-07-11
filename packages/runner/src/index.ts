import type { FlowContract } from "@flowlock/core";

export type AuditMission = {
  flowId: string;
  title: string;
  steps: string[];
  checks: string[];
};

export function buildAuditPlan(contract: FlowContract): AuditMission[] {
  return contract.flows.map((flow) => ({
    flowId: flow.id,
    title: flow.title,
    steps: flow.steps.map(
      (step, index) =>
        `${index + 1}. ${step.actor}${step.system ? ` on ${step.system}` : ""} -> ${step.action} -> expect ${step.expected}`,
    ),
    checks: [
      ...flow.acceptance.map((item) => `Acceptance: ${item}`),
      ...flow.negative_cases.map((item) => `Negative: ${item.title} -> ${item.expected}`),
      ...flow.edge_cases.map((item) => `Edge: ${item.title} -> ${item.expected}`),
      ...flow.observability.map((item) => `Observe: ${item}`),
    ],
  }));
}

export * from "./execution.js";
