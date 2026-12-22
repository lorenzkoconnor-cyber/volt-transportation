import type { Metadata } from "next";
import Navbar from "@/components/layout/Navbar";
import Footer from "@/components/layout/Footer";
import AtlPickupGuide from "@/components/ui/AtlPickupGuide";
import { ATL_PICKUP } from "@/lib/atl-pickup";
import { getAppSettings } from "@/lib/settings-server";

// Short page staff can text to a rider who has just landed: the steps, a map
// button and a call button. The wording lives in src/lib/atl-pickup.ts.

const PAGE_URL = "https://volt-transportation.com/atl-pickup";
const description =
  "How to get from the Atlanta airport (ATL) to your Volt van at the Renaissance Hotel: 7 easy steps and one free SkyTrain ride.";

export const metadata: Metadata = {
  title: "ATL Airport Pickup Directions",
  description,
  alternates: { canonical: PAGE_URL },
  openGraph: { title: "How to find your Volt van at ATL", description, url: PAGE_URL },
};

export default async function AtlPickupPage() {
  const { business } = await getAppSettings();
  return (
    <>
      <Navbar />
      <main className="pt-24 sm:pt-32 pb-16 px-4 sm:px-6 lg:px-8">
        <div className="max-w-6xl mx-auto">
          <div className="text-center mb-8 sm:mb-10">
            <h1 className="text-3xl sm:text-5xl font-bold text-white tracking-tight mb-4">Welcome to Atlanta!</h1>
            <p className="text-[#D4D4D8] text-lg max-w-2xl mx-auto">
              Your Volt van picks you up at the Renaissance Hotel. It&apos;s one quick, free train ride away.
            </p>
          </div>
          <AtlPickupGuide phone={business.phone} phoneHref={business.phoneHref} />
          <p className="text-[#A1A1AA] text-sm text-center mt-8">
            {ATL_PICKUP.fullName}, {ATL_PICKUP.address}
          </p>
        </div>
      </main>
      <Footer />
    </>
  );
}
