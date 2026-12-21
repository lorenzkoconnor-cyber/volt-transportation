// ─── ATL pickup at the Renaissance Hotel (client-safe) ────────────────────────
// Volt can no longer pick up at the airport curb (owner, 2026-12-21). Every
// ATL → Columbus rider is picked up at the Renaissance Hotel by the Georgia
// International Convention Center, one free SkyTrain stop (about 2 minutes)
// from the airport. Drop-offs (Columbus → ATL) still go to the terminal curb.
// ──────────────────────────────────────────────────────────────────────────────

export const ATL_PICKUP = {
  name: "Renaissance Hotel",
  fullName: "Renaissance Atlanta Airport Gateway Hotel",
  near: "near the Georgia International Convention Center",
  address: "2081 Convention Center Concourse, Atlanta, GA 30337",
  mapsUrl: "https://www.google.com/maps/search/?api=1&query=Renaissance+Atlanta+Airport+Gateway+Hotel",
} as const;

/** The single ATL pickup stop on driver runs and tracking pages. */
export const ATL_PICKUP_STOP = "Renaissance Hotel";

/** One line for pickup-spot fields, driver screens and texts. */
export const ATL_PICKUP_SPOT_TEXT =
  `Renaissance Hotel lobby (${ATL_PICKUP.address}), ${ATL_PICKUP.near}. ` +
  "Take the free SkyTrain one stop from the airport (about 2 minutes) and wait inside the lobby.";

/** Short sentence for website copy. */
export const ATL_PICKUP_SENTENCE =
  `We pick up at the ${ATL_PICKUP.name} (${ATL_PICKUP.near}), about 2 minutes from the airport on the free ATL SkyTrain. ` +
  "Wait in the hotel lobby until your pickup time.";

export const ATL_PICKUP_STEPS = [
  "Collect your luggage then head towards the Ground Transportation area by the Domestic side of the airport.",
  "Follow the signs for ATL SkyTrain / Rental Car Center. Exit through doors W1/W2, walk across the crosswalk then take the escalator or elevator up to the SkyTrain station.",
  "Take the Free SkyTrain and get off at the first stop (about 2 minutes).",
  "Take the elevator downstairs, then walk across the street to the Renaissance Hotel.",
] as const;

/** The owner's "Welcome to Atlanta!" directions, word for word. */
export function atlPickupDirections(): string {
  return [
    "Welcome to Atlanta!",
    "After landing, please follow these steps to reach our pickup location at the Renaissance Hotel (near the Georgia International Convention Center):",
    "",
    ...ATL_PICKUP_STEPS.map((s, i) => `${i + 1}- ${s}`),
    "",
    "Once you arrive: Please head inside and relax in the hotel lobby until your scheduled pickup time!",
  ].join("\n");
}
