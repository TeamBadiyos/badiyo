/** Coupons screen: Lucky Draw prize coupons first, then the customer's other coupons. */
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Gift, Tag } from "lucide-react";
import { useLanguage } from "@/i18n";
import { useBackHandler } from "@/lib/backHandler";
import { fetchLuckyCoupons, isLuckyHourCode, type LuckyCouponStatus } from "@/lib/luckyCoupons";
import { couponValueLabel, fetchMyCoupons } from "@/lib/coupons";

const T = {
  en: {
    title: "Coupons", prize: "Free 1 Hour Booking 🎉", line: "Lucky Draw prize · Minimum 2 hour Home Maid booking",
    valid: "Valid till {d}", active: "Active", used: "Used", expired: "Expired", others: "Your coupons",
    none: "No coupons for you right now", hint: "Apply it at Home Maid checkout",
  },
  mr: {
    title: "कूपन्स", prize: "1 तास मोफत बुकिंग 🎉", line: "लकी ड्रॉ बक्षीस · किमान 2 तासांचे होम मेड बुकिंग",
    valid: "{d} पर्यंत वैध", active: "सक्रिय", used: "वापरले", expired: "मुदत संपली", others: "तुमची कूपन्स",
    none: "सध्या तुमच्यासाठी कूपन नाहीत", hint: "होम मेड चेकआउटला लावा",
  },
};

const fmt = (iso: string | null, lang: string) =>
  iso ? new Date(iso).toLocaleDateString(lang === "mr" ? "mr-IN" : "en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" }) : "";

export function CouponsScreen({ onBack }: { onBack: () => void }) {
  const { lang } = useLanguage();
  const s = T[lang === "mr" ? "mr" : "en"];
  useBackHandler(true, onBack);
  const lucky = useQuery({ queryKey: ["lucky_coupons"], queryFn: fetchLuckyCoupons, staleTime: 15_000 });
  const mine = useQuery({ queryKey: ["my_coupons"], queryFn: () => fetchMyCoupons(), staleTime: 30_000 });
  const others = (mine.data ?? []).filter((c) => !isLuckyHourCode(c.code));
  const prizes = lucky.data ?? [];
  const label = (st: LuckyCouponStatus) => s[st];
  const loading = lucky.isLoading || mine.isLoading;

  return (
    <main className="min-h-screen w-full bg-background pb-10">
      <div className="mx-auto w-full max-w-md px-5 pt-6">
        <div className="flex items-center gap-3">
          <button type="button" onClick={onBack} aria-label="Back" className="flex h-9 w-9 items-center justify-center rounded-full bg-muted">
            <ArrowLeft className="h-5 w-5" />
          </button>
          <h1 className="text-lg font-bold text-foreground">{s.title}</h1>
        </div>

        {loading && <div className="mt-5 space-y-3">{[0, 1].map((i) => <div key={i} className="h-24 animate-pulse rounded-[18px] bg-muted" />)}</div>}

        {prizes.map((p) => {
          const off = p.status !== "active";
          return (
            <section key={p.couponId} data-testid="lucky-coupon"
              className={`mt-5 rounded-[18px] border p-4 shadow-sm ${off ? "border-border bg-muted opacity-60 grayscale" : "border-primary/40 bg-primary/10"}`}>
              <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-full bg-primary/15"><Gift className="h-5 w-5 text-primary" /></div>
                <div className="min-w-0">
                  <p className="text-base font-extrabold text-foreground">{s.prize}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">{s.line}</p>
                  {p.expiresAt && <p className="mt-1 text-xs font-semibold text-foreground">{s.valid.replace("{d}", fmt(p.expiresAt, lang))}</p>}
                  {!off && <p className="mt-1 text-xs font-bold text-primary">{s.hint}</p>}
                </div>
                <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-extrabold ${off ? "bg-background text-muted-foreground" : "bg-primary text-primary-foreground"}`}>
                  {label(p.status)}
                </span>
              </div>
            </section>
          );
        })}

        {others.length > 0 && <h2 className="mt-7 text-sm font-bold uppercase tracking-wide text-muted-foreground">{s.others}</h2>}
        {others.map((c) => (
          <div key={c.id} className="mt-3 rounded-[16px] border border-border bg-card p-4">
            <div className="flex items-center gap-2">
              <span className="flex items-center gap-1 rounded-[8px] border border-dashed border-primary px-2 py-0.5 text-xs font-extrabold text-primary"><Tag className="h-3 w-3" />{c.code}</span>
              <span className="flex-1" />
              <span className="text-xs font-extrabold text-primary">{couponValueLabel(c)}</span>
            </div>
            <p className="mt-1.5 text-sm font-bold text-foreground">{c.title}</p>
            {c.valid_until && <p className="mt-0.5 text-xs text-muted-foreground">{s.valid.replace("{d}", fmt(c.valid_until, lang))}</p>}
          </div>
        ))}

        {!loading && prizes.length === 0 && others.length === 0 && <p className="mt-10 text-center text-sm text-muted-foreground">{s.none}</p>}
      </div>
    </main>
  );
}
