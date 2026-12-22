"use client";

// Small pieces shared by the booking steps (website and Team Portal): the
// Infantry Museum timing and the holiday price.

import { Landmark, Snowflake } from "lucide-react";
import { displayTime12h, formatDate, type BookingSearch, type DepartureSlot } from "@/lib/booking";
import { MUSEUM, MUSEUM_LEAD_MINUTES, clockText, museumDropoffAt, museumDropoffFromAtl, museumPickupAt } from "@/lib/columbus-stop";
import { HOLIDAY_CLOSED_SENTENCE, HOLIDAY_DAYS_TEXT, HOLIDAY_SEAT, HOLIDAY_SEATS_CLOSED, HOLIDAY_TITLE, isClosedDay, isHoliday } from "@/lib/holiday";

/** How the museum stop works, in one or two short sentences. */
export function museumRule(search: BookingSearch): string {
  const pickup = `Museum pickup is ${MUSEUM_LEAD_MINUTES} minutes before the van leaves Volt.`;
  const dropoff = `Museum drop-off is about ${MUSEUM_LEAD_MINUTES} minutes after the van gets back to Volt.`;
  return `${search.roundTrip ? `${pickup} ${dropoff}` : search.from === "atl" ? dropoff : pickup} No extra charge.`;
}

/** "National Infantry Museum, 1775 Legacy Way … · pickup at 5:30 AM · drop-off around 4:30 PM" — blank for the office. */
export function museumSummary(search: BookingSearch, outbound: DepartureSlot | null, returnSlot: DepartureSlot | null): string {
  if (search.columbusStop !== "museum") return "";
  const leaving = search.from === "columbus" ? outbound : search.roundTrip ? returnSlot : null;
  const place = `${MUSEUM.name}, ${MUSEUM.address}`;
  const home = search.from === "atl" ? outbound : search.roundTrip ? returnSlot : null;
  const parts: [string, string][] = [];   // [when, text], in travel order
  if (leaving) {
    const date = leaving.date || (leaving === outbound ? search.date : search.returnDate);
    const at = museumPickupAt(date, leaving.time);
    parts.push([`${date} ${leaving.time}`, `pickup at ${displayTime12h(at.time)}${at.date !== date ? ` on ${formatDate(at.date)}` : ""}`]);
  }
  if (home) {
    const date = home.date || (home === outbound ? search.date : search.returnDate);
    const at = home.arrivalTime
      ? museumDropoffAt(home.arrivalDate || date, home.arrivalTime) : museumDropoffFromAtl(date, home.time);
    parts.push([`${date} ${home.time}`, `drop-off around ${clockText(at, date)}`]);
  }
  return [place, ...parts.sort((a, b) => a[0].localeCompare(b[0])).map((p) => p[1])].join(" · ");
}

export function MuseumNotice({ search, outbound, returnSlot }: { search: BookingSearch; outbound: DepartureSlot | null; returnSlot: DepartureSlot | null }) {
  if (search.columbusStop !== "museum") return null;
  return (
    <div className="glass rounded-xl p-4 flex items-start gap-3 border border-[#FCC300]/30">
      <Landmark className="w-5 h-5 text-[#FCC300] flex-shrink-0 mt-0.5" />
      <div>
        <p className="text-white text-sm font-semibold">{MUSEUM.name} stop</p>
        <p className="text-[#A1A1AA] text-xs mt-1">
          {outbound || returnSlot ? museumSummary(search, outbound, returnSlot) : museumRule(search)}
        </p>
      </div>
    </div>
  );
}

/** Shown when any of these trip dates is a holiday. */
export function HolidayNotice({ dates }: { dates: (string | null | undefined)[] }) {
  if (!dates.some((d) => isHoliday(d) || isClosedDay(d))) return null;
  return (
    <div role="note" className="rounded-xl p-4 flex items-start gap-3 border border-[#FCC300]/40 bg-[#FCC300]/10">
      <Snowflake className="w-5 h-5 text-[#FCC300] flex-shrink-0 mt-0.5" />
      <div>
        <p className="text-white text-sm font-semibold">{HOLIDAY_TITLE}</p>
        <p className="text-[#D4D4D8] text-xs mt-1">
          {HOLIDAY_SEATS_CLOSED ? HOLIDAY_CLOSED_SENTENCE : (
            <>We run emergency trips on {HOLIDAY_DAYS_TEXT}. Seats leaving on those days are ${HOLIDAY_SEAT} each way,
            unless the trip is marked &quot;Regular price&quot;. Trips on any other day are our usual price.</>
          )}
        </p>
      </div>
    </div>
  );
}
