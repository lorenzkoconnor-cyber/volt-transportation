"use client";

// Weekly availability + one-off date changes for one employee (migration 045).
// Owners/managers edit anyone (pick from `employees`); everyone else edits
// their own. Dispatch reads this to list who can drive a run.

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { formatDateLong } from "@/lib/format";
import {
  WEEKDAYS, validateWindow, windowText, type DayChange, type WeeklyWindow,
} from "@/lib/availability";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CalendarOff, Loader2, Plus, X } from "lucide-react";

/* eslint-disable @typescript-eslint/no-explicit-any */

interface Emp { id: string; first_name: string; last_name: string; role: string }

const inputCls = "bg-white/5 border-white/10 text-white h-9 rounded-lg focus:border-[#FCC300] [color-scheme:dark] text-sm";

export default function AvailabilityEditor({
  employeeId, employees, editorId, today, onChanged,
}: {
  employeeId: string;
  /** Owners/managers: everyone they can edit. Omit for "my availability". */
  employees?: Emp[];
  editorId: string | null;
  today: string;
  onChanged?: () => void;
}) {
  const sb = createClient() as any;
  const [who, setWho] = useState(employeeId);
  const [weekly, setWeekly] = useState<WeeklyWindow[]>([]);
  const [days, setDays] = useState<DayChange[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [adding, setAdding] = useState<{ weekday: number; start: string; end: string } | null>(null);
  const [change, setChange] = useState({ date: today, kind: "off" as "off" | "available", start: "08:00", end: "16:00", notes: "" });

  useEffect(() => { setWho(employeeId); }, [employeeId]); // eslint-disable-line react-hooks/set-state-in-effect

  const load = useCallback(async () => {
    if (!who) return;
    const [w, d] = await Promise.all([
      sb.from("employee_availability").select("id, employee_id, weekday, start_time, end_time")
        .eq("employee_id", who).order("weekday").order("start_time"),
      sb.from("employee_availability_days").select("id, employee_id, avail_date, kind, start_time, end_time, notes")
        .eq("employee_id", who).gte("avail_date", today).order("avail_date").order("start_time"),
    ]);
    const err = w.error ?? d.error;
    setError(err ? (err.message.includes("employee_availability") ? "Availability isn't set up in the database yet (migration 045)." : err.message) : "");
    setWeekly(w.data ?? []);
    setDays(d.data ?? []);
    setLoading(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [who, today]);

  useEffect(() => { setLoading(true); load(); }, [load]); // eslint-disable-line react-hooks/set-state-in-effect

  const run = async (fn: () => Promise<{ error: any } | void>) => {
    setBusy(true);
    setError("");
    const res = await fn();
    setBusy(false);
    if (res && res.error) {
      const m: string = res.error.message;
      setError(m.includes("row-level security") ? "You can only change your own availability."
        : m.includes("employee_availability") ? "Can't save yet: availability isn't set up in the database (migration 045)."
        : m);
      return false;
    }
    await load();
    onChanged?.();
    return true;
  };

  const addWeekly = async () => {
    if (!adding) return;
    const problem = validateWindow({ start_time: adding.start, end_time: adding.end });
    if (problem) { setError(problem); return; }
    const ok = await run(() => sb.from("employee_availability").insert({
      employee_id: who, weekday: adding.weekday, start_time: adding.start, end_time: adding.end, updated_by: editorId,
    }));
    if (ok) setAdding(null);
  };

  const removeWeekly = (id: string) => run(() => sb.from("employee_availability").delete().eq("id", id));

  const addChange = async () => {
    if (!change.date) { setError("Pick a date."); return; }
    if (change.date < today) { setError("Pick today or a later date."); return; }
    if (change.kind === "available") {
      const problem = validateWindow({ start_time: change.start, end_time: change.end });
      if (problem) { setError(problem); return; }
    }
    await run(async () => {
      // "Off" replaces anything else that day; new hours replace an "off".
      const clear = sb.from("employee_availability_days").delete().eq("employee_id", who).eq("avail_date", change.date);
      const { error: delErr } = change.kind === "off" ? await clear : await clear.eq("kind", "off");
      if (delErr) return { error: delErr };
      return sb.from("employee_availability_days").insert({
        employee_id: who, avail_date: change.date, kind: change.kind,
        start_time: change.kind === "available" ? change.start : null,
        end_time: change.kind === "available" ? change.end : null,
        notes: change.notes.trim() || null, updated_by: editorId,
      });
    });
  };

  const removeChange = (id: string) => run(() => sb.from("employee_availability_days").delete().eq("id", id));

  const byDate = days.reduce<Record<string, DayChange[]>>((m, d) => { (m[d.avail_date] ??= []).push(d); return m; }, {});

  return (
    <div className="space-y-5">
      {employees && (
        <div>
          <Label className="text-[#A1A1AA] text-xs mb-1.5 block">Employee</Label>
          <select value={who} onChange={(e) => { setWho(e.target.value); setAdding(null); }}
            className="w-full h-10 bg-white/5 border border-white/10 text-white rounded-xl px-3 text-sm focus:outline-none focus:border-[#FCC300]">
            {employees.map((e) => (
              <option key={e.id} value={e.id} className="bg-[#171717]">{e.first_name} {e.last_name}</option>
            ))}
          </select>
        </div>
      )}

      {error && <p className="text-red-400 text-xs bg-red-500/10 rounded-lg px-3 py-2">{error}</p>}

      {loading ? (
        <div className="flex justify-center py-8"><Loader2 className="w-6 h-6 text-[#FCC300] animate-spin" /></div>
      ) : (
        <>
          <div>
            <h3 className="text-white font-semibold text-sm">Every week</h3>
            <p className="text-[#A1A1AA] text-xs mb-2">Hours free to drive or work. A day with no hours is a day off.</p>
            <div className="rounded-xl border border-white/8 divide-y divide-white/5">
              {WEEKDAYS.map((wd) => {
                const list = weekly.filter((w) => w.weekday === wd.n);
                const isAdding = adding?.weekday === wd.n;
                return (
                  <div key={wd.n} className="px-3 py-2.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="w-10 text-sm text-white font-medium">{wd.short}</span>
                      {list.length ? list.map((w) => (
                        <span key={w.id} className="inline-flex items-center gap-1 rounded-lg bg-green-500/12 border border-green-500/30 text-green-300 text-xs px-2 py-1">
                          {windowText(w)}
                          <button type="button" disabled={busy} onClick={() => removeWeekly(w.id!)} aria-label={`Remove ${wd.long} ${windowText(w)}`}
                            className="hover:text-red-400"><X className="w-3 h-3" /></button>
                        </span>
                      )) : <span className="text-[#A1A1AA] text-xs">Off</span>}
                      {!isAdding && (
                        <button type="button" onClick={() => { setError(""); setAdding({ weekday: wd.n, start: list.length ? "16:00" : "06:00", end: list.length ? "22:00" : "14:00" }); }}
                          className="ml-auto inline-flex items-center gap-1 text-[#FCC300] hover:text-[#FFD54A] text-xs font-medium">
                          <Plus className="w-3.5 h-3.5" /> Hours
                        </button>
                      )}
                    </div>
                    {isAdding && (
                      <div className="flex items-end gap-2 mt-2 flex-wrap">
                        <div>
                          <Label className="text-[#A1A1AA] text-[11px] mb-1 block">From</Label>
                          <Input type="time" value={adding.start} onChange={(e) => setAdding({ ...adding, start: e.target.value })} className={`${inputCls} w-32`} />
                        </div>
                        <div>
                          <Label className="text-[#A1A1AA] text-[11px] mb-1 block">To</Label>
                          <Input type="time" value={adding.end} onChange={(e) => setAdding({ ...adding, end: e.target.value })} className={`${inputCls} w-32`} />
                        </div>
                        <Button type="button" size="sm" disabled={busy} onClick={addWeekly}
                          className="bg-[#FCC300] hover:bg-[#FFD54A] text-[#0A0A0A] font-semibold h-9">
                          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : "Add"}
                        </Button>
                        <button type="button" onClick={() => setAdding(null)} className="text-[#A1A1AA] hover:text-white text-xs h-9">Cancel</button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <div>
            <h3 className="text-white font-semibold text-sm">Changes for one day</h3>
            <p className="text-[#A1A1AA] text-xs mb-2">A day off or different hours on a date. It replaces the weekly hours for that day only.</p>
            <div className="rounded-xl border border-white/8 p-3 space-y-3">
              <div className="grid grid-cols-2 gap-2 p-1 bg-white/5 rounded-lg">
                {(["off", "available"] as const).map((k) => (
                  <button key={k} type="button" onClick={() => setChange({ ...change, kind: k })}
                    className={`py-1.5 rounded-md text-xs font-medium transition-colors ${change.kind === k ? "bg-[#FCC300] text-[#0A0A0A]" : "text-[#A1A1AA] hover:text-white"}`}>
                    {k === "off" ? "Off all day" : "Different hours"}
                  </button>
                ))}
              </div>
              <div className="flex items-end gap-2 flex-wrap">
                <div>
                  <Label className="text-[#A1A1AA] text-[11px] mb-1 block">Date</Label>
                  <Input type="date" min={today} value={change.date} onChange={(e) => setChange({ ...change, date: e.target.value })} className={`${inputCls} w-40`} />
                </div>
                {change.kind === "available" && (
                  <>
                    <div>
                      <Label className="text-[#A1A1AA] text-[11px] mb-1 block">From</Label>
                      <Input type="time" value={change.start} onChange={(e) => setChange({ ...change, start: e.target.value })} className={`${inputCls} w-32`} />
                    </div>
                    <div>
                      <Label className="text-[#A1A1AA] text-[11px] mb-1 block">To</Label>
                      <Input type="time" value={change.end} onChange={(e) => setChange({ ...change, end: e.target.value })} className={`${inputCls} w-32`} />
                    </div>
                  </>
                )}
              </div>
              <Input value={change.notes} onChange={(e) => setChange({ ...change, notes: e.target.value })}
                placeholder="Note (optional) — doctor's appointment, vacation…" className={inputCls} />
              <Button type="button" size="sm" disabled={busy} onClick={addChange}
                className="bg-[#FCC300] hover:bg-[#FFD54A] text-[#0A0A0A] font-semibold h-9">
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : change.kind === "off" ? "Add day off" : "Add hours for this day"}
              </Button>
            </div>

            {Object.keys(byDate).length > 0 && (
              <div className="mt-3 rounded-xl border border-white/8 divide-y divide-white/5">
                {Object.entries(byDate).map(([date, list]) => (
                  <div key={date} className="px-3 py-2.5 flex items-center gap-2 flex-wrap">
                    <span className="text-sm text-white font-medium w-full sm:w-auto sm:min-w-[170px]">
                      {formatDateLong(date).split(",").slice(0, 2).join(",")}
                    </span>
                    {list.map((c) => (
                      <span key={c.id} title={c.notes ?? undefined}
                        className={`inline-flex items-center gap-1 rounded-lg text-xs px-2 py-1 border ${c.kind === "off"
                          ? "bg-red-500/10 border-red-500/30 text-red-300" : "bg-green-500/12 border-green-500/30 text-green-300"}`}>
                        {c.kind === "off" ? <><CalendarOff className="w-3 h-3" /> Off</> : windowText({ start_time: c.start_time!, end_time: c.end_time! })}
                        {c.notes && <span className="opacity-70">· {c.notes}</span>}
                        <button type="button" disabled={busy} onClick={() => removeChange(c.id!)} aria-label="Remove this change"
                          className="hover:text-red-400"><X className="w-3 h-3" /></button>
                      </span>
                    ))}
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
