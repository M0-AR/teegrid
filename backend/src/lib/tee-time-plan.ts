export function timeMinutes(value: string): number | null {
  if (!/^\d{2}:\d{2}$/.test(value)) {
    return null;
  }

  const [hours, minutes] = value.split(":").map(Number);

  return hours < 0 || hours > 23 || minutes < 0 || minutes > 59
    ? null
    : hours * 60 + minutes;
}

export function clock(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

export function buildTeeTimePlan(input: {
  format: "standard" | "shotgun" | "crossover";
  times?: string[];
  startMinutes: number;
  interval: number;
  courseHoles: number;
  foursomesPerHole?: number;
  crossoverFoursomes?: number;
  frontBack?: boolean;
}): { times: string[]; holes: number[] } {
  if (input.format === "standard") {
    const times = input.times ?? [];
    return { times, holes: times.map(() => 1) };
  }

  if (input.format === "shotgun") {
    const perHole = input.foursomesPerHole ?? 1;
    const holes = Math.max(1, input.courseHoles);
    const waves: { time: string; hole: number }[] = [];

    for (let wave = 0; wave < perHole; wave += 1) {
      const time = clock(input.startMinutes + wave * input.interval);

      for (let hole = 1; hole <= holes; hole += 1) {
        waves.push({ time, hole });
      }
    }

    return {
      times: waves.map((entry) => entry.time),
      holes: waves.map((entry) => entry.hole),
    };
  }

  const total = input.crossoverFoursomes ?? 30;
  const startOnBack = input.frontBack === true && input.courseHoles >= 18;
  return {
    times: Array.from({ length: total }, (_, index) =>
      clock(input.startMinutes + index * input.interval),
    ),
    holes: Array.from({ length: total }, (_, index) =>
      startOnBack && index % 2 === 1 ? 10 : 1,
    ),
  };
}
