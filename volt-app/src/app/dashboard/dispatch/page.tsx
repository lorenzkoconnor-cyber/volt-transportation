"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { useAuth } from "@/context/AuthContext";
import { formatTime12h, localDateString } from "@/lib/format";
import {
  Users, Truck, Clock, ChevronRight, CheckCircle2, AlertTriangle,
  Plus, Loader2, X, Trash2, Pencil, Lock, Sparkles, Crown,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import MergeBar from "@/components/admin/MergeBar";
import { countTrips, loadMerges, mergePartner, type TripMerge } from "@/lib/trip-merge";
import { addDays } from "@/lib/calendar";
import { TripRiders, TripWarnings, VanLive, boardedText, useDispatchLive } from "@/components/admin/TripLive";
import { liveRun, messageIssues, officeStatus, tripFinished } from "@/lib/dispatch-live";
import { easternInstant, type RunIssue, type RunRider, type RunTrip } from "@/lib/driver-run";
import type { RunPayload } from "@/lib/driver-runs-server";
import { VipCard, VipTripModal } from "@/components/admin/VipTrips";
import { fetchVipTrips, type VipTrip } from "@/lib/vip";
import { TripTime, HouseTag, MuseumTag } from "@/components/admin/TripTags";
import { fetchTripTags, type HouseStops } from "@/lib/house-stops";
import {
  driverOptions, joinRuns, runWindow, type DayChange, type DriverOption, type OtherRun, type RunWindow, type WeeklyWindow,
} from "@/lib/availability";
import { DriverList, DriverSelect } from "@/components/admin/DriverPicker";

const HALF_HOUR = /^([01]\d|2[0-3]):(00|30)$/;

function PrivateToggle({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-start gap-2 cursor-pointer">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="w-4 h-4 mt-0.5 accent-[#FCC300]" />
      <span className="text-white text-sm">
        Private van
        <span className="text-[#A1A1AA] text-xs block">One booking only — nobody else can be added.</span>
      </span>
    </label>
  );
}

const STATUS_MAP: Record<string, { label: string; class: string }> = {
  scheduled:   { label: "Scheduled",    class: "bg-blue-500/15 text-blue-400" },
  boarding:    { label: "Boarding",     class: "bg-yellow-500/15 text-yellow-400" },
  in_progress: { label: "In Progress",  class: "bg-[#FCC300]/15 text-[#FCC300]" },
  completed:   { label: "Completed",    class: "bg-green-500/15 text-green-400" },
  cancelled:   { label: "Cancelled",    class: "bg-red-500/15 text-red-400" },
};

/* eslint-disable @typescript-eslint/no-explicit-any */

export default function DispatchPage() {
  const supabase = createClient();
  const sb = supabase as any;
  const { isOwner, isManager, isDriver } = useAuth();
  // Office staff, managers and owners pick the driver and van; drivers just see it.
  const canAssign = !isDriver;
  // Adding and deleting departures, and changing their time, seats or privacy: owners & managers only.
  const canSchedule = isOwner || isManager;

  const [date, setDate] = useState(localDateString());
  const [deleteTrip, setDeleteTrip] = useState<any>(null);
  const [deleteError, setDeleteError] = useState("");
  const [trips, setTrips] = useState<any[]>([]);
  const [nearby, setNearby] = useState<any[]>([]);   // this day and the days either side, for merging
  const [merges, setMerges] = useState<TripMerge[]>([]);
  const [house, setHouse] = useState<Record<string, HouseStops>>({});
  const [vips, setVips] = useState<VipTrip[]>([]);
  const [vipModal, setVipModal] = useState<{ trip: VipTrip | null } | null>(null);
  const [routes, setRoutes] = useState<any[]>([]);
  const [vehicles, setVehicles] = useState<any[]>([]);
  const [drivers, setDrivers] = useState<any[]>([]);
  const [availWeekly, setAvailWeekly] = useState<WeeklyWindow[]>([]);
  const [availDays, setAvailDays] = useState<DayChange[]>([]);
  const [maxShiftHours, setMaxShiftHours] = useState(10);
  const [loading, setLoading] = useState(true);
  const [showEmpty, setShowEmpty] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  // Add-trip modal
  const [showAdd, setShowAdd] = useState(false);
  const [addRouteId, setAddRouteId] = useState("");
  const [addTime, setAddTime] = useState("08:00");
  const [addPrivate, setAddPrivate] = useState(false);

  // Edit-trip modal
  const [editTrip, setEditTrip] = useState<any>(null);
  const [editTime, setEditTime] = useState("08:00");
  const [editPrivate, setEditPrivate] = useState(false);
  const [editError, setEditError] = useState("");

  // Assign-vehicle modal
  const [assignTrip, setAssignTrip] = useState<any>(null);
  const [assignVehicleId, setAssignVehicleId] = useState("");
  const [assignDriverId, setAssignDriverId] = useState("");

  // quiet = background refresh: no spinner, and a failed refresh keeps what's on screen.
  const loadSeq = useRef(0);
  const busyLoading = useRef(false); // a background refresh never cuts in on a real load
  const load = useCallback(async (quiet = false) => {
    if (quiet && busyLoading.current) return;
    const seq = ++loadSeq.current;
    if (!quiet) { busyLoading.current = true; setLoading(true); }
    const [tripsRes, routesRes, vehiclesRes, driversRes, nearRes, weeklyRes, daysRes, settingsRes, vip] = await Promise.all([
      sb.from("trips")
        .select(
          "id, route_id, departure_date, departure_time, total_capacity, seats_booked, status, notes, is_custom, is_private, " +
          "route:routes(name, origin_key, duration_minutes), " +
          "trip_vehicles(id, vehicle_id, driver_id, vehicle:vehicles(name, capacity), driver:drivers(first_name, last_name))"
        )
        .eq("departure_date", date)
        .order("departure_time"),
      sb.from("routes").select("id, name, origin_key").eq("is_active", true),
      sb.from("vehicles").select("id, name, capacity, status").eq("status", "active"),
      sb.from("drivers").select("id, first_name, last_name, employee_id").eq("is_active", true),
      sb.from("trips")
        .select("id, departure_date, departure_time, seats_booked, status, route:routes(origin_key, duration_minutes), trip_vehicles(id, vehicle_id, driver_id)")
        .gte("departure_date", addDays(date, -1)).lte("departure_date", addDays(date, 1))
        .order("departure_date").order("departure_time"),
      // Who can drive (migration 045). Missing tables just mean nobody shows as available.
      sb.from("employee_availability").select("employee_id, weekday, start_time, end_time"),
      sb.from("employee_availability_days").select("employee_id, avail_date, kind, start_time, end_time")
        .gte("avail_date", addDays(date, -2)).lte("avail_date", addDays(date, 2)),
      sb.from("booking_settings").select("driver_max_shift_hours").maybeSingle(),
      fetchVipTrips(date, date),
    ]);
    const tripIds = (tripsRes.data ?? []).map((t: any) => t.id);
    const [newMerges, tags] = await Promise.all([loadMerges(sb, tripIds), fetchTripTags(tripIds)]);
    if (seq !== loadSeq.current) return; // a newer load (or another date) took over
    busyLoading.current = false;
    const failed = tripsRes.error ?? nearRes.error;
    if (failed) {
      if (!quiet) { setTrips([]); setNearby([]); setError(failed.message); }
      setLoading(false);
      return;
    }
    setTrips(tripsRes.data ?? []);
    setVips(vip.trips);
    if (vip.error && !quiet) setError(vip.error);
    setNearby(nearRes.data ?? []);
    setMerges(newMerges);
    setHouse(tags.house);
    setRoutes(routesRes.data ?? []);
    if (routesRes.data?.length && !addRouteId) setAddRouteId(routesRes.data[0].id);
    setVehicles(vehiclesRes.data ?? []);
    setDrivers(driversRes.data ?? []);
    setAvailWeekly(weeklyRes.data ?? []);
    setAvailDays(daysRes.data ?? []);
    setMaxShiftHours(settingsRes.data?.driver_max_shift_hours ?? 10);
    setLoading(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date]);

  useEffect(() => { load(); }, [load]); // eslint-disable-line react-hooks/set-state-in-effect

  // Auto-update, like the Calendar: realtime on trips and van/driver changes,
  // plus a poll (covers merges) and a refresh when the window comes back.
  const loadRef = useRef(load);
  useEffect(() => { loadRef.current = load; }, [load]);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const refresh = () => { if (document.visibilityState === "visible") loadRef.current(true); };
    const soon = () => { if (timer) clearTimeout(timer); timer = setTimeout(refresh, 400); };
    const channel = sb.channel("staff-dispatch")
      .on("postgres_changes", { event: "*", schema: "public", table: "trips" }, soon)
      .on("postgres_changes", { event: "*", schema: "public", table: "trip_vehicles" }, soon)
      .subscribe();
    const poll = setInterval(refresh, 30_000);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", soon);
    return () => {
      if (timer) clearTimeout(timer);
      clearInterval(poll);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", soon);
      sb.removeChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const visible = showEmpty ? trips : trips.filter((t) => t.seats_booked > 0 || (t.trip_vehicles ?? []).length > 0);

  // ── Live details on each card: riders, warnings, where the van is ──
  const isToday = date === localDateString();
  const { live, now: liveNow, error: liveError, reload: reloadLive } = useDispatchLive(date, canAssign, trips);
  const refreshLive = async () => { await Promise.all([load(true), reloadLive()]); };
  const [openDone, setOpenDone] = useState<Set<string>>(new Set()); // finished trips clicked open
  const toggleDone = (id: string) => setOpenDone((s) => { const n = new Set(s); if (!n.delete(id)) n.add(id); return n; });

  const withLive = (run: RunPayload) => ({ run, l: liveRun(run, live!.settings, run.driver ? live!.shifts[run.driver.id] ?? null : null, liveNow) });
  const liveOf = (dep: any) => {
    const riders: RunRider[] = live?.riders[dep.id] ?? [];
    const runs = (live?.runs ?? []).filter((r) => r.trip.id === dep.id).map(withLive);
    const trip: RunTrip = {
      kind: dep.route?.origin_key === "atl" ? "from_atl" : "to_atl",
      departureAt: easternInstant(dep.departure_date, dep.departure_time.slice(0, 5)), routeMinutes: dep.route?.duration_minutes ?? 120,
    };
    const finished = tripFinished(dep.status, trip, runs.map((r) => r.l.d), liveNow || Date.parse(trip.departureAt));
    const issues = new Map<string, RunIssue>();
    if (isToday && live && dep.status !== "cancelled" && !finished) {
      for (const { run, l } of runs) {
        for (const i of l.issues) {
          // Rider updates are the same on every van; van problems name the van when there are two.
          const riderNote = /^(cant|delayed|bags|no_shows)/.test(i.key);
          const key = riderNote ? i.key : `${i.key}:${run.tripVehicleId}`;
          issues.set(key, { ...i, key, text: !riderNote && runs.length > 1 ? `${run.vehicle?.name ?? "Van"}: ${i.text}` : i.text });
        }
      }
      for (const i of messageIssues(riders, liveNow)) issues.set(i.key, i);
    }
    return { riders, runs, issues: [...issues.values()], finished };
  };
  // Finished trips go to the bottom, shrunk to one line.
  const ordered = [...visible.filter((t) => !liveOf(t).finished), ...visible.filter((t) => liveOf(t).finished)];
  const otherDayRuns = isToday && live
    ? live.runs.filter((r) => r.trip.date !== date).map(withLive).filter(({ l }) => l.d.stage !== "completed") : [];

  const totalPassengers = trips.reduce((s, t) => s + t.seats_booked, 0);
  // A merged pair is one trip, and it's only completed once both halves are.
  const bookedTrips = countTrips(trips.filter((t) => t.seats_booked > 0).map((t) => t.id), merges);
  const completedTrips = countTrips(trips.filter((t) => {
    const other = nearby.find((x) => x.id === mergePartner(t.id, merges));
    return t.seats_booked > 0 && t.status === "completed" && (!other || other.seats_booked === 0 || other.status === "completed");
  }).map((t) => t.id), merges);

  // The same van on a merged trip's other half, so one change covers both.
  const partnerOf = (tripId: string) => nearby.find((x) => x.id === mergePartner(tripId, merges)) ?? null;
  const partnerVan = (assignmentId: string) => {
    const t = trips.find((x) => (x.trip_vehicles ?? []).some((a: any) => a.id === assignmentId));
    const mine = t?.trip_vehicles.find((a: any) => a.id === assignmentId);
    return mine ? (partnerOf(t.id)?.trip_vehicles ?? []).find((a: any) => a.vehicle_id === mine.vehicle_id) ?? null : null;
  };

  // ── Who's free to drive each run ──
  // A run is leave Volt → back at Volt; a merged pair is one run for one driver.
  const tripRun = (t: any): RunWindow | null =>
    t?.route ? runWindow(t.route.origin_key, t.departure_date, t.departure_time, t.route.duration_minutes ?? 120) : null;
  const fullRun = (t: any): RunWindow | null => {
    const mine = tripRun(t);
    const other = tripRun(partnerOf(t.id));
    return mine && other ? joinRuns(mine, other) : mine;
  };
  const driverChoices = (t: any): DriverOption[] => {
    const run = fullRun(t);
    if (!run) return drivers.map((d) => ({ id: d.id, name: `${d.first_name} ${d.last_name}`, available: false, reason: "Run time unknown", warning: null, hours: "—" }));
    const skip = new Set([t.id, mergePartner(t.id, merges)]);
    const others: OtherRun[] = [];
    for (const n of nearby) {
      if (skip.has(n.id) || n.status === "cancelled") continue;
      const r = tripRun(n);
      if (!r) continue;
      for (const a of n.trip_vehicles ?? []) if (a.driver_id) others.push({ driverId: a.driver_id, ...r });
    }
    return driverOptions(run, drivers, availWeekly, availDays, others, maxShiftHours);
  };

  // ── Seats ── the assigned vehicles' capacities added up (null: none assigned yet).
  const vehicleSeats = (t: any): number | null => {
    const vans = t?.trip_vehicles ?? [];
    return vans.length ? vans.reduce((n: number, a: any) => n + (a.vehicle?.capacity ?? 0), 0) : null;
  };
  const picked = vehicles.find((v) => v.id === assignVehicleId);
  const assignSeats = assignTrip && picked ? (vehicleSeats(assignTrip) ?? 0) + picked.capacity : null;

  const addTrip = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!HALF_HOUR.test(addTime)) { setError("Departures leave on the hour or half hour (e.g. 3:00 or 3:30)."); return; }
    setBusy(true);
    const { error: err } = await sb.from("trips").insert({
      route_id: addRouteId,
      departure_date: date,
      departure_time: addTime,
      seats_booked: 0,
      status: "scheduled",
      is_private: addPrivate,
    });
    if (err) setError(err.code === "23505" ? "There's already a departure at that time." : err.message);
    else { setShowAdd(false); await load(); }
    setBusy(false);
  };

  const updateTripStatus = async (tripId: string, status: string) => {
    setBusy(true);
    setError("");
    const { error: err } = await sb.from("trips").update({ status }).eq("id", tripId);
    if (err) setError(err.message);
    else await load();
    setBusy(false);
  };

  const openEdit = (trip: any) => {
    setEditTrip(trip);
    setEditTime(trip.departure_time.slice(0, 5));
    setEditPrivate(!!trip.is_private);
    setEditError("");
  };

  const saveEditTrip = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTrip) return;
    if (!HALF_HOUR.test(editTime)) {
      setEditError("Departures leave on the hour or half hour (e.g. 3:00 or 3:30).");
      return;
    }
    if (editPrivate && !editTrip.is_private && editTrip.seats_booked > 0) {
      setEditError("Riders are already booked on this departure, so it can't be made private.");
      return;
    }
    setBusy(true);
    setEditError("");
    const { error: err } = await sb
      .from("trips")
      .update({ departure_time: editTime, is_private: editPrivate })
      .eq("id", editTrip.id);
    if (err) setEditError(err.message);
    else { setEditTrip(null); await load(); }
    setBusy(false);
  };

  const confirmDeleteTrip = async () => {
    if (!deleteTrip) return;
    setBusy(true);
    setDeleteError("");
    // reservations.trip_id -> trips is ON DELETE RESTRICT, so a departure with
    // bookings can't be deleted. trip_vehicles cascade away automatically.
    const { error: err } = await sb.from("trips").delete().eq("id", deleteTrip.id);
    if (err) {
      const hasBookings = err.message.includes("foreign key") || err.code === "23503";
      setDeleteError(hasBookings
        ? "This departure has bookings. Cancel or move those reservations first, then delete it."
        : err.message.includes("row-level security")
        ? "Only an owner or manager can delete departures."
        : err.message);
      setBusy(false);
      return;
    }
    setDeleteTrip(null);
    setBusy(false);
    await load();
  };

  const assignVehicle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignTrip || !assignVehicleId) return;
    setBusy(true);
    setError("");
    const { error: err } = await sb.from("trip_vehicles").insert({
      trip_id: assignTrip.id,
      vehicle_id: assignVehicleId,
      driver_id: assignDriverId || null,
    });
    if (err) setError(err.message.includes("duplicate") ? "That vehicle is already assigned to this trip." : err.message);
    else {
      // Merged and the other half has no van yet: it's the same van.
      const other = partnerOf(assignTrip.id);
      let otherErr: any = null;
      if (other && !(other.trip_vehicles ?? []).length) {
        ({ error: otherErr } = await sb.from("trip_vehicles").insert({ trip_id: other.id, vehicle_id: assignVehicleId, driver_id: assignDriverId || null }));
      }
      setAssignTrip(null);
      await load();
      if (otherErr) setError("Saved here, but not on the merged trip. Assign the van there too.");
    }
    setBusy(false);
  };

  const removeAssignment = async (assignmentId: string) => {
    setBusy(true);
    const ids = [assignmentId];
    const twin = partnerVan(assignmentId);
    if (twin) {
      // Take it off the merged half too, unless the driver has already worked it.
      const { data: ev, error: evErr } = await sb.from("trip_run_events").select("id").eq("trip_vehicle_id", twin.id).limit(1);
      if (!evErr && !ev?.length) ids.push(twin.id);
    }
    const { error: err } = await sb.from("trip_vehicles").delete().in("id", ids);
    if (err) setError(err.message);
    else await load();
    setBusy(false);
  };

  const changeAssignmentDriver = async (assignmentId: string, driverId: string) => {
    setBusy(true);
    const { error: err } = await sb.from("trip_vehicles").update({ driver_id: driverId || null })
      .in("id", [assignmentId, partnerVan(assignmentId)?.id].filter(Boolean));
    if (err) setError(err.message);
    else await load();
    setBusy(false);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">Dispatch</h1>
          <p className="text-[#A1A1AA] text-sm mt-0.5">
            {loading ? "Loading…" : `${totalPassengers} passengers · ${completedTrips}/${bookedTrips || trips.length} trips completed`}
          </p>
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="h-9 rounded-lg bg-white/5 border border-white/10 text-white px-3 text-sm focus:outline-none focus:border-[#FCC300] [color-scheme:dark]"
          />
          <label className="flex items-center gap-2 text-sm text-[#A1A1AA] cursor-pointer">
            <input
              type="checkbox"
              checked={showEmpty}
              onChange={(e) => setShowEmpty(e.target.checked)}
              className="w-4 h-4 accent-[#FCC300]"
            />
            Show empty departures
          </label>
          {isOwner && (
            <Button size="sm" onClick={() => setVipModal({ trip: null })} className="bg-[#7E22CE] hover:bg-[#9333EA] text-white font-semibold">
              <Crown className="w-4 h-4 mr-1" /> Add VIP Trip
            </Button>
          )}
          {canSchedule && (
            <Button variant="outline" size="sm" onClick={() => { setAddPrivate(false); setShowAdd(true); }}
              className="border-white/15 text-white hover:bg-white/5">
              <Plus className="w-4 h-4 mr-1" /> Add Trip
            </Button>
          )}
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-2 bg-red-500/10 border border-red-500/20 rounded-xl px-4 py-3">
          <AlertTriangle className="w-4 h-4 text-red-400 flex-shrink-0 mt-0.5" />
          <p className="text-red-400 text-sm">{error}</p>
        </div>
      )}

      {liveError && <p className="text-yellow-300 text-sm">{liveError}</p>}

      {/* Vans out on another day's trip: last night's late pickup, or a 12 AM one leaving tonight */}
      {!loading && otherDayRuns.map(({ run, l }) => (
        <div key={run.tripVehicleId} className="glass rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-white/8">
            <div className="flex items-baseline gap-3 flex-wrap">
              <TripTime trip={{ departure_date: run.trip.date, departure_time: run.trip.time, route: { origin_key: run.trip.kind === "from_atl" ? "atl" : "columbus", duration_minutes: run.trip.routeMinutes } }}
                merged={!!run.trip.merge} className="text-white font-bold text-lg" subClassName="text-sm" />
              <span className="text-sky-300 text-sm">{run.trip.date < date ? "Yesterday's trip, still out" : "Tomorrow's trip, leaves tonight"}</span>
            </div>
            <div className="text-[#A1A1AA] text-xs mt-1">{run.driver?.name ?? "No driver"} · {run.vehicle?.name ?? "No van"} · {boardedText(run.riders)}</div>
          </div>
          <TripWarnings issues={[...l.issues, ...messageIssues(run.riders, liveNow)]} />
          <TripRiders riders={run.riders} replyRun={run.tripVehicleId} driverName={run.driver?.firstName ?? null} now={liveNow} onChanged={refreshLive} />
          <div className="pt-3"><VanLive run={run} live={l} onChanged={refreshLive} /></div>
        </div>
      ))}

      {/* VIP Suburban trips */}
      {!loading && vips.length > 0 && (
        <div className="space-y-3">
          {vips.map((v) => <VipCard key={v.id} trip={v} onEdit={isOwner ? () => setVipModal({ trip: v }) : undefined} />)}
        </div>
      )}
      {vipModal && (
        <VipTripModal trip={vipModal.trip} defaultDate={date}
          onClose={() => setVipModal(null)} onSaved={() => { setVipModal(null); load(); }} />
      )}

      {/* Dispatch cards */}
      {loading ? (
        <div className="glass rounded-2xl p-16 flex justify-center">
          <Loader2 className="w-8 h-8 text-[#FCC300] animate-spin" />
        </div>
      ) : visible.length === 0 ? (
        <div className="glass rounded-2xl p-12 text-center">
          <Truck className="w-10 h-10 text-[#A1A1AA] mx-auto mb-3" />
          <p className="text-white font-medium mb-1">
            {trips.length === 0 ? "No departures scheduled for this date" : "No booked departures for this date"}
          </p>
          <p className="text-[#A1A1AA] text-sm">
            {trips.length === 0
              ? canSchedule ? "Use “Add Trip” to schedule one." : "Ask an owner or manager to add one."
              : "Check “Show empty departures” to see all scheduled slots."}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {ordered.map((dep, i) => {
            const statusInfo = STATUS_MAP[dep.status] ?? STATUS_MAP.scheduled;
            const assignments = dep.trip_vehicles ?? [];
            const hasNoDriver = assignments.some((a: any) => !a.driver) ||
              (dep.seats_booked > 0 && assignments.length === 0);

            const { riders, runs, issues, finished } = liveOf(dep);
            const firstFinished = finished && (i === 0 || !liveOf(ordered[i - 1]).finished);
            const heading = firstFinished && <h2 className="text-[#A1A1AA] text-sm font-medium pt-2">Finished</h2>;

            if (finished && !openDone.has(dep.id)) {
              return (
                <div key={dep.id} className="space-y-4">
                  {heading}
                  <button type="button" aria-expanded={false} onClick={() => toggleDone(dep.id)}
                    className="w-full glass rounded-xl px-5 py-2.5 flex items-center gap-x-3 gap-y-1 flex-wrap text-left text-sm hover:bg-white/5">
                    <CheckCircle2 className="w-4 h-4 text-green-400 shrink-0" />
                    <TripTime trip={dep} merged className="text-white font-medium" />
                    <span className="text-[#A1A1AA] text-xs">
                      {[
                        assignments.map((a: any) => `${a.driver ? `${a.driver.first_name} ${a.driver.last_name}` : "No driver"}, ${a.vehicle?.name ?? "no van"}`).join(" + "),
                        riders.length ? boardedText(riders) : `${dep.seats_booked} booked`,
                        ...(isToday ? runs.filter(({ l }) => l.d.stage === "heading_home").map(({ l }) => officeStatus(l.d, l.pos)) : []),
                      ].filter(Boolean).join(" · ")}
                    </span>
                    <ChevronRight className="w-4 h-4 text-[#A1A1AA] ml-auto shrink-0" />
                  </button>
                </div>
              );
            }

            return (
              <div key={dep.id} className="space-y-4">
              {heading}
              <div className="glass rounded-2xl overflow-hidden">
                {/* Trip header */}
                <div className="flex items-center justify-between p-5 border-b border-white/8 flex-wrap gap-3">
                  <div className="flex items-center gap-4">
                    <div className="w-10 h-10 rounded-xl bg-[#FCC300]/15 flex items-center justify-center flex-shrink-0">
                      <Clock className="w-5 h-5 text-[#FCC300]" />
                    </div>
                    <div>
                      <div className="flex items-center gap-3 flex-wrap">
                        <TripTime trip={dep} merged={!!mergePartner(dep.id, merges)} className="text-white font-bold text-lg" subClassName="text-sm" />
                        <span className="text-[#A1A1AA] text-sm">{dep.route?.name}</span>
                        <HouseTag count={(house[dep.id]?.pickups ?? 0) + (house[dep.id]?.dropoffs ?? 0)} />
                        <MuseumTag count={house[dep.id]?.museum ?? 0} />
                        {dep.is_custom && (
                          <span className="flex items-center gap-1 text-[10px] uppercase tracking-wide text-sky-300 bg-sky-400/10 px-1.5 py-0.5 rounded"
                            title="Off the regular schedule — not shown on the website">
                            <Sparkles className="w-2.5 h-2.5" /> Custom
                          </span>
                        )}
                        {dep.is_private && (
                          <span className="flex items-center gap-1 text-[10px] uppercase tracking-wide text-fuchsia-300 bg-fuchsia-400/10 px-1.5 py-0.5 rounded"
                            title="Private van — one booking only, not shown on the website">
                            <Lock className="w-2.5 h-2.5" /> Private
                          </span>
                        )}
                        {hasNoDriver && dep.status !== "cancelled" && (
                          <span className="flex items-center gap-1 text-yellow-400 text-xs">
                            <AlertTriangle className="w-3 h-3" /> {assignments.length === 0 ? "No vehicle assigned" : "No driver assigned"}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-3 mt-1 text-[#A1A1AA] text-xs flex-wrap">
                        <span className="flex items-center gap-1"><Users className="w-3 h-3" />{dep.seats_booked}/{dep.total_capacity} seats</span>
                        <span className="flex items-center gap-1"><Truck className="w-3 h-3" />{assignments.length} vehicle{assignments.length !== 1 ? "s" : ""}</span>
                        {riders.length > 0 && date <= localDateString() && <span>{boardedText(riders)}</span>}
                        {finished && <button type="button" onClick={() => toggleDone(dep.id)} className="text-[#FCC300] hover:underline">Shrink</button>}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 flex-shrink-0 flex-wrap">
                    {/* Edit trip (owners & managers) */}
                    {canSchedule && (
                      <button
                        onClick={() => openEdit(dep)}
                        disabled={busy}
                        title="Edit time / private"
                        className="w-7 h-7 rounded-lg flex items-center justify-center text-[#A1A1AA] hover:text-white hover:bg-white/10 transition-colors"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {/* Delete trip (owners & managers) */}
                    {canSchedule && (
                      <button
                        onClick={() => { setDeleteTrip(dep); setDeleteError(""); }}
                        disabled={busy}
                        title="Delete departure"
                        className="w-7 h-7 rounded-lg flex items-center justify-center text-[#A1A1AA] hover:text-red-400 hover:bg-red-500/10 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {/* Status selector */}
                    <select
                      value={dep.status}
                      disabled={busy}
                      onChange={(e) => updateTripStatus(dep.id, e.target.value)}
                      className={`text-xs font-medium rounded-full px-2.5 py-1.5 border-0 focus:outline-none cursor-pointer ${statusInfo.class} bg-transparent`}
                      style={{ backgroundColor: "rgba(255,255,255,0.03)" }}
                    >
                      {Object.entries(STATUS_MAP).map(([key, info]) => (
                        <option key={key} value={key} className="bg-[#171717] text-white">{info.label}</option>
                      ))}
                    </select>
                    {dep.seats_booked > 0 && (
                      <Link href={`/dashboard/manifest?tripId=${dep.id}`}>
                        <span className="flex items-center gap-1 text-[#FCC300] hover:text-[#FFD54A] text-xs font-medium transition-colors cursor-pointer">
                          Boarding List <ChevronRight className="w-3.5 h-3.5" />
                        </span>
                      </Link>
                    )}
                  </div>
                </div>

                <MergeBar trip={dep} nearby={nearby} merges={merges} canMerge={canAssign && date >= localDateString()} onChanged={() => load(true)} />

                <TripWarnings issues={issues} />
                {vehicleSeats(dep) !== null && dep.seats_booked > vehicleSeats(dep)! && dep.status !== "cancelled" && !finished && (
                  <p className="flex items-center gap-1.5 px-5 py-2.5 text-red-400 text-xs bg-red-500/10">
                    <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0" />
                    {dep.seats_booked} riders booked but only {vehicleSeats(dep)} seats. Assign a bigger vehicle or add another.
                  </p>
                )}
                <TripRiders riders={riders} replyRun={assignments[0]?.id ?? null} driverName={assignments[0]?.driver?.first_name ?? null} now={liveNow} onChanged={refreshLive} />

                {/* Vehicle assignments */}
                {assignments.length > 0 ? (
                  <div className="divide-y divide-white/5">
                    {assignments.map((a: any, vIdx: number) => (
                      <div key={a.id}>
                      <div className="flex items-center justify-between px-5 py-3 flex-wrap gap-2">
                        <div className="flex items-center gap-3">
                          <span className="text-[#A1A1AA] text-xs w-16">Vehicle {vIdx + 1}</span>
                          <span className="text-white text-sm font-medium">{a.vehicle?.name ?? "—"}</span>
                          {canAssign ? (
                            <DriverSelect value={a.driver_id ?? ""} options={driverChoices(dep)} disabled={busy}
                              onChange={(id) => changeAssignmentDriver(a.id, id)} />
                          ) : (
                            <span className="text-[#A1A1AA] text-xs">
                              {a.driver ? `${a.driver.first_name} ${a.driver.last_name}` : "No driver"}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-3">
                          <div className="flex items-center gap-2">
                            <div className="w-24 h-1.5 rounded-full bg-white/10 overflow-hidden">
                              <div
                                className={`h-full rounded-full ${dep.seats_booked >= dep.total_capacity ? "bg-red-400" : "bg-[#FCC300]"}`}
                                style={{ width: `${Math.min(100, (dep.seats_booked / dep.total_capacity) * 100)}%` }}
                              />
                            </div>
                            <span className={`text-xs ${dep.seats_booked >= dep.total_capacity ? "text-red-400" : "text-[#A1A1AA]"}`}>
                              {dep.seats_booked}/{dep.total_capacity}
                            </span>
                          </div>
                          {canAssign && <button
                            onClick={() => removeAssignment(a.id)}
                            disabled={busy}
                            className="text-[#A1A1AA] hover:text-red-400 transition-colors"
                            title="Remove vehicle"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>}
                        </div>
                      </div>
                      {isToday && runs.filter(({ run }) => run.tripVehicleId === a.id).map(({ run, l }) => (
                        <VanLive key={run.tripVehicleId} run={run} live={l} onChanged={refreshLive} />
                      ))}
                      </div>
                    ))}
                    {canAssign && <div className="px-5 py-2.5">
                      <button
                        onClick={() => { setAssignTrip(dep); setAssignVehicleId(vehicles[0]?.id ?? ""); setAssignDriverId(""); }}
                        className="flex items-center gap-1 text-[#FCC300] hover:text-[#FFD54A] text-xs font-medium transition-colors"
                      >
                        <Plus className="w-3.5 h-3.5" /> Add another vehicle
                      </button>
                    </div>}
                  </div>
                ) : (
                  <div className="px-5 py-3 flex items-center justify-between">
                    <span className="text-[#A1A1AA] text-sm italic">
                      {dep.seats_booked > 0 ? `${dep.seats_booked} passengers · No vehicle assigned` : "No passengers booked · No vehicles assigned"}
                    </span>
                    {canAssign && <Button variant="ghost" size="sm" disabled={busy}
                      onClick={() => { setAssignTrip(dep); setAssignVehicleId(vehicles[0]?.id ?? ""); setAssignDriverId(""); }}
                      className="text-[#FCC300] hover:text-[#FFD54A] hover:bg-[#FCC300]/10 text-xs">
                      Assign Vehicle
                    </Button>}
                  </div>
                )}
              </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add Trip modal */}
      {showAdd && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={() => setShowAdd(false)} />
          <div className="relative w-full max-w-sm glass rounded-2xl p-7 border border-white/10 shadow-2xl">
            <div className="flex items-center justify-between mb-6">
              <div>
                <h2 className="text-white font-bold text-lg">Add Trip</h2>
                <p className="text-[#A1A1AA] text-xs mt-0.5">{date}</p>
              </div>
              <button onClick={() => setShowAdd(false)} className="text-[#A1A1AA] hover:text-white transition-colors">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={addTrip} className="space-y-4">
              <div>
                <Label className="text-[#A1A1AA] text-xs mb-1.5 block">Route *</Label>
                <select value={addRouteId} onChange={(e) => setAddRouteId(e.target.value)}
                  className="w-full h-10 bg-white/5 border border-white/10 text-white rounded-xl px-3 text-sm focus:outline-none focus:border-[#FCC300]">
                  {routes.map((r) => (
                    <option key={r.id} value={r.id} className="bg-[#171717]">{r.name}</option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label className="text-[#A1A1AA] text-xs mb-1.5 block">
                    {routes.find((r) => r.id === addRouteId)?.origin_key === "atl" ? "ATL Pickup Time *" : "Leave Volt Time *"}
                  </Label>
                  <input type="time" required step={1800} value={addTime} onChange={(e) => setAddTime(e.target.value)}
                    className="w-full h-10 rounded-xl bg-white/5 border border-white/10 text-white px-3 text-sm focus:outline-none focus:border-[#FCC300] [color-scheme:dark]" />
                </div>
                <div>
                  <Label className="text-[#A1A1AA] text-xs mb-1.5 block">Seats</Label>
                  <p className="text-white text-sm leading-tight pt-1">Set by the vehicle you assign</p>
                </div>
              </div>
              <PrivateToggle checked={addPrivate} onChange={setAddPrivate} />
              <p className="text-[#A1A1AA] text-xs">
                Any half hour works. Times off the every-2-hours schedule are custom departures: staff can book them,
                but they never show on the website. Private departures don't either.
              </p>
              <Button type="submit" disabled={busy}
                className="w-full bg-[#FCC300] hover:bg-[#FFD54A] text-[#0A0A0A] font-semibold h-11 rounded-xl disabled:opacity-60">
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <><Plus className="w-4 h-4 mr-1.5" />Add Trip</>}
              </Button>
            </form>
          </div>
        </div>
      )}

      {/* Edit Trip modal */}
      {editTrip && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={() => setEditTrip(null)} />
          <div className="relative w-full max-w-sm glass rounded-2xl p-7 border border-white/10 shadow-2xl">
            <div className="flex items-center justify-between mb-6">
              <div>
                <h2 className="text-white font-bold text-lg">Edit Trip</h2>
                <p className="text-[#A1A1AA] text-xs mt-0.5">{editTrip.route?.name} · {date}</p>
              </div>
              <button onClick={() => setEditTrip(null)} className="text-[#A1A1AA] hover:text-white transition-colors">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={saveEditTrip} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label className="text-[#A1A1AA] text-xs mb-1.5 block">
                    {editTrip.route?.origin_key === "atl" ? "ATL Pickup Time *" : "Leave Volt Time *"}
                  </Label>
                  <input type="time" required step={1800} value={editTime} onChange={(e) => setEditTime(e.target.value)}
                    className="w-full h-10 rounded-xl bg-white/5 border border-white/10 text-white px-3 text-sm focus:outline-none focus:border-[#FCC300] [color-scheme:dark]" />
                </div>
                <div>
                  <Label className="text-[#A1A1AA] text-xs mb-1.5 block">Seats</Label>
                  <p className="text-white text-sm leading-tight pt-1">{editTrip.total_capacity} <span className="text-[#A1A1AA] text-xs">{(editTrip.trip_vehicles ?? []).length ? "from the assigned vehicle" : "until a vehicle is assigned"}</span></p>
                </div>
              </div>
              <PrivateToggle checked={editPrivate} onChange={setEditPrivate} />
              <p className="text-[#A1A1AA] text-xs">
                Any half hour works. Times off the every-2-hours schedule are custom departures: staff can book them,
                but they never show on the website. Private departures don't either.
              </p>
              {editTrip.seats_booked > 0 && (
                <p className="text-[#A1A1AA] text-xs">{editTrip.seats_booked} seat{editTrip.seats_booked !== 1 ? "s" : ""} already booked on this trip.</p>
              )}
              {editError && <p className="text-red-400 text-xs bg-red-500/10 rounded-lg px-3 py-2">{editError}</p>}
              <Button type="submit" disabled={busy}
                className="w-full bg-[#FCC300] hover:bg-[#FFD54A] text-[#0A0A0A] font-semibold h-11 rounded-xl disabled:opacity-60">
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : "Save Changes"}
              </Button>
            </form>
          </div>
        </div>
      )}

      {/* Delete Trip confirmation modal */}
      {deleteTrip && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={() => setDeleteTrip(null)} />
          <div className="relative w-full max-w-sm glass rounded-2xl p-7 border border-white/10 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-white font-bold text-lg">Delete Departure</h2>
              <button onClick={() => setDeleteTrip(null)} className="text-[#A1A1AA] hover:text-white transition-colors">
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-[#A1A1AA] text-sm mb-2">
              Delete the <span className="text-white font-medium">{formatTime12h(deleteTrip.departure_time)}</span>{" "}
              {deleteTrip.route?.name} departure on {date}?
            </p>
            {deleteTrip.seats_booked > 0 ? (
              <p className="text-yellow-400/90 text-xs bg-yellow-500/10 rounded-lg px-3 py-2 mb-4">
                This departure has {deleteTrip.seats_booked} booked seat{deleteTrip.seats_booked !== 1 ? "s" : ""}.
                You&apos;ll need to cancel those reservations first — deletion will be blocked otherwise.
              </p>
            ) : (
              <p className="text-[#A1A1AA] text-xs mb-4">This can&apos;t be undone.</p>
            )}
            {deleteError && (
              <p className="text-red-400 text-xs bg-red-500/10 rounded-lg px-3 py-2 mb-4">{deleteError}</p>
            )}
            <div className="flex gap-2">
              <Button disabled={busy} onClick={confirmDeleteTrip}
                className="flex-1 bg-red-500 hover:bg-red-600 text-white font-semibold h-10 rounded-lg text-sm">
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <><Trash2 className="w-4 h-4 mr-1.5" />Delete Departure</>}
              </Button>
              <Button variant="outline" onClick={() => setDeleteTrip(null)}
                className="flex-1 border-white/15 text-white hover:bg-white/5 h-10 rounded-lg text-sm">
                Cancel
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Assign Vehicle modal */}
      {assignTrip && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={() => setAssignTrip(null)} />
          <div className="relative w-full max-w-md glass rounded-2xl p-7 border border-white/10 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-6">
              <div>
                <h2 className="text-white font-bold text-lg">Assign Vehicle</h2>
                <p className="text-[#A1A1AA] text-xs mt-0.5">
                  <TripTime trip={assignTrip} /> · {assignTrip.route?.name}
                </p>
              </div>
              <button onClick={() => setAssignTrip(null)} className="text-[#A1A1AA] hover:text-white transition-colors">
                <X className="w-5 h-5" />
              </button>
            </div>
            {vehicles.length === 0 ? (
              <p className="text-[#A1A1AA] text-sm">
                No active vehicles. Add one on the{" "}
                <Link href="/dashboard/vehicles" className="text-[#FCC300] hover:underline">Vehicles</Link> page first.
              </p>
            ) : (
              <form onSubmit={assignVehicle} className="space-y-4">
                <div>
                  <Label className="text-[#A1A1AA] text-xs mb-1.5 block">Vehicle *</Label>
                  <select value={assignVehicleId} onChange={(e) => setAssignVehicleId(e.target.value)}
                    className="w-full h-10 bg-white/5 border border-white/10 text-white rounded-xl px-3 text-sm focus:outline-none focus:border-[#FCC300]">
                    {vehicles.map((v) => (
                      <option key={v.id} value={v.id} className="bg-[#171717]">
                        {v.name} ({v.capacity} seats)
                      </option>
                    ))}
                  </select>
                  {assignSeats !== null && assignSeats < assignTrip.seats_booked ? (
                    <p className="text-red-400 text-xs mt-1.5">
                      Too small: {assignTrip.seats_booked} seats are booked and this makes {assignSeats}.
                    </p>
                  ) : assignSeats !== null && (
                    <p className="text-[#A1A1AA] text-xs mt-1.5">This trip will have {assignSeats} seats ({assignTrip.seats_booked} booked).</p>
                  )}
                </div>
                <div>
                  <Label className="text-[#A1A1AA] text-xs mb-1.5 block">Driver</Label>
                  <div className="max-h-[45vh] overflow-y-auto pr-1">
                    <DriverList value={assignDriverId} options={driverChoices(assignTrip)} onChange={setAssignDriverId} />
                  </div>
                  {drivers.length === 0 && (
                    <p className="text-[#A1A1AA] text-xs mt-1.5">
                      No drivers yet — add them on the{" "}
                      <Link href="/dashboard/drivers" className="text-[#FCC300] hover:underline">Drivers</Link> page.
                    </p>
                  )}
                </div>
                <Button type="submit" disabled={busy}
                  className="w-full bg-[#FCC300] hover:bg-[#FFD54A] text-[#0A0A0A] font-semibold h-11 rounded-xl disabled:opacity-60">
                  {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <><CheckCircle2 className="w-4 h-4 mr-1.5" />Assign</>}
                </Button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
