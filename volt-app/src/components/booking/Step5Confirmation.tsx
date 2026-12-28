"use client";

import { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { CheckCircle, Calendar, MapPin, Users, MessageSquare, Download, Plane, Loader2 } from "lucide-react";
import {
  type BookingSearch,
  type Passenger,
  type DepartureSlot,
  calcPrice,
  money,
  formatDate,
  placeLabel,
  flightDirection,
  flightSummary,
  slotTimes,
} from "@/lib/booking";
import type { MilitaryResult } from "@/components/booking/Step4Checkout";
import { museumSummary } from "./TripNotices";
import { fareDate } from "@/lib/holiday";
import { codeLabel } from "@/lib/discount-codes";
import { BOOSTER_FEE_CENTS } from "@/lib/booster";
import { useAppSettings } from "@/context/SettingsContext";
import AtlPickupVideo from "@/components/ui/AtlPickupVideo";
import { ATL_PICKUP, ATL_PICKUP_ARRIVED, ATL_PICKUP_STEPS } from "@/lib/atl-pickup";

interface Props {
  confirmationNumber: string;
  search: BookingSearch;
  outbound: DepartureSlot;
  returnSlot: DepartureSlot | null;
  primary: Passenger;
  military?: MilitaryResult;
}

const hrs = (h: number) => `${h} hour${h === 1 ? "" : "s"}`;
function reminderLine(r: { firstEnabled: boolean; firstHours: number; secondEnabled: boolean; secondHours: number }): string {
  const when = [r.firstEnabled && hrs(r.firstHours), r.secondEnabled && hrs(r.secondHours)].filter(Boolean);
  return when.length ? `Reminder texts are sent ${when.join(" and ")} before departure` : "";
}

export default function Step5Confirmation({
  confirmationNumber,
  search,
  outbound,
  returnSlot,
  primary,
  military = { applied: false, pending: false },
}: Props) {
  const settings = useAppSettings();
  const priced = calcPrice(search, {
    pricing: settings.pricing, militaryAmount: settings.military.amount,
    militaryDiscount: military.applied && !military.code,
    legDates: [
      fareDate(outbound.date || search.date, outbound.time, search.from),
      returnSlot ? fareDate(returnSlot.date || search.returnDate, returnSlot.time, search.to) : null,
    ],
  });
  const { lines } = priced;
  const discountCents = military.code ? military.code.discountCents ?? 0 : priced.discountCents;
  const tipCents = military.tipCents ?? 0;
  const total = (priced.subtotalCents - discountCents + priced.boosterCents + tipCents) / 100;
  const discountLabel = military.code
    ? `Discount Code ${military.code.code} (${codeLabel(military.code)})`
    : "Military Discount";
  const outboundFlight = search.hasFlight ? flightSummary(search.outboundFlight, flightDirection(search.from)) : "";
  const returnFlight = search.hasFlight && returnSlot ? flightSummary(search.returnFlight, flightDirection(search.to)) : "";
  const museum = museumSummary(search, outbound, returnSlot);
  const [texting, setTexting] = useState<"idle" | "busy" | "sent" | "error">("idle");
  const [textMsg, setTextMsg] = useState("");
  const textConfirmation = async () => {
    setTexting("busy");
    try {
      const res = await fetch("/api/booking/text-confirmation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmationNumber }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "We couldn't send your confirmation.");
      setTexting("sent");
      setTextMsg(`Sent to ${data.sentTo}.`);
    } catch (err) {
      setTexting("error");
      setTextMsg(err instanceof Error ? err.message : "We couldn't send your confirmation.");
    }
  };
  const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

  const downloadReceipt = () => {
    const rows = lines
      .map((l) => `<tr><td>${l.label}</td><td style="text-align:right">$${l.amount}</td></tr>`)
      .join("") +
      (discountCents > 0
        ? `<tr><td style="color:#059669">${esc(discountLabel)}</td><td style="text-align:right;color:#059669">−$${money(discountCents / 100)}</td></tr>`
        : "") +
      (tipCents > 0 ? `<tr><td>Tip</td><td style="text-align:right">$${money(tipCents / 100)}</td></tr>` : "");
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>Volt Receipt ${confirmationNumber}</title>
      <style>
        body{font-family:-apple-system,Segoe UI,Roboto,sans-serif;max-width:520px;margin:40px auto;padding:0 24px;color:#111}
        h1{color:#FCC300;margin-bottom:4px}
        .muted{color:#666;font-size:13px}
        .box{border:1px solid #eee;border-radius:12px;padding:20px;margin-top:20px}
        table{width:100%;border-collapse:collapse;margin-top:8px}
        td{padding:6px 0;font-size:14px}
        .total td{border-top:2px solid #111;font-weight:700;font-size:16px;padding-top:10px}
        .conf{font-size:24px;font-weight:700;letter-spacing:2px}
      </style></head><body>
      <h1>Volt Transportation</h1>
      <div class="muted">Booking Receipt</div>
      <div class="box">
        <div class="muted">Confirmation Number</div>
        <div class="conf">${esc(confirmationNumber)}</div>
      </div>
      <div class="box">
        <table>
          <tr><td class="muted">Passenger</td><td style="text-align:right">${esc(primary.name)}</td></tr>
          <tr><td class="muted">${returnSlot ? "Outbound" : "Route"}</td><td style="text-align:right">${placeLabel(search.from, search.columbusStop)} → ${placeLabel(search.to, search.columbusStop)}</td></tr>
          <tr><td class="muted">${returnSlot ? "Outbound Date" : "Date"}</td><td style="text-align:right">${formatDate(outbound.date || search.date)} · ${slotTimes(outbound, search.to)}</td></tr>
          ${outboundFlight ? `<tr><td class="muted">${returnSlot ? "Outbound Flight" : "Flight"}</td><td style="text-align:right">${esc(outboundFlight)}</td></tr>` : ""}
          ${returnSlot ? `<tr><td class="muted">Return</td><td style="text-align:right">${placeLabel(search.to, search.columbusStop)} → ${placeLabel(search.from, search.columbusStop)}</td></tr>
          <tr><td class="muted">Return Date</td><td style="text-align:right">${formatDate(returnSlot.date || search.returnDate)} · ${slotTimes(returnSlot, search.from)}</td></tr>` : ""}
          ${returnFlight ? `<tr><td class="muted">Return Flight</td><td style="text-align:right">${esc(returnFlight)}</td></tr>` : ""}
          ${museum ? `<tr><td class="muted">Columbus Stop</td><td style="text-align:right">${esc(museum)}</td></tr>` : ""}
          <tr><td class="muted">Contact</td><td style="text-align:right">${esc(primary.phone)}</td></tr>
        </table>
      </div>
      <div class="box">
        <table>
          ${rows}
          <tr class="total"><td>${military.pending ? "Card Hold (not yet charged)" : "Total Paid"}</td><td style="text-align:right">$${money(total)}</td></tr>
        </table>
      </div>
      <p class="muted" style="margin-top:24px">Thank you for riding with Volt Transportation. Questions? Visit volt-transportation.com</p>
      <script>window.onload=function(){window.print()}</script>
      </body></html>`;
    const w = window.open("", "_blank");
    if (w) {
      w.document.write(html);
      w.document.close();
    }
  };

  return (
    <div className="space-y-6 text-center">
      {/* Success header */}
      <div className="flex flex-col items-center gap-4 py-4">
        <div className="relative">
          <div className="w-20 h-20 rounded-full bg-[#FCC300]/15 flex items-center justify-center">
            <CheckCircle className="w-10 h-10 text-[#FCC300]" />
          </div>
          <div className="absolute inset-0 rounded-full bg-[#FCC300]/10 animate-ping" />
        </div>
        <div>
          <h2 className="text-white text-2xl font-bold mb-1">You&apos;re booked!</h2>
          <p className="text-[#A1A1AA]">
            A confirmation has been sent to {primary.email}{primary.smsConsent ? <> and by text to {primary.phone}</> : null}.
          </p>
        </div>
      </div>

      {/* Confirmation number */}
      <div className="glass rounded-2xl p-6 border border-[#FCC300]/30">
        <p className="text-[#A1A1AA] text-xs uppercase tracking-widest mb-2">Confirmation Number</p>
        <p className="text-white text-3xl font-bold tracking-wider">{confirmationNumber}</p>
        <p className="text-[#A1A1AA] text-xs mt-2">Save this number to manage your reservation</p>
      </div>

      {/* Booking summary */}
      <div className="glass rounded-2xl p-6 text-left space-y-4">
        <h3 className="text-white font-semibold">Booking Summary</h3>
        <div className="space-y-3">
          {[
            {
              icon: MapPin,
              label: returnSlot ? "Outbound" : "Route",
              value: `${placeLabel(search.from, search.columbusStop)} → ${placeLabel(search.to, search.columbusStop)}`,
            },
            { icon: Calendar, label: returnSlot ? "Outbound Date" : "Date", value: `${formatDate(outbound.date || search.date)} · ${slotTimes(outbound, search.to)}` },
            ...(outboundFlight ? [{ icon: Plane, label: returnSlot ? "Outbound Flight" : "Flight", value: outboundFlight }] : []),
            ...(returnSlot
              ? [
                  { icon: MapPin, label: "Return", value: `${placeLabel(search.to, search.columbusStop)} → ${placeLabel(search.from, search.columbusStop)}` },
                  { icon: Calendar, label: "Return Date", value: `${formatDate(returnSlot.date || search.returnDate)} · ${slotTimes(returnSlot, search.from)}` },
                  ...(returnFlight ? [{ icon: Plane, label: "Return Flight", value: returnFlight }] : []),
                ]
              : []),
            ...(museum ? [{ icon: MapPin, label: "Columbus Stop", value: museum }] : []),
            {
              icon: Users,
              label: "Passengers",
              value: `${search.adults} adult${search.adults > 1 ? "s" : ""}${search.children > 0 ? ` · ${search.children} child${search.children > 1 ? "ren" : ""}` : ""}`,
            },
            { icon: MessageSquare, label: "Contact", value: primary.phone },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.label} className="flex items-start gap-3">
                <div className="w-8 h-8 rounded-lg bg-[#FCC300]/15 flex items-center justify-center flex-shrink-0">
                  <Icon className="w-4 h-4 text-[#FCC300]" />
                </div>
                <div>
                  <div className="text-[#A1A1AA] text-xs">{item.label}</div>
                  <div className="text-white text-sm font-medium">{item.value}</div>
                </div>
              </div>
            );
          })}
        </div>
        {discountCents > 0 && (
          <div className="flex items-center justify-between text-sm">
            <span className="text-green-400">{discountLabel}</span>
            <span className="text-green-400">−${money(discountCents / 100)}</span>
          </div>
        )}
        {priced.boosterCents > 0 && (
          <div className="flex items-center justify-between text-sm">
            <span className="text-[#A1A1AA]">Child booster seat{priced.boosterCents > BOOSTER_FEE_CENTS ? "s × 2" : ""}</span>
            <span className="text-white">${money(priced.boosterCents / 100)}</span>
          </div>
        )}
        {tipCents > 0 && (
          <div className="flex items-center justify-between text-sm">
            <span className="text-[#A1A1AA]">Tip</span>
            <span className="text-white">${money(tipCents / 100)}</span>
          </div>
        )}
        <div className="border-t border-white/10 pt-4 flex items-center justify-between">
          <span className="text-[#A1A1AA] text-sm">{military.pending ? "Card Hold (not yet charged)" : "Total Paid"}</span>
          <span className="text-white font-bold text-lg">${money(total)}</span>
        </div>
      </div>

      {military.pending && (
        <div className="glass rounded-2xl p-5 text-left border border-yellow-500/25">
          <h3 className="text-yellow-400 font-semibold mb-1 text-sm">Military discount — under review</h3>
          <p className="text-[#A1A1AA] text-sm">
            Thanks for submitting your ID. Your card has a hold for the full fare — nothing is charged yet.
            Once we verify your eligibility we take ${money(settings.military.amount)} off and charge only $
            {money(Math.max(0, total - settings.military.amount))},
            and the discount applies automatically to future bookings. If we can&apos;t verify it, the full fare is charged.
          </p>
        </div>
      )}

      {/* ATL pickups are at the Renaissance Hotel (2026-12-21) */}
      {(search.from === "atl" || (!!returnSlot && search.to === "atl")) && (
        <div className="glass rounded-2xl p-5 text-left border border-[#FCC300]/30">
          <h3 className="text-white font-semibold mb-1">Your ATL pickup: {ATL_PICKUP.name}</h3>
          <p className="text-[#A1A1AA] text-sm mb-3">
            We pick up at the {ATL_PICKUP.fullName} ({ATL_PICKUP.address}), {ATL_PICKUP.near}. After landing:
          </p>
          <AtlPickupVideo className="max-w-[240px] mb-4" />
          <ol className="list-decimal pl-5 space-y-1.5 text-sm text-[#D4D4D8]">
            {ATL_PICKUP_STEPS.map((step) => <li key={step}>{step}</li>)}
          </ol>
          <p className="text-[#D4D4D8] text-sm mt-3">{ATL_PICKUP_ARRIVED} We&apos;ll also send you these directions, plus a quick reminder on the day of your pickup.</p>
        </div>
      )}

      {/* What happens next */}
      <div className="glass rounded-2xl p-5 text-left">
        <h3 className="text-white font-semibold mb-3">What&apos;s Next</h3>
        <ul className="space-y-2">
          {[
            primary.smsConsent
              ? "You'll receive a text (and an email, if you gave one) confirming your pickup details"
              : "You'll receive an email confirming your pickup details",
            `Arrive at your pickup location ${settings.arriveEarlyMinutes} minutes before departure`,
            "Your driver will assist with luggage",
            primary.smsConsent ? reminderLine(settings.reminders) : "",
          ].filter(Boolean).map((item, i) => (
            <li key={i} className="flex items-start gap-2.5 text-sm text-[#A1A1AA]">
              <span className="w-5 h-5 rounded-full bg-[#FCC300]/20 flex items-center justify-center text-[#FCC300] text-xs flex-shrink-0 mt-0.5">
                {i + 1}
              </span>
              {item}
            </li>
          ))}
        </ul>
      </div>

      {/* Actions */}
      <div className="space-y-2">
        <Button
          variant="outline"
          onClick={textConfirmation}
          disabled={texting === "busy"}
          className="w-full border-[#FCC300]/40 text-white hover:bg-[#FCC300]/10"
        >
          {texting === "busy" ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <MessageSquare className="w-4 h-4 mr-2" />}
          {texting === "sent" ? "Send my confirmation again" : "Send me my confirmation"}
        </Button>
        {textMsg && (
          <p className={`text-xs ${texting === "error" ? "text-red-400" : "text-green-400"}`}>{textMsg}</p>
        )}
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Link href="/manage-reservation">
          <Button variant="outline" className="w-full border-white/15 text-white hover:bg-white/5">
            Manage Reservation
          </Button>
        </Link>
        <Button variant="outline" onClick={downloadReceipt} className="w-full border-white/15 text-white hover:bg-white/5">
          <Download className="w-4 h-4 mr-2" />
          Download Receipt
        </Button>
      </div>

      <Link href="/">
        <Button className="w-full bg-[#FCC300] hover:bg-[#FFD54A] text-[#0A0A0A] font-semibold h-12 rounded-xl">
          Back to Home
        </Button>
      </Link>
    </div>
  );
}
