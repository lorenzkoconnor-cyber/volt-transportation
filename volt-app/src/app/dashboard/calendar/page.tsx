"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { useDashboardRole } from "@/lib/useDashboardRole";
import { useAppSettings } from "@/context/SettingsContext";
import { canAccessRoute } from "@/lib/permissions";
import { easternToday, formatTime12h, formatDateLong } from "@/lib/format";
import { atlSpot } from "@/lib/trip-timeline";
import { ATL_PICKUP } from "@/lib/atl-pickup";
import {
  addDays, addMonths, monthGrid, monthStart, weekday, tripItem, staffItem, vipItem, groupByDay, categoryLabel, easternNowStamp, isPastItem,
  type CalendarItem, type TripItem, type StaffItem,
} from "@/lib/calendar";
import { CalendarEventModal } from "@/components/admin/CalendarEventModal";
import { loadMerges } from "@/lib/trip-merge";
import { VipCard, VipTripModal } from "@/components/admin/VipTrips";
import { fetchVipTrips, placeShort, type VipTrip } from "@/lib/vip";
import { MUSEUM } from "@/lib/columbus-stop";
import { HouseTag, MergedTag, MuseumTag, SpecialRequestTag } from "@/components/admin/TripTags";
import type { TripRiderBooking } from "@/lib/trip-riders-server";
import { fetchTripTags, type HouseStops } from "@/lib/house-stops";
import { Button } from "@/components/ui/button";
import {
  ChevronLeft, ChevronRight, Plus, Loader2, AlertTriangle, Truck, Plane, Sparkles, Wrench, Users2,
  ClipboardList, Crown, Landmark, StickyNote, ChevronDown, Pencil, Radio, Home, MessageSquare,
} from "lucide-react";

/* eslint-disable @typescript-eslint/no-explicit-any */

// Team calendar: a 7-day overview, then the month, then everything happening
// on the chosen day. Booked trips come straight from `trips` (so a new booking
// shows up by itself); owners/managers add staff events (calendar_events).
// Realtime keeps every open calendar current.

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const STYLE = {
  departure: { card: "bg-[#2563EB] text-white", dot: "bg-[#3B82F6]", sub: "text-blue-100" },
  pickup:    { card: "bg-[#15803D] text-white", dot: "bg-[#22C55E]", sub: "text-green-100" },
  vip:       { card: "bg-[#7E22CE] text-white", dot: "bg-[#A855F7]", sub: "text-purple-100" },
  staff:     { card: "bg-[#FCC300] text-[#0A0A0A]", dot: "bg-[#FCC300]", sub: "text-[#0A0A0A]/70" },
} as const;

// Cards whose time slot has already passed: light gray, muted text.
const PAST_STYLE = { card: "bg-[#A1A1AA] text-[#27272A]", dot: "bg-[#A1A1AA]", sub: "text-[#3F3F46]" } as const;

const STAFF_ICONS = { cleaning: Sparkles, maintenance: Wrench, meeting: Users2, task: ClipboardList, other: StickyNote } as const;

function shortDate(d: string, opts: Intl.DateTimeFormatOptions = { month: "short", day: "numeric" }) {
  return new Date(d + "T12:00:00").toLocaleDateString("en-US", opts);
}

function itemIcon(it: CalendarItem) {
  if (it.type === "vip") return Crown;
  if (it.type !== "staff") return it.type === "departure" ? Truck : Plane;
  return STAFF_ICONS[it.category] ?? StickyNote;
}

function vanLine(t: TripItem): string {
  if (t.vans.length === 0) return "No van assigned";
  return t.vans.map((v) => `${v.vehicle}${v.driver ? ` · ${v.driver}` : " · no driver"}`).join(", ");
}

export default function CalendarPage() {
  const sb = createClient() as any;
  const role = useDashboardRole();
  const settings = useAppSettings();
  const canEdit = role === "owner" || role === "manager";
  const canAddVip = role === "owner";
  const canOpenBookings = canAccessRoute("/dashboard/reservations", role);

  const today = easternToday();
  const [weekStart, setWeekStart] = useState(today);
  const [monthAnchor, setMonthAnchor] = useState(today);
  const [selected, setSelected] = useState(today);
  const [items, setItems] = useState<CalendarItem[]>([]);
  // House (door-to-door) stops per trip id.
  const [house, setHouse] = useState<Record<string, HouseStops>>({});
  const houseCount = (id: string) => (house[id]?.pickups ?? 0) + (house[id]?.dropoffs ?? 0);
  const museumCount = (id: string) => house[id]?.museum ?? 0;
  const [vipModal, setVipModal] = useState<{ trip: VipTrip | null; date: string } | null>(null);
  const [merged, setMerged] = useState<Set<string>>(new Set());   // trips that are half of a merge
  const [requests, setRequests] = useState<Record<string, number>>({});
  const requestCount = (id: string) => requests[id] ?? 0;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [live, setLive] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [modal, setModal] = useState<{ event: StaffItem | null; date: string } | null>(null);

  const weekDays = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)), [weekStart]);
  const grid = useMemo(() => monthGrid(monthAnchor), [monthAnchor]);
  const lo = weekStart < grid[0][0] ? weekStart : grid[0][0];
  const hi = weekDays[6] > grid.at(-1)!.at(-1)! ? weekDays[6] : grid.at(-1)!.at(-1)!;

  const load = useCallback(async () => {
    const [tripsRes, eventsRes, vip] = await Promise.all([
      sb.from("trips")
        .select(
          "id, departure_date, departure_time, seats_booked, total_capacity, status, " +
          "route:routes(origin_key, duration_minutes), " +
          "trip_vehicles(vehicle:vehicles(name), driver:drivers(first_name, last_name))"
        )
        .gte("departure_date", lo).lte("departure_date", hi)
        .gt("seats_booked", 0)
        .neq("status", "cancelled")
        .order("departure_time")
        .limit(2000),
      sb.from("calendar_events")
        .select("id, title, notes, category, event_date, start_time, end_time, series_id, created_by_name")
        .gte("event_date", lo).lte("event_date", hi)
        .limit(2000),
      fetchVipTrips(lo, hi),
    ]);
    if (tripsRes.error || eventsRes.error) {
      setError((tripsRes.error ?? eventsRes.error).message);
    } else {
      setError(vip.error);
      const merges = await loadMerges(sb, (tripsRes.data ?? []).map((t: any) => t.id));
      const tripItems: TripItem[] = (tripsRes.data ?? []).map((t: any) => tripItem(t, settings.schedule.toAtl.durationMinutes));
      // A merged pickup's van left Volt with its drop-off.
      for (const m of merges) {
        const drop = tripItems.find((t) => t.id === m.dropoff_trip_id);
        const pick = tripItems.find((t) => t.id === m.pickup_trip_id);
        if (drop && pick) pick.leaveVolt = drop.leaveVolt;
      }
      setMerged(new Set(merges.flatMap((m) => [m.dropoff_trip_id, m.pickup_trip_id])));
      setItems([
        ...tripItems,
        ...(eventsRes.data ?? []).map(staffItem),
        ...vip.trips.map(vipItem),
      ]);
      const tripIds = (tripsRes.data ?? []).map((t: any) => t.id);
      const tags = await fetchTripTags(tripIds);
      setHouse(tags.house);
      setRequests(tags.requests);
    }
    setLoading(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lo, hi]);

  useEffect(() => { load(); }, [load]); // eslint-disable-line react-hooks/set-state-in-effect

  // Auto-update: realtime on bookings (trips seat counts), van/driver
  // assignments and staff events, plus a slow poll and a refresh on refocus
  // in case the realtime connection drops.
  const loadRef = useRef(load);
  useEffect(() => { loadRef.current = load; }, [load]);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const soon = () => { if (timer) clearTimeout(timer); timer = setTimeout(() => loadRef.current(), 400); };
    const channel = sb.channel("staff-calendar")
      .on("postgres_changes", { event: "*", schema: "public", table: "calendar_events" }, soon)
      .on("postgres_changes", { event: "*", schema: "public", table: "trips" }, soon)
      .on("postgres_changes", { event: "*", schema: "public", table: "trip_vehicles" }, soon)
      .on("postgres_changes", { event: "*", schema: "public", table: "reservations" }, soon)
      .subscribe((status: string) => setLive(status === "SUBSCRIBED"));
    const poll = setInterval(() => loadRef.current(), 120_000);
    const onFocus = () => { if (document.visibilityState === "visible") loadRef.current(); };
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      if (timer) clearTimeout(timer);
      clearInterval(poll);
      document.removeEventListener("visibilitychange", onFocus);
      sb.removeChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const byDay = useMemo(() => groupByDay(items), [items]);

  // Eastern "now", ticked every 30s so cards gray out as their slot passes.
  const [nowStamp, setNowStamp] = useState(() => easternNowStamp());
  useEffect(() => {
    const id = setInterval(() => setNowStamp(easternNowStamp()), 30_000);
    return () => clearInterval(id);
  }, []);

  const pick = (date: string, itemId?: string) => {
    setSelected(date);
    if (itemId) setExpanded(itemId);
    if (date < weekStart || date > weekDays[6]) setWeekStart(date);
    if (monthStart(date) !== monthStart(monthAnchor)) setMonthAnchor(date);
    if (itemId) setTimeout(() => document.getElementById("day-agenda")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
  };

  const goToday = () => { setWeekStart(today); setMonthAnchor(today); setSelected(today); };
  const moveWeek = (n: number) => {
    const next = addDays(weekStart, 7 * n);
    setWeekStart(next);
    setMonthAnchor(next);
  };

  const openItem = (it: CalendarItem) => {
    if (it.type === "vip" && canAddVip) setVipModal({ trip: it.trip, date: it.date });
    else if (it.type === "staff" && canEdit) setModal({ event: it, date: it.date });
    else pick(it.date, it.id);
  };

  const dayItems = byDay.get(selected) ?? [];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between flex-wrap gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">Volt Calendar</h1>
          <p className="text-[#A1A1AA] text-sm mt-0.5 flex items-center gap-2">
            7-day overview · {shortDate(weekDays[0])} – {shortDate(weekDays[6], { month: "short", day: "numeric", year: "numeric" })}
            {live && (
              <span className="inline-flex items-center gap-1 text-green-400 text-xs">
                <Radio className="w-3 h-3" /> Live
              </span>
            )}
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <Button variant="outline" size="sm" onClick={goToday} className="border-white/15 text-white hover:bg-white/5">Today</Button>
          <div className="flex">
            <Button variant="outline" size="sm" onClick={() => moveWeek(-1)} aria-label="Previous 7 days"
              className="border-white/15 text-white hover:bg-white/5 rounded-r-none"><ChevronLeft className="w-4 h-4" /></Button>
            <Button variant="outline" size="sm" onClick={() => moveWeek(1)} aria-label="Next 7 days"
              className="border-white/15 text-white hover:bg-white/5 rounded-l-none border-l-0"><ChevronRight className="w-4 h-4" /></Button>
          </div>
          {canAddVip && (
            <Button size="sm" onClick={() => setVipModal({ trip: null, date: selected })}
              className="bg-[#7E22CE] hover:bg-[#9333EA] text-white font-semibold">
              <Crown className="w-4 h-4 mr-1" /> Add VIP Trip
            </Button>
          )}
          {canEdit && (
            <Button size="sm" onClick={() => setModal({ event: null, date: selected })}
              className="bg-[#FCC300] hover:bg-[#FFD54A] text-[#0A0A0A] font-semibold">
              <Plus className="w-4 h-4 mr-1" /> Add Event
            </Button>
          )}
        </div>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-[#A1A1AA]">
        <span className="flex items-center gap-1.5"><span className={`w-2.5 h-2.5 rounded-full ${STYLE.departure.dot}`} />Depart from Volt (to ATL)</span>
        <span className="flex items-center gap-1.5"><span className={`w-2.5 h-2.5 rounded-full ${STYLE.pickup.dot}`} />Pick up at ATL</span>
        <span className="flex items-center gap-1.5"><span className={`w-2.5 h-2.5 rounded-full ${STYLE.vip.dot}`} />VIP Suburban</span>
        <span className="flex items-center gap-1.5"><span className={`w-2.5 h-2.5 rounded-full ${STYLE.staff.dot}`} />Staff events &amp; tasks</span>
      </div>

      {error && (
        <div className="flex items-start gap-2 bg-red-500/10 border border-red-500/20 rounded-xl px-4 py-3">
          <AlertTriangle className="w-4 h-4 text-red-400 flex-shrink-0 mt-0.5" />
          <p className="text-red-400 text-sm">{error}</p>
        </div>
      )}

      {/* 7-day overview */}
      <div className="overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0">
        <div className="grid grid-cols-7 gap-2 min-w-[980px]">
          {weekDays.map((d) => {
            const list = byDay.get(d) ?? [];
            const isToday = d === today;
            const isSel = d === selected;
            return (
              <div key={d} className={`rounded-2xl border p-2 flex flex-col min-h-[240px] ${
                isSel ? "border-[#FCC300]/70 bg-white/[0.04]" : "border-white/8 bg-white/[0.02]"
              }`}>
                <button onClick={() => pick(d)} className="flex items-start justify-between px-1.5 pt-1 pb-2 text-left">
                  <div>
                    <div className={`font-semibold ${isToday ? "text-[#FCC300]" : "text-white"}`}>
                      {DAY_NAMES[weekday(d)]}{isToday && <span className="ml-1 text-[10px] uppercase tracking-wider">Today</span>}
                    </div>
                    <div className="text-[#A1A1AA] text-sm">{shortDate(d)}</div>
                  </div>
                  {list.length > 0 && (
                    <span className="w-7 h-7 rounded-full bg-white/10 text-white text-xs font-semibold flex items-center justify-center">{list.length}</span>
                  )}
                </button>
                <div className="space-y-1.5 flex-1">
                  {loading && list.length === 0 && <div className="h-12 rounded-lg bg-white/5 animate-pulse" />}
                  {!loading && list.length === 0 && <div className="text-[#52525B] text-xs px-1.5">Nothing scheduled</div>}
                  {list.map((it) => {
                    const Icon = itemIcon(it);
                    const past = isPastItem(it, nowStamp);
                    const s = past ? PAST_STYLE : STYLE[it.type];
                    return (
                      <button key={it.id} onClick={() => openItem(it)} title={past ? "Already happened" : undefined}
                        className={`w-full text-left rounded-lg px-2 py-1.5 ${s.card} hover:brightness-110 transition`}>
                        {it.type === "vip" ? (
                          <>
                            <div className="flex items-center gap-1.5">
                              <Icon className="w-3.5 h-3.5 flex-shrink-0" />
                              <span className="text-sm font-semibold tabular-nums">{formatTime12h(it.time)}</span>
                            </div>
                            <div className="text-xs font-semibold leading-snug">VIP Suburban</div>
                            {it.trip.from && <div className="text-xs leading-snug break-words">{placeShort(it.trip.from)} → {placeShort(it.trip.to)}</div>}
                            <div className={`text-[11px] leading-snug mt-0.5 ${s.sub}`}>
                              {it.trip.customerName} · {it.trip.driverName ?? "no driver"}
                            </div>
                          </>
                        ) : it.type === "staff" ? (
                          <>
                            <div className="flex items-center gap-1.5">
                              <Icon className="w-3.5 h-3.5 flex-shrink-0" />
                              <span className="text-sm font-semibold tabular-nums">{it.time ? formatTime12h(it.time) : "All day"}</span>
                            </div>
                            <div className="text-xs font-medium leading-snug">{it.title}</div>
                            <div className={`text-[11px] ${s.sub}`}>{categoryLabel(it.category)}</div>
                          </>
                        ) : (
                          <>
                            {/* Leave Volt first, then the ATL time — each labeled */}
                            {it.leaveVolt.date < it.date && <div className={`text-[10px] font-semibold leading-none ${s.sub}`}>(Day before)</div>}
                            <div className="flex items-center gap-1.5">
                              <Icon className="w-3.5 h-3.5 flex-shrink-0" />
                              <span className="text-sm font-semibold tabular-nums">{formatTime12h(it.leaveVolt.time)}</span>
                            </div>
                            <div className="text-xs font-medium leading-snug">Leave Volt</div>
                            <div className={`mt-1 pt-1 border-t ${past ? "border-black/15" : "border-white/25"}`}>
                              <span className="text-sm font-semibold tabular-nums">{formatTime12h(it.atAtl.time)}</span>
                              {it.atAtl.date > it.date && <span className={`text-[10px] ${s.sub}`}> (next day)</span>}
                            </div>
                            <div className="text-xs font-medium leading-snug">{it.type === "departure" ? "Drop off at ATL" : "Pick up at ATL"}</div>
                            <div className={`text-[11px] leading-snug mt-0.5 ${s.sub}`}>
                              {it.passengers} passenger{it.passengers !== 1 ? "s" : ""}
                            </div>
                            {merged.has(it.id) && <div className="text-[11px] font-semibold mt-0.5">🔗 Merged</div>}
                            {houseCount(it.id) > 0 && <HouseTag count={houseCount(it.id)} solid className="mt-1" />}
                            {museumCount(it.id) > 0 && <MuseumTag count={museumCount(it.id)} className="mt-1" />}
                            {requestCount(it.id) > 0 && <SpecialRequestTag count={requestCount(it.id)} solid className="mt-1" />}
                          </>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_400px]">
        {/* Monthly overview */}
        <div className="glass rounded-2xl p-4 sm:p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-white font-semibold text-lg">Monthly Overview</h2>
              <p className="text-[#A1A1AA] text-sm">{shortDate(monthAnchor, { month: "long", year: "numeric" })}</p>
            </div>
            <div className="flex items-center gap-2">
              <div className="flex">
                <Button variant="outline" size="sm" onClick={() => setMonthAnchor(addMonths(monthStart(monthAnchor), -1))} aria-label="Previous month"
                  className="border-white/15 text-white hover:bg-white/5 rounded-r-none"><ChevronLeft className="w-4 h-4" /></Button>
                <Button variant="outline" size="sm" onClick={() => setMonthAnchor(addMonths(monthStart(monthAnchor), 1))} aria-label="Next month"
                  className="border-white/15 text-white hover:bg-white/5 rounded-l-none border-l-0"><ChevronRight className="w-4 h-4" /></Button>
              </div>
            </div>
          </div>
          <div className="grid grid-cols-7 text-center text-xs text-[#A1A1AA] font-medium mb-1">
            {DAY_NAMES.map((n) => <div key={n} className="py-1">{n}</div>)}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {grid.flat().map((d) => {
              const list = byDay.get(d) ?? [];
              const dep = list.filter((i) => i.type === "departure").length;
              const pu = list.filter((i) => i.type === "pickup").length;
              const st = list.filter((i) => i.type === "staff").length;
              const vips = list.filter((i) => i.type === "vip").length;
              const hs = list.reduce((n, i) => n + (i.type === "staff" ? 0 : houseCount(i.id)), 0);
              const rq = list.reduce((n, i) => n + (i.type === "staff" ? 0 : requestCount(i.id)), 0);
              const inMonth = d.slice(0, 7) === monthAnchor.slice(0, 7);
              const isSel = d === selected;
              const isToday = d === today;
              return (
                <button key={d} onClick={() => pick(d)}
                  className={`min-h-[64px] sm:min-h-[84px] rounded-lg border p-1.5 text-left align-top transition-colors ${
                    isSel ? "border-[#FCC300] bg-[#FCC300]/10" : "border-white/6 hover:bg-white/5"
                  } ${inMonth ? "" : "opacity-40"}`}>
                  <div className={`text-sm font-semibold ${isToday ? "text-[#FCC300]" : "text-white"}`}>{Number(d.slice(8))}</div>
                  <div className="mt-1 space-y-0.5 text-[11px] text-[#D4D4D8] leading-tight">
                    {dep > 0 && <div className="flex items-center gap-1"><span className={`w-2 h-2 rounded-full flex-shrink-0 ${STYLE.departure.dot}`} />{dep}<span className="hidden md:inline"> depart{dep !== 1 ? "s" : ""}</span></div>}
                    {pu > 0 && <div className="flex items-center gap-1"><span className={`w-2 h-2 rounded-full flex-shrink-0 ${STYLE.pickup.dot}`} />{pu}<span className="hidden md:inline"> pickup{pu !== 1 ? "s" : ""}</span></div>}
                    {vips > 0 && <div className="flex items-center gap-1"><span className={`w-2 h-2 rounded-full flex-shrink-0 ${STYLE.vip.dot}`} />{vips}<span className="hidden md:inline"> VIP</span></div>}
                    {st > 0 && <div className="flex items-center gap-1"><span className={`w-2 h-2 rounded-full flex-shrink-0 ${STYLE.staff.dot}`} />{st}<span className="hidden md:inline"> task{st !== 1 ? "s" : ""}</span></div>}
                    {hs > 0 && <div className="flex items-center gap-1 text-orange-300 font-semibold"><Home className="w-2.5 h-2.5 flex-shrink-0" />{hs}<span className="hidden md:inline"> house</span></div>}
                    {rq > 0 && <div className="flex items-center gap-1 text-[#FCC300] font-semibold"><MessageSquare className="w-2.5 h-2.5 flex-shrink-0" />{rq}<span className="hidden md:inline"> request{rq !== 1 ? "s" : ""}</span></div>}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Day agenda */}
        <div id="day-agenda" className="glass rounded-2xl p-4 sm:p-5 scroll-mt-20">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-white font-semibold text-lg">{formatDateLong(selected)}</h2>
              <p className="text-[#A1A1AA] text-sm">
                {dayItems.length === 0 ? "Nothing scheduled" : `${dayItems.length} item${dayItems.length !== 1 ? "s" : ""}`}
                {selected === today && " · today"}
              </p>
            </div>
            {canEdit && (
              <Button variant="outline" size="sm" onClick={() => setModal({ event: null, date: selected })}
                className="border-white/15 text-white hover:bg-white/5"><Plus className="w-4 h-4" /></Button>
            )}
          </div>
          <div className="space-y-2">
            {dayItems.map((it) =>
              it.type === "vip"
                ? <VipCard key={it.id} trip={it.trip} onEdit={canAddVip ? () => setVipModal({ trip: it.trip, date: it.date }) : undefined} />
                : it.type === "staff"
                ? <StaffRow key={it.id} item={it} canEdit={canEdit} onEdit={() => setModal({ event: it, date: it.date })} />
                : <TripRow key={it.id} item={it} merged={merged.has(it.id)} houseStops={houseCount(it.id)} museum={museumCount(it.id)} requests={requestCount(it.id)} open={expanded === it.id} canOpenBookings={canOpenBookings}
                    onToggle={() => setExpanded(expanded === it.id ? null : it.id)} />
            )}
          </div>
        </div>
      </div>

      {vipModal && (
        <VipTripModal trip={vipModal.trip} defaultDate={vipModal.date}
          onClose={() => setVipModal(null)} onSaved={() => { setVipModal(null); load(); }} />
      )}
      {modal && (
        <CalendarEventModal
          event={modal.event}
          defaultDate={modal.date}
          onClose={() => setModal(null)}
          onSaved={() => { setModal(null); load(); }}
        />
      )}
    </div>
  );
}

function StaffRow({ item, canEdit, onEdit }: { item: StaffItem; canEdit: boolean; onEdit: () => void }) {
  const Icon = STAFF_ICONS[item.category] ?? StickyNote;
  return (
    <div className="rounded-xl border border-[#FCC300]/25 bg-[#FCC300]/[0.06] p-3">
      <div className="flex items-start gap-3">
        <span className="w-9 h-9 rounded-full bg-[#FCC300] text-[#0A0A0A] flex items-center justify-center flex-shrink-0">
          <Icon className="w-4 h-4" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="text-white font-semibold">
            {item.time ? `${formatTime12h(item.time)}${item.endTime ? ` – ${formatTime12h(item.endTime)}` : ""}` : "All day"}
          </div>
          <div className="text-white">{item.title}</div>
          <div className="text-[#A1A1AA] text-xs">{categoryLabel(item.category)}{item.createdByName ? ` · added by ${item.createdByName}` : ""}</div>
          {item.notes && <p className="text-[#D4D4D8] text-sm mt-1.5 whitespace-pre-line">{item.notes}</p>}
        </div>
        {canEdit && (
          <button onClick={onEdit} className="text-[#A1A1AA] hover:text-white p-1" aria-label="Edit event">
            <Pencil className="w-4 h-4" />
          </button>
        )}
      </div>
    </div>
  );
}

function TripRow({ item, merged, houseStops, museum, requests, open, onToggle, canOpenBookings }: {
  item: TripItem; merged: boolean; houseStops: number; museum: number; requests: number; open: boolean; onToggle: () => void; canOpenBookings: boolean;
}) {
  const isPickup = item.type === "pickup";
  const Icon = isPickup ? Plane : Truck;
  return (
    <div className="rounded-xl border border-white/8 bg-white/[0.03]">
      <button onClick={onToggle} className="w-full flex items-start gap-3 p-3 text-left">
        <span className={`w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 ${isPickup ? STYLE.pickup.card : STYLE.departure.card}`}>
          <Icon className="w-4 h-4" />
        </span>
        <div className="min-w-0 flex-1">
          {/* Both times, each with its label: leave Volt | at ATL */}
          <div className="flex flex-wrap items-end gap-x-3 gap-y-1 text-white font-semibold">
            <span className="flex flex-col">
              {item.leaveVolt.date < item.date && <span className="text-[11px] font-medium text-[#FCC300] leading-none mb-0.5">(Day before)</span>}
              <span>{formatTime12h(item.leaveVolt.time)} · Leave Volt</span>
            </span>
            <span className="text-[#52525B] font-normal" aria-hidden>|</span>
            <span className="flex flex-col">
              {item.atAtl.date > item.date && <span className="text-[11px] font-medium text-[#FCC300] leading-none mb-0.5">(Next day)</span>}
              <span>{formatTime12h(item.atAtl.time)} · {isPickup ? "Pick up at ATL" : "Drop off at ATL"}</span>
            </span>
          </div>
          <div className="text-[#A1A1AA] text-xs mt-0.5">
            {item.passengers}/{item.capacity} passengers · {vanLine(item)}
          </div>
          {(merged || houseStops > 0 || museum > 0 || requests > 0) && (
            <div className="flex flex-wrap gap-1.5 mt-1.5">
              {merged && <MergedTag />}
              {houseStops > 0 && <HouseTag count={houseStops} />}
              {museum > 0 && <MuseumTag count={museum} />}
              {requests > 0 && <SpecialRequestTag count={requests} />}
            </div>
          )}
        </div>
        <ChevronDown className={`w-4 h-4 text-[#A1A1AA] mt-1 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && <TripRiders item={item} canOpenBookings={canOpenBookings} />}
    </div>
  );
}

// Who's on the trip, their flight and exactly which ATL terminal — loaded
// when a trip is opened.
function TripRiders({ item, canOpenBookings }: { item: TripItem; canOpenBookings: boolean }) {
  const [rows, setRows] = useState<TripRiderBooking[] | null>(null);
  const [err, setErr] = useState("");

  useEffect(() => {
    let cancelled = false;
    // The server leaves out phone numbers for drivers (and addresses, unless it's their trip).
    fetch(`/api/trips/${item.id}/riders`, { cache: "no-store" })
      .then(async (res) => {
        const json = await res.json().catch(() => ({}));
        if (cancelled) return;
        if (!res.ok) setErr(json.error ?? "Couldn't load the riders.");
        else setRows(json.riders ?? []);
      })
      .catch(() => { if (!cancelled) setErr("Couldn't load the riders."); });
    return () => { cancelled = true; };
  }, [item.id]);

  if (err) return <p className="px-3 pb-3 text-red-400 text-sm">{err}</p>;
  if (!rows) return <div className="px-3 pb-3"><Loader2 className="w-4 h-4 text-[#FCC300] animate-spin" /></div>;

  // Every ATL pickup is at the Renaissance Hotel (2026-12-21); drop-offs go to the rider's terminal.
  const riders = rows.map((r) => ({ r, flight: r.flight, spot: item.type === "pickup" ? ATL_PICKUP.name : atlSpot(r.flight?.terminal) }));
  const spots = new Map<string, number>();
  for (const x of riders) {
    const k = x.spot ?? "Terminal not given";
    spots.set(k, (spots.get(k) ?? 0) + x.r.adults + x.r.children);
  }

  return (
    <div className="border-t border-white/8 px-3 py-3 space-y-3">
      {riders.length > 0 && (
        <div>
          <div className="text-[#A1A1AA] text-xs mb-1">{item.type === "pickup" ? "Pick up at" : "Drop off at"}</div>
          <div className="flex flex-wrap gap-1.5">
            {[...spots].map(([spot, n]) => (
              <span key={spot} className={`text-xs rounded-full px-2.5 py-1 ${spot === "Terminal not given" ? "bg-orange-500/15 text-orange-300" : "bg-white/8 text-white"}`}>
                {spot} · {n}
              </span>
            ))}
          </div>
        </div>
      )}
      <ul className="space-y-2">
        {riders.map(({ r, flight, spot }) => {
          const party = r.adults + r.children;
          return (
            <li key={r.reservationId} className="text-sm">
              <div className="flex items-baseline justify-between gap-2">
                {canOpenBookings
                  ? <Link href={`/dashboard/reservations/${r.reservationId}`} className="text-white font-medium hover:text-[#FCC300]">{r.name}</Link>
                  : <span className="text-white font-medium">{r.name}</span>}
                <span className="text-[#A1A1AA] text-xs flex-shrink-0">{party} seat{party !== 1 ? "s" : ""}</span>
              </div>
              <div className="text-[#A1A1AA] text-xs">
                {flight
                  ? `${flight.airline} ${flight.flightNumber} · ${item.type === "pickup" ? "lands" : "departs"} ${formatTime12h(flight.time)} · ${spot}`
                  : "No flight given"}
                {r.phone ? ` · ${r.phone}` : ""}
              </div>
              {r.notes && (
                <div className="mt-1 rounded-md border border-[#FCC300]/40 bg-[#FCC300]/10 px-2 py-1 text-xs text-[#FCC300] whitespace-pre-line">
                  <span className="font-semibold">Special Request:</span> {r.notes}
                </div>
              )}
              {r.museum && (
                <span className="mt-0.5 flex items-center gap-1 text-cyan-300 text-xs font-medium">
                  <Landmark className="w-3 h-3 flex-shrink-0" />{r.museum === "pickup" ? "Pick up at" : "Drop off at"} {MUSEUM.name}, {MUSEUM.street}
                </span>
              )}
              {([["House pickup", r.housePickup, r.pickupAddress], ["House drop-off", r.houseDropoff, r.dropoffAddress]] as const)
                .filter(([, on]) => on).map(([label, , a]) => a ? (
                <a key={label} href={`https://maps.google.com/?q=${encodeURIComponent(a)}`} target="_blank" rel="noreferrer"
                  className="mt-0.5 flex items-center gap-1 text-orange-300 hover:text-orange-200 text-xs font-medium">
                  <Home className="w-3 h-3 flex-shrink-0" />{label}: {a}
                </a>
              ) : (
                <span key={label} className="mt-0.5 flex items-center gap-1 text-orange-300 text-xs font-medium">
                  <Home className="w-3 h-3 flex-shrink-0" />{label}: address shows for the driver on this trip
                </span>
              ))}
            </li>
          );
        })}
        {riders.length === 0 && <li className="text-[#A1A1AA] text-sm">No active bookings on this trip.</li>}
      </ul>
      <Link href={`/dashboard/manifest?tripId=${item.id}`} className="inline-block text-[#FCC300] hover:text-[#FFD54A] text-sm font-medium">
        Open boarding list →
      </Link>
    </div>
  );
}
