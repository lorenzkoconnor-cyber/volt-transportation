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

/** The owner's simple steps (2026-12-21), word for word. Shown on the site and sent to riders. */
export const ATL_PICKUP_STEPS = [
  'Follow the sign that says "Ground Transportation" and go out doors W1 or W2.',
  "Cross at the crosswalk then turn left to the SkyTrain entrance.",
  "Go up the escalator/ elevator to the station.",
  "Get on the train. It's free. No ticket needed.",
  "Get off at the FIRST stop. It takes about 2 minutes.",
  "Take the elevator down.",
  "Walk across the street to the Renaissance Hotel.",
] as const;

export const ATL_PICKUP_ARRIVED = "You made it! Go inside, sit in the lobby, and relax until your pickup time.";

/** The page with the how-to video and the steps. */
export const ATL_PICKUP_PAGE_URL = "https://volt-transportation.com/atl-pickup";

/** The owner's "Welcome to Atlanta!" directions, word for word. */
export function atlPickupDirections(phone: string): string {
  return [
    "Welcome to Atlanta! Your Volt van picks you up at the Renaissance Hotel. It's one quick, free train ride away.",
    ...ATL_PICKUP_STEPS.map((s, i) => `${i + 1}: ${s}`),
    ATL_PICKUP_ARRIVED,
    `Lost? Call us at ${phone} and we'll help you get there.`,
  ].join("\n\n");
}
