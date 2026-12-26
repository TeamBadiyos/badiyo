# Roadmap

## Lucky Draw coupon after booking edits
- [x] Clear the applied prize quote when booking size, service or price changes
- [x] Recheck the prize with the server before payment; update/remove rejected quotes on checkout
- [x] Six regression tests pass; isolated real-checkout preview verifies one-hour edit, rejected/valid prize and repriced discount (simulated server replies; no customer payment taken)

## Published contest winner lists
- [x] Separate published Lucky Draw and leaderboard winners and keep phones masked
- [x] Six regression tests pass; isolated live published-data preview shows 100 draw and 10 leaderboard cards on desktop/mobile, without overflow or runtime errors; coupons, enrolment and ranks unchanged

## Solar image sizing and pre-bill prices
- [x] Keep Solar image transparent, bottom-right and clear of the cards above
- [x] Remove pre-bill + GST labels without changing bill calculations
- [x] Verify live Command Center image on desktop/mobile and 7 kW price labels in isolated preview; five regression tests pass; no publish or payment taken

## Solar payment recovery
- [x] Save kW and server-selected option in pending order and Razorpay notes before checkout
- [x] Recover Solar kW/option/city from saved payload; preserve non-Solar recovery
- [x] Keep Command Center image priority with current image fallback
- [x] Pass server-order safety tests and live rollback-only 3/7 kW recovery/price/retry checks; no real payment taken

## Solar card simplification
- [x] Remove badge/prices and use Solar hours; prefer its Command Center image with supplied transparent expert fallback
- [x] Hide Coming Soon Solar without changing Maid, Wash, or booking flow
- [x] Verify visibility tests and isolated live-data desktop/mobile preview layout; normal preview opens sign-in

## Parcel address flow repair
- [x] Keep coordinates after saving and repair saved addresses without a pin
- [x] Allow temporary guest parcel addresses and check courier serviceability
- [x] Preserve contacts and locations through single/multi-stop editing and back navigation
- [x] Make goods selection and closed-service feedback actionable before checkout
- [x] Run regression tests and isolated real-data preview pickup/drop → vehicle → checkout checks; do not publish
- [ ] Signed-in saved-address/payment checks — customer sessions cannot be supplied for this externally managed Supabase project
- [ ] Native map search/drag verification — Google Maps rejects the localhost browser origin; manual-address fallback and GPS pin tested

## Customer parcel OTP visibility
- [x] Regenerate active pickup and pending drop codes after Vault restoration; rerun live SQL checks
- [x] Owner-only unified OTP RPC with missing/expired code recovery
- [x] Shared pickup/drop OTP controls on strip, Parcel, Orders and tracking/details
- [x] Safe notification text and regression tests
- [x] Confirm restored courier_otp_hmac_key in Supabase Vault and passing live owner/visibility/code-stability SQL checks
- [ ] Live customer status/reopen checks — externally managed Supabase session unavailable

## Coupon + wallet booking fix
- [x] Create coupon-covered/full-wallet bookings atomically with retry protection
- [x] Prevent legacy free orders from spending reserved wallet funds twice
- [x] Validate scheduled slots before payment; free orders commit before response and save fulfilled recovery receipts
- [x] Run rollback-only database regression checks for ₹104 debit, retry, note limit, reservation consumption and unchanged real balance
- [ ] Authenticated booking-to-tracking UI test — blocked by externally managed Supabase session

## Checkout coupons — DONE

- [x] Replace inline code box with coupon summary row
- [x] Add booking-aware coupon picker with manual code and eligible/unavailable offers
- [x] Verify type safety and public preview stability; authenticated booking preview unavailable for external Supabase

## Courier (Porter-type) — DONE

- [x] M1 config: service_flags, courier_vehicle_types, courier_vehicle_rates (placeholder), courier_types + mapping, hidden courier segment/skill category, ops_settings keys, Vault OTP key
- [x] M2 core: courier_orders, courier_order_secrets (no client access), courier_order_events, courier_offers, transition guard + event triggers, RLS
- [x] M3 logic: quote/create (server-only), dispatch + race-safe accept, OTP issue/verify/get, cancel + refund matrix, settlement, sweeper, staff RPCs
- [x] M4 existing bookings: service_flag check (fail-open when no flag row)
- [x] Server layer: src/lib/courier.functions.ts (Routes distance, Razorpay `courier` purpose, WhatsApp OTP hook), /api/public/courier/process-refunds, webhook `courier` handling + late-payment auto-refund
- [x] Cron: `courier-sweeper` every 30s (isolated from dispatch-radius-expand); refunds fire on-event via trigger + sweeper retry
- [x] Customer courier UI: guided locations, bike, parcel details, review/payment and tracking

### Rollback SQL (courier foundation)

```sql
select cron.unschedule('courier-sweeper');
drop trigger if exists trg_bookings_check_service_flag on public.bookings;
drop function if exists public.bookings_check_service_flag();
drop table if exists public.courier_offers, public.courier_order_events,
  public.courier_order_secrets, public.courier_quote_log, public.courier_orders cascade;
drop table if exists public.courier_vehicle_courier_types, public.courier_vehicle_rates,
  public.courier_types, public.courier_vehicle_types, public.service_flags cascade;
-- courier_* and staff_courier_* functions drop with cascade above or individually
```

## Pending user actions

- Razorpay Dashboard: webhook https://user.badiyos.com/api/public/webhooks/razorpay with payment.captured + order.paid
- Supabase: enable leaked-password protection
- Courier WhatsApp OTP: AISENSY_COURIER_OTP_CAMPAIGN (falls back to login campaign; OTP also visible in app)
- Set real courier rates in Command Center and flip `is_placeholder` off before going live
- Review notification-sounds public download finding

## Live tracking maps — DONE

- [x] Replace parcel straight line with a throttled Google road route to the current stage destination
- [x] Add road route from the assigned expert to the home-service address
- [x] Replace generic live dots with dedicated 3D courier/Auto Care and woman Home Care markers

## Multi-stop courier Marathi — DONE

- [x] Translate the stops timeline, OTP sharing, contact editing, return charges, final states, and order chips
- [x] Translate the “Parcels for you” list and detail screens
- [x] Send the stop-contact push in the recipient's saved English or Marathi language without including the OTP

## Customer redesign — Part 1
- [x] Theme: white bg, charcoal text, 20px cards, soft shadows, Nunito Sans
- [x] 5 tabs Clean · Store · Food · Parcel · Rewards, last-used tab remembered; Orders → Profile
- [x] Header: address label + area, wallet pill, avatar
- [x] "Bring badiyos" outside-city screen with service picker → Demand (waitlist_requests)
- [x] Removed All/Clean/Store chips and Sell-on-badiyos banner (→ Profile › Partner with badiyos)
- [x] One cart at a time with "clear and start new" (store cart already enforced)
- [x] Browse without login (login only for Book/Wallet/Rewards/Orders/Parcel)
- [x] First-open Location + Notifications screen; follow phone language on first open
- [ ] Structured address form (City dropdown, pincode validation, Confirm this location)
- [ ] Single checkout page for all services
- [ ] Active order strip swipeable for several orders
- [ ] "{N} people waiting" count — needs a server count function (DB changes not possible from this session)
- [ ] CC "Hide sections with too few items" setting — needs a DB setting row + Command Center switch

- [x] Structured address form + Confirm this location
- [x] Swipeable active order strip
- [x] Guests can open Parcel (price) and Rewards/Contest
- [x] One cart at a time across Clean + Store
- [ ] Single shared checkout page for Clean/Store/Parcel (open)

## Clean booking navigation + cleanup — DONE
- [x] Continue → Checkout directly; back → Booking (same selection) → Clean tab
- [x] Address sheet: list/tick, add new on top, edit/delete; used by Booking, Checkout, header
- [x] Removed old slot/address/not-serviceable phases, old Clean sections, unused images/packages
- [ ] Signed-in Checkout round-trip test on a phone (preview can't sign in to this backend)
