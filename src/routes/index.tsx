import { SpinAutoPopup } from "@/components/spin/SpinWin";
import { LOGIN_REQUIRED_EVENT, ensureSignedIn } from "@/lib/authGate";
import { createFileRoute } from "@tanstack/react-router";
import { Suspense, lazy, useCallback, useEffect, useRef, useState, type ComponentType } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  initNativeBackButton,
  setRootBackHandler,
  hasOverlayHandler,
  runTopOverlayHandler,
} from "@/lib/backHandler";
import { useEdgeSwipeBack } from "@/lib/useEdgeSwipeBack";
import { initStatusBar } from "@/lib/statusBar";
import { NoInternetScreen } from "@/components/utility/NoInternetScreen";

import { BadiyoLogo } from "@/components/BadiyoLogo";
import { checkServiceability } from "@/lib/serviceability";
import { hasLoginPin } from "@/lib/auth.functions";
import { prefetchHomeData } from "@/lib/homeData";
import { clearPersistedQueries } from "@/lib/queryPersistence";

import { isNativeShell } from "@/lib/nativeServerFn";
import { LiveServiceBar } from "@/components/tracking/LiveServiceBar";
import { FirstOpenScreen, FIRST_OPEN_KEY } from "@/components/FirstOpenScreen";
import { CompleteProfileSheet } from "@/components/CompleteProfileSheet";

// --- Eager: only what the very first paint needs (splash → login). ---
import { LoginScreen } from "@/components/LoginScreen";

// --- Lazy: every other screen loads on demand. ---
function lazyNamed<M, K extends keyof M>(loader: () => Promise<M>, key: K) {
  type P = M[K] extends ComponentType<infer Props> ? Props : never;
  return lazy<ComponentType<P>>(() =>
    loader().then((m) => ({ default: m[key] as unknown as ComponentType<P> })),
  );
}


// Home is the screen almost every launch lands on — bundling it with the first
// load avoids a second network round-trip (and a blank spinner) after login.
import { HomeScreen } from "@/components/HomeScreen";
const OtpVerifyScreen = lazyNamed(() => import("@/components/OtpVerifyScreen"), "OtpVerifyScreen");
const PinLoginScreen = lazyNamed(() => import("@/components/PinLoginScreen"), "PinLoginScreen");
const PinSetScreen = lazyNamed(() => import("@/components/PinSetScreen"), "PinSetScreen");
const AddressSelectionScreen = lazyNamed(
  () => import("@/components/AddressSelectionScreen"),
  "AddressSelectionScreen",
);
const BookingSummaryScreen = lazyNamed(
  () => import("@/components/BookingSummaryScreen"),
  "BookingSummaryScreen",
);
const PaymentScreen = lazyNamed(() => import("@/components/PaymentScreen"), "PaymentScreen");
const ExpertAssignedScreen = lazyNamed(
  () => import("@/components/tracking/ExpertAssignedScreen"),
  "ExpertAssignedScreen",
);
const SearchingForExpertScreen = lazyNamed(
  () => import("@/components/tracking/SearchingForExpertScreen"),
  "SearchingForExpertScreen",
);
const OtpScreen = lazyNamed(() => import("@/components/tracking/OtpScreen"), "OtpScreen");
const ServiceInProgressScreen = lazyNamed(
  () => import("@/components/tracking/ServiceInProgressScreen"),
  "ServiceInProgressScreen",
);
const RateReviewScreen = lazyNamed(
  () => import("@/components/tracking/RateReviewScreen"),
  "RateReviewScreen",
);
const MyBookingsScreen = lazyNamed(
  () => import("@/components/MyBookingsScreen"),
  "MyBookingsScreen",
);
const BookingDetailsScreen = lazyNamed(
  () => import("@/components/BookingDetailsScreen"),
  "BookingDetailsScreen",
);
const ProfileScreen = lazyNamed(() => import("@/components/ProfileScreen"), "ProfileScreen");
const WalletScreen = lazyNamed(() => import("@/components/WalletScreen"), "WalletScreen");
const CouponsScreen = lazyNamed(() => import("@/components/CouponsScreen"), "CouponsScreen");
const RewardsScreen = lazyNamed(() => import("@/components/RewardsScreen"), "RewardsScreen");
const EditProfileScreen = lazyNamed(
  () => import("@/components/profile/EditProfileScreen"),
  "EditProfileScreen",
);
const NotificationsScreen = lazyNamed(
  () => import("@/components/profile/NotificationsScreen"),
  "NotificationsScreen",
);
const SettingsScreen = lazyNamed(
  () => import("@/components/profile/SettingsScreen"),
  "SettingsScreen",
);
const HelpSupportScreen = lazyNamed(
  () => import("@/components/profile/HelpSupportScreen"),
  "HelpSupportScreen",
);
const AboutScreen = lazyNamed(() => import("@/components/profile/AboutScreen"), "AboutScreen");
const LegalPageScreen = lazyNamed(
  () => import("@/components/profile/LegalPageScreen"),
  "LegalPageScreen",
);
const ActiveDevicesScreen = lazyNamed(
  () => import("@/components/profile/ActiveDevicesScreen"),
  "ActiveDevicesScreen",
);
const LanguageScreen = lazyNamed(
  () => import("@/components/profile/LanguageScreen"),
  "LanguageScreen",
);
const DeviceLimitScreen = lazyNamed(
  () => import("@/components/DeviceLimitScreen"),
  "DeviceLimitScreen",
);
const ReferralDashboardScreen = lazyNamed(
  () => import("@/components/ReferralDashboardScreen"),
  "ReferralDashboardScreen",
);
const SupportTicketsScreen = lazyNamed(
  () => import("@/components/profile/SupportTicketsScreen"),
  "SupportTicketsScreen",
);
const SupportTicketDetailScreen = lazyNamed(
  () => import("@/components/profile/SupportTicketDetailScreen"),
  "SupportTicketDetailScreen",
);
const SuggestionsScreen = lazyNamed(
  () => import("@/components/profile/SuggestionsScreen"),
  "SuggestionsScreen",
);
const SearchResultsScreen = lazyNamed(
  () => import("@/components/SearchResultsScreen"),
  "SearchResultsScreen",
);
const OrdersScreen = lazyNamed(() => import("@/components/OrdersScreen"), "OrdersScreen");
const ParcelFlow = lazyNamed(
  () => import("@/components/parcel/ParcelFlow"),
  "ParcelFlow",
);
const CourierTrackingScreen = lazyNamed(
  () => import("@/components/courier/CourierTrackingScreen"),
  "CourierTrackingScreen",
);
const ContactParcelsScreen = lazyNamed(
  () => import("@/components/courier/ContactParcels"),
  "ContactParcelsScreen",
);
const StoreOrderTrackingScreen = lazyNamed(
  () => import("@/components/store/StoreOrderTrackingScreen"),
  "StoreOrderTrackingScreen",
);
// Static import: this screen must render while offline, when lazy chunks can't download.
const ForceUpdateScreen = lazyNamed(
  () => import("@/components/utility/ForceUpdateScreen"),
  "ForceUpdateScreen",
);
const SoftUpdateDialog = lazyNamed(
  () => import("@/components/utility/SoftUpdateDialog"),
  "SoftUpdateDialog",
);

import type { SelectedService, SelectedSlot } from "@/lib/bookingTypes";
import type { SelectedAddress } from "@/components/BookingSummaryScreen";
import type { AppliedCoupon } from "@/lib/coupons";
import { shouldResetLuckyCoupon } from "@/lib/luckyCouponRules";
import type { BookingRow } from "@/components/MyBookingsScreen";
import type { LegalSlug } from "@/components/profile/LegalPageScreen";
import { ACTIVE_TRACKING_STATUSES } from "@/lib/bookingStatus";
import { registerThisDevice, type DeviceSession } from "@/lib/devices";
import { ensureUserRow } from "@/lib/ensureUserRow";
import { registerPushForCurrentUser, setPushNavigator } from "@/lib/push";
import { checkForUpdate, isSoftUpdateSnoozed, PLAY_STORE_WEB_URL } from "@/lib/version";
import { supabase } from "@/integrations/supabase/client";
import { setCleanDraft } from "@/lib/cleanBookingDraft";
import { writeHomeTab } from "@/lib/homeTab";
import { useAppVisibility } from "@/lib/appVisibility";
import { showBottomNav } from "@/lib/appVisibilityRules";
import { LocationPickerSheet } from "@/components/LocationPickerSheet";

/** A saved address with a map pin inside a served area, or null. */
async function loadUsableAddress(id: string, segmentId: string | null): Promise<SelectedAddress | null> {
  const { data: addr } = await supabase
    .from("addresses")
    .select("id, label, full_address, area, city, is_default, latitude, longitude")
    .eq("id", id)
    .maybeSingle();
  if (addr?.latitude == null || addr?.longitude == null) return null;
  try {
    const res = await checkServiceability(addr.latitude, addr.longitude, segmentId);
    if (!res.serviceable) return null;
  } catch {
    // a failed check must not block the booking
  }
  return addr as SelectedAddress;
}
import { invokeFunction } from "@/lib/invokeFunction";
import { purgeLegacyDevicePins } from "@/lib/pinStorage";

/** Full-screen brand placeholder shown while a lazy screen chunk loads. */
function ScreenFallback() {
  return (
    <div className="flex min-h-screen w-full items-center justify-center bg-background">
      <div className="h-9 w-9 animate-spin rounded-full border-[3px] border-primary/25 border-t-primary" />
    </div>
  );
}

/**
 * Run background work once the first screen is drawn, so startup requests and
 * the phone's CPU are not shared with things the user is not waiting for.
 */
function runWhenIdle(fn: () => void, timeout = 2500) {
  if (typeof window === "undefined") return;
  const ric = (window as unknown as {
    requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number;
  }).requestIdleCallback;
  if (ric) ric(fn, { timeout });
  else setTimeout(fn, 800);
}



export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "badiyos — Home cleaning, on demand" },
      { name: "description", content: "Book trusted home cleaning services in Latur with badiyos. Fast, reliable experts — just a tap away." },
      { property: "og:title", content: "badiyos — Home cleaning, on demand" },
      { property: "og:description", content: "Book trusted home cleaning services in Latur with badiyos. Fast, reliable experts — just a tap away." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

type Phase =
  | "splash"
  | "splash-out"
  | "login"
  | "otp-verify"
  | "pin-login"
  | "pin-set"
  | "home"
  | "manage-addresses"
  | "summary"
  | "coupon-picker"
  | "payment"
  | "searching-expert"
  | "expert-assigned"
  | "otp-start"
  | "in-progress"
  | "otp-end"
  | "rate-review"
  | "my-bookings"
  | "booking-details"
  | "profile"
  | "wallet"
  | "rewards"
  | "coupons"
  | "edit-profile"
  | "notifications"
  | "settings"
  | "help"
  | "about"
  | "referrals"
  | "support-tickets"
  | "suggestions"
  | "support-ticket"
  | "search-results"
  | "orders"
  | "active-devices"
  | "language"
  | "device-limit"
  | "legal"
  | "courier"
  | "courier-track"
  | "store-track"
  | "parcels-for-you";



// Guests may open Parcel (enter pickup/drop, see price) and Rewards (see the
// lucky draw); login is asked only on Book / Enroll / Apply coupon / Wallet /
// Orders via ensureSignedIn() or these locked screens.
const GUEST_LOCKED_PHASES = new Set<Phase>([
  "wallet",
  "orders",
  "courier-track",
  "store-track",
  "parcels-for-you",
]);

const TRACKING_PHASES = new Set<Phase>([
  "searching-expert",
  "expert-assigned",
  "otp-start",
  "in-progress",
  "otp-end",
]);

function Index() {
  const [phase, _setPhase] = useState<Phase>("splash");
  const historyRef = useRef<Phase[]>([]);
  const phaseRef = useRef<Phase>("splash");
  const lastBackAtRef = useRef<number>(0);

  // Guests browse freely; these screens need a phone login first. The screen
  // they wanted is remembered and opened right after login succeeds.
  const signedInRef = useRef(false);
  const afterLoginRef = useRef<Phase | null>(null);
  const [showFirstOpen, setShowFirstOpen] = useState(false);
  // One-time safe cleanup: the PIN must never live on the device.
  useEffect(() => {
    void purgeLegacyDevicePins().catch(() => {});
  }, []);
  useEffect(() => {
    const onNeedLogin = () => {
      const cur = phaseRef.current;
      afterLoginRef.current = cur === "login" ? null : cur;
      historyRef.current.push(cur);
      phaseRef.current = "login";
      _setPhase("login");
    };
    window.addEventListener(LOGIN_REQUIRED_EVENT, onNeedLogin);
    return () => window.removeEventListener(LOGIN_REQUIRED_EVENT, onNeedLogin);
  }, []);
  useEffect(() => {
    try {
      if (!window.localStorage.getItem(FIRST_OPEN_KEY)) setShowFirstOpen(true);
    } catch {
      /* ignore */
    }
  }, []);
  const setPhase = useCallback((requested: Phase) => {
    let next = requested;
    if (!signedInRef.current && GUEST_LOCKED_PHASES.has(requested)) {
      afterLoginRef.current = requested;
      next = "login";
    }
    _setPhase((prev) => {
      if (next === prev) return prev;
      // Home is the root — clear history when returning to it.
      if (next === "home") {
        historyRef.current = [];
      } else if (prev !== "splash" && prev !== "splash-out") {
        historyRef.current.push(prev);
      }
      phaseRef.current = next;
      return next;
    });
  }, []);

  const [checkoutAddrOpen, setCheckoutAddrOpen] = useState(false);
  const [legal, setLegal] = useState<{ slug: LegalSlug; from: Phase } | null>(null);
  const [activeTicketId, setActiveTicketId] = useState<string | null>(null);
  const [selectedService, setSelectedService] = useState<SelectedService | null>(null);
  const [selectedSlot, setSelectedSlot] = useState<SelectedSlot | null>(null);
  const [selectedAddress, setSelectedAddress] = useState<SelectedAddress | null>(null);
  const [appliedCoupon, setAppliedCoupon] = useState<AppliedCoupon | null>(null);
  const [redeemCoins, setRedeemCoins] = useState(false);
  const [expertNote, setExpertNote] = useState("");

  const [rewardsTab, setRewardsTab] = useState<"rewards" | "contest" | "deals">("contest");
  const { tabs: liveTabs, isVisible: serviceVisible } = useAppVisibility();
  const serviceVisibleRef = useRef(serviceVisible);
  serviceVisibleRef.current = serviceVisible;
  const [focusDealId, setFocusDealId] = useState<string | null>(null);
  const [activeBookingId, setActiveBookingId] = useState<string | null>(null);
  const [activeBookingStatus, setActiveBookingStatus] = useState<string | null>(null);
  const [selectedBooking, setSelectedBooking] = useState<BookingRow | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [courierOrderId, setCourierOrderId] = useState<string | null>(null);
  const [storeOrderId, setStoreOrderId] = useState<string | null>(null);
  const [helpOrderRef, setHelpOrderRef] = useState<string | null>(null);
  const [contactStopId, setContactStopId] = useState<string | null>(null);
  // Where the "parcels for you" screen was opened from, so Back returns there.
  const [parcelsFrom, _setParcelsFrom] = useState<Phase>("home");
  const parcelsFromRef = useRef<Phase>("home");
  const openContactParcels = useCallback((stopId?: string) => {
    setContactStopId(stopId ?? null);
    const from = phaseRef.current === "parcels-for-you" ? parcelsFromRef.current : phaseRef.current;
    parcelsFromRef.current = from;
    _setParcelsFrom(from);
    setPhase("parcels-for-you");
  }, [setPhase, phaseRef]);
  // Where the parcel tracking screen was opened from, so Back returns there.
  const [courierTrackFrom, _setCourierTrackFrom] = useState<Phase>("home");
  const courierTrackFromRef = useRef<Phase>("home");
  const setCourierTrackFrom = useCallback((p: Phase) => {
    courierTrackFromRef.current = p;
    _setCourierTrackFrom(p);
  }, []);
  const [pendingPhone, setPendingPhone] = useState<string | null>(null);
  const [forceResetPin, setForceResetPin] = useState(false);
  // Always start "online" so SSR and first client render match; a real offline
  // state is picked up in the effect below after hydration.
  const [online, setOnline] = useState(true);
  useEffect(() => {
    setOnline(navigator.onLine);
  }, []);

  const [forceUpdate, setForceUpdate] = useState(false);
  const [softUpdate, setSoftUpdate] = useState(false);
  const [storeUrl, setStoreUrl] = useState(PLAY_STORE_WEB_URL);
  const [limitDevices, setLimitDevices] = useState<DeviceSession[]>([]);
  const queryClient = useQueryClient();

  // Enter the app immediately after a successful login. The max-2-device
  // check used to block navigation (one extra sequential round-trip between
  // PIN verification and Home); it now runs in the background and only
  // interrupts if the limit is actually reached.
  const enterAppAfterAuth = useCallback(
    (fallbackPhase: Phase = "home") => {
      signedInRef.current = true;
      const pending = fallbackPhase === "home" ? afterLoginRef.current : null;
      if (pending) afterLoginRef.current = null;
      // After the PIN step we still finish on "home"; a remembered screen
      // (e.g. Wallet tapped as a guest) opens instead of Home.
      setPhase(fallbackPhase === "home" && pending ? pending : fallbackPhase);
      // Home data + Home chunk start loading in parallel with the device call.
      void prefetchHomeData(queryClient);
      void import("@/components/HomeScreen");
      // The device check is not needed to draw Home, so it waits for a quiet
      // moment and only interrupts if the two-device limit is reached.
      runWhenIdle(() => {
        void registerThisDevice()
          .then((res) => {
            if (res.status === "limit_reached") {
              setLimitDevices(res.devices);
              setPhase("device-limit");
            }
          })
          .catch((e) => console.error("device registration failed:", e));
      });

    },
    [setPhase, queryClient],
  );

  // Once Home is on screen, quietly fetch the chunks the user is most likely
  // to open next, so tapping a card or a tab feels instant instead of waiting
  // on a network round-trip for the screen's code.
  useEffect(() => {
    if (phase !== "home") return;
    const warm = () => {
      void import("@/components/SearchResultsScreen");
      void import("@/components/AddressSelectionScreen");
      void import("@/components/BookingSummaryScreen");
      void import("@/components/PaymentScreen");
      void import("@/components/OrdersScreen");
      void import("@/components/ProfileScreen");
    };
    const ric = (window as unknown as {
      requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number;
    }).requestIdleCallback;
    if (ric) {
      const id = ric(warm, { timeout: 3000 });
      return () => (window as unknown as { cancelIdleCallback?: (i: number) => void })
        .cancelIdleCallback?.(id);
    }
    const t = setTimeout(warm, 1200);
    return () => clearTimeout(t);
  }, [phase]);



  // The saved Clean booking page only survives the checkout path.
  useEffect(() => {
    const keep: Phase[] = ["home", "summary", "coupon-picker", "payment", "login", "otp-verify", "pin-login", "pin-set", "splash", "splash-out"];
    if (!keep.includes(phase)) setCleanDraft(null);
  }, [phase]);

  // Old service pages are gone: any service tap opens the Clean booking page.
  function openCleanBooking(optionId: string | null) {
    setCleanDraft({ auto: false, optionId, day: null, slotMins: null });
    writeHomeTab("clean");
    setPhase("home");
  }

  function resetAndGoHome() {
    setCleanDraft(null);
    setActiveBookingId(null);
    setSelectedService(null);
    setSelectedSlot(null);
    setSelectedAddress(null);
    setAppliedCoupon(null);
    setPhase("home");
  }

  // Shared back logic for the hardware back button and the edge-swipe gesture.
  const isAtRootPhase = useCallback((p: Phase) => {
    return (
      p === "home" ||
      (p === "login" && !signedInRef.current && historyRef.current.length === 0) ||
      p === "otp-verify" ||
      p === "pin-login" ||
      p === "pin-set" ||
      p === "splash" ||
      p === "splash-out"
    );
  }, []);

  const goBack = useCallback(
    (allowExit: boolean) => {
      const cur = phaseRef.current;
      const hist = historyRef.current;
      // Tracking screens never go back into the booking/payment flow — go home.
      if (TRACKING_PHASES.has(cur)) {
        historyRef.current = [];
        phaseRef.current = "home";
        _setPhase("home");
        return;
      }
      // Parcel tracking never goes back into the parcel booking flow.
      if (cur === "courier-track") {
        const back = courierTrackFromRef.current;
        historyRef.current = [];
        phaseRef.current = back;
        _setPhase(back);
        return;
      }
      if (!isAtRootPhase(cur) && hist.length > 0) {
        const prev = hist.pop()!;
        phaseRef.current = prev;
        _setPhase(prev);
        return;
      }
      // Any non-home screen with no history falls back to Home, never exits.
      if (cur !== "home" && !isAtRootPhase(cur)) {
        historyRef.current = [];
        phaseRef.current = "home";
        _setPhase("home");
        return;
      }
      if (!allowExit) return;
      // At root — require a second back press within 2s to exit.
      const now = Date.now();
      if (now - lastBackAtRef.current < 2000) {
        import("@capacitor/app").then(({ App }) => App.exitApp()).catch(() => {});
        return;
      }
      lastBackAtRef.current = now;
      toast("Press back again to exit", { duration: 2000 });
    },
    [isAtRootPhase],
  );

  // Status bar: keep native content below the status bar (no-op on web).
  useEffect(() => {
    void initStatusBar();
  }, []);

  // Wire the native Android back button (no-op on web).
  useEffect(() => {
    initNativeBackButton();
    setRootBackHandler(() => goBack(true));
    return () => setRootBackHandler(null);
  }, [goBack]);

  // iOS-style edge swipe from the left to go back (never exits the app).
  const canSwipeBack = !isAtRootPhase(phase) && historyRef.current.length > 0;
  const swipeBack = useEdgeSwipeBack(
    canSwipeBack
      ? () => {
          if (hasOverlayHandler()) {
            runTopOverlayHandler();
            return;
          }
          goBack(false);
        }
      : null,
    canSwipeBack,
  );



  // Route pushes tapped from a notification (data.route) into an app phase.
  useEffect(() => {
    const ROUTE_TO_PHASE: Record<string, Phase> = {
      "/": "home",
      home: "home",
      orders: "orders",
      "my-bookings": "my-bookings",
      rewards: "rewards",
      offers: "rewards",
      contest: "rewards",
      referrals: "referrals",
      wallet: "wallet",
      coupons: "coupons",
      "/coupons": "coupons",
      profile: "profile",
      help: "help",
      support: "help",
      "parcels-for-you": "parcels-for-you",
      "/parcels-for-you": "parcels-for-you",
    };
    setPushNavigator((route, data) => {
      const phase = ROUTE_TO_PHASE[route];
      if (phase) {
        // Old links to a service Hidden in Command Center go to Home.
        if (phase === "parcels-for-you" && !serviceVisibleRef.current("courier")) { setPhase("home"); return; }
        if (phase === "parcels-for-you") {
          setContactStopId(null);
          parcelsFromRef.current = "home";
          _setParcelsFrom("home");
        }
        if (route === "contest") setRewardsTab("contest");
        else if (route === "rewards") setRewardsTab("rewards");
        setPhase(phase);
        return;
      }
      // Parcel deep link: "/courier/<id>" or data.courierOrderId
      const courierId =
        (typeof data?.courierOrderId === "string" && (data.courierOrderId as string)) ||
        (typeof data?.orderId === "string" && route.includes("courier")
          ? (data.orderId as string)
          : null) ||
        (route.startsWith("courier/") ? route.slice("courier/".length) : null) ||
        (route.startsWith("/courier/") ? route.slice("/courier/".length) : null);
      if (courierId && !serviceVisibleRef.current("courier")) { setPhase("home"); return; }
      if (courierId) {
        setCourierOrderId(courierId);
        setCourierTrackFrom("orders");
        setPhase("courier-track");
        return;
      }
      // Booking deep link: "/booking/<id>" or data.bookingId
      const bookingId =
        (typeof data?.bookingId === "string" && (data.bookingId as string)) ||
        (route.startsWith("booking/") ? route.slice("booking/".length) : null) ||
        (route.startsWith("/booking/") ? route.slice("/booking/".length) : null);
      if (!bookingId) return;

      openBookingByIdRef.current(bookingId);
    });

    return () => setPushNavigator(null);
  }, [setPhase, setCourierTrackFrom]);



  const openBookingByIdRef = useRef<(id: string) => void>(() => {});
  openBookingByIdRef.current = (bookingId: string) => {
    void (async () => {
        setActiveBookingId(bookingId);
        // Open the screen that matches the booking's real state.
          const { data: b } = await supabase
            .from("bookings")
            .select(
              "id, status, address_id, addresses(label, full_address, area, city, is_default, latitude, longitude)",
            )
            .eq("id", bookingId)
            .maybeSingle();

          const addr = (b as { addresses?: Omit<SelectedAddress, "id"> | null } | null)
            ?.addresses;

          if (addr) {
            setSelectedAddress({
              id: (b as { address_id?: string | null }).address_id ?? "",
              label: addr.label,
              full_address: addr.full_address,
              area: addr.area,
              city: addr.city,
              is_default: addr.is_default,
              latitude: addr.latitude,
              longitude: addr.longitude,
            });
          }

          const status = (b as { status?: string } | null)?.status ?? "expert_assigned";
          setActiveBookingStatus(status);
          if (status === "in_progress") setPhase("in-progress");
          else if (status === "completed") setPhase("rate-review");
          else if (status === "accepted" || status === "confirmed" || status === "pending")
            setPhase("searching-expert");
          else if (status === "cancelled" || status === "rejected") setPhase("my-bookings");
          else setPhase("expert-assigned");
    })();
  };
  useEffect(() => {
    const h = (e: Event) => {
      const id = (e as CustomEvent<string>).detail;
      if (id) openBookingByIdRef.current(id);
    };
    window.addEventListener("badiyos:open-booking", h);
    return () => window.removeEventListener("badiyos:open-booking", h);
  }, []);

  // Play Store install attribution + verified app links opened inside the app.
  useEffect(() => {
    let disposed = false;
    const subs: Array<{ remove: () => void }> = [];

    // 1) Friend installed from the Play Store via an invite link: pick the
    //    referral code out of the install referrer once per install.
    void import("@/lib/installReferrer")
      .then((m) => m.captureInstallReferrer())
      .catch(() => {});

    // 2) https://user.badiyos.com/invite/CODE opened by Android's verified
    //    app link: stay inside the app, keep the code, land on home.
    void (async () => {
      try {
        if (!isNativeShell()) return;
        const { App } = await import("@capacitor/app");
        const handle = async (url: string) => {
          // Shared shop link → remember it; Home opens that shop.
          const share = await import("@/lib/storeShare");
          const storeKey = share.readStoreKeyFromLink(url);
          if (storeKey) share.storePendingStoreKey(storeKey);

          const m = url?.match(/\/invite\/([^/?#]+)/i);
          if (!m?.[1]) return;
          const code = decodeURIComponent(m[1]).trim().toUpperCase();
          const referrals = await import("@/lib/referrals");
          referrals.storeReferralCode(code);
          // Already signed in → attach right away; otherwise it is applied
          // after OTP sign-in by the existing linkReferralIfAny() calls.
          const { data } = await supabase.auth.getSession();
          if (data.session?.user && !data.session.user.is_anonymous) {
            await referrals.linkReferralIfAny().catch(() => {});
          }
        };
        const sub = await App.addListener("appUrlOpen", ({ url }) => {
          void handle(url);
        });
        if (disposed) sub.remove();
        else subs.push(sub);
        const launch = await App.getLaunchUrl();
        if (launch?.url) void handle(launch.url);
      } catch {
        /* web / plugin missing */
      }
    })();

    return () => {
      disposed = true;
      subs.forEach((s) => s.remove());
    };
  }, []);

  useEffect(() => {
    let cancelled = false;

    // Home content is public config data — warm it during the splash so Home
    // paints from cache the moment the user finishes logging in.
    void prefetchHomeData(queryClient);
    // Clean tab content + photos load during the splash (max ~2 s).
    const cleanReady = import("@/lib/serviceSettings").then((m) => m.prefetchCleanTab(queryClient, 1500)).catch(() => {});

    // Update prompt: hard block below the minimum supported build, a
    // dismissible nudge (snoozed 24h) when a newer build is on the Play Store.
    // It runs once the first screen is on the network's spare capacity, so it
    // never competes with the data the first screen needs.
    runWhenIdle(() => {
      void checkForUpdate().then((verdict) => {
        if (cancelled) return;
        setStoreUrl(verdict.playStoreUrl);
        if (verdict.kind === "hard_update") setForceUpdate(true);
        else if (verdict.kind === "soft_update" && !isSoftUpdateSnoozed()) setSoftUpdate(true);
      });
    });

    // The splash is a brand moment, not a loading wait: it stays on screen only
    // while the session check runs, with a short minimum so it doesn't flash,
    // and a hard cap so a slow network can never freeze the app on it.
    const bootStartedAt = Date.now();
    const SPLASH_MIN_MS = 120;
    const SPLASH_MAX_MS = 900;
    let settled = false;

    const goToLogin = () => {
      if (cancelled || settled) return;
      settled = true;
      const elapsed = Date.now() - bootStartedAt;
      const wait = Math.max(0, SPLASH_MIN_MS - elapsed);
      setTimeout(() => {
        void cleanReady.then(() => {
          if (cancelled) return;
          setPhase("splash-out");
          // Signed-out users must log in first, before reaching Home.
          setTimeout(() => !cancelled && setPhase("login"), 220);
        });
      }, wait);
    };

    // Safety net: if the session check hangs, show login anyway.
    const splashCap = setTimeout(goToLogin, SPLASH_MAX_MS);

    // If a session already exists, skip the splash and go straight to home.
    supabase.auth.getSession().then(({ data }) => {
      if (cancelled) return;
      if (data.session?.user && !data.session.user.is_anonymous) {
        settled = true;
        clearTimeout(splashCap);
        void cleanReady.then(() => { if (!cancelled) enterAppAfterAuth("home"); });
        // Validate the stored token with the auth server; stale JWT → refresh, else
        // local sign-out — but only if this is still the same session.
        const checkedToken = data.session.access_token;
        void supabase.auth.getUser(checkedToken).then(({ error }) => {
          const status = (error as { status?: number } | null)?.status;
          if (error && (status === 401 || status === 403 || /jwt/i.test(error.message))) {
            void import("@/integrations/supabase/client").then((m) => m.refreshOrSignOut(checkedToken));
          }
        }).catch(() => {});
        // Account housekeeping is not needed to draw Home, so it waits until
        // the screen is up instead of sharing the first seconds of bandwidth.
        runWhenIdle(() => {
          ensureUserRow()
            .then(() => import("@/lib/referrals").then((m) => m.linkReferralIfAny()))
            .then(() => registerPushForCurrentUser())
            .catch((e) => console.error("post-oauth setup failed:", e));
        });
        return;
      }
      // Otherwise run the normal splash → login flow. Warm the screens the
      // user is about to hit so no chunk download sits on the critical path.
      void import("@/components/PinLoginScreen");
      void import("@/components/OtpVerifyScreen");
      clearTimeout(splashCap);
      goToLogin();
      runWhenIdle(() => {
        void import("@/components/HomeScreen");
        ensureUserRow().catch((e) => console.error("startup ensureUserRow failed:", e));
      });
    });




    const { data: sub } = supabase.auth.onAuthStateChange(async (event) => {
      if (event === "SIGNED_OUT") {
        signedInRef.current = false;
        // Drop every cached query so the next person signing in on this
        // device never sees the previous account's address or data.
        queryClient.clear();
        clearPersistedQueries();
        return;
      }

      if (event === "SIGNED_IN" || event === "USER_UPDATED") {
        try {
          await ensureUserRow();
          const { linkReferralIfAny } = await import("@/lib/referrals");
          await linkReferralIfAny();
          registerPushForCurrentUser().catch(() => {});
        } catch (e) {
          console.error("ensureUserRow failed:", e);
        }
      }
    });
    const onSessionExpired = () => {
      toast("Please log in again");
      setPhase("login");
    };
    window.addEventListener("badiyos:session-expired", onSessionExpired);
    const goOnline = () => setOnline(true);
    const goOffline = () => setOnline(false);
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    return () => {
      cancelled = true;
      sub.subscription.unsubscribe();
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
      window.removeEventListener("badiyos:session-expired", onSessionExpired);
    };
  }, []);

  return (
    <div
      className="relative min-h-screen w-full app-safe-shell momentum-scroll"
      style={swipeBack.style}
    >
      {swipeBack.dragging && (
        <div
          className="pointer-events-none fixed inset-0 z-40 bg-foreground"
          style={{ opacity: Math.max(0, 0.18 * (1 - swipeBack.progress)) }}
        />
      )}
      {showFirstOpen && phase === "home" && (
        <FirstOpenScreen onDone={() => setShowFirstOpen(false)} />
      )}
      <Suspense fallback={null}>
        {forceUpdate && <ForceUpdateScreen playStoreUrl={storeUrl} />}
        {!forceUpdate && softUpdate && (
          <SoftUpdateDialog playStoreUrl={storeUrl} onClose={() => setSoftUpdate(false)} />
        )}
        {!online && <NoInternetScreen onRetry={() => setOnline(navigator.onLine)} />}
      </Suspense>

      <Suspense fallback={<ScreenFallback />}>


      {(phase === "splash" || phase === "splash-out") && (
        <div
          className={`fixed inset-0 flex items-center justify-center badiyo-green ${
            phase === "splash-out" ? "animate-fade-out" : ""
          }`}
        >
          <div className="flex flex-col items-center">
            <BadiyoLogo className="w-64 max-w-[70vw] animate-logo-in" />
            <p className="mt-4 text-center text-sm font-light text-white/90">
              हर घर का अपना साथी
            </p>
          </div>
        </div>
      )}
      {phase === "login" && (
        <div className="animate-fade-slide-in">
          <LoginScreen
            onBack={historyRef.current.length > 0 ? () => goBack(false) : undefined}
            onOtpSent={(p) => {
              setPendingPhone(p);
              setPhase("otp-verify");
            }}
            onPinLogin={(p) => {
              setPendingPhone(p);
              setPhase("pin-login");
            }}
            onOpenLegal={(slug) => {
              setLegal({ slug, from: "login" });
              setPhase("legal");
            }}
          />
        </div>
      )}
      {phase === "pin-login" && pendingPhone && (
        <div className="animate-fade-slide-in">
          <PinLoginScreen
            phone={pendingPhone}
            onBack={() => setPhase("login")}
            onVerified={() => {
              enterAppAfterAuth("home");
              ensureUserRow(`+91${pendingPhone}`)
                .then(() => import("@/lib/referrals").then((m) => m.linkReferralIfAny()))
                .catch((e) => console.error("post-pin-login setup failed:", e));
            }}
            onFallbackOtp={async () => {
              setPhase("otp-verify");
              try {
                await invokeFunction("send-otp", { phone: pendingPhone });
              } catch (e) {
                console.error("otp fallback send-otp failed", e);
                toast.error("Couldn't send OTP. Please tap Resend OTP.");
              }
            }}
            onForgotPin={async () => {
              setForceResetPin(true);
              setPhase("otp-verify");
              try {
                await invokeFunction("send-otp", { phone: pendingPhone });
              } catch (e) {
                console.error("forgot-pin send-otp failed", e);
                toast.error("Couldn't send OTP. Please tap Resend OTP.");
              }
            }}
          />
        </div>
      )}
      {phase === "pin-set" && pendingPhone && (
        <div className="animate-fade-slide-in">
          <PinSetScreen
            phone={pendingPhone}
            onDone={() => {
              const pending = afterLoginRef.current;
              afterLoginRef.current = null;
              setPhase(pending ?? "home");
            }}
          />
        </div>
      )}
      {phase === "otp-verify" && pendingPhone && (
        <div className="animate-fade-slide-in">
          <OtpVerifyScreen
            phone={pendingPhone}
            onOpenLegal={(slug) => {
              setLegal({ slug, from: "otp-verify" });
              setPhase("legal");
            }}
            onBack={() => setPhase("login")}
            onVerified={async () => {
              // Ensure profile row exists, then check whether the customer
              // already has a PIN. If not, force the PIN-set screen.
              // Every step is time-boxed: a hung network call must never leave
              // the user stranded on the OTP screen after a valid code.
              const withTimeout = <T,>(p: Promise<T>, ms: number, label: string) =>
                Promise.race([
                  p,
                  new Promise<never>((_, rej) =>
                    setTimeout(() => rej(new Error(`${label} timed out`)), ms),
                  ),
                ]);
              console.info("[otp] verified — starting post-OTP setup");
              try {
                await withTimeout(ensureUserRow(`+91${pendingPhone}`), 8000, "ensureUserRow");
                console.info("[otp] ensureUserRow ok");
                // Attach the invite BEFORE the home screen / profile popup
                // renders: otherwise the popup reads referred_by=null and asks
                // the friend to type a code that we already have.
                try {
                  const referrer = await import("@/lib/installReferrer");
                  await withTimeout(referrer.captureInstallReferrer(), 4000, "installReferrer");
                } catch (refErr) {
                  console.warn("[otp] install referrer capture skipped", refErr);
                }
                try {
                  const referrals = await import("@/lib/referrals");
                  await withTimeout(referrals.linkReferralIfAny(), 6000, "linkReferralIfAny");
                } catch (linkErr) {
                  console.warn("[otp] linkReferralIfAny failed", linkErr);
                }
                let hasPin = false;
                try {
                  const res = await withTimeout(
                    hasLoginPin({ data: { phone: pendingPhone } }),
                    8000,
                    "hasLoginPin",
                  );
                  hasPin = res.hasPin;
                } catch (pinErr) {
                  console.warn("[otp] hasLoginPin check failed", pinErr);
                }
                console.info("[otp] hasPin:", hasPin, "forceReset:", forceResetPin);
                if (forceResetPin || !hasPin) {
                  setForceResetPin(false);
                  setPhase("pin-set");
                  void enterAppAfterAuth("pin-set");
                } else {
                  setPhase("home");
                  void enterAppAfterAuth("home");
                }
                console.info("[otp] navigation dispatched");
              } catch (e) {
                console.error("[otp] post-otp setup failed:", e);
                setPhase("home");
                void enterAppAfterAuth("home");
              }
            }}

          />

        </div>
      )}
      {phase === "home" && (
        <div className="animate-fade-slide-in">
          <HomeScreen
            onOpenProfile={() => setPhase("profile")}
            onOpenRewards={() => { setRewardsTab("contest"); setPhase("rewards"); }}
            onOpenContest={() => { setRewardsTab("contest"); setPhase("rewards"); }}
            onOpenDeal={(id) => { setFocusDealId(id); setRewardsTab("deals"); setPhase("rewards"); }}
            onOpenOrders={() => setPhase("orders")}
            onOpenStoreOrder={(id) => {
              setStoreOrderId(id);
              setPhase("store-track");
            }}
            onSearch={(q) => {
              setSearchQuery(q);
              setPhase("search-results");
            }}
            onOpenCourier={() => setPhase("courier")}
            onOpenWallet={() => setPhase("wallet")}
            onRequireLogin={() => setPhase("login")}
            onOpenReferral={() => setPhase("referrals")}
            onCheckout={async (s, slot, addressId) => {
              if (!(await ensureSignedIn())) return;
              // Straight to the shared checkout when the saved address is usable;
              // otherwise the address sheet opens over the booking page.
              const addr = addressId ? await loadUsableAddress(addressId, s.segment_id ?? null) : null;
              if (!addr) return "need-address" as const;
              if (shouldResetLuckyCoupon(appliedCoupon?.code, selectedService, s)) {
                setAppliedCoupon(null);
                toast.info("Booking changed. Please apply your coupon again for this booking.");
              }
              setSelectedService(s);
              setSelectedSlot(slot);
              setSelectedAddress(addr);
              setPhase("summary");
              return "ok" as const;
            }}
            onOpenContactParcels={openContactParcels}
          />

        </div>
      )}
      {phase === "parcels-for-you" && (
        <div className="animate-fade-slide-in">
          <ContactParcelsScreen
            key={contactStopId ?? "list"}
            initialStopId={contactStopId}
            onBack={() => setPhase(parcelsFrom)}
          />
        </div>
      )}
      {phase === "courier" && (
        <div className="animate-fade-slide-in">
          <ParcelFlow
            onBack={() => setPhase("home")}
            onBooked={(id) => {
              setCourierOrderId(id);
              setCourierTrackFrom("orders");
              setPhase("courier-track");
            }}
          />
        </div>
      )}
      {phase === "store-track" && storeOrderId && (
        <div className="animate-fade-slide-in">
          <StoreOrderTrackingScreen
            orderId={storeOrderId}
            onBack={() => setPhase("orders")}
            onOpenHelp={(ref) => { setHelpOrderRef(ref); setPhase("support-tickets"); }}
          />
        </div>
      )}
      {phase === "courier-track" && courierOrderId && (
        <div className="animate-fade-slide-in">
          <CourierTrackingScreen
            orderId={courierOrderId}
            onBack={() => setPhase(courierTrackFrom)}
          />
        </div>
      )}
      {phase === "summary" && selectedService && selectedSlot && selectedAddress && (
        <div className="animate-fade-slide-in">
          <BookingSummaryScreen
            service={selectedService}
            slot={selectedSlot}
            address={selectedAddress}
            coupon={appliedCoupon}
            onCouponChange={setAppliedCoupon}
            redeemCoins={redeemCoins}
            onRedeemCoinsChange={setRedeemCoins}
            note={expertNote}
            onNoteChange={setExpertNote}

            onBack={() => setPhase("home")}
            onEditAddress={() => setCheckoutAddrOpen(true)}
            onProceedToPay={() => setPhase("payment")}
          />
          <LocationPickerSheet
            open={checkoutAddrOpen}
            activeId={selectedAddress.id}
            onClose={() => setCheckoutAddrOpen(false)}
            onSelect={async (a) => {
              const addr = await loadUsableAddress(a.id, selectedService.segment_id ?? null);
              if (!addr) {
                toast.error("We don't serve this address yet. Please pick another.");
                return;
              }
              setSelectedAddress(addr);
              setCheckoutAddrOpen(false);
            }}
          />
        </div>
      )}
      {phase === "payment" && selectedService && selectedSlot && selectedAddress && (
        <div className="animate-fade-slide-in">
          <PaymentScreen
            service={selectedService}
            slot={selectedSlot}
            address={selectedAddress}
            coupon={appliedCoupon}
            redeemCoins={redeemCoins}
            note={expertNote}
            onBack={() => {
              // Booking wasn't made — make sure no coupon stays held.
              void queryClient.invalidateQueries({ queryKey: ["my_coupons"] }); void queryClient.invalidateQueries({ queryKey: ["wallet"] }); void queryClient.invalidateQueries({ queryKey: ["my_coin_balance"] });
              setPhase("summary");
            }}
            onSlotUnavailable={() => {
              void queryClient.invalidateQueries({ queryKey: ["my_coupons"] }); void queryClient.invalidateQueries({ queryKey: ["wallet"] }); void queryClient.invalidateQueries({ queryKey: ["my_coin_balance"] });
              setPhase("home");
            }}
            onDone={() => {
              void queryClient.invalidateQueries({ queryKey: ["wallet"] }); void queryClient.invalidateQueries({ queryKey: ["my_coin_balance"] });
              setRedeemCoins(false);
              setExpertNote("");
              resetAndGoHome();
            }}

            onOpenHelp={() => setPhase("help")}
            onTrackBooking={(id) => {
              if (!id) return;
              setActiveBookingId(id);
              setActiveBookingStatus("accepted");
              setPhase("searching-expert");
            }}
          />
        </div>
      )}
      {phase === "searching-expert" && selectedAddress && (
        <div className="animate-fade-slide-in">
          <SearchingForExpertScreen
            bookingId={activeBookingId}
            address={selectedAddress}
            service={selectedService}
            slot={selectedSlot}
            currentStatus={activeBookingStatus ?? undefined}
            onBack={() => setPhase("home")}
            onExpertAssigned={() => {
              setActiveBookingStatus("expert_assigned");
              setPhase("expert-assigned");
            }}
            onCancelled={() => {
              toast("This booking was cancelled");
              resetAndGoHome();
            }}
          />
        </div>
      )}
      {phase === "expert-assigned" && (
        <div className="animate-fade-slide-in">
          <ExpertAssignedScreen
            bookingId={activeBookingId}
            address={selectedAddress}
            currentStatus={activeBookingStatus ?? undefined}
            onBack={() => setPhase("home")}
            onShowStartOtp={() => setPhase("otp-start")}
            onAdvanceInProgress={() => {
              setActiveBookingStatus("in_progress");
              setPhase("in-progress");
            }}
            onAdvanceCompleted={() => {
              setActiveBookingStatus("completed");
              setPhase("rate-review");
            }}
            onCancelled={() => {
              toast("This booking was cancelled");
              resetAndGoHome();
            }}
          />
        </div>
      )}
      {phase === "otp-start" && (
        <div className="animate-fade-slide-in">
          <OtpScreen
            bookingId={activeBookingId}
            kind="start"
            onVerified={() => setPhase("in-progress")}
          />
        </div>
      )}
      {phase === "in-progress" && (
        <div className="animate-fade-slide-in">
          <ServiceInProgressScreen
            bookingId={activeBookingId}
            address={selectedAddress}
            onBack={() => setPhase("home")}
            onReferNow={() => setPhase("referrals")}
            onShowEndOtp={() => setPhase("otp-end")}
            onAdvanceCompleted={() => {
              setActiveBookingStatus("completed");
              setPhase("rate-review");
            }}
            onCancelled={() => {
              toast("This booking was cancelled");
              resetAndGoHome();
            }}
          />
        </div>
      )}
      {phase === "otp-end" && (
        <div className="animate-fade-slide-in">
          <OtpScreen
            bookingId={activeBookingId}
            kind="end"
            onVerified={() => setPhase("rate-review")}
          />
        </div>
      )}
      {phase === "rate-review" && (
        <div className="animate-fade-slide-in">
          <RateReviewScreen
            bookingId={activeBookingId}
            onSubmit={resetAndGoHome}
          />
        </div>
      )}
      {phase === "my-bookings" && (
        <div className="animate-fade-slide-in">
          <MyBookingsScreen
            onBack={() => setPhase("profile")}
            onGoHome={() => setPhase("home")}
            onOpenBooking={(b) => {
              if (ACTIVE_TRACKING_STATUSES.includes(b.status)) {
                const addr = b.addresses;
                if (addr) {
                  setSelectedAddress({
                    id: b.address_id ?? "",
                    label: addr.label,
                    full_address: addr.full_address,
                    area: addr.area,
                    city: addr.city,
                    is_default: addr.is_default,
                    latitude: addr.latitude,
                    longitude: addr.longitude,
                  });
                }
                setActiveBookingId(b.id);
                setActiveBookingStatus(b.status);
                if (b.status === "in_progress") {
                  setPhase("in-progress");
                } else if (b.status === "confirmed" || b.status === "accepted") {
                  setPhase("searching-expert");
                } else {
                  setPhase("expert-assigned");
                }
                return;
              }
              setSelectedBooking(b);
              setPhase("booking-details");
            }}
          />
        </div>
      )}
      {phase === "booking-details" && selectedBooking && (
        <div className="animate-fade-slide-in">
          <BookingDetailsScreen
            booking={selectedBooking}
            onBack={() => setPhase("orders")}
          />
        </div>
      )}
      {phase === "profile" && (
        <div className="animate-fade-slide-in">
          <ProfileScreen
            onBack={() => setPhase("home")}
            onOpenBookings={() => setPhase("my-bookings")}
            onOpenOrders={() => setPhase("orders")}
            onOpenWallet={() => setPhase("wallet")}
            onOpenEditProfile={() => setPhase("edit-profile")}
            onOpenNotifications={() => setPhase("notifications")}
            onOpenSettings={() => setPhase("settings")}
            onOpenHelp={() => setPhase("help")}
            onOpenReferrals={() => setPhase("referrals")}
            {...(showBottomNav(liveTabs) ? {} : { onOpenRewards: () => { setRewardsTab("rewards"); setPhase("rewards"); } })}
            onOpenTickets={() => setPhase("support-tickets")}
            onOpenSuggestions={() => setPhase("suggestions")}
            onOpenAddresses={() => setPhase("manage-addresses")}
            onOpenCoupons={() => setPhase("coupons")}
            onLogout={() => {
              historyRef.current = [];
              phaseRef.current = "login";
              _setPhase("login");
            }}
          />
        </div>
      )}
      {phase === "manage-addresses" && (
        <div className="animate-fade-slide-in">
          <AddressSelectionScreen manage onBack={() => setPhase("profile")} />
        </div>
      )}
      {phase === "suggestions" && (
        <div className="animate-fade-slide-in">
          <SuggestionsScreen onBack={() => setPhase("profile")} />
        </div>
      )}
      {phase === "support-tickets" && (
        <div className="animate-fade-slide-in">
          <SupportTicketsScreen
            prefillSubject={helpOrderRef}
            onBack={() => { setHelpOrderRef(null); setPhase("profile"); }}
            onOpenTicket={(id) => {
              setActiveTicketId(id);
              setPhase("support-ticket");
            }}
          />
        </div>
      )}
      {phase === "support-ticket" && activeTicketId && (
        <div className="animate-fade-slide-in">
          <SupportTicketDetailScreen
            ticketId={activeTicketId}
            onBack={() => setPhase("support-tickets")}
          />
        </div>
      )}
      {phase === "search-results" && (
        <div className="animate-fade-slide-in">
          <SearchResultsScreen
            query={searchQuery}
            onBack={() => setPhase("home")}
            onOpenStore={(st) => {
              setPhase("home");
              void import("@/lib/storeShare").then((m) => m.storePendingStoreKey(st.id));
            }}
            onBookService={(s) => openCleanBooking(s.id ?? null)}
            onQuickBook={(s) => openCleanBooking(s.id ?? null)}
          />
        </div>
      )}

      {phase === "orders" && (
        <div className="animate-fade-slide-in">
          <OrdersScreen
            onOpenHome={() => setPhase("home")}
            onOpenRewards={() => { setRewardsTab("contest"); setPhase("rewards"); }}
            onOpenCourier={() => setPhase("courier")}
            onOpenContactParcels={openContactParcels}
            onOpenStoreOrder={(id) => {
              setStoreOrderId(id);
              setPhase("store-track");
            }}
            onOpenCourierOrder={(id) => {
              setCourierOrderId(id);
              setCourierTrackFrom("orders");
              setPhase("courier-track");
            }}
            onOpenBooking={(b) => {
              if (ACTIVE_TRACKING_STATUSES.includes(b.status)) {
                const addr = b.addresses;
                if (addr) {
                  setSelectedAddress({
                    id: b.address_id ?? "",
                    label: addr.label,
                    full_address: addr.full_address,
                    area: addr.area,
                    city: addr.city,
                    is_default: addr.is_default,
                    latitude: addr.latitude,
                    longitude: addr.longitude,
                  });
                }
                setActiveBookingId(b.id);
                setActiveBookingStatus(b.status);
                if (b.status === "in_progress") {
                  setPhase("in-progress");
                } else if (b.status === "confirmed" || b.status === "accepted") {
                  setPhase("searching-expert");
                } else {
                  setPhase("expert-assigned");
                }
                return;
              }
              setSelectedBooking(b);
              setPhase("booking-details");
            }}
          />
        </div>
      )}

      {phase === "referrals" && (
        <div className="animate-fade-slide-in">
          <ReferralDashboardScreen onBack={() => setPhase("profile")} />
        </div>
      )}
      {phase === "wallet" && (
        <div className="animate-fade-slide-in">
          <WalletScreen onBack={() => setPhase("profile")} />
        </div>
      )}
      {phase === "coupons" && (
        <div className="animate-fade-slide-in">
          <CouponsScreen onBack={() => setPhase("profile")} />
        </div>
      )}
      {phase === "rewards" && (
        <div className="animate-fade-slide-in">
          <RewardsScreen
            initialTab={rewardsTab}
            focusDealId={focusDealId}
            onOpenHome={() => setPhase("home")}
            onOpenRewards={() => { setRewardsTab("contest"); setPhase("rewards"); }}
            onOpenReferrals={() => setPhase("referrals")}
            onOpenBookings={() => setPhase("orders")}
            onOpenCourier={() => setPhase("courier")}
          />

        </div>
      )}
      {phase === "edit-profile" && (
        <div className="animate-fade-slide-in">
          <EditProfileScreen onBack={() => setPhase("profile")} />
        </div>
      )}
      {phase === "notifications" && (
        <div className="animate-fade-slide-in">
          <NotificationsScreen onBack={() => setPhase("profile")} />
        </div>
      )}
      {phase === "settings" && (
        <div className="animate-fade-slide-in">
          <SettingsScreen
            onBack={() => setPhase("profile")}
            onOpenNotifications={() => setPhase("notifications")}
            onOpenDevices={() => setPhase("active-devices")}
            onOpenLanguage={() => setPhase("language")}
            onAccountDeleted={() => {
              queryClient.clear();
              resetAndGoHome();
              setPhase("login");
            }}
          />
        </div>
      )}
      {phase === "help" && (
        <div className="animate-fade-slide-in">
          <HelpSupportScreen
            onBack={() => setPhase("profile")}
            onOpenLegal={(slug) => {
              setLegal({ slug, from: "help" });
              setPhase("legal");
            }}
            onOpenAbout={() => setPhase("about")}
            onOpenTickets={() => setPhase("support-tickets")}
          />
        </div>
      )}
      {phase === "active-devices" && (
        <div className="animate-fade-slide-in">
          <ActiveDevicesScreen
            onBack={() => setPhase("settings")}
            onSignedOut={() => setPhase("login")}
          />
        </div>
      )}
      {phase === "language" && (
        <div className="animate-fade-slide-in">
          <LanguageScreen onBack={() => setPhase("settings")} />
        </div>
      )}
      {phase === "device-limit" && (
        <div className="animate-fade-slide-in">
          <DeviceLimitScreen
            devices={limitDevices}
            onContinue={() => setPhase("home")}
            onCancel={() => setPhase("login")}
          />
        </div>
      )}
      {phase === "legal" && legal && (
        <div className="animate-fade-slide-in">
          <LegalPageScreen slug={legal.slug} onBack={() => setPhase(legal.from)} />
        </div>
      )}
      {phase === "about" && (
        <div className="animate-fade-slide-in">
          <AboutScreen onBack={() => setPhase("help")} />
        </div>
      )}
      </Suspense>
      <SpinAutoPopup onOpenDeals={() => { setRewardsTab("deals"); setPhase("rewards"); }} />
      <CompleteProfileSheet
        enabled={phase === "home" || phase === "orders" || phase === "rewards"}
      />
      <LiveServiceBar
        // Sit above the tab bar / sticky CTA bars so they stay tappable.
        bottomOffset={
          phase === "home" || phase === "orders" || phase === "rewards"
            ? 72
            : phase === "summary"
              ? 68
              : 0
        }
        enabled={
          phase !== "splash" &&
          phase !== "login" &&
          phase !== "otp-verify" &&
          phase !== "in-progress" &&
          phase !== "otp-end" &&
          phase !== "rate-review" &&
          phase !== "payment"
        }
        onOpen={(id: string) => {
          setActiveBookingId(id);
          setActiveBookingStatus("in_progress");
          setPhase("in-progress");
        }}
      />
    </div>

  );
}
