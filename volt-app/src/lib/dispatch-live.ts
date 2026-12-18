// ─── Live details on Dispatch trip cards ──────────────────────────────────────
// Pure rules: how a van's run reads to the office, what needs a look, and when
// a trip is finished enough to shrink to one line.

import {
  deriveRun, estimatePosition, hoursLabel, runIssues, unansweredMessages,
  type DerivedRun, type Position, type RunIssue, type RunRider, type RunSettings, type RunTrip,
} from "./driver-run.ts";

const MIN = 60_000;
/** A completed trip with a van still logged as out stays open this long past its scheduled end. */
const STILL_OUT_MINUTES = 120;

export interface LiveRunInput {
  trip: RunTrip;
  riders: RunRider[];
  events: Parameters<typeof deriveRun>[2];
  driver: { id: string; name: string } | null;
}

export interface LiveRun { d: DerivedRun; pos: Position; issues: RunIssue[] }

/** One van's run right now: stage, position, and van or driver problems plus rider updates. */
export function liveRun(run: LiveRunInput, settings: RunSettings & { maxShiftHours: number }, shiftStart: string | null, now: number): LiveRun {
  const d = deriveRun(run.trip, run.riders, run.events, now, settings);
  const issues = runIssues(d, run.riders, run.trip.routeMinutes, now);
  const shiftMin = shiftStart ? (now - Date.parse(shiftStart)) / MIN : 0;
  if (run.driver && shiftMin >= settings.maxShiftHours * 60 && d.stage !== "completed") {
    issues.push({ key: "shift", level: "alert", text: `${run.driver.name} has been on shift ${hoursLabel(shiftMin)} (limit ${settings.maxShiftHours}h)` });
  }
  return { d, pos: estimatePosition(d, run.trip.routeMinutes, now), issues };
}

/** Riders waiting on a reply from the office. */
export function messageIssues(riders: RunRider[], now: number): RunIssue[] {
  return riders.flatMap((r) => {
    const waiting = unansweredMessages(r);
    if (!waiting.length || r.boarded || r.noShow) return [];
    const last = waiting[waiting.length - 1];
    const mins = Math.round((now - Date.parse(last.at)) / MIN);
    return [{
      key: `msg:${r.reservationId}`, level: mins >= 5 ? "alert" as const : "heads_up" as const,
      text: `${r.name.split(" ")[0]} wrote "${last.body}"${mins >= 1 ? ` (${mins} min ago, no reply yet)` : ""}`,
    }];
  });
}

/** On the highway either way: the only time the progress line shows. */
export function inRoute(pos: Position): boolean {
  return !!pos.motion;
}

/** The van's status in the office's words, for when it isn't on the highway. */
export function officeStatus(d: DerivedRun, pos: Position): string {
  if (d.stage === "not_started") return d.waitsAtAtl ? "Pickup not started yet" : "Hasn't left Volt yet";
  if (d.merge?.role === "dropoff" && pos.headline.startsWith("Staying")) return `At ATL, ${pos.headline.toLowerCase().replace(/ (am|pm) /, (m) => m.toUpperCase())}`;
  if (d.waitsAtAtl && d.stage === "driving" && !d.lastDoneAt) return "Waiting at ATL";
  return pos.label;
}

/** Trip is done: riders are dropped off, or nobody logged the van and its time has passed. */
export function tripFinished(status: string, trip: RunTrip, runs: DerivedRun[], now: number): boolean {
  if (status !== "completed") return false;
  if (now > Date.parse(trip.departureAt) + (trip.routeMinutes + STILL_OUT_MINUTES) * MIN) return true;
  return runs.every((d) => d.stage === "completed" || d.stage === "not_started" || (d.kind === "to_atl" && d.stage === "heading_home"));
}

export function boardedCount(riders: RunRider[]): { total: number; boarded: number; noShow: number } {
  const sum = (list: RunRider[]) => list.reduce((s, r) => s + r.partySize, 0);
  return { total: sum(riders), boarded: sum(riders.filter((r) => r.boarded)), noShow: sum(riders.filter((r) => r.noShow)) };
}
