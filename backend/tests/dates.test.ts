import { describe, expect, it } from "vitest";
import {
  addDays,
  dateRange,
  isValidTimeZone,
  todayInTimezone,
} from "../src/lib/dates.js";

describe("dates", () => {
  it("formats today in the requested timezone", () => {
    const riyadh = todayInTimezone("Asia/Riyadh");
    const tokyo = todayInTimezone("Asia/Tokyo");

    expect(riyadh).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(tokyo).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("adds days without timezone drift", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });

  it("builds inclusive date ranges", () => {
    expect(dateRange("2026-01-01", "2026-01-03")).toEqual([
      "2026-01-01",
      "2026-01-02",
      "2026-01-03",
    ]);
  });

  it("validates IANA timezones", () => {
    expect(isValidTimeZone("Asia/Riyadh")).toBe(true);
    expect(isValidTimeZone("Europe/London")).toBe(true);
    expect(isValidTimeZone("Mars/Olympus_Mons")).toBe(false);
  });
});
