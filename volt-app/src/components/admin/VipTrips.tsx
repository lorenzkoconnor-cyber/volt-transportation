"use client";

// VIP Chevy Suburban trips: the purple card (Calendar day list and Dispatch)
// and the form owners add and change them with.

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { useAppSettings } from "@/context/SettingsContext";
import { AddressFields } from "@/components/admin/AddressFields";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { EMPTY_ADDRESS } from "@/lib/address";
import { formatCents, formatTime12h } from "@/lib/format";
import {
  ATL_PLACE, VIP_MAX_PASSENGERS, parsePlace, placeError, placeText, type VipPlace, type VipTrip,
} from "@/lib/vip";
import { AlertTriangle, Crown, Loader2, MapPin, Pencil, Trash2, X } from "lucide-react";

const inputCls = "bg-white/5 border-white/10 text-white h-10 rounded-xl focus:border-[#FCC300]";
const field = "w-full h-10 rounded-xl bg-white/5 border border-white/10 text-white px-3 text-sm focus:outline-none focus:border-[#FCC300] [color-scheme:dark]";
const labelCls = "text-[#A1A1AA] text-xs mb-1.5 block";

export function VipCard({ trip, onEdit }: { trip: VipTrip; onEdit?: () => void }) {
  return (
    <div className="rounded-xl border border-purple-400/40 bg-purple-600/20 p-4">
      <div className="flex items-start gap-3">
        <span className="w-9 h-9 rounded-full bg-[#7E22CE] text-white flex items-center justify-center flex-shrink-0">
          <Crown className="w-4 h-4" />
        </span>
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="text-white font-semibold">{formatTime12h(trip.time)}</span>
            <span className="rounded-full bg-[#7E22CE] text-white text-[11px] font-semibold px-2 py-0.5">VIP Suburban</span>
          </div>
          <div className="text-white text-sm">{trip.customerName} · {trip.passengers} passenger{trip.passengers !== 1 ? "s" : ""}</div>
          {trip.from && trip.to ? (
            ([["From", trip.from], ["To", trip.to]] as const).map(([label, a]) => (
              <a key={label} href={`https://maps.google.com/?q=${encodeURIComponent(a.replace(/^Volt's office, /, ""))}`} target="_blank" rel="noreferrer"
                className="flex items-start gap-1.5 text-purple-200 hover:text-white text-sm">
                <MapPin className="w-3.5 h-3.5 mt-0.5 flex-shrink-0" /><span>{label}: {a}</span>
              </a>
            ))
          ) : (
            <p className="text-purple-200 text-sm">Addresses show for the driver on this trip.</p>
          )}
          <div className={`text-sm ${trip.driverName ? "text-[#D4D4D8]" : "text-yellow-300"}`}>
            {trip.driverName ? `Driver: ${trip.driverName}` : "No driver assigned"}
          </div>
          {trip.customerPhone && <div className="text-[#D4D4D8] text-sm">{trip.customerPhone}</div>}
          {trip.priceCents !== null && (
            <div className="text-white text-sm font-medium">
              {formatCents(trip.priceCents)} · <span className={trip.isPaid ? "text-green-300" : "text-orange-300"}>{trip.isPaid ? "Paid" : "Not paid"}</span>
            </div>
          )}
          {trip.notes && <p className="text-[#D4D4D8] text-sm whitespace-pre-line">{trip.notes}</p>}
        </div>
        {onEdit && (
          <button onClick={onEdit} className="text-purple-200 hover:text-white p-1" aria-label="Edit VIP trip"><Pencil className="w-4 h-4" /></button>
        )}
      </div>
    </div>
  );
}

function PlacePicker({ label, value, onChange }: { label: string; value: VipPlace; onChange: (up: (p: VipPlace) => VipPlace) => void }) {
  const options = [["office", "Volt's office"], ["atl", ATL_PLACE], ["other", "Other address"]] as const;
  return (
    <div className="space-y-3">
      <div role="group" aria-label={label}>
        <span className={labelCls}>{label} *</span>
        <div className="grid grid-cols-3 gap-2">
          {options.map(([kind, name]) => (
            <button key={kind} type="button" aria-pressed={value.kind === kind} onClick={() => onChange((p) => ({ ...p, kind }))}
              className={`min-h-10 rounded-xl border px-2 py-1.5 text-xs font-medium transition-colors ${
                value.kind === kind ? "border-purple-400 bg-purple-600/40 text-white" : "border-white/10 bg-white/5 text-[#A1A1AA] hover:text-white"
              }`}>{name}</button>
          ))}
        </div>
      </div>
      {value.kind === "other" && (
        <AddressFields label={`${label} address`} value={value.address} onChange={(up) => onChange((p) => ({ ...p, address: up(p.address) }))} />
      )}
    </div>
  );
}

export function VipTripModal({ trip, defaultDate, onClose, onSaved }: {
  trip: VipTrip | null;       // null = new trip
  defaultDate: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { business } = useAppSettings();
  const [date, setDate] = useState(trip?.date ?? defaultDate);
  const [time, setTime] = useState(trip?.time ?? "");
  const [from, setFrom] = useState<VipPlace>(trip ? parsePlace(trip.from) : { kind: "office", address: EMPTY_ADDRESS });
  const [to, setTo] = useState<VipPlace>(trip ? parsePlace(trip.to) : { kind: "atl", address: EMPTY_ADDRESS });
  const [name, setName] = useState(trip?.customerName ?? "");
  const [phone, setPhone] = useState(trip?.customerPhone ?? "");
  const [passengers, setPassengers] = useState(trip?.passengers ?? 1);
  const [price, setPrice] = useState(trip?.priceCents != null ? String(trip.priceCents / 100) : "");
  const [paid, setPaid] = useState(trip?.isPaid ?? false);
  const [driverId, setDriverId] = useState(trip?.driverId ?? "");
  const [notes, setNotes] = useState(trip?.notes ?? "");
  const [drivers, setDrivers] = useState<{ id: string; first_name: string; last_name: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (createClient() as any).from("drivers").select("id, first_name, last_name").eq("is_active", true).order("first_name")
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .then(({ data }: any) => setDrivers(data ?? []));
  }, []);

  const send = async (url: string, init: RequestInit) => {
    setBusy(true);
    setError("");
    try {
      const res = await fetch(url, init);
      const json = await res.json().catch(() => ({}));
      if (res.ok) { onSaved(); return; }
      setError(json.error ?? "Something went wrong. Try again.");
    } catch {
      setError("Couldn't reach the server. Try again.");
    }
    setBusy(false);
  };

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    const badPlace = [["Pickup", from], ["Drop-off", to]] as const;
    for (const [label, p] of badPlace) {
      const problem = placeError(p);
      if (problem) { setError(`${label} address: ${problem}`); return; }
    }
    const amount = price.trim().replace(/[$,]/g, "");
    if (!/^\d+(\.\d{1,2})?$/.test(amount)) { setError("Enter the price, like 350."); return; }
    const office = `${business.street}, ${business.cityLine}`;
    send("/api/vip-trips", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...(trip ? { id: trip.id } : {}),
        date, time, from: placeText(from, office), to: placeText(to, office),
        customerName: name, customerPhone: phone, passengers,
        priceCents: Math.round(Number(amount) * 100), isPaid: paid, driverId: driverId || null, notes,
      }),
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />
      <div role="dialog" aria-modal="true" aria-label="VIP Suburban trip"
        className="relative w-full max-w-lg max-h-[calc(100vh-2rem)] overflow-y-auto bg-[#141414] rounded-2xl p-6 border border-purple-400/30 shadow-2xl">
        <div className="flex items-center justify-between mb-5">
          <h2 className="text-white font-bold text-lg flex items-center gap-2">
            <Crown className="w-5 h-5 text-purple-300" />{trip ? "Edit VIP Trip" : "Add VIP Trip"}
          </h2>
          <button onClick={onClose} className="text-[#A1A1AA] hover:text-white" aria-label="Close"><X className="w-5 h-5" /></button>
        </div>
        <form onSubmit={save} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="vip-date" className={labelCls}>Date *</Label>
              <input id="vip-date" type="date" required value={date} onChange={(e) => setDate(e.target.value)} className={field} />
            </div>
            <div>
              <Label htmlFor="vip-time" className={labelCls}>Pickup time *</Label>
              <input id="vip-time" type="time" required value={time} onChange={(e) => setTime(e.target.value)} className={field} />
            </div>
          </div>
          <PlacePicker label="Pickup" value={from} onChange={setFrom} />
          <PlacePicker label="Drop-off" value={to} onChange={setTo} />
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="vip-name" className={labelCls}>Customer name *</Label>
              <Input id="vip-name" required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} className={inputCls} />
            </div>
            <div>
              <Label htmlFor="vip-phone" className={labelCls}>Phone</Label>
              <Input id="vip-phone" type="tel" maxLength={30} value={phone} onChange={(e) => setPhone(e.target.value)} className={inputCls} />
            </div>
            <div>
              <Label htmlFor="vip-passengers" className={labelCls}>Passengers *</Label>
              <select id="vip-passengers" value={passengers} onChange={(e) => setPassengers(Number(e.target.value))} className={field}>
                {Array.from({ length: VIP_MAX_PASSENGERS }, (_, i) => i + 1).map((n) => <option key={n} value={n} className="bg-[#171717]">{n}</option>)}
              </select>
            </div>
            <div>
              <Label htmlFor="vip-price" className={labelCls}>Price ($) *</Label>
              <Input id="vip-price" required inputMode="decimal" placeholder="350" value={price} onChange={(e) => setPrice(e.target.value)} className={inputCls} />
            </div>
          </div>
          <label className="flex items-center gap-2 text-sm text-white cursor-pointer">
            <input type="checkbox" checked={paid} onChange={(e) => setPaid(e.target.checked)} className="w-4 h-4 accent-[#FCC300]" /> Paid
          </label>
          <div>
            <Label htmlFor="vip-driver" className={labelCls}>Driver</Label>
            <select id="vip-driver" value={driverId} onChange={(e) => setDriverId(e.target.value)} className={field}>
              <option value="" className="bg-[#171717]">No driver yet</option>
              {trip?.driverId && !drivers.some((d) => d.id === trip.driverId) && (
                <option value={trip.driverId} className="bg-[#171717]">{trip.driverName ?? "Current driver"}</option>
              )}
              {drivers.map((d) => <option key={d.id} value={d.id} className="bg-[#171717]">{d.first_name} {d.last_name}</option>)}
            </select>
          </div>
          <div>
            <Label htmlFor="vip-notes" className={labelCls}>Notes</Label>
            <Textarea id="vip-notes" rows={3} maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)}
              className="bg-white/5 border-white/10 text-white rounded-xl focus:border-[#FCC300]" />
          </div>
          {error && (
            <div role="alert" className="flex items-start gap-2 bg-red-500/10 border border-red-500/20 rounded-xl px-3 py-2">
              <AlertTriangle className="w-4 h-4 text-red-400 flex-shrink-0 mt-0.5" /><p className="text-red-400 text-sm">{error}</p>
            </div>
          )}
          <Button type="submit" disabled={busy} className="w-full bg-[#FCC300] hover:bg-[#FFD54A] text-[#0A0A0A] font-semibold h-11 rounded-xl">
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : trip ? "Save Changes" : "Add VIP Trip"}
          </Button>
        </form>
        {trip && (
          <div className="mt-4 pt-4 border-t border-white/10">
            {!confirmDelete ? (
              <button onClick={() => setConfirmDelete(true)} className="inline-flex items-center gap-1.5 text-sm text-red-400 hover:text-red-300">
                <Trash2 className="w-4 h-4" /> Delete trip
              </button>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm text-[#D4D4D8] mr-1">Delete this VIP trip for good?</span>
                <Button size="sm" variant="outline" disabled={busy} onClick={() => send(`/api/vip-trips?id=${trip.id}`, { method: "DELETE" })}
                  className="border-red-500/40 text-red-400 hover:bg-red-500/10">Delete</Button>
                <Button size="sm" variant="ghost" disabled={busy} onClick={() => setConfirmDelete(false)} className="text-[#A1A1AA]">Keep it</Button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
