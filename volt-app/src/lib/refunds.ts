/** True if a payment still has money to give back (or a card hold to release). */
export function canRefundPayment(p: { status: string; amount_cents: number; refund_amount_cents: number }): boolean {
  return (p.status === "paid" || p.status === "authorized") && p.amount_cents > p.refund_amount_cents;
}
