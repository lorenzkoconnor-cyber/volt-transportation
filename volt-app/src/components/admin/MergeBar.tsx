"use client";

// Dispatch: merge a drop-off at ATL with a pickup the same van brings back, so
// the two count as one trip. Nothing merges until staff press the button.

import { useState } from "react";
import { Link2, Unlink } from "lucide-react";
import { formatTime12h } from "@/lib/format";
import { mergePartner, mergeWait, waitLabel, type TripMerge } from "@/lib/trip-merge";

/* eslint-disable @typescript-eslint/no-explicit-any */

export default function MergeBar({ trip, nearby, merges, canMerge, onChanged }: {
  trip: any;
  nearby: any[];       // trips on this day and the days either side
  merges: TripMerge[];
  canMerge: boolean;   // office staff, today or later
  onChanged: () => Promise<void> | void;
}) {
  const [choice, setChoice] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [switchFor, setSwitchFor] = useState<string | null>(null);

  const isPickup = trip.route?.origin_key === "atl";
  const waitWith = (o: any) => (isPickup ? mergeWait(o, trip) : mergeWait(trip, o));
  const name = (o: any) => `${formatTime12h(o.departure_time)} ${o.route?.origin_key === "atl" ? "ATL pickup" : "drop-off (leaves Volt)"}` +
    (o.departure_date !== trip.departure_date ? (o.departure_date > trip.departure_date ? ", next day" : ", day before") : "") +
    (o.status === "completed" ? ", completed" : "");

  const call = async (method: "POST" | "DELETE", body: Record<string, unknown>, otherId?: string) => {
    setBusy(true);
    setMsg("");
    setSwitchFor(null);
    try {
      const res = await fetch("/api/trips/merge", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const json = await res.json().catch(() => ({}));
      if (res.ok) { setChoice(""); await onChanged(); }
      else {
        setMsg(json.error ?? "That didn't save.");
        if (json.needsSwitch && otherId) setSwitchFor(otherId);
      }
    } catch { setMsg("No connection. Try again."); }
    setBusy(false);
  };
  const merge = (otherId: string, switchVan = false) =>
    call("POST", { dropoffTripId: isPickup ? otherId : trip.id, pickupTripId: isPickup ? trip.id : otherId, switchVan }, otherId);

  const partnerId = mergePartner(trip.id, merges);
  const error = msg && (
    <div className="text-yellow-300 text-xs flex items-center gap-3 flex-wrap">
      <span>{msg}</span>
      {switchFor && <button className="underline font-semibold" disabled={busy} onClick={() => merge(switchFor, true)}>Switch van and merge</button>}
    </div>
  );

  if (partnerId) {
    const o = nearby.find((x) => x.id === partnerId);
    const w = o ? waitWith(o) : null;
    return (
      <div className="px-5 py-2.5 bg-emerald-500/10 border-b border-white/8 space-y-1">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <span className="text-emerald-300 text-sm flex items-center gap-2">
            <Link2 className="w-4 h-4 shrink-0" />
            1 trip with the {o ? name(o) : "merged trip"}{w !== null ? ` · ${waitLabel(w)}` : ""}
          </span>
          {canMerge && (
            <button disabled={busy} onClick={() => call("DELETE", { tripId: trip.id })}
              className="text-[#A1A1AA] hover:text-white text-xs flex items-center gap-1 disabled:opacity-40">
              <Unlink className="w-3.5 h-3.5" /> Unmerge
            </button>
          )}
        </div>
        {error}
      </div>
    );
  }

  // Trips already under way or done can still be merged the same day (owner, 2026-12-18).
  if (!canMerge || trip.status === "cancelled") return null;
  const options = nearby
    .filter((o) => o.id !== trip.id && !mergePartner(o.id, merges) && (o.seats_booked > 0 || (o.trip_vehicles ?? []).length > 0))
    .map((o) => ({ o, wait: waitWith(o) }))
    .filter((x): x is { o: any; wait: number } => x.wait !== null)
    .sort((a, b) => a.wait - b.wait);
  if (!options.length) return null;

  // Lines up exactly, and nobody has put two different vans on them: suggest it.
  const vans = (t: any) => (t.trip_vehicles ?? []).map((v: any) => v.vehicle_id);
  const fit = trip.status === "completed" ? undefined : options.find(({ o, wait }) => wait === 0 && o.status !== "completed" && trip.seats_booked > 0 && o.seats_booked > 0 &&
    (!vans(trip).length || !vans(o).length || vans(trip).some((v: string) => vans(o).includes(v))));
  const picked = options.some((x) => x.o.id === choice) ? choice : "";

  return (
    <div className={`px-5 py-2.5 border-b border-white/8 space-y-2 ${fit ? "bg-[#FCC300]/[0.07]" : ""}`}>
      {fit && (
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <span className="text-white text-sm">Lines up with the {name(fit.o)}. Same van?</span>
          <button disabled={busy} onClick={() => merge(fit.o.id)}
            className="rounded-lg bg-[#FCC300] text-black text-xs font-semibold px-3 py-1.5 disabled:opacity-40">
            Merge into 1 trip
          </button>
        </div>
      )}
      {(!fit || options.length > 1) && (
        <div className="flex items-center gap-2 flex-wrap text-xs">
          <select aria-label="Merge with another trip" value={picked} disabled={busy} onChange={(e) => { setChoice(e.target.value); setMsg(""); setSwitchFor(null); }}
            className="bg-white/5 border border-white/10 text-[#A1A1AA] rounded-lg px-2 py-1 max-w-full focus:outline-none focus:border-[#FCC300]">
            <option value="" className="bg-[#171717]">Merge with…</option>
            {options.map(({ o, wait }) => (
              <option key={o.id} value={o.id} className="bg-[#171717]">{name(o)} · {waitLabel(wait)}</option>
            ))}
          </select>
          {picked && (
            <button disabled={busy} onClick={() => merge(picked)} className="text-[#FCC300] hover:text-[#FFD54A] font-semibold disabled:opacity-40">
              Merge into 1 trip
            </button>
          )}
        </div>
      )}
      {error}
    </div>
  );
}
