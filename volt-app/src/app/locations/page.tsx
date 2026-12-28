import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import Navbar from "@/components/layout/Navbar";
import Footer from "@/components/layout/Footer";
import MapsLink from "@/components/ui/MapsLink";
import { MUSEUM, MUSEUM_LEAD_MINUTES } from "@/lib/columbus-stop";
import { GOOGLE_MAPS_URL, departureWindow } from "@/lib/site-copy";
import { Button } from "@/components/ui/button";
import { MapPin, ArrowRight, Clock, Car, Plane, Navigation, Landmark } from "lucide-react";
import { getAppSettings } from "@/lib/settings-server";
import AtlPickupVideo from "@/components/ui/AtlPickupVideo";
import { ATL_PICKUP, ATL_PICKUP_ARRIVED, ATL_PICKUP_STEPS } from "@/lib/atl-pickup";

export const metadata: Metadata = {
  title: "Locations | Columbus GA & ATL Airport Pickup Points",
  description:
    "Volt Transportation pickup and drop-off locations in Columbus, GA and Hartsfield-Jackson Atlanta International Airport (ATL). Maps, parking info, terminal drop-off and Renaissance Hotel pickup directions.",
  alternates: { canonical: "https://volt-transportation.com/locations" },
};

export default async function LocationsPage() {
  // Address, arrive-early time and schedule come from Dashboard → Settings.
  const settings = await getAppSettings();
  const b = settings.business;
  const toAtl = settings.schedule.toAtl;
  const hoursEvery = toAtl.intervalMinutes % 60 === 0
    ? `every ${toAtl.intervalMinutes === 60 ? "hour" : `${toAtl.intervalMinutes / 60} hours`}`
    : `every ${toAtl.intervalMinutes} minutes`;
  const drive = toAtl.durationMinutes % 60 === 0
    ? `${toAtl.durationMinutes / 60} hour${toAtl.durationMinutes === 60 ? "" : "s"}`
    : `${Math.floor(toAtl.durationMinutes / 60)} hr ${toAtl.durationMinutes % 60} min`;
  return (
    <>
      <Navbar />
      <main className="pt-20">
        {/* Hero */}
        <section className="relative py-24 px-4 sm:px-6 lg:px-8 overflow-hidden">
          <div className="absolute top-0 left-0 w-[400px] h-[300px] bg-[#FCC300]/8 blur-[100px] pointer-events-none" />
          <div className="max-w-3xl mx-auto text-center">
            <h1 className="text-4xl sm:text-5xl font-bold text-white tracking-tight mb-5">Locations</h1>
            <p className="text-[#A1A1AA] text-lg">
              Pickup and drop-off points for your Columbus ⇄ Atlanta Airport shuttle.
            </p>
          </div>
        </section>

        {/* Locations */}
        <section className="pb-24 px-4 sm:px-6 lg:px-8">
          <div className="max-w-6xl mx-auto space-y-10">
            {/* Columbus */}
            <div className="glass rounded-2xl overflow-hidden">
              <div className="grid grid-cols-1 lg:grid-cols-2">
                <div className="p-8 lg:p-10">
                  <div className="flex items-center gap-3 mb-5">
                    <div className="w-10 h-10 rounded-xl bg-[#FCC300]/15 flex items-center justify-center">
                      <MapPin className="w-5 h-5 text-[#FCC300]" />
                    </div>
                    <div>
                      <p className="text-[#A1A1AA] text-xs uppercase tracking-wider">Departure Point</p>
                      <h2 className="text-white font-bold text-xl">Volt Transportation</h2>
                    </div>
                  </div>

                  <div className="space-y-4 mb-6">
                    <div className="flex items-start gap-3">
                      <MapPin className="w-4 h-4 text-[#A1A1AA] flex-shrink-0 mt-0.5" />
                      <div>
                        <div className="text-white font-medium text-sm">Address</div>
                        <a
                          href={GOOGLE_MAPS_URL}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="block text-[#A1A1AA] hover:text-white text-sm mt-0.5 transition-colors"
                        >
                          {b.street}<br />
                          {b.cityLine}
                        </a>
                      </div>
                    </div>
                    <div className="flex items-start gap-3">
                      <Clock className="w-4 h-4 text-[#A1A1AA] flex-shrink-0 mt-0.5" />
                      <div>
                        <div className="text-white font-medium text-sm">Arrivals</div>
                        <div className="text-[#A1A1AA] text-sm mt-0.5">Please arrive {settings.arriveEarlyMinutes} minutes before your scheduled departure</div>
                      </div>
                    </div>
                    <div className="flex items-start gap-3">
                      <Car className="w-4 h-4 text-[#A1A1AA] flex-shrink-0 mt-0.5" />
                      <div>
                        <div className="text-white font-medium text-sm">Parking</div>
                        <div className="text-[#A1A1AA] text-sm mt-0.5">Free parking available at pickup location</div>
                      </div>
                    </div>
                  </div>

                  <div className="glass rounded-xl p-4 border border-[#FCC300]/20">
                    <p className="text-[#FCC300] text-sm font-medium">
                      📍 Our main Columbus pickup spot, with free parking and an indoor lounge.
                    </p>
                  </div>
                </div>

                {/* Map */}
                <div className="bg-[#0F0F0F] min-h-[280px] relative border-t lg:border-t-0 lg:border-l border-white/8">
                  <iframe
                    title="Map of Volt Transportation's Columbus pickup location"
                    src={`https://www.google.com/maps?q=${encodeURIComponent(`Volt Transportation, ${b.address}`)}&output=embed`}
                    className="absolute inset-0 w-full h-full border-0 [filter:invert(90%)_hue-rotate(180deg)_brightness(95%)_contrast(90%)]"
                    loading="lazy"
                    referrerPolicy="no-referrer-when-downgrade"
                  />
                  <a
                    href={GOOGLE_MAPS_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="absolute bottom-4 left-4 inline-flex items-center gap-2 rounded-lg bg-[#FCC300] hover:bg-[#FFD54A] text-[#0A0A0A] text-sm font-semibold px-4 py-2 shadow-lg transition-colors"
                  >
                    <Navigation className="w-4 h-4" />
                    Get Directions
                  </a>
                </div>
              </div>
            </div>

            {/* National Infantry Museum */}
            <div className="glass rounded-2xl p-8 lg:p-10">
              <div className="flex items-center gap-3 mb-5">
                <div className="w-10 h-10 rounded-xl bg-[#FCC300]/15 flex items-center justify-center">
                  <Landmark className="w-5 h-5 text-[#FCC300]" />
                </div>
                <div>
                  <p className="text-[#A1A1AA] text-xs uppercase tracking-wider">Second Columbus Stop</p>
                  <h2 className="text-white font-bold text-xl">{MUSEUM.name}</h2>
                </div>
              </div>
              <MapsLink address={`${MUSEUM.name}, ${MUSEUM.address}`} mode="search" className="text-[#A1A1AA] hover:text-white text-sm transition-colors">
                {MUSEUM.street}<br />{MUSEUM.cityLine}
              </MapsLink>
              <ul className="mt-4 space-y-1.5 text-[#A1A1AA] text-sm">
                <li>Going to ATL: the van picks you up here {MUSEUM_LEAD_MINUTES} minutes before its Volt departure time.</li>
                <li>Coming home: the van drops you off here about {MUSEUM_LEAD_MINUTES} minutes after it gets back to Volt.</li>
                <li>No extra charge. Choose this stop when you book.</li>
              </ul>
              <Link href="/book?stop=museum" className="mt-5 inline-flex items-center gap-2 text-[#FCC300] hover:text-[#FFD54A] text-sm font-semibold">
                Book from the museum <ArrowRight className="w-4 h-4" />
              </Link>
            </div>

            {/* Finding us in Columbus */}
            <div>
              <div className="text-center mb-8">
                <h2 className="text-2xl sm:text-3xl font-bold text-white mb-3">Finding Us in Columbus</h2>
                <p className="text-[#A1A1AA] max-w-xl mx-auto">
                  Look for the Volt Transportation sign, head through the Suite C doors, and relax in our lounge until boarding.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
                {[
                  { label: "Look for the Volt sign", src: "/images/volt-storefront.webp", alt: `Volt Transportation storefront sign at ${b.street} in Columbus, Georgia` },
                  { label: "Enter through Suite C", src: "/images/volt-entrance.webp", alt: "Glass entrance doors to the Volt Transportation lobby in Suite C" },
                  { label: "Wait in our lounge", src: "/images/volt-lounge.webp", alt: "Volt Transportation passenger lounge with leather seating and a TV" },
                ].map((item, i) => (
                  <div key={item.label} className="glass rounded-2xl overflow-hidden relative aspect-[3/4] group">
                    <Image
                      src={item.src}
                      alt={item.alt}
                      fill
                      sizes="(max-width: 640px) 100vw, 33vw"
                      className="object-cover transition-transform duration-500 group-hover:scale-105"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#0A0A0A]/85 via-transparent to-transparent pointer-events-none" />
                    <div className="absolute bottom-4 left-5 flex items-center gap-2">
                      <span className="w-6 h-6 rounded-full bg-[#FCC300] text-[#0A0A0A] text-xs font-bold flex items-center justify-center">{i + 1}</span>
                      <span className="text-white text-sm font-semibold">{item.label}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* ATL */}
            <div className="glass rounded-2xl overflow-hidden">
              <div className="grid grid-cols-1 lg:grid-cols-2">
                <div className="p-8 lg:p-10">
                  <div className="flex items-center gap-3 mb-5">
                    <div className="w-10 h-10 rounded-xl bg-[#FCC300]/15 flex items-center justify-center">
                      <Plane className="w-5 h-5 text-[#FCC300]" />
                    </div>
                    <div>
                      <p className="text-[#A1A1AA] text-xs uppercase tracking-wider">Airport Location</p>
                      <h2 className="text-white font-bold text-xl">Hartsfield-Jackson Atlanta International</h2>
                    </div>
                  </div>

                  <div className="space-y-4 mb-6">
                    <div className="flex items-start gap-3">
                      <MapPin className="w-4 h-4 text-[#A1A1AA] flex-shrink-0 mt-0.5" />
                      <div>
                        <div className="text-white font-medium text-sm">Airport Address</div>
                        <MapsLink
                          address="6000 North Terminal Parkway Suite 4000, Atlanta, GA 30320"
                          className="block text-[#A1A1AA] hover:text-white text-sm mt-0.5 transition-colors"
                        >
                          6000 North Terminal Parkway, Suite 4000<br />
                          Atlanta, GA 30320
                        </MapsLink>
                      </div>
                    </div>
                    <div className="flex items-start gap-3">
                      <Plane className="w-4 h-4 text-[#A1A1AA] flex-shrink-0 mt-0.5" />
                      <div>
                        <div className="text-white font-medium text-sm">Drop-Off</div>
                        <div className="text-[#A1A1AA] text-sm mt-0.5">At your terminal: Domestic North (doors N1–N6), Domestic South (doors S1–S6), or International (departures). Terminal confirmed at booking based on your airline.</div>
                      </div>
                    </div>
                    <div className="flex items-start gap-3">
                      <Clock className="w-4 h-4 text-[#A1A1AA] flex-shrink-0 mt-0.5" />
                      <div>
                        <div className="text-white font-medium text-sm">Pickups: {ATL_PICKUP.name}</div>
                        <MapsLink address={`${ATL_PICKUP.fullName}, ${ATL_PICKUP.address}`} className="block text-[#A1A1AA] hover:text-white text-sm mt-0.5 transition-colors">
                          {ATL_PICKUP.fullName}<br />{ATL_PICKUP.address}
                        </MapsLink>
                        <div className="text-[#A1A1AA] text-sm mt-1">{ATL_PICKUP.near[0].toUpperCase() + ATL_PICKUP.near.slice(1)}, about 2 minutes from the airport on the free ATL SkyTrain. Wait in the hotel lobby until your pickup time.</div>
                      </div>
                    </div>
                  </div>

                  <div className="glass rounded-xl p-4 border border-[#FCC300]/20">
                    <p className="text-[#FCC300] text-sm font-medium mb-2">✈️ Getting from the airport to the {ATL_PICKUP.name}</p>
                    <div className="mt-3 grid gap-4 sm:grid-cols-[180px_1fr] sm:items-center">
                      <AtlPickupVideo className="max-w-[240px]" />
                      <div>
                        <ol className="list-decimal pl-5 space-y-1 text-[#D4D4D8] text-sm">
                          {ATL_PICKUP_STEPS.map((step) => <li key={step}>{step}</li>)}
                        </ol>
                        <p className="text-[#D4D4D8] text-sm mt-2">{ATL_PICKUP_ARRIVED}</p>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Map */}
                <div className="bg-[#0F0F0F] min-h-[280px] relative border-t lg:border-t-0 lg:border-l border-white/8">
                  <iframe
                    title="Map of Hartsfield-Jackson Atlanta International Airport"
                    src="https://www.google.com/maps?q=6000+North+Terminal+Parkway+Suite+4000+Atlanta+GA+30320&output=embed"
                    className="absolute inset-0 w-full h-full border-0 [filter:invert(90%)_hue-rotate(180deg)_brightness(95%)_contrast(90%)]"
                    loading="lazy"
                    referrerPolicy="no-referrer-when-downgrade"
                  />
                  <MapsLink
                    address="6000 North Terminal Parkway Suite 4000, Atlanta, GA 30320"
                    className="absolute bottom-4 left-4 inline-flex items-center gap-2 rounded-lg bg-[#FCC300] hover:bg-[#FFD54A] text-[#0A0A0A] text-sm font-semibold px-4 py-2 shadow-lg transition-colors"
                  >
                    <Navigation className="w-4 h-4" />
                    Get Directions
                  </MapsLink>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Route info */}
        <section className="py-16 px-4 sm:px-6 lg:px-8 bg-[#0A0A0A]">
          <div className="max-w-4xl mx-auto text-center">
            <h2 className="text-2xl font-bold text-white mb-4">The Route</h2>
            <p className="text-[#A1A1AA] mb-8">Columbus, GA → Hartsfield-Jackson ATL International Airport · About {drive} · Departs Volt {hoursEvery}, {departureWindow(toAtl)}</p>
            <div className="flex items-center justify-center gap-4 flex-wrap">
              <div className="glass rounded-xl px-6 py-4">
                <div className="text-white font-bold">Columbus, GA</div>
                <div className="text-[#A1A1AA] text-xs">{b.street.split(",")[0]}</div>
              </div>
              <ArrowRight className="w-6 h-6 text-[#FCC300]" />
              <div className="glass rounded-xl px-6 py-4 border border-[#FCC300]/30">
                <div className="text-white font-bold">I-185 / I-85</div>
                <div className="text-[#A1A1AA] text-xs">~100 miles</div>
              </div>
              <ArrowRight className="w-6 h-6 text-[#FCC300]" />
              <div className="glass rounded-xl px-6 py-4">
                <div className="text-white font-bold">ATL Airport</div>
                <div className="text-[#A1A1AA] text-xs">Terminal drop-off</div>
              </div>
            </div>
          </div>
        </section>

        {/* CTA */}
        <section className="py-20 px-4 sm:px-6 lg:px-8">
          <div className="max-w-3xl mx-auto text-center">
            <h2 className="text-3xl font-bold text-white mb-4">Ready to reserve your seat?</h2>
            <p className="text-[#A1A1AA] mb-8">All Columbus trips depart from {b.street} — book now and we&apos;ll handle the rest.</p>
            <Link href="/book">
              <Button size="lg" className="bg-[#FCC300] hover:bg-[#FFD54A] text-[#0A0A0A] font-semibold px-10 py-6 text-base rounded-xl volt-glow">
                Book Your Ride <ArrowRight className="ml-2 w-5 h-5" />
              </Button>
            </Link>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
