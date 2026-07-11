import { createHash } from "crypto";
import { readFileSync, writeFileSync } from "fs";
import { basename, dirname, extname, join, resolve } from "path";
import { parse as parseYaml, stringify as stringifyYaml } from "yaml";
import { flowContractSchema, type FlowContract } from "./schema.js";

type ContractApprovalStamp = {
  approved_at: string;
  contract_file: string;
  contract_sha256: string;
  product_name: string;
  flow_count: number;
};

type DraftFlow = FlowContract["flows"][number];
type DraftSystem = FlowContract["runtime"]["systems"][number];
type DraftPlugin = FlowContract["plugins"][number];

const uiWords = ["web", "website", "site", "frontend", "page", "form", "screen", "ui"];
const apiWords = ["api", "backend", "endpoint", "server", "service"];
const dbWords = ["database", "db", "store", "stored", "persist", "save", "row", "table"];

function slugify(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48) || "reference-application";
}

function toToken(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 48) || "system";
}

function titleCase(input: string): string {
  return input
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join(" ");
}

function firstNonEmptyLine(source: string): string {
  return (
    source
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find(Boolean) ?? "Reference Application"
  );
}

function inferProductName(source: string): string {
  const headingMatch = source.match(/^#\s+(.+)$/m);
  if (headingMatch) {
    const heading = headingMatch[1]!.trim();
    if (!/^(client brief|brief|problem statement|requirements?)$/i.test(heading)) {
      return heading;
    }
  }

  const descriptiveLine =
    source
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find((line) => line && !/^#/.test(line)) ?? firstNonEmptyLine(source);
  const firstLine = descriptiveLine.replace(/^[-*]\s+/, "");
  const simpleWebsiteMatch = firstLine.match(/for\s+(?:a|an|the)\s+(.+?)[.?!]?$/i);
  if (simpleWebsiteMatch) {
    return `${titleCase(simpleWebsiteMatch[1]!.trim())} Website`;
  }

  return titleCase(firstLine.replace(/[.?!]+$/, ""));
}

function inferSummary(source: string): string {
  const contentLines = source
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !/^#/.test(line) && !/^requirements?:?$/i.test(line) && !/^expected stack shape:?$/i.test(line));

  return contentLines.slice(0, 3).join(" ");
}

function extractBulletLines(source: string): string[] {
  return source
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => /^[-*]\s+/.test(line))
    .map((line) => line.replace(/^[-*]\s+/, "").trim());
}

function detectActors(source: string, bullets: string[]): string[] {
  const actors = new Set<string>();
  const haystack = `${source}\n${bullets.join("\n")}`.toLowerCase();
  const candidates = [
    ["visitor", "Visitor"],
    ["customer", "Customer"],
    ["user", "User"],
    ["admin", "Admin"],
    ["operator", "Operator"],
    ["manager", "Manager"],
  ] as const;

  for (const [needle, label] of candidates) {
    if (haystack.includes(needle)) {
      actors.add(label);
    }
  }

  if (actors.size === 0) {
    actors.add("End User");
  }

  return [...actors];
}

function includesAny(text: string, words: string[]): boolean {
  const normalized = text.toLowerCase();
  return words.some((word) => normalized.includes(word));
}

function detectSystems(source: string, bullets: string[]): DraftSystem[] {
  const joined = `${source}\n${bullets.join("\n")}`;
  const systems: DraftSystem[] = [];

  if (includesAny(joined, uiWords)) {
    systems.push({
      id: "web_portal",
      kind: "ui",
      entry_point: "http://localhost:3000",
      purpose: "Primary human-facing interface.",
    });
  }

  if (includesAny(joined, apiWords)) {
    systems.push({
      id: "service_api",
      kind: "api",
      entry_point: "http://localhost:4000",
      purpose: "Primary backend or service interface.",
    });
  }

  if (includesAny(joined, dbWords)) {
    systems.push({
      id: "state_store",
      kind: "database",
      entry_point: "postgres://localhost:5432/app",
      purpose: "Persistent store used by the application.",
    });
  }

  if (systems.length === 0) {
    systems.push({
      id: "primary_system",
      kind: "other",
      entry_point: "local://unknown",
      purpose: "Primary runtime target inferred from the client brief.",
    });
  }

  return systems;
}

function defaultPluginsForSystems(systems: DraftSystem[]): DraftPlugin[] {
  const plugins: DraftPlugin[] = [];

  for (const system of systems) {
    if (system.kind === "ui" || system.kind === "mobile" || system.kind === "desktop") {
      plugins.push({
        name: `${system.id}-driver`,
        role: "ui_driver",
        target: system.id,
        config_hint: "Bind a UI automation driver such as Playwright or Appium.",
      });
    } else if (system.kind === "api" || system.kind === "third_party") {
      plugins.push({
        name: `${system.id}-probe`,
        role: "api_probe",
        target: system.id,
        config_hint: "Bind an HTTP probe for API or dependency assertions.",
      });
    } else {
      plugins.push({
        name: `${system.id}-probe`,
        role: "state_probe",
        target: system.id,
        config_hint: "Bind a state probe for storage, queue, or worker assertions.",
      });
    }
  }

  return plugins;
}

function inferPrimaryActor(actors: string[]): string {
  return actors.find((actor) => actor !== "Admin" && actor !== "Operator") ?? actors[0] ?? "End User";
}

function findLinesForActor(bullets: string[], actor: string): string[] {
  const needle = actor.toLowerCase();
  return bullets.filter((line) => line.toLowerCase().includes(needle));
}

function inferTouchpoints(line: string, systems: DraftSystem[]): string[] {
  const text = line.toLowerCase();
  const touchpoints = new Set<string>();

  for (const system of systems) {
    if (system.kind === "ui" && includesAny(text, uiWords)) {
      touchpoints.add(system.id);
    }

    if (system.kind === "api" && includesAny(text, apiWords)) {
      touchpoints.add(system.id);
    }

    if (system.kind === "database" && includesAny(text, dbWords)) {
      touchpoints.add(system.id);
    }
  }

  if (touchpoints.size === 0) {
    for (const system of systems) {
      if (system.kind === "ui" || system.kind === "api" || system.kind === "database") {
        touchpoints.add(system.id);
      }
    }
  }

  return [...touchpoints];
}

function buildPrimaryFlow(
  summary: string,
  bullets: string[],
  actors: string[],
  systems: DraftSystem[],
): DraftFlow {
  const primaryActor = inferPrimaryActor(actors);
  const actorLines = findLinesForActor(bullets, primaryActor);
  const actionLine =
    actorLines.find((line) => /should be able to|can|submit|place|create|book|send|request/i.test(line)) ??
    bullets[0] ??
    `The ${primaryActor.toLowerCase()} completes the main workflow.`;
  const successLine =
    bullets.find((line) => /success|confirmation|shown|visible|stored|saved|created/i.test(line)) ??
    "The workflow completes successfully.";
  const negativeLine =
    bullets.find((line) => /invalid|reject|error|denied|blocked/i.test(line)) ??
    "Invalid input is rejected cleanly.";
  const edgeLine =
    bullets.find((line) => /long|max|delay|slow|empty|timeout/i.test(line)) ??
    "The system remains stable under edge input or timing conditions.";
  const relatedLines = bullets.filter((line) =>
    /backend|api|store|stored|database|submit|submission|save|message|form/i.test(line),
  );
  const touchpoints = inferTouchpoints(
    `${actionLine} ${successLine} ${negativeLine} ${relatedLines.join(" ")}`,
    systems,
  );
  const primaryUi = systems.find((system) => system.kind === "ui")?.id;
  const backendAcceptance = relatedLines.find((line) => /backend|api|store|stored|database|save/i.test(line));

  return {
    id: `${slugify(primaryActor)}-primary-workflow`,
    title: `${primaryActor} completes the primary workflow`,
    goal: `Allow a ${primaryActor.toLowerCase()} to complete the main business action described in the brief and receive the expected result.`,
    priority: "high",
    touchpoints,
    preconditions: ["The required application systems are running and reachable."],
    steps: [
      {
        actor: primaryActor,
        system: primaryUi,
        action: actionLine.replace(/^The\s+/i, "").replace(/[.?!]+$/, ""),
        expected: successLine.replace(/[.?!]+$/, ""),
      },
    ],
    acceptance: [
      successLine.replace(/[.?!]+$/, ""),
      ...(backendAcceptance ? [backendAcceptance.replace(/[.?!]+$/, "")] : []),
      `The result remains consistent across the declared touchpoints for ${summary}.`,
    ],
    negative_cases: [
      {
        title: "Validation failure",
        trigger: negativeLine.replace(/[.?!]+$/, ""),
        expected: "The workflow is blocked with a clear recovery path.",
      },
    ],
    edge_cases: [
      {
        title: "Edge-condition handling",
        trigger: edgeLine.replace(/[.?!]+$/, ""),
        expected: "The interface and downstream systems remain stable.",
      },
    ],
    observability: [
      "Confirm the declared touchpoints respond consistently during the workflow.",
      "Confirm the resulting state matches the expected business outcome.",
    ],
  };
}

function buildAdminFlow(bullets: string[], systems: DraftSystem[]): DraftFlow | null {
  const adminLine = bullets.find((line) => /admin/i.test(line) && /endpoint|view|retrieve|list|see|api/i.test(line));
  if (!adminLine) {
    return null;
  }

  const apiSystem = systems.find((system) => system.kind === "api")?.id;
  const dbSystem = systems.find((system) => system.kind === "database")?.id;
  const touchpoints = [apiSystem, dbSystem].filter(Boolean) as string[];

  return {
    id: "admin-reads-results",
    title: "Admin reads stored results",
    goal: "Allow an admin or operator to inspect stored workflow results through a system interface.",
    priority: "medium",
    touchpoints: touchpoints.length > 0 ? touchpoints : [systems[0]?.id ?? "primary_system"],
    preconditions: ["At least one workflow result exists."],
    steps: [
      {
        actor: "Admin",
        system: apiSystem,
        action: adminLine.replace(/[.?!]+$/, ""),
        expected: "Stored workflow results are returned.",
      },
    ],
    acceptance: ["The response includes previously stored workflow data."],
    negative_cases: [
      {
        title: "Unauthorized access",
        trigger: "A non-admin request attempts to read the stored results.",
        expected: "Access is denied without leaking sensitive data.",
      },
    ],
    edge_cases: [
      {
        title: "Empty result set",
        trigger: "The admin reads results when no records exist.",
        expected: "An empty but valid response is returned.",
      },
    ],
    observability: ["Confirm the response count matches the persisted record count."],
  };
}

export function createContractFromPrompt(promptSource: string, answersSource?: string): FlowContract {
  const combined = answersSource ? `${promptSource}\n${answersSource}` : promptSource;
  const productName = inferProductName(promptSource);
  const bullets = extractBulletLines(combined);
  const actors = detectActors(combined, bullets);
  const systems = detectSystems(combined, bullets);
  const summary = firstNonEmptyLine(promptSource).replace(/^#\s*/, "").replace(/[.?!]+$/, "");
  const flows: DraftFlow[] = [buildPrimaryFlow(summary, bullets, actors, systems)];
  const adminFlow = buildAdminFlow(bullets, systems);
  if (adminFlow) {
    flows.push(adminFlow);
  }

  const contract: FlowContract = flowContractSchema.parse({
    version: 1,
    product: {
      name: productName,
      summary: inferSummary(promptSource) || `${productName} generated from a client problem statement.`,
      primary_user: inferPrimaryActor(actors),
    },
    actors,
    runtime: {
      systems,
      seed_strategy: "Reset the target environment before each audit run.",
      reset_strategy: "Remove generated test data after each audit run.",
      notes: ["This contract was generated heuristically from a client prompt and should be reviewed before approval."],
    },
    plugins: defaultPluginsForSystems(systems),
    definition_of_done: [
      "Each approved flow defines acceptance, negative, and edge coverage.",
      "The runtime systems and plugins are mapped before execution.",
      "The client can review outputs in a report and runbook.",
    ],
    flows,
  });

  return contract;
}

export function serializeFlowContract(contract: FlowContract): string {
  return stringifyYaml(contract);
}

export function writeFlowContract(filePath: string, contract: FlowContract): void {
  writeFileSync(resolve(filePath), serializeFlowContract(contract), "utf8");
}

export function updateContract(
  filePath: string,
  updater: (contract: FlowContract) => FlowContract,
): FlowContract {
  const raw = readFileSync(resolve(filePath), "utf8");
  const parsed = flowContractSchema.parse(parseYaml(raw));
  const updated = flowContractSchema.parse(updater(parsed));
  writeFlowContract(filePath, updated);
  return updated;
}

export function stampApproval(contractPath: string): string {
  const absoluteContractPath = resolve(contractPath);
  const source = readFileSync(absoluteContractPath, "utf8");
  const contract = flowContractSchema.parse(parseYaml(source));
  const digest = createHash("sha256").update(source).digest("hex");
  const approval: ContractApprovalStamp = {
    approved_at: new Date().toISOString(),
    contract_file: basename(absoluteContractPath),
    contract_sha256: digest,
    product_name: contract.product.name,
    flow_count: contract.flows.length,
  };
  const approvalFile = join(
    dirname(absoluteContractPath),
    `${basename(absoluteContractPath, extname(absoluteContractPath))}.approved.json`,
  );
  writeFileSync(approvalFile, JSON.stringify(approval, null, 2), "utf8");
  return approvalFile;
}

export function addSystemToContract(
  contractPath: string,
  system: DraftSystem,
): FlowContract {
  return updateContract(contractPath, (contract) => ({
    ...contract,
    runtime: {
      ...contract.runtime,
      systems: [
        ...contract.runtime.systems.filter((existing) => existing.id !== system.id),
        system,
      ],
    },
  }));
}

export function bindPluginToContract(
  contractPath: string,
  plugin: DraftPlugin,
): FlowContract {
  return updateContract(contractPath, (contract) => ({
    ...contract,
    plugins: [
      ...contract.plugins.filter(
        (existing) => !(existing.target === plugin.target && existing.role === plugin.role),
      ),
      plugin,
    ],
  }));
}
