import { describe, expect, test } from "vitest";
import { createContractFromPrompt } from "../src/contract.js";

const brief = `
# Client Brief

Build a simple website for a local bakery.

Requirements:
- The frontend should have a home page, a menu page, and a contact form.
- The backend should accept contact form submissions and store them.
- A visitor should be able to submit their name, email, and message.
- On success, the website should show a confirmation message.
- Invalid email input should be rejected with a clear error.
- The admin should be able to view submitted messages through an API endpoint.

Expected stack shape:
- Web frontend
- Backend API
- Database
`;

describe("createContractFromPrompt", () => {
  test("infers a non-generic product name and multi-system primary flow", () => {
    const contract = createContractFromPrompt(brief);
    expect(contract.product.name).toBe("Local Bakery Website");
    expect(contract.runtime.systems.map((system) => system.kind)).toEqual(
      expect.arrayContaining(["ui", "api", "database"]),
    );
    expect(contract.flows[0]?.touchpoints).toEqual(
      expect.arrayContaining(["web_portal", "service_api", "state_store"]),
    );
  });
});
