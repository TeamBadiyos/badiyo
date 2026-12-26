import { useState } from "react";
import { ArrowLeft, Check, ChevronRight, Droplets, Info, MapPin, Package, Tag, Wallet, X } from "lucide-react";
import { travelFeeFor, useZone } from "@/lib/zoneFee";
import { useQuery } from "@tanstack/react-query";
import { Switch } from "@/components/ui/switch";
import { CancellationPolicySheet } from "@/components/CancellationPolicySheet";
import { CouponSheet } from "@/components/CouponSheet";
import { ensureSignedIn } from "@/lib/authGate";
import type { SelectedService, SelectedSlot } from "@/lib/bookingTypes";
import { useLanguage } from "@/i18n";
import { hapticImpact } from "@/lib/haptics";
import { billBreakdown } from "@/lib/gst";
import { useBookingGstPercent, useServiceContent, useSolarQuote } from "@/lib/serviceSettings";
import { previewCoupon, type AppliedCoupon } from "@/lib/coupons";
import { toast } from "sonner";
import { fetchMyCoinBalance } from "@/lib/coins";
import { isLuckyHourCode, luckyRefusal } from "@/lib/luckyCoupons";

export type SelectedAddress = {
  id: string;
  label: string | null;
  full_address: string;
  area: string | null;
  city: string | null;
  is_default: boolean | null;
  latitude?: number | null;
  longitude?: number | null;
};

const TXT = {
  en: {
    title: "Checkout", change: "Change", booking: "What you're booking", edit: "Edit", now: "Now",
    save: "You save ₹{n} on this booking", applyCoupon: "Apply coupon", remove: "Remove",
    wallet: "Use badiyos Wallet", noteLabel: "Note for expert (optional)", notePh: "E.g. ring the bell twice, pet at home…",
    bill: "Bill details", price: "Service price", gst: "GST ({p}%)", round: "Round off", coupon: "Coupon",
    walletLine: "badiyos Wallet", freeHour: "Free 1 Hour", total: "Total", policy: "Cancellation policy", pay: "Pay ₹{n}", payWallet: "Pay with wallet",
    address: "Service address",
    maidNoteTitle: "Please Keep Ready Before the Cleaning",
    maidNote: "Please keep a broom, mop, bucket and cleaning liquid ready, and ensure water supply at home. Our expert will clean using your household supplies.",
    washNoteTitle: "Please Keep Ready Before the Wash",
    washNote: "Please ensure a water supply or 2-3 buckets of water, an electric plug point nearby, and an open parking space where your vehicle can be washed. Our washing expert will not drive or move your vehicle.",
    home: "Home Maid", wash: "Car Wash", solar: "Solar Cleaning",
    ready: "Aapko yeh tayyar rakhna hai", readyOk: "Haan, yeh sab tayyar hai",
    travel: "Travel Fee", soon: "Jaldi aapke area mein aa rahe hain", changeAddr: "Address badlein",
    travelInfo: "Aapka area thoda door hai. Ye fee poori Expert ko jaati hai, jo aapke ghar tak aane ke liye extra travel karti hain.",
  },
  mr: {
    title: "चेकआउट", change: "बदला", booking: "तुम्ही काय बुक करत आहात", edit: "बदला", now: "आत्ता",
    save: "या बुकिंगवर तुमची ₹{n} बचत", applyCoupon: "कूपन लावा", remove: "काढा",
    wallet: "badiyos वॉलेट वापरा", noteLabel: "एक्सपर्टसाठी सूचना (ऐच्छिक)", notePh: "उदा. बेल दोनदा वाजवा, घरी पाळीव प्राणी आहे…",
    bill: "बिल तपशील", price: "सेवा किंमत", gst: "GST ({p}%)", round: "राउंड ऑफ", coupon: "कूपन",
    walletLine: "badiyos वॉलेट", freeHour: "1 तास मोफत", total: "एकूण", policy: "रद्द करण्याचे धोरण", pay: "₹{n} भरा", payWallet: "वॉलेटने भरा",
    address: "सेवेचा पत्ता",
    maidNoteTitle: "स्वच्छतेपूर्वी हे तयार ठेवा",
    maidNote: "कृपया झाडू, पोछा, बादली व क्लीनिंग लिक्विड तयार ठेवा आणि घरी पाण्याची सोय असावी. आमचा एक्सपर्ट तुमच्या घरातील साहित्य वापरून स्वच्छता करेल.",
    washNoteTitle: "वॉशपूर्वी हे तयार ठेवा",
    washNote: "कृपया पाण्याची सोय किंवा 2-3 बादल्या पाणी, जवळ इलेक्ट्रिक प्लग पॉइंट आणि वाहन धुता येईल अशी मोकळी पार्किंग जागा असावी. आमचा वॉशिंग एक्सपर्ट तुमचे वाहन चालवणार किंवा हलवणार नाही.",
    home: "होम मेड", wash: "कार वॉश", solar: "सोलर क्लीनिंग",
    ready: "तुम्हाला हे तयार ठेवायचे आहे", readyOk: "हो, हे सर्व तयार आहे",
    travel: "प्रवास शुल्क", soon: "लवकरच तुमच्या भागात येत आहोत", changeAddr: "पत्ता बदला",
    travelInfo: "तुमचा परिसर थोडा लांब आहे. हे संपूर्ण शुल्क एक्सपर्टला जाते, जे तुमच्या घरी येण्यासाठी जास्त प्रवास करतात.",
  },
};
const fill = (s: string, k: string, v: string | number) => s.replace(`{${k}}`, String(v));
const rs = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2));

function whenLabel(slot: SelectedSlot, lang: "en" | "mr", now: string) {
  if (slot.mode === "now") return now;
  const d = new Date(slot.day).toLocaleDateString(lang === "mr" ? "mr-IN" : "en-IN", { weekday: "short", day: "numeric", month: "short" });
  return `${d} · ${slot.slotLabel}`;
}

/** Shared checkout. Clean uses it today; Store/Food/Parcel will reuse the same layout. */
export function BookingSummaryScreen({
  service, slot, address, coupon, onCouponChange, onOpenCoupons,
  redeemCoins = false, onRedeemCoinsChange, onBack, onEditAddress, onProceedToPay,
  note = "", onNoteChange,
}: {
  service: SelectedService;
  slot: SelectedSlot;
  address: SelectedAddress;
  coupon: AppliedCoupon | null;
  onCouponChange: (coupon: AppliedCoupon | null) => void;
  onOpenCoupons?: () => void;
  redeemCoins?: boolean;
  onRedeemCoinsChange?: (on: boolean) => void;
  onBack: () => void;
  onEditAddress: () => void;
  onProceedToPay: () => void;
  note?: string;
  onNoteChange?: (v: string) => void;
}) {
  const { lang } = useLanguage();
  const L = lang === "mr" ? "mr" : "en";
  const s = TXT[L];
  const isWash = slot.serviceKey === "wash";
  const isSolar = slot.serviceKey === "solar";
  const { data: content } = useServiceContent(isSolar ? "solar" : isWash ? "wash" : "clean");
  const { data: solarQuote } = useSolarQuote(isSolar ? slot.solarKw ?? null : null);
  const [readyOk, setReadyOk] = useState(false);
  const requirements = (Array.isArray(content?.requirements) ? (content.requirements as unknown[]) : []).map((x) => {
    if (typeof x === "string") return x.trim();
    if (x && typeof x === "object") {
      const o = x as { en?: unknown; mr?: unknown; text?: unknown; text_mr?: unknown };
      const en = String(o.en ?? o.text ?? "").trim();
      const mr = String(o.mr ?? o.text_mr ?? "").trim();
      return L === "mr" ? mr || en : en || mr;
    }
    return "";
  }).filter(Boolean);
  const [policyOpen, setPolicyOpen] = useState(false);
  const [couponOpen, setCouponOpen] = useState(false);
  const [checkingCoupon, setCheckingCoupon] = useState(false);

  async function proceedToPay() {
    if (checkingCoupon) return;
    if (!coupon || !isLuckyHourCode(coupon.code)) {
      onProceedToPay();
      return;
    }
    setCheckingCoupon(true);
    try {
      // Recheck the current booking on the server before opening payment.
      const result = await previewCoupon(coupon.code, service.price, service.duration_minutes, service.service_category_id);
      if (!result.ok) {
        onCouponChange(null);
        toast.info(luckyRefusal(result.reason, service.duration_minutes)
          ? L === "mr" ? "किमान 2 तासांची बुकिंग आवश्यक" : "Minimum 2 hour booking required"
          : result.message);
        return;
      }
      onCouponChange(result.coupon);
      if (result.coupon.discount !== coupon.discount) {
        toast.info(L === "mr" ? "सवलत अपडेट झाली. बिल तपासून पुन्हा पे करा." : "Discount updated. Review your bill and tap Pay again.");
        return;
      }
      onProceedToPay();
    } catch {
      toast.error(L === "mr" ? "कूपन तपासता आले नाही. कृपया पुन्हा प्रयत्न करा." : "Couldn't check this coupon. Please try again.");
    } finally {
      setCheckingCoupon(false);
    }
  }

  const baseGst = useBookingGstPercent(service.id);
  const gstPercent = isSolar ? (solarQuote?.gst_rate ?? baseGst) : baseGst;
  const price = Number(service.price);
  const { data: zone, isPending: zonePending } = useZone(address.latitude, address.longitude);
  const notServiceable = !zonePending && zone?.zone_type === "not_serviceable";
  const travelFee = travelFeeFor(zone, isWash ? "auto_care" : "clean");
  const [feeInfoOpen, setFeeInfoOpen] = useState(false);
  const bill = billBreakdown(price, gstPercent, coupon?.discount ?? 0, travelFee);
  const { data: balance = 0 } = useQuery({ queryKey: ["my_coin_balance"], queryFn: fetchMyCoinBalance, staleTime: 30_000 });
  const walletUsed = redeemCoins ? Math.max(0, Math.min(balance, bill.total)) : 0;
  const total = Math.max(0, bill.total - walletUsed);
  const original = Number(service.strikethrough_price ?? 0);
  const saving = Math.max(0, Math.round(original - price)) + Math.round(coupon?.discount ?? 0);

  const name = isSolar ? s.solar : isWash ? s.wash : s.home;
  const lineTitle = isWash ? `${name} · ${service.duration_label}` : `${name} · ${service.duration_label}`;
  const ccNote = (L === "mr" && content?.details?.note_mr?.trim()) || content?.details?.note?.trim() || (isWash ? s.washNote : s.maidNote);
  const NoteIcon = isWash || content?.details?.note_icon === "water" ? Droplets : Package;

  const row = (label: string, value: string, accent = false) => (
    <div className="mt-2 flex items-center justify-between text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className={accent ? "font-bold text-primary" : "text-foreground"}>{value}</span>
    </div>
  );

  return (
    <main className="min-h-screen w-full bg-surface-soft pb-32">
      <div className="mx-auto w-full max-w-md px-4 pt-5">
        <div className="flex items-center gap-3">
          <button type="button" onClick={onBack} aria-label="Back" className="flex h-10 w-10 items-center justify-center rounded-full bg-card shadow-soft">
            <ArrowLeft className="h-5 w-5 text-foreground" />
          </button>
          <h1 className="text-lg font-extrabold text-foreground">{s.title}</h1>
        </div>

        {/* 1. Address — same size as the booking card */}
        <section className="mt-4 rounded-[16px] bg-card p-4 shadow-soft">
          <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">{s.address}</p>
          <div className="mt-2 flex items-center gap-3">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-[12px] bg-primary/10">
              <MapPin className="h-6 w-6 text-primary" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-base font-extrabold text-foreground">{address.label || address.area || "—"}</p>
              <p className="mt-0.5 line-clamp-2 text-sm text-muted-foreground">{address.full_address}</p>
            </div>
            <button type="button" onClick={onEditAddress} className="shrink-0 self-start text-sm font-extrabold text-primary">{s.change}</button>
          </div>
        </section>

        {/* 2. What you're booking */}
        <section className="mt-3 rounded-[16px] bg-card p-4 shadow-soft">
          <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">{s.booking}</p>
          <div className="mt-2 flex items-center gap-3">
            <div className="h-14 w-14 shrink-0 overflow-hidden rounded-[12px] bg-muted">
              {service.image_url && <img src={service.image_url} alt="" className="h-full w-full object-cover" />}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-base font-extrabold text-foreground">{lineTitle}</p>
              <p className="mt-0.5 text-sm text-muted-foreground">{whenLabel(slot, L, s.now)}</p>
              <p className="mt-0.5 text-sm font-extrabold text-foreground">
                ₹{rs(price)}
                {original > price && <span className="ml-1.5 text-xs font-semibold text-muted-foreground line-through">₹{rs(original)}</span>}
              </p>
            </div>
            <button type="button" onClick={onBack} className="shrink-0 self-start text-sm font-extrabold text-primary">{s.edit}</button>
          </div>
        </section>

        {/* 2b. Keep ready notice — right below the booking */}
        {isSolar ? (
          <section className="mt-3 rounded-[16px] bg-primary/10 p-4">
            <p className="text-sm font-extrabold text-foreground">{s.ready}</p>
            <ul className="mt-2 space-y-1.5">
              {requirements.map((x, i) => (
                <li key={i} className="flex gap-2 text-sm font-semibold text-foreground"><Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" />{x}</li>
              ))}
            </ul>
            <label className="mt-3 flex items-center gap-2.5 rounded-[12px] bg-card p-3 text-sm font-extrabold text-foreground">
              <input type="checkbox" checked={readyOk} onChange={(e) => setReadyOk(e.target.checked)} className="h-5 w-5 accent-primary" />
              {s.readyOk}
            </label>
          </section>
        ) : (
        <section className="mt-3 flex items-start gap-3 rounded-[16px] bg-primary/10 p-4">
          <NoteIcon className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
          <div>
            <p className="text-sm font-extrabold text-foreground">{isWash ? s.washNoteTitle : s.maidNoteTitle}</p>
            <p className="mt-1 text-xs font-semibold leading-relaxed text-foreground">{ccNote}</p>
          </div>
        </section>
        )}

        {/* 3. Savings */}
        {saving > 0 && (
          <div className="mt-3 rounded-[14px] bg-primary/10 px-4 py-2.5 text-center text-sm font-extrabold text-primary">
            🎉 {fill(s.save, "n", saving)}
          </div>
        )}

        {/* 4. Coupon + wallet */}
        <section className="mt-3 overflow-hidden rounded-[16px] bg-card shadow-soft">
          {coupon ? (
            <div className="flex items-center gap-3 px-4 py-3.5">
              <Tag className="h-5 w-5 shrink-0 text-primary" />
              <p className="min-w-0 flex-1 truncate text-sm font-extrabold text-foreground">{isLuckyHourCode(coupon.code) ? `${s.freeHour} − ₹${rs(coupon.discount)}` : `${coupon.code} · −₹${rs(coupon.discount)}`}</p>
              <button type="button" onClick={() => onCouponChange(null)} className="flex items-center gap-1 text-sm font-extrabold text-destructive">
                <X className="h-4 w-4" />{s.remove}
              </button>
            </div>
          ) : (
            <button type="button" onClick={async () => { if (await ensureSignedIn()) setCouponOpen(true); }} className="flex w-full items-center gap-3 px-4 py-3.5 text-left">
              <Tag className="h-5 w-5 shrink-0 text-primary" />
              <span className="flex-1 text-sm font-extrabold text-foreground">{s.applyCoupon}</span>
              <ChevronRight className="h-4 w-4 text-muted-foreground" />
            </button>
          )}
          {balance > 0 && (
            <>
              <div className="mx-4 border-t border-border" />
              <div className="flex items-center gap-3 px-4 py-3.5">
                <Wallet className="h-5 w-5 shrink-0 text-primary" />
                <span className="flex-1 text-sm font-extrabold text-foreground">{s.wallet} (₹{balance})</span>
                <Switch checked={redeemCoins} aria-label={s.wallet}
                  onCheckedChange={(v) => { void hapticImpact("light"); onRedeemCoinsChange?.(v); }} />
              </div>
            </>
          )}
        </section>

        {/* 6. Bill */}
        <section className="mt-3 rounded-[16px] bg-card p-4 shadow-soft">
          <p className="text-sm font-extrabold text-foreground">{s.bill}</p>
          {row(s.price, `₹${rs(price)}`)}
          {bill.discount > 0 && row(isLuckyHourCode(coupon?.code) ? s.freeHour : s.coupon, `−₹${rs(Math.round(bill.discount))}`, true)}
          {travelFee > 0 && (
            <div className="mt-2 flex items-center justify-between text-sm">
              <button type="button" onClick={() => setFeeInfoOpen(true)} className="flex items-center gap-1 text-muted-foreground">
                {s.travel}<Info className="h-3.5 w-3.5" aria-label="Info" />
              </button>
              <span className="text-foreground">₹{rs(travelFee)}</span>
            </div>
          )}
          {row(fill(s.gst, "p", gstPercent), `₹${rs(bill.gst)}`)}
          {bill.roundOff !== 0 && row(s.round, `${bill.roundOff > 0 ? "+" : "−"}₹${Math.abs(bill.roundOff).toFixed(2)}`)}
          {walletUsed > 0 && row(s.walletLine, `−₹${rs(walletUsed)}`, true)}
          <div className="my-3 h-px bg-border" />
          <div className="flex items-center justify-between text-base font-extrabold text-foreground">
            <span>{s.total}</span><span>₹{rs(total)}</span>
          </div>
          <button type="button" onClick={() => setPolicyOpen(true)} className="mt-3 flex items-center gap-1 text-sm font-bold text-primary">
            {s.policy}<ChevronRight className="h-4 w-4" />
          </button>
        </section>

        {/* 7. Note for expert — always last */}
        <section className="mt-3 rounded-[16px] bg-card p-4 shadow-soft">
          <label htmlFor="expert-note" className="text-sm font-extrabold text-foreground">{s.noteLabel}</label>
          <textarea id="expert-note" value={note} maxLength={300} rows={2} placeholder={s.notePh}
            onChange={(e) => onNoteChange?.(e.target.value.slice(0, 300))}
            className="mt-2 w-full resize-none rounded-[12px] border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-primary" />
          <p className="text-right text-[11px] text-muted-foreground">{note.length}/300</p>
        </section>
      </div>

      {/* 7. Pay bar */}
      <div className="fixed inset-x-0 bottom-0 z-10 bg-card shadow-[0_-4px_16px_rgba(0,0,0,0.06)] safe-bottom">
        {notServiceable && (
          <div className="mx-auto flex w-full max-w-md items-center justify-between gap-3 px-4 pt-3">
            <p className="text-sm font-bold text-foreground">{s.soon}</p>
            <button type="button" onClick={onEditAddress} className="shrink-0 text-sm font-extrabold text-primary">{s.changeAddr}</button>
          </div>
        )}
        <div className="mx-auto flex w-full max-w-md items-center gap-4 px-4 py-3">
          <button type="button" disabled={checkingCoupon || notServiceable || zonePending && address.latitude != null || (isSolar && (!readyOk || !solarQuote))}
            onClick={() => { void hapticImpact("medium"); void proceedToPay(); }}
            className="flex-1 rounded-[14px] bg-primary py-3.5 text-base font-extrabold text-primary-foreground active:scale-[0.99] disabled:opacity-50">
            {total === 0 && walletUsed > 0 ? s.payWallet : fill(s.pay, "n", rs(total))}
          </button>
        </div>
      </div>

      {feeInfoOpen && (
        <div className="fixed inset-0 z-50 flex items-end bg-foreground/40" onClick={() => setFeeInfoOpen(false)}>
          <div className="mx-auto w-full max-w-md rounded-t-[20px] bg-card p-5 safe-bottom" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <p className="text-base font-extrabold text-foreground">{s.travel}</p>
              <button type="button" onClick={() => setFeeInfoOpen(false)} aria-label="Close"><X className="h-5 w-5 text-muted-foreground" /></button>
            </div>
            <p className="mt-2 text-sm leading-relaxed text-foreground">{s.travelInfo}</p>
          </div>
        </div>
      )}

      {couponOpen && (
        <CouponSheet
          baseAmount={price}
          durationMinutes={service.duration_minutes}
          categoryId={service.service_category_id}
          appliedCode={coupon?.code ?? null}
          onApplied={(c) => { onCouponChange(c); setCouponOpen(false); }}
          onClose={() => setCouponOpen(false)}
        />
      )}
      <CancellationPolicySheet open={policyOpen} onClose={() => setPolicyOpen(false)} serviceKey={isSolar ? "solar" : isWash ? "wash" : "clean"} />
    </main>
  );
}

export { BookingSummaryScreen as CheckoutScreen };
