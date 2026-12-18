"use client";

import { useState, useEffect, useCallback, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { formatTime12h, formatDateLong } from "@/lib/format";
import { TripTime, HouseTag, MuseumTag } from "@/components/admin/TripTags";
import {
  ArrowLeft, Phone, CheckCircle2, XCircle, UserX, MapPin,
  MessageSquare, Loader2, AlertCircle, Plane, ChevronRight, Home, QrCode,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { canAccessRoute } from "@/lib/permissions";
import type { TripRiderBooking } from "@/lib/trip-riders-server";
import { useDashboardRole } from "@/lib/useDashboardRole";

type PassengerStatus = "boarded" | "no_show";

interface Passenger {
  id: string;
  name: string;
  phone: string;
  isPrimary: boolean;
  isBoarded: boolean;
  isNoShow: boolean;
  notes: string;
  confirmation: string;
  reservationId: string;
  isReturnLeg: boolean;   // riding this trip as the return half of a round trip
  flight: string;   // lead passenger only — "DL 1234 · lands 2:15 PM · Domestic – South"
  // Door-to-door service, lead passenger only: pickup on the first leg, drop-off on the last.
  // The address is blank for a driver who isn't on this trip.
  housePickup: boolean;
  houseDropoff: boolean;
  pickupAddress: string;
  dropoffAddress: string;
  museum: "pickup" | "dropoff" | null;   // gets on / off at the Infantry Museum
  rideAlong: boolean;
  unsaved: boolean;       // booked without a name, no row in the database yet
}

/* eslint-disable @typescript-eslint/no-explicit-any */

// Outbound riders use is_boarded/is_no_show; return-leg riders use the return_* pair.
function legStatus(returnLeg: boolean, boarded: boolean, noShow: boolean) {
  return returnLeg
    ? { return_is_boarded: boarded, return_is_no_show: noShow }
    : { is_boarded: boarded, is_no_show: noShow };
}

function ManifestContent() {
  const params = useSearchParams();
  const tripId = params.get("tripId");
  const supabase = createClient();
  const sb = supabase as any;
  // Drivers can't open reservations, so their rows aren't links.
  const canOpenReservation = canAccessRoute("/dashboard/reservations", useDashboardRole());
  const router = useRouter();

  const [trip, setTrip] = useState<any>(null);
  const [passengers, setPassengers] = useState<Passenger[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    // tripId is interpolated into a PostgREST filter below — only accept a UUID.
    if (!tripId || !/^[0-9a-f-]{36}$/i.test(tripId)) { setLoading(false); return; }

    const [tripRes, ridersRes] = await Promise.all([
      sb.from("trips")
        .select("id, departure_date, departure_time, status, seats_booked, total_capacity, route:routes(name, origin_key, duration_minutes)")
        .eq("id", tripId)
        .single(),
      // Through the server: it leaves out phone numbers for drivers (and house
      // addresses, unless they're driving this trip).
      fetch(`/api/trips/${tripId}/riders`, { cache: "no-store" })
        .then(async (r) => ({ ok: r.ok, json: await r.json() }))
        .catch(() => ({ ok: false, json: {} as any })),
    ]);

    setTrip(tripRes.data ?? null);
    if (!ridersRes.ok) setError(ridersRes.json?.error ?? "Couldn't load the riders. Check your connection.");
    else setPassengers(
      ((ridersRes.json.riders ?? []) as TripRiderBooking[]).flatMap((b) => b.passengers.map((p) => ({
        id: p.id,
        name: p.name,
        phone: b.phone,
        isPrimary: p.isPrimary,
        isBoarded: p.isBoarded,
        isNoShow: p.isNoShow,
        isReturnLeg: b.isReturnLeg,
        notes: p.isPrimary ? b.notes : "",
        confirmation: b.confirmation,
        reservationId: b.reservationId,
        flight: p.isPrimary && b.flight
          ? `${b.flight.airline} ${b.flight.flightNumber} · ${b.flight.direction === "departing" ? "departs" : "lands"} ${formatTime12h(b.flight.time)} · ${b.flight.terminal}`
          : "",
        housePickup: p.isPrimary && b.housePickup,
        houseDropoff: p.isPrimary && b.houseDropoff,
        pickupAddress: p.isPrimary ? b.pickupAddress : "",
        dropoffAddress: p.isPrimary ? b.dropoffAddress : "",
        museum: b.museum,
        rideAlong: b.rideAlong,
        unsaved: p.unsaved,
      })))
    );
    setLoading(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tripId]);

  useEffect(() => { load(); }, [load]);

  // Guests booked without a name get their rows before anyone on their booking is checked in.
  const saveGuests = async (people: Passenger[]): Promise<boolean> => {
    const ids = [...new Set(people.map((p) => p.reservationId))].filter((id) => passengers.some((x) => x.unsaved && x.reservationId === id));
    if (!ids.length) return true;
    const ok = await fetch(`/api/trips/${tripId}/riders`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reservationIds: ids }),
    }).then((r) => r.ok).catch(() => false);
    if (ok) setPassengers((prev) => prev.map((x) => (ids.includes(x.reservationId) ? { ...x, unsaved: false } : x)));
    return ok;
  };

  const toggleStatus = async (id: string, status: PassengerStatus) => {
    const p = passengers.find((x) => x.id === id);
    if (!p) return;

    const boarded = status === "boarded" ? !p.isBoarded : false;
    const noShow = status === "no_show" ? !p.isNoShow : false;

    // Optimistic update, revert on failure
    setPassengers((prev) =>
      prev.map((x) => (x.id === id ? { ...x, isBoarded: boarded, isNoShow: noShow } : x))
    );
    if (!(await saveGuests([p]))) {
      setError("Couldn't save boarding status — check your connection.");
      await load();
      return;
    }
    const { error: err } = await sb
      .from("reservation_passengers")
      .update(legStatus(p.isReturnLeg, boarded, noShow))
      .eq("id", id);
    if (err) {
      setError("Couldn't save boarding status — check your connection.");
      await load();
    }
  };

  const markAllBoarded = async () => {
    setBusy(true);
    setError("");
    const waiting = passengers.filter((p) => !p.isNoShow);
    if (!(await saveGuests(waiting))) {
      setError("Couldn't save boarding status — check your connection.");
      setBusy(false);
      return;
    }
    const [outRes, retRes] = await Promise.all(
      [false, true].map((returnLeg) => {
        const ids = waiting.filter((p) => p.isReturnLeg === returnLeg).map((p) => p.id);
        return ids.length
          ? sb.from("reservation_passengers").update(legStatus(returnLeg, true, false)).in("id", ids)
          : Promise.resolve({ error: null });
      })
    );
    const err = outRes.error ?? retRes.error;
    if (err) setError(err.message);
    await load();
    setBusy(false);
  };

  const [departNotice, setDepartNotice] = useState("");
  const setTripStatus = async (status: string) => {
    setBusy(true);
    setError("");
    if (status === "in_progress") {
      // Server route: also records "Left Volt" for any van the driver didn't
      // tap, which texts ATL riders their on-the-way message + tracking link.
      try {
        const res = await fetch(`/api/trips/${tripId}/depart`, { method: "POST" });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.ok) throw new Error(data.error ?? "Couldn't mark the trip departed.");
        if (data.fromAtl) {
          setDepartNotice(
            data.vans === 0 ? "No van is assigned to this trip, so no texts were sent. Assign a van on Dispatch."
            : data.vansMarked > 0 ? `Marked as left Volt — riders were texted their on-the-way message and tracking link.${data.statusChanged ? "" : " The trip stays open for bookings until the pickup time."}`
            : "This van was already marked as left Volt — riders were texted then.",
          );
        }
        await load();
      } catch (e) {
        setError(e instanceof Error ? e.message : "Couldn't mark the trip departed.");
      }
      setBusy(false);
      return;
    }
    const { error: err } = await sb.from("trips").update({ status }).eq("id", tripId);
    if (err) setError(err.message);
    else await load();
    setBusy(false);
  };

  const boardedCount = passengers.filter((p) => p.isBoarded).length;
  const noShowCount  = passengers.filter((p) => p.isNoShow).length;
  const waitingCount = passengers.filter((p) => !p.isBoarded && !p.isNoShow).length;

  if (loading) {
    return (
      <div className="flex justify-center py-24">
        <Loader2 className="w-8 h-8 text-[#FCC300] animate-spin" />
      </div>
    );
  }

  if (!tripId || !trip) {
    return (
      <div className="flex flex-col items-center py-24 gap-3">
        <AlertCircle className="w-10 h-10 text-[#A1A1AA]" />
        <p className="text-white font-semibold">Trip not found</p>
        <p className="text-[#A1A1AA] text-sm">Open a boarding list from the Dispatch page.</p>
        <Link href="/dashboard/dispatch" className="text-[#FCC300] hover:underline text-sm">← Back to dispatch</Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center gap-4">
        <Link href="/dashboard/dispatch">
          <button className="w-9 h-9 rounded-xl glass flex items-center justify-center text-[#A1A1AA] hover:text-white transition-colors">
            <ArrowLeft className="w-4 h-4" />
          </button>
        </Link>
        <div>
          <h1 className="text-2xl font-bold text-white">Boarding List</h1>
          <p className="text-[#A1A1AA] text-sm mt-0.5">
            <TripTime trip={trip} className="text-white font-medium" /> · {trip.route?.name} · {formatDateLong(trip.departure_date)} · {passengers.length} passenger{passengers.length !== 1 ? "s" : ""}
          </p>
          {(() => {
            const n = passengers.reduce((k, p) => k + (p.housePickup ? 1 : 0) + (p.houseDropoff ? 1 : 0), 0);
            return n > 0 ? <HouseTag count={n} className="mt-1.5" /> : null;
          })()}
          <MuseumTag count={passengers.filter((p) => p.museum).length} className="mt-1.5" />
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-2 bg-red-500/10 border border-red-500/20 rounded-xl px-4 py-3">
          <AlertCircle className="w-4 h-4 text-red-400 flex-shrink-0 mt-0.5" />
          <p className="text-red-400 text-sm">{error}</p>
        </div>
      )}

      {departNotice && (
        <div className="flex items-start gap-2 bg-green-500/10 border border-green-500/20 rounded-xl px-4 py-3">
          <CheckCircle2 className="w-4 h-4 text-green-400 flex-shrink-0 mt-0.5" />
          <p className="text-green-400 text-sm">{departNotice}</p>
        </div>
      )}

      {/* Status summary */}
      <div className="grid grid-cols-3 gap-4">
        {[
          { label: "Boarded", count: boardedCount, icon: CheckCircle2, color: "text-green-400", bg: "bg-green-500/10" },
          { label: "Waiting", count: waitingCount, icon: UserX,        color: "text-yellow-400", bg: "bg-yellow-500/10" },
          { label: "No Show", count: noShowCount,  icon: XCircle,      color: "text-red-400",   bg: "bg-red-500/10" },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <div key={item.label} className={`glass rounded-xl p-4 flex items-center gap-3 ${item.bg} border-0`}>
              <Icon className={`w-5 h-5 ${item.color} flex-shrink-0`} />
              <div>
                <div className="text-white font-bold text-xl">{item.count}</div>
                <div className={`text-xs ${item.color}`}>{item.label}</div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Passenger list */}
      <div className="glass rounded-2xl overflow-hidden">
        <div className="px-5 py-3 border-b border-white/8 flex items-center justify-between">
          <span className="text-[#A1A1AA] text-xs font-medium uppercase tracking-wider">Riders</span>
          {passengers.length > 0 && (
            <Button variant="ghost" size="sm" disabled={busy} onClick={markAllBoarded}
              className="text-[#FCC300] hover:text-[#FFD54A] text-xs">
              Mark All Boarded
            </Button>
          )}
        </div>
        {passengers.length === 0 ? (
          <div className="flex flex-col items-center py-14 gap-2">
            <UserX className="w-8 h-8 text-[#A1A1AA]" />
            <p className="text-[#A1A1AA] text-sm">No passengers booked on this trip yet.</p>
          </div>
        ) : (
          <div className="divide-y divide-white/5">
            {passengers.map((p) => (
              <div
                key={p.id}
                className={`flex items-center justify-between px-5 py-4 transition-colors flex-wrap gap-3 ${
                  p.isBoarded ? "bg-green-500/4" : p.isNoShow ? "bg-red-500/4" : ""
                }`}
              >
                {/* Not an <a>: the row holds a tap-to-call link, and links can't nest. */}
                <div
                  {...(canOpenReservation && p.reservationId ? {
                    role: "link",
                    tabIndex: 0,
                    title: "Open reservation",
                    onClick: () => router.push(`/dashboard/reservations/${p.reservationId}`),
                    onKeyDown: (e: React.KeyboardEvent) => {
                      if (e.key === "Enter") router.push(`/dashboard/reservations/${p.reservationId}`);
                    },
                  } : {})}
                  className={`flex items-start gap-3 flex-1 min-w-0 ${
                    canOpenReservation && p.reservationId ? "cursor-pointer rounded-lg -m-2 p-2 hover:bg-white/5 transition-colors" : ""
                  }`}
                >
                  <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold flex-shrink-0 mt-0.5 ${
                    p.isBoarded ? "bg-green-500/20 text-green-400" :
                    p.isNoShow  ? "bg-red-500/20 text-red-400" :
                    "bg-white/10 text-[#A1A1AA]"
                  }`}>
                    {p.isBoarded ? "✓" : p.isNoShow ? "✗" : p.name[0]}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className={`font-medium text-sm ${p.isBoarded ? "text-green-400" : p.isNoShow ? "text-red-400 line-through opacity-60" : "text-white"}`}>
                        {p.name}
                      </span>
                      {p.isPrimary && (
                        <span className="text-[#FCC300] text-xs bg-[#FCC300]/10 px-1.5 py-0.5 rounded">Lead</span>
                      )}
                      {p.isReturnLeg && (
                        <span className="text-[#A1A1AA] text-xs bg-white/10 px-1.5 py-0.5 rounded">Return</span>
                      )}
                      <span className="text-[#A1A1AA] text-xs font-mono">{p.confirmation}</span>
                      {canOpenReservation && p.reservationId && <ChevronRight className="w-3.5 h-3.5 text-[#A1A1AA]" />}
                    </div>
                    <div className="flex items-center gap-3 mt-0.5 text-[#A1A1AA] text-xs flex-wrap">
                      {p.phone && (
                        <a href={`tel:${p.phone}`} onClick={(e) => e.stopPropagation()} className="flex items-center gap-1 hover:text-white transition-colors">
                          <Phone className="w-3 h-3" />{p.phone}
                        </a>
                      )}
                      {p.flight && (
                        <span className="flex items-center gap-1 text-[#FFE08A]">
                          <Plane className="w-3 h-3" />{p.flight}
                        </span>
                      )}
                      {p.notes && (
                        <span className="flex items-center gap-1 text-yellow-400">
                          <MessageSquare className="w-3 h-3 flex-shrink-0" /><span className="whitespace-pre-line">{p.notes}</span>
                        </span>
                      )}
                      {p.pickupAddress && (
                        <a href={`https://maps.google.com/?q=${encodeURIComponent(p.pickupAddress)}`} target="_blank" rel="noreferrer"
                          onClick={(e) => e.stopPropagation()} className="flex items-center gap-1 text-[#FCC300] hover:underline">
                          <Home className="w-3 h-3" />Pick up at {p.pickupAddress}
                        </a>
                      )}
                      {p.dropoffAddress && (
                        <a href={`https://maps.google.com/?q=${encodeURIComponent(p.dropoffAddress)}`} target="_blank" rel="noreferrer"
                          onClick={(e) => e.stopPropagation()} className="flex items-center gap-1 text-[#FCC300] hover:underline">
                          <Home className="w-3 h-3" />Drop off at {p.dropoffAddress}
                        </a>
                      )}
                      {((p.housePickup && !p.pickupAddress) || (p.houseDropoff && !p.dropoffAddress)) && (
                        <span className="flex items-center gap-1 text-[#FCC300]">
                          <Home className="w-3 h-3" />House {p.housePickup ? "pickup" : "drop-off"}: address shows for the driver on this trip
                        </span>
                      )}
                      {p.museum && <MuseumTag />}
                      {p.rideAlong && p.isPrimary && <span className="text-green-400">Ride-along</span>}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 flex-shrink-0">
                  <button
                    onClick={() => toggleStatus(p.id, "boarded")}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                      p.isBoarded
                        ? "bg-green-500/20 text-green-400 hover:bg-green-500/30"
                        : "glass text-[#A1A1AA] hover:text-green-400 hover:border-green-500/30"
                    }`}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {p.isBoarded ? "Boarded" : "Board"}
                  </button>
                  <button
                    onClick={() => toggleStatus(p.id, "no_show")}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                      p.isNoShow
                        ? "bg-red-500/20 text-red-400 hover:bg-red-500/30"
                        : "glass text-[#A1A1AA] hover:text-red-400 hover:border-red-500/30"
                    }`}
                  >
                    <UserX className="w-3.5 h-3.5" />
                    No Show
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Ride-along: someone without a reservation wants a seat on this van */}
      {(trip.status === "scheduled" || trip.status === "boarding") && (
        <Link href={`/dashboard/ride-along?tripId=${trip.id}`}
          className="glass rounded-xl p-5 flex items-center justify-between gap-3 hover:border-[#FCC300]/40 transition-colors">
          <div>
            <div className="text-white font-semibold">Add a ride-along</div>
            <div className="text-[#A1A1AA] text-sm">Show a QR code — the rider picks their party and pays on their phone.</div>
          </div>
          <QrCode className="w-6 h-6 text-[#FCC300] flex-shrink-0" />
        </Link>
      )}

      {/* Trip status actions */}
      <div className="glass rounded-xl p-5 flex items-center justify-between flex-wrap gap-3">
        <div>
          <div className="text-white font-semibold">
            {trip.status === "completed" ? "Trip completed" :
             trip.status === "in_progress" ? "Trip in progress" :
             "Ready to depart?"}
          </div>
          <div className="text-[#A1A1AA] text-sm">{boardedCount} of {passengers.length} passengers boarded</div>
        </div>
        <div className="flex items-center gap-2">
          {trip.status === "scheduled" || trip.status === "boarding" ? (
            <Button disabled={busy} onClick={() => setTripStatus("in_progress")}
              className="bg-[#FCC300] hover:bg-[#FFD54A] text-[#0A0A0A] font-semibold">
              <MapPin className="w-4 h-4 mr-2" />
              Mark Trip Departed
            </Button>
          ) : trip.status === "in_progress" ? (
            <Button disabled={busy} onClick={() => setTripStatus("completed")}
              className="bg-green-600 hover:bg-green-500 text-white font-semibold">
              <CheckCircle2 className="w-4 h-4 mr-2" />
              Mark Trip Completed
            </Button>
          ) : (
            <span className="flex items-center gap-1.5 text-green-400 text-sm font-medium">
              <CheckCircle2 className="w-4 h-4" /> Completed
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

export default function ManifestPage() {
  return (
    <Suspense fallback={<div className="text-[#A1A1AA] p-8">Loading boarding list…</div>}>
      <ManifestContent />
    </Suspense>
  );
}
