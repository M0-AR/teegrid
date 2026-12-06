import { describe, expect, it } from "vitest";
import { buildTeeTimePlan } from "../src/lib/tee-time-plan.js";

describe("buildTeeTimePlan", () => {
  it("keeps standard times and assigns hole 1", () => {
    const plan = buildTeeTimePlan({
      format: "standard",
      times: ["07:00", "07:09"],
      startMinutes: 0,
      interval: 9,
      courseHoles: 18,
    });

    expect(plan.times).toEqual(["07:00", "07:09"]);
    expect(plan.holes).toEqual([1, 1]);
  });

  it("generates one simultaneous group per hole for a shotgun", () => {
    const plan = buildTeeTimePlan({
      format: "shotgun",
      startMinutes: 8 * 60,
      interval: 9,
      courseHoles: 18,
      foursomesPerHole: 1,
    });

    expect(plan.times).toEqual(Array.from({ length: 18 }, () => "08:00"));
    expect(plan.holes).toEqual(Array.from({ length: 18 }, (_, index) => index + 1));
  });

  it("stacks foursomes on each hole for a shotgun", () => {
    const plan = buildTeeTimePlan({
      format: "shotgun",
      startMinutes: 8 * 60,
      interval: 9,
      courseHoles: 18,
      foursomesPerHole: 2,
    });

    expect(plan.times).toHaveLength(36);
    expect(plan.times.slice(0, 18)).toEqual(Array.from({ length: 18 }, () => "08:00"));
    expect(plan.times.slice(18)).toEqual(Array.from({ length: 18 }, () => "08:09"));
    expect(plan.holes.slice(0, 3)).toEqual([1, 2, 3]);
    expect(plan.holes.slice(18, 21)).toEqual([1, 2, 3]);
    expect(new Set(plan.holes.map((hole, index) => `${plan.times[index]}-${hole}`)).size).toBe(36);
  });

  it("alternates front and back nine starts for a crossover", () => {
    const plan = buildTeeTimePlan({
      format: "crossover",
      startMinutes: 8 * 60,
      interval: 9,
      courseHoles: 18,
      crossoverFoursomes: 4,
      frontBack: true,
    });

    expect(plan.times).toEqual(["08:00", "08:09", "08:18", "08:27"]);
    expect(plan.holes).toEqual([1, 10, 1, 10]);
  });

  it("keeps all crossover groups on hole 1 without front_back", () => {
    const plan = buildTeeTimePlan({
      format: "crossover",
      startMinutes: 8 * 60,
      interval: 9,
      courseHoles: 18,
      crossoverFoursomes: 4,
    });

    expect(plan.holes).toEqual([1, 1, 1, 1]);
  });

  it("does not use hole 10 on a nine-hole course", () => {
    const plan = buildTeeTimePlan({
      format: "crossover",
      startMinutes: 8 * 60,
      interval: 9,
      courseHoles: 9,
      crossoverFoursomes: 4,
      frontBack: true,
    });

    expect(plan.holes).toEqual([1, 1, 1, 1]);
  });
});
