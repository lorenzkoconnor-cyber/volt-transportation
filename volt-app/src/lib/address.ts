// ─── House addresses (client-safe, pure) ──────────────────────────────────────
// Typed in separate fields and stored as one line that always reads
// "123 Main St, Apt 4, Columbus, GA 31904", so every page shows it the same way
// and maps can find it.

export interface AddressParts { street: string; city: string; state: string; zip: string }
export const EMPTY_ADDRESS: AddressParts = { street: "", city: "", state: "", zip: "" };

const tidy = (s: string) => s.replace(/\s+/g, " ").replace(/^[\s,]+|[\s,]+$/g, "");

export function formatAddress(a: AddressParts): string {
  const region = [tidy(a.state).toUpperCase(), tidy(a.zip)].filter(Boolean).join(" ");
  return [tidy(a.street), tidy(a.city), region].filter(Boolean).join(", ");
}

/** Back into fields. An older free-typed address goes into the street field as it is. */
export function parseAddress(line: string | null | undefined): AddressParts {
  const s = (line ?? "").trim();
  const m = s.match(/^(.+),\s*([^,]+),\s*([A-Za-z]{2})\s+(\d{5})$/);
  return m ? { street: m[1].trim(), city: m[2].trim(), state: m[3].toUpperCase(), zip: m[4] } : { ...EMPTY_ADDRESS, street: s };
}

/** What's missing, or null when it's complete. */
export function addressError(a: AddressParts): string | null {
  if (tidy(a.street).length < 4) return "Enter the street address.";
  if (!/^\d{5}$/.test(a.zip.trim())) return "Enter the 5-digit ZIP code.";
  if (tidy(a.city).length < 2) return "Enter the city.";
  if (!/^[A-Za-z]{2}$/.test(a.state.trim())) return "Enter the 2-letter state.";
  return null;
}

// ZIP codes around Columbus, answered without asking anyone.
const LOCAL_ZIPS: Record<string, [string, string]> = {
  "31901": ["Columbus", "GA"], "31903": ["Columbus", "GA"], "31904": ["Columbus", "GA"],
  "31906": ["Columbus", "GA"], "31907": ["Columbus", "GA"], "31909": ["Columbus", "GA"],
};
export function localZip(zip: string): { city: string; state: string } | null {
  const hit = LOCAL_ZIPS[zip];
  return hit ? { city: hit[0], state: hit[1] } : null;
}
