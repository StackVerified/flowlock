---
name: flowlock
description: Bootstrap and operate the FlowLock repository from a user brief. Use when the user invokes /flowlock or asks the agent to clone or locate the FlowLock repo, install missing Node dependencies, prepare the FlowLock CLI, generate or approve a flow contract, bind systems or plugins, run FlowLock audits, or produce FlowLock reports and runbooks from a simple prompt.
---

# FlowLock

Use this skill to run the FlowLock product workflow from a plain user prompt with minimal manual setup.

Read [references/cli-workflow.md](references/cli-workflow.md) before executing the workflow.

## Execution Contract

Follow this order unless the user explicitly asks for a narrower step:

1. Locate the FlowLock repository.
2. Install dependencies and build the CLI if needed.
3. Prepare a task workspace for the user's request.
4. Turn the user prompt into a brief file.
5. Run the FlowLock contract flow.
6. Run the FlowLock audit flow if the required systems exist.
7. Return the generated output file paths and explain any smoke-mode limitations.

## Repository Discovery

Try these locations in order:

1. `C:\Users\venka\flowlock`
2. `.\flowlock` relative to the current working directory
3. Search the workspace for a `package.json` whose `name` is `flowlock`

If the repository is not present:

1. If the user provided a Git URL, clone it into a local `flowlock` folder and continue.
2. If no URL is available, stop and ask for the repository URL. Do not invent a remote.

## Bootstrap Rules

Once the repo is found:

1. Confirm `node` and `npm` exist.
2. Run `npm install` in the repo root if `node_modules` is missing or stale.
3. Run `npm run build`.
4. Run `npm link` inside `packages/cli` if the `flowlock` command is not already available.
5. Prefer using the globally linked `flowlock` command from the task workspace after setup.

If bootstrap fails, show the exact failing command and stop.

## Task Workspace

Create or reuse a dedicated task folder outside the repo, for example:

- `C:\Users\venka\flowlock-runs\<slug>`
- `.\flowlock-task`

Store user-facing artifacts there:

- `brief.md`
- `answers.md` if clarifications were needed
- `<app>.flow.yaml`
- `<app>.approved.json`
- coverage review markdown
- audit plan json
- audit artifacts directory

## Prompt Handling

Write the user's request into `brief.md`.

If the prompt is too vague to create a useful contract, ask only the minimum clarifying question needed before continuing.

If the prompt is specific enough, do not ask extra questions. Proceed.

## Command Workflow

Use these commands as the default path:

1. `flowlock contract create --from-prompt .\brief.md --out .\app.flow.yaml`
2. `flowlock contract review .\app.flow.yaml`
3. `flowlock contract approve .\app.flow.yaml`
4. `flowlock audit plan .\app.flow.yaml --output .\outputs\missions.json`

Then choose based on context:

- If the user only asked for scope locking or planning, stop after the contract and plan outputs.
- If runtime systems are declared and can be checked, run:
  `flowlock audit run .\app.flow.yaml --env local --artifacts .\artifacts`
- If the user wants post-run docs, run:
  `flowlock report summary <run-dir>`
  `flowlock report runbook <run-dir>`

## System and Plugin Handling

If the generated contract needs extra runtime targets, use:

- `flowlock systems add ... --contract .\app.flow.yaml`
- `flowlock systems list --contract .\app.flow.yaml`
- `flowlock systems verify --contract .\app.flow.yaml`

If plugin bindings must be adjusted, use:

- `flowlock plugins bind --contract .\app.flow.yaml ...`
- `flowlock plugins inspect --contract .\app.flow.yaml`
- `flowlock plugins test --contract .\app.flow.yaml`

## Required User-Facing Output

Always tell the user:

1. Which repo path was used
2. Whether dependencies were installed or reused
3. Which FlowLock commands were executed
4. Which files were generated
5. Whether `audit run` was a smoke-mode verification only

When the audit runs, return the paths to:

- the contract yaml
- the approval stamp
- the coverage review
- the mission plan
- `summary.md`
- `runbook.md`
- `diagnostics.json`

## Current Product Limitation

Be explicit:

- `flowlock audit run` currently performs smoke-mode verification.
- It verifies contract wiring, plugin validity, and HTTP reachability.
- It does not yet execute deep browser-driven acceptance, negative, and edge assertions.

Do not present smoke mode as full end-to-end autonomous QA.
