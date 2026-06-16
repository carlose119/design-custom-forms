import { describe, it, expect } from "vitest";
import { FieldType, FormStatus } from "../src/index.js";

describe("@repo/types — FieldType enum", () => {
  it("has the six required field types", () => {
    expect(FieldType.text).toBe("text");
    expect(FieldType.email).toBe("email");
    expect(FieldType.number).toBe("number");
    expect(FieldType.textarea).toBe("textarea");
    expect(FieldType.radio).toBe("radio");
    expect(FieldType.checkbox).toBe("checkbox");
  });

  it("has exactly six values", () => {
    const values = Object.values(FieldType);
    expect(values).toHaveLength(6);
  });
});

describe("@repo/types — FormStatus enum", () => {
  it("has draft, published, and closed statuses", () => {
    expect(FormStatus.draft).toBe("draft");
    expect(FormStatus.published).toBe("published");
    expect(FormStatus.closed).toBe("closed");
  });
});
