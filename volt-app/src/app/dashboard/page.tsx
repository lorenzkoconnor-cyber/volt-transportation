"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { canViewFinancials, canViewRevenue, canAccessRoute } from "@/lib/permissions";
import { useDashboardRole } from "@/lib/useDashboardRole";
import { createClient } from "@/lib/supabase/client";
import { formatCents, formatDateShort, localDateString } from "@/lib/format";
import StatCard from "@/components/admin/StatCard";
import {
  Users, DollarSign, Truck, CalendarDays,
  ArrowRight, Clock, MapPin, CheckCircle2, AlertCircle, Loader2, Banknote,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { countTrips, loadMerges, mergePartner } from "@/lib/trip-merge";
import { TripTime, HouseTag, MergedTag, MuseumTag } from "@/components/admin/TripTags";
import { fetchTripTags } from "@/lib/house-stops";

/* eslint-disable @typescript-eslint/no-explicit-any */

// Today's Trip Revenue / Passengers cards open the reservations on today's trips.
const TODAY_RESERVATIONS = "/dashboard/reservations?day=today";

interface DashTrip {
  id: string;
  trip: any;           // for <TripTime>
  houseStops: number;
  museum: number;
  merged: boolean;
  route: string;
  passengers: number;
  capacity: number;
  vehicles: number;
  driver: string;
  status: string;
}

interface DashReservation {
  id: string;
  name: string;
  route: string;
  date: string;
  trip: any;
  housePickup: boolean;
  houseDropoff: boolean;
  total: string;
  status: string;
  paymentStatus: string | null;
}

export default function AdminDashboardPage() {
  const { employee, loading: authLoading } = useAuth();
  const role = useDashboardRole();
  const router = useRouter();
  // Drivers start on their own trips.
  useEffect(() => { if (role === "driver") router.replace("/dashboard/my-trips"); }, [role, router]);
  const showMoney = canViewFinancials(role);      // a booking's total
  const showRevenue = canViewRevenue(role);       // the day's revenue (owners only)
  // Stat cards link to their detail page, but only for roles allowed to open it.
  const linkIfAllowed = (href: string) => (canAccessRoute(href.split("?")[0], role) ? href : undefined);
  const supabase = createClient();
  const today = new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });

  const [loading, setLoading] = useState(true);
  const [trips, setTrips] = useState<DashTrip[]>([]);
  const [recent, setRecent] = useState<DashReservation[]>([]);
  const [stats, setStats] = useState({
    revenueToday: 0,
    collectedToday: 0,
    paymentsToday: 0,
    passengersToday: 0,
    tripsToday: 0,
    activeVehicles: 0,
  });

  useEffect(() => {
    if (authLoading) return;

    const load = async () => {
      const todayStr = localDateString();
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const sb = supabase as any;

      const midnight = new Date();
      midnight.setHours(0, 0, 0, 0);
      const since = midnight.toISOString();

      const [tripsRes, resvRes, recentRes, vehiclesRes, paidRes] = await Promise.all([
        // Today's trips with any bookings + their vehicle/driver assignments
        sb.from("trips")
          .select(
            "id, departure_date, departure_time, total_capacity, seats_booked, status, " +
            "route:routes(name, origin_key, duration_minutes), " +
            "trip_vehicles(vehicle:vehicles(name), driver:drivers(first_name, last_name))"
          )
          .eq("departure_date", todayStr)
          .gt("seats_booked", 0)
          .order("departure_time"),
        // Today's revenue + passengers (reservations on today's trips)
        sb.from("reservations")
          .select("total_cents, adults, children, status, trip:trips!reservations_trip_id_fkey!inner(departure_date)")
          .eq("trip.departure_date", todayStr)
          .neq("status", "cancelled"),
        // Latest bookings
        sb.from("reservations")
          .select(
            "id, status, total_cents, created_at, pickup_address, dropoff_address, " +
            "customer:customers(first_name, last_name), " +
            "trip:trips!reservations_trip_id_fkey(departure_date, departure_time, route:routes(name, origin_key, duration_minutes)), " +
            "payments(status)"
          )
          .is("deleted_at", null)
          .order("created_at", { ascending: false })
          .limit(5),
        sb.from("vehicles").select("id").eq("status", "active"),
        // Collected today: payments taken today, whatever the trip date.
        // captured_at is when the money came in; cash rows may only have created_at.
        sb.from("payments")
          .select("amount_cents, refund_amount_cents")
          .in("status", ["paid", "refunded"])
          .or(`captured_at.gte.${since},and(captured_at.is.null,created_at.gte.${since})`),
      ]);

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { house } = await fetchTripTags((tripsRes.data ?? []).map((t: any) => t.id));
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const tripIds = (tripsRes.data ?? []).map((t: any) => t.id as string);
      const merges = await loadMerges(sb, tripIds);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      setTrips((tripsRes.data ?? []).map((t: any) => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const drivers = (t.trip_vehicles ?? [])
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          .map((tv: any) => tv.driver ? `${tv.driver.first_name} ${tv.driver.last_name[0]}.` : null)
          .filter(Boolean);
        return {
          id: t.id,
          trip: t,
          houseStops: (house[t.id]?.pickups ?? 0) + (house[t.id]?.dropoffs ?? 0),
          museum: house[t.id]?.museum ?? 0,
          merged: !!mergePartner(t.id, merges),
          route: t.route?.name ?? "—",
          passengers: t.seats_booked,
          capacity: t.total_capacity,
          vehicles: (t.trip_vehicles ?? []).length,
          driver: drivers.length ? drivers.join(" / ") : "Unassigned",
          status: t.status,
        };
      }));

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const todayResvs = resvRes.data ?? [];
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const revenueToday = todayResvs.reduce((s: number, r: any) => s + r.total_cents, 0);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const passengersToday = todayResvs.reduce((s: number, r: any) => s + (r.adults ?? 0) + (r.children ?? 0), 0);

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      setRecent((recentRes.data ?? []).map((r: any) => ({
        id: r.id,
        name: r.customer ? `${r.customer.first_name} ${r.customer.last_name[0]}.` : "—",
        route: r.trip?.route?.name ?? "—",
        date: r.trip ? formatDateShort(r.trip.departure_date) : "—",
        trip: r.trip,
        housePickup: !!r.pickup_address,
        houseDropoff: !!r.dropoff_address,
        total: formatCents(r.total_cents),
        status: r.status,
        // A split booking has several payments — show "pending" until all are in.
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        paymentStatus: r.payments?.some((p: any) => p.status === "pending") ? "pending" : r.payments?.[0]?.status ?? null,
      })));

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const paidToday = (paidRes.data ?? []).filter((p: any) => p.amount_cents > 0);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const collectedToday = paidToday.reduce((s: number, p: any) => s + p.amount_cents - (p.refund_amount_cents ?? 0), 0);

      setStats({
        revenueToday,
        collectedToday,
        paymentsToday: paidToday.length,
        passengersToday,
        tripsToday: countTrips(tripIds, merges),
        activeVehicles: (vehiclesRes.data ?? []).length,
      });
      setLoading(false);
    };

    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authLoading]);

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white">
            Good morning{employee ? `, ${employee.firstName}` : ""}
          </h1>
          <p className="text-[#A1A1AA] text-sm mt-0.5">{today}</p>
        </div>
        {canAccessRoute("/dashboard/reservations/new", role) && (
          <Link href="/dashboard/reservations/new">
            <Button className="bg-[#FCC300] hover:bg-[#FFD54A] text-[#0A0A0A] font-semibold">
              + New Reservation
            </Button>
          </Link>
        )}
      </div>

      {/* Stats — revenue is owner only; other roles lead with trips */}
      <div className={`grid grid-cols-2 gap-4 ${showRevenue ? "lg:grid-cols-3 xl:grid-cols-5" : "lg:grid-cols-4"}`}>
        {showRevenue ? (
          <StatCard label="Today's Trip Revenue" value={loading ? "…" : formatCents(stats.revenueToday)} sub={`${stats.passengersToday} passengers`} icon={DollarSign} accent href={linkIfAllowed(TODAY_RESERVATIONS)} />
        ) : (
          <StatCard label="Today's Trips" value={loading ? "…" : stats.tripsToday} sub="With bookings" icon={Truck} accent href={linkIfAllowed("/dashboard/dispatch")} />
        )}
        {showRevenue && (
          <StatCard label="Collected Today" value={loading ? "…" : formatCents(stats.collectedToday)} sub={`${stats.paymentsToday} payment${stats.paymentsToday === 1 ? "" : "s"} · any trip date`} icon={Banknote} href={linkIfAllowed("/dashboard/payments")} />
        )}
        {showRevenue && (
          <StatCard label="Today's Trips" value={loading ? "…" : stats.tripsToday} sub="With bookings" icon={Truck} href={linkIfAllowed("/dashboard/dispatch")} />
        )}
        <StatCard label="Passengers Today" value={loading ? "…" : stats.passengersToday} sub="Across all trips" icon={Users} href={linkIfAllowed(TODAY_RESERVATIONS) ?? linkIfAllowed("/dashboard/dispatch")} />
        <StatCard label="Active Vehicles" value={loading ? "…" : stats.activeVehicles} sub="In the fleet" icon={CalendarDays} href={linkIfAllowed("/dashboard/vehicles")} />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* Today's Schedule */}
        <div className="xl:col-span-2">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-white font-bold text-lg">Today&apos;s Schedule</h2>
            <Link href="/dashboard/dispatch" className="text-[#FCC300] text-sm hover:text-[#FFD54A] flex items-center gap-1 transition-colors">
              Full dispatch <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          {loading ? (
            <div className="glass rounded-xl p-10 flex justify-center">
              <Loader2 className="w-6 h-6 text-[#FCC300] animate-spin" />
            </div>
          ) : trips.length === 0 ? (
            <div className="glass rounded-xl p-10 text-center">
              <Truck className="w-8 h-8 text-[#A1A1AA] mx-auto mb-3" />
              <p className="text-white font-medium mb-1">No booked trips today</p>
              <p className="text-[#A1A1AA] text-sm">Trips appear here once passengers book seats.</p>
            </div>
          ) : (
            <div className="space-y-3">
              {trips.map((trip) => (
                <div key={trip.id} className="glass rounded-xl p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3 flex-1 min-w-0">
                      <div className="w-8 h-8 rounded-lg bg-[#FCC300]/15 flex items-center justify-center flex-shrink-0">
                        <Clock className="w-4 h-4 text-[#FCC300]" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <TripTime trip={trip.trip} merged={trip.merged} className="text-white font-semibold text-sm" />
                          <span className="text-[#A1A1AA] text-sm truncate">{trip.route}</span>
                          <HouseTag count={trip.houseStops} />
                          <MuseumTag count={trip.museum} />
                          {trip.merged && <MergedTag />}
                        </div>
                        <div className="flex items-center gap-3 mt-1 text-xs text-[#A1A1AA] flex-wrap">
                          <span className="flex items-center gap-1">
                            <Users className="w-3 h-3" />
                            {trip.passengers}/{trip.capacity} seats
                          </span>
                          <span className="flex items-center gap-1">
                            <Truck className="w-3 h-3" />
                            {trip.vehicles} vehicle{trip.vehicles !== 1 ? "s" : ""}
                          </span>
                          <span className="flex items-center gap-1 truncate max-w-[180px]">
                            <MapPin className="w-3 h-3 flex-shrink-0" />
                            {trip.driver}
                          </span>
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 flex-shrink-0">
                      {/* Seat fill bar */}
                      <div className="w-16 h-1.5 rounded-full bg-white/10 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#FCC300]"
                          style={{ width: `${Math.min(100, (trip.passengers / trip.capacity) * 100)}%` }}
                        />
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                          trip.status === "completed"
                            ? "bg-green-500/15 text-green-400"
                            : trip.status === "cancelled"
                            ? "bg-red-500/15 text-red-400"
                            : "bg-blue-500/15 text-blue-400"
                        }`}
                      >
                        {trip.status === "completed" ? (
                          <span className="flex items-center gap-1"><CheckCircle2 className="w-3 h-3" />Done</span>
                        ) : trip.status === "cancelled" ? "Cancelled" : "Scheduled"}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Recent Reservations */}
        <div>
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-white font-bold text-lg">Recent Bookings</h2>
            <Link href="/dashboard/reservations" className="text-[#FCC300] text-sm hover:text-[#FFD54A] flex items-center gap-1 transition-colors">
              All <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          {loading ? (
            <div className="glass rounded-xl p-8 flex justify-center">
              <Loader2 className="w-5 h-5 text-[#FCC300] animate-spin" />
            </div>
          ) : recent.length === 0 ? (
            <div className="glass rounded-xl p-8 text-center">
              <p className="text-[#A1A1AA] text-sm">No bookings yet.</p>
            </div>
          ) : (
            <div className="space-y-2">
              {recent.map((r) => (
                <Link key={r.id} href={`/dashboard/reservations/${r.id}`}>
                  <div className="glass rounded-xl p-4 flex items-center justify-between gap-3 hover:border-[#FCC300]/30 transition-all cursor-pointer mb-2">
                    <div className="min-w-0">
                      <div className="text-white text-sm font-medium truncate">{r.name}</div>
                      <div className="text-[#A1A1AA] text-xs truncate">{r.route}</div>
                      <div className="text-[#A1A1AA] text-xs">
                        {r.date}{r.trip && <> · <TripTime trip={r.trip} /></>}
                      </div>
                      {(r.housePickup || r.houseDropoff) && <HouseTag pickup={r.housePickup} dropoff={r.houseDropoff} className="mt-1" />}
                    </div>
                    <div className="text-right flex-shrink-0">
                      {showMoney && <div className="text-white font-semibold text-sm">{r.total}</div>}
                      {r.paymentStatus === "paid" ? (
                        <div className="flex items-center gap-1 text-green-400 text-xs justify-end">
                          <CheckCircle2 className="w-3 h-3" />
                          Paid
                        </div>
                      ) : (
                        <div className="text-[#A1A1AA] text-xs capitalize">{r.paymentStatus ?? r.status}</div>
                      )}
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Quick actions */}
      <div>
        <h2 className="text-white font-bold text-lg mb-4">Quick Actions</h2>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            { label: "View Dispatch", href: "/dashboard/dispatch", icon: Truck },
            { label: "Search Reservations", href: "/dashboard/reservations", icon: CalendarDays },
            { label: "Payment Reports", href: "/dashboard/reports", icon: DollarSign },
            { label: "Manage Vehicles", href: "/dashboard/vehicles", icon: AlertCircle },
          ]
            // Only surface actions this role can actually open.
            .filter((action) => canAccessRoute(action.href, role))
            .map((action) => {
            const Icon = action.icon;
            return (
              <Link key={action.label} href={action.href}>
                <div className="glass rounded-xl p-4 flex items-center gap-3 hover:border-[#FCC300]/30 transition-all group cursor-pointer">
                  <Icon className="w-4 h-4 text-[#A1A1AA] group-hover:text-[#FCC300] transition-colors flex-shrink-0" />
                  <span className="text-[#A1A1AA] text-sm group-hover:text-white transition-colors">{action.label}</span>
                </div>
              </Link>
            );
          })}
        </div>
      </div>
    </div>
  );
}
