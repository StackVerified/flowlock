import { readFileSync } from "fs";
import { parse as parseYaml } from "yaml";
import { z } from "zod";

const tokenSchema = z.string().regex(/^[a-z0-9_:-]+$/);

const caseSchema = z.object({
  title: z.string().min(3),
  trigger: z.string().min(3),
  expected: z.string().min(3),
});

const stepSchema = z.object({
  actor: z.string().min(2),
  system: tokenSchema.optional(),
  action: z.string().min(3),
  expected: z.string().min(3),
});

const systemSchema = z.object({
  id: tokenSchema,
  kind: z.enum([
    "ui",
    "api",
    "database",
    "worker",
    "queue",
    "third_party",
    "mobile",
    "desktop",
    "file_system",
    "other",
  ]),
  entry_point: z.string().min(1),
  purpose: z.string().min(3),
});

const pluginSchema = z.object({
  name: z.string().min(2),
  role: z.enum(["ui_driver", "api_probe", "state_probe", "artifact_sink", "custom"]),
  target: tokenSchema,
  config_hint: z.string().min(3).optional(),
});

const flowSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  title: z.string().min(3),
  goal: z.string().min(10),
  priority: z.enum(["high", "medium", "low"]),
  touchpoints: z.array(tokenSchema).min(1),
  preconditions: z.array(z.string().min(3)).default([]),
  steps: z.array(stepSchema).min(1),
  acceptance: z.array(z.string().min(3)).min(1),
  negative_cases: z.array(caseSchema).min(1),
  edge_cases: z.array(caseSchema).min(1),
  observability: z.array(z.string().min(3)).min(1),
});

export const flowContractSchema = z.object({
  version: z.literal(1),
  product: z.object({
    name: z.string().min(2),
    summary: z.string().min(20),
    primary_user: z.string().min(2),
  }),
  actors: z.array(z.string().min(2)).min(1),
  runtime: z.object({
    systems: z.array(systemSchema).min(1),
    seed_strategy: z.string().min(5),
    reset_strategy: z.string().min(5).optional(),
    notes: z.array(z.string().min(3)).default([]),
  }),
  plugins: z.array(pluginSchema).default([]),
  definition_of_done: z.array(z.string().min(3)).min(1),
  flows: z.array(flowSchema).min(1),
});

export type FlowContract = z.infer<typeof flowContractSchema>;
export type FlowDefinition = FlowContract["flows"][number];

export function parseFlowContract(source: string): FlowContract {
  const parsed = parseYaml(source);
  return flowContractSchema.parse(parsed);
}

export function loadFlowContract(filePath: string): FlowContract {
  const source = readFileSync(filePath, "utf8");
  return parseFlowContract(source);
}
