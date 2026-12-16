-- 047 — Child booster seats.
--   Riders (online) and staff can ask for up to 2 booster seats per booking,
--   $15 each for the whole booking (not per leg; src/lib/booster.ts). The fee is
--   part of total_cents and, like door service, is never discounted:
--
--   total_cents = subtotal_cents − discount_cents + pickup_fee_cents
--                 + dropoff_fee_cents + booster_fee_cents + tip_cents
--
--   The request is also the first line of special_notes, so staff see it as a
--   Special Request. Apply BEFORE deploying the code that writes these columns.

alter table public.reservations
  add column if not exists booster_seats     integer not null default 0 check (booster_seats between 0 and 2),
  add column if not exists booster_fee_cents integer not null default 0 check (booster_fee_cents >= 0);
