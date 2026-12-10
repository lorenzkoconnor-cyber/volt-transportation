"use client";

// Pick the driver for one run. Drivers whose availability covers the whole
// run (src/lib/availability.ts) are listed first; the rest are greyed out with
// the reason and can still be picked after a warning. Nothing is assigned
// until staff choose.

import type { DriverOption } from "@/lib/availability";
import { AlertTriangle, CheckCircle2, UserX } from "lucide-react";

function confirmUnavailable(o: DriverOption): boolean {
  return window.confirm(`${o.name} isn't available for this run: ${o.reason}.\n\nAssign ${o.name.split(" ")[0]} anyway?`);
}

function confirmWarning(o: DriverOption): boolean {
  return !o.warning || window.confirm(`Heads up: ${o.name} would have ${o.warning}.\n\nAssign anyway?`);
}

/** Compact dropdown for a van already on the trip. */
export function DriverSelect({
  value, options, disabled, onChange,
}: {
  value: string;
  options: DriverOption[];
  disabled?: boolean;
  onChange: (driverId: string) => void;
}) {
  const avail = options.filter((o) => o.available);
  const not = options.filter((o) => !o.available);
  const current = options.find((o) => o.id === value);
  return (
    <div className="flex items-center gap-2 flex-wrap">
      <select
        value={value}
        disabled={disabled}
        onChange={(e) => {
          const o = options.find((x) => x.id === e.target.value);
          if (o && (o.available ? !confirmWarning(o) : !confirmUnavailable(o))) { e.target.value = value; return; }
          onChange(e.target.value);
        }}
        aria-label="Driver"
        className={`bg-white/5 border text-xs rounded-lg px-2 py-1 focus:outline-none focus:border-[#FCC300] ${
          current && !current.available ? "border-yellow-500/40 text-yellow-300" : "border-white/10 text-[#A1A1AA]"}`}
      >
        <option value="" className="bg-[#171717]">No driver{!value ? ` — ${avail.length} available` : ""}</option>
        <optgroup label={`Available (${avail.length})`} className="bg-[#171717]">
          {avail.map((o) => (
            <option key={o.id} value={o.id} className="bg-[#171717] text-white">
              {o.name} · {o.hours}{o.warning ? " ⚠" : ""}
            </option>
          ))}
        </optgroup>
        {not.length > 0 && (
          <optgroup label="Not available" className="bg-[#171717]">
            {not.map((o) => (
              <option key={o.id} value={o.id} className="bg-[#171717] text-[#71717A]">
                {o.name} — {o.reason}
              </option>
            ))}
          </optgroup>
        )}
      </select>
      {current && !current.available && (
        <span className="flex items-center gap-1 text-yellow-400 text-[11px]" title={current.reason ?? undefined}>
          <AlertTriangle className="w-3 h-3" /> {current.reason}
        </span>
      )}
      {current?.available && current.warning && (
        <span className="flex items-center gap-1 text-yellow-400 text-[11px]">
          <AlertTriangle className="w-3 h-3" /> {current.warning}
        </span>
      )}
    </div>
  );
}

/** Full list for the Assign Vehicle modal. */
export function DriverList({
  value, options, onChange,
}: {
  value: string;
  options: DriverOption[];
  onChange: (driverId: string) => void;
}) {
  const avail = options.filter((o) => o.available);
  const not = options.filter((o) => !o.available);
  const row = (o: DriverOption) => {
    const picked = value === o.id;
    return (
      <button
        key={o.id}
        type="button"
        onClick={() => {
          if (picked) { onChange(""); return; }
          if (o.available ? confirmWarning(o) : confirmUnavailable(o)) onChange(o.id);
        }}
        aria-pressed={picked}
        className={`w-full text-left rounded-xl px-3 py-2 border transition-colors flex items-center gap-3 ${
          picked
            ? o.available ? "border-[#FCC300] bg-[#FCC300]/10" : "border-yellow-500/60 bg-yellow-500/10"
            : o.available ? "border-white/10 bg-white/5 hover:border-white/25" : "border-white/5 bg-transparent opacity-55 hover:opacity-80"
        }`}
      >
        {o.available
          ? <CheckCircle2 className={`w-4 h-4 flex-shrink-0 ${picked ? "text-[#FCC300]" : "text-green-400"}`} />
          : <UserX className="w-4 h-4 flex-shrink-0 text-[#71717A]" />}
        <span className="flex-1 min-w-0">
          <span className={`block text-sm font-medium ${o.available ? "text-white" : "text-[#A1A1AA]"}`}>{o.name}</span>
          <span className="block text-[11px] text-[#A1A1AA] truncate">
            {o.available ? `Available ${o.hours}` : o.reason}
          </span>
          {o.warning && <span className="block text-[11px] text-yellow-400">⚠ {o.warning}</span>}
        </span>
        {picked && <span className="text-[10px] uppercase tracking-wide text-[#FCC300]">Picked</span>}
      </button>
    );
  };
  return (
    <div className="space-y-3">
      <div>
        <div className="text-[11px] uppercase tracking-wide text-green-400/80 mb-1.5">Available for this run ({avail.length})</div>
        {avail.length ? <div className="space-y-1.5">{avail.map(row)}</div> : (
          <p className="text-[#A1A1AA] text-xs">Nobody&apos;s availability covers this whole run. Pick someone below, or update availability on the Schedule page.</p>
        )}
      </div>
      {not.length > 0 && (
        <div>
          <div className="text-[11px] uppercase tracking-wide text-[#71717A] mb-1.5">Not available</div>
          <div className="space-y-1.5">{not.map(row)}</div>
        </div>
      )}
      <p className="text-[#A1A1AA] text-[11px]">{value ? "Tap the picked driver again to assign later." : "No driver picked — you can assign one later."}</p>
    </div>
  );
}
