"use client";

import { useAppSettings } from "@/context/SettingsContext";
import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { ArrowRight, Clock, Users, ArrowLeft, Loader2, Plane, AlertTriangle, Timer, Lock, Sparkles, Phone } from "lucide-react";
import {
  type BookingSearch,
  type DepartureSlot,
  type FlightInfo,
  type FlightDirection,
  type FlightMatch,
  type FlightTimingSettings,
  type LocationKey,
  type RouteSchedule,
  DEFAULT_FLIGHT_TIMING,
  candidateDatesForFlight,
  displayTime12h,
  flightDirection,
  formatDate,
  formatDuration,
  matchDeparturesToFlight,
  shiftDate,
  LOCATIONS,
  placeLabel,
} from "@/lib/booking";
import { formatDateShort } from "@/lib/format";
import { onlineNoticeRule } from "@/lib/settings";
import { HOLIDAY_SEATS_CLOSED, fareDate, isHoliday, isRegularPriceVan } from "@/lib/holiday";
import PriceSummary from "./PriceSummary";
import { HolidayNotice, MuseumNotice } from "./TripNotices";

interface Props {
  search: BookingSearch;
  // Picks made on an earlier visit — kept when they're still offered.
  initialOutbound?: DepartureSlot | null;
  initialReturn?: DepartureSlot | null;
  onChange?: (outbound: DepartureSlot | null, returnSlot: DepartureSlot | null) => void;
  onNext: (outbound: DepartureSlot, returnSlot: DepartureSlot | null) => void;
  onBack: () => void;
  // Team Portal: departures inside the online booking cutoff stay bookable.
  staff?: boolean;
  // Team Portal edits: seats this reservation already holds (trip id → seats)
  // count as free, so it can stay on — or grow on — its own departure.
  heldSeats?: Record<string, number>;
  nextLabel?: string;
  // Owners/managers: also list custom-time and private departures, and let
  // them set up a departure at any half hour.
  customTimes?: boolean;
}

function withHeld(slot: DepartureSlot, held?: Record<string, number>): DepartureSlot {
  const extra = held?.[slot.id] ?? 0;
  if (!extra) return slot;
  const seatsLeft = slot.seatsLeft + extra;
  return { ...slot, seatsLeft, available: seatsLeft > 0 };
}

// The fresh copy of a previously picked slot, if it's still bookable.
function stillOffered(prev: DepartureSlot | null | undefined, slots: DepartureSlot[]): DepartureSlot | null {
  if (!prev) return null;
  return slots.find((s) => s.id === prev.id && s.available) ?? null;
}

async function fetchDay(
  from: string, to: string, date: string, staffView = false,
): Promise<{ slots: DepartureSlot[]; timing: FlightTimingSettings; schedule: RouteSchedule | null }> {
  const res = await fetch(`/api/trips/availability?route_key=${from}-${to}&date=${date}${staffView ? "&staff=1" : ""}`);
  if (!res.ok) return { slots: [], timing: DEFAULT_FLIGHT_TIMING, schedule: null };
  const data = await res.json();
  return { slots: data.slots ?? [], timing: data.timing ?? DEFAULT_FLIGHT_TIMING, schedule: data.schedule ?? null };
}

async function fetchSlots(from: string, to: string, date: string, staffView = false): Promise<DepartureSlot[]> {
  return (await fetchDay(from, to, date, staffView)).slots;
}

// Without a flight, riders choose the time at the airport: when to arrive at
// ATL (heading there) or when to be picked up at ATL (heading home). For the
// ATL-bound leg `date` is the arrival date, so the evening before is loaded too
// — a late departure can reach ATL after midnight.
// Team Portal (`byLeaveDate`): `date` is the day the van leaves Volt instead —
// staff book "the 10 PM tonight", not "arrive ATL at midnight tomorrow".
async function fetchAirportLeg(
  from: LocationKey, to: LocationKey, date: string, staffView = false, byLeaveDate = false,
): Promise<{ slots: DepartureSlot[]; timing: FlightTimingSettings }> {
  const toAirport = to === "atl" && !byLeaveDate;
  const days = await Promise.all(
    (toAirport ? [shiftDate(date, -1), date] : [date]).map((d) => fetchDay(from, to, d, staffView)),
  );
  const slots = days
    .flatMap((d) => d.slots)
    .filter((s) => !toAirport || (s.arrivalDate ?? s.date) === date)
    .filter((s) => !s.departed); // the server decides this in Eastern time
  return { slots, timing: days[days.length - 1].timing };
}

export interface FlightLeg {
  flight: FlightInfo;
  direction: FlightDirection;
  timing: FlightTimingSettings;
  schedule: RouteSchedule | null;
  matches: FlightMatch[];
}

// Loads every departure that could fit the flight — including the day before/
// after when the fit window crosses midnight — and keeps the ones that fit.
async function fetchFlightLeg(from: LocationKey, to: LocationKey, flight: FlightInfo, staffView = false): Promise<FlightLeg> {
  const direction = flightDirection(from);
  const first = await fetchDay(from, to, flight.date, staffView);
  const timing = first.timing;
  const otherDates = candidateDatesForFlight(flight, direction, timing).filter((d) => d !== flight.date);
  const others = await Promise.all(otherDates.map((d) => fetchSlots(from, to, d, staffView)));

  // Never offer a departure that has already left (decided by the server in Eastern time).
  const matches = matchDeparturesToFlight([...first.slots, ...others.flat()], flight, direction, timing)
    .filter((m) => !m.slot.departed);

  return { flight, direction, timing, schedule: first.schedule, matches };
}

interface LoadedDepartures {
  search: BookingSearch;
  error?: boolean;
  outboundSlots?: DepartureSlot[];
  returnSlots?: DepartureSlot[];
  outboundLeg?: FlightLeg | null;
  returnLeg?: FlightLeg | null;
  routeMinutes?: number;
}

export default function Step2Departures({
  search, initialOutbound, initialReturn, onChange, onNext, onBack, heldSeats, nextLabel, staff = false, customTimes = false,
}: Props) {
  const appSettings = useAppSettings();
  const { business } = appSettings;
  const [selectedOutbound, setSelectedOutbound] = useState<DepartureSlot | null>(null);
  const [selectedReturn, setSelectedReturn] = useState<DepartureSlot | null>(null);
  // Restore earlier picks once, against the first load only.
  const [initialPicks] = useState({ outbound: initialOutbound, ret: initialReturn });

  // Everything loaded for one search. `loading` is derived — a result for an
  // older search just means the new one is still on its way.
  const [loaded, setLoaded] = useState<LoadedDepartures | null>(null);
  const loading = loaded?.search !== search;
  const {
    error: loadError = false,
    outboundSlots = [],
    returnSlots = [],
    outboundLeg = null,
    returnLeg = null,
    routeMinutes = DEFAULT_FLIGHT_TIMING.routeMinutes,
  } = loading ? {} : loaded;

  useEffect(() => {
    let cancelled = false;
    const finish = (loadedResult: Omit<LoadedDepartures, "search">) => {
      if (cancelled) return;
      // Riders can't pick a departure inside the online cutoff; staff can.
      const held = (s: DepartureSlot) => {
        const h = withHeld(s, heldSeats);
        return staff || !h.closed ? h : { ...h, available: false };
      };
      const leg = (l: FlightLeg | null | undefined) =>
        l ? { ...l, matches: l.matches.map((m) => ({ ...m, slot: held(m.slot) })) } : l;
      const result = {
        ...loadedResult,
        outboundSlots: loadedResult.outboundSlots?.map(held),
        returnSlots: loadedResult.returnSlots?.map(held),
        outboundLeg: leg(loadedResult.outboundLeg),
        returnLeg: leg(loadedResult.returnLeg),
      };
      const outSlots = result.outboundSlots ?? result.outboundLeg?.matches.map((m) => m.slot) ?? [];
      const retSlots = result.returnSlots ?? result.returnLeg?.matches.map((m) => m.slot) ?? [];
      setSelectedOutbound(stillOffered(initialPicks.outbound, outSlots));
      setSelectedReturn(search.roundTrip ? stillOffered(initialPicks.ret, retSlots) : null);
      setLoaded({ search, ...result });
    };
    const fail = () => finish({ error: true });

    if (search.hasFlight) {
      Promise.all([
        fetchFlightLeg(search.from, search.to, search.outboundFlight, customTimes),
        search.roundTrip ? fetchFlightLeg(search.to, search.from, search.returnFlight, customTimes) : Promise.resolve(null),
      ])
        .then(([out, ret]) => finish({ outboundLeg: out, returnLeg: ret }))
        .catch(fail);
    } else {
      Promise.all([
        fetchAirportLeg(search.from, search.to, search.date, customTimes, staff),
        search.roundTrip && search.returnDate
          ? fetchAirportLeg(search.to, search.from, search.returnDate, customTimes, staff)
          : Promise.resolve(null),
      ])
        .then(([out, ret]) =>
          finish({
            error: out.slots.length === 0,
            outboundSlots: out.slots,
            returnSlots: ret?.slots ?? [],
            routeMinutes: out.timing.routeMinutes,
          }),
        )
        .catch(fail);
    }

    return () => { cancelled = true; };
  }, [search, initialPicks, heldSeats, staff, customTimes]);

  useEffect(() => {
    if (!loading) onChange?.(selectedOutbound, selectedReturn);
  }, [loading, selectedOutbound, selectedReturn, onChange]);

  const tripDates = [
    fareDate(selectedOutbound?.date ?? search.date, selectedOutbound?.time, search.from),
    search.roundTrip ? fareDate(selectedReturn?.date ?? search.returnDate, selectedReturn?.time, search.to) : null,
  ];
  // Closed holidays: until a van is picked there's no $200 price to show.
  const priceDates = HOLIDAY_SEATS_CLOSED
    ? [selectedOutbound ? tripDates[0] : null, selectedReturn ? tripDates[1] : null] : tripDates;
  const closedHoliday = HOLIDAY_SEATS_CLOSED && isHoliday(search.date);
  const canProceed =
    selectedOutbound !== null && (!search.roundTrip || selectedReturn !== null);

  // A departure that still has seats but leaves too soon to book online.
  const phoneOnly = !staff && !loading && [
    ...outboundSlots, ...returnSlots,
    ...(outboundLeg?.matches.map((m) => m.slot) ?? []), ...(returnLeg?.matches.map((m) => m.slot) ?? []),
  ].some((s) => s.closed && s.seatsLeft > 0);

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between">
        <div>
          <h2 className="text-white text-2xl font-bold mb-1">
            {search.hasFlight ? "Choose Your Departure" : "Choose Your Airport Time"}
          </h2>
          <p className="text-[#A1A1AA] text-sm">
            {placeLabel(search.from, search.columbusStop)} → {placeLabel(search.to, search.columbusStop)} ·{" "}
            {search.hasFlight ? "Matched to your flight" : formatDate(search.date)}
          </p>
        </div>
        <button onClick={onBack} className="text-[#A1A1AA] hover:text-white text-sm flex items-center gap-1 transition-colors">
          <ArrowLeft className="w-4 h-4" /> Edit
        </button>
      </div>

      {loading ? (
        <div className="glass rounded-2xl p-12 flex flex-col items-center gap-3">
          <Loader2 className="w-6 h-6 text-[#FCC300] animate-spin" />
          <p className="text-[#A1A1AA] text-sm">Checking live availability…</p>
        </div>
      ) : loadError ? (
        <div className="glass rounded-2xl p-10 text-center">
          <p className="text-white font-medium mb-1">No departures available for this date</p>
          <p className="text-[#A1A1AA] text-sm">{closedHoliday ? "We're closed to new bookings that day. Please try a different date." : "Try a different date, or call us and we'll get you on the road."}</p>
        </div>
      ) : search.hasFlight && outboundLeg ? (
        <>
          <FlightOptions
            leg={outboundLeg}
            from={search.from}
            to={search.to}
            label={search.roundTrip ? "Outbound" : "Your Ride"}
            selected={selectedOutbound}
            onSelect={setSelectedOutbound}
          />
          {customTimes && (
            <CustomDeparture from={search.from} to={search.to} defaultDate={search.outboundFlight.date}
              selected={selectedOutbound} onPick={setSelectedOutbound} />
          )}
          {search.roundTrip && returnLeg && (
            <FlightOptions
              leg={returnLeg}
              from={search.to}
              to={search.from}
              label="Return"
              selected={selectedReturn}
              onSelect={setSelectedReturn}
            />
          )}
          {customTimes && search.roundTrip && (
            <CustomDeparture from={search.to} to={search.from} defaultDate={search.returnFlight.date}
              selected={selectedReturn} onPick={setSelectedReturn} />
          )}
        </>
      ) : (
        <>
          <div className="glass rounded-xl p-4 flex items-start gap-3 border border-[#FCC300]/30">
            <Timer className="w-5 h-5 text-[#FFE08A] flex-shrink-0 mt-0.5" />
            <div>
              <p className="text-white text-sm font-semibold">
                Estimated travel time: {formatDuration(routeMinutes, true)} each way
              </p>
              <p className="text-[#A1A1AA] text-xs mt-1">
                That&apos;s our drive between Volt in Columbus and ATL, to and from the airport. So you
                pick the time that matters — when you reach the airport, or when we pick you up there —
                and we work out the rest.
              </p>
            </div>
          </div>

          <DepartureGrid
            slots={outboundSlots}
            selected={selectedOutbound}
            onSelect={setSelectedOutbound}
            to={search.to}
            date={search.date}
            staff={staff}
            label={`${search.roundTrip ? "Outbound" : "Your Ride"} — ${LOCATIONS[search.from].short} → ${LOCATIONS[search.to].short} · ${formatDate(search.date)}`}
          />
          {customTimes && (
            <CustomDeparture from={search.from} to={search.to} defaultDate={search.date}
              selected={selectedOutbound} onPick={setSelectedOutbound} />
          )}

          {search.roundTrip && (
            <DepartureGrid
              slots={returnSlots}
              selected={selectedReturn}
              onSelect={setSelectedReturn}
              to={search.from}
              date={search.returnDate}
              staff={staff}
              label={`Return — ${LOCATIONS[search.to].short} → ${LOCATIONS[search.from].short} · ${formatDate(search.returnDate)}`}
            />
          )}
          {customTimes && search.roundTrip && (
            <CustomDeparture from={search.to} to={search.from} defaultDate={search.returnDate}
              selected={selectedReturn} onPick={setSelectedReturn} />
          )}
        </>
      )}

      {phoneOnly && (
        <p className="text-[#A1A1AA] text-xs">
          {onlineNoticeRule(appSettings)}. Departures marked &ldquo;Call to book&rdquo; leave sooner than that and don&apos;t have a van scheduled yet — call Volt at{" "}
          <a href={business.phoneHref} className="text-[#FCC300]">{business.phone}</a> and speak with a manager to book.
        </p>
      )}

      {!loading && <MuseumNotice search={search} outbound={selectedOutbound} returnSlot={selectedReturn} />}
      <HolidayNotice dates={tripDates} />
      <PriceSummary search={search} legDates={priceDates} />

      <Button
        disabled={!canProceed}
        onClick={() => canProceed && onNext(selectedOutbound!, selectedReturn)}
        size="lg"
        className="w-full bg-[#FCC300] hover:bg-[#FFD54A] text-[#0A0A0A] font-semibold h-12 rounded-xl disabled:opacity-40 group"
      >
        {nextLabel ?? "Continue to Passenger Info"}
        <ArrowRight className="ml-2 w-5 h-5 group-hover:translate-x-1 transition-transform" />
      </Button>
    </div>
  );
}

// A departure inside the online-booking cutoff that still has seats: riders
// can't book it here, but a manager can over the phone.
function isCallToBook(slot: DepartureSlot) {
  return !slot.available && !!slot.closed && slot.seatsLeft > 0;
}

function CallToBookLabel() {
  return (
    <span className="inline-flex items-center justify-center gap-1 text-xs font-semibold text-[#FCC300] whitespace-nowrap">
      <Phone className="w-3 h-3" /> Call to book
    </span>
  );
}

// ── Flight-matched departure list ─────────────────────────────────────────────
function FlightOptions({
  leg, from, to, label, selected, onSelect,
}: {
  leg: FlightLeg;
  from: LocationKey;
  to: LocationKey;
  label: string;
  selected: DepartureSlot | null;
  onSelect: (s: DepartureSlot) => void;
}) {
  const { business } = useAppSettings();
  const { flight, direction, timing, schedule, matches } = leg;
  const departing = direction === "departing";

  return (
    <div className="space-y-3">
      <div>
        <h3 className="text-white font-semibold">
          {label} — {LOCATIONS[from].short} → {LOCATIONS[to].short}
        </h3>
        <p className="text-[#A1A1AA] text-xs mt-1 flex items-center gap-1.5 flex-wrap">
          <Plane className="w-3 h-3" />
          {flight.airline} {flight.flightNumber} {departing ? "departs" : "lands"}{" "}
          {displayTime12h(flight.time)} · {formatDate(flight.date)} · {flight.terminal}
        </p>
      </div>

      {matches.length === 0 ? (
        <div className="glass rounded-xl p-6 text-center">
          <p className="text-white font-medium text-sm mb-1">No Volt departures fit this flight</p>
          {schedule && (
            <p className="text-[#A1A1AA] text-xs mb-1">
              Vans leave {LOCATIONS[from].short} every {formatDuration(schedule.intervalMinutes, true)}
              {schedule.aroundTheClock
                ? ", 24 hours a day, 7 days a week."
                : ` from ${schedule.firstDisplayTime} to ${schedule.lastDisplayTime}, 7 days a week.`}
            </p>
          )}
          <p className="text-[#A1A1AA] text-xs">
            Double-check your flight time, or call us and we&apos;ll work something out.
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {matches.map((m) => {
            const isSelected = selected?.id === m.slot.id;
            const full = !m.slot.available;
            const callToBook = isCallToBook(m.slot);
            const otherDay = m.departsAt.date !== flight.date;
            const rowClass = `w-full text-left rounded-xl p-3 sm:p-4 border transition-all flex items-center gap-3 ${
              isSelected
                ? "bg-[#FCC300]/20 border-[#FCC300]"
                : callToBook
                ? "bg-[#FCC300]/5 border-[#FCC300]/40 hover:border-[#FCC300] hover:bg-[#FCC300]/10"
                : full
                ? "bg-white/3 border-white/5 opacity-40 cursor-not-allowed"
                : "glass border-white/10 hover:border-[#FCC300]/50 hover:bg-[#FCC300]/10"
            }`;
            const body = (
              <>
                <span className={`w-4 h-4 rounded-full border-2 flex-shrink-0 ${isSelected ? "border-[#FCC300] bg-[#FCC300] ring-2 ring-inset ring-[#0A0A0A]" : "border-white/30"}`} />
                <div className="flex-1 min-w-0">
                  <div className="flex items-baseline gap-2 flex-wrap">
                    <span className="text-white font-semibold">{m.slot.displayTime}</span>
                    <SlotTags slot={m.slot} from={from} />
                    {otherDay && (
                      <span className="text-[#A1A1AA] text-xs">{formatDateShort(m.departsAt.date)}</span>
                    )}
                    <span className="text-[#A1A1AA] text-xs">
                      {departing ? "→ arrives ATL" : "→ arrives Columbus"} ~{displayTime12h(m.arrivesAt.time)}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 mt-1 flex-wrap">
                    <span className={`text-xs font-medium ${m.tight ? "text-amber-400" : "text-[#FFE08A]"}`}>
                      {departing
                        ? `${formatDuration(m.gapMinutes)} before your flight`
                        : `${formatDuration(m.gapMinutes)} after you land`}
                    </span>
                    {m.tight && (
                      <span className="flex items-center gap-1 text-[10px] uppercase tracking-wide text-amber-400 bg-amber-400/10 px-1.5 py-0.5 rounded">
                        <AlertTriangle className="w-2.5 h-2.5" /> Tight
                      </span>
                    )}
                  </div>
                </div>
                <div className="text-right flex-shrink-0">
                  {callToBook ? (
                    <CallToBookLabel />
                  ) : full ? (
                    <span className="text-xs text-[#A1A1AA]">Full</span>
                  ) : (
                    <span className="flex items-center gap-1 text-xs text-[#A1A1AA]">
                      <Users className="w-3 h-3" /> {m.slot.seatsLeft} left
                    </span>
                  )}
                </div>
              </>
            );
            if (callToBook) {
              return (
                <a
                  key={m.slot.id}
                  href={business.phoneHref}
                  aria-label={`Call Volt at ${business.phone} to book the ${m.slot.displayTime} departure`}
                  className={rowClass}
                >
                  {body}
                </a>
              );
            }
            return (
              <button
                key={m.slot.id}
                type="button"
                disabled={full}
                onClick={() => onSelect(m.slot)}
                className={rowClass}
              >
                {body}
              </button>
            );
          })}
        </div>
      )}

      <p className="text-[#A1A1AA] text-xs">
        Arrival times use Volt&apos;s {formatDuration(timing.routeMinutes)} scheduled route time.{" "}
        {departing
          ? "TSA recommends arriving 2 hrs before domestic and 3 hrs before international flights."
          : "Leave time to deplane and collect checked bags."}
      </p>
    </div>
  );
}

// ── Airport-time departure grid (no flight) ──────────────────────────────────
// Each card leads with the airport-side time: arrival at ATL when heading
// there, pickup at ATL when heading home. The other end is shown beneath.
function DepartureGrid({
  slots,
  selected,
  onSelect,
  label,
  to,
  date,
  staff = false,
}: {
  slots: DepartureSlot[];
  selected: DepartureSlot | null;
  onSelect: (s: DepartureSlot) => void;
  label: string;
  to: LocationKey;
  date: string;
  staff?: boolean;
}) {
  const { business } = useAppSettings();
  const toAirport = to === "atl";
  // Team Portal: staff think in van departures, so the Leaves-Volt time is the
  // big one (riders see their ATL arrival time first).
  const leaveFirst = toAirport && staff;
  return (
    <div>
      <h3 className="text-white font-semibold">{label}</h3>
      <p className="text-[#A1A1AA] text-xs mt-1 mb-3">
        {leaveFirst
          ? "Big time = when the van leaves Volt. The ATL arrival time is underneath."
          : toAirport
          ? "Choose when you'd like to arrive at ATL — we'll show when your shuttle leaves Volt."
          : "Choose when you'd like to be picked up at the Renaissance Hotel by ATL (one free SkyTrain stop from the airport) — we'll estimate your arrival in Columbus."}
      </p>
      {slots.length === 0 ? (
        <div className="glass rounded-xl p-6 text-center">
          <p className="text-white font-medium text-sm">No departures available for this date</p>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
          {slots.map((slot) => {
            const isSelected = selected?.id === slot.id;
            const callToBook = isCallToBook(slot);
            const leaveDay = slot.date && slot.date !== date ? ` · ${formatDateShort(slot.date)}` : "";
            const primary = leaveFirst
              ? `${slot.displayTime}${leaveDay}`
              : toAirport ? slot.arrivalDisplayTime ?? slot.displayTime : slot.displayTime;
            const secondary = leaveFirst
              ? slot.arrivalDisplayTime ? {
                  label: "Arrives ATL",
                  time: `~${slot.arrivalDisplayTime}${slot.arrivalDate && slot.arrivalDate !== date ? ` · ${formatDateShort(slot.arrivalDate)}` : ""}`,
                } : null
              : toAirport
              ? { label: "Leaves Volt", time: `${slot.displayTime}${slot.date && slot.date !== date ? ` · ${formatDateShort(slot.date)}` : ""}` }
              : slot.arrivalDisplayTime
              ? { label: "Arrives Columbus", time: `~${slot.arrivalDisplayTime}` }
              : null;
            const cardClass = `relative rounded-xl p-3 text-center transition-all border ${
              isSelected
                ? "bg-[#FCC300] border-[#FCC300] text-[#0A0A0A]"
                : slot.available
                ? "glass border-white/10 text-white hover:border-[#FCC300]/50 hover:bg-[#FCC300]/10"
                : callToBook
                ? "bg-[#FCC300]/5 border-[#FCC300]/40 text-white/80 hover:border-[#FCC300] hover:bg-[#FCC300]/10"
                : "bg-white/3 border-white/5 text-[#A1A1AA]/40 cursor-not-allowed"
            }`;
            const body = (
              <>
                <div className="flex items-center justify-center gap-1">
                  <Clock className="w-3 h-3 opacity-70" />
                  <span className="text-sm font-semibold">{toAirport && !leaveFirst && slot.arrivalDisplayTime ? "~" : ""}{primary}</span>
                </div>
                <SlotTags slot={slot} from={toAirport ? "columbus" : "atl"} />
                {secondary && (
                  <div className="text-[11px] leading-tight opacity-70 my-1">
                    <div>{secondary.label}</div>
                    <div className="whitespace-nowrap">{secondary.time}</div>
                  </div>
                )}
                {slot.available ? (
                  <div className="flex items-center justify-center gap-0.5">
                    <Users className="w-2.5 h-2.5 opacity-60" />
                    <span className="text-xs opacity-70">{slot.seatsLeft} left</span>
                  </div>
                ) : callToBook ? (
                  <CallToBookLabel />
                ) : (
                  <span className="text-xs opacity-50">Full</span>
                )}
                {isSelected && (
                  <div className="absolute top-1 right-1 w-2 h-2 rounded-full bg-white" />
                )}
              </>
            );
            if (callToBook) {
              return (
                <a
                  key={slot.id}
                  href={business.phoneHref}
                  aria-label={`Call Volt at ${business.phone} to book the ${slot.displayTime} departure`}
                  className={cardClass}
                >
                  {body}
                </a>
              );
            }
            return (
              <button
                key={slot.id}
                disabled={!slot.available}
                onClick={() => onSelect(slot)}
                className={cardClass}
              >
                {body}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ── Owners/managers: custom-time and private departures ──────────────────────
function SlotTags({ slot, from }: { slot: DepartureSlot; from: string }) {
  // A holiday van that stays at the usual price (holiday.ts).
  const regular = isRegularPriceVan(slot.date, slot.time, from);
  if (!slot.custom && !slot.private && !slot.ownerOnly && !regular) return null;
  return (
    <span className="inline-flex items-center justify-center gap-1 flex-wrap">
      {regular && (
        <span className="text-[10px] font-semibold text-white bg-emerald-700 px-1.5 py-0.5 rounded whitespace-nowrap">
          Regular price
        </span>
      )}
      {slot.ownerOnly && (
        <span className="text-[10px] font-semibold text-[#0A0A0A] bg-[#FFE08A] px-1.5 py-0.5 rounded whitespace-nowrap">
          Owner only
        </span>
      )}
      {slot.custom && (
        <span className="inline-flex items-center gap-0.5 text-[10px] uppercase tracking-wide text-sky-300 bg-sky-400/10 px-1.5 py-0.5 rounded">
          <Sparkles className="w-2.5 h-2.5" /> Custom
        </span>
      )}
      {slot.private && (
        <span className="inline-flex items-center gap-0.5 text-[10px] uppercase tracking-wide text-fuchsia-300 bg-fuchsia-400/10 px-1.5 py-0.5 rounded">
          <Lock className="w-2.5 h-2.5" /> Private
        </span>
      )}
    </span>
  );
}

// Every half hour of the day: "00:00", "00:30" … "23:30".
const HALF_HOURS = Array.from({ length: 48 }, (_, i) =>
  `${String(Math.floor(i / 2)).padStart(2, "0")}:${i % 2 ? "30" : "00"}`);

// Sets up (or finds) a departure at any half hour — off-schedule times become
// custom departures that riders never see online — and selects it.
function CustomDeparture({
  from, to, defaultDate, selected, onPick,
}: {
  from: LocationKey;
  to: LocationKey;
  defaultDate: string;
  selected: DepartureSlot | null;
  onPick: (s: DepartureSlot) => void;
}) {
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState(defaultDate);
  const [time, setTime] = useState("12:30");
  const [makePrivate, setMakePrivate] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const create = async () => {
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/trips/custom", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ from, to, date, time, private: makePrivate }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Could not set up that departure.");
      if (!data.slot.available) throw new Error("That departure has no room for this booking.");
      onPick(data.slot);
      setOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not set up that departure.");
    }
    setBusy(false);
  };

  const picked = selected && (selected.custom || selected.private) ? selected : null;

  return (
    <div className="rounded-xl border border-sky-400/25 bg-sky-400/5 p-4 space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-white text-sm font-semibold flex items-center gap-1.5">
            <Sparkles className="w-4 h-4 text-sky-300" /> Custom time or private van
          </p>
          <p className="text-[#A1A1AA] text-xs mt-0.5">
            Owners &amp; managers: leave {LOCATIONS[from].short} at any half hour. Custom and private departures
            never show on the website.
          </p>
        </div>
        {!open && (
          <button type="button" onClick={() => setOpen(true)} className="text-sky-300 hover:text-white text-sm font-medium flex-shrink-0">
            Set up
          </button>
        )}
      </div>

      {picked && (
        <p className="text-sm text-white bg-[#FCC300]/15 border border-[#FCC300]/40 rounded-lg px-3 py-2 flex items-center gap-2 flex-wrap">
          Selected: leaves {LOCATIONS[from].short} {picked.displayTime}
          {picked.date ? ` · ${formatDateShort(picked.date)}` : ""}
          {picked.arrivalDisplayTime ? ` → ~${picked.arrivalDisplayTime} at ${LOCATIONS[to].short}` : ""}
          <SlotTags slot={picked} from={from} />
        </p>
      )}

      {open && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-end gap-2">
            <label className="space-y-1">
              <span className="text-[#A1A1AA] text-xs block">Leaves {LOCATIONS[from].short} on</span>
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)}
                className="bg-white/5 border border-white/10 text-white h-10 rounded-xl px-3 text-sm" />
            </label>
            <label className="space-y-1">
              <span className="text-[#A1A1AA] text-xs block">At</span>
              <select value={time} onChange={(e) => setTime(e.target.value)}
                className="bg-[#18181B] border border-white/10 text-white h-10 rounded-xl px-3 text-sm">
                {HALF_HOURS.map((t) => <option key={t} value={t}>{displayTime12h(t)}</option>)}
              </select>
            </label>
          </div>
          <label className="flex items-start gap-2 cursor-pointer">
            <input type="checkbox" checked={makePrivate} onChange={(e) => setMakePrivate(e.target.checked)}
              className="w-4 h-4 mt-0.5 accent-[#FCC300]" />
            <span className="text-white text-sm">
              Private van
              <span className="text-[#A1A1AA] text-xs block">Only this booking rides — nobody else can be added.</span>
            </span>
          </label>
          {error && <p className="text-red-400 text-xs">{error}</p>}
          <div className="flex gap-2">
            <Button type="button" disabled={busy || !date} onClick={create}
              className="bg-[#FCC300] hover:bg-[#FFD54A] text-[#0A0A0A] font-semibold h-10 rounded-xl">
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : "Use This Departure"}
            </Button>
            <Button type="button" variant="outline" onClick={() => { setOpen(false); setError(""); }}
              className="border-white/15 text-white hover:bg-white/5 h-10 rounded-xl">
              Cancel
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
