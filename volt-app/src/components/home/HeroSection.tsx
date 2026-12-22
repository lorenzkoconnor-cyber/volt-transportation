"use client";

import { HOLIDAY_SEAT, HOLIDAY_SEATS_CLOSED, HOLIDAY_TITLE, fareDollars, holidayDatesFor, holidayLegCount } from "@/lib/holiday";
import { useAppSettings } from "@/context/SettingsContext";
import { dollars } from "@/lib/settings";
import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from "@/components/ui/select";
import { ArrowRight, ArrowLeftRight } from "lucide-react";
import type { ColumbusStop } from "@/lib/columbus-stop";
import { PLACES, pickPlace, placeKey, placeLabel, type LocationKey, type PlaceKey } from "@/lib/booking";
import ChoiceSwitch from "@/components/booking/ChoiceSwitch";

export default function HeroSection() {
  const router = useRouter();
  const { pricing: P } = useAppSettings();
  const videoRef = useRef<HTMLVideoElement>(null);
  const sectionRef = useRef<HTMLElement>(null);

  const [from, setFrom]           = useState<LocationKey>("columbus");
  const [to, setTo]               = useState<LocationKey>("atl");
  const [stop, setStop]           = useState<ColumbusStop>("office");
  const [date, setDate]           = useState("");
  const [returnDate, setReturnDate] = useState("");
  const [adults, setAdults]       = useState(1);
  const [children, setChildren]   = useState(0);
  const [pets, setPets]           = useState(0);
  const [extraBags, setExtraBags] = useState(0);
  // Both start unanswered (switch knob in the middle); the rider must pick.
  const [roundTrip, setRoundTrip] = useState<boolean | null>(null);
  const [hasFlight, setHasFlight] = useState<boolean | null>(null);
  const [choiceError, setChoiceError] = useState(false);

  const handlePlace = (end: "from" | "to") => (v: string | null) => {
    if (!v) return;
    const next = pickPlace(end, v as PlaceKey, stop);
    setFrom(next.from); setTo(next.to); setStop(next.columbusStop);
  };
  const handleAdults   = (v: string | null) => { if (v) setAdults(Number(v)); };
  const handleChildren = (v: string | null) => { if (v !== null) setChildren(Number(v)); };
  const handlePets     = (v: string | null) => { if (v !== null) setPets(Number(v)); };
  const handleBags     = (v: string | null) => { if (v !== null) setExtraBags(Number(v)); };

  const swapLocations = () => { setFrom(to); setTo(from); };

  const tripDates = [date, roundTrip ? returnDate : null];
  const holidayLegs = HOLIDAY_SEATS_CLOSED ? 0 : holidayLegCount(tripDates, holidayDatesFor(tripDates));
  const closedDay = HOLIDAY_SEATS_CLOSED && holidayDatesFor(tripDates).length > 0;
  const estimatedTotal =
    fareDollars({ adults, children, pets, extraBags }, P, roundTrip ? 2 : 1, holidayLegs);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (roundTrip === null || hasFlight === null) {
      setChoiceError(true);
      document.getElementById("hero-trip-choices")?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    const params = new URLSearchParams({
      from, to, date,
      adults: String(adults), children: String(children),
      pets: String(pets), extraBags: String(extraBags),
      roundTrip: String(roundTrip),
      hasFlight: String(hasFlight),
    });
    if (stop === "museum") params.set("stop", "museum");
    if (roundTrip && returnDate) params.set("returnDate", returnDate);
    router.push(`/book?${params.toString()}`);
  };

  const chooseRoundTrip = (v: boolean) => {
    setRoundTrip(v);
    if (!v) setReturnDate(""); // one-way clears any return date
  };

  // Scroll-driven video parallax
  useEffect(() => {
    const video = videoRef.current;
    const section = sectionRef.current;
    if (!video || !section) return;
    let animFrame: number;
    const onScroll = () => {
      animFrame = requestAnimationFrame(() => {
        const scrollY = window.scrollY;
        const progress = Math.min(scrollY / section.offsetHeight, 1);
        video.style.transform = `translateY(${scrollY * 0.4}px)`;
        video.style.opacity = String(1 - progress * 1.4);
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => { window.removeEventListener("scroll", onScroll); cancelAnimationFrame(animFrame); };
  }, []);

  return (
    <section ref={sectionRef} className="relative min-h-screen flex flex-col justify-between overflow-hidden">

      {/* Video background */}
      <div className="absolute inset-0 overflow-hidden">
        <video ref={videoRef} src="/images/thevoltvid.mp4" autoPlay muted loop playsInline
          // Phones/tablets: fill the hero (cropped). Desktop: full video at native aspect ratio, bottom edge faded out
          className="absolute top-0 left-0 w-full h-full object-cover will-change-transform lg:h-auto lg:[mask-image:linear-gradient(to_bottom,black_70%,transparent)] lg:[-webkit-mask-image:linear-gradient(to_bottom,black_70%,transparent)]" />
        <div className="absolute inset-0 bg-gradient-to-r from-[#0A0A0A]/92 via-[#0A0A0A]/70 to-[#0A0A0A]/35" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0A0A0A] via-[#0A0A0A]/20 to-transparent" />
        <div className="absolute inset-0 bg-gradient-to-b from-[#0A0A0A]/60 via-transparent to-transparent" />
      </div>
      <div className="absolute bottom-32 left-0 w-[600px] h-[400px] bg-[#FCC300]/10 blur-[140px] pointer-events-none" />

      {/* Content */}
      <div className="relative z-10 flex flex-col justify-between min-h-screen max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-10">
        <div className="h-20 lg:h-24" />

        {/* Hero text */}
        <div className="pt-4 pb-6 max-w-3xl">
          <p className="text-[#FCC300] text-xs sm:text-sm font-bold tracking-[0.25em] uppercase mb-3 sm:mb-4">
            Premium Airport Transportation
          </p>
          <h1 className="text-4xl sm:text-5xl lg:text-[4.5rem] font-black leading-[0.95] tracking-tight text-white mb-3 sm:mb-4 uppercase">
            Columbus GA<br />to Atlanta Airport
          </h1>
          <p className="text-[#FFD54A] text-lg sm:text-xl lg:text-2xl font-bold tracking-wide uppercase mb-4 sm:mb-5">
            Ride in Comfort. Arrive Relaxed.
          </p>
          <p className="text-[#B8B8B8] text-sm sm:text-base lg:text-lg leading-relaxed">
            Spacious Ford Transit Passenger Vans. Professional chauffeurs.{" "}
            <br className="hidden sm:block" />
            Reserved seating.{" "}
            <span className="text-white font-semibold">Starting at {dollars(P.adult)}.</span>
          </p>
        </div>

        {/* Booking widget */}
        <div className="pb-8 sm:pb-10 lg:pb-14 w-full max-w-xl">
          <div className="rounded-2xl overflow-hidden"
            style={{
              background: "rgba(13,13,18,0.92)",
              backdropFilter: "blur(28px)",
              WebkitBackdropFilter: "blur(28px)",
              border: "1px solid rgba(255,255,255,0.09)",
              boxShadow: "0 32px 80px rgba(0,0,0,0.6)",
            }}>
            {/* Header */}
            <div className="flex items-center justify-between px-4 sm:px-6 pt-4 sm:pt-5 pb-3 sm:pb-4 border-b border-white/8">
              <div>
                <h2 className="text-white font-bold text-sm sm:text-base">Plan Your Trip</h2>
                <p className="text-[#A1A1AA] text-xs mt-0.5 hidden sm:block">Columbus ⇄ Atlanta Airport · Departures every 2 hours, 24/7</p>
              </div>
              <a href="/manage-reservation" className="text-[#FCC300] text-xs hover:text-[#FFD54A] transition-colors font-medium whitespace-nowrap ml-2">
                Manage Reservation
              </a>
            </div>

            <form onSubmit={handleSubmit} className="p-4 sm:p-6 space-y-4">
              {/* From / To */}
              <div className="grid grid-cols-2 gap-3 relative">
                <div>
                  <Label className="text-[#A1A1AA] text-xs mb-1.5 block">From</Label>
                  <Select value={placeKey(from, stop)} onValueChange={handlePlace("from")}>
                    <SelectTrigger className="w-full bg-white/5 border-white/10 text-white h-12 rounded-xl text-sm">
                      <span className="flex-1 min-w-0 text-left truncate">{placeLabel(from, stop)}</span>
                    </SelectTrigger>
                    <SelectContent className="bg-[#171717] border-white/10 z-50">
                      {Object.entries(PLACES).map(([key, label]) => (
                        <SelectItem key={key} value={key} className="text-white focus:bg-white/10 focus:**:text-white!">
                          {label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {/* Swap button — visible on all sizes */}
                <button type="button" onClick={swapLocations}
                  className="absolute left-1/2 -translate-x-1/2 top-7 z-10 flex w-8 h-8 rounded-full bg-[#171717] border border-white/10 items-center justify-center text-[#A1A1AA] hover:text-[#FCC300] hover:border-[#FCC300]/50 transition-colors"
                  aria-label="Switch directions">
                  <ArrowLeftRight className="w-3.5 h-3.5" />
                </button>

                <div>
                  <Label className="text-[#A1A1AA] text-xs mb-1.5 block">To</Label>
                  <Select value={placeKey(to, stop)} onValueChange={handlePlace("to")}>
                    <SelectTrigger className="w-full bg-white/5 border-white/10 text-white h-12 rounded-xl text-sm">
                      <span className="flex-1 min-w-0 text-left truncate">{placeLabel(to, stop)}</span>
                    </SelectTrigger>
                    <SelectContent className="bg-[#171717] border-white/10 z-50">
                      {Object.entries(PLACES).map(([key, label]) => (
                        <SelectItem key={key} value={key} className="text-white focus:bg-white/10 focus:**:text-white!">
                          {label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {/* Round trip + flight */}
              <div id="hero-trip-choices">
                <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
                  <ChoiceSwitch value={roundTrip} onChange={chooseRoundTrip}
                    offLabel="One Way" onLabel="Round Trip" groupLabel="Trip type"
                    invalid={choiceError} />
                  <ChoiceSwitch value={hasFlight} onChange={setHasFlight}
                    offLabel="No flight" onLabel="I have a flight" groupLabel="Do you have a flight?"
                    invalid={choiceError} />
                </div>
                {choiceError && (roundTrip === null || hasFlight === null) && (
                  <p className="text-red-400 text-xs mt-2">
                    Please choose {roundTrip === null && hasFlight === null
                      ? "One Way or Round Trip, and whether you have a flight"
                      : roundTrip === null ? "One Way or Round Trip" : "whether you have a flight"}.
                  </p>
                )}
              </div>

              {/* Date(s) */}
              <div className={`grid gap-2 sm:gap-3 ${roundTrip ? "grid-cols-2" : "grid-cols-1"}`}>
                <div className="min-w-0">
                  <Label className="text-[#A1A1AA] text-xs mb-1.5 block">
                    {hasFlight
                      ? (roundTrip ? "Outbound Flight Date" : "Flight Date")
                      : (roundTrip ? "Departure Date" : "Travel Date")}
                  </Label>
                  <input type="date" required value={date}
                    onChange={(e) => {
                      const d = e.target.value;
                      setDate(d);
                      if (returnDate && returnDate < d) setReturnDate("");
                    }}
                    min={new Date().toISOString().split("T")[0]}
                    className="w-full min-w-0 h-12 rounded-xl bg-white/5 border border-white/10 text-white px-3 text-sm focus:outline-none focus:border-[#FCC300] transition-colors [color-scheme:dark]" />
                </div>
                {roundTrip && (
                  <div className="min-w-0">
                    <Label className="text-[#A1A1AA] text-xs mb-1.5 block">
                      {hasFlight ? "Return Flight Date" : "Return Date"}
                    </Label>
                    <input type="date" required value={returnDate}
                      onChange={(e) => setReturnDate(e.target.value)}
                      min={date || new Date().toISOString().split("T")[0]}
                      className="w-full min-w-0 h-12 rounded-xl bg-white/5 border border-white/10 text-white px-3 text-sm focus:outline-none focus:border-[#FCC300] transition-colors [color-scheme:dark]" />
                  </div>
                )}
              </div>

              {/* Passengers */}
              <div>
                <Label className="text-[#A1A1AA] text-xs mb-2 block">Passengers & Add-ons</Label>
                <div className="grid grid-cols-2 gap-2 sm:gap-3">
                  {[
                    { label: "Adults",     opts: [1,2,3,4,5,6,7,8], handler: handleAdults,   value: adults,    suffix: "" },
                    { label: "Children",   opts: [0,1,2,3,4,5],     handler: handleChildren, value: children,  suffix: "" },
                    { label: "Pets",       opts: [0,1,2],           handler: handlePets,     value: pets,      suffix: "" },
                    { label: "Extra Bags", opts: [0,1,2,3,4],       handler: handleBags,     value: extraBags, suffix: "" },
                  ].map((field) => (
                    <div key={field.label}>
                      <Label className="text-[#A1A1AA] text-xs mb-1.5 block">{field.label}</Label>
                      <Select value={String(field.value)} onValueChange={field.handler}>
                        <SelectTrigger className="w-full bg-white/5 border-white/10 text-white h-11 rounded-xl text-sm">
                          <span className="flex-1 text-left">{field.value}</span>
                        </SelectTrigger>
                        <SelectContent className="bg-[#171717] border-white/10 z-50">
                          {field.opts.map((n) => (
                            <SelectItem key={n} value={String(n)} className="text-white focus:bg-white/10 focus:**:text-white!">{n}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  ))}
                </div>
              </div>

              {/* Price estimate */}
              <div className="bg-white/5 rounded-xl p-3 sm:p-4 flex items-center justify-between">
                <div>
                  <p className="text-[#A1A1AA] text-xs">Estimated total</p>
                  <p className="text-white font-bold text-lg">{dollars(estimatedTotal)}</p>
                  {holidayLegs > 0 && <p className="text-[#FCC300] text-xs mt-0.5">Includes the ${HOLIDAY_SEAT} holiday seat price</p>}
                  {closedDay && <p className="text-[#FCC300] text-xs mt-0.5">{HOLIDAY_TITLE}</p>}
                </div>
                <p className="text-[#A1A1AA] text-xs text-right max-w-[120px]">Final price confirmed at checkout</p>
              </div>

              <Button type="submit" size="lg"
                className="w-full bg-[#FCC300] hover:bg-[#FFD54A] text-[#0A0A0A] font-bold h-14 text-base rounded-xl group transition-colors">
                Find Available Rides
                <ArrowRight className="ml-2 w-5 h-5 group-hover:translate-x-1 transition-transform" />
              </Button>
            </form>
          </div>
        </div>
      </div>

      {/* Feature strip */}
      <div className="relative z-10 bg-[#0A0A0A]/85 backdrop-blur-sm border-t border-white/6">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 py-5 sm:py-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
            {[
              { icon: "🛡️", label: "Safe & Reliable",    sub: "Your safety first. Every ride." },
              { icon: "🪑", label: "Luxury Comfort",      sub: "Premium vans with extra legroom." },
              { icon: "⏰", label: "On-Time Guarantee",   sub: "Professional and always punctual." },
              { icon: "🤵", label: "White Glove Service", sub: "Chauffeur-style service." },
            ].map((item) => (
              <div key={item.label} className="flex items-start gap-2 sm:gap-3">
                <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-full border border-[#FCC300]/40 flex items-center justify-center flex-shrink-0 text-base sm:text-lg">
                  {item.icon}
                </div>
                <div>
                  <div className="text-white text-xs sm:text-sm font-semibold">{item.label}</div>
                  <div className="text-[#A1A1AA] text-xs leading-relaxed mt-0.5">{item.sub}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
