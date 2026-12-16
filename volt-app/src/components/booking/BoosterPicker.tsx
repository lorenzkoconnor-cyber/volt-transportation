"use client";

// Child booster seats: none, 1 or 2 — never more than the children riding.
// Shared by the online passenger step and the Team Portal booking form.

import { Baby } from "lucide-react";
import { BOOSTER_FEE_CENTS, MAX_BOOSTERS, clampBoosters } from "@/lib/booster";
import { dollars } from "@/lib/settings";

export default function BoosterPicker({ value, childCount, onChange, staff = false }: {
  value: number | undefined;
  childCount: number;
  onChange: (seats: number) => void;
  staff?: boolean;
}) {
  const max = Math.min(MAX_BOOSTERS, childCount);
  const seats = clampBoosters(value, childCount);
  const fee = dollars(BOOSTER_FEE_CENTS / 100);
  return (
    <div className={staff ? "" : "glass rounded-xl p-4"}>
      <div className="flex items-start gap-3">
        <Baby className="w-4 h-4 text-[#FCC300] mt-0.5 flex-shrink-0" />
        <div className="flex-1 min-w-0">
          <div className="text-white text-sm font-medium">Child booster seat <span className="text-[#FCC300]">+{fee} each</span></div>
          <p className="text-[#A1A1AA] text-xs mt-0.5">
            {childCount === 0
              ? "Add a child to this booking first to request a booster seat."
              : `${fee} per seat for the whole booking, one way or round trip. Up to ${MAX_BOOSTERS} per booking.${staff ? " Staff and the driver see it as a Special Request." : " We don't provide car seats."}`}
          </p>
          {max > 0 && (
            <div className="flex gap-2 mt-3" role="group" aria-label="Booster seats">
              {Array.from({ length: max + 1 }, (_, n) => (
                <button key={n} type="button" aria-pressed={seats === n} onClick={() => onChange(n)}
                  className={`min-w-16 rounded-xl px-4 py-2.5 text-sm font-medium border transition-all ${
                    seats === n
                      ? "bg-[#FCC300] text-[#0A0A0A] border-[#FCC300]"
                      : "bg-white/5 text-[#A1A1AA] border-white/10 hover:border-[#FCC300]/50 hover:text-white"
                  }`}>
                  {n === 0 ? "None" : n}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
