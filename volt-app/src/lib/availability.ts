// ─── Employee availability → who can drive a run ─────────────────────────────
// Availability is a weekly pattern (employee_availability, migration 045) plus
// one-off changes for single dates (employee_availability_days). Any change
// rows on a date replace that weekday's pattern: 'off' = off all day,
// 'available' = only those hours. Times are Eastern wall-clock; an end at or
// before the start runs past midnight.
//
// A driver is available for a run when one of their windows (touching windows
// are joined, so 8p–12a Mon + 12a–6a Tue counts as one) covers the whole run,
// leave Volt → back at Volt, and they aren't on another run that overlaps it.
// Nothing here assigns anyone: Dispatch shows the list, staff pick.
// Pure — no I/O.

import { legTimes, minutesBetween, shiftClock, type ClockPoint } from "./trip-timeline.ts";

export interface WeeklyWindow {
  id?: string;
  employee_id: string;
  weekday: number;      // 1 = Monday … 7 = Sunday
  start_time: string;   // "HH:MM" | "HH:MM:SS"
  end_time: string;
}

export interface DayChange {
  id?: string;
  employee_id: string;
  avail_date: string;   // "YYYY-MM-DD"
  kind: "off" | "available";
  start_time: string | null;
  end_time: string | null;
  notes?: string | null;
}

export const WEEKDAYS = [
  { n: 1, short: "Mon", long: "Monday" },
  { n: 2, short: "Tue", long: "Tuesday" },
  { n: 3, short: "Wed", long: "Wednesday" },
  { n: 4, short: "Thu", long: "Thursday" },
  { n: 5, short: "Fri", long: "Friday" },
  { n: 6, short: "Sat", long: "Saturday" },
  { n: 7, short: "Sun", long: "Sunday" },
] as const;

const toMin = (t: string) => {
  const [h, m] = t.split(":").map((x) => parseInt(x, 10));
  return (h || 0) * 60 + (m || 0);
};
const dayMs = (d: string) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
const addDays = (d: string, n: number) => new Date(dayMs(d) + n * 86_400_000).toISOString().slice(0, 10);

/** ISO weekday of a date: 1 = Monday … 7 = Sunday. */
export function isoWeekday(date: string): number {
  const dow = new Date(dayMs(date)).getUTCDay();
  return dow === 0 ? 7 : dow;
}

/** "08:00" → "8a", "16:30:00" → "4:30p", "00:00" → "12a". */
export function shortClock(t: string): string {
  const m = toMin(t) % 1440;
  const h = Math.floor(m / 60);
  const mm = m % 60;
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}${mm ? `:${String(mm).padStart(2, "0")}` : ""}${h < 12 ? "a" : "p"}`;
}

/** "8a–4p", or "10p–6a" for a window past midnight. */
export function windowText(w: { start_time: string; end_time: string }): string {
  return `${shortClock(w.start_time)}–${shortClock(w.end_time)}`;
}

/** Problem with a window as typed, or null if it's fine. */
export function validateWindow(w: { start_time: string; end_time: string }): string | null {
  if (!w.start_time || !w.end_time) return "Enter a start and end time.";
  if (toMin(w.start_time) === toMin(w.end_time)) return "Start and end can't be the same time. For all day, use 12:00 AM to 11:59 PM.";
  return null;
}

export interface DayAvailability {
  source: "weekly" | "changed" | "off" | "none";
  windows: { start_time: string; end_time: string }[];
}

/** What one employee's availability is on one date. */
export function availabilityOn(
  employeeId: string,
  date: string,
  weekly: WeeklyWindow[],
  days: DayChange[],
): DayAvailability {
  const changes = days.filter((d) => d.employee_id === employeeId && d.avail_date === date);
  if (changes.length) {
    if (changes.some((c) => c.kind === "off")) return { source: "off", windows: [] };
    return {
      source: "changed",
      windows: changes
        .map((c) => ({ start_time: c.start_time!, end_time: c.end_time! }))
        .sort((a, b) => toMin(a.start_time) - toMin(b.start_time)),
    };
  }
  const wd = isoWeekday(date);
  const list = weekly
    .filter((w) => w.employee_id === employeeId && w.weekday === wd)
    .map((w) => ({ start_time: w.start_time, end_time: w.end_time }))
    .sort((a, b) => toMin(a.start_time) - toMin(b.start_time));
  return { source: list.length ? "weekly" : "none", windows: list };
}

// Minute intervals relative to `ref` 00:00, touching ones joined.
function intervals(employeeId: string, ref: string, weekly: WeeklyWindow[], days: DayChange[]): [number, number][] {
  const out: [number, number][] = [];
  for (const offset of [-1, 0, 1]) {
    const d = addDays(ref, offset);
    for (const w of availabilityOn(employeeId, d, weekly, days).windows) {
      const s = toMin(w.start_time);
      let e = toMin(w.end_time);
      if (e <= s) e += 1440;
      out.push([offset * 1440 + s, offset * 1440 + e]);
    }
  }
  out.sort((a, b) => a[0] - b[0]);
  const joined: [number, number][] = [];
  for (const iv of out) {
    const last = joined[joined.length - 1];
    if (last && iv[0] <= last[1]) last[1] = Math.max(last[1], iv[1]);
    else joined.push([...iv]);
  }
  return joined;
}

export interface RunWindow {
  start: ClockPoint;   // van leaves Volt
  end: ClockPoint;     // van back at Volt
}

/** Leave Volt → back at Volt for one trip (routes.origin_key, departure, routes.duration_minutes). */
export function runWindow(originKey: string, date: string, departureTime: string, routeMinutes: number): RunWindow {
  const t = legTimes(originKey, date, departureTime, routeMinutes);
  const end = t.backAtVolt ?? shiftClock(t.atAtl.date, t.atAtl.time, routeMinutes);
  return { start: t.leaveVolt, end };
}

/** One run window covering both halves of a merged trip. */
export function joinRuns(a: RunWindow, b: RunWindow): RunWindow {
  return {
    start: minutesBetween(a.start, b.start) < 0 ? b.start : a.start,
    end: minutesBetween(a.end, b.end) > 0 ? b.end : a.end,
  };
}

export function runMinutes(r: RunWindow): number {
  return minutesBetween(r.start, r.end);
}

export function overlaps(a: RunWindow, b: RunWindow): boolean {
  return minutesBetween(a.start, b.end) > 0 && minutesBetween(b.start, a.end) > 0;
}

export interface OtherRun extends RunWindow {
  driverId: string;
}

export interface DriverOption {
  id: string;
  name: string;
  available: boolean;
  /** Why they can't take it (when not available). */
  reason: string | null;
  /** Fine to pick, but worth knowing. */
  warning: string | null;
  /** Their hours on the run's day, e.g. "4a–2p" or "Day off". */
  hours: string;
}

export interface DriverLike {
  id: string;
  first_name: string;
  last_name: string;
  employee_id: string | null;
}

const clock12 = (p: ClockPoint) => shortClock(p.time);

/**
 * Every active driver for one run, available ones first. `others` are the
 * runs already assigned around this one (leave out this run and its merged
 * half). Nobody is assigned here.
 */
export function driverOptions(
  run: RunWindow,
  drivers: DriverLike[],
  weekly: WeeklyWindow[],
  days: DayChange[],
  others: OtherRun[],
  maxShiftHours = 10,
): DriverOption[] {
  const ref = run.start.date;
  const s = 0;
  const e = runMinutes(run);
  const opts = drivers.map((d): DriverOption => {
    const name = `${d.first_name} ${d.last_name}`.trim();
    if (!d.employee_id) {
      return { id: d.id, name, available: false, reason: "No login linked, so no availability (Drivers page)", warning: null, hours: "—" };
    }
    const today = availabilityOn(d.employee_id, ref, weekly, days);
    const hasAny = weekly.some((w) => w.employee_id === d.employee_id) ||
      days.some((c) => c.employee_id === d.employee_id && c.avail_date === ref);
    const hours = today.source === "off" ? "Day off"
      : today.windows.length ? today.windows.map(windowText).join(", ") : hasAny ? "Off" : "Not set";

    const busy = others.filter((o) => o.driverId === d.id);
    const clash = busy.find((o) => overlaps(o, run));
    const startOff = minutesBetween({ date: ref, time: "00:00" }, run.start);
    const covered = intervals(d.employee_id, ref, weekly, days)
      .some(([a, b]) => a <= startOff + s && b >= startOff + e);

    let reason: string | null = null;
    if (!hasAny) reason = "No availability set";
    else if (today.source === "off" && !covered) reason = "Day off";
    else if (!covered) reason = today.windows.length ? `Available ${hours} only` : `Not available ${new Date(dayMs(ref)).toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" })}s`;
    if (clash) reason = `On another run ${clock12(clash.start)}–${clock12(clash.end)}`;

    const sameDay = busy.filter((o) => o.start.date === ref).reduce((m, o) => m + runMinutes(o), 0);
    const total = sameDay + e;
    const warning = !clash && sameDay > 0 && total > maxShiftHours * 60
      ? `${Math.floor(total / 60)}h${total % 60 ? ` ${total % 60}m` : ""} of runs that day (limit ${maxShiftHours}h)`
      : null;

    return { id: d.id, name, available: !reason, reason, warning, hours };
  });
  return opts.sort((a, b) => Number(b.available) - Number(a.available) || a.name.localeCompare(b.name));
}
