import { describe, expect, it } from "vitest";
import { teeTimeFormat, timestampString } from "../src/routes/partner/common.js";

describe("teeTimeFormat", () => {
  it("maps the internal standard format to the documented normal value", () => {
    expect(teeTimeFormat("standard")).toBe("normal");
  });

  it("keeps shotgun and crossover unchanged", () => {
    expect(teeTimeFormat("shotgun")).toBe("shotgun");
    expect(teeTimeFormat("crossover")).toBe("crossover");
  });

  it("keeps an already normalized value", () => {
    expect(teeTimeFormat("normal")).toBe("normal");
  });

  it("defaults missing or empty values to normal", () => {
    expect(teeTimeFormat(undefined)).toBe("normal");
    expect(teeTimeFormat(null)).toBe("normal");
    expect(teeTimeFormat("")).toBe("normal");
  });
});

describe("timestampString", () => {
  it("uses the documented US Eastern platform offset in summer", () => {
    expect(timestampString(new Date("2026-05-28T18:19:46.000Z"))).toBe(
      "2026-05-28T14:19:46.000-04:00",
    );
  });

  it("uses the documented US Eastern platform offset in winter", () => {
    expect(timestampString(new Date("2026-01-15T18:19:46.000Z"))).toBe(
      "2026-01-15T13:19:46.000-05:00",
    );
  });

  it("returns null for missing values", () => {
    expect(timestampString(null)).toBeNull();
    expect(timestampString(undefined)).toBeNull();
  });
});
