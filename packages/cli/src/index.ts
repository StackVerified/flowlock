#!/usr/bin/env node
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "fs";
import { dirname, resolve } from "path";
import { Command } from "commander";
import {
  addSystemToContract,
  bindPluginToContract,
  createContractFromPrompt,
  loadFlowContract,
  renderCoverageReport,
  serializeFlowContract,
  stampApproval,
  writeFlowContract,
} from "@flowlock/core";
import {
  buildAuditPlan,
  renderAuditSummary,
  renderRunbook,
  runAudit,
} from "@flowlock/runner";

type PluginRole = "ui_driver" | "api_probe" | "state_probe" | "artifact_sink" | "custom";

function ensureParentDirectory(filePath: string): void {
  mkdirSync(dirname(resolve(filePath)), { recursive: true });
}

function writeTextFile(filePath: string, contents: string): void {
  ensureParentDirectory(filePath);
  writeFileSync(resolve(filePath), contents, "utf8");
}

function parseBinding(input: string): { target: string; driver: string } {
  const [target, driver] = input.split("=");
  if (!target || !driver) {
    throw new Error(`Invalid binding '${input}'. Expected target=driver.`);
  }

  return {
    target: target.trim(),
    driver: driver.trim(),
  };
}

function addBindings(
  contractPath: string,
  role: PluginRole,
  bindings: string[] | undefined,
  hintPrefix: string,
): number {
  let count = 0;
  for (const binding of bindings ?? []) {
    const parsed = parseBinding(binding);
    bindPluginToContract(contractPath, {
      name: `${parsed.target}-${parsed.driver}`,
      role,
      target: parsed.target,
      config_hint: `${hintPrefix}: ${parsed.driver}`,
    });
    count += 1;
  }
  return count;
}

function renderSystemsList(contractPath: string): string {
  const contract = loadFlowContract(resolve(contractPath));
  return contract.runtime.systems
    .map((system) => `${system.id} [${system.kind}] -> ${system.entry_point} | ${system.purpose}`)
    .join("\n");
}

function renderPluginsList(contractPath: string): string {
  const contract = loadFlowContract(resolve(contractPath));
  return contract.plugins
    .map(
      (plugin) =>
        `${plugin.name} [${plugin.role}] -> ${plugin.target}${plugin.config_hint ? ` | ${plugin.config_hint}` : ""}`,
    )
    .join("\n");
}

function resolveSummaryInput(inputPath: string): { summaryMarkdown: string; runbookMarkdown?: string } {
  const absolute = resolve(inputPath);
  const summaryFile = existsSync(absolute) && absolute.endsWith(".json")
    ? absolute
    : resolve(absolute, "summary.json");
  const summary = JSON.parse(readFileSync(summaryFile, "utf8")) as Parameters<typeof renderAuditSummary>[0];
  const runbookFile = resolve(dirname(summaryFile), "runbook.md");
  return {
    summaryMarkdown: renderAuditSummary(summary),
    runbookMarkdown: existsSync(runbookFile) ? readFileSync(runbookFile, "utf8") : renderRunbook(summary, dirname(summaryFile)),
  };
}

async function main(): Promise<void> {
  const program = new Command();

  program
    .name("flowlock")
    .description("Lock approved business flows and generate audit plans for agent-built apps.")
    .version("0.1.0");

  program
    .command("validate")
    .argument("<contract>", "Path to the approved flow contract yaml file")
    .action((contractPath) => {
      const contract = loadFlowContract(resolve(contractPath));
      console.log(
        `Validated ${contract.product.name}: ${contract.flows.length} approved flows ready for agent audit.`,
      );
    });

  const contractCommand = program.command("contract").description("Create, review, and approve flow contracts.");

  contractCommand
    .command("create")
    .requiredOption("--from-prompt <file>", "Path to the user brief or prompt file")
    .option("--answers <file>", "Optional clarifying answers file")
    .requiredOption("--out <file>", "Output contract yaml path")
    .action((options: { fromPrompt: string; answers?: string; out: string }) => {
      const promptSource = readFileSync(resolve(options.fromPrompt), "utf8");
      const answersSource = options.answers ? readFileSync(resolve(options.answers), "utf8") : undefined;
      const contract = createContractFromPrompt(promptSource, answersSource);
      writeFlowContract(resolve(options.out), contract);
      console.log(`Draft contract written to ${resolve(options.out)}`);
    });

  contractCommand
    .command("review")
    .argument("<contract>", "Path to the contract yaml file")
    .option("-o, --output <file>", "Optional markdown output file")
    .action((contractPath, options: { output?: string }) => {
      const contract = loadFlowContract(resolve(contractPath));
      const report = renderCoverageReport(contract);
      if (options.output) {
        writeTextFile(options.output, report);
        console.log(`Review written to ${resolve(options.output)}`);
        return;
      }
      console.log(report);
    });

  contractCommand
    .command("approve")
    .argument("<contract>", "Path to the contract yaml file")
    .action((contractPath) => {
      loadFlowContract(resolve(contractPath));
      const approvalFile = stampApproval(resolve(contractPath));
      console.log(`Approval stamp written to ${approvalFile}`);
    });

  const systemsCommand = program.command("systems").description("Manage runtime systems on a contract.");

  systemsCommand
    .command("add")
    .argument("<systemId>", "System identifier")
    .requiredOption("--kind <kind>", "System kind")
    .requiredOption("--entry <entry>", "System entry point")
    .requiredOption("--purpose <purpose>", "Human-readable system purpose")
    .requiredOption("--contract <file>", "Path to the contract yaml file")
    .action((systemId, options: { kind: any; entry: string; purpose: string; contract: string }) => {
      const contract = addSystemToContract(resolve(options.contract), {
        id: systemId,
        kind: options.kind,
        entry_point: options.entry,
        purpose: options.purpose,
      });
      console.log(`Registered ${systemId}. Contract now has ${contract.runtime.systems.length} systems.`);
    });

  systemsCommand
    .command("list")
    .requiredOption("--contract <file>", "Path to the contract yaml file")
    .action((options: { contract: string }) => {
      console.log(renderSystemsList(resolve(options.contract)));
    });

  systemsCommand
    .command("verify")
    .requiredOption("--contract <file>", "Path to the contract yaml file")
    .action(async (options: { contract: string }) => {
      const contract = loadFlowContract(resolve(options.contract));
      const { summary } = await runAudit(contract, {
        artifactsDir: resolve(process.cwd(), ".flowlock", "system-checks"),
        environment: "verify",
      });
      for (const check of summary.systemChecks) {
        console.log(`${check.systemId}: ${check.status} | ${check.detail}`);
      }
    });

  const pluginsCommand = program.command("plugins").description("Manage plugin bindings on a contract.");

  pluginsCommand
    .command("bind")
    .requiredOption("--contract <file>", "Path to the contract yaml file")
    .option("--ui <binding...>", "Bind ui_driver plugins as target=driver")
    .option("--api <binding...>", "Bind api_probe plugins as target=driver")
    .option("--state <binding...>", "Bind state_probe plugins as target=driver")
    .option("--artifact <binding...>", "Bind artifact_sink plugins as target=driver")
    .option("--custom <binding...>", "Bind custom plugins as target=driver")
    .action((options: { contract: string; ui?: string[]; api?: string[]; state?: string[]; artifact?: string[]; custom?: string[] }) => {
      const contractPath = resolve(options.contract);
      let count = 0;
      count += addBindings(contractPath, "ui_driver", options.ui, "UI driver");
      count += addBindings(contractPath, "api_probe", options.api, "API probe");
      count += addBindings(contractPath, "state_probe", options.state, "State probe");
      count += addBindings(contractPath, "artifact_sink", options.artifact, "Artifact sink");
      count += addBindings(contractPath, "custom", options.custom, "Custom plugin");
      console.log(`Registered ${count} plugin binding(s) on ${contractPath}`);
    });

  pluginsCommand
    .command("inspect")
    .requiredOption("--contract <file>", "Path to the contract yaml file")
    .action((options: { contract: string }) => {
      console.log(renderPluginsList(resolve(options.contract)) || "No plugins declared.");
    });

  pluginsCommand
    .command("test")
    .requiredOption("--contract <file>", "Path to the contract yaml file")
    .action(async (options: { contract: string }) => {
      const contract = loadFlowContract(resolve(options.contract));
      const { summary } = await runAudit(contract, {
        artifactsDir: resolve(process.cwd(), ".flowlock", "plugin-checks"),
        environment: "plugin-test",
      });
      for (const check of summary.pluginChecks) {
        console.log(`${check.name}: ${check.status} | ${check.detail}`);
      }
    });

  const auditCommand = program.command("audit").description("Generate and run audit missions.");

  auditCommand
    .command("plan")
    .argument("<contract>", "Path to the approved flow contract yaml file")
    .option("-o, --output <file>", "Optional json output file")
    .action((contractPath, options: { output?: string }) => {
      const contract = loadFlowContract(resolve(contractPath));
      const plan = buildAuditPlan(contract);
      const serialized = JSON.stringify(plan, null, 2);
      if (options.output) {
        writeTextFile(options.output, serialized);
        console.log(`Plan written to ${resolve(options.output)}`);
        return;
      }
      console.log(serialized);
    });

  auditCommand
    .command("run")
    .argument("<contract>", "Path to the approved flow contract yaml file")
    .option("--env <name>", "Environment label", "local")
    .option("--artifacts <dir>", "Artifacts output directory", "./artifacts")
    .action(async (contractPath, options: { env: string; artifacts: string }) => {
      const contract = loadFlowContract(resolve(contractPath));
      const { runDirectory, summary } = await runAudit(contract, {
        artifactsDir: resolve(options.artifacts),
        environment: options.env,
      });
      console.log(`Run directory: ${runDirectory}`);
      console.log(`Missions: ${summary.missionCount}`);
      console.log(`Passed: ${summary.passedCount}`);
      console.log(`Failed: ${summary.failedCount}`);
      console.log(`Summary: ${resolve(runDirectory, "summary.md")}`);
      console.log(`Runbook: ${resolve(runDirectory, "runbook.md")}`);
    });

  const reportCommand = program.command("report").description("Render coverage summaries and run outputs.");

  reportCommand
    .command("coverage")
    .argument("<contract>", "Path to the approved flow contract yaml file")
    .option("-o, --output <file>", "Optional markdown output file")
    .action((contractPath, options: { output?: string }) => {
      const contract = loadFlowContract(resolve(contractPath));
      const report = renderCoverageReport(contract);
      if (options.output) {
        writeTextFile(options.output, report);
        console.log(`Coverage report written to ${resolve(options.output)}`);
        return;
      }
      console.log(report);
    });

  reportCommand
    .command("summary")
    .argument("<run>", "Path to a run directory or summary.json file")
    .option("-o, --output <file>", "Optional markdown output file")
    .action((runPath, options: { output?: string }) => {
      const { summaryMarkdown } = resolveSummaryInput(runPath);
      if (options.output) {
        writeTextFile(options.output, summaryMarkdown);
        console.log(`Summary report written to ${resolve(options.output)}`);
        return;
      }
      console.log(summaryMarkdown);
    });

  reportCommand
    .command("runbook")
    .argument("<run>", "Path to a run directory or summary.json file")
    .option("-o, --output <file>", "Optional markdown output file")
    .action((runPath, options: { output?: string }) => {
      const { runbookMarkdown } = resolveSummaryInput(runPath);
      const output = runbookMarkdown ?? "";
      if (options.output) {
        writeTextFile(options.output, output);
        console.log(`Runbook written to ${resolve(options.output)}`);
        return;
      }
      console.log(output);
    });

  program
    .command("doctor")
    .option("--contract <file>", "Optional contract file to validate")
    .action((options: { contract?: string }) => {
      const checks: string[] = [];
      checks.push(`node ${process.version}`);
      checks.push(`cwd ${process.cwd()}`);
      checks.push(`write access ${existsSync(process.cwd()) ? "ok" : "unknown"}`);
      if (options.contract) {
        const contract = loadFlowContract(resolve(options.contract));
        checks.push(`contract ${contract.product.name} ok`);
        checks.push(`systems ${contract.runtime.systems.length}`);
        checks.push(`plugins ${contract.plugins.length}`);
      }
      console.log(checks.join("\n"));
    });

  program
    .command("plan")
    .argument("<contract>", "Path to the approved flow contract yaml file")
    .option("-o, --output <file>", "Optional json output file")
    .action((contractPath, options: { output?: string }) => {
      const contract = loadFlowContract(resolve(contractPath));
      const plan = buildAuditPlan(contract);
      const serialized = JSON.stringify(plan, null, 2);
      if (options.output) {
        writeTextFile(options.output, serialized);
        console.log(`Plan written to ${resolve(options.output)}`);
        return;
      }
      console.log(serialized);
    });

  program
    .command("report-coverage")
    .argument("<contract>", "Path to the approved flow contract yaml file")
    .option("-o, --output <file>", "Optional markdown output file")
    .action((contractPath, options: { output?: string }) => {
      const contract = loadFlowContract(resolve(contractPath));
      const report = renderCoverageReport(contract);
      if (options.output) {
        writeTextFile(options.output, report);
        console.log(`Coverage report written to ${resolve(options.output)}`);
        return;
      }
      console.log(report);
    });

  await program.parseAsync();
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
