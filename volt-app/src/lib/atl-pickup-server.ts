// ─── Renaissance Hotel directions (server-only) ───────────────────────────────
// Every rider with an upcoming ATL → Columbus pickup gets the owner's "Welcome
// to Atlanta!" directions once per pickup leg: a text (with SMS opt-in) and an
// email. The cron worker (/api/cron/reminders, every 10 min) sends them, so new
// bookings get them within minutes and bookings made before the move to the
// Renaissance Hotel (2026-12-21) get them on the first run.
//
// On the day of the pickup (DAY_OF_HOURS before it) riders get a SHORT text
// reminder instead of the full directions again (owner, 2026-12-21), with
// their tracking link, which shows the directions. Skipped when the full
// directions went out less than SKIP_IF_SENT_WITHIN_HOURS earlier.

import { enqueue } from "@/lib/notifications/queue";
import { emailHtml, isDeliverableEmail, isEmailConfigured } from "@/lib/notifications/email";
import { isSmsConfigured } from "@/lib/notifications/sms";
import { loadAppSettings } from "@/lib/settings-server";
import { displayTime12h } from "@/lib/booking";
import { easternToday } from "@/lib/format";
import { easternInstant } from "@/lib/staff-pricing";
import { trackUrl } from "@/lib/driver-runs-server";
import { ATL_PICKUP_PAGE_URL, atlPickupDirections } from "@/lib/atl-pickup";

const DAY_OF_HOURS = 3;
const SKIP_IF_SENT_WITHIN_HOURS = 6;
const HOUR = 3600_000;

/* eslint-disable @typescript-eslint/no-explicit-any */
type Db = any;

const LEG_SELECT = "id, departure_date, departure_time, status, route:routes!inner(origin_key)";

function dateLabel(date: string): string {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
}

export async function queueAtlPickupDirections(sb: Db): Promise<Record<string, number | string>> {
  const sms = isSmsConfigured();
  const email = isEmailConfigured();
  // A channel that isn't set up would only be simulated — wait so it isn't used up.
  if (!sms && !email) return { skipped: "Neither texts nor email are set up" };

  const today = easternToday();
  // Upcoming ATL → Columbus departures that haven't left.
  const { data: trips, error } = await sb.from("trips")
    .select(LEG_SELECT)
    .eq("route.origin_key", "atl")
    .gte("departure_date", today)
    // Only departures someone is booked on — thousands of empty ones are generated ahead.
    .gt("seats_booked", 0)
    .in("status", ["scheduled", "boarding"]);
  if (error) {
    console.error("[atl-directions] trips", error);
    return { error: error.message };
  }
  const ids = (trips ?? []).map((t: any) => t.id);
  if (!ids.length) return { due: 0, sent: 0, failed: 0 };

  const tripById = new Map((trips ?? []).map((t: any) => [t.id, t]));
  const { data: resvs, error: rErr } = await sb.from("reservations")
    .select("id, confirmation_number, trip_id, return_trip_id, sms_consent, track_token, customer:customers(first_name, phone, email)")
    .eq("status", "confirmed")
    .is("deleted_at", null)
    .or(`trip_id.in.(${ids.join(",")}),return_trip_id.in.(${ids.join(",")})`);
  if (rErr) {
    console.error("[atl-directions] reservations", rErr);
    return { error: rErr.message || `reservations lookup failed (${ids.length} departures)` };
  }

  // Skip legs already handled, so each run doesn't retry every booking.
  const resIds = (resvs ?? []).map((r: any) => r.id);
  const { data: already } = resIds.length
    ? await sb.from("notifications").select("dedupe_key, created_at").in("reservation_id", resIds).in("kind", ["atl_directions", "atl_directions_email", "atl_day_of"])
    : { data: [] };
  const done = new Set((already ?? []).map((n: any) => n.dedupe_key));
  const sentAt = new Map<string, number>((already ?? []).map((n: any) => [n.dedupe_key, new Date(n.created_at).getTime()]));
  const now = Date.now();

  const { business } = await loadAppSettings();
  const directions = atlPickupDirections(business.phone);
  const watch = `Watch how: ${ATL_PICKUP_PAGE_URL}`;
  let due = 0;
  let sent = 0;
  let failed = 0;
  for (const r of resvs ?? []) {
    const c = r.customer ?? {};
    for (const tid of [r.trip_id, r.return_trip_id]) {
      const t: any = tid ? tripById.get(tid) : null;
      if (!t) continue;
      due++;
      const when = `${dateLabel(t.departure_date)} at ${displayTime12h(t.departure_time)}`;
      const intro = `Volt Transportation: Hi ${c.first_name ?? "there"}, your ATL pickup (${r.confirmation_number}) is ${when} at the Renaissance Hotel.`;
      const items: any[] = [];
      // (due counts legs looked at; sent/failed count new messages)
      if (sms && r.sms_consent && c.phone && !done.has(`atl_directions:${r.id}:${t.id}`)) {
        items.push({
          channel: "sms", to: c.phone, text: `${intro}\n\n${directions}\n\n${watch}`,
          reservationId: r.id, kind: "atl_directions", dedupeKey: `atl_directions:${r.id}:${t.id}`,
        });
      }
      if (email && isDeliverableEmail(c.email) && !done.has(`atl_directions_email:${r.id}:${t.id}`)) {
        const subject = `Your ATL pickup is at the Renaissance Hotel — ${when}`;
        const body = `${intro.replace(/^Volt Transportation: /, "")}\n\n${directions}`;
        items.push({
          channel: "email", to: c.email, subject, text: `${body}\n\n${watch}`,
          html: emailHtml("Welcome to Atlanta!", body, { label: "Watch the 1-minute video", url: ATL_PICKUP_PAGE_URL }, business),
          reservationId: r.id, kind: "atl_directions_email", dedupeKey: `atl_directions_email:${r.id}:${t.id}`,
        });
      }
      // Day of: a short reminder (text only), not the full directions again.
      const pickupAt = easternInstant(t.departure_date, String(t.departure_time).slice(0, 5));
      const dayOfKey = `atl_day_of:${r.id}:${t.id}`;
      const fullSentAt = sentAt.get(`atl_directions:${r.id}:${t.id}`);
      const fullJustSent = items.some((i) => i.channel === "sms") ||
        (fullSentAt !== undefined && now - fullSentAt < SKIP_IF_SENT_WITHIN_HOURS * HOUR);
      if (sms && r.sms_consent && c.phone && !done.has(dayOfKey) && !fullJustSent &&
        pickupAt - now <= DAY_OF_HOURS * HOUR && pickupAt - now > 20 * 60_000) {
        items.push({
          channel: "sms", to: c.phone,
          text: `Volt Transportation: Hi ${c.first_name ?? "there"}, reminder: after you land, head to the Renaissance Hotel ` +
            `(free SkyTrain, first stop) and wait in the lobby until your ${displayTime12h(t.departure_time)} pickup.` +
            (r.track_token ? ` Directions: ${trackUrl(r.track_token)}` : ""),
          reservationId: r.id, kind: "atl_day_of", dedupeKey: dayOfKey,
        });
      }
      for (const res of await enqueue(sb, items)) {
        if (res.duplicate) continue;
        if (res.sent) sent++;
        else failed++;
      }
    }
  }
  return { due, sent, failed };
}
