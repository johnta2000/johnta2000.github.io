import { v } from "convex/values";

export const minutes = v.union(...[30, 60, 180, 360, 720, 1440].map(n => v.literal(n)));

// Read the supported schedules produced by scripts/jobs/sync.py. Other jobs can
// still use arbitrary schedules; the dining editor only manages these presets.
export function cadence(schedule) {
  const parts = (schedule || "").split(" · ").filter(part => !part.startsWith("through "));
  if (parts.length === 1) {
    const intervals = { "Every 30 minutes": 30, "Every hour": 60, "Every 3 hours": 180,
      "Every 6 hours": 360, "Every 12 hours": 720 };
    return { minutes: intervals[parts[0]] ?? null, dailyHour: null };
  }
  const clock = /^(\d{1,2}):00 (AM|PM) PT$/.exec(parts[1]);
  if (parts.length === 2 && parts[0] === "Every day" && clock) {
    return { minutes: 1440, dailyHour: Number(clock[1]) % 12 + (clock[2] === "PM" ? 12 : 0) };
  }
  return { minutes: null, dailyHour: null };
}

export function matches(change, current) {
  return change.minutes === current.minutes && (change.minutes !== 1440 || change.dailyHour === current.dailyHour);
}
