import { NextRequest, NextResponse } from "next/server";
import { requireStaff } from "@/lib/staff-booking";
import { cashReceivedError, cashReceivedNote } from "@/lib/cash";

// POST /api/payments/[id]/mark-paid  { receivedCents? }
// Marks a pending payment paid without charging anything — cash handed over
// at the desk (receivedCents required, change noted) or a card/Square payment
// collected some other way. Runs on the server because office staff can read
// payments but the database only lets owners/managers update them directly
// (a browser update by office staff silently changed nothing).
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireStaff();
  if (ctx instanceof NextResponse) return ctx;
  const { id } = await params;
  const body = await request.json().catch(() => ({}));

  const { data: p } = await ctx.sb.from("payments")
    .select("id, method, status, amount_cents, notes").eq("id", id).maybeSingle();
  if (!p) return NextResponse.json({ error: "Payment not found." }, { status: 404 });
  if (p.status !== "pending") return NextResponse.json({ error: "This payment isn't waiting to be collected." }, { status: 409 });

  let notes: string | null = p.notes;
  if (p.method === "cash") {
    const received = Math.round(Number(body.receivedCents) || 0);
    const err = cashReceivedError(received, p.amount_cents);
    if (err) return NextResponse.json({ error: err }, { status: 400 });
    notes = [p.notes, cashReceivedNote(received, p.amount_cents)]
      .filter((x: string | null) => x && x !== "To be collected").join(" · ");
  }

  const { data: updated, error } = await ctx.sb.from("payments")
    .update({ status: "paid", notes, captured_at: new Date().toISOString(), captured_by_employee_id: ctx.employee.id })
    .eq("id", id).eq("status", "pending").select("id");
  if (error) {
    console.error("[payments/mark-paid]", error);
    return NextResponse.json({ error: "Could not mark the payment paid." }, { status: 500 });
  }
  if (!updated?.length) return NextResponse.json({ error: "This payment was already updated — refresh the page." }, { status: 409 });
  return NextResponse.json({ ok: true });
}
