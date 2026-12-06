import { describe, expect, it } from "vitest";
import { booleanQuery } from "../src/lib/query.js";

describe("booleanQuery", () => {
  it.each(["true", "TRUE", "1", "yes", "on"])("parses %s as true", (value) => {
    expect(booleanQuery.parse(value)).toBe(true);
  });

  it.each(["false", "FALSE", "0", "no", "off"])("parses %s as false", (value) => {
    expect(booleanQuery.parse(value)).toBe(false);
  });

  it("defaults to false when absent or empty", () => {
    expect(booleanQuery.parse(undefined)).toBe(false);
    expect(booleanQuery.parse("")).toBe(false);
  });

  it("rejects values that are not booleans", () => {
    expect(() => booleanQuery.parse("maybe")).toThrow();
  });
});
