"use client";

// Refund one payment (or release a card hold). Used on Payments (owners) and on
// a reservation's page (owners & managers). /api/payments/refund does the work.

import { useState } from "react";
import { Loader2, RotateCcw, X } from "lucide-react";
import { formatCents } from "@/lib/format";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";

export interface RefundablePayment {
  id: string;
  method: string;
  status: string;
  amount_cents: number;
  refund_amount_cents: number;
  is_tip?: boolean;
}

export default function RefundModal({ payment, confirmationNumber, onClose, onRefunded }: {
  payment: RefundablePayment;
  confirmationNumber?: string;
  onClose: () => void;
  onRefunded: (result: { refundedCents: number; reservationCancelled: boolean }) => void | Promise<void>;
}) {
  const [amount, setAmount] = useState(((payment.amount_cents - payment.refund_amount_cents) / 100).toFixed(2));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const issueRefund = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/payments/refund", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ paymentId: payment.id, amountCents: Math.round(parseFloat(amount || "0") * 100) }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) setError(data.error ?? "Refund failed");
      else await onRefunded(data);
    } catch {
      setError("Couldn't reach the server. Check whether the refund went through before trying again.");
    }
    setBusy(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={() => onClose()} />
      <div className="relative w-full max-w-sm glass rounded-2xl p-7 border border-white/10 shadow-2xl">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h2 className="text-white font-bold text-lg">{payment.status === "authorized" ? "Release Card Hold" : "Issue Refund"}</h2>
            <p className="text-[#A1A1AA] text-xs mt-0.5">
              {confirmationNumber} · {formatCents(payment.amount_cents)} {payment.method === "square" ? "Square Terminal" : (payment.method === "stripe" ? "card" : payment.method)} payment
            </p>
          </div>
          <button onClick={() => onClose()} className="text-[#A1A1AA] hover:text-white transition-colors">
            <X className="w-5 h-5" />
          </button>
        </div>
        <form onSubmit={issueRefund} className="space-y-4">
          <div>
            <Label className="text-[#A1A1AA] text-xs mb-1.5 block">Refund Amount ($)</Label>
            <Input
              type="number"
              step="0.01"
              min="0.01"
              max={((payment.amount_cents - payment.refund_amount_cents) / 100).toFixed(2)}
              required
              readOnly={payment.status === "authorized"}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="bg-white/5 border-white/10 text-white h-10 rounded-xl focus:border-[#FCC300]"
            />
          </div>
          {payment.status === "authorized" ? (
            <p className="text-[#A1A1AA] text-xs">
              This card is only on hold (Military Discount under review) — it hasn&apos;t been charged. Releasing
              the hold frees the full amount; partial releases aren&apos;t possible. To charge the rider instead,
              settle it from the Verifications page.
            </p>
          ) : payment.method === "stripe" || payment.method === "square" ? (
            <p className="text-[#A1A1AA] text-xs">
              The card will be refunded through {payment.method === "square" ? "Square" : "Stripe"}. It usually appears on the customer&apos;s statement within 5–10 business days.
            </p>
          ) : (
            <p className="text-[#A1A1AA] text-xs">
              This was a {payment.method} payment — hand the refund to the customer directly. This records it in the books.
            </p>
          )}
          {(() => {
            const cents = Math.round(parseFloat(amount || "0") * 100);
            const isFull = cents >= (payment.amount_cents - payment.refund_amount_cents);
            if (payment.is_tip) {
              return <p className="text-[#A1A1AA] text-xs">This refunds a tip — the reservation stays active.</p>;
            }
            return isFull ? (
              <p className="text-yellow-400/90 text-xs bg-yellow-500/10 rounded-lg px-3 py-2">
                This is a full refund — it will <span className="font-semibold">cancel the reservation</span> and release the seat(s) back to the trip.
              </p>
            ) : (
              <p className="text-[#A1A1AA] text-xs">
                Partial refund — the reservation stays active and seats are kept.
              </p>
            );
          })()}
          {error && (
            <p className="text-red-400 text-xs bg-red-500/10 rounded-lg px-3 py-2">{error}</p>
          )}
          <Button type="submit" disabled={busy}
            className="w-full bg-orange-500 hover:bg-orange-400 text-white font-semibold h-11 rounded-xl disabled:opacity-60">
            {busy
              ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Processing…</>
              : <><RotateCcw className="w-4 h-4 mr-2" />Issue Refund</>}
          </Button>
        </form>
      </div>
    </div>
  );
}
