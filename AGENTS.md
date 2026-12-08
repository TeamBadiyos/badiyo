<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

- Expert training mode: training-vs-live matching lives in DB functions (booking_expert_mode_ok + broadcast/claim/assign checks); admin writes go through /api/public/training/* server routes calling service_role-only training_* SQL functions — why: new Supabase edge functions are blocked on this stack and the SQL functions keep each action atomic.
- Guest-first: guests browse every tab; protected actions call `ensureSignedIn()` (src/lib/authGate.ts) which opens login and returns to the same screen — why: login is asked only on Book/Enroll/Apply coupon/Wallet/Orders/Pay.
- Guest public reads (parcel price preview, contest info) go through unauthenticated server functions that return only non-personal data — why: customer RPCs require a session.
- Parcel address selection uses shared coordinate validation and full selected fields; the courier picker keeps guest selections temporary and repairs missing pins in-place — why: saving or selecting must never silently discard a stop or force sign-in before fare preview.
- Parcel flow validity and header-to-pickup reconciliation live in a browser-safe model, with the last header choice stored in the draft — why: tab remounts must apply header changes without overwriting an intentionally edited parcel pickup or receiver.
- Courier map-pin checks use a public server function returning only serviceability, with the existing restricted RPC behind it — why: guests can validate locations without exposing customer or zone records or changing database grants.
- Clean tab first frame renders from device cache (hours/book-now/content in localStorage, images via src/lib/imageStore.ts on native) and re-evaluates open/closed locally in IST — why: no guessed 'Open now' or white flash on app open.
- Clean booking page state lives in `src/lib/cleanBookingDraft.ts`; every service entry (search, Store tab service hits) opens the Clean booking page via that draft, and Checkout back returns to Home where CleanTab restores it — why: no old slot/address pages in the back stack. Address changes use `LocationPickerSheet` as an overlay, never a phase.
- `BookingSummaryScreen` (also exported as `CheckoutScreen`) is the shared checkout layout; future Store/Food/Parcel checkouts reuse it — why: one checkout across services.
- OTP sharing is an opt-in action inside BookingOtpCard using its RPC-loaded current code — why: sharing and display must use the same authorized OTP source.
- Customer parcel OTP displays use CourierOtpCard and get_my_courier_otps only; recovery stays atomic and owner-gated in SQL — why: all order surfaces must share valid per-stop codes without direct secret reads.
- Coupon-covered and full-wallet bookings commit through the authenticated atomic wallet RPC with a stable request ID; legacy free-order reservations are consumed, not spent again, and their ledger entries link to the booking — why: retries and lost responses must never double-charge or strand a paid booking.
- Clean Solar payments are quoted by `createSolarPaymentOrder` from `app_solar_quote`; Checkout requires a saved payment intent carrying kW/option/city, mirrored in Razorpay notes, and `system_fulfill_payment_intent` restores those Solar fields — why: recovery must not guess system size or use the flat option price.
- Solar card visibility is evaluated by the browser-safe `solarCardVisibility` helper — why: Command Center Coming Soon/hidden states must be testable without loading booking or payment code.
- Lucky Draw "Free 1 hour Booking" coupons are issued, notified (push route `coupons`) and 2-hour-gated entirely in SQL (`lucky_draw_issue_coupons`, `coupon_quote_core`); the app only lists them via `app_lucky_draw_coupons` and labels `BDYHOUR*` codes (src/lib/luckyCoupons.ts) — why: discount, GST and eligibility must never be decided in the browser.
- Normalize published contest winners through `luckyDrawWinners` for guest and signed-in displays; classify by explicit prize type and mask phones before returning guest data — why: published draw and leaderboard awards must stay separate without leaking phone numbers.
- Full leaderboard visibility uses the browser-safe `leaderboardVisibility` helper and capped pagination — why: hide out-of-range rows, including the viewer's own row, without altering server rankings or winner lists.
- Service visibility (tabs, bottom bar, Clean sub-cards, search, deep links) and the "Show Contest in Rewards" switch come only from `app_visibility_settings` (Command Center `service_flags` per city + `app_config`) via `src/lib/appVisibility.ts`; rules in browser-safe `appVisibilityRules.ts` — why: the older `service_settings.is_live` disagrees and must not drive what customers see.
- Clean hero media (Image/Video) comes from Command Center hero.media_type + hero.video_url via app_service_content; the slab image is always the poster and fallback — why: a failed video must never leave an empty hero.
- Home Maid card presentation uses its own card renderer in CleanTab — why: Maid-only layout changes must not alter the shared Car Wash presentation or booking handlers.
