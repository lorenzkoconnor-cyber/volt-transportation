"use client";

// Reports → "Day by Day": a bar per day of one month, so the days can be
// compared at a glance. Switch between riders, revenue and bookings made; step
// through months with the arrows; tap a bar for that day's numbers. Days
// still ahead in the month show already-booked riders as lighter bars.
// Counting rules live in lib/month-days.ts.

import { useEffect, useMemo, useState } from "react";
import { BarChart3, ChevronLeft, ChevronRight, Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { easternToday, formatCents, formatDateLong } from "@/lib/format";
import {
  type DayStats, type Metric, type MonthDayRow,
  easternDate, metricValue, monthName, monthSummary, shiftMonth,
} from "@/lib/month-days";

/* eslint-disable @typescript-eslint/no-explicit-any */

const METRICS: { value: Metric; label: string }[] = [
  { value: "riders", label: "Riders" },
  { value: "revenue", label: "Revenue" },
  { value: "bookings", label: "Bookings made" },
];
const WEEKDAY = ["S", "M", "T", "W", "T", "F", "S"];

function fmt(v: number, m: Metric): string {
  return m === "revenue" ? formatCents(Math.round(v)) : String(Math.round(v * 10) / 10);
}
function noun(v: number, m: Metric): string {
  if (m === "revenue") return "";
  const one = m === "riders" ? "rider" : "booking";
  return ` ${one}${v === 1 ? "" : "s"}`;
}

export default function MonthDaysCard() {
  const [rows, setRows] = useState<MonthDayRow[] | null>(null);
  const [error, setError] = useState(false);
  const [today] = useState(() => easternToday());
  const [ym, setYm] = useState(() => easternToday().slice(0, 7));
  const [metric, setMetric] = useState<Metric>("riders");
  const [selected, setSelected] = useState<string | null>(() => easternToday());

  // Volt's booking volume is small: load every live booking once, then do the
  // month and metric switching here without going back to the database.
  useEffect(() => {
    (async () => {
      const sb = createClient() as any;
      const { data, error: err } = await sb
        .from("reservations")
        .select(
          "created_at, adults, children, total_cents, is_round_trip, " +
          "trip:trips!reservations_trip_id_fkey(departure_date, route:routes(origin_key)), " +
          "return_trip:trips!reservations_return_trip_id_fkey(departure_date, route:routes(origin_key))",
        )
        .is("deleted_at", null)
        .neq("status", "cancelled");
      setError(!!err);
      setRows(data ?? []);
    })();
  }, []);

  // Arrows run from the first month with any activity to the last month with
  // a booked trip (at least this month).
  const range = useMemo(() => {
    const thisMonth = today.slice(0, 7);
    let min = thisMonth, max = thisMonth;
    for (const r of rows ?? []) {
      for (const d of [easternDate(r.created_at), r.trip?.departure_date, r.return_trip?.departure_date]) {
        if (!d) continue;
        const m = d.slice(0, 7);
        if (m < min) min = m;
        if (m > max) max = m;
      }
    }
    return { min, max };
  }, [rows, today]);

  const s = useMemo(() => (rows ? monthSummary(rows, ym, today, metric) : null), [rows, ym, today, metric]);

  const goMonth = (n: number) => {
    const next = shiftMonth(ym, n);
    setYm(next);
    setSelected(today.startsWith(next) ? today : null);
  };

  const pill = (active: boolean) =>
    `px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
      active ? "bg-[#FCC300] text-[#0A0A0A]" : "glass text-[#A1A1AA] hover:text-white"
    }`;
  const arrow = "p-1.5 rounded-lg glass text-white hover:bg-white/10 disabled:opacity-30 disabled:cursor-not-allowed";

  const max = s ? Math.max(1, ...s.days.map((d) => metricValue(d, metric))) : 1;
  const sel: DayStats | undefined = s?.days.find((d) => d.date === selected);

  return (
    <div className="glass rounded-2xl overflow-hidden">
      <div className="px-4 sm:px-6 py-4 border-b border-white/8 space-y-3">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2.5">
            <BarChart3 className="w-5 h-5 text-[#FCC300] flex-shrink-0" />
            <div>
              <h2 className="text-white font-bold text-lg">Day by Day</h2>
              <p className="text-[#A1A1AA] text-xs">How the days of the month compare. Cancelled bookings aren&apos;t counted.</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button className={arrow} onClick={() => goMonth(-1)} disabled={ym <= range.min} aria-label="Previous month">
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="text-white font-semibold text-sm w-32 text-center">{monthName(ym)}</span>
            <button className={arrow} onClick={() => goMonth(1)} disabled={ym >= range.max} aria-label="Next month">
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {METRICS.map((m) => (
            <button key={m.value} onClick={() => setMetric(m.value)} aria-pressed={metric === m.value} className={pill(metric === m.value)}>
              {m.label}
            </button>
          ))}
        </div>
      </div>

      {!s ? (
        <div className="p-10 flex justify-center"><Loader2 className="w-6 h-6 text-[#FCC300] animate-spin" /></div>
      ) : error ? (
        <p className="px-6 py-8 text-center text-[#A1A1AA] text-sm">The chart couldn&apos;t be loaded. Try refreshing the page.</p>
      ) : (
        <>
          {/* Totals vs last month */}
          <div className="px-4 sm:px-6 pt-4 flex flex-wrap items-baseline gap-x-3 gap-y-1">
            {s.isFuture ? (
              <span className="text-white text-2xl font-bold">
                {fmt(s.ahead, metric)}<span className="text-base font-semibold">{noun(s.ahead, metric)}</span>
                <span className="text-[#A1A1AA] text-sm font-normal"> booked so far</span>
              </span>
            ) : (
              <>
                <span className="text-white text-2xl font-bold">
                  {fmt(s.total, metric)}<span className="text-base font-semibold">{noun(s.total, metric)}</span>
                  {s.inProgress && <span className="text-[#A1A1AA] text-sm font-normal"> so far</span>}
                </span>
                {s.change !== null ? (
                  <span className={`text-sm font-semibold ${s.change >= 0 ? "text-emerald-400" : "text-red-400"}`}>
                    {s.change >= 0 ? "▲" : "▼"} {Math.abs(s.change)}%
                    <span className="text-[#A1A1AA] font-normal"> vs {s.comparedWith} ({fmt(s.prevTotal, metric)})</span>
                  </span>
                ) : (
                  <span className="text-[#A1A1AA] text-sm">nothing in {s.comparedWith} to compare</span>
                )}
                {s.inProgress && s.ahead > 0 && (
                  <span className="text-[#A1A1AA] text-sm">· {fmt(s.ahead, metric)} more booked for later this month</span>
                )}
              </>
            )}
          </div>

          {/* Chart */}
          <div className="px-4 sm:px-6 pt-6 pb-4">
            <div className="relative h-44">
              {!s.isFuture && s.average > 0 && (
                <div
                  className="absolute left-0 right-0 border-t border-dashed border-white/40 pointer-events-none z-10"
                  style={{ bottom: `${(s.average / max) * 100}%` }}
                >
                  <span className="absolute right-0 -top-4 text-[10px] text-[#A1A1AA] bg-[#0A0A0A]/70 px-1 rounded">
                    avg {fmt(s.average, metric)}/day
                  </span>
                </div>
              )}
              <div className="absolute inset-0 flex items-end gap-[2px] sm:gap-1">
                {s.days.map((d) => {
                  const v = metricValue(d, metric);
                  const isSel = d.date === selected;
                  const color = d.future
                    ? isSel ? "bg-[#FCC300]/50 outline outline-1 outline-[#FCC300]" : "bg-[#FCC300]/20"
                    : isSel ? "bg-[#FCC300]" : "bg-[#FCC300]/55 group-hover:bg-[#FCC300]/80";
                  return (
                    <button
                      key={d.date}
                      onClick={() => setSelected(isSel ? null : d.date)}
                      aria-pressed={isSel}
                      aria-label={`${formatDateLong(d.date)}: ${fmt(v, metric)}${noun(v, metric)}${d.future ? " booked" : ""}`}
                      title={`${monthName(ym, false).slice(0, 3)} ${d.day}: ${fmt(v, metric)}${noun(v, metric)}${d.future ? " booked" : ""}`}
                      className="group flex-1 min-w-0 h-full flex items-end"
                    >
                      <div
                        className={`w-full rounded-t-sm transition-colors ${v ? color : "bg-white/8"}`}
                        style={{ height: v ? `${Math.max(2, (v / max) * 100)}%` : "2px" }}
                      />
                    </button>
                  );
                })}
              </div>
            </div>
            {/* Day numbers + weekday letters */}
            <div className="flex gap-[2px] sm:gap-1 mt-1.5">
              {s.days.map((d) => {
                const isSel = d.date === selected;
                const weekend = d.weekday === 0 || d.weekday === 6;
                return (
                  <div key={d.date} className="flex-1 min-w-0 text-center leading-tight">
                    <div className={`text-[10px] ${isSel ? "text-[#FCC300] font-bold" : d.date === today ? "text-white font-semibold" : "text-[#A1A1AA]"}`}>
                      {d.day}
                    </div>
                    <div className={`text-[9px] ${weekend ? "text-[#FCC300]/70" : "text-[#A1A1AA]/60"}`}>{WEEKDAY[d.weekday]}</div>
                  </div>
                );
              })}
            </div>
            <div className="flex items-center gap-4 mt-3 text-[11px] text-[#A1A1AA]">
              <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-[#FCC300]/55" /> Done</span>
              {s.days.some((d) => d.future) && (
                <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-[#FCC300]/20" /> Booked ahead</span>
              )}
              <span className="flex items-center gap-1.5"><span className="w-3 border-t border-dashed border-white/40" /> Daily average</span>
            </div>
          </div>

          {/* Tapped day */}
          <div className="border-t border-white/8 px-4 sm:px-6 py-4">
            {sel ? (
              <div>
                <div className="flex items-baseline justify-between gap-3 mb-3">
                  <h3 className="text-white font-semibold text-sm">
                    {formatDateLong(sel.date)}
                    {sel.date === today && <span className="text-[#FCC300] font-normal"> · today</span>}
                    {sel.future && <span className="text-[#A1A1AA] font-normal"> · booked so far</span>}
                  </h3>
                  <button onClick={() => setSelected(null)} className="text-[#A1A1AA] hover:text-white text-xs">Close</button>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {[
                    { label: "Riders", value: String(sel.riders) },
                    { label: "To ATL / From ATL", value: `${sel.toAtl} / ${sel.fromAtl}` },
                    { label: "Revenue", value: formatCents(sel.revenue), sub: "trips starting this day" },
                    { label: "Bookings made", value: String(sel.bookings), sub: "reservations created" },
                  ].map((x) => (
                    <div key={x.label} className="rounded-xl bg-white/4 px-3 py-2.5">
                      <div className="text-[#A1A1AA] text-[11px] uppercase tracking-wider">{x.label}</div>
                      <div className="text-white font-semibold">{x.value}</div>
                      {x.sub && <div className="text-[#A1A1AA] text-[11px]">{x.sub}</div>}
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <p className="text-[#A1A1AA] text-sm text-center">Tap a day to see its riders, revenue and bookings.</p>
            )}
          </div>
        </>
      )}
    </div>
  );
}
