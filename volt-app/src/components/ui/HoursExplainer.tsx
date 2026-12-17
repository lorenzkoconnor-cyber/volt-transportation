import { Building2, Bus, DoorOpen } from "lucide-react";
import type { AppSettings } from "@/lib/settings";
import { scheduleSentence } from "@/lib/site-copy";

// Office hours vs. trip hours, on the homepage and the contact page.
export default function HoursExplainer({ settings }: { settings: AppSettings }) {
  const cards = [
    {
      icon: Building2, title: "Office hours",
      lines: settings.business.hours.split(" · "),
      note: "Stop in or call for help with a booking.",
    },
    {
      icon: Bus, title: "Trip hours",
      lines: [scheduleSentence(settings)],
      note: "Book ahead, and your van runs at the time you picked, including Sundays and overnight.",
    },
    {
      icon: DoorOpen, title: "Will someone be at Volt?",
      lines: ["Yes, during office hours and for every booked trip, day or night."],
      note: "Outside office hours with no trip booked, no one is at the office. Please book before you come.",
    },
  ];
  return (
    <div className="grid gap-4 md:grid-cols-3 md:gap-6">
      {cards.map(({ icon: Icon, title, lines, note }) => (
        <div key={title} className="glass rounded-2xl p-6">
          <div className="w-10 h-10 rounded-xl bg-[#FCC300]/15 flex items-center justify-center mb-4">
            <Icon className="w-5 h-5 text-[#FCC300]" />
          </div>
          <h3 className="text-white font-semibold mb-1">{title}</h3>
          {lines.map((l) => <p key={l} className="text-white text-sm">{l}</p>)}
          <p className="text-[#A1A1AA] text-sm mt-2">{note}</p>
        </div>
      ))}
    </div>
  );
}
