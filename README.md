# FlowLock

FlowLock is a phase 1 open-source starter for a real problem in AI-generated apps: the user can describe what should be built, but they usually do not know whether every business flow was actually implemented or whether the app survives negative and edge cases end to end.

This repo focuses on the first foundation:

- lock the approved business flows in a machine-readable contract
- make the contract understandable to non-technical users
- generate an audit plan that an agent can later execute across any combination of UI, API, database, workers, queues, mobile apps, desktop apps, and third-party integrations

The current codebase is a reference implementation in TypeScript, but the contract model itself is language-agnostic and business-agnostic.

## Why this exists

Most agent-built apps fail in two places:

1. Hidden end-to-end issues: broken layouts, invalid states, missing service checks, weak business logic, and integration errors.
2. Missing scope certainty: the user does not know whether every requested business flow was actually built and working.

FlowLock turns the user-approved business flows into a source of truth before autonomous testing begins.

## Phase 1 scope

This repository currently includes:

- a YAML contract schema for approved business flows
- a generic runtime model based on systems, touchpoints, and plugins
- strict validation so every flow includes acceptance, negative, and edge coverage
- coverage report generation for human review
- audit plan generation for the future autonomous runner

This repository does not yet include:

- browser automation that executes the plan
- service/state adapters that assert live system state
- video walkthrough generation

## Contract model

Each approved contract captures:

- product summary
- actors
- runtime systems
- optional plugins and probes
- definition of done
- approved flows with steps, acceptance criteria, negative cases, edge cases, observability checks, and named touchpoints

See [examples/reference-application.flow.yaml](./examples/reference-application.flow.yaml) for the reference format.

## Quick start

```bash
npm install
npm run validate:example
npm run report:example
npm run plan:example
```

You can also target your own contract:

```bash
npm run cli -- contract create --from-prompt path/to/brief.md --out path/to/app.flow.yaml
npm run cli -- contract review path/to/app.flow.yaml
npm run cli -- contract approve path/to/app.flow.yaml
npm run cli -- systems list --contract path/to/app.flow.yaml
npm run cli -- plugins inspect --contract path/to/app.flow.yaml
npm run cli -- audit plan path/to/app.flow.yaml
npm run cli -- audit run path/to/app.flow.yaml --env qa --artifacts ./artifacts
npm run cli -- report summary ./artifacts/run-*
npm run cli -- report runbook ./artifacts/run-*
```

## Example outputs

`validate` confirms the contract is structurally complete.

`contract review` produces a readable coverage summary for human approval.

`audit plan` produces JSON missions that a runner can execute later using any adapter model.

`audit run` currently performs a smoke-mode execution that verifies system reachability, plugin wiring, and writes summary/runbook artifacts.

## Generic plugin direction

The contract is intentionally not tied to one stack. A later executor can plug in:

- a browser driver for web UIs
- a mobile driver for native apps
- an API probe for service assertions
- a state probe for database, queue, cache, or file checks
- an artifact sink for screenshots, logs, traces, and reports

The only stable requirement is that plugins map back to named `systems` and `touchpoints` in the contract.

## Proposed roadmap

1. Add a clarifying-question intake layer that converts raw user prompts into a draft flow contract.
2. Add approval UX so the user signs off on flows visually instead of reading a large markdown file.
3. Add a pluggable executor interface so different stacks can supply their own drivers and probes.
4. Add adapters for API assertions, database assertions, and artifact capture.
5. Add runbook and optional product demo video generation.

## Repo structure

```text
flowlock/
  examples/
  docs/
  skills/
    flowlock/
  packages/
    cli/
    core/
    runner/
```

## Skill Install

This repository includes a distributable Codex skill at [skills/flowlock](./skills/flowlock).

To install it manually into a user's local Codex skills directory:

```bash
mkdir -p ~/.codex/skills
cp -r skills/flowlock ~/.codex/skills/flowlock
```

On Windows, copy the folder to:

```text
C:\Users\<user>\.codex\skills\flowlock
```

After that, the user can invoke the skill in a new session with `flowlock` and a prompt, and the agent should bootstrap the repo and run the FlowLock CLI workflow automatically.
