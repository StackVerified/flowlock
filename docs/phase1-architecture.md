# Phase 1 architecture

## Product boundary

Phase 1 does one job: convert a vague app request into an approved business-flow contract that is complete enough for autonomous auditing.

The contract is the control point between planning and execution.

## Core loop

1. Intake user prompt and clarifying answers.
2. Normalize them into explicit flows.
3. Require approval on the final flow contract.
4. Generate an audit plan from the approved flows.
5. Hand the plan to an autonomous runner in the next phase.

## Package roles

`@flowlock/core`

- schema validation
- contract loading
- coverage reporting

`@flowlock/runner`

- converts approved flows into audit missions
- remains executor-agnostic for now

`@flowlock/cli`

- developer entry point
- validates contracts
- prints reports
- emits audit plans

## Key design choices

- YAML first: easy for humans and agents to edit
- strict schema: every flow must define acceptance, negative, and edge coverage
- observability included in the contract: UI-only checks are not enough
- runner separated from schema: later execution engines can evolve independently
- systems and touchpoints are named explicitly so any stack can map into the same contract

## Plugin model

The contract should remain stable even if the execution stack changes.

That means the executor layer should plug into the contract through named targets:

- `systems`: concrete runtime endpoints or resources such as a web app, mobile app, API, database, queue, worker, or third-party service
- `touchpoints`: the systems a business flow depends on
- `plugins`: optional declarations of how a runner can drive or inspect those systems

Examples:

- a Selenium or Playwright plugin can target a `ui` system
- an Appium plugin can target a `mobile` system
- an HTTP probe can target an `api` system
- a SQL or ORM probe can target a `database` system
- a queue probe can target a `queue` system

## Next implementation step

The next code slice should add a real executor:

- a driver interface for UI, mobile, API, and custom actions
- API hooks for service assertions
- database adapters for post-condition checks
- queue, worker, and artifact adapters as needed
- artifacts for failures: screenshots, logs, response traces, and a user-readable run summary
