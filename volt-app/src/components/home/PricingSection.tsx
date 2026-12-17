import Link from "next/link";
import { Button } from "@/components/ui/button";
import { ArrowRight, Check } from "lucide-react";
import { getAppSettings } from "@/lib/settings-server";
import { HOLIDAY_SEAT } from "@/lib/holiday";
import { HOLIDAY_SENTENCE } from "@/lib/site-copy";
import { dollars } from "@/lib/settings";

const included = [
  "Complimentary bottled water",
  "Luggage assistance",
  "Professional chauffeur",
  "Real-time trip updates",
];

export default async function PricingSection() {
  const { pricing: P, military } = await getAppSettings();
  const pricing: { label: string; price: number; note?: string; per: string }[] = [
    { label: "Adult Passenger", price: P.adult, per: "per seat" },
    { label: "Child Passenger", price: P.child, note: "Under 12", per: "per seat" },
    { label: "Pet", price: P.pet, per: "per pet" },
    { label: "Extra Bag", price: P.extraBag, per: "per bag" },
  ];
  return (
    <section className="py-20 px-4 sm:px-6 lg:px-8 bg-[#0A0A0A]" id="pricing">
      <div className="max-w-7xl mx-auto">
        <div className="text-center mb-14">
          <h2 className="text-3xl sm:text-4xl font-bold text-white mb-4">
            Pricing
          </h2>
          <p className="text-[#A1A1AA] text-lg">
            Transparent pricing. No hidden fees.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 max-w-5xl mx-auto">
          {/* Pricing table */}
          <div className="glass rounded-2xl overflow-hidden">
            <div className="p-6 border-b border-white/8">
              <h3 className="text-white font-semibold text-lg">Fare Breakdown</h3>
              <p className="text-[#A1A1AA] text-sm mt-1">Columbus ⇄ ATL Airport</p>
            </div>
            <div className="divide-y divide-white/8">
              {pricing.map((item) => (
                <div
                  key={item.label}
                  className="flex items-center justify-between p-5"
                >
                  <div>
                    <div className="text-white font-medium">{item.label}</div>
                    {item.note && (
                      <div className="text-[#A1A1AA] text-xs mt-0.5">
                        {item.note}
                      </div>
                    )}
                  </div>
                  <div className="text-right">
                    <span className="text-white text-2xl font-bold">
                      {dollars(item.price)}
                    </span>
                    <span className="text-[#A1A1AA] text-xs ml-1">
                      {item.per}
                    </span>
                  </div>
                </div>
              ))}
            </div>
            <div className="p-5 border-t border-white/8">
              <p className="text-white text-sm font-medium">Holiday price: ${HOLIDAY_SEAT} per seat</p>
              <p className="text-[#A1A1AA] text-sm mt-1">{HOLIDAY_SENTENCE}</p>
            </div>
            {military.enabled && (
            <div className="p-5 bg-[#FCC300]/5 border-t border-[#FCC300]/20">
              <p className="text-[#FCC300] text-sm font-medium">
                Active-duty &amp; retired military save {dollars(military.amount)} per booking ·{" "}
                <Link href="/military" className="underline underline-offset-2 hover:text-[#FFD54A]">
                  Learn more
                </Link>
              </p>
            </div>
            )}
            <Link
              href="/pricing"
              className="group flex items-center justify-between p-5 border-t border-white/8 text-white font-semibold hover:bg-white/5 transition-colors"
            >
              See full pricing &amp; fare policies
              <ArrowRight className="w-4 h-4 text-[#FCC300] group-hover:translate-x-1 transition-transform" />
            </Link>
          </div>

          {/* What's included */}
          <div className="flex flex-col gap-6">
            <div className="glass rounded-2xl p-6">
              <h3 className="text-white font-semibold text-lg mb-5">
                Every Seat Includes
              </h3>
              <ul className="space-y-3">
                {included.map((item) => (
                  <li key={item} className="flex items-center gap-3">
                    <div className="w-5 h-5 rounded-full bg-[#FCC300]/15 flex items-center justify-center flex-shrink-0">
                      <Check className="w-3 h-3 text-[#FCC300]" />
                    </div>
                    <span className="text-[#A1A1AA] text-sm">{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="glass rounded-2xl p-6">
              <h3 className="text-white font-semibold mb-2">
                Round Trip
              </h3>
              <p className="text-[#A1A1AA] text-sm mb-4">
                Book your return trip at the same time. A round trip is two
                one-way fares at the regular price — there&apos;s no round-trip
                discount, just one booking for both legs.
              </p>
              <Link href="/book">
                <Button className="group w-full h-12 text-base bg-[#FCC300] hover:bg-[#FFD54A] text-[#0A0A0A] font-bold shadow-lg shadow-[#FCC300]/20 hover:shadow-[#FCC300]/35 transition-all">
                  Book Your Ride
                  <ArrowRight className="ml-2 w-5 h-5 group-hover:translate-x-1 transition-transform" />
                </Button>
              </Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
