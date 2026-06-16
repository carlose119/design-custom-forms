import { describe, it, expect } from "vitest";
import * as schema from "../src/schema/index";

describe("@repo/db — schema exports", () => {
  it("exports the users table", () => {
    expect(schema.users).toBeDefined();
  });

  it("exports the forms table", () => {
    expect(schema.forms).toBeDefined();
  });

  it("exports the fields table", () => {
    expect(schema.fields).toBeDefined();
  });

  it("exports the responses table", () => {
    expect(schema.responses).toBeDefined();
  });

  it("exports the responseData table", () => {
    expect(schema.responseData).toBeDefined();
  });

  it("exports the authTokens table", () => {
    expect(schema.authTokens).toBeDefined();
  });

  it("exports the sessions table", () => {
    expect(schema.sessions).toBeDefined();
  });

  it("schema module does not export raw db handle", async () => {
    // packages/db/index.ts must never export `db` directly
    const indexModule = await import("../src/index");
    expect("db" in indexModule).toBe(false);
  });
});
