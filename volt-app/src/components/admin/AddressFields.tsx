"use client";

// Street, ZIP, city and state in separate fields. Typing the ZIP fills in the
// city and state, which staff can still change.

import { useId, useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Loader2 } from "lucide-react";
import type { AddressParts } from "@/lib/address";

const inputCls = "bg-white/5 border-white/10 text-white placeholder:text-[#A1A1AA]/40 h-10 rounded-xl focus:border-[#FCC300]";

export function AddressFields({ label, value, onChange }: {
  label: string;                                  // "Pickup address"
  value: AddressParts;
  onChange: (update: (prev: AddressParts) => AddressParts) => void;
}) {
  const id = useId();
  const [looking, setLooking] = useState(false);
  const [hint, setHint] = useState("");
  const latest = useRef("");

  const set = (key: keyof AddressParts, v: string) => onChange((a) => ({ ...a, [key]: v }));

  const setZip = async (raw: string) => {
    const zip = raw.replace(/\D/g, "").slice(0, 5);
    latest.current = zip;
    set("zip", zip);
    setHint("");
    if (zip.length !== 5) { setLooking(false); return; }
    setLooking(true);
    try {
      const res = await fetch(`/api/zip/${zip}`);
      const data = await res.json().catch(() => ({}));
      if (latest.current !== zip) return; // the ZIP changed while we were asking
      if (res.ok) onChange((a) => ({ ...a, city: data.city, state: data.state }));
      else setHint("Couldn't find that ZIP. Type the city and state.");
    } catch {
      if (latest.current === zip) setHint("Couldn't look up the ZIP. Type the city and state.");
    }
    if (latest.current === zip) setLooking(false);
  };

  return (
    <fieldset className="space-y-3 min-w-0">
      <legend className="text-white text-sm font-medium mb-2">{label}</legend>
      <div>
        <Label htmlFor={`${id}-street`} className="text-[#A1A1AA] text-xs mb-1.5 block">Street address *</Label>
        <Input id={`${id}-street`} value={value.street} placeholder="123 Main St, Apt 4" maxLength={150} className={inputCls}
          autoComplete="off" onChange={(e) => set("street", e.target.value)} />
      </div>
      <div className="grid grid-cols-[6.5rem_1fr_4.5rem] gap-3">
        <div>
          <Label htmlFor={`${id}-zip`} className="text-[#A1A1AA] text-xs mb-1.5 flex items-center gap-1.5">
            ZIP code * {looking && <Loader2 className="w-3 h-3 animate-spin text-[#FCC300]" aria-label="Looking up ZIP" />}
          </Label>
          <Input id={`${id}-zip`} value={value.zip} inputMode="numeric" placeholder="31904" className={inputCls}
            autoComplete="off" onChange={(e) => setZip(e.target.value)} />
        </div>
        <div>
          <Label htmlFor={`${id}-city`} className="text-[#A1A1AA] text-xs mb-1.5 block">City *</Label>
          <Input id={`${id}-city`} value={value.city} placeholder="Columbus" maxLength={60} className={inputCls}
            autoComplete="off" onChange={(e) => set("city", e.target.value)} />
        </div>
        <div>
          <Label htmlFor={`${id}-state`} className="text-[#A1A1AA] text-xs mb-1.5 block">State *</Label>
          <Input id={`${id}-state`} value={value.state} placeholder="GA" maxLength={2} className={`${inputCls} uppercase`}
            autoComplete="off" onChange={(e) => set("state", e.target.value.toUpperCase())} />
        </div>
      </div>
      {hint && <p role="status" className="text-orange-300 text-xs">{hint}</p>}
    </fieldset>
  );
}
