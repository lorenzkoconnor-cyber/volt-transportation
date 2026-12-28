import { Check, MapPin, Phone } from "lucide-react";
import AtlPickupVideo from "@/components/ui/AtlPickupVideo";
import MapsLink from "@/components/ui/MapsLink";
import { ATL_PICKUP, ATL_PICKUP_ARRIVED, ATL_PICKUP_STEPS } from "@/lib/atl-pickup";

/**
 * How to get from the airport to the Renaissance Hotel: the video, then one card per step.
 * Used on the homepage and /atl-pickup; the wording lives in lib/atl-pickup.ts.
 */
export default function AtlPickupGuide({ phone, phoneHref }: { phone: string; phoneHref: string }) {
  const button = "flex w-full sm:w-auto items-center justify-center gap-2 rounded-xl px-6 py-3.5 font-semibold transition-colors";
  return (
    <div className="grid gap-8 lg:grid-cols-[300px_1fr] lg:gap-10 lg:items-center">
      <AtlPickupVideo className="max-w-[270px] lg:max-w-none" />
      <div>
      <ol className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
        {ATL_PICKUP_STEPS.map((step, i) => (
          <li key={step} className="glass rounded-2xl p-4 sm:p-5 flex sm:flex-col items-center sm:items-start gap-4">
            <span className="w-10 h-10 flex-shrink-0 rounded-full bg-[#FCC300] text-[#0A0A0A] text-lg font-bold flex items-center justify-center">
              {i + 1}
            </span>
            <span className="text-white leading-snug">{step}</span>
          </li>
        ))}
        <li className="rounded-2xl p-4 sm:p-5 flex sm:flex-col items-center sm:items-start gap-4 bg-[#FCC300]/10 border border-[#FCC300]/40">
          <span className="w-10 h-10 flex-shrink-0 rounded-full bg-green-500 text-[#0A0A0A] flex items-center justify-center">
            <Check className="w-5 h-5" strokeWidth={3} aria-hidden />
          </span>
          <span className="text-white leading-snug">{ATL_PICKUP_ARRIVED}</span>
        </li>
      </ol>
      <div className="mt-6 flex flex-col sm:flex-row items-center justify-center gap-3">
        <MapsLink
          address={`${ATL_PICKUP.fullName}, ${ATL_PICKUP.address}`}
          mode="search"
          className={`${button} bg-[#FCC300] hover:bg-[#FFD54A] text-[#0A0A0A]`}
        >
          <MapPin className="w-5 h-5" aria-hidden /> See the hotel on a map
        </MapsLink>
        <a href={phoneHref} className={`${button} border border-white/20 hover:bg-white/5 text-white`}>
          <Phone className="w-5 h-5 text-[#FCC300]" aria-hidden /> Lost? Call {phone}
        </a>
      </div>
      </div>
    </div>
  );
}
