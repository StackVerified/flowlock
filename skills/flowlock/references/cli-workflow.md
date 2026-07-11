# FlowLock CLI Workflow

## Goal

Take a plain user prompt and run the FlowLock CLI with minimal user involvement.

## Bootstrap Checklist

1. Find the repo.
2. Ensure `node` and `npm` exist.
3. Run `npm install` in the repo root if needed.
4. Run `npm run build`.
5. Run `npm link` in `packages/cli` if the `flowlock` command is unavailable.

## Recommended Task Layout

```text
flowlock-task/
  brief.md
  answers.md
  app.flow.yaml
  app.flow.approved.json
  outputs/
    missions.json
  artifacts/
    run-*/
      summary.json
      summary.md
      runbook.md
      diagnostics.json
      missions.json
```

## Default Commands

```bash
flowlock contract create --from-prompt .\brief.md --out .\app.flow.yaml
flowlock contract review .\app.flow.yaml
flowlock contract approve .\app.flow.yaml
flowlock audit plan .\app.flow.yaml --output .\outputs\missions.json
flowlock audit run .\app.flow.yaml --env local --artifacts .\artifacts
flowlock report summary .\artifacts\run-*
flowlock report runbook .\artifacts\run-*
```

## Decision Rules

- If the repo does not exist locally and the user did not provide a Git URL, ask for the repo URL.
- If the prompt is vague, ask the minimum clarifying question needed.
- If the user only asked for planning, do not run the audit.
- If runtime targets are obviously placeholders or unreachable, still produce the contract and plan, then explain that the audit can only run in smoke mode or may fail reachability checks.

## What Good Output Looks Like

- A generated contract yaml exists.
- An approval stamp exists.
- A mission plan json exists.
- If the audit ran, summary and runbook markdown exist.
- The user is told whether dependencies were installed, reused, or missing.
- The user is told clearly that smoke mode is not full browser business-logic execution.
