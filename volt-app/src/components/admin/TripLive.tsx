"use client";

// ─── Live details on a Dispatch trip card ─────────────────────────────────────
// Replaced the separate Live board (owner, 2026-12-18): each trip card shows its
// own warnings, rider names and messages, and where its van is. Office staff can
// tap a driver's next step for them (driver forgot, or their phone died).

import { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, Clock, Info, MessageSquare, Send } from "lucide-react";
import VanProgressBar from "@/components/driver/VanProgressBar";
import { MESSAGE_MAX, clockLabel, terminalShort, type RunIssue, type RunRider } from "@/lib/driver-run";
import { boardedCount, inRoute, messageIssues, officeStatus, type LiveRun } from "@/lib/dispatch-live";
import type { OpsSettings, RunPayload } from "@/lib/driver-runs-server";

export interface LiveData {
  runs: RunPayload[];
  settings: OpsSettings;
  shifts: Record<string, string | null>;
  riders: Record<string, RunRider[]>;   // every booked trip that day, van or not
}

/** Runs and riders for a day, refreshed every 20 seconds while the page is in view. */
export function useDispatchLive(date: string, enabled: boolean, refreshKey: unknown) {
  const [state, setState] = useState<{ date: string; data: LiveData; now: number } | null>(null);
  const [error, setError] = useState("");
  const seq = useRef(0);

  const reload = useCallback(async () => {
    if (!enabled) return;
    const mine = ++seq.current;
    try {
      const res = await fetch(`/api/driver-runs?date=${date}&riders=1`, { cache: "no-store" });
      const json = await res.json();
      if (mine !== seq.current) return;
      if (!res.ok) throw new Error(json.error);
      setState({ date, data: json, now: Date.now() });
      setError("");
    } catch {
      if (mine === seq.current) setError("Live trip details didn't load. Trying again shortly.");
    }
  }, [date, enabled]);

  useEffect(() => {
    const first = setTimeout(reload, 0);
    const t = setInterval(() => { if (document.visibilityState === "visible") reload(); }, 20_000);
    return () => { clearTimeout(first); clearInterval(t); };
  }, [reload, refreshKey]);

  // Never show one day's riders under another day.
  const current = state?.date === date ? state : null;
  return { live: current?.data ?? null, now: current?.now ?? 0, error, reload };
}

export function boardedText(riders: RunRider[]): string {
  const c = boardedCount(riders);
  return `${c.boarded}/${c.total} boarded${c.noShow ? ` · ${c.noShow} no-show` : ""}`;
}

/** Warnings about this trip, worst first. */
export function TripWarnings({ issues }: { issues: RunIssue[] }) {
  if (!issues.length) return null;
  const sorted = [...issues].sort((a, b) => (a.level === b.level ? 0 : a.level === "alert" ? -1 : 1));
  return (
    <div className="px-5 py-2.5 border-b border-white/8 space-y-1.5 bg-red-500/[0.04]">
      {sorted.map((i) => (
        <div key={i.key} className={`text-sm flex items-start gap-2 ${i.level === "alert" ? "text-red-300" : "text-yellow-300"}`}>
          {i.level === "alert" ? <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" /> : <Info className="w-4 h-4 shrink-0 mt-0.5" />}
          <span>{i.text}</span>
        </div>
      ))}
    </div>
  );
}

/** Who's on this trip and their ATL terminal, plus messages from their tracking page. */
export function TripRiders({ riders, replyRun, driverName, now, onChanged }: {
  riders: RunRider[];
  replyRun: string | null;   // tripVehicleId to reply through; null until a van is assigned
  driverName: string | null;
  now: number;
  onChanged: () => Promise<void> | void;
}) {
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (!riders.length) return null;

  const reply = async (reservationId: string) => {
    if (!replyRun || busy) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/driver-runs/${replyRun}/contact`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reservationId, mode: "text", body: draft }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok) { setDraft(""); setReplyTo(null); await onChanged(); }
      else setError(json.error ?? "That didn't send.");
    } catch { setError("No connection. Try again."); }
    setBusy(false);
  };

  const chats = riders.filter((r) => r.messages.length && !r.boarded && !r.noShow);
  const waiting = new Set(messageIssues(riders, now).map((i) => i.key));
  return (
    <div className="px-5 py-3 border-b border-white/8 space-y-2">
      <ul className="flex flex-wrap gap-x-5 gap-y-1.5">
        {riders.map((r) => (
          <li key={r.reservationId} className="text-sm flex items-center gap-1.5">
            {r.boarded && <CheckCircle2 className="w-3.5 h-3.5 text-green-400" aria-label="Boarded" />}
            <span className={r.noShow ? "text-[#71717A] line-through" : "text-white"}>{r.name}{r.partySize > 1 ? ` (${r.partySize})` : ""}</span>
            <span className="text-[#A1A1AA] text-xs">{terminalShort(r.terminal)}{r.noShow ? " · no-show" : ""}</span>
          </li>
        ))}
      </ul>
      {chats.map((r) => (
        <div key={r.reservationId} className={`rounded-xl px-3 py-2 text-xs space-y-1 max-w-xl ${waiting.has(`msg:${r.reservationId}`) ? "bg-[#FCC300]/[0.07]" : "bg-white/[0.03]"}`}>
          {r.messages.slice(-3).map((m) => (
            <div key={m.id} className={m.from === "rider" ? "text-white" : "text-[#A1A1AA]"}>
              <span className="font-semibold">{m.from === "rider" ? r.name : m.from === "office" ? "Office" : driverName ?? "Driver"}:</span> {m.body}
              <span className="text-[#71717A] ml-1.5">{clockLabel(m.at)}</span>
            </div>
          ))}
          {!replyRun ? <p className="text-[#A1A1AA]">Assign a van to reply here.</p> : replyTo === r.reservationId ? (
            <div className="flex gap-2 pt-1">
              <input value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={MESSAGE_MAX} autoFocus
                onKeyDown={(e) => { if (e.key === "Enter" && draft.trim()) reply(r.reservationId); }}
                placeholder={`Reply to ${r.name.split(" ")[0]} as the office`} aria-label={`Reply to ${r.name}`}
                className="flex-1 min-w-0 rounded-lg bg-white/5 border border-white/15 px-2.5 py-1.5 text-white text-xs" />
              <button className="rounded-lg bg-[#FCC300] text-black px-2.5 disabled:opacity-40" aria-label="Send reply"
                disabled={busy || !draft.trim()} onClick={() => reply(r.reservationId)}>
                <Send className="w-3.5 h-3.5" />
              </button>
              <button className="text-[#A1A1AA] px-1" onClick={() => setReplyTo(null)}>Cancel</button>
            </div>
          ) : (
            <button className="text-[#FCC300] hover:underline flex items-center gap-1"
              onClick={() => { setReplyTo(r.reservationId); setDraft(""); setError(""); }}>
              <MessageSquare className="w-3 h-3" /> Reply as office
            </button>
          )}
        </div>
      ))}
      {error && <p className="text-red-400 text-xs">{error}</p>}
    </div>
  );
}

/** Where one van is, and the driver's next step if the office needs to tap it. */
export function VanLive({ run, live, onChanged }: { run: RunPayload; live: LiveRun; onChanged: () => Promise<void> | void }) {
  const [pending, setPending] = useState<{ body: Record<string, unknown>; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { d, pos } = live;
  const n = d.next;
  const step =
    n.type === "leave_volt" ? { body: { kind: "left_volt" }, text: d.waitsAtAtl ? "Start this ATL pickup? Riders get a text that the van is at ATL." : d.kind === "from_atl" ? `Mark ${run.driver?.firstName ?? "the van"} as left Volt? Riders get the "on the way" text.` : `Mark ${run.driver?.firstName ?? "the van"} as left Volt?` }
    : n.type === "arrive" ? { body: { kind: "arrived_stop", terminal: n.terminal }, text: `Mark the van as arrived at ${terminalShort(n.terminal)}? Riders there get the arrival text.` }
    : n.type === "stop_done" || n.type === "drop_off" ? { body: { kind: "stop_done", terminal: n.terminal }, text: `Mark ${terminalShort(n.terminal)} as done?` }
    : n.type === "back_at_volt" ? { body: { kind: "run_completed" }, text: d.merge?.role === "dropoff" ? "Mark this drop-off as finished? The van stays at ATL for its pickup." : "Mark this trip as back at Volt (finished)?" }
    : null;

  const send = async (body: Record<string, unknown>) => {
    setPending(null);
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/driver-runs/${run.tripVehicleId}`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) setError(json.error ?? "That didn't save.");
      await onChanged();
    } catch { setError("No connection. Try again."); }
    setBusy(false);
  };

  return (
    <div className="px-5 pb-3 space-y-2">
      {inRoute(pos) ? (
        <div className="max-w-xl"><VanProgressBar position={pos} /></div>
      ) : (
        <div className="text-sm flex items-center gap-3 flex-wrap">
          <span className={d.stage === "at_stop" ? "text-[#FCC300]" : "text-[#A1A1AA]"}>{officeStatus(d, pos)}</span>
          {d.stage === "at_stop" && d.waitedMinutes !== null && (
            <span className={`text-xs flex items-center gap-1 ${d.overWait ? "text-red-400" : "text-[#A1A1AA]"}`}><Clock className="w-3 h-3" />{d.waitedMinutes} min at curb</span>
          )}
        </div>
      )}
      {d.stage !== "completed" && (
        <div className="flex items-center gap-4 text-xs flex-wrap">
          {step && (
            <button disabled={busy} className="text-[#FCC300] hover:underline disabled:opacity-40" onClick={() => setPending(step)}>
              Do for driver: {n.label}
            </button>
          )}
          {d.stage === "at_stop" && d.currentStop && (
            <button disabled={busy} className="text-[#A1A1AA] hover:underline"
              onClick={() => setPending({ body: { kind: "stop_reopened", terminal: d.currentStop!.terminal }, text: "Undo the arrival at this terminal?" })}>
              Undo arrival
            </button>
          )}
        </div>
      )}
      {pending && (
        <div className="rounded-xl border border-[#FCC300]/30 bg-[#FCC300]/5 px-3 py-2 flex items-center justify-between gap-3 flex-wrap">
          <span className="text-white text-sm">{pending.text}</span>
          <span className="flex gap-2">
            <button className="text-[#A1A1AA] text-xs px-3 py-1.5 rounded-lg border border-white/15" onClick={() => setPending(null)}>Cancel</button>
            <button className="text-black text-xs font-semibold px-3 py-1.5 rounded-lg bg-[#FCC300]" onClick={() => send(pending.body)}>Yes, do it</button>
          </span>
        </div>
      )}
      {error && <p className="text-red-400 text-xs">{error}</p>}
    </div>
  );
}
