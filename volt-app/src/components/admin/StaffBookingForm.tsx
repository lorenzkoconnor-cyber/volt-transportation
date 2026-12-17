"use client";

// Team Portal booking form — New Reservation and Edit Reservation.
// The trip is picked with the SAME steps riders use online (round trip,
// "I have a flight", airport-time picker), so staff have every option the
// website has. Then customer, passengers, discount, terms and payment.
//
// Prices shown here are a preview; /api/reservations/staff and
// /api/reservations/[id]/edit re-price everything on the server.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Step1Search from "@/components/booking/Step1Search";
import Step2Departures from "@/components/booking/Step2Departures";
import FlightFields from "@/components/booking/FlightFields";
import { StaffCardPayment, type StaffCardHandle } from "@/components/admin/StaffCardPayment";
import { SquareTerminalPayment } from "@/components/admin/SquareTerminalPayment";
import BoosterPicker from "@/components/booking/BoosterPicker";
import TipPicker from "@/components/booking/TipPicker";
import SavedCustomerPicker, { type SavedCustomer } from "@/components/admin/SavedCustomerPicker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  type BookingSearch, type DepartureSlot, type FlightInfo,
  EMPTY_FLIGHT, type LocationKey, placeLabel, bookingFlights, flightDirection, flightSummary, formatDate, slotTimes,
} from "@/lib/booking";
import { formatCents, localDateString } from "@/lib/format";
import { addressError, formatAddress } from "@/lib/address";
import { NO_DOOR, doorForTrip, chooseDoor, dropoffOf, type DoorChoice, type DoorWant } from "@/lib/door-service";
import { MUSEUM } from "@/lib/columbus-stop";
import { fareDate, holidayDatesFor, holidayFareLines, holidayLegCount } from "@/lib/holiday";
import { HolidayNotice, MuseumNotice } from "@/components/booking/TripNotices";
import { AddressFields } from "@/components/admin/AddressFields";
import { codeLabel } from "@/lib/discount-codes";
import { boosterFeeCents, boosterLabel, clampBoosters } from "@/lib/booster";
import { canCustomizeBookings, staffPrice, staffDiscountLabel, type StaffDiscount, type StaffRates } from "@/lib/staff-pricing";
import { useAuth } from "@/context/AuthContext";
import { useAppSettings } from "@/context/SettingsContext";
import { dollars, snapshotPricing, type PricingSnapshot } from "@/lib/settings";
import {
  AlertCircle, ArrowLeftRight, Banknote, CheckCircle2, CreditCard, Gift, Home, Loader2, MapPin, Nfc, Pencil, Plane, Plus,
  ShieldCheck, Sparkles, SplitSquareHorizontal, Ticket, User, X,
} from "lucide-react";

export interface StaffCustomer {
  firstName: string;
  lastName: string;
  phone: string;
  email: string;
}

export interface StaffFormInitial {
  search: BookingSearch;
  outbound: DepartureSlot | null;
  returnSlot: DepartureSlot | null;
  customer: StaffCustomer;
  additional: string[];
  notes: string;
  discount: StaffDiscount;
  // Edit: the booking's door service (fees it was charged) and tip.
  door?: StaffDoor;
  tipCents?: number;
}

export interface StaffDoor extends DoorChoice {
  pickupFeeCents?: number;
  dropoffFeeCents?: number;
}

type Phase = "trip" | "departures" | "details" | "return" | "returnDepartures";
// "stripe" = card typed in here, "square" = tapped on the counter Square Terminal.
type PayMethod = "cash" | "stripe" | "square" | "split" | "comp";
type CardMethod = "stripe" | "square";
const CARD_MIN_CENTS: Record<CardMethod, number> = { stripe: 50, square: 100 };

interface Props {
  mode: "new" | "edit";
  initial: StaffFormInitial;
  reservationId?: string;
  oldTotalCents?: number;
  heldSeats?: Record<string, number>;
  // The outbound has left: only the return leg (and contact details) can change.
  returnOnly?: boolean;
  // Edit: the prices the booking was made at (reservations.pricing_snapshot).
  pricingSnapshot?: Partial<PricingSnapshot> | null;
  // New booking for a saved customer (Customers → "Book new trip"): start
  // fresh with their details instead of picking up an earlier draft.
  skipDraft?: boolean;
}

interface Quote {
  summary: string[];
  oldTotalCents: number;
  newTotalCents: number;
  priceChangeCents: number;
  refundDueAfterCents: number;
}

// ── Booking in progress (New Reservation only) ──────────────────────────────
// Saved for this browser tab so the browser's Back button, a refresh or a
// misclick away doesn't wipe what staff already typed. Each step is also a
// history entry (#trip, #departures, #details), so Back goes to the previous
// step instead of leaving the page. Cleared once the booking is saved.
const DRAFT_KEY = "volt-staff-booking-draft-v2";
const DRAFT_MAX_AGE_MS = 3 * 60 * 60 * 1000;

const PHASE_HASH: Record<Phase, string> = {
  trip: "#trip", departures: "#departures", details: "#details",
  return: "#return-trip", returnDepartures: "#return-departures",
};
const phaseFromHash = (hash: string) =>
  (Object.keys(PHASE_HASH) as Phase[]).find((p) => PHASE_HASH[p] === hash) ?? null;

interface StaffDraft {
  savedAt: number;
  phase: Phase;
  search: BookingSearch;
  tripDraft: BookingSearch | null;
  outbound: DepartureSlot | null;
  returnSlot: DepartureSlot | null;
  pickDraft: { ob: DepartureSlot | null; ret: DepartureSlot | null } | null;
  customer: StaffCustomer;
  additional: string[];
  notes: string;
  discountTab: StaffDiscount["kind"];
  discount: StaffDiscount;
  codeInput: string;
  manualType: "amount" | "percent";
  manualValue: string;
  fareValue: string;
  door: StaffDoor;
  pickupFeeInput: string;
  dropoffFeeInput: string;
  tipCents: number;
}

function loadDraft(): StaffDraft | null {
  try {
    const raw = window.sessionStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const d = JSON.parse(raw) as StaffDraft;
    if (!d.search || !d.customer || Date.now() - d.savedAt > DRAFT_MAX_AGE_MS) return null;
    return d;
  } catch {
    return null;
  }
}

function clearDraft() {
  try { window.sessionStorage.removeItem(DRAFT_KEY); } catch { /* storage unavailable */ }
}

function slotHasLeft(slot: DepartureSlot | null): boolean {
  if (!slot?.date) return false;
  const now = new Date();
  const nowKey = `${localDateString(now)}T${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  return `${slot.date}T${slot.time}` <= nowKey;
}

// Something worth keeping has been typed or picked.
function draftHasContent(d: StaffDraft): boolean {
  const c = d.customer;
  return !!(c.firstName || c.lastName || c.phone || c.email || d.outbound || d.notes || d.additional.some(Boolean) ||
    d.search.outboundFlight.flightNumber || d.tripDraft?.outboundFlight.flightNumber);
}

const inputCls ="bg-white/5 border-white/10 text-white placeholder:text-[#A1A1AA]/40 h-10 rounded-xl focus:border-[#FCC300]";

async function postJson(url: string, body: unknown) {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.ok === false) throw new Error(data.error ?? "Something went wrong.");
  return data;
}

export default function StaffBookingForm({
  mode, initial, reservationId, oldTotalCents = 0, heldSeats, returnOnly = false, pricingSnapshot = null, skipDraft = false,
}: Props) {
  const router = useRouter();
  const isEdit = mode === "edit";
  // Owners/managers can book custom times / private vans, set any price and door fees.
  const { employee } = useAuth();
  const canCustomize = canCustomizeBookings(employee?.role);
  // New bookings use today's prices; edits keep the booking's own prices.
  const settings = useAppSettings();
  const snap = snapshotPricing(pricingSnapshot);
  const rates: StaffRates = isEdit
    ? { pricing: snap.pricing, militaryAmount: snap.militaryAmount }
    : { pricing: settings.pricing, militaryAmount: settings.military.amount };
  const P = rates.pricing;

  // A New Reservation in progress from earlier in this tab (Back / refresh).
  const [restored] = useState<StaffDraft | null>(() => {
    if (isEdit) return null;
    const d = loadDraft();
    // Booking a saved customer: keep a draft only if it's for that same person (a refresh).
    if (d && skipDraft && d.customer.phone !== initial.customer.phone) return null;
    return d;
  });
  const [showRestored, setShowRestored] = useState(() => !!restored && draftHasContent(restored));
  // A departure that has since left can't be booked: pick again.
  const restoredSlotsValid = !!restored && !slotHasLeft(restored.outbound) && !slotHasLeft(restored.returnSlot);
  const R = restored;

  const [phase, setPhaseState] = useState<Phase>(() => {
    if (R) {
      if (!restoredSlotsValid && (R.phase === "details" || R.phase === "departures")) return "departures";
      if (R.phase === "details" && !R.outbound) return R.search ? "departures" : "trip";
      if (R.phase === "trip" || R.phase === "departures" || R.phase === "details") return R.phase;
    }
    return initial.outbound ? "details" : "trip";
  });
  const setPhase = (p: Phase) => {
    if (p !== phase) {
      // Each step is its own history entry, so the browser's Back button
      // returns to the previous step instead of leaving the page.
      try { window.history.pushState(window.history.state, "", PHASE_HASH[p]); } catch { /* ignore */ }
    }
    setPhaseState(p);
    window.scrollTo({ top: 0 });
  };
  useEffect(() => {
    try { window.history.replaceState(window.history.state, "", PHASE_HASH[phase]); } catch { /* ignore */ }
    const onPop = () => {
      const p = phaseFromHash(window.location.hash);
      if (p) { setPhaseState(p); window.scrollTo({ top: 0 }); }
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
    // Only on mount: later steps push their own entries in setPhase.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [search, setSearch] = useState<BookingSearch>(R?.search ?? initial.search);
  // Trip-step edits not yet confirmed with "Search" (kept when stepping away).
  const [tripDraft, setTripDraft] = useState<BookingSearch | null>(R?.tripDraft ?? null);
  const [outbound, setOutbound] = useState<DepartureSlot | null>(R ? (restoredSlotsValid ? R.outbound : null) : initial.outbound);
  const [returnSlot, setReturnSlot] = useState<DepartureSlot | null>(R ? (restoredSlotsValid ? R.returnSlot : null) : initial.returnSlot);
  // Departure picks not yet confirmed with "Continue" (kept when going Back).
  const [pickDraft, setPickDraft] = useState<{ ob: DepartureSlot | null; ret: DepartureSlot | null } | null>(
    R && restoredSlotsValid ? R.pickDraft ?? null : null,
  );

  const [customer, setCustomer] = useState<StaffCustomer>(R?.customer ?? initial.customer);
  const seatCount = search.adults + search.children;
  const [additional, setAdditional] = useState<string[]>(R?.additional ?? initial.additional);
  const [notes, setNotes] = useState(R?.notes ?? initial.notes);

  const [discount, setDiscount] = useState<StaffDiscount>(R?.discount ?? initial.discount);
  const [codeInput, setCodeInput] = useState(R?.codeInput ?? (initial.discount.kind === "code" ? initial.discount.code : ""));
  const [codeBusy, setCodeBusy] = useState(false);
  const [codeError, setCodeError] = useState("");
  const [manualType, setManualType] = useState<"amount" | "percent">(R?.manualType ?? (initial.discount.kind === "manual" ? initial.discount.type : "amount"));
  const [manualValue, setManualValue] = useState(R?.manualValue ?? (initial.discount.kind === "manual" ? String(initial.discount.value) : ""));
  const [discountTab, setDiscountTab] = useState<StaffDiscount["kind"]>(R?.discountTab ?? initial.discount.kind);
  const [fareValue, setFareValue] = useState(R?.fareValue ?? (initial.discount.kind === "price" ? (initial.discount.fareCents / 100).toFixed(2) : ""));

  const [door, setDoor] = useState<StaffDoor>(
    R?.door ?? initial.door ?? NO_DOOR,
  );
  const pickupAddress = formatAddress(door.pickupAddr);
  const dropoffAddress = formatAddress(dropoffOf(door));
  // An edit can keep an older address that was typed as one line.
  const savedAddresses = [initial.door?.pickup && formatAddress(initial.door.pickupAddr), initial.door?.dropoff && formatAddress(initial.door.dropoffAddr)];
  const addressProblem = (which: "pickup" | "dropoff") => {
    if (!door[which]) return null;
    if (savedAddresses.includes(which === "pickup" ? pickupAddress : dropoffAddress)) return null;
    const problem = addressError(which === "pickup" ? door.pickupAddr : dropoffOf(door));
    return problem && `${which === "pickup" ? "Pickup" : "Drop-off"} address: ${problem}`;
  };
  // Owners/managers may type a booking's own door fee (blank = the usual fee).
  const [pickupFeeInput, setPickupFeeInput] = useState(R?.pickupFeeInput ?? "");
  const [dropoffFeeInput, setDropoffFeeInput] = useState(R?.dropoffFeeInput ?? "");
  const feeCents = (v: string) => (v.trim() === "" || !(parseFloat(v) >= 0) ? null : Math.round(parseFloat(v) * 100));
  const pickupOverride = canCustomize ? feeCents(pickupFeeInput) : null;
  const dropoffOverride = canCustomize ? feeCents(dropoffFeeInput) : null;
  // An edit keeps the fee the booking was charged for a service it still has.
  const pickupFee = door.pickup ? pickupOverride ?? (initial.door?.pickupFeeCents || settings.doorService.pickupCents) : 0;
  const dropoffFee = door.dropoff ? dropoffOverride ?? (initial.door?.dropoffFeeCents || settings.doorService.dropoffCents) : 0;
  // New bookings: staff may add a tip. Edits keep the tip already on the booking.
  const [tipCents, setTipCents] = useState(R?.tipCents ?? 0);

  const [termsAgreed, setTermsAgreed] = useState(false);
  const [smsConsent, setSmsConsent] = useState(false);
  // Square Terminal by default — cash must be picked on purpose, and then the
  // amount handed over has to be typed in (so change is worked out on screen).
  const [payMethod, setPayMethod] = useState<PayMethod>("square");
  const [payNow, setPayNow] = useState(true);
  const [splitCash, setSplitCash] = useState("");
  const [cashReceived, setCashReceived] = useState("");
  const [splitRest, setSplitRest] = useState<CardMethod>("square");
  const cardRef = useRef<StaffCardHandle>(null);

  const [quote, setQuote] = useState<Quote | null>(null);
  const [returnSearch, setReturnSearch] = useState<BookingSearch | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  // A saved booking / started edit whose card still needs to go through.
  const [pendingCard, setPendingCard] = useState<{ cardPaymentId: string; changeId?: string; reservationId: string; label: string } | null>(null);

  // Save the New Reservation in progress on every change (cleared once booked).
  const draftDone = useRef(false);
  useEffect(() => {
    if (isEdit || draftDone.current) return;
    const d: StaffDraft = {
      savedAt: Date.now(), phase, search, tripDraft, outbound, returnSlot, pickDraft, customer, additional, notes,
      discountTab, discount, codeInput, manualType, manualValue, fareValue, door,
      pickupFeeInput, dropoffFeeInput, tipCents,
    };
    try { window.sessionStorage.setItem(DRAFT_KEY, JSON.stringify(d)); } catch { /* storage unavailable */ }
  }, [isEdit, phase, search, tripDraft, outbound, returnSlot, pickDraft, customer, additional, notes,
    discountTab, discount, codeInput, manualType, manualValue, fareValue, door,
    pickupFeeInput, dropoffFeeInput, tipCents]);
  const finishDraft = () => { draftDone.current = true; clearDraft(); };
  const startOver = () => {
    finishDraft();
    window.location.replace(window.location.pathname + window.location.search);
  };

  const onPicksChange = useCallback(
    (ob: DepartureSlot | null, ret: DepartureSlot | null) => setPickDraft({ ob, ret }), []);

  // Any change to the form invalidates the edit quote.
  const touch = () => setQuote(null);

  // "Find a saved customer": fill in their details (and the military discount
  // when their ID was verified and no other discount is picked).
  const pickSavedCustomer = (c: SavedCustomer) => {
    setCustomer({ firstName: c.firstName, lastName: c.lastName, phone: c.phone, email: c.email });
    if (c.militaryVerified && settings.military.enabled && discountTab === "none") setDiscountTab("military");
    touch();
  };

  // Effective discount from the tab + fields.
  const activeDiscount: StaffDiscount = useMemo(() => {
    if (discountTab === "military") return { kind: "military" };
    if (discountTab === "code") return discount.kind === "code" ? discount : { kind: "none" };
    if (discountTab === "manual") {
      const v = parseFloat(manualValue) || 0;
      return v > 0 ? { kind: "manual", type: manualType, value: v } : { kind: "none" };
    }
    if (discountTab === "price") {
      const v = parseFloat(fareValue);
      return v >= 0 ? { kind: "price", fareCents: Math.round(v * 100) } : { kind: "none" };
    }
    return { kind: "none" };
  }, [discountTab, discount, manualType, manualValue, fareValue]);

  const boosters = clampBoosters(search.boosterSeats, search.children);
  const isComp = !isEdit && payMethod === "comp";
  // $200 holiday seats, by the dates the vans leave. An edit keeps the price a date was sold at.
  const legDates = [fareDate(outbound?.date, outbound?.time, search.from), search.roundTrip ? fareDate(returnSlot?.date, returnSlot?.time, search.to) : null];
  const holidayLegs = holidayLegCount(legDates, holidayDatesFor(legDates, isEdit
    ? { currentDates: [
        fareDate(initial.outbound?.date, initial.outbound?.time, initial.search.from),
        fareDate(initial.returnSlot?.date, initial.returnSlot?.time, initial.search.to),
      ], paidDates: snap.holidayDates } : undefined));
  const price = staffPrice(
    { adults: search.adults, children: search.children, pets: search.pets, extraBags: search.extraBags, isRoundTrip: search.roundTrip, holidayLegs },
    activeDiscount,
    isComp,
    rates,
    { pickupFeeCents: pickupFee, dropoffFeeCents: dropoffFee, boosterFeeCents: boosterFeeCents(boosters), tipCents: isEdit ? initial.tipCents ?? 0 : tipCents },
  );
  const priceChange = isEdit ? price.totalCents - oldTotalCents : price.totalCents;
  const due = isEdit ? Math.max(0, quote?.priceChangeCents ?? priceChange) : price.totalCents;
  const splitCashCents = Math.round((parseFloat(splitCash) || 0) * 100);
  const cashReceivedCents = Math.round((parseFloat(cashReceived) || 0) * 100);
  // Cash taken on this screen: a new booking marked collected now, or an edit's extra charge.
  const cashNow = payMethod === "cash" && due > 0 && (isEdit || payNow);
  const changeDueCents = Math.max(0, cashReceivedCents - due);
  const cardMethod: CardMethod | null =
    payMethod === "stripe" || payMethod === "square" ? payMethod : payMethod === "split" ? splitRest : null;
  const onTerminal = cardMethod === "square";
  const cardCents = payMethod === "split" ? due - splitCashCents : cardMethod ? due : 0;
  const chargeCardNow = cardCents > 0 && (payMethod === "split" || (!!cardMethod && (isEdit || payNow)));

  const applyCode = async () => {
    setCodeError("");
    setCodeBusy(true);
    try {
      const data = await postJson("/api/discount-codes/validate", { code: codeInput });
      setDiscount({ kind: "code", code: data.code, type: data.type, value: data.value });
      touch();
    } catch (err) {
      setCodeError(err instanceof Error ? err.message : "That code isn't valid.");
    }
    setCodeBusy(false);
  };

  const body = () => ({
    tripId: outbound?.id,
    returnTripId: search.roundTrip ? returnSlot?.id ?? null : null,
    isRoundTrip: search.roundTrip,
    adults: search.adults,
    children: search.children,
    pets: search.pets,
    extraBags: search.extraBags,
    boosterSeats: boosters,
    columbusStop: search.columbusStop ?? "office",
    additionalPassengers: additional.map((n) => n.trim()).filter(Boolean),
    specialNotes: notes.trim(),
    flights: outbound ? bookingFlights(search, outbound, search.roundTrip ? returnSlot : null) : [],
    customer: {
      firstName: customer.firstName.trim(),
      lastName: customer.lastName.trim(),
      phone: customer.phone.trim(),
      email: customer.email.trim(),
    },
    discount: activeDiscount,
    door: {
      pickup: door.pickup, dropoff: door.dropoff, pickupAddress, dropoffAddress,
      pickupFeeOverrideCents: pickupOverride, dropoffFeeOverrideCents: dropoffOverride,
    },
    tipCents: isEdit ? 0 : tipCents,
    termsAgreed,
    smsConsent,
    payment: { method: payMethod, collectNow: payNow, splitCashCents, splitRest, cashReceivedCents: cashNow ? cashReceivedCents : 0 },
  });

  // Checks shared by both modes before anything is sent.
  const validate = (): string | null => {
    if (!outbound) return "Pick a departure.";
    if (search.roundTrip && !returnSlot) return "Pick a return departure.";
    if (!customer.firstName.trim() || !customer.lastName.trim()) return "Enter the customer's first and last name.";
    if (customer.phone.replace(/\D/g, "").length < 10) return "Enter a 10-digit phone number.";
    if (discountTab === "code" && discount.kind !== "code") return "Apply the discount code, or choose a different discount.";
    if (discountTab === "price" && activeDiscount.kind !== "price") return "Enter the custom price, or choose a different option.";
    const badAddress = addressProblem("pickup") ?? addressProblem("dropoff");
    if (badAddress) return badAddress;
    if (!isEdit && !termsAgreed) return "Confirm the customer agreed to the Terms & Conditions.";
    return null;
  };

  const validatePayment = (): string | null => {
    if (due <= 0) return null;
    if (cashNow) {
      if (cashReceived.trim() === "" || cashReceivedCents <= 0) {
        return `Type in how much cash the customer handed you (at least ${formatCents(due)}).`;
      }
      if (cashReceivedCents < due) {
        return `Cash received (${formatCents(cashReceivedCents)}) is less than the ${formatCents(due)} due. Take the rest, or use Split.`;
      }
    }
    if (payMethod === "split" && (splitCashCents <= 0 || splitCashCents >= due)) {
      return `For a split payment, enter a cash amount between $0 and ${formatCents(due)}.`;
    }
    if (chargeCardNow && cardMethod) {
      if (cardCents < CARD_MIN_CENTS[cardMethod]) {
        return `${onTerminal ? "Square card payments must be at least $1.00" : "Card charges must be at least $0.50"} — take the rest in cash.`;
      }
      return cardRef.current?.validate() ?? null;
    }
    return null;
  };

  const goToReservation = (id: string, updated = false) =>
    router.push(`/dashboard/reservations/${id}${updated ? "?updated=1" : ""}`);

  // Charge a pending card payment, then (edits) apply the change.
  const runCard = async (pc: NonNullable<typeof pendingCard>) => {
    try {
      await cardRef.current!.charge(pc.cardPaymentId);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "The card was declined.";
      const what = onTerminal ? "the Square Terminal payment" : "the card";
      const retry = onTerminal ? "Send to Terminal Again" : "Retry Card";
      setError(
        pc.changeId
          ? `${what[0].toUpperCase()}${what.slice(1)} didn't go through: ${msg} Nothing has been changed yet — press ${retry} to try again.`
          : `Reservation ${pc.label} is saved, but ${what} didn't go through: ${msg} Press ${retry}, or collect it later from the reservation page.`,
      );
      setSaving(false);
      return;
    }
    if (pc.changeId) {
      try {
        await postJson(`/api/reservations/${pc.reservationId}/edit`, { action: "complete", changeId: pc.changeId });
      } catch (err) {
        setError(err instanceof Error ? err.message : "The card was charged but the change couldn't be applied.");
        setSaving(false);
        return;
      }
    }
    goToReservation(pc.reservationId, !!pc.changeId);
  };

  const submitNew = async () => {
    setError("");
    if (pendingCard) {
      const cardErr = cardRef.current?.validate();
      if (cardErr) { setError(cardErr); return; }
      setSaving(true);
      await runCard(pendingCard);
      return;
    }
    const err = validate() ?? validatePayment();
    if (err) { setError(err); return; }
    setSaving(true);
    try {
      const data = await postJson("/api/reservations/staff", body());
      // The reservation exists now — don't offer to book it again.
      finishDraft();
      if (data.cardPaymentId) {
        const pc = { cardPaymentId: data.cardPaymentId, reservationId: data.id, label: data.confirmationNumber };
        setPendingCard(pc);
        await runCard(pc);
        return;
      }
      goToReservation(data.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not create the reservation.");
      setSaving(false);
    }
  };

  const reviewEdit = async () => {
    setError("");
    const err = validate();
    if (err) { setError(err); return; }
    setSaving(true);
    try {
      const q = await postJson(`/api/reservations/${reservationId}/edit`, { action: "quote", ...body() });
      if (!q.summary?.length) setError("Nothing has changed yet.");
      else setQuote(q);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not check the changes.");
    }
    setSaving(false);
  };

  const applyEdit = async () => {
    setError("");
    if (pendingCard) {
      const cardErr = cardRef.current?.validate();
      if (cardErr) { setError(cardErr); return; }
      setSaving(true);
      await runCard(pendingCard);
      return;
    }
    const err = validate() ?? validatePayment();
    if (err) { setError(err); return; }
    setSaving(true);
    try {
      const data = await postJson(`/api/reservations/${reservationId}/edit`, { action: "apply", ...body() });
      if (data.applied) { goToReservation(reservationId!, true); return; }
      const pc = { cardPaymentId: data.cardPaymentId, changeId: data.changeId, reservationId: reservationId!, label: "" };
      setPendingCard(pc);
      await runCard(pc);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not update the reservation.");
      setSaving(false);
    }
  };

  const restoredBanner = showRestored && (
    <div className="mb-4 rounded-xl border border-[#FCC300]/30 bg-[#FCC300]/10 px-4 py-3 flex items-center justify-between gap-3">
      <p className="text-white text-sm">
        Picked up the booking you were working on{customer.firstName ? ` for ${customer.firstName} ${customer.lastName}`.trimEnd() : ""}.
      </p>
      <div className="flex items-center gap-3 flex-shrink-0">
        <button type="button" onClick={startOver} className="text-[#FCC300] hover:text-[#FFD54A] text-sm font-medium">Start over</button>
        <button type="button" aria-label="Dismiss" onClick={() => setShowRestored(false)} className="text-[#A1A1AA] hover:text-white">
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );

  // ── Return leg only (outbound already left) ────────────────────────────────
  if (phase === "return") {
    return (
      <ReturnLegSearch
        search={search}
        onBack={() => setPhase("details")}
        onSearch={(date, flight) => {
          setReturnSearch({
            ...search,
            from: search.to,
            to: search.from,
            roundTrip: false,
            date,
            returnDate: "",
            outboundFlight: flight,
            returnFlight: { ...EMPTY_FLIGHT },
          });
          setPhase("returnDepartures");
        }}
      />
    );
  }

  if (phase === "returnDepartures" && returnSearch) {
    return (
      <div className="glass rounded-2xl p-4 sm:p-6">
        <Step2Departures
          staff
          customTimes={canCustomize}
          search={returnSearch}
          initialOutbound={returnSlot}
          heldSeats={heldSeats}
          nextLabel="Use This Return Trip"
          onNext={(slot) => {
            setReturnSlot(slot);
            setSearch((s) => ({ ...s, returnDate: returnSearch.date, returnFlight: returnSearch.outboundFlight }));
            touch();
            setPhase("details");
          }}
          onBack={() => setPhase("return")}
        />
      </div>
    );
  }

  // ── Trip picking (customer steps) ──────────────────────────────────────────
  if (phase === "trip") {
    return (
      <div className="glass rounded-2xl p-4 sm:p-6">
        {restoredBanner}
        <Step1Search
          staff
          initial={tripDraft ?? search}
          onChange={setTripDraft}
          onNext={(s) => { setDoor((d) => ({ ...d, ...doorForTrip(d, search, s) })); setSearch(s); setTripDraft(null); touch(); setPhase("departures"); }}
        />
        {outbound && (
          <button type="button" onClick={() => { setTripDraft(null); setPhase("details"); }} className="mt-4 w-full text-center text-[#A1A1AA] hover:text-white text-sm">
            Keep the current trip
          </button>
        )}
      </div>
    );
  }

  if (phase === "departures") {
    return (
      <div className="glass rounded-2xl p-4 sm:p-6">
        {restoredBanner}
        <Step2Departures
          staff
          customTimes={canCustomize}
          search={search}
          initialOutbound={pickDraft ? pickDraft.ob : outbound}
          initialReturn={pickDraft ? pickDraft.ret : returnSlot}
          onChange={onPicksChange}
          heldSeats={heldSeats}
          nextLabel="Continue to Customer & Payment"
          onNext={(ob, ret) => {
            setPickDraft(null);
            setOutbound(ob);
            setReturnSlot(search.roundTrip ? ret : null);
            setAdditional((prev) => prev.slice(0, Math.max(0, search.adults + search.children - 1)));
            touch();
            setPhase("details");
          }}
          onBack={() => setPhase("trip")}
        />
      </div>
    );
  }

  // ── House service ──────────────────────────────────────────────────────────
  // Round trips: one tick for pickup and drop-off. One-way: the one that fits the
  // direction (a booking that already has the other one keeps it).
  const houseOn = door.pickup || door.dropoff;
  const oneWayDoor: DoorWant = door.pickup && door.dropoff ? "both" : door.dropoff ? "dropoff" : door.pickup ? "pickup"
    : search.from === "atl" ? "dropoff" : "pickup";
  const houseKind: DoorWant = !search.roundTrip ? oneWayDoor : !houseOn ? "both" : oneWayDoor;
  const choose = (want: DoorWant) => { setDoor((d) => ({ ...d, ...chooseDoor(d, want) })); touch(); };
  const pickupCents = door.pickup ? pickupFee : settings.doorService.pickupCents;
  const dropoffCents = door.dropoff ? dropoffFee : settings.doorService.dropoffCents;
  const houseCents = (houseKind !== "dropoff" ? pickupCents : 0) + (houseKind !== "pickup" ? dropoffCents : 0);
  const houseText = {
    both: ["House pickup and drop-off", "We pick them up at home when they leave and take them back home when they return."],
    pickup: ["House pickup", "We pick them up at home before the trip to ATL."],
    dropoff: ["House drop-off", "We take them home after the trip from ATL."],
    none: ["", ""],
  }[houseKind];
  const replacesMuseum = search.columbusStop === "museum" && (door.pickup || door.dropoff);

  // ── Details ────────────────────────────────────────────────────────────────
  const locked = !!pendingCard;
  const discountLabel = staffDiscountLabel(activeDiscount, rates);
  const lines: [string, number][] = [];
  const mult = search.roundTrip ? 2 : 1;
  if (holidayLegs) {
    lines.push(...holidayFareLines(search, P, mult, holidayLegs).map((l): [string, number] => [l.label, Math.round(l.amount * 100)]));
  } else {
    if (search.adults) lines.push([`${search.adults} Adult${search.adults > 1 ? "s" : ""} × ${dollars(P.adult)}`, Math.round(search.adults * P.adult * 100 * mult)]);
    if (search.children) lines.push([`${search.children} Child${search.children > 1 ? "ren" : ""} × ${dollars(P.child)}`, Math.round(search.children * P.child * 100 * mult)]);
    if (search.pets) lines.push([`${search.pets} Pet${search.pets > 1 ? "s" : ""} × ${dollars(P.pet)}`, Math.round(search.pets * P.pet * 100 * mult)]);
    if (search.extraBags) lines.push([`${search.extraBags} Extra Bag${search.extraBags > 1 ? "s" : ""} × ${dollars(P.extraBag)}`, Math.round(search.extraBags * P.extraBag * 100 * mult)]);
  }

  return (
    <div className="space-y-6">
      {restoredBanner}
      <fieldset disabled={locked || saving} className="space-y-6">
        {/* Trip summary */}
        <div className="glass rounded-2xl p-6 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <MapPin className="w-4 h-4 text-[#FCC300]" />
              <h2 className="text-white font-semibold">Trip</h2>
            </div>
            <Button type="button" size="sm" variant="outline" onClick={() => setPhase(returnOnly ? "return" : "trip")}
              className="border-white/15 text-white hover:bg-white/5 text-xs">
              <Pencil className="w-3.5 h-3.5 mr-1" /> {returnOnly ? "Change return trip" : "Change trip, date or party"}
            </Button>
          </div>
          {returnOnly && (
            <p className="text-[#A1A1AA] text-xs">
              The outbound trip has left, so only the return trip, contact details, names and notes can change.
            </p>
          )}
          {outbound && (
            <LegCard
              title={returnOnly ? "Outbound (departed)" : search.roundTrip ? "Outbound" : "Ride"}
              from={search.from} to={search.to} stop={search.columbusStop} slot={outbound}
              flight={search.hasFlight ? flightSummary(search.outboundFlight, flightDirection(search.from)) : ""}
            />
          )}
          {search.roundTrip && returnSlot && (
            <LegCard
              title="Return" from={search.to} to={search.from} stop={search.columbusStop} slot={returnSlot}
              flight={search.hasFlight ? flightSummary(search.returnFlight, flightDirection(search.to)) : ""}
            />
          )}
          <p className="text-[#A1A1AA] text-sm">
            {search.adults} adult{search.adults !== 1 ? "s" : ""}
            {search.children ? ` · ${search.children} child${search.children !== 1 ? "ren" : ""}` : ""}
            {search.pets ? ` · ${search.pets} pet${search.pets !== 1 ? "s" : ""}` : ""}
            {search.extraBags ? ` · ${search.extraBags} extra bag${search.extraBags !== 1 ? "s" : ""}` : ""}
            {search.roundTrip ? " · round trip" : " · one-way"}
          </p>
          <MuseumNotice search={search} outbound={outbound} returnSlot={search.roundTrip ? returnSlot : null} />
          {holidayLegs > 0 && <HolidayNotice dates={legDates} />}
        </div>

        {/* Customer — raised so the saved-customer dropdown sits above the next card */}
        <div className="glass rounded-2xl p-6 space-y-4 relative z-10">
          <div className="flex items-center gap-2">
            <User className="w-4 h-4 text-[#FCC300]" />
            <h2 className="text-white font-semibold">Customer</h2>
          </div>
          {!isEdit && <SavedCustomerPicker onPick={pickSavedCustomer} />}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {([
              ["firstName", "First Name *", "First name", "text"],
              ["lastName", "Last Name *", "Last name", "text"],
              ["phone", "Phone *", "(706) 555-0000", "tel"],
              ["email", "Email (optional)", "customer@email.com", "email"],
            ] as const).map(([key, label, ph, type]) => (
              <div key={key}>
                <Label className="text-[#A1A1AA] text-xs mb-1.5 block">{label}</Label>
                <Input type={type} value={customer[key]} placeholder={ph} className={inputCls}
                  onChange={(e) => { setCustomer((c) => ({ ...c, [key]: e.target.value })); touch(); }} />
              </div>
            ))}
          </div>
          <p className="text-[#A1A1AA] text-xs">The confirmation is texted to this phone number.</p>

          {seatCount > 1 && (
            <div className="space-y-2 pt-2">
              <Label className="text-[#A1A1AA] text-xs block">Other passenger names (for the boarding list)</Label>
              {additional.map((name, i) => (
                <div key={i} className="flex gap-2">
                  <Input value={name} placeholder={`Passenger ${i + 2} name`} className={inputCls}
                    onChange={(e) => { setAdditional((prev) => prev.map((n, j) => (j === i ? e.target.value : n))); touch(); }} />
                  <button type="button" aria-label="Remove passenger name"
                    onClick={() => { setAdditional((prev) => prev.filter((_, j) => j !== i)); touch(); }}
                    className="w-10 h-10 rounded-xl glass flex items-center justify-center text-[#A1A1AA] hover:text-red-400 transition-colors flex-shrink-0">
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ))}
              {additional.length < seatCount - 1 && (
                <button type="button" onClick={() => setAdditional((prev) => [...prev, ""])}
                  className="flex items-center gap-1.5 text-[#FCC300] hover:text-[#FFD54A] text-xs font-medium transition-colors">
                  <Plus className="w-3.5 h-3.5" /> Add passenger name
                </button>
              )}
            </div>
          )}

          {!returnOnly && (
            <BoosterPicker staff value={boosters} childCount={search.children}
              onChange={(boosterSeats) => { setSearch((s) => ({ ...s, boosterSeats })); touch(); }} />
          )}

          <div>
            <Label className="text-[#A1A1AA] text-xs mb-1.5 block">Special Notes (optional)</Label>
            <Textarea value={notes} placeholder="Wheelchair, oversized luggage, pickup notes…"
              onChange={(e) => { setNotes(e.target.value); touch(); }}
              className="bg-white/5 border-white/10 text-white placeholder:text-[#A1A1AA]/40 rounded-xl focus:border-[#FCC300] min-h-[70px]" />
          </div>
        </div>

        {/* Door-to-door service */}
        {!returnOnly && (
          <div className="glass rounded-2xl p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Home className="w-4 h-4 text-[#FCC300]" />
              <h2 className="text-white font-semibold">Door-to-Door Service</h2>
              <span className="text-[#A1A1AA] text-xs">(optional)</span>
            </div>
            <label className="flex items-start gap-3 cursor-pointer">
              <input type="checkbox" checked={houseOn} className="w-4 h-4 mt-0.5 accent-[#FCC300] flex-shrink-0"
                onChange={(e) => choose(e.target.checked ? houseKind : "none")} />
              <span className="text-white text-sm">
                {houseText[0]} <span className="text-[#FCC300]">+{formatCents(houseCents)}</span>
                <span className="text-[#A1A1AA] text-xs block">{houseText[1]}</span>
              </span>
            </label>
            {houseOn && (
              <div className="pl-7 space-y-4">
                {door.pickup && (
                  <AddressFields label={door.dropoff && door.sameAddress ? "Home address" : "Pickup address"} value={door.pickupAddr}
                    onChange={(up) => { setDoor((d) => ({ ...d, pickupAddr: up(d.pickupAddr) })); touch(); }} />
                )}
                {door.pickup && door.dropoff && (
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={!door.sameAddress} className="w-4 h-4 accent-[#FCC300]"
                      onChange={(e) => { setDoor((d) => ({ ...d, sameAddress: !e.target.checked })); touch(); }} />
                    <span className="text-white text-sm">Drop off at a different address</span>
                  </label>
                )}
                {door.dropoff && !(door.pickup && door.sameAddress) && (
                  <AddressFields label="Drop-off address" value={door.dropoffAddr}
                    onChange={(up) => { setDoor((d) => ({ ...d, dropoffAddr: up(d.dropoffAddr) })); touch(); }} />
                )}
                {search.roundTrip && (
                  <div role="group" aria-label="House service" className="flex flex-wrap items-center gap-2">
                    {([["both", "Both ways"], ["pickup", "Pickup only"], ["dropoff", "Drop-off only"]] as const).map(([want, label]) => (
                      <button key={want} type="button" aria-pressed={houseKind === want} onClick={() => choose(want)}
                        className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                          houseKind === want ? "border-[#FCC300] bg-[#FCC300]/15 text-[#FCC300]" : "border-white/10 bg-white/5 text-[#A1A1AA] hover:text-white"
                        }`}>{label}</button>
                    ))}
                  </div>
                )}
                {canCustomize && door.pickup && (
                  <FeeOverride label="Pickup fee" value={pickupFeeInput} usualCents={initial.door?.pickupFeeCents || settings.doorService.pickupCents}
                    onChange={(v) => { setPickupFeeInput(v); touch(); }} />
                )}
                {canCustomize && door.dropoff && (
                  <FeeOverride label="Drop-off fee" value={dropoffFeeInput} usualCents={initial.door?.dropoffFeeCents || settings.doorService.dropoffCents}
                    onChange={(v) => { setDropoffFeeInput(v); touch(); }} />
                )}
              </div>
            )}
            {replacesMuseum && (
              <p className="text-[#A1A1AA] text-xs">House service takes the place of the {MUSEUM.name} stop on that part of the trip.</p>
            )}
          </div>
        )}

        {/* Discount */}
        {!isComp && !returnOnly && (
          <div className="glass rounded-2xl p-6 space-y-4">
            <h2 className="text-white font-semibold">Discount</h2>
            <div className={`grid grid-cols-2 ${canCustomize ? "sm:grid-cols-5" : "sm:grid-cols-4"} gap-2`}>
              {([
                ["none", "None", null],
                ["military", "Military", ShieldCheck],
                ["code", "Discount Code", Ticket],
                ["manual", "Custom", null],
                ["price", "Set Price", Sparkles],
              ] as const)
                // Hidden for new bookings while the program is off in Settings.
                .filter(([key]) => key !== "military" || isEdit || settings.military.enabled || discountTab === "military")
                // Owners/managers only (a booking that already has one keeps showing it).
                .filter(([key]) => key !== "price" || canCustomize || discountTab === "price")
                .map(([key, label, Icon]) => (
                <button key={key} type="button"
                  onClick={() => { setDiscountTab(key); setCodeError(""); touch(); }}
                  className={`rounded-xl px-3 py-2.5 text-sm font-medium transition-all border flex items-center justify-center gap-1.5 ${
                    discountTab === key
                      ? "bg-[#FCC300] text-[#0A0A0A] border-[#FCC300]"
                      : "bg-white/5 text-[#A1A1AA] border-white/10 hover:border-[#FCC300]/50 hover:text-white"
                  }`}>
                  {Icon && <Icon className="w-4 h-4" />}{label}
                </button>
              ))}
            </div>

            {discountTab === "military" && (
              <p className="text-[#A1A1AA] text-sm">
                {dollars(rates.militaryAmount)} off the whole booking for active-duty or retired military.
                Check their military ID in person — no upload needed.
              </p>
            )}

            {discountTab === "code" && (
              discount.kind === "code" ? (
                <div className="flex items-center justify-between bg-green-500/10 border border-green-500/20 rounded-xl px-4 py-3">
                  <span className="text-green-400 text-sm">
                    Code <span className="font-mono">{discount.code}</span> — {codeLabel({ type: discount.type, value: discount.value })}
                  </span>
                  <button type="button" aria-label="Remove code" className="text-[#A1A1AA] hover:text-white"
                    onClick={() => { setDiscount({ kind: "none" }); setCodeInput(""); touch(); }}>
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="flex gap-2">
                    <Input value={codeInput} placeholder="Enter code" className={`${inputCls} uppercase`}
                      onChange={(e) => setCodeInput(e.target.value)} />
                    <Button type="button" disabled={codeBusy || !codeInput.trim()} onClick={applyCode}
                      className="bg-[#FCC300] hover:bg-[#FFD54A] text-[#0A0A0A] font-semibold h-10 rounded-xl">
                      {codeBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : "Apply"}
                    </Button>
                  </div>
                  {codeError && <p className="text-red-400 text-xs">{codeError}</p>}
                  <p className="text-[#A1A1AA] text-xs">One-time codes are used up when the booking is saved.</p>
                </div>
              )
            )}

            {discountTab === "manual" && (
              <div className="flex gap-2 max-w-xs">
                <div className="flex rounded-xl border border-white/10 overflow-hidden flex-shrink-0">
                  {([["amount", "$"], ["percent", "%"]] as const).map(([key, label]) => (
                    <button key={key} type="button"
                      onClick={() => { setManualType(key); setManualValue(""); touch(); }}
                      className={`w-10 h-10 text-sm font-semibold transition-colors ${
                        manualType === key ? "bg-[#FCC300] text-[#0A0A0A]" : "bg-white/5 text-[#A1A1AA] hover:text-white"
                      }`}>
                      {label}
                    </button>
                  ))}
                </div>
                <Input type="number" min={0} step={manualType === "percent" ? 1 : 0.01} value={manualValue} placeholder="0"
                  max={manualType === "percent" ? 100 : price.subtotalCents / 100}
                  onChange={(e) => { setManualValue(e.target.value); touch(); }} className={inputCls} />
              </div>
            )}

            {discountTab === "price" && (
              <div className="space-y-2">
                <div className="flex items-center gap-2 max-w-xs">
                  <span className="text-white text-sm">$</span>
                  <Input type="number" min={0} step={0.01} value={fareValue} placeholder="0.00" disabled={!canCustomize}
                    onChange={(e) => { setFareValue(e.target.value); touch(); }} className={inputCls} />
                </div>
                <p className="text-[#A1A1AA] text-xs">
                  The whole fare for this booking{search.roundTrip ? " (both legs)" : ""}, higher or lower than the usual
                  per-seat price. Door fees, booster seats and tip are added on top. Owners &amp; managers only.
                </p>
              </div>
            )}
          </div>
        )}

        {/* Terms (new bookings) */}
        {!isEdit && (
          <label className="glass rounded-2xl p-5 flex items-start gap-3 cursor-pointer">
            <input type="checkbox" checked={termsAgreed} onChange={(e) => setTermsAgreed(e.target.checked)}
              className="w-4 h-4 mt-0.5 accent-[#FCC300] flex-shrink-0" />
            <span className="text-white text-sm">
              The customer agreed to Volt&apos;s{" "}
              <a href="/terms" target="_blank" className="text-[#FCC300] hover:underline">Terms &amp; Conditions</a>{" "}
              (verbally, in person or over the phone).
            </span>
          </label>
        )}

        {/* Text opt-in (new bookings) — optional, never required to book */}
        {!isEdit && (
          <label className="glass rounded-2xl p-5 flex items-start gap-3 cursor-pointer">
            <input type="checkbox" checked={smsConsent} onChange={(e) => setSmsConsent(e.target.checked)}
              className="w-4 h-4 mt-0.5 accent-[#FCC300] flex-shrink-0" />
            <span className="text-white text-sm">
              The customer said <strong>yes</strong> when asked: &ldquo;May we text you about this booking?&rdquo;
              <span className="text-[#A1A1AA] text-xs block mt-1">
                Optional. Confirmations, changes and trip reminders. Message frequency varies; msg &amp; data rates
                may apply; reply STOP to opt out, HELP for help. Leave unticked if they said no or weren&apos;t asked —
                they&apos;ll get emails only.
              </span>
            </span>
          </label>
        )}
      </fieldset>

      {/* Price + payment */}
      <div className="glass rounded-2xl p-6 space-y-4">
        <h2 className="text-white font-semibold">{isEdit ? "Price & Payment" : "Payment"}</h2>

        {!isEdit && !isComp && (
          <div className="bg-white/3 rounded-xl p-4">
            <TipPicker bare valueCents={tipCents} disabled={locked || saving}
              onChange={(c) => { setTipCents(c); touch(); }}
              title="Tip (optional)" description="Ask if the customer would like to add a tip for their driver." />
          </div>
        )}

        <div className="bg-white/3 rounded-xl p-4 space-y-1.5">
          {activeDiscount.kind === "price" && !isComp ? (
            <div className="flex justify-between text-sm">
              <span className="text-[#A1A1AA]">Fare · custom price{search.roundTrip ? " · round trip" : ""}</span>
              <span className="text-white">{formatCents(price.subtotalCents)}</span>
            </div>
          ) : lines.map(([label, cents]) => (
            <div key={label} className="flex justify-between text-sm">
              <span className="text-[#A1A1AA]">{label}{search.roundTrip && !holidayLegs ? " · round trip" : ""}</span>
              <span className="text-white">{formatCents(cents)}</span>
            </div>
          ))}
          {pickupFee > 0 && (
            <div className="flex justify-between text-sm">
              <span className="text-[#A1A1AA]">Door pickup</span>
              <span className="text-white">{formatCents(pickupFee)}</span>
            </div>
          )}
          {dropoffFee > 0 && (
            <div className="flex justify-between text-sm">
              <span className="text-[#A1A1AA]">Door drop-off</span>
              <span className="text-white">{formatCents(dropoffFee)}</span>
            </div>
          )}
          {price.boosterCents > 0 && (
            <div className="flex justify-between text-sm">
              <span className="text-[#A1A1AA]">{boosterLabel(boosters)}</span>
              <span className="text-white">{formatCents(price.boosterCents)}</span>
            </div>
          )}
          {price.discountCents > 0 && (
            <div className="flex justify-between text-sm">
              <span className="text-[#A1A1AA]">{isComp ? "Complimentary" : discountLabel}</span>
              <span className="text-green-400">−{formatCents(price.discountCents)}</span>
            </div>
          )}
          {price.tipCents > 0 && (
            <div className="flex justify-between text-sm">
              <span className="text-[#A1A1AA]">Tip</span>
              <span className="text-white">{formatCents(price.tipCents)}</span>
            </div>
          )}
          <div className="flex justify-between font-bold border-t border-white/10 pt-2 mt-1">
            <span className="text-white">{isEdit ? "New total" : "Total"}</span>
            <span className="text-[#FCC300] text-lg">{formatCents(price.totalCents)}</span>
          </div>
          {isEdit && (
            <>
              <div className="flex justify-between text-sm">
                <span className="text-[#A1A1AA]">Current total</span>
                <span className="text-white">{formatCents(oldTotalCents)}</span>
              </div>
              <div className="flex justify-between text-sm font-semibold">
                <span className="text-white">{priceChange > 0 ? "Customer pays" : priceChange < 0 ? "Price goes down by" : "Price change"}</span>
                <span className={priceChange > 0 ? "text-[#FCC300]" : priceChange < 0 ? "text-green-400" : "text-white"}>
                  {priceChange === 0 ? "None" : formatCents(Math.abs(priceChange))}
                </span>
              </div>
            </>
          )}
        </div>

        {isEdit && priceChange < 0 && (
          <p className="text-[#A1A1AA] text-sm">
            After you update, the reservation page shows the refund owed. Nothing is refunded until you press
            <span className="text-white"> Refund</span> there.
          </p>
        )}

        {(!isEdit || priceChange > 0) && (
          <>
            {isEdit && <p className="text-[#A1A1AA] text-sm">The extra charge must be paid before the change is made.</p>}
            <div className={`grid gap-2 ${isEdit ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-2 sm:grid-cols-5"}`}>
              {([
                ["cash", "Cash", Banknote],
                ["stripe", "Card", CreditCard],
                ["square", "Square", Nfc],
                ["split", "Split", SplitSquareHorizontal],
                ...(isEdit ? [] : [["comp", "Comp (Free)", Gift]] as const),
              ] as const).map(([key, label, Icon]) => (
                <button key={key} type="button" disabled={locked || saving}
                  onClick={() => { setPayMethod(key as PayMethod); touch(); }}
                  className={`rounded-xl px-3 py-3 text-sm font-medium transition-all border flex items-center justify-center gap-2 ${
                    payMethod === key
                      ? "bg-[#FCC300] text-[#0A0A0A] border-[#FCC300]"
                      : "bg-white/5 text-[#A1A1AA] border-white/10 hover:border-[#FCC300]/50 hover:text-white"
                  } disabled:opacity-60 disabled:cursor-not-allowed`}>
                  <Icon className="w-4 h-4" />{label}
                </button>
              ))}
            </div>

            {!isComp && due > 0 && (
              <fieldset disabled={locked || saving}>
                {payMethod === "split" ? (
                  <div className="space-y-3">
                    <div className="max-w-xs">
                      <Label className="text-[#A1A1AA] text-xs mb-1.5 block">Cash received ($)</Label>
                      <Input type="number" min={0} step="0.01" max={due / 100} value={splitCash} placeholder="0.00"
                        onChange={(e) => setSplitCash(e.target.value)} className={inputCls} />
                    </div>
                    <div>
                      <Label className="text-[#A1A1AA] text-xs mb-1.5 block">Rest on</Label>
                      <div className="inline-flex rounded-xl border border-white/10 bg-white/5 p-1 gap-1">
                        {([["square", "Square Terminal", Nfc], ["stripe", "Card", CreditCard]] as const).map(([key, label, Icon]) => (
                          <button key={key} type="button" onClick={() => setSplitRest(key)}
                            className={`rounded-lg px-3 py-1.5 text-xs font-medium flex items-center gap-1.5 transition-colors ${
                              splitRest === key ? "bg-[#FCC300] text-[#0A0A0A]" : "text-[#A1A1AA] hover:text-white"
                            }`}>
                            <Icon className="w-3.5 h-3.5" />{label}
                          </button>
                        ))}
                      </div>
                    </div>
                    <p className="text-[#A1A1AA] text-xs">
                      Cash {formatCents(Math.max(0, splitCashCents))} · {onTerminal ? "Square" : "Card"} {formatCents(Math.max(0, cardCents))}
                      {onTerminal && " — the Terminal shows the full cart with the cash as \"Paid in cash\"."}
                    </p>
                  </div>
                ) : payMethod === "cash" ? (
                  <div className="space-y-3">
                    {cashNow && (
                      <div className="flex flex-wrap items-end gap-4">
                        <div className="w-44">
                          <Label className="text-[#A1A1AA] text-xs mb-1.5 block">Cash received from customer ($) *</Label>
                          <Input type="number" inputMode="decimal" min={0} step="0.01" value={cashReceived} placeholder="0.00"
                            onChange={(e) => setCashReceived(e.target.value)} className={inputCls} />
                        </div>
                        <div className="pb-2 text-sm">
                          <div className="text-[#A1A1AA]">Due <span className="text-white font-semibold">{formatCents(due)}</span></div>
                          {cashReceived.trim() !== "" && (
                            cashReceivedCents >= due
                              ? <div className="text-green-400 font-semibold">Change to give back: {formatCents(changeDueCents)}</div>
                              : <div className="text-orange-400">Still short {formatCents(due - cashReceivedCents)}</div>
                          )}
                        </div>
                      </div>
                    )}
                    {!isEdit && (
                      <label className="flex items-center gap-2.5 cursor-pointer">
                        <input type="checkbox" checked={!payNow} onChange={(e) => setPayNow(!e.target.checked)} className="w-4 h-4 accent-[#FCC300]" />
                        <span className="text-white text-sm">Collect the cash later (booking stays unpaid)</span>
                      </label>
                    )}
                  </div>
                ) : !isEdit ? (
                  <label className="flex items-center gap-2.5 cursor-pointer">
                    <input type="checkbox" checked={payNow} onChange={(e) => setPayNow(e.target.checked)} className="w-4 h-4 accent-[#FCC300]" />
                    <span className="text-white text-sm">
                      {payMethod === "stripe" ? "Charge card now (uncheck to collect later)"
                        : "Send to the Square Terminal now (uncheck to collect later)"}
                    </span>
                  </label>
                ) : null}
              </fieldset>
            )}

            {chargeCardNow && (onTerminal
              ? <SquareTerminalPayment ref={cardRef} amountCents={cardCents} />
              : <StaffCardPayment ref={cardRef} amountCents={cardCents} />)}
          </>
        )}
      </div>

      {/* Edit review */}
      {isEdit && quote && (
        <div className="glass rounded-2xl p-6 space-y-3 border border-[#FCC300]/30">
          <h2 className="text-white font-semibold">Review changes</h2>
          <ul className="space-y-1.5">
            {quote.summary.map((line) => (
              <li key={line} className="flex items-start gap-2 text-sm text-white">
                <ArrowLeftRight className="w-3.5 h-3.5 text-[#FCC300] mt-0.5 flex-shrink-0" />{line}
              </li>
            ))}
          </ul>
          {quote.priceChangeCents < 0 && quote.refundDueAfterCents > 0 && (
            <p className="text-green-400 text-sm">The customer will be owed {formatCents(quote.refundDueAfterCents)} back.</p>
          )}
          <p className="text-[#A1A1AA] text-xs">The customer gets a text with the updated details.</p>
        </div>
      )}

      {error && (
        <div className="flex items-start gap-2 bg-red-500/10 border border-red-500/20 rounded-xl px-4 py-3">
          <AlertCircle className="w-4 h-4 text-red-400 flex-shrink-0 mt-0.5" />
          <p className="text-red-400 text-sm">{error}</p>
        </div>
      )}

      {isEdit ? (
        quote || pendingCard ? (
          <div className="flex flex-col sm:flex-row gap-2">
            <Button type="button" disabled={saving} onClick={applyEdit}
              className="flex-1 bg-[#FCC300] hover:bg-[#FFD54A] text-[#0A0A0A] font-bold h-12 rounded-xl disabled:opacity-60">
              {saving ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Updating…</>
                : pendingCard ? <>{onTerminal ? <Nfc className="w-4 h-4 mr-2" /> : <CreditCard className="w-4 h-4 mr-2" />}
                    {onTerminal ? "Send to Terminal Again" : "Retry Card"} · {formatCents(cardCents)}</>
                : <><CheckCircle2 className="w-4 h-4 mr-2" />
                    {due > 0 ? `${chargeCardNow ? `${onTerminal ? "Send" : "Charge"} ${formatCents(cardCents)}${onTerminal ? " to Terminal" : ""} & ` : ""}Update Reservation` : "Update Reservation"}
                  </>}
            </Button>
            {!pendingCard && (
              <Button type="button" variant="outline" disabled={saving} onClick={() => setQuote(null)}
                className="border-white/15 text-white hover:bg-white/5 h-12 rounded-xl">
                Keep editing
              </Button>
            )}
          </div>
        ) : (
          <Button type="button" disabled={saving} onClick={reviewEdit}
            className="w-full bg-[#FCC300] hover:bg-[#FFD54A] text-[#0A0A0A] font-bold h-12 rounded-xl disabled:opacity-60">
            {saving ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Checking…</> : "Review Changes"}
          </Button>
        )
      ) : (
        <Button type="button" disabled={saving} onClick={submitNew}
          className="w-full bg-[#FCC300] hover:bg-[#FFD54A] text-[#0A0A0A] font-bold h-12 rounded-xl disabled:opacity-60">
          {saving
            ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" />
                {pendingCard ? (onTerminal ? "Waiting for the Terminal…" : "Charging card…") : "Creating reservation…"}</>
            : pendingCard
            ? <>{onTerminal ? <Nfc className="w-4 h-4 mr-2" /> : <CreditCard className="w-4 h-4 mr-2" />}
                {onTerminal ? "Send to Terminal Again" : "Retry Card"} · {formatCents(cardCents)}</>
            : <><CheckCircle2 className="w-4 h-4 mr-2" />
                {chargeCardNow
                  ? `Create Reservation & ${onTerminal ? `Send ${formatCents(cardCents)} to Terminal` : `Charge ${formatCents(cardCents)}`}`
                  : "Create Reservation"}</>}
        </Button>
      )}
      {pendingCard && (
        <Link href={`/dashboard/reservations/${pendingCard.reservationId}`} className="block text-center text-[#A1A1AA] hover:text-white text-sm transition-colors">
          {pendingCard.changeId ? "Cancel — leave the reservation unchanged →" : `Collect payment later — open reservation ${pendingCard.label} →`}
        </Link>
      )}
    </div>
  );
}

function LegCard({ title, from, to, stop, slot, flight }: {
  title: string; from: LocationKey; to: LocationKey; stop: BookingSearch["columbusStop"]; slot: DepartureSlot; flight: string;
}) {
  return (
    <div className="bg-white/3 rounded-xl p-3">
      <div className="text-[#A1A1AA] text-xs uppercase tracking-wider">{title}</div>
      <div className="text-white text-sm font-medium mt-0.5">
        {placeLabel(from, stop)} → {placeLabel(to, stop)}
      </div>
      <div className="text-[#A1A1AA] text-sm">{formatDate(slot.date ?? "")} · {slotTimes(slot, to)}</div>
      {flight && (
        <div className="text-[#A1A1AA] text-xs mt-1 flex items-center gap-1.5">
          <Plane className="w-3 h-3 text-[#FCC300]" />{flight}
        </div>
      )}
    </div>
  );
}

// Return-leg-only search: same flight-or-date choice the rider made, for the
// trip home only.
function ReturnLegSearch({ search, onBack, onSearch }: {
  search: BookingSearch;
  onBack: () => void;
  onSearch: (date: string, flight: FlightInfo) => void;
}) {
  const [date, setDate] = useState(search.returnDate);
  const [flight, setFlight] = useState<FlightInfo>(search.returnFlight);
  const [error, setError] = useState("");
  const today = localDateString();

  const submit = () => {
    if (search.hasFlight) {
      if (!flight.date || !flight.time || !flight.airline.trim() || !flight.flightNumber.trim() || !flight.terminal) {
        setError("Fill in every return flight detail, including the ATL terminal.");
        return;
      }
      onSearch(flight.date, flight);
    } else {
      if (!date) { setError("Pick the return date."); return; }
      onSearch(date, { ...EMPTY_FLIGHT });
    }
  };

  return (
    <div className="glass rounded-2xl p-4 sm:p-6 space-y-5">
      <div>
        <h2 className="text-white text-2xl font-bold mb-1">Change Return Trip</h2>
        <p className="text-[#A1A1AA] text-sm">
          {placeLabel(search.to, search.columbusStop)} → {placeLabel(search.from, search.columbusStop)}
        </p>
      </div>
      {search.hasFlight ? (
        <FlightFields
          title="Return Flight"
          direction={flightDirection(search.to)}
          flight={flight}
          minDate={today}
          onChange={setFlight}
        />
      ) : (
        <div>
          <Label className="text-[#A1A1AA] text-xs mb-2 block">Return Date</Label>
          <input
            type="date"
            value={date}
            min={today}
            onChange={(e) => setDate(e.target.value)}
            className="w-full h-12 rounded-xl bg-white/5 border border-white/10 text-white px-3 text-sm focus:outline-none focus:border-[#FCC300] [color-scheme:dark]"
          />
        </div>
      )}
      {error && <p className="text-red-400 text-sm">{error}</p>}
      <div className="flex flex-col sm:flex-row gap-2">
        <Button type="button" onClick={submit}
          className="flex-1 bg-[#FCC300] hover:bg-[#FFD54A] text-[#0A0A0A] font-semibold h-12 rounded-xl">
          Find Return Departures
        </Button>
        <Button type="button" variant="outline" onClick={onBack}
          className="border-white/15 text-white hover:bg-white/5 h-12 rounded-xl">
          Keep the current return
        </Button>
      </div>
    </div>
  );
}

// Owners/managers: this booking's own door fee (blank = the usual fee).
function FeeOverride({ label, value, usualCents, onChange }: { label: string; value: string; usualCents: number; onChange: (v: string) => void }) {
  return (
    <div className="flex items-center gap-2 flex-wrap">
      <Label className="text-[#A1A1AA] text-xs">{label} for this booking $</Label>
      <Input type="number" min={0} step={0.01} value={value} placeholder={(usualCents / 100).toFixed(2)}
        onChange={(e) => onChange(e.target.value)} className={`${inputCls} w-28`} />
      <span className="text-[#A1A1AA] text-xs">Blank = {formatCents(usualCents)}. Owners &amp; managers only.</span>
    </div>
  );
}
