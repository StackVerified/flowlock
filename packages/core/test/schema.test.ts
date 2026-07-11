import { describe, expect, test } from "vitest";
import { parseFlowContract, renderCoverageReport } from "../src/index.js";

const validContract = `
version: 1
product:
  name: Reference Application
  summary: A stack-agnostic reference contract used to verify that approved business flows are captured before execution.
  primary_user: End User
actors:
  - End User
runtime:
  systems:
    - id: web_portal
      kind: ui
      entry_point: https://example.com
      purpose: Human-facing interface
    - id: service_api
      kind: api
      entry_point: https://api.example.com
      purpose: Business action endpoint
  seed_strategy: Reset database before each run
plugins:
  - name: browser-driver
    role: ui_driver
    target: web_portal
definition_of_done:
  - Each approved flow has acceptance criteria.
flows:
  - id: user-completes-primary-action
    title: User completes the primary action
    goal: Allow an end user to submit the main workflow and receive a success confirmation.
    priority: high
    touchpoints:
      - web_portal
      - service_api
    preconditions:
      - End user is authenticated
    steps:
      - actor: End User
        system: web_portal
        action: Submit the primary workflow form
        expected: The request is sent to the business service
    acceptance:
      - Success confirmation is visible
    negative_cases:
      - title: Validation failure
        trigger: The service rejects invalid input
        expected: The user sees a clear recovery message
    edge_cases:
      - title: Slow dependency
        trigger: A downstream dependency takes fifteen seconds
        expected: Loading state stays visible without layout breakage
    observability:
      - Audit log contains the submitted workflow id
`;

describe("flow contract", () => {
  test("parses a valid contract", () => {
    const contract = parseFlowContract(validContract);
    expect(contract.product.name).toBe("Reference Application");
    expect(contract.flows).toHaveLength(1);
  });

  test("renders a coverage report", () => {
    const contract = parseFlowContract(validContract);
    const report = renderCoverageReport(contract);
    expect(report).toContain("Approved flows: 1");
    expect(report).toContain("user-completes-primary-action");
  });
});
