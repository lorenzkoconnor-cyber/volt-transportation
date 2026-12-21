import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "crypto";
import { createAdminDb } from "@/lib/checkout";
import { isSmsConfigured } from "@/lib/notifications/sms";
import { emailHtml, isEmailConfigured } from "@/lib/notifications/email";
import { enqueue, processQueue } from "@/lib/notifications/queue";
import { runAlertScans, scanStaffTripReminders } from "@/lib/notifications/alerts";
import { enforceBlackouts } from "@/lib/blackouts";
import { reminderMessage } from "@/lib/reservation-messages";
import { MUSEUM_LEAD_MINUTES, riderLeg } from "@/lib/columbus-stop";
import { loadAppSettings } from "@/lib/settings-server";
import { queueReviewRequests } from "@/lib/reviews-server";
import { scanRunAlerts } from "@/lib/driver-runs-server";
import { queueAtlPickupDirections } from "@/lib/atl-pickup-server";

// POST /api/cron/reminders — the background worker. Called every 10 minutes by
// Supabase pg_cron (migration 019) with "Authorization: Bearer <CRON_SECRET>".
//   1. Queues the first and second trip reminders (text + email) that are due
//      (see due_trip_reminders() in migration 024). Each reminder's `kind` is
//      unique per leg and channel, so overlapping runs can't double-send. A
//      channel that isn't set up (no SMS provider / no SMTP) is left alone, so
//      its reminders aren't used up while they'd only be simulated.
//      Also sends the staff trip reminders (alert 'trip_reminder').
//   2. Retries queued texts/emails that failed earlier (src/lib/notifications/queue.ts).
//   3. Runs the staff-alert scans (src/lib/notifications/alerts.ts).
//   4. Applies active blackouts to newly generated departures.
//   5. Sends the thank-you (tip + review) 2 hours after a rider's first
//      completed leg — email, plus a text with consent (src/lib/reviews-server.ts;
//      once per booking per channel). Departure statuses (boarding / departed /
//      completed) advance every minute in the database (migration 038).
//   6. Texts/emails the Renaissance Hotel directions to every upcoming ATL
//      pickup, once per leg (src/lib/atl-pickup-server.ts).
//   7. Records a heartbeat (system_status 'worker') for Settings → Message Health.

function authorized(request: NextRequest): boolean {
  const secret = process.env.CRON_SECRET ?? "";
  const given = (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (secret.length < 16) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(request: NextRequest) {
  if (!authorized(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const sb = createAdminDb();
  const reminders = await queueReminders(sb);
  const staffReminders = await scanStaffTripReminders(sb).catch((err) => {
    console.error("[cron] staff trip reminders", err);
    return "error";
  });
  const queue = await processQueue(sb);
  const alerts = await runAlertScans(sb);
  const blackouts = await enforceBlackouts(sb).catch((err) => {
    console.error("[cron] blackouts", err);
    return "error";
  });

  const reviews = await queueReviewRequests(sb).catch((err) => {
    console.error("[cron] review requests", err);
    return "error";
  });

  // Vans late leaving, overdue at ATL, or waiting too long at the curb (driver runs, migration 040).
  const driverRuns = await scanRunAlerts(sb).catch((err) => {
    console.error("[cron] driver runs", err);
    return "error";
  });

  // Renaissance Hotel directions for every upcoming ATL pickup (once per leg).
  const atlDirections = await queueAtlPickupDirections(sb).catch((err) => {
    console.error("[cron] atl directions", err);
    return "error";
  });

  const result = { reminders, staffReminders, queue, alerts, blackouts, reviews, driverRuns, atlDirections };
  await sb.from("system_status").upsert({ key: "worker", value: result, updated_at: new Date().toISOString() });
  return NextResponse.json(result);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function queueReminders(sb: any): Promise<Record<string, number | string>> {
  const sms = isSmsConfigured();
  const email = isEmailConfigured();
  if (!sms && !email) return { skipped: "Neither texts nor email are set up" };

  const { data: due, error } = await sb.rpc("due_trip_reminders", { p_sms: sms, p_email: email });
  if (error) {
    console.error("[cron/reminders]", error);
    return { error: error.message };
  }

  // Which reminder is which: kind 'reminder_24h:' = the first reminder,
  // 'reminder_2h:' = the second (names kept from before timing was editable).
  const { reminders, business } = await loadAppSettings();
  // Infantry Museum riders are told the museum and the time the van is there.
  const ids = [...new Set((due ?? []).map((r: { reservation_id: string }) => r.reservation_id))];
  const { data: stops } = ids.length
    ? await sb.from("reservations")
      .select("id, is_round_trip, columbus_stop, pickup_address, dropoff_address, trip:trips!reservations_trip_id_fkey(id, route:routes(origin_key))")
      .in("id", ids).eq("columbus_stop", "museum")
    : { data: [] };
  let sent = 0;
  let failed = 0;
  for (const r of due ?? []) {
    const first = String(r.kind).startsWith("reminder_24h");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const b = (stops ?? []).find((x: any) => x.id === r.reservation_id);
    const firstKey = b?.trip?.route?.origin_key;
    const originKey = r.trip_id === b?.trip?.id ? firstKey : firstKey === "atl" ? "columbus" : "atl";
    const at = riderLeg(b ?? {}, {
      originKey, date: r.departure_date, time: r.departure_time, from: r.origin_label, to: r.destination_label,
    });
    const message = await reminderMessage(sb, first ? "first" : "second", {
      firstName: r.first_name,
      confirmationNumber: r.confirmation_number,
      date: at.date,
      time: at.time,
      // ATL pickups are at the Renaissance Hotel (2026-12-21).
      from: /hartsfield|\batl\b/i.test(String(r.origin_label)) ? "the Renaissance Hotel by ATL" : at.from,
      minutesSooner: at.museum === "pickup" ? MUSEUM_LEAD_MINUTES : 0,
      hoursBefore: first ? reminders.firstHours : reminders.secondHours,
    });
    if (r.channel === "email" && (!message.emailSubject || !message.emailBody)) continue;
    const [res] = await enqueue(sb, [r.channel === "email"
      ? {
        channel: "email", to: r.email, subject: message.emailSubject, text: message.emailBody,
        html: emailHtml(message.emailSubject.split(" — ")[0], message.emailBody, undefined, business),
        reservationId: r.reservation_id, kind: r.kind,
      }
      : { channel: "sms", to: r.phone, text: message.sms, reservationId: r.reservation_id, kind: r.kind }]);
    if (res.duplicate) continue;
    if (res.sent) sent++;
    else failed++;
  }
  return { due: due?.length ?? 0, sent, failed };
}
