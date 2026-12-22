import AtlPickupGuide from "@/components/ui/AtlPickupGuide";
import type { AppSettings } from "@/lib/settings";

/** Airport pickup directions — sits between the reviews and "Find us on social media". */
export default function AtlPickupSection({ business }: { business: AppSettings["business"] }) {
  return (
    <section id="atl-pickup" className="py-16 sm:py-20 px-4 sm:px-6 lg:px-8 bg-[#0A0A0A]">
      <div className="max-w-6xl mx-auto">
        <div className="text-center mb-10">
          <h2 className="text-3xl sm:text-4xl font-bold text-white mb-4">Getting Picked Up in Atlanta?</h2>
          <p className="text-[#A1A1AA] text-lg max-w-2xl mx-auto">
            Your Volt van picks you up at the Renaissance Hotel. It&apos;s one quick, free train ride away.
          </p>
        </div>
        <AtlPickupGuide phone={business.phone} phoneHref={business.phoneHref} />
      </div>
    </section>
  );
}
