// Reports → "Day by Day": one month's days side by side. Pure helpers, so the
// counting can be tested without the dashboard.
//
// - Riders: passengers on a van that day, each leg counted on its own date
//   (a round trip counts on the way out and on the way back).
// - Revenue: the booking's total on its first trip's date, the same rule as
//   the Total Revenue figure at the top of Reports.
// - Bookings made: reservations created that day, in Eastern time.

export type Metric = "riders" | "revenue" | "bookings";

export interface MonthDayRow {
  created_at: string;
  adults: number | null;
  children: number | null;
  total_cents: number | null;
  is_round_trip: boolean | null;
  trip: { departure_date: string; route: { origin_key: string | null } | null } | null;
  return_trip: { departure_date: string; route: { origin_key: string | null } | null } | null;
}

export interface DayStats {
  date: string;          // YYYY-MM-DD
  day: number;           // 1–31
  weekday: number;       // 0 = Sunday
  toAtl: number;         // riders leaving Columbus
  fromAtl: number;       // riders picked up at ATL
  riders: number;
  revenue: number;       // cents
  bookings: number;      // reservations made that day
  future: boolean;       // after today (Eastern)
}

const EASTERN_DATE = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit",
});
export function easternDate(ts: string): string {
  return EASTERN_DATE.format(new Date(ts)); // en-CA gives YYYY-MM-DD
}

export function daysInMonth(ym: string): number {
  const [y, m] = ym.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}
export function shiftMonth(ym: string, n: number): string {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}
export function monthName(ym: string, withYear = true): string {
  return new Date(`${ym}-15T12:00:00Z`).toLocaleDateString("en-US", {
    timeZone: "UTC", month: "long", ...(withYear ? { year: "numeric" } : {}),
  });
}

/** Every day of `ym` with its riders, revenue and bookings made. */
export function monthDays(rows: MonthDayRow[], ym: string, today: string): DayStats[] {
  const n = daysInMonth(ym);
  const days: DayStats[] = Array.from({ length: n }, (_, i) => {
    const date = `${ym}-${String(i + 1).padStart(2, "0")}`;
    return {
      date, day: i + 1, weekday: new Date(`${date}T12:00:00Z`).getUTCDay(),
      toAtl: 0, fromAtl: 0, riders: 0, revenue: 0, bookings: 0, future: date > today,
    };
  });
  const at = (date: string | undefined) =>
    date && date.startsWith(ym) ? days[Number(date.slice(8, 10)) - 1] : undefined;

  for (const r of rows) {
    const pax = (r.adults ?? 0) + (r.children ?? 0);
    const legs = [r.trip, r.is_round_trip ? r.return_trip : null];
    for (const leg of legs) {
      const d = at(leg?.departure_date);
      if (!d || !leg) continue;
      if (leg.route?.origin_key === "atl") d.fromAtl += pax; else d.toAtl += pax;
      d.riders += pax;
    }
    const first = at(r.trip?.departure_date);
    if (first) first.revenue += r.total_cents ?? 0;
    const made = at(easternDate(r.created_at));
    if (made) made.bookings += 1;
  }
  return days;
}

export function metricValue(d: DayStats, m: Metric): number {
  return m === "riders" ? d.riders : m === "revenue" ? d.revenue : d.bookings;
}

/**
 * The month's total and how it compares with the month before. For the month
 * in progress it compares like with like: the 1st through today against the
 * same days of last month.
 */
export function monthSummary(rows: MonthDayRow[], ym: string, today: string, metric: Metric) {
  const days = monthDays(rows, ym, today);
  const thisMonth = today.slice(0, 7);
  const inProgress = ym === thisMonth;
  const isFuture = ym > thisMonth;
  const past = days.filter((d) => !d.future);
  const total = past.reduce((s, d) => s + metricValue(d, metric), 0);
  const ahead = days.filter((d) => d.future).reduce((s, d) => s + metricValue(d, metric), 0);

  const prevYm = shiftMonth(ym, -1);
  const prevDays = monthDays(rows, prevYm, today);
  const upTo = inProgress ? Math.min(Number(today.slice(8, 10)), prevDays.length) : prevDays.length;
  const prevTotal = prevDays.slice(0, upTo).reduce((s, d) => s + metricValue(d, metric), 0);
  const change = isFuture || prevTotal === 0 ? null : Math.round(((total - prevTotal) / prevTotal) * 100);

  return {
    days,
    total,
    ahead,
    average: past.length ? total / past.length : 0,
    prevYm,
    prevTotal,
    change,
    /** "November" or "Nov 1–3" for a month in progress. */
    comparedWith: inProgress
      ? `${monthName(prevYm, false).slice(0, 3)} 1–${upTo}`
      : monthName(prevYm, false),
    inProgress,
    isFuture,
  };
}
